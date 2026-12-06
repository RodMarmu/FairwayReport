import { useEffect, useSyncExternalStore } from 'react'
import { supabase } from './supabase'

export type CourseStatus = 'ouvert' | 'partiel' | 'ferme'
export type Tenant = {
  id: string; slug: string; name: string; holes: number
  course_status: CourseStatus; course_message: string
  city: string; lat: number | null; lng: number | null
  /** false : golf de l'annuaire qui n'utilise pas encore FairwayReport. */
  active: boolean
}
export const TENANT_COLUMNS = 'id, slug, name, holes, course_status, course_message, city, lat, lng, active'

// Golf choisi par le joueur (par géolocalisation ou à la main), partagé par toute l'appli
// et mis en cache pour fonctionner hors-ligne.
const KEY = 'fr.tenant.v2'
let current: Tenant | null = (() => {
  try { return JSON.parse(localStorage.getItem(KEY) ?? 'null') } catch { return null }
})()
const listeners = new Set<() => void>()

export function setTenant(t: Tenant) {
  current = { ...t, city: t.city ?? '', lat: t.lat ?? null, lng: t.lng ?? null, active: t.active ?? true }
  localStorage.setItem(KEY, JSON.stringify(current))
  listeners.forEach((l) => l())
}

/** Slug du golf courant (au moment de l'appel). */
export function currentSlug(): string | null {
  return current?.slug ?? null
}

/** Change de golf : charge sa fiche complète puis la mémorise. */
export async function selectTenant(slug: string): Promise<Tenant> {
  const { data, error } = await supabase.from('tenants').select(TENANT_COLUMNS).eq('slug', slug).single()
  if (error) throw error
  setTenant(data as Tenant)
  return data as Tenant
}

let loading: Promise<void> | null = null
export function refreshTenant() {
  const slug = currentSlug()
  if (!slug || !navigator.onLine) return Promise.resolve()
  loading ??= (async () => {
    const { data } = await supabase.from('tenants').select(TENANT_COLUMNS).eq('slug', slug).maybeSingle()
    if (data && data.slug === currentSlug()) setTenant(data as Tenant)
  })().finally(() => { loading = null })
  return loading
}

export function useTenant(): Tenant | null {
  useEffect(() => { void refreshTenant() }, [])
  return useSyncExternalStore((cb) => { listeners.add(cb); return () => listeners.delete(cb) }, () => current)
}
