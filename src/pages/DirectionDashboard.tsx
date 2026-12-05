import { useReports } from '../lib/reports'
import { CATEGORIES } from '../data/demo'

// Ébauche du back office direction (mobile friendly). Les vraies données et la
// déduplication IA arriveront avec le backend ; ici on regroupe naïvement par trou + catégorie.
export function DirectionDashboard() {
  const reports = useReports()
  const groups = new Map<string, { hole: number; category: string; count: number }>()
  for (const r of reports) {
    const k = `${r.hole}-${r.category}`
    const g = groups.get(k) ?? { hole: r.hole, category: r.category, count: 0 }
    g.count++
    groups.set(k, g)
  }
  const tickets = [...groups.values()].sort((a, b) => b.count - a.count)

  return (
    <>
      <h2>Tableau de bord</h2>
      <div className="kpis">
        <div className="card kpi"><div className="muted small">Signalements</div><strong>{reports.length}</strong></div>
        <div className="card kpi"><div className="muted small">Tickets ouverts</div><strong>{tickets.length}</strong></div>
      </div>
      <h2>Tickets</h2>
      {tickets.length === 0 ? (
        <p className="muted">Aucun ticket.</p>
      ) : (
        <ul className="list">
          {tickets.map((t) => {
            const cat = CATEGORIES.find((c) => c.id === t.category)
            return (
              <li key={`${t.hole}-${t.category}`} className={`card row ${cat?.urgent ? 'urgent' : ''}`}>
                <span className="ic">{cat?.icon}</span>
                <div className="grow"><strong>Trou {t.hole} · {cat?.label}</strong></div>
                <span className="count" title="Nombre de joueurs ayant signalé">×{t.count}</span>
              </li>
            )
          })}
        </ul>
      )}
    </>
  )
}
