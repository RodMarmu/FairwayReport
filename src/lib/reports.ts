// Signalements stockés localement. Ils sont mis en file d'attente quand le joueur
// n'a pas de réseau (fréquent sur un parcours) et envoyés dès le retour de la connexion.
// L'envoi passe par la fonction submit_report de Supabase, qui regroupe les doublons.
import { useSyncExternalStore } from 'react'
import { supabase } from './supabase'
import { currentSlug } from './useTenant'
import { isUrgentCategory } from './categories'
import { playerToken } from './player'

export type Report = {
  id: string
  tenantId: string
  hole: number
  category: string
  description: string
  photo?: string // data URL compressée, supprimée après envoi
  createdAt: string
  status: 'en_attente' | 'envoye'
  /** Nombre total de joueurs ayant signalé ce problème (retour serveur). */
  reportCount?: number
  /** Statut du ticket côté direction (synchronisé). */
  ticketStatus?: 'nouveau' | 'pris_en_compte' | 'en_cours' | 'resolu'
  resolvedAt?: string | null
  /** Message de la direction aux joueurs sur ce problème. */
  publicNote?: string | null
  /** Photo « après intervention » (chemin dans le bucket public after-photos). */
  afterPhoto?: string | null
  /** Confirmation « moi aussi » d'un problème déjà signalé. */
  meToo?: boolean
  /** Le joueur a déjà vu le message « résolu, merci ». */
  resolvedSeen?: boolean
  error?: string
}

const KEY = 'fr.reports.v1'
const listeners = new Set<() => void>()
let cache: Report[] = load()

function load(): Report[] {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '[]') as Report[]
  } catch {
    return []
  }
}

function save(next: Report[]) {
  cache = next
  localStorage.setItem(KEY, JSON.stringify(next))
  listeners.forEach((l) => l())
}

export function useReports(): Report[] {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb)
      return () => listeners.delete(cb)
    },
    () => cache,
  )
}

export function addReport(r: Omit<Report, 'id' | 'createdAt' | 'status' | 'tenantId'>) {
  const tenantId = currentSlug()
  if (!tenantId) throw new Error('Choisissez d\'abord votre golf')
  const report: Report = { ...r, tenantId, id: crypto.randomUUID(), createdAt: new Date().toISOString(), status: 'en_attente' }
  save([report, ...cache])
  void flushQueue()
  return report
}

async function sendReport(r: Report): Promise<number> {
  let photoPath: string | null = null
  if (r.photo) {
    photoPath = `${r.tenantId}/${r.id}.jpg`
    const blob = await (await fetch(r.photo)).blob()
    const { error } = await supabase.storage.from('report-photos').upload(photoPath, blob, { contentType: 'image/jpeg', upsert: false })
    // "Duplicate" = photo déjà envoyée lors d'une tentative précédente.
    if (error && !/exists|duplicate/i.test(error.message)) throw error
  }
  const { data, error } = await supabase.rpc('submit_report', {
    p_id: r.id, p_tenant_slug: r.tenantId, p_hole: r.hole, p_category: r.category,
    p_description: r.description, p_photo_path: photoPath, p_player_token: playerToken,
  })
  if (error) throw error
  // Danger immédiat : la direction est prévenue tout de suite sur son téléphone.
  if (isUrgentCategory(r.category)) void supabase.functions.invoke('danger-alert', { body: { report_id: r.id } }).catch(() => {})
  // Déduplication par IA en arrière-plan : le résultat remonte ensuite via syncStatuses().
  void supabase.functions.invoke('ai-dedup', { body: { report_id: r.id } })
    .then(() => setTimeout(() => void syncStatuses(), 500))
    .catch(() => {})
  return (data as { report_count: number }[])[0]?.report_count ?? 1
}

let flushing = false
export async function flushQueue() {
  if (flushing || !navigator.onLine) return
  flushing = true
  try {
    for (const r of cache.filter((x) => x.status === 'en_attente')) {
      try {
        const reportCount = await sendReport(r)
        save(cache.map((x) => (x.id === r.id ? { ...x, status: 'envoye', ticketStatus: x.ticketStatus ?? 'nouveau', reportCount, photo: undefined, error: undefined } : x)))
      } catch (e) {
        // On garde le signalement en attente ; nouvel essai au prochain retour réseau ou à l'ouverture.
        save(cache.map((x) => (x.id === r.id ? { ...x, error: e instanceof Error ? e.message : String(e) } : x)))
        if (!navigator.onLine) break
      }
    }
  } finally {
    flushing = false
  }
}

// Récupère l'état des tickets liés à mes signalements (pris en compte, résolu…).
let syncing = false
export async function syncStatuses() {
  if (syncing || !navigator.onLine || !cache.some((r) => r.status === 'envoye')) return
  syncing = true
  try {
    // Un appel par golf où le joueur a signalé quelque chose.
    type Row = { report_id: string; status: Report['ticketStatus']; report_count: number; resolved_at: string | null; public_note?: string | null; after_photo?: string | null }
    const slugs = [...new Set(cache.filter((r) => r.status === 'envoye').map((r) => r.tenantId))]
    const results = await Promise.all(slugs.map((slug) =>
      supabase.rpc('my_reports', { p_tenant_slug: slug, p_player_token: playerToken })))
    if (results.some((x) => x.error || !x.data)) return
    const byId = new Map(results.flatMap((x) => x.data as Row[]).map((d) => [d.report_id, d]))
    let changed = false
    const next = cache.map((r) => {
      const d = byId.get(r.id)
      if (!d || (d.status === r.ticketStatus && d.report_count === r.reportCount && (d.public_note ?? null) === (r.publicNote ?? null)
        && (d.after_photo ?? null) === (r.afterPhoto ?? null))) return r
      changed = true
      return { ...r, ticketStatus: d.status, reportCount: d.report_count, resolvedAt: d.resolved_at, publicNote: d.public_note ?? null, afterPhoto: d.after_photo ?? null }
    })
    if (changed) save(next)
  } finally {
    syncing = false
  }
}

/** « Moi aussi » : confirme un problème déjà signalé (nécessite du réseau). Renvoie false si déjà fait. */
export async function meToo(issue: { ticket_id: string; category: string; status: string; report_count: number; public_note?: string | null }, hole: number) {
  const slug = currentSlug()
  if (!slug) throw new Error('Aucun golf choisi')
  const id = crypto.randomUUID()
  const { data, error } = await supabase.rpc('me_too', { p_tenant_slug: slug, p_ticket: issue.ticket_id, p_player_token: playerToken, p_id: id })
  if (error) throw error
  const row = (data as { report_count: number; already: boolean }[])[0]
  if (row?.already) return false
  save([{
    id, tenantId: slug, hole, category: issue.category, description: '', createdAt: new Date().toISOString(), status: 'envoye',
    reportCount: row?.report_count, ticketStatus: issue.status as Report['ticketStatus'], publicNote: issue.public_note ?? null, meToo: true,
  }, ...cache])
  return true
}

export const afterPhotoUrl = (path: string) => supabase.storage.from('after-photos').getPublicUrl(path).data.publicUrl

export function markResolvedSeen(ids: string[]) {
  save(cache.map((r) => (ids.includes(r.id) ? { ...r, resolvedSeen: true } : r)))
}

window.addEventListener('online', () => void flushQueue().then(syncStatuses))
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') void syncStatuses() })
setInterval(() => { if (document.visibilityState === 'visible') void syncStatuses() }, 60_000)
void flushQueue().then(syncStatuses)
