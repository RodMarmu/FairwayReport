import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { playerToken } from '../lib/player'
import type { Tenant } from '../lib/useTenant'

// Accueil d'un golf de l'annuaire qui n'utilise pas encore FairwayReport.
export function InactiveGolf({ tenant }: { tenant: Tenant }) {
  const [state, setState] = useState<{ recommendations: number; mine: boolean }>()
  const [error, setError] = useState<string>()
  const [shared, setShared] = useState(false)

  const call = async (recommend: boolean) => {
    const { data, error } = await supabase.rpc('recommend_golf', {
      p_tenant_slug: tenant.slug, p_player_token: playerToken, p_recommend: recommend,
    })
    if (error) setError(navigator.onLine ? error.message : 'Pas de réseau pour le moment.')
    else { setError(undefined); setState((data as { recommendations: number; mine: boolean }[])[0]) }
  }
  useEffect(() => { void call(false) }, [tenant.slug]) // eslint-disable-line react-hooks/exhaustive-deps

  const share = async () => {
    const text = `Et si ${tenant.name} utilisait FairwayReport ? Les joueurs signalent les problèmes du parcours en 10 secondes, la direction les voit tout de suite.`
    const url = `${window.location.origin}/pro`
    try {
      if (navigator.share) await navigator.share({ title: 'FairwayReport', text, url })
      else { await navigator.clipboard.writeText(`${text} ${url}`); setShared(true) }
    } catch { /* partage annulé */ }
  }

  const n = state?.recommendations ?? 0
  return (
    <>
      <div className="card soon">
        <div className="ic">⛳</div>
        <h2>{tenant.name}</h2>
        {tenant.city && <p className="muted small">{tenant.city}</p>}
        <p><strong>Ce golf n'utilise pas encore FairwayReport.</strong> Les signalements seront possibles dès que la direction l'aura rejoint.</p>
        <p className="small">Recommande-le : plus les joueurs sont nombreux à le demander, plus le club a de raisons de s'y mettre.</p>
        {state?.mine
          ? <p className="ok">✓ Tu as recommandé ce golf{n > 1 ? `, avec ${n - 1} autre${n > 2 ? 's' : ''} joueur${n > 2 ? 's' : ''}` : ''}.</p>
          : <button className="btn block" onClick={() => void call(true)}>👍 Je recommande ce golf{n ? ` (${n})` : ''}</button>}
        <button className="link" onClick={() => void share()}>{shared ? 'Message copié ✓' : '📤 En parler à la direction ou à mes partenaires'}</button>
        {error && <p className="error">{error}</p>}
      </div>
      <p className="center"><Link to="/golf">Choisir un autre golf</Link></p>
      <p className="center small">Vous dirigez ce golf ? <Link to={`/inscription?golf=${tenant.slug}`}>Inscrivez-le en quelques minutes</Link></p>
    </>
  )
}
