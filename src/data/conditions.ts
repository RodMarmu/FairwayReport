// Conditions du parcours que la direction indique en oui / non (clé absente = non précisé).
export type Condition = { id: string; icon: string; label: string; short: string; yes: string; no: string; group: string }

export const CONDITIONS: Condition[] = [
  { id: 'greens_hiver', short: "Greens d'hiver", group: 'Jeu', icon: '❄️', label: "Greens d'hiver", yes: "Greens d'hiver en service", no: 'Greens normaux' },
  { id: 'departs_hiver', short: "Départs d'hiver", group: 'Jeu', icon: '🏁', label: "Départs d'hiver / avancés", yes: "Départs d'hiver", no: 'Départs normaux' },
  { id: 'placement', short: 'Placement', group: 'Jeu', icon: '🖐️', label: 'Placement de balle autorisé', yes: 'Placement de balle autorisé', no: 'Pas de placement de balle' },
  { id: 'tapis', short: 'Tapis fairway', group: 'Jeu', icon: '🟩', label: 'Tapis obligatoires sur les fairways', yes: 'Tapis obligatoires sur les fairways', no: 'Pas de tapis' },
  { id: 'voiturettes', short: 'Voiturettes', group: 'Circulation', icon: '🛺', label: 'Voiturettes autorisées', yes: 'Voiturettes autorisées', no: 'Voiturettes interdites' },
  { id: 'voiturettes_chemins', short: 'Chemins only', group: 'Circulation', icon: '🛤️', label: 'Voiturettes sur les chemins uniquement', yes: 'Voiturettes sur les chemins uniquement', no: 'Voiturettes autorisées sur les fairways' },
  { id: 'chariots_electriques', short: 'Chariots élec.', group: 'Circulation', icon: '🔋', label: 'Chariots électriques autorisés', yes: 'Chariots électriques autorisés', no: 'Chariots électriques interdits' },
  { id: 'chariots', short: 'Chariots', group: 'Circulation', icon: '🛒', label: 'Chariots manuels autorisés', yes: 'Chariots manuels autorisés', no: 'Chariots manuels interdits' },
  { id: 'gel', short: 'Gel', group: 'Météo et travaux', icon: '🧊', label: 'Gel : départs retardés', yes: 'Gel : départs retardés', no: 'Pas de gel' },
  { id: 'arrosage', short: 'Arrosage', group: 'Météo et travaux', icon: '💦', label: 'Arrosage en cours', yes: 'Arrosage en cours sur le parcours', no: "Pas d'arrosage en cours" },
  { id: 'travaux', short: 'Travaux', group: 'Météo et travaux', icon: '🚧', label: 'Travaux / carottage en cours', yes: 'Travaux ou carottage en cours', no: 'Pas de travaux' },
  { id: 'practice', short: 'Practice', group: 'Installations', icon: '🎯', label: 'Practice ouvert', yes: 'Practice ouvert', no: 'Practice fermé' },
  { id: 'putting', short: 'Putting', group: 'Installations', icon: '⛳', label: 'Putting green ouvert', yes: 'Putting green ouvert', no: 'Putting green fermé' },
  { id: 'club_house', short: 'Club house', group: 'Installations', icon: '☕', label: 'Club house / restaurant ouvert', yes: 'Club house ouvert', no: 'Club house fermé' },
]
export type Conditions = Record<string, boolean>

// Une condition « positive » quand elle est à oui (affichée en vert) ; sinon c'est une restriction.
const GOOD_WHEN_YES = new Set(['voiturettes', 'chariots_electriques', 'chariots', 'practice', 'putting', 'club_house', 'placement'])
export const isGood = (id: string, v: boolean) => (GOOD_WHEN_YES.has(id) ? v : !v)
