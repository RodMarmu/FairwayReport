-- Offres et options par golf + espace super administrateur (éditeur de la plateforme).
--
-- Offres (présentation commerciale) :
--   essentiel : signalements, tickets, « C'est réparé ! », état du parcours, horaires, fermetures, QR.
--   club / reseau : tout Essentiel + IA, alerte danger, équipe terrain, messages à tous, vie du club,
--                   statistiques, classement joueurs.
-- Pendant l'essai (60 jours), le golf a toutes les fonctions de l'offre Club.
-- Le super admin peut forcer chaque option golf par golf (options = {"ia": false, "stats": true}).
-- Un golf en attente de validation, suspendu, résilié ou dont l'essai est terminé n'a plus aucune fonction.

-- ---------- Super administrateurs ----------
create table if not exists public.platform_admins (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.platform_admins enable row level security; -- aucun accès direct
revoke all on public.platform_admins from anon, authenticated;

create or replace function public.is_super_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null and exists (select 1 from public.platform_admins a where a.user_id = auth.uid())
$$;
revoke all on function public.is_super_admin() from public;
grant execute on function public.is_super_admin() to anon, authenticated, service_role;

-- ---------- Offre de chaque golf ----------
create table if not exists public.golf_plans (
  tenant_id          uuid primary key references public.tenants(id) on delete cascade,
  plan               text not null default 'club' check (plan in ('essentiel', 'club', 'reseau')),
  status             text not null default 'essai' check (status in ('en_attente', 'essai', 'actif', 'suspendu', 'resilie')),
  trial_ends_at      timestamptz,
  started_at         timestamptz,          -- début de l'abonnement payant
  billing            text not null default 'mensuel' check (billing in ('mensuel', 'annuel')),
  monthly_price      numeric(8, 2) check (monthly_price is null or monthly_price >= 0), -- prix négocié (null = tarif)
  founder            boolean not null default false,
  price_locked_until date,
  options            jsonb not null default '{}'::jsonb check (jsonb_typeof(options) = 'object'),
  notes              text not null default '' check (length(notes) <= 4000),
  validated_at       timestamptz,
  validated_by       uuid references auth.users(id) on delete set null,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);
alter table public.golf_plans enable row level security;
-- La direction voit l'offre de son golf (pas les notes internes ni les forçages : colonnes limitées).
drop policy if exists "membres voient l'offre de leur golf" on public.golf_plans;
create policy "membres voient l'offre de leur golf" on public.golf_plans for select using (public.is_member(tenant_id));
revoke all on public.golf_plans from anon, authenticated;
grant select (tenant_id, plan, status, trial_ends_at, started_at, billing, founder, price_locked_until) on public.golf_plans to authenticated;

-- Liste de toutes les options, et celles comprises dans chaque offre.
create or replace function public.all_features() returns text[] language sql immutable set search_path = '' as $$
  select array['signalements', 'ia', 'alerte_danger', 'equipe', 'messages', 'vie_club', 'stats', 'classement']
$$;
create or replace function public.plan_features(p_plan text) returns text[] language sql immutable set search_path = '' as $$
  select case p_plan when 'essentiel' then array['signalements'] else public.all_features() end
$$;

-- Options effectivement actives pour un golf (offre + forçages + statut + dates).
create or replace function public.golf_features(t uuid) returns text[]
language sql stable security definer set search_path = '' as $$
  select coalesce((
    select array(
      select f from unnest(public.all_features()) f
      where case when p.options ? f then coalesce((p.options ->> f)::boolean, false)
                 else f = any (public.plan_features(case when p.status = 'essai' then 'club' else p.plan end)) end
    )
    from public.golf_plans p join public.tenants g on g.id = p.tenant_id
    where p.tenant_id = t and g.active
      and (p.status = 'actif' or (p.status = 'essai' and (p.trial_ends_at is null or p.trial_ends_at > now())))
  ), '{}')
$$;
create or replace function public.has_feature(t uuid, f text) returns boolean
language sql stable security definer set search_path = '' as $$
  select f = any (public.golf_features(t))
$$;
-- Colonne calculée lisible par l'appli : supabase.from('tenants').select('…, features')
create or replace function public.features(public.tenants) returns text[]
language sql stable security definer set search_path = '' as $$
  select public.golf_features($1.id)
$$;
revoke all on function public.golf_features(uuid), public.has_feature(uuid, text), public.features(public.tenants) from public;
grant execute on function public.all_features(), public.plan_features(text) to anon, authenticated, service_role;
grant execute on function public.golf_features(uuid), public.has_feature(uuid, text), public.features(public.tenants)
  to anon, authenticated, service_role;

-- Golfs déjà inscrits : le golf de démo en Club actif, les autres en essai de 60 jours.
insert into public.golf_plans (tenant_id, plan, status, trial_ends_at, started_at, validated_at, notes)
select t.id, 'club',
       case when t.slug = 'golf-du-vert-parc' then 'actif' else 'essai' end,
       case when t.slug = 'golf-du-vert-parc' then null else now() + interval '60 days' end,
       case when t.slug = 'golf-du-vert-parc' then now() end,
       now(),
       case when t.slug = 'golf-du-vert-parc' then 'Golf de démonstration' else '' end
from public.tenants t
where t.active
on conflict (tenant_id) do nothing;

-- ---------- Droits : le super admin agit comme la direction de n'importe quel golf ----------
-- Membre : direction toujours ; équipe terrain seulement si l'option « equipe » est active.
create or replace function public.is_member(t uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.tenant_members m
    where m.tenant_id = t and m.user_id = auth.uid()
      and (m.role = 'direction' or public.has_feature(t, 'equipe'))
  ) or public.is_super_admin()
$$;
create or replace function public.is_director(t uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.tenant_members m where m.tenant_id = t and m.user_id = auth.uid() and m.role = 'direction')
      or public.is_super_admin()
$$;
grant execute on function public.is_member(uuid), public.is_director(uuid) to anon, authenticated;

-- La direction ne modifie que les réglages du golf (pas « active » ni l'identifiant de l'annuaire).
revoke update on public.tenants from authenticated;
grant update (name, holes, course_status, course_message, city, lat, lng, course_conditions,
              opening_hours, categories, hours_exceptions, updated_at) on public.tenants to authenticated;

-- ---------- Signalements : golf ouvert ----------
create or replace function public.reports_need_active_golf() returns trigger language plpgsql set search_path = '' as $$
begin
  if not exists (select 1 from public.tenants t where t.id = new.tenant_id and t.active) then
    raise exception 'Ce golf n''utilise pas encore GolfPulse';
  end if;
  if not public.has_feature(new.tenant_id, 'signalements') then
    raise exception 'Les signalements sont momentanément fermés sur ce golf';
  end if;
  return new;
end $$;

-- La direction ne modifie plus ses tickets si le golf est suspendu ou si l'essai est terminé.
drop policy if exists "direction modifie ses tickets" on public.tickets;
create policy "direction modifie ses tickets" on public.tickets for update
  using (public.is_member(tenant_id) and public.has_feature(tenant_id, 'signalements'))
  with check (public.is_member(tenant_id) and public.has_feature(tenant_id, 'signalements'));

-- « C'est réparé ! » (Essentiel) : seulement si le golf est ouvert.
drop function if exists public.claim_resolved(uuid);
create function public.claim_resolved(p_ticket uuid)
returns table (sub_id uuid, endpoint text, p256dh text, auth text, ticket_id uuid, hole int, category text, golf text, tenant_id uuid, after_photo text)
language sql security definer set search_path = '' as $$
  with t as (
    update public.tickets set players_notified_at = now()
    where id = p_ticket and status = 'resolu' and players_notified_at is null
      and public.has_feature(tickets.tenant_id, 'signalements')
    returning id, hole, category, tenant_id, after_photo
  )
  select distinct on (pp.endpoint) pp.id, pp.endpoint, pp.p256dh, pp.auth, t.id, t.hole, t.category, g.name, t.tenant_id, t.after_photo
  from t
  join public.tenants g on g.id = t.tenant_id
  join public.reports r on r.ticket_id = t.id
  join public.player_push pp on pp.player_id = r.player_id
  order by pp.endpoint;
$$;
revoke all on function public.claim_resolved from public, anon, authenticated;
grant execute on function public.claim_resolved to service_role;

-- ---------- Option « ia » : regroupement des doublons ----------
create or replace function public.ai_context(p_report uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  with r as (
    select r.*, t.name as tenant_name, public.has_feature(r.tenant_id, 'ia') as ai_on
    from public.reports r join public.tenants t on t.id = r.tenant_id where r.id = p_report
  )
  select jsonb_build_object(
    'report', (select jsonb_build_object('id', r.id, 'hole', r.hole, 'category', r.category, 'description', r.description,
                 'photo_path', r.photo_path, 'ticket_id', r.ticket_id, 'checked', r.ai_checked_at is not null,
                 'age_minutes', extract(epoch from now() - r.created_at) / 60, 'golf', r.tenant_name,
                 'ai_enabled', r.ai_on) from r),
    -- Option désactivée : aucun candidat, l'IA n'est pas appelée.
    'candidates', coalesce((
      select jsonb_agg(c.obj order by c.ord) from (
        select jsonb_build_object(
          'id', t.id, 'category', t.category, 'urgent', t.urgent, 'report_count', t.report_count, 'summary', t.summary,
          'descriptions', (select coalesce(jsonb_agg(x.description), '[]') from (
              select o.description from public.reports o
              where o.ticket_id = t.id and o.id <> p_report and o.description <> ''
              order by o.created_at desc limit 5) x),
          'photo_path', (select o.photo_path from public.reports o
              where o.ticket_id = t.id and o.id <> p_report and o.photo_path is not null
              order by o.created_at desc limit 1),
          'other_reports', (select count(*) from public.reports o where o.ticket_id = t.id and o.id <> p_report)
        ) as obj,
        row_number() over (order by (t.id = r.ticket_id) desc, t.last_reported_at desc) as ord
        from public.tickets t, r
        where r.ai_on and t.tenant_id = r.tenant_id and t.hole = r.hole and t.status <> 'resolu'
          and t.last_reported_at > now() - interval '30 days'
          and (t.id = r.ticket_id or exists (select 1 from public.reports o where o.ticket_id = t.id and o.id <> p_report))
        order by ord limit 8
      ) c
    ), '[]')
  )
$$;
revoke all on function public.ai_context(uuid) from public, anon, authenticated;
grant execute on function public.ai_context(uuid) to service_role;

-- Garde-fou : même si l'IA est appelée, sa décision n'est pas appliquée quand l'option est coupée.
create or replace function public.ai_apply(
  p_report uuid, p_target uuid, p_score real, p_reason text, p_summary text, p_urgent boolean
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_r public.reports;
  v_from public.tickets;
  v_final uuid;
  v_others int;
begin
  select * into v_r from public.reports where id = p_report for update;
  if not found or v_r.ai_checked_at is not null then return null; end if;
  -- Option coupée : la décision de l'IA n'est pas appliquée.
  if not public.has_feature(v_r.tenant_id, 'ia') then
    update public.reports set ai_checked_at = now(), ai_reason = 'Option IA non activée pour ce golf' where id = p_report;
    return v_r.ticket_id;
  end if;
  select * into v_from from public.tickets where id = v_r.ticket_id for update;
  select count(*) into v_others from public.reports where ticket_id = v_from.id and id <> p_report;
  v_final := v_from.id;

  if p_target is not null and p_target <> v_from.id then
    -- Regroupement vers un autre ticket ouvert du même golf et du même trou.
    perform 1 from public.tickets t where t.id = p_target and t.tenant_id = v_r.tenant_id
      and t.hole = v_r.hole and t.status <> 'resolu' for update;
    if not found then raise exception 'Ticket cible invalide'; end if;
    update public.reports set ticket_id = p_target where id = p_report;
    update public.tickets set report_count = report_count + 1, last_reported_at = greatest(last_reported_at, v_r.created_at) where id = p_target;
    if v_others = 0 then
      delete from public.tickets where id = v_from.id;
    else
      update public.tickets set report_count = report_count - 1 where id = v_from.id;
    end if;
    v_final := p_target;
    insert into public.ticket_events (ticket_id, tenant_id, kind, note, user_id)
    values (v_final, v_r.tenant_id, 'ia', format('Nouveau signalement regroupé ici (similarité %s %%) : %s', round(p_score * 100), p_reason), null);

  elsif p_target is null and v_others > 0 then
    -- Le regroupement automatique (même trou + catégorie) était à tort : ticket séparé.
    insert into public.tickets (tenant_id, hole, category, urgent, report_count, first_reported_at, last_reported_at)
    values (v_r.tenant_id, v_r.hole, v_r.category, v_r.category = 'danger', 1, v_r.created_at, v_r.created_at)
    returning id into v_final;
    update public.reports set ticket_id = v_final where id = p_report;
    update public.tickets set report_count = report_count - 1 where id = v_from.id;
    insert into public.ticket_events (ticket_id, tenant_id, kind, note, user_id)
    values (v_final, v_r.tenant_id, 'ia', format('Séparé du ticket existant, problème différent : %s', p_reason), null);
  end if;

  update public.reports set ai_checked_at = now(), ai_score = p_score, ai_reason = left(p_reason, 500) where id = p_report;
  update public.tickets set
    summary = coalesce(nullif(left(p_summary, 300), ''), summary),
    urgent  = urgent or coalesce(p_urgent, false)
  where id = v_final;
  return v_final;
end $$;
revoke all on function public.ai_apply(uuid, uuid, real, text, text, boolean) from public, anon, authenticated;
grant execute on function public.ai_apply(uuid, uuid, real, text, text, boolean) to service_role;

-- ---------- Option « alerte_danger » ----------
create or replace function public.claim_alert(p_ticket uuid)
returns table (ticket_id uuid, tenant_id uuid, hole int, category text, summary text, description text, golf text)
language sql security definer set search_path = '' as $$
  with t as (
    update public.tickets set alerted_at = now()
    where id = p_ticket and urgent and alerted_at is null and status <> 'resolu'
      and public.has_feature(tickets.tenant_id, 'alerte_danger')
    returning id, tenant_id, hole, category, summary
  )
  select t.id, t.tenant_id, t.hole, t.category, t.summary,
         (select r.description from public.reports r where r.ticket_id = t.id order by r.created_at desc limit 1),
         g.name
  from t join public.tenants g on g.id = t.tenant_id
$$;
revoke all on function public.claim_alert(uuid) from public, anon, authenticated;
grant execute on function public.claim_alert(uuid) to service_role;

-- ---------- Option « equipe » : invitations de l'équipe terrain, tickets confiés ----------
drop policy if exists "direction gère les invitations" on public.tenant_invites;
create policy "direction gère les invitations" on public.tenant_invites for all
  using (public.is_director(tenant_id))
  with check (public.is_director(tenant_id) and (role = 'direction' or public.has_feature(tenant_id, 'equipe')));

create or replace function public.tickets_check_assignee() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.assigned_to is not null and new.assigned_to is distinct from old.assigned_to then
    if not public.has_feature(new.tenant_id, 'equipe') then
      raise exception 'Option « Équipe terrain » non activée pour ce golf';
    end if;
    if not exists (select 1 from public.tenant_members m where m.tenant_id = new.tenant_id and m.user_id = new.assigned_to) then
      raise exception 'Cette personne ne fait pas partie de l''équipe du golf';
    end if;
  end if;
  return new;
end $$;

-- ---------- Option « messages » : notification à tous les joueurs ----------
drop policy if exists "direction envoie" on public.broadcasts;
create policy "direction envoie" on public.broadcasts for insert
  with check (public.is_director(tenant_id) and created_by = auth.uid() and public.has_feature(tenant_id, 'messages'));

create or replace function public.claim_broadcast(p_id uuid)
returns table (sub_id uuid, endpoint text, p256dh text, auth text, title text, body text, golf text)
language sql security definer set search_path = '' as $$
  with b as (
    update public.broadcasts set sent_at = now()
    where id = p_id and sent_at is null and created_at > now() - interval '1 hour'
      and public.has_feature(broadcasts.tenant_id, 'messages')
    returning id, tenant_id, title, body
  )
  select distinct on (pp.endpoint) pp.id, pp.endpoint, pp.p256dh, pp.auth, b.title, b.body, g.name
  from b
  join public.tenants g on g.id = b.tenant_id
  join public.players p on p.tenant_id = b.tenant_id
  join public.player_push pp on pp.player_id = p.id
  order by pp.endpoint;
$$;
revoke all on function public.claim_broadcast from public, anon, authenticated;
grant execute on function public.claim_broadcast to service_role;

-- ---------- Option « vie_club » : publications (les fermetures restent dans Essentiel) ----------
drop policy if exists "publications visibles par tous" on public.posts;
drop policy if exists "direction crée" on public.posts;
drop policy if exists "direction modifie" on public.posts;
create policy "publications visibles par tous" on public.posts for select
  using ((published and (ends_at is null or ends_at > now())
          and (kind = 'fermeture' or public.has_feature(tenant_id, 'vie_club')))
         or public.is_member(tenant_id));
create policy "direction crée" on public.posts for insert
  with check (public.is_director(tenant_id) and (kind = 'fermeture' or public.has_feature(tenant_id, 'vie_club')));
create policy "direction modifie" on public.posts for update
  using (public.is_director(tenant_id))
  with check (public.is_director(tenant_id) and (kind = 'fermeture' or public.has_feature(tenant_id, 'vie_club')));

-- ---------- Option « classement » : points et classement des joueurs ----------
create or replace function public.leaderboard(p_tenant_slug text, p_period text default 'mois', p_player_token uuid default null)
returns table (rank int, pseudo text, points int, is_me boolean)
language sql stable security definer set search_path = '' as $$
  with g as (select id from public.tenants where slug = p_tenant_slug and public.has_feature(id, 'classement')),
  pts as (
    select * from public.player_points((select id from g),
      case when p_period = 'mois' then date_trunc('month', now()) else '-infinity'::timestamptz end)
  )
  select rank() over (order by pts.points desc)::int, p.pseudo, pts.points, p.token = p_player_token
  from pts join public.players p on p.id = pts.player_id
  where exists (select 1 from g)
  order by pts.points desc, p.created_at
  limit 20
$$;
grant execute on function public.leaderboard(text, text, uuid) to anon, authenticated;

create or replace function public.player_profile(p_tenant_slug text, p_player_token uuid)
returns table (pseudo text, points int, rank int, players int, reports int, first_finds int, resolved int, with_photo int, dangers int, month_points int)
language plpgsql stable security definer set search_path = '' as $$
declare v_tenant uuid; v_player public.players;
begin
  select id into v_tenant from public.tenants where slug = p_tenant_slug;
  if v_tenant is null or not public.has_feature(v_tenant, 'classement') then return; end if;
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
grant execute on function public.player_profile(text, uuid) to anon, authenticated;

-- ---------- Inscription en libre-service : en attente de validation ----------
create or replace function public.claim_golf(
  p_slug text default null, p_name text default null, p_city text default null, p_holes int default 18,
  p_lat double precision default null, p_lng double precision default null
) returns text language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := auth.uid(); v_t public.tenants; v_slug text; v_base text; i int := 1;
begin
  if v_uid is null then raise exception 'Connectez-vous d''abord'; end if;
  if (select count(*) from public.tenants t where t.claimed_by = v_uid and t.claimed_at > now() - interval '1 day') >= 3 then
    raise exception 'Trop d''inscriptions aujourd''hui : contactez-nous';
  end if;

  if p_slug is not null then
    select * into v_t from public.tenants where slug = p_slug for update;
    if not found then raise exception 'Golf introuvable'; end if;
    if exists (select 1 from public.tenant_members m where m.tenant_id = v_t.id) then
      if exists (select 1 from public.tenant_members m where m.tenant_id = v_t.id and m.user_id = v_uid) then return v_t.slug; end if;
      raise exception 'Ce golf a déjà une direction sur GolfPulse : demandez-lui de vous inviter';
    end if;
    -- Golf inscrit par GolfPulse (direction invitée par e-mail, pas encore connectée).
    if exists (select 1 from public.tenant_invites i where i.tenant_id = v_t.id and i.role = 'direction')
       or exists (select 1 from public.golf_plans gp where gp.tenant_id = v_t.id and gp.status in ('essai', 'actif', 'suspendu')) then
      raise exception 'Ce golf est déjà inscrit sur GolfPulse : contactez-nous si vous en êtes la direction';
    end if;
    update public.tenants set active = true, claimed_at = now(), claimed_by = v_uid,
      holes = coalesce(p_holes, holes) where id = v_t.id;
    v_slug := v_t.slug;
  else
    if p_name is null or length(trim(p_name)) not between 3 and 120 then raise exception 'Nom du golf invalide'; end if;
    if p_holes is null or p_holes not between 1 and 54 then raise exception 'Nombre de trous invalide'; end if;
    v_base := trim(both '-' from regexp_replace(public.fold(p_name), '[^a-z0-9]+', '-', 'g'));
    if v_base = '' then v_base := 'golf'; end if;
    v_slug := left(v_base, 60);
    while exists (select 1 from public.tenants t where t.slug = v_slug) loop
      i := i + 1; v_slug := left(v_base, 56) || '-' || i;
    end loop;
    insert into public.tenants (slug, name, city, holes, lat, lng, active, claimed_at, claimed_by)
    values (v_slug, trim(p_name), nullif(trim(coalesce(p_city, '')), ''), p_holes, p_lat, p_lng, true, now(), v_uid)
    returning * into v_t;
  end if;

  insert into public.tenant_members (tenant_id, user_id, role) values (v_t.id, v_uid, 'direction')
  on conflict (tenant_id, user_id) do update set role = 'direction';
  -- Offre : en attente de validation par GolfPulse (l'essai de 60 jours démarre à la validation).
  insert into public.golf_plans (tenant_id, plan, status)
  values (v_t.id, case when v_t.holes <= 9 then 'essentiel' else 'club' end, 'en_attente')
  on conflict (tenant_id) do update set status = 'en_attente', updated_at = now()
    where public.golf_plans.status = 'resilie';
  return v_slug;
end $$;
revoke all on function public.claim_golf from public, anon;
grant execute on function public.claim_golf to authenticated;

-- ---------- Journal des actions du super admin ----------
create table if not exists public.admin_log (
  id         bigint generated always as identity primary key,
  at         timestamptz not null default now(),
  user_id    uuid references auth.users(id) on delete set null default auth.uid(),
  tenant_id  uuid references public.tenants(id) on delete set null,
  action     text not null,
  detail     jsonb not null default '{}'::jsonb
);
create index if not exists admin_log_tenant on public.admin_log (tenant_id, at desc);
alter table public.admin_log enable row level security; -- aucun accès direct
revoke all on public.admin_log from anon, authenticated;

create or replace function public.admin_check() returns void language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_super_admin() then raise exception 'Réservé au super administrateur'; end if;
end $$;

-- Tous les golfs inscrits (ou en cours d'inscription), avec leur offre et leur activité.
create or replace function public.admin_golfs()
returns table (
  id uuid, slug text, name text, city text, holes int, active boolean, from_directory boolean,
  claimed_at timestamptz, claimed_by_email text,
  plan text, status text, trial_ends_at timestamptz, started_at timestamptz, billing text, monthly_price numeric,
  founder boolean, price_locked_until date, options jsonb, notes text, validated_at timestamptz,
  features text[], directors text[], members int, players int,
  reports_30d int, reports_total int, open_tickets int, last_report_at timestamptz, recommendations int
) language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.admin_check();
  return query
  select g.id, g.slug, g.name, g.city, g.holes, g.active, g.osm_id is not null,
         g.claimed_at, (select u.email::text from auth.users u where u.id = g.claimed_by),
         p.plan, p.status, p.trial_ends_at, p.started_at, p.billing, p.monthly_price,
         coalesce(p.founder, false), p.price_locked_until, coalesce(p.options, '{}'::jsonb), coalesce(p.notes, ''), p.validated_at,
         public.golf_features(g.id),
         array(select u.email::text from public.tenant_members m join auth.users u on u.id = m.user_id
               where m.tenant_id = g.id and m.role = 'direction' order by u.email),
         (select count(*)::int from public.tenant_members m where m.tenant_id = g.id),
         (select count(*)::int from public.players pl where pl.tenant_id = g.id),
         (select count(*)::int from public.reports r where r.tenant_id = g.id and r.created_at > now() - interval '30 days'),
         (select count(*)::int from public.reports r where r.tenant_id = g.id),
         (select count(*)::int from public.tickets t where t.tenant_id = g.id and t.status <> 'resolu'),
         (select max(r.created_at) from public.reports r where r.tenant_id = g.id),
         (select count(*)::int from public.golf_recommendations gr where gr.tenant_id = g.id)
  from public.tenants g
  left join public.golf_plans p on p.tenant_id = g.id
  where g.active or p.tenant_id is not null or exists (select 1 from public.tenant_members m where m.tenant_id = g.id)
  order by (p.status = 'en_attente') desc nulls last, g.name;
end $$;

-- Indicateurs globaux de la plateforme.
create or replace function public.admin_overview() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v jsonb;
begin
  perform public.admin_check();
  with pl as (
    select p.*,
      -- Prix mensuel : prix négocié, sinon tarif (annuel = 10 mois sur 12), -50 % la 1re année pour un fondateur.
      coalesce(p.monthly_price,
        (case p.plan when 'essentiel' then 49 when 'club' then 99 else 79 end)
        * (case when p.billing = 'annuel' then 10.0 / 12 else 1 end)
        * (case when p.founder and coalesce(p.started_at, p.validated_at, p.created_at) > now() - interval '1 year' then 0.5 else 1 end)
      ) as mrr
    from public.golf_plans p join public.tenants g on g.id = p.tenant_id and g.active
  )
  select jsonb_build_object(
    'golfs', (select count(*) from pl),
    'en_attente', (select count(*) from pl where status = 'en_attente'),
    'essai', (select count(*) from pl where status = 'essai' and (trial_ends_at is null or trial_ends_at > now())),
    'essai_termine', (select count(*) from pl where status = 'essai' and trial_ends_at <= now()),
    'essai_fin_14j', (select count(*) from pl where status = 'essai' and trial_ends_at > now() and trial_ends_at <= now() + interval '14 days'),
    'actif', (select count(*) from pl where status = 'actif'),
    'suspendu', (select count(*) from pl where status in ('suspendu', 'resilie')),
    'fondateurs', (select count(*) from pl where founder),
    'mrr', (select coalesce(round(sum(mrr), 2), 0) from pl where status = 'actif'),
    'mrr_essais', (select coalesce(round(sum(mrr), 2), 0) from pl where status = 'essai' and (trial_ends_at is null or trial_ends_at > now())),
    'par_offre', (select coalesce(jsonb_object_agg(plan, n), '{}') from (select plan, count(*) n from pl where status = 'actif' group by plan) x),
    'signalements_7j', (select count(*) from public.reports where created_at > now() - interval '7 days'),
    'signalements_30j', (select count(*) from public.reports where created_at > now() - interval '30 days'),
    'joueurs_30j', (select count(distinct player_id) from public.reports where created_at > now() - interval '30 days'),
    'resolus_30j', (select count(*) from public.tickets where resolved_at > now() - interval '30 days'),
    'golfs_actifs_30j', (select count(distinct tenant_id) from public.reports where created_at > now() - interval '30 days'),
    'sans_activite_14j', (select count(*) from pl where status in ('essai', 'actif')
        and not exists (select 1 from public.reports r where r.tenant_id = pl.tenant_id and r.created_at > now() - interval '14 days')),
    'recommandes', (select coalesce(jsonb_agg(x), '[]') from (
        select g.slug, g.name, g.city, count(*) as n from public.golf_recommendations r
        join public.tenants g on g.id = r.tenant_id and not g.active
        group by g.slug, g.name, g.city order by count(*) desc, g.name limit 10) x)
  ) into v;
  return v;
end $$;

-- Modifier l'offre, le statut, les dates et les options d'un golf.
create or replace function public.admin_update_plan(
  p_tenant uuid, p_plan text, p_status text, p_trial_ends_at timestamptz, p_started_at timestamptz,
  p_billing text, p_monthly_price numeric, p_founder boolean, p_price_locked_until date,
  p_options jsonb, p_notes text
) returns void language plpgsql security definer set search_path = '' as $$
declare v_old public.golf_plans; v_new public.golf_plans;
begin
  perform public.admin_check();
  if exists (select 1 from jsonb_object_keys(coalesce(p_options, '{}')) k where k <> all (public.all_features())) then
    raise exception 'Option inconnue';
  end if;
  select * into v_old from public.golf_plans where tenant_id = p_tenant;
  insert into public.golf_plans as gp (tenant_id, plan, status, trial_ends_at, started_at, billing, monthly_price, founder,
                                       price_locked_until, options, notes, validated_at, validated_by)
  values (p_tenant, p_plan, p_status, p_trial_ends_at, p_started_at, coalesce(p_billing, 'mensuel'), p_monthly_price,
          coalesce(p_founder, false), p_price_locked_until, coalesce(p_options, '{}'), coalesce(p_notes, ''),
          case when p_status <> 'en_attente' then now() end, case when p_status <> 'en_attente' then auth.uid() end)
  on conflict (tenant_id) do update set
    plan = excluded.plan, status = excluded.status, trial_ends_at = excluded.trial_ends_at, started_at = excluded.started_at,
    billing = excluded.billing, monthly_price = excluded.monthly_price, founder = excluded.founder,
    price_locked_until = excluded.price_locked_until, options = excluded.options, notes = excluded.notes,
    validated_at = coalesce(gp.validated_at, excluded.validated_at), validated_by = coalesce(gp.validated_by, excluded.validated_by),
    updated_at = now()
  returning * into v_new;
  -- Un golf qui a une offre active ou en essai apparaît comme inscrit pour les joueurs.
  if p_status in ('essai', 'actif') then update public.tenants set active = true where id = p_tenant and not active; end if;
  insert into public.admin_log (tenant_id, action, detail)
  values (p_tenant, 'offre', jsonb_build_object('avant', to_jsonb(v_old) - 'notes', 'apres', to_jsonb(v_new) - 'notes'));
end $$;

-- Valider (essai de 60 jours) ou refuser une inscription en libre-service.
create or replace function public.admin_validate(p_tenant uuid, p_approve boolean, p_reason text default '')
returns void language plpgsql security definer set search_path = '' as $$
declare v_t public.tenants;
begin
  perform public.admin_check();
  select * into v_t from public.tenants where id = p_tenant for update;
  if not found then raise exception 'Golf introuvable'; end if;
  if p_approve then
    update public.golf_plans set status = 'essai', trial_ends_at = now() + interval '60 days',
      validated_at = now(), validated_by = auth.uid(), updated_at = now()
    where tenant_id = p_tenant and status = 'en_attente';
    if not found then raise exception 'Ce golf n''est pas en attente de validation'; end if;
    insert into public.admin_log (tenant_id, action, detail) values (p_tenant, 'validation', '{}');
  else
    insert into public.admin_log (tenant_id, action, detail)
    values (null, 'refus', jsonb_build_object('golf', v_t.name, 'slug', v_t.slug, 'motif', left(coalesce(p_reason, ''), 500),
      'directions', (select jsonb_agg(u.email) from public.tenant_members m join auth.users u on u.id = m.user_id where m.tenant_id = p_tenant)));
    if v_t.osm_id is null and not exists (select 1 from public.reports r where r.tenant_id = p_tenant) then
      delete from public.tenants where id = p_tenant;  -- golf créé à la main : supprimé
    else
      -- golf de l'annuaire : redevient non inscrit, sans direction
      delete from public.tenant_members where tenant_id = p_tenant;
      delete from public.tenant_invites where tenant_id = p_tenant;
      delete from public.golf_plans where tenant_id = p_tenant;
      update public.tenants set active = false, claimed_at = null, claimed_by = null where id = p_tenant;
    end if;
  end if;
end $$;

-- Inscrire un golf soi-même (après un rendez-vous) : golf de l'annuaire (p_slug) ou nouveau golf,
-- offre choisie, et invitation de la direction par e-mail (rattachée à sa première connexion).
create or replace function public.admin_open_golf(
  p_slug text, p_name text, p_city text, p_holes int, p_director_email text, p_plan text, p_status text, p_founder boolean
) returns text language plpgsql security definer set search_path = '' as $$
declare v_t public.tenants; v_slug text; v_base text; i int := 1; v_email text := lower(trim(coalesce(p_director_email, '')));
begin
  perform public.admin_check();
  if p_slug is not null and p_slug <> '' then
    select * into v_t from public.tenants where slug = p_slug for update;
    if not found then raise exception 'Golf introuvable'; end if;
    update public.tenants set active = true, holes = coalesce(p_holes, holes), claimed_at = coalesce(claimed_at, now())
    where id = v_t.id returning * into v_t;
  else
    if p_name is null or length(trim(p_name)) not between 3 and 120 then raise exception 'Nom du golf invalide'; end if;
    if p_holes is null or p_holes not between 1 and 54 then raise exception 'Nombre de trous invalide'; end if;
    v_base := trim(both '-' from regexp_replace(public.fold(p_name), '[^a-z0-9]+', '-', 'g'));
    if v_base = '' then v_base := 'golf'; end if;
    v_slug := left(v_base, 60);
    while exists (select 1 from public.tenants t where t.slug = v_slug) loop
      i := i + 1; v_slug := left(v_base, 56) || '-' || i;
    end loop;
    insert into public.tenants (slug, name, city, holes, active, claimed_at)
    values (v_slug, trim(p_name), coalesce(nullif(trim(coalesce(p_city, '')), ''), ''), p_holes, true, now())
    returning * into v_t;
  end if;
  insert into public.golf_plans as gp (tenant_id, plan, status, trial_ends_at, started_at, founder, price_locked_until, validated_at, validated_by)
  values (v_t.id, coalesce(p_plan, 'club'), coalesce(p_status, 'essai'),
          case when coalesce(p_status, 'essai') = 'essai' then now() + interval '60 days' end,
          case when p_status = 'actif' then now() end,
          coalesce(p_founder, false), case when p_founder then (now() + interval '3 years')::date end, now(), auth.uid())
  on conflict (tenant_id) do update set plan = excluded.plan, status = excluded.status, trial_ends_at = excluded.trial_ends_at,
    started_at = coalesce(gp.started_at, excluded.started_at), founder = excluded.founder,
    price_locked_until = coalesce(gp.price_locked_until, excluded.price_locked_until),
    validated_at = coalesce(gp.validated_at, now()), validated_by = coalesce(gp.validated_by, auth.uid()), updated_at = now();
  if v_email <> '' then
    insert into public.tenant_invites (tenant_id, email, role) values (v_t.id, v_email, 'direction')
    on conflict (tenant_id, email) do update set role = 'direction';
  end if;
  insert into public.admin_log (tenant_id, action, detail)
  values (v_t.id, 'inscription', jsonb_build_object('offre', p_plan, 'statut', p_status, 'direction', nullif(v_email, '')));
  return v_t.slug;
end $$;

-- Ouvrir l'espace direction d'un golf (tracé dans le journal). Renvoie le golf.
create or replace function public.admin_enter(p_tenant uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.admin_check();
  insert into public.admin_log (tenant_id, action) values (p_tenant, 'acces_direction');
end $$;

-- Journal (d'un golf, ou de toute la plateforme).
create or replace function public.admin_journal(p_tenant uuid default null)
returns table (at timestamptz, email text, golf text, action text, detail jsonb)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.admin_check();
  return query
  select l.at, u.email::text, g.name, l.action, l.detail
  from public.admin_log l
  left join auth.users u on u.id = l.user_id
  left join public.tenants g on g.id = l.tenant_id
  where p_tenant is null or l.tenant_id = p_tenant
  order by l.at desc limit 100;
end $$;

revoke all on function public.admin_check(), public.admin_golfs(), public.admin_overview(),
  public.admin_update_plan(uuid, text, text, timestamptz, timestamptz, text, numeric, boolean, date, jsonb, text),
  public.admin_validate(uuid, boolean, text),
  public.admin_open_golf(text, text, text, int, text, text, text, boolean),
  public.admin_enter(uuid), public.admin_journal(uuid) from public, anon;
grant execute on function public.admin_check(), public.admin_golfs(), public.admin_overview(),
  public.admin_update_plan(uuid, text, text, timestamptz, timestamptz, text, numeric, boolean, date, jsonb, text),
  public.admin_validate(uuid, boolean, text),
  public.admin_open_golf(text, text, text, int, text, text, text, boolean),
  public.admin_enter(uuid), public.admin_journal(uuid) to authenticated;

-- Le premier super admin est ajouté par le script SQL 18 (adresse e-mail de Rodolphe), hors dépôt.

notify pgrst, 'reload schema';
