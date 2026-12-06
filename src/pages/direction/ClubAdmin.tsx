import { useState } from 'react'
import { useOutletContext } from 'react-router-dom'
import { fmtDate, KIND, usePosts, type Post, type PostKind } from '../../lib/posts'
import { supabase } from '../../lib/supabase'
import { Locked, type DirectionContext } from './DirectionLayout'
import { BroadcastPanel } from './BroadcastPanel'

type Draft = {
  id?: string; kind: PostKind; title: string; body: string
  event_at: string; ends_at: string; hole: string; published: boolean
}
const EMPTY: Draft = { kind: 'actu', title: '', body: '', event_at: '', ends_at: '', hole: '', published: true }
const KIND_HINT: Record<PostKind, string> = {
  actu: 'Une info pour tous les joueurs',
  competition: 'Date, format, inscriptions',
  fermeture: 'Trou ou parcours fermé',
  club_house: 'Menu, soirée, horaires',
}
const PLACEHOLDER: Record<PostKind, string> = {
  actu: 'Ex. : Nouveau chariot de practice',
  competition: 'Ex. : Coupe du Président',
  fermeture: 'Ex. : Trou 12 fermé pour travaux',
  club_house: 'Ex. : Soirée beaujolais vendredi',
}

// <input type="datetime-local"> travaille en heure locale sans fuseau.
const toLocalInput = (iso: string | null) => {
  if (!iso) return ''
  const d = new Date(iso)
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16)
}
const fromLocalInput = (v: string) => (v ? new Date(v).toISOString() : null)
const toDraft = (p: Post): Draft => ({
  id: p.id, kind: p.kind, title: p.title, body: p.body, event_at: toLocalInput(p.event_at),
  ends_at: toLocalInput(p.ends_at), hole: p.hole ? String(p.hole) : '', published: p.published,
})

function PostForm({ initial, holes, onDone, tenantId, kinds }: { initial: Draft; holes: number; tenantId: string; onDone: () => void; kinds: PostKind[] }) {
  const [d, setD] = useState(initial)
  const [error, setError] = useState<string>()
  const [saving, setSaving] = useState(false)
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setD((x) => ({ ...x, [k]: v }))
  const dated = d.kind === 'competition' || d.kind === 'fermeture'

  const save = async (e: React.FormEvent) => {
    e.preventDefault()
    setSaving(true)
    const row = {
      tenant_id: tenantId, kind: d.kind, title: d.title.trim(), body: d.body.trim(),
      event_at: dated ? fromLocalInput(d.event_at) : null, ends_at: fromLocalInput(d.ends_at),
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
    <form className="dir-page" onSubmit={save}>
      <button type="button" className="back" onClick={onDone}>‹ Vie du club</button>
      <section className="panel">
        <h2>{d.id ? 'Modifier la publication' : 'Nouvelle publication'}</h2>
        <div className="kind-tiles" role="radiogroup" aria-label="Type">
          {kinds.map((k) => (
            <button type="button" key={k} role="radio" aria-checked={d.kind === k}
              className={`kind-tile ${d.kind === k ? 'on' : ''}`} onClick={() => set('kind', k)}>
              <span className="kt-ic">{KIND[k].icon}</span>
              <strong>{KIND[k].label}</strong>
              <span>{KIND_HINT[k]}</span>
            </button>
          ))}
        </div>

        <label className="lbl" htmlFor="p-title">Titre</label>
        <input id="p-title" className="full" required maxLength={120} value={d.title}
          onChange={(e) => set('title', e.target.value)} placeholder={PLACEHOLDER[d.kind]} />
        <label className="lbl" htmlFor="p-body">Texte <span className="muted">(facultatif)</span></label>
        <textarea id="p-body" className="full" rows={4} maxLength={4000} value={d.body} onChange={(e) => set('body', e.target.value)} />

        {d.kind === 'fermeture' && (
          <>
            <span className="lbl">Concerne</span>
            <div className="hole-grid">
              <button type="button" className={`wide ${!d.hole ? 'on' : ''}`} onClick={() => set('hole', '')}>Tout le parcours</button>
              {Array.from({ length: holes }, (_, i) => String(i + 1)).map((h) => (
                <button type="button" key={h} className={d.hole === h ? 'on' : ''} onClick={() => set('hole', h)}>{h}</button>
              ))}
            </div>
          </>
        )}
        <div className={`date-row ${dated ? '' : 'single'}`}>
          {dated && (
            <div>
              <label className="lbl" htmlFor="p-event">{d.kind === 'competition' ? 'Date de la compétition' : 'Début'}</label>
              <input id="p-event" className="full" type="datetime-local" value={d.event_at} onChange={(e) => set('event_at', e.target.value)} />
            </div>
          )}
          <div>
            <label className="lbl" htmlFor="p-ends">{d.kind === 'fermeture' ? 'Réouverture prévue' : 'Masquer après le'} <span className="muted">(facultatif)</span></label>
            <input id="p-ends" className="full" type="datetime-local" value={d.ends_at} onChange={(e) => set('ends_at', e.target.value)} />
          </div>
        </div>
        <label className="toggle-row">
          <span><strong>Visible par les joueurs</strong><em>Sinon, gardée en brouillon</em></span>
          <input type="checkbox" className="ios" checked={d.published} onChange={(e) => set('published', e.target.checked)} />
        </label>
        {error && <p className="error">{error}</p>}
      </section>
      <div className="sticky-actions">
        <button type="button" className="btn ghost" onClick={onDone}>Annuler</button>
        <button className="btn" disabled={saving || !d.title.trim()}>{saving ? 'Enregistrement…' : d.id ? 'Enregistrer' : 'Publier'}</button>
      </div>
    </form>
  )
}

type Filter = 'tout' | PostKind

export function ClubAdmin() {
  const { tenant, role, has } = useOutletContext<DirectionContext>()
  const club = has('vie_club')
  // Sans l'option « Vie du club », seules les fermetures restent publiables (offre Essentiel).
  const allowed: PostKind[] = club ? (Object.keys(KIND) as PostKind[]) : ['fermeture']
  const { posts, error, reload } = usePosts(tenant.id)
  const [editing, setEditing] = useState<Draft | null>(null)
  const [filter, setFilter] = useState<Filter>('tout')
  const [confirm, setConfirm] = useState<string>()
  const [vis, setVis] = useState<Record<string, boolean>>({})
  const [err, setErr] = useState<string>()
  const canEdit = role === 'direction'

  const remove = async (p: Post) => {
    setConfirm(undefined)
    const { error } = await supabase.from('posts').delete().eq('id', p.id)
    if (error) setErr(error.message)
    void reload()
  }
  const toggle = async (p: Post, published: boolean) => {
    navigator.vibrate?.(10)
    setVis((v) => ({ ...v, [p.id]: published }))
    const { error } = await supabase.from('posts').update({ published, updated_at: new Date().toISOString() }).eq('id', p.id)
    if (error) { setErr(error.message); setVis((v) => ({ ...v, [p.id]: p.published })) }
    void reload()
  }

  if (editing) {
    return <PostForm kinds={allowed} initial={editing.id ? editing : { ...editing, kind: allowed.includes(editing.kind) ? editing.kind : allowed[0] }} holes={tenant.holes} tenantId={tenant.id} onDone={() => { setEditing(null); void reload() }} />
  }

  const now = Date.now()
  const all = (posts ?? []).map((p) => ({ ...p, published: vis[p.id] ?? p.published }))
  const kinds = (Object.keys(KIND) as PostKind[]).filter((k) => all.some((p) => p.kind === k))
  const list = all.filter((p) => filter === 'tout' || p.kind === filter)
  const expired = (p: Post) => !!p.ends_at && new Date(p.ends_at).getTime() < now
  const sections: [string, Post[]][] = [
    ['En ligne', list.filter((p) => p.published && !expired(p))],
    ['Brouillons', list.filter((p) => !p.published && !expired(p))],
    ['Terminées', list.filter(expired)],
  ]

  return (
    <div className="dir-page">
      <section className="panel club-head">
        <div className="grow">
          <h2>Vie du club</h2>
          <p className="hint" style={{ margin: 0 }}>Actus, compétitions, fermetures et club house, affichés sur l'appli des joueurs.</p>
        </div>
        {canEdit && <button className="btn" onClick={() => setEditing(EMPTY)}>＋ Publier</button>}
      </section>
      {canEdit && (has('messages') ? <BroadcastPanel tenantId={tenant.id} />
        : <Locked title="Prévenir tous les joueurs">Envoyez une notification à tous les joueurs du golf (alerte orage, compétition…).</Locked>)}
      {!club && <Locked title="Actus, compétitions, club house">Seules les fermetures sont publiables avec votre offre.</Locked>}
      {(error || err) && <p className="error">{error ?? err}</p>}

      {kinds.length > 1 && (
        <div className="quick">
          <button type="button" className={filter === 'tout' ? 'on' : ''} onClick={() => setFilter('tout')}>Tout · {all.length}</button>
          {kinds.map((k) => (
            <button type="button" key={k} className={filter === k ? 'on' : ''} onClick={() => setFilter(k)}>
              {KIND[k].icon} {KIND[k].label} · {all.filter((p) => p.kind === k).length}
            </button>
          ))}
        </div>
      )}

      {posts && posts.length === 0 && (
        <div className="empty">
          <span>📣</span>
          Aucune publication. Les joueurs verront ici les actus, compétitions et fermetures.
          {canEdit && <button className="btn" onClick={() => setEditing(EMPTY)}>Écrire la première</button>}
        </div>
      )}

      {sections.filter(([, ps]) => ps.length).map(([title, ps]) => (
        <section key={title}>
          <h3 className="tile-group">{title} · {ps.length}</h3>
          <ul className="plist">
            {ps.map((p) => (
              <li key={p.id} className={`pcard k-${p.kind} ${p.published && !expired(p) ? '' : 'dim'}`}>
                <button type="button" className="pcard-main" disabled={!canEdit} onClick={() => setEditing(toDraft(p))}>
                  <span className="pcard-ic">{KIND[p.kind].icon}</span>
                  <span className="grow">
                    <strong>{p.title}</strong>
                    <span className="pcard-meta">
                      {KIND[p.kind].label}
                      {p.kind === 'fermeture' && (p.hole ? ` · trou ${p.hole}` : ' · tout le parcours')}
                      {p.event_at && ` · ${fmtDate(p.event_at)}`}
                      {p.ends_at && ` · jusqu'au ${fmtDate(p.ends_at, false)}`}
                    </span>
                    {p.body && <span className="pcard-body">{p.body}</span>}
                  </span>
                </button>
                {canEdit && (
                  <div className="pcard-actions">
                    <label className="mini-toggle">
                      <input type="checkbox" className="ios" checked={p.published} onChange={(e) => void toggle(p, e.target.checked)} />
                      {p.published ? 'Visible' : 'Masquée'}
                    </label>
                    {confirm === p.id ? (
                      <span className="confirm">
                        Supprimer ?
                        <button type="button" className="link small danger" onClick={() => void remove(p)}>Oui</button>
                        <button type="button" className="link small" onClick={() => setConfirm(undefined)}>Non</button>
                      </span>
                    ) : (
                      <button type="button" className="link small danger" onClick={() => setConfirm(p.id)}>Supprimer</button>
                    )}
                  </div>
                )}
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  )
}
