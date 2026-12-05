import { useState } from 'react'
import { fmtDate, KIND, usePosts, type PostKind } from '../lib/posts'
import { useTenant } from '../lib/useTenant'

export function ClubNews() {
  const tenant = useTenant()
  const { posts } = usePosts(tenant?.id)
  const [kind, setKind] = useState<PostKind | 'tout'>('tout')
  // Les membres connectés voient aussi les brouillons/expirées via la RLS : on ne montre ici que le public.
  const visible = (posts ?? []).filter((p) => p.published && (!p.ends_at || new Date(p.ends_at) > new Date()))
  const shown = kind === 'tout' ? visible : visible.filter((p) => p.kind === kind)

  return (
    <>
      <h2>Vie du club</h2>
      <div className="chips">
        <button className={`chip ${kind === 'tout' ? 'on' : ''}`} onClick={() => setKind('tout')}>Tout</button>
        {(Object.keys(KIND) as PostKind[]).map((k) => (
          <button key={k} className={`chip ${kind === k ? 'on' : ''}`} onClick={() => setKind(k)}>{KIND[k].icon} {KIND[k].label}</button>
        ))}
      </div>
      {posts === null && <p className="muted">Chargement…</p>}
      {posts && shown.length === 0 && <p className="muted">Rien de neuf pour l'instant.</p>}
      <ul className="list">
        {shown.map((p) => (
          <li key={p.id} className={`card row top ${p.kind === 'fermeture' ? 'closure' : ''}`}>
            <span className="ic">{KIND[p.kind].icon}</span>
            <div className="grow">
              <strong>{p.title}</strong>
              {(p.event_at || p.ends_at || p.hole) && (
                <div className="small meta">
                  {p.hole ? `Trou ${p.hole}` : ''}{p.hole && p.event_at ? ' · ' : ''}
                  {p.event_at ? (p.kind === 'competition' ? fmtDate(p.event_at) : `À partir du ${fmtDate(p.event_at)}`) : ''}
                  {p.ends_at && p.kind === 'fermeture' ? ` · réouverture prévue le ${fmtDate(p.ends_at)}` : ''}
                </div>
              )}
              {p.body && <p className="small body">{p.body}</p>}
            </div>
          </li>
        ))}
      </ul>
    </>
  )
}
