// Signalements stockés localement. Ils sont mis en file d'attente quand le joueur
// n'a pas de réseau (fréquent sur un parcours) et envoyés dès le retour de la connexion.
// L'envoi réel vers le backend sera branché dans sendReport().
import { useSyncExternalStore } from 'react'

export type Report = {
  id: string
  tenantId: string
  hole: number
  category: string
  description: string
  photo?: string // data URL compressée
  createdAt: string
  status: 'en_attente' | 'envoye'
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

export function addReport(r: Omit<Report, 'id' | 'createdAt' | 'status'>) {
  const report: Report = { ...r, id: crypto.randomUUID(), createdAt: new Date().toISOString(), status: 'en_attente' }
  save([report, ...cache])
  void flushQueue()
  return report
}

// À remplacer par l'appel au backend (insertion + déduplication IA côté serveur).
async function sendReport(_r: Report): Promise<void> {
  await new Promise((res) => setTimeout(res, 300))
}

let flushing = false
export async function flushQueue() {
  if (flushing || !navigator.onLine) return
  flushing = true
  try {
    for (const r of cache.filter((x) => x.status === 'en_attente')) {
      await sendReport(r)
      save(cache.map((x) => (x.id === r.id ? { ...x, status: 'envoye' } : x)))
    }
  } catch {
    // On réessaiera au prochain retour en ligne.
  } finally {
    flushing = false
  }
}

window.addEventListener('online', () => void flushQueue())
