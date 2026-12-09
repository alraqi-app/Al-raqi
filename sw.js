// AL-RAQI blue PWA offline shell; no private API response caching.
const CACHE = 'alraqi-blue-shell-2184';
const CORE = ['./index.html','./manifest.json','./icon-192.png','./icon-512.png'];
const EXTRA = ["./icon-maskable-512.png","./alraqi_pack_maktaba.js","./alraqi_pack_tabeer.js"];
self.addEventListener('install', event => event.waitUntil(
 caches.open(CACHE).then(cache => Promise.allSettled(CORE.map(url => cache.add(url)))).then(() => self.skipWaiting())
));
self.addEventListener('activate', event => event.waitUntil(
 caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith('alraqi-blue-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())
));
self.addEventListener('fetch', event => {
 const req = event.request;
 if (req.method !== 'GET') return;
 const url = new URL(req.url);
 if (url.origin !== self.location.origin || !url.pathname.startsWith(new URL(self.registration.scope).pathname)) return;
 const filename = url.pathname.split('/').pop();
 const navigation = req.mode === 'navigate' || filename === '' || filename === 'index.html';
 const permitted = CORE.concat(EXTRA).some(x => x.slice(2) === filename);
 if (!navigation && !permitted) return;
 if (navigation) {
   event.respondWith(fetch(req, {cache:'no-store'}).then(res => {
     if (res.ok) {const copy=res.clone(); caches.open(CACHE).then(c=>c.put('./index.html',copy)).catch(()=>{});}
     return res;
   }).catch(async () => (await caches.match('./index.html')) || Response.error()));
   return;
 }
 event.respondWith(caches.open(CACHE).then(async cache => {
   const old=await cache.match(req);
   const updated=fetch(req).then(res => {
     if (res.ok) cache.put(req,res.clone()).catch(()=>{});
     return res;
   }).catch(() => old || Response.error());
   return old || updated;
 }));
});
