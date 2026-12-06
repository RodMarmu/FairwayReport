import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { findGolfs, type GolfHit } from '../lib/geo'
import { supabase } from '../lib/supabase'
import { useSession } from '../lib/useSession'
import { selectTenant } from '../lib/useTenant'
import { Login } from './direction/DirectionLayout'

// Inscription d'un golf par sa direction, sans intervention : choisir le golf (annuaire ou nouveau),
// se connecter par lien e-mail, puis activer. Le choix est gardé pendant l'aller-retour par e-mail.
type Choice = { slug?: string; name: string; city: string; holes: number; active?: boolean }
const KEY = 'fr.signup'

export function Signup() {
  const { session, loading } = useSession()
  const [params] = useSearchParams()
  const [choice, setChoice] = useState<Choice | null>(() => {
    try { return JSON.parse(sessionStorage.getItem(KEY) ?? localStorage.getItem(KEY) ?? 'null') } catch { return null }
  })
  const [query, setQuery] = useState('')
  const [hits, setHits] = useState<GolfHit[]>()
  const [manual, setManual] = useState(false)
  const [draft, setDraft] = useState<Choice>({ name: '', city: '', holes: 18 })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>()
  const [done, setDone] = useState<string>()

  const remember = (c: Choice | null) => {
    setChoice(c); setError(undefined)
    if (c) localStorage.setItem(KEY, JSON.stringify(c)); else localStorage.removeItem(KEY)
  }

  // Lien direct depuis la page d'un golf de l'annuaire : /inscription?golf=<slug>
  const preset = params.get('golf')
  useEffect(() => {
    if (!preset || choice) return
    supabase.from('tenants').select('slug, name, city, holes, active').eq('slug', preset).maybeSingle()
      .then(({ data }) => { if (data) remember({ slug: data.slug, name: data.name, city: data.city ?? '', holes: data.holes, active: data.active }) })
  }, [preset]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (choice || manual || query.trim().length < 2) { setHits(undefined); return }
    const t = window.setTimeout(() => { findGolfs(null, query, 8).then(setHits, () => setHits([])) }, 250)
    return () => window.clearTimeout(t)
  }, [query, choice, manual])

  const activate = async () => {
    if (!choice) return
    setBusy(true); setError(undefined)
    const { data, error } = await supabase.rpc('claim_golf', choice.slug
      ? { p_slug: choice.slug, p_holes: choice.holes }
      : { p_name: choice.name, p_city: choice.city, p_holes: choice.holes })
    setBusy(false)
    if (error) { setError(error.message); return }
    localStorage.removeItem(KEY)
    try { await selectTenant(data as string) } catch { /* le golf sera choisi plus tard */ }
    setDone(data as string)
  }

  if (done) {
    return (
      <div className="signup">
        <section className="panel center-panel">
          <div className="big-emoji">🎉</div>
          <h2>{choice?.name} est sur FairwayReport !</h2>
          <p className="muted">Vous êtes la direction du golf. Trois étapes pour bien démarrer :</p>
        </section>
        <Link to="/direction/golf" className="panel link-panel"><span className="tcard-ic">⚙️</span><span className="grow"><strong>1. Régler le golf</strong><span className="muted small">État du parcours, horaires, catégories</span></span><span className="chev">›</span></Link>
        <Link to="/direction/qr" className="panel link-panel"><span className="tcard-ic">🔳</span><span className="grow"><strong>2. Imprimer les QR codes</strong><span className="muted small">Une affiche par départ</span></span><span className="chev">›</span></Link>
        <Link to="/direction/golf" className="panel link-panel"><span className="tcard-ic">👷</span><span className="grow"><strong>3. Inviter l'équipe</strong><span className="muted small">Jardiniers, accueil, collègues de la direction</span></span><span className="chev">›</span></Link>
      </div>
    )
  }

  return (
    <div className="signup">
      <section className="panel">
        <p className="eyebrow">Inscription d'un golf</p>
        <h2>{choice ? 'Votre golf' : 'Quel golf dirigez-vous ?'}</h2>
        {!choice && !manual && (
          <>
            <input className="full" type="search" autoFocus placeholder="🔎 Nom du golf ou ville" value={query} onChange={(e) => setQuery(e.target.value)} />
            {hits && (
              <ul className="pick-list">
                {hits.map((h) => (
                  <li key={h.slug}>
                    <button type="button" onClick={() => remember({ slug: h.slug, name: h.name, city: h.city, holes: 18, active: h.active })}>
                      <strong>{h.name}</strong><span className="muted small">{h.city}{h.active ? ' · déjà sur FairwayReport' : ''}</span>
                    </button>
                  </li>
                ))}
                {hits.length === 0 && <li className="muted small">Aucun golf trouvé.</li>}
              </ul>
            )}
            <button type="button" className="link small" style={{ marginTop: 10 }} onClick={() => { setManual(true); setDraft({ ...draft, name: query }) }}>
              Mon golf n'est pas dans la liste
            </button>
          </>
        )}
        {!choice && manual && (
          <form onSubmit={(e) => { e.preventDefault(); remember({ ...draft, name: draft.name.trim(), city: draft.city.trim() }) }}>
            <label className="lbl" htmlFor="s-name">Nom du golf</label>
            <input id="s-name" className="full" required minLength={3} maxLength={120} value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
            <label className="lbl" htmlFor="s-city">Ville</label>
            <input id="s-city" className="full" maxLength={80} value={draft.city} onChange={(e) => setDraft({ ...draft, city: e.target.value })} />
            <span className="lbl">Nombre de trous</span>
            <div className="seg small-seg">
              {[9, 18, 27, 36].map((n) => <button key={n} type="button" className={`seg-btn ${draft.holes === n ? 'on' : ''}`} onClick={() => setDraft({ ...draft, holes: n })}>{n}</button>)}
            </div>
            <div className="sticky-actions" style={{ position: 'static', background: 'none' }}>
              <button type="button" className="btn ghost" onClick={() => setManual(false)}>Retour</button>
              <button className="btn">Continuer</button>
            </div>
          </form>
        )}
        {choice && (
          <>
            <div className="chosen">
              <span className="tcard-ic">⛳</span>
              <div className="grow"><strong>{choice.name}</strong><div className="muted small">{choice.city}</div></div>
              <button type="button" className="link small" onClick={() => { remember(null); setManual(false) }}>Changer</button>
            </div>
            <span className="lbl">Nombre de trous</span>
            <div className="seg small-seg">
              {[9, 18, 27, 36].map((n) => <button key={n} type="button" className={`seg-btn ${choice.holes === n ? 'on' : ''}`} onClick={() => remember({ ...choice, holes: n })}>{n}</button>)}
            </div>
          </>
        )}
      </section>

      {choice && !loading && (session ? (
        <section className="panel">
          <h2>Activer {choice.name}</h2>
          <p className="muted small">Connecté avec <strong>{session.user.email}</strong>. Ce compte deviendra la direction du golf sur FairwayReport.</p>
          {error && <p className="error">{error}</p>}
          <button type="button" className="btn block" disabled={busy} onClick={() => void activate()}>{busy ? 'Activation…' : 'Activer mon golf'}</button>
        </section>
      ) : (
        <Login title="Votre e-mail de direction" redirect="/inscription"
          intro={<p className="muted small">Nous vous envoyons un lien de connexion. Ouvrez-le sur cet appareil pour terminer l'inscription.</p>} />
      ))}
      <p className="hint center">En activant le golf, vous confirmez en faire partie de la direction.</p>
    </div>
  )
}
