-- Facultatif : ajoute un second golf de test pour essayer le choix du golf quand plusieurs sont proches.
-- 1) Renseignez d'abord la position de votre golf dans Direction → Golf (« Utiliser ma position »).
-- 2) Exécutez ce script : il crée « Golf de test (voisin) » à environ 1 km de votre golf.
-- Pour le supprimer ensuite : delete from public.tenants where slug = 'golf-test-voisin';
insert into public.tenants (slug, name, holes, city, lat, lng)
select 'golf-test-voisin', 'Golf de test (voisin)', 9, 'Test', lat + 0.009, lng
from public.tenants where slug = 'vallee-verte' and lat is not null
on conflict (slug) do nothing
returning name, lat, lng;
