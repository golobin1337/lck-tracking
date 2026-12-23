/* LCK Tracking — Service Worker
 * Responsabilidade ÚNICA: receber notificações push e abrir o painel ao clicar.
 * NÃO intercepta requisições de rede (sem handler de 'fetch'), então não tem
 * como atrapalhar Pixel, GA4, snippet ou qualquer chamada do app.
 */

self.addEventListener('install', () => {
  // Ativa a versão nova imediatamente.
  self.skipWaiting()
})

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim())
})

// Notificação push recebida do servidor.
self.addEventListener('push', (event) => {
  let data = {}
  try {
    data = event.data ? event.data.json() : {}
  } catch {
    data = { title: 'LCK Tracking', body: event.data ? event.data.text() : '' }
  }
  const title = data.title || 'LCK Tracking'
  const options = {
    body: data.body || '',
    icon: '/icons/icon-192.png',
    badge: '/icons/icon-192.png',
    tag: data.tag,
    data: { url: data.url || '/dashboard' },
  }
  event.waitUntil(self.registration.showNotification(title, options))
})

// Clique na notificação → foca uma aba aberta do painel ou abre uma nova.
self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const url = (event.notification.data && event.notification.data.url) || '/dashboard'
  event.waitUntil(
    self.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then((list) => {
        for (const client of list) {
          if ('focus' in client) return client.focus()
        }
        if (self.clients.openWindow) return self.clients.openWindow(url)
      })
  )
})
