-- GolfPulse (ex-FairwayReport) : schéma initial.
-- Un "tenant" = un golf. Les joueurs signalent sans compte (via la fonction submit_report),
-- la direction se connecte et ne voit que les données de son golf (RLS).

create extension if not exists pgcrypto;

-- ---------- Golfs ----------
create table public.tenants (
  id          uuid primary key default gen_random_uuid(),
  slug        text not null unique check (slug ~ '^[a-z0-9-]+$'),
  name        text not null,
  holes       int  not null default 18 check (holes between 1 and 54),
  created_at  timestamptz not null default now()
);

-- ---------- Membres (direction, personnel) ----------
create table public.tenant_members (
  tenant_id  uuid not null references public.tenants(id) on delete cascade,
  user_id    uuid not null references auth.users(id) on delete cascade,
  role       text not null default 'direction' check (role in ('direction', 'staff')),
  created_at timestamptz not null default now(),
  primary key (tenant_id, user_id)
);

-- ---------- Tickets (signalements regroupés) ----------
create table public.tickets (
  id                uuid primary key default gen_random_uuid(),
  tenant_id         uuid not null references public.tenants(id) on delete cascade,
  hole              int  not null,
  category          text not null,
  urgent            boolean not null default false,
  status            text not null default 'nouveau'
                    check (status in ('nouveau', 'pris_en_compte', 'en_cours', 'resolu')),
  report_count      int  not null default 0,
  first_reported_at timestamptz not null default now(),
  last_reported_at  timestamptz not null default now(),
  resolved_at       timestamptz
);
create index tickets_open_lookup on public.tickets (tenant_id, hole, category) where status <> 'resolu';

-- ---------- Signalements individuels ----------
create table public.reports (
  id          uuid primary key,             -- fourni par le téléphone : renvoyer 2 fois ne crée pas de doublon
  tenant_id   uuid not null references public.tenants(id) on delete cascade,
  ticket_id   uuid not null references public.tickets(id) on delete cascade,
  hole        int  not null,
  category    text not null,
  description text not null default '' check (length(description) <= 2000),
  photo_path  text,
  user_id     uuid references auth.users(id) on delete set null,
  created_at  timestamptz not null default now()
);
create index reports_ticket on public.reports (ticket_id);

-- ---------- Droits ----------
create or replace function public.is_member(t uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.tenant_members m where m.tenant_id = t and m.user_id = auth.uid())
$$;

alter table public.tenants        enable row level security;
alter table public.tenant_members enable row level security;
alter table public.tickets        enable row level security;
alter table public.reports        enable row level security;

create policy "golfs visibles par tous"      on public.tenants        for select using (true);
create policy "voir ses appartenances"       on public.tenant_members for select using (user_id = auth.uid());
create policy "direction lit ses tickets"    on public.tickets        for select using (public.is_member(tenant_id));
create policy "direction modifie ses tickets" on public.tickets       for update using (public.is_member(tenant_id)) with check (public.is_member(tenant_id));
create policy "direction lit les signalements" on public.reports      for select using (public.is_member(tenant_id));

-- ---------- Envoi d'un signalement ----------
-- Regroupe avec un ticket ouvert du même golf, trou et catégorie signalé depuis moins de 30 jours.
-- "danger" ouvre toujours un nouveau ticket urgent. (La déduplication IA par similarité viendra ici.)
create or replace function public.submit_report(
  p_id uuid, p_tenant_slug text, p_hole int, p_category text,
  p_description text default '', p_photo_path text default null
) returns table (ticket_id uuid, merged boolean, report_count int)
language plpgsql security definer set search_path = '' as $$
declare
  v_tenant public.tenants;
  v_ticket uuid;
  v_merged boolean := false;
  v_existing public.reports;
begin
  select * into v_existing from public.reports r where r.id = p_id;
  if found then  -- déjà reçu (renvoi depuis la file d'attente)
    return query select t.id, true, t.report_count from public.tickets t where t.id = v_existing.ticket_id;
    return;
  end if;

  select * into v_tenant from public.tenants t where t.slug = p_tenant_slug;
  if not found then raise exception 'Golf inconnu: %', p_tenant_slug; end if;
  if p_hole < 1 or p_hole > v_tenant.holes then raise exception 'Trou invalide: %', p_hole; end if;
  if p_category !~ '^[a-z_]{1,40}$' then raise exception 'Catégorie invalide'; end if;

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

  insert into public.reports (id, tenant_id, ticket_id, hole, category, description, photo_path, user_id)
  values (p_id, v_tenant.id, v_ticket, p_hole, p_category, left(coalesce(p_description, ''), 2000), p_photo_path, auth.uid());

  update public.tickets t set report_count = t.report_count + 1, last_reported_at = now()
   where t.id = v_ticket;

  return query select t.id, v_merged, t.report_count from public.tickets t where t.id = v_ticket;
end $$;

revoke all on function public.submit_report from public;
grant execute on function public.submit_report to anon, authenticated;

-- ---------- Golf de démo ----------
insert into public.tenants (slug, name, holes) values ('vallee-verte', 'Golf de la Vallée Verte', 18);
