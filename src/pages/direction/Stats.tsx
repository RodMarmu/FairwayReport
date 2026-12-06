import { useEffect, useMemo, useState } from 'react'
import { useOutletContext } from 'react-router-dom'
import { categoriesOf, categoryOf } from '../../lib/categories'
import { supabase } from '../../lib/supabase'
import { Locked, type DirectionContext } from './DirectionLayout'

type R = { created_at: string; category: string; hole: number; player_id: string | null; ticket_id: string }
type T = { id: string; category: string; hole: number; status: string; first_reported_at: string; resolved_at: string | null; urgent: boolean }
const PERIODS = [{ id: 30, label: '30 jours' }, { id: 90, label: '3 mois' }, { id: 365, label: '12 mois' }]
const DAY = 864e5

const median = (xs: number[]) => {
  if (!xs.length) return null
  const s = [...xs].sort((a, b) => a - b), m = Math.floor(s.length / 2)
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}
const fmtDays = (d: number | null) => d === null ? '—' : d < 1 ? `${Math.max(1, Math.round(d * 24))} h` : `${d.toFixed(d < 10 ? 1 : 0).replace('.', ',')} j`

// Barres horizontales : une seule série (une teinte), valeur écrite au bout de la barre.
export function HBars({ rows }: { rows: { key: string; label: string; value: number; hint?: string }[] }) {
  const max = Math.max(1, ...rows.map((r) => r.value))
  if (!rows.length) return <p className="muted small">Pas encore de données.</p>
  return (
    <ul className="hbars">
      {rows.map((r) => (
        <li key={r.key} title={r.hint ?? `${r.label} : ${r.value}`}>
          <span className="hb-label">{r.label}</span>
          <span className="hb-track"><span className="hb-bar" style={{ width: `${(r.value / max) * 100}%` }} /></span>
          <span className="hb-val">{r.value}</span>
        </li>
      ))}
    </ul>
  )
}

// Colonnes par mois, avec infobulle au survol / toucher.
export function Months({ data }: { data: { key: string; label: string; value: number }[] }) {
  const [hover, setHover] = useState<number>()
  const max = Math.max(1, ...data.map((d) => d.value))
  return (
    <div className="months" role="img" aria-label={data.map((d) => `${d.label} ${d.value}`).join(', ')}>
      <div className="m-plot">
        {data.map((d, i) => (
          <button key={d.key} type="button" className={`m-col ${hover === i ? 'on' : ''}`}
            onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(undefined)} onClick={() => setHover(hover === i ? undefined : i)}>
            {hover === i && <span className="m-tip">{d.label} : <b>{d.value}</b></span>}
            <span className="m-bar" style={{ height: `${(d.value / max) * 100}%` }} />
          </button>
        ))}
      </div>
      <div className="m-axis">{data.map((d, i) => <span key={d.key}>{i % 2 === data.length % 2 ? d.label.slice(0, 3) : ''}</span>)}</div>
    </div>
  )
}

export function Stats() {
  const { has } = useOutletContext<DirectionContext>()
  if (!has('stats')) return <div className="dir-page"><Locked title="Statistiques">Délai de résolution, problèmes les plus fréquents, trous à surveiller, joueurs actifs.</Locked></div>
  return <StatsPage />
}

function StatsPage() {
  const { tenant } = useOutletContext<DirectionContext>()
  const [period, setPeriod] = useState(90)
  const [data, setData] = useState<{ reports: R[]; tickets: T[] }>()
  const [error, setError] = useState<string>()

  useEffect(() => {
    let alive = true
    const since = new Date(Date.now() - 365 * DAY).toISOString()
    Promise.all([
      supabase.from('reports').select('created_at, category, hole, player_id, ticket_id').eq('tenant_id', tenant.id).gte('created_at', since).limit(10000),
      supabase.from('tickets').select('id, category, hole, status, first_reported_at, resolved_at, urgent').eq('tenant_id', tenant.id).limit(10000),
    ]).then(([r, t]) => {
      if (!alive) return
      if (r.error || t.error) setError((r.error ?? t.error)!.message)
      else setData({ reports: r.data as R[], tickets: t.data as T[] })
    })
    return () => { alive = false }
  }, [tenant.id])

  const s = useMemo(() => {
    if (!data) return null
    const from = Date.now() - period * DAY
    const reports = data.reports.filter((r) => +new Date(r.created_at) >= from)
    const created = data.tickets.filter((t) => +new Date(t.first_reported_at) >= from)
    const resolved = data.tickets.filter((t) => t.resolved_at && +new Date(t.resolved_at) >= from)
    const delays = resolved.map((t) => (+new Date(t.resolved_at!) - +new Date(t.first_reported_at)) / DAY)
    const count = <K extends string | number>(xs: K[]) => xs.reduce((m, k) => m.set(k, (m.get(k) ?? 0) + 1), new Map<K, number>())
    const byCat = count(reports.map((r) => r.category))
    const byHole = count(reports.map((r) => r.hole))
    const cats = categoriesOf(tenant)
    const catRows = [...byCat.entries()].sort((a, b) => b[1] - a[1]).map(([id, v]) => {
      const c = categoryOf(id) ?? cats.find((x) => x.id === id)
      return { key: id, label: `${c?.icon ?? '📌'} ${c?.label ?? id}`, value: v }
    })
    const holeRows = [...byHole.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8)
      .map(([h, v]) => ({ key: String(h), label: `Trou ${h}`, value: v }))
    // Délai médian de résolution par catégorie (en jours).
    const delayRows = [...new Set(resolved.map((t) => t.category))].map((id) => {
      const d = median(resolved.filter((t) => t.category === id).map((t) => (+new Date(t.resolved_at!) - +new Date(t.first_reported_at)) / DAY))!
      const c = categoryOf(id)
      return { key: id, label: `${c?.icon ?? '📌'} ${c?.label ?? id}`, value: Math.round(d * 10) / 10, hint: `Délai médian : ${fmtDays(d)}` }
    }).sort((a, b) => b.value - a.value)
    const months = Array.from({ length: 12 }, (_, i) => {
      const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - 11 + i)
      const key = `${d.getFullYear()}-${d.getMonth()}`
      return { key, label: d.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' }),
        value: data.reports.filter((r) => { const x = new Date(r.created_at); return `${x.getFullYear()}-${x.getMonth()}` === key }).length }
    })
    return {
      reports: reports.length, created: created.length, resolved: resolved.length,
      open: data.tickets.filter((t) => t.status !== 'resolu').length,
      urgentOpen: data.tickets.filter((t) => t.status !== 'resolu' && t.urgent).length,
      median: median(delays), players: new Set(reports.map((r) => r.player_id).filter(Boolean)).size,
      catRows, holeRows, delayRows, months,
    }
  }, [data, period, tenant])

  if (error) return <p className="error">{error}</p>
  if (!s) return <p className="muted">Chargement…</p>

  return (
    <div className="stats">
      <div className="seg small-seg" role="radiogroup" aria-label="Période">
        {PERIODS.map((p) => (
          <button key={p.id} type="button" role="radio" aria-checked={period === p.id} className={`seg-btn ${period === p.id ? 'on' : ''}`}
            onClick={() => setPeriod(p.id)}>{p.label}</button>
        ))}
      </div>

      <div className="tiles-kpi">
        <div className="kpi-tile"><span>Signalements</span><strong>{s.reports}</strong><em>{s.created} nouveaux problèmes</em></div>
        <div className="kpi-tile"><span>Résolus</span><strong>{s.resolved}</strong><em>{s.created ? `${Math.round((s.resolved / s.created) * 100)} % des nouveaux` : '—'}</em></div>
        <div className="kpi-tile"><span>Délai médian</span><strong>{fmtDays(s.median)}</strong><em>du 1er signalement à la résolution</em></div>
        <div className="kpi-tile"><span>Ouverts</span><strong>{s.open}</strong><em>{s.urgentOpen ? `dont ${s.urgentOpen} urgent${s.urgentOpen > 1 ? 's' : ''}` : 'aucun urgent'}</em></div>
        <div className="kpi-tile"><span>Joueurs actifs</span><strong>{s.players}</strong><em>ont signalé sur la période</em></div>
      </div>

      <section className="panel"><h2>Signalements par mois</h2><Months data={s.months} /></section>
      <section className="panel"><h2>Par catégorie</h2><HBars rows={s.catRows} /></section>
      <section className="panel"><h2>Trous les plus signalés</h2><HBars rows={s.holeRows} /></section>
      <section className="panel">
        <h2>Délai médian de résolution</h2>
        <p className="hint">En jours, par catégorie, pour les problèmes résolus sur la période.</p>
        <HBars rows={s.delayRows} />
      </section>
    </div>
  )
}
