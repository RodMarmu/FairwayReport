// Chargé par le service worker de l'appli : affiche les notifications push (alertes danger pour la direction,
// « c'est réparé » pour les joueurs) et ouvre la bonne page quand on touche la notification.
self.addEventListener('push', (event) => {
  let data = {}
  try { data = event.data ? event.data.json() : {} } catch { data = { body: event.data && event.data.text() } }
  event.waitUntil(self.registration.showNotification(data.title || '🚨 FairwayReport', {
    body: data.body || 'Nouveau danger signalé sur le parcours',
    icon: '/pwa-192x192.png',
    badge: '/pwa-64x64.png',
    tag: data.tag,
    image: data.image,
    renotify: true,
    // Les alertes danger restent affichées et vibrent fort ; les bonnes nouvelles sont discrètes.
    requireInteraction: data.calm ? false : true,
    vibrate: data.calm ? [80] : [300, 100, 300, 100, 300],
    data: { url: data.url || '/direction' },
  }))
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const url = new URL(event.notification.data?.url || '/direction', self.location.origin).href
  event.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    for (const w of wins) {
      if (new URL(w.url).origin === self.location.origin) {
        await w.focus()
        return w.navigate(url)
      }
    }
    return self.clients.openWindow(url)
  })())
})
