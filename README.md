# FairwayReport

PWA de signalement d'anomalies de parcours de golf (joueurs → direction), multi-golf, avec back office direction.

## Stack

- **Front** : React 19 + TypeScript + Vite, PWA via `vite-plugin-pwa` (Workbox).
- **Backend prévu** : Supabase (Postgres + RLS par golf, authentification, stockage des photos, `pgvector` pour la déduplication IA des signalements).

## Démarrer

```bash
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
- **Écrans de départ** : accueil joueur, formulaire de signalement (trou, catégorie, photo compressée, description), vie du club, tableau de bord direction (regroupement simple par trou + catégorie, en attendant la dédup IA).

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
