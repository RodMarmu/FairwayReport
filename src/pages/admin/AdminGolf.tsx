import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { selectTenant } from '../../lib/useTenant'
import { euros, FEATURES, fmtDay, FOUNDER_SEATS, PLANS, STATUS, TRIAL_DAYS, type Feature, type Plan, type PlanStatus } from '../../lib/features'
import { ADMIN_GOLF } from '../direction/DirectionLayout'
import { ACTION, fetchGolfs, fetchJournal, validateGolf, type AdminGolf, type JournalRow } from './adminApi'
import { StatusPill } from './AdminHome'
import { GolfStatsPanel } from './GolfStatsPanel'

type Form = {
  plan: Plan; status: PlanStatus; trial_ends_at: string; started_at: string; billing: 'mensuel' | 'annuel'
  monthly_price: string; founder: boolean; price_locked_until: string; options: Record<string, boolean>; notes: string
}
const day = (iso: string | null | undefined) => (iso ? iso.slice(0, 10) : '')
const plusDays = (n: number) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10)
const plusYears = (n: number) => { const d = new Date(); d.setFullYear(d.getFullYear() + n); return d.toISOString().slice(0, 10) }
// Fin de journée (heure de Paris approximée par l'heure locale du navigateur).
const endOfDay = (d: string) => (d ? new Date(`${d}T23:59:59`).toISOString() : null)

const toForm = (g: AdminGolf): Form => ({
  plan: g.plan ?? (g.holes <= 9 ? 'essentiel' : 'club'), status: g.status ?? 'essai',
  trial_ends_at: day(g.trial_ends_at), started_at: day(g.started_at), billing: g.billing ?? 'mensuel',
  monthly_price: g.monthly_price === null ? '' : String(g.monthly_price), founder: g.founder,
  price_locked_until: day(g.price_locked_until), options: g.options ?? {}, notes: g.notes ?? '',
})

/** Prix mensuel HT estimé (même calcul que l'indicateur de revenu du serveur). */
function price(f: Form): number {
  if (f.monthly_price.trim() !== '') return Number(f.monthly_price.replace(',', '.')) || 0
  const base = PLANS[f.plan].price * (f.billing === 'annuel' ? 10 / 12 : 1)
  const firstYear = !f.started_at || new Date(f.started_at).getTime() > Date.now() - 365 * 864e5
  return base * (f.founder && firstYear ? 0.5 : 1)
}

export function AdminGolf() {
  const { id } = useParams()
  const navigate = useNavigate()
  const [g, setG] = useState<AdminGolf | null>()
  const [founders, setFounders] = useState(0)
  const [f, setF] = useState<Form>()
  const [journal, setJournal] = useState<JournalRow[]>([])
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState<string>()
  const [refusing, setRefusing] = useState(false)
  const [reason, setReason] = useState('')
  const [tab, setTab] = useState<'stats' | 'offre' | 'journal'>('stats')

  const load = useCallback(async () => {
    try {
      const all = await fetchGolfs()
      const golf = all.find((x) => x.id === id) ?? null
      setG(golf); setFounders(all.filter((x) => x.founder).length)
      if (golf) { setF(toForm(golf)); setJournal(await fetchJournal(golf.id)) }
    } catch (e) { setError(e instanceof Error ? e.message : String(e)) }
  }, [id])
  useEffect(() => { void load() }, [load])

  if (error && !g) return <p className="error">{error}</p>
  if (g === undefined || (g && !f)) return <p className="muted">Chargement…</p>
  if (!g || !f) return <div className="card"><p>Golf introuvable.</p><Link to="/admin">‹ Retour</Link></div>

  const set = <K extends keyof Form>(k: K, v: Form[K]) => { setF({ ...f, [k]: v }); setSaved(false) }
  const defaults = PLANS[f.status === 'essai' ? 'club' : f.plan].features
  const isOn = (id: Feature) => (id in f.options ? f.options[id] : defaults.includes(id))
  const toggle = (id: Feature, on: boolean) => {
    const o = { ...f.options }
    if (on === defaults.includes(id)) delete o[id]; else o[id] = on
    set('options', o)
  }
  const open = f.status === 'actif' || (f.status === 'essai' && (!f.trial_ends_at || new Date(endOfDay(f.trial_ends_at)!) > new Date()))

  const save = async () => {
    setSaving(true); setError(undefined)
    const { error } = await supabase.rpc('admin_update_plan', {
      p_tenant: g.id, p_plan: f.plan, p_status: f.status,
      p_trial_ends_at: f.status === 'essai' ? endOfDay(f.trial_ends_at) : (f.trial_ends_at ? endOfDay(f.trial_ends_at) : null),
      p_started_at: f.started_at ? new Date(`${f.started_at}T12:00:00`).toISOString() : null,
      p_billing: f.billing, p_monthly_price: f.monthly_price.trim() === '' ? null : Number(f.monthly_price.replace(',', '.')),
      p_founder: f.founder, p_price_locked_until: f.price_locked_until || null, p_options: f.options, p_notes: f.notes,
    })
    setSaving(false)
    if (error) { setError(error.message); return }
    setSaved(true)
    void load()
  }

  const decide = async (approve: boolean) => {
    setSaving(true); setError(undefined)
    try {
      await validateGolf(g.id, approve, reason)
      if (approve) await load(); else navigate('/admin')
    } catch (e) { setError(e instanceof Error ? e.message : String(e)) }
    setSaving(false)
  }

  const openDirection = async () => {
    await supabase.rpc('admin_enter', { p_tenant: g.id })
    sessionStorage.setItem(ADMIN_GOLF, g.id)
    navigate('/direction')
  }
  const openPlayer = async () => {
    try { await selectTenant(g.slug); navigate('/') } catch (e) { setError(e instanceof Error ? e.message : String(e)) }
  }

  return (
    <div className="dir-page">
      <Link to="/admin" className="back">‹ Tableau de bord</Link>
      <section className="panel">
        <div className="panel-head">
          <h2>{g.name}{g.founder && <span className="founder" title="Golf fondateur"> ★</span>}</h2>
          <StatusPill g={g} />
        </div>
        <p className="muted small" style={{ margin: 0 }}>
          {g.city ? `${g.city} · ` : ''}{g.holes} trous · <code>{g.slug}</code>{g.from_directory ? ' · annuaire' : ''}
        </p>
        <p className="small">
          Direction : {g.directors.length ? g.directors.join(', ') : <em>personne (invitation en attente ou aucune)</em>}
          {g.claimed_at && <><br />Inscrit le {fmtDay(g.claimed_at)}{g.claimed_by_email ? ` par ${g.claimed_by_email}` : ''}{g.validated_at ? `, validé le ${fmtDay(g.validated_at)}` : ''}</>}
        </p>
        <div className="admin-actions wrap">
          <button className="btn small" onClick={() => void openDirection()}>🛡️ Ouvrir l'espace direction</button>
          <button className="btn small ghost" onClick={() => void openPlayer()}>📱 Voir côté joueur</button>
        </div>
      </section>

      {g.status === 'en_attente' && (
        <section className="panel plan-banner warn">
          <h2>Inscription à valider</h2>
          <p className="small">Vérifiez que {g.claimed_by_email ?? 'la personne'} dirige bien ce golf (domaine de l'adresse, appel au club). Valider démarre l'essai gratuit de {TRIAL_DAYS} jours ; les joueurs peuvent alors signaler.</p>
          {refusing ? (
            <>
              <label className="lbl" htmlFor="why">Motif du refus (pour le journal)</label>
              <input id="why" className="full" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Ex. : ne fait pas partie du golf" />
              <p className="small">Le golf redevient non inscrit et la personne perd l'accès{g.from_directory ? '' : ' ; le golf créé à la main est supprimé'}.</p>
              <div className="admin-actions">
                <button className="btn small danger-btn" disabled={saving} onClick={() => void decide(false)}>Confirmer le refus</button>
                <button className="link small" onClick={() => setRefusing(false)}>Annuler</button>
              </div>
            </>
          ) : (
            <div className="admin-actions">
              <button className="btn small" disabled={saving} onClick={() => void decide(true)}>✓ Valider l'inscription</button>
              <button className="link small danger" onClick={() => setRefusing(true)}>Refuser</button>
            </div>
          )}
        </section>
      )}

      <div className="seg small-seg admin-tabs">
        <button type="button" className={`seg-btn ${tab === 'stats' ? 'on' : ''}`} onClick={() => setTab('stats')}>Statistiques</button>
        <button type="button" className={`seg-btn ${tab === 'offre' ? 'on' : ''}`} onClick={() => setTab('offre')}>Offre et options</button>
        <button type="button" className={`seg-btn ${tab === 'journal' ? 'on' : ''}`} onClick={() => setTab('journal')}>Journal</button>
      </div>

      {tab === 'stats' && <GolfStatsPanel id={g.id} />}

      {tab === 'offre' && <>
      <section className="panel">
        <h2>Offre</h2>
        <div className="seg small-seg">
          {(Object.keys(PLANS) as Plan[]).map((p) => (
            <button key={p} type="button" className={`seg-btn ${f.plan === p ? 'on' : ''}`} onClick={() => set('plan', p)}>
              {PLANS[p].label}<span>{PLANS[p].price} €</span>
            </button>
          ))}
        </div>
        <p className="hint">{PLANS[f.plan].who}.{f.status === 'essai' ? ' Pendant l\'essai, le golf a toutes les options de l\'offre Club.' : ''}</p>

        <span className="lbl">Statut</span>
        <div className="seg small-seg">
          {(['essai', 'actif', 'suspendu', 'resilie'] as PlanStatus[]).map((s) => (
            <button key={s} type="button" className={`seg-btn ${f.status === s ? 'on' : ''}`}
              onClick={() => setF({ ...f, status: s, trial_ends_at: s === 'essai' && !f.trial_ends_at ? plusDays(TRIAL_DAYS) : f.trial_ends_at,
                started_at: s === 'actif' && !f.started_at ? plusDays(0) : f.started_at })}>
              {STATUS[s].label}
            </button>
          ))}
        </div>
        {f.status === 'en_attente' && <p className="hint">En attente de validation : utilisez les boutons ci-dessus.</p>}

        <div className="two-cols">
          <div>
            <label className="lbl" htmlFor="trial">Fin de l'essai</label>
            <input id="trial" className="full" type="date" value={f.trial_ends_at} onChange={(e) => set('trial_ends_at', e.target.value)} />
            {f.status === 'essai' && (
              <div className="quick">
                <button type="button" onClick={() => set('trial_ends_at', plusDays(TRIAL_DAYS))}>{TRIAL_DAYS} j à partir d'aujourd'hui</button>
                <button type="button" onClick={() => set('trial_ends_at', new Date(new Date(f.trial_ends_at || Date.now()).getTime() + 30 * 864e5).toISOString().slice(0, 10))}>+30 j</button>
              </div>
            )}
          </div>
          <div>
            <label className="lbl" htmlFor="start">Début de l'abonnement payant</label>
            <input id="start" className="full" type="date" value={f.started_at} onChange={(e) => set('started_at', e.target.value)} />
          </div>
        </div>

        <span className="lbl">Paiement</span>
        <div className="seg small-seg">
          <button type="button" className={`seg-btn ${f.billing === 'mensuel' ? 'on' : ''}`} onClick={() => set('billing', 'mensuel')}>Mensuel</button>
          <button type="button" className={`seg-btn ${f.billing === 'annuel' ? 'on' : ''}`} onClick={() => set('billing', 'annuel')}>Annuel (2 mois offerts)</button>
        </div>
        <label className="lbl" htmlFor="price">Prix négocié par mois HT <span className="muted">(vide = tarif)</span></label>
        <input id="price" className="full" inputMode="decimal" value={f.monthly_price} onChange={(e) => set('monthly_price', e.target.value)} placeholder={`Tarif : ${euros(price({ ...f, monthly_price: '' }))}`} />

        <label className="switch toggle-row">
          <input type="checkbox" checked={f.founder}
            onChange={(e) => setF({ ...f, founder: e.target.checked, price_locked_until: e.target.checked && !f.price_locked_until ? plusYears(3) : f.price_locked_until })} />
          <span className="grow"><strong>Golf fondateur</strong> <span className="muted small">· -50 % la 1re année, prix bloqué 3 ans, affiches offertes ({founders}/{FOUNDER_SEATS} places{g.founder ? ', celui-ci compris' : ''})</span></span>
        </label>
        {f.founder && (
          <>
            <label className="lbl" htmlFor="lock">Prix bloqué jusqu'au</label>
            <input id="lock" className="full" type="date" value={f.price_locked_until} onChange={(e) => set('price_locked_until', e.target.value)} />
          </>
        )}
        <p className="small"><strong>{f.status === 'actif' ? 'Facturé' : 'Prix une fois actif'} : {euros(Math.round(price(f) * 100) / 100)} HT par mois</strong>{f.billing === 'annuel' ? ` (${euros(Math.round(price(f) * 12))} par an)` : ''}</p>
      </section>

      <section className="panel">
        <div className="panel-head"><h2>Options</h2><span className="muted small">{open ? 'Golf ouvert' : 'Golf fermé : aucune option active'}</span></div>
        <p className="hint">Par défaut, celles de l'offre{f.status === 'essai' ? ' Club (essai)' : ` ${PLANS[f.plan].label}`}. Un réglage différent est marqué « forcé ». Le blocage est fait par le serveur.</p>
        <ul className="opt-list">
          {FEATURES.map((x) => {
            const forced = x.id in f.options
            return (
              <li key={x.id}>
                <label className="switch">
                  <input type="checkbox" checked={isOn(x.id)} onChange={(e) => toggle(x.id, e.target.checked)} />
                  <span className="grow">
                    <strong>{x.icon} {x.label}{forced && <span className="pill pill-warn forced">forcé</span>}</strong>
                    <span className="muted small">{x.hint}</span>
                  </span>
                </label>
                {forced && <button type="button" className="link small" onClick={() => toggle(x.id, defaults.includes(x.id))}>↺ offre</button>}
              </li>
            )
          })}
        </ul>
      </section>

      <section className="panel">
        <label className="lbl" htmlFor="notes" style={{ marginTop: 0 }}>Notes internes (jamais visibles du golf)</label>
        <textarea id="notes" className="full-area" rows={4} maxLength={4000} value={f.notes} onChange={(e) => set('notes', e.target.value)}
          placeholder="Contact, rendez-vous, conditions négociées…" />
      </section>

      <div className="sticky-actions">
        {error && <p className="error">{error}</p>}
        <button className="btn block" disabled={saving} onClick={() => void save()}>{saving ? 'Enregistrement…' : saved ? '✓ Enregistré' : 'Enregistrer l\'offre et les options'}</button>
      </div>
      </>}

      {tab === 'journal' && (
        <section className="panel">
          <h2>Journal du golf</h2>
          {journal.length === 0 ? <p className="muted small">Aucune action de l'administration sur ce golf.</p> : (
            <ul className="journal">
              {journal.map((j, i) => (
                <li key={i} className="small">
                  <span className="muted">{new Date(j.at).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })}</span>{' '}
                  {ACTION[j.action] ?? j.action}{j.email ? ` · ${j.email}` : ''}
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  )
}
