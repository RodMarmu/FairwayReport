-- 1) Position des golfs (choix du golf par géolocalisation côté joueur).
-- 2) Alertes danger : abonnements aux notifications push de la direction.

alter table public.tenants
  add column lat  double precision check (lat between -90 and 90),
  add column lng  double precision check (lng between -180 and 180),
  add column city text not null default '' check (length(city) <= 80);
-- (lecture publique déjà ouverte sur tenants ; la direction peut déjà les modifier)

-- ---------- Abonnements push (un par appareil et par membre) ----------
create table public.push_subscriptions (
  id          uuid primary key default gen_random_uuid(),
  tenant_id   uuid not null references public.tenants(id) on delete cascade,
  user_id     uuid not null references auth.users(id) on delete cascade default auth.uid(),
  endpoint    text not null check (endpoint ~ '^https://'),
  p256dh      text not null,
  auth        text not null,
  user_agent  text not null default '' check (length(user_agent) <= 300),
  created_at  timestamptz not null default now(),
  unique (endpoint, tenant_id) -- un téléphone peut suivre plusieurs golfs
);
alter table public.push_subscriptions enable row level security;
create policy "membre gère ses abonnements" on public.push_subscriptions for all
  using (user_id = auth.uid())
  with check (user_id = auth.uid() and public.is_member(tenant_id));
grant select, insert, update, delete on public.push_subscriptions to authenticated;

-- Clés VAPID du serveur d'envoi : créées automatiquement par la fonction danger-alert,
-- jamais lisibles par l'appli (aucun droit pour anon/authenticated).
create table public.push_vapid (
  id          int primary key default 1 check (id = 1),
  public_jwk  jsonb not null,
  private_jwk jsonb not null,
  public_key  text not null,
  created_at  timestamptz not null default now()
);
alter table public.push_vapid enable row level security;
grant select, insert on public.push_vapid to service_role;
grant select, update, delete on public.push_subscriptions to service_role;

-- Un ticket n'est signalé en alerte qu'une seule fois.
alter table public.tickets add column alerted_at timestamptz;

-- Marque le ticket comme alerté s'il est urgent et ne l'a pas encore été. Renvoie le ticket
-- (et le signalement le plus récent) seulement dans ce cas.
create or replace function public.claim_alert(p_ticket uuid)
returns table (ticket_id uuid, tenant_id uuid, hole int, category text, summary text, description text, golf text)
language sql security definer set search_path = '' as $$
  with t as (
    update public.tickets set alerted_at = now()
    where id = p_ticket and urgent and alerted_at is null and status <> 'resolu'
    returning id, tenant_id, hole, category, summary
  )
  select t.id, t.tenant_id, t.hole, t.category, t.summary,
         (select r.description from public.reports r where r.ticket_id = t.id order by r.created_at desc limit 1),
         g.name
  from t join public.tenants g on g.id = t.tenant_id
$$;
revoke all on function public.claim_alert(uuid) from public, anon, authenticated;
grant execute on function public.claim_alert(uuid) to service_role;

-- ---------- Recherche des golfs (proches de la position et/ou par nom) ----------
-- distance_km est null si la position du joueur ou du golf est inconnue.
create or replace function public.find_golfs(p_lat double precision default null, p_lng double precision default null,
                                             p_query text default null, p_limit int default 10)
returns table (id uuid, slug text, name text, city text, distance_km double precision)
language sql stable security definer set search_path = '' as $$
  select g.id, g.slug, g.name, g.city,
         case when p_lat is null or p_lng is null or g.lat is null or g.lng is null then null
              else 2 * 6371 * asin(sqrt(
                     power(sin(radians(g.lat - p_lat) / 2), 2)
                     + cos(radians(p_lat)) * cos(radians(g.lat)) * power(sin(radians(g.lng - p_lng) / 2), 2)))
         end as d
  from public.tenants g
  where coalesce(trim(p_query), '') = ''
     or g.name ilike '%' || trim(p_query) || '%' or g.city ilike '%' || trim(p_query) || '%'
  order by d nulls last, g.name
  limit least(greatest(coalesce(p_limit, 10), 1), 50)
$$;
grant execute on function public.find_golfs(double precision, double precision, text, int) to anon, authenticated;
