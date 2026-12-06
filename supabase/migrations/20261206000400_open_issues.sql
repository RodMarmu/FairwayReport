-- Problèmes déjà signalés (tickets ouverts) sur un trou : affichés au joueur pendant qu'il signale,
-- pour qu'il sache si le problème est déjà connu de la direction. Pas de texte des autres joueurs :
-- seulement la catégorie, le nombre de signalements, le statut et le résumé rédigé par l'IA.
create or replace function public.open_issues(p_tenant_slug text, p_hole int)
returns table (ticket_id uuid, category text, status text, report_count int, summary text, urgent boolean, last_reported_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select t.id, t.category, t.status, t.report_count, t.summary, t.urgent, t.last_reported_at
  from public.tickets t
  join public.tenants g on g.id = t.tenant_id and g.slug = p_tenant_slug and g.active
  where t.hole = p_hole and t.status <> 'resolu'
  order by t.urgent desc, t.report_count desc, t.last_reported_at desc
  limit 10
$$;
grant execute on function public.open_issues(text, int) to anon, authenticated;
