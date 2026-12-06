import { supabase } from './supabase'

export type GolfHit = { id: string; slug: string; name: string; city: string; distance_km: number | null; active: boolean }
export type Coords = { lat: number; lng: number }

/** Distance en dessous de laquelle on considère que le joueur est « au golf ». */
export const NEAR_KM = 3

export function geoSupported() {
  return 'geolocation' in navigator
}

/** Position du téléphone (précision moyenne suffisante : on cherche un golf, pas un trou). */
export function getPosition(opts: { maximumAge?: number; timeout?: number } = {}): Promise<Coords> {
  return new Promise((resolve, reject) => {
    if (!geoSupported()) return reject(new Error('Géolocalisation indisponible sur cet appareil'))
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude }),
      (e) => reject(new Error(e.code === e.PERMISSION_DENIED ? 'refus' : 'Position introuvable')),
      { enableHighAccuracy: false, maximumAge: opts.maximumAge ?? 60_000, timeout: opts.timeout ?? 15_000 },
    )
  })
}

/** Le joueur a-t-il déjà autorisé la position ? (pour ne pas lui demander sans raison) */
export async function geoGranted(): Promise<boolean> {
  try {
    return (await navigator.permissions.query({ name: 'geolocation' })).state === 'granted'
  } catch {
    return false
  }
}

export async function findGolfs(pos: Coords | null, query = '', limit = 10): Promise<GolfHit[]> {
  const { data, error } = await supabase.rpc('find_golfs', {
    p_lat: pos?.lat ?? null, p_lng: pos?.lng ?? null, p_query: query.trim() || null, p_limit: limit,
  })
  if (error) throw error
  return data as GolfHit[]
}

export function nearby(hits: GolfHit[]) {
  return hits.filter((h) => h.distance_km !== null && h.distance_km <= NEAR_KM)
}

export function fmtKm(km: number | null) {
  if (km === null) return ''
  if (km < 1) return `à ${Math.max(50, Math.round(km * 20) * 50)} m`
  return `à ${km < 10 ? km.toFixed(1).replace('.', ',') : Math.round(km)} km`
}
