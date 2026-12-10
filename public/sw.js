// Lightweight Service Worker for dev preview (overwritten by Workbox in production build)
self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('fetch', () => {
  // Pass-through fetch handler for PWA installability in dev preview
});
