import { supabase } from '../../lib/supabase'
import type { Plan, PlanStatus } from '../../lib/features'

export type AdminGolf = {
  id: string; slug: string; name: string; city: string; holes: number; active: boolean; from_directory: boolean
  claimed_at: string | null; claimed_by_email: string | null
  plan: Plan | null; status: PlanStatus | null; trial_ends_at: string | null; started_at: string | null
  billing: 'mensuel' | 'annuel' | null; monthly_price: number | null
  founder: boolean; price_locked_until: string | null; options: Record<string, boolean>; notes: string; validated_at: string | null
  features: string[]; directors: string[]; members: number; players: number
  reports_30d: number; reports_total: number; open_tickets: number; last_report_at: string | null; recommendations: number
  resolved_30d?: number; active_players_30d?: number; median_days_90d?: number | null; last_team_action_at?: string | null
}

export type Overview = {
  golfs: number; en_attente: number; essai: number; essai_termine: number; essai_fin_14j: number; actif: number; suspendu: number
  fondateurs: number; mrr: number; mrr_essais: number; par_offre: Record<string, number>
  signalements_7j: number; signalements_30j: number; joueurs_30j: number; resolus_30j: number
  golfs_actifs_30j: number; sans_activite_14j: number
  recommandes: { slug: string; name: string; city: string; n: number }[]
}

export type JournalRow = { at: string; email: string | null; golf: string | null; action: string; detail: Record<string, unknown> }

export async function fetchGolfs(): Promise<AdminGolf[]> {
  const { data, error } = await supabase.rpc('admin_golfs')
  if (error) throw error
  return data as AdminGolf[]
}

export async function fetchOverview(): Promise<Overview> {
  const { data, error } = await supabase.rpc('admin_overview')
  if (error) throw error
  return data as Overview
}

export async function fetchJournal(tenant?: string): Promise<JournalRow[]> {
  const { data, error } = await supabase.rpc('admin_journal', { p_tenant: tenant ?? null })
  if (error) throw error
  return data as JournalRow[]
}

export async function validateGolf(id: string, approve: boolean, reason = '') {
  const { error } = await supabase.rpc('admin_validate', { p_tenant: id, p_approve: approve, p_reason: reason })
  if (error) throw error
}

export const ACTION: Record<string, string> = {
  offre: 'Offre modifiée', validation: 'Inscription validée', refus: 'Inscription refusée',
  inscription: 'Golf inscrit par GolfPulse', acces_direction: 'Accès à l\'espace direction',
  admin_ajout: 'Administrateur ajouté', admin_retrait: 'Administrateur retiré',
}

/** Le golf est-il en fin d'essai (14 jours) ou essai terminé ? */
export function trialAlert(g: AdminGolf): 'fin' | 'termine' | null {
  if (g.status !== 'essai' || !g.trial_ends_at) return null
  const left = (new Date(g.trial_ends_at).getTime() - Date.now()) / 864e5
  return left <= 0 ? 'termine' : left <= 14 ? 'fin' : null
}

export type GolfStats = {
  mois: { mois: string; signalements: number; problemes: number; resolus: number }[]
  signalements: number; signalements_30j: number; avec_photo_pct: number | null; moi_aussi_90j: number
  problemes: number; ouverts: number; urgents_ouverts: number; ouverts_30j_plus: number
  resolus_90j: number; nouveaux_90j: number; delai_median_j: number | null; prise_en_compte_mediane_h: number | null
  categories: { category: string; n: number }[]; trous: { hole: number; n: number }[]
  joueurs: number; joueurs_actifs_30j: number; joueurs_notifs: number
  direction: number; terrain: number; invitations: number; appareils_alerte: number
  derniere_action_equipe: string | null; actions_equipe_30j: number
  regroupements_ia_90j: number; alertes_danger_90j: number; messages_90j: number; publications: number; recommandations: number
}

export async function fetchGolfStats(id: string): Promise<GolfStats> {
  const { data, error } = await supabase.rpc('admin_golf_stats', { p_tenant: id })
  if (error) throw error
  return data as GolfStats
}

export const fmtDelay = (d: number | null | undefined) =>
  d === null || d === undefined ? '—' : d < 1 ? `${Math.max(1, Math.round(d * 24))} h` : `${String(Number(d).toFixed(d < 10 ? 1 : 0)).replace('.', ',')} j`
