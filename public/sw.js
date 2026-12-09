/* global self, URL */
/* ZOVA service worker: installable app shell, offline page, and message
 * and call notifications. */
const CACHE = 'zova-v2'
const PRECACHE = [
  '/offline.html',
  '/manifest.webmanifest',
  '/icons/zova-192.png',
  '/icons/zova-512.png',
  '/icons/zova-96.png',
  '/favicon.ico',
]

self.addEventListener('install', (event) => {
  event.waitUntil(
    self.caches
      .open(CACHE)
      .then((cache) => cache.addAll(PRECACHE))
      .catch(() => undefined)
      .then(() => self.skipWaiting()),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    self.caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.filter((k) => k !== CACHE).map((k) => self.caches.delete(k)),
        ),
      )
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('fetch', (event) => {
  const req = event.request
  if (req.method !== 'GET') return
  const url = new URL(req.url)
  if (url.origin !== self.location.origin) return

  // Pages: always fresh from the network, offline page when there is none.
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req).catch(() =>
        self.caches
          .match('/offline.html')
          .then((r) => r || new Response('Offline', { status: 503 })),
      ),
    )
    return
  }

  // Versioned build files and icons never change: serve from cache first.
  if (url.pathname.startsWith('/assets/') || url.pathname.startsWith('/icons/')) {
    event.respondWith(
      self.caches.match(req).then(
        (hit) =>
          hit ||
          fetch(req).then((res) => {
            if (res.ok) {
              const copy = res.clone()
              void self.caches.open(CACHE).then((c) => c.put(req, copy))
            }
            return res
          }),
      ),
    )
  }
  // Everything else (server functions, API routes, avatars) goes straight
  // to the network so data is never stale.
})

self.addEventListener('push', (event) => {
  let data = {}
  try {
    data = event.data ? event.data.json() : {}
  } catch {
    data = { title: 'ZOVA', body: event.data ? event.data.text() : '' }
  }
  const isCall = data.kind === 'call'
  event.waitUntil(
    self.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then((clients) => {
        // The open, focused app already plays a sound and shows a toast.
        const focused = clients.some(
          (c) => c.focused && c.visibilityState === 'visible',
        )
        if (focused && !isCall) return
        return self.registration.showNotification(data.title || 'ZOVA', {
          body: data.body || '',
          tag: data.tag || undefined,
          renotify: true,
          icon: '/icons/zova-192.png',
          badge: '/icons/zova-96.png',
          requireInteraction: isCall,
          vibrate: isCall ? [400, 200, 400, 200, 400] : [200, 100, 200],
          data: { url: data.url || '/app' },
        })
      }),
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const url = (event.notification.data && event.notification.data.url) || '/app'
  event.waitUntil(
    self.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then((clients) => {
        for (const c of clients) {
          if (new URL(c.url).origin === self.location.origin) {
            c.postMessage({ type: 'zova-open', url })
            return c.focus()
          }
        }
        return self.clients.openWindow(url)
      }),
  )
})
