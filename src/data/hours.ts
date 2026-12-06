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

// ---------- Fermetures exceptionnelles / horaires spéciaux ----------
export type HoursException = { id: string; from: string; to: string; facilities: string[]; slots: Slot[]; note: string }

/** Date du jour au golf (AAAA-MM-JJ, heure de Paris). */
export const todayAtGolf = (date = new Date()) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit' }).format(date)

/** Exception qui s'applique à une installation un jour donné (la plus récente l'emporte). */
export function exceptionFor(list: HoursException[] | undefined, facility: string, date: string) {
  return [...(list ?? [])].reverse().find((e) => e.from <= date && date <= e.to && (e.facilities.includes('*') || e.facilities.includes(facility)))
}

/** Horaires effectifs d'un jour : exception si elle existe, sinon la semaine type. */
export function slotsOn(week: Week, list: HoursException[] | undefined, facility: string, date: string, isoDay: number) {
  const ex = exceptionFor(list, facility, date)
  return { slots: ex ? ex.slots : week[String(isoDay)] ?? [], exception: ex }
}

const pad = (n: number) => String(n).padStart(2, '0')
const iso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`

/** Jours fériés français d'une année (fixes + Pâques). */
export function frenchHolidays(year: number): { date: string; name: string }[] {
  // Algorithme de Meeus pour le dimanche de Pâques.
  const a = year % 19, b = Math.floor(year / 100), c = year % 100, d = Math.floor(b / 4), e = b % 4
  const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451)
  const month = Math.floor((h + l - 7 * m + 114) / 31), day = ((h + l - 7 * m + 114) % 31) + 1
  const plus = (n: number) => iso(new Date(year, month - 1, day + n))
  return [
    { date: `${year}-01-01`, name: "Jour de l'an" }, { date: plus(1), name: 'Lundi de Pâques' },
    { date: `${year}-05-01`, name: 'Fête du travail' }, { date: `${year}-05-08`, name: 'Victoire 1945' },
    { date: plus(39), name: 'Ascension' }, { date: plus(50), name: 'Lundi de Pentecôte' },
    { date: `${year}-07-14`, name: 'Fête nationale' }, { date: `${year}-08-15`, name: 'Assomption' },
    { date: `${year}-11-01`, name: 'Toussaint' }, { date: `${year}-11-11`, name: 'Armistice' },
    { date: `${year}-12-25`, name: 'Noël' },
  ]
}

export const fmtDay = (date: string) =>
  new Date(`${date}T12:00:00`).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' })
