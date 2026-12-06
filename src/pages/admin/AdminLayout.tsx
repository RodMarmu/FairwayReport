import { useEffect, useState } from 'react'
import { Link, NavLink, Outlet } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { useSession } from '../../lib/useSession'
import { Login } from '../direction/DirectionLayout'

// Espace super administrateur : réservé aux comptes de la table platform_admins (vérifié par le serveur).
export function AdminLayout() {
  const { session, loading } = useSession()
  const [allowed, setAllowed] = useState<boolean>()

  useEffect(() => {
    if (!session) return
    let alive = true
    supabase.rpc('is_super_admin').then(({ data }) => { if (alive) setAllowed(data === true) })
    return () => { alive = false }
  }, [session])

  if (loading) return null
  if (!session) return <Login title="Espace super admin" redirect="/admin" />
  if (allowed === undefined) return <p className="muted">Chargement…</p>
  if (!allowed) {
    return (
      <div className="card">
        <h2>Accès réservé</h2>
        <p className="small">Le compte <strong>{session.user.email}</strong> n'est pas super administrateur de GolfPulse.</p>
        <p><Link className="btn" to="/direction">Espace direction</Link></p>
      </div>
    )
  }
  return (
    <div className="admin">
      <div className="dir-top">
        <nav className="subnav" aria-label="Super admin">
          <NavLink to="/admin" end>Golfs</NavLink>
          <NavLink to="/admin/nouveau">＋ Inscrire</NavLink>
          <NavLink to="/direction">Direction</NavLink>
        </nav>
        <button className="icon-btn" title="Déconnexion" aria-label="Déconnexion" onClick={() => void supabase.auth.signOut()}>⏻</button>
      </div>
      <Outlet />
    </div>
  )
}
