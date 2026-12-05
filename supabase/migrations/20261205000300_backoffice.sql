-- Back office : état du parcours, publications du club, gestion du golf par la direction.

-- ---------- État du parcours (affiché sur l'accueil joueur) ----------
alter table public.tenants
  add column course_status  text not null default 'ouvert' check (course_status in ('ouvert', 'partiel', 'ferme')),
  add column course_message text not null default '' check (length(course_message) <= 280),
  add column updated_at     timestamptz not null default now();

create or replace function public.is_director(t uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.tenant_members m where m.tenant_id = t and m.user_id = auth.uid() and m.role = 'direction')
$$;

create policy "direction modifie son golf" on public.tenants for update
  using (public.is_director(id)) with check (public.is_director(id));

-- Garde-fous : on ne change pas l'identifiant public du golf depuis l'appli, et on ne réduit pas
-- le nombre de trous sous un trou qui a des tickets ouverts.
create or replace function public.tenants_guard() returns trigger language plpgsql set search_path = '' as $$
begin
  if new.slug <> old.slug then raise exception 'Le slug du golf ne peut pas être modifié ici'; end if;
  if new.holes < old.holes and exists (
    select 1 from public.tickets t where t.tenant_id = new.id and t.hole > new.holes and t.status <> 'resolu'
  ) then raise exception 'Des tickets ouverts concernent des trous au-delà de %', new.holes; end if;
  new.updated_at := now();
  return new;
end $$;
create trigger tenants_guard before update on public.tenants for each row execute function public.tenants_guard();

-- ---------- Publications du club ----------
create table public.posts (
  id          uuid primary key default gen_random_uuid(),
  tenant_id   uuid not null references public.tenants(id) on delete cascade,
  kind        text not null check (kind in ('actu', 'competition', 'fermeture', 'club_house')),
  title       text not null check (length(title) between 1 and 120),
  body        text not null default '' check (length(body) <= 4000),
  event_at    timestamptz,             -- date de la compétition / début de la fermeture
  ends_at     timestamptz,             -- fin de la fermeture (la publication disparaît ensuite)
  hole        int,                     -- fermeture d'un trou précis (sinon : tout le parcours)
  published   boolean not null default true,
  created_by  uuid references auth.users(id) on delete set null default auth.uid(),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index posts_feed on public.posts (tenant_id, published, created_at desc);

alter table public.posts enable row level security;
create policy "publications visibles par tous" on public.posts for select
  using ((published and (ends_at is null or ends_at > now())) or public.is_member(tenant_id));
create policy "direction crée"    on public.posts for insert with check (public.is_director(tenant_id));
create policy "direction modifie" on public.posts for update using (public.is_director(tenant_id)) with check (public.is_director(tenant_id));
create policy "direction supprime" on public.posts for delete using (public.is_director(tenant_id));

-- ---------- Historique des tickets ----------
create table public.ticket_events (
  id         bigint generated always as identity primary key,
  ticket_id  uuid not null references public.tickets(id) on delete cascade,
  tenant_id  uuid not null references public.tenants(id) on delete cascade,
  kind       text not null check (kind in ('statut', 'note')),
  status     text,
  note       text check (length(note) <= 2000),
  user_id    uuid references auth.users(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);
create index ticket_events_ticket on public.ticket_events (ticket_id, created_at);
alter table public.ticket_events enable row level security;
create policy "membres lisent l'historique" on public.ticket_events for select using (public.is_member(tenant_id));
create policy "membres ajoutent une note" on public.ticket_events for insert
  with check (public.is_member(tenant_id) and kind = 'note' and user_id = auth.uid());

-- Chaque changement de statut est tracé automatiquement.
create or replace function public.tickets_log_status() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.status is distinct from old.status then
    insert into public.ticket_events (ticket_id, tenant_id, kind, status, user_id)
    values (new.id, new.tenant_id, 'statut', new.status, auth.uid());
    new.resolved_at := case when new.status = 'resolu' then now() else null end;
  end if;
  return new;
end $$;
create trigger tickets_log_status before update on public.tickets for each row execute function public.tickets_log_status();

-- Les membres peuvent lire les e-mails de leurs collègues pour l'historique (nom de l'auteur).
create or replace function public.member_emails(t uuid)
returns table (user_id uuid, email text, role text) language sql stable security definer set search_path = '' as $$
  select m.user_id, u.email::text, m.role from public.tenant_members m join auth.users u on u.id = m.user_id
  where m.tenant_id = t and public.is_member(t)
$$;
grant execute on function public.member_emails to authenticated;

alter publication supabase_realtime add table public.posts;

-- ---------- Droits de l'API (la RLS filtre ensuite) ----------
grant update on public.tenants to authenticated;
grant select on public.posts to anon, authenticated;
grant insert, update, delete on public.posts to authenticated;
grant select, insert on public.ticket_events to authenticated;
grant execute on function public.is_director(uuid) to authenticated;
