// Офлайн-режим: Service Worker кэширует оболочку, все шрифты и нейросети (по файлу, с повторами, докачка при следующих запусках).
// Без сети приложение открывается, все шрифты и все модели грузятся из кэша, удаление, коллаж, .cube и сохранение работают.
// Плохая сеть (зависает, 503, 404 одного файла) не мешает открыть установленное приложение; обновления подхватываются.
// Сбои сети изображает тестовый сервер (tests/serve.js, /__fault).
const { chromium } = require('@playwright/test');
const { test, expect } = require('./helpers');
const { makeJpeg, fixture, openPhoto, saveAndGetSize } = require('./helpers');

// Ждать истинного значения асинхронной проверки в странице (page.waitForFunction промис не ждёт)
async function until(page, fn, arg, ms = 120_000, what = 'условие') {
  const t0 = Date.now();
  for (;;) {
    const v = await page.evaluate(fn, arg).catch(() => null);
    if (v) return v;
    if (Date.now() - t0 > ms) throw new Error('Не дождались: ' + what);
    await page.waitForTimeout(300);
  }
}
// Офлайн-кэш заполнен (ответ Service Worker: {total, missing, busy, failed, ver}); ver — метка выкладки
const installed =(page, ver) => until(page, async (ver) => { const s = await PX.offline.ask(false); return navigator.serviceWorker.controller && s && !s.missing && !s.busy && (!ver || s.ver.endsWith(ver)) ? s : null; }, ver, 120_000, 'офлайн-кэш заполнен');
const fault = async (request, q) => (await request.get('__fault?' + q)).json();
test.afterEach(async ({ request, context }) => { await context.setOffline(false); await fault(request, 'reset'); });

test('без сети: все шрифты, все нейросети, удаление, коллаж, .cube, сохранение', async ({ page, context }) => {
  test.setTimeout(300_000);
  await page.goto('index.html');
  await page.waitForFunction(() => window.PXApp);
  const s = await installed(page);
  // всё, что нужно, — действительно в кэше: каждый шрифт из fonts.json и каждая модель, которую грузит MediaPipe
  const have = await page.evaluate(async () => {
    const all = new Set(); for (const k of await caches.keys()) for (const r of await (await caches.open(k)).keys()) all.add(new URL(r.url).pathname);
    const sw = await (await fetch('sw.js')).text(), fj = JSON.parse(sw.match(/SHELL = (\[[^\]]+\])/)[1].replace(/'/g, '"')).find((u) => u.endsWith('fonts.json'));
    const dir = new URL(fj.replace(/fonts\.json$/, ''), location.href).pathname, fonts = (await (await fetch(fj)).json()).flatMap((f) => f.faces.map((x) => dir + x.file));
    const mp = ['vision_bundle.mjs', 'wasm/vision_wasm_internal.js', 'wasm/vision_wasm_internal.wasm', 'models/face_landmarker.task', 'models/selfie_segmenter.tflite', 'models/pose_landmarker_full.task'].map((f) => new URL('vendor/mediapipe/' + f, location.href).pathname);
    return { fonts: fonts.length, noFont: fonts.filter((f) => !all.has(f)), noModel: mp.filter((f) => !all.has(f)) };
  });
  expect(have.fonts).toBeGreaterThan(100);
  expect(have, JSON.stringify(s)).toEqual({ fonts: have.fonts, noFont: [], noModel: [] });
  await context.setOffline(true);
  await page.reload();
  await expect(page.locator('.logo')).toHaveText('Pixa');
  expect(await page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  // файл, которого нет в кэше, без сети не грузится — значит, всё остальное пришло из кэша
  expect(await page.evaluate(() => fetch('README.md?x=' + Date.now()).then((r) => (r.ok ? 'сеть есть' : 'нет сети'), () => 'нет сети'))).toBe('нет сети');
  await page.goto('index.html?from=offline'); // адрес с параметром тоже открывается из кэша
  await expect(page.locator('.logo')).toHaveText('Pixa');
  const file = fixture('photo-1600x1200.jpg', () => makeJpeg(1600, 1200));
  await openPhoto(page, file);
  const r = await page.evaluate(async () => {
    const A = PXApp, E = A.E, out = {};
    // все семейства шрифтов (каждое начертание)
    await PXText.init();
    const fams = PXText.FONTS.filter((f) => !f.sys && !f.user), bad = [];
    for (const f of fams) if (!(await PXText.load(f.id))) bad.push(f.id);
    out.fonts = { total: fams.length, bad };
    // все нейросети: лица, фигура, человек (сегментатор)
    const c = E.src.proxy;
    for (const [k, fn] of [['face', () => PX.beauty.detect(c)], ['pose', () => PX.beauty.detectPose(c)], ['person', () => PX.ai.personMask(c)]]) { try { await fn(); out[k] = 'ok'; } catch (e) { out[k] = String((e && e.message) || e); } }
    PX.vision.use('force'); await PX.ai.personMask(c); out.vision = PX.vision.where(); // в этом WebKit нет OffscreenCanvas: воркер отказался — посчитала страница
    // удаление объекта (воркер инпейнтинга), фильтр и текст с загруженным шрифтом
    const n = PXDoc.clone(E.doc);
    n.color.filter = { id: PXFilters.LIST[5].id, k: 1 };
    n.ops = [{ id: 'e1', type: 'erase', strokes: [{ pts: [[0.4, 0.4], [0.5, 0.45]], w: 0.04 }] }];
    n.layers.push(PXDoc.newLayer('text', { x: 0.5, y: 0.5, size: 0.08, rot: 0, scale: 1, text: 'Офлайн', color: '#fff', font: fams[3].id }));
    A.setDoc(n); A.renderNow(false); await A.pipe.idle();
    out.erase = !!E.doc.ops.length;
    // свой .cube — из файла, без сети
    let t = 'LUT_3D_SIZE 2\n'; for (let i = 0; i < 8; i++) t += `${i & 1} ${(i >> 1) & 1} ${(i >> 2) & 1}\n`;
    out.cube = !!(await A.importCube(new File([t], 'офлайн.cube'))).id;
    return out;
  });
  expect(r).toEqual({ fonts: { total: r.fonts.total, bad: [] }, face: 'ok', pose: 'ok', person: 'ok', vision: 'main', erase: true, cube: true });
  expect(r.fonts.total).toBeGreaterThan(40);
  expect(await saveAndGetSize(page)).toEqual([1600, 1200]); // воркер кодирования
  // коллаж из 3 фото — тоже без сети
  await page.locator('#sv-close').click();
  await page.evaluate(() => PXApp.closeEditor());
  const files = [1, 2, 3].map((i) => fixture(`c${i}.jpg`, () => makeJpeg(800 + i * 100, 600)));
  const chooser = page.waitForEvent('filechooser');
  await page.locator('#card-collage').click();
  await (await chooser).setFiles(files);
  await page.locator('#collage').waitFor({ state: 'visible' });
  await page.locator('#c-done').click();
  await page.waitForFunction(() => PXApp.E.src && PXApp.E.src.w > 1000, null, { timeout: 60_000 });
});

// На iPhone (iOS 17+) нейросети считает воркер. В WebKit для Windows нет OffscreenCanvas, поэтому этот путь проверяет другой браузер.
async function blink() { for (const o of [{}, { channel: 'msedge' }, { channel: 'chrome' }]) { try { return await chromium.launch(o); } catch (e) { /* такого браузера нет */ } } return null; }
test('без сети в фоне: воркер находит то же, что основной поток, и отдаёт память (Edge или Chromium)', async ({ baseURL }) => {
  const b = await blink(); test.skip(!b, 'нет ни Chromium, ни Edge, ни Chrome');
  try {
    const page = await (await b.newContext({ baseURL, viewport: { width: 393, height: 852 } })).newPage();
    await page.goto('index.html'); await page.waitForFunction(() => window.PXApp); await installed(page);
    await page.context().setOffline(true); await page.reload(); await page.waitForFunction(() => window.PXApp);
    const r = await page.evaluate(async () => {
      const c = PX.U.canvas(600, 800), x = c.getContext('2d'), V = PX.vision, out = {}, el = (f, ...a) => { x.fillStyle = f; x.beginPath(); x.ellipse(...a, 0, 0, 7); x.fill(); };
      x.fillStyle = '#9fb4c0'; x.fillRect(0, 0, 600, 800); el('#2d3f66', 300, 800, 230, 270); el('#d9a583', 300, 540, 55, 90); el('#3b2a20', 300, 330, 125, 165); el('#e3b18f', 300, 360, 100, 135);
      for (const [ex, ey] of [[260, 340], [340, 340]]) { el('#fff', ex, ey, 20, 10); el('#2a1b12', ex, ey, 8, 9); } el('#b5533f', 300, 430, 34, 11);
      const get = async (m) => { V.use(m); const a = await V.ask('person', c, 768); out[m] = V.where(); const f = await V.ask('face', c, 1280), p = await V.ask('pose', c, 1024); return [a.a, f, p]; };
      const A = await get('auto'), B = await get('main'); let d = 0, top = 0; for (let i = 0; i < B[0].length; i++) { d = Math.max(d, Math.abs(A[0][i] - B[0][i])); top = Math.max(top, A[0][i]); }
      out.same = d < 0.01 && A[1].length === B[1].length && A[2].length === B[2].length; out.found = top > 0.5;
      V.use('auto'); await V.ask('person', c, 768); out.loaded = V.loaded(); V.free(); out.freed = !V.loaded(); return out;
    });
    expect(r).toEqual({ auto: 'worker', main: 'main', same: true, found: true, loaded: true, freed: true });
  } finally { await b.close(); }
});

test('сбой при установке: «Дополнительно» показывает, сколько не скачано; следующий запуск докачивает', async ({ page, request, context }) => {
  test.setTimeout(240_000);
  // один шрифт и одна модель всё время отвечают 503 (повторы внутри установки тоже не помогают)
  const sw = await (await request.get('sw.js')).text(), fj = JSON.parse(sw.match(/SHELL = (\[[^\]]+\])/)[1].replace(/'/g, '"')).find((u) => u.endsWith('fonts.json'));
  const font = (await (await request.get(fj)).json())[0].faces[0].file;
  await fault(request, `code=503&match=${encodeURIComponent('/' + font)}`);
  await fault(request, 'code=503&match=pose_landmarker_full.task');
  await page.goto('index.html');
  await page.waitForFunction(() => window.PXApp);
  const s1 = await until(page, async () => { const s = await PX.offline.ask(false); return navigator.serviceWorker.controller && s && !s.busy && s; }, null, 120_000, 'установка');
  expect([s1.missing, s1.failed]).toEqual([2, 2]);
  await page.evaluate(async () => { const c = document.createElement('canvas'); c.width = 300; c.height = 200; await PXApp.openBlob(await new Promise((r) => c.toBlob(r, 'image/jpeg')), null, 'офлайн'); });
  await page.locator('#b-more').click();
  await expect(page.locator('#off-st')).toHaveText(/^Офлайн: (осталось скачать|докачиваю ещё) 2 файла/);
  await page.locator('#sheet [data-close]').click();
  // сеть починилась — при следующем запуске недостающее докачивается само
  await fault(request, 'reset');
  await page.reload();
  await page.waitForFunction(() => window.PXApp);
  await installed(page);
  await page.evaluate(async () => { const c = document.createElement('canvas'); c.width = 300; c.height = 200; await PXApp.openBlob(await new Promise((r) => c.toBlob(r, 'image/jpeg')), null, 'офлайн'); });
  await page.locator('#b-more').click();
  await expect(page.locator('#off-st')).toHaveText('Офлайн: всё скачано — Pixa работает без интернета');
  await context.setOffline(true);
  await page.reload();
  await page.waitForFunction(() => window.PXApp);
  expect(await page.evaluate(async () => { await PXText.init(); return [await PXText.load(PXText.FONTS[1].id), await PX.beauty.detectPose(document.createElement('canvas')).then(() => 'ok', (e) => String(e))]; })).toEqual([true, 'ok']);
});

test('плохая сеть: установленное приложение открывается за секунды; 503 и 404 — из кэша', async ({ page, request }) => {
  test.setTimeout(240_000);
  await page.goto('index.html');
  await page.waitForFunction(() => window.PXApp);
  await installed(page);
  // сеть «висит» (слабый сигнал, Wi-Fi с авторизацией): ждём её недолго, дальше — кэш
  await fault(request, 'hang=1');
  let t0 = Date.now();
  await page.reload({ waitUntil: 'commit', timeout: 60_000 });
  await page.waitForFunction(() => window.PXApp && document.querySelector('.logo'), null, { timeout: 60_000 });
  const hangMs = Date.now() - t0;
  test.info().annotations.push({ type: 'lie-fi', description: `${hangMs} мс` });
  expect(hangMs).toBeLessThan(10_000);
  await fault(request, 'reset');
  // хостинг отвечает 503 на всё
  await fault(request, 'code=503');
  await page.reload();
  await expect(page.locator('.logo')).toHaveText('Pixa');
  expect(await page.evaluate(() => !!window.PXApp)).toBe(true);
  await fault(request, 'reset');
  // один файл приложения отвечает 404 (например, во время выкладки)
  const errors = []; page.on('pageerror', (e) => errors.push(e.message));
  await fault(request, 'code=404&match=/core/render.js');
  await page.reload();
  await page.waitForFunction(() => window.PXApp && window.PXRender);
  expect(errors).toEqual([]);
});

test('сеть зависла уже после открытия: удаление и сохранение начинаются сразу, не дожидаясь её', async ({ page, request }) => {
  await page.goto('index.html'); await page.waitForFunction(() => window.PXApp); await installed(page);
  await page.reload(); await page.waitForFunction(() => window.PXApp); // страница открыта с сетью и установленным приложением
  await openPhoto(page, fixture('photo-1600x1200.jpg', () => makeJpeg(1600, 1200)));
  await fault(request, 'hang=1');
  const ms = await page.evaluate(async () => {
    const A = PXApp, n = PXDoc.clone(A.E.doc), t0 = performance.now();
    n.ops = [{ id: 'e1', type: 'erase', strokes: [{ pts: [[0.4, 0.4], [0.5, 0.45]], w: 0.04 }] }]; A.setDoc(n); A.renderNow(false); await A.pipe.idle();
    const t1 = performance.now(), r = await A.exportNow({ format: 'jpeg' }); return { erase: Math.round(t1 - t0), save: Math.round(performance.now() - t1), w: r.width };
  });
  test.info().annotations.push({ type: 'сеть висит', description: JSON.stringify(ms) }); console.log('сеть висит', JSON.stringify(ms));
  expect(ms.w).toBe(1600); expect(ms.erase).toBeLessThan(4000); expect(ms.save).toBeLessThan(4000);
});

test('обновление: новая версия сразу видна с сетью; шрифты и нейросети не перекачиваются; без смеси версий офлайн', async ({ page, request, context }) => {
  test.setTimeout(300_000);
  await page.goto('index.html');
  await page.waitForFunction(() => window.PXApp);
  const v0 = (await installed(page)).ver;
  const served0 = (await fault(request, 'deploy=t1')).served;
  // первый запуск с сетью после выкладки — уже новая версия; SW новой версии ставится в фоне
  await page.reload();
  await page.waitForFunction(() => window.PXApp);
  expect(await page.evaluate(() => window.__DEPLOY)).toBe('t1');
  expect((await installed(page, '-t1')).ver).toBe(v0 + '-t1');
  const served1 = (await fault(request, '')).served;
  expect(served1).toEqual(served0); // ни одного шрифта и ни одной модели заново
  expect(await page.evaluate(() => caches.keys())).not.toContain(v0); // старая оболочка удалена
  await context.setOffline(true);
  await page.reload();
  await page.waitForFunction(() => window.PXApp);
  expect(await page.evaluate(() => window.__DEPLOY)).toBe('t1');
  await context.setOffline(false);
  // выкладка t2, но один файл оболочки не скачивается: офлайн остаётся вся прежняя версия t1
  await fault(request, 'deploy=t2&code=503&match=/core/heal.js');
  await page.reload();
  await page.waitForFunction(() => window.PXApp);
  expect(await page.evaluate(() => window.__DEPLOY)).toBe('t2');
  await until(page, async () => { const s = await PX.offline.ask(false); return s && s.ver.endsWith('-t2') && !s.busy && s.missing === 1; }, null, 120_000, 't2 без одного файла');
  await context.setOffline(true);
  await page.reload();
  await page.waitForFunction(() => window.PXApp);
  expect(await page.evaluate(() => window.__DEPLOY)).toBe('t1');
  await context.setOffline(false);
  // сеть починилась — следующий запуск докачивает t2, и офлайн переходит на неё
  await fault(request, 'reset');
  await fault(request, 'deploy=t2');
  await page.reload();
  await page.waitForFunction(() => window.PXApp);
  await installed(page, '-t2');
  await context.setOffline(true);
  await page.reload();
  await page.waitForFunction(() => window.PXApp);
  expect(await page.evaluate(() => window.__DEPLOY)).toBe('t2');
});

test('кэш: чужие кэши того же сайта не удаляются; ?параметры и тесты не размножают записи', async ({ page }) => {
  test.setTimeout(180_000);
  await page.goto('index.html?nosw');
  await page.evaluate(async () => { await caches.open('other-app-v1'); await caches.open('pixa-v1'); }); // чужое приложение на том же github.io и своя старая версия
  await page.goto('index.html');
  await page.waitForFunction(() => window.PXApp);
  await installed(page);
  await page.evaluate(async () => { for (let i = 0; i < 3; i++) await fetch('index.html?v=' + i); await fetch('tests/landmarks.json'); await fetch('app.js?' + Date.now()); });
  await page.goto('index.html?test&only=' + encodeURIComponent('Тесты работают в своей базе'));
  await page.waitForFunction(() => window.__TEST__, null, { timeout: 60_000 });
  const keys = await page.evaluate(async () => { const o = { names: await caches.keys(), urls: [] }; for (const k of o.names) for (const r of await (await caches.open(k)).keys()) o.urls.push(r.url); return o; });
  expect(keys.names).toContain('other-app-v1');
  expect(keys.names).not.toContain('pixa-v1');
  expect(keys.urls.filter((u) => u.includes('?') || /\/tests(\.js|\/)/.test(u))).toEqual([]);
});
