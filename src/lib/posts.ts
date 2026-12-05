import { useCallback, useEffect, useState } from 'react'
import { supabase } from './supabase'

export type PostKind = 'actu' | 'competition' | 'fermeture' | 'club_house'
export type Post = {
  id: string; tenant_id: string; kind: PostKind; title: string; body: string
  event_at: string | null; ends_at: string | null; hole: number | null
  published: boolean; created_at: string
}

export const KIND: Record<PostKind, { label: string; icon: string }> = {
  actu: { label: 'Actualité', icon: '📣' },
  competition: { label: 'Compétition', icon: '🏆' },
  fermeture: { label: 'Fermeture', icon: '🚧' },
  club_house: { label: 'Club house', icon: '🍽️' },
}

export const fmtDate = (iso: string | null, withTime = true) =>
  iso ? new Date(iso).toLocaleString('fr-FR', withTime ? { dateStyle: 'medium', timeStyle: 'short' } : { dateStyle: 'medium' }) : ''

const cacheKey = (t: string) => `fr.posts.${t}`

// Publications du golf. Côté joueur : seulement les publiées et en cours (filtré par la RLS),
// avec un cache local pour l'affichage hors-ligne.
export function usePosts(tenantId: string | undefined) {
  const [posts, setPosts] = useState<Post[] | null>(() => {
    if (!tenantId) return null
    try { return JSON.parse(localStorage.getItem(cacheKey(tenantId)) ?? 'null') } catch { return null }
  })
  const [error, setError] = useState<string>()

  const load = useCallback(async () => {
    if (!tenantId) return
    const { data, error } = await supabase.from('posts').select('*').eq('tenant_id', tenantId)
      .order('created_at', { ascending: false }).limit(100)
    if (error) { setError(error.message); return }
    setError(undefined)
    setPosts(data as Post[])
    localStorage.setItem(cacheKey(tenantId), JSON.stringify(data))
  }, [tenantId])

  useEffect(() => {
    if (!tenantId) return
    void load()
    const ch = supabase.channel(`posts-${tenantId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'posts', filter: `tenant_id=eq.${tenantId}` }, () => void load())
      .subscribe()
    return () => { void supabase.removeChannel(ch) }
  }, [tenantId, load])

  return { posts, error, reload: load }
}
