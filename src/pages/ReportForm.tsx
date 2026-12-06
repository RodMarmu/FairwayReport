import { useState } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import { CATEGORIES } from '../data/demo'
import { useTenant } from '../lib/useTenant'
import { addReport } from '../lib/reports'
import { useOnline } from '../lib/useOnline'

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
  const [hole, setHole] = useState(1)
  const [category, setCategory] = useState<string | null>(null)
  const [description, setDescription] = useState('')
  const [photo, setPhoto] = useState<string>()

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

      <label>Catégorie</label>
      <div className="cat-grid">
        {CATEGORIES.map((c) => (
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

      <label htmlFor="photo">Photo</label>
      <input
        id="photo"
        type="file"
        accept="image/*"
        capture="environment"
        onChange={async (e) => {
          const f = e.target.files?.[0]
          if (f) setPhoto(await compress(f))
        }}
      />
      {photo && <img src={photo} alt="Aperçu" className="preview" />}

      <label htmlFor="desc">Description</label>
      <textarea id="desc" rows={3} value={description} onChange={(e) => setDescription(e.target.value)}
        placeholder="Ex. : sable manquant côté gauche du bunker" />

      <button className="btn block" disabled={!category}>
        {online ? 'Envoyer' : 'Enregistrer (envoi au retour du réseau)'}
      </button>
    </form>
  )
}
