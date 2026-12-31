/* Keeps a copy of the app on the phone so it opens without internet.
   After changing any file run: node cube/test/stamp.js   (it updates the version below) */
const VERSION = 'abd4e3836d';
const CACHE = 'untwist-' + VERSION;
const FILES = ['./', 'style.css', 'cube.js', 'colours.js', 'view3d.js', 'app.js', 'game.js', 'solver.js', 'worker.js', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/apple-touch-icon.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE)
  .then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys()
  .then(ks => Promise.all(ks.filter(k => k.startsWith('untwist-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  e.respondWith(caches.open(CACHE).then(c => c.match(e.request.mode === 'navigate' ? './' : e.request, { ignoreSearch: true })).then(r => r || fetch(e.request)));
});
