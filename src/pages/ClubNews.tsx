const NEWS = [
  { icon: '🏆', title: 'Coupe du Président', text: 'Samedi 13 décembre, départs en shotgun à 9 h. Inscriptions à l\'accueil.' },
  { icon: '🚧', title: 'Trou 12 fermé', text: 'Travaux de drainage jusqu\'à mercredi. Parcours joué sur 17 trous.' },
  { icon: '🍽️', title: 'Club house', text: 'Menu du jour : velouté de potimarron, suprême de volaille.' },
]

// Contenu statique de démo : sera alimenté par le back office.
export function ClubNews() {
  return (
    <>
      <h2>Vie du club</h2>
      <ul className="list">
        {NEWS.map((n) => (
          <li key={n.title} className="card row">
            <span className="ic">{n.icon}</span>
            <div><strong>{n.title}</strong><div className="muted small">{n.text}</div></div>
          </li>
        ))}
      </ul>
    </>
  )
}
