-- Annuaire des golfs : tous les golfs de France (OpenStreetMap), y compris ceux qui n'utilisent
-- pas encore FairwayReport (active = false). Un joueur peut choisir un golf non inscrit et le
-- recommander ; il ne peut pas y faire de signalement tant que le golf n'est pas inscrit.

alter table public.tenants
  add column active boolean not null default true,
  add column osm_id text unique;
-- Les golfs de l'annuaire ne sont pas actifs par défaut (ils sont importés avec active = false).

-- Pas de signalement sur un golf non inscrit (la fonction submit_report passe par cette règle).
create or replace function public.reports_need_active_golf() returns trigger language plpgsql set search_path = '' as $$
begin
  if not exists (select 1 from public.tenants t where t.id = new.tenant_id and t.active) then
    raise exception 'Ce golf n''utilise pas encore FairwayReport';
  end if;
  return new;
end $$;
create trigger reports_need_active_golf before insert on public.reports
  for each row execute function public.reports_need_active_golf();

-- ---------- Recommandations des joueurs pour un golf non inscrit ----------
create table public.golf_recommendations (
  tenant_id  uuid not null references public.tenants(id) on delete cascade,
  token      uuid not null, -- jeton secret du téléphone du joueur
  created_at timestamptz not null default now(),
  primary key (tenant_id, token)
);
alter table public.golf_recommendations enable row level security; -- aucun accès direct

-- Lit (p_recommend = false) ou enregistre (true) la recommandation du joueur.
create or replace function public.recommend_golf(p_tenant_slug text, p_player_token uuid, p_recommend boolean default false)
returns table (recommendations int, mine boolean)
language plpgsql security definer set search_path = '' as $$
declare v_tenant uuid;
begin
  select id into v_tenant from public.tenants where slug = p_tenant_slug;
  if v_tenant is null then raise exception 'Golf inconnu'; end if;
  if p_recommend and p_player_token is not null then
    insert into public.golf_recommendations (tenant_id, token) values (v_tenant, p_player_token) on conflict do nothing;
  end if;
  return query
    select count(*)::int, coalesce(bool_or(r.token = p_player_token), false)
    from public.golf_recommendations r where r.tenant_id = v_tenant;
end $$;
grant execute on function public.recommend_golf(text, uuid, boolean) to anon, authenticated;

-- ---------- Recherche : indique si le golf est inscrit ----------
drop function public.find_golfs(double precision, double precision, text, int);
create function public.find_golfs(p_lat double precision default null, p_lng double precision default null,
                                  p_query text default null, p_limit int default 10)
returns table (id uuid, slug text, name text, city text, distance_km double precision, active boolean)
language sql stable security definer set search_path = '' as $$
  with q as (
    select coalesce(array_remove(regexp_split_to_array(trim(public.fold(p_query)), '\s+'), ''), '{}') as words
  ), g as (
    select g.*,
           case when p_lat is null or p_lng is null or g.lat is null or g.lng is null then null
                else 2 * 6371 * asin(sqrt(
                       power(sin(radians(g.lat - p_lat) / 2), 2)
                       + cos(radians(p_lat)) * cos(radians(g.lat)) * power(sin(radians(g.lng - p_lng) / 2), 2)))
           end as d
    from public.tenants g, q
    where not exists (
      select 1 from unnest(q.words) w
      where position(w in public.fold(g.name || ' ' || g.city || ' ' || g.slug)) = 0
    )
    -- pré-filtre rapide autour du joueur quand il n'a rien tapé (environ 150 km)
      and (cardinality(q.words) > 0 or p_lat is null or g.lat is null
           or (abs(g.lat - p_lat) < 1.4 and abs(g.lng - p_lng) < 2))
  )
  select g.id, g.slug, g.name, g.city, g.d, g.active from g
  -- sans position ni recherche : les golfs inscrits d'abord
  order by g.d nulls last, g.active desc, g.name
  limit least(greatest(coalesce(p_limit, 10), 1), 50)
$$;
grant execute on function public.find_golfs(double precision, double precision, text, int) to anon, authenticated;

create index if not exists tenants_lat_lng on public.tenants (lat, lng);
