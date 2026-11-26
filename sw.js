// Service worker: guarda o app no cache para abrir sem internet.
// Ao alterar qualquer arquivo do app, mude CACHE_VERSION para o celular baixar a nova versão.
const CACHE_VERSION = 'pjb-v8';

const ASSETS = [
  './',
  'index.html',
  'admin.html',
  'manifest.webmanifest',
  'css/style.css',
  'css/store.css',
  'js/store.js',
  'js/admin.js',
  'js/db.js',
  'js/ui.js',
  'js/qr.js',
  'js/pix.js',
  'js/validation.js',
  'img/demo/caderno-universitario.svg',
  'img/demo/caderno-brochura.svg',
  'img/demo/bloco-a6.svg',
  'img/demo/caneta-azul.svg',
  'img/demo/lapis-hb.svg',
  'img/demo/marca-texto.svg',
  'img/demo/papel-a4.svg',
  'img/demo/colorset.svg',
  'img/demo/grampeador.svg',
  'img/demo/pasta-elastico.svg',
  'img/demo/lapis-de-cor.svg',
  'img/demo/guache.svg',
  'img/demo/estojo.svg',
  'img/demo/mochila.svg',
  'img/demo/caderno-desenho.svg',
  'img/demo/caneta-gel.svg',
  'img/demo/lapiseira.svg',
  'img/demo/borracha.svg',
  'img/demo/post-it.svg',
  'img/demo/papel-foto.svg',
  'img/demo/tesoura.svg',
  'img/demo/cola-bastao.svg',
  'img/demo/fita-adesiva.svg',
  'img/demo/clips.svg',
  'img/demo/giz-de-cera.svg',
  'img/demo/lancheira.svg',
  'img/demo/regua.svg',
  'img/demo/pincel.svg',
  'icons/icon-192.png',
  'icons/icon-512.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE_VERSION).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Cache primeiro; se não tiver, busca na rede e guarda.
self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  event.respondWith(
    caches.match(req, { ignoreSearch: true }).then(
      (hit) =>
        hit ||
        fetch(req)
          .then((res) => {
            if (res.ok && new URL(req.url).origin === location.origin) {
              const copy = res.clone();
              caches.open(CACHE_VERSION).then((c) => c.put(req, copy));
            }
            return res;
          })
          .catch(() => (req.mode === 'navigate' ? caches.match('index.html') : Response.error()))
    )
  );
});
