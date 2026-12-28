// Сценарии пользователя в редакторе (WebKit, iPhone 15 Pro, с эмуляцией лимитов canvas Safari iOS).
const { test, expect } = require('./helpers');
const { makeJpeg, withOrientation, fixture, watchErrors, openPhoto, saveAndGetSize, IOS_LIMITS, tool, expectLikePreview } = require('./helpers');

test.beforeEach(async ({ page }) => { await page.addInitScript(IOS_LIMITS); });
const go = (page) => page.goto('index.html?nosw');

// «Поделиться» iPhone: отвечает по списку plan ('' — сохранено, 'hang' — молчит, иначе имя ошибки) и помнит, что отдали и было ли касание
const SHARE = () => {
  const S = window.__share = { plan: [], got: [] };
  navigator.canShare = () => true;
  navigator.share = (o) => { S.got.push({ name: o.files[0].name, size: o.files[0].size, n: o.files.length, tap: !navigator.userActivation || navigator.userActivation.isActive }); const m = S.plan.shift(); return m === 'hang' ? new Promise(() => {}) : m ? Promise.reject(Object.assign(new Error(m), { name: m })) : Promise.resolve(); };
};

test('открыть фото, фильтр, настройка, сохранить через «Поделиться»: отмена, зависшее окно, успех', async ({ page }) => {
  await page.addInitScript(SHARE);
  let downloads = 0; page.on('download', () => downloads++);
  const errors = watchErrors(page);
  const file = fixture('photo-1600x1200.jpg', () => makeJpeg(1600, 1200));
  await go(page); await openPhoto(page, file);
  await tool(page, 'filters');
  await page.locator('[data-act="fcat"][data-v="cinema"]').click();
  await page.locator('[data-act="filter"][data-v="film"]').click();
  await tool(page, 'adjust');
  await page.locator('[data-act="autoenh"]').click();
  expect(await saveAndGetSize(page)).toEqual([1600, 1200]);
  const state = page.locator('#sv-state'), btn = page.locator('#sv-share');
  await expect(state).toContainText('ещё не сохранён');
  // картинка на листе — сам файл: долгое касание сохранит его целиком
  expect(await page.locator('#sheet img').evaluate(async (i) => { await i.decode(); return [i.naturalWidth, i.naturalHeight, (await (await fetch(i.src)).blob()).size === PXApp.E.lastExport.blob.size]; })).toEqual([1600, 1200, true]);
  await page.touchscreen.tap(196, 20); await expect(btn).toBeVisible(); // касание мимо листа не выбрасывает файл
  await page.evaluate(() => { __share.plan = ['AbortError', 'hang', 'InvalidStateError', '']; });
  await btn.tap(); await expect(state).toContainText('Не сохранено');
  await btn.tap(); await expect(btn).toBeDisabled(); await expect(btn).toBeEnabled({ timeout: 6000 }); // окно молчит — кнопка оживает
  await btn.tap(); await expect(state).toContainText('не отвечает');
  await btn.tap(); await expect(state).toContainText('Недавно сохранённые');
  const got = await page.evaluate(() => __share.got);
  expect(got.length).toBe(4); expect(got.every((g) => g.n === 1 && g.tap && g.size === got[0].size && /^pixa-\d+\.jpg$/.test(g.name))).toBe(true);
  await page.locator('#sv-close').tap(); await expect(page.locator('#sheet')).toBeHidden();
  expect(downloads).toBe(0); // iPhone: сами не скачиваем
  expect(errors).toEqual([]);
});

test('компьютер: «Скачать файл» скачивает настоящий файл, окно «Поделиться» не открывается', async ({ browser, baseURL }) => {
  const ctx = await browser.newContext({ baseURL, viewport: { width: 1280, height: 800 }, hasTouch: true, userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/140.0 Safari/537.36' }), page = await ctx.newPage();
  await page.addInitScript(SHARE); await page.addInitScript(() => Object.defineProperty(navigator, 'platform', { value: 'Win32' }));
  await go(page); await openPhoto(page, fixture('photo-1600x1200.jpg', () => makeJpeg(1600, 1200)));
  expect(await saveAndGetSize(page)).toEqual([1600, 1200]);
  const dl = page.waitForEvent('download'); await page.locator('#sv-share').click();
  const d = await dl; expect(d.suggestedFilename()).toMatch(/^pixa-\d+\.jpg$/);
  expect(require('fs').statSync(await d.path()).size).toBe(await page.evaluate(() => PXApp.E.lastExport.blob.size));
  await expect(page.locator('#sv-state')).toContainText('Загрузки'); expect(await page.evaluate(() => __share.got.length)).toBe(0);
  await ctx.close();
});

test('EXIF-ориентация 6 (портрет с iPhone) — кадр повёрнут, экспорт тоже', async ({ page }) => {
  const file = fixture('exif6-1600x1200.jpg', () => withOrientation(makeJpeg(1600, 1200), 6));
  await go(page); await openPhoto(page, file);
  expect(await page.evaluate(() => [PXApp.E.src.w, PXApp.E.src.h])).toEqual([1200, 1600]);
  expect(await saveAndGetSize(page)).toEqual([1200, 1600]);
});

test('все инструменты открываются из сетки на тач-устройстве, ✓ и ✕ возвращают к сетке', async ({ page }) => {
  const errors = watchErrors(page);
  const file = fixture('photo-1600x1200.jpg', () => makeJpeg(1600, 1200));
  await go(page); await openPhoto(page, file);
  await expect(page.locator('#panel .tl[data-tab]')).toHaveCount(16);
  // подсказка про сетку: видна при первом показе, не закрывает кнопки на фото и исчезает, когда инструмент открыт
  const hint = page.locator('#toast', { hasText: 'Выберите инструмент' });
  await expect(hint).toBeVisible();
  const clear = await page.evaluate(() => { const t = document.querySelector('#toast').getBoundingClientRect(); return ['#b-layers', '#b-cmp'].every((s) => document.querySelector(s).getBoundingClientRect().top >= t.bottom); });
  expect(clear, 'подсказка не закрывает «Слои» и «глаз»').toBe(true);
  for (const t of ['templates', 'filters', 'adjust', 'crop', 'effects', 'text', 'draw', 'erase', 'reshape', 'cutout', 'bg', 'overlay', 'shapes', 'frame', 'back']) {
    await page.locator(`#panel .tl[data-tab="${t}"]`).tap();
    await expect(hint).toBeHidden();
    await expect(page.locator('#tbar')).toBeVisible();
    await expect(page.locator('#panel .tl')).toHaveCount(0);
    await page.locator(t.length % 2 ? '#t-ok' : '#t-no').tap();
    await expect(page.locator('#panel .tl[data-tab]')).toHaveCount(16);
  }
  // все плитки видны целиком без прокрутки, кнопки на фото не перекрывают панель
  const fit = await page.evaluate(() => { const p = document.querySelector('#panel').getBoundingClientRect(); return [...document.querySelectorAll('#panel .tl')].every((b) => { const r = b.getBoundingClientRect(); return r.top >= p.top && r.bottom <= p.bottom + 0.5 && r.height >= 44; }); });
  expect(fit).toBe(true);
  expect(errors).toEqual([]);
});

test('проект сохраняется и полностью восстанавливается после перезапуска', async ({ page }) => {
  const file = fixture('photo-1600x1200.jpg', () => makeJpeg(1600, 1200));
  await go(page); await openPhoto(page, file);
  await tool(page, 'filters');
  await page.locator('[data-act="fcat"][data-v="dark"]').click();
  await page.locator('[data-act="filter"][data-v="noir"]').click();
  await tool(page, 'text');
  await page.locator('[data-act="add-text"]').click();
  await page.evaluate(() => PXApp.saveProject());
  await page.reload();
  await page.locator('.proj').first().waitFor();
  await page.locator('.proj').first().click();
  await page.waitForFunction(() => PXApp.E.src && PXApp.E.doc.color.filter.id === 'noir');
  expect(await page.evaluate(() => PXApp.E.doc.layers.length)).toBe(1);
  await page.locator('#b-undo').click();
  expect(await page.evaluate(() => PXApp.E.doc.layers.length)).toBe(0);
});

test('коллаж из 3 фото открывается в редакторе', async ({ page }) => {
  const files = [1, 2, 3].map((i) => fixture(`c${i}.jpg`, () => makeJpeg(800 + i * 100, 600)));
  await go(page);
  const chooser = page.waitForEvent('filechooser');
  await page.locator('#card-collage').click();
  await (await chooser).setFiles(files);
  await page.locator('#collage').waitFor({ state: 'visible' });
  await page.locator('[data-ctab="canvas"]').click();
  await page.locator('[data-size="3072"]').click();
  await page.locator('#c-done').click();
  await page.waitForFunction(() => PXApp.E.src && PXApp.E.src.w === 3072, null, { timeout: 60_000 });
});

test('пакетная обработка: 2 фото по 48 Мп и одно 12 Мп сохраняются по очереди в полном разрешении', async ({ page }) => {
  test.setTimeout(420_000);
  const big = fixture('photo-8064x6048.jpg', () => makeJpeg(8064, 6048, 90)), mid = fixture('photo-4032x3024.jpg', () => makeJpeg(4032, 3024, 90));
  await go(page);
  const chooser = page.waitForEvent('filechooser');
  await page.locator('#card-batch').click();
  await (await chooser).setFiles([big, mid, big]);
  await page.waitForFunction(() => PXApp.E.batch && PXApp.E.src && document.querySelector('#busy').hidden, null, { timeout: 120_000 });
  await expect(page.locator('#batch .bt')).toHaveCount(3);
  await tool(page, 'filters');
  await page.locator('[data-act="fcat"][data-v="cinema"]').click();
  await page.locator('[data-act="filter"][data-v="film"]').click();
  const t0 = Date.now();
  const sizes = await page.evaluate(async () => {
    const out = [], prog = [];
    await PXApp.batchExportAll(async (files) => { for (const f of files) { const b = await createImageBitmap(f); out.push([b.width, b.height]); b.close(); } }, (p) => prog.push(p));
    return { out, mono: prog.every((p, i) => !i || p >= prog[i - 1] - 1e-9), last: prog[prog.length - 1] };
  });
  expect(sizes.out).toEqual([[8064, 6048], [4032, 3024], [8064, 6048]]);
  expect(sizes.mono).toBe(true);
  test.info().annotations.push({ type: 'batch-48mp', description: `${((Date.now() - t0) / 1000).toFixed(1)} с` });
  expect(await page.evaluate(() => window.__iosLimitHits)).toBe(0);
});

// ===== Экспорт в оригинальном разрешении (тайлы, потоковый энкодер), при лимитах iOS =====
test('экспорт 12 Мп (4032×3024) в оригинальном разрешении', async ({ page }) => {
  test.setTimeout(240_000);
  const file = fixture('photo-4032x3024.jpg', () => makeJpeg(4032, 3024, 90));
  await go(page); await openPhoto(page, file);
  await tool(page, 'filters');
  await page.locator('[data-act="filter"][data-v="vivid"]').click();
  expect(await saveAndGetSize(page)).toEqual([4032, 3024]);
  await expectLikePreview(page, 4, 5); // содержимое файла = превью (по блокам), фильтр в файле есть
  expect(await page.evaluate(() => window.__iosLimitHits)).toBe(0);
});

test('экспорт 48 Мп (8064×6048) в оригинальном разрешении', async ({ page }) => {
  test.setTimeout(300_000);
  const file = fixture('photo-8064x6048.jpg', () => makeJpeg(8064, 6048, 90));
  await go(page); await openPhoto(page, file);
  await tool(page, 'filters');
  await page.locator('[data-act="fcat"][data-v="cinema"]').click();
  await page.locator('[data-act="filter"][data-v="film"]').click();
  await tool(page, 'effects');
  // свечение (общая уменьшенная копия), зеркало (пиксели из другой части кадра) и снег (частицы) — на 48 Мп
  await page.locator('[data-act="effcat"][data-v="light"]').click();
  await page.locator('[data-act="eff"][data-v="glow"]').click();
  await page.locator('[data-act="effnew"]').click();
  await page.locator('[data-act="effcat"][data-v="mirror"]').click();
  await page.locator('[data-act="eff"][data-v="mirrorL"]').click();
  await page.locator('[data-act="effnew"]').click();
  await page.locator('[data-act="effcat"][data-v="winter"]').click();
  await page.locator('[data-act="eff"][data-v="snow"]').click();
  await page.locator('#t-ok').tap();
  const t0 = Date.now();
  expect(await saveAndGetSize(page)).toEqual([8064, 6048]);
  test.info().annotations.push({ type: 'export-48mp', description: `${((Date.now() - t0) / 1000).toFixed(1)} с` });
  // крупнее 25 Мп на листе — уменьшенная копия, которую нельзя принять за файл
  expect(await page.locator('#sheet img').evaluate((i) => [i.naturalWidth <= 900, getComputedStyle(i).pointerEvents])).toEqual([true, 'none']);
  await expectLikePreview(page, 4, 10);
  // результат действительно декодируется и имеет полный размер
  const dims = await page.evaluate(async () => {
    const r = PXApp.E.lastExport, head = new Uint8Array(await r.blob.slice(0, 4096).arrayBuffer());
    return [PXExif.jpegSize(head.buffer), r.blob.size];
  });
  expect(dims[0]).toEqual({ w: 8064, h: 6048 });
  expect(dims[1]).toBeGreaterThan(3_000_000);
  expect(await page.evaluate(() => window.__iosLimitHits)).toBe(0);
});

test('экспорт 48 Мп с удалением, штампом, заплаткой и пластикой', async ({ page }) => {
  test.setTimeout(300_000);
  const file = fixture('photo-8064x6048.jpg', () => makeJpeg(8064, 6048, 90));
  await go(page); await openPhoto(page, file);
  await page.evaluate(async () => {
    const n = PXDoc.clone(PXApp.E.doc);
    n.ops = [
      { id: 'e1', type: 'erase', strokes: [{ pts: [[0.3, 0.3], [0.36, 0.34]], w: 0.03 }] },
      { id: 'c1', type: 'clone', mode: 'stamp', soft: 0.5, strokes: [{ pts: [[0.6, 0.6], [0.65, 0.62]], w: 0.02, d: [-0.1, 0] }] },
      { id: 'p1', type: 'clone', mode: 'patch', poly: [[0.7, 0.2], [0.8, 0.2], [0.8, 0.3], [0.7, 0.3]], d: [0, 0.3] },
      { id: 'l1', type: 'liquify', strokes: [{ tool: 'warp', pts: [[0.5, 0.5], [0.55, 0.5], [0.6, 0.52]], r: 0.05, k: 0.8 }, { tool: 'bloat', pts: [[0.2, 0.7]], r: 0.06, k: 1 }] },
    ];
    PXApp.setDoc(n); PXApp.renderNow(false); await PXApp.pipe.idle();
  });
  const t0 = Date.now();
  expect(await saveAndGetSize(page)).toEqual([8064, 6048]);
  test.info().annotations.push({ type: 'export-48mp-remove', description: `${((Date.now() - t0) / 1000).toFixed(1)} с` });
  await expectLikePreview(page, 4); // правки местные: на градиенте почти не меняют кадр — проверяем только совпадение с превью
  expect(await page.evaluate(() => window.__iosLimitHits)).toBe(0);
});

test('экспорт 48 Мп с вырезкой, фоном-текстурой, наложенным фото и фигурами', async ({ page }) => {
  test.setTimeout(300_000);
  const file = fixture('photo-8064x6048.jpg', () => makeJpeg(8064, 6048, 90));
  await go(page); await openPhoto(page, file);
  await page.evaluate(async () => {
    const A = PXApp, E = A.E, p = E.src.proxy, m = document.createElement('canvas'); m.width = p.width; m.height = p.height;
    const x = m.getContext('2d'); x.beginPath(); x.arc(p.width / 2, p.height / 2, p.height * 0.3, 0, 7); x.fill();
    const mask = await PXAssets.addMask(m);
    const g = document.createElement('canvas'); g.width = 3000; g.height = 2000; const gx = g.getContext('2d'), gr = gx.createLinearGradient(0, 0, 3000, 0); gr.addColorStop(0, '#f0f'); gr.addColorStop(1, '#0ff'); gx.fillStyle = gr; gx.fillRect(0, 0, 3000, 2000);
    const photo = await PXAssets.addPhoto(await new Promise((r) => g.toBlob(r, 'image/jpeg', 0.9)));
    const n = PXDoc.clone(E.doc);
    n.ops = [{ id: 'b', type: 'bg', mode: 'texture', tex: 'marbleW', mask, shadow: 0.6, outline: { color: '#ffffff', w: 0.006 } }];
    n.layers = [
      PXDoc.newLayer('cut', { mask, cx: 0.5, cy: 0.5, x: 0.25, y: 0.3, bw: 0.45, bh: 0.6, scale: 0.6, rot: 0.3, feather: 0.004, shift: 0 }),
      PXDoc.newLayer('image', { asset: photo, x: 0.7, y: 0.7, w: 0.3, h: 0.2, scale: 1, rot: -0.2, blend: 'vivid-light', mask: { strokes: [{ pts: [[-0.3, 0], [0.3, 0]], w: 0.2, neg: true }] } }),
      PXDoc.newLayer('shape', { shape: 'heart', x: 0.8, y: 0.25, w: 0.2, h: 0.2, scale: 1, rot: 0, fill: { type: 'photo', asset: photo }, stroke: { color: '#fff', w: 0.004 }, shadow: true }),
      PXDoc.newLayer('shape', { shape: 'star', x: 0.2, y: 0.8, w: 0.15, h: 0.15, scale: 1, rot: 0, n: 5, fill: { type: 'grad', colors: ['#ff9a9e', '#fad0c4'], angle: 135 } }),
    ];
    A.setDoc(n); A.renderNow(false);
  });
  const t0 = Date.now();
  expect(await saveAndGetSize(page)).toEqual([8064, 6048]);
  test.info().annotations.push({ type: 'export-48mp-layers', description: `${((Date.now() - t0) / 1000).toFixed(1)} с` });
  await expectLikePreview(page, 4, 20);
  expect(await page.evaluate(() => window.__iosLimitHits)).toBe(0);
});

test('экспорт 48 Мп с ретушью: образ, макияж, форма лица, кисть и фигура', async ({ page }) => {
  test.setTimeout(300_000);
  const file = fixture('photo-8064x6048.jpg', () => makeJpeg(8064, 6048, 90));
  await go(page); await openPhoto(page, file);
  await page.evaluate(async () => {
    const A = PXApp, E = A.E, LM = await (await fetch('tests/landmarks.json')).json();
    // лицо из записанных точек, растянутое на середину кадра; фигура — как на тестовом фото
    E.an.faces = [LM.face.pts.map(([x, y]) => ({ x: 0.2 + (x - 0.3) * 1.5, y: (y - 0.02) * 2.2 }))];
    E.an.poses = [LM.pose.pts.map(([x, y, v]) => ({ x, y, v }))];
    const n = PXDoc.clone(E.doc);
    n.ops = [{ id: 'r', type: 'retouch',
      per: [{ look: { id: 'glam', k: 1 }, auto: 0.7, faceSlim: 0.6, eyeSize: 0.5, noseW: -0.4, smile: 0.5, browTilt: 0.4, small: 0.3, mk: { blush: { c: '#f08ca0', k: 0.7 }, tone: { c: '#d6a47e', k: 0.5 }, lipstick: { c: '#e88aa7', k: 0.7, finish: 'gloss' } } }],
      bodies: [{ waist: 0.7, legLen: 0.6, legSlim: 0.5, shoulders: -0.4, arms: 0.5, chest: 0.3, head: 0.3, height: 0.3 }],
      strokes: [{ m: 'smooth', pts: [[0.1, 0.8], [0.4, 0.85]], w: 0.05, k: 0.9 }, { m: 'tan', pts: [[0.6, 0.1], [0.9, 0.15]], w: 0.04, k: 0.8, c: '#9a6440' }, { m: 'wrinkle', pts: [[0.3, 0.3], [0.5, 0.3]], w: 0.02, k: 1 }, { m: 'erase', pts: [[0.2, 0.82]], w: 0.03 }] }];
    A.setDoc(n); A.renderNow(false);
  });
  const t0 = Date.now();
  expect(await saveAndGetSize(page)).toEqual([8064, 6048]);
  test.info().annotations.push({ type: 'export-48mp-retouch', description: `${((Date.now() - t0) / 1000).toFixed(1)} с` });
  await expectLikePreview(page, 4, 0.5);
  expect(await page.evaluate(() => window.__iosLimitHits)).toBe(0);
});

test('экспорт 48 Мп с текстами (дуга, вертикаль, 3D, градиент, текстура) и всеми кистями', async ({ page }) => {
  test.setTimeout(300_000);
  const file = fixture('photo-8064x6048.jpg', () => makeJpeg(8064, 6048, 90));
  await go(page); await openPhoto(page, file);
  await page.evaluate(async () => {
    const A = PXApp, E = A.E, n = PXDoc.clone(E.doc), T = (o) => PXDoc.newLayer('text', Object.assign({ x: 0.5, y: 0.5, size: 0.08, rot: 0, scale: 1 }, o));
    const strokes = PXBrush.STYLES.map(([m], i) => ({ pts: [[0.05, 0.05 + i * 0.07], [0.3, 0.08 + i * 0.07], [0.5, 0.05 + i * 0.07]], w: 0.006, color: '#ff3b5c', mode: m, seed: i + 1, t: i + 1 }));
    strokes.push({ pts: [[0.6, 0.9], [0.95, 0.85]], w: 0.008, mode: 'pattern', pat: 'heart', color: '#ff3b5c', seed: 40, t: 40 });
    strokes.push({ pts: [[0.6, 0.95], [0.95, 0.95]], w: 0.006, mode: 'text', txt: 'привет ', font: 'caveat', color: '#ffffff', seed: 41, t: 41 });
    strokes.push({ pts: [[0.2, 0], [0.2, 1]], w: 0.01, mode: 'erase', t: 50 });
    n.layers = [
      PXDoc.newLayer('drawing', { strokes }),
      T({ text: 'ДУГА НАД ФОТО', font: 'russo-one', arc: 0.4, fill: { type: 'grad', colors: ['#ff9a9e', '#fad0c4'], angle: 90 }, stroke: { color: '#000', w: 0.08 }, shadow: { color: '#000', op: 0.6, blur: 0.2, dx: 0.03, dy: 0.05 }, rot: 0.2, scale: 1.5 }),
      T({ text: 'Вертикаль', font: 'lobster', vertical: true, x: 0.85, fill: { type: 'tex', tex: 'marbleW' }, glow: { color: '#00e5ff', r: 0.3 } }),
      T({ text: 'Объём 3D', font: 'unbounded', bold: true, x: 0.5, y: 0.75, depth: { color: null, d: 0.12, angle: 135 }, plate: { color: '#ffffff', op: 0.4, radius: 0.3, pad: 0.25 }, fill: { type: 'color', color: '#ffd60a' } }),
    ];
    A.setDoc(n); A.renderNow(false);
  });
  const t0 = Date.now();
  expect(await saveAndGetSize(page)).toEqual([8064, 6048]);
  test.info().annotations.push({ type: 'export-48mp-text', description: `${((Date.now() - t0) / 1000).toFixed(1)} с` });
  await expectLikePreview(page, 4, 8);
  expect(await page.evaluate(() => window.__iosLimitHits)).toBe(0);
});

test('экспорт 48 Мп со всеми тяжёлыми настройками, перспективой и холстом', async ({ page }) => {
  test.setTimeout(420_000);
  const file = fixture('photo-8064x6048.jpg', () => makeJpeg(8064, 6048, 90));
  await go(page); await openPhoto(page, file);
  await page.evaluate(() => {
    const n = PXDoc.clone(PXApp.E.doc);
    n.color.adj = { structure: 0.5, dehaze: 0.4, sharpen: 0.5, refine: 0.3, denoise: 0.3, grain: 0.4, distortion: -0.2, ca: 0.5, vignette: 0.4, halation: 0.4, canvasTex: 0.3 };
    n.color.shine = { k: 0.5, thr: 0.4, rad: 0.5, warm: 0.3 }; n.color.ray = { k: 0.5, x: 0.8, y: 0.1, len: 0.6 };
    n.color.curves = { rgb: [[0, 0.03], [0.5, 0.55], [1, 0.97]], r: [[0, 0], [1, 1]], g: [[0, 0], [1, 1]], b: [[0, 0], [1, 1]] };
    n.geo = Object.assign(PXGeom.defGeo(), { persV: 0.3, straighten: 4 });
    n.frame = { type: 'canvas', ratio: 1, pct: 0, fill: 'blur', radius: 0.2 };
    PXApp.setDoc(n); PXApp.renderNow(false);
  });
  const t0 = Date.now();
  expect(await saveAndGetSize(page)).toEqual([8064, 8064]);
  test.info().annotations.push({ type: 'export-48mp-heavy', description: `${((Date.now() - t0) / 1000).toFixed(1)} с` });
  await expectLikePreview(page, 12); // зерно и шумодав зависят от разрешения — порог выше
  expect(await page.evaluate(() => window.__iosLimitHits)).toBe(0);
});

test('импорт .cube через выбор файла сохраняется после перезапуска; шаблон применяется', async ({ page }) => {
  const fs = require('fs'), path = require('path');
  const cubeFile = fixture('cool-test.cube', () => { let t = 'TITLE "Холодный файл"\nLUT_3D_SIZE 17\n'; for (let b = 0; b < 17; b++) for (let g = 0; g < 17; g++) for (let r = 0; r < 17; r++) t += `${(r / 16 * 0.85).toFixed(4)} ${(g / 16).toFixed(4)} ${Math.min(1, b / 16 * 1.2).toFixed(4)}\n`; return Buffer.from(t); });
  const file = fixture('photo-1600x1200.jpg', () => makeJpeg(1600, 1200));
  await go(page); await openPhoto(page, file);
  await tool(page, 'filters');
  await page.locator('[data-act="fcat"][data-v="mine"]').click();
  const chooser = page.waitForEvent('filechooser');
  await page.locator('[data-act="cube-import"]').click();
  await (await chooser).setFiles(cubeFile);
  await page.waitForFunction(() => PXApp.E.doc.color.filter.id.startsWith('cube:'));
  await page.waitForTimeout(3200); // автосохранение
  await page.reload();
  await page.waitForFunction(() => window.PXFilters && [...PXFilters.user.values()].some((l) => l.name === 'Холодный файл'), null, { timeout: 15_000 });
  // открытый проект восстанавливается с этим LUT
  await page.locator('.proj').first().click();
  await page.waitForFunction(() => PXApp.E.src && PXApp.E.doc.color.filter.id.startsWith('cube:'));
  expect(await saveAndGetSize(page)).toEqual([1600, 1200]);
  await page.locator('#sv-close').click();
  await tool(page, 'templates');
  await page.locator('[data-act="tcat"][data-v="holiday"]').click();
  await page.locator('[data-act="tpl"][data-v="t-newyear"]').click();
  await page.waitForFunction(() => PXApp.E.doc.frame.type === 'polaroid' && PXApp.E.doc.layers.some((l) => l.text === 'С Новым годом!'));
  const [w, h] = await saveAndGetSize(page);
  expect([w, h]).toEqual([1600 + 2 * 48, 1200 + 5 * 48]); // полароид: поля 4 % меньшей стороны, снизу ×4
});
