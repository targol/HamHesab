// Network-First Service Worker for HamHesab PWA (v1.3.2)
// Clears any old Workbox precache so Cloudflare Pages deployments always load immediately.
const CACHE_NAME = 'hamhesab-runtime-v1.3.2';

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== CACHE_NAME)
            .map((oldKey) => caches.delete(oldKey))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  // Never cache Cloudflare D1 /api/* routes or the private /admin panel
  if (
    url.pathname.startsWith('/api/') ||
    url.pathname === '/admin' ||
    url.pathname.startsWith('/admin/')
  ) {
    return;
  }

  // Network-First strategy for HTML, JS, CSS, and same-origin assets
  if (url.origin === self.location.origin) {
    event.respondWith(
      fetch(request)
        .then((networkResponse) => {
          if (networkResponse && networkResponse.status === 200) {
            const clone = networkResponse.clone();
            caches.open(CACHE_NAME).then((cache) => {
              cache.put(request, clone);
            });
          }
          return networkResponse;
        })
        .catch(async () => {
          const cached = await caches.match(request);
          if (cached) return cached;
          if (request.mode === 'navigate') {
            const fallbackIndex = await caches.match('/');
            if (fallbackIndex) return fallbackIndex;
          }
          throw new Error('Offline and no cached response available');
        })
    );
  }
});
