import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { findGolfs, geoGranted, getPosition, nearby, type GolfHit } from '../lib/geo'
import { selectTenant, useTenant } from '../lib/useTenant'

const DISMISS = 'fr.nearby.dismissed'

// Au lancement, si le joueur a déjà autorisé sa position et qu'il se trouve sur un autre golf
// que celui choisi, on lui propose de changer (un golf) ou de choisir (plusieurs golfs).
export function NearbyGolfBanner() {
  const tenant = useTenant()
  const [close, setClose] = useState<GolfHit[]>([])

  useEffect(() => {
    if (!tenant || sessionStorage.getItem(DISMISS) || !navigator.onLine) return
    let alive = true
    ;(async () => {
      if (!(await geoGranted())) return
      const pos = await getPosition({ maximumAge: 10 * 60_000 })
      const hits = nearby(await findGolfs(pos, '', 10))
      if (alive && hits.length && !hits.some((h) => h.slug === tenant.slug)) setClose(hits)
    })().catch(() => {})
    return () => { alive = false }
  }, [tenant?.slug]) // eslint-disable-line react-hooks/exhaustive-deps

  if (!tenant || close.length === 0) return null
  const dismiss = () => { sessionStorage.setItem(DISMISS, '1'); setClose([]) }
  return (
    <div className="card nearby">
      <span className="ic">📍</span>
      <div className="grow">
        {close.length === 1
          ? <><strong>Vous êtes au {close[0].name} ?</strong><div className="small">Vos signalements iront à ce golf.</div></>
          : <><strong>{close.length} golfs autour de vous</strong><div className="small">Choisissez celui où vous jouez.</div></>}
      </div>
      {close.length === 1
        ? <button className="btn small" onClick={() => void selectTenant(close[0].slug).then(dismiss)}>Changer</button>
        : <Link className="btn small" to="/golf" onClick={dismiss}>Choisir</Link>}
      <button className="link small" onClick={dismiss} aria-label="Ignorer">✕</button>
    </div>
  )
}
