import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { useTeam } from '../../lib/team'

type Invite = { email: string; role: 'direction' | 'staff'; created_at: string }
const ROLE = { staff: 'Terrain', direction: 'Direction' } as const

// Équipe du golf : inviter un jardinier ou un collègue par e-mail, retirer un membre.
// staff = false : l'offre du golf ne comprend pas l'équipe terrain (seule la direction peut être invitée).
export function TeamEditor({ tenantId, userId, staff = true }: { tenantId: string; userId: string; staff?: boolean }) {
  const { members, reload } = useTeam(tenantId)
  const [invites, setInvites] = useState<Invite[]>([])
  const [email, setEmail] = useState('')
  const [role, setRole] = useState<'staff' | 'direction'>(staff ? 'staff' : 'direction')
  const [error, setError] = useState<string>()
  const [confirm, setConfirm] = useState<string>()
  const [copied, setCopied] = useState(false)

  const loadInvites = useCallback(async () => {
    const { data } = await supabase.from('tenant_invites').select('email, role, created_at').eq('tenant_id', tenantId).order('created_at')
    setInvites((data ?? []) as Invite[])
  }, [tenantId])
  useEffect(() => { void loadInvites() }, [loadInvites])

  const invite = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(undefined)
    const v = email.trim().toLowerCase()
    if (members.some((m) => m.email.toLowerCase() === v)) { setError('Cette personne fait déjà partie de l\'équipe.'); return }
    const { error } = await supabase.from('tenant_invites').upsert({ tenant_id: tenantId, email: v, role })
    if (error) { setError(error.message.includes('check') ? 'Adresse e-mail invalide.' : error.message); return }
    setEmail('')
    void loadInvites()
  }
  const cancel = async (mail: string) => {
    await supabase.from('tenant_invites').delete().eq('tenant_id', tenantId).eq('email', mail)
    void loadInvites()
  }
  const remove = async (uid: string) => {
    setConfirm(undefined)
    const { error } = await supabase.rpc('remove_member', { p_tenant: tenantId, p_user: uid })
    if (error) setError(error.message)
    void reload()
  }
  const link = `${location.origin}/direction`
  const copy = async () => {
    try { await navigator.clipboard.writeText(link); setCopied(true); setTimeout(() => setCopied(false), 1500) } catch { /* rien */ }
  }

  return (
    <>
      <ul className="team">
        {members.map((m) => (
          <li key={m.user_id}>
            <span className="avatar">{m.email[0]?.toUpperCase()}</span>
            <span className="grow"><strong>{m.email}</strong>{m.user_id === userId && <span className="muted small"> (vous)</span>}</span>
            <span className={`role-badge ${m.role}`}>{ROLE[m.role]}</span>
            {m.user_id !== userId && (confirm === m.user_id ? (
              <span className="confirm">Retirer ?
                <button type="button" className="link small danger" onClick={() => void remove(m.user_id)}>Oui</button>
                <button type="button" className="link small" onClick={() => setConfirm(undefined)}>Non</button>
              </span>
            ) : <button type="button" className="icon-x" aria-label={`Retirer ${m.email}`} onClick={() => setConfirm(m.user_id)}>✕</button>)}
          </li>
        ))}
        {invites.map((i) => (
          <li key={i.email} className="pending">
            <span className="avatar">✉️</span>
            <span className="grow"><strong>{i.email}</strong><span className="muted small"> · invitation en attente</span></span>
            <span className={`role-badge ${i.role}`}>{ROLE[i.role]}</span>
            <button type="button" className="icon-x" aria-label={`Annuler l'invitation de ${i.email}`} onClick={() => void cancel(i.email)}>✕</button>
          </li>
        ))}
      </ul>
      <form className="invite-row" onSubmit={invite}>
        <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="E-mail du jardinier ou du collègue" aria-label="E-mail à inviter" />
        <div className="seg small-seg">
          {(staff ? ['staff', 'direction'] as const : ['direction'] as const).map((r) => (
            <button key={r} type="button" className={`seg-btn ${role === r ? 'on' : ''}`} onClick={() => setRole(r)}>{ROLE[r]}</button>
          ))}
        </div>
        <button className="btn small" disabled={!email.trim()}>Inviter</button>
      </form>
      {error && <p className="error">{error}</p>}
      {!staff && <p className="hint">🔒 Inviter les jardiniers et l'accueil (rôle « Terrain ») fait partie de l'offre Club.</p>}
      <p className="hint" style={{ marginTop: 8 }}>
        La personne se connecte avec cette adresse sur <button type="button" className="link small" onClick={() => void copy()}>{copied ? '✓ lien copié' : link.replace(/^https?:\/\//, '')}</button> et rejoint automatiquement l'équipe.
        « Terrain » voit et traite les tickets ; « Direction » gère aussi le golf.
      </p>
    </>
  )
}
