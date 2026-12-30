// Permite abrir la app sin internet. Solo guarda los archivos de la app, nunca las notas.
const C = 'notas-13', F = ['./', 'index.html', 'estilo.css', 'app.js', 'cofre.js', 'voz.js', 'voz-hilo.js', 'responde.js', 'icono.svg', 'manifest.webmanifest'];
addEventListener('install', e => e.waitUntil(caches.open(C).then(c => c.addAll(F.map(u => new Request(u, { cache: 'reload' })))).then(() => skipWaiting())));
addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith('notas-') && x !== C).map(x => caches.delete(x)))).then(() => clients.claim())));
addEventListener('fetch', e => { if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin || e.request.url.includes('/modelo/')) return;
  if (e.request.url.includes('/lib/')) return e.respondWith(caches.match(e.request).then(m => m || fetch(e.request).then(r => { if (r.ok) { const c = r.clone(); e.waitUntil(caches.open(C).then(x => x.put(e.request, c))); } return r; })));
  e.respondWith(fetch(e.request.url, { cache: 'no-cache' }).then(r => { if (r.ok) { const c = r.clone(); e.waitUntil(caches.open(C).then(x => x.put(e.request, c))); } return r; }).catch(() => caches.match(e.request, { ignoreSearch: true }))); });
