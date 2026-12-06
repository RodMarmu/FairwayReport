-- 1) Commentaire public de la direction sur un ticket (ex. « Doit être voté en AG »), visible des joueurs.
-- 2) Conditions du parcours en oui/non (greens d'hiver, voiturettes, etc.).
-- 3) Tableau des problèmes du parcours pour l'accueil joueur.

alter table public.tickets
  add column public_note    text check (length(public_note) <= 280),
  add column public_note_at timestamptz;

-- Historique : un changement de commentaire public apparaît dans la fiche du ticket.
alter table public.ticket_events drop constraint if exists ticket_events_kind_check;
alter table public.ticket_events add constraint ticket_events_kind_check check (kind in ('statut', 'note', 'ia', 'public'));

create or replace function public.tickets_log_public_note() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.public_note is distinct from old.public_note then
    new.public_note := nullif(trim(new.public_note), '');
    new.public_note_at := case when new.public_note is null then null else now() end;
    insert into public.ticket_events (ticket_id, tenant_id, kind, note, user_id)
    values (new.id, new.tenant_id, 'public', coalesce(new.public_note, '(commentaire retiré)'), auth.uid());
  end if;
  return new;
end $$;
create trigger tickets_log_public_note before update of public_note on public.tickets
  for each row execute function public.tickets_log_public_note();

-- Conditions du jour : { "greens_hiver": true, "voiturettes": false, ... } (clé absente = non précisé).
alter table public.tenants add column course_conditions jsonb not null default '{}'::jsonb
  check (jsonb_typeof(course_conditions) = 'object');

-- Problèmes du parcours vus par les joueurs : tickets ouverts + résolus depuis 15 jours.
-- Pas de texte des joueurs : catégorie, trou, résumé, statut et commentaire de la direction.
create or replace function public.course_board(p_tenant_slug text)
returns table (ticket_id uuid, hole int, category text, status text, report_count int, summary text,
               public_note text, urgent boolean, last_reported_at timestamptz, resolved_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select t.id, t.hole, t.category, t.status, t.report_count, t.summary, t.public_note, t.urgent,
         t.last_reported_at, t.resolved_at
  from public.tickets t
  join public.tenants g on g.id = t.tenant_id and g.slug = p_tenant_slug and g.active
  where t.status <> 'resolu' or t.resolved_at > now() - interval '15 days'
  order by t.status = 'resolu', t.urgent desc, t.last_reported_at desc
  limit 200
$$;
grant execute on function public.course_board(text) to anon, authenticated;

-- « Déjà signalé » pendant le signalement : ajoute le commentaire de la direction.
drop function public.open_issues(text, int);
create function public.open_issues(p_tenant_slug text, p_hole int)
returns table (ticket_id uuid, category text, status text, report_count int, summary text, urgent boolean,
               last_reported_at timestamptz, public_note text)
language sql stable security definer set search_path = '' as $$
  select t.id, t.category, t.status, t.report_count, t.summary, t.urgent, t.last_reported_at, t.public_note
  from public.tickets t
  join public.tenants g on g.id = t.tenant_id and g.slug = p_tenant_slug and g.active
  where t.hole = p_hole and t.status <> 'resolu'
  order by t.urgent desc, t.report_count desc, t.last_reported_at desc
  limit 10
$$;
grant execute on function public.open_issues(text, int) to anon, authenticated;

-- Le suivi « mes signalements » renvoie aussi le commentaire de la direction.
drop function public.my_reports(text, uuid);
create function public.my_reports(p_tenant_slug text, p_player_token uuid)
returns table (report_id uuid, status text, report_count int, resolved_at timestamptz, public_note text)
language sql stable security definer set search_path = '' as $$
  select r.id, t.status, t.report_count, t.resolved_at, t.public_note
  from public.players p
  join public.tenants g on g.id = p.tenant_id and g.slug = p_tenant_slug
  join public.reports r on r.player_id = p.id
  join public.tickets t on t.id = r.ticket_id
  where p.token = p_player_token
  order by r.created_at desc limit 200
$$;
grant execute on function public.my_reports(text, uuid) to anon, authenticated;
