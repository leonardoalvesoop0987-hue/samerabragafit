const BUILD_ID = '__PWA_BUILD_ID__';
const CACHE_PREFIX = 'samera-pwa-shell-';
const CACHE_NAME = `${CACHE_PREFIX}${BUILD_ID}`;
const SHELL_ASSETS = ['__PWA_SHELL_ASSETS__'];
const APP_SHELL = ['/', '/training', '/manifest.webmanifest', ...SHELL_ASSETS];
const STATIC_ASSET = /\.(?:js|css|mjs|wasm|woff2?|ttf|otf|png|jpe?g|webp|svg|ico)$/i;
const PUSH_PATHS = new Set(['/training', '/student-invoices', '/assessments', '/feedbacks', '/privacy', '/notifications']);
const allowedPushPath = (path) => typeof path === 'string' && (PUSH_PATHS.has(path) ||
  /^\/training-session-detail\?sessionId=[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(path));

function isOfflineNavigation(pathname) {
  return pathname === '/'
    || pathname === '/training';
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(APP_SHELL))
      // A failed precache leaves the previous worker active. The browser can retry online.
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const versions = (await caches.keys()).filter((name) => name.startsWith(CACHE_PREFIX));
    const previous = versions.filter((name) => name !== CACHE_NAME).at(-1);
    await Promise.all(versions.filter((name) => name !== CACHE_NAME && name !== previous).map((name) => caches.delete(name)));
    const cache = await caches.open(CACHE_NAME);
    for (const request of await cache.keys()) {
      const url = new URL(request.url);
      if (request.mode === 'navigate' && (!isOfflineNavigation(url.pathname) || url.search)) await cache.delete(request);
    }
    await self.clients.claim();
  })());
});

self.addEventListener('push', (event) => {
  event.waitUntil((async () => {
    let data = {};
    try {
      const parsed = event.data?.json();
      if (parsed && typeof parsed === 'object') data = parsed;
    } catch { data = {}; }
    const route = allowedPushPath(data.route) ? data.route : '/notifications';
    const notificationId = typeof data.notificationId === 'string' && /^[0-9a-f-]{36}$/i.test(data.notificationId)
      ? data.notificationId
      : '';
    await self.registration.showNotification('Sâmera Braga Treinos', {
      body: 'Você tem uma nova atualização na sua conta.',
      icon: '/pwa-icon.png',
      badge: '/pwa-icon.png',
      tag: notificationId ? `samera-${notificationId}` : undefined,
      renotify: false,
      data: { route },
    });
  })());
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const route = allowedPushPath(event.notification.data?.route)
    ? event.notification.data.route
    : '/notifications';
  const target = new URL(route, self.location.origin);
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const existing = windows.find((client) => {
      const current = new URL(client.url);
      return current.origin === self.location.origin
        && current.search === ''
        && current.pathname !== '/auth/callback';
    });
    if (existing) {
      if ('navigate' in existing) await existing.navigate(target.href);
      await existing.focus();
      return;
    }
    await self.clients.openWindow(target.href);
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
        const cache = await caches.open(CACHE_NAME);
        const cached = await cache.match(request);
        if (cached) return cached;
        return url.pathname === '/'
          ? (await cache.match('/')) || Response.error()
          : Response.error();
      }
    })());
    return;
  }

  if (STATIC_ASSET.test(url.pathname)) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME);
      const cached = (await cache.match(request)) || (await caches.match(request));
      if (cached) return cached;
      const response = await fetch(request);
      if (response.ok && response.type === 'basic') {
        await cache.put(request, response.clone());
      }
      return response;
    })());
  }
});
