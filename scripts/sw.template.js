/* Deviator service worker (generated into docs/sw.js by scripts/build.mjs; do not edit the output).
   Cache-first precache of the whole app so it runs offline on the water.
   A new version installs in the background and waits: it takes over only on the next cold start (all tabs/windows
   closed), never in the middle of a measurement. There is deliberately no skipWaiting() and no clients.claim(). */

const VERSION = '__VERSION__';
const CACHE = `deviator-${VERSION}`;
const PRECACHE = __PRECACHE__;

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(PRECACHE)));
});

self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith('deviator-') && k !== CACHE).map(k => caches.delete(k)))));
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;           // external links are never cached
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    /* Navigations (including share links with a #hash, which never reach the network layer anyway) get the app shell. */
    const hit = await cache.match(req, { ignoreSearch: true }) || (req.mode === 'navigate' ? await cache.match('./index.html') : undefined);
    if (hit) return hit;
    try { return await fetch(req); }
    catch (e) { return req.mode === 'navigate' ? (await cache.match('./index.html')) || Response.error() : Response.error(); }
  })());
});
