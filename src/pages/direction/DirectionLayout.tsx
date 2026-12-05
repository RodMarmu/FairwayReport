import { useEffect, useState } from 'react'
import { NavLink, Outlet } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { useSession } from '../../lib/useSession'
import { useTenant, type Tenant } from '../../lib/useTenant'

export type DirectionContext = { tenant: Tenant; role: 'direction' | 'staff'; userId: string }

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

export function DirectionLayout() {
  const { session, loading } = useSession()
  const tenant = useTenant()
  const [role, setRole] = useState<'direction' | 'staff' | null | undefined>(undefined)

  useEffect(() => {
    if (!session || !tenant) return
    let alive = true
    supabase.from('tenant_members').select('role').eq('tenant_id', tenant.id).eq('user_id', session.user.id).maybeSingle()
      .then(({ data }) => { if (alive) setRole((data?.role as 'direction' | 'staff') ?? null) })
    return () => { alive = false }
  }, [session, tenant])

  if (loading) return null
  if (!session) return <Login />
  if (!tenant || role === undefined) return <p className="muted">Chargement…</p>
  if (role === null) {
    return (
      <div className="card">
        <h2>Accès en attente</h2>
        <p>Le compte <strong>{session.user.email}</strong> n'est pas encore rattaché à {tenant.name}.</p>
        <p className="muted small">Un administrateur doit l'ajouter (fichier <code>supabase/setup-rattacher-direction.sql</code>).</p>
        <button className="link" onClick={() => void supabase.auth.signOut()}>Se déconnecter</button>
      </div>
    )
  }

  const ctx: DirectionContext = { tenant, role, userId: session.user.id }
  return (
    <>
      <div className="row-between">
        <nav className="subnav" aria-label="Back office">
          <NavLink to="/direction" end>Tickets</NavLink>
          <NavLink to="/direction/club">Vie du club</NavLink>
          {role === 'direction' && <NavLink to="/direction/golf">Golf</NavLink>}
        </nav>
        <button className="link small" onClick={() => void supabase.auth.signOut()}>Déconnexion</button>
      </div>
      <Outlet context={ctx} />
    </>
  )
}
