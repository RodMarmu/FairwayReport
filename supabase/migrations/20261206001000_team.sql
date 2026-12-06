-- Équipe terrain : la direction invite ses collègues (jardiniers, accueil…), leur confie des tickets,
-- et l'intervenant ajoute une photo « après » en clôturant. Le joueur la reçoit avec le « C'est réparé ! ».

-- ---------- Invitations par e-mail ----------
create table if not exists public.tenant_invites (
  tenant_id   uuid not null references public.tenants(id) on delete cascade,
  email       text not null check (email = lower(email) and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' and length(email) <= 200),
  role        text not null default 'staff' check (role in ('direction', 'staff')),
  invited_by  uuid references auth.users(id) on delete set null default auth.uid(),
  created_at  timestamptz not null default now(),
  primary key (tenant_id, email)
);
alter table public.tenant_invites enable row level security;
drop policy if exists "direction gère les invitations" on public.tenant_invites;
create policy "direction gère les invitations" on public.tenant_invites for all
  using (public.is_director(tenant_id)) with check (public.is_director(tenant_id));
grant select, insert, delete on public.tenant_invites to authenticated;

-- À la connexion : rattache le compte aux golfs qui l'ont invité. Renvoie le nombre de golfs rejoints.
create or replace function public.accept_invites() returns int
language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  with i as (
    delete from public.tenant_invites
    where email = (select lower(u.email) from auth.users u where u.id = auth.uid())
    returning tenant_id, role
  )
  insert into public.tenant_members (tenant_id, user_id, role)
  select tenant_id, auth.uid(), role from i
  on conflict (tenant_id, user_id) do update set role = excluded.role;
  get diagnostics n = row_count;
  return n;
end $$;

-- Retirer un membre (pas soi-même).
create or replace function public.remove_member(p_tenant uuid, p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_director(p_tenant) then raise exception 'Réservé à la direction'; end if;
  if p_user = auth.uid() then raise exception 'Vous ne pouvez pas vous retirer vous-même'; end if;
  delete from public.tenant_members where tenant_id = p_tenant and user_id = p_user;
end $$;
revoke all on function public.accept_invites, public.remove_member from public, anon;
grant execute on function public.accept_invites, public.remove_member to authenticated;

-- ---------- Tickets confiés + photo après ----------
alter table public.tickets add column if not exists assigned_to uuid references auth.users(id) on delete set null;
alter table public.tickets add column if not exists after_photo text check (after_photo is null or length(after_photo) <= 300);

alter table public.ticket_events drop constraint if exists ticket_events_kind_check;
alter table public.ticket_events add constraint ticket_events_kind_check
  check (kind in ('statut', 'note', 'ia', 'public', 'assign', 'photo'));

create or replace function public.tickets_check_assignee() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.assigned_to is not null and new.assigned_to is distinct from old.assigned_to and not exists (
    select 1 from public.tenant_members m where m.tenant_id = new.tenant_id and m.user_id = new.assigned_to
  ) then
    raise exception 'Cette personne ne fait pas partie de l''équipe du golf';
  end if;
  return new;
end $$;
drop trigger if exists tickets_check_assignee on public.tickets;
create trigger tickets_check_assignee before update on public.tickets
  for each row execute function public.tickets_check_assignee();

create or replace function public.tickets_log_team() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.assigned_to is distinct from old.assigned_to then
    insert into public.ticket_events (ticket_id, tenant_id, kind, note, user_id)
    values (new.id, new.tenant_id, 'assign',
            coalesce((select u.email::text from auth.users u where u.id = new.assigned_to), 'personne'), auth.uid());
  end if;
  if new.after_photo is not null and new.after_photo is distinct from old.after_photo then
    insert into public.ticket_events (ticket_id, tenant_id, kind, note, user_id)
    values (new.id, new.tenant_id, 'photo', new.after_photo, auth.uid());
  end if;
  return new;
end $$;
drop trigger if exists tickets_log_team on public.tickets;
create trigger tickets_log_team after update on public.tickets
  for each row execute function public.tickets_log_team();

-- Photos « après » : bucket public (photos du parcours, rien de personnel), dépôt par l'équipe du golf.
-- Chemin : <slug-du-golf>/<id-du-ticket>-<horodatage>.jpg
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('after-photos', 'after-photos', true, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;
drop policy if exists "équipe dépose les photos après" on storage.objects;
create policy "équipe dépose les photos après" on storage.objects for insert to authenticated
  with check (
    bucket_id = 'after-photos'
    and exists (select 1 from public.tenants t where t.slug = (storage.foldername(name))[1] and public.is_member(t.id))
  );

-- Le suivi du joueur et la notification montrent la photo après.
drop function if exists public.my_reports(text, uuid);
create function public.my_reports(p_tenant_slug text, p_player_token uuid)
returns table (report_id uuid, status text, report_count int, resolved_at timestamptz, public_note text, after_photo text)
language sql stable security definer set search_path = '' as $$
  select r.id, t.status, t.report_count, t.resolved_at, t.public_note, t.after_photo
  from public.players p
  join public.tenants g on g.id = p.tenant_id and g.slug = p_tenant_slug
  join public.reports r on r.player_id = p.id
  join public.tickets t on t.id = r.ticket_id
  where p.token = p_player_token
  order by r.created_at desc limit 200
$$;
grant execute on function public.my_reports(text, uuid) to anon, authenticated;

drop function if exists public.claim_resolved(uuid);
create function public.claim_resolved(p_ticket uuid)
returns table (sub_id uuid, endpoint text, p256dh text, auth text, ticket_id uuid, hole int, category text, golf text, tenant_id uuid, after_photo text)
language sql security definer set search_path = '' as $$
  with t as (
    update public.tickets set players_notified_at = now()
    where id = p_ticket and status = 'resolu' and players_notified_at is null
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
