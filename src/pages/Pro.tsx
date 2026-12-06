import { Link } from 'react-router-dom'

// Page vitrine pour les directeurs de golf.
const STEPS = [
  { icon: '🔳', title: 'Le joueur scanne', text: 'Un QR code sur chaque départ. Pas d\'appli à installer, pas de compte à créer.' },
  { icon: '📸', title: 'Il signale en 10 secondes', text: 'Trou déjà rempli, une catégorie, une photo. Ça marche même sans réseau sur le parcours.' },
  { icon: '✅', title: 'Vous traitez, il est prévenu', text: 'Le ticket arrive trié sur votre téléphone. Une fois réparé, le joueur reçoit « C\'est réparé ! ».' },
]
const FEATURES = [
  { icon: '🤖', title: 'Doublons regroupés', text: 'Dix joueurs signalent le même bunker ? Un seul ticket, avec le nombre de joueurs gênés.' },
  { icon: '🚨', title: 'Alerte danger immédiate', text: 'Arbre tombé, nid de guêpes : notification sur votre téléphone dans la seconde.' },
  { icon: '👷', title: 'Équipe terrain', text: 'Confiez un ticket au jardinier. Il ajoute la photo « après » depuis le parcours.' },
  { icon: '📢', title: 'Message à tous les joueurs', text: 'Alerte orage, parcours fermé : une notification part sur tous les téléphones.' },
  { icon: '🌤️', title: 'Le parcours en direct', text: 'État du parcours, voiturettes, greens d\'hiver, horaires et fermetures sur l\'accueil.' },
  { icon: '📊', title: 'Statistiques', text: 'Délais de résolution, trous les plus signalés, évolution sur 12 mois : prêt pour l\'AG.' },
  { icon: '🏅', title: 'Des joueurs impliqués', text: 'Points, niveaux et classement du club donnent envie de signaler.' },
  { icon: '📱', title: '100 % mobile', text: 'Tout se gère depuis un téléphone, y compris le back office de la direction.' },
]

export function Pro() {
  return (
    <div className="pro">
      <section className="pro-hero">
        <p className="eyebrow light">Pour les directions de golf</p>
        <h1>Vos golfeurs voient tout.<br />Faites-en vos meilleurs yeux sur le parcours.</h1>
        <p className="pro-lead">FairwayReport permet aux joueurs de signaler un problème du parcours en 10 secondes. Vous le recevez trié, regroupé et localisé, et vous les tenez informés.</p>
        <div className="pro-cta">
          <Link to="/inscription" className="btn pro-btn">Inscrire mon golf</Link>
          <Link to="/t/golf-du-vert-parc" className="btn ghost pro-btn">Voir la démo</Link>
        </div>
        <div className="phone" aria-hidden>
          <div className="phone-bar">⛳ Tickets</div>
          <div className="phone-card urgent"><span>⚠️</span><div><b>Trou 7 · Danger</b><small>Branche cassée au départ · 👤 3</small></div></div>
          <div className="phone-card"><span>⛱️</span><div><b>Trou 3 · Bunker</b><small>Non ratissé · 👤 5 · 👷 Paul</small></div></div>
          <div className="phone-card done"><span>💧</span><div><b>Trou 12 · Arrosage</b><small>Résolu ✓ · photo après</small></div></div>
        </div>
      </section>

      <section className="pro-section">
        <h2>Comment ça marche</h2>
        <div className="pro-steps">
          {STEPS.map((s, i) => (
            <div key={s.title} className="pro-step">
              <span className="pro-num">{i + 1}</span>
              <span className="pro-ic">{s.icon}</span>
              <strong>{s.title}</strong>
              <p>{s.text}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="pro-section">
        <h2>Tout ce qu'il faut à la direction</h2>
        <div className="pro-grid">
          {FEATURES.map((f) => (
            <div key={f.title} className="pro-feature">
              <span className="pro-ic">{f.icon}</span>
              <strong>{f.title}</strong>
              <p>{f.text}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="pro-section">
        <h2>Questions fréquentes</h2>
        <details className="panel fold"><summary><strong>Les joueurs doivent-ils installer une application ?</strong></summary><p>Non. Le QR code ouvre directement le formulaire dans le navigateur. Ceux qui le souhaitent peuvent l'ajouter à l'écran d'accueil.</p></details>
        <details className="panel fold"><summary><strong>Et quand il n'y a pas de réseau sur le parcours ?</strong></summary><p>Le signalement est gardé sur le téléphone et part automatiquement dès que le réseau revient.</p></details>
        <details className="panel fold"><summary><strong>Combien de temps pour démarrer ?</strong></summary><p>Quelques minutes : inscrivez le golf, réglez l'état du parcours, imprimez les QR codes et posez-les sur les départs.</p></details>
        <details className="panel fold"><summary><strong>Mon équipe peut-elle l'utiliser ?</strong></summary><p>Oui. Invitez vos jardiniers et collègues par e-mail : ils voient les tickets qui leur sont confiés et les traitent depuis leur téléphone.</p></details>
      </section>

      <section className="pro-final">
        <h2>Prêt à écouter votre parcours ?</h2>
        <Link to="/inscription" className="btn pro-btn">Inscrire mon golf</Link>
      </section>
    </div>
  )
}
