import { useRegisterSW } from 'virtual:pwa-register/react'
import { useOnline } from '../lib/useOnline'

// Bandeaux globaux : hors-ligne, appli prête hors-ligne, nouvelle version disponible.
export function PwaBanners() {
  const online = useOnline()
  const {
    offlineReady: [offlineReady, setOfflineReady],
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(_url, reg) {
      // Vérifie une mise à jour toutes les heures si l'appli reste ouverte.
      if (reg) setInterval(() => void reg.update(), 60 * 60 * 1000)
    },
  })

  return (
    <div className="banners" aria-live="polite">
      {!online && (
        <div className="banner banner-offline">
          Hors connexion : vos signalements seront envoyés au retour du réseau.
        </div>
      )}
      {offlineReady && (
        <div className="banner banner-info">
          L'appli fonctionne maintenant hors-ligne.
          <button onClick={() => setOfflineReady(false)}>OK</button>
        </div>
      )}
      {needRefresh && (
        <div className="banner banner-info">
          Nouvelle version disponible.
          <button onClick={() => void updateServiceWorker(true)}>Mettre à jour</button>
          <button className="ghost" onClick={() => setNeedRefresh(false)}>Plus tard</button>
        </div>
      )}
    </div>
  )
}
