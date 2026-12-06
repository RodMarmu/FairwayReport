import { useEffect, useState } from 'react'
import { BADGES, fetchLeaderboard, levelOf, POINTS, setPseudo, useProfile, type Rank } from '../lib/player'
import { useOnline } from '../lib/useOnline'
import { useTenant } from '../lib/useTenant'

export function Game() {
  const online = useOnline()
  const { profile, reload } = useProfile()
  const slug = useTenant()?.slug
  const [period, setPeriod] = useState<'mois' | 'tout'>('mois')
  const [board, setBoard] = useState<Rank[] | null>(null)
  const [editing, setEditing] = useState(false)
  const [pseudo, setPseudoInput] = useState('')
  const [error, setError] = useState<string>()

  useEffect(() => {
    let alive = true
    fetchLeaderboard(period).then((b) => { if (alive) setBoard(b) }).catch(() => { if (alive) setBoard([]) })
    return () => { alive = false }
  }, [period, profile?.pseudo, slug])

  if (!profile) return <p className="muted">{online ? 'Chargement…' : 'Le classement sera disponible quand tu retrouveras du réseau.'}</p>

  const level = levelOf(profile.points)
  const progress = level.next ? Math.round(((profile.points - level.min) / (level.next.min - level.min)) * 100) : 100

  const savePseudo = async (e: React.FormEvent) => {
    e.preventDefault()
    try { await setPseudo(pseudo); setEditing(false); setError(undefined); void reload() }
    catch (err) { setError(err instanceof Error ? err.message : String(err)) }
  }

  return (
    <>
      <div className="card hero">
        <div className="hero-level">{level.icon}</div>
        <div className="grow">
          {editing ? (
            <form onSubmit={savePseudo} className="pseudo-form">
              <input autoFocus maxLength={24} minLength={2} value={pseudo} onChange={(e) => setPseudoInput(e.target.value)} aria-label="Pseudo" />
              <button className="btn">OK</button>
            </form>
          ) : (
            <div className="row-between">
              <strong className="pseudo">{profile.pseudo || 'Nouveau joueur'}</strong>
              {profile.pseudo && <button className="link small" onClick={() => { setPseudoInput(profile.pseudo); setEditing(true) }}>Changer de pseudo</button>}
            </div>
          )}
          {error && <p className="error">{error}</p>}
          <div className="muted small">{level.name}</div>
          <div className="big-points">{profile.points} <span className="small muted">points</span></div>
          <div className="bar" role="progressbar" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100}><span style={{ width: `${progress}%` }} /></div>
          <div className="muted small">
            {level.next ? `Encore ${level.next.min - profile.points} points pour devenir ${level.next.name} ${level.next.icon}` : 'Niveau maximum atteint !'}
          </div>
        </div>
      </div>

      <div className="kpis">
        <div className="card kpi"><div className="muted small">Ce mois-ci</div><strong>{profile.month_points}</strong></div>
        <div className="card kpi"><div className="muted small">Rang au club</div><strong>{profile.rank ? `${profile.rank}ᵉ` : '–'}</strong></div>
        <div className="card kpi"><div className="muted small">Problèmes résolus</div><strong>{profile.resolved}</strong></div>
      </div>

      <h2>Badges</h2>
      <div className="badges">
        {BADGES.map((b) => {
          const got = b.got(profile)
          return (
            <div key={b.id} className={`badge ${got ? 'got' : ''}`} title={b.how}>
              <span className="ic">{got ? b.icon : '🔒'}</span>
              <strong>{b.name}</strong>
              <span className="small muted">{b.how}</span>
            </div>
          )
        })}
      </div>

      <div className="row-between">
        <h2>Classement du club</h2>
        <div className="chips" style={{ margin: 0 }}>
          <button className={`chip ${period === 'mois' ? 'on' : ''}`} onClick={() => setPeriod('mois')}>Ce mois</button>
          <button className={`chip ${period === 'tout' ? 'on' : ''}`} onClick={() => setPeriod('tout')}>Depuis le début</button>
        </div>
      </div>
      {board && board.length === 0 && <p className="muted">Personne au classement pour l'instant : sois le premier !</p>}
      <ol className="list board">
        {board?.map((r, i) => (
          <li key={i} className={`card row ${r.is_me ? 'me' : ''}`}>
            <span className="rank">{r.rank <= 3 ? ['🥇', '🥈', '🥉'][r.rank - 1] : r.rank}</span>
            <span className="grow">{r.pseudo}{r.is_me && <span className="muted small"> (toi)</span>}</span>
            <strong>{r.points} pts</strong>
          </li>
        ))}
      </ol>

      <h2>Comment gagner des points</h2>
      <ul className="card rules">
        <li><strong>+{POINTS.report}</strong> par problème signalé</li>
        <li><strong>+{POINTS.photo}</strong> si tu ajoutes une photo</li>
        <li><strong>+{POINTS.first}</strong> si tu es le premier à le signaler</li>
        <li><strong>+{POINTS.resolved}</strong> quand la direction le résout</li>
        <li className="muted small">Signaler plusieurs fois le même problème ne rapporte des points qu'une fois (10 problèmes comptés par jour maximum).</li>
      </ul>
    </>
  )
}
