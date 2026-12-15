const VER = 'pixa-v10';
const SHELL = ['./', 'index.html', 'style.css', 'util.js', 'gl.js', 'beauty.js', 'effects.js', 'ai.js', 'collage.js', 'app.js', 'content/filters.js', 'content/templates.js', 'core/geom.js', 'core/exif.js', 'core/doc.js', 'core/db.js', 'core/source.js', 'core/render.js', 'core/heal.js', 'core/layers.js', 'core/text.js', 'core/brushes.js', 'content/textstyles.js', 'fonts/fonts.json', 'core/inpaint.worker.js', 'core/png-stream.js', 'core/encode.worker.js', 'vendor/jpeg-stream/jpeg-stream.js', 'manifest.webmanifest', 'icon-180.png', 'icon-192.png', 'icon-512.png'];
const EXT = ['cdn.jsdelivr.net', 'storage.googleapis.com'];

self.addEventListener('install', (e) => {
  // оболочка + все шрифты (для работы без сети)
  e.waitUntil(caches.open(VER).then(async (c) => {
    await c.addAll(SHELL);
    try { const list = await (await fetch('fonts/fonts.json')).json(); await c.addAll([...new Set(list.flatMap((f) => f.faces.map((x) => 'fonts/' + x.file)))]); } catch (err) { /* шрифты докэшируются при первом использовании */ }
  }).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== VER).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  const ext = EXT.includes(url.hostname);
  if (url.origin !== location.origin && !ext) return;
  // модели и библиотеки: кэш-первым; свои файлы: сеть-первой с откатом на кэш
  if (ext) {
    e.respondWith(caches.match(req).then((hit) => hit || fetch(req).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(VER).then((c) => c.put(req, copy)); }
      return res;
    })));
  } else {
    e.respondWith(fetch(req).then((res) => {
      const copy = res.clone(); caches.open(VER).then((c) => c.put(req, copy)); return res;
    }).catch(() => caches.match(req)));
  }
});
