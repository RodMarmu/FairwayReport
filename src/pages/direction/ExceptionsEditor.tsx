import { useState } from 'react'
import { FACILITIES, fmtDay, fmtSlots, frenchHolidays, todayAtGolf, type HoursException, type Slot } from '../../data/hours'
import { TimeSelect } from './HoursEditor'

const NOTES = ['Jour férié', 'Compétition', 'Travaux', 'Intempéries', 'Inventaire', 'Événement privé']

type Draft = { from: string; to: string; facilities: string[]; closed: boolean; slots: Slot[]; note: string }
const empty = (date = todayAtGolf()): Draft => ({ from: date, to: date, facilities: ['*'], closed: true, slots: [['10:00', '16:00']], note: '' })

// Fermetures exceptionnelles et horaires spéciaux, avec les jours fériés à un toucher.
export function ExceptionsEditor({ value, onChange, facilities }: {
  value: HoursException[]; onChange: (v: HoursException[]) => void; facilities: string[]
}) {
  const [draft, setDraft] = useState<Draft>()
  const today = todayAtGolf()
  const upcoming = value.filter((e) => e.to >= today).sort((a, b) => a.from.localeCompare(b.from))
  const year = Number(today.slice(0, 4))
  const holidays = [...frenchHolidays(year), ...frenchHolidays(year + 1)]
    .filter((h) => h.date >= today && !value.some((e) => e.from <= h.date && h.date <= e.to)).slice(0, 6)
  const facs = FACILITIES.filter((f) => facilities.length === 0 || facilities.includes(f.id))
  const label = (ids: string[]) => ids.includes('*') ? 'Tout le golf' : ids.map((id) => FACILITIES.find((f) => f.id === id)?.label ?? id).join(', ')

  const toggleFac = (id: string) => {
    if (!draft) return
    if (id === '*') return setDraft({ ...draft, facilities: ['*'] })
    const cur = draft.facilities.filter((x) => x !== '*')
    const next = cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]
    setDraft({ ...draft, facilities: next.length ? next : ['*'] })
  }
  const save = () => {
    if (!draft) return
    const ex: HoursException = {
      id: crypto.randomUUID(), from: draft.from, to: draft.to < draft.from ? draft.from : draft.to,
      facilities: draft.facilities, slots: draft.closed ? [] : draft.slots, note: draft.note.trim().slice(0, 80),
    }
    onChange([...value.filter((e) => e.to >= today), ex])
    setDraft(undefined)
  }

  return (
    <div className="exceptions">
      <h3 className="tile-group">Fermetures exceptionnelles</h3>
      {upcoming.length === 0 && !draft && <p className="muted small">Aucune fermeture prévue.</p>}
      <ul className="ex-list">
        {upcoming.map((e) => (
          <li key={e.id}>
            <div className="grow">
              <strong>{fmtDay(e.from)}{e.to !== e.from ? ` → ${fmtDay(e.to)}` : ''}</strong>
              <div className="small muted">{label(e.facilities)} · {e.slots.length ? `Horaires spéciaux ${fmtSlots(e.slots)}` : 'Fermé'}{e.note ? ` · ${e.note}` : ''}</div>
            </div>
            <button type="button" className="x" aria-label="Supprimer" onClick={() => onChange(value.filter((x) => x.id !== e.id))}>✕</button>
          </li>
        ))}
      </ul>

      {draft ? (
        <div className="ex-form">
          <div className="two-cols">
            <label>Du<input type="date" value={draft.from} min={today} onChange={(e) => setDraft({ ...draft, from: e.target.value, to: draft.to < e.target.value ? e.target.value : draft.to })} /></label>
            <label>Au<input type="date" value={draft.to} min={draft.from} onChange={(e) => setDraft({ ...draft, to: e.target.value })} /></label>
          </div>
          <div className="fac-add">
            <button type="button" className={draft.facilities.includes('*') ? 'on' : ''} onClick={() => toggleFac('*')}>Tout le golf</button>
            {facs.map((f) => (
              <button key={f.id} type="button" className={draft.facilities.includes(f.id) ? 'on' : ''} onClick={() => toggleFac(f.id)}>{f.icon} {f.label}</button>
            ))}
          </div>
          <div className="seg small-seg">
            <button type="button" className={`seg-btn ${draft.closed ? 'on ferme' : ''}`} onClick={() => setDraft({ ...draft, closed: true })}>Fermé</button>
            <button type="button" className={`seg-btn ${!draft.closed ? 'on' : ''}`} onClick={() => setDraft({ ...draft, closed: false })}>Horaires spéciaux</button>
          </div>
          {!draft.closed && (
            <div className="days"><div className="slot">
              <TimeSelect value={draft.slots[0][0]} label="Ouverture" onChange={(v) => setDraft({ ...draft, slots: [[v, draft.slots[0][1]]] })} />
              <span>–</span>
              <TimeSelect value={draft.slots[0][1]} label="Fermeture" onChange={(v) => setDraft({ ...draft, slots: [[draft.slots[0][0], v]] })} />
            </div></div>
          )}
          <input className="full" placeholder="Motif (affiché aux joueurs)" maxLength={80} value={draft.note} onChange={(e) => setDraft({ ...draft, note: e.target.value })} />
          <div className="quick">
            {NOTES.map((n) => <button key={n} type="button" className={draft.note === n ? 'on' : ''} onClick={() => setDraft({ ...draft, note: n })}>{n}</button>)}
          </div>
          <div className="row-gap">
            <span className="grow" />
            <button type="button" className="link small" onClick={() => setDraft(undefined)}>Annuler</button>
            <button type="button" className="btn small" onClick={save}>Ajouter</button>
          </div>
        </div>
      ) : (
        <>
          <button type="button" className="btn ghost small" onClick={() => setDraft(empty())}>＋ Fermeture exceptionnelle</button>
          {holidays.length > 0 && (
            <>
              <p className="hint" style={{ marginTop: 10 }}>Jours fériés à venir :</p>
              <div className="quick">
                {holidays.map((h) => (
                  <button key={h.date} type="button" onClick={() => setDraft({ ...empty(h.date), note: h.name })}>🇫🇷 {h.name} · {fmtDay(h.date)}</button>
                ))}
              </div>
            </>
          )}
        </>
      )}
    </div>
  )
}
