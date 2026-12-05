import { useEffect, useSyncExternalStore } from 'react'
import { supabase, TENANT_SLUG } from './supabase'

export type CourseStatus = 'ouvert' | 'partiel' | 'ferme'
export type Tenant = {
  id: string; slug: string; name: string; holes: number
  course_status: CourseStatus; course_message: string
}

// Golf courant, partagé par toute l'appli et mis en cache pour fonctionner hors-ligne.
const KEY = 'fr.tenant.v2'
let current: Tenant | null = (() => {
  try { return JSON.parse(localStorage.getItem(KEY) ?? 'null') } catch { return null }
})()
const listeners = new Set<() => void>()

export function setTenant(t: Tenant) {
  current = t
  localStorage.setItem(KEY, JSON.stringify(t))
  listeners.forEach((l) => l())
}

let loading: Promise<void> | null = null
export function refreshTenant() {
  loading ??= (async () => {
    const { data } = await supabase.from('tenants')
      .select('id, slug, name, holes, course_status, course_message').eq('slug', TENANT_SLUG).maybeSingle()
    if (data) setTenant(data as Tenant)
  })().finally(() => { loading = null })
  return loading
}

export function useTenant(): Tenant | null {
  useEffect(() => { void refreshTenant() }, [])
  return useSyncExternalStore((cb) => { listeners.add(cb); return () => listeners.delete(cb) }, () => current)
}
