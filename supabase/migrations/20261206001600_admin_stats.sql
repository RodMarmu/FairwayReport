-- Administration de la plateforme : statistiques par golf, tableau comparatif, gestion des administrateurs.

-- ---------- Liste des golfs : indicateurs de comparaison en plus ----------
drop function if exists public.admin_golfs();
create function public.admin_golfs()
returns table (
  id uuid, slug text, name text, city text, holes int, active boolean, from_directory boolean,
  claimed_at timestamptz, claimed_by_email text,
  plan text, status text, trial_ends_at timestamptz, started_at timestamptz, billing text, monthly_price numeric,
  founder boolean, price_locked_until date, options jsonb, notes text, validated_at timestamptz,
  features text[], directors text[], members int, players int,
  reports_30d int, reports_total int, open_tickets int, last_report_at timestamptz, recommendations int,
  resolved_30d int, active_players_30d int, median_days_90d numeric, last_team_action_at timestamptz
) language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.admin_check();
  return query
  select g.id, g.slug, g.name, g.city, g.holes, g.active, g.osm_id is not null,
         g.claimed_at, (select u.email::text from auth.users u where u.id = g.claimed_by),
         p.plan, p.status, p.trial_ends_at, p.started_at, p.billing, p.monthly_price,
         coalesce(p.founder, false), p.price_locked_until, coalesce(p.options, '{}'::jsonb), coalesce(p.notes, ''), p.validated_at,
         public.golf_features(g.id),
         array(select u.email::text from public.tenant_members m join auth.users u on u.id = m.user_id
               where m.tenant_id = g.id and m.role = 'direction' order by u.email),
         (select count(*)::int from public.tenant_members m where m.tenant_id = g.id),
         (select count(*)::int from public.players pl where pl.tenant_id = g.id),
         (select count(*)::int from public.reports r where r.tenant_id = g.id and r.created_at > now() - interval '30 days'),
         (select count(*)::int from public.reports r where r.tenant_id = g.id),
         (select count(*)::int from public.tickets t where t.tenant_id = g.id and t.status <> 'resolu'),
         (select max(r.created_at) from public.reports r where r.tenant_id = g.id),
         (select count(*)::int from public.golf_recommendations gr where gr.tenant_id = g.id),
         (select count(*)::int from public.tickets t where t.tenant_id = g.id and t.resolved_at > now() - interval '30 days'),
         (select count(distinct r.player_id)::int from public.reports r where r.tenant_id = g.id and r.created_at > now() - interval '30 days'),
         (select round((percentile_cont(0.5) within group (order by extract(epoch from t.resolved_at - t.first_reported_at) / 86400))::numeric, 1)
            from public.tickets t where t.tenant_id = g.id and t.resolved_at > now() - interval '90 days'),
         (select max(e.created_at) from public.ticket_events e where e.tenant_id = g.id and e.user_id is not null)
  from public.tenants g
  left join public.golf_plans p on p.tenant_id = g.id
  where g.active or p.tenant_id is not null or exists (select 1 from public.tenant_members m where m.tenant_id = g.id)
  order by (p.status = 'en_attente') desc nulls last, g.name;
end $$;

-- ---------- Statistiques détaillées d'un golf ----------
create or replace function public.admin_golf_stats(p_tenant uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v jsonb;
begin
  perform public.admin_check();
  select jsonb_build_object(
    -- 12 derniers mois : signalements, nouveaux problèmes, problèmes résolus
    'mois', (select jsonb_agg(jsonb_build_object('mois', to_char(m, 'YYYY-MM'),
        'signalements', (select count(*) from public.reports r where r.tenant_id = p_tenant and date_trunc('month', r.created_at) = m),
        'problemes', (select count(*) from public.tickets t where t.tenant_id = p_tenant and date_trunc('month', t.first_reported_at) = m),
        'resolus', (select count(*) from public.tickets t where t.tenant_id = p_tenant and date_trunc('month', t.resolved_at) = m)
      ) order by m)
      from generate_series(date_trunc('month', now()) - interval '11 months', date_trunc('month', now()), interval '1 month') m),
    'signalements', (select count(*) from public.reports where tenant_id = p_tenant),
    'signalements_30j', (select count(*) from public.reports where tenant_id = p_tenant and created_at > now() - interval '30 days'),
    'avec_photo_pct', (select round(100.0 * count(*) filter (where photo_path is not null) / nullif(count(*), 0)) from public.reports
                       where tenant_id = p_tenant and created_at > now() - interval '90 days'),
    'moi_aussi_90j', (select count(*) from public.reports where tenant_id = p_tenant and created_at > now() - interval '90 days'
                      and description = '' and photo_path is null and player_id is not null),
    'problemes', (select count(*) from public.tickets where tenant_id = p_tenant),
    'ouverts', (select count(*) from public.tickets where tenant_id = p_tenant and status <> 'resolu'),
    'urgents_ouverts', (select count(*) from public.tickets where tenant_id = p_tenant and status <> 'resolu' and urgent),
    'ouverts_30j_plus', (select count(*) from public.tickets where tenant_id = p_tenant and status <> 'resolu' and first_reported_at < now() - interval '30 days'),
    'resolus_90j', (select count(*) from public.tickets where tenant_id = p_tenant and resolved_at > now() - interval '90 days'),
    'nouveaux_90j', (select count(*) from public.tickets where tenant_id = p_tenant and first_reported_at > now() - interval '90 days'),
    'delai_median_j', (select round((percentile_cont(0.5) within group (order by extract(epoch from resolved_at - first_reported_at) / 86400))::numeric, 1)
                       from public.tickets where tenant_id = p_tenant and resolved_at > now() - interval '90 days'),
    'prise_en_compte_mediane_h', (select round((percentile_cont(0.5) within group (order by extract(epoch from e.first_at - t.first_reported_at) / 3600))::numeric, 1)
        from public.tickets t
        join lateral (select min(e.created_at) as first_at from public.ticket_events e where e.ticket_id = t.id and e.user_id is not null) e on e.first_at is not null
        where t.tenant_id = p_tenant and t.first_reported_at > now() - interval '90 days'),
    'categories', (select coalesce(jsonb_agg(x order by x.n desc), '[]') from (
        select category, count(*) n from public.reports where tenant_id = p_tenant and created_at > now() - interval '90 days'
        group by category order by count(*) desc limit 6) x),
    'trous', (select coalesce(jsonb_agg(x order by x.n desc), '[]') from (
        select hole, count(*) n from public.reports where tenant_id = p_tenant and created_at > now() - interval '90 days'
        group by hole order by count(*) desc limit 6) x),
    'joueurs', (select count(*) from public.players where tenant_id = p_tenant),
    'joueurs_actifs_30j', (select count(distinct player_id) from public.reports where tenant_id = p_tenant and created_at > now() - interval '30 days'),
    'joueurs_notifs', (select count(distinct pp.player_id) from public.player_push pp join public.players p on p.id = pp.player_id where p.tenant_id = p_tenant),
    'direction', (select count(*) from public.tenant_members where tenant_id = p_tenant and role = 'direction'),
    'terrain', (select count(*) from public.tenant_members where tenant_id = p_tenant and role = 'staff'),
    'invitations', (select count(*) from public.tenant_invites where tenant_id = p_tenant),
    'appareils_alerte', (select count(*) from public.push_subscriptions where tenant_id = p_tenant),
    'derniere_action_equipe', (select max(created_at) from public.ticket_events where tenant_id = p_tenant and user_id is not null),
    'actions_equipe_30j', (select count(*) from public.ticket_events where tenant_id = p_tenant and user_id is not null and created_at > now() - interval '30 days'),
    'regroupements_ia_90j', (select count(*) from public.ticket_events where tenant_id = p_tenant and kind = 'ia' and created_at > now() - interval '90 days'),
    'alertes_danger_90j', (select count(*) from public.tickets where tenant_id = p_tenant and alerted_at > now() - interval '90 days'),
    'messages_90j', (select count(*) from public.broadcasts where tenant_id = p_tenant and sent_at > now() - interval '90 days'),
    'publications', (select count(*) from public.posts where tenant_id = p_tenant and published),
    'recommandations', (select count(*) from public.golf_recommendations where tenant_id = p_tenant)
  ) into v;
  return v;
end $$;

-- ---------- Administrateurs de la plateforme ----------
create or replace function public.admin_list_admins()
returns table (user_id uuid, email text, created_at timestamptz, last_sign_in_at timestamptz, is_me boolean)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.admin_check();
  return query
  select a.user_id, u.email::text, a.created_at, u.last_sign_in_at, a.user_id = auth.uid()
  from public.platform_admins a join auth.users u on u.id = a.user_id order by a.created_at;
end $$;

-- La personne doit s'être connectée une fois sur /admin (son compte est alors créé).
create or replace function public.admin_add_admin(p_email text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_user uuid;
begin
  perform public.admin_check();
  select id into v_user from auth.users where lower(email) = lower(trim(p_email));
  if v_user is null then
    raise exception 'Aucun compte avec cette adresse : la personne doit d''abord demander un lien de connexion sur la page d''administration';
  end if;
  insert into public.platform_admins (user_id) values (v_user) on conflict do nothing;
  insert into public.admin_log (action, detail) values ('admin_ajout', jsonb_build_object('email', lower(trim(p_email))));
end $$;

create or replace function public.admin_remove_admin(p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.admin_check();
  if p_user = auth.uid() then raise exception 'Vous ne pouvez pas vous retirer vous-même'; end if;
  insert into public.admin_log (action, detail)
  select 'admin_retrait', jsonb_build_object('email', u.email) from auth.users u where u.id = p_user;
  delete from public.platform_admins where user_id = p_user;
end $$;

revoke all on function public.admin_golfs(), public.admin_golf_stats(uuid), public.admin_list_admins(),
  public.admin_add_admin(text), public.admin_remove_admin(uuid) from public, anon;
grant execute on function public.admin_golfs(), public.admin_golf_stats(uuid), public.admin_list_admins(),
  public.admin_add_admin(text), public.admin_remove_admin(uuid) to authenticated;

notify pgrst, 'reload schema';
