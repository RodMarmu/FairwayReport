-- Joueurs sans compte + suivi de leurs signalements + gamification.
-- Chaque téléphone reçoit un jeton secret (localStorage) qui l'identifie. Le jeton n'est jamais
-- exposé à d'autres joueurs : le classement ne montre que les pseudos.

create table public.players (
  id          uuid primary key default gen_random_uuid(),
  tenant_id   uuid not null references public.tenants(id) on delete cascade,
  token       uuid not null,
  pseudo      text not null check (length(pseudo) between 2 and 24),
  created_at  timestamptz not null default now(),
  unique (tenant_id, token)
);
alter table public.players enable row level security;
-- La direction voit les pseudos de ses joueurs (pas les jetons : colonnes limitées par le GRANT).
create policy "direction voit les joueurs" on public.players for select using (public.is_member(tenant_id));
revoke all on public.players from anon, authenticated;
grant select (id, tenant_id, pseudo, created_at) on public.players to authenticated;

alter table public.reports add column player_id uuid references public.players(id) on delete set null;
create index reports_player on public.reports (player_id);

-- Trouve ou crée le joueur d'un téléphone pour un golf.
create or replace function public.ensure_player(p_tenant uuid, p_token uuid)
returns public.players language plpgsql security definer set search_path = '' as $$
declare v public.players;
begin
  select * into v from public.players where tenant_id = p_tenant and token = p_token;
  if not found then
    insert into public.players (tenant_id, token, pseudo)
    values (p_tenant, p_token, 'Golfeur ' || lpad((floor(random() * 10000))::int::text, 4, '0'))
    on conflict (tenant_id, token) do update set token = excluded.token
    returning * into v;
  end if;
  return v;
end $$;
revoke all on function public.ensure_player from public, anon, authenticated;

-- ---------- Envoi d'un signalement (remplace la version précédente) ----------
drop function public.submit_report(uuid, text, int, text, text, text);
create or replace function public.submit_report(
  p_id uuid, p_tenant_slug text, p_hole int, p_category text,
  p_description text default '', p_photo_path text default null, p_player_token uuid default null
) returns table (ticket_id uuid, merged boolean, report_count int)
language plpgsql security definer set search_path = '' as $$
declare
  v_tenant public.tenants;
  v_ticket uuid;
  v_merged boolean := false;
  v_existing public.reports;
  v_player uuid;
begin
  select * into v_existing from public.reports r where r.id = p_id;
  if found then
    return query select t.id, true, t.report_count from public.tickets t where t.id = v_existing.ticket_id;
    return;
  end if;

  select * into v_tenant from public.tenants t where t.slug = p_tenant_slug;
  if not found then raise exception 'Golf inconnu: %', p_tenant_slug; end if;
  if p_hole < 1 or p_hole > v_tenant.holes then raise exception 'Trou invalide: %', p_hole; end if;
  if p_category !~ '^[a-z_]{1,40}$' then raise exception 'Catégorie invalide'; end if;
  if p_player_token is not null then v_player := (public.ensure_player(v_tenant.id, p_player_token)).id; end if;

  if p_category <> 'danger' then
    select t.id into v_ticket from public.tickets t
     where t.tenant_id = v_tenant.id and t.hole = p_hole and t.category = p_category
       and t.status <> 'resolu' and t.last_reported_at > now() - interval '30 days'
     order by t.last_reported_at desc limit 1
     for update;
    v_merged := found;
  end if;

  if v_ticket is null then
    insert into public.tickets (tenant_id, hole, category, urgent)
    values (v_tenant.id, p_hole, p_category, p_category = 'danger')
    returning id into v_ticket;
  end if;

  insert into public.reports (id, tenant_id, ticket_id, hole, category, description, photo_path, user_id, player_id)
  values (p_id, v_tenant.id, v_ticket, p_hole, p_category, left(coalesce(p_description, ''), 2000), p_photo_path, auth.uid(), v_player);

  update public.tickets t set report_count = t.report_count + 1, last_reported_at = now() where t.id = v_ticket;

  return query select t.id, v_merged, t.report_count from public.tickets t where t.id = v_ticket;
end $$;
revoke all on function public.submit_report from public;
grant execute on function public.submit_report to anon, authenticated;

-- ---------- Suivi : statut des tickets liés à mes signalements ----------
create or replace function public.my_reports(p_tenant_slug text, p_player_token uuid)
returns table (report_id uuid, status text, report_count int, resolved_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select r.id, t.status, t.report_count, t.resolved_at
  from public.players p
  join public.tenants g on g.id = p.tenant_id and g.slug = p_tenant_slug
  join public.reports r on r.player_id = p.id
  join public.tickets t on t.id = r.ticket_id
  where p.token = p_player_token
  order by r.created_at desc limit 200
$$;
grant execute on function public.my_reports to anon, authenticated;

-- ---------- Points ----------
-- Par ticket distinct signalé (re-signaler le même problème ne rapporte rien de plus) :
--   +10 signalement, +5 avec photo, +5 si premier à l'avoir signalé, +5 quand il est résolu.
-- Plafond anti-abus : 10 tickets comptés par jour et par joueur.
create or replace function public.player_points(p_tenant uuid, p_since timestamptz default '-infinity')
returns table (player_id uuid, points int, reports int, first_finds int, resolved int, with_photo int, dangers int)
language sql stable security definer set search_path = '' as $$
  with per_ticket as (
    select distinct on (r.player_id, r.ticket_id)
           r.player_id, r.ticket_id, r.created_at,
           bool_or(r.photo_path is not null) over (partition by r.player_id, r.ticket_id) as photo,
           r.created_at = min(r.created_at) over (partition by r.ticket_id) as first_find,
           t.status = 'resolu' as resolved, t.urgent
    from public.reports r join public.tickets t on t.id = r.ticket_id
    where r.tenant_id = p_tenant and r.player_id is not null and r.created_at >= p_since
    order by r.player_id, r.ticket_id, r.created_at
  ), capped as (
    select *, row_number() over (partition by player_id, created_at::date order by created_at) as n_day from per_ticket
  )
  select player_id,
         sum(10 + case when photo then 5 else 0 end + case when first_find then 5 else 0 end + case when resolved then 5 else 0 end)::int,
         count(*)::int, count(*) filter (where first_find)::int, count(*) filter (where resolved)::int,
         count(*) filter (where photo)::int, count(*) filter (where urgent)::int
  from capped where n_day <= 10
  group by player_id
$$;
revoke all on function public.player_points from public, anon, authenticated;

-- Profil du joueur : pseudo, points, rang, compteurs (les badges sont calculés dans l'appli).
create or replace function public.player_profile(p_tenant_slug text, p_player_token uuid)
returns table (pseudo text, points int, rank int, players int, reports int, first_finds int, resolved int, with_photo int, dangers int, month_points int)
language plpgsql stable security definer set search_path = '' as $$
declare v_tenant uuid; v_player public.players;
begin
  select id into v_tenant from public.tenants where slug = p_tenant_slug;
  select * into v_player from public.players where tenant_id = v_tenant and token = p_player_token;
  if not found then return; end if;
  return query
    with pts as (select * from public.player_points(v_tenant)),
         ranked as (select pts.*, rank() over (order by pts.points desc)::int as rk from pts)
    select v_player.pseudo, coalesce(r.points, 0), r.rk, (select count(*)::int from pts),
           coalesce(r.reports, 0), coalesce(r.first_finds, 0), coalesce(r.resolved, 0), coalesce(r.with_photo, 0), coalesce(r.dangers, 0),
           coalesce((select m.points from public.player_points(v_tenant, date_trunc('month', now())) m where m.player_id = v_player.id), 0)
    from (select 1) one left join ranked r on r.player_id = v_player.id;
end $$;
grant execute on function public.player_profile to anon, authenticated;

create or replace function public.set_pseudo(p_tenant_slug text, p_player_token uuid, p_pseudo text)
returns text language plpgsql security definer set search_path = '' as $$
declare v_tenant uuid; v text := btrim(regexp_replace(p_pseudo, '\s+', ' ', 'g'));
begin
  if length(v) < 2 or length(v) > 24 then raise exception 'Le pseudo doit faire entre 2 et 24 caractères'; end if;
  select id into v_tenant from public.tenants where slug = p_tenant_slug;
  if v_tenant is null then raise exception 'Golf inconnu'; end if;
  perform public.ensure_player(v_tenant, p_player_token);
  update public.players set pseudo = v where tenant_id = v_tenant and token = p_player_token;
  return v;
end $$;
grant execute on function public.set_pseudo to anon, authenticated;

-- Classement du golf (pseudos uniquement). p_period : 'mois' ou 'tout'.
create or replace function public.leaderboard(p_tenant_slug text, p_period text default 'mois', p_player_token uuid default null)
returns table (rank int, pseudo text, points int, is_me boolean)
language sql stable security definer set search_path = '' as $$
  with g as (select id from public.tenants where slug = p_tenant_slug),
  pts as (
    select * from public.player_points((select id from g),
      case when p_period = 'mois' then date_trunc('month', now()) else '-infinity'::timestamptz end)
  )
  select rank() over (order by pts.points desc)::int, p.pseudo, pts.points, p.token = p_player_token
  from pts join public.players p on p.id = pts.player_id
  order by pts.points desc, p.created_at
  limit 20
$$;
grant execute on function public.leaderboard to anon, authenticated;
