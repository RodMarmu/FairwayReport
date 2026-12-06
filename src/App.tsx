import { Link, NavLink, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { PwaBanners } from './pwa/PwaBanners'
import { useTenant } from './lib/useTenant'
import { PlayerHome } from './pages/PlayerHome'
import { ReportForm } from './pages/ReportForm'
import { ClubNews } from './pages/ClubNews'
import { Game } from './pages/Game'
import { DirectionLayout } from './pages/direction/DirectionLayout'
import { Tickets } from './pages/direction/Tickets'
import { TicketDetail } from './pages/direction/TicketDetail'
import { ClubAdmin } from './pages/direction/ClubAdmin'
import { GolfSettings } from './pages/direction/GolfSettings'
import { Stats } from './pages/direction/Stats'
import { GolfPicker } from './pages/GolfPicker'
import { QrEntry } from './pages/QrEntry'
import { Signup } from './pages/Signup'
import { Pro } from './pages/Pro'
import { QrPosters } from './pages/direction/QrPosters'

// Les pages joueur ont besoin d'un golf : sinon, on commence par le choisir.
function NeedGolf({ children }: { children: React.ReactElement }) {
  return useTenant() ? children : <Navigate to="/golf" replace />
}

// Un lien de connexion refusé revient sur l'accueil avec l'erreur dans l'URL : on l'affiche dans l'espace Direction.
if (location.pathname === '/' && /[#&]error=/.test(location.hash)) history.replaceState(null, '', '/direction' + location.hash)

export default function App() {
  const tenant = useTenant()
  const { pathname } = useLocation()
  const pro = pathname === '/pro' || pathname === '/inscription'
  return (
    <div className="app">
      <header className="topbar">
        <span className="brand"><span className="live" aria-hidden="true" />GolfPulse</span>
        {pro ? <Link className="tenant" to="/direction">Espace direction</Link>
          : <Link className="tenant" to="/golf" title="Changer de golf">{tenant ? `${tenant.name} ▾` : 'Choisir un golf'}</Link>}
      </header>
      <PwaBanners />
      <main className="content">
        <Routes>
          <Route path="/" element={<NeedGolf><PlayerHome /></NeedGolf>} />
          <Route path="/golf" element={<GolfPicker />} />
          <Route path="/pro" element={<Pro />} />
          <Route path="/inscription" element={<Signup />} />
          <Route path="/t/:slug/:hole?" element={<QrEntry />} />
          <Route path="/signaler" element={<NeedGolf><ReportForm /></NeedGolf>} />
          <Route path="/club" element={<NeedGolf><ClubNews /></NeedGolf>} />
          <Route path="/jeu" element={<NeedGolf><Game /></NeedGolf>} />
          <Route path="/direction" element={<DirectionLayout />}>
            <Route index element={<Tickets />} />
            <Route path="tickets/:id" element={<TicketDetail />} />
            <Route path="club" element={<ClubAdmin />} />
            <Route path="golf" element={<GolfSettings />} />
            <Route path="stats" element={<Stats />} />
            <Route path="qr" element={<QrPosters />} />
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
      {!pro && <nav className="tabbar" aria-label="Navigation principale">
        <NavLink to="/" end><span className="ic">🏠</span>Accueil</NavLink>
        <NavLink to="/signaler"><span className="ic">📸</span>Signaler</NavLink>
        <NavLink to="/club"><span className="ic">📣</span>Club</NavLink>
        <NavLink to="/jeu"><span className="ic">🏅</span>Classement</NavLink>
        <NavLink to="/direction"><span className="ic">📊</span>Direction</NavLink>
      </nav>}
    </div>
  )
}
