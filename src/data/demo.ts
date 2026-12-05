// Données de démo en attendant le backend (Supabase). Un "tenant" = un golf.
export type Category = { id: string; label: string; icon: string; urgent?: boolean }

export const CATEGORIES: Category[] = [
  { id: 'bunker', label: 'Bunker', icon: '⛱️' },
  { id: 'green', label: 'Green abîmé', icon: '🟢' },
  { id: 'arrosage', label: 'Arrosage', icon: '💧' },
  { id: 'arbre', label: 'Arbre / branche', icon: '🌳' },
  { id: 'signaletique', label: 'Signalétique', icon: '🪧' },
  { id: 'danger', label: 'Danger immédiat', icon: '⚠️', urgent: true },
]

export const DEMO_TENANT = {
  id: 'vallee-verte',
  name: 'Golf de la Vallée Verte',
  holes: 18,
}
