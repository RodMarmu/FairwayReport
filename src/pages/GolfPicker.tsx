import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { findGolfs, fmtKm, geoSupported, getPosition, nearby, type Coords, type GolfHit } from '../lib/geo'
import { selectTenant, useTenant } from '../lib/useTenant'
import { useOnline } from '../lib/useOnline'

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
  useEffect(() => {
    if (geo.state === 'locating' || !online) return
    let alive = true
    const t = setTimeout(() => {
      findGolfs(pos, query, 10)
        .then((h) => { if (alive) { setHits(h); setError(undefined) } })
        .catch((e: Error) => { if (alive) setError(e.message) })
    }, query ? 300 : 0)
    return () => { alive = false; clearTimeout(t) }
  }, [geo.state, pos, query, online])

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

  const close = hits && !query ? nearby(hits) : []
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
  const title = query ? 'Résultats'
    : close.length > 1 ? 'Plusieurs golfs autour de vous : lequel ?'
    : close.length === 1 ? 'Vous êtes ici'
    : pos ? 'Golfs les plus proches' : 'Golfs'

  return (
    <div className="golf-picker">
      <h2>{tenant ? 'Changer de golf' : 'Bienvenue ! Où jouez-vous ?'}</h2>
      {geo.state === 'locating' && <p className="muted">📍 Recherche de votre position…</p>}
      {geo.state === 'error' && geo.message && <p className="muted small">{geo.message}</p>}

      <input type="search" placeholder="🔎 Nom du golf ou ville" value={query} onChange={(e) => setQuery(e.target.value)}
        aria-label="Rechercher un golf" />

      {geo.state !== 'locating' && (
        <>
          <h3 className="section">{title}</h3>
          {error && <p className="error">{error}</p>}
          {hits && list.length === 0 && <p className="muted">Aucun golf trouvé.</p>}
          <ul className="golf-list">
            {list.map((g) => (
              <li key={g.id}>
                <button className={`golf-item ${tenant?.slug === g.slug ? 'on' : ''}`} disabled={!!choosing}
                  onClick={() => void choose(g.slug)}>
                  <span className="grow">
                    <strong>{g.name}</strong>
                    <span className="small muted">{[g.city, fmtKm(g.distance_km)].filter(Boolean).join(' · ')}</span>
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
    </div>
  )
}
