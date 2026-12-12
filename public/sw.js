const BUILD_ID = '__PWA_BUILD_ID__';
const CACHE_PREFIX = 'samera-pwa-shell-';
const CACHE_NAME = `${CACHE_PREFIX}${BUILD_ID}`;
const APP_SHELL = ['/', '/training', '/manifest.webmanifest'];
const STATIC_ASSET = /\.(?:js|css|mjs|wasm|woff2?|ttf|otf|png|jpe?g|webp|svg|ico)$/i;

function isOfflineNavigation(pathname) {
  return pathname === '/'
    || pathname === '/training'
    || pathname === '/demo'
    || pathname.startsWith('/demo/');
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(APP_SHELL))
      .catch(() => undefined),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const versions = (await caches.keys()).filter((name) => name.startsWith(CACHE_PREFIX));
    await Promise.all(versions.filter((name) => name !== CACHE_NAME).map((name) => caches.delete(name)));
    const cache = await caches.open(CACHE_NAME);
    for (const request of await cache.keys()) {
      const url = new URL(request.url);
      if (request.mode === 'navigate' && (!isOfflineNavigation(url.pathname) || url.search)) await cache.delete(request);
    }
    await self.clients.claim();
  })());
});

self.addEventListener('message', (event) => {
  if (event.data?.type === 'SKIP_WAITING') void self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === 'navigate') {
    // Callback, invite, and recovery URLs can contain credentials or one-time tokens.
    if (url.search) return;
    // Keep only the static training shell available offline. Auth callbacks and data stay network-only.
    if (!isOfflineNavigation(url.pathname)) return;
    event.respondWith((async () => {
      try {
        const response = await fetch(request);
        if (response.ok) {
          const cache = await caches.open(CACHE_NAME);
          await cache.put(request, response.clone());
        }
        return response;
      } catch {
        const cached = await caches.match(request);
        if (cached) return cached;
        return url.pathname === '/' || url.pathname === '/demo' || url.pathname.startsWith('/demo/')
          ? (await caches.match('/')) || Response.error()
          : Response.error();
      }
    })());
    return;
  }

  if (STATIC_ASSET.test(url.pathname)) {
    event.respondWith((async () => {
      const cached = await caches.match(request);
      if (cached) return cached;
      const response = await fetch(request);
      if (response.ok && response.type === 'basic') {
        const cache = await caches.open(CACHE_NAME);
        await cache.put(request, response.clone());
      }
      return response;
    })());
  }
});
