// Network-First Service Worker for HamHesab PWA/TWA (v1.4.0)
// Prioritizes Network-First for HTML, assets, and API so online users always get fresh data,
// while reliably booting the app shell and Vazirmatn fonts when offline.
const CACHE_NAME = 'hamhesab-runtime-v1.4.0';
const FONT_CACHE_NAME = 'hamhesab-fonts-v1';

const APP_SHELL_URLS = [
  '/',
  '/manifest.json',
  '/icon.svg',
  '/pwa-192x192.png',
  '/pwa-512x512.png',
  '/apple-touch-icon.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) =>
        Promise.all(
          APP_SHELL_URLS.map((url) =>
            cache.add(new Request(url, { cache: 'reload' })).catch(() => {})
          )
        )
      )
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  const validCaches = new Set([CACHE_NAME, FONT_CACHE_NAME]);
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => !validCaches.has(key))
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

  // Strictly Network-Only (never SW-cached) for Cloudflare D1 /api/* routes and /admin panel.
  // Offline read cache and write queue are managed deterministically by storageService + offlineQueueService.
  if (
    url.pathname.startsWith('/api/') ||
    url.pathname === '/admin' ||
    url.pathname.startsWith('/admin/')
  ) {
    return;
  }

  // Cache-First for Google Fonts (Vazirmatn) so Persian typography works seamlessly offline
  if (
    url.origin === 'https://fonts.googleapis.com' ||
    url.origin === 'https://fonts.gstatic.com'
  ) {
    event.respondWith(
      caches.open(FONT_CACHE_NAME).then(async (cache) => {
        const cached = await cache.match(request);
        if (cached) return cached;
        try {
          const networkResponse = await fetch(request);
          if (
            networkResponse &&
            (networkResponse.status === 200 || networkResponse.type === 'opaque')
          ) {
            cache.put(request, networkResponse.clone()).catch(() => {});
          }
          return networkResponse;
        } catch {
          return new Response('', { status: 504 });
        }
      })
    );
    return;
  }

  // Network-First strategy for same-origin HTML, JS, CSS, and static assets
  if (url.origin === self.location.origin) {
    event.respondWith(
      fetch(request)
        .then((networkResponse) => {
          if (networkResponse && networkResponse.status === 200) {
            const clone = networkResponse.clone();
            caches.open(CACHE_NAME).then((cache) => {
              cache.put(request, clone).catch(() => {});
            });
          }
          return networkResponse;
        })
        .catch(async () => {
          const cached = await caches.match(request);
          if (cached) return cached;

          if (request.mode === 'navigate') {
            const matchedNoQuery = await caches.match(request, {
              ignoreSearch: true,
            });
            if (matchedNoQuery) return matchedNoQuery;
            const fallbackRoot =
              (await caches.match('/')) || (await caches.match('/index.html'));
            if (fallbackRoot) return fallbackRoot;
          }

          return new Response('Offline', {
            status: 503,
            statusText: 'Offline',
            headers: { 'Content-Type': 'text/plain; charset=utf-8' },
          });
        })
    );
  }
});
