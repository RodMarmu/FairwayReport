import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { findGolfs, fmtKm, geoSupported, getPosition, nearby, type Coords, type GolfHit } from '../lib/geo'
import { selectTenant, useTenant } from '../lib/useTenant'
import { useOnline } from '../lib/useOnline'

const fold = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

// Met en gras les mots tapés dans le nom ou la ville.
function Highlight({ text, query }: { text: string; query: string }) {
  const words = fold(query).split(/\s+/).filter(Boolean)
  if (!words.length || !text) return <>{text}</>
  const f = fold(text)
  const mark = new Array<boolean>(text.length).fill(false)
  for (const w of words) for (let i = f.indexOf(w); i >= 0; i = f.indexOf(w, i + 1)) mark.fill(true, i, i + w.length)
  const parts: { t: string; on: boolean }[] = []
  for (let i = 0; i < text.length; i++) {
    const last = parts[parts.length - 1]
    if (last && last.on === mark[i]) last.t += text[i]
    else parts.push({ t: text[i], on: mark[i] })
  }
  return <>{parts.map((p, i) => (p.on ? <mark key={i}>{p.t}</mark> : <span key={i}>{p.t}</span>))}</>
}

type Geo = { state: 'locating' } | { state: 'ok'; pos: Coords } | { state: 'error'; message: string }

// Choix du golf : on part de la position du joueur. Un seul golf à proximité → choisi d'office
// (au premier lancement) ; plusieurs → on lui propose la liste ; aucun → les plus proches + recherche.
export function GolfPicker() {
  const tenant = useTenant()
  const online = useOnline()
  const navigate = useNavigate()
  const [geo, setGeo] = useState<Geo>({ state: geoSupported() ? 'locating' : 'error', message: '' } as Geo)
  const [hits, setHits] = useState<GolfHit[] | null>(null)
  const [query, setQuery] = useState('')
  const [error, setError] = useState<string>()
  const [choosing, setChoosing] = useState<string>()
  const firstLaunch = useRef(!tenant)
  const autoDone = useRef(false)

  const locate = () => {
    setGeo({ state: 'locating' })
    getPosition({ maximumAge: 0 })
      .then((pos) => setGeo({ state: 'ok', pos }))
      .catch((e: Error) => setGeo({ state: 'error', message: e.message === 'refus'
        ? 'Position refusée. Vous pouvez chercher votre golf par son nom ou sa ville.'
        : 'Position introuvable. Cherchez votre golf par son nom ou sa ville.' }))
  }
  useEffect(() => { if (geoSupported()) locate() }, [])

  const pos = geo.state === 'ok' ? geo.pos : null
  // Résultats au fil de la frappe ; la liste s'affiche tout de suite, puis se trie par distance
  // dès que la position arrive.
  const [searching, setSearching] = useState(false)
  useEffect(() => {
    if (!online) return
    let alive = true
    setSearching(true)
    const t = setTimeout(() => {
      findGolfs(pos, query, query ? 8 : 10)
        .then((h) => { if (alive) { setHits(h); setError(undefined) } })
        .catch(() => { if (alive) setError('Recherche indisponible pour le moment. Réessayez dans un instant.') })
        .finally(() => { if (alive) setSearching(false) })
    }, query ? 150 : 0)
    return () => { alive = false; clearTimeout(t) }
  }, [pos, query, online])

  const choose = async (slug: string) => {
    setChoosing(slug)
    try {
      await selectTenant(slug)
      navigate('/', { replace: true })
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
      setChoosing(undefined)
    }
  }

  const close = hits && !query && pos ? nearby(hits) : []
  // Premier lancement, un seul golf autour du joueur : pas besoin de lui demander.
  useEffect(() => {
    if (firstLaunch.current && !autoDone.current && close.length === 1) {
      autoDone.current = true
      void choose(close[0].slug)
    }
  })

  if (!online && !hits) {
    return <div className="card"><h2>Choisir votre golf</h2><p>Il faut du réseau pour trouver votre golf. Réessayez dès que possible.</p></div>
  }

  const list = query ? hits ?? [] : close.length > 1 ? close : hits ?? []
  const title = query ? 'Suggestions'
    : close.length > 1 ? 'Plusieurs golfs autour de vous : lequel ?'
    : close.length === 1 ? 'Vous êtes ici'
    : pos ? 'Golfs les plus proches' : 'Golfs disponibles'

  return (
    <div className="golf-picker">
      <h2>{tenant ? 'Changer de golf' : 'Bienvenue ! Où jouez-vous ?'}</h2>
      {geo.state === 'locating' && <p className="muted">📍 Recherche de votre position…</p>}
      {geo.state === 'error' && geo.message && <p className="muted small">{geo.message}</p>}

      <input type="search" placeholder="🔎 Nom du golf ou ville" value={query} onChange={(e) => setQuery(e.target.value)}
        aria-label="Rechercher un golf" autoComplete="off" enterKeyHint="search" autoFocus={geo.state === 'error'} />

      {pos && !query && hits && close.length === 0 && (
        <p className="muted small">Aucun golf FairwayReport à moins de 3 km de vous. Choisissez dans la liste ou cherchez par nom.</p>
      )}
      {(
        <>
          <h3 className="section">{title}{searching && <span className="muted small"> …</span>}</h3>
          {error && <p className="error">{error}</p>}
          {hits && !searching && list.length === 0 && <p className="muted">Aucun golf ne correspond à « {query} ».</p>}
          <ul className="golf-list">
            {list.map((g) => (
              <li key={g.id}>
                <button className={`golf-item ${tenant?.slug === g.slug ? 'on' : ''}`} disabled={!!choosing}
                  onClick={() => void choose(g.slug)}>
                  <span className="grow">
                    <strong><Highlight text={g.name} query={query} /></strong>
                    {g.active === false && <span className="tag-soon">Pas encore sur FairwayReport</span>}
                    <span className="small muted"><Highlight text={g.city} query={query} />{g.city && g.distance_km !== null ? ' · ' : ''}{fmtKm(g.distance_km)}</span>
                  </span>
                  <span aria-hidden>{choosing === g.slug ? '…' : tenant?.slug === g.slug ? '✓' : '›'}</span>
                </button>
              </li>
            ))}
          </ul>
          {close.length > 1 && !query && hits && hits.length > close.length && (
            <p className="muted small">Votre golf n'est pas dans la liste ? Cherchez-le par son nom.</p>
          )}
          {geo.state === 'error' && geoSupported() && (
            <button className="link" onClick={locate}>📍 Réessayer avec ma position</button>
          )}
        </>
      )}
      {tenant && <button className="link small" onClick={() => navigate(-1)}>Annuler</button>}
      <p className="small center"><Link to="/pro">Vous dirigez un golf ? Découvrez FairwayReport</Link></p>
      <p className="muted tiny">Annuaire des golfs © contributeurs <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a></p>
    </div>
  )
}
