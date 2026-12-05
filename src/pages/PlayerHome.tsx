import { Link } from 'react-router-dom'
import { useInstallPrompt } from '../pwa/useInstallPrompt'
import { useReports } from '../lib/reports'
import { CATEGORIES } from '../data/demo'

export function PlayerHome() {
  const { canInstall, install, showIosHint } = useInstallPrompt()
  const reports = useReports()
  const pending = reports.filter((r) => r.status === 'en_attente').length

  return (
    <>
      {canInstall && (
        <div className="card install">
          <div>
            <strong>Installez l'appli</strong>
            <p>Accès direct depuis l'écran d'accueil, même sans réseau sur le parcours.</p>
          </div>
          <button className="btn" onClick={() => void install()}>Installer</button>
        </div>
      )}
      {showIosHint && (
        <div className="card install">
          <p>Pour installer : touchez <strong>Partager</strong> puis <strong>Sur l'écran d'accueil</strong>.</p>
        </div>
      )}

      <div className="card status">
        <div>
          <div className="muted">Parcours aujourd'hui</div>
          <span className="pill pill-open">● Ouvert</span>
        </div>
        <Link to="/signaler" className="btn">Signaler une anomalie</Link>
      </div>

      <h2>Mes signalements</h2>
      {pending > 0 && <p className="muted">{pending} en attente d'envoi</p>}
      {reports.length === 0 ? (
        <p className="muted">Aucun signalement pour l'instant.</p>
      ) : (
        <ul className="list">
          {reports.map((r) => {
            const cat = CATEGORIES.find((c) => c.id === r.category)
            return (
              <li key={r.id} className="card row">
                <span className="ic">{cat?.icon}</span>
                <div className="grow">
                  <strong>Trou {r.hole} · {cat?.label}</strong>
                  <div className="muted small">{r.description || 'Sans description'}</div>
                </div>
                <span className={`pill ${r.status === 'envoye' ? 'pill-open' : 'pill-warn'}`}>
                  {r.status === 'envoye' ? 'Envoyé' : 'En attente'}
                </span>
              </li>
            )
          })}
        </ul>
      )}
    </>
  )
}
