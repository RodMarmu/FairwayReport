import { useEffect, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { findGolfs, type GolfHit } from '../../lib/geo'
import { supabase } from '../../lib/supabase'
import { PLANS, TRIAL_DAYS, type Plan } from '../../lib/features'

const HOLES = [6, 9, 18, 27, 36]

// Inscrire un golf soi-même (après un rendez-vous) : choisir le golf dans l'annuaire ou le créer,
// choisir l'offre et inviter la direction par e-mail.
export function AdminNewGolf() {
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const [q, setQ] = useState('')
  const [hits, setHits] = useState<GolfHit[]>([])
  const [pick, setPick] = useState<GolfHit | null>(null)
  const [manual, setManual] = useState(false)
  const [name, setName] = useState('')
  const [city, setCity] = useState('')
  const [holes, setHoles] = useState(18)
  const [email, setEmail] = useState('')
  const [plan, setPlan] = useState<Plan>('club')
  const [status, setStatus] = useState<'essai' | 'actif'>('essai')
  const [founder, setFounder] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>()

  // Arrivée depuis « Golfs les plus demandés » : golf présélectionné.
  useEffect(() => {
    const slug = params.get('golf')
    if (!slug) return
    supabase.from('tenants').select('id, slug, name, city, active').eq('slug', slug).maybeSingle()
      .then(({ data }) => { if (data) setPick({ ...(data as Omit<GolfHit, 'distance_km'>), distance_km: null }) })
  }, [params])

  useEffect(() => {
    if (pick || manual || q.trim().length < 2) { setHits([]); return }
    let alive = true
    const t = window.setTimeout(() => {
      findGolfs(null, q, 8).then((h) => { if (alive) setHits(h) }).catch(() => {})
    }, 250)
    return () => { alive = false; window.clearTimeout(t) }
  }, [q, pick, manual])

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true); setError(undefined)
    const { data, error } = await supabase.rpc('admin_open_golf', {
      p_slug: pick?.slug ?? null, p_name: pick ? null : name, p_city: pick ? null : city, p_holes: holes,
      p_director_email: email, p_plan: plan, p_status: status, p_founder: founder,
    })
    if (error) { setBusy(false); setError(error.message); return }
    const { data: t } = await supabase.from('tenants').select('id').eq('slug', data as string).maybeSingle()
    setBusy(false)
    navigate(t ? `/admin/golf/${(t as { id: string }).id}` : '/admin')
  }

  return (
    <form className="dir-page" onSubmit={submit}>
      <Link to="/admin" className="back">‹ Tableau de bord</Link>
      <section className="panel">
        <h2>Inscrire un golf</h2>
        <p className="hint">Pour un golf rencontré en rendez-vous : il est inscrit tout de suite, sans validation. La direction reçoit l'accès en se connectant avec son adresse e-mail.</p>
        {pick ? (
          <div className="admin-golf chosen">
            <span className="grow"><strong>{pick.name}</strong><span className="muted small">{pick.city}{pick.active ? ' · déjà inscrit' : ' · annuaire'}</span></span>
            <button type="button" className="link small" onClick={() => setPick(null)}>Changer</button>
          </div>
        ) : manual ? (
          <>
            <label className="lbl" htmlFor="n-name">Nom du golf</label>
            <input id="n-name" className="full" required minLength={3} maxLength={120} value={name} onChange={(e) => setName(e.target.value)} />
            <label className="lbl" htmlFor="n-city">Ville</label>
            <input id="n-city" className="full" maxLength={80} value={city} onChange={(e) => setCity(e.target.value)} />
            <button type="button" className="link small" onClick={() => setManual(false)}>Chercher dans l'annuaire</button>
          </>
        ) : (
          <>
            <label className="lbl" htmlFor="n-q">Golf (annuaire de 738 golfs)</label>
            <input id="n-q" className="full" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Nom ou ville" autoFocus />
            <ul className="admin-list">
              {hits.map((h) => (
                <li key={h.id}>
                  <button type="button" className="admin-golf pickable" onClick={() => setPick(h)}>
                    <span className="grow"><strong>{h.name}</strong><span className="muted small">{h.city}</span></span>
                    {h.active && <span className="pill pill-info">inscrit</span>}
                  </button>
                </li>
              ))}
            </ul>
            <button type="button" className="link small" onClick={() => { setManual(true); setName(q) }}>Le golf n'est pas dans l'annuaire : le créer</button>
          </>
        )}

        <span className="lbl">Nombre de trous</span>
        <div className="seg small-seg">
          {HOLES.map((n) => (
            <button key={n} type="button" className={`seg-btn ${holes === n ? 'on' : ''}`}
              onClick={() => { setHoles(n); setPlan(n <= 9 ? 'essentiel' : plan === 'essentiel' ? 'club' : plan) }}>{n}</button>
          ))}
        </div>

        <label className="lbl" htmlFor="n-mail">E-mail de la direction</label>
        <input id="n-mail" className="full" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="direction@golf.fr (facultatif, invitable plus tard)" />
      </section>

      <section className="panel">
        <h2>Offre</h2>
        <div className="seg small-seg">
          {(Object.keys(PLANS) as Plan[]).map((p) => (
            <button key={p} type="button" className={`seg-btn ${plan === p ? 'on' : ''}`} onClick={() => setPlan(p)}>{PLANS[p].label}<span>{PLANS[p].price} €</span></button>
          ))}
        </div>
        <span className="lbl">Démarrage</span>
        <div className="seg small-seg">
          <button type="button" className={`seg-btn ${status === 'essai' ? 'on' : ''}`} onClick={() => setStatus('essai')}>Essai {TRIAL_DAYS} jours</button>
          <button type="button" className={`seg-btn ${status === 'actif' ? 'on' : ''}`} onClick={() => setStatus('actif')}>Abonnement actif</button>
        </div>
        <label className="switch toggle-row">
          <input type="checkbox" checked={founder} onChange={(e) => setFounder(e.target.checked)} />
          <span className="grow"><strong>Golf fondateur</strong> <span className="muted small">· -50 % la 1re année, prix bloqué 3 ans</span></span>
        </label>
      </section>

      <div className="sticky-actions">
        {error && <p className="error">{error}</p>}
        <button className="btn block" disabled={busy || (!pick && !(manual && name.trim().length >= 3))}>{busy ? 'Inscription…' : 'Inscrire le golf'}</button>
      </div>
    </form>
  )
}
