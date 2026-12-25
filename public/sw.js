// Progressive Web App Service Worker (contract §47, §48).
//
// Strategy (2026-12-25 CWV audit): cache ONLY versioned/hashed static assets
// (immutable by URL, so they can never go stale). HTML is never precached or
// stored: the old worker precached five pages and raced the network with a
// 3.5 s timeout, so a slow connection could be served pre-deploy HTML
// pointing at deleted hashed assets — defeating the deploy freshness the
// edge cache config works to keep. Navigations go straight to the network
// (Cloudflare edge cache already makes them fast); offline navigations get
// an honest 503 instead of a stale shell pretending to be current.
// API/admin/mutations are never touched (§48).

const CACHE_NAME = 'tehran-laser-assets-v4';
const STATIC_ASSETS = [
  '/manifest.webmanifest',
  '/icons/icon-192-v1.png',
  '/icons/icon-512-v1.png',
  '/icons/apple-touch-icon-180-v1.png',
];
const ASSET_PATH = /^\/(?:_astro|images|icons|fonts)\//;

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(STATIC_ASSETS)));
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))),
      ),
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (!ASSET_PATH.test(url.pathname) && url.pathname !== '/manifest.webmanifest') return;

  // Cache-first for immutable assets; populate on first fetch.
  event.respondWith(
    caches.match(request).then(
      (cached) =>
        cached ||
        fetch(request).then((response) => {
          if (response.ok) {
            const cloned = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, cloned));
          }
          return response;
        }),
    ),
  );
});
