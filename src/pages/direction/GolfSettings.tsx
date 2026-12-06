import { useState } from 'react'
import { useOutletContext } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { getPosition } from '../../lib/geo'
import { CONDITIONS, type Conditions } from '../../data/conditions'
import { tenantColumns, type CourseStatus, type Tenant } from '../../lib/useTenant'
import type { DirectionContext } from './DirectionLayout'

const STATUS: Record<CourseStatus, string> = { ouvert: '🟢 Ouvert', partiel: '🟠 Partiellement ouvert', ferme: '🔴 Fermé' }

export function GolfSettings() {
  const { tenant, updateTenant } = useOutletContext<DirectionContext>()
  const [d, setD] = useState({
    name: tenant.name, holes: tenant.holes, course_status: tenant.course_status, course_message: tenant.course_message,
    city: tenant.city ?? '', lat: tenant.lat?.toString() ?? '', lng: tenant.lng?.toString() ?? '',
  })
  const [cond, setCond] = useState<Conditions>(tenant.course_conditions ?? {})
  const setOne = (id: string, v: boolean | undefined) => {
    const next = { ...cond }
    if (v === undefined) delete next[id]
    else next[id] = v
    setCond(next)
  }
  const groups = [...new Set(CONDITIONS.map((c) => c.group))]
  const [locating, setLocating] = useState(false)
  const [geoMsg, setGeoMsg] = useState<string>()

  const takeMyPosition = async () => {
    setLocating(true)
    setGeoMsg(undefined)
    try {
      const p = await getPosition({ maximumAge: 0 })
      setD({ ...d, lat: p.lat.toFixed(5), lng: p.lng.toFixed(5) })
      setGeoMsg('Position relevée. Pensez à enregistrer.')
    } catch (e) {
      setGeoMsg(e instanceof Error && e.message === 'refus' ? 'Position refusée par le téléphone.' : 'Position introuvable.')
    } finally {
      setLocating(false)
    }
  }
  const num = (v: string) => (v.trim() === '' ? null : Number(v.replace(',', '.')))
  const [msg, setMsg] = useState<{ ok: boolean; text: string }>()
  const [saving, setSaving] = useState(false)

  const save = async (e: React.FormEvent) => {
    e.preventDefault()
    setSaving(true)
    setMsg(undefined)
    const { data, error } = await supabase.from('tenants')
      .update({
        name: d.name.trim(), holes: d.holes, course_status: d.course_status, course_message: d.course_message.trim(),
        city: d.city.trim(), lat: num(d.lat), lng: num(d.lng), course_conditions: cond,
      })
      .eq('id', tenant.id).select(tenantColumns()).single()
    setSaving(false)
    if (error) setMsg({ ok: false, text: error.message })
    else { updateTenant(data as unknown as Tenant); setMsg({ ok: true, text: 'Enregistré. Les joueurs voient la mise à jour.' }) }
  }

  return (
    <form className="form" onSubmit={save}>
      <div className="card">
        <h2 style={{ marginTop: 0 }}>État du parcours aujourd'hui</h2>
        <div className="chips">
          {(Object.keys(STATUS) as CourseStatus[]).map((s) => (
            <button type="button" key={s} className={`chip ${d.course_status === s ? 'on' : ''}`} onClick={() => setD({ ...d, course_status: s })}>
              {STATUS[s]}
            </button>
          ))}
        </div>
        <label htmlFor="g-msg">Message affiché aux joueurs</label>
        <input id="g-msg" maxLength={280} value={d.course_message} onChange={(e) => setD({ ...d, course_message: e.target.value })}
          placeholder="Ex. : Greens carottés, voiturettes interdites" />
      </div>
      <div className="card">
        <h2 style={{ marginTop: 0 }}>Conditions du jour</h2>
        <p className="muted small">Laissez sur « – » ce qui ne s'applique pas : rien n'est affiché aux joueurs.</p>
        {groups.map((g) => (
          <div key={g} className="cond-group">
            <h3>{g}</h3>
            {CONDITIONS.filter((c) => c.group === g).map((c) => (
              <div key={c.id} className="cond-row">
                <span className="grow">{c.icon} {c.label}</span>
                <div className="yesno" role="group" aria-label={c.label}>
                  <button type="button" className={cond[c.id] === true ? 'on yes' : ''} onClick={() => setOne(c.id, true)}>Oui</button>
                  <button type="button" className={cond[c.id] === false ? 'on no' : ''} onClick={() => setOne(c.id, false)}>Non</button>
                  <button type="button" className={cond[c.id] === undefined ? 'on' : ''} onClick={() => setOne(c.id, undefined)} aria-label="Non précisé">–</button>
                </div>
              </div>
            ))}
          </div>
        ))}
      </div>
      <div className="card">
        <h2 style={{ marginTop: 0 }}>Golf</h2>
        <label htmlFor="g-name">Nom</label>
        <input id="g-name" required maxLength={120} value={d.name} onChange={(e) => setD({ ...d, name: e.target.value })} />
        <label htmlFor="g-holes">Nombre de trous</label>
        <select id="g-holes" value={d.holes} onChange={(e) => setD({ ...d, holes: Number(e.target.value) })}>
          {[6, 9, 12, 18, 27, 36, 45, 54].map((n) => <option key={n} value={n}>{n} trous</option>)}
        </select>
        <p className="muted small">Identifiant du golf : <code>{tenant.slug}</code></p>
      </div>
      <div className="card">
        <h2 style={{ marginTop: 0 }}>Localisation</h2>
        <p className="muted small">Sert à proposer automatiquement votre golf aux joueurs qui se trouvent sur place.</p>
        <label htmlFor="g-city">Ville</label>
        <input id="g-city" className="full" maxLength={80} value={d.city} onChange={(e) => setD({ ...d, city: e.target.value })} />
        <div className="two-cols">
          <div>
            <label htmlFor="g-lat">Latitude</label>
            <input id="g-lat" className="full" inputMode="decimal" value={d.lat} onChange={(e) => setD({ ...d, lat: e.target.value })} placeholder="43.60000" />
          </div>
          <div>
            <label htmlFor="g-lng">Longitude</label>
            <input id="g-lng" className="full" inputMode="decimal" value={d.lng} onChange={(e) => setD({ ...d, lng: e.target.value })} placeholder="1.44000" />
          </div>
        </div>
        <div className="row-gap" style={{ marginTop: 10 }}>
          <button type="button" className="btn small" disabled={locating} onClick={() => void takeMyPosition()}>
            {locating ? 'Localisation…' : '📍 Utiliser ma position (au club house)'}
          </button>
          {d.lat && d.lng && (
            <a className="link small" target="_blank" rel="noreferrer"
              href={`https://www.openstreetmap.org/?mlat=${num(d.lat)}&mlon=${num(d.lng)}#map=15/${num(d.lat)}/${num(d.lng)}`}>Vérifier sur la carte</a>
          )}
        </div>
        {geoMsg && <p className="muted small">{geoMsg}</p>}
      </div>
      {msg && <p className={msg.ok ? 'ok' : 'error'}>{msg.text}</p>}
      <button className="btn block" disabled={saving}>{saving ? 'Enregistrement…' : 'Enregistrer'}</button>
    </form>
  )
}
