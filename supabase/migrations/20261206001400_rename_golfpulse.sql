-- Renommage FairwayReport → GolfPulse : messages d'erreur renvoyés aux joueurs et aux directeurs.
-- Ne change aucune donnée ni aucun droit : seules les deux fonctions sont réécrites.

create or replace function public.reports_need_active_golf() returns trigger language plpgsql set search_path = '' as $$
begin
  if not exists (select 1 from public.tenants t where t.id = new.tenant_id and t.active) then
    raise exception 'Ce golf n''utilise pas encore GolfPulse';
  end if;
  return new;
end $$;

create or replace function public.claim_golf(
  p_slug text default null, p_name text default null, p_city text default null, p_holes int default 18,
  p_lat double precision default null, p_lng double precision default null
) returns text language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := auth.uid(); v_t public.tenants; v_slug text; v_base text; i int := 1;
begin
  if v_uid is null then raise exception 'Connectez-vous d''abord'; end if;
  if (select count(*) from public.tenants t where t.claimed_by = v_uid and t.claimed_at > now() - interval '1 day') >= 3 then
    raise exception 'Trop d''inscriptions aujourd''hui : contactez-nous';
  end if;

  if p_slug is not null then
    select * into v_t from public.tenants where slug = p_slug for update;
    if not found then raise exception 'Golf introuvable'; end if;
    if exists (select 1 from public.tenant_members m where m.tenant_id = v_t.id) then
      if exists (select 1 from public.tenant_members m where m.tenant_id = v_t.id and m.user_id = v_uid) then return v_t.slug; end if;
      raise exception 'Ce golf a déjà une direction sur GolfPulse : demandez-lui de vous inviter';
    end if;
    update public.tenants set active = true, claimed_at = now(), claimed_by = v_uid,
      holes = coalesce(p_holes, holes) where id = v_t.id;
    v_slug := v_t.slug;
  else
    if p_name is null or length(trim(p_name)) not between 3 and 120 then raise exception 'Nom du golf invalide'; end if;
    if p_holes is null or p_holes not between 1 and 54 then raise exception 'Nombre de trous invalide'; end if;
    v_base := trim(both '-' from regexp_replace(public.fold(p_name), '[^a-z0-9]+', '-', 'g'));
    if v_base = '' then v_base := 'golf'; end if;
    v_slug := left(v_base, 60);
    while exists (select 1 from public.tenants t where t.slug = v_slug) loop
      i := i + 1; v_slug := left(v_base, 56) || '-' || i;
    end loop;
    insert into public.tenants (slug, name, city, holes, lat, lng, active, claimed_at, claimed_by)
    values (v_slug, trim(p_name), nullif(trim(coalesce(p_city, '')), ''), p_holes, p_lat, p_lng, true, now(), v_uid)
    returning * into v_t;
  end if;

  insert into public.tenant_members (tenant_id, user_id, role) values (v_t.id, v_uid, 'direction')
  on conflict (tenant_id, user_id) do update set role = 'direction';
  return v_slug;
end $$;
revoke all on function public.claim_golf from public, anon;
grant execute on function public.claim_golf to authenticated;
