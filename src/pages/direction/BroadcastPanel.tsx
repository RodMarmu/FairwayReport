import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'

type Broadcast = { id: string; title: string; body: string; created_at: string; sent_count: number | null }
const TEMPLATES = [
  { title: 'Alerte orage', body: 'Rentrez au club house immédiatement. Le jeu est suspendu.' },
  { title: 'Parcours fermé cet après-midi', body: 'Conditions météo : le parcours ferme à 13 h. Merci de votre compréhension.' },
  { title: 'Parcours rouvert', body: 'Le parcours est de nouveau ouvert. Bon jeu !' },
  { title: 'Greens d\'hiver', body: 'Les greens d\'hiver sont en place à partir d\'aujourd\'hui.' },
]

// Message de la direction envoyé en notification à tous les joueurs qui les ont activées.
export function BroadcastPanel({ tenantId }: { tenantId: string }) {
  const [open, setOpen] = useState(false)
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [sending, setSending] = useState(false)
  const [result, setResult] = useState<string>()
  const [error, setError] = useState<string>()
  const [history, setHistory] = useState<Broadcast[]>([])

  const load = useCallback(async () => {
    const { data } = await supabase.from('broadcasts').select('id, title, body, created_at, sent_count')
      .eq('tenant_id', tenantId).order('created_at', { ascending: false }).limit(5)
    setHistory((data ?? []) as Broadcast[])
  }, [tenantId])
  useEffect(() => { void load() }, [load])

  const send = async (e: React.FormEvent) => {
    e.preventDefault()
    setSending(true); setError(undefined); setResult(undefined)
    const { data, error } = await supabase.from('broadcasts').insert({ tenant_id: tenantId, title: title.trim(), body: body.trim() }).select('id').single()
    if (error) {
      setError(error.message.includes('Limite') ? 'Limite atteinte : 5 messages par 24 heures.' : error.message)
      setSending(false); return
    }
    const r = await supabase.functions.invoke('danger-alert', { body: { broadcast_id: data.id } })
    const sent = (r.data as { sent?: number } | null)?.sent
    setSending(false)
    if (r.error) setError('Message enregistré mais l\'envoi a échoué. Vérifiez que la fonction danger-alert est à jour.')
    else {
      setResult(sent ? `✓ Envoyé sur ${sent} téléphone${sent > 1 ? 's' : ''}` : '✓ Envoyé. Aucun joueur n\'a encore activé les notifications.')
      setTitle(''); setBody(''); setOpen(false)
    }
    void load()
  }

  return (
    <section className="panel">
      <div className="club-head">
        <div className="grow">
          <h2 style={{ margin: 0 }}>📢 Prévenir tous les joueurs</h2>
          <p className="hint" style={{ margin: 0 }}>Notification immédiate sur le téléphone des joueurs qui l'ont activée.</p>
        </div>
        {!open && <button type="button" className="btn ghost small" onClick={() => setOpen(true)}>Écrire</button>}
      </div>
      {result && <p className="push-ok">{result}</p>}
      {open && (
        <form onSubmit={send} style={{ marginTop: 10 }}>
          <div className="quick">
            {TEMPLATES.map((t) => (
              <button key={t.title} type="button" className={title === t.title ? 'on' : ''} onClick={() => { setTitle(t.title); setBody(t.body) }}>{t.title}</button>
            ))}
          </div>
          <input className="full" style={{ marginTop: 8 }} required minLength={2} maxLength={80} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Titre (ex. : Alerte orage)" aria-label="Titre" />
          <textarea className="full" style={{ marginTop: 6 }} rows={2} maxLength={240} value={body} onChange={(e) => setBody(e.target.value)} placeholder="Message (facultatif)" aria-label="Message" />
          {error && <p className="error">{error}</p>}
          <div className="row-gap" style={{ marginTop: 8, justifyContent: 'flex-end', display: 'flex', gap: 8 }}>
            <button type="button" className="btn ghost small" onClick={() => setOpen(false)}>Annuler</button>
            <button className="btn small" disabled={sending || title.trim().length < 2}>{sending ? 'Envoi…' : 'Envoyer maintenant'}</button>
          </div>
        </form>
      )}
      {history.length > 0 && (
        <ul className="bc-history">
          {history.map((b) => (
            <li key={b.id}>
              <strong>{b.title}</strong>
              <span className="muted small">{new Date(b.created_at).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })} · {b.sent_count == null ? 'en cours' : `${b.sent_count} téléphone${b.sent_count > 1 ? 's' : ''}`}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
