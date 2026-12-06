import { useCallback, useEffect, useState } from 'react'
import { Link, useOutletContext, useParams } from 'react-router-dom'
import { categoryOf } from '../../data/demo'
import { fmtDate } from '../../lib/posts'
import { supabase } from '../../lib/supabase'
import type { DirectionContext } from './DirectionLayout'
import { STATUS_LABEL, StatusSelect, type Status, type Ticket } from './Tickets'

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
type Event = { id: number; kind: 'statut' | 'note' | 'ia' | 'public'; status: Status | null; note: string | null; user_id: string | null; created_at: string }

export function TicketDetail() {
  const { id } = useParams()
  const { tenant } = useOutletContext<DirectionContext>()
  const [ticket, setTicket] = useState<Ticket | null>()
  const [reports, setReports] = useState<Report[]>([])
  const [photos, setPhotos] = useState<Record<string, string>>({})
  const [events, setEvents] = useState<Event[]>([])
  const [emails, setEmails] = useState<Record<string, string>>({})
  const [note, setNote] = useState('')
  const [publicNote, setPublicNote] = useState<string>()
  const [error, setError] = useState<string>()
  const [zoom, setZoom] = useState<string>()

  const load = useCallback(async () => {
    if (!id) return
    const [t, r, e] = await Promise.all([
      supabase.from('tickets').select('id, hole, category, urgent, status, report_count, first_reported_at, last_reported_at, summary, public_note').eq('id', id).maybeSingle(),
      supabase.from('reports').select('id, description, photo_path, created_at, players(pseudo)').eq('ticket_id', id).order('created_at', { ascending: false }),
      supabase.from('ticket_events').select('id, kind, status, note, user_id, created_at').eq('ticket_id', id).order('created_at'),
    ])
    const err = t.error ?? r.error ?? e.error
    if (err) { setError(err.message); return }
    setTicket(t.data as Ticket | null)
    setPublicNote((t.data as Ticket | null)?.public_note ?? '')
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
  useEffect(() => {
    supabase.rpc('member_emails', { t: tenant.id }).then(({ data }) => {
      setEmails(Object.fromEntries(((data ?? []) as { user_id: string; email: string }[]).map((m) => [m.user_id, m.email])))
    })
  }, [tenant.id])

  if (ticket === undefined) return <p className="muted">Chargement…</p>
  if (ticket === null) return <p>Ticket introuvable. <Link to="/direction">Retour</Link></p>

  const cat = categoryOf(ticket.category)
  const setStatus = async (status: Status) => {
    setTicket({ ...ticket, status })
    const { error } = await supabase.from('tickets').update({ status }).eq('id', ticket.id)
    if (error) setError(error.message)
    void load()
  }
  const savePublicNote = async (text: string) => {
    const { error } = await supabase.from('tickets').update({ public_note: text.trim() || null }).eq('id', ticket.id)
    if (error) { setError(error.message); return }
    void load()
  }
  const addNote = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!note.trim()) return
    const { error } = await supabase.from('ticket_events').insert({ ticket_id: ticket.id, tenant_id: tenant.id, kind: 'note', note: note.trim() })
    if (error) { setError(error.message); return }
    setNote('')
    void load()
  }

  return (
    <>
      <Link to="/direction" className="link small">← Tous les tickets</Link>
      <div className={`card ${ticket.urgent ? 'urgent' : ''}`} style={{ marginTop: 10 }}>
        <div className="row-between">
          <h2 style={{ margin: 0 }}>{cat?.icon} Trou {ticket.hole} · {cat?.label ?? ticket.category}</h2>
          {ticket.urgent && <span className="pill pill-crit">⚠️ Urgent</span>}
        </div>
        {ticket.summary && <p className="ai-summary">🤖 {ticket.summary}</p>}
        <p className="muted small">
          Signalé par <strong>{ticket.report_count}</strong> joueur{ticket.report_count > 1 ? 's' : ''} ·
          premier le {fmtDate(ticket.first_reported_at)} · dernier le {fmtDate(ticket.last_reported_at)}
        </p>
        <div style={{ marginTop: 8 }}><StatusSelect value={ticket.status} onChange={(s) => void setStatus(s)} /></div>
      </div>
      {error && <p className="error">{error}</p>}

      <div className="card public-note">
        <h3>💬 Message aux joueurs</h3>
        <p className="muted small">Affiché aux golfeurs sur l'accueil et dans le suivi de leurs signalements.</p>
        <div className="chips">
          {PUBLIC_NOTES.map((n) => (
            <button type="button" key={n} className={`chip ${publicNote === n ? 'on' : ''}`} onClick={() => setPublicNote(n)}>{n}</button>
          ))}
        </div>
        <textarea rows={2} maxLength={280} value={publicNote ?? ''} onChange={(e) => setPublicNote(e.target.value)}
          placeholder="Ex. : travaux à voter lors de la prochaine AG" />
        <div className="row-gap">
          <button type="button" className="btn small" disabled={(publicNote ?? '').trim() === (ticket.public_note ?? '')}
            onClick={() => void savePublicNote(publicNote ?? '')}>Publier</button>
          {ticket.public_note && <button type="button" className="link small" onClick={() => void savePublicNote('')}>Retirer le message</button>}
        </div>
      </div>

      <h2>Signalements ({reports.length})</h2>
      <ul className="list">
        {reports.map((r) => (
          <li key={r.id} className="card">
            <div className="muted small">{fmtDate(r.created_at)}{r.players ? ` · ${r.players.pseudo}` : ''}</div>
            <p>{r.description || <em className="muted">Sans description</em>}</p>
            {r.photo_path && photos[r.photo_path] && (
              <button className="photo-btn" onClick={() => setZoom(photos[r.photo_path!])} aria-label="Agrandir la photo">
                <img src={photos[r.photo_path]} alt="Photo du signalement" className="thumb" loading="lazy" />
              </button>
            )}
          </li>
        ))}
      </ul>

      <h2>Suivi</h2>
      <ul className="timeline">
        {events.length === 0 && <li className="muted small">Aucune action pour l'instant.</li>}
        {events.map((ev) => (
          <li key={ev.id}>
            <span className="muted small">{fmtDate(ev.created_at)} · {ev.kind === 'ia' ? 'Assistant IA' : ev.user_id ? emails[ev.user_id] ?? 'Membre' : 'Système'}</span>
            <div className={ev.kind === 'ia' ? 'ai-event' : ''}>{ev.kind === 'ia' && '🤖 '}{ev.kind === 'public' && '💬 Message aux joueurs : '}{ev.kind === 'statut' ? <>Statut → <strong>{STATUS_LABEL[ev.status!]}</strong></> : ev.note}</div>
          </li>
        ))}
      </ul>
      <form onSubmit={addNote} className="form note-form">
        <textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Ajouter une note (ex. : équipe terrain prévenue)" maxLength={2000} />
        <button className="btn" disabled={!note.trim()}>Ajouter</button>
      </form>

      {zoom && (
        <div className="lightbox" onClick={() => setZoom(undefined)} role="dialog" aria-label="Photo">
          <img src={zoom} alt="Photo du signalement" />
        </div>
      )}
    </>
  )
}
