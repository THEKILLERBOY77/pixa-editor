const VER = 'pixa-v16'; // вместе с PX.VER в util.js
const SHELL = ['./', 'index.html', 'style.css', 'util.js', 'gl.js', 'beauty.js', 'effects.js', 'ai.js', 'collage.js', 'app.js', 'content/filters.js', 'content/templates.js', 'core/geom.js', 'core/exif.js', 'core/doc.js', 'core/db.js', 'core/source.js', 'core/fxgl.js', 'core/render.js', 'core/heal.js', 'core/layers.js', 'core/text.js', 'core/retouch.js', 'core/brushes.js', 'content/textstyles.js', 'vendor/fonts/fonts.json', 'core/vision.js', 'core/vision.worker.js', 'core/inpaint.worker.js', 'core/png-stream.js', 'core/encode.worker.js', 'vendor/jpeg-stream/jpeg-stream.js', 'manifest.webmanifest', 'icon-180.png', 'icon-192.png', 'icon-512.png'];
// нейросети MediaPipe (~23 МБ) — в репозитории; кэшируются при установке, вариант без SIMD — по требованию
const MPC = 'pixa-mp-0.10.14'; // отдельный кэш: не перекачивается при каждом обновлении приложения
const MP = ['vendor/mediapipe/vision_bundle.mjs', 'vendor/mediapipe/wasm/vision_wasm_internal.js', 'vendor/mediapipe/wasm/vision_wasm_internal.wasm', 'vendor/mediapipe/models/face_landmarker.task', 'vendor/mediapipe/models/selfie_segmenter.tflite', 'vendor/mediapipe/models/pose_landmarker_full.task'];
// шрифты — тоже свой кэш (поменялись сами файлы шрифтов — смените имя); папка шрифтов — та, где fonts.json из списка оболочки
const FC = 'pixa-fonts-1', FJ = SHELL.find((u) => u.endsWith('fonts.json')), FD = FJ.replace(/fonts\.json$/, '');
const NET_MS = 3000, NET_MORE_MS = 6000; // сколько ждём сеть: при запуске / для файлов страницы, пришедшей из сети
// какой wasm возьмёт MediaPipe: та же проверка SIMD, что в vision_bundle.mjs (без SIMD — файлы *_nosimd_*)
const SIMD = new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11]);
const abs = (u) => new URL(u, location).href.split(/[?#]/)[0]; // ключ кэша — адрес без ?параметров
const SHELL_KEYS = new Set(SHELL.map(abs));
let simd = null, filling = null, failed = 0;

/* ===== что нужно для работы без интернета и что из этого уже в кэше ===== */
async function lists() {
  if (simd === null) { try { await WebAssembly.instantiate(SIMD); simd = true; } catch (e) { simd = typeof WebAssembly === 'undefined' ? 'both' : false; } }
  const wasm = MP.filter((u) => u.includes('/wasm/')), nosimd = wasm.map((u) => u.replace('wasm_internal', 'wasm_nosimd_internal'));
  const mp = simd === true ? MP : simd === false ? MP.filter((u) => !wasm.includes(u)).concat(nosimd) : MP.concat(nosimd);
  let fonts = [];
  try { const r = (await (await caches.open(VER)).match(FJ)) || (await fetch(FJ, { cache: 'no-cache' })); fonts = [...new Set((await r.json()).flatMap((f) => f.faces.map((x) => FD + x.file)))]; } catch (e) { /* без fonts.json не хватает самой оболочки — это видно в missing */ }
  return [[VER, SHELL], [FC, fonts], [MPC, mp]];
}
async function missing(ls) {
  const out = [];
  for (const [name, list] of ls) { const have = new Set((await (await caches.open(name)).keys()).map((r) => abs(r.url))); for (const u of list) if (!have.has(abs(u))) out.push([name, u]); }
  return out;
}
// один файл: до 3 попыток с паузой; в кэш — только полный ответ 200
async function get(name, u) {
  for (let k = 0; k < 3; k++) {
    if (k) await new Promise((r) => setTimeout(r, 1000 * k));
    try { const r = await fetch(u, { cache: 'no-cache' }); if (r.ok && !r.redirected) { await (await caches.open(name)).put(abs(u), r); return true; } } catch (e) { /* следующая попытка */ }
  }
  return false;
}
// Докачать всё, чего нет (по 4 файла сразу). Что не вышло — докачается при следующем запуске (страница присылает «pixa-offline»).
// Первые 4 файла не скачались, а других удачных нет — сети нет: не перебираем остальные впустую.
function fill() {
  return filling || (filling = (async () => {
    const ls = await lists(), todo = await missing(ls);
    let i = 0, bad = 0, good = 0;
    const run = async () => { while (i < todo.length && (good || bad < 4)) { const [name, u] = todo[i++]; if (await get(name, u)) good++; else bad++; } };
    await Promise.all([run(), run(), run(), run()]);
    failed = bad;
    await tidy(ls);
  })().catch(() => {}).then(() => { filling = null; }));
}
// Уборка, когда оболочка этой версии скачана вся: удалить свои старые кэши (до этого офлайн открывается прежняя версия
// целиком, без смеси) и лишнее в кэшах шрифтов и нейросетей (старые пути, неиспользуемый wasm). Чужие кэши (не pixa-) не трогаем.
async function tidy(ls) {
  if (self.registration.installing || self.registration.waiting || (await missing(ls.slice(0, 1))).length) return; // есть версия новее или своя не готова
  for (const k of await caches.keys()) if (k.startsWith('pixa-') && ![VER, FC, MPC].includes(k)) await caches.delete(k);
  for (const [name, list] of ls.slice(1)) { if (!list.length) continue; const c = await caches.open(name), want = new Set(list.map(abs)); for (const r of await c.keys()) if (!want.has(abs(r.url))) await c.delete(r); }
}
async function status() {
  const ls = await lists(), m = await missing(ls);
  return { total: ls.reduce((n, [, l]) => n + l.length, 0), missing: m.length, busy: !!filling, failed, ver: VER };
}

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    // Всё — по одному файлу с повторами. Сбой сети не срывает установку (WebKit не повторяет установку того же sw.js):
    // недостающее докачается при следующих запусках, а пока оболочка этой версии не вся, офлайн работает прежняя.
    await Promise.all(SHELL.map((u) => get(VER, u)));
    await fill();
    await self.skipWaiting();
  })());
});
self.addEventListener('activate', (e) => {
  e.waitUntil(lists().then(tidy).catch(() => {}).then(() => self.clients.claim()));
});
// Страница спрашивает, всё ли скачано для офлайна ({type:'pixa-offline', fill}); ответ — в переданный порт
self.addEventListener('message', (e) => {
  const d = e.data || {};
  if (d.type !== 'pixa-offline') return;
  const p = Promise.all([d.fill ? fill() : null, status().then((s) => e.ports && e.ports[0] && e.ports[0].postMessage(s), () => {})]);
  if (e.waitUntil) e.waitUntil(p);
});

const modes = new Map(); // страница (клиент) → откуда она открылась: 'net' или 'cache'
let lastNav = { m: '', t: 0 };
// Ответ сети за ms; null — не успела или ошибка соединения
const race = (p, ms) => new Promise((r) => { const t = setTimeout(() => r(null), ms); p.then((x) => { clearTimeout(t); r(x); }, () => { clearTimeout(t); r(null); }); });
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url), p = url.pathname, key = abs(req.url);
  if (url.origin !== location.origin || /\/tests(\.js$|\/)/.test(p)) return; // встроенные тесты (tests.js?время) не кэшируются
  // большие неизменные файлы (нейросети, шрифты): из кэша, иначе из сети с сохранением
  const mp = p.includes('/vendor/mediapipe/');
  if (mp || /\/fonts\/[^/]+\.(woff2?|ttf|otf)$/.test(p)) {
    const got = caches.match(key).then((hit) => hit ? [hit] : fetch(req).then((res) => {
      if (!res.ok || res.redirected) return [res];
      const copy = res.clone();
      return [res, caches.open(mp ? MPC : FC).then((c) => c.put(key, copy))];
    }));
    e.respondWith(got.then(([res]) => res));
    e.waitUntil(got.then(([, save]) => save).catch(() => {}));
    return;
  }
  // Страница той же версии, что кэш, просит файл с ?v=версия (воркеры и их скрипты) — сразу из кэша: сеть может «висеть»
  if (url.searchParams.get('v') === VER && SHELL_KEYS.has(key)) { e.respondWith(caches.open(VER).then((c) => c.match(key)).then((hit) => hit || fetch(req))); return; }
  // Оболочка: сеть-первой, но ждём её недолго; нет сети, долго или ошибка сервера (404/503) — из кэша.
  // Источник выбирается по странице: открылась из кэша — и все её файлы из кэша (одна версия, без ожидания сети).
  const nav = req.mode === 'navigate', id = nav ? e.resultingClientId : e.clientId;
  const mode = nav ? '' : modes.get(id) || (Date.now() - lastNav.t < 30000 ? lastNav.m : '');
  const cached = () => caches.match(key).then((r) => r || (nav ? caches.match(abs('index.html')) : undefined));
  const mark = (m) => {
    if (nav) { lastNav = { m, t: Date.now() }; if (id) { modes.set(id, m); if (modes.size > 50) modes.delete(modes.keys().next().value); } return; }
    if (m !== 'cache') return; // файл страницы не дождался сети — остальные её файлы тоже из кэша
    if (id && modes.has(id)) modes.set(id, m); else if (Date.now() - lastNav.t < 30000) lastNav.m = m;
  };
  if (mode === 'cache') { e.respondWith(cached().then((hit) => hit || fetch(req))); return; }
  let copy = null;
  const net = fetch(req).then((res) => { if (res.ok && !res.redirected && !SHELL_KEYS.has(key)) copy = res.clone(); return res; });
  // файлы оболочки в кэше не перезаписываются: там ровно та версия, что скачалась при установке (без смеси версий);
  // файл не из списка оболочки кладётся в кэш при первом получении
  e.waitUntil(net.then(() => copy && caches.open(VER).then(async (c) => { if (!(await c.match(key))) await c.put(key, copy); }), () => {}));
  e.respondWith(race(net, nav || !mode ? NET_MS : NET_MORE_MS).then(async (res) => {
    if (res && (res.ok || res.type === 'opaqueredirect')) { mark('net'); return res; }
    const hit = await cached();
    if (hit) { mark('cache'); return hit; }
    return res || net.catch(() => Response.error());
  }));
});
