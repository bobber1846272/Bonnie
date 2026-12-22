/* Bonnie werkt ook zonder internet: de app zelf staat in de cache.
   Nieuwe versies worden opgehaald zodra er internet is. */
const V = 'bonnie-v1';
const FILES = ['./', 'index.html', 'bonnie-cloud.js', 'vendor/supabase-2.120.0.js', 'manifest.webmanifest', 'icon.svg', 'icon-192.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(V).then(c => c.addAll(FILES)).then(() => self.skipWaiting())) });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(K => Promise.all(K.filter(k => k !== V).map(k => caches.delete(k)))).then(() => self.clients.claim())) });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  // Eerst het netwerk (nieuwste versie), anders de cache.
  e.respondWith(fetch(e.request).then(r => { const c = r.clone(); caches.open(V).then(x => x.put(e.request, c)); return r }).catch(() => caches.match(e.request).then(r => r || caches.match('index.html'))));
});
