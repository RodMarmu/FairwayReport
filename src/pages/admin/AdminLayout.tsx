import { useEffect, useState } from 'react'
import { NavLink, Outlet } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { useSession } from '../../lib/useSession'
import { Login } from '../direction/DirectionLayout'

// Administration de la plateforme GolfPulse : application à part de l'espace direction des golfs
// (en-tête, connexion, navigation). Réservée aux comptes de la table platform_admins, vérifiés par le serveur.
export function AdminLayout() {
  const { session, loading } = useSession()
  const [allowed, setAllowed] = useState<boolean>()

  useEffect(() => { document.title = 'Administration · GolfPulse'; return () => { document.title = 'GolfPulse' } }, [])
  useEffect(() => {
    if (!session) { setAllowed(undefined); return }
    let alive = true
    supabase.rpc('is_super_admin').then(({ data }) => { if (alive) setAllowed(data === true) })
    return () => { alive = false }
  }, [session])

  const signOut = () => void supabase.auth.signOut()
  let body: React.ReactNode
  if (loading) body = null
  else if (!session) {
    body = <Login title="Administration GolfPulse" redirect="/admin"
      intro={<p className="small muted">Accès réservé à l'éditeur de la plateforme. Les directions de golf se connectent sur leur espace direction.</p>} />
  } else if (allowed === undefined) body = <p className="muted">Vérification de l'accès…</p>
  else if (!allowed) {
    body = (
      <div className="card">
        <h2>Accès refusé</h2>
        <p className="small">Le compte <strong>{session.user.email}</strong> n'est pas administrateur de la plateforme GolfPulse.</p>
        <button className="btn" onClick={signOut}>Se déconnecter</button>
      </div>
    )
  } else {
    body = (
      <>
        <nav className="subnav admin-nav" aria-label="Administration">
          <NavLink to="/admin" end>Tableau de bord</NavLink>
          <NavLink to="/admin/nouveau">Inscrire</NavLink>
          <NavLink to="/admin/administrateurs">Accès</NavLink>
        </nav>
        <Outlet />
      </>
    )
  }

  return (
    <div className="app admin-app">
      <header className="topbar admin-top">
        <span className="brand"><span className="live" aria-hidden="true" />GolfPulse <span className="admin-tag">Administration</span></span>
        {session && allowed && (
          <span className="admin-who">
            <span className="small">{session.user.email}</span>
            <button className="icon-btn" title="Déconnexion" aria-label="Déconnexion" onClick={signOut}>⏻</button>
          </span>
        )}
      </header>
      <main className="content admin">{body}</main>
    </div>
  )
}
