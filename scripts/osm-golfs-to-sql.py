#!/usr/bin/env python3
"""Convertit l'export Overpass des golfs (leisure=golf_course, `out tags center`) en SQL d'import.

Usage : python3 scripts/osm-golfs-to-sql.py golfs-osm.json [communes.json] > supabase/seed-annuaire-golfs.sql
communes.json (facultatif, https://geo.api.gouv.fr/communes?fields=nom,centre,population&format=json) sert
à donner une ville aux golfs qui n'en ont pas dans OpenStreetMap (commune la plus proche).
Les golfs sont importés « non inscrits » (active = false). Un nouvel import met à jour nom, ville
et position des golfs non inscrits, sans toucher aux golfs inscrits.
Données © contributeurs OpenStreetMap, licence ODbL.
"""
import json, math, re, sys, unicodedata

def fold(s):
    return unicodedata.normalize('NFD', s).encode('ascii', 'ignore').decode().lower()

def slugify(s):
    return re.sub(r'-+', '-', re.sub(r'[^a-z0-9]+', '-', fold(s))).strip('-')[:60].strip('-')

def km(a, b):
    la1, lo1, la2, lo2 = map(math.radians, (a[0], a[1], b[0], b[1]))
    h = math.sin((la2 - la1) / 2) ** 2 + math.cos(la1) * math.cos(la2) * math.sin((lo2 - lo1) / 2) ** 2
    return 2 * 6371 * math.asin(math.sqrt(h))

SKIP = re.compile(r'\b(mini[- ]?golf|minigolf|practice|swin ?golf|disc ?golf|foot ?golf|putting)\b', re.I)

def q(s):
    return "'" + s.replace("'", "''") + "'"

data = json.load(open(sys.argv[1], encoding='utf-8'))
golfs = []
for e in data.get('elements', []):
    t = e.get('tags', {})
    name = (t.get('name') or t.get('name:fr') or '').strip()
    if not name or SKIP.search(name) or t.get('golf') == 'miniature' or t.get('disused') or t.get('abandoned'):
        continue
    c = e.get('center') or ({'lat': e['lat'], 'lon': e['lon']} if 'lat' in e else None)
    if not c:
        continue
    city = (t.get('addr:city') or t.get('is_in:city') or '').strip()
    holes = t.get('holes') or t.get('golf:holes') or ''
    holes = int(holes) if holes.isdigit() and 3 <= int(holes) <= 72 else 18
    golfs.append({'osm': f"{e['type']}/{e['id']}", 'name': name[:120], 'city': city[:80],
                  'lat': round(c['lat'], 5), 'lng': round(c['lon'], 5), 'holes': holes,
                  'rank': {'relation': 0, 'way': 1, 'node': 2}[e['type']]})

# Doublons (même golf dessiné deux fois, ou plusieurs parcours du même nom) : on garde un seul point.
golfs.sort(key=lambda g: (g['rank'], -len(g['city'])))
kept = []
for g in golfs:
    dup = next((k for k in kept if fold(k['name']) == fold(g['name']) and km((k['lat'], k['lng']), (g['lat'], g['lng'])) < 2), None)
    if dup:
        dup['city'] = dup['city'] or g['city']
        continue
    kept.append(g)
# Ville manquante : commune dont le centre est le plus proche.
if len(sys.argv) > 2:
    grid = {}
    for c in json.load(open(sys.argv[2], encoding='utf-8')):
        if not c.get('centre'):
            continue
        lng, lat = c['centre']['coordinates']
        grid.setdefault((round(lat * 10), round(lng * 10)), []).append((lat, lng, c['nom']))
    for g in kept:
        if g['city']:
            continue
        cy, cx = round(g['lat'] * 10), round(g['lng'] * 10)
        near = [c for dy in (-1, 0, 1) for dx in (-1, 0, 1) for c in grid.get((cy + dy, cx + dx), [])]
        if near:
            g['city'] = min(near, key=lambda c: km((c[0], c[1]), (g['lat'], g['lng'])))[2][:80]
kept.sort(key=lambda g: fold(g['name']))

seen = set()
rows = []
for g in kept:
    base = slugify(g['name']) or 'golf'
    slug = base if base not in seen else f"{base}-{slugify(g['city'])}" if g['city'] else base
    n = 2
    while slug in seen:
        slug = f"{base}-{n}"; n += 1
    seen.add(slug)
    rows.append(f"({q(g['osm'])}, {q(slug)}, {q(g['name'])}, {q(g['city'])}, {g['lat']}, {g['lng']}, {g['holes']})")

print('-- Annuaire des golfs de France : %d golfs. Données © contributeurs OpenStreetMap (ODbL).' % len(rows))
print('-- Importés comme « non inscrits » (active = false) ; les golfs inscrits ne sont jamais modifiés.')
print('insert into public.tenants (osm_id, slug, name, city, lat, lng, holes, active)')
print('select v.osm_id, v.slug, v.name, v.city, v.lat, v.lng, v.holes, false')
print('from (values')
print(',\n'.join(rows))
print(') as v(osm_id, slug, name, city, lat, lng, holes)')
print('where not exists (select 1 from public.tenants t where t.slug = v.slug and t.osm_id is distinct from v.osm_id)')
print('on conflict (osm_id) do update set name = excluded.name, city = excluded.city, lat = excluded.lat, lng = excluded.lng')
print('  where public.tenants.active = false;')
print("select count(*) filter (where not active) as golfs_annuaire, count(*) filter (where active) as golfs_inscrits from public.tenants;")
