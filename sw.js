// AL-RAQI blue PWA offline shell v2.2.40; network-first for HTML & JS so updates never stick in cache.
// Upgraded: strict cache.addAll for CORE (with logged per-file fallback), preserves font cache, clean Urdu offline fallback.
const CACHE = 'alraqi-blue-shell-2240';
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
  './quran_abjad_v5.html',
  './privacy_policy.html',
  './delete_account.html'
];

function offlineHtmlResponse() {
  return new Response(
    '<!DOCTYPE html><html lang="ur" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>الراقی — آف لائن</title></head>' +
    '<body style="font-family:sans-serif;text-align:center;padding:40px 18px;color:#000000;background:#f8fafc;">' +
    '<h2 style="margin-bottom:8px;">انٹرنیٹ کنکشن دستیاب نہیں</h2>' +
    '<p style="font-weight:700;line-height:1.8;">براہِ کرم انٹرنیٹ چیک کر کے صفحہ دوبارہ لوڈ کریں۔</p>' +
    '<button onclick="location.reload()" style="margin-top:14px;padding:10px 20px;border-radius:10px;border:none;background:#0b1936;color:#fff;font-size:16px;font-weight:700;cursor:pointer;">دوبارہ کوشش کریں</button>' +
    '</body></html>',
    { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } }
  );
}

self.addEventListener('install', event => event.waitUntil(
  caches.open(CACHE).then(async cache => {
    try {
      await cache.addAll(CORE.map(url => new Request(url, { cache: 'reload' })));
    } catch (err) {
      await Promise.all(CORE.map(url =>
        cache.add(new Request(url, { cache: 'reload' })).catch(e => console.warn('[SW v2.2.40] Core cache miss:', url, e))
      ));
    }
  }).then(() => self.skipWaiting())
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
      (navigation ? (await caches.match('./index.html')) || offlineHtmlResponse() : null) ||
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
