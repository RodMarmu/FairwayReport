import { useState } from 'react'
import { categoriesOf, type Category } from '../../lib/categories'

const EMOJIS = ['⛱️', '🟢', '💧', '🌳', '🪧', '⚠️', '🦆', '🌊', '🛤️', '🚧', '🛺', '🚻', '🗑️', '🪑', '🚰', '🍂', '🐗', '🦔', '🐝', '🌾',
  '🕳️', '🧱', '⛳', '🏌️', '🎯', '🔧', '💡', '🚫', '🧹', '🅿️']

// Identifiant technique (lettres minuscules et _), unique, tiré du nom.
function makeId(label: string, taken: Set<string>) {
  const base = label.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z]+/g, '_')
    .replace(/^_+|_+$/g, '').slice(0, 30) || 'categorie'
  let id = base
  for (let n = 2; taken.has(id); n++) id = `${base}_${'abcdefghijklmnopqrstuvwxyz'[n % 26]}`
  return id
}

// Catégories du golf : ordre, nom, icône, urgente (alerte immédiate), masquée.
export function CategoriesEditor({ value, onChange }: { value: Category[] | null; onChange: (v: Category[] | null) => void }) {
  const list = categoriesOf({ categories: value })
  const [open, setOpen] = useState<string>()
  const set = (next: Category[]) => onChange(next)
  const update = (id: string, patch: Partial<Category>) => set(list.map((c) => (c.id === id ? { ...c, ...patch } : c)))
  const move = (id: string, dir: -1 | 1) => {
    const i = list.findIndex((c) => c.id === id)
    const j = i + dir
    if (j < 0 || j >= list.length) return
    const next = [...list]
    ;[next[i], next[j]] = [next[j], next[i]]
    set(next)
  }
  const add = () => {
    const id = makeId('nouvelle', new Set(list.map((c) => c.id)))
    set([...list.filter((c) => c.id !== 'danger'), { id, label: 'Nouvelle catégorie', icon: '📌' }, ...list.filter((c) => c.id === 'danger')])
    setOpen(id)
  }
  // Nouvelle catégorie : son identifiant suit le nom choisi (lisible pour l'IA et les exports).
  const done = (c: Category) => {
    if (/^nouvelle(_[a-z])?$/.test(c.id) && c.label.trim() && c.label !== 'Nouvelle catégorie') {
      const id = makeId(c.label, new Set(list.filter((x) => x.id !== c.id).map((x) => x.id)))
      set(list.map((x) => (x.id === c.id ? { ...x, id, label: x.label.trim() } : x)))
    }
    setOpen(undefined)
  }
  const remove = (id: string) => { set(list.filter((c) => c.id !== id)); setOpen(undefined) }

  return (
    <div className="cats">
      <ul className="cat-list">
        {list.map((c) => {
          const editing = open === c.id
          return (
            <li key={c.id} className={`${editing ? 'editing' : ''} ${c.hidden ? 'is-hidden' : ''}`}>
              <button type="button" className="cat-row" onClick={() => setOpen(editing ? undefined : c.id)}>
                <span className="cat-ic">{c.icon}</span>
                <span className="grow">{c.label}</span>
                {c.urgent && <span className="pill pill-crit">Urgent</span>}
                {c.hidden && <span className="pill pill-muted">Masquée</span>}
                <span className="muted">{editing ? '▴' : '▾'}</span>
              </button>
              {editing && (
                <div className="cat-edit">
                  <input className="full" value={c.label} maxLength={40} aria-label="Nom de la catégorie"
                    onChange={(e) => update(c.id, { label: e.target.value })} />
                  <div className="emoji-grid" role="radiogroup" aria-label="Icône">
                    {EMOJIS.map((e) => (
                      <button key={e} type="button" role="radio" aria-checked={c.icon === e} className={c.icon === e ? 'on' : ''}
                        onClick={() => update(c.id, { icon: e })}>{e}</button>
                    ))}
                  </div>
                  <label className="switch">
                    <input type="checkbox" checked={!!c.urgent} disabled={c.id === 'danger'}
                      onChange={(e) => update(c.id, { urgent: e.target.checked })} />
                    <span>Urgente : alerte immédiate de la direction</span>
                  </label>
                  {c.id !== 'danger' && (
                    <label className="switch">
                      <input type="checkbox" checked={!!c.hidden} onChange={(e) => update(c.id, { hidden: e.target.checked })} />
                      <span>Masquée (les joueurs ne la voient plus)</span>
                    </label>
                  )}
                  <div className="row-gap">
                    <button type="button" className="icon-btn" aria-label="Monter" onClick={() => move(c.id, -1)}>↑</button>
                    <button type="button" className="icon-btn" aria-label="Descendre" onClick={() => move(c.id, 1)}>↓</button>
                    <span className="grow" />
                    {c.id !== 'danger' && <button type="button" className="link small danger" onClick={() => remove(c.id)}>Supprimer</button>}
                    <button type="button" className="btn small" onClick={() => done(c)}>OK</button>
                  </div>
                </div>
              )}
            </li>
          )
        })}
      </ul>
      <div className="row-between">
        <button type="button" className="btn ghost small" onClick={add}>＋ Nouvelle catégorie</button>
        {value && <button type="button" className="link small" onClick={() => { onChange(null); setOpen(undefined) }}>Revenir aux catégories par défaut</button>}
      </div>
      <p className="muted tiny">Les tickets déjà ouverts gardent leur catégorie, même si vous la supprimez.</p>
    </div>
  )
}
