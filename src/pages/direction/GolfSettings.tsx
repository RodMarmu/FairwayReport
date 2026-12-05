import { useState } from 'react'
import { useOutletContext } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { setTenant, type CourseStatus, type Tenant } from '../../lib/useTenant'
import type { DirectionContext } from './DirectionLayout'

const STATUS: Record<CourseStatus, string> = { ouvert: '🟢 Ouvert', partiel: '🟠 Partiellement ouvert', ferme: '🔴 Fermé' }

export function GolfSettings() {
  const { tenant } = useOutletContext<DirectionContext>()
  const [d, setD] = useState({ name: tenant.name, holes: tenant.holes, course_status: tenant.course_status, course_message: tenant.course_message })
  const [msg, setMsg] = useState<{ ok: boolean; text: string }>()
  const [saving, setSaving] = useState(false)

  const save = async (e: React.FormEvent) => {
    e.preventDefault()
    setSaving(true)
    setMsg(undefined)
    const { data, error } = await supabase.from('tenants')
      .update({ name: d.name.trim(), holes: d.holes, course_status: d.course_status, course_message: d.course_message.trim() })
      .eq('id', tenant.id).select('id, slug, name, holes, course_status, course_message').single()
    setSaving(false)
    if (error) setMsg({ ok: false, text: error.message })
    else { setTenant(data as Tenant); setMsg({ ok: true, text: 'Enregistré. Les joueurs voient la mise à jour.' }) }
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
        <h2 style={{ marginTop: 0 }}>Golf</h2>
        <label htmlFor="g-name">Nom</label>
        <input id="g-name" required maxLength={120} value={d.name} onChange={(e) => setD({ ...d, name: e.target.value })} />
        <label htmlFor="g-holes">Nombre de trous</label>
        <select id="g-holes" value={d.holes} onChange={(e) => setD({ ...d, holes: Number(e.target.value) })}>
          {[6, 9, 12, 18, 27, 36, 45, 54].map((n) => <option key={n} value={n}>{n} trous</option>)}
        </select>
        <p className="muted small">Identifiant du golf : <code>{tenant.slug}</code></p>
      </div>
      {msg && <p className={msg.ok ? 'ok' : 'error'}>{msg.text}</p>}
      <button className="btn block" disabled={saving}>{saving ? 'Enregistrement…' : 'Enregistrer'}</button>
    </form>
  )
}
