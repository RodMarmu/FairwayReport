import { useEffect, useState } from 'react'
import { supabase, TENANT_SLUG } from './supabase'

export type Tenant = { id: string; slug: string; name: string; holes: number }

const KEY = 'fr.tenant.v1'
const cached = (): Tenant | null => {
  try { return JSON.parse(localStorage.getItem(KEY) ?? 'null') } catch { return null }
}

// Golf courant, mis en cache pour fonctionner hors-ligne.
export function useTenant(): Tenant | null {
  const [tenant, setTenant] = useState<Tenant | null>(cached)
  useEffect(() => {
    supabase.from('tenants').select('id, slug, name, holes').eq('slug', TENANT_SLUG).maybeSingle()
      .then(({ data }) => {
        if (data) {
          localStorage.setItem(KEY, JSON.stringify(data))
          setTenant(data)
        }
      })
  }, [])
  return tenant
}
