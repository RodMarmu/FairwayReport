-- Message de la direction envoyé en notification à tous les joueurs du golf qui les ont activées.
create table if not exists public.broadcasts (
  id          uuid primary key default gen_random_uuid(),
  tenant_id   uuid not null references public.tenants(id) on delete cascade,
  title       text not null check (length(title) between 2 and 80),
  body        text not null default '' check (length(body) <= 240),
  created_by  uuid references auth.users(id) on delete set null default auth.uid(),
  created_at  timestamptz not null default now(),
  sent_at     timestamptz,
  sent_count  int
);
alter table public.broadcasts enable row level security;
drop policy if exists "direction lit ses messages" on public.broadcasts;
drop policy if exists "direction envoie" on public.broadcasts;
create policy "direction lit ses messages" on public.broadcasts for select using (public.is_director(tenant_id));
create policy "direction envoie" on public.broadcasts for insert with check (public.is_director(tenant_id) and created_by = auth.uid());
grant select, insert on public.broadcasts to authenticated;
grant select, update on public.broadcasts to service_role;

-- Anti-abus : 5 messages par golf et par 24 h.
create or replace function public.broadcasts_limit() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from public.broadcasts b where b.tenant_id = new.tenant_id and b.created_at > now() - interval '24 hours') >= 5 then
    raise exception 'Limite atteinte : 5 messages par 24 heures';
  end if;
  return new;
end $$;
drop trigger if exists broadcasts_limit on public.broadcasts;
create trigger broadcasts_limit before insert on public.broadcasts for each row execute function public.broadcasts_limit();

-- Utilisée par la fonction serveur : marque le message envoyé (une seule fois) et renvoie les téléphones.
create or replace function public.claim_broadcast(p_id uuid)
returns table (sub_id uuid, endpoint text, p256dh text, auth text, title text, body text, golf text)
language sql security definer set search_path = '' as $$
  with b as (
    update public.broadcasts set sent_at = now()
    where id = p_id and sent_at is null and created_at > now() - interval '1 hour'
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
