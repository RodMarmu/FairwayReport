import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      // L'utilisateur choisit quand recharger une nouvelle version (bannière "Mise à jour disponible").
      registerType: 'prompt',
      includeAssets: ['favicon.svg', 'favicon.ico', 'apple-touch-icon-180x180.png'],
      manifest: {
        id: '/',
        name: 'FairwayReport',
        short_name: 'Fairway',
        description: "Signalez les anomalies du parcours à la direction de votre golf, et suivez la vie du club.",
        lang: 'fr',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#f1f7f3',
        theme_color: '#1b5e3f',
        categories: ['sports', 'productivity'],
        icons: [
          { src: 'pwa-64x64.png', sizes: '64x64', type: 'image/png' },
          { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
          { src: 'maskable-icon-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
        shortcuts: [
          { name: 'Signaler une anomalie', short_name: 'Signaler', url: '/signaler', icons: [{ src: 'pwa-192x192.png', sizes: '192x192' }] },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,ico,woff2}'],
        // Toutes les routes de la SPA retombent sur index.html, y compris hors-ligne.
        navigateFallback: 'index.html',
        cleanupOutdatedCaches: true,
        // Notifications push (alertes danger de la direction) : voir public/push-sw.js.
        importScripts: ['push-sw.js'],
        runtimeCaching: [
          {
            // Images distantes (photos de signalements, actus du club) : cache d'abord.
            urlPattern: ({ request }) => request.destination === 'image',
            handler: 'CacheFirst',
            options: { cacheName: 'images', expiration: { maxEntries: 200, maxAgeSeconds: 60 * 60 * 24 * 30 } },
          },
        ],
      },
      devOptions: { enabled: false },
    }),
  ],
})
