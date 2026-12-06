import { DAYS_SHORT, FACILITIES, fmtDay, fmtSlots, nowAtGolf, slotsOn, stateNow, todayAtGolf, type HoursException, type OpeningHours } from '../data/hours'

// Accueil joueur : ce qui est ouvert aujourd'hui (fermetures exceptionnelles comprises), et la semaine en dépliant.
export function HoursCard({ hours, exceptions }: { hours: OpeningHours; exceptions: HoursException[] }) {
  const list = FACILITIES.filter((f) => hours[f.id])
  if (!list.length) return null
  const at = nowAtGolf()
  const today = todayAtGolf()
  const in14 = todayAtGolf(new Date(Date.now() + 14 * 864e5))
  const soon = exceptions.filter((e) => e.to >= today && e.from <= in14).sort((a, b) => a.from.localeCompare(b.from))
  const facLabel = (ids: string[]) => ids.includes('*') ? 'Tout le golf' : ids.map((id) => FACILITIES.find((f) => f.id === id)?.label ?? id).join(', ')

  return (
    <details className="card hours-card">
      <summary>
        <div className="row-between"><strong>🕒 Horaires aujourd'hui</strong><span className="muted small">Semaine ›</span></div>
        <div className="hours-today" style={{ marginTop: 8 }}>
          {list.map((f) => {
            const { slots, exception } = slotsOn(hours[f.id], exceptions, f.id, today, at.day)
            const st = stateNow({ [String(at.day)]: slots }, at)
            return (
              <div key={f.id} className="hours-row">
                <span className={`dot ${st.open ? 'open' : 'closed'}`} />
                <span className="grow">{f.icon} {f.label}</span>
                <span className="when">
                  {st.open ? `Ouvert jusqu'à ${st.until!.replace(':', 'h')}` : st.next ? `Ouvre à ${st.next.replace(':', 'h')}` : slots.length === 0 ? 'Fermé aujourd\'hui' : 'Fermé'}
                  {exception?.note ? ` (${exception.note})` : ''}
                </span>
              </div>
            )
          })}
        </div>
        {soon.filter((e) => e.from > today).slice(0, 2).map((e) => (
          <div key={e.id} className="hours-alert">
            📅 {fmtDay(e.from)}{e.to !== e.from ? ` → ${fmtDay(e.to)}` : ''} : {facLabel(e.facilities)} {e.slots.length ? `ouvert ${fmtSlots(e.slots)}` : 'fermé'}{e.note ? ` · ${e.note}` : ''}
          </div>
        ))}
      </summary>
      <div className="hours-week">
        {list.map((f) => (
          <div key={f.id}>
            <strong className="small">{f.icon} {f.label}</strong>
            <table><tbody>
              {[1, 2, 3, 4, 5, 6, 7].map((d) => (
                <tr key={d} className={d === at.day ? 'today' : ''}><td>{DAYS_SHORT[d - 1]}</td><td>{fmtSlots(hours[f.id][String(d)])}</td></tr>
              ))}
            </tbody></table>
          </div>
        ))}
      </div>
    </details>
  )
}
