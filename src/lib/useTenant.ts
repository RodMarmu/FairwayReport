import { useEffect, useSyncExternalStore } from 'react'
import { supabase } from './supabase'

export type CourseStatus = 'ouvert' | 'partiel' | 'ferme'
export type Tenant = {
  id: string; slug: string; name: string; holes: number
  course_status: CourseStatus; course_message: string
  city: string; lat: number | null; lng: number | null
  /** false : golf de l'annuaire qui n'utilise pas encore FairwayReport. */
  active: boolean
  /** Conditions du jour en oui / non (voir src/data/conditions.ts). */
  course_conditions: Record<string, boolean>
}
export const TENANT_COLUMNS = 'id, slug, name, holes, course_status, course_message, city, lat, lng, active, course_conditions'
// Tant que le script SQL de l'annuaire n'est pas appliqué, la colonne active n'existe pas encore.
const TENANT_COLUMNS_OLD: string = 'id, slug, name, holes, course_status, course_message, city, lat, lng'
let hasActive = true
/** Colonnes de tenants à lire (sans « active » si la base n'est pas encore à jour). */
export const tenantColumns = (): string => (hasActive ? TENANT_COLUMNS : TENANT_COLUMNS_OLD)
export function isMissingColumn(e: { code?: string } | null) {
  if (e?.code !== '42703') return false
  hasActive = false
  return true
}

async function fetchTenant(slug: string): Promise<{ data: Tenant | null; error: { code?: string; message: string } | null }> {
  const get = () => supabase.from('tenants').select(tenantColumns()).eq('slug', slug).maybeSingle()
  let r = await get()
  if (isMissingColumn(r.error)) r = await get()
  return { data: r.data as unknown as Tenant | null, error: r.error }
}

// Golf choisi par le joueur (par géolocalisation ou à la main), partagé par toute l'appli
// et mis en cache pour fonctionner hors-ligne.
const KEY = 'fr.tenant.v2'
let current: Tenant | null = (() => {
  try { return JSON.parse(localStorage.getItem(KEY) ?? 'null') } catch { return null }
})()
const listeners = new Set<() => void>()

export function setTenant(t: Tenant) {
  current = { ...t, city: t.city ?? '', lat: t.lat ?? null, lng: t.lng ?? null, active: t.active ?? true, course_conditions: t.course_conditions ?? {} }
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
