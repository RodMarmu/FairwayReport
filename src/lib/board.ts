// Problèmes du parcours (tous joueurs confondus) pour l'accueil, avec cache hors-ligne par golf.
import { useCallback, useEffect, useState } from 'react'
import { supabase } from './supabase'

export type BoardItem = {
  ticket_id: string; hole: number; category: string; status: 'nouveau' | 'pris_en_compte' | 'en_cours' | 'resolu'
  report_count: number; summary: string | null; public_note: string | null; urgent: boolean
  last_reported_at: string; resolved_at: string | null
}

const key = (slug: string) => `fr.board.${slug}`

export function useBoard(slug: string | undefined) {
  const [items, setItems] = useState<BoardItem[] | null>(() => {
    if (!slug) return null
    try { return JSON.parse(localStorage.getItem(key(slug)) ?? 'null') } catch { return null }
  })
  const load = useCallback(async () => {
    if (!slug || !navigator.onLine) return
    const { data, error } = await supabase.rpc('course_board', { p_tenant_slug: slug })
    if (error || !data) return
    localStorage.setItem(key(slug), JSON.stringify(data))
    setItems(data as BoardItem[])
  }, [slug])
  useEffect(() => {
    void load()
    const t = setInterval(() => { if (document.visibilityState === 'visible') void load() }, 60_000)
    return () => clearInterval(t)
  }, [load])
  return items
}
