// Ligero Building Skills service worker
// App shell: network-first with cache fallback. Videos: served from the 'ls-videos' cache (with Range support,
// which iOS Safari needs for <video>) when the user has saved them offline; otherwise straight from the network.
const CACHE_NAME = 'ls-shell-v8';
const VCACHE = 'ls-videos';
const SHELL = ['./', './index.html', './manifest.json', './icons/icon-180x180.png', './icons/icon-192x192.png', './share-qr.png',
  './thumbs/molex-crimping.jpg', './thumbs/ring-spade-quick-connect.jpg', './thumbs/surface-mount-soldering.jpg',
  './thumbs/through-hole-soldering.jpg', './thumbs/desoldering-rework.jpg', './thumbs/cleaning-optics.jpg', './thumbs/cable-continuity-testing.jpg'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE_NAME).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys =>
    Promise.all(keys.filter(k => k !== CACHE_NAME && k !== VCACHE).map(k => caches.delete(k)))
  ).then(() => self.clients.claim()));
});

async function fromVideoCache(req) {
  const c = await caches.open(VCACHE);
  const hit = await c.match(new URL(req.url).pathname, { ignoreSearch: true });
  if (!hit) return null;
  const blob = await hit.blob();
  const size = blob.size;
  const range = req.headers.get('range');
  if (!range) {
    return new Response(blob, { status: 200, headers: { 'Content-Type': 'video/mp4', 'Content-Length': String(size), 'Accept-Ranges': 'bytes' } });
  }
  const m = /bytes=(\d*)-(\d*)/.exec(range) || [];
  let start, end;
  if (m[1] === '' && m[2]) { start = size - Number(m[2]); end = size - 1; }
  else { start = Number(m[1] || 0); end = m[2] ? Number(m[2]) : size - 1; }
  end = Math.min(end, size - 1);
  if (start >= size || start > end) {
    return new Response(null, { status: 416, headers: { 'Content-Range': 'bytes */' + size } });
  }
  const part = blob.slice(start, end + 1);
  return new Response(part, { status: 206, headers: {
    'Content-Type': 'video/mp4', 'Content-Length': String(part.size),
    'Content-Range': 'bytes ' + start + '-' + end + '/' + size, 'Accept-Ranges': 'bytes' } });
}

self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  if (u.pathname.endsWith('.mp4')) {
    e.respondWith(fromVideoCache(e.request).then(r => r || fetch(e.request)));
    return;
  }
  const key = e.request.mode === 'navigate' ? './index.html' : e.request;
  e.respondWith(fetch(e.request.url, { cache: 'no-cache' }).then(r => {
    if (r.ok) { const c = r.clone(); caches.open(CACHE_NAME).then(ca => ca.put(key, c)); }
    return r;
  }).catch(() => caches.match(key, { ignoreSearch: true }).then(r => r || caches.match('./index.html'))));
});

self.addEventListener('message', e => { if (e.data === 'skipWaiting') self.skipWaiting(); });
