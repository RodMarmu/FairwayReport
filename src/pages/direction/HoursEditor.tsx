import { useState } from 'react'
import { DAYS_SHORT, defaultWeek, FACILITIES, type OpeningHours, type Slot, type Week } from '../../data/hours'

// Heures au quart d'heure, de 5h à minuit (liste native : roue sur mobile, toujours en 24 h).
const TIMES = Array.from({ length: 77 }, (_, i) => {
  const m = 5 * 60 + i * 15
  return `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
})
export function TimeSelect({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) {
  const options = TIMES.includes(value) ? TIMES : [value, ...TIMES]
  return (
    <select className="time" value={value} aria-label={label} onChange={(e) => onChange(e.target.value)}>
      {options.map((t) => <option key={t} value={t}>{t.replace(':', 'h')}</option>)}
    </select>
  )
}

// Nouveau créneau : coupe la journée pour la pause de midi (08h–19h → 08h–12h + 14h–19h),
// sinon ajoute un créneau en soirée.
function addSlot(slots: Slot[]): Slot[] {
  if (!slots.length) return [['08:00', '19:00']]
  const [a, b] = slots[slots.length - 1]
  if (a < '12:00' && b > '14:00') return [...slots.slice(0, -1), [a, '12:00'], ['14:00', b]]
  return [...slots, [b < '22:00' ? b : '20:00', '22:00']]
}

// Horaires par installation : un onglet par installation, une ligne par jour, plusieurs créneaux possibles.
export function HoursEditor({ value, onChange }: { value: OpeningHours; onChange: (v: OpeningHours) => void }) {
  const used = FACILITIES.filter((f) => value[f.id])
  const unused = FACILITIES.filter((f) => !value[f.id])
  const [sel, setSel] = useState<string | undefined>(used[0]?.id)
  const [adding, setAdding] = useState(false)
  const current = sel && value[sel] ? sel : used[0]?.id
  const week = current ? value[current] : undefined

  const setWeek = (w: Week) => current && onChange({ ...value, [current]: w })
  const setDay = (d: number, slots: Slot[]) => week && setWeek({ ...week, [String(d)]: slots })
  const add = (id: string) => { onChange({ ...value, [id]: defaultWeek() }); setSel(id); setAdding(false) }
  const remove = () => {
    if (!current) return
    const next = { ...value }
    delete next[current]
    onChange(next)
    setSel(undefined)
  }
  const copyToAll = (d: number) => week && setWeek(Object.fromEntries([1, 2, 3, 4, 5, 6, 7].map((x) => [String(x), week[String(d)] ?? []])))

  return (
    <div className="hours">
      <div className="fac-tabs">
        {used.map((f) => (
          <button key={f.id} type="button" className={current === f.id ? 'on' : ''} onClick={() => { setSel(f.id); setAdding(false) }}>
            {f.icon} {f.label}
          </button>
        ))}
        {unused.length > 0 && <button type="button" className="add" onClick={() => setAdding(!adding)}>＋ Ajouter</button>}
      </div>
      {adding && (
        <div className="fac-add">
          {unused.map((f) => <button key={f.id} type="button" onClick={() => add(f.id)}>{f.icon} {f.label}</button>)}
        </div>
      )}
      {!week && !adding && <p className="muted small">Aucun horaire. Ajoutez le parcours, le practice, le club house…</p>}
      {week && (
        <>
          <ul className="days">
            {[1, 2, 3, 4, 5, 6, 7].map((d) => {
              const slots = week[String(d)] ?? []
              return (
                <li key={d} className={slots.length ? '' : 'closed'}>
                  <span className="day">{DAYS_SHORT[d - 1]}</span>
                  <div className="slots">
                    {slots.length === 0 && <span className="closed-label">Fermé</span>}
                    {slots.map((s, i) => (
                      <span key={i} className="slot">
                        <TimeSelect value={s[0]} label={`${DAYS_SHORT[d - 1]} ouverture`}
                          onChange={(v) => setDay(d, slots.map((x, j) => (j === i ? [v, x[1]] : x)))} />
                        <span>–</span>
                        <TimeSelect value={s[1]} label={`${DAYS_SHORT[d - 1]} fermeture`}
                          onChange={(v) => setDay(d, slots.map((x, j) => (j === i ? [x[0], v] : x)))} />
                        <button type="button" className="x" aria-label="Retirer ce créneau" onClick={() => setDay(d, slots.filter((_, j) => j !== i))}>✕</button>
                      </span>
                    ))}
                  </div>
                  <div className="day-actions">
                    <button type="button" title="Ajouter un créneau" aria-label="Ajouter un créneau"
                      onClick={() => setDay(d, addSlot(slots))}>＋</button>
                    <button type="button" title="Copier sur tous les jours" aria-label="Copier sur tous les jours" onClick={() => copyToAll(d)}>⇊</button>
                  </div>
                </li>
              )
            })}
          </ul>
          <div className="row-between">
            <span className="muted tiny">＋ ajoute un créneau (ex. fermé le midi) · ⇊ copie la journée sur toute la semaine</span>
            <button type="button" className="link small" onClick={remove}>Retirer</button>
          </div>
        </>
      )}
    </div>
  )
}

