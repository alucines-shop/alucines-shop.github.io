// Permite abrir la app sin señal. Solo guarda los archivos de la app (nunca datos de clientas ni ventas:
// esos los maneja Firestore). El número de CACHE sale de js/version.js: app.js registra sw.js?v=VERSION.
const APP = 'alucines';
const CACHE = `${APP}-v${new URL(location).searchParams.get('v') || '0'}`;
const SHELL = ['./', 'index.html', 'css/tema-base.css', 'css/tema.css', 'css/app.css',
  'js/app.js', 'js/cielo.js', 'js/flotante.js', 'js/iconos.js', 'js/store.js', 'js/config.js', 'js/dinero.js', 'js/fechas.js', 'js/version.js', 'js/pendientes.js', 'js/errores.js', 'js/ui.js', 'js/inventario.js', 'js/caja.js', 'js/ventas.js', 'js/venta-paquete.js', 'js/fotos.js',
  'js/clientas.js', 'js/compartir.js', 'js/ticket.js', 'js/codigo.js', 'js/escaner.js', 'js/conteo.js', 'icons/sprite.svg',
  // El lector de la cámara para iPhone (js/vendor/barcode-detector, ~1 MB) NO va aquí: se guarda solo la primera vez que se usa.
  'css/fuentes/outfit-latin-wght-normal.woff2', 'css/fuentes/inter-latin-wght-normal.woff2',
  'privacidad.html', 'manifest.webmanifest', 'img/logo.jpg', 'img/muneco.jpg', 'img/muneco-flotante.webp', 'icons/icon-192.png', 'icons/favicon-48.png',
  'js/vendor/firebase-13.4.0/firebase-app.js', 'js/vendor/firebase-13.4.0/firebase-auth.js', 'js/vendor/firebase-13.4.0/firebase-firestore.js'];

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
  }
  // Todo lo demás (Firestore, inicio de sesión) pasa directo, sin guardarse.
});
