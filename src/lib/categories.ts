// Catégories d'anomalies : celles du golf (réglées par la direction) ou, à défaut, celles de l'appli.
export type Category = { id: string; label: string; icon: string; urgent?: boolean; hidden?: boolean }

export const DEFAULT_CATEGORIES: Category[] = [
  { id: 'bunker', label: 'Bunker', icon: '⛱️' },
  { id: 'green', label: 'Green abîmé', icon: '🟢' },
  { id: 'arrosage', label: 'Arrosage', icon: '💧' },
  { id: 'arbre', label: 'Arbre / branche', icon: '🌳' },
  { id: 'signaletique', label: 'Signalétique', icon: '🪧' },
  { id: 'danger', label: 'Danger immédiat', icon: '⚠️', urgent: true },
]
const DANGER = DEFAULT_CATEGORIES[5]

// Toutes les catégories rencontrées (y compris masquées), pour afficher les anciens tickets.
const known = new Map(DEFAULT_CATEGORIES.map((c) => [c.id, c]))

export function registerCategories(list: Category[] | null | undefined) {
  for (const c of list ?? []) known.set(c.id, c)
}

/** Catégories d'un golf, « Danger immédiat » toujours inclus. */
export function categoriesOf(t: { categories?: Category[] | null } | null | undefined): Category[] {
  const list = t?.categories?.length ? t.categories : DEFAULT_CATEGORIES
  registerCategories(list)
  return list.some((c) => c.id === 'danger') ? list : [...list, DANGER]
}

export const categoryOf = (id: string) => known.get(id)
export const isUrgentCategory = (id: string) => !!known.get(id)?.urgent
