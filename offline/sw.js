/* PCash Vs IP – service worker: keeps the app files on the phone so it opens without signal.
 * Network first (so updates arrive), phone copy when there is no signal or it is too slow.
 * Never touches the Google Apps Script calls – those are handled by the app's outbox. */
const CACHE = 'pcash-offline-v1';
const SHELL = ['./', 'index.html', 'offline.js', 'pack.js', 'fill.js', 'template.xlsx', 'manifest.json', 'icon.svg', 'config.json'];
const CDN = 'https://cdn.jsdelivr.net/npm/exceljs@4.4.0/dist/exceljs.min.js';

self.addEventListener('install', e => {
  e.waitUntil((async () => {
    const c = await caches.open(CACHE);
    await Promise.all(SHELL.concat(CDN).map(u => c.add(new Request(u, { cache: 'reload' })).catch(() => { })));
    self.skipWaiting();
  })());
});

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => k.startsWith('pcash-offline-') && k !== CACHE).map(k => caches.delete(k)));
    await self.clients.claim();
  })());
});

function timeout(ms) { return new Promise((_, rej) => setTimeout(() => rej(new Error('slow')), ms)); }

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  const mine = url.origin === self.location.origin && url.pathname.startsWith(new URL(self.registration.scope).pathname);
  if (!mine && req.url !== CDN) return;
  e.respondWith((async () => {
    const c = await caches.open(CACHE);
    const net = fetch(req).then(r => { if (r && r.ok) c.put(req.mode === 'navigate' ? './' : req, r.clone()); return r; });
    try {
      return await Promise.race([net, timeout(req.mode === 'navigate' ? 4000 : 6000)]);
    } catch (err) {
      net.catch(() => { });
      const hit = await c.match(req, { ignoreSearch: true }) || (req.mode === 'navigate' ? await c.match('./') || await c.match('index.html') : null);
      if (hit) return hit;
      return net; // nothing stored yet: wait for the network
    }
  })());
});
