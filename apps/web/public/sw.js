/*
 * Ludomania offline cache. It exists for one reason: the "Play offline" page (/offline) should still open and play when there is no
 * connection. It never touches the API, pages for signed-in players, or anything on another origin.
 *
 * - On install it saves /offline and every script and style file that page uses.
 * - Game files (/_next/static, /brand) are served from the cache first: their names change whenever their content does.
 * - /offline itself is fetched from the network first (so a new release is picked up) and falls back to the saved copy.
 * The saved HTML carries the security headers it was sent with, so its scripts keep working from the cache.
 */
const CACHE = 'ludomania-offline-v1';
const PAGE = '/offline';
const STATIC = /^\/(_next\/static|brand)\//;

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    const res = await fetch(PAGE, { credentials: 'same-origin' });
    if (!res.ok) throw new Error('offline page not available');
    const html = await res.clone().text();
    await cache.put(PAGE, res);
    const files = [...new Set(html.match(/\/_next\/static\/[^"'\s\\)]+/g) ?? [])];
    await Promise.all(files.map((file) => cache.add(file).catch(() => undefined)));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter((n) => n.startsWith('ludomania-offline-') && n !== CACHE).map((n) => caches.delete(n)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (STATIC.test(url.pathname)) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE);
      const hit = await cache.match(request);
      if (hit) return hit;
      const res = await fetch(request);
      if (res.ok) await cache.put(request, res.clone());
      return res;
    })());
  } else if (request.mode === 'navigate' && url.pathname === PAGE) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE);
      try {
        const res = await fetch(request);
        if (res.ok) await cache.put(PAGE, res.clone());
        return res;
      } catch {
        return (await cache.match(PAGE)) ?? Response.error();
      }
    })());
  }
});
