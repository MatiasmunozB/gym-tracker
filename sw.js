// Guarda la app en el teléfono para que abra al instante y sin internet. Los datos no pasan por aquí.
const VERSION = 'gym-e6fcd3effa';
const PROPIOS = ['./', 'conexion.js', 'analisis.js', 'mapa.js', 'tecnica.js', 'config.js', 'icono-180.png', 'icono-512.png', 'manifest.webmanifest'];
const EXTERNOS = ['https://cdn.jsdelivr.net/npm/chart.js@4.4.1/dist/chart.umd.min.js', 'https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&display=swap'];
const HOSTS = ['cdn.jsdelivr.net', 'fonts.googleapis.com', 'fonts.gstatic.com'];
self.addEventListener('install', e => e.waitUntil((async () => {
  const c = await caches.open(VERSION);
  await c.addAll(PROPIOS.map(u => new Request(u, { cache: 'reload' })));
  await Promise.allSettled(EXTERNOS.map(u => c.add(new Request(u, { mode: 'cors', credentials: 'omit' }))));
  self.skipWaiting();
})()));
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith('gym-') && k !== VERSION) await caches.delete(k);
  await self.clients.claim();
})()));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || (u.origin !== location.origin && !HOSTS.includes(u.hostname))) return;
  if (u.pathname.includes('/tecnica/')) return e.respondWith(caches.match(e.request, { ignoreSearch: true }).then(r => r || fetch(e.request)));   // las guarda tecnica.js
  e.respondWith((async () => {
    const c = await caches.open(VERSION);
    const guardado = await c.match(e.request.mode === 'navigate' ? './' : e.request);
    if (guardado) return guardado;
    const r = await fetch(e.request);
    if (r.ok) c.put(e.request, r.clone());
    return r;
  })());
});
