-- Adhérents du golf : la direction importe sa liste (CSV : nom, prénom, e-mail) et peut leur envoyer
-- un e-mail d'annonce avec un lien personnel. En ouvrant ce lien sur son téléphone, l'adhérent est
-- reconnu : son téléphone est rattaché à sa fiche, le golf est choisi, et son pseudo devient « Prénom N. »
-- s'il ne l'avait pas encore changé. Pas de mot de passe : les joueurs restent sans compte.

create table if not exists public.club_members (
  id          uuid primary key default gen_random_uuid(),
  tenant_id   uuid not null references public.tenants(id) on delete cascade,
  email       text not null check (email = lower(email) and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' and length(email) <= 200),
  first_name  text not null default '' check (length(first_name) <= 60),
  last_name   text not null default '' check (length(last_name) <= 60),
  code        uuid not null unique default gen_random_uuid(),   -- lien personnel /bienvenue/<code>
  player_id   uuid references public.players(id) on delete set null,
  joined_at   timestamptz,                                      -- première ouverture du lien
  invited_at  timestamptz,                                      -- dernier e-mail d'annonce envoyé
  invite_count int not null default 0,
  created_by  uuid references auth.users(id) on delete set null default auth.uid(),
  created_at  timestamptz not null default now(),
  unique (tenant_id, email)
);
create index if not exists club_members_player on public.club_members (player_id);

alter table public.club_members enable row level security;
drop policy if exists "direction voit ses adhérents" on public.club_members;
drop policy if exists "direction retire un adhérent" on public.club_members;
create policy "direction voit ses adhérents" on public.club_members for select using (public.is_director(tenant_id));
create policy "direction retire un adhérent" on public.club_members for delete using (public.is_director(tenant_id));
revoke all on public.club_members from anon, authenticated;
grant select, delete on public.club_members to authenticated;
grant select, update on public.club_members to service_role;

-- ---------- Import ----------
-- p_rows : [{ "email": "...", "first_name": "...", "last_name": "..." }, …] (5 000 lignes au plus).
-- Doublons : une adresse déjà présente n'est jamais recréée ; son nom est mis à jour si p_update_names.
-- Renvoie le nombre d'adhérents créés, mis à jour et de lignes ignorées (adresse invalide, doublon, identique).
create or replace function public.import_club_members(p_tenant uuid, p_rows jsonb, p_update_names boolean default true)
returns table (inserted int, updated int, ignored int)
language plpgsql security definer set search_path = '' as $$
declare
  v_total int;
  v_ins int := 0;
  v_upd int := 0;
begin
  if not public.is_director(p_tenant) then raise exception 'Réservé à la direction du golf'; end if;
  if jsonb_typeof(p_rows) <> 'array' then raise exception 'Liste invalide'; end if;
  v_total := jsonb_array_length(p_rows);
  if v_total > 5000 then raise exception 'Trop de lignes : 5 000 adhérents au plus par import'; end if;
  if (select count(*) from public.club_members m where m.tenant_id = p_tenant) + v_total > 20000 then
    raise exception 'Limite atteinte : 20 000 adhérents par golf';
  end if;

  with src as (
    select distinct on (e.email) e.email,
           left(btrim(regexp_replace(coalesce(r->>'first_name', ''), '\s+', ' ', 'g')), 60) as first_name,
           left(btrim(regexp_replace(coalesce(r->>'last_name', ''), '\s+', ' ', 'g')), 60) as last_name
    from jsonb_array_elements(p_rows) with ordinality as x(r, n)
    cross join lateral (select lower(btrim(coalesce(r->>'email', ''))) as email) e
    where e.email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' and length(e.email) <= 200
    order by e.email, x.n
  ), up as (
    insert into public.club_members as m (tenant_id, email, first_name, last_name)
    select p_tenant, s.email, s.first_name, s.last_name from src s
    on conflict (tenant_id, email) do update
      set first_name = case when excluded.first_name <> '' then excluded.first_name else m.first_name end,
          last_name  = case when excluded.last_name  <> '' then excluded.last_name  else m.last_name end
      where p_update_names
        and ((excluded.first_name <> '' and excluded.first_name is distinct from m.first_name)
          or (excluded.last_name  <> '' and excluded.last_name  is distinct from m.last_name))
    returning (xmax = 0) as is_new
  )
  select count(*) filter (where is_new), count(*) filter (where not is_new) into v_ins, v_upd from up;

  return query select v_ins, v_upd, v_total - v_ins - v_upd;
end $$;
revoke all on function public.import_club_members(uuid, jsonb, boolean) from public, anon;
grant execute on function public.import_club_members(uuid, jsonb, boolean) to authenticated;

-- ---------- Lien personnel de l'adhérent ----------
-- Appelée depuis /bienvenue/<code> par le téléphone de l'adhérent (sans compte).
create or replace function public.join_club(p_code uuid, p_player_token uuid)
returns table (slug text, golf text, first_name text)
language plpgsql security definer set search_path = '' as $$
declare
  v_m public.club_members;
  v_p public.players;
  v_pseudo text;
begin
  select * into v_m from public.club_members where code = p_code;
  if not found then raise exception 'Lien inconnu'; end if;
  v_p := public.ensure_player(v_m.tenant_id, p_player_token);
  update public.club_members set player_id = v_p.id, joined_at = coalesce(joined_at, now()) where id = v_m.id;
  -- Pseudo automatique (« Golfeur 1234 ») remplacé par « Prénom N. » ; un pseudo choisi est gardé.
  if v_p.pseudo ~ '^Golfeur [0-9]{4}$' and v_m.first_name <> '' then
    v_pseudo := left(v_m.first_name, 20) || case when v_m.last_name <> '' then ' ' || upper(left(v_m.last_name, 1)) || '.' else '' end;
    if length(v_pseudo) between 2 and 24 then
      update public.players set pseudo = v_pseudo where id = v_p.id;
    end if;
  end if;
  return query select t.slug, t.name, v_m.first_name from public.tenants t where t.id = v_m.tenant_id;
end $$;
revoke all on function public.join_club(uuid, uuid) from public;
grant execute on function public.join_club(uuid, uuid) to anon, authenticated;

-- ---------- E-mail d'annonce (fonction serveur member-invite) ----------
-- La personne peut-elle écrire aux adhérents de ce golf ? (direction du golf ou administrateur GolfPulse)
create or replace function public.can_invite_members(p_tenant uuid, p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.tenant_members m where m.tenant_id = p_tenant and m.user_id = p_user and m.role = 'direction')
      or exists (select 1 from public.platform_admins a where a.user_id = p_user)
$$;
-- Marque les adhérents à qui l'e-mail vient d'être envoyé.
create or replace function public.mark_members_invited(p_ids uuid[]) returns void
language sql security definer set search_path = '' as $$
  update public.club_members set invited_at = now(), invite_count = invite_count + 1 where id = any (p_ids)
$$;
revoke all on function public.can_invite_members(uuid, uuid), public.mark_members_invited(uuid[]) from public, anon, authenticated;
grant execute on function public.can_invite_members(uuid, uuid), public.mark_members_invited(uuid[]) to service_role;
