-- Catégories propres à chaque golf : [{ "id": "lac", "label": "Lac / obstacle d'eau", "icon": "🦆", "urgent": false, "hidden": false }, ...]
-- null = catégories par défaut de l'appli. « danger » reste toujours disponible (alerte immédiate).
alter table public.tenants add column categories jsonb
  check (categories is null or (jsonb_typeof(categories) = 'array' and jsonb_array_length(categories) <= 40));

-- Une catégorie marquée « urgente » par le golf rend le ticket urgent (comme « Danger immédiat »).
create or replace function public.tickets_urgent_category() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if not new.urgent and exists (
    select 1 from public.tenants g, jsonb_array_elements(coalesce(g.categories, '[]'::jsonb)) c
    where g.id = new.tenant_id and c->>'id' = new.category and (c->>'urgent')::boolean
  ) then
    new.urgent := true;
  end if;
  return new;
end $$;
create trigger tickets_urgent_category before insert on public.tickets
  for each row execute function public.tickets_urgent_category();

-- Les fonctions serveur (danger-alert, ai-dedup) lisent ces tables avec la clé service :
-- droits explicites, ce projet n'en donnant aucun par défaut.
grant select on public.reports, public.tickets, public.tenants to service_role;
