const cacheName = 'college-chalo-prototype-2026-12';
const shell = [
  './', './index.html', './manifest.webmanifest', './app-icon-192.png', './app-icon-512.png',
  './style.css', './campus-commute.webp', './manrope.woff2', './app.js', './en.js', './routes.js', './transport.js',
  './install.js', './domain.js', './fixtures.js', './sql-asm.js', './fictional.sqlite', './004.sql', './005.sql', './006.sql',
].map(path => new URL(path, self.registration.scope).href);

self.addEventListener('install', event => {
  event.waitUntil(caches.open(cacheName).then(cache => cache.addAll(shell)));
});

self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys
    .filter(key => key.startsWith('college-chalo-prototype-') && key !== cacheName)
    .map(key => caches.delete(key)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET' || !shell.includes(event.request.url)) return;
  event.respondWith(fetch(event.request).catch(async () => {
    const cache = await caches.open(cacheName);
    return await cache.match(event.request) || Response.error();
  }));
});
