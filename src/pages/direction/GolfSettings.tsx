import { useEffect, useRef, useState } from 'react'
import { Link, useOutletContext } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { getPosition } from '../../lib/geo'
import { CONDITIONS, isGood, type Conditions } from '../../data/conditions'
import { tenantColumns, type CourseStatus, type Tenant } from '../../lib/useTenant'
import type { DirectionContext } from './DirectionLayout'
import { HoursEditor } from './HoursEditor'
import { ExceptionsEditor } from './ExceptionsEditor'
import { CategoriesEditor } from './CategoriesEditor'
import { TeamEditor } from './TeamEditor'
import type { Category } from '../../lib/categories'
import type { HoursException, OpeningHours } from '../../data/hours'

const STATUS: { id: CourseStatus; label: string; icon: string }[] = [
  { id: 'ouvert', label: 'Ouvert', icon: '🟢' },
  { id: 'partiel', label: 'Partiel', icon: '🟠' },
  { id: 'ferme', label: 'Fermé', icon: '🔴' },
]
const QUICK_MESSAGES = [
  'Greens carottés', 'Parcours détrempé', 'Départs retardés (gel)', 'Compétition ce matin', 'Trous 10 à 18 fermés',
]
const HOLES = [9, 18, 27, 36]

type Save = 'idle' | 'saving' | 'saved' | 'error'

// Écran « Golf » de la direction : tout s'enregistre tout seul, sans bouton.
export function GolfSettings() {
  const { tenant, updateTenant, userId, has } = useOutletContext<DirectionContext>()
  const [status, setStatus] = useState(tenant.course_status)
  const [message, setMessage] = useState(tenant.course_message)
  const [cond, setCond] = useState<Conditions>(tenant.course_conditions ?? {})
  const [info, setInfo] = useState({ name: tenant.name, city: tenant.city ?? '', holes: tenant.holes })
  const [pos, setPos] = useState({ lat: tenant.lat, lng: tenant.lng })
  const [hours, setHours] = useState<OpeningHours>(tenant.opening_hours ?? {})
  const [exceptions, setExceptions] = useState<HoursException[]>(tenant.hours_exceptions ?? [])
  const [cats, setCats] = useState<Category[] | null>(tenant.categories ?? null)
  const [save, setSave] = useState<Save>('idle')
  const [error, setError] = useState<string>()
  const [locating, setLocating] = useState(false)
  const timers = useRef<Record<string, number>>({})
  const pending = useRef<Partial<Tenant>>({})

  // Regroupe les modifications rapprochées (plusieurs tuiles touchées d'affilée) en un seul enregistrement.
  const patch = (fields: Partial<Tenant>, delay = 400) => {
    pending.current = { ...pending.current, ...fields }
    setSave('saving')
    window.clearTimeout(timers.current.save)
    timers.current.save = window.setTimeout(async () => {
      const body = pending.current
      pending.current = {}
      const { data, error } = await supabase.from('tenants').update(body).eq('id', tenant.id).select(tenantColumns()).single()
      if (error) { setSave('error'); setError(error.message); return }
      setError(undefined)
      updateTenant(data as unknown as Tenant)
      setSave('saved')
      window.clearTimeout(timers.current.fade)
      timers.current.fade = window.setTimeout(() => setSave('idle'), 1800)
    }, delay)
  }
  useEffect(() => {
    const t = timers.current
    return () => Object.values(t).forEach((x) => window.clearTimeout(x))
  }, [])

  const cycle = (id: string) => {
    const v = cond[id]
    const next = { ...cond }
    if (v === undefined) next[id] = true
    else if (v === true) next[id] = false
    else delete next[id]
    setCond(next)
    navigator.vibrate?.(10)
    patch({ course_conditions: next })
  }

  const locate = async () => {
    setLocating(true)
    try {
      const p = await getPosition({ maximumAge: 0 })
      const next = { lat: +p.lat.toFixed(5), lng: +p.lng.toFixed(5) }
      setPos(next)
      patch(next, 0)
    } catch (e) {
      setError(e instanceof Error && e.message === 'refus' ? 'Position refusée par le téléphone.' : 'Position introuvable.')
    } finally {
      setLocating(false)
    }
  }

  const groups = [...new Set(CONDITIONS.map((c) => c.group))]
  const shown = Object.keys(cond).length

  return (
    <div className="golf-admin">
      <div className={`save-pill ${save}`} aria-live="polite">
        {save === 'saving' && 'Enregistrement…'}
        {save === 'saved' && '✓ Enregistré'}
        {save === 'error' && '⚠️ Non enregistré'}
      </div>
      {error && <p className="error">{error}</p>}

      <section className="panel">
        <h2>Aujourd'hui</h2>
        <div className="seg" role="radiogroup" aria-label="État du parcours">
          {STATUS.map((s) => (
            <button key={s.id} type="button" role="radio" aria-checked={status === s.id}
              className={`seg-btn ${s.id} ${status === s.id ? 'on' : ''}`}
              onClick={() => { setStatus(s.id); patch({ course_status: s.id }, 0) }}>
              <span>{s.icon}</span>{s.label}
            </button>
          ))}
        </div>
        <div className="field">
          <input value={message} maxLength={280} placeholder="Message aux joueurs (facultatif)" aria-label="Message aux joueurs"
            onChange={(e) => { setMessage(e.target.value); patch({ course_message: e.target.value.trim() }, 900) }} />
          {message && <button type="button" className="clear" aria-label="Effacer le message"
            onClick={() => { setMessage(''); patch({ course_message: '' }, 0) }}>✕</button>}
        </div>
        <div className="quick">
          {QUICK_MESSAGES.map((m) => (
            <button key={m} type="button" className={message === m ? 'on' : ''}
              onClick={() => { setMessage(m); patch({ course_message: m }, 0) }}>{m}</button>
          ))}
        </div>
      </section>

      <section className="panel">
        <div className="panel-head">
          <h2>Conditions</h2>
          <span className="muted small">{shown ? `${shown} affichée${shown > 1 ? 's' : ''} aux joueurs` : 'Rien d\'affiché'}</span>
        </div>
        <p className="hint">Touchez une tuile : <b>Oui</b> → <b>Non</b> → masquée.</p>
        {groups.map((g) => (
          <div key={g}>
            <h3 className="tile-group">{g}</h3>
            <div className="tiles">
              {CONDITIONS.filter((c) => c.group === g).map((c) => {
                const v = cond[c.id]
                const tone = v === undefined ? 'unset' : isGood(c.id, v) ? 'good' : 'bad'
                return (
                  <button key={c.id} type="button" className={`tile ${tone}`} onClick={() => cycle(c.id)}
                    title={c.label} aria-label={`${c.label} : ${v === undefined ? 'non affiché' : v ? 'oui' : 'non'}`}>
                    <span className="tile-ic">{c.icon}</span>
                    <span className="tile-label">{c.short}</span>
                    <span className="tile-state">{v === undefined ? '—' : v ? 'Oui' : 'Non'}</span>
                  </button>
                )
              })}
            </div>
          </div>
        ))}
      </section>

      <section className="panel">
        <div className="panel-head">
          <h2>Horaires d'ouverture</h2>
        </div>
        <HoursEditor value={hours} onChange={(h) => { setHours(h); patch({ opening_hours: h }, 800) }} />
        <ExceptionsEditor value={exceptions} facilities={Object.keys(hours)}
          onChange={(x) => { setExceptions(x); patch({ hours_exceptions: x }, 0) }} />
      </section>

      <section className="panel">
        <div className="panel-head">
          <h2>Catégories de signalement</h2>
          <span className="muted small">{cats ? 'Personnalisées' : 'Par défaut'}</span>
        </div>
        <CategoriesEditor value={cats} onChange={(c) => { setCats(c); patch({ categories: c }, 800) }} />
      </section>

      <section className="panel">
        <div className="panel-head">
          <h2>👷 Équipe</h2>
          <span className="muted small">Confiez les tickets au terrain</span>
        </div>
        <TeamEditor tenantId={tenant.id} userId={userId} staff={has('equipe')} />
      </section>

      <Link to="/direction/qr" className="panel link-panel">
        <span className="tcard-ic">🔳</span>
        <span className="grow"><strong>QR codes des départs</strong><span className="muted small">Affiches à imprimer : le joueur scanne et signale le bon trou</span></span>
        <span className="chev" aria-hidden>›</span>
      </Link>

      <details className="panel fold">
        <summary>
          <div className="grow">
            <h2>Fiche du golf</h2>
            <span className="muted small">{info.name} · {info.holes} trous{info.city ? ` · ${info.city}` : ''}</span>
          </div>
        </summary>
        <label className="lbl" htmlFor="g-name">Nom</label>
        <input id="g-name" className="full" maxLength={120} value={info.name}
          onChange={(e) => setInfo({ ...info, name: e.target.value })}
          onBlur={() => { if (info.name.trim() && info.name.trim() !== tenant.name) patch({ name: info.name.trim() }, 0) }} />
        <label className="lbl" htmlFor="g-city">Ville</label>
        <input id="g-city" className="full" maxLength={80} value={info.city}
          onChange={(e) => setInfo({ ...info, city: e.target.value })}
          onBlur={() => { if (info.city.trim() !== (tenant.city ?? '')) patch({ city: info.city.trim() }, 0) }} />
        <span className="lbl">Nombre de trous</span>
        <div className="seg small-seg">
          {HOLES.map((n) => (
            <button key={n} type="button" className={`seg-btn ${info.holes === n ? 'on' : ''}`}
              onClick={() => { setInfo({ ...info, holes: n }); patch({ holes: n }, 0) }}>{n}</button>
          ))}
        </div>
        <span className="lbl">Position (pour proposer le golf aux joueurs sur place)</span>
        <div className="pos-row">
          <button type="button" className="btn small" disabled={locating} onClick={() => void locate()}>
            {locating ? 'Localisation…' : '📍 Utiliser ma position'}
          </button>
          {pos.lat !== null && pos.lng !== null ? (
            <a className="link small" target="_blank" rel="noreferrer"
              href={`https://www.openstreetmap.org/?mlat=${pos.lat}&mlon=${pos.lng}#map=15/${pos.lat}/${pos.lng}`}>
              Voir sur la carte
            </a>
          ) : <span className="muted small">Aucune position</span>}
        </div>
        <p className="muted tiny">Identifiant : <code>{tenant.slug}</code></p>
      </details>
    </div>
  )
}
