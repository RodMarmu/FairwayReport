import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { currentSlug, selectTenant } from '../lib/useTenant'

// Arrivée depuis le QR code posé sur un départ : /t/<golf>/<trou>.
// On choisit le golf puis on ouvre le formulaire avec le trou déjà rempli (/t/<golf> seul : accueil du golf).
export function QrEntry() {
  const { slug = '', hole = '' } = useParams()
  const navigate = useNavigate()
  const [error, setError] = useState(false)

  useEffect(() => {
    const n = Number(hole)
    const target = n >= 1 && n <= 36 ? `/signaler?trou=${n}&qr=1` : '/'
    let alive = true
    const go = () => alive && navigate(target, { replace: true })
    // Hors réseau, on garde le golf déjà mémorisé s'il correspond.
    if (currentSlug() === slug && !navigator.onLine) { go(); return }
    selectTenant(slug).then(go).catch(() => {
      if (!alive) return
      if (currentSlug() === slug) go()
      else setError(true)
    })
    return () => { alive = false }
  }, [slug, hole, navigate])

  if (error) {
    return (
      <div className="empty">
        <span>🤔</span>
        Ce QR code ne correspond à aucun golf connu, ou le réseau ne passe pas.
        <Link className="btn" to="/golf">Choisir mon golf</Link>
      </div>
    )
  }
  return <p className="muted" style={{ textAlign: 'center', marginTop: 40 }}>Ouverture du formulaire…</p>
}
