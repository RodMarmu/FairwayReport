-- Déduplication par IA : après l'envoi, la fonction serveur ai-dedup compare le signalement
-- aux tickets ouverts du même trou (texte + photos) et le regroupe, le sépare ou le laisse.

alter table public.reports
  add column ai_checked_at timestamptz,
  add column ai_score      real check (ai_score between 0 and 1),
  add column ai_reason     text check (length(ai_reason) <= 500);

alter table public.tickets
  add column summary text check (length(summary) <= 300);

alter table public.ticket_events drop constraint ticket_events_kind_check;
alter table public.ticket_events add constraint ticket_events_kind_check check (kind in ('statut', 'note', 'ia'));

-- Contexte pour l'IA : le signalement et les tickets ouverts candidats (même golf, même trou,
-- 30 derniers jours), avec quelques descriptions et une photo par ticket.
create or replace function public.ai_context(p_report uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  with r as (
    select r.*, t.name as tenant_name from public.reports r join public.tenants t on t.id = r.tenant_id where r.id = p_report
  )
  select jsonb_build_object(
    'report', (select jsonb_build_object('id', r.id, 'hole', r.hole, 'category', r.category, 'description', r.description,
                 'photo_path', r.photo_path, 'ticket_id', r.ticket_id, 'checked', r.ai_checked_at is not null,
                 'age_minutes', extract(epoch from now() - r.created_at) / 60, 'golf', r.tenant_name) from r),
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
        where t.tenant_id = r.tenant_id and t.hole = r.hole and t.status <> 'resolu'
          and t.last_reported_at > now() - interval '30 days'
          and (t.id = r.ticket_id or exists (select 1 from public.reports o where o.ticket_id = t.id and o.id <> p_report))
        order by ord limit 8
      ) c
    ), '[]')
  )
$$;

-- Applique la décision de l'IA.
--   p_target = id d'un ticket : le signalement est regroupé dans ce ticket.
--   p_target = null           : le signalement est un problème distinct (ticket à lui seul).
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

-- Marque un signalement comme vérifié sans changement (pas de candidat, IA indisponible…).
create or replace function public.ai_skip(p_report uuid, p_reason text)
returns void language sql security definer set search_path = '' as $$
  update public.reports set ai_checked_at = now(), ai_reason = left(p_reason, 500) where id = p_report and ai_checked_at is null
$$;

-- Uniquement la fonction serveur (clé secrète) peut appeler ces fonctions.
revoke all on function public.ai_context(uuid) from public, anon, authenticated;
revoke all on function public.ai_apply(uuid, uuid, real, text, text, boolean) from public, anon, authenticated;
revoke all on function public.ai_skip(uuid, text) from public, anon, authenticated;
grant execute on function public.ai_context(uuid) to service_role;
grant execute on function public.ai_apply(uuid, uuid, real, text, text, boolean) to service_role;
grant execute on function public.ai_skip(uuid, text) to service_role;
