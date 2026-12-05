// Catégories d'anomalies (seront paramétrables par golf dans le back office).
export type Category = { id: string; label: string; icon: string; urgent?: boolean }

export const CATEGORIES: Category[] = [
  { id: 'bunker', label: 'Bunker', icon: '⛱️' },
  { id: 'green', label: 'Green abîmé', icon: '🟢' },
  { id: 'arrosage', label: 'Arrosage', icon: '💧' },
  { id: 'arbre', label: 'Arbre / branche', icon: '🌳' },
  { id: 'signaletique', label: 'Signalétique', icon: '🪧' },
  { id: 'danger', label: 'Danger immédiat', icon: '⚠️', urgent: true },
]

export const categoryOf = (id: string) => CATEGORIES.find((c) => c.id === id)
