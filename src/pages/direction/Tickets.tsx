import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useOutletContext } from 'react-router-dom'
import { categoryOf } from '../../data/demo'
import { supabase } from '../../lib/supabase'
import { notifyResolved } from '../../lib/push'
import type { DirectionContext } from './DirectionLayout'
import { AlertsCard } from './AlertsCard'
import { shortName, useTeam } from '../../lib/team'

export type Status = 'nouveau' | 'pris_en_compte' | 'en_cours' | 'resolu'
export const STATUSES: Status[] = ['nouveau', 'pris_en_compte', 'en_cours', 'resolu']
export const STATUS_LABEL: Record<Status, string> = {
  nouveau: 'Nouveau', pris_en_compte: 'Pris en compte', en_cours: 'En cours', resolu: 'Résolu',
}
// Action proposée en un geste depuis la liste.
const NEXT: Partial<Record<Status, { to: Status; label: string }>> = {
  nouveau: { to: 'pris_en_compte', label: 'Prendre en compte' },
  pris_en_compte: { to: 'en_cours', label: 'Passer en cours' },
  en_cours: { to: 'resolu', label: 'Marquer résolu' },
}
export type Ticket = {
  id: string; hole: number; category: string; urgent: boolean; status: Status
  report_count: number; first_reported_at: string; last_reported_at: string; summary: string | null
  public_note?: string | null
  assigned_to?: string | null
  after_photo?: string | null
}
export const TICKET_COLUMNS = 'id, hole, category, urgent, status, report_count, first_reported_at, last_reported_at, summary, public_note, assigned_to, after_photo'
const BASE_COLUMNS = 'id, hole, category, urgent, status, report_count, first_reported_at, last_reported_at, summary, public_note'
/** Colonnes du ticket ; sans l'équipe si le script SQL correspondant n'est pas encore passé. */
export async function selectTickets<T>(q: (cols: string) => PromiseLike<{ data: T | null; error: { code?: string; message: string } | null }>) {
  const r = await q(TICKET_COLUMNS)
  return r.error?.code === '42703' ? q(BASE_COLUMNS) : r
}

export const ago = (iso: string) => {
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000)
  if (m < 1) return 'à l\'instant'
  if (m < 60) return `il y a ${m} min`
  const h = Math.round(m / 60)
  if (h < 24) return `il y a ${h} h`
  const d = Math.round(h / 24)
  if (d < 30) return `il y a ${d} j`
  return new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })
}

// Étapes du traitement : un appui = changement de statut.
export function StatusStepper({ value, onChange }: { value: Status; onChange: (s: Status) => void }) {
  const idx = STATUSES.indexOf(value)
  return (
    <div className="stepper" role="radiogroup" aria-label="Statut">
      {STATUSES.map((s, i) => (
        <button key={s} type="button" role="radio" aria-checked={value === s}
          className={`step ${i <= idx ? 'done' : ''} ${value === s ? 'on' : ''} s-${s}`}
          onClick={() => { navigator.vibrate?.(10); onChange(s) }}>
          <span className="dot" />{STATUS_LABEL[s]}
        </button>
      ))}
    </div>
  )
}

type Filter = 'moi' | 'ouverts' | 'urgents' | 'resolus'

export function Tickets() {
  const { tenant, role, userId, has } = useOutletContext<DirectionContext>()
  const { members } = useTeam(tenant.id)
  const [tickets, setTickets] = useState<Ticket[] | null>(null)
  const [error, setError] = useState<string>()
  const [filter, setFilter] = useState<Filter>(role === 'staff' ? 'moi' : 'ouverts')
  const [hole, setHole] = useState<number>()

  const load = useCallback(async () => {
    const { data, error } = await selectTickets<Ticket[]>((cols) => supabase.from('tickets')
      .select(cols)
      .eq('tenant_id', tenant.id)
      .order('urgent', { ascending: false })
      .order('report_count', { ascending: false })
      .order('last_reported_at', { ascending: false }) as unknown as PromiseLike<{ data: Ticket[] | null; error: { code?: string; message: string } | null }>)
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
    navigator.vibrate?.(10)
    setTickets((ts) => ts?.map((t) => (t.id === id ? { ...t, status } : t)) ?? null)
    const { error } = await supabase.from('tickets').update({ status }).eq('id', id)
    if (error) { setError(error.message); void load() }
    else if (status === 'resolu') notifyResolved(id)
  }

  const { open, groups } = useMemo(() => {
    const all = tickets ?? []
    const open = all.filter((t) => t.status !== 'resolu')
    return { open, groups: {
      moi: open.filter((t) => t.assigned_to === userId),
      ouverts: open, urgents: open.filter((t) => t.urgent), resolus: all.filter((t) => t.status === 'resolu'),
    } }
  }, [tickets, userId])
  const showMine = role === 'staff' || groups.moi.length > 0
  const who = (id?: string | null) => shortName(members.find((m) => m.user_id === id)?.email)
  const holes = [...new Set(groups[filter].map((t) => t.hole))].sort((a, b) => a - b)
  const shown = groups[filter].filter((t) => !hole || t.hole === hole)
  const reports = open.reduce((n, t) => n + t.report_count, 0)

  return (
    <div className="dir-page">
      {has('alerte_danger') && <AlertsCard tenantId={tenant.id} />}
      {error && <p className="error">{error}</p>}

      <div className={`seg ${showMine ? 'four' : ''}`} role="tablist" aria-label="Filtre">
        {(showMine ? ['moi', 'ouverts', 'urgents', 'resolus'] as const : ['ouverts', 'urgents', 'resolus'] as const).map((f) => (
          <button key={f} type="button" role="tab" aria-selected={filter === f}
            className={`seg-btn ${filter === f ? 'on' : ''} ${f === 'urgents' && groups.urgents.length ? 'has-urgent' : ''}`}
            onClick={() => { setFilter(f); setHole(undefined) }}>
            {f === 'moi' ? 'À moi' : f === 'ouverts' ? 'Ouverts' : f === 'urgents' ? 'Urgents' : 'Résolus'}
            <span className="seg-count">{tickets ? groups[f].length : '·'}</span>
          </button>
        ))}
      </div>
      {filter === 'ouverts' && tickets && open.length > 0 && (
        <p className="hint" style={{ margin: '2px 4px' }}>{reports} signalement{reports > 1 ? 's' : ''} de joueurs regroupés en {open.length} problème{open.length > 1 ? 's' : ''}.</p>
      )}

      {holes.length > 1 && (
        <div className="quick" aria-label="Filtrer par trou">
          <button type="button" className={!hole ? 'on' : ''} onClick={() => setHole(undefined)}>Tous les trous</button>
          {holes.map((h) => (
            <button key={h} type="button" className={hole === h ? 'on' : ''} onClick={() => setHole(hole === h ? undefined : h)}>Trou {h}</button>
          ))}
        </div>
      )}

      {tickets === null && !error && <p className="muted">Chargement…</p>}
      {tickets && shown.length === 0 && (
        <div className="empty">
          <span>{filter === 'resolus' ? '📭' : '🎉'}</span>
          {filter === 'moi' ? 'Aucune tâche ne vous est confiée pour le moment.' : filter === 'resolus' ? 'Aucun problème résolu pour l\'instant.' : filter === 'urgents' ? 'Aucune urgence en cours.' : 'Rien à traiter : le parcours est au top !'}
        </div>
      )}

      <ul className="tlist">
        {shown.map((t) => {
          const cat = categoryOf(t.category)
          const next = NEXT[t.status]
          return (
            <li key={t.id} className={`tcard s-${t.status} ${t.urgent ? 'urgent' : ''}`}>
              <Link to={`/direction/tickets/${t.id}`} className="tcard-main">
                <span className="tcard-ic">{cat?.icon ?? '📌'}</span>
                <div className="grow">
                  <div className="tcard-title">
                    <strong>Trou {t.hole}</strong> · {cat?.label ?? t.category}
                    {t.urgent && <span className="pill pill-crit">Urgent</span>}
                  </div>
                  {t.summary && <div className="tcard-sum">{t.summary}</div>}
                  {t.public_note && <div className="small public-msg">💬 {t.public_note}</div>}
                  <div className="tcard-meta">
                    <span className={`sbadge s-${t.status}`}>{STATUS_LABEL[t.status]}</span>
                    <span>👤 {t.report_count}</span>
                    {t.assigned_to && <span className="assignee">👷 {t.assigned_to === userId ? 'moi' : who(t.assigned_to) || 'équipe'}</span>}
                    {t.after_photo && <span>📸</span>}
                    <span>{ago(t.last_reported_at)}</span>
                  </div>
                </div>
                <span className="chev" aria-hidden>›</span>
              </Link>
              {next && (
                <button type="button" className="tcard-next" onClick={() => void setStatus(t.id, next.to)}>
                  {next.to === 'resolu' ? '✓ ' : ''}{next.label}
                </button>
              )}
              {t.status === 'resolu' && (
                <button type="button" className="tcard-next ghost" onClick={() => void setStatus(t.id, 'en_cours')}>Rouvrir</button>
              )}
            </li>
          )
        })}
      </ul>
    </div>
  )
}
