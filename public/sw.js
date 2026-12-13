const CACHE_NAME = 'lifecalc-v77';
const APP_SHELL = ['/', '/index.html', '/manifest.webmanifest', '/lifecalc-logo.svg'];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    await cache.addAll(APP_SHELL);
    const indexResponse = await cache.match('/index.html');
    if (indexResponse) {
      const html = await indexResponse.clone().text();
      const assetPaths = [...html.matchAll(/(?:src|href)="(\/assets\/[^"?#]+)"/g)].map((match) => match[1]);
      if (assetPaths.length > 0) await cache.addAll([...new Set(assetPaths)]);
    }
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys
        .filter((key) => key.startsWith('lifecalc-') && key !== CACHE_NAME)
        .map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);

  if (url.origin === self.location.origin && url.pathname.startsWith('/api/')) {
    // API reads must reach the server; each feature owns its offline fallback.
    return;
  }

  if (url.hostname === 'api.frankfurter.dev') {
    // Let the request fail normally when offline. The application owns a dated
    // local fallback and must be able to distinguish it from a fresh response.
    return;
  }

  if (event.request.mode === 'navigate') {
    event.respondWith(
      fetch(event.request).catch(async () => (await caches.match('/index.html')) || (await caches.match('/'))),
    );
    return;
  }

  if (url.origin === self.location.origin) {
    const responseTask = caches.match(event.request).then(async (cached) => {
      if (cached) return { response: cached, cacheWrite: Promise.resolve() };
      const response = await fetch(event.request);
      const cacheWrite = response.ok
        ? caches.open(CACHE_NAME).then((cache) => cache.put(event.request, response.clone()))
        : Promise.resolve();
      return { response, cacheWrite };
    });
    event.respondWith(responseTask.then(({ response }) => response));
    event.waitUntil(responseTask.then(({ cacheWrite }) => cacheWrite).catch(() => undefined));
  }
});
