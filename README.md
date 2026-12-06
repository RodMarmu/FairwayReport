# GolfPulse

PWA de signalement d'anomalies de parcours de golf (joueurs → direction), multi-golf, avec back office direction.

## Stack

- **Front** : React 19 + TypeScript + Vite, PWA via `vite-plugin-pwa` (Workbox).
- **Backend prévu** : Supabase (Postgres + RLS par golf, authentification, stockage des photos, `pgvector` pour la déduplication IA des signalements).

## Démarrer

```bash
cp .env.example .env.local   # puis renseigner l'URL et la Publishable key Supabase
npm install
npm run dev        # développement (le service worker est désactivé en dev)
npm run build      # build de production + génération du service worker
npm run preview    # sert le build sur http://localhost:4173 pour tester l'installation et le hors-ligne
```

## Ce que fait déjà le squelette

- **Installable** : manifest (nom, icônes 64/192/512 + maskable, couleur du thème, raccourci « Signaler »), bouton « Installer » sur Android/Chrome/Edge, astuce « Sur l'écran d'accueil » sur iPhone.
- **Hors-ligne** : toute l'appli est mise en cache (précache Workbox). Les routes profondes (`/signaler`, `/direction`…) s'ouvrent sans réseau.
- **File d'attente** : un signalement fait sans réseau est enregistré sur le téléphone (« En attente ») et envoyé automatiquement au retour de la connexion (`src/lib/reports.ts`, fonction `sendReport` à brancher sur le backend).
- **Mises à jour** : bandeau « Nouvelle version disponible » ; l'utilisateur choisit quand recharger.
- **Back office direction** (`/direction`) : liste des tickets (ouverts / urgents / résolus), fiche ticket avec tous les signalements, photos, historique des statuts et notes internes ; publications « Vie du club » (actus, compétitions, fermetures de trous ou du parcours, club house) avec brouillon et masquage automatique ; réglages du golf (nom, nombre de trous, état du parcours du jour).
- **Suivi joueur** : chaque signalement affiche l'état du ticket (envoyé, pris en compte, en cours, résolu) et un message « problème résolu, merci » apparaît quand la direction le clôture.
- **Gamification** : joueur identifié par un jeton secret stocké sur le téléphone (pas de compte), pseudo modifiable, points (+10 signalement, +5 photo, +5 premier à signaler, +5 quand c'est résolu ; un même problème ne compte qu'une fois, 10 par jour max), niveaux, badges, classement du club (mois / depuis le début).
- **Déduplication par IA** : après chaque envoi, la fonction serveur `supabase/functions/ai-dedup` (Claude Haiku 5.5 par défaut, modèle réglable via le secret `AI_MODEL`) compare le signalement (texte + photo) aux tickets ouverts du même trou : regroupement dans le bon ticket même si la catégorie diffère, séparation de deux problèmes distincts (ex. bunker gauche / droit), résumé du ticket pour la direction et escalade en urgent si danger. Sans clé `ANTHROPIC_API_KEY`, la règle simple trou + catégorie s'applique.
- **Choix du golf par géolocalisation** : au premier lancement, l'appli cherche les golfs autour du joueur (`find_golfs`). Un seul golf à moins de 3 km → choisi d'office ; plusieurs → liste à choisir ; aucun ou position refusée → golfs les plus proches + recherche par nom ou ville. Le nom du golf en haut de l'écran permet d'en changer, et un bandeau propose de changer si le joueur se trouve sur un autre golf. La direction renseigne la position du golf dans Direction → Golf (« Utiliser ma position »).
- **Alertes danger** : un signalement « Danger immédiat » (ou jugé dangereux par l'IA) envoie une notification push aux téléphones de la direction abonnés (Direction → « Activer »), qui ouvre directement le ticket. Fonction serveur `supabase/functions/danger-alert` (clés VAPID créées automatiquement, un ticket n'est alerté qu'une fois). Sur iPhone, il faut l'appli installée sur l'écran d'accueil.
- **Plusieurs golfs côté direction** : un compte rattaché à plusieurs golfs choisit le golf géré en haut du back office.
- **Écrans** : accueil joueur, formulaire de signalement (trou, catégorie, photo compressée, description), vie du club (contenu de démo), espace direction avec connexion par lien e-mail et tableau de bord en direct (statut des tickets, compteur de signalements, urgents en tête).

## Mise en ligne (Netlify)

`netlify.toml` contient tout : build, routes de la SPA, en-têtes de cache du service worker et variables publiques Supabase. Sur Netlify : « Add new site » → « Import an existing project » → GitHub → ce dépôt, sans rien changer. Chaque push sur `main` redéploie le site.

Après le premier déploiement, ajouter l'adresse du site dans Supabase → Authentication → URL Configuration (Site URL + Redirect URLs `https://<site>.netlify.app/**`) pour la connexion Direction.

En ligne : https://golfpulse.netlify.app (domaine golfpulse.fr prévu plus tard).

## Base de données (Supabase)

Les migrations sont dans `supabase/migrations/` (à exécuter dans l'ordre dans le SQL Editor, ou via `supabase db push`) :

- `tenants` (golfs), `tenant_members` (comptes direction/personnel), `tickets` (problèmes regroupés), `reports` (signalements individuels).
- RLS : la direction ne voit et ne modifie que les tickets de son golf. Les joueurs n'ont pas besoin de compte : ils envoient via la fonction `submit_report`.
- `submit_report` regroupe un signalement avec un ticket ouvert du même trou et de la même catégorie (moins de 30 jours) et incrémente son compteur. « Danger immédiat » ouvre toujours un ticket urgent. Un renvoi du même signalement (même id) ne compte pas deux fois.
- Photos : bucket privé `report-photos`.

Pour donner l'accès direction à un compte : se connecter une fois sur `/direction`, puis lancer `supabase/setup-rattacher-direction.sql` avec son e-mail.

## Fonction IA (Supabase Edge Function)

```bash
npx supabase login
npx supabase functions deploy ai-dedup --project-ref depmqzvbfrfgkbbievvn --use-api
npx supabase functions deploy danger-alert --project-ref depmqzvbfrfgkbbievvn --use-api
```

Puis ajouter le secret `ANTHROPIC_API_KEY` dans Supabase → Edge Functions → Secrets (pour `ai-dedup` ; `danger-alert` n'a besoin d'aucun secret).

## Icônes

Source : `public/favicon.svg`. Pour régénérer les PNG : `npx pwa-assets-generator`.

## Structure

```
src/
  App.tsx                 routes + navigation
  pwa/PwaBanners.tsx      hors-ligne, prêt hors-ligne, mise à jour
  pwa/useInstallPrompt.ts installation
  lib/reports.ts          signalements + file d'attente hors-ligne
  pages/                  écrans joueur et direction
  data/demo.ts            golf et catégories de démo
```
