-- Les projets Supabase récents ne donnent plus automatiquement les droits sur les tables
-- du schéma public aux rôles de l'API : on les accorde explicitement (la RLS filtre ensuite).
grant usage on schema public to anon, authenticated;
grant select on public.tenants to anon, authenticated;
grant select on public.tenant_members to authenticated;
grant select, update on public.tickets to authenticated;
grant select on public.reports to authenticated;
grant execute on function public.is_member(uuid) to authenticated;
grant execute on function public.submit_report(uuid, text, int, text, text, text) to anon, authenticated;
