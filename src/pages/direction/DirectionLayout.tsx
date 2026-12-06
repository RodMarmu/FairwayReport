import { useEffect, useState } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { useSession } from '../../lib/useSession'
import { registerCategories } from '../../lib/categories'
import { isMissingColumn, setTenant, tenantColumns, useTenant, type Tenant } from '../../lib/useTenant'

export type DirectionContext = {
  tenant: Tenant; role: 'direction' | 'staff'; userId: string
  /** Après modification du golf dans les réglages. */
  updateTenant: (t: Tenant) => void
}

export function Login({ title = 'Espace direction', redirect = '/direction', intro }: { title?: string; redirect?: string; intro?: React.ReactNode }) {
  const [email, setEmail] = useState('')
  const [sent, setSent] = useState(false)
  // Retour d'un lien de connexion refusé (expiré ou déjà utilisé) : Supabase le signale dans l'URL.
  const [error, setError] = useState<string | undefined>(() => {
    const h = new URLSearchParams(window.location.hash.slice(1))
    if (!h.get('error')) return undefined
    history.replaceState(null, '', window.location.pathname)
    return h.get('error_code') === 'otp_expired'
      ? 'Ce lien de connexion a expiré ou a déjà été utilisé. Demandez-en un nouveau et ouvrez uniquement le dernier e-mail reçu.'
      : h.get('error_description') ?? 'Connexion impossible.'
  })
  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(undefined)
    const { error } = await supabase.auth.signInWithOtp({
      email, options: { emailRedirectTo: `${window.location.origin}${redirect}`, shouldCreateUser: true },
    })
    if (error) setError(error.message)
    else setSent(true)
  }
  if (sent) return <div className="card">Un lien de connexion a été envoyé à <strong>{email}</strong>. Ouvrez-le sur cet appareil.</div>
  return (
    <form className="form card" onSubmit={submit}>
      <h2>{title}</h2>
      {intro}
      <label htmlFor="email">E-mail</label>
      <input id="email" type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
      {error && <p className="error">{error}</p>}
      <button className="btn block">Recevoir un lien de connexion</button>
    </form>
  )
}

type Membership = { role: 'direction' | 'staff'; tenant: Tenant }
const PICK = 'fr.direction.tenant'

export function DirectionLayout() {
  const { session, loading } = useSession()
  const { pathname } = useLocation()
  const playerTenant = useTenant()
  const [members, setMembers] = useState<Membership[] | undefined>(undefined)
  const [picked, setPicked] = useState(() => localStorage.getItem(PICK))

  // Golfs gérés par ce compte (indépendant du golf choisi côté joueur).
  useEffect(() => {
    if (!session) return
    let alive = true
    const load = () => supabase.from('tenant_members').select(`role, tenants(${tenantColumns()})`).eq('user_id', session.user.id)
    const retry = async () => {
      let r = await load()
      for (let i = 0; i < 3 && isMissingColumn(r.error); i++) r = await load()
      return r
    }
    // Invitations reçues par e-mail : rattache d'abord le compte aux golfs concernés.
    supabase.rpc('accept_invites').then(() => {}, () => {})
      .then(retry)
      .then(({ data }) => {
        if (!alive) return
        const rows = (data ?? []) as unknown as { role: Membership['role']; tenants: Tenant | null }[]
        rows.forEach((r) => registerCategories(r.tenants?.categories))
        setMembers(rows.filter((r) => r.tenants).map((r) => ({ role: r.role, tenant: r.tenants! }))
          .sort((a, b) => a.tenant.name.localeCompare(b.tenant.name)))
      })
    return () => { alive = false }
  }, [session])

  if (loading) return null
  if (!session) return <Login />
  if (members === undefined) return <p className="muted">Chargement…</p>
  if (members.length === 0) {
    return (
      <div className="card">
        <h2>Accès en attente</h2>
        <p>Le compte <strong>{session.user.email}</strong> n'est encore rattaché à aucun golf.</p>
        <p className="muted small">Si vous faites partie de l'équipe d'un golf, demandez à sa direction de vous inviter avec cette adresse e-mail.</p>
        <p><Link className="btn" to="/inscription">Inscrire mon golf</Link></p>
        <button className="link" onClick={() => void supabase.auth.signOut()}>Se déconnecter</button>
      </div>
    )
  }

  const current = members.find((m) => m.tenant.id === picked)
    ?? members.find((m) => m.tenant.slug === playerTenant?.slug) ?? members[0]
  const pick = (id: string) => { localStorage.setItem(PICK, id); setPicked(id) }
  const updateTenant = (t: Tenant) => {
    setMembers(members.map((m) => (m.tenant.id === t.id ? { ...m, tenant: t } : m)))
    if (t.slug === playerTenant?.slug) setTenant(t)
  }
  const ctx: DirectionContext = { tenant: current.tenant, role: current.role, userId: session.user.id, updateTenant }
  return (
    <>
      {members.length > 1 && (
        <select className="golf-switch" value={current.tenant.id} onChange={(e) => pick(e.target.value)} aria-label="Golf géré">
          {members.map((m) => <option key={m.tenant.id} value={m.tenant.id}>{m.tenant.name}</option>)}
        </select>
      )}
      <div className="dir-top">
        <nav className="subnav" aria-label="Back office">
          <NavLink to="/direction" end className={() => (/^\/direction(\/tickets.*)?\/?$/.test(pathname) ? 'active' : '')}>Tickets</NavLink>
          <NavLink to="/direction/club">Vie du club</NavLink>
          <NavLink to="/direction/stats">Stats</NavLink>
          {current.role === 'direction' && <NavLink to="/direction/golf">Golf</NavLink>}
        </nav>
        <button className="icon-btn" title="Déconnexion" aria-label="Déconnexion" onClick={() => void supabase.auth.signOut()}>⏻</button>
      </div>
      <Outlet key={current.tenant.id} context={ctx} />
    </>
  )
}
