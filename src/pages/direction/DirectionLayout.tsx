import { useEffect, useState } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { useSession } from '../../lib/useSession'
import { registerCategories } from '../../lib/categories'
import { isMissingColumn, setTenant, tenantColumns, useTenant, type Tenant } from '../../lib/useTenant'
import { daysLeft, fmtDay, hasFeature, PLANS, type Feature, type Plan, type PlanStatus } from '../../lib/features'

export type GolfPlan = { plan: Plan; status: PlanStatus; trial_ends_at: string | null; founder: boolean; price_locked_until: string | null }
export type DirectionContext = {
  tenant: Tenant; role: 'direction' | 'staff'; userId: string
  /** Après modification du golf dans les réglages. */
  updateTenant: (t: Tenant) => void
  /** Option de l'offre active pour ce golf. */
  has: (f: Feature) => boolean
  /** Le compte est super administrateur de la plateforme. */
  superAdmin: boolean
}

/** Encart affiché à la place d'une fonction que l'offre du golf ne comprend pas. */
export function Locked({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <section className="panel locked">
      <div className="panel-head"><h2>🔒 {title}</h2><span className="pill pill-muted">Offre Club</span></div>
      <p className="small muted" style={{ margin: 0 }}>{children ?? 'Cette fonction est comprise dans l\'offre Club.'} Pour l'activer, contactez GolfPulse.</p>
    </section>
  )
}

// Bandeau de l'offre : essai, inscription à valider, golf suspendu.
function PlanBanner({ plan, open }: { plan: GolfPlan | null; open: boolean }) {
  if (!plan) return null
  const left = daysLeft(plan.trial_ends_at)
  if (plan.status === 'en_attente') {
    return <div className="card plan-banner warn"><strong>Inscription en cours de validation.</strong> Vous pouvez déjà régler le golf et imprimer les QR codes ; les joueurs pourront signaler dès la validation par GolfPulse (sous 24 h ouvrées). L'essai gratuit de 60 jours démarrera à ce moment-là.</div>
  }
  if (!open) {
    return <div className="card plan-banner crit"><strong>{plan.status === 'essai' ? 'Votre essai gratuit est terminé.' : 'GolfPulse est suspendu sur ce golf.'}</strong> Les joueurs ne peuvent plus signaler et les tickets sont en lecture seule. Contactez GolfPulse pour continuer.</div>
  }
  if (plan.status === 'essai' && left !== null) {
    return <div className={`card plan-banner ${left <= 14 ? 'warn' : ''}`}>Essai gratuit de l'offre {PLANS.club.label} : <strong>{left} jour{left > 1 ? 's' : ''} restant{left > 1 ? 's' : ''}</strong> (jusqu'au {fmtDay(plan.trial_ends_at)}).</div>
  }
  return null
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

type Membership = { role: 'direction' | 'staff'; tenant: Tenant; asAdmin?: boolean }
export const PICK = 'fr.direction.tenant'
/** Golf ouvert depuis l'administration de la plateforme (pour cet onglet seulement). */
export const ADMIN_GOLF = 'gp.admin.golf'

export function DirectionLayout() {
  const { session, loading } = useSession()
  const { pathname } = useLocation()
  const playerTenant = useTenant()
  const [members, setMembers] = useState<Membership[] | undefined>(undefined)
  const [picked, setPicked] = useState(() => localStorage.getItem(PICK))
  const [superAdmin, setSuperAdmin] = useState(false)
  const [adminGolf, setAdminGolf] = useState<Membership | null>(null)
  const [adminPick, setAdminPick] = useState(() => sessionStorage.getItem(ADMIN_GOLF))
  const navigate = useNavigate()
  const [plan, setPlan] = useState<GolfPlan | null>(null)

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
    supabase.rpc('is_super_admin').then(({ data }) => { if (alive) setSuperAdmin(data === true) })
    return () => { alive = false }
  }, [session])

  // Super admin : golf ouvert depuis l'espace super admin, sans en être membre.
  useEffect(() => {
    if (!superAdmin || !adminPick || !members) { setAdminGolf(null); return }
    let alive = true
    const load = () => supabase.from('tenants').select(tenantColumns()).eq('id', adminPick).maybeSingle()
    void (async () => {
      let r = await load()
      for (let i = 0; i < 3 && isMissingColumn(r.error); i++) r = await load()
      if (!alive || !r.data) return
      registerCategories((r.data as unknown as Tenant).categories)
      setAdminGolf({ role: 'direction', tenant: r.data as unknown as Tenant, asAdmin: true })
    })()
    return () => { alive = false }
  }, [superAdmin, adminPick, members])

  // Ouvert depuis l'administration : ce golf seul, en mode administrateur.
  const all = adminGolf ? [adminGolf] : members
  const current = all?.find((m) => m.tenant.id === picked)
    ?? all?.find((m) => m.tenant.slug === playerTenant?.slug) ?? all?.[0]
  const currentId = current?.tenant.id

  // Offre du golf géré (bandeau essai / validation / suspension).
  useEffect(() => {
    setPlan(null)
    if (!currentId) return
    let alive = true
    supabase.from('golf_plans').select('plan, status, trial_ends_at, founder, price_locked_until').eq('tenant_id', currentId).maybeSingle()
      .then(({ data }) => { if (alive) setPlan((data as GolfPlan | null) ?? null) })
    return () => { alive = false }
  }, [currentId])

  if (loading) return null
  if (!session) return <Login />
  if (members === undefined) return <p className="muted">Chargement…</p>
  if (!current) {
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

  const pick = (id: string) => { localStorage.setItem(PICK, id); setPicked(id) }
  const updateTenant = (t: Tenant) => {
    setMembers(members.map((m) => (m.tenant.id === t.id ? { ...m, tenant: t } : m)))
    if (adminGolf?.tenant.id === t.id) setAdminGolf({ ...adminGolf, tenant: t })
    if (t.slug === playerTenant?.slug) setTenant(t)
  }
  const has = (f: Feature) => hasFeature(current.tenant, f)
  const ctx: DirectionContext = { tenant: current.tenant, role: current.role, userId: session.user.id, updateTenant, has, superAdmin }
  const list = all ?? []
  const leaveAdmin = () => {
    const id = current.tenant.id
    sessionStorage.removeItem(ADMIN_GOLF); setAdminPick(null)
    navigate(`/admin/golf/${id}`)
  }
  return (
    <>
      {current.asAdmin && (
        <div className="card plan-banner admin">
          <span className="grow">🛡️ Administration GolfPulse : vous agissez comme la direction de <strong>{current.tenant.name}</strong>.</span>
          <button className="link small" onClick={leaveAdmin}>Revenir à l'administration</button>
        </div>
      )}
      {list.length > 1 && (
        <select className="golf-switch" value={current.tenant.id} onChange={(e) => pick(e.target.value)} aria-label="Golf géré">
          {list.map((m) => <option key={m.tenant.id} value={m.tenant.id}>{m.tenant.name}</option>)}
        </select>
      )}
      <PlanBanner plan={plan} open={has('signalements')} />
      <div className="dir-top">
        <nav className="subnav" aria-label="Back office">
          <NavLink to="/direction" end className={() => (/^\/direction(\/tickets.*)?\/?$/.test(pathname) ? 'active' : '')}>Tickets</NavLink>
          <NavLink to="/direction/club">Vie du club</NavLink>
          {has('stats') && <NavLink to="/direction/stats">Stats</NavLink>}
          {current.role === 'direction' && <NavLink to="/direction/adherents">Adhérents</NavLink>}
          {current.role === 'direction' && <NavLink to="/direction/golf">Golf</NavLink>}
        </nav>
        <button className="icon-btn" title="Déconnexion" aria-label="Déconnexion" onClick={() => void supabase.auth.signOut()}>⏻</button>
      </div>
      {current.role === 'staff' && !has('equipe')
        ? <div className="card"><h2>Accès de l'équipe terrain</h2><p className="small">L'accès de l'équipe terrain n'est pas compris dans l'offre actuelle de {current.tenant.name}. Voyez avec la direction du golf.</p></div>
        : <Outlet key={current.tenant.id} context={ctx} />}
    </>
  )
}
