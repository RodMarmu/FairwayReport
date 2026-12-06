// Offres GolfPulse et options activables golf par golf (voir supabase/migrations/…_offres_super_admin.sql).
// Le serveur bloque réellement chaque option ; l'appli se contente de masquer ce qui ne sert pas.

export type Feature = 'signalements' | 'ia' | 'alerte_danger' | 'equipe' | 'messages' | 'vie_club' | 'stats' | 'classement'
export type Plan = 'essentiel' | 'club' | 'reseau'
export type PlanStatus = 'en_attente' | 'essai' | 'actif' | 'suspendu' | 'resilie'

export const FEATURES: { id: Feature; label: string; short: string; hint: string; icon: string }[] = [
  { id: 'signalements', short: 'Signale­ments', icon: '📸', label: 'Signalements et tickets', hint: 'QR codes, signalements, tickets, « C\'est réparé ! », état du parcours' },
  { id: 'ia', short: 'IA', icon: '🤖', label: 'Regroupement des doublons par l\'IA', hint: 'Un seul ticket quand plusieurs joueurs signalent le même problème' },
  { id: 'alerte_danger', short: 'Alerte danger', icon: '🚨', label: 'Alerte danger immédiate', hint: 'Notification sur le téléphone de la direction' },
  { id: 'equipe', short: 'Équipe terrain', icon: '👷', label: 'Équipe terrain', hint: 'Inviter les jardiniers, leur confier des tickets' },
  { id: 'messages', short: 'Messages', icon: '📢', label: 'Messages à tous les joueurs', hint: 'Notification envoyée à tous les téléphones' },
  { id: 'vie_club', short: 'Vie du club', icon: '📣', label: 'Vie du club', hint: 'Actus, compétitions, club house (les fermetures restent incluses)' },
  { id: 'stats', short: 'Stats', icon: '📊', label: 'Statistiques', hint: 'Onglet Stats de la direction' },
  { id: 'classement', short: 'Classe­ment', icon: '🏅', label: 'Points et classement des joueurs', hint: 'Points, niveaux, badges et classement du club' },
]

export const PLANS: Record<Plan, { label: string; price: number; annual: number; who: string; features: Feature[] }> = {
  essentiel: { label: 'Essentiel', price: 49, annual: 490, who: 'Golfs 9 trous et compacts', features: ['signalements'] },
  club: { label: 'Club', price: 99, annual: 990, who: 'Golfs 18 trous et plus', features: FEATURES.map((f) => f.id) },
  reseau: { label: 'Réseau', price: 79, annual: 790, who: 'Groupes à partir de 3 golfs (prix par golf)', features: FEATURES.map((f) => f.id) },
}

export const STATUS: Record<PlanStatus, { label: string; cls: string }> = {
  en_attente: { label: 'À valider', cls: 'pill-warn' },
  essai: { label: 'Essai', cls: 'pill-info' },
  actif: { label: 'Actif', cls: 'pill-open' },
  suspendu: { label: 'Suspendu', cls: 'pill-crit' },
  resilie: { label: 'Résilié', cls: 'pill-muted' },
}

export const TRIAL_DAYS = 60
export const FOUNDER_SEATS = 10

/** L'option est-elle active pour ce golf ? (Base pas encore à jour : tout est actif, comme avant.) */
export function hasFeature(t: { features?: string[] | null } | null | undefined, f: Feature): boolean {
  if (!t || t.features === undefined || t.features === null) return true
  return t.features.includes(f)
}

export const daysLeft = (iso: string | null | undefined) =>
  iso ? Math.ceil((new Date(iso).getTime() - Date.now()) / 864e5) : null

export const fmtDay = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' }) : '—'

export const euros = (n: number) => `${n.toLocaleString('fr-FR', { maximumFractionDigits: 2 })} €`
