-- Horaires d'ouverture par installation (parcours, practice, club house…) et par jour, avec plusieurs créneaux.
-- Format : { "practice": { "1": [["08:00","19:00"]], "2": [["13:00","19:00"]], ..., "7": [] }, ... }
-- (jours ISO : 1 = lundi … 7 = dimanche ; liste vide = fermé ce jour-là).
alter table public.tenants add column opening_hours jsonb not null default '{}'::jsonb
  check (jsonb_typeof(opening_hours) = 'object');
