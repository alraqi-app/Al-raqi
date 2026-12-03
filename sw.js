// Al-Raqi Blue Practitioner PWA Service Worker v2.1.57
const CACHE_NAME = 'alraqi-blue-cache-v2.1.59';
const CORE_ASSETS = ['./', './index.html', './manifest.json', './icon-192.png', './alraqi_pack_maktaba.js', './alraqi_pack_tabeer.js', './alraqi_p7_library_engine.js', './data/catalog.json'];

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(CORE_ASSETS)).catch(() => {}));
});
self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.hostname.includes('script.google.com') || url.hostname.includes('googleusercontent.com')) return;
  if (req.mode === 'navigate' || url.pathname.endsWith('.html')) {
    event.respondWith(
      fetch(req).then((res) => {
        if (res && res.ok) { const clone = res.clone(); caches.open(CACHE_NAME).then((c) => c.put(req, clone)).catch(() => {}); }
        return res;
      }).catch(() => caches.match(req).then((r) => r || caches.match('./index.html')))
    );
    return;
  }
  const isSameOrigin = url.origin === self.location.origin;
  const isGoogleFont = url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com';
  if (isSameOrigin || isGoogleFont) {
    event.respondWith(
      caches.match(req).then((cached) => {
        const netFetch = fetch(req).then((res) => {
          if (res && (res.ok || res.type === 'opaque')) { const clone = res.clone(); caches.open(CACHE_NAME).then((c) => c.put(req, clone)).catch(() => {}); }
          return res;
        }).catch(() => cached);
        return cached || netFetch;
      })
    );
  }
});
