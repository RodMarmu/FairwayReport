-- Le tableau de bord direction se met à jour en direct à chaque nouveau signalement.
alter publication supabase_realtime add table public.tickets;
