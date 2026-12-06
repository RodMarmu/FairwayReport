import { useEffect, useSyncExternalStore } from 'react'
import { supabase } from './supabase'
import { registerCategories, type Category } from './categories'

export type CourseStatus = 'ouvert' | 'partiel' | 'ferme'
export type Tenant = {
  id: string; slug: string; name: string; holes: number
  course_status: CourseStatus; course_message: string
  city: string; lat: number | null; lng: number | null
  /** false : golf de l'annuaire qui n'utilise pas encore GolfPulse. */
  active: boolean
  /** Conditions du jour en oui / non (voir src/data/conditions.ts). */
  course_conditions: Record<string, boolean>
  /** Horaires par installation (voir src/data/hours.ts). */
  opening_hours: Record<string, Record<string, [string, string][]>>
  /** Catégories propres au golf (null = catégories par défaut). */
  categories: Category[] | null
  /** Fermetures exceptionnelles / horaires spéciaux (voir src/data/hours.ts). */
  hours_exceptions: { id: string; from: string; to: string; facilities: string[]; slots: [string, string][]; note: string }[]
  /** Options actives selon l'offre du golf (null : base pas encore à jour, tout est actif). Voir src/lib/features.ts. */
  features?: string[] | null
}
export const TENANT_COLUMNS = 'id, slug, name, holes, course_status, course_message, city, lat, lng, active, course_conditions, opening_hours, categories, hours_exceptions, features'
// Colonnes récentes : si un script SQL n'est pas encore appliqué, on lit sans elles.
const OPTIONAL = ['active', 'course_conditions', 'opening_hours', 'categories', 'hours_exceptions', 'features']
let missing = new Set<string>()
/** Colonnes de tenants à lire (sans celles qui n'existent pas encore en base). */
export const tenantColumns = (): string => TENANT_COLUMNS.split(', ').filter((c) => !missing.has(c)).join(', ')
export function isMissingColumn(e: { code?: string; message?: string } | null) {
  if (e?.code !== '42703') return false
  const col = OPTIONAL.find((c) => e.message?.includes(c) && !missing.has(c))
  missing = new Set([...missing, ...(col ? [col] : OPTIONAL)])
  return true
}

async function fetchTenant(slug: string): Promise<{ data: Tenant | null; error: { code?: string; message: string } | null }> {
  const get = () => supabase.from('tenants').select(tenantColumns()).eq('slug', slug).maybeSingle()
  let r = await get()
  for (let i = 0; i < 3 && isMissingColumn(r.error); i++) r = await get()
  return { data: r.data as unknown as Tenant | null, error: r.error }
}

// Golf choisi par le joueur (par géolocalisation ou à la main), partagé par toute l'appli
// et mis en cache pour fonctionner hors-ligne.
const KEY = 'fr.tenant.v2'
let current: Tenant | null = (() => {
  try { return JSON.parse(localStorage.getItem(KEY) ?? 'null') } catch { return null }
})()
registerCategories(current?.categories)
const listeners = new Set<() => void>()

export function setTenant(t: Tenant) {
  current = { ...t, city: t.city ?? '', lat: t.lat ?? null, lng: t.lng ?? null, active: t.active ?? true, course_conditions: t.course_conditions ?? {}, opening_hours: t.opening_hours ?? {}, categories: t.categories ?? null, hours_exceptions: t.hours_exceptions ?? [], features: t.features ?? null }
  registerCategories(current.categories)
  localStorage.setItem(KEY, JSON.stringify(current))
  listeners.forEach((l) => l())
}

/** Slug du golf courant (au moment de l'appel). */
export function currentSlug(): string | null {
  return current?.slug ?? null
}

/** Change de golf : charge sa fiche complète puis la mémorise. */
export async function selectTenant(slug: string): Promise<Tenant> {
  const { data, error } = await fetchTenant(slug)
  if (error) throw error
  if (!data) throw new Error('Golf introuvable')
  setTenant(data as Tenant)
  return data as Tenant
}

let loading: Promise<void> | null = null
export function refreshTenant() {
  const slug = currentSlug()
  if (!slug || !navigator.onLine) return Promise.resolve()
  loading ??= (async () => {
    const { data } = await fetchTenant(slug)
    if (data && data.slug === currentSlug()) setTenant(data as Tenant)
  })().finally(() => { loading = null })
  return loading
}

export function useTenant(): Tenant | null {
  useEffect(() => { void refreshTenant() }, [])
  return useSyncExternalStore((cb) => { listeners.add(cb); return () => listeners.delete(cb) }, () => current)
}
