import { useEffect, useState } from 'react'
import { playerPushState, setPlayerPush, type PushState } from '../lib/push'

// Proposition au joueur : être prévenu sur son téléphone quand son signalement est réparé.
export function ResolvedPush({ slug, inline = false }: { slug: string; inline?: boolean }) {
  const [state, setState] = useState<PushState>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>()

  useEffect(() => {
    let alive = true
    playerPushState(slug).then((s) => alive && setState(s)).catch(() => alive && setState('unsupported'))
    return () => { alive = false }
  }, [slug])

  const toggle = async (on: boolean) => {
    setBusy(true); setError(undefined)
    try { setState(await setPlayerPush(slug, on)) } catch { setError('Impossible pour le moment, réessaie avec du réseau.') }
    setBusy(false)
  }

  if (!state || state === 'unsupported') return null
  if (inline) {
    // Dans le message de remerciement : un seul bouton, seulement si ce n'est pas déjà fait.
    if (state === 'on') return <div className="small push-ok">🔔 Tu seras prévenu dès que c'est réparé.</div>
    if (state !== 'off') return null
    return <button type="button" className="btn small push-btn" disabled={busy} onClick={() => void toggle(true)}>🔔 Me prévenir quand c'est réparé</button>
  }
  return (
    <div className={`push-row ${state}`}>
      <span className="ic">{state === 'on' ? '🔔' : '🔕'}</span>
      <div className="grow small">
        <strong>{state === 'on' ? 'Notifications du golf activées' : 'Activer les notifications du golf'}</strong>
        <div className="muted">Réparation de tes signalements et infos importantes (orage, fermeture…).</div>
        {state === 'ios-install' && <div className="muted">Sur iPhone : ajoute d'abord l'appli à l'écran d'accueil (Partager → Sur l'écran d'accueil).</div>}
        {state === 'denied' && <div className="muted">Les notifications sont bloquées pour ce site dans les réglages du navigateur.</div>}
        {error && <div className="error">{error}</div>}
      </div>
      {state === 'off' && <button type="button" className="btn small" disabled={busy} onClick={() => void toggle(true)}>Activer</button>}
      {state === 'on' && <button type="button" className="link small" disabled={busy} onClick={() => void toggle(false)}>Couper</button>}
    </div>
  )
}
