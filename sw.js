const CACHE_NAME = 'alraqi-green-shifa-v2.5.21';
const CORE_ASSETS = ['./', './index.html', './manifest.json', './icon-192.png', './icon-512.png'];
self.addEventListener('install', (e) => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE_NAME).then((c) => c.addAll(CORE_ASSETS)).catch(() => {}));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))).then(() => self.clients.claim())
  );
});
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const u = new URL(req.url);
  if (u.hostname.includes('script.google.com') || u.hostname.includes('googleusercontent.com')) return;

  if (
    u.hostname === 'fonts.googleapis.com' ||
    u.hostname === 'fonts.gstatic.com' ||
    u.hostname === 'cdn.jsdelivr.net'
  ) {
    e.respondWith(
      caches.match(req).then((cached) => {
        const net = fetch(req).then((r) => {
          if (r && r.ok) {
            const cl = r.clone();
            caches.open(CACHE_NAME).then((c) => c.put(req, cl)).catch(() => {});
          }
          return r;
        }).catch(() => cached);
        return cached || net;
      })
    );
    return;
  }

  if (req.mode === 'navigate' || u.pathname.endsWith('.html')) {
    e.respondWith(
      fetch(req, { cache: 'no-store' }).then((r) => {
        if (r && r.ok) {
          const cl = r.clone();
          caches.open(CACHE_NAME).then((c) => c.put(req, cl)).catch(() => {});
        }
        return r;
      }).catch(() => caches.match(req).then((r) => r || caches.match('./index.html')))
    );
    return;
  }
  e.respondWith(caches.match(req).then((c) => c || fetch(req).catch(() => c)));
});
