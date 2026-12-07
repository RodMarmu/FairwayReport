import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { playerToken } from '../lib/player'
import { selectTenant } from '../lib/useTenant'

// Lien personnel reçu par e-mail par un adhérent : /bienvenue/<code>.
// Rattache ce téléphone à sa fiche d'adhérent, choisit son golf et lui souhaite la bienvenue.
export function Welcome() {
  const { code = '' } = useParams()
  const [state, setState] = useState<{ golf: string; first: string } | 'error' | null>(null)

  useEffect(() => {
    let alive = true
    void (async () => {
      const { data, error } = await supabase.rpc('join_club', { p_code: code, p_player_token: playerToken })
      const row = (data as { slug: string; golf: string; first_name: string }[] | null)?.[0]
      if (!alive) return
      if (error || !row) { setState('error'); return }
      try { await selectTenant(row.slug) } catch { /* le golf sera choisi plus tard */ }
      if (alive) setState({ golf: row.golf, first: row.first_name })
    })()
    return () => { alive = false }
  }, [code])

  if (state === null) return <p className="muted" style={{ textAlign: 'center', marginTop: 40 }}>Activation de votre accès…</p>
  if (state === 'error') {
    return (
      <div className="empty">
        <span>🤔</span>
        Ce lien n'est plus valable, ou le réseau ne passe pas. Vous pouvez choisir votre golf vous-même.
        <Link className="btn" to="/golf">Choisir mon golf</Link>
      </div>
    )
  }
  return (
    <div className="card" style={{ textAlign: 'center' }}>
      <div className="big-emoji">⛳</div>
      <h2>Bienvenue{state.first ? ` ${state.first}` : ''} !</h2>
      <p>Ton accès au <strong>{state.golf}</strong> est activé sur ce téléphone.</p>
      <p className="small muted">Un problème sur le parcours ? Prends une photo, c'est transmis à l'équipe en dix secondes. Pense à ajouter GolfPulse à ton écran d'accueil pour l'avoir sous la main.</p>
      <div className="row-gap" style={{ justifyContent: 'center', marginTop: 12 }}>
        <Link className="btn" to="/">Découvrir l'appli</Link>
      </div>
    </div>
  )
}
