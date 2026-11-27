/* Nova Safra — funciona sem internet depois da primeira visita.
   Ao mudar qualquer arquivo do site, aumente a VERSAO para os celulares baixarem a nova. */
const VERSAO = 'nova-safra-v5';
const ARQUIVOS = [
  './', './index.html', './manifest.webmanifest',
  './assets/styles.css', './assets/calc.js', './assets/app.js',
  './assets/hero.webp', './assets/hero-mobile.webp',
  './assets/fonts/figtree-latin-wght-normal.woff2', './assets/fonts/figtree-latin-ext-wght-normal.woff2',
  './assets/app-icons/icon-192.png', './assets/app-icons/favicon.svg', './assets/brand/logo-mark.svg', './assets/app-icons/icon-512.png', './assets/app-icons/apple-touch-icon.png',
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSAO).then(c => c.addAll(ARQUIVOS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSAO).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

/* páginas: tenta a rede primeiro (pega atualização), cai no cache sem sinal.
   demais arquivos: responde do cache e atualiza em segundo plano. */
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  if (req.mode === 'navigate') {
    e.respondWith(fetch(req).then(r => { const copia = r.clone(); caches.open(VERSAO).then(c => c.put('./index.html', copia)); return r; }).catch(() => caches.match('./index.html')));
    return;
  }
  // usa a cópia guardada na hora e busca a versão nova em segundo plano
  e.respondWith(caches.open(VERSAO).then(c => c.match(req, { ignoreSearch: true }).then(hit => {
    const rede = fetch(req).then(r => { if (r.ok) c.put(req, r.clone()); return r; }).catch(() => hit);
    return hit || rede;
  })));
});

/* avisos vindos do servidor (contas que vencem hoje/amanhã) */
self.addEventListener('push', e => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (err) { d = { title: 'Nova Safra', body: e.data ? e.data.text() : '' }; }
  e.waitUntil(self.registration.showNotification(d.title || 'Nova Safra', {
    body: d.body || '',
    tag: d.tag,
    icon: './assets/app-icons/icon-192.png',
    badge: './assets/app-icons/icon-192.png',
    data: { url: './index.html' },
  }));
});

/* tocar no aviso abre o app (ou traz para frente se já estiver aberto) */
self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(lista => {
    const aberto = lista.find(c => 'focus' in c);
    return aberto ? aberto.focus() : self.clients.openWindow((e.notification.data && e.notification.data.url) || './index.html');
  }));
});
