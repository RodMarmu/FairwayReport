import { useCallback, useEffect, useState } from 'react'
import { categoryOf } from '../data/demo'
import { supabase } from '../lib/supabase'
import { useSession } from '../lib/useSession'
import { useTenant } from '../lib/useTenant'

type Ticket = {
  id: string; hole: number; category: string; urgent: boolean; status: Status
  report_count: number; last_reported_at: string
}
type Status = 'nouveau' | 'pris_en_compte' | 'en_cours' | 'resolu'
const STATUS_LABEL: Record<Status, string> = {
  nouveau: 'Nouveau', pris_en_compte: 'Pris en compte', en_cours: 'En cours', resolu: 'Résolu',
}

function Login() {
  const [email, setEmail] = useState('')
  const [sent, setSent] = useState(false)
  const [error, setError] = useState<string>()
  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(undefined)
    const { error } = await supabase.auth.signInWithOtp({
      email, options: { emailRedirectTo: `${window.location.origin}/direction`, shouldCreateUser: true },
    })
    if (error) setError(error.message)
    else setSent(true)
  }
  if (sent) return <div className="card">Un lien de connexion a été envoyé à <strong>{email}</strong>. Ouvrez-le sur cet appareil.</div>
  return (
    <form className="form card" onSubmit={submit}>
      <h2>Espace direction</h2>
      <label htmlFor="email">E-mail</label>
      <input id="email" type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
      {error && <p className="error">{error}</p>}
      <button className="btn block">Recevoir un lien de connexion</button>
    </form>
  )
}

export function DirectionDashboard() {
  const { session, loading } = useSession()
  const tenant = useTenant()
  const [tickets, setTickets] = useState<Ticket[] | null>(null)
  const [error, setError] = useState<string>()
  const [showResolved, setShowResolved] = useState(false)

  const load = useCallback(async () => {
    if (!tenant) return
    const { data, error } = await supabase.from('tickets')
      .select('id, hole, category, urgent, status, report_count, last_reported_at')
      .eq('tenant_id', tenant.id)
      .order('urgent', { ascending: false })
      .order('report_count', { ascending: false })
      .order('last_reported_at', { ascending: false })
    if (error) setError(error.message)
    else setTickets(data as Ticket[])
  }, [tenant])

  useEffect(() => {
    if (!session || !tenant) return
    void load()
    // Mise à jour en direct quand un joueur signale.
    const ch = supabase.channel('tickets')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'tickets', filter: `tenant_id=eq.${tenant.id}` }, () => void load())
      .subscribe()
    return () => { void supabase.removeChannel(ch) }
  }, [session, tenant, load])

  if (loading) return null
  if (!session) return <Login />

  const setStatus = async (id: string, status: Status) => {
    setTickets((ts) => ts?.map((t) => (t.id === id ? { ...t, status } : t)) ?? null)
    const { error } = await supabase.from('tickets')
      .update({ status, resolved_at: status === 'resolu' ? new Date().toISOString() : null }).eq('id', id)
    if (error) { setError(error.message); void load() }
  }

  const open = tickets?.filter((t) => t.status !== 'resolu') ?? []
  const shown = showResolved ? tickets ?? [] : open
  const totalReports = open.reduce((n, t) => n + t.report_count, 0)

  return (
    <>
      <div className="row-between">
        <h2>Tableau de bord</h2>
        <button className="link" onClick={() => void supabase.auth.signOut()}>Se déconnecter</button>
      </div>
      {error && <p className="error">{error}</p>}
      <div className="kpis">
        <div className="card kpi"><div className="muted small">Tickets ouverts</div><strong>{open.length}</strong></div>
        <div className="card kpi"><div className="muted small">Signalements</div><strong>{totalReports}</strong></div>
        <div className="card kpi"><div className="muted small">Urgents</div><strong className="crit">{open.filter((t) => t.urgent).length}</strong></div>
      </div>
      <div className="row-between">
        <h2>Tickets</h2>
        <label className="small"><input type="checkbox" checked={showResolved} onChange={(e) => setShowResolved(e.target.checked)} /> Afficher les résolus</label>
      </div>
      {tickets && tickets.length === 0 && (
        <p className="muted">Aucun ticket. Si vous attendiez des tickets, vérifiez que votre compte ({session.user.email}) est bien rattaché au golf.</p>
      )}
      <ul className="list">
        {shown.map((t) => {
          const cat = categoryOf(t.category)
          return (
            <li key={t.id} className={`card ticket ${t.urgent ? 'urgent' : ''}`}>
              <span className="ic">{cat?.icon}</span>
              <div className="grow">
                <strong>Trou {t.hole} · {cat?.label ?? t.category}</strong>
                <div className="muted small">Dernier signalement {new Date(t.last_reported_at).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })}</div>
              </div>
              <span className="count" title="Nombre de joueurs ayant signalé">×{t.report_count}</span>
              <select value={t.status} onChange={(e) => void setStatus(t.id, e.target.value as Status)} aria-label="Statut">
                {Object.entries(STATUS_LABEL).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
            </li>
          )
        })}
      </ul>
    </>
  )
}
