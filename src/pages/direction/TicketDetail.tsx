import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useOutletContext, useParams } from 'react-router-dom'
import { categoryOf } from '../../data/demo'
import { fmtDate } from '../../lib/posts'
import { supabase } from '../../lib/supabase'
import { notifyResolved } from '../../lib/push'
import type { DirectionContext } from './DirectionLayout'
import { ago, selectTickets, STATUS_LABEL, StatusStepper, type Status, type Ticket } from './Tickets'
import { shortName, useTeam } from '../../lib/team'
import { compressImage } from '../../lib/image'

// Réponses fréquentes de la direction, à compléter librement.
const PUBLIC_NOTES = [
  'Intervention prévue cette semaine',
  'Travaux programmés cet hiver',
  'Doit être voté en AG',
  'En attente de budget',
  'Dépend de la météo',
  'Hors du périmètre du golf (commune)',
]

type Report = { id: string; description: string; photo_path: string | null; created_at: string; players: { pseudo: string } | null }
type Event = { id: number; kind: 'statut' | 'note' | 'ia' | 'public' | 'assign' | 'photo'; status: Status | null; note: string | null; user_id: string | null; created_at: string }
type Save = 'idle' | 'saving' | 'saved' | 'error'

export function TicketDetail() {
  const { id } = useParams()
  const { tenant, userId, has } = useOutletContext<DirectionContext>()
  const { members } = useTeam(tenant.id)
  const [uploading, setUploading] = useState(false)
  const photoInput = useRef<HTMLInputElement>(null)
  const [ticket, setTicket] = useState<Ticket | null>()
  const [reports, setReports] = useState<Report[]>([])
  const [photos, setPhotos] = useState<Record<string, string>>({})
  const [events, setEvents] = useState<Event[]>([])
  const [emails, setEmails] = useState<Record<string, string>>({})
  const [note, setNote] = useState('')
  const [publicNote, setPublicNote] = useState('')
  const [error, setError] = useState<string>()
  const [zoom, setZoom] = useState<string>()
  const [save, setSave] = useState<Save>('idle')
  const saveTimer = useRef<number>(undefined)

  const load = useCallback(async () => {
    if (!id) return
    const [t, r, e] = await Promise.all([
      selectTickets<Ticket>((cols) => supabase.from('tickets').select(cols).eq('id', id).maybeSingle() as unknown as PromiseLike<{ data: Ticket | null; error: { code?: string; message: string } | null }>),
      supabase.from('reports').select('id, description, photo_path, created_at, players(pseudo)').eq('ticket_id', id).order('created_at', { ascending: false }),
      supabase.from('ticket_events').select('id, kind, status, note, user_id, created_at').eq('ticket_id', id).order('created_at', { ascending: false }),
    ])
    const err = t.error ?? r.error ?? e.error
    if (err) { setError(err.message); return }
    setTicket(t.data as Ticket | null)
    setReports((r.data ?? []) as unknown as Report[])
    setEvents((e.data ?? []) as Event[])
    // Photos privées : liens signés valables 1 heure.
    const paths = (r.data ?? []).map((x) => x.photo_path).filter((p): p is string => !!p)
    if (paths.length) {
      const { data } = await supabase.storage.from('report-photos').createSignedUrls(paths, 3600)
      setPhotos(Object.fromEntries((data ?? []).filter((s) => s.signedUrl).map((s) => [s.path, s.signedUrl])))
    }
  }, [id])

  useEffect(() => { void load() }, [load])
  useEffect(() => { setPublicNote(ticket?.public_note ?? '') }, [ticket?.id, ticket?.public_note])
  useEffect(() => {
    supabase.rpc('member_emails', { t: tenant.id }).then(({ data }) => {
      setEmails(Object.fromEntries(((data ?? []) as { user_id: string; email: string }[]).map((m) => [m.user_id, m.email])))
    })
  }, [tenant.id])
  useEffect(() => () => window.clearTimeout(saveTimer.current), [])

  if (ticket === undefined) return <p className="muted">Chargement…</p>
  if (ticket === null) return <p>Ticket introuvable. <Link to="/direction">Retour</Link></p>

  const flash = (s: Save) => {
    setSave(s)
    window.clearTimeout(saveTimer.current)
    if (s === 'saved') saveTimer.current = window.setTimeout(() => setSave('idle'), 1400)
  }
  const cat = categoryOf(ticket.category)
  const setStatus = async (status: Status) => {
    if (status === ticket.status) return
    setTicket({ ...ticket, status })
    flash('saving')
    const { error } = await supabase.from('tickets').update({ status }).eq('id', ticket.id)
    if (error) { setError(error.message); flash('error') } else { flash('saved'); if (status === 'resolu') notifyResolved(ticket.id) }
    void load()
  }
  // Message public : enregistré au choix d'une réponse rapide ou en quittant le champ.
  const savePublicNote = async (text: string) => {
    const value = text.trim() || null
    if (value === (ticket.public_note ?? null)) return
    setPublicNote(text)
    flash('saving')
    const { error } = await supabase.from('tickets').update({ public_note: value }).eq('id', ticket.id)
    if (error) { setError(error.message); flash('error'); return }
    flash('saved')
    void load()
  }
  const assign = async (uid: string | null) => {
    setTicket({ ...ticket, assigned_to: uid })
    flash('saving')
    const { error } = await supabase.from('tickets').update({ assigned_to: uid }).eq('id', ticket.id)
    if (error) { setError(error.message); flash('error') } else flash('saved')
    void load()
  }
  const uploadAfter = async (file: File) => {
    setUploading(true); setError(undefined)
    try {
      const blob = await compressImage(file)
      const path = `${tenant.slug}/${ticket.id}-${Date.now()}.jpg`
      const up = await supabase.storage.from('after-photos').upload(path, blob, { contentType: 'image/jpeg' })
      if (up.error) throw up.error
      const { error } = await supabase.from('tickets').update({ after_photo: path }).eq('id', ticket.id)
      if (error) throw error
      flash('saved')
      void load()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Envoi de la photo impossible')
    } finally {
      setUploading(false)
    }
  }
  const afterUrl = ticket.after_photo ? supabase.storage.from('after-photos').getPublicUrl(ticket.after_photo).data.publicUrl : null
  const addNote = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!note.trim()) return
    const { error } = await supabase.from('ticket_events').insert({ ticket_id: ticket.id, tenant_id: tenant.id, kind: 'note', note: note.trim() })
    if (error) { setError(error.message); return }
    setNote('')
    void load()
  }
  const shots = reports.filter((r) => r.photo_path && photos[r.photo_path])

  return (
    <div className="dir-page">
      <div className={`save-pill ${save}`} aria-live="polite">
        {save === 'saving' && 'Enregistrement…'}
        {save === 'saved' && '✓ Enregistré'}
        {save === 'error' && '⚠️ Non enregistré'}
      </div>
      <Link to="/direction" className="back">‹ Tickets</Link>

      <section className={`panel tk-hero ${ticket.urgent ? 'urgent' : ''}`}>
        <div className="hero-top">
          <span className="tcard-ic big">{cat?.icon ?? '📌'}</span>
          <div className="grow">
            <h2>Trou {ticket.hole} · {cat?.label ?? ticket.category}</h2>
            <div className="tcard-meta">
              {ticket.urgent && <span className="pill pill-crit">⚠️ Urgent</span>}
              <span>👤 {ticket.report_count} joueur{ticket.report_count > 1 ? 's' : ''}</span>
              <span>depuis le {new Date(ticket.first_reported_at).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })}</span>
              <span>dernier {ago(ticket.last_reported_at)}</span>
            </div>
          </div>
        </div>
        {ticket.summary && <p className="ai-box">🤖 {ticket.summary}</p>}
        <StatusStepper value={ticket.status} onChange={(s) => void setStatus(s)} />
      </section>
      {error && <p className="error">{error}</p>}

      <section className="panel">
        <div className="panel-head">
          <h2>👷 Intervention</h2>
          <span className="muted small">{ticket.assigned_to ? (ticket.assigned_to === userId ? 'Confié à vous' : `Confié à ${shortName(members.find((m) => m.user_id === ticket.assigned_to)?.email) || 'l\'équipe'}`) : 'Personne'}</span>
        </div>
        {!has('equipe') ? (
          <p className="hint">🔒 Confier les tickets à l'équipe terrain fait partie de l'offre Club.</p>
        ) : members.length > 1 ? (
          <div className="quick assign">
            <button type="button" className={!ticket.assigned_to ? 'on' : ''} onClick={() => void assign(null)}>Personne</button>
            {members.map((m) => (
              <button key={m.user_id} type="button" className={ticket.assigned_to === m.user_id ? 'on' : ''} onClick={() => void assign(m.user_id)}>
                {m.user_id === userId ? 'Moi' : shortName(m.email)}{m.role === 'staff' ? ' 👷' : ''}
              </button>
            ))}
          </div>
        ) : (
          <p className="hint">Invitez votre jardinier dans <Link to="/direction/golf" className="link small">Golf → Équipe</Link> pour lui confier ce ticket.</p>
        )}
        <div className="after">
          {afterUrl ? (
            <button type="button" className="after-photo" onClick={() => setZoom(afterUrl)} aria-label="Agrandir la photo après">
              <img src={afterUrl} alt="Après intervention" /><span>Après</span>
            </button>
          ) : null}
          <div className="grow">
            <button type="button" className="btn ghost small" disabled={uploading} onClick={() => photoInput.current?.click()}>
              {uploading ? 'Envoi…' : afterUrl ? '📸 Changer la photo après' : '📸 Ajouter une photo après'}
            </button>
            <p className="hint" style={{ margin: '6px 0 0' }}>Les joueurs qui ont signalé la reçoivent avec le « C'est réparé ! ».</p>
            {afterUrl && ticket.status !== 'resolu' && (
              <button type="button" className="btn small" style={{ marginTop: 8 }} onClick={() => void setStatus('resolu')}>✓ Marquer résolu</button>
            )}
          </div>
          <input ref={photoInput} type="file" accept="image/*" capture="environment" hidden
            onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void uploadAfter(f) }} />
        </div>
      </section>

      <section className="panel">
        <div className="panel-head">
          <h2>💬 Message aux joueurs</h2>
          <span className="muted small">{ticket.public_note ? 'Affiché' : 'Aucun'}</span>
        </div>
        <p className="hint">Visible sur l'accueil et dans le suivi des joueurs qui ont signalé.</p>
        <div className="field">
          <input value={publicNote} maxLength={280} placeholder="Ex. : travaux à voter lors de la prochaine AG"
            onChange={(e) => setPublicNote(e.target.value)} onBlur={() => void savePublicNote(publicNote)}
            onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur() }} aria-label="Message aux joueurs" />
          {publicNote && <button type="button" className="clear" aria-label="Retirer le message" onClick={() => void savePublicNote('')}>✕</button>}
        </div>
        <div className="quick">
          {PUBLIC_NOTES.map((n) => (
            <button type="button" key={n} className={publicNote === n ? 'on' : ''} onClick={() => void savePublicNote(n)}>{n}</button>
          ))}
        </div>
      </section>

      {shots.length > 0 && (
        <section className="panel">
          <h2>Photos ({shots.length})</h2>
          <div className="gallery">
            {shots.map((r) => (
              <button key={r.id} type="button" onClick={() => setZoom(photos[r.photo_path!])} aria-label="Agrandir la photo">
                <img src={photos[r.photo_path!]} alt="Photo du signalement" loading="lazy" />
              </button>
            ))}
          </div>
        </section>
      )}

      <section className="panel">
        <h2>Ce que disent les joueurs ({reports.length})</h2>
        <ul className="quotes">
          {reports.map((r) => (
            <li key={r.id}>
              <div className="q-head"><strong>{r.players?.pseudo ?? 'Joueur'}</strong><span>{ago(r.created_at)}</span></div>
              <p>{r.description || <em className="muted">Sans description{r.photo_path ? ' (photo)' : ''}</em>}</p>
            </li>
          ))}
        </ul>
      </section>

      <section className="panel">
        <h2>Suivi interne</h2>
        <form onSubmit={addNote} className="note-row">
          <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={2000} placeholder="Ajouter une note (ex. : équipe terrain prévenue)" aria-label="Note interne" />
          <button className="btn small" disabled={!note.trim()}>Ajouter</button>
        </form>
        <ul className="timeline">
          {events.length === 0 && <li className="muted small">Aucune action pour l'instant.</li>}
          {events.map((ev) => (
            <li key={ev.id} className={`ev-${ev.kind}`}>
              <div className="ev-body">
                {ev.kind === 'ia' && '🤖 '}{ev.kind === 'public' && <>💬 Message aux joueurs : </>}
                {ev.kind === 'statut' ? <>Statut → <strong>{STATUS_LABEL[ev.status!]}</strong></>
                  : ev.kind === 'assign' ? <>👷 Confié à <strong>{ev.note === 'personne' ? 'personne' : shortName(ev.note ?? '')}</strong></>
                  : ev.kind === 'photo' ? <>📸 Photo après intervention ajoutée</>
                  : ev.note ?? <em className="muted">message retiré</em>}
              </div>
              <span className="muted small">{fmtDate(ev.created_at)} · {ev.kind === 'ia' ? 'Assistant IA' : ev.user_id ? emails[ev.user_id] ?? 'Membre' : 'Système'}</span>
            </li>
          ))}
        </ul>
      </section>

      {zoom && (
        <div className="lightbox" onClick={() => setZoom(undefined)} role="dialog" aria-label="Photo">
          <img src={zoom} alt="Photo du signalement" />
        </div>
      )}
    </div>
  )
}
