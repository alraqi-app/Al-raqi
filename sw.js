// AL-RAQI blue PWA offline shell v2.2.36; network-first for HTML & JS so updates never stick in cache.
// Fixed: preserves 'alraqi-fonts-cdn-v1' across SW activations via KEEP_CACHES; keeps quran_abjad_v5.html in EXTRA.
const CACHE = 'alraqi-blue-shell-2236';
const FONT_CACHE = 'alraqi-fonts-cdn-v1';
const KEEP_CACHES = new Set([CACHE, FONT_CACHE]);
const CORE = [
  './index.html',
  './manifest.json',
  './jameel-noori.woff2',
  './icon-192.png',
  './icon-512.png',
  './icon-512-maskable.png'
];
const EXTRA = [
  './alraqi_pack_maktaba.js',
  './alraqi_pack_tabeer.js',
  './alraqi_phase2_ui.js',
  './quran_abjad_v5.html'
];

self.addEventListener('install', event => event.waitUntil(
  caches.open(CACHE)
    .then(cache => Promise.allSettled(CORE.map(url => cache.add(new Request(url, { cache: 'reload' })))))
    .then(() => self.skipWaiting())
));

self.addEventListener('activate', event => event.waitUntil(
  caches.keys()
    .then(keys => Promise.all(keys.filter(k => !KEEP_CACHES.has(k)).map(k => caches.delete(k))))
    .then(() => self.clients.claim())
));

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  if (
    url.origin === 'https://fonts.googleapis.com' ||
    url.origin === 'https://fonts.gstatic.com' ||
    url.origin === 'https://cdn.jsdelivr.net'
  ) {
    event.respondWith(caches.open(FONT_CACHE).then(async cache => {
      const cached = await cache.match(req);
      const fetched = fetch(req).then(res => {
        if (res && res.ok) cache.put(req, res.clone()).catch(() => {});
        return res;
      }).catch(() => cached || Response.error());
      return cached || fetched;
    }));
    return;
  }

  if (url.origin !== self.location.origin || !url.pathname.startsWith(new URL(self.registration.scope).pathname)) return;
  const filename = url.pathname.split('/').pop();
  const navigation = req.mode === 'navigate' || filename === '' || filename === 'index.html';
  const isJs = filename.endsWith('.js');
  const isShard =
    url.pathname.includes('/shards/') ||
    url.pathname.includes('/tabeer_shards/') ||
    filename === 'tabeer_index.json' ||
    filename === 'tabeer_topics.json' ||
    filename === 'tabeer_manifest.json';
  const permitted = isShard || CORE.concat(EXTRA).some(x => x.slice(2) === filename);
  if (!navigation && !permitted) return;

  if (navigation || isJs) {
    event.respondWith(fetch(req, { cache: 'no-store' }).then(res => {
      if (res.ok) {
        const copy = res.clone();
        caches.open(CACHE).then(c => c.put(req, copy)).catch(() => {});
      }
      return res;
    }).catch(async () =>
      (await caches.match(req)) ||
      (navigation ? await caches.match('./index.html') : null) ||
      Response.error()
    ));
    return;
  }

  event.respondWith(caches.open(CACHE).then(async cache => {
    const old = await cache.match(req);
    const updated = fetch(req).then(res => {
      if (res.ok) cache.put(req, res.clone()).catch(() => {});
      return res;
    }).catch(() => old || Response.error());
    return old || updated;
  }));
});

self.addEventListener('message', e => {
  if (e && e.data && e.data.type === 'SKIP_WAITING') self.skipWaiting();
});
