import { useCallback, useEffect, useState } from 'react'
import { Link, useOutletContext } from 'react-router-dom'
import { categoryOf } from '../../data/demo'
import { supabase } from '../../lib/supabase'
import type { DirectionContext } from './DirectionLayout'
import { AlertsCard } from './AlertsCard'

export type Status = 'nouveau' | 'pris_en_compte' | 'en_cours' | 'resolu'
export const STATUS_LABEL: Record<Status, string> = {
  nouveau: 'Nouveau', pris_en_compte: 'Pris en compte', en_cours: 'En cours', resolu: 'Résolu',
}
export type Ticket = {
  id: string; hole: number; category: string; urgent: boolean; status: Status
  report_count: number; first_reported_at: string; last_reported_at: string; summary: string | null
  public_note?: string | null
}

export function StatusSelect({ value, onChange }: { value: Status; onChange: (s: Status) => void }) {
  return (
    <select className={`status s-${value}`} value={value} onChange={(e) => onChange(e.target.value as Status)} aria-label="Statut">
      {Object.entries(STATUS_LABEL).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
    </select>
  )
}

export function Tickets() {
  const { tenant } = useOutletContext<DirectionContext>()
  const [tickets, setTickets] = useState<Ticket[] | null>(null)
  const [error, setError] = useState<string>()
  const [filter, setFilter] = useState<'ouverts' | 'urgents' | 'resolus'>('ouverts')

  const load = useCallback(async () => {
    const { data, error } = await supabase.from('tickets')
      .select('id, hole, category, urgent, status, report_count, first_reported_at, last_reported_at, summary, public_note')
      .eq('tenant_id', tenant.id)
      .order('urgent', { ascending: false })
      .order('report_count', { ascending: false })
      .order('last_reported_at', { ascending: false })
    if (error) setError(error.message)
    else { setError(undefined); setTickets(data as Ticket[]) }
  }, [tenant.id])

  useEffect(() => {
    void load()
    const ch = supabase.channel('tickets')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'tickets', filter: `tenant_id=eq.${tenant.id}` }, () => void load())
      .subscribe()
    return () => { void supabase.removeChannel(ch) }
  }, [tenant.id, load])

  const setStatus = async (id: string, status: Status) => {
    setTickets((ts) => ts?.map((t) => (t.id === id ? { ...t, status } : t)) ?? null)
    const { error } = await supabase.from('tickets').update({ status }).eq('id', id)
    if (error) { setError(error.message); void load() }
  }

  const open = tickets?.filter((t) => t.status !== 'resolu') ?? []
  const shown = filter === 'resolus' ? (tickets ?? []).filter((t) => t.status === 'resolu')
    : filter === 'urgents' ? open.filter((t) => t.urgent) : open

  return (
    <>
      <AlertsCard tenantId={tenant.id} />
      {error && <p className="error">{error}</p>}
      <div className="kpis">
        <div className="card kpi"><div className="muted small">Tickets ouverts</div><strong>{open.length}</strong></div>
        <div className="card kpi"><div className="muted small">Signalements</div><strong>{open.reduce((n, t) => n + t.report_count, 0)}</strong></div>
        <div className="card kpi"><div className="muted small">Urgents</div><strong className="crit">{open.filter((t) => t.urgent).length}</strong></div>
      </div>
      <div className="chips" role="tablist">
        {(['ouverts', 'urgents', 'resolus'] as const).map((f) => (
          <button key={f} role="tab" aria-selected={filter === f} className={`chip ${filter === f ? 'on' : ''}`} onClick={() => setFilter(f)}>
            {f === 'ouverts' ? 'Ouverts' : f === 'urgents' ? 'Urgents' : 'Résolus'}
          </button>
        ))}
      </div>
      {tickets && shown.length === 0 && <p className="muted">Aucun ticket.</p>}
      <ul className="list">
        {shown.map((t) => {
          const cat = categoryOf(t.category)
          return (
            <li key={t.id} className={`card ticket ${t.urgent ? 'urgent' : ''}`}>
              <span className="ic">{cat?.icon}</span>
              <Link to={`/direction/tickets/${t.id}`} className="grow plain">
                <strong>Trou {t.hole} · {cat?.label ?? t.category}</strong>
                {t.summary && <div className="small ai-summary">🤖 {t.summary}</div>}
                {t.public_note && <div className="small public-msg">💬 {t.public_note}</div>}
                <div className="muted small">Dernier signalement {new Date(t.last_reported_at).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })}</div>
              </Link>
              <span className="count" title="Nombre de joueurs ayant signalé">×{t.report_count}</span>
              <StatusSelect value={t.status} onChange={(s) => void setStatus(t.id, s)} />
            </li>
          )
        })}
      </ul>
    </>
  )
}
