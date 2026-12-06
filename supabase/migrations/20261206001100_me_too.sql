-- « Moi aussi » : un joueur confirme d'un geste un problème déjà signalé (sans ressaisir).
-- Compte comme un signalement (une seule fois par joueur et par problème).
drop function if exists public.me_too(text, uuid, uuid);
drop function if exists public.me_too(text, uuid, uuid, uuid);
-- p_id : identifiant choisi par le téléphone (pour retrouver ce signalement dans « mes signalements »).
create function public.me_too(p_tenant_slug text, p_ticket uuid, p_player_token uuid, p_id uuid)
returns table (report_count int, already boolean)
language plpgsql security definer set search_path = '' as $$
declare v_tenant uuid; v_t public.tickets; v_player public.players; n int;
begin
  select id into v_tenant from public.tenants where slug = p_tenant_slug and active;
  if v_tenant is null then raise exception 'Golf inconnu: %', p_tenant_slug; end if;
  select * into v_t from public.tickets where id = p_ticket and tenant_id = v_tenant and status <> 'resolu';
  if not found then raise exception 'Problème introuvable ou déjà résolu'; end if;
  v_player := public.ensure_player(v_tenant, p_player_token);
  if exists (select 1 from public.reports r where r.id = p_id or (r.ticket_id = p_ticket and r.player_id = v_player.id)) then
    return query select v_t.report_count, true;
    return;
  end if;
  insert into public.reports (id, tenant_id, ticket_id, hole, category, description, player_id)
  values (p_id, v_tenant, p_ticket, v_t.hole, v_t.category, '', v_player.id);
  update public.tickets t set report_count = t.report_count + 1, last_reported_at = now()
  where t.id = p_ticket returning t.report_count into n;
  return query select n, false;
end $$;
revoke all on function public.me_too from public;
grant execute on function public.me_too to anon, authenticated;
