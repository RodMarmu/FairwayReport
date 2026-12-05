import { NavLink, Navigate, Route, Routes } from 'react-router-dom'
import { PwaBanners } from './pwa/PwaBanners'
import { useTenant } from './lib/useTenant'
import { PlayerHome } from './pages/PlayerHome'
import { ReportForm } from './pages/ReportForm'
import { ClubNews } from './pages/ClubNews'
import { DirectionDashboard } from './pages/DirectionDashboard'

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
          <Route path="/direction" element={<DirectionDashboard />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
      <nav className="tabbar" aria-label="Navigation principale">
        <NavLink to="/" end><span className="ic">🏠</span>Accueil</NavLink>
        <NavLink to="/signaler"><span className="ic">📸</span>Signaler</NavLink>
        <NavLink to="/club"><span className="ic">📣</span>Club</NavLink>
        <NavLink to="/direction"><span className="ic">📊</span>Direction</NavLink>
      </nav>
    </div>
  )
}
