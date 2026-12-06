import { useEffect, useRef, useState } from 'react'
import { Navigate, useNavigate, useSearchParams } from 'react-router-dom'
import { categoriesOf, categoryOf } from '../lib/categories'
import { supabase } from '../lib/supabase'
import { Camera } from './Camera'
import { useTenant } from '../lib/useTenant'
import { addReport, meToo } from '../lib/reports'
import { useOnline } from '../lib/useOnline'

type Issue = { ticket_id: string; category: string; status: string; report_count: number; summary: string | null; urgent: boolean; public_note?: string | null }
const STATUS: Record<string, string> = { nouveau: 'Signalé', pris_en_compte: 'Pris en compte', en_cours: 'En cours de traitement' }

// Réduit la photo avant stockage pour rester léger hors-ligne.
async function compress(file: File, max = 1280): Promise<string> {
  const bmp = await createImageBitmap(file)
  const scale = Math.min(1, max / Math.max(bmp.width, bmp.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bmp.width * scale)
  canvas.height = Math.round(bmp.height * scale)
  canvas.getContext('2d')!.drawImage(bmp, 0, 0, canvas.width, canvas.height)
  return canvas.toDataURL('image/jpeg', 0.75)
}

export function ReportForm() {
  const online = useOnline()
  const tenant = useTenant()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const fromQr = params.get('qr') === '1'
  const [hole, setHole] = useState(() => {
    const n = Number(params.get('trou'))
    return n >= 1 && n <= (tenant?.holes ?? 18) ? n : 1
  })
  const [category, setCategory] = useState<string | null>(null)
  const [description, setDescription] = useState('')
  const [photo, setPhoto] = useState<string>()
  const [camera, setCamera] = useState(false)
  const nativeCamera = useRef<HTMLInputElement>(null)
  const gallery = useRef<HTMLInputElement>(null)
  const [issues, setIssues] = useState<{ hole: number; list: Issue[] }>()
  const [busy, setBusy] = useState<string>()
  const [meTooError, setMeTooError] = useState<string>()
  const confirmIssue = async (i: Issue) => {
    setBusy(i.ticket_id); setMeTooError(undefined)
    try {
      const added = await meToo(i, hole)
      navigate(added ? '/?merci=moi-aussi' : '/?merci=deja')
    } catch {
      setMeTooError('Impossible pour le moment. Réessaie avec du réseau.')
      setBusy(undefined)
    }
  }

  // Problèmes déjà signalés sur ce trou (si le réseau le permet).
  const slug = tenant?.slug
  useEffect(() => {
    if (!slug || !online) return
    let alive = true
    supabase.rpc('open_issues', { p_tenant_slug: slug, p_hole: hole }).then(({ data }) => {
      if (alive) setIssues({ hole, list: (data as Issue[] | null) ?? [] })
    })
    return () => { alive = false }
  }, [slug, hole, online])
  const known = issues?.hole === hole ? issues.list : []
  const pickFile = async (f: File | undefined) => { if (f) setPhoto(await compress(f)) }

  // Golf pas encore inscrit : l'accueil propose de le recommander.
  if (tenant && !tenant.active) return <Navigate to="/" replace />

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!category) return
    addReport({ hole, category, description, photo })
    navigate(online ? '/?merci=1' : '/?merci=hors-ligne')
  }

  return (
    <form onSubmit={submit} className="form">
      <h2>Signaler une anomalie</h2>

      <label htmlFor="hole">Trou</label>
      <select id="hole" value={hole} onChange={(e) => setHole(Number(e.target.value))}>
        {Array.from({ length: tenant?.holes ?? 18 }, (_, i) => (
          <option key={i + 1} value={i + 1}>Trou {i + 1}</option>
        ))}
      </select>
      {fromQr && <p className="hint qr-hint">📍 Trou rempli grâce au QR code du départ.</p>}

      {known.length > 0 && (
        <div className="card known">
          <strong>⚠️ Déjà signalé au trou {hole}</strong>
          <ul>
            {known.map((i) => (
              <li key={i.ticket_id} className={category === i.category ? 'match' : ''}>
                <span>{categoryOf(i.category)?.icon} <strong>{categoryOf(i.category)?.label ?? i.category}</strong>
                  {i.summary ? ` : ${i.summary}` : ''}</span>
                <span className="small muted">
                  {i.report_count} signalement{i.report_count > 1 ? 's' : ''} · {STATUS[i.status] ?? i.status}
                </span>
                {i.public_note && <span className="small public-msg">💬 La direction : {i.public_note}</span>}
                {online && (
                  <button type="button" className="metoo" disabled={!!busy} onClick={() => void confirmIssue(i)}>
                    {busy === i.ticket_id ? '…' : '👍 Moi aussi'}
                  </button>
                )}
              </li>
            ))}
          </ul>
          {meTooError && <p className="error small">{meTooError}</p>}
          <p className="small">Même problème ? Touche <strong>👍 Moi aussi</strong> : ça suffit pour montrer à la direction que c'est important.</p>
        </div>
      )}

      <label>Catégorie</label>
      <div className="cat-grid">
        {categoriesOf(tenant).filter((c) => !c.hidden).map((c) => (
          <button
            type="button"
            key={c.id}
            className={`cat ${category === c.id ? 'sel' : ''} ${c.urgent ? 'urgent' : ''}`}
            onClick={() => setCategory(c.id)}
            aria-pressed={category === c.id}
          >
            <span className="ic">{c.icon}</span>
            {c.label}
          </button>
        ))}
      </div>

      <label>Photo</label>
      {photo ? (
        <div className="photo-preview">
          <img src={photo} alt="Aperçu de la photo" className="preview" />
          <div className="row-gap">
            <button type="button" className="btn small" onClick={() => setCamera(true)}>📷 Reprendre</button>
            <button type="button" className="link small" onClick={() => setPhoto(undefined)}>Supprimer</button>
          </div>
        </div>
      ) : (
        <div className="photo-buttons">
          <button type="button" className="btn" onClick={() => setCamera(true)}>📷 Prendre une photo</button>
          <button type="button" className="btn ghost" onClick={() => gallery.current?.click()}>🖼️ Galerie</button>
        </div>
      )}
      <input ref={nativeCamera} type="file" accept="image/*" capture="environment" hidden
        onChange={(e) => void pickFile(e.target.files?.[0])} />
      <input ref={gallery} type="file" accept="image/*" hidden onChange={(e) => void pickFile(e.target.files?.[0])} />
      {camera && (
        <Camera
          onShot={(p) => { setPhoto(p); setCamera(false) }}
          onClose={() => setCamera(false)}
          onUnavailable={() => { setCamera(false); nativeCamera.current?.click() }}
        />
      )}

      <label htmlFor="desc">Description</label>
      <textarea id="desc" rows={3} value={description} onChange={(e) => setDescription(e.target.value)}
        placeholder="Ex. : sable manquant côté gauche du bunker" />

      <button className="btn block pulse" disabled={!category}>
        {online ? 'Envoyer' : 'Enregistrer (envoi au retour du réseau)'}
      </button>
    </form>
  )
}
