/* Made by build.py. Saves every file of the app on the phone, then serves them from there. */
const VERSION = '39b3fecf8b';
const CACHE = 'tube-map-' + VERSION;
const FILES = ["./", "app.js", "data/locations.json", "data/map.json", "data/stations.json", "icons/apple-touch-icon.png", "icons/icon-192.png", "icons/icon-512.png", "index.html", "lib/openseadragon.min.js", "manifest.webmanifest", "style.css", "tiles/031c7e3f/0/0_0.webp", "tiles/031c7e3f/1/0_0.webp", "tiles/031c7e3f/1/1_0.webp", "tiles/031c7e3f/2/0_0.webp", "tiles/031c7e3f/2/0_1.webp", "tiles/031c7e3f/2/1_0.webp", "tiles/031c7e3f/2/1_1.webp", "tiles/031c7e3f/2/2_0.webp", "tiles/031c7e3f/2/2_1.webp", "tiles/031c7e3f/3/0_0.webp", "tiles/031c7e3f/3/0_1.webp", "tiles/031c7e3f/3/0_2.webp", "tiles/031c7e3f/3/1_0.webp", "tiles/031c7e3f/3/1_1.webp", "tiles/031c7e3f/3/1_2.webp", "tiles/031c7e3f/3/2_0.webp", "tiles/031c7e3f/3/2_1.webp", "tiles/031c7e3f/3/2_2.webp", "tiles/031c7e3f/3/3_0.webp", "tiles/031c7e3f/3/3_1.webp", "tiles/031c7e3f/3/3_2.webp", "tiles/031c7e3f/3/4_0.webp", "tiles/031c7e3f/3/4_1.webp", "tiles/031c7e3f/3/4_2.webp", "tiles/031c7e3f/4/0_0.webp", "tiles/031c7e3f/4/0_1.webp", "tiles/031c7e3f/4/0_2.webp", "tiles/031c7e3f/4/0_3.webp", "tiles/031c7e3f/4/0_4.webp", "tiles/031c7e3f/4/0_5.webp", "tiles/031c7e3f/4/1_0.webp", "tiles/031c7e3f/4/1_1.webp", "tiles/031c7e3f/4/1_2.webp", "tiles/031c7e3f/4/1_3.webp", "tiles/031c7e3f/4/1_4.webp", "tiles/031c7e3f/4/1_5.webp", "tiles/031c7e3f/4/2_0.webp", "tiles/031c7e3f/4/2_1.webp", "tiles/031c7e3f/4/2_2.webp", "tiles/031c7e3f/4/2_3.webp", "tiles/031c7e3f/4/2_4.webp", "tiles/031c7e3f/4/2_5.webp", "tiles/031c7e3f/4/3_0.webp", "tiles/031c7e3f/4/3_1.webp", "tiles/031c7e3f/4/3_2.webp", "tiles/031c7e3f/4/3_3.webp", "tiles/031c7e3f/4/3_4.webp", "tiles/031c7e3f/4/3_5.webp", "tiles/031c7e3f/4/4_0.webp", "tiles/031c7e3f/4/4_1.webp", "tiles/031c7e3f/4/4_2.webp", "tiles/031c7e3f/4/4_3.webp", "tiles/031c7e3f/4/4_4.webp", "tiles/031c7e3f/4/4_5.webp", "tiles/031c7e3f/4/5_0.webp", "tiles/031c7e3f/4/5_1.webp", "tiles/031c7e3f/4/5_2.webp", "tiles/031c7e3f/4/5_3.webp", "tiles/031c7e3f/4/5_4.webp", "tiles/031c7e3f/4/5_5.webp", "tiles/031c7e3f/4/6_0.webp", "tiles/031c7e3f/4/6_1.webp", "tiles/031c7e3f/4/6_2.webp", "tiles/031c7e3f/4/6_3.webp", "tiles/031c7e3f/4/6_4.webp", "tiles/031c7e3f/4/6_5.webp", "tiles/031c7e3f/4/7_0.webp", "tiles/031c7e3f/4/7_1.webp", "tiles/031c7e3f/4/7_2.webp", "tiles/031c7e3f/4/7_3.webp", "tiles/031c7e3f/4/7_4.webp", "tiles/031c7e3f/4/7_5.webp", "tiles/031c7e3f/4/8_0.webp", "tiles/031c7e3f/4/8_1.webp", "tiles/031c7e3f/4/8_2.webp", "tiles/031c7e3f/4/8_3.webp", "tiles/031c7e3f/4/8_4.webp", "tiles/031c7e3f/4/8_5.webp", "tiles/031c7e3f/5/0_0.webp", "tiles/031c7e3f/5/0_1.webp", "tiles/031c7e3f/5/0_10.webp", "tiles/031c7e3f/5/0_11.webp", "tiles/031c7e3f/5/0_2.webp", "tiles/031c7e3f/5/0_3.webp", "tiles/031c7e3f/5/0_4.webp", "tiles/031c7e3f/5/0_5.webp", "tiles/031c7e3f/5/0_6.webp", "tiles/031c7e3f/5/0_7.webp", "tiles/031c7e3f/5/0_8.webp", "tiles/031c7e3f/5/0_9.webp", "tiles/031c7e3f/5/10_0.webp", "tiles/031c7e3f/5/10_1.webp", "tiles/031c7e3f/5/10_10.webp", "tiles/031c7e3f/5/10_11.webp", "tiles/031c7e3f/5/10_2.webp", "tiles/031c7e3f/5/10_3.webp", "tiles/031c7e3f/5/10_4.webp", "tiles/031c7e3f/5/10_5.webp", "tiles/031c7e3f/5/10_6.webp", "tiles/031c7e3f/5/10_7.webp", "tiles/031c7e3f/5/10_8.webp", "tiles/031c7e3f/5/10_9.webp", "tiles/031c7e3f/5/11_0.webp", "tiles/031c7e3f/5/11_1.webp", "tiles/031c7e3f/5/11_10.webp", "tiles/031c7e3f/5/11_11.webp", "tiles/031c7e3f/5/11_2.webp", "tiles/031c7e3f/5/11_3.webp", "tiles/031c7e3f/5/11_4.webp", "tiles/031c7e3f/5/11_5.webp", "tiles/031c7e3f/5/11_6.webp", "tiles/031c7e3f/5/11_7.webp", "tiles/031c7e3f/5/11_8.webp", "tiles/031c7e3f/5/11_9.webp", "tiles/031c7e3f/5/12_0.webp", "tiles/031c7e3f/5/12_1.webp", "tiles/031c7e3f/5/12_10.webp", "tiles/031c7e3f/5/12_11.webp", "tiles/031c7e3f/5/12_2.webp", "tiles/031c7e3f/5/12_3.webp", "tiles/031c7e3f/5/12_4.webp", "tiles/031c7e3f/5/12_5.webp", "tiles/031c7e3f/5/12_6.webp", "tiles/031c7e3f/5/12_7.webp", "tiles/031c7e3f/5/12_8.webp", "tiles/031c7e3f/5/12_9.webp", "tiles/031c7e3f/5/13_0.webp", "tiles/031c7e3f/5/13_1.webp", "tiles/031c7e3f/5/13_10.webp", "tiles/031c7e3f/5/13_11.webp", "tiles/031c7e3f/5/13_2.webp", "tiles/031c7e3f/5/13_3.webp", "tiles/031c7e3f/5/13_4.webp", "tiles/031c7e3f/5/13_5.webp", "tiles/031c7e3f/5/13_6.webp", "tiles/031c7e3f/5/13_7.webp", "tiles/031c7e3f/5/13_8.webp", "tiles/031c7e3f/5/13_9.webp", "tiles/031c7e3f/5/14_0.webp", "tiles/031c7e3f/5/14_1.webp", "tiles/031c7e3f/5/14_10.webp", "tiles/031c7e3f/5/14_11.webp", "tiles/031c7e3f/5/14_2.webp", "tiles/031c7e3f/5/14_3.webp", "tiles/031c7e3f/5/14_4.webp", "tiles/031c7e3f/5/14_5.webp", "tiles/031c7e3f/5/14_6.webp", "tiles/031c7e3f/5/14_7.webp", "tiles/031c7e3f/5/14_8.webp", "tiles/031c7e3f/5/14_9.webp", "tiles/031c7e3f/5/15_0.webp", "tiles/031c7e3f/5/15_1.webp", "tiles/031c7e3f/5/15_10.webp", "tiles/031c7e3f/5/15_11.webp", "tiles/031c7e3f/5/15_2.webp", "tiles/031c7e3f/5/15_3.webp", "tiles/031c7e3f/5/15_4.webp", "tiles/031c7e3f/5/15_5.webp", "tiles/031c7e3f/5/15_6.webp", "tiles/031c7e3f/5/15_7.webp", "tiles/031c7e3f/5/15_8.webp", "tiles/031c7e3f/5/15_9.webp", "tiles/031c7e3f/5/16_0.webp", "tiles/031c7e3f/5/16_1.webp", "tiles/031c7e3f/5/16_10.webp", "tiles/031c7e3f/5/16_11.webp", "tiles/031c7e3f/5/16_2.webp", "tiles/031c7e3f/5/16_3.webp", "tiles/031c7e3f/5/16_4.webp", "tiles/031c7e3f/5/16_5.webp", "tiles/031c7e3f/5/16_6.webp", "tiles/031c7e3f/5/16_7.webp", "tiles/031c7e3f/5/16_8.webp", "tiles/031c7e3f/5/16_9.webp", "tiles/031c7e3f/5/17_0.webp", "tiles/031c7e3f/5/17_1.webp", "tiles/031c7e3f/5/17_10.webp", "tiles/031c7e3f/5/17_11.webp", "tiles/031c7e3f/5/17_2.webp", "tiles/031c7e3f/5/17_3.webp", "tiles/031c7e3f/5/17_4.webp", "tiles/031c7e3f/5/17_5.webp", "tiles/031c7e3f/5/17_6.webp", "tiles/031c7e3f/5/17_7.webp", "tiles/031c7e3f/5/17_8.webp", "tiles/031c7e3f/5/17_9.webp", "tiles/031c7e3f/5/1_0.webp", "tiles/031c7e3f/5/1_1.webp", "tiles/031c7e3f/5/1_10.webp", "tiles/031c7e3f/5/1_11.webp", "tiles/031c7e3f/5/1_2.webp", "tiles/031c7e3f/5/1_3.webp", "tiles/031c7e3f/5/1_4.webp", "tiles/031c7e3f/5/1_5.webp", "tiles/031c7e3f/5/1_6.webp", "tiles/031c7e3f/5/1_7.webp", "tiles/031c7e3f/5/1_8.webp", "tiles/031c7e3f/5/1_9.webp", "tiles/031c7e3f/5/2_0.webp", "tiles/031c7e3f/5/2_1.webp", "tiles/031c7e3f/5/2_10.webp", "tiles/031c7e3f/5/2_11.webp", "tiles/031c7e3f/5/2_2.webp", "tiles/031c7e3f/5/2_3.webp", "tiles/031c7e3f/5/2_4.webp", "tiles/031c7e3f/5/2_5.webp", "tiles/031c7e3f/5/2_6.webp", "tiles/031c7e3f/5/2_7.webp", "tiles/031c7e3f/5/2_8.webp", "tiles/031c7e3f/5/2_9.webp", "tiles/031c7e3f/5/3_0.webp", "tiles/031c7e3f/5/3_1.webp", "tiles/031c7e3f/5/3_10.webp", "tiles/031c7e3f/5/3_11.webp", "tiles/031c7e3f/5/3_2.webp", "tiles/031c7e3f/5/3_3.webp", "tiles/031c7e3f/5/3_4.webp", "tiles/031c7e3f/5/3_5.webp", "tiles/031c7e3f/5/3_6.webp", "tiles/031c7e3f/5/3_7.webp", "tiles/031c7e3f/5/3_8.webp", "tiles/031c7e3f/5/3_9.webp", "tiles/031c7e3f/5/4_0.webp", "tiles/031c7e3f/5/4_1.webp", "tiles/031c7e3f/5/4_10.webp", "tiles/031c7e3f/5/4_11.webp", "tiles/031c7e3f/5/4_2.webp", "tiles/031c7e3f/5/4_3.webp", "tiles/031c7e3f/5/4_4.webp", "tiles/031c7e3f/5/4_5.webp", "tiles/031c7e3f/5/4_6.webp", "tiles/031c7e3f/5/4_7.webp", "tiles/031c7e3f/5/4_8.webp", "tiles/031c7e3f/5/4_9.webp", "tiles/031c7e3f/5/5_0.webp", "tiles/031c7e3f/5/5_1.webp", "tiles/031c7e3f/5/5_10.webp", "tiles/031c7e3f/5/5_11.webp", "tiles/031c7e3f/5/5_2.webp", "tiles/031c7e3f/5/5_3.webp", "tiles/031c7e3f/5/5_4.webp", "tiles/031c7e3f/5/5_5.webp", "tiles/031c7e3f/5/5_6.webp", "tiles/031c7e3f/5/5_7.webp", "tiles/031c7e3f/5/5_8.webp", "tiles/031c7e3f/5/5_9.webp", "tiles/031c7e3f/5/6_0.webp", "tiles/031c7e3f/5/6_1.webp", "tiles/031c7e3f/5/6_10.webp", "tiles/031c7e3f/5/6_11.webp", "tiles/031c7e3f/5/6_2.webp", "tiles/031c7e3f/5/6_3.webp", "tiles/031c7e3f/5/6_4.webp", "tiles/031c7e3f/5/6_5.webp", "tiles/031c7e3f/5/6_6.webp", "tiles/031c7e3f/5/6_7.webp", "tiles/031c7e3f/5/6_8.webp", "tiles/031c7e3f/5/6_9.webp", "tiles/031c7e3f/5/7_0.webp", "tiles/031c7e3f/5/7_1.webp", "tiles/031c7e3f/5/7_10.webp", "tiles/031c7e3f/5/7_11.webp", "tiles/031c7e3f/5/7_2.webp", "tiles/031c7e3f/5/7_3.webp", "tiles/031c7e3f/5/7_4.webp", "tiles/031c7e3f/5/7_5.webp", "tiles/031c7e3f/5/7_6.webp", "tiles/031c7e3f/5/7_7.webp", "tiles/031c7e3f/5/7_8.webp", "tiles/031c7e3f/5/7_9.webp", "tiles/031c7e3f/5/8_0.webp", "tiles/031c7e3f/5/8_1.webp", "tiles/031c7e3f/5/8_10.webp", "tiles/031c7e3f/5/8_11.webp", "tiles/031c7e3f/5/8_2.webp", "tiles/031c7e3f/5/8_3.webp", "tiles/031c7e3f/5/8_4.webp", "tiles/031c7e3f/5/8_5.webp", "tiles/031c7e3f/5/8_6.webp", "tiles/031c7e3f/5/8_7.webp", "tiles/031c7e3f/5/8_8.webp", "tiles/031c7e3f/5/8_9.webp", "tiles/031c7e3f/5/9_0.webp", "tiles/031c7e3f/5/9_1.webp", "tiles/031c7e3f/5/9_10.webp", "tiles/031c7e3f/5/9_11.webp", "tiles/031c7e3f/5/9_2.webp", "tiles/031c7e3f/5/9_3.webp", "tiles/031c7e3f/5/9_4.webp", "tiles/031c7e3f/5/9_5.webp", "tiles/031c7e3f/5/9_6.webp", "tiles/031c7e3f/5/9_7.webp", "tiles/031c7e3f/5/9_8.webp", "tiles/031c7e3f/5/9_9.webp"];
const url = f => new URL(f, self.registration.scope).href;

async function tell(msg) {
  for (const c of await self.clients.matchAll({ includeUncontrolled: true, type: 'window' })) c.postMessage(msg);
}
async function get(f) {
  // map pieces keep the same address until the map changes, so an update can reuse them
  if (f.startsWith('tiles/')) {
    const old = await caches.match(url(f));
    if (old) return old;
  }
  for (let tries = 0; ; tries++) {
    try {
      const r = await fetch(url(f), { cache: 'no-cache' });
      if (!r.ok) throw new Error(f + ' ' + r.status);
      // Safari refuses saved responses that were redirected, so store a clean copy
      return r.redirected ? new Response(await r.blob(), { headers: r.headers }) : r;
    } catch (e) {
      if (tries >= 3) throw e;
      await new Promise(s => setTimeout(s, 500 * 2 ** tries));
    }
  }
}
/* Fetches whatever is missing. Safe to repeat: it picks up where it left off. */
let running;
function saveAll() {
  return running ||= (async () => {
    const cache = await caches.open(CACHE);
    const have = new Set((await cache.keys()).map(r => r.url));
    const todo = FILES.filter(f => !have.has(url(f)));
    const total = FILES.length;
    let done = total - todo.length, last = 0;
    const fresh = todo.length > 0;
    const worker = async () => {
      for (let f; (f = todo.shift()) !== undefined;) {
        await cache.put(url(f), await get(f));
        done++;
        if (Date.now() - last > 200) { last = Date.now(); tell({ type: 'progress', done, total }); }
      }
    };
    try {
      await Promise.all(Array.from({ length: 8 }, worker));
      return fresh;
    } catch (e) {
      todo.length = 0;
      await tell({ type: 'failed' });
      throw e;
    }
  })().finally(() => { running = null; });
}

/* An update only takes over once ALL its files are saved, so the old map keeps working until then. */
self.addEventListener('install', e => e.waitUntil(saveAll().then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith('tube-map-') && k !== CACHE) await caches.delete(k);
  await self.clients.claim();
  await tell({ type: 'ready', fresh: true });
})()));
self.addEventListener('message', e => {
  if (e.data === 'check') e.waitUntil(saveAll().then(fresh => tell({ type: 'ready', fresh }), () => {}));
});
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const key = e.request.mode === 'navigate' ? url('./') : e.request;
    return (await cache.match(key, { ignoreSearch: true })) || fetch(e.request);
  })());
});
