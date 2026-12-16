const VER = 'pixa-v13';
const SHELL = ['./', 'index.html', 'style.css', 'util.js', 'gl.js', 'beauty.js', 'effects.js', 'ai.js', 'collage.js', 'app.js', 'content/filters.js', 'content/templates.js', 'core/geom.js', 'core/exif.js', 'core/doc.js', 'core/db.js', 'core/source.js', 'core/render.js', 'core/heal.js', 'core/layers.js', 'core/text.js', 'core/retouch.js', 'core/brushes.js', 'content/textstyles.js', 'fonts/fonts.json', 'core/inpaint.worker.js', 'core/png-stream.js', 'core/encode.worker.js', 'vendor/jpeg-stream/jpeg-stream.js', 'manifest.webmanifest', 'icon-180.png', 'icon-192.png', 'icon-512.png'];
// нейросети MediaPipe (~23 МБ) — в репозитории; кэшируются при установке, вариант без SIMD — по требованию
const MPC = 'pixa-mp-0.10.14'; // отдельный кэш: не перекачивается при каждом обновлении приложения
const MP = ['vendor/mediapipe/vision_bundle.mjs', 'vendor/mediapipe/wasm/vision_wasm_internal.js', 'vendor/mediapipe/wasm/vision_wasm_internal.wasm', 'vendor/mediapipe/models/face_landmarker.task', 'vendor/mediapipe/models/selfie_segmenter.tflite', 'vendor/mediapipe/models/pose_landmarker_full.task'];

self.addEventListener('install', (e) => {
  // оболочка + все шрифты (для работы без сети)
  e.waitUntil(caches.open(VER).then(async (c) => {
    await c.addAll(SHELL);
    try { const list = await (await fetch('fonts/fonts.json')).json(); await c.addAll([...new Set(list.flatMap((f) => f.faces.map((x) => 'fonts/' + x.file)))]); } catch (err) { /* шрифты докэшируются при первом использовании */ }
    try { const m = await caches.open(MPC), have = await Promise.all(MP.map((u) => m.match(u))); await m.addAll(MP.filter((u, i) => !have[i])); } catch (err) { /* модели докэшируются при первом использовании */ }
  }).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== VER && k !== MPC).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;
  // большие неизменные файлы (нейросети, шрифты): кэш-первым; остальное: сеть-первой с откатом на кэш
  const mp = url.pathname.includes('/vendor/mediapipe/');
  if (mp || url.pathname.includes('/fonts/')) {
    e.respondWith(caches.match(req).then((hit) => hit || fetch(req).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(mp ? MPC : VER).then((c) => c.put(req, copy)); }
      return res;
    })));
  } else {
    // без сети: точное совпадение, затем без ?параметров; для страницы — index.html
    e.respondWith(fetch(req).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(VER).then((c) => c.put(req, copy)); }
      return res;
    }).catch(async () => (await caches.match(req)) || (await caches.match(req, { ignoreSearch: true })) || (req.mode === 'navigate' ? caches.match('index.html') : Response.error())));
  }
});
