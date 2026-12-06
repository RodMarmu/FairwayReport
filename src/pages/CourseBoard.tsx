import { categoriesOf, categoryOf, type Category } from '../lib/categories'
import { useTenant } from '../lib/useTenant'
import { useBoard, type BoardItem } from '../lib/board'
import { fmtDate } from '../lib/posts'

const STATUS: Record<BoardItem['status'], { label: string; cls: string }> = {
  nouveau: { label: 'Signalé', cls: 'pill-muted' },
  pris_en_compte: { label: 'Pris en compte', cls: 'pill-info' },
  en_cours: { label: 'En cours', cls: 'pill-warn' },
  resolu: { label: 'Résolu ✓', cls: 'pill-open' },
}

// Accueil : les problèmes connus du parcours, regroupés par catégorie, avec le statut posé par la direction.
export function CourseBoard({ slug }: { slug: string }) {
  const items = useBoard(slug)
  const tenant = useTenant()
  if (!items) return null
  // Catégories du golf, plus celles d'anciens tickets (catégorie supprimée depuis).
  const cats: Category[] = [...categoriesOf(tenant)]
  for (const i of items) if (!cats.some((c) => c.id === i.category)) cats.push(categoryOf(i.category) ?? { id: i.category, label: i.category, icon: '📌' })
  const groups = cats.map((c) => ({ cat: c, list: items.filter((i) => i.category === c.id) }))
    .filter((g) => g.list.length > 0)
    // Dangers d'abord, puis les catégories avec le plus de problèmes en cours.
    .sort((a, b) => Number(!!b.cat.urgent) - Number(!!a.cat.urgent)
      || b.list.filter((i) => i.status !== 'resolu').length - a.list.filter((i) => i.status !== 'resolu').length)
  const open = items.filter((i) => i.status !== 'resolu').length

  return (
    <section className="board">
      <h2>Le parcours en ce moment</h2>
      {groups.length === 0
        ? <p className="muted">Aucun problème signalé en ce moment. 👌</p>
        : <p className="muted small">{open} problème{open > 1 ? 's' : ''} en cours de suivi par la direction.</p>}
      {groups.map(({ cat, list }) => {
        const pending = list.filter((i) => i.status !== 'resolu')
        const done = list.length - pending.length
        return (
          <details key={cat.id} open={pending.length > 0 && groups.length <= 3}>
            <summary>
              <span className="ic">{cat.icon}</span>
              <span className="grow"><strong>{cat.label}</strong></span>
              <span className="counts">
                {pending.length > 0 && <span className={`pill ${cat.urgent ? 'pill-crit' : 'pill-warn'}`}>{pending.length} en cours</span>}
                {done > 0 && <span className="pill pill-open">{done} résolu{done > 1 ? 's' : ''}</span>}
              </span>
            </summary>
            <ul>
              {list.map((i) => (
                <li key={i.ticket_id}>
                  <div className="row-between">
                    <span><strong>Trou {i.hole}</strong>{i.summary ? ` · ${i.summary}` : ''}</span>
                    <span className={`pill ${STATUS[i.status].cls}`}>{STATUS[i.status].label}</span>
                  </div>
                  <span className="muted small">
                    {i.report_count} signalement{i.report_count > 1 ? 's' : ''} ·{' '}
                    {i.status === 'resolu' && i.resolved_at ? `résolu le ${fmtDate(i.resolved_at)}` : `dernier le ${fmtDate(i.last_reported_at)}`}
                  </span>
                  {i.public_note && <div className="small public-msg">💬 La direction : {i.public_note}</div>}
                </li>
              ))}
            </ul>
          </details>
        )
      })}
    </section>
  )
}
