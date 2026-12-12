/* NtandoMods CCTV Gateway service worker.
   Caches the app shell only. API calls and video segments always go to the network. */
const CACHE = 'ntandomods-cctv-v3';
const SHELL = [
  '/', '/index.html', '/css/styles.css?v=5', '/js/app.js?v=5',
  '/manifest.webmanifest', '/icons/icon.svg', '/icons/icon-192.png', '/img/hero.jpg',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL).catch(() => {})).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  // never cache live media, API responses or the HLS vendor bundle
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/vendor/')) return;

  event.respondWith(
    fetch(request)
      .then((res) => {
        if (res.ok && (request.destination === 'script' || request.destination === 'style' || request.destination === 'image' || request.mode === 'navigate')) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(request, copy)).catch(() => {});
        }
        return res;
      })
      .catch(() => caches.match(request).then((hit) => hit || caches.match('/index.html')))
  );
});
