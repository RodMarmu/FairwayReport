import { NavLink, Navigate, Route, Routes } from 'react-router-dom'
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

export default function App() {
  const tenant = useTenant()
  return (
    <div className="app">
      <header className="topbar">
        <span className="brand">⛳ FairwayReport</span>
        <span className="tenant">{tenant?.name ?? ''}</span>
      </header>
      <PwaBanners />
      <main className="content">
        <Routes>
          <Route path="/" element={<PlayerHome />} />
          <Route path="/signaler" element={<ReportForm />} />
          <Route path="/club" element={<ClubNews />} />
          <Route path="/jeu" element={<Game />} />
          <Route path="/direction" element={<DirectionLayout />}>
            <Route index element={<Tickets />} />
            <Route path="tickets/:id" element={<TicketDetail />} />
            <Route path="club" element={<ClubAdmin />} />
            <Route path="golf" element={<GolfSettings />} />
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
      <nav className="tabbar" aria-label="Navigation principale">
        <NavLink to="/" end><span className="ic">🏠</span>Accueil</NavLink>
        <NavLink to="/signaler"><span className="ic">📸</span>Signaler</NavLink>
        <NavLink to="/club"><span className="ic">📣</span>Club</NavLink>
        <NavLink to="/jeu"><span className="ic">🏅</span>Classement</NavLink>
        <NavLink to="/direction"><span className="ic">📊</span>Direction</NavLink>
      </nav>
    </div>
  )
}
