import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY
if (!url || !key) throw new Error('VITE_SUPABASE_URL / VITE_SUPABASE_PUBLISHABLE_KEY manquants (voir .env.example)')

export const supabase = createClient(url, key)
export const TENANT_SLUG = import.meta.env.VITE_TENANT_SLUG || 'vallee-verte'
