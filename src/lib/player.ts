import { useCallback, useEffect, useState } from 'react'
import { supabase } from './supabase'
import { currentSlug, useTenant } from './useTenant'

// Jeton secret du téléphone : identifie le joueur sans compte. Ne jamais l'afficher.
const TOKEN_KEY = 'fr.player.token'
export const playerToken: string = (() => {
  let t = localStorage.getItem(TOKEN_KEY)
  if (!t) { t = crypto.randomUUID(); localStorage.setItem(TOKEN_KEY, t) }
  return t
})()

export type Profile = {
  pseudo: string; points: number; rank: number | null; players: number; reports: number
  first_finds: number; resolved: number; with_photo: number; dangers: number; month_points: number
}
export type Rank = { rank: number; pseudo: string; points: number; is_me: boolean }

export const POINTS = { report: 10, photo: 5, first: 5, resolved: 5 }

// Niveaux de golfeur selon les points cumulés.
export const LEVELS = [
  { min: 0, name: 'Débutant', icon: '🌱' },
  { min: 50, name: 'Joueur de club', icon: '⛳' },
  { min: 150, name: 'Capitaine de parcours', icon: '🧭' },
  { min: 300, name: 'Gardien du green', icon: '🛡️' },
  { min: 600, name: 'Légende du club', icon: '👑' },
]
export function levelOf(points: number) {
  const i = LEVELS.findLastIndex((l) => points >= l.min)
  return { ...LEVELS[i], next: LEVELS[i + 1] ?? null }
}

export type Badge = { id: string; icon: string; name: string; how: string; got: (p: Profile) => boolean }
export const BADGES: Badge[] = [
  { id: 'first', icon: '🎯', name: 'Premier signalement', how: 'Faire un premier signalement', got: (p) => p.reports >= 1 },
  { id: 'r5', icon: '🔎', name: 'Observateur', how: '5 problèmes signalés', got: (p) => p.reports >= 5 },
  { id: 'r20', icon: '🏌️', name: 'Pilier du parcours', how: '20 problèmes signalés', got: (p) => p.reports >= 20 },
  { id: 'lynx', icon: '🐆', name: 'Œil de lynx', how: 'Premier à signaler 3 problèmes', got: (p) => p.first_finds >= 3 },
  { id: 'photo', icon: '📸', name: 'Reporter', how: '5 signalements avec photo', got: (p) => p.with_photo >= 5 },
  { id: 'fix', icon: '🛠️', name: 'Utile', how: '3 de tes signalements résolus', got: (p) => p.resolved >= 3 },
  { id: 'danger', icon: '🚨', name: 'Sentinelle', how: 'Signaler un danger', got: (p) => p.dangers >= 1 },
]

export function useProfile() {
  const [profile, setProfile] = useState<Profile | null>(null)
  const slug = useTenant()?.slug
  const load = useCallback(async () => {
    if (!slug) return
    const { data } = await supabase.rpc('player_profile', { p_tenant_slug: currentSlug(), p_player_token: playerToken })
    const row = (data as Profile[] | null)?.[0]
    if (slug !== currentSlug()) return
    setProfile(row ?? { pseudo: '', points: 0, rank: null, players: 0, reports: 0, first_finds: 0, resolved: 0, with_photo: 0, dangers: 0, month_points: 0 })
  }, [slug])
  useEffect(() => { setProfile(null); void load() }, [load])
  return { profile, reload: load }
}

export async function fetchLeaderboard(period: 'mois' | 'tout'): Promise<Rank[]> {
  const { data, error } = await supabase.rpc('leaderboard', { p_tenant_slug: currentSlug(), p_period: period, p_player_token: playerToken })
  if (error) throw error
  return data as Rank[]
}

export async function setPseudo(pseudo: string): Promise<string> {
  const { data, error } = await supabase.rpc('set_pseudo', { p_tenant_slug: currentSlug(), p_player_token: playerToken, p_pseudo: pseudo })
  if (error) throw error
  return data as string
}
