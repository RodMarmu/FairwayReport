import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { fmtDay } from '../../lib/features'

type Admin = { user_id: string; email: string; created_at: string; last_sign_in_at: string | null; is_me: boolean }

// Comptes administrateurs de la plateforme (distincts, de préférence, des comptes direction des golfs).
export function AdminAdmins() {
  const [admins, setAdmins] = useState<Admin[]>()
  const [email, setEmail] = useState('')
  const [confirm, setConfirm] = useState<string>()
  const [error, setError] = useState<string>()

  const load = useCallback(async () => {
    const { data, error } = await supabase.rpc('admin_list_admins')
    if (error) setError(error.message); else setAdmins(data as Admin[])
  }, [])
  useEffect(() => { void load() }, [load])

  const add = async (e: React.FormEvent) => {
    e.preventDefault(); setError(undefined)
    const { error } = await supabase.rpc('admin_add_admin', { p_email: email })
    if (error) { setError(error.message); return }
    setEmail(''); void load()
  }
  const remove = async (id: string) => {
    setConfirm(undefined); setError(undefined)
    const { error } = await supabase.rpc('admin_remove_admin', { p_user: id })
    if (error) setError(error.message)
    void load()
  }

  return (
    <div className="dir-page">
      <section className="panel">
        <h2>Administrateurs de la plateforme</h2>
        <p className="hint">Ils voient tous les golfs, règlent les offres et peuvent agir comme la direction de n'importe quel golf. Conseil : utilisez une adresse réservée à l'administration, différente de celles des espaces direction.</p>
        <ul className="admin-list">
          {(admins ?? []).map((a) => (
            <li key={a.user_id} className="admin-golf">
              <span className="grow">
                <strong>{a.email}{a.is_me ? ' (vous)' : ''}</strong>
                <span className="muted small">Administrateur depuis le {fmtDay(a.created_at)} · dernière connexion {a.last_sign_in_at ? `le ${fmtDay(a.last_sign_in_at)}` : 'inconnue'}</span>
              </span>
              {!a.is_me && (confirm === a.user_id
                ? <span className="confirm small">Retirer ? <button className="link small danger" onClick={() => void remove(a.user_id)}>Oui</button> <button className="link small" onClick={() => setConfirm(undefined)}>Non</button></span>
                : <button className="link small danger" onClick={() => setConfirm(a.user_id)}>Retirer</button>)}
            </li>
          ))}
        </ul>
        <form className="invite-row" onSubmit={add}>
          <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="E-mail du nouvel administrateur" aria-label="E-mail" />
          <button className="btn small" disabled={!email.trim()}>Ajouter</button>
        </form>
        <p className="hint">La personne doit d'abord demander un lien de connexion sur la page d'administration (son compte est alors créé), puis vous l'ajoutez ici.</p>
        {error && <p className="error">{error}</p>}
      </section>
    </div>
  )
}
