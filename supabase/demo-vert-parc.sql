-- Démo : 30 signalements réalistes sur le Golf du Vert Parc (sur les 3 dernières semaines),
-- 7 joueurs avec pseudos, tickets regroupés, statuts variés, 2 dangers. Sans photo.
-- Relançable sans doublon (identifiants fixes). Aucune notification push n'est envoyée.
-- Pour tout effacer après la démo : voir le bloc en bas du fichier.
do $$
declare
  v_slug text := 'golf-du-vert-parc';
  v_tenant uuid;
  r record;
  v_ticket uuid;
begin
  select id into v_tenant from public.tenants where slug = v_slug and active;
  if v_tenant is null then raise exception 'Golf du Vert Parc introuvable ou non inscrit'; end if;

  -- n, joueur, jours passés, heure, trou, catégorie, description
  for r in select * from (values
    ( 1, 1, 20,  9, 3, 'bunker',       'Bunker de gauche du green presque sans sable, on tape dans la terre.'),
    ( 2, 2, 19, 10, 7, 'green',        'Grosse marque de pitch non relevée au centre du green.'),
    ( 3, 3, 19, 15, 12, 'arrosage',    'Arroseur qui fuit en continu à droite du fairway, flaque énorme.'),
    ( 4, 4, 18, 11, 5, 'signaletique', 'Le panneau de distance des 150 m est tombé.'),
    ( 5, 1, 17,  8, 14, 'arbre',       'Grosse branche cassée au milieu du fairway après le coup de vent.'),
    ( 6, 5, 16, 16, 3, 'bunker',       'Toujours pas de sable dans le bunker gauche du 3.'),
    ( 7, 6, 15, 10, 9, 'danger',       'Nid de guêpes dans le buisson à côté du départ des boules jaunes, deux joueurs piqués.'),
    ( 8, 2, 14, 14, 16, 'green',       'Zone sèche et brûlée sur l''avant du green.'),
    ( 9, 7, 13,  9, 12, 'arrosage',    'La fuite d''eau au 12 est toujours là, le fairway est inondé.'),
    (10, 3, 12, 11, 1, 'signaletique', 'Plan du trou illisible au départ, complètement délavé.'),
    (11, 4, 12, 17, 7, 'green',        'Plusieurs pitchs non relevés sur le green du 7.'),
    (12, 5, 11, 10, 18, 'bunker',      'Râteau cassé dans le bunker devant le green.'),
    (13, 1, 10,  9, 10, 'arbre',       'Arbre penché qui gêne le second coup, risque de chute.'),
    (14, 6,  9, 15, 4, 'arrosage',     'Tête d''arrosage cassée qui dépasse au bord du green.'),
    (15, 7,  8,  8, 17, 'danger',      'Trou profond sur le départ des boules blanches, risque de se tordre la cheville.'),
    (16, 2,  8, 12, 12, 'arrosage',    'Toujours de l''eau partout à droite du 12.'),
    (17, 3,  7, 10, 6, 'green',        'Dégâts de sangliers sur le tablier du green.'),
    (18, 4,  6, 16, 3, 'bunker',       'Bunker du 3 : il manque vraiment du sable.'),
    (19, 5,  6,  9, 15, 'signaletique','Piquet de hors-limite arraché à gauche.'),
    (20, 6,  5, 14, 8, 'bunker',       'Eau stagnante dans le bunker de fairway après la pluie.'),
    (21, 1,  4, 10, 6, 'green',        'Les sangliers ont encore retourné l''avant du green du 6.'),
    (22, 7,  4, 15, 11, 'arbre',       'Racines qui ressortent sur le chemin des voiturettes.'),
    (23, 2,  3,  9, 16, 'green',       'Green du 16 très sec, la balle ne tient pas.'),
    (24, 3,  3, 13, 2, 'arrosage',     'Arroseurs en marche pendant qu''on joue, en plein après-midi.'),
    (25, 4,  2, 10, 13, 'signaletique','Numéro du trou manquant sur le drapeau.'),
    (26, 5,  2, 16, 7, 'green',        'Pitchs sur le 7, il faudrait un passage du jardinier.'),
    (27, 6,  1,  9, 14, 'arbre',       'Branches tombées le long du fairway du 14.'),
    (28, 7,  1, 11, 18, 'bunker',      'Bunker du 18 mal ratissé, grosses traces de pas.'),
    (29, 1,  0,  8, 9, 'signaletique', 'Le banc au départ du 9 est cassé.'),
    (30, 2,  0, 10, 5, 'green',        'Trou de drapeau abîmé, bords effrités.')
  ) as v(n, p, days, hh, hole, cat, descr) loop
    perform public.submit_report(
      md5('fr-demo-report-' || r.n)::uuid, v_slug, r.hole, r.cat, r.descr, null,
      md5('fr-demo-player-' || r.p)::uuid);
    update public.reports set created_at = date_trunc('day', now()) - make_interval(days => r.days) + make_interval(hours => r.hh)
      where id = md5('fr-demo-report-' || r.n)::uuid;
  end loop;

  -- Pseudos des joueurs de démo
  update public.players p set pseudo = v.pseudo
  from (values (1, 'Sophie.G'), (2, 'Birdie_Tom'), (3, 'Marc du 19e'), (4, 'Eagle Léa'),
               (5, 'Paulo'), (6, 'Green Keeper Jr'), (7, 'Chloé H.')) as v(p, pseudo)
  where p.tenant_id = v_tenant and p.token = md5('fr-demo-player-' || v.p)::uuid;

  -- Dates des tickets alignées sur leurs signalements
  update public.tickets t set first_reported_at = x.first_at, last_reported_at = x.last_at
  from (select ticket_id, min(created_at) first_at, max(created_at) last_at
        from public.reports where id in (select md5('fr-demo-report-' || g)::uuid from generate_series(1, 30) g)
        group by ticket_id) x
  where t.id = x.ticket_id;

  -- Statuts et résumés de démo (seulement sur les tickets encore « nouveau »)
  for r in select * from (values
    (5,  'signaletique', 'resolu',         'Panneau des 150 m tombé.'),
    (14, 'arbre',        'resolu',         'Branche cassée au milieu du fairway.'),
    (9,  'danger',       'resolu',         'Nid de guêpes près du départ jaune : piqûres signalées.'),
    (1,  'signaletique', 'resolu',         'Plan du trou délavé au départ.'),
    (3,  'bunker',       'en_cours',       'Bunker gauche du green sans sable (3 signalements).'),
    (12, 'arrosage',     'en_cours',       'Fuite d''arroseur à droite du fairway, zone inondée.'),
    (17, 'danger',       'pris_en_compte', 'Trou profond sur le départ blanc, risque d''entorse.'),
    (6,  'green',        'pris_en_compte', 'Dégâts de sangliers sur l''avant du green.'),
    (7,  'green',        'pris_en_compte', 'Pitchs non relevés sur le green.'),
    (16, 'green',        'nouveau',        'Green sec et brûlé sur l''avant.')
  ) as v(hole, cat, status, summary) loop
    select t.id into v_ticket from public.tickets t
    join public.reports rp on rp.ticket_id = t.id and rp.id in (select md5('fr-demo-report-' || g)::uuid from generate_series(1, 30) g)
    where t.tenant_id = v_tenant and t.hole = r.hole and t.category = r.cat limit 1;
    if v_ticket is null then continue; end if;
    update public.tickets set summary = r.summary where id = v_ticket and summary is null;
    update public.tickets set status = r.status where id = v_ticket and status = 'nouveau' and r.status <> 'nouveau';
    -- dates plausibles pour l'historique
    update public.ticket_events set created_at = least(now(), (select last_reported_at from public.tickets where id = v_ticket) + interval '20 hours')
      where ticket_id = v_ticket and kind = 'statut' and created_at > now() - interval '1 minute';
    update public.tickets set resolved_at = least(now(), last_reported_at + interval '2 days') where id = v_ticket and status = 'resolu';
  end loop;
  -- Les dangers déjà traités ne doivent pas déclencher d'alerte plus tard.
  update public.tickets set alerted_at = coalesce(alerted_at, now()) where tenant_id = v_tenant and urgent;
end $$;

select status, count(*) as tickets, sum(report_count) as signalements
from public.tickets where tenant_id = (select id from public.tenants where slug = 'golf-du-vert-parc')
group by status order by 1;

-- ---------- Pour effacer la démo (décommenter et lancer) ----------
-- delete from public.tickets where id in (select ticket_id from public.reports where id in (select md5('fr-demo-report-' || g)::uuid from generate_series(1, 30) g));
-- delete from public.players where token in (select md5('fr-demo-player-' || g)::uuid from generate_series(1, 7) g);
