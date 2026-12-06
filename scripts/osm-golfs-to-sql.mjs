#!/usr/bin/env node
// Convertit l'export Overpass des golfs (leisure=golf_course, `out tags center`) en SQL d'import.
//
// Usage : node scripts/osm-golfs-to-sql.mjs golfs-osm.json [communes.json] > annuaire-golfs.sql
// communes.json (facultatif) : https://geo.api.gouv.fr/communes?fields=nom,centre,population&format=json
// sert à donner une ville aux golfs qui n'en ont pas dans OpenStreetMap (commune la plus proche).
// Les golfs sont importés « non inscrits » (active = false). Un nouvel import met à jour nom, ville
// et position des golfs non inscrits, sans jamais toucher aux golfs inscrits.
// Données © contributeurs OpenStreetMap, licence ODbL.
import { readFileSync } from 'node:fs'

const read = (f) => JSON.parse(readFileSync(f, 'utf8').replace(/^﻿/, ''))
const fold = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
const slugify = (s) => fold(s).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60).replace(/-+$/, '')
const rad = (d) => (d * Math.PI) / 180
const km = (a, b) => {
  const h = Math.sin(rad(b[0] - a[0]) / 2) ** 2 + Math.cos(rad(a[0])) * Math.cos(rad(b[0])) * Math.sin(rad(b[1] - a[1]) / 2) ** 2
  return 2 * 6371 * Math.asin(Math.sqrt(h))
}
const q = (s) => `'${s.replaceAll("'", "''")}'`
const SKIP = /\b(mini[- ]?golf|minigolf|practice|swin ?golf|disc ?golf|foot ?golf|putting)\b/i
const RANK = { relation: 0, way: 1, node: 2 }

const golfs = []
for (const e of read(process.argv[2]).elements ?? []) {
  const t = e.tags ?? {}
  const name = (t.name || t['name:fr'] || '').trim()
  if (!name || SKIP.test(name) || t.golf === 'miniature' || t.disused || t.abandoned) continue
  const c = e.center ?? (e.lat !== undefined ? { lat: e.lat, lon: e.lon } : null)
  if (!c) continue
  const h = String(t.holes || t['golf:holes'] || '')
  const holes = /^\d+$/.test(h) && +h >= 3 && +h <= 72 ? +h : 18
  golfs.push({
    osm: `${e.type}/${e.id}`, name: name.slice(0, 120), city: (t['addr:city'] || t['is_in:city'] || '').trim().slice(0, 80),
    lat: +c.lat.toFixed(5), lng: +c.lon.toFixed(5), holes, rank: RANK[e.type] ?? 3,
  })
}

// Doublons (même golf dessiné deux fois) : on garde un seul point.
golfs.sort((a, b) => a.rank - b.rank || b.city.length - a.city.length)
const kept = []
for (const g of golfs) {
  const dup = kept.find((k) => fold(k.name) === fold(g.name) && km([k.lat, k.lng], [g.lat, g.lng]) < 2)
  if (dup) { dup.city ||= g.city; continue }
  kept.push(g)
}

// Ville manquante : commune dont le centre est le plus proche.
if (process.argv[3]) {
  const grid = new Map()
  for (const c of read(process.argv[3])) {
    if (!c.centre) continue
    const [lng, lat] = c.centre.coordinates
    const k = `${Math.round(lat * 10)},${Math.round(lng * 10)}`
    if (!grid.has(k)) grid.set(k, [])
    grid.get(k).push([lat, lng, c.nom])
  }
  for (const g of kept) {
    if (g.city) continue
    const cy = Math.round(g.lat * 10), cx = Math.round(g.lng * 10)
    let best = null, bestD = Infinity
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      for (const c of grid.get(`${cy + dy},${cx + dx}`) ?? []) {
        const d = km([c[0], c[1]], [g.lat, g.lng])
        if (d < bestD) { bestD = d; best = c }
      }
    }
    if (best) g.city = best[2].slice(0, 80)
  }
}

kept.sort((a, b) => fold(a.name).localeCompare(fold(b.name)))
const seen = new Set()
const rows = kept.map((g) => {
  const base = slugify(g.name) || 'golf'
  let slug = !seen.has(base) ? base : g.city ? `${base}-${slugify(g.city)}` : base
  for (let n = 2; seen.has(slug); n++) slug = `${base}-${n}`
  seen.add(slug)
  return `(${q(g.osm)}, ${q(slug)}, ${q(g.name)}, ${q(g.city)}, ${g.lat}, ${g.lng}, ${g.holes})`
})

console.log(`-- Annuaire des golfs de France : ${rows.length} golfs. Données © contributeurs OpenStreetMap (ODbL).
-- Importés comme « non inscrits » (active = false) ; les golfs inscrits ne sont jamais modifiés.
insert into public.tenants (osm_id, slug, name, city, lat, lng, holes, active)
select v.osm_id, v.slug, v.name, v.city, v.lat, v.lng, v.holes, false
from (values
${rows.join(',\n')}
) as v(osm_id, slug, name, city, lat, lng, holes)
where not exists (select 1 from public.tenants t where t.slug = v.slug and t.osm_id is distinct from v.osm_id)
on conflict (osm_id) do update set name = excluded.name, city = excluded.city, lat = excluded.lat, lng = excluded.lng
  where public.tenants.active = false;
select count(*) filter (where not active) as golfs_annuaire, count(*) filter (where active) as golfs_inscrits from public.tenants;`)
