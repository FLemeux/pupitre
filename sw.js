// Pupitre : fonctionne hors ligne (les fichiers de l'appli sont gardés en cache).
const CACHE = 'pupitre-v10';
const FILES = ['./', 'index.html', 'style.css', 'music.js', 'app.js', 'jszip.min.js', 'manifest.webmanifest', 'icons/pupitre2-192.png', 'icons/pupitre2-512.png', 'icons/pupitre2-maskable-512.png', 'fonts/cormorant-garamond-latin-500-italic.woff2', 'fonts/cormorant-garamond-latin-500-normal.woff2', 'fonts/cormorant-garamond-latin-600-normal.woff2', 'fonts/literata-latin-400-italic.woff2', 'fonts/literata-latin-400-normal.woff2', 'fonts/literata-latin-600-normal.woff2'];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(
  caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));
// Réseau d'abord (pour recevoir les mises à jour), cache si hors ligne.
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(fetch(e.request).then(r => {
    const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); return r;
  }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});
