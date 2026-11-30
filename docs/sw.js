/* Deviator service worker (generated into docs/sw.js by scripts/build.mjs; do not edit the output).
   Cache-first precache of the whole app so it runs offline on the water.
   A new version installs in the background and waits: it takes over only on the next cold start (all tabs/windows
   closed), never in the middle of a measurement. There is deliberately no skipWaiting() and no clients.claim(). */

const VERSION = '060c5339d7';
const CACHE = `deviator-${VERSION}`;
const PRECACHE = [
  "./",
  "./app/main.js",
  "./app/router.js",
  "./core/math.js",
  "./core/session.js",
  "./core/share.js",
  "./core/store.js",
  "./core/time.js",
  "./core/wmm.js",
  "./favicon.ico",
  "./favicon.svg",
  "./icons/apple-touch-icon.png",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/icon-maskable-512.png",
  "./index.html",
  "./manifest.webmanifest",
  "./screens/deviation.js",
  "./screens/measure.js",
  "./screens/review.js",
  "./screens/saved.js",
  "./screens/settings.js",
  "./screens/setup.js",
  "./screens/start.js",
  "./styles/app.css",
  "./styles/screens.css",
  "./ui/common.js",
  "./ui/kit.js",
  "./ui/shell.js"
];

self.addEventListener('install', event => {
  /* cache: 'reload' bypasses the browser HTTP cache (GitHub Pages sends max-age=600), so one install can never mix
     files from two deployments. */
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(PRECACHE.map(url => new Request(url, { cache: 'reload' })))));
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
