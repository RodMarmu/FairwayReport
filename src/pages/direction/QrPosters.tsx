import { useEffect, useState } from 'react'
import { Link, useOutletContext } from 'react-router-dom'
import QRCode from 'qrcode'
import type { DirectionContext } from './DirectionLayout'

export const qrUrl = (slug: string, hole?: number) => `${location.origin}/t/${slug}${hole ? `/${hole}` : ''}`

type Format = 'affiche' | 'etiquette'

// Affiches à imprimer et poser sur chaque départ : le joueur scanne et signale directement le bon trou.
export function QrPosters() {
  const { tenant } = useOutletContext<DirectionContext>()
  const [svgs, setSvgs] = useState<Record<number, string>>({})
  const [format, setFormat] = useState<Format>('affiche')
  const holes = Array.from({ length: tenant.holes }, (_, i) => i + 1)

  useEffect(() => { window.scrollTo(0, 0) }, [])
  useEffect(() => {
    let alive = true
    Promise.all([0, ...holes].map(async (h) => [h, await QRCode.toString(qrUrl(tenant.slug, h || undefined), {
      type: 'svg', margin: 0, errorCorrectionLevel: 'M', color: { dark: '#12432c', light: '#ffffff' },
    })] as const)).then((list) => { if (alive) setSvgs(Object.fromEntries(list)) })
    return () => { alive = false }
  }, [tenant.slug, tenant.holes]) // eslint-disable-line react-hooks/exhaustive-deps

  const ready = Object.keys(svgs).length === holes.length + 1
  return (
    <div className="dir-page qr-page">
      <div className="no-print dir-page">
        <Link to="/direction/golf" className="back">‹ Golf</Link>
        <section className="panel">
          <h2>QR codes des départs</h2>
          <p className="hint">Imprimez et posez une affiche sur chaque départ (plastifiée ou dans un support). En scannant, le joueur arrive sur le formulaire du bon trou, sans rien installer ni choisir.</p>
          <div className="seg small-seg" role="radiogroup" aria-label="Format">
            <button type="button" className={`seg-btn ${format === 'affiche' ? 'on' : ''}`} onClick={() => setFormat('affiche')}>Affiches · 2 par page</button>
            <button type="button" className={`seg-btn ${format === 'etiquette' ? 'on' : ''}`} onClick={() => setFormat('etiquette')}>Étiquettes · 6 par page</button>
          </div>
          <button type="button" className="btn block" disabled={!ready} onClick={() => window.print()}>🖨️ Imprimer les {holes.length + 1} QR codes</button>
          <p className="hint" style={{ marginTop: 8 }}>Le dernier code, « tout le parcours », est pour le club house ou le tableau d'affichage.</p>
        </section>
      </div>
      <div className={`qr-sheet ${format}`}>
        {[...holes, 0].map((h) => (
          <article key={h} className="qr-card">
            <div className="qr-golf">{tenant.name}</div>
            <div className="qr-hole">{h ? <><span>Trou</span>{h}</> : <span className="qr-all">Tout le parcours</span>}</div>
            <div className="qr-code" dangerouslySetInnerHTML={{ __html: svgs[h] ?? '' }} />
            <div className="qr-ask">Un problème sur {h ? 'ce trou' : 'le parcours'} ?</div>
            <div className="qr-sub">Scannez pour le signaler à la direction</div>
            <div className="qr-foot">⛳ FairwayReport · {qrUrl(tenant.slug, h || undefined).replace(/^https?:\/\//, '')}</div>
          </article>
        ))}
      </div>
    </div>
  )
}
