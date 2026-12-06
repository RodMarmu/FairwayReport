-- Notification « C'est réparé ! » envoyée aux joueurs qui ont signalé un problème, quand la direction le passe en Résolu.
-- Les joueurs n'ont pas de compte : leur téléphone est identifié par son jeton secret (players.token).

create table if not exists public.player_push (
  id          uuid primary key default gen_random_uuid(),
  player_id   uuid not null references public.players(id) on delete cascade,
  endpoint    text not null check (endpoint ~ '^https://' and length(endpoint) <= 1000),
  p256dh      text not null check (length(p256dh) <= 200),
  auth        text not null check (length(auth) <= 100),
  created_at  timestamptz not null default now(),
  unique (endpoint, player_id)
);
alter table public.player_push enable row level security;
-- Aucun accès direct pour l'appli : tout passe par les fonctions ci-dessous.
revoke all on public.player_push from anon, authenticated;
grant select, delete on public.player_push to service_role;

-- Un ticket résolu ne prévient ses joueurs qu'une seule fois.
alter table public.tickets add column if not exists players_notified_at timestamptz;

-- Active (p_on = true) ou coupe les notifications de ce téléphone pour ce golf.
create or replace function public.player_push_set(
  p_tenant_slug text, p_player_token uuid, p_endpoint text, p_p256dh text, p_auth text, p_on boolean
) returns boolean language plpgsql security definer set search_path = '' as $$
declare v_tenant uuid; v_player public.players;
begin
  select id into v_tenant from public.tenants where slug = p_tenant_slug and active;
  if v_tenant is null then raise exception 'Golf inconnu: %', p_tenant_slug; end if;
  if p_on then
    v_player := public.ensure_player(v_tenant, p_player_token);
    insert into public.player_push (player_id, endpoint, p256dh, auth)
    values (v_player.id, p_endpoint, p_p256dh, p_auth)
    on conflict (endpoint, player_id) do update set p256dh = excluded.p256dh, auth = excluded.auth;
  else
    delete from public.player_push pp using public.players p
    where pp.player_id = p.id and p.tenant_id = v_tenant and p.token = p_player_token and pp.endpoint = p_endpoint;
  end if;
  return p_on;
end $$;

-- Ce téléphone est-il abonné pour ce golf ?
create or replace function public.player_push_get(p_tenant_slug text, p_player_token uuid, p_endpoint text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.player_push pp
    join public.players p on p.id = pp.player_id
    join public.tenants t on t.id = p.tenant_id
    where t.slug = p_tenant_slug and p.token = p_player_token and pp.endpoint = p_endpoint
  );
$$;

revoke all on function public.player_push_set, public.player_push_get from public;
grant execute on function public.player_push_set, public.player_push_get to anon, authenticated;

-- Utilisée par la fonction serveur danger-alert : marque le ticket comme « joueurs prévenus » s'il est
-- résolu et ne l'a pas encore été, et renvoie les téléphones à prévenir (au plus un par appareil).
create or replace function public.claim_resolved(p_ticket uuid)
returns table (sub_id uuid, endpoint text, p256dh text, auth text, ticket_id uuid, hole int, category text, golf text, tenant_id uuid)
language sql security definer set search_path = '' as $$
  with t as (
    update public.tickets set players_notified_at = now()
    where id = p_ticket and status = 'resolu' and players_notified_at is null
    returning id, hole, category, tenant_id
  )
  select distinct on (pp.endpoint) pp.id, pp.endpoint, pp.p256dh, pp.auth, t.id, t.hole, t.category, g.name, t.tenant_id
  from t
  join public.tenants g on g.id = t.tenant_id
  join public.reports r on r.ticket_id = t.id
  join public.player_push pp on pp.player_id = r.player_id
  order by pp.endpoint;
$$;
revoke all on function public.claim_resolved from public, anon, authenticated;
grant execute on function public.claim_resolved to service_role;
