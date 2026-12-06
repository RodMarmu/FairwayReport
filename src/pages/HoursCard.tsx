import { DAYS_SHORT, FACILITIES, fmtSlots, nowAtGolf, stateNow, type OpeningHours } from '../data/hours'

// Accueil joueur : ce qui est ouvert aujourd'hui, et la semaine en dépliant.
export function HoursCard({ hours }: { hours: OpeningHours }) {
  const list = FACILITIES.filter((f) => hours[f.id])
  if (!list.length) return null
  const at = nowAtGolf()
  return (
    <details className="card hours-card">
      <summary>
        <div className="row-between"><strong>🕒 Horaires aujourd'hui</strong><span className="muted small">Semaine ›</span></div>
        <div className="hours-today" style={{ marginTop: 8 }}>
          {list.map((f) => {
            const w = hours[f.id]
            const st = stateNow(w, at)
            return (
              <div key={f.id} className="hours-row">
                <span className={`dot ${st.open ? 'open' : 'closed'}`} />
                <span className="grow">{f.icon} {f.label}</span>
                <span className="when">
                  {st.open ? `Ouvert jusqu'à ${st.until!.replace(':', 'h')}` : st.next ? `Ouvre à ${st.next.replace(':', 'h')}` : fmtSlots(w[String(at.day)]) === 'Fermé' ? 'Fermé aujourd\'hui' : 'Fermé'}
                </span>
              </div>
            )
          })}
        </div>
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
