import { useEffect, useRef, useState } from 'react'

// Appareil photo intégré à l'appli : viseur plein écran, caméra arrière, déclencheur.
// Si le navigateur ne donne pas accès à la caméra, onUnavailable() bascule sur l'appareil photo du téléphone.
export function Camera({ onShot, onClose, onUnavailable }: {
  onShot: (dataUrl: string) => void; onClose: () => void; onUnavailable: () => void
}) {
  const video = useRef<HTMLVideoElement>(null)
  const [ready, setReady] = useState(false)
  const [error, setError] = useState<string>()

  useEffect(() => {
    let stream: MediaStream | null = null
    let cancelled = false
    if (!navigator.mediaDevices?.getUserMedia) { onUnavailable(); return }
    navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1440 } }, audio: false,
    }).then((s) => {
      if (cancelled) { s.getTracks().forEach((t) => t.stop()); return }
      stream = s
      if (video.current) { video.current.srcObject = s; void video.current.play().then(() => setReady(true)) }
    }).catch((e: DOMException) => {
      if (e.name === 'NotAllowedError') setError('Accès à la caméra refusé. Autorisez-le dans les réglages du navigateur, ou utilisez la galerie.')
      else onUnavailable()
    })
    return () => { cancelled = true; stream?.getTracks().forEach((t) => t.stop()) }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const shoot = () => {
    const v = video.current
    if (!v || !v.videoWidth) return
    const scale = Math.min(1, 1280 / Math.max(v.videoWidth, v.videoHeight))
    const c = document.createElement('canvas')
    c.width = Math.round(v.videoWidth * scale)
    c.height = Math.round(v.videoHeight * scale)
    c.getContext('2d')!.drawImage(v, 0, 0, c.width, c.height)
    navigator.vibrate?.(30)
    onShot(c.toDataURL('image/jpeg', 0.75))
  }

  return (
    <div className="camera" role="dialog" aria-label="Prendre une photo">
      <video ref={video} playsInline muted />
      {error && <p className="camera-error">{error}</p>}
      {!ready && !error && <p className="camera-error">Ouverture de la caméra…</p>}
      <div className="camera-bar">
        <button type="button" className="camera-cancel" onClick={onClose}>Annuler</button>
        <button type="button" className="shutter" onClick={shoot} disabled={!ready} aria-label="Prendre la photo" />
        <span className="camera-cancel" />
      </div>
    </div>
  )
}
