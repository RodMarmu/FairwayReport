// Horaires d'ouverture par installation. Jours ISO : 1 = lundi … 7 = dimanche.
export type Slot = [string, string] // ["08:00", "12:30"]
export type Week = Record<string, Slot[]>
export type OpeningHours = Record<string, Week>

export const FACILITIES = [
  { id: 'parcours', icon: '⛳', label: 'Parcours' },
  { id: 'practice', icon: '🎯', label: 'Practice' },
  { id: 'putting', icon: '🏌️', label: 'Putting green' },
  { id: 'accueil', icon: '🛎️', label: 'Accueil' },
  { id: 'proshop', icon: '🛍️', label: 'Pro shop' },
  { id: 'club_house', icon: '☕', label: 'Club house' },
  { id: 'restaurant', icon: '🍽️', label: 'Restaurant' },
]
export const DAYS = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche']
export const DAYS_SHORT = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim']

export const defaultWeek = (): Week =>
  Object.fromEntries([1, 2, 3, 4, 5, 6, 7].map((d) => [String(d), [['08:00', '19:00'] as Slot]]))

/** Jour ISO et heure « HH:MM » à l'heure du golf (France). */
export function nowAtGolf(date = new Date()) {
  const parts = new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', weekday: 'short', hour: '2-digit', minute: '2-digit', hour12: false })
    .formatToParts(date)
  const wd = parts.find((p) => p.type === 'weekday')!.value.replace('.', '').toLowerCase()
  const day = ['lun', 'mar', 'mer', 'jeu', 'ven', 'sam', 'dim'].indexOf(wd.slice(0, 3)) + 1
  const hh = parts.find((p) => p.type === 'hour')!.value.padStart(2, '0').replace('24', '00')
  const mm = parts.find((p) => p.type === 'minute')!.value
  return { day, time: `${hh}:${mm}` }
}

export const fmtSlots = (slots: Slot[] | undefined) =>
  !slots || slots.length === 0 ? 'Fermé' : slots.map(([a, b]) => `${a.replace(':', 'h')}–${b.replace(':', 'h')}`).join(', ')

/** Ouvert maintenant ? Et prochaine ouverture / fermeture aujourd'hui. */
export function stateNow(week: Week, at = nowAtGolf()) {
  const today = [...(week[String(at.day)] ?? [])].sort((a, b) => a[0].localeCompare(b[0]))
  const current = today.find(([a, b]) => at.time >= a && at.time < b)
  if (current) return { open: true, until: current[1] }
  const next = today.find(([a]) => a > at.time)
  return { open: false, next: next?.[0] }
}
