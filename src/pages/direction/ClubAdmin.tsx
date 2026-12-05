import { useState } from 'react'
import { useOutletContext } from 'react-router-dom'
import { fmtDate, KIND, usePosts, type Post, type PostKind } from '../../lib/posts'
import { supabase } from '../../lib/supabase'
import type { DirectionContext } from './DirectionLayout'

type Draft = {
  id?: string; kind: PostKind; title: string; body: string
  event_at: string; ends_at: string; hole: string; published: boolean
}
const EMPTY: Draft = { kind: 'actu', title: '', body: '', event_at: '', ends_at: '', hole: '', published: true }

// <input type="datetime-local"> travaille en heure locale sans fuseau.
const toLocalInput = (iso: string | null) => {
  if (!iso) return ''
  const d = new Date(iso)
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16)
}
const fromLocalInput = (v: string) => (v ? new Date(v).toISOString() : null)

function PostForm({ initial, holes, onDone, tenantId }: { initial: Draft; holes: number; tenantId: string; onDone: () => void }) {
  const [d, setD] = useState(initial)
  const [error, setError] = useState<string>()
  const [saving, setSaving] = useState(false)
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setD((x) => ({ ...x, [k]: v }))

  const save = async (e: React.FormEvent) => {
    e.preventDefault()
    setSaving(true)
    const row = {
      tenant_id: tenantId, kind: d.kind, title: d.title.trim(), body: d.body.trim(),
      event_at: fromLocalInput(d.event_at), ends_at: fromLocalInput(d.ends_at),
      hole: d.kind === 'fermeture' && d.hole ? Number(d.hole) : null, published: d.published,
      updated_at: new Date().toISOString(),
    }
    const { error } = d.id
      ? await supabase.from('posts').update(row).eq('id', d.id)
      : await supabase.from('posts').insert(row)
    setSaving(false)
    if (error) setError(error.message)
    else onDone()
  }

  return (
    <form className="form card" onSubmit={save}>
      <h2 style={{ marginTop: 0 }}>{d.id ? 'Modifier la publication' : 'Nouvelle publication'}</h2>
      <label>Type</label>
      <div className="chips">
        {(Object.keys(KIND) as PostKind[]).map((k) => (
          <button type="button" key={k} className={`chip ${d.kind === k ? 'on' : ''}`} onClick={() => set('kind', k)}>
            {KIND[k].icon} {KIND[k].label}
          </button>
        ))}
      </div>
      <label htmlFor="p-title">Titre</label>
      <input id="p-title" required maxLength={120} value={d.title} onChange={(e) => set('title', e.target.value)}
        placeholder={d.kind === 'fermeture' ? 'Ex. : Trou 12 fermé' : d.kind === 'competition' ? 'Ex. : Coupe du Président' : ''} />
      <label htmlFor="p-body">Texte</label>
      <textarea id="p-body" rows={4} maxLength={4000} value={d.body} onChange={(e) => set('body', e.target.value)} />
      {d.kind === 'fermeture' && (
        <>
          <label htmlFor="p-hole">Concerne</label>
          <select id="p-hole" value={d.hole} onChange={(e) => set('hole', e.target.value)}>
            <option value="">Tout le parcours</option>
            {Array.from({ length: holes }, (_, i) => <option key={i + 1} value={i + 1}>Trou {i + 1}</option>)}
          </select>
        </>
      )}
      {(d.kind === 'competition' || d.kind === 'fermeture') && (
        <>
          <label htmlFor="p-event">{d.kind === 'competition' ? 'Date de la compétition' : 'Début'}</label>
          <input id="p-event" type="datetime-local" value={d.event_at} onChange={(e) => set('event_at', e.target.value)} />
        </>
      )}
      <label htmlFor="p-ends">{d.kind === 'fermeture' ? 'Réouverture prévue' : 'Masquer automatiquement après'} (facultatif)</label>
      <input id="p-ends" type="datetime-local" value={d.ends_at} onChange={(e) => set('ends_at', e.target.value)} />
      <label className="check"><input type="checkbox" checked={d.published} onChange={(e) => set('published', e.target.checked)} /> Visible par les joueurs</label>
      {error && <p className="error">{error}</p>}
      <div className="row-between" style={{ marginTop: 14 }}>
        <button type="button" className="link" onClick={onDone}>Annuler</button>
        <button className="btn" disabled={saving}>{saving ? 'Enregistrement…' : 'Enregistrer'}</button>
      </div>
    </form>
  )
}

export function ClubAdmin() {
  const { tenant, role } = useOutletContext<DirectionContext>()
  const { posts, error, reload } = usePosts(tenant.id)
  const [editing, setEditing] = useState<Draft | null>(null)
  const canEdit = role === 'direction'

  const remove = async (p: Post) => {
    if (!window.confirm(`Supprimer « ${p.title} » ?`)) return
    await supabase.from('posts').delete().eq('id', p.id)
    void reload()
  }

  if (editing) {
    return <PostForm initial={editing} holes={tenant.holes} tenantId={tenant.id} onDone={() => { setEditing(null); void reload() }} />
  }

  const now = Date.now()
  return (
    <>
      <div className="row-between">
        <h2>Vie du club</h2>
        {canEdit && <button className="btn" onClick={() => setEditing(EMPTY)}>+ Publier</button>}
      </div>
      {error && <p className="error">{error}</p>}
      {posts && posts.length === 0 && <p className="muted">Aucune publication. Les joueurs verront ici les actus, compétitions et fermetures.</p>}
      <ul className="list">
        {posts?.map((p) => {
          const expired = p.ends_at && new Date(p.ends_at).getTime() < now
          return (
            <li key={p.id} className="card row">
              <span className="ic">{KIND[p.kind].icon}</span>
              <div className="grow">
                <strong>{p.title}</strong>
                <div className="muted small">
                  {KIND[p.kind].label}{p.hole ? ` · trou ${p.hole}` : ''}{p.event_at ? ` · ${fmtDate(p.event_at)}` : ''}
                  {p.ends_at ? ` · jusqu'au ${fmtDate(p.ends_at)}` : ''}
                </div>
                {!p.published && <span className="pill pill-warn">Brouillon</span>}
                {expired && <span className="pill pill-muted">Expirée</span>}
              </div>
              {canEdit && (
                <div className="actions">
                  <button className="link small" onClick={() => setEditing({
                    id: p.id, kind: p.kind, title: p.title, body: p.body, event_at: toLocalInput(p.event_at),
                    ends_at: toLocalInput(p.ends_at), hole: p.hole ? String(p.hole) : '', published: p.published,
                  })}>Modifier</button>
                  <button className="link small danger" onClick={() => void remove(p)}>Supprimer</button>
                </div>
              )}
            </li>
          )
        })}
      </ul>
    </>
  )
}
