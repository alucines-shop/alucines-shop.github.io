// Permite abrir la app sin señal. Solo guarda los archivos de la app (nunca datos de clientas ni ventas:
// esos los maneja Firestore). Sube el número de CACHE en cada publicación.
const APP = 'alucines';
const CACHE = `${APP}-v1`;
const SHELL = ['./', 'index.html', 'css/app.css', 'js/app.js', 'js/sky.js', 'js/store.js', 'js/config.js',
  'privacidad.html', 'manifest.webmanifest', 'img/logo.jpg', 'img/muneco.jpg', 'icons/icon-192.png', 'icons/favicon-48.png'];
const CDN = ['www.gstatic.com'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(
    ks.filter(k => k.startsWith(APP + '-') && k !== CACHE).map(k => caches.delete(k))   // solo las suyas
  )).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin === location.origin) {
    // Siempre pide la versión más nueva; si no hay internet, usa la copia guardada.
    e.respondWith(fetch(req.url, { cache: 'no-cache', credentials: 'same-origin' }).then(res => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
      return res;
    }).catch(() => caches.match(req, { ignoreSearch: true }).then(r => r || caches.match('index.html'))));
  } else if (CDN.includes(url.hostname) && url.pathname.startsWith('/firebasejs/')) {
    // Librerías de Firebase (versión fija en la dirección): se guardan una vez.
    e.respondWith(caches.match(req).then(hit => hit || fetch(req).then(res => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
      return res;
    })));
  }
  // Todo lo demás (Firestore, inicio de sesión) pasa directo, sin guardarse.
});
