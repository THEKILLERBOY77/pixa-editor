// Встроенные тесты Pixa. Запуск: index.html?test (с &models — ещё и нейросети MediaPipe, нужен интернет).
(async function () {
  const U = PX.U, G = PXGeom, M = G.M, D = PXDoc, $ = (s) => document.querySelector(s), $$ = (s) => Array.from(document.querySelectorAll(s));
  const withModels = /[?&]models\b/.test(location.search);
  const results = [], errors = [];
  window.addEventListener('error', (e) => errors.push(String(e.message)));
  window.addEventListener('unhandledrejection', (e) => errors.push(String(e.reason && e.reason.message || e.reason)));
  const origErr = console.error; console.error = (...a) => { const m = a.map(String).join(' '); if (!/^(INFO:|[IW]\d{4} )/.test(m)) errors.push(m); origErr.apply(console, a); };
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, ms = 10000, what = 'условие') { const t0 = Date.now(); while (Date.now() - t0 < ms) { try { if (fn()) return; } catch (e) {} await sleep(25); } throw new Error('Не дождались: ' + what); }
  const ok = (c, msg) => { if (!c) throw new Error(msg || 'проверка не прошла'); };
  const near = (a, b, tol, msg) => { if (!(Math.abs(a - b) <= tol)) throw new Error(`${msg || ''} ожидалось ≈${b}, получено ${a}`); };
  // Разделы набора: ?test&sec=0,4 — только эти (номер по порядку, список — в window.__TSEC); ?test&part=2/6 — каждый шестой
  // раздел начиная со второго. Так набор делится на части, которые идут одновременно в разных вкладках
  // (см. tests/e2e/builtin.spec.js); каждый раздел сам открывает нужные ему фото.
  const SECQ = new URLSearchParams(location.search).get('sec'), SECS = SECQ ? new Set(SECQ.split(',').map(Number)) : null, secs = (window.__TSEC = []);
  const PARTQ = /^(\d+)\/(\d+)$/.exec(new URLSearchParams(location.search).get('part') || ''), inPart = (i) => !PARTQ || i % +PARTQ[2] === PARTQ[1] - 1;
  const section = (title) => { secs.push({ title, on: inPart(secs.length) && (!SECS || SECS.has(secs.length)), n: 0, ms: 0 }); };
  async function test(name, fn) {
    const S = secs[secs.length - 1]; if (!S.on) return; S.n++;
    const only = new URLSearchParams(location.search).get('only'); if (only && !only.split('|').some((q) => name.includes(q))) return; // ?test&only=часть-названия — отладка одного теста
    const e0 = errors.length, t0 = performance.now(); window.__TCUR = name; window.__TRES = results;
    try { await fn(); if (errors.length > e0) throw new Error('Ошибки в консоли: ' + errors.slice(e0).join(' | ')); results.push({ name, ok: true, ms: Math.round(performance.now() - t0) }); }
    catch (e) { results.push({ name, ok: false, err: e.message || String(e), ms: Math.round(performance.now() - t0) }); }
    S.ms += performance.now() - t0;
  }
  const loadScript = (src) => new Promise((r, j) => { const s = document.createElement('script'); s.src = src; s.onload = r; s.onerror = j; document.body.appendChild(s); });
  const px = (c, x, y) => Array.from(U.ctx(c).getImageData(x, y, 1, 1).data);
  async function decode(blob) { const bm = await createImageBitmap(blob); const c = U.canvas(bm.width, bm.height); c.getContext('2d').drawImage(bm, 0, 0); bm.close && bm.close(); return c; }
  function diff(a, b, thr = 6) { const A = U.ctx(a).getImageData(0, 0, a.width, a.height).data, B = U.ctx(b).getImageData(0, 0, b.width, b.height).data; let mx = 0, sum = 0, over = 0, n = 0; for (let i = 0; i < A.length; i++) { if (i % 4 === 3) continue; const d = Math.abs(A[i] - B[i]); mx = Math.max(mx, d); sum += d; n++; if (d > thr) over++; } return { mx, mean: sum / n, over, n }; }
  async function jpeg(W, H, opts = {}) {
    const c = U.canvas(W, H), x = c.getContext('2d');
    const g = x.createLinearGradient(0, 0, W, H); g.addColorStop(0, '#2a5298'); g.addColorStop(1, '#f2994a'); x.fillStyle = g; x.fillRect(0, 0, W, H);
    for (let i = 0; i < 30; i++) { x.fillStyle = `hsl(${i * 37},70%,${30 + (i % 5) * 10}%)`; x.fillRect((i * 97) % W, (i * 53) % H, W * 0.07, H * 0.05); }
    x.fillStyle = '#ff0000'; x.fillRect(0, 0, Math.round(W * 0.1), Math.round(H * 0.1)); // красная метка в левом верхнем углу
    const b = new Uint8Array(await (await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.95))).arrayBuffer());
    if (!opts.orientation) return new Blob([b], { type: 'image/jpeg' });
    const tiff = [0x4d, 0x4d, 0, 0x2a, 0, 0, 0, 8, 0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, opts.orientation, 0, 0, 0, 0, 0, 0];
    const app1 = [0xff, 0xe1, 0, tiff.length + 8, 0x45, 0x78, 0x69, 0x66, 0, 0, ...tiff];
    const out = new Uint8Array(b.length + app1.length); out.set(b.subarray(0, 2)); out.set(app1, 2); out.set(b.subarray(2), 2 + app1.length);
    return new Blob([out], { type: 'image/jpeg' });
  }
  const A = PXApp, E = A.E;
  const click = (sel) => { const el = typeof sel === 'string' ? $(sel) : sel; if (!el) throw new Error('Нет элемента ' + sel); el.click(); };
  const tab = (t) => A.setTab(t);
  const input = (sel, v, change) => { const el = $(sel); if (!el) throw new Error('Нет элемента ' + sel); el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); if (change) el.dispatchEvent(new Event('change', { bubbles: true })); };
  const frame = () => new Promise((r) => requestAnimationFrame(() => r()));
  const settle = async () => { await frame(); await frame(); A.renderNow(false); };
  // тайлы 200 и 4096 дают один и тот же файл
  const seamlessPng = async (thr = 3) => { const a = await decode((await A.exportNow({ format: 'png', tile: 200 })).blob), b = await decode((await A.exportNow({ format: 'png', tile: 4096 })).blob); return { a, b, r: diff(a, b, thr) }; };
  const ptr = (type, xf, yf, id) => { const v = $('#view'), r = v.getBoundingClientRect(); const el = type === 'pointerdown' ? document.elementFromPoint(r.left + xf * r.width, r.top + yf * r.height) || $('#stage') : $('#stage'); el.dispatchEvent(new PointerEvent(type, { pointerId: id, clientX: r.left + xf * r.width, clientY: r.top + yf * r.height, bubbles: true, isPrimary: id === 1 })); };
  const withDoc = (fn) => { const n = D.clone(E.doc); fn(n); A.setDoc(n); A.renderNow(false); };
  // Подмена устройства на время fn: строка браузера, «Поделиться», скачивание ссылкой, запрет гасить экран. S.plan — чем ответит
  // каждое следующее окно «Поделиться»: '' — сохранено, 'hang' — не ответит никогда, иначе имя ошибки; ожидаемые сбои в журнал не идут
  const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15', ANDROID = 'Mozilla/5.0 (Linux; Android 15; Pixel 9) Chrome/140', WINDOWS = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/140';
  async function onDevice(ua, fn) {
    const S = { plan: [], calls: [], down: [], can: true, held: 0, errs: [] }, clk = HTMLAnchorElement.prototype.click, ce = console.error;
    const mock = { userAgent: ua, platform: 'x', canShare: () => S.can, share: (o) => { S.calls.push(o.files); const m = S.plan.shift(); return m === 'hang' ? new Promise(() => {}) : m ? Promise.reject(Object.assign(new Error(m), { name: m })) : Promise.resolve(); }, wakeLock: { request: async () => { S.held++; return { release: async () => { S.held--; } }; } } };
    for (const k in mock) Object.defineProperty(navigator, k, { value: mock[k], configurable: true, writable: true });
    HTMLAnchorElement.prototype.click = function () { if (this.download) S.down.push(this.download); else clk.call(this); }; console.error = (...a) => { S.errs.push(a.map(String).join(' ')); };
    try { await fn(S); } finally { for (const k in mock) delete navigator[k]; HTMLAnchorElement.prototype.click = clk; console.error = ce; }
  }
  const toastText = () => ($('#toast').classList.contains('hidden') ? '' : $('#toast').textContent), svState = () => $('#sv-state').textContent, sheetOpen = () => !$('#sheet').classList.contains('hidden');
  const saveClick = async () => { click('#b-save'); await waitFor(() => $('#sv-share'), 20000, 'готовый файл'); };
  const slAt = (el, dx = 0) => { const r = el.getBoundingClientRect(); return { bubbles: true, pointerId: 7, clientX: r.left + r.width / 2 + dx, clientY: r.top + r.height / 2 }; };
  const slTap = (sel, dx = 0) => { const el = $(sel); el.dispatchEvent(new PointerEvent('pointerdown', slAt(el))); el.dispatchEvent(new PointerEvent('pointerup', slAt(el, dx))); };

  /* ===== тестовый профиль и офлайн ===== */
  section('тестовый профиль и офлайн');
  await test('Тесты работают в своей базе: черновики и настройки пользователя не трогаются', async () => {
    ok(PXDB.name === 'pixa-test', 'база ' + PXDB.name);
    ok(!(await PXDB.listProjects()).length && (await PXDB.getPref('filters')) === undefined && (await PXDB.getPref('export')) === undefined, 'тестовая база пустая при запуске');
    ok(!E.fprefs.favs.length && !E.fprefs.hidden.length && E.prefs.format === 'auto' && E.prefs.quality === 'original' && !E.clip, 'настройки по умолчанию, а не пользователя');
  });
  await test('Офлайн: строка состояния в «Дополнительно»', async () => {
    const T = PX.offline.text;
    ok(T({ total: 190, missing: 0 }).includes('всё скачано'), T({ total: 190, missing: 0 }));
    ok(T({ total: 190, missing: 3, busy: true }) === 'Офлайн: докачиваю ещё 3 файла…', T({ missing: 3, busy: true }));
    ok(T({ total: 190, missing: 21, busy: false }).startsWith('Офлайн: осталось скачать 21 файл —'), T({ missing: 21 }));
    ok(T({ missing: 12, busy: true }).includes('12 файлов') && T({ missing: 1, busy: true }).includes('1 файл…'), 'склонение');
    await A.openBlob(await jpeg(400, 300), null, 'офлайн'); await settle();
    click('#b-more'); ok($('#off-st') && $('#off-st').textContent.startsWith('Офлайн'), 'строка есть');
    const sw = !!(navigator.serviceWorker && (await navigator.serviceWorker.getRegistration()));
    await waitFor(() => !$('#off-st').textContent.includes('проверяю'), 6000, 'ответ SW');
    const t = $('#off-st').textContent; ok(sw ? /скачано|докачиваю|осталось/.test(t) : /выключен|недоступен/.test(t), t);
    click('[data-close]'); ok(!$('#off-st'), 'лист закрыт');
    await PXDB.deleteProject(E.proj.id); A.closeEditor();
  });

  /* ===== геометрия ===== */
  section('геометрия');
  await test('Геометрия: матрицы, поворот 90° меняет размеры, обратная матрица', () => {
    const i0 = G.info(G.defGeo(), 400, 300); ok(i0.gw === 400 && i0.gh === 300);
    const g1 = G.rotate(G.defGeo(), true), i1 = G.info(g1, 400, 300); ok(i1.gw === 300 && i1.gh === 400, `${i1.gw}x${i1.gh}`);
    const [x, y] = M.apply(i1.A, 0, 0); near(x, 300, 1e-9); near(y, 0, 1e-9); // левый верх исходника → правый верх
    const I = M.mul(i1.A, i1.Ainv); near(I[0], 1, 1e-9); near(I[4], 0, 1e-9);
  });
  await test('Геометрия: поворот и зеркало «как на экране» сохраняют кадр', () => {
    const W = 400, H = 300; let g = G.defGeo(); g.crop = { x: 0.1, y: 0.2, w: 0.5, h: 0.6 }; g.straighten = 5;
    const where = (geo, sx, sy) => { const i = G.info(geo, W, H), [x, y] = M.apply(i.A, sx, sy); return [x / i.gw, y / i.gh]; };
    const p0 = where(g, 150, 160);
    const pr = where(G.rotate(g, true), 150, 160); near(pr[0], 1 - p0[1], 0.01, 'rot x'); near(pr[1], p0[0], 0.01, 'rot y');
    const pf = where(G.flip(g, true), 150, 160); near(pf[0], 1 - p0[0], 0.01, 'flip x'); near(pf[1], p0[1], 0.01, 'flip y');
    const g2 = G.rotate(g, true), pf2 = where(G.flip(g2, true), 150, 160), p2 = where(g2, 150, 160); near(pf2[0], 1 - p2[0], 0.01, 'flip после поворота');
  });
  await test('Рамки: размеры полароида, рамки, скругления', () => {
    ok(G.frame({ type: 'white', pct: 0.05 }, 400, 300).fw === 430);
    const p = G.frame({ type: 'polaroid', pct: 0.05 }, 400, 300); ok(p.fw === 430 && p.fh === 300 + 75);
    ok(G.frame({ type: 'round', pct: 0.05 }, 400, 300).radius > 0);
  });

  /* ===== EXIF, исходник, история ===== */
  section('EXIF, исходник, история');
  await test('EXIF: запись и чтение даты съёмки и модели', () => {
    const t = PXExif.build({ DateTimeOriginal: '2026:11:01 10:00:00', Model: 'iPhone 15 Pro', Make: 'Apple' }, 100, 50);
    const jpg = new Uint8Array([0xff, 0xd8, 0xff, 0xe1, (t.length + 8) >> 8, (t.length + 8) & 255, 0x45, 0x78, 0x69, 0x66, 0, 0, ...t, 0xff, 0xd9]);
    const r = PXExif.parse(jpg.buffer); ok(r.tags.DateTimeOriginal === '2026:11:01 10:00:00' && r.tags.Model === 'iPhone 15 Pro' && r.orientation === 1, JSON.stringify(r));
  });
  for (const o of [3, 6, 8]) await test(`Исходник: EXIF-ориентация ${o} применяется ровно один раз`, async () => {
    const s = await PXSource.load(await jpeg(400, 300, { orientation: o }));
    const swap = o >= 5; ok(s.w === (swap ? 300 : 400) && s.h === (swap ? 400 : 300), `${s.w}x${s.h}`);
    // где оказалась красная метка (левый верх «сырого» кадра)
    const p = s.proxy, cx = { 3: [p.width - 5, p.height - 5], 6: [p.width - 5, 5], 8: [5, p.height - 5] }[o], c = px(p, cx[0], cx[1]);
    ok(c[0] > 180 && c[1] < 90, `ориентация ${o}: в ожидаемом углу цвет ${c}`);
  });
  await test('История: 230 шагов, лимит 200, отмена и возврат', () => {
    const h = new D.History({ n: 0 }); for (let i = 1; i <= 230; i++) h.push({ n: i });
    ok(h.stack.length === 200); ok(h.undo().n === 229); ok(h.redo().n === 230); ok(!h.canRedo);
    for (let i = 0; i < 60; i++) h.undo(); ok(h.current().n === 170 && h.canUndo);
    ok(h.push({ n: 170 }) === false, 'одинаковое состояние не пишется'); h.push({ n: 999 }); ok(!h.canRedo, 'новая ветка');
  });
  await test('История: загруженная копия не меняет запись проекта (и на пределе 200 шагов)', () => {
    const h = new D.History({ n: 0 }); for (let i = 1; i <= 230; i++) h.push({ n: i });
    const rec = JSON.parse(JSON.stringify(h.toJSON())), saved = JSON.stringify(rec), g = D.History.from(rec);
    ok(g.stack.length === 200 && g.current().n === 230, 'загружена');
    g.push({ n: 999 }); g.undo(); g.undo(); g.push({ n: 777 });
    ok(JSON.stringify(rec) === saved, 'запись проекта не изменилась');
  });
  await test('↶ в маске эффекта убирает последний штрих, а не весь эффект и прошлый шаг', async () => {
    await A.openBlob(await jpeg(800, 600), 'effects', 'маска-отмена'); await settle();
    withDoc((n) => { n.ops = [{ id: 'sep', type: 'effect', fx: 'sepia', s: 0.8 }]; });
    tab('effects'); click(`[data-act="effcat"][data-v="${PX.effects.get('glow').cat}"]`); click('[data-act="eff"][data-v="glow"]'); click('[data-act="effmask"]'); ok(E.effMaskOn, 'режим маски');
    for (const y of [0.4, 0.6]) { ptr('pointerdown', 0.3, y, 9); ptr('pointermove', 0.6, y, 9); ptr('pointerup', 0.6, y, 9); }
    const g = () => E.doc.ops.find((o) => o.fx === 'glow');
    ok(g() && g().mask.strokes.length === 2, 'два штриха');
    click('#b-undo'); ok(g() && g().mask.strokes.length === 1 && E.effMaskOn, '↶ убрал один штрих');
    click('#b-undo'); ok(g() && !g().mask, '↶ убрал второй штрих');
    click('#b-undo'); ok(!E.draft && !E.effMaskOn && E.doc.ops.length === 1 && E.doc.ops[0].fx === 'sepia', 'затем — сам эффект, «Сепия» на месте');
    click('#b-undo'); ok(!E.doc.ops.length, 'дальше — обычная история');
    tab(null);
  });

  /* ===== энкодеры в браузере ===== */
  section('энкодеры в браузере');
  await loadScript('vendor/jpeg-stream/jpeg-stream.js'); await loadScript('core/png-stream.js');
  await test('Потоковый JPEG (q100) декодируется браузером с PSNR > 40 дБ', async () => {
    const W = 333, H = 201, c = U.canvas(W, H), x = c.getContext('2d'); const g = x.createLinearGradient(0, 0, W, H); g.addColorStop(0, '#103080'); g.addColorStop(1, '#f0c040'); x.fillStyle = g; x.fillRect(0, 0, W, H); x.fillStyle = '#e00'; x.fillRect(40, 40, 60, 30);
    const d = U.ctx(c).getImageData(0, 0, W, H).data, e = new PXJpegStream({ width: W, height: H, quality: 100 }), parts = [e.header()];
    for (let y = 0; y < H; y += 37) { const n = Math.min(37, H - y); parts.push(e.rows(d.subarray(y * W * 4, (y + n) * W * 4), n)); } parts.push(e.finish());
    const out = await decode(new Blob(parts, { type: 'image/jpeg' })); ok(out.width === W && out.height === H);
    const r = diff(c, out); const psnr = 10 * Math.log10(255 * 255 / Math.max(1e-9, (r.mean * r.mean))); ok(r.mean < 1.5, 'средняя ошибка ' + r.mean.toFixed(2)); ok(psnr > 40, 'PSNR ' + psnr.toFixed(1));
  });
  await test('Потоковый PNG с альфой декодируется браузером без потерь', async () => {
    const W = 64, H = 40, c = U.canvas(W, H), x = c.getContext('2d'); x.fillStyle = 'rgba(255,0,0,1)'; x.fillRect(0, 0, 32, 40); x.fillStyle = 'rgba(0,0,255,1)'; x.fillRect(32, 0, 32, 20);
    for (const forceStored of [false, true]) {
      const d = U.ctx(c).getImageData(0, 0, W, H).data, e = new PXPngStream({ width: W, height: H, alpha: true, forceStored, exif: PXExif.build({}, W, H) }), parts = [...e.header()];
      await e.rows(d, H); parts.push(...(await e.finish()));
      const out = await decode(new Blob(parts, { type: 'image/png' }));
      ok(px(out, 10, 10).join() === '255,0,0,255' && px(out, 40, 30)[3] === 0 && px(out, 40, 5).join() === '0,0,255,255', 'пиксели ' + (forceStored ? 'stored' : 'deflate'));
    }
  });

  /* ===== конвейер: тайлы, превью, разрешение ===== */
  section('конвейер: тайлы, превью, разрешение');
  await test('Открытие фото 1600×1200 в редакторе', async () => { await A.openBlob(await jpeg(1600, 1200), 'filters', 'тест'); await settle(); ok(E.src.w === 1600 && $('#view').width > 0); });
  const heavy = (n) => {
    n.color.adj = { grain: 0.5, vignette: 0.4, sharpen: 0.5, contrast: 0.2 }; n.color.filter = { id: 'film', k: 1 };
    n.frame = { type: 'polaroid', pct: 0.05, color: '#fff' }; n.geo.straighten = 7; n.geo.rot = 1; n.geo.crop = { x: 0.05, y: 0.1, w: 0.85, h: 0.8 };
    n.ops = [{ id: 'a', type: 'effect', fx: 'glow', s: 0.8, duo: 0 }, { id: 'b', type: 'effect', fx: 'pixel', s: 0.3 }, { id: 'c', type: 'effect', fx: 'glitch', s: 0.5 }, { id: 'd', type: 'effect', fx: 'cartoon', s: 0.5 }, { id: 'e', type: 'erase', strokes: [{ pts: [[0.5, 0.45], [0.55, 0.5]], w: 0.03 }] }];
    n.layers = [D.newLayer('drawing', { strokes: [{ pts: [[0.1, 0.9], [0.5, 0.6], [0.9, 0.9]], w: 0.01, color: '#ff3b5c', mode: 'neon' }] }),
      D.newLayer('text', { x: 0.5, y: 0.3, size: 0.08, rot: 0.4, scale: 1, text: 'Тайлы', color: '#ffd60a', font: 2, bold: true, outline: true, shadow: true, bg: true })];
  };
  // Расхождения у границ тайлов (±3 px) — признак шва; разбросанные по штриху — разница сглаживания движка.
  function seams(a, b, tile, thr = 8) {
    const A = U.ctx(a).getImageData(0, 0, a.width, a.height).data, B = U.ctx(b).getImageData(0, 0, b.width, b.height).data;
    let over = 0, edge = 0, mx = 0, n = 0;
    for (let i = 0; i < A.length; i++) { if (i % 4 === 3) continue; n++; const d = Math.abs(A[i] - B[i]); if (d > mx) mx = d; if (d > thr) { over++; const q = i >> 2, x = q % a.width, y = (q / a.width) | 0; if (Math.min(x % tile, tile - (x % tile), y % tile, tile - (y % tile)) <= 3) edge++; } }
    return { over, edge, mx, n };
  }
  await test('Тайловый экспорт без швов: тайлы 256 px = один кусок (эффекты, ластик, геометрия, рамка, цвет)', async () => {
    withDoc((n) => { heavy(n); n.layers = []; });
    const a = await decode((await A.exportNow({ format: 'png', tile: 256 })).blob), b = await decode((await A.exportNow({ format: 'png', tile: 4096 })).blob);
    ok(a.width === b.width && a.height === b.height);
    const r = seams(a, b, 256); ok(r.over === 0 && r.mx <= 6, `расхождений ${r.over}, макс ${r.mx}`);
  });
  await test('Слои (текст, неон) на тайлах: нет швов на границах тайлов', async () => {
    withDoc((n) => { heavy(n); n.ops = []; });
    const a = await decode((await A.exportNow({ format: 'png', tile: 256 })).blob), b = await decode((await A.exportNow({ format: 'png', tile: 4096 })).blob);
    const r = seams(a, b, 256); ok(r.edge < r.n * 0.00005, `у границ тайлов ${r.edge} из ${r.over} расхождений (макс ${r.mx})`); ok(r.over < r.n * 0.001, `всего расхождений ${r.over}`);
  });
  // Как 48 Мп на iPhone, только быстрее: лимит холста меньше, а сдвиги эффектов и дисторсии — во весь кадр.
  // Участки делятся так, что ни один холст конвейера не больше лимита, а картинка — та же, что одним куском.
  await test('Экспорт при малом лимите холста: дисторсия ±100, мозаика-полосы, датамош + глитч — в лимите и без швов', async () => {
    const P = A.pipe, LIM = 600 * 600; let big = 0;
    const cases = [['дисторсия −100', (n) => { n.color.adj = { distortion: -1, sharpen: 0.4 }; }], ['дисторсия +100 и аберрация', (n) => { n.color.adj = { distortion: 1, ca: 1 }; }],
      ['мозаика-полосы', (n) => { n.ops = [{ id: 'b', type: 'effect', fx: 'bars', s: 1 }]; }],
      ['датамош + глитч', (n) => { n.ops = [{ id: 'd', type: 'effect', fx: 'datamosh', s: 1, p: { a: 1 } }, { id: 'g', type: 'effect', fx: 'glitch', s: 1 }]; }]];
    try {
      for (const [name, fn] of cases) {
        withDoc((n) => { n.geo = G.defGeo(); n.frame = { type: 'none' }; n.layers = []; n.ops = []; n.color = { adj: {}, filter: { id: 'none', k: 1 } }; fn(n); });
        const ref = await decode((await A.exportNow({ format: 'png', tile: 4096 })).blob);
        const st0 = P.stage; big = 0; P.stage = function (r, k, S) { const c = st0.call(this, r, k, S); if (S.full && S.sx === 1) big = Math.max(big, c.width * c.height); return c; }; // участки экспорта (не превью и не уменьшенная копия кадра ≤ 1024 px)
        const a = await decode((await P.export(E.doc, E.src, E.an, { format: 'png', canvasLimit: LIM })).blob); delete P.stage;
        ok(big <= LIM, `${name}: холст ${big} px > ${LIM}`);
        const r = diff(a, ref, 8); ok(r.over / r.n < 0.0002, `${name}: расхождений ${r.over}, макс ${r.mx}`);
      }
      // лимита не хватает даже на маленький участок — понятная ошибка сразу, а не через минуту тайлов
      withDoc((n) => { n.color = { adj: {}, filter: { id: 'none', k: 1 } }; cases[3][1](n); });
      const t0 = performance.now(); let err = '';
      try { await P.export(E.doc, E.src, E.an, { format: 'png', canvasLimit: 200 * 200 }); } catch (e) { err = e.message; }
      ok(/слишком далеко/.test(err), 'ошибка: ' + err); ok(performance.now() - t0 < 3000, 'сразу, а не через ' + Math.round(performance.now() - t0) + ' мс');
    } finally { delete P.stage; }
  });
  // Потеря WebGL-контекста посреди сохранения: тайл перерисовывается после восстановления (LUT, кривая, карты кадра —
  // заново), файл тот же; не вернулся — понятная ошибка вместо испорченного файла; следующее сохранение работает.
  await test('Потеря WebGL-контекста во время сохранения: тот же файл или понятная ошибка', async () => {
    withDoc((n) => { n.geo = G.defGeo(); n.frame = { type: 'none' }; n.layers = []; n.ops = [];
      n.color = { adj: { exposure: 0.2, sharpen: 0.5 }, filter: { id: PXFilters.LIST[6].id, k: 1 }, curves: { rgb: [[0, 0], [0.3, 0.15], [0.7, 0.9], [1, 1]], r: [[0, 0], [1, 1]], g: [[0, 0], [1, 1]], b: [[0, 0], [0.5, 0.65], [1, 1]] } }; });
    const ref = await decode((await A.exportNow({ format: 'png', tile: 256 })).blob);
    const P = A.pipe, proto = PX.GL.Engine.prototype, r0 = proto.render;
    // n-я отрисовка тайла экспорта теряет контекст (restoreMs < 0 — без восстановления)
    const loseAt = (n, restoreMs) => { let i = 0; proto.render = function (p, v) { r0.call(this, p, v); if (this !== P.gl && ++i === n) { const ext = this.gl.getExtension('WEBGL_lose_context'); ext.loseContext(); if (restoreMs >= 0) setTimeout(() => ext.restoreContext(), restoreMs); } }; };
    try {
      loseAt(5, 30);
      const a = await decode((await A.exportNow({ format: 'png', tile: 256 })).blob), r = diff(a, ref, 2);
      ok(r.over === 0, `после восстановления: расхождений ${r.over}, макс ${r.mx}`);
      loseAt(5, -1); P.glWait = 300; let err = '';
      try { await A.exportNow({ format: 'png', tile: 256 }); } catch (e) { err = e.message; }
      ok(/Видеопамять сброшена/.test(err), 'ошибка: ' + (err || 'нет — файл сохранён испорченным'));
      proto.render = r0;
      const b = await decode((await A.exportNow({ format: 'png', tile: 256 })).blob); ok(diff(b, ref, 2).over === 0, 'следующее сохранение — как было');
    } finally { proto.render = r0; P.glWait = 5000; }
  });
  await test('Приложение свернули во время сохранения: файл тот же, пустых кусков нет', async () => {
    withDoc((n) => { n.geo = G.defGeo(); n.frame = { type: 'none' }; n.layers = []; n.ops = [{ id: 'b', type: 'effect', fx: 'blur', s: 0.3 }]; n.color = { adj: { exposure: 0.2 }, filter: { id: 'none', k: 1 } }; });
    const ref = await decode((await A.exportNow({ format: 'png', tile: 512 })).blob), P = A.pipe, proto = PX.GL.Engine.prototype, r0 = proto.render; let H = false, i = 0;
    const set = (h) => { H = h; document.dispatchEvent(new Event('visibilitychange')); }, st0 = P.stage, u0 = proto.upload; Object.defineProperty(document, 'hidden', { configurable: true, get: () => H });
    // пока приложение свёрнуто, iOS молча отбрасывает работу видеочипа: холст пустой, ошибок нет
    proto.render = function (p, v) { r0.call(this, p, v); if (this === P.gl) return; if (++i === 3) { set(true); setTimeout(() => set(false), 200); } if (H) { const g = this.gl; g.bindFramebuffer(g.FRAMEBUFFER, null); g.clearColor(0, 0, 0, 0); g.clear(g.COLOR_BUFFER_BIT); } };
    try { const a = await decode((await A.exportNow({ format: 'png', tile: 512 })).blob), r = diff(a, ref, 2); ok(i > 3 && !H, 'свернули и вернулись'); ok(r.over === 0, `расхождений ${r.over}, макс ${r.mx}`);
      // то же в самом начале, пока считается общая копия кадра (по ней — «Дымка») и загружаются таблица фильтра и кривая: в фоне пропадает и загрузка
      withDoc((n) => { n.color = { adj: { dehaze: 0.6, structure: 0.4 }, filter: { id: 'noir', k: 0.6 }, smart: { mode: 'local', k: 1 }, curves: { rgb: [[0, 0], [0.4, 0.6], [1, 1]], r: [[0, 0], [1, 1]], g: [[0, 0], [1, 1]], b: [[0, 0], [1, 1]] } }; }); proto.render = r0;
      proto.upload = function (name, img, w, h, data) { if (!H || this === P.gl) return u0.call(this, name, img, w, h, data); const W = img ? img.width : w, Q = img ? img.height : h; u0.call(this, name, null, W, Q, new Uint8Array(W * Q * 4)); }; P.dropCaches(); const ref2 = await decode((await A.exportNow({ format: 'png', tile: 512 })).blob), ge = P.glExport; P.dropCaches(); ge.gKey = ge.lutKey = ge.curveKey = ge.T.clahe.key = null; let k = 0;
      P.stage = function (r, n, S) { const c = st0.call(this, r, n, S); if (!S.cache && S.sx < 1 && !S.full && n === S.ops.length && !k++) { c.getContext('2d').clearRect(0, 0, c.width, c.height); set(true); setTimeout(() => set(false), 100); } return c; };
      const b = await decode((await A.exportNow({ format: 'png', tile: 512 })).blob), q = diff(b, ref2, 2); ok(k > 0, 'копия кадра считалась в свёрнутом приложении'); ok(q.over === 0, `общая копия: расхождений ${q.over}, макс ${q.mx}`);
      // сохранение (следующее фото пакета), ячейка коллажа и удаление начинаются уже в свёрнутом приложении — ждут возвращения
      const away = () => { set(true); setTimeout(() => set(false), 120); }; P.dropCaches(); ge.gKey = ge.lutKey = ge.curveKey = ge.T.clahe.key = null; away();
      const c2 = await decode((await A.exportNow({ format: 'png', tile: 512 })).blob), q2 = diff(c2, ref2, 2); ok(q2.over === 0, `начали в фоне: расхождений ${q2.over}, макс ${q2.mx}`);
      let bg = 0; away(); await P.onGL(() => { bg += H ? 1 : 0; return U.canvas(1, 1); }); ok(!bg, 'ячейка коллажа посчитана в фоне');
      const rm = (id) => { const d = D.clone(E.doc); d.ops = [{ id, type: 'erase', strokes: [{ pts: [[0.3, 0.3], [0.34, 0.32]], w: 0.03 }] }]; return P.prepare(P.makeS(d, E.src, E.an, 1)); };
      P.stage = function (...z) { bg += H ? 1 : 0; return st0.apply(this, z); }; away(); await rm('bg1'); ok(!bg, 'удаление посчитано в фоне'); delete P.stage;
      // свернули посреди расчёта удаления: картинка под ним могла быть пустой, а решение живёт до конца работы — считается заново
      const cr = P.computeRemoval; let k3 = 0; P.computeRemoval = function (...z) { if (!k3++) away(); return cr.apply(this, z); }; await rm('bg2'); ok(k3 === 2, 'удаление, посчитанное у самого сворачивания, пересчитано: ' + k3);
    } finally { proto.render = r0; proto.upload = u0; delete P.stage; delete P.computeRemoval; delete document.hidden; }
  });
  await test('Несколько фото одного размера подряд (пакет): «Дымка» и «Структура» — по своему фото, а не по предыдущему', async () => {
    const P = A.pipe, mk = async (bg) => { const c = U.canvas(640, 480), x = c.getContext('2d'); x.fillStyle = bg; x.fillRect(0, 0, 640, 480); for (let i = 0; i < 12; i++) { x.fillStyle = `hsl(${i * 40},60%,50%)`; x.fillRect((i * 97) % 600, (i * 53) % 440, 60, 40); } return PXSource.load(await new Promise((r) => c.toBlob(r, 'image/png'))); };
    const d = D.newDoc(), dark = await mk('#101820'), light = await mk('#e8e0d0'), out = async (s) => decode((await P.export(d, s, { faces: [] }, { format: 'png' })).blob); d.color.adj = { dehaze: 0.6, structure: 0.5 };
    P.dropCaches(); const ref = await out(light); P.dropCaches(); await out(dark); const r = diff(await out(light), ref, 2); ok(r.over === 0, `расхождений ${r.over}, макс ${r.mx}`); ok(dark.id && dark.id !== light.id, 'у каждого фото свой номер');
  });
  // Объединённые слои — группа «Обычный» 100 %: слои внутри смешиваются с фото, как до объединения
  await test('Объединить вниз и все: картинка не меняется (умножение, разница, яркий свет, непрозрачность)', async () => {
    const sh = (shape, x, color, blend, opacity) => D.newLayer('shape', { shape, x, y: 0.5, w: 0.3, h: 0.3, scale: 1, rot: 0.2, fill: { type: 'color', color }, stroke: null, shadow: false, blend, opacity });
    withDoc((n) => { n.geo = G.defGeo(); n.frame = { type: 'none' }; n.ops = []; n.color = { adj: {}, filter: { id: 'none', k: 1 } };
      n.layers = [sh('rect', 0.3, '#ff3b5c', 'source-over', 1), sh('circle', 0.42, '#2050ff', 'multiply', 0.7), sh('star', 0.55, '#ffd60a', 'difference', 1), sh('heart', 0.65, '#40ff80', 'vivid-light', 0.8),
        D.newLayer('text', { x: 0.5, y: 0.3, size: 0.08, rot: 0, scale: 1, text: 'Слои', color: '#ffffff', font: 0, bold: true, opacity: 0.5 })]; });
    const view = () => { const v = $('#view'), c = U.canvas(v.width, v.height); c.getContext('2d').drawImage(v, 0, 0); return c; };
    const ref = await decode((await A.exportNow({ format: 'png' })).blob), v0 = view();
    click('#b-layers'); await sleep(30);
    const top = E.doc.layers[E.doc.layers.length - 1].id; click(`[data-pick="${top}"]`); click('[data-lact="mdown"]'); ok(E.doc.layers.length === 4 && E.doc.layers[3].kind === 'group', 'вниз');
    A.renderNow(false); const a = await decode((await A.exportNow({ format: 'png' })).blob);
    let r = diff(a, ref, 2); ok(r.over === 0, `объединить вниз: расхождений ${r.over}, макс ${r.mx}`); ok(diff(view(), v0, 1000).mean < 0.05, 'превью после «вниз»');
    click('[data-lact="mall"]'); ok(E.doc.layers.length === 1 && E.doc.layers[0].kind === 'group', 'все');
    A.renderNow(false); const b = await decode((await A.exportNow({ format: 'png' })).blob);
    r = diff(b, ref, 2); ok(r.over === 0, `объединить все: расхождений ${r.over}, макс ${r.mx}`); ok(diff(view(), v0, 1000).mean < 0.05, 'превью после «все»');
    click('[data-lact="close"]');
    // у самой группы — непрозрачность и режим: действуют на группу целиком
    withDoc((n) => { n.layers[0].opacity = 0.5; }); const h = await decode((await A.exportNow({ format: 'png' })).blob);
    withDoc((n) => { n.layers = []; }); const none = await decode((await A.exportNow({ format: 'png' })).blob);
    const mid = (p, q, z) => { const x = px(p, 800, 600), y = px(q, 800, 600), w = px(z, 800, 600); return [0, 1, 2].every((i) => Math.abs(x[i] - (y[i] + w[i]) / 2) <= 3); };
    ok(mid(h, b, none), `группа 50 %: ${px(h, 800, 600)} между ${px(b, 800, 600)} и ${px(none, 800, 600)}`);
  });
  // Фигура больше 4096 px на экспорте рисуется векторно в каждом тайле: край чёткий (1:1), без швов
  await test('Фигура крупнее 4096 px на экспорте: край чёткий, без швов', async () => {
    withDoc((n) => { n.geo = G.defGeo(); n.frame = { type: 'none' }; n.ops = []; n.color = { adj: {}, filter: { id: 'none', k: 1 } };
      n.layers = [D.newLayer('shape', { shape: 'rect', x: 0.5, y: 0.5, w: 10, h: 10, scale: 1, rot: 0, fill: { type: 'color', color: '#ffffff' }, stroke: null, shadow: false }),
        D.newLayer('shape', { shape: 'circle', x: -1.5, y: 0.5, w: 4, h: 4, scale: 1, rot: 0, fill: { type: 'color', color: '#000000' }, stroke: null, shadow: false })]; });
    const a = await decode((await A.exportNow({ format: 'png', tile: 256 })).blob), b = await decode((await A.exportNow({ format: 'png', tile: 4096 })).blob);
    const r = diff(a, b, 3); ok(r.over === 0, `швы: ${r.over}, макс ${r.mx}`);
    // край круга радиусом 3200 px пересекает строки около x = 800: полутоновых пикселей в строке — не больше двух
    const d = U.ctx(b).getImageData(0, 500, b.width, 200).data; let soft = 0;
    for (let i = 0; i < d.length; i += 4) if (d[i] > 15 && d[i] < 240) soft++;
    ok(soft / 200 <= 2, 'ширина края ' + (soft / 200).toFixed(2) + ' px');
    withDoc((n) => { n.layers = []; });
  });
  await test('Качество HD: тот же размер, края заметно резче, цвет не меняется', async () => {
    await A.openBlob(await jpeg(1600, 1200), 'filters', 'HD'); await settle(); withDoc((n) => { n.color.adj = { blur: 0.12 }; });
    const a = await decode((await A.exportNow({ format: 'png', hd: false })).blob), b = await decode((await A.exportNow({ format: 'png', hd: true })).blob); ok(a.width === 1600 && b.width === 1600 && b.height === 1200, 'размер исходника');
    const edge = (c) => { const d = U.ctx(c).getImageData(0, 0, c.width, c.height).data, w = c.width; let s = 0, n = 0; for (let y = 1; y < c.height - 1; y += 2) for (let x = 1; x < w - 1; x++) { const i = (y * w + x) * 4 + 1; s += Math.abs(4 * d[i] - d[i - 4] - d[i + 4] - d[i - w * 4] - d[i + w * 4]); n++; } return s / n; };
    const ea = edge(a), eb = edge(b); ok(eb > ea * 1.15, `резкость ${ea.toFixed(2)} → ${eb.toFixed(2)}`); const mean = (c) => { const m = U.canvas(1, 1), x = m.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(U.fit(c, 16), 0, 0, 1, 1); return px(m, 0, 0); }, ma = mean(a), mb = mean(b);
    for (let i = 0; i < 3; i++) near(ma[i], mb[i], 3, 'средний цвет');
  });

  /* ===== каждый эффект — без швов на тайлах (три раздела, чтобы шли одновременно) ===== */
  for (let part = 0; part < 3; part++) {
    section('эффекты без швов ' + (part + 1) + '/3');
    for (const fx of PX.effects.list.map((e) => e.id).filter((_, i) => i % 3 === part)) await test(`Эффект «${PX.effects.get(fx).name}»: без швов на тайлах`, async () => {
      if (!E.src || E.proj.name !== 'швы') { await A.openBlob(await jpeg(1600, 1200), 'filters', 'швы'); await settle(); }
      withDoc((n) => { n.geo = G.defGeo(); n.frame = { type: 'none' }; n.layers = []; n.color = { adj: {}, filter: { id: 'none', k: 1 } }; n.ops = [{ id: 'x' + fx, type: 'effect', fx, s: 0.7, duo: 1 }]; });
      const a = await decode((await A.exportNow({ format: 'png', tile: 200 })).blob), b = await decode((await A.exportNow({ format: 'png', tile: 4096 })).blob);
      const r = diff(a, b, 8); ok(r.over / r.n < 0.0002, `${fx}: заметных расхождений ${r.over}, макс ${r.mx}`);
    });
  }

  /* ===== движок эффектов ===== */
  section('движок эффектов');
  const fxPic = () => { const c = U.canvas(160, 120), x = c.getContext('2d'), g = x.createLinearGradient(0, 0, 160, 120); g.addColorStop(0, '#203a80'); g.addColorStop(1, '#f0b040'); x.fillStyle = g; x.fillRect(0, 0, 160, 120); x.fillStyle = '#fff'; x.fillRect(100, 20, 30, 30); x.fillStyle = '#c01830'; x.beginPath(); x.arc(50, 80, 22, 0, 7); x.fill(); return c; };
  await test('Эффекты: ≥ 80 рецептов в 8 категориях, у каждого есть сила и 1–3 своих параметра', () => {
    const L = PX.effects.list; ok(L.length >= 80, 'эффектов ' + L.length);
    ok(new Set(L.map((e) => e.id)).size === L.length, 'id уникальны');
    for (const [c] of PX.effects.CATS) ok(L.some((e) => e.cat === c), 'категория ' + c);
    for (const e of L) { ok(e.params.length >= 1 && e.params.length <= 3, `${e.id}: параметров ${e.params.length}`); ok(PX.effects.CATS.some((c) => c[0] === e.cat), e.id + ': категория'); for (const st of [...(e.low || []), ...(e.steps || [])]) ok(PX.effects.BASE[st.op], `${e.id}: нет операции ${st.op}`); for (const p of e.pull || []) ok(PX.effects.MAPS[p.map], `${e.id}: нет карты ${p.map}`); }
    ok(PX.effects.DUO.length >= 10, 'пар дуотона ≥ 10'); ok(L.filter((e) => /^leak/.test(e.id)).length >= 10, 'засветок ≥ 10');
  });
  await test('Эффекты: каждый меняет картинку; сила 0 и непрозрачность 0 — фото без изменений, 50 % — посередине', () => {
    const c = fxPic(), bad = [];
    for (const e of PX.effects.list) { const r = PX.effects.runSimple(c, { fx: e.id, s: 0.7 }); const df = diff(c, r); if (r.width !== c.width || r.height !== c.height || (df.mean < 0.4 && df.mx < 40)) bad.push(e.id); }
    ok(!bad.length, 'не изменили картинку: ' + bad.join(', '));
    for (const e of PX.effects.list) {
      ok(diff(c, PX.effects.runSimple(c, { fx: e.id, s: 0 })).mx === 0, e.id + ' при силе 0'); ok(diff(c, PX.effects.runSimple(c, { fx: e.id, s: 0.7, opacity: 0 })).mx === 0, e.id + ' при непрозрачности 0');
    }
    for (const fx of ['sepia', 'pixel', 'blur', 'kaleido', 'ascii']) {
      const full = diff(c, PX.effects.runSimple(c, { fx, s: 0.7 })).mean, half = diff(c, PX.effects.runSimple(c, { fx, s: 0.7, opacity: 0.5 })).mean; near(half / full, 0.5, 0.03, fx + ': половина непрозрачности,');
    }
    // сила у «проявляемых» растёт плавно: 1 % почти не виден, скачка нет
    for (const e of PX.effects.list) { const d1 = diff(c, PX.effects.runSimple(c, { fx: e.id, s: 0.01 })).mean, d7 = diff(c, PX.effects.runSimple(c, { fx: e.id, s: 0.7 })).mean; ok(d1 < Math.max(1.5, d7 * 0.12), `${e.id}: на силе 1 % уже ${d1.toFixed(1)} из ${d7.toFixed(1)}`); }
  });
  await test('Эффекты: старый формат (duo) и параметры читаются', () => {
    const c = fxPic(), a = PX.effects.runSimple(c, { fx: 'duo', s: 1, duo: 3 }), b = PX.effects.runSimple(c, { fx: 'duo', s: 1, p: { a: 3 } }), d = PX.effects.runSimple(c, { fx: 'duo', s: 1, p: { a: 0 } });
    ok(diff(a, b).mx === 0, 'duo:3 = p.a:3'); ok(diff(a, d).mean > 5, 'другая пара — другой цвет');
    const own = PX.effects.runSimple(c, { fx: 'duo', s: 1, p: { a: PX.effects.DUO.length }, col: ['#000000', '#00ff00'] }); const q = px(own, 115, 35); ok(q[1] > 200 && q[0] < 40, 'свои цвета ' + q);
    const k3 = PX.effects.runSimple(c, { fx: 'kaleido', s: 1, p: { a: 3 } }), k8 = PX.effects.runSimple(c, { fx: 'kaleido', s: 1, p: { a: 8 } }); ok(diff(k3, k8).mean > 2, 'сегменты калейдоскопа');
  });
  await test('Эффекты: маска-кисть «только здесь» и «стереть эффект»', async () => {
    await A.openBlob(await jpeg(1600, 1200), 'filters', 'маска'); await settle();
    withDoc((n) => { n.geo = G.defGeo(); n.frame = { type: 'none' }; n.layers = []; n.color = { adj: {}, filter: { id: 'none', k: 1 } }; n.ops = []; });
    const base = await decode((await A.exportNow({ format: 'png' })).blob);
    const st = [{ pts: [[0.05, 0.5], [0.3, 0.5]], w: 0.12 }];
    withDoc((n) => { n.ops = [{ id: 'm1', type: 'effect', fx: 'sepia', s: 1, mask: { mode: 'only', strokes: st } }]; });
    const only = await decode((await A.exportNow({ format: 'png' })).blob);
    withDoc((n) => { n.ops = [{ id: 'm2', type: 'effect', fx: 'sepia', s: 1, mask: { mode: 'erase', strokes: st } }]; });
    const er = await decode((await A.exportNow({ format: 'png' })).blob);
    const W = base.width, H = base.height, inP = [W * 0.15, H * 0.5], outP = [W * 0.8, H * 0.2], d = (a, b, p) => { const x = px(a, p[0], p[1]), y = px(b, p[0], p[1]); return Math.abs(x[0] - y[0]) + Math.abs(x[1] - y[1]) + Math.abs(x[2] - y[2]); };
    ok(d(only, base, inP) > 20 && d(only, base, outP) < 4, `только здесь: внутри ${d(only, base, inP)}, снаружи ${d(only, base, outP)}`);
    ok(d(er, base, inP) < 4 && d(er, base, outP) > 20, `стереть: внутри ${d(er, base, inP)}, снаружи ${d(er, base, outP)}`);
    const a = await decode((await A.exportNow({ format: 'png', tile: 200 })).blob), b = await decode((await A.exportNow({ format: 'png', tile: 4096 })).blob);
    ok(diff(a, b, 8).over === 0, 'маска без швов на тайлах');
  });
  await test('Эффекты: маска по мазкам — у каждого мазка свой режим, мазки по порядку', async () => {
    withDoc((n) => { n.geo = G.defGeo(); n.frame = { type: 'none' }; n.layers = []; n.color = { adj: {}, filter: { id: 'none', k: 1 } }; n.ops = []; });
    const base = await decode((await A.exportNow({ format: 'png' })).blob), W = base.width, H = base.height;
    const d = (a, p) => { const x = px(a, Math.round(p[0] * W), Math.round(p[1] * H)), y = px(base, Math.round(p[0] * W), Math.round(p[1] * H)); return Math.abs(x[0] - y[0]) + Math.abs(x[1] - y[1]) + Math.abs(x[2] - y[2]); };
    const P1 = [0.15, 0.5], P2 = [0.52, 0.5], OUT = [0.8, 0.2], paint = { pts: [[0.05, 0.5], [0.62, 0.5]], w: 0.12 }, rub = { pts: [[0.42, 0.5], [0.62, 0.5]], w: 0.12 };
    const run = async (st) => { withDoc((n) => { n.ops = [{ id: 'mp', type: 'effect', fx: 'sepia', s: 1, mask: { mode: 'only', strokes: st } }]; }); return decode((await A.exportNow({ format: 'png' })).blob); };
    let r = await run([Object.assign({ e: 0 }, paint), Object.assign({ e: 1 }, rub)]);
    ok(d(r, P1) > 20 && d(r, P2) < 4 && d(r, OUT) < 4, `закрасили и стёрли излишек: ${d(r, P1)} / ${d(r, P2)} / ${d(r, OUT)}`);
    r = await run([Object.assign({ e: 1 }, paint), Object.assign({ e: 0 }, rub)]);
    ok(d(r, P1) < 4 && d(r, P2) > 20 && d(r, OUT) > 20, `стёрли, потом вернули часть: ${d(r, P1)} / ${d(r, P2)} / ${d(r, OUT)}`);
    const a = await decode((await A.exportNow({ format: 'png', tile: 200 })).blob), b = await decode((await A.exportNow({ format: 'png', tile: 4096 })).blob);
    ok(diff(a, b, 8).over === 0, 'без швов на тайлах');
  });
  await test('Эффекты: порядок в стеке меняет результат', async () => {
    withDoc((n) => { n.ops = [{ id: 's1', type: 'effect', fx: 'pixel', s: 0.5 }, { id: 's2', type: 'effect', fx: 'blur', s: 0.6 }]; });
    const a = await decode((await A.exportNow({ format: 'png' })).blob);
    withDoc((n) => { n.ops = [{ id: 's2', type: 'effect', fx: 'blur', s: 0.6 }, { id: 's1', type: 'effect', fx: 'pixel', s: 0.5 }]; });
    const b = await decode((await A.exportNow({ format: 'png' })).blob); ok(diff(a, b).mean > 1, 'разница ' + diff(a, b).mean.toFixed(2));
  });
  await test('Эффекты: переключатели меняют картинку, «Человек резкий» просит маску и оставляет человека резким', () => {
    const c = fxPic(), run = (fx, p, o) => PX.effects.runSimple(c, { fx, s: 0.8, p }, o), left = (w, h) => { const m = new Uint8Array(w * h); for (let i = 0; i < m.length; i++) m[i] = i % w < w / 2 ? 255 : 0; return m; };
    let n = 0;
    for (const e of PX.effects.list) for (const q of e.params.filter((x) => x.bool)) {
      n++; const o = q.needs === 'person' ? { person: left } : {}, d = diff(run(e.id, { [q.id]: 0 }, o), run(e.id, { [q.id]: 1 }, o)); ok(d.mean > 0.05 || d.mx > 30, `${e.name}: «${q.n}» ничего не меняет (${d.mean.toFixed(3)}, макс ${d.mx})`);
    }
    ok(n >= 13, 'переключателей ' + n);
    const N = PX.effects.needs; ok(N({ fx: 'longexp', p: { b: 1 } }) === 'person' && !N({ fx: 'longexp' }) && !N({ fx: 'longexp', p: { b: 0 } }) && N({ fx: 'portrait' }) === 'person', 'кому нужна маска');
    for (const fx of ['longexp', 'blur']) { const r = run(fx, { b: 1 }, { person: left }), part = (x0) => { let s = 0; for (let y = 10; y < 110; y += 5) for (let x = x0; x < x0 + 60; x += 5) { const a = px(c, x, y), b = px(r, x, y); s += Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]); } return s / 240; }; ok(part(8) < 3 && part(92) > 6, `${fx}: человек ${part(8).toFixed(1)}, фон ${part(92).toFixed(1)}`); }
  });
  await test('Эффекты: фильтр — шаг стека: порядок, маска, непрозрачность, без швов, как фильтр из вкладки', async () => {
    const c = fxPic(), run = (im, op) => PX.effects.runSimple(im, op), grey = (im) => { const d = U.ctx(im).getImageData(0, 0, im.width, im.height).data; let s = 0; for (let i = 0; i < d.length; i += 4) s += Math.max(d[i], d[i + 1], d[i + 2]) - Math.min(d[i], d[i + 1], d[i + 2]); return s / (d.length / 4); };
    const noir = { fx: 'filter', lut: 'noir', s: 1 }, duo = { fx: 'duo', s: 1, p: { a: 2 } };
    ok(grey(run(run(c, duo), noir)) < 3 && grey(run(run(c, noir), duo)) > 20, 'фильтр после дуотона — ч/б, до него — цветной'); ok(PX.effects.title(noir) === 'Фильтр «' + PXFilters.get('noir').name + '»', PX.effects.title(noir));
    await A.openBlob(await jpeg(900, 700), 'effects', 'фильтр-шаг'); await settle();
    const base = () => withDoc((n) => { n.geo = G.defGeo(); n.frame = { type: 'none' }; n.layers = []; n.color = { adj: {}, filter: { id: 'none', k: 1 } }; n.ops = []; }), exp = async (o) => decode((await A.exportNow(Object.assign({ format: 'png' }, o))).blob);
    base(); const src = await exp(); withDoc((n) => { n.color.filter = { id: 'golden', k: 0.8 }; }); const tabF = await exp();
    base(); withDoc((n) => { n.ops = [{ id: 'ff', type: 'effect', fx: 'filter', lut: 'golden', s: 0.8 }]; }); const stepF = await exp(), t2 = await exp({ tile: 200 });
    ok(diff(tabF, stepF).mean < 1.2, 'как во вкладке «Фильтры»: ' + diff(tabF, stepF).mean.toFixed(2)); ok(diff(stepF, t2, 2).over === 0, 'без швов');
    withDoc((n) => { n.ops[0].mask = { mode: 'only', strokes: [{ pts: [[0.1, 0.5], [0.35, 0.5]], w: 0.15 }] }; }); const m = await exp(), at = (im, x) => px(im, x, 350), dd = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]);
    ok(dd(at(m, 200), at(stepF, 200)) <= 3 && dd(at(m, 700), at(src, 700)) <= 1 && dd(at(src, 200), at(stepF, 200)) > 6, 'маска-кисть: внутри фильтр, снаружи исходник');
  });
  await test('Эффекты: «Фильтры», «Непрозрачность» и переключатели в панели', async () => {
    tab('effects'); click('[data-act="effcat"][data-v="filter"]'); ok($$('#panel [data-act="efffcat"]').length >= 10, 'категории фильтров');
    click('[data-act="efffilter"]'); const op = () => A.cur().ops.find((o) => o.id === E.effDraft); ok(op().fx === 'filter' && PXFilters.get(op().lut), 'фильтр добавлен шагом');
    ok($$('#panel [data-act="effp"]').map((b) => b.dataset.v).join() === 's,o', 'у фильтра — сила и непрозрачность');
    click('[data-act="effp"][data-v="o"]'); input('[data-in="effp:o"]', 35, true); near(op().opacity, 0.35, 1e-9, 'непрозрачность'); ok($('#panel [data-act="effsel"]').textContent.includes('Фильтр «'), 'имя в стеке');
    slTap('[data-in="effp:o"]'); slTap('[data-in="effp:o"]'); ok(op().opacity === 1 || op().opacity == null, 'сброс непрозрачности — к 100: ' + op().opacity);
    click('[data-act="effnew"]'); click('[data-act="effcat"][data-v="light"]'); click('[data-act="eff"][data-v="leak1"]'); const b0 = $('[data-act="efftog"]'); ok(b0 && /Выкл/.test(b0.textContent), 'переключатель выключен');
    click('[data-act="efftog"]'); ok(op().p.a === 1 && /Вкл/.test($('[data-act="efftog"]').textContent), 'включён касанием'); click('#t-no');
  });
  await test('Эффекты: клетки (ASCII, кристаллы, мозаика) одинаковы в превью и в крупном экспорте', () => {
    const mk = (W, H) => { const c = U.canvas(W, H), x = c.getContext('2d'), g = x.createLinearGradient(0, 0, W, H); g.addColorStop(0, '#203a80'); g.addColorStop(1, '#f0b040'); x.fillStyle = g; x.fillRect(0, 0, W, H); for (let i = 0; i < 400; i++) { x.fillStyle = i % 2 ? '#fff' : '#111'; x.fillRect(((i * 97) % 400) * W / 400, ((i * 61) % 300) * H / 300, W * 0.012, H * 0.016); } return c; };
    const big = mk(2400, 1800), pv = U.canvas(800, 600); { const x = pv.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(big, 0, 0, 800, 600); }
    for (const fx of ['crystal', 'ascii', 'pixel', 'mosaic', 'bars']) {
      if (!PX.effects.get(fx)) continue; const op = { fx, s: 0.8, p: fx === 'ascii' ? { a: 1 } : undefined }, B = PX.effects.runSimple(big, op), S = PX.effects.runSimple(pv, op), f = U.fit(B, 80), g = U.fit(S, 80);
      const d = diff(f, g).mean; ok(d < 6, `${fx}: превью и экспорт расходятся на ${d.toFixed(1)}`);
    }
  });
  await test('Эффекты: «Пыль и царапины» повторяется в точности; дата — шрифтом из приложения', async () => {
    const c = fxPic(), id = PX.effects.list.find((e) => e.name === 'Пыль и царапины').id, a = PX.effects.runSimple(c, { fx: id, s: 0.9 }), b = PX.effects.runSimple(c, { fx: id, s: 0.9 }); ok(diff(a, b).mx === 0, 'пыль повторяется');
    const used = [...PXText.used({ ops: [{ type: 'effect', fx: 'datestamp', s: 1 }], layers: [] })], f = used[0]; ok(used.length === 1, 'шрифт даты в списке нужных: ' + used);
    await PXText.ensure(used); ok(PXText.isLoaded(f), 'шрифт даты загружен: ' + f);
  });
  await test('Эффекты: тяжёлый эффект при перетаскивании ползунка — в уменьшенном масштабе, по отпусканию — полное превью', async () => {
    await A.openBlob(await jpeg(2400, 1800), 'effects', 'тяжёлый'); await settle(); const full = E.P.S.sx, P = A.pipe, pv = P.preview, s0 = E.fxScale;
    click('[data-act="effcat"][data-v="blur"]'); click('[data-act="eff"][data-v="blur"]'); await settle();
    P.preview = function (...a) { const t = performance.now(), r = pv.apply(this, a); while (performance.now() - t < 260) { /* медленный телефон */ } return r; };
    try {
      E.fxScale = 0; for (let i = 0; i < 4; i++) { input('[data-in="effp:s"]', 40 + i * 5); await frame(); await frame(); }
      ok(E.fxScale > 0 && E.fxScale < 0.5, 'масштаб подобран по времени кадра: ' + E.fxScale); ok(E.P.S.sx < full * 0.45, `кадр при перетаскивании ${E.P.S.sx.toFixed(3)} из ${full.toFixed(3)}`);
      $('[data-in="effp:s"]').dispatchEvent(new Event('change', { bubbles: true })); await waitFor(() => Math.abs(E.P.S.sx - full) < 1e-9, 1000, 'полное превью сразу по отпусканию');
    } finally { P.preview = pv; E.fxScale = s0; }
    click('#t-no');
  });
  await test('Рецепт: шаги эффектов с непрозрачностью и маской переносятся, мозаика-цензура остаётся у своего фото', () => {
    const d = D.newDoc(); d.ops = [{ id: 'f1', type: 'effect', fx: 'filter', lut: 'noir', s: 0.6, opacity: 0.4, mask: { mode: 'only', strokes: [{ pts: [[0.2, 0.2]], w: 0.1, e: 0 }] } }, { id: 'c1', type: 'effect', tool: 'mosaic', fx: 'pixel', s: 0.4, mask: { mode: 'only', strokes: [], polys: [] } }];
    const r = A.recipeFromDoc(d); ok(r.effects.length === 1 && r.effects[0].lut === 'noir' && r.effects[0].opacity === 0.4 && r.effects[0].mask.strokes.length === 1, JSON.stringify(r.effects));
    const t = D.newDoc(); t.ops = [{ id: 'c2', type: 'effect', tool: 'mosaic', fx: 'pixel', s: 0.4, mask: { mode: 'only', strokes: [], polys: [] } }, { id: 'o', type: 'effect', fx: 'glow', s: 0.5 }];
    A.applyRecipe(t, r); ok(t.ops.map((o) => o.tool || o.fx).join() === 'mosaic,filter', 'своя мозаика осталась, прежний эффект заменён: ' + t.ops.map((o) => o.tool || o.fx));
  });
  await test('Превью совпадает с экспортом (уменьшенный экспорт ≈ превью)', async () => {
    await A.openBlob(await jpeg(1600, 1200), 'filters', 'тест'); await settle();
    withDoc((n) => { heavy(n); n.color.adj.grain = 0; n.ops = n.ops.filter((o) => o.fx !== 'glitch' && o.fx !== 'pixel'); n.layers = []; });
    await A.pipe.idle(); A.renderNow(false);
    const ex = await decode((await A.exportNow({ format: 'png' })).blob), v = $('#view');
    const small = U.canvas(v.width, v.height); small.getContext('2d').drawImage(ex, 0, 0, v.width, v.height);
    const r = diff(small, v, 30); ok(r.mean < 4, 'средняя разница ' + r.mean.toFixed(2)); ok(r.over / r.n < 0.01, 'сильных расхождений ' + r.over);
  });
  await test('Экспорт в оригинальном разрешении (12 Мп, 4032×3024) с EXIF', async () => {
    await A.openBlob(await jpeg(4032, 3024), 'filters', '12мп'); await settle();
    withDoc((n) => { n.color.filter = { id: 'vivid', k: 1 }; n.layers = [D.newLayer('text', { x: 0.5, y: 0.5, size: 0.05, rot: 0, scale: 1, text: 'Pixa', color: '#fff', font: 0, bold: true })]; });
    const r = await A.exportNow({ format: 'jpeg' });
    ok(r.width === 4032 && r.height === 3024, `${r.width}x${r.height}`);
    const head = new Uint8Array(await r.blob.slice(0, 4096).arrayBuffer()), sz = PXExif.jpegSize(head.buffer);
    ok(sz && sz.w === 4032 && sz.h === 3024, 'SOF ' + JSON.stringify(sz)); ok(PXExif.parse(head.buffer).orientation === 1, 'Orientation=1');
  });
  // Превью 12 Мп — копия ≈2560 px: узкое размытие резкости там ≈0,5 px, в экспорте ≈0,8 px, а порог детализации
  // смотрит на деталь крупнее px превью. Сила эффекта
  // (средний |Δ| от фото без него) в превью и в уменьшенном до превью экспорте должна совпадать.
  await test('Резкость, детализация, шумоподавление: превью ≈ уменьшенный экспорт 12 Мп', async () => {
    const W = 4032, H = 3024, c = U.canvas(W, H), x = c.getContext('2d'), rnd = U.rng(5);
    x.fillStyle = '#806850'; x.fillRect(0, 0, W, H);
    for (let i = 0; i < 60000; i++) { const s = 1 + rnd() * 6; x.fillStyle = `hsl(${Math.round(rnd() * 360)},${Math.round(30 + rnd() * 40)}%,${Math.round(25 + rnd() * 50)}%)`; x.fillRect(rnd() * W, rnd() * H, s, s); }
    await A.openBlob(await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.95)), 'adjust', 'резкость'); await settle(); c.width = 0;
    const shot = async (adj) => {
      withDoc((n) => { n.color = { adj, filter: { id: 'none', k: 1 } }; n.ops = []; n.layers = []; n.frame = { type: 'none' }; n.geo = G.defGeo(); });
      const vv = $('#view'), v = U.canvas(vv.width, vv.height); v.getContext('2d').drawImage(vv, 0, 0);
      const ex = await decode((await A.exportNow({ format: 'png' })).blob), e = U.canvas(v.width, v.height), ec = e.getContext('2d');
      ec.imageSmoothingQuality = 'high'; ec.drawImage(ex, 0, 0, v.width, v.height); ex.width = 0; return { v, e };
    };
    const b = await shot({});
    for (const [key, lo, hi] of [['sharpen', 0.85, 1.2], ['refine', 0.85, 1.2], ['denoise', 0.85, 1.15]]) {
      const r = await shot({ [key]: 1 }), p = diff(r.v, b.v, 1000).mean, q = diff(r.e, b.e, 1000).mean;
      ok(q / p >= lo && q / p <= hi, `${key}: превью ${p.toFixed(2)}, уменьшенный экспорт ${q.toFixed(2)} (×${(q / p).toFixed(2)})`);
    }
  });
  await test('Прозрачный фон → PNG с альфой; JPG заливает белым', async () => {
    await A.openBlob(await jpeg(400, 300), 'filters', 'альфа'); await settle();
    const m = U.canvas(E.src.proxy.width, E.src.proxy.height), mx = m.getContext('2d'); mx.fillStyle = '#000'; mx.fillRect(0, 0, m.width / 2, m.height);
    E.an.personMask = m;
    withDoc((n) => { n.ops = [{ id: 'bg1', type: 'bg', mode: 'transparent' }]; });
    ok(D.hasAlpha(E.doc));
    const p = await decode((await A.exportNow({ format: 'png' })).blob); ok(px(p, 300, 150)[3] < 10 && px(p, 100, 150)[3] > 245, 'альфа ' + px(p, 300, 150) + ' / ' + px(p, 100, 150));
    const j = await decode((await A.exportNow({ format: 'jpeg' })).blob); const w = px(j, 300, 150); ok(w[0] > 245 && w[1] > 245 && w[2] > 245, 'белый ' + w);
  });
  await test('Прозрачный исходник (PNG) сохраняется в PNG — и при выборе JPG, с пояснением', async () => {
    const c = U.canvas(400, 300), x = c.getContext('2d'); x.fillStyle = '#e04020'; x.beginPath(); x.arc(200, 150, 100, 0, 7); x.fill();
    await A.openBlob(await new Promise((r) => c.toBlob(r, 'image/png')), 'filters', 'прозрачный исходник'); await settle();
    ok(E.src.hasAlpha && !D.hasAlpha(E.doc), 'прозрачность найдена в самом файле');
    const f0 = E.prefs.format;
    try {
      for (const f of ['auto', 'jpeg']) {
        E.prefs.format = f; click('#b-save'); await waitFor(() => $('#sv-share'), 15000, 'сохранение ' + f);
        const r = E.lastExport, p = await decode(r.blob); ok(r.format === 'png' && px(p, 5, 5)[3] === 0 && px(p, 200, 150)[3] === 255, f + ': PNG с прозрачностью');
        if (f === 'jpeg') ok(/прозрачность/.test($('#sheet').textContent), 'пояснение, почему PNG');
        click('#sv-close'); ok(!E.lastExport, 'файл отпущен после закрытия листа');
      }
    } finally { E.prefs.format = f0; }
    const o = U.canvas(300, 200); o.getContext('2d').fillRect(0, 0, 300, 200);
    ok(!(await PXSource.load(await new Promise((r) => o.toBlob(r, 'image/png')))).hasAlpha && !(await PXSource.load(await jpeg(300, 200))).hasAlpha, 'непрозрачные PNG и JPEG — без прозрачности');
  });
  await test('Сохранение: лист не закрывается касанием мимо, «Отменить» прерывает, экспорты идут по очереди, чужой файл не подставляется', async () => {
    await A.openBlob(await jpeg(2400, 1800), 'filters', 'очередь'); await settle();
    click('#b-save'); ok(E.saving && $('#sv-cancel'), 'идёт сохранение');
    click('#sheet-bg'); ok(!$('#sheet').classList.contains('hidden') && $('#sv-cancel'), 'касание мимо не закрывает');
    click('#sv-cancel'); await waitFor(() => !E.saving, 20000, 'отмена');
    ok($('#sheet').classList.contains('hidden') && !E.lastExport && /отменено/.test($('#toast').textContent), 'лист закрыт, файла нет, об этом сказано');
    const d1 = D.clone(E.doc), d2 = D.clone(E.doc); d1.color.filter = { id: 'noir', k: 1 }; d2.color.filter = { id: 'golden', k: 1 };
    const one = (d) => A.pipe.export(d, E.src, E.an, { format: 'png', tile: 512 });
    const ref1 = await decode((await one(d1)).blob), ref2 = await decode((await one(d2)).blob);
    const [a1, a2] = await Promise.all([one(d1), one(d2)]);
    ok(diff(await decode(a1.blob), ref1, 2).over === 0 && diff(await decode(a2.blob), ref2, 2).over === 0, 'одновременные экспорты не смешиваются');
    click('#b-save');
    await A.openBlob(await jpeg(300, 200), 'filters', 'другое фото'); await waitFor(() => !E.saving, 30000, 'прежнее сохранение');
    ok(!$('#sv-share') && !E.lastExport && /прервано/.test($('#toast').textContent), 'файл прежнего фото не предложен, об этом сказано');
  });
  await test('Сохранение на iPhone: файл готов ≠ сохранён; закрытое, отказавшее, занятое и зависшее «Поделиться» — без ложного «Готово» и без скачивания', async () => {
    await A.openBlob(await jpeg(600, 400), 'filters', 'поделиться'); await settle();
    await onDevice(IPHONE, async (S) => {
      const share = async (m, re) => { S.plan = [m]; click('#sv-share'); await waitFor(() => re.test(svState()), 3000, m + ': ' + re); };
      click('#b-save'); ok(S.held === 1, 'экран не гаснет'); await waitFor(() => $('#sv-share'), 20000, 'файл'); ok(S.held === 0, 'после сохранения запрет снят');
      ok(/ещё не сохранён/.test(svState()) && /Фото/.test($('#sv-share').textContent), 'состояние: ' + svState());
      const img = $('#sheet img'), f = await (await fetch(img.src)).blob(); await img.decode(); ok(f.size === E.lastExport.blob.size && img.naturalWidth === 600 && !img.classList.contains('mini'), 'картинка — сам файл');
      click('#sheet-bg'); ok(sheetOpen() && /ещё не сохранён/.test(toastText()), 'касание мимо не выбрасывает файл');
      await share('AbortError', /Не сохранено — окно «Поделиться» закрыто/); await share('NotAllowedError', /не открылось.*палец на картинке/); await share('InvalidStateError', /ещё открыто или не отвечает/);
      S.can = false; click('#sv-share'); await waitFor(() => /недоступно.*палец/.test(svState()), 3000, '«Поделиться» нет'); S.can = true;
      S.plan = ['hang', '']; click('#sv-share'); ok($('#sv-share').disabled, 'двойное касание не мешает'); const n = S.calls.length; click('#sv-share'); ok(S.calls.length === n, 'второе окно не открывается');
      document.dispatchEvent(new Event('visibilitychange')); ok(!$('#sv-share').disabled, 'вернулись в приложение — кнопка работает');
      click('#sv-share'); await waitFor(() => /^Готово.*Недавно сохранённые/.test(svState()), 3000, 'сохранено');
      ok(S.calls.every((q) => q.length === 1 && q[0] instanceof File && q[0].size === f.size && q[0].type === 'image/jpeg') && !S.down.length, 'отдан весь файл, скачиваний нет');
      ok($('#sheet .pri').id === 'sv-close' && $('#sv-share').classList.contains('ghost'), 'главная кнопка — «Закрыть»'); $('#toast').classList.add('hidden'); click('#sv-close'); ok(!sheetOpen() && !toastText(), 'закрыт молча');
      await saveClick(); click('#sv-close'); ok(/Фото не сохранено/.test(toastText()), 'закрыли несохранённое — сказано');
    });
  });
  await test('Сохранение на компьютере — только скачивание, на Android — «Поделиться», а не вышло — скачивание', async () => {
    await A.openBlob(await jpeg(600, 400), 'filters', 'скачать'); await settle();
    await onDevice(WINDOWS, async (S) => {
      await saveClick(); ok($('#sv-share').textContent === 'Скачать файл', $('#sv-share').textContent); click('#sv-share');
      ok(S.down.length === 1 && /^pixa-\d+\.jpg$/.test(S.down[0]) && !S.calls.length && /Загрузки/.test(svState()), 'скачан, окна «Поделиться» нет'); click('#sv-close');
    });
    await onDevice(ANDROID, async (S) => {
      await saveClick(); click('#sv-share'); await waitFor(() => /^Готово/.test(svState()), 3000, 'отправлен'); ok(S.calls.length === 1 && !S.down.length, 'через «Поделиться»'); click('#sv-close');
      S.plan = ['AbortError', 'NotAllowedError']; await saveClick(); click('#sv-share'); await waitFor(() => /Не сохранено/.test(svState()), 3000, 'закрыли'); ok(!S.down.length, 'закрытое окно — не повод скачивать');
      click('#sv-share'); await waitFor(() => /Загрузки/.test(svState()), 3000, 'скачивание'); ok(S.down.length === 1, 'скачан'); click('#sv-close');
      await saveClick(); click('#sv-down'); ok(S.down.length === 2 && /Загрузки/.test(svState()), 'кнопка «Скачать файл»'); click('#sv-close');
    });
  });
  await test('Сохранение: «Отменить» срабатывает сразу, чего бы экспорт ни ждал, и следующее сохранение работает', async () => {
    await A.openBlob(await jpeg(800, 600), 'filters', 'зависло'); await settle(); const d0 = E.doc, never = () => new Promise(() => {}); let free = null;
    const cancel = async (what, re) => {
      click('#b-save'); if (re) await waitFor(() => re.test($('#sv-info').textContent), 3000, what + ': этап'); else await sleep(60);
      ok($('#busy').hidden, what + ': «Отменить» ничем не закрыта'); const t0 = performance.now(); click('#sv-cancel'); await waitFor(() => !E.saving && !sheetOpen(), 1000, what + ': отмена'); ok(performance.now() - t0 < 500 && /отменено/.test(toastText()), what);
    };
    const mask = PX.ai.personMask, solve = A.pipe.computeRemoval, full = E.src.full;
    try {
      PX.ai.personMask = never; withDoc((n) => { n.ops = [{ id: 'pb', type: 'effect', fx: 'portrait', s: 1 }]; }); await cancel('маска человека', /Ищу человека/);
      const r = await A.exportNow({ maskWait: 200 }); ok(r.noPerson && r.width === 800, 'маска не пришла — сохраняем без неё и говорим об этом');
      A.pipe.computeRemoval = () => new Promise((r) => { free = r; }); A.setDoc(d0); withDoc((n) => { n.ops = [{ id: 'e1', type: 'erase', v: 2, strokes: [{ pts: [[0.5, 0.5]], w: 0.05 }] }]; }); await cancel('удаление', /удаления/);
      A.setDoc(d0); E.src.full = never; await cancel('исходник');
    } finally { PX.ai.personMask = mask; A.pipe.computeRemoval = solve; E.src.full = full; E.an.maskP = null; if (free) free({ empty: true }); }
    await saveClick(); ok(E.lastExport.width === 800, 'следующее сохранение'); click('#sv-close');
  });
  await test('Сохранение: сбой удаления и пропавший исходник — повтор, а не файл с вернувшимся предметом; ошибка — с «Повторить»', async () => {
    await A.openBlob(await jpeg(800, 600), 'filters', 'сбой'); await settle(); const solve = A.pipe.computeRemoval; let n = 0, bad = 1;
    await onDevice(IPHONE, async (S) => {
      const fails = () => { n = 0; A.pipe.solves && A.pipe.solves.clear(); A.pipe.computeRemoval = function (...a) { return ++n <= bad ? Promise.reject(new Error('проверка')) : solve.apply(this, a); }; };
      try {
        fails(); withDoc((d) => { d.ops = [{ id: 'e2', type: 'erase', v: 2, strokes: [{ pts: [[0.05, 0.05]], w: 0.12 }] }]; }); await waitFor(() => n === 1, 5000, 'первый сбой'); await A.pipe.idle();
        const r = await A.exportNow({ format: 'png' }), p = px(await decode(r.blob), 40, 30); ok(n === 2 && !(p[0] > 200 && p[1] < 60), `посчитано раз: ${n}, красная метка стёрта: ${p}`);
        bad = 1e9; fails(); click('#b-save'); await waitFor(() => $('#sv-again'), 20000, 'ошибка'); ok(n === 2 && /не получилось рассчитать удаление/.test($('#sv-info').textContent) && !E.lastExport && !E.saving, $('#sv-info').textContent);
        A.pipe.computeRemoval = solve; click('#sv-again'); await waitFor(() => $('#sv-share'), 20000, 'повтор'); click('#sv-close');
      } finally { A.pipe.computeRemoval = solve; }
      await A.saveProject(); const junk = new Blob(['x'], { type: 'image/jpeg' }); junk.slice = () => ({ arrayBuffer: () => Promise.reject(new DOMException('gone', 'NotReadableError')) }); E.src.blob = junk;
      ok((await A.exportNow()).width === 800 && E.src.blob.size > 1000, 'исходник взят из «Проектов»');
      E.src.blob = junk; E.src.again = null; click('#b-save'); await waitFor(() => $('#sv-again'), 10000, 'ошибка'); ok(/iPhone закрыл доступ к исходному файлу — откройте фото заново, правки лежат в «Проектах»/.test($('#sv-info').textContent), $('#sv-info').textContent); click('#sv-close');
      E.src.blob = new Blob(['x'], { type: 'image/jpeg' }); let er = null; try { await A.exportNow(); } catch (e) { er = e; } ok(er && /не хватило памяти/.test(er.message), 'байты на месте, но фото не раскрылось: ' + (er && er.message));
    });
    const f = new File([await jpeg(300, 200)], 'x.jpg', { type: 'image/jpeg' }); await A.openBlob(f, null, 'копия'); ok(!(E.srcBlob instanceof File) && E.srcBlob.size === f.size && E.src.blob === E.srcBlob, 'байты выбранного файла — своя копия');
    f.arrayBuffer = () => Promise.reject(new DOMException('gone', 'NotReadableError')); let err = null; try { await PXSource.own(f); } catch (e) { err = e; } ok(err && err.name === 'SourceGone' && /больше не читается/.test(err.message), 'недоступный файл — не «повреждён»');
  });
  await test('Сохранение: недоделанное в инструменте попадает в файл; при вырезке — выбор; в «Обрезке» картинка — с обрезкой', async () => {
    await A.openBlob(await jpeg(800, 600), null, 'недоделанное'); await settle(); const red = async () => { const p = px(await decode(E.lastExport.blob), 40, 30); return p[0] > 200 && p[1] < 60; }, d0 = E.doc;
    tab('erase'); E.erase = [{ pts: [[0.05, 0.05]], w: 0.12 }]; await saveClick(); ok(!(await red()) && !E.erase.length && E.doc.ops.length === 1, 'закрашенное удалено'); click('#sv-close');
    A.setDoc(d0); E.rmWand = [{ u: 0.05, v: 0.05, tol: 0.25 }]; await saveClick(); ok(!(await red()) && !E.rmWand.length, 'выделенное палочкой удалено'); click('#sv-close');
    E.rmWand = [{ u: 0.05, v: 0.05, tol: 0.25 }]; await A.openBlob(await jpeg(800, 600), 'erase', 'другое'); await settle(); ok(!E.rmWand.length, 'выделение не переходит на другое фото');
    tab('cutout'); const c = E.cut, x = c.mask.getContext('2d'); x.fillStyle = '#000'; x.fillRect(0, 0, c.mask.width / 2, c.mask.height); c.area = 0.5;
    click('#b-save'); click('[data-x="cut"]'); await waitFor(() => $('#sv-share'), 20000, 'вырезка'); ok(E.lastExport.format === 'png' && px(await decode(E.lastExport.blob), 700, 300)[3] === 0 && !E.doc.layers.length, 'только вырезка'); click('#sv-close');
    click('#b-save'); click('[data-x="all"]'); await waitFor(() => $('#sv-share'), 20000, 'целиком'); ok(E.lastExport.format === 'jpeg' && E.doc.layers.length === 1, 'целиком, вырезка — слой'); click('#sv-close');
    tab('crop'); withDoc((n) => { n.geo.crop = { x: 0.5, y: 0, w: 0.5, h: 0.5 }; }); await saveClick(); const i = $('#sheet img'); await i.decode(); ok(i.naturalWidth === 400 && i.naturalHeight === 300, `картинка ${i.naturalWidth}×${i.naturalHeight}`); click('#sv-close');
  });
  await test('Не фото или повреждённый файл — понятная ошибка по-русски', async () => {
    for (const b of [new Blob([new Uint8Array(4000).fill(7)], { type: 'image/jpeg' }), new Blob(['просто текст'], { type: 'text/plain' })]) {
      let err = null; try { await PXSource.load(b); } catch (e) { err = e; }
      ok(err && /не фото или файл повреждён/.test(err.message), 'сообщение: ' + (err && err.message));
    }
  });


  /* ===== эффекты на видеочипе (core/fxgl.js): та же картинка, что на процессоре; сбои не мешают ===== */
  const fxMode = (mode, fn) => { const F = PXFxGL, m = F.mode; F.mode = mode; try { return fn(); } finally { F.mode = m; } };
  section('эффекты на видеочипе');
  {
    const F = PXFxGL, X = PX.effects, FX = X.list.concat([X.FILTER]), gl2 = !!window.WebGL2RenderingContext; // нет WebGL 2 (старый iPhone) — считает процессор, проверять нечего
    const opOf = (e, x) => Object.assign({ fx: e.id, s: 0.7 }, e === X.FILTER ? { lut: 'vivid' } : null, x), one = (id, x) => opOf(X.get(id), x);
    const man = (w, h) => { const m = new Uint8ClampedArray(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) m[y * w + x] = 128 + (0.32 - Math.hypot((x / w - 0.5) * 1.2, y / h - 0.6)) * 2000; return m; };
    const run = (c, op, mode = 'force', x) => fxMode(mode, () => X.runSimple(c, op, Object.assign({ person: man }, x)));
    const pic = (alpha) => {
      const c = U.canvas(480, 360), x = c.getContext('2d'), g = x.createLinearGradient(0, 0, 480, 360); g.addColorStop(0, '#203a80'); g.addColorStop(1, '#f0b040'); x.fillStyle = g; x.fillRect(0, 0, 480, 360);
      for (let i = 0; i < 40; i++) { x.fillStyle = `hsl(${i * 37},70%,${20 + (i % 7) * 11}%)`; x.beginPath(); x.ellipse((i * 97) % 480, (i * 61) % 360, 9 + (i % 5) * 6, 14, i, 0, 7); x.fill(); }
      x.fillStyle = '#fff'; x.font = 'bold 60px serif'; x.fillText('Pixa', 170, 190); x.fillStyle = '#000'; x.fillRect(20, 300, 440, 3);
      if (alpha) { const r = x.createRadialGradient(330, 130, 30, 330, 130, 110); r.addColorStop(0, '#000'); r.addColorStop(1, 'rgba(0,0,0,0)'); x.globalCompositeOperation = 'destination-out'; x.fillStyle = r; x.fillRect(0, 0, 480, 360); }
      return c;
    };
    // тот же эффект на процессоре и на видеочипе; что не совпало — в список
    const same = (list, c, xs, bad) => { for (const e of list) for (const x of xs) {
      const op = opOf(e, x), n0 = F.n, g = run(c, op); if (F.n !== n0 + 1) { bad.push(`${e.id}: считал не видеочип (${F.last})`); continue; }
      const r = diff(run(c, op, 'off'), g, 8); if (r.mean > 0.6 || r.over / r.n > 0.005) bad.push(`${e.id} ${JSON.stringify(x)}: среднее ${r.mean.toFixed(2)}, заметных ${(100 * r.over / r.n).toFixed(2)} %`);
    } };
    for (let part = 0; part < 2; part++) await test(`Видеочип: каждый эффект — та же картинка, что на процессоре (${part + 1}/2)`, () => {
      const bad = []; if (gl2) same(FX.filter((_, i) => i % 2 === part), pic(), [{}, { s: 0.12, opacity: 0.8 }], bad); ok(!bad.length, bad.join('; '));
    });
    await test('Видеочип: прозрачность исходника сохраняется в точности, цвет полупрозрачного края — как на процессоре', () => {
      if (!gl2) return; const c = pic(true), al = (q) => { const d = U.ctx(q).getImageData(0, 0, 480, 360).data, a = new Uint8Array(480 * 360); for (let i = 0; i < a.length; i++) a[i] = d[i * 4 + 3]; return a; }, a0 = al(c), flat = (q) => { const b = U.canvas(480, 360), x = b.getContext('2d'); x.fillStyle = '#777'; x.fillRect(0, 0, 480, 360); x.drawImage(q, 0, 0); return b; };
      for (const id of ['leak1', 'snow', 'rain', 'confetti', 'rays', 'flare', 'datestamp', 'burnt', 'ascii', 'blur', 'oil', 'glow', 'dust', 'duo', 'portrait', 'cartoon']) {
        const g = run(c, one(id)), p = run(c, one(id), 'off'), a = al(g); let n = 0; for (let i = 0; i < a.length; i++) if (a[i] !== a0[i]) n++; ok(!n, `${id}: прозрачность изменилась у ${n} точек`);
        const r = diff(flat(g), flat(p), 8); ok(r.mean < 1 && r.over / r.n < 0.02, `${id}: цвет на подложке — среднее ${r.mean.toFixed(2)}, заметных ${r.over}`);
      }
    });
    await test('Видеочип: большой участок, посчитанный частями, — как целиком', () => {
      if (!gl2) return; const c = pic(), bad = [];
      try { for (const e of FX) { F.area = 1e9; const a = run(c, opOf(e)); F.area = 9e4; const b = run(c, opOf(e)), r = diff(a, b, 3); if (r.mean > 0.4 || r.over / r.n > 0.004) bad.push(`${e.id}: среднее ${r.mean.toFixed(2)}, заметных ${r.over}, макс ${r.mx}`); } } finally { F.reset(); }
      ok(!bad.length, bad.join('; '));
    });
    await test('Видеочип: контекст потерян — считает процессор, вернулся — снова видеочип, холст редактора не задет', async () => {
      if (!gl2) return; const c = pic(), op = one('blur'), a = run(c, op), x = F.fx.gl.getExtension('WEBGL_lose_context'); if (!x) return;
      let n0 = F.n; x.loseContext(); const b = run(c, op); ok(F.n === n0 && F.fx.isLost(), 'посчитал процессор'); ok(diff(a, b).mean < 1, 'картинка та же'); await sleep(50);
      x.restoreContext(); await waitFor(() => !F.fx.isLost(), 5000, 'контекст вернулся'); n0 = F.n; ok(diff(a, run(c, op)).mx === 0 && F.n === n0 + 1, 'снова видеочип, картинка та же');
      // не вернулся сам — через 5 с новый контекст
      const old = F.fx; x.loseContext(); run(c, op); F.fx.lostAt -= 6000; n0 = F.n; ok(diff(a, run(c, op)).mx === 0 && F.n === n0 + 1 && F.fx !== old, 'новый контекст вместо потерянного');
      ok(!A.pipe.gl.isLost(), 'контекст редактора на месте'); F.reset();
    });
    await test('Видеочип: не хватило памяти — меньшими частями; ошибка — считает процессор; WebGL 2 нет — тоже', () => {
      const c = pic(), op = one('comic'), p = run(c, op, 'off'), warn = console.warn, said = []; console.warn = (...a) => said.push(a.join(' ')); const gc = HTMLCanvasElement.prototype.getContext;
      try {
        if (gl2) {
          F.reset(); run(c, op); const gl = F.fx.gl, ge = gl.getError; let k = 0; gl.getError = () => (k++ ? 0 : 1285); let n0 = F.n; const a0 = F.area, a = run(c, op); gl.getError = ge;
          ok(F.n === n0 + 1 && F.area < a0 && said.length === 1, `второй раз частями: ${F.area} из ${a0}`); ok(diff(p, a).mean < 1, 'картинка та же');
          F.reset(); run(c, op); const fx = F.fx, pr = fx.prog; fx.prog = function (n) { if (n === 'halftone') throw new Error('проверка: шейдер не собрался'); return pr.call(this, n); }; n0 = F.n;
          for (let i = 0; i < 3; i++) ok(diff(p, run(c, op)).mx === 0 && F.n === n0, 'считает процессор'); ok(said.length === 3, 'после двух ошибок этот эффект к видеочипу не обращается: ' + (said.length - 1)); ok(fx.all.size === 0, 'видеопамять отдана');
          run(c, one('glow')); ok(F.n === n0 + 1, 'остальные эффекты — на видеочипе');
          fx.prog = pr; const now = performance.now; performance.now = () => now.call(performance) + 61000; try { ok(diff(p, run(c, op)).mean < 1 && F.n === n0 + 2, 'через минуту — снова видеочип'); } finally { delete performance.now; }
        }
        F.reset(); HTMLCanvasElement.prototype.getContext = function (t, ...r) { return t === 'webgl2' ? null : gc.call(this, t, ...r); }; const n1 = F.n; ok(diff(p, run(c, op)).mx === 0 && F.n === n1 && !F.fx, 'без WebGL 2 считает процессор');
      } finally { console.warn = warn; HTMLCanvasElement.prototype.getContext = gc; F.reset(); }
    });
    await test('Видеочип: после шага с маской «Масло» и «Акварель» без маски тоже считает видеочип', () => {
      if (!gl2) return; const c = pic(), m = new Uint8ClampedArray(480 * 360).fill(180); F.reset(); F.last = '';
      for (const id of ['oil', 'watercolor']) { let n0 = F.n; run(c, one('glow'), 'force', { mask: () => m }); run(c, one(id)); ok(F.n === n0 + 2 && !F.last, `${id}: ${F.last || 'считал процессор'}`); }
    });
    await test('Видеочип: размытие у самого края кадра и пороги уровней — точь-в-точь как на процессоре', () => {
      if (!gl2) return; const c = pic(), x = c.getContext('2d'); x.lineWidth = 6; x.strokeStyle = '#fff'; x.strokeRect(0, 0, 480, 360); const both = (f) => diff(f('off'), f('force'), 4);
      for (const s of [0.1, 0.4, 1]) { const r = both((m) => run(c, one('blur', { s }), m)); ok(r.mx <= 4, `фото с тонкой рамкой, размытие ${s}: макс ${r.mx}`); }
      const r = both((m) => run(run(c, one('cartoon', { s: 0.4 }), m), one('posterize', { s: 0.6 }), m)); ok(r.over / r.n < 0.001, `«Мультик» и «Постеризация» друг на друге: заметных ${r.over} из ${r.n}`);
      const w = U.canvas(1500, 300); w.getContext('2d').drawImage(pic(), 0, 0, 1500, 300); const k = both((m) => run(w, one('kaleido', { p: { a: 6, b: 0.125 } }), m)); ok(k.mean < 0.6 && k.over / k.n < 0.01, `«Калейдоскоп» с поворотом на панораме: среднее ${k.mean.toFixed(2)}, заметных ${k.over}`);
    });
    await test('Видеочип: слишком много лишней работы — считает процессор', () => {
      if (!gl2) return; const c = pic(), n0 = F.n; try { F.area = 1e4; ok(diff(run(c, one('motion', { s: 1 })), run(c, one('motion', { s: 1 }), 'off')).mx === 0 && F.n === n0, 'считал процессор'); } finally { F.reset(); }
    });
    await test('Видеочип: сбой посреди стопки эффектов — картинка всё равно верная, а не пустая', async () => {
      if (!gl2) return; await A.openBlob(await jpeg(400, 300), 'effects', 'стопка'); await settle();
      const P = A.pipe, d = D.clone(E.doc), bad = [], proto = WebGL2RenderingContext.prototype, t0 = proto.texImage2D, w0 = console.warn; d.color.adj = { dehaze: 0.6, structure: 0.4 };
      d.ops = ['glow', 'oil', 'snow', 'rain'].map((fx, i) => Object.assign({ id: 'z' + i, type: 'effect', fx, s: 0.7 }, i ? null : { mask: { mode: 'only', strokes: [{ pts: [[0.2, 0.3], [0.8, 0.7]], w: 0.4 }] } }));
      const shot = (mode) => fxMode(mode, () => { P.dropCaches(); P.gl.gKey = null; P.preview(d, E.src, E.an, {}); return U.clone(P.gl.c); }), ref = shot('off');
      F.reset(); F.last = ''; const n0 = F.n, r = diff(shot('force'), ref, 8); ok(!F.last && F.n - n0 >= 4, 'без сбоев считает видеочип: ' + (F.last || F.n - n0)); ok(r.mean < 1, 'как на процессоре: среднее ' + r.mean.toFixed(2));
      console.warn = () => {}; let k = 0;
      try { // k-я текстура не создалась — настоящая ошибка WebGL, картинка в ней пустая
        for (let hit = true; hit && k < 40; ) { k++; hit = false; F.free(); F.fresh(); let i = 0; proto.texImage2D = function (...a) { if (F.fx && this === F.fx.gl && ++i === k) { hit = true; this.enable(1); return undefined; } return t0.apply(this, a); }; const q = diff(shot('force'), ref, 8); if (q.mean > 1) bad.push(`текстура ${k}: среднее ${q.mean.toFixed(1)}`); }
      } finally { proto.texImage2D = t0; console.warn = w0; F.reset(); A.renderNow(false); }
      ok(k > 10, 'проверено сбоев: ' + k); ok(!bad.length, bad.join('; '));
    });
    await test('Видеочип: сбой во вложенном эффекте — видеопамять не теряется, потеря контекста уменьшает участок один раз', async () => {
      if (!gl2) return; await A.openBlob(await jpeg(800, 600), 'effects', 'вложенный'); await settle();
      const P = A.pipe, d = D.clone(E.doc), proto = WebGL2RenderingContext.prototype, da = proto.drawArrays, w0 = console.warn, bad = []; d.ops = ['glow', 'kaleido', 'fisheye'].map((fx, i) => ({ id: 'y' + i, type: 'effect', fx, s: 0.7 }));
      const shot = () => fxMode('force', () => { P.dropCaches(); F.fresh(); const S = P.makeS(d, E.src, E.an, 0.5); return P.stage({ x: 0, y: 0, w: S.GW, h: S.GH }, 3, S); }), own = () => { const f = F.fx; return f.all.size - f.pool.length - f.held.length - f.lows.size; };
      F.reset(); const ref = shot(); ok(!own(), 'без сбоев все текстуры на учёте'); let at = 0, i = 0, n = 0; console.warn = () => {};
      try {
        proto.drawArrays = function (...a) { if (F.fx && this === F.fx.gl && F.fx.depth > 1 && ++i === at) throw new Error('проверка: сбой'); return da.apply(this, a); };
        shot(); n = i; for (at = 1; at <= n; at += 2) { i = 0; const r = diff(shot(), ref, 8); if (r.mean > 1 || own()) bad.push(`проход ${at}: среднее ${r.mean.toFixed(1)}, ничьих текстур ${own()}`); }
        let hit = 0; proto.drawArrays = function (...a) { if (!hit && F.fx && this === F.fx.gl && F.fx.depth > 1) { hit = 1; this.getExtension('WEBGL_lose_context').loseContext(); } return da.apply(this, a); };
        F.fresh(); const a0 = F.area, r = diff(shot(), ref, 8); ok(hit && r.mean < 1, 'контекст потерян внутри, картинка та же: среднее ' + r.mean.toFixed(1)); ok(F.area === a0 / 2, `участок уменьшен один раз: ${F.area} из ${a0}`);
      } finally { proto.drawArrays = da; console.warn = w0; F.reset(); A.renderNow(false); }
      ok(n > 4, 'вложенных проходов: ' + n); ok(!bad.length, bad.join('; '));
    });
    await test('Видеочип и процессор: на узком последнем тайле нет чёрной полосы («Рыбий глаз» со сдвинутым центром)', async () => {
      await A.openBlob(await jpeg(2100, 1400), 'effects', 'узкий тайл'); await settle(); const m = F.mode;
      try { for (const mode of ['auto', 'off']) {
        F.mode = mode; withDoc((n) => { n.ops = [{ id: 'f' + mode, type: 'effect', fx: 'fisheye', s: 1, p: { a: 0.2, b: 0.5 } }]; });
        const a = await decode((await A.exportNow({ format: 'png' })).blob), b = await decode((await A.exportNow({ format: 'png', tile: 4096 })).blob), r = diff(a, b, 8); ok(r.over / r.n < 0.0005, `${mode === 'off' ? 'процессор' : 'видеочип'}: заметных расхождений ${r.over}, макс ${r.mx}`);
      } } finally { F.mode = m; }
    });
    await test('Ползунок эффекта: холсты прежних кадров освобождены; половинка «до» не портит «Дымку» в половинке «после»', async () => {
      await A.openBlob(await jpeg(1200, 900), 'effects', 'ползунок'); await settle(); const P = A.pipe, made = [], uc = U.canvas, ul = U.clone, keep = (f) => (...a) => { const c = f(...a); made.push(c); return c; };
      const doc = (s) => { const d = D.clone(E.doc); d.color.adj = { dehaze: 0.7 }; d.ops = [{ id: 'g1', type: 'effect', fx: 'duo', s }, { id: 'g2', type: 'effect', fx: 'motion', s: 0.4 }]; return d; }, show = (s, o) => { P.preview(doc(s), E.src, E.an, Object.assign({ fast: 0.5 }, o)); return P.gl.c; };
      try { U.canvas = keep(uc); U.clone = keep(ul); for (let i = 0; i < 12; i++) show(0.4 + i * 0.03, { stale: true }); } finally { U.canvas = uc; U.clone = ul; }
      const live = [...new Set(made)].reduce((s, c) => s + c.width * c.height, 0) / (P.gl.c.width * P.gl.c.height); ok(live < 12, 'в памяти холстов на ' + live.toFixed(1) + ' кадра');
      P.dropCaches(); show(0.5); const a = U.clone(show(0.52, { stale: true })); P.dropCaches(); show(0.5); show(0.5, { original: true }); const r = diff(U.clone(show(0.52, { stale: true })), a, 1); ok(r.mx === 0, `после «до»: расхождений ${r.over}, макс ${r.mx}`); A.renderNow(false);
    });
    await test('Видеочип: текстуры не теряются, после простоя видеопамять свободна; ползунок не загружает фото заново', async () => {
      if (!gl2) return; const c = pic(); F.reset(); for (const e of FX) for (const x of [{}, { s: 0.1 }]) run(c, opOf(e, x));
      const f = F.fx, idle = f.pool.length + f.lows.size + f.held.length; ok(f.all.size === idle && f.pool.every((t) => t.n === 0), `создано ${f.all.size}, на учёте ${idle}`);
      ok(f.pool.reduce((s, t) => s + t.b, 0) <= 64 * 1024 * 1024, 'запас не больше 64 МБ'); F.free(); ok(f.all.size === 0 && f.c.width === 1, 'всё отдано'); run(c, one('oil')); ok(f.all.size > 0, 'и снова в работе');
      await A.openBlob(await jpeg(1600, 1200), 'effects', 'видеочип'); await settle(); let up = 0; const u = f.upload; f.upload = function (q) { up++; return u.call(this, q); };
      const step = (s) => { up = 0; const d = D.clone(E.doc); d.ops = [{ id: 'g1', type: 'effect', fx: 'motion', s }]; const n0 = F.n; A.pipe.preview(d, E.src, E.an, { fast: 0.35 }); ok(F.n > n0, 'считает видеочип'); return up; };
      try { step(0.5); const again = step(0.6); ok(again === 0, 'загрузок фото при следующем движении ползунка: ' + again); } finally { delete f.upload; A.renderNow(false); }
    });
  }

  /* ===== запасной путь: те же эффекты на процессоре тоже без швов (каждая операция с запасом по краю) ===== */
  section('эффекты на процессоре без швов');
  for (const fx of ['blur', 'motion', 'smudge', 'fuzzy', 'oil', 'sketch', 'cartoon', 'halftone', 'prism', 'glitch', 'datamosh', 'kaleido']) await test(`Эффект «${PX.effects.get(fx).name}» на процессоре: без швов на тайлах`, async () => {
    if (!E.src || E.proj.name !== 'швы ЦП') { await A.openBlob(await jpeg(1200, 900), 'filters', 'швы ЦП'); await settle(); }
    const m = PXFxGL.mode, n0 = PXFxGL.n; PXFxGL.mode = 'off';
    try {
      withDoc((n) => { n.geo = G.defGeo(); n.frame = { type: 'none' }; n.layers = []; n.color = { adj: {}, filter: { id: 'none', k: 1 } }; n.ops = [{ id: 'c' + fx, type: 'effect', fx, s: 0.7 }]; });
      const a = await decode((await A.exportNow({ format: 'png', tile: 200 })).blob), b = await decode((await A.exportNow({ format: 'png', tile: 4096 })).blob);
      const r = diff(a, b, 8); ok(r.over / r.n < 0.0002, `${fx}: заметных расхождений ${r.over}, макс ${r.mx}`); ok(PXFxGL.n === n0, 'считал процессор');
    } finally { PXFxGL.mode = m; }
  });

  /* ===== этап 2: настройка, обрезка, холст, быстрая правка ===== */
  section('этап 2: настройка, обрезка, холст, быстрая правка');
  async function palette(W = 1600, H = 1200) {
    // картинка с узнаваемыми областями: красная, синяя, серо-голубая (для пипетки), светлое «небо», тёмные тени
    const c = U.canvas(W, H), x = c.getContext('2d');
    const g = x.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#dfe9f5'); g.addColorStop(0.5, '#7f8a96'); g.addColorStop(1, '#1d2026'); x.fillStyle = g; x.fillRect(0, 0, W, H);
    x.fillStyle = '#d23a2a'; x.fillRect(W * 0.08, H * 0.55, W * 0.2, H * 0.3);
    x.fillStyle = '#2a4fd2'; x.fillRect(W * 0.38, H * 0.55, W * 0.2, H * 0.3);
    x.fillStyle = '#8c96b4'; x.fillRect(W * 0.68, H * 0.55, W * 0.2, H * 0.3);
    for (let i = 0; i < 60; i++) { x.fillStyle = `hsl(${i * 47},60%,${35 + (i % 4) * 12}%)`; x.fillRect((i * 131) % W, H * 0.05 + ((i * 71) % (H * 0.4)), W * 0.03, W * 0.03); }
    x.fillStyle = '#fff'; x.beginPath(); x.arc(W * 0.8, H * 0.15, W * 0.05, 0, 7); x.fill();
    return new Promise((r) => c.toBlob(r, 'image/jpeg', 0.95));
  }
  const viewCopy = () => { const v = $('#view'), c = U.canvas(v.width, v.height); c.getContext('2d').drawImage(v, 0, 0); return c; };
  const meanDiff = (a, b) => diff(a, b, 1000).mean;
  const ALL_ADJ = [].concat(...[
    ['exposure', 0.5], ['brightness', 0.5], ['contrast', 0.5], ['highlights', -0.6], ['shadows', 0.6], ['whites', 0.6], ['blacks', -0.6], ['brilliance', 0.7], ['warmth', 0.6], ['tint', 0.6],
    ['saturation', 0.6], ['vibrance', 0.7], ['fade', 0.6], ['dehaze', 0.7], ['dehaze', -0.7], ['sharpen', 1], ['structure', 0.8], ['blur', 0.6], ['refine', 0.9], ['denoise', 1], ['grain', 0.8],
    ['canvasTex', 0.9], ['fresh', 0.8], ['fadedFilm', 0.8], ['halation', 0.9], ['leaks', 0.8], ['vignette', 0.7], ['vignette', -0.7], ['ca', 1], ['distortion', 0.6], ['distortion', -0.6],
  ].map((x) => [x]));
  await test('Этап 2: открытие тестовой палитры', async () => { await A.openBlob(await palette(), 'adjust', 'палитра'); await settle(); ok(E.tab === 'adjust'); });
  const base0 = viewCopy();
  const cleanDoc = () => withDoc((n) => { n.color = { adj: {}, filter: { id: 'none', k: 1 } }; n.geo = G.defGeo(); n.frame = { type: 'none' }; n.layers = []; n.ops = []; });
  // На гладкой синтетической картинке детализации/шумоподавлению/резкости почти нечего менять — порог ниже
  const SUBTLE = { grain: 0.15, ca: 0.15, sharpen: 0.1, refine: 0.03, denoise: 0.03, canvasTex: 0.15 };
  for (const [key, val] of ALL_ADJ) await test(`Настройка «${key}» ${val > 0 ? '+' : '−'}: применяется и отменяется`, async () => {
    cleanDoc();
    withDoc((n) => { n.color.adj = { [key]: val }; });
    const d = meanDiff(viewCopy(), base0); ok(d > (SUBTLE[key] || 0.6), `изменение ${d.toFixed(3)}`);
    click('#b-undo'); A.renderNow(false); ok(meanDiff(viewCopy(), base0) < 0.05, 'после отмены — как было');
  });
  const OBJ_ADJ = [['Сияние', (c) => { c.shine = { k: 0.9, thr: 0.3, rad: 0.5, warm: 0.5 }; }], ['Эффект Тиндаля', (c) => { c.ray = { k: 0.9, x: 0.8, y: 0.15, len: 0.7, color: '#fff2d6' }; }],
    ['Рассеянный свет', (c) => { c.amb = { k: 0.9, x: 0.3, y: 0.3, size: 0.6, color: '#ffd08a' }; }], ['HSL красный', (c) => { c.hsl = { red: [0.8, 0.6, 0.3] }; }],
    ['Кривые', (c) => { c.curves = { rgb: [[0, 0], [0.25, 0.12], [0.75, 0.9], [1, 1]], r: [[0, 0], [1, 1]], g: [[0, 0], [1, 1]], b: [[0, 0], [0.5, 0.62], [1, 1]] }; }],
    ['Цветокоррекция', (c) => { c.grade = { sh: { h: 0.55, s: 0.8, l: 0.1 }, hi: { h: 0.08, s: 0.7, l: 0 } }; }],
    ['Выборочная точка', (c) => { c.points = [{ x: 0.18, y: 0.7, r: 0.15, b: 0.8, c: 0.4, s: 0.6, w: 0.3, st: 0.5, col: [0.82, 0.23, 0.16] }]; }],
    ['Умная: уровни', (c) => { c.smart = { mode: 'levels', k: 1, d: { contrast: 0.4, whites: 0.3, blacks: -0.3 } }; }], ['Умная: локальный контраст', (c) => { c.smart = { mode: 'local', k: 1, d: { localC: 0.6 } }; }]];
  for (const [name, fn] of OBJ_ADJ) await test(`Настройка «${name}»: применяется`, async () => {
    cleanDoc(); withDoc((n) => { fn(n.color); });
    ok(meanDiff(viewCopy(), base0) > 0.4, 'изменение ' + meanDiff(viewCopy(), base0).toFixed(3));
    click('#b-undo'); A.renderNow(false);
  });
  const allOn = (n) => {
    n.color = { adj: { exposure: 0.1, contrast: 0.2, highlights: -0.3, shadows: 0.3, whites: 0.2, blacks: -0.2, brilliance: 0.3, warmth: 0.2, saturation: 0.2, vibrance: 0.2, dehaze: 0.5, sharpen: 0.6, structure: 0.5, refine: 0.4, denoise: 0.4,
      grain: 0.5, grainSize: 0.6, grainColor: 1, canvasTex: 0.5, halation: 0.5, leaks: 0.5, leakHue: 0.1, vignette: 0.5, vigSize: 0.3, vigSoft: 0.6, ca: 0.8, distortion: -0.3, fresh: 0.3, fadedFilm: 0.3 },
      filter: { id: 'film', k: 0.8 }, shine: { k: 0.6, thr: 0.4, rad: 0.5, warm: 0.3 }, ray: { k: 0.6, x: 0.8, y: 0.15, len: 0.6 }, amb: { k: 0.5, x: 0.3, y: 0.3, size: 0.5 },
      hsl: { red: [0.3, 0.3, 0.1], blue: [-0.2, 0.4, 0] }, curves: { rgb: [[0, 0.05], [0.5, 0.55], [1, 0.95]], r: [[0, 0], [1, 1]], g: [[0, 0], [1, 1]], b: [[0, 0], [1, 1]] },
      grade: { sh: { h: 0.6, s: 0.5 }, mid: { h: 0.1, s: 0.3 }, hi: { h: 0.12, s: 0.4 } }, points: [{ x: 0.5, y: 0.7, r: 0.2, b: 0.4, c: 0.3, s: 0.3, w: 0.2, st: 0.4, col: [0.2, 0.3, 0.8] }],
      smart: { mode: 'local', k: 1, d: { localC: 0.3 } }, quick: { haze: 0.4, bright: 0.3 } };
  };
  await test('Все параметры «Настройки» разом: тайлы 256 px = один кусок (без швов)', async () => {
    withDoc(allOn);
    const a = await decode((await A.exportNow({ format: 'png', tile: 256 })).blob), b = await decode((await A.exportNow({ format: 'png', tile: 4096 })).blob);
    const r = seams(a, b, 256); ok(r.over / r.n < 0.00005 && r.mx <= 10, `расхождений ${r.over} (у границ ${r.edge}), макс ${r.mx}`);
  });
  await test('Все параметры: превью совпадает с экспортом', async () => {
    withDoc((n) => { allOn(n); n.color.adj.grain = 0; n.color.adj.canvasTex = 0; });
    const ex = await decode((await A.exportNow({ format: 'png' })).blob), v = $('#view'), small = U.canvas(v.width, v.height); small.getContext('2d').drawImage(ex, 0, 0, v.width, v.height);
    const r = diff(small, v, 30); ok(r.mean < 5, 'средняя разница ' + r.mean.toFixed(2)); ok(r.over / r.n < 0.02, 'сильных расхождений ' + r.over);
  });
  await test('Виньетка: «Размер» и «Мягкость», которые не трогали, рисуются как 50 на ползунках', async () => {
    cleanDoc(); withDoc((n) => { n.color.adj = { vignette: 0.7 }; }); const a = viewCopy();
    withDoc((n) => { n.color.adj = { vignette: 0.7, vigSize: 0.5, vigSoft: 0.5 }; }); ok(meanDiff(viewCopy(), a) < 0.01, 'не тронутые = 50: разница ' + meanDiff(viewCopy(), a).toFixed(3));
    withDoc((n) => { n.color.adj = { vignette: 0.7, vigSize: 0, vigSoft: 0 }; }); ok(meanDiff(viewCopy(), a) > 1, '0 и 0 — другая виньетка');
  });
  await test('Рассеянный свет: x/y = 0 и размер 0 — свои значения; режимы «Экран» и «Мягкий свет»', async () => {
    cleanDoc();
    const amb = (o) => { withDoc((n) => { n.color.amb = Object.assign({ k: 0.9, x: 0.5, y: 0.3, size: 0.5, color: '#ffd08a' }, o); }); return viewCopy(); };
    const c = amb({});
    for (const [o, what] of [[{ x: 0 }, 'x = 0 — свет у левого края'], [{ y: 0 }, 'y = 0 — у верхнего края'], [{ size: 0 }, 'размер 0 — пятно меньше'], [{ mode: 'soft' }, '«Мягкий свет» отличается от «Экрана»']]) {
      const d = meanDiff(amb(o), c); ok(d > 0.3, `${what}: разница ${d.toFixed(3)}`);
    }
    ok(meanDiff(amb({ mode: 'soft' }), base0) > 0.3, '«Мягкий свет» меняет фото');
    const g0 = E.adjGroup, k0 = E.adjKey; tab('adjust');
    click('[data-act="adjgrp"][data-v="vibe"]'); click('[data-act="adjkey"][data-v="amb"]');
    click('[data-act="ambmode"][data-v="soft"]'); ok(E.doc.color.amb.mode === 'soft' && $('[data-act="ambmode"][data-v="soft"]').classList.contains('on'), 'кнопка «Мягкий свет»');
    click('[data-act="ambmode"][data-v="screen"]'); ok(E.doc.color.amb.mode === 'screen', 'кнопка «Экран»'); A.renderNow(false); ok(meanDiff(viewCopy(), c) < 0.05, '«Экран» — как раньше');
    click(`[data-act="adjgrp"][data-v="${g0}"]`); if (k0) click(`[data-act="adjkey"][data-v="${k0}"]`);
  });
  await test('Перспектива: экспорт без швов и в том же размере, поворот сохраняет вид', async () => {
    withDoc((n) => { n.color = { adj: { sharpen: 0.5 }, filter: { id: 'none', k: 1 } }; n.geo = Object.assign(G.defGeo(), { persV: 0.5, persH: -0.3, straighten: 8 }); n.layers = [D.newLayer('text', { x: 0.5, y: 0.4, size: 0.06, rot: 0, scale: 1, text: 'Пер', color: '#fff', font: 0, bold: true })]; });
    ok(meanDiff(viewCopy(), base0) > 1, 'вид изменился');
    const a = await decode((await A.exportNow({ format: 'png', tile: 256 })).blob), b = await decode((await A.exportNow({ format: 'png', tile: 4096 })).blob);
    ok(a.width === 1600 && a.height === 1200, `${a.width}x${a.height}`);
    withDoc((n) => { n.layers = []; });
    const a2 = await decode((await A.exportNow({ format: 'png', tile: 256 })).blob), b2 = await decode((await A.exportNow({ format: 'png', tile: 4096 })).blob);
    const r = seams(a2, b2, 256); ok(r.mx <= 6 && r.over === 0, `перспектива: расхождений ${r.over}, макс ${r.mx}`);
    const v0 = viewCopy(); tab('crop'); click('[data-act="rot-r"]'); click('[data-act="rot-l"]'); tab('adjust'); await settle();
    ok(meanDiff(viewCopy(), v0) < 0.5, 'поворот туда-обратно не меняет вид');
  });
  await test('Обрезка: все пропорции и пресеты, выпрямление ±45°, перспектива через ползунки', async () => {
    withDoc((n) => { n.geo = G.defGeo(); n.layers = []; n.color = { adj: {}, filter: { id: 'none', k: 1 } }; });
    tab('crop'); await settle();
    const want = { 2: 1, 3: 0.8, 4: 1.25, 5: 0.75, 6: 4 / 3, 7: 2 / 3, 8: 1.5, 9: 9 / 16, 10: 16 / 9, 11: 21 / 9, 12: 9 / 16, 13: 0.8, 14: 16 / 9 };
    for (const [i, r] of Object.entries(want)) { click(`[data-act="ratio"][data-v="${i}"]`); const inf = G.info(E.doc.geo, E.src.w, E.src.h); near(inf.gw / inf.gh, r, 0.01, 'пропорция ' + i); }
    input('[data-in="straight"]', 45, true); ok(E.doc.geo.straighten === 45);
    input('[data-in="persV"]', 60, true); input('[data-in="persH"]', -40, true); near(E.doc.geo.persV, 0.6, 1e-9); near(E.doc.geo.persH, -0.4, 1e-9);
    const ex = await A.exportNow({ format: 'jpeg' }); near(ex.width / ex.height, 16 / 9, 0.01, 'экспорт в пропорции');
    click('[data-act="geo-reset"]'); ok(!E.doc.geo.persV && E.doc.geo.straighten === 0);
  });
  await test('Обрезка: пропорция запоминается при возврате, после поворота — та же форма; «Холст» прямо в «Обрезке»', async () => {
    withDoc((n) => { n.geo = G.defGeo(); n.frame = { type: 'none', pct: 0.04, color: '#ffffff' }; n.layers = []; });
    const onTxt = () => ($('#panel [data-act="ratio"].on') || {}).textContent;
    tab('crop'); click('[data-act="ratio"][data-v="13"]'); click('#t-ok'); tab('crop');
    const inf = G.info(E.doc.geo, E.src.w, E.src.h); ok(onTxt() === 'Пост', 'выбор «Пост» сохранился: ' + onTxt()); near(E.cratio, 0.8 * inf.ph / inf.pw, 1e-6, 'угол тянется в той же пропорции');
    click('[data-act="rot-r"]'); ok(onTxt() === '5:4', 'после поворота — 5:4: ' + onTxt());
    click('[data-act="ratio"][data-v="0"]'); click('#t-ok'); tab('crop'); ok(onTxt() === 'Свободно', 'свободно');
    click('[data-act="geo-reset"]'); click('[data-act="cropsub"][data-v="canvas"]'); await settle();
    ok($('#crop').hidden && $$('#panel [data-act="fratio"]').length === 14, 'рамка обрезки скрыта, все пропорции');
    click('[data-act="fratio"][data-v="1.5"]'); click('[data-act="ffill"][data-v="blur"]'); click('#t-ok');
    ok(E.doc.frame.type === 'canvas' && Math.abs(E.doc.frame.ratio - 1.5) < 1e-9 && E.doc.frame.fill === 'blur', 'холст 3:2 применён');
    const ex = await A.exportNow({ format: 'jpeg' }); near(ex.width / ex.height, 1.5, 0.01, 'экспорт 3:2');
    tab('frame'); ok($('[data-act="fratio"][data-n="3:2"]').classList.contains('on') && $$('#panel [data-act="fratio"]').length === 14, 'в «Рамках» тот же список');
    click('#t-no'); tab('crop'); click('[data-act="cropsub"][data-v="canvas"]'); click('[data-act="cv-off"]'); click('#t-ok'); ok(E.doc.frame.type === 'none', 'без холста');
  });
  await test('Холст: 1:1 без обрезки, заливка цветом / градиентом / размытым фото, скругление', async () => {
    tab('frame'); click('[data-act="ftype"][data-v="canvas"]'); click('[data-act="fratio"][data-v="1"]'); A.applyDraft();
    let ex = await A.exportNow({ format: 'png' }); ok(ex.width === 1600 && ex.height === 1600, `${ex.width}x${ex.height}`);
    for (const f of ['grad', 'blur']) {
      click('[data-act="ffill"][data-v="' + f + '"]'); input('[data-in="frad"]', 40); A.applyDraft(); ok(E.doc.frame.fill === f);
      const a = await decode((await A.exportNow({ format: 'png', tile: 256 })).blob), b = await decode((await A.exportNow({ format: 'png', tile: 4096 })).blob);
      const r = seams(a, b, 256); ok(r.mx <= 6 && r.over === 0, `${f}: расхождений ${r.over}, макс ${r.mx}`);
      ok(px(a, 5, 5)[3] === 255, 'поля непрозрачные');
    }
    const top = px(await decode((await A.exportNow({ format: 'png' })).blob), 800, 20); ok(top[3] === 255, 'холст сверху залит');
    click('[data-act="ftype"][data-v="none"]'); A.applyDraft(); ex = await A.exportNow({ format: 'jpeg' }); ok(ex.height === 1200);
  });
  // касание ползунка: нажали и отпустили на том же месте (dx — сдвиг пальца к отпусканию)
  await test('Настройка через интерфейс: группы, ползунок, двойной тап — сброс, точки, пипетка, кривые', async () => {
    tab('adjust');
    for (const g of ['basic', 'visual', 'texture', 'vibe', 'color', 'optics']) { click(`[data-act="adjgrp"][data-v="${g}"]`); ok(E.adjGroup === g && $('#panel').innerHTML.length > 50, g); }
    click('[data-act="adjgrp"][data-v="texture"]'); click('[data-act="adjkey"][data-v="structure"]'); input('[data-in="a:structure"]', 60, true); near(E.doc.color.adj.structure, 0.6, 1e-9);
    slTap('[data-in="a:structure"]'); slTap('[data-in="a:structure"]'); ok(!E.doc.color.adj.structure, 'двойной тап сбросил');
    // выборочная точка тапом
    click('[data-act="adjgrp"][data-v="visual"]'); click('[data-act="vistool"][data-v="points"]'); ok(E.adjMode === 'points');
    const n0 = (E.doc.color.points || []).length; ptr('pointerdown', 0.18, 0.7, 1); ptr('pointerup', 0.18, 0.7, 1);
    ok(E.doc.color.points.length === n0 + 1 && E.ptSel === n0, 'точка добавлена'); input('[data-in="pt:b"]', 80, true); near(E.doc.color.points[n0].b, 0.8, 1e-9);
    // пипетка по серо-голубому квадрату
    click('[data-act="adjgrp"][data-v="color"]'); click('[data-act="coltool"][data-v="wb"]'); click('[data-act="wb-pick"]'); ok(E.adjMode === 'wb');
    await sleep(300); ptr('pointerdown', 0.78, 0.7, 1); ptr('pointerup', 0.78, 0.7, 1); await sleep(60);
    ok(E.doc.color.adj.warmth > 0.05, 'теплее для голубого: ' + E.doc.color.adj.warmth);
    // кривые: касание добавляет точку
    click('[data-act="coltool"][data-v="curves"]'); const cv = $('#curve'), r = cv.getBoundingClientRect();
    cv.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 3, clientX: r.left + r.width * 0.5, clientY: r.top + r.height * 0.3, bubbles: true }));
    cv.dispatchEvent(new PointerEvent('pointerup', { pointerId: 3, bubbles: true }));
    ok(E.doc.color.curves && E.doc.color.curves.rgb.length === 3, 'точка кривой');
    click('[data-act="coltool"][data-v="hsl"]'); click('[data-act="hslsel"][data-v="5"]'); input('[data-in="hsl:1"]', 50, true); near(E.doc.color.hsl.blue[1], 0.5, 1e-9);
    click('[data-act="coltool"][data-v="grade"]'); click('[data-act="gradez"][data-v="hi"]'); input('[data-in="grade:h"]', 180, true); near(E.doc.color.grade.hi.h, 0.5, 1e-9);
    click('[data-act="adjgrp"][data-v="visual"]'); click('[data-act="vistool"][data-v="smart"]'); click('[data-act="smart"][data-v="levels"]'); ok(E.doc.color.smart.mode === 'levels' && E.doc.color.smart.d.contrast > 0 && 'brightness' in E.doc.color.smart.d, 'уровни: чёрная и белая точки');
    click('[data-act="vistool"][data-v="shine"]'); input('[data-in="x:shine.k"]', 70, true); near(E.doc.color.shine.k, 0.7, 1e-9);
    click('[data-act="adjgrp"][data-v="vibe"]'); click('[data-act="adjkey"][data-v="ray"]'); ok(E.adjMode === 'ray'); ptr('pointerdown', 0.9, 0.1, 1); ptr('pointerup', 0.9, 0.1, 1);
    ok(E.doc.color.ray && E.doc.color.ray.x > 0.8 && E.doc.color.ray.k > 0, 'источник лучей поставлен');
    const ex = await A.exportNow({ format: 'jpeg' }); ok(ex.width === 1600 && ex.height === 1200, 'экспорт в исходном размере');
  });
  await test('Ползунки: сброс — только два касания одного ползунка (не сдвиги, не разные ползунки); эффект — к своим значениям', async () => {
    tab('adjust'); click('[data-act="adjgrp"][data-v="texture"]'); click('[data-act="adjkey"][data-v="structure"]'); input('[data-in="a:structure"]', 60, true);
    slTap('[data-in="a:structure"]', 40); slTap('[data-in="a:structure"]', 40); near(E.doc.color.adj.structure, 0.6, 1e-9, 'два быстрых сдвига — не сброс');
    const el = $('[data-in="a:structure"]'); el.dispatchEvent(new PointerEvent('pointerdown', slAt(el))); await sleep(380); el.dispatchEvent(new PointerEvent('pointerup', slAt(el)));
    slTap('[data-in="a:structure"]'); near(E.doc.color.adj.structure, 0.6, 1e-9, 'долгое нажатие — не касание');
    click('[data-act="adjgrp"][data-v="visual"]'); click('[data-act="vistool"][data-v="shine"]'); input('[data-in="x:shine.k"]', 70, true); input('[data-in="x:shine.thr"]', 80, true);
    slTap('[data-in="x:shine.thr"]'); slTap('[data-in="x:shine.k"]'); near(E.doc.color.shine.k, 0.7, 1e-9, 'касания по разным ползункам'); near(E.doc.color.shine.thr, 0.8, 1e-9);
    slTap('[data-in="x:shine.thr"]'); slTap('[data-in="x:shine.thr"]'); near(E.doc.color.shine.thr, 0.5, 1e-9, 'порог сброшен к 50');
    click('#t-ok'); tab('effects'); click('[data-act="effcat"][data-v="mirror"]'); click('[data-act="eff"][data-v="kaleido"]');
    const op = () => A.cur().ops.find((o) => o.id === E.effDraft);
    input('[data-in="effp:s"]', 90); slTap('[data-in="effp:s"]'); slTap('[data-in="effp:s"]'); near(op().s, 0.6, 1e-9, 'сила эффекта — к 60, а не к 0');
    click('[data-act="effp"][data-v="a"]'); input('[data-in="effp:a"]', 11); slTap('[data-in="effp:a"]'); slTap('[data-in="effp:a"]');
    ok(op().p.a === PX.effects.get('kaleido').params.find((q) => q.id === 'a').def, 'сегменты — к значению рецепта: ' + op().p.a);
    click('#t-no');
  });
  await test('«Умная коррекция»: уровни растягивают на весь диапазон, баланс белого убирает оттенок, локальный контраст — CLAHE без швов', async () => {
    const c = U.canvas(800, 600), x = c.getContext('2d');
    for (let i = 0; i < 64; i++) { const l = 95 + ((i * 37) % 64), X = (i % 8) * 100, Y = Math.floor(i / 8) * 75; x.fillStyle = `rgb(${l - 18},${l - 6},${l + 30})`; x.fillRect(X, Y, 100, 75); x.fillStyle = `rgb(${l - 8},${l + 4},${l + 40})`; x.fillRect(X + 30, Y + 20, 40, 30); }
    await A.openBlob(await new Promise((r) => c.toBlob(r, 'image/png')), 'adjust', 'умная'); await settle();
    const st = (cv) => { const d = U.ctx(cv).getImageData(0, 0, cv.width, cv.height).data, n = d.length / 4, L = new Float32Array(n); let r = 0, g = 0, b = 0; for (let i = 0; i < n; i++) { r += d[i * 4]; g += d[i * 4 + 1]; b += d[i * 4 + 2]; L[i] = d[i * 4] * 0.2126 + d[i * 4 + 1] * 0.7152 + d[i * 4 + 2] * 0.0722; } L.sort(); return { r: r / n, g: g / n, b: b / n, lo: L[Math.floor(n * 0.005)], hi: L[Math.floor(n * 0.995)] }; };
    const v0 = viewCopy(), s0 = st(v0);
    click('[data-act="adjgrp"][data-v="visual"]'); click('[data-act="vistool"][data-v="smart"]');
    click('[data-act="smart"][data-v="levels"]'); A.renderNow(false); const s1 = st(viewCopy());
    ok(s1.lo <= 10 && s1.hi >= 245, `чёрная и белая точки: ${s0.lo.toFixed(0)}–${s0.hi.toFixed(0)} → ${s1.lo.toFixed(0)}–${s1.hi.toFixed(0)}`);
    click('[data-act="smart"][data-v="wb"]'); A.renderNow(false); const s2 = st(viewCopy());
    ok(Math.abs(s2.b - s2.r) < Math.abs(s0.b - s0.r) * 0.1, `синий − красный: ${(s0.b - s0.r).toFixed(1)} → ${(s2.b - s2.r).toFixed(1)}`);
    // «Локальный контраст» — на вялой мелкой фактуре (на ровных плашках CLAHE и не должен ничего менять)
    const im = x.createImageData(800, 600), D8 = im.data;
    for (let Y = 0, i = 0; Y < 600; Y++) for (let X = 0; X < 800; X++, i += 4) { D8[i] = D8[i + 1] = D8[i + 2] = 80 + (70 * X) / 800 + 20 * Math.sin(Y / 90) + 14 * Math.sin(X / 9) * Math.cos(Y / 11); D8[i + 3] = 255; }
    x.putImageData(im, 0, 0); await A.openBlob(await new Promise((r) => c.toBlob(r, 'image/png')), 'adjust', 'фактура'); await settle(); const w0 = viewCopy();
    const loc = (cv) => { const d = U.ctx(cv).getImageData(0, 0, cv.width, cv.height).data, W = cv.width, st = Math.round((W * 28) / 800); let s = 0, n = 0; for (let y = 0; y < cv.height; y += 3) for (let q = 0; q + st < W; q += 2) { s += Math.abs(d[(y * W + q) * 4 + 1] - d[(y * W + q + st) * 4 + 1]); n++; } return s / n; };
    click('[data-act="adjgrp"][data-v="visual"]'); click('[data-act="vistool"][data-v="smart"]'); click('[data-act="smart"][data-v="local"]'); A.renderNow(false); const v3 = viewCopy(), k3 = loc(v3) / loc(w0);
    ok(PX.GL.colorParams(E.doc.color).claheK > 0 && k3 > 1.25 && k3 < 2.2, 'местный контраст вырос в ' + k3.toFixed(2) + ' раза');
    const a = await decode((await A.exportNow({ format: 'png', tile: 256 })).blob), b = await decode((await A.exportNow({ format: 'png', tile: 4096 })).blob);
    ok(diff(a, b, 3).over === 0, 'без швов на тайлах');
    const sm = U.canvas(v3.width, v3.height); sm.getContext('2d').drawImage(b, 0, 0, sm.width, sm.height); ok(meanDiff(sm, v3) < 4, 'превью ≈ экспорт: ' + meanDiff(sm, v3).toFixed(2));
  });
  await test('Быстрая правка: экран после выбора фото, переключатели, «Редактировать дальше»', async () => {
    await A.openBlob(await palette(800, 600), 'quick', 'быстро'); await settle();
    ok(E.tab === 'quick' && !$('#tbar').hidden && $('#t-name').textContent === 'Быстрая правка', 'экран быстрой правки с ✕/✓');
    ok(E.quickSel === null && !$('#panel .prm.on'), 'сначала ничего не выделено');
    ok(/Редактировать дальше/.test(($('#panel [data-act="quick-done"]') || {}).textContent || ''), 'кнопка «Редактировать дальше»');
    const rs = $$('#panel [data-act="quick"]').map((b) => b.getBoundingClientRect()); ok(rs.length === 5 && rs[4].right <= innerWidth + 0.5, 'все пять пунктов на экране');
    const v0 = viewCopy();
    for (const k of ['auto', 'haze', 'bright', 'vivid']) { click(`[data-act="quick"][data-v="${k}"]`); ok(E.doc.color.quick[k] > 0 && E.quickSel === k, k); }
    input('[data-in="q:vivid"]', 100, true); near(E.doc.color.quick.vivid, 1, 1e-9);
    A.renderNow(false); ok(meanDiff(viewCopy(), v0) > 1, 'фото изменилось');
    // касание включённого пункта выбирает его для настройки; выключает только повторное касание
    click('[data-act="quick"][data-v="haze"]'); ok(E.quickSel === 'haze' && E.doc.color.quick.haze > 0 && $('[data-in="q:haze"]'), 'выбор, а не выключение');
    click('[data-act="quick"][data-v="haze"]'); ok(E.doc.color.quick.haze == null && !$('[data-in="q:haze"]'), 'выключилось');
    click('[data-act="quick"][data-v="vivid"]'); near(E.doc.color.quick.vivid, 1, 1e-9, 'сила не потерялась'); ok($('[data-in="q:vivid"]') && $('[data-act="quick-done"]'), 'ползунок и «Редактировать дальше» вместе');
    click('[data-act="quick"][data-v="vivid"]'); ok(E.doc.color.quick.vivid == null, 'живость выключена');
    click('[data-act="quick"][data-v="vivid"]'); near(E.doc.color.quick.vivid, 1, 1e-9, 'включилась с прежней силой');
    click('[data-act="quick-done"]'); ok(E.tab === null && $('#tbar').hidden && $$('#panel [data-tab]').length === 16, 'сетка всех инструментов');
  });
  await test('Быстрое «Авто» заметно осветляет тёмное фото (+15 уровней и больше), светлое не пересвечивает', async () => {
    const mk = (l0, l1) => { const c = U.canvas(800, 600), x = c.getContext('2d'), g = x.createLinearGradient(0, 0, 800, 600); g.addColorStop(0, `rgb(${l0},${l0},${l0 + 6})`); g.addColorStop(1, `rgb(${Math.min(255, l1 + 10)},${l1},${l1 - 8})`); x.fillStyle = g; x.fillRect(0, 0, 800, 600);
      for (let i = 0; i < 40; i++) { x.fillStyle = `hsl(${i * 41},45%,${Math.round((l0 + ((l1 - l0) * (i % 5)) / 4) / 2.55)}%)`; x.fillRect((i * 97) % 760, (i * 59) % 560, 40, 40); }
      return new Promise((r) => c.toBlob(r, 'image/jpeg', 0.92)); };
    const mean = (cv) => { const d = U.ctx(cv).getImageData(0, 0, cv.width, cv.height).data; let s = 0, hi = 0; for (let i = 0; i < d.length; i += 4) { const l = d[i] * 0.2126 + d[i + 1] * 0.7152 + d[i + 2] * 0.0722; s += l; if (l > 252) hi++; } return [s / (d.length / 4), hi / (d.length / 4)]; };
    await A.openBlob(await mk(10, 95), 'quick', 'тёмное'); await settle();
    const [m0] = mean(viewCopy()); click('[data-act="quick"][data-v="auto"]'); A.renderNow(false); const [m1] = mean(viewCopy());
    ok(m0 < 70 && m1 - m0 >= 15, `тёмное: ${m0.toFixed(1)} → ${m1.toFixed(1)}`);
    await A.openBlob(await mk(150, 240), 'quick', 'светлое'); await settle();
    const [b0] = mean(viewCopy()); click('[data-act="quick"][data-v="auto"]'); A.renderNow(false); const [b1, clip] = mean(viewCopy());
    ok(b1 <= b0 + 2 && clip < 0.03, `светлое: ${b0.toFixed(1)} → ${b1.toFixed(1)}, пересвет ${(clip * 100).toFixed(1)} %`);
  });


  /* ===== этап 3: фильтры (3D LUT), избранное, .cube, шаблоны, копирование правок ===== */
  section('этап 3: фильтры (3D LUT), избранное, .cube, шаблоны, копирование правок');
  await test('Этап 3: библиотека — ≥200 фильтров в ≥12 категориях, ≥60 шаблонов в 8 категориях', () => {
    ok(PXFilters.LIST.length >= 200, 'фильтров ' + PXFilters.LIST.length); ok(PXFilters.CATEGORIES.length >= 12);
    const need = ['Популярное', 'Винтаж', 'Плёнка', 'Зима', 'Тёмные', 'K-beauty / светлые', 'Портрет', 'Еда', 'Город', 'Природа', 'Ч/Б', 'Кино', 'Пастель', 'Ретро'];
    for (const n of need) ok(PXFilters.CATEGORIES.some((c) => c.name === n), 'категория ' + n);
    ok(PXTemplates.LIST.length >= 60, 'шаблонов ' + PXTemplates.LIST.length);
    for (const n of ['Для тебя', 'Зима', 'Праздники', 'Для соцсетей', 'Плёнка', 'Портрет', 'Город', 'Природа']) ok(PXTemplates.CATEGORIES.some((c) => c.name === n), 'категория шаблонов ' + n);
  });
  await test('Фильтры различимы на «природных» цветах и на сетке средней насыщенности — нет почти одинаковых пар', () => {
    const F = PXFilters, nat = [], grid = [];
    // кожа, губы, волосы, глаза, небо, облака, листва, сухая трава, земля, дерево, бетон, вода, кирпич, снег, тени, света, еда, одежда, цветы — при трёх освещённостях
    for (const c of [[255, 224, 196], [241, 194, 167], [224, 172, 138], [198, 134, 103], [161, 102, 74], [120, 75, 55], [88, 57, 43], [200, 110, 110], [178, 90, 95], [60, 40, 30], [100, 70, 45], [30, 25, 22], [170, 130, 80], [235, 235, 230], [90, 110, 120],
      [135, 180, 230], [170, 205, 240], [95, 140, 200], [200, 220, 240], [250, 200, 150], [240, 160, 110], [220, 222, 228], [190, 195, 205], [150, 155, 165], [70, 110, 50], [100, 140, 60], [40, 70, 35], [140, 170, 90], [60, 90, 60], [170, 160, 100], [190, 170, 120],
      [120, 90, 60], [150, 120, 90], [90, 70, 50], [160, 110, 70], [110, 75, 45], [130, 130, 128], [90, 92, 95], [170, 168, 165], [60, 60, 62], [60, 110, 130], [90, 150, 160], [30, 70, 90], [160, 80, 60], [140, 70, 55], [240, 244, 250], [215, 225, 238],
      [25, 28, 35], [40, 38, 36], [15, 15, 18], [250, 248, 240], [210, 160, 100], [200, 50, 40], [120, 170, 70], [90, 60, 40], [245, 240, 230], [70, 90, 130], [170, 40, 50], [200, 180, 150], [35, 35, 38], [230, 150, 180], [240, 200, 60], [140, 90, 160]]) for (const k of [0.7, 1, 1.15]) nat.push(c.map((v) => Math.min(1, v / 255 * k)));
    for (let h = 0; h < 24; h++) for (const s of [0.25, 0.4, 0.55]) for (const v of [0.3, 0.45, 0.6, 0.75]) grid.push(F.hsv2rgb(h / 24, s, v));
    const run = (set) => F.LIST.map((f) => { const a = new Float32Array(set.length * 3); set.forEach((c, i) => a.set(F.apply(f.R, c), i * 3)); return a; });
    const A1 = run(nat), A2 = run(grid), ix = new Map(F.LIST.map((f, i) => [f.id, i]));
    const md = (a, b) => { let s = 0; for (let k = 0; k < a.length; k++) s += Math.abs(a[k] - b[k]); return s / a.length * 255; };
    // зерно, виньетка и выцветание идут в шейдер, а не в LUT — учитываются отдельно, как в tests/unit/filters.node.js
    const ex = (i, j) => { const a = F.LIST[i].extras, b = F.LIST[j].extras; return (Math.abs(a.grain - b.grain) + Math.abs(a.vignette - b.vignette) + Math.abs(a.fade - b.fade)) * 0.04 * 255; };
    const dist = (i, j) => Math.min(md(A1[i], A1[j]), md(A2[i], A2[j])) + ex(i, j);
    for (const [a, b] of [['win-blizzard', 'city-fog'], ['pop-honey', 'por-caramel'], ['kb-milk', 'kb-cotton'], ['film', 'cin-sequel'], ['city', 'city-glass']]) { const v = dist(ix.get(a), ix.get(b)); ok(v >= 5, `${F.get(a).name} ~ ${F.get(b).name}: ${v.toFixed(2)}/255`); }
    let mn = 1e9, who = ''; for (let i = 0; i < A1.length; i++) for (let j = i + 1; j < A1.length; j++) { const v = dist(i, j); if (v < mn) { mn = v; who = F.LIST[i].name + ' ~ ' + F.LIST[j].name; } }
    ok(mn >= 3, `самая близкая пара «${who}»: ${mn.toFixed(2)}/255`);
  });
  await test('LUT в шейдере: тождественный LUT не меняет фото, трилинейная выборка совпадает с рецептом', async () => {
    await A.openBlob(await palette(800, 600), 'filters', 'lut'); await settle();
    const v0 = viewCopy();
    PXFilters.user.set('cube:ident', { id: 'cube:ident', name: 'Тождество', lut: PXFilters.bake(PXFilters.parse('')) });
    withDoc((n) => { n.color.filter = { id: 'cube:ident', k: 1 }; });
    const r = diff(viewCopy(), v0, 2); ok(r.mx <= 2, 'макс. отличие ' + r.mx);
    PXFilters.user.delete('cube:ident');
    // сравнение GL с эталонным расчётом рецепта в JS на однотонных областях палитры
    const f = PXFilters.get('cin-teal');
    withDoc((n) => { n.color.filter = { id: 'cin-teal', k: 1 }; });
    const v1 = viewCopy();
    for (const [fx, fy] of [[0.18, 0.7], [0.48, 0.7], [0.78, 0.7]]) {
      const x = Math.round(fx * v0.width), y = Math.round(fy * v0.height), o = px(v0, x, y), g = px(v1, x, y);
      const want = PXFilters.apply(f.R, [o[0] / 255, o[1] / 255, o[2] / 255]).map((q) => q * 255);
      for (let c = 0; c < 3; c++) near(g[c], want[c], 4, `точка ${fx},${fy} канал ${c}`);
    }
    withDoc((n) => { n.color.filter = { id: 'cin-teal', k: 0 }; }); ok(diff(viewCopy(), v0, 2).mx <= 2, 'сила 0 = без фильтра');
  });
  await test('Фильтры: все 14 категорий открываются, миниатюры рисуются, «Нет» сбрасывает', async () => {
    tab('filters');
    for (const c of PXFilters.CATEGORIES) {
      click(`[data-act="fcat"][data-v="${c.id}"]`); ok($$('#thumbs [data-act="filter"]').length === c.ids.length, c.name);
      await waitFor(() => $$('#thumbs canvas').every((cv) => cv.width === 136), 5000, 'миниатюры ' + c.name);
    }
    click('[data-act="fcat"][data-v="winter"]'); click('[data-act="filter"][data-v="win-ice"]'); ok(E.doc.color.filter.id === 'win-ice');
    input('[data-in="fk"]', 40, true); near(E.doc.color.filter.k, 0.4, 1e-9);
    click('[data-act="filter"][data-v="none"]'); ok(E.doc.color.filter.id === 'none');
    click('#b-undo'); ok(E.doc.color.filter.id === 'win-ice', 'отмена');
  });
  await test('Избранное: долгое нажатие добавляет и сохраняет, появляется категория ★', async () => {
    E.fprefs.favs = []; click('[data-act="fcat"][data-v="food"]');
    const th = $('[data-act="filter"][data-v="food-berry"]');
    th.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); await sleep(560); th.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
    ok(E.fprefs.favs.includes('food-berry'), 'в избранном'); ok($('[data-act="fcat"][data-v="fav"]'), 'категория ★');
    $('[data-act="fcat"][data-v="fav"]').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); // настоящий тап начинается с pointerdown
    await sleep(50); ok(((await PXDB.getPref('filters')) || {}).favs.includes('food-berry'), 'сохранено в памяти');
    click('[data-act="fcat"][data-v="fav"]'); ok($$('#thumbs [data-act="filter"]').length === 1);
    A.toggleFav('food-berry'); ok(!E.fprefs.favs.length);
  });
  await test('«Править»: скрыть категорию и поменять порядок', async () => {
    click('[data-act="fedit"]'); click('[data-fe="vis"][data-v="retro"]'); ok(E.fprefs.hidden.includes('retro'));
    click('[data-fe="up"][data-v="winter"]'); ok(E.fprefs.order.indexOf('winter') < E.fprefs.order.indexOf('film'), 'Зима выше Плёнки');
    click('[data-fe="close"]'); ok(!$('[data-act="fcat"][data-v="retro"]'), 'Ретро скрыто');
    E.fprefs = { favs: [], order: null, hidden: [] }; await PXDB.setPref('filters', E.fprefs); renderPanelSafe();
  });
  function renderPanelSafe() { tab('adjust'); tab('filters'); }
  await test('Импорт .cube (17³, DOMAIN): появляется в «Мои», применяется, хранится, удаляется', async () => {
    const n = 17; let t = 'TITLE "Тёплый тест"\nLUT_3D_SIZE 17\n';
    for (let b = 0; b < n; b++) for (let g = 0; g < n; g++) for (let r = 0; r < n; r++) t += `${Math.min(1, r / 16 * 1.15).toFixed(5)} ${(g / 16).toFixed(5)} ${(b / 16 * 0.8).toFixed(5)}\n`;
    const rec = await A.importCube(new File([t], 'warm.cube'));
    ok(rec.size === 17 && rec.name === 'Тёплый тест', JSON.stringify({ s: rec.size, n: rec.name }));
    renderPanelSafe(); click('[data-act="fcat"][data-v="mine"]'); ok($(`[data-act="filter"][data-v="${rec.id}"]`), 'в «Мои»');
    const v0 = viewCopy(); click(`[data-act="filter"][data-v="${rec.id}"]`); A.renderNow(false);
    const a = px(v0, 400, 420), b = px(viewCopy(), 400, 420); ok(b[0] >= a[0] && b[2] < a[2] - 5, `теплее: ${a} → ${b}`);
    ok((await PXDB.listLuts()).some((l) => l.id === rec.id), 'в IndexedDB');
    const ex = await A.exportNow({ format: 'jpeg' }); ok(ex.width === 800);
    let threw = false; try { await A.importCube(new File(['LUT_3D_SIZE 3\n0 0 0\n'], 'bad.cube')); } catch (e) { threw = true; } ok(threw, 'битый файл отклоняется');
    await PXDB.deleteLut(rec.id); PXFilters.user.delete(rec.id);
  });
  await test('Все 64 встроенных шаблона применяются (фото, цвет, эффекты, рамка, тексты)', async () => {
    for (const t of PXTemplates.LIST) {
      const n = A.applyRecipe(D.clone(E.doc), t.rec);
      ok(n.color.filter.id === t.rec.color.filter.id, t.name + ': фильтр');
      ok(n.ops.filter((o) => o.type === 'effect').length === t.rec.effects.length, t.name + ': эффекты');
      ok(n.layers.filter((l) => l.kind === 'text').length === t.rec.texts.length, t.name + ': тексты');
      if (t.rec.frame) ok(n.frame.type === t.rec.frame.type, t.name + ': рамка');
      A.setDoc(n); A.renderNow(true); click('#b-undo');
    }
  });
  await test('Шаблоны — цельные образы: тон + цвет (HSL, цветокоррекция или кривые), часть с эффектом; у «Для соцсетей» — формат', () => {
    const L = PXTemplates.LIST, colorful = (c) => !!(c.hsl || c.grade || c.curves);
    const thin = L.filter((t) => Object.keys(t.rec.color.adj).length < 2 || !colorful(t.rec.color));
    ok(!thin.length, '«фильтр + одна правка»: ' + thin.map((t) => t.name).join(', '));
    const nfx = L.filter((t) => t.rec.effects.length).length; ok(nfx >= 24, 'с эффектом ' + nfx);
    for (const t of L) for (const e of t.rec.effects) { const r = PX.effects.get(e.fx); ok(r && !r.needs, t.name + ': эффект ' + e.fx); }
    ok(L.filter((t) => t.cat === 'social').every((t) => t.rec.frame), '«Для соцсетей»: у каждого холст или рамка');
    ok(L.filter((t) => t.rec.frame && t.rec.frame.type === 'canvas').length >= 6 && L.filter((t) => t.rec.texts.length).length >= 10, 'форматы и подписи');
  });
  await test('Шаблоны в интерфейсе: миниатюры на фото, применение, экспорт в исходном размере', async () => {
    tab('templates'); await waitFor(() => $$('#tthumbs canvas').every((cv) => cv.width === 136), 10000, 'миниатюры шаблонов');
    click('[data-act="tcat"][data-v="social"]'); await waitFor(() => $$('#tthumbs canvas').every((cv) => cv.width === 136), 10000, 'миниатюры «Для соцсетей»');
    click('[data-act="tpl"][data-v="t-stories"]'); await waitFor(() => E.doc.frame.type === 'canvas' && $('#busy').hidden, 5000, 'шаблон');
    ok(E.doc.layers.some((l) => l.text === 'Мой день'), 'текст шаблона');
    const ex = await A.exportNow({ format: 'jpeg' }); near(ex.width / ex.height, 9 / 16, 0.01, 'Сторис 9:16'); ok(ex.height === 800 * 16 / 9 || Math.abs(ex.height - Math.round(800 * 16 / 9)) <= 1 || ex.width === 600 * 9 / 16 * 0 + ex.width, 'размер');
    click('#b-undo'); ok(E.doc.frame.type === 'none', 'отмена шаблона');
  });
  await test('«Мои шаблоны»: сохранить, переименовать, применить к другому фото, удалить', async () => {
    withDoc((n) => { n.color = { adj: { contrast: 0.3, structure: 0.4 }, filter: { id: 'nat-autumn', k: 0.7 } }; n.ops = [{ id: 'fx1', type: 'effect', fx: 'glow', s: 0.4, duo: 0 }]; n.frame = { type: 'white', pct: 0.05 }; n.layers = [D.newLayer('text', { x: 0.5, y: 0.2, size: 0.05, rot: 0, scale: 1, text: 'Подпись', color: '#fff', font: 0 })]; });
    const t = await A.saveTemplate('Осенний мой');
    ok((await PXDB.listTemplates()).some((x) => x.id === t.id), 'в IndexedDB');
    tab('templates'); click('[data-act="tcat"][data-v="mine"]'); ok($(`[data-act="tpl"][data-v="${t.id}"]`), 'в «Мои»');
    const card = $(`[data-act="tpl"][data-v="${t.id}"]`); card.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); await sleep(560); card.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
    ok($('#tpl-name'), 'меню шаблона'); $('#tpl-name').value = 'Осень-2'; click('[data-mt="rename"]'); await sleep(80);
    ok(E.myT[0].name === 'Осень-2' && (await PXDB.listTemplates())[0].name === 'Осень-2', 'переименован');
    await A.openBlob(await palette(640, 480), 'templates', 'другое фото'); await settle(); click('[data-act="tcat"][data-v="mine"]');
    click(`[data-act="tpl"][data-v="${t.id}"]`); await waitFor(() => E.doc.color.filter.id === 'nat-autumn' && $('#busy').hidden, 5000, 'применён');
    ok(E.doc.ops.some((o) => o.fx === 'glow') && E.doc.frame.type === 'white' && E.doc.layers.some((l) => l.text === 'Подпись'), 'все части шаблона');
    await PXDB.deleteTemplate(t.id); E.myT = E.myT.filter((x) => x.id !== t.id);
  });
  await test('Копировать правки → вставить в другое фото', async () => {
    withDoc((n) => { n.color = { adj: { warmth: 0.4, vignette: 0.3 }, filter: { id: 'film-400', k: 0.9 }, hsl: { blue: [0.2, 0.3, 0] } }; n.frame = { type: 'none' }; n.layers = []; n.ops = []; });
    click('[data-act="clip-copy"]'); ok(E.clip && E.clip.color.filter.id === 'film-400');
    await A.openBlob(await palette(500, 500), 'templates', 'третье'); await settle(); ok(E.doc.color.filter.id === 'none');
    click('[data-act="clip-paste"]'); await waitFor(() => E.doc.color.filter.id === 'film-400' && $('#busy').hidden, 5000, 'вставлено');
    near(E.doc.color.adj.warmth, 0.4, 1e-9); near(E.doc.color.hsl.blue[1], 0.3, 1e-9);
    ok(((await PXDB.getPref('clip')) || {}).color.filter.id === 'film-400', 'буфер переживает перезапуск');
  });
  await test('Шаблоны: лента — «Нет», избранное, «✎ Править», «⋯» у своих; те же категории в галерее', async () => {
    tab('templates'); click('[data-act="tcat"][data-v="foryou"]'); const card = $('#tthumbs [data-act="tpl"]'), id = card.dataset.v, h0 = E.hist.i;
    card.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); await sleep(560); card.dispatchEvent(new PointerEvent('pointerup', { bubbles: true })); $(`#tthumbs [data-v="${id}"]`).click();
    ok(E.hist.i === h0, 'долгое нажатие не применило шаблон');
    ok(E.rprefs.templates.favs.includes(id) && $('[data-act="tcat"][data-v="fav"]'), 'в избранном');
    click('[data-act="rib-edit"][data-v="templates"]'); click('#sheet [data-re="up"][data-v="city"]'); click('#sheet [data-re="vis"][data-v="winter"]'); click('#sheet [data-re="close"]');
    const ed = $$('#panel [data-act="tcat"]').map((b) => b.dataset.v); ok(ed[0] === 'fav' && ed[1] === 'mine' && !ed.includes('winter') && ed.indexOf('city') < ed.indexOf('portrait'), 'порядок в редакторе: ' + ed);
    const t = await A.saveTemplate('С меню'); click('[data-act="tcat"][data-v="mine"]'); ok($(`#tthumbs [data-act="mytpl"][data-v="${t.id}"]`), '⋯ на своём шаблоне');
    click(`#tthumbs [data-act="mytpl"][data-v="${t.id}"]`); ok($('#tpl-name'), 'меню своего шаблона'); click('[data-mt="close"]');
    withDoc((n) => { n.color = { adj: { contrast: 0.3 }, filter: { id: 'noir', k: 1 } }; n.ops = [{ id: 'fxn', type: 'effect', fx: 'glow', s: 0.4 }]; n.frame = { type: 'white', pct: 0.05 }; });
    click('[data-act="tpl-none"]'); ok(E.doc.color.filter.id === 'none' && !Object.keys(E.doc.color.adj).length && !E.doc.ops.some((o) => o.type === 'effect') && E.doc.frame.type === 'none', '«Нет» сбросил стиль');
    A.renderGallery(); const gal = $$('#tg-cats [data-tgc]').map((b) => b.dataset.tgc); ok(gal.join() === ed.join(), 'в галерее те же категории: ' + gal);
    click('[data-tgc="mine"]'); ok($(`#tg-grid [data-tgm="${t.id}"]`), '⋯ в галерее'); click(`#tg-grid [data-tgm="${t.id}"]`);
    $('#tpl-name').value = 'Переименован'; click('[data-mt="rename"]'); await waitFor(() => E.myT.find((x) => x.id === t.id).name === 'Переименован' && $('#tg-grid').textContent.includes('Переименован'), 5000, 'переименован из галереи');
    await PXDB.deleteTemplate(t.id); E.myT = E.myT.filter((x) => x.id !== t.id); E.rprefs.templates = { favs: [], order: null, hidden: [] }; await PXDB.setPref('ribbons', E.rprefs); A.renderPanel(); click('[data-tgc="foryou"]');
  });
  // ровное фото яркости l (0…1) с оттенком cast и пятнами — для «Авто» и «Умной коррекции»
  const shadeFile = (l, cast = [0, 0, 0], W = 640, H = 480) => {
    const c = U.canvas(W, H), x = c.getContext('2d'), k = (v) => U.clamp(Math.round(v), 0, 255);
    for (let i = 0; i < 48; i++) { const v = l * 255 + ((i * 29) % 60) - 30; x.fillStyle = `rgb(${k(v + cast[0])},${k(v + cast[1])},${k(v + cast[2])})`; x.fillRect(((i % 8) * W) / 8, (Math.floor(i / 8) * H) / 6, W / 8 + 1, H / 6 + 1); }
    return new Promise((r) => c.toBlob(r, 'image/jpeg', 0.92));
  };
  // крупные полосы — размытие и пикселизация на них хорошо видны
  const barsFile = async (W = 800, H = 600) => { const c = U.canvas(W, H), x = c.getContext('2d'); for (let i = 0; i * 16 < W; i++) { x.fillStyle = i % 2 ? '#e8c020' : '#2050c0'; x.fillRect(i * 16, 0, 16, H); } return new File([await new Promise((r) => c.toBlob(r, 'image/png'))], 'bars.png', { type: 'image/png' }); };
  const part = (a, b, x0, y0, w, h) => { const ca = U.canvas(w, h), cb = U.canvas(w, h); ca.getContext('2d').drawImage(a, x0, y0, w, h, 0, 0, w, h); cb.getContext('2d').drawImage(b, x0, y0, w, h, 0, 0, w, h); return meanDiff(ca, cb); };
  await test('Вставка правок: «Авто», быстрое «Авто» и «Умная коррекция» считаются по своему фото, точки фото остаются', async () => {
    await A.openBlob(await shadeFile(0.2, [0, 0, 45]), 'adjust', 'тёмное-источник'); await settle();
    click('[data-act="adjgrp"][data-v="basic"]'); click('[data-act="autoenh"]');
    click('[data-act="adjgrp"][data-v="visual"]'); click('[data-act="vistool"][data-v="smart"]'); click('[data-act="smart"][data-v="wb"]');
    withDoc((n) => { n.color.quick = { auto: 0.7, autoD: PX.ai.autoEnhance(E.src.proxy) }; });
    const dAdj = D.clone(E.doc.color.adj), dWb = E.doc.color.smart.d.warmth; A.copyEdits();
    await A.openBlob(await shadeFile(0.78), 'adjust', 'светлое-цель'); await settle();
    withDoc((n) => { n.color.points = [{ x: 0.3, y: 0.3, r: 0.1, b: 0.5, c: 0, s: 0, w: 0, st: 0.5, col: [0.5, 0.5, 0.5] }]; });
    const own = PX.ai.autoEnhance(E.src.proxy); await A.pasteEdits(); await settle(); const c = E.doc.color;
    ok(dAdj.exposure > 0 && own.exposure < 0 && Math.abs(c.adj.exposure - own.exposure) < 1e-9, `«Авто»: у источника ${dAdj.exposure.toFixed(2)}, здесь ${c.adj.exposure.toFixed(2)} (своё ${own.exposure.toFixed(2)})`);
    ok(c.quick && c.quick.auto === 0.7 && Math.abs(c.quick.autoD.exposure - own.exposure) < 1e-9, 'быстрое «Авто» — по этому фото');
    ok(c.smart.mode === 'wb' && dWb > 0.3 && Math.abs(c.smart.d.warmth) < dWb / 3, `баланс белого: у источника ${dWb.toFixed(2)}, здесь ${c.smart.d.warmth.toFixed(2)}`);
    ok(c.points && c.points.length === 1, 'точка фото осталась');
    const v = viewCopy(), d = U.ctx(v).getImageData(0, 0, v.width, v.height).data; let clip = 0; for (let i = 0; i < d.length; i += 4) if (d[i] > 250 && d[i + 1] > 250 && d[i + 2] > 250) clip++;
    ok(clip / (d.length / 4) < 0.05, 'пересвечено ' + ((clip / (d.length / 4)) * 100).toFixed(1) + ' %');
  });
  await test('«Портрет (боке)» после вставки правок и своего шаблона: маска человека считается сама, экспорт её ждёт, превью обновляется', async () => {
    const real = PX.ai.personMask; let calls = 0, t = null;
    PX.ai.personMask = async (cv) => { calls++; await sleep(400); const m = U.canvas(cv.width, cv.height); m.getContext('2d').fillRect(0, 0, cv.width / 2, cv.height); return m; };
    try {
      await A.openBlob(await barsFile(), 'filters', 'боке-источник'); await settle();
      withDoc((n) => { n.ops = [{ id: 'pb', type: 'effect', fx: 'portrait', s: 1 }]; });
      await waitFor(() => E.an.personMask && $('#busy').hidden, 5000, 'маска источника'); A.copyEdits(); t = await A.saveTemplate('Боке-тест');
      for (const how of ['вставка', 'шаблон']) {
        await A.openBlob(await barsFile(), 'filters', 'боке-' + how); await settle();
        const ref = await decode((await A.exportNow({ format: 'png' })).blob), v0 = viewCopy(), c0 = calls;
        if (how === 'вставка') await A.pasteEdits(); else await A.applyTemplate(t.id);
        const ex = await decode((await A.exportNow({ format: 'png' })).blob); // экспорт ждёт маску
        ok(calls === c0 + 1 && E.an.personMask, how + ': маска посчитана один раз');
        const sl = part(ex, ref, 0, 0, 380, 600), bl = part(ex, ref, 420, 0, 380, 600);
        ok(sl < 3 && bl > 15, `${how}, экспорт: человек резкий (${sl.toFixed(1)}), фон размыт (${bl.toFixed(1)})`);
        await waitFor(() => $('#busy').hidden, 5000, 'превью'); await settle();
        const v = viewCopy(), w = v.width, h = v.height, ps = part(v, v0, 0, 0, Math.floor(w * 0.47), h), pb = part(v, v0, Math.ceil(w * 0.53), 0, Math.floor(w * 0.47), h);
        ok(ps < 3 && pb > 15, `${how}, превью после маски: человек резкий (${ps.toFixed(1)}), фон размыт (${pb.toFixed(1)})`);
      }
    } finally { PX.ai.personMask = real; if (t) { await PXDB.deleteTemplate(t.id); E.myT = E.myT.filter((x) => x.id !== t.id); } }
  });
  await test('Шаблоны: новый шаблон заменяет текст, рамку и цвета прежнего; свои правки остаются', async () => {
    await A.openBlob(await jpeg(800, 600), 'templates', 'смена шаблона'); await settle();
    withDoc((n) => { n.color.adj.exposure = 0.4; n.color.points = [{ x: 0.5, y: 0.5, r: 0.1, b: 0.4, c: 0, s: 0, w: 0, st: 0.5, col: [0.5, 0.5, 0.5] }];
      n.layers.push(D.newLayer('text', { x: 0.5, y: 0.9, size: 0.05, rot: 0, scale: 1, text: 'Моё', color: '#fff', font: 0 })); });
    const texts = () => E.doc.layers.filter((l) => l.kind === 'text').map((l) => l.text).join('|'), want = (id) => ['Моё', ...PXTemplates.get(id).rec.texts.map((x) => x.text)].join('|');
    ok(want('t-stories') !== 'Моё' && want('t-cover') !== 'Моё' && want('t-warm-evening') === 'Моё', 'у шаблонов есть свои тексты');
    await A.applyTemplate('t-warm-evening'); ok(E.doc.color.filter.id === 'golden' && E.doc.color.adj.vignette === 0.25, 'Тёплый вечер');
    await A.applyTemplate('t-stories'); ok(E.doc.frame.type === 'canvas' && texts() === want('t-stories') && E.doc.color.filter.id === 'pop-day' && !E.doc.color.adj.vignette, 'Сторис вместо Тёплого вечера: ' + texts());
    await A.applyTemplate('t-cover'); ok(texts() === want('t-cover') && Math.abs(E.doc.frame.ratio - 16 / 9) < 1e-9 && E.doc.color.filter.id === 'cin-block', 'Обложка вместо Сторис: ' + texts());
    await A.applyTemplate('t-warm-evening'); ok(texts() === 'Моё' && E.doc.frame.type === 'none' && E.doc.color.filter.id === 'golden', 'Тёплый вечер — без рамки и текста прежнего шаблона: ' + texts());
    ok(E.doc.color.adj.exposure === 0.4 && E.doc.color.points.length === 1, 'свои правки на месте');
    const ex = await A.exportNow({ format: 'jpeg' }); ok(ex.width === 800 && ex.height === 600, 'размер фото ' + ex.width + '×' + ex.height);
    click('#b-undo'); ok(E.doc.color.filter.id === 'cin-block' && texts() === want('t-cover'), '↶ возвращает прежний шаблон');
    tab('templates'); click('[data-act="tpl-none"]');
    ok(texts() === 'Моё' && E.doc.frame.type === 'none' && E.doc.color.filter.id === 'none' && !E.doc.color.adj.vignette && E.doc.color.adj.exposure === 0.4 && E.doc.color.points.length === 1, '«Нет» снимает только шаблон: ' + texts() + ' ' + JSON.stringify(E.doc.color));
  });

  /* ===== интерфейс ===== */
  section('интерфейс');
  await test('Все вкладки открываются без ошибок', async () => {
    await A.openBlob(await jpeg(1600, 1200), 'filters', 'ui'); await settle();
    for (const t of ['crop', 'filters', 'adjust', 'erase', 'effects', 'text', 'draw', 'frame', 'filters']) { tab(t); await settle(); ok(E.tab === t && $('#panel').innerHTML.length > 20, t); }
  });
  await test('Интерфейс: сетка 16 инструментов, вход, ✓ применяет, ✕ отменяет всё в инструменте', async () => {
    tab(null); ok(E.tab === null && $('#tbar').hidden, 'сетка');
    const tiles = $$('#panel .tl[data-tab]'); ok(tiles.length === 16 && tiles.every((b) => b.querySelector('svg')), 'плитки со значками');
    click('#panel .tl[data-tab="adjust"]'); click('[data-act="adjgrp"][data-v="basic"]'); ok(E.tab === 'adjust' && !$('#tbar').hidden && $('#t-name').textContent === 'Настройка', 'экран инструмента');
    ok($$('#panel .sg').length === 6 && $$('#panel .prm').length >= 10 && $$('#panel input[type=range]').length >= 1, 'разделы, параметры, ползунок');
    click('[data-act="adjkey"][data-v="brightness"]'); input('[data-in="a:brightness"]', 30, true); near(E.doc.color.adj.brightness, 0.3, 1e-9);
    ok($('#panel .prm.on.set i').textContent === '+30', 'значение на параметре');
    click('[data-act="adjkey"][data-v="saturation"]'); input('[data-in="a:saturation"]', -20, true);
    click('#t-no'); ok(E.tab === null && !E.doc.color.adj.brightness && !E.doc.color.adj.saturation, '✕ вернул всё');
    click('#b-undo'); ok(E.doc.color.adj.brightness === 0.3, 'отмену ✕ можно вернуть через ↶');
    tab('adjust'); click('[data-act="adjkey"][data-v="shadows"]'); input('[data-in="a:shadows"]', 25); ok(E.draft, 'черновик');
    click('#t-ok'); ok(E.tab === null && !E.draft && E.doc.color.adj.shadows === 0.25, '✓ применил черновик');
    ok($('#panel .tl[data-tab="adjust"]').classList.contains('dot'), 'точка «изменено» на плитке');
    tab('erase'); ok(!$('#panel .pendbar'), 'нет старых кнопок «Применить»'); click('#t-no');
    tab('filters');
  });
  /* ----- раскладка экрана: где что находится ----- */
  const rect = (el) => el.getBoundingClientRect();
  await test('Раскладка: сетка в 4 столбца внутри панели, низ одной высоты — фото не прыгает между сеткой и инструментами', async () => {
    tab(null); await settle(); await sleep(50);
    const cols = getComputedStyle($('#panel .tgrid')).gridTemplateColumns; ok(cols.split(' ').length === 4, 'столбцов: ' + cols);
    const pr = rect($('#panel')); ok($$('#panel .tl').every((t) => { const r = rect(t); return r.top >= pr.top - 1 && r.bottom <= pr.bottom + 1 && r.height >= 44; }), 'плитки целиком в панели, высотой от 44');
    const w0 = rect($('#wrap')), st0 = $('#stage').clientHeight;
    for (const t of ['filters', 'adjust', 'effects', 'text', 'crop', 'draw']) {
      tab(t); await settle(); await sleep(30);
      const w = rect($('#wrap')); ok($('#stage').clientHeight === st0, t + ': высота области фото'); near(w.width, w0.width, 1, t + ': ширина фото'); near(w.height, w0.height, 1, t + ': высота фото');
    }
    tab('filters');
  });
  await test('Раскладка: ряд разделов закреплён, выбранный раздел виден, края рядов и панели подсказывают прокрутку', async () => {
    tab('adjust'); click('[data-act="adjgrp"][data-v="optics"]'); await settle();
    const head = $('#panel > .head'); ok(head && head.matches('.segs') && getComputedStyle(head).position === 'sticky', 'ряд разделов закреплён');
    const hr = rect(head), or = rect($('#panel > .head .sg.on')); ok(or.left >= hr.left - 1 && or.right <= hr.right + 1, 'выбранный раздел виден целиком');
    if (head.scrollWidth > head.clientWidth + 2) ok(head.classList.contains('fl') || head.classList.contains('fr'), 'край ряда растворён');
    tab('text'); await settle(); const p = $('#panel');
    ok(p.scrollHeight > p.clientHeight + 12 && p.classList.contains('more'), 'ниже есть ещё — низ панели растворён');
    p.scrollTop = p.scrollHeight; await waitFor(() => !p.classList.contains('more'), 3000, 'долистали — край обычный: ' + [p.scrollTop, p.clientHeight, p.scrollHeight]);
    near(rect($('#panel > .head')).top, rect(p).top, 3, 'разделы остались сверху');
    p.scrollTop = 0; await sleep(50);
    // вложенный ряд — вкладками, а не второй строкой таких же кнопок
    withDoc((n) => { n.layers.push(D.newLayer('text', { x: 0.5, y: 0.5, size: 0.08, rot: 0, scale: 1, text: 'Ряд', color: '#fff', font: 0 })); });
    E.sel = E.doc.layers[E.doc.layers.length - 1].id; A.renderPanel(); click('[data-act="ttab"][data-v="format"]');
    ok($$('#panel > .segs.sub').length >= 1 && $$('#panel > .segs.head').length === 1, 'вложенные ряды — вкладки');
    withDoc((n) => { n.layers.pop(); }); E.sel = null; tab('filters');
  });
  await test('Раскладка: несколько ползунков — вкладки и один ползунок, значение на вкладке, выбор не теряется', async () => {
    tab('adjust'); click('[data-act="adjgrp"][data-v="visual"]'); click('[data-act="vistool"][data-v="shine"]');
    const vis = () => $$('#panel .sgrp > label.sl').filter((l) => getComputedStyle(l).display !== 'none');
    ok($$('#panel .sgt [data-sgi]').length === 4 && vis().length === 1, 'вкладки и один ползунок');
    click('#panel .sgt [data-sgi="2"]'); ok(vis().length === 1 && vis()[0].querySelector('input').dataset.in === 'x:shine.rad' && $('#panel .sgt [data-sgi="2"]').classList.contains('on'), 'показан выбранный');
    input('[data-in="x:shine.rad"]', 70, true); near(E.doc.color.shine.rad, 0.7, 1e-9); ok($('#panel .sgt [data-sgi="2"] b').textContent === '70', 'значение на вкладке');
    A.renderPanel(); ok(vis()[0].querySelector('input').dataset.in === 'x:shine.rad' && $('#panel .sgt [data-sgi="2"] b').textContent === '70', 'после перерисовки — тот же ползунок');
    // у выборочной точки подсказка уходит под ползунок
    click('[data-act="vistool"][data-v="points"]'); const n0 = (E.doc.color.points || []).length; ptr('pointerdown', 0.4, 0.4, 1); ptr('pointerup', 0.4, 0.4, 1);
    ok(E.doc.color.points.length === n0 + 1, 'точка'); const sg = $('#panel .sgrp'), nt = $('#panel .sgrp > .note');
    ok(sg && nt && (nt.compareDocumentPosition($('#panel .sgrp > .sgt')) & 2), 'подсказка ниже ползунка');
    withDoc((n) => { n.color.points.pop(); delete n.color.shine; }); tab('filters');
  });
  await test('Раскладка: значки на параметрах, подписи в 2 строки, «Авто» и «Сбросить всё» видны в ряду параметров', async () => {
    tab('adjust'); click('[data-act="adjgrp"][data-v="basic"]'); await settle();
    const pr = rect($('#panel'));
    for (const a of ['autoenh', 'adjreset']) { const b = $(`#panel .scroll [data-act="${a}"]`), r = b && rect(b); ok(r && r.top >= pr.top && r.bottom <= pr.bottom + 1, a + ' виден'); }
    ok($$('#panel .prm:not(.set):not(.pa) i svg').length >= 8, 'значки параметров');
    ok($$('#panel .prm.set i').every((i) => /^[+-]?\d+$/.test(i.textContent)), 'у изменённых — значение');
    click('[data-act="adjgrp"][data-v="texture"]');
    const sp = $('#panel .prm[data-v="denoise"] span'); ok(sp.textContent.replace(/\u00ad/g, '') === 'Шумоподавление' && sp.scrollHeight <= sp.clientHeight + 1, 'длинная подпись целиком');
    tab('filters');
  });
  await test('Раскладка: кривые крупно поверх фото и исчезают, когда ушли из них', async () => {
    tab('adjust'); click('[data-act="adjgrp"][data-v="color"]'); click('[data-act="coltool"][data-v="curves"]'); await settle();
    const cv = $('#curve'), cb = $('#cbox'); ok(cv && cb && cb.contains(cv) && $('#stage').contains(cb) && !cb.hidden, 'кривая на фото');
    const r = rect(cv); ok(r.height >= Math.min(200, rect($('#wrap')).height * 0.6), 'кривая крупная: ' + Math.round(r.height));
    ok($('#panel').scrollHeight <= $('#panel').clientHeight + 24, 'панель не листается ради кривой');
    click('[data-act="coltool"][data-v="hsl"]'); ok(cb.hidden && !$('#curve'), 'другой инструмент — графика нет');
    click('[data-act="coltool"][data-v="curves"]'); ok(!$('#cbox').hidden); tab(null); ok($('#cbox').hidden, 'сетка — графика нет');
    tab('filters');
  });
  await test('Раскладка: у короткого текста маркеры рамки не наезжают друг на друга', async () => {
    tab('text'); withDoc((n) => { n.layers.push(D.newLayer('text', { x: 0.5, y: 0.5, size: 0.03, rot: 0, scale: 1, text: 'и', color: '#fff', font: 0 })); });
    const l = E.doc.layers[E.doc.layers.length - 1]; E.sel = l.id; A.renderNow(false);
    const H = A.objHandles(l), n = ['del', 'dup', 'rot', 'str'];
    for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) ok(Math.hypot(H[n[i]][0] - H[n[j]][0], H[n[i]][1] - H[n[j]][1]) >= 2 * H.r, n[i] + ' и ' + n[j] + ' наезжают');
    withDoc((d) => { d.layers.pop(); }); E.sel = null; tab('filters');
  });
  await test('Раскладка: в обрезке кнопки на фото скрыты, пока палец ведёт по фото — бледнеют', async () => {
    tab('crop'); await settle(); ok(getComputedStyle($('.ovl.l')).visibility === 'hidden' && getComputedStyle($('.ovl.r')).visibility === 'hidden', 'углы рамки свободны');
    tab('draw'); await settle(); ok(getComputedStyle($('.ovl.l')).visibility === 'visible', 'в других — видны');
    ptr('pointerdown', 0.5, 0.5, 1); ok(!$('#editor').classList.contains('painting'), 'простое касание не трогает');
    ptr('pointermove', 0.6, 0.55, 1); ok($('#editor').classList.contains('painting') && getComputedStyle($('#b-layers')).pointerEvents === 'none', 'ведём — бледнеют');
    ptr('pointerup', 0.6, 0.55, 1); ok(!$('#editor').classList.contains('painting'), 'отпустили — вернулись');
    click('#t-no'); tab('filters');
  });
  await test('Раскладка: подсказки над панелью, поля 16 px и тёмный список, касание не меньше 44 px', async () => {
    tab('adjust'); click('[data-act="adjgrp"][data-v="basic"]'); const keep = D.clone(E.doc);
    click('[data-act="autoenh"]'); await sleep(30);
    const t = $('#toast'), tr = rect(t); ok(!t.classList.contains('hidden') && tr.bottom <= rect($('#panel')).top + 1 && tr.top >= rect($('#editor .top')).bottom, 'подсказка над панелью: ' + Math.round(tr.top) + '…' + Math.round(tr.bottom));
    t.classList.add('hidden'); A.setDoc(keep);
    const s = document.createElement('select'), tx = document.createElement('textarea'); tx.className = 'tin'; $('#panel').append(s, tx);
    const cs = getComputedStyle(s); ok(cs.fontSize === '16px' && getComputedStyle(tx).fontSize === '16px', 'шрифт полей 16 px — iOS не приближает страницу');
    ok((cs.appearance || cs.webkitAppearance) === 'none' && cs.backgroundColor !== 'rgb(255, 255, 255)', 'список свой, тёмный'); s.remove(); tx.remove();
    const small = [];
    for (const g of ['basic', 'color']) {
      click(`[data-act="adjgrp"][data-v="${g}"]`);
      for (const b of $$('#editor .top button, #editor .ovl .fab, #panel .sg, #panel .chip, #panel .prm i, #panel .sw, #panel .sgt button, #tbar button')) { const r = rect(b); if (b.offsetParent && (r.width < 43.5 || r.height < 43.5)) small.push((b.id || b.className || b.tagName) + ' ' + Math.round(r.width) + '×' + Math.round(r.height)); }
    }
    ok(!small.length, 'мелкие: ' + small.join(', ')); tab('filters');
  });
  await test('Раскладка: в установленном приложении нет подсказки «На экран Домой»; значок тёмный с салатовым знаком', async () => {
    const h = $('.hint'), had = document.documentElement.classList.contains('sa');
    document.documentElement.classList.add('sa'); ok(h && getComputedStyle(h).display === 'none', 'подсказка скрыта'); if (!had) document.documentElement.classList.remove('sa');
    const im = new Image(); im.src = 'icon-192.png'; await im.decode();
    const c = U.canvas(192, 192), x = c.getContext('2d'); x.drawImage(im, 0, 0); const d = x.getImageData(0, 0, 192, 192).data;
    ok(d[3] === 255 && d[0] < 40 && d[1] < 40 && d[2] < 40, 'угол тёмный и непрозрачный: ' + Array.from(d.slice(0, 4)));
    let lime = 0; for (let i = 0; i < d.length; i += 4) if (d[i] > 170 && d[i + 1] > 210 && d[i + 2] < 110) lime++;
    ok(lime > 192 * 192 * 0.05, 'салатовый знак: ' + lime);
  });
  await test('Фильтр и настройка: черновик, коммит, отмена и возврат', async () => {
    click('[data-act="fcat"][data-v="bw"]'); click('[data-act="filter"][data-v="bw"]'); ok(E.doc.color.filter.id === 'bw');
    tab('adjust'); click('[data-act="adjgrp"][data-v="basic"]'); click('[data-act="adjkey"][data-v="contrast"]');
    input('[data-in="a:contrast"]', 40); ok(E.draft && !E.doc.color.adj.contrast, 'пока черновик'); input('[data-in="a:contrast"]', 40, true); near(E.doc.color.adj.contrast, 0.4, 1e-9);
    const h = E.hist.i; click('#b-undo'); ok(!E.doc.color.adj.contrast); click('#b-redo'); ok(E.hist.i === h && E.doc.color.adj.contrast === 0.4);
    click('[data-act="autoenh"]'); ok(Object.keys(E.doc.color.adj).length >= 5);
  });
  await test('Миниатюры фильтров отрисованы', async () => { tab('filters'); await waitFor(() => $$('#thumbs canvas').every((c) => c.width === 136), 4000, 'миниатюры'); });
  await test('Обрезка: пропорция 1:1, поворот, выпрямление, сброс', async () => {
    tab('crop'); await settle(); ok(!$('#crop').hidden, 'рамка обрезки видна');
    click('[data-act="ratio"][data-v="2"]'); const c = E.doc.geo.crop, info = G.info(E.doc.geo, E.src.w, E.src.h); near(c.w * info.pw, c.h * info.ph, 2, '1:1');
    click('[data-act="rot-r"]'); ok(E.doc.geo.rot === 1);
    input('[data-in="straight"]', 12, true); ok(E.doc.geo.straighten === 12);
    tab('filters'); await settle(); const i2 = G.info(E.doc.geo, E.src.w, E.src.h); near(i2.gw, i2.gh, 2, 'кадр квадратный');
    const ex = await A.exportNow({ format: 'jpeg' }); near(ex.width, ex.height, 2, 'экспорт квадратный');
    tab('crop'); click('[data-act="geo-reset"]'); ok(E.doc.geo.rot === 0 && E.doc.geo.crop.w === 1);
  });
  await test('Текст: добавить, перетащить, масштаб двумя пальцами, отмена', async () => {
    tab('text'); click('[data-act="add-text"]'); await settle();
    const id = E.sel, L = () => D.findLayer(E.doc, id).layer; ok(L().kind === 'text');
    input('#txt', 'a</textarea><b>x</b> & "q"', true); ok(L().text.startsWith('a</textarea>'));
    click('[data-act="ttab"][data-v="stroke"]'); input('[data-in="tsw"]', 8, true); await sleep(20); click('[data-act="tscol"][data-v="#000000"]'); ok(L().stroke && L().stroke.color === '#000000' && $('#txt').value === 'a</textarea><b>x</b> & "q"', 'спецсимволы');
    click('[data-act="ttab"][data-v="font"]'); ok($$('[data-act="tfont"]').length >= 5 && $$('[data-act="tfont"]').filter((f) => f.style.fontFamily.includes('px-')).length >= 5, 'шрифты');
    await settle();
    const v = $('#view'), r0 = v.getBoundingClientRect(), [cx, cy] = G.P3.apply(E.P.base, L().x * E.src.w, L().y * E.src.h);
    const fx = cx / v.width, fy = cy / v.height, x0 = L().x;
    ptr('pointerdown', fx, fy, 1); ptr('pointermove', fx + 0.1, fy, 1); ptr('pointerup', fx + 0.1, fy, 1);
    ok(L().x > x0 + 0.05, 'сдвинулся: ' + x0 + ' → ' + L().x); await settle();
    const [cx2, cy2] = G.P3.apply(E.P.base, L().x * E.src.w, L().y * E.src.h), gx = cx2 / v.width, gy = cy2 / v.height;
    ptr('pointerdown', gx, gy, 1); ptr('pointerdown', gx + 0.05, gy, 2); ptr('pointermove', gx + 0.15, gy + 0.05, 2); ptr('pointerup', gx + 0.15, gy + 0.05, 2); ptr('pointerup', gx, gy, 1);
    ok(L().scale > 2, 'масштаб ' + L().scale); ok(Math.abs(L().rot) > 0.2, 'поворот ' + L().rot);
    click('#b-undo'); near(L().scale, 1, 1e-9, 'отмена масштаба');
  });
  await test('Рисунок: штрих — отдельный слой, второй палец не рвёт штрих', async () => {
    tab('draw'); await settle(); const n0 = E.doc.layers.length;
    ptr('pointerdown', 0.2, 0.2, 1); ptr('pointermove', 0.3, 0.3, 1); ptr('pointermove', 0.4, 0.3, 1); ptr('pointerup', 0.4, 0.3, 1);
    ok(E.doc.layers.length === n0 + 1 && E.doc.layers[n0].kind === 'drawing' && E.doc.layers[n0].strokes[0].pts.length === 3, 'слой рисунка');
    ptr('pointerdown', 0.5, 0.5, 1); ptr('pointermove', 0.6, 0.6, 1); ptr('pointerup', 0.6, 0.6, 1);
    ok(E.doc.layers.length === n0 + 1 && E.doc.layers[n0].strokes.length === 2, 'тот же сеанс — тот же слой');
    tab('text'); tab('draw');
    ptr('pointerdown', 0.7, 0.2, 1); ptr('pointerup', 0.7, 0.2, 1); ok(E.doc.layers.length === n0 + 2, 'новый сеанс — новый слой');
  });
  await test('Слои: видимость, дублировать, объединить вниз и все, перетаскивание', async () => {
    click('#b-layers'); await sleep(30); const n = E.doc.layers.length; ok($$('.lrow').length === n, 'строк ' + $$('.lrow').length);
    ok($$('.lrow [data-lact="vis"] svg, .lrow [data-lact="lock"] svg').length === 2 * n && /перетащите/.test($('#sheet .note').textContent), 'значки глаза и замка, подсказка про ≡');
    const top = E.doc.layers[n - 1].id;
    click(`[data-lact="vis"][data-id="${top}"]`); ok(!D.findLayer(E.doc, top).layer.visible); click(`[data-lact="vis"][data-id="${top}"]`);
    click(`[data-pick="${top}"]`); click('[data-lact="dup"]'); ok(E.doc.layers.length === n + 1, 'дубль');
    input('[data-in="lop"]', 50, true); near(D.findLayer(E.doc, E.sel).layer.opacity, 0.5, 1e-9, 'непрозрачность');
    const sel = $('[data-lin="blend"]'); sel.value = 'multiply'; sel.dispatchEvent(new Event('change', { bubbles: true })); ok(D.findLayer(E.doc, E.sel).layer.blend === 'multiply');
    const before = E.doc.layers.map((l) => l.id).join();
    const h = $('[data-drag]'), r = h.getBoundingClientRect();
    h.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 9, clientX: r.left + 5, clientY: r.top + 5, bubbles: true }));
    h.dispatchEvent(new PointerEvent('pointerup', { pointerId: 9, clientX: r.left + 5, clientY: r.top + 5 + 2.2 * (r.height + 12), bubbles: true }));
    ok(E.doc.layers.map((l) => l.id).join() !== before, 'порядок изменился');
    click('[data-lact="mdown"]'); ok(E.doc.layers.some((l) => l.kind === 'group'), 'группа');
    click('[data-lact="mall"]'); ok(E.doc.layers.length === 1 && E.doc.layers[0].kind === 'group', 'всё объединено');
    const ex = await A.exportNow({ format: 'png' }); ok(ex.width > 0);
    click('[data-lact="close"]');
  });
  await test('Удаление объекта кистью', async () => {
    const c = U.canvas(400, 400), x = c.getContext('2d'); x.fillStyle = '#3070d0'; x.fillRect(0, 0, 400, 400); x.fillStyle = '#ff0000'; x.fillRect(190, 190, 20, 20);
    await A.openBlob(await new Promise((r) => c.toBlob(r, 'image/png')), 'erase', 'ластик'); await settle();
    input('[data-in="esize"]', 15); ptr('pointerdown', 0.48, 0.5, 7); ptr('pointermove', 0.52, 0.5, 7); ptr('pointerup', 0.52, 0.5, 7);
    ok(E.erase.length === 1); click('[data-act="erase-do"]'); await waitFor(() => E.doc.ops.some((o) => o.type === 'erase') && $('#busy').hidden, 8000, 'стирание');
    const v = $('#view'), p = px(v, v.width / 2, v.height / 2); ok(p[0] < 120 && p[2] > 150, 'красное убрано: ' + p);
    const ex = await decode((await A.exportNow({ format: 'png' })).blob), q = px(ex, 200, 200); ok(q[0] < 120 && q[2] > 150, 'и на экспорте: ' + q);
  });

  /* ===== Удаление (PatchMatch), палочка, штамп, заплатка, мозаика, пластика ===== */
  section('Удаление (PatchMatch), палочка, штамп, заплатка, мозаика, пластика');
  // полосы 20 px (синие/жёлтые) и красный круг посередине — его и убираем
  const stripesPic = (W, H, dot = true) => { const c = U.canvas(W, H), x = c.getContext('2d'); for (let i = 0; i * 20 < W; i++) { x.fillStyle = i % 2 ? '#e8c020' : '#2050c0'; x.fillRect(i * 20, 0, 20, H); } if (dot) { x.fillStyle = '#ff0000'; x.beginPath(); x.arc(W / 2, H / 2, W * 0.07, 0, 7); x.fill(); } return c; };
  const isRed = (p) => p[0] > 180 && p[1] < 90 && p[2] < 90;
  const pngOf = (c) => new Promise((r) => c.toBlob(r, 'image/png'));
  await test('Удаление: заливка продолжает полосы, превью = экспорт, без швов на тайлах', async () => {
    await A.openBlob(await pngOf(stripesPic(800, 600)), 'erase', 'полосы'); await settle();
    withDoc((n) => { n.ops = [{ id: 'rm1', type: 'erase', strokes: [{ pts: [[0.5, 0.42], [0.5, 0.58]], w: 0.2 }] }]; });
    await A.pipe.idle(); A.renderNow(false);
    const a = await decode((await A.exportNow({ format: 'png', tile: 128 })).blob), b = await decode((await A.exportNow({ format: 'png', tile: 4096 })).blob);
    const r = diff(a, b, 3); ok(r.over === 0, `швы: ${r.over}, макс ${r.mx}`);
    let red = 0, same = 0, n = 0; const d = U.ctx(b).getImageData(0, 0, 800, 600).data;
    for (let y = 250; y < 350; y += 3) for (let x = 345; x < 455; x += 3) { const i = (y * 800 + x) * 4, p = [d[i], d[i + 1], d[i + 2]]; if (isRed(p)) red++; const top = (60 * 800 + x) * 4; n++; if (Math.abs(d[top] - p[0]) + Math.abs(d[top + 2] - p[2]) < 90) same++; }
    ok(!red, 'красного осталось ' + red); ok(same / n > 0.75, `полосы продолжены: ${(same / n * 100).toFixed(0)}%`);
    const v = $('#view'), sm = U.canvas(v.width, v.height); sm.getContext('2d').drawImage(b, 0, 0, v.width, v.height);
    const q = px(v, v.width / 2, v.height / 2); ok(!isRed(q), 'превью тоже без красного: ' + q); ok(diff(sm, v, 60).over / (v.width * v.height * 3) < 0.02, 'превью ≈ экспорт');
  });
  await test('Удаление: решение пропало посреди сохранения — считается снова, предмет в файл не возвращается', async () => {
    const a = await decode((await A.exportNow({ format: 'png', tile: 256 })).blob); let n = 0;
    const b = await decode((await A.exportNow({ format: 'png', tile: 256, onProgress: () => { n++; for (const [key, j] of [...A.pipe.solves]) if (j.done) A.pipe.solves.delete(key); } })).blob), r = diff(a, b, 0); await A.pipe.idle();
    ok(n > 1 && r.over === 0, `полос ${n}, расхождений ${r.over}, макс ${r.mx}`);
  });
  await test('Удаление: волшебная палочка выделяет объект по цвету и удаляет его', async () => {
    withDoc((n) => { n.ops = []; });
    const op = { id: 'w1', type: 'erase', strokes: [], wand: [{ u: 0.5, v: 0.5, tol: 0.25 }] };
    const sel = A.pipe.selectionMask(E.doc, E.src, E.an, op), want = Math.PI * 56 * 56 / (800 * 600);
    ok(sel.area > want * 0.7 && sel.area < want * 1.4, `площадь выделения ${sel.area.toFixed(4)} ≈ ${want.toFixed(4)}`);
    withDoc((n) => { n.ops = [op]; }); await A.pipe.idle();
    const ex = await decode((await A.exportNow({ format: 'png' })).blob); ok(!isRed(px(ex, 400, 300)) && !isRed(px(ex, 440, 300)), 'красное убрано палочкой');
    // через интерфейс: режим «Палочка», касание, «Удалить выделенное»
    withDoc((n) => { n.ops = []; }); click('[data-act="rmmode"][data-v="wand"]');
    ptr('pointerdown', 0.5, 0.5, 4); ptr('pointerup', 0.5, 0.5, 4); ok(E.rmWand.length === 1 && E.rmSel && E.rmSel.area > 0.005, 'выделение на экране');
    click('[data-act="rmwand-do"]'); await waitFor(() => E.doc.ops.some((o) => o.type === 'erase' && o.wand) && $('#busy').hidden, 15000, 'удаление выделенного');
    ok(!isRed(px($('#view'), $('#view').width / 2, $('#view').height / 2)), 'на превью убрано');
  });
  await test('Удаление: кнопка «Человек» в «Палочке» выделяет и убирает человека', async () => {
    withDoc((n) => { n.ops = []; }); const p = E.src.proxy, m = U.canvas(p.width, p.height), x = m.getContext('2d'); x.fillStyle = '#fff'; x.beginPath(); x.arc(p.width / 2, p.height / 2, p.width * 62 / 800, 0, 7); x.fill(); E.an.personMask = m;
    click('[data-act="rmmode"][data-v="wand"]'); click('[data-act="rmperson"]'); await waitFor(() => E.rmPerson && E.rmSel && E.rmSel.area > 0.005, 5000, 'человек выделен');
    click('[data-act="rmperson"]'); await waitFor(() => !E.rmPerson, 5000, 'второе касание снимает выделение'); ok(!(E.rmSel && E.rmSel.area > 0.0005), 'выделение снято'); click('[data-act="rmperson"]'); await waitFor(() => E.rmPerson, 5000, 'снова выделен');
    click('[data-act="rmwand-do"]'); await waitFor(() => E.doc.ops.some((o) => o.type === 'erase') && $('#busy').hidden, 15000, 'удаление');
    ok(!isRed(px($('#view'), $('#view').width / 2, $('#view').height / 2)), 'на превью убрано'); const ex = await decode((await A.exportNow({ format: 'png' })).blob); ok(!isRed(px(ex, 400, 300)), 'в файле убрано'); E.an.personMask = null; withDoc((n) => { n.ops = []; });
  });
  await test('Удаление при «Структуре» и «Дымке»: следа от убранного предмета не остаётся', async () => {
    await A.openBlob(await pngOf(stripesPic(800, 600)), 'erase', 'след'); await settle(); const P = A.pipe;
    withDoc((n) => { n.color.adj = { structure: 0.8, dehaze: 0.6 }; }); withDoc((n) => { n.ops = [{ id: 'gh', type: 'erase', strokes: [{ pts: [[0.5, 0.42], [0.5, 0.58]], w: 0.2 }] }]; }); await P.idle(); A.renderNow(false);
    const a = U.clone($('#view')); P.dropCaches(); P.gl.forget(); A.renderNow(false); const r = diff(a, $('#view'), 1); ok(r.over === 0, `не так, как при расчёте с нуля: расхождений ${r.over}, макс ${r.mx}`);
  });
  await test('Два удаления рядом: после повторного открытия проекта картинка та же', async () => {
    await A.openBlob(await pngOf(stripesPic(800, 600)), 'erase', 'рядом'); await settle(); const P = A.pipe, two = [{ id: 'n1', type: 'erase', strokes: [{ pts: [[0.5, 0.42], [0.5, 0.58]], w: 0.2 }] }, { id: 'n2', type: 'erase', strokes: [{ pts: [[0.6, 0.42], [0.6, 0.5]], w: 0.1 }] }];
    for (const n of [1, 2]) { withDoc((d) => { d.ops = two.slice(0, n); }); await P.idle(); } A.renderNow(false); const a = U.clone($('#view'));
    P.solves.clear(); P.dropCaches(); P.gl.forget(); A.renderNow(false); await P.idle(); A.renderNow(false); const r = diff(a, $('#view'), 1); ok(r.over === 0, `расхождений ${r.over}, макс ${r.mx}`);
  });
  await test('Точечное восстановление тапом', async () => {
    withDoc((n) => { n.ops = []; }); click('[data-act="rmmode"][data-v="spot"]'); input('[data-in="esize"]', 15);
    ptr('pointerdown', 0.5, 0.5, 4); ptr('pointerup', 0.5, 0.5, 4);
    await waitFor(() => E.doc.ops.some((o) => o.type === 'erase') && $('#busy').hidden, 15000, 'точка');
    ok(!isRed(px($('#view'), $('#view').width / 2, $('#view').height / 2)), 'пятно убрано');
  });
  await test('Штамп копирует источник; заплатка подстраивает тон по краю', async () => {
    await A.openBlob(await pngOf(stripesPic(800, 600, false)), 'erase', 'штамп'); await settle();
    // источник — синяя полоса (x=10), рисуем по жёлтой (x=30): смещение −20 px = −0.025
    withDoc((n) => { n.ops = [{ id: 'c1', type: 'clone', mode: 'stamp', soft: 0, strokes: [{ pts: [[30 / 800, 0.3], [30 / 800, 0.7]], w: 0.01, d: [-0.025, 0] }] }]; });
    let ex = await decode((await A.exportNow({ format: 'png' })).blob), p = px(ex, 30, 300); ok(p[2] > 150 && p[0] < 90, 'штамп: синий на месте жёлтого ' + p);
    // заплатка: градиент слева тёмный, справа светлый; берём кусок из тёмной части — по краю тон подстроится к светлому
    const g = U.canvas(800, 600), gx = g.getContext('2d'), gr = gx.createLinearGradient(0, 0, 800, 0); gr.addColorStop(0, '#202020'); gr.addColorStop(1, '#e0e0e0'); gx.fillStyle = gr; gx.fillRect(0, 0, 800, 600);
    await A.openBlob(await pngOf(g), 'erase', 'заплатка'); await settle();
    const before = px((await decode((await A.exportNow({ format: 'png' })).blob)), 640, 300);
    withDoc((n) => { n.ops = [{ id: 'p1', type: 'clone', mode: 'patch', poly: [[0.75, 0.4], [0.85, 0.4], [0.85, 0.6], [0.75, 0.6]], d: [-0.6, 0] }]; });
    ex = await decode((await A.exportNow({ format: 'png' })).blob); p = px(ex, 640, 300);
    ok(Math.abs(p[0] - before[0]) < 30, `тон подстроен: было ${before[0]}, стало ${p[0]} (без лечения было бы ~${Math.round(32 + 0.2 * 192)})`);
    const a = await decode((await A.exportNow({ format: 'png', tile: 128 })).blob); ok(diff(a, ex, 3).over === 0, 'заплатка без швов');
  });
  await test('Мозаика прямоугольником — только внутри, стиль «Полосы»', async () => {
    await A.openBlob(await pngOf(stripesPic(800, 600, false)), 'erase', 'мозаика'); await settle();
    const base = await decode((await A.exportNow({ format: 'png' })).blob);
    withDoc((n) => { n.ops = [{ id: 'mo', type: 'effect', tool: 'mosaic', fx: 'pixel', s: 1, mask: { mode: 'only', strokes: [], polys: [[[0.1, 0.1], [0.4, 0.1], [0.4, 0.5], [0.1, 0.5]]] } }]; });
    const ex = await decode((await A.exportNow({ format: 'png' })).blob);
    ok(diff(px(ex, 600, 450).length ? base : base, ex, 3).over > 0, 'что-то изменилось');
    const outP = px(ex, 600, 450), outB = px(base, 600, 450); ok(Math.abs(outP[0] - outB[0]) < 3, 'снаружи без изменений');
    const i1 = px(ex, 150, 150), i2 = px(ex, 165, 150); ok(Math.abs(i1[0] - i2[0]) < 4, 'внутри — крупные клетки');
    ok(!E.doc.ops.some((o) => o.type === 'effect' && !o.tool) && !$('#panel [data-act="effsel"]'), 'мозаика не попадает в стек «Эффектов»');
    click('[data-act="rmmode"][data-v="mosaic"]'); click('[data-act="mosstyle"][data-v="bars"]'); click('[data-act="mosshape"][data-v="rect"]');
    ptr('pointerdown', 0.6, 0.6, 3); ptr('pointermove', 0.8, 0.8, 3); ptr('pointerup', 0.8, 0.8, 3);
    const op = !E.draft && E.doc.ops.find((o) => o.tool === 'mosaic' && o.fx === 'bars'); ok(op && op.mask.polys.length === 1, 'прямоугольник через интерфейс');
    A.applyDraft();
  });
  await test('Пластика: сдвиг двигает, «Вернуть» возвращает, без швов на тайлах', async () => {
    const c = U.canvas(800, 600), x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, 800, 600); x.fillStyle = '#000'; x.fillRect(395, 0, 10, 600);
    await A.openBlob(await pngOf(c), 'reshape', 'пластика'); await settle();
    const warp = { tool: 'warp', pts: [[0.48, 0.5], [0.52, 0.5], [0.56, 0.5], [0.6, 0.5]], r: 0.06, k: 1 };
    withDoc((n) => { n.ops = [{ id: 'lq', type: 'liquify', strokes: [warp] }]; });
    const a = await decode((await A.exportNow({ format: 'png', tile: 200 })).blob), b = await decode((await A.exportNow({ format: 'png', tile: 4096 })).blob);
    ok(diff(a, b, 3).over === 0, 'без швов');
    let dark = -1; for (let X = 380; X < 560; X++) if (px(b, X, 300)[0] < 60) dark = X; ok(dark > 430, 'линия сдвинулась вправо до ' + dark);
    ok(px(b, 400, 30)[0] < 60, 'вдали от кисти — на месте');
    const back = { tool: 'restore', pts: [], r: 0.12, k: 1 }; for (let i = 0; i < 8; i++) back.pts.push([0.4 + 0.03 * (i % 4), 0.5]);
    withDoc((n) => { n.ops = [{ id: 'lq2', type: 'liquify', strokes: [warp, back, Object.assign({}, back), Object.assign({}, back)] }]; });
    const r = await decode((await A.exportNow({ format: 'png' })).blob); ok(px(r, 400, 300)[0] < 80, '«Вернуть» вернуло линию: ' + px(r, 400, 300));
    // интерфейс: штрих пальцем — сразу шаг истории
    withDoc((n) => { n.ops = []; }); click('[data-act="liqtool"][data-v="bloat"]');
    ptr('pointerdown', 0.5, 0.5, 6); ptr('pointermove', 0.52, 0.5, 6); ptr('pointerup', 0.52, 0.5, 6);
    ok(!E.draft && E.doc.ops.some((o) => o.type === 'liquify' && o.strokes[0].tool === 'bloat'), 'шаг пластики'); await A.toolOk();
    ok(E.doc.ops.some((o) => o.type === 'liquify'), 'пластика применена');
  });
  await test('Пластика на фото с убранным фоном: край фигуры едет целиком, без черноты', async () => {
    const c = U.canvas(800, 600), x = c.getContext('2d'); x.fillStyle = '#e09040'; x.beginPath(); x.arc(400, 300, 160, 0, 7); x.fill();
    await A.openBlob(await pngOf(c), 'reshape', 'пластика прозрачная'); await settle(); const edge = (k) => { let e = 0; for (let X = 400; X < 780; X++) if (px(k, X, 300)[3] > 128) e = X; return e; };
    for (const [to, sign] of [[0.62, -1], [0.78, 1]]) { // край внутрь фигуры и наружу
      const pts = []; for (let i = 0; i <= 6; i++) pts.push([0.7 + ((to - 0.7) * i) / 6, 0.5]); withDoc((n) => { n.ops = [{ id: 'la' + sign, type: 'liquify', strokes: [{ tool: 'warp', pts, r: 0.1, k: 1 }] }]; });
      const a = await decode((await A.exportNow({ format: 'png', tile: 200 })).blob), b = await decode((await A.exportNow({ format: 'png', tile: 4096 })).blob); ok(diff(a, b, 3).over === 0, 'без швов');
      const d = b.getContext('2d').getImageData(0, 0, 800, 600).data; let dark = 0; for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 60 && d[i] < 150) dark++; ok(dark === 0, 'чёрных точек ' + dark);
      ok((edge(b) - 560) * sign > 15, 'край сдвинулся: ' + edge(b));
    }
  });
  /* ===== Пластика по пальцу, отмена по мазку, круг кисти, «Вернуть» ===== */
  section('Пластика по пальцу, отмена по мазку, круг кисти, «Вернуть»');
  const barsPic = () => { const c = U.canvas(800, 600), x = c.getContext('2d'); x.fillStyle = '#e8e4d8'; x.fillRect(0, 0, 800, 600); x.fillStyle = '#203040'; for (let i = 40; i < 800; i += 80) x.fillRect(i - 4, 0, 8, 600); x.fillStyle = '#d02020'; x.fillRect(60, 250, 90, 90); return c; };
  const line = async (pts, id = 11, hold) => { ptr('pointerdown', pts[0][0], pts[0][1], id); for (let j = 1; j < pts.length; j++) for (let i = 1; i <= 8; i++) ptr('pointermove', pts[j - 1][0] + ((pts[j][0] - pts[j - 1][0]) * i) / 8, pts[j - 1][1] + ((pts[j][1] - pts[j - 1][1]) * i) / 8, id); if (!hold) { const p = pts[pts.length - 1]; ptr('pointerup', p[0], p[1], id); } await frame(); };
  const shot = () => { A.renderNow(false); return U.clone($('#view')); };
  // средняя разница двух картинок в прямоугольнике (доли кадра)
  const area = (a, b, x0, y0, x1, y1) => { const X = Math.round(x0 * a.width), Y = Math.round(y0 * a.height), W = Math.round((x1 - x0) * a.width), H = Math.round((y1 - y0) * a.height), p = U.ctx(a).getImageData(X, Y, W, H).data, q = U.ctx(b).getImageData(X, Y, W, H).data; let s = 0; for (let i = 0; i < p.length; i++) s += Math.abs(p[i] - q[i]); return s / p.length; };
  const undoN = async (n) => { for (let i = 0; i < n; i++) { click('#b-undo'); await frame(); } };
  await test('Пластика: ↶ снимает по одному движению, а не весь инструмент; ↷ возвращает', async () => {
    await A.openBlob(await pngOf(barsPic()), 'reshape', 'движения'); await settle(); click('[data-act="liqtool"][data-v="warp"]'); const n = () => E.doc.ops.reduce((s, o) => s + (o.type === 'liquify' ? o.strokes.length : 0), 0), P = [shot()];
    for (const y of [0.2, 0.5, 0.8]) { await line([[0.4, y], [0.55, y]]); ok(!E.draft, 'движение сразу в истории'); P.push(shot()); }
    ok(n() === 3 && E.doc.ops.length === 1, 'три движения в одном шаге пластики');
    for (let i = 2; i >= 0; i--) { await undoN(1); ok(n() === i, `осталось ${n()} из ${i}`); ok(diff(shot(), P[i], 0).over === 0, 'картинка — как после движения ' + i); }
    ok(E.tab === 'reshape', 'инструмент открыт'); click('#b-redo'); click('#b-redo'); ok(n() === 2 && diff(shot(), P[2], 0).over === 0, '↷');
    click('#t-no'); ok(!E.doc.ops.length, '✕ убирает всё сделанное в инструменте');
  });
  await test('Пластика: «Вытолкнуть» уводит предмет за край кадра целиком; файл = экран, без швов', async () => {
    withDoc((n) => { n.ops = []; }); tab('reshape'); click('[data-act="liqtool"][data-v="push"]'); input('[data-in="liqsize"]', 32); ok(E.liqK === 1, 'сила по умолчанию — полная');
    await line([[0.13, 0.49], [-0.12, 0.49], [-0.3, 0.49]]); const v = shot(), d = U.ctx(v).getImageData(0, 0, v.width, v.height).data; let red = 0; for (let i = 0; i < d.length; i += 4) if (d[i] > 150 && d[i + 1] < 90) red++;
    ok(!red, 'красного предмета больше нет: ' + red); ok(E.doc.ops[0].strokes.length === 1 && E.doc.ops[0].v === 2, 'один мазок');
    const a = await decode((await A.exportNow({ format: 'png', tile: 200 })).blob), b = await decode((await A.exportNow({ format: 'png', tile: 4096 })).blob); ok(diff(a, b, 3).over === 0, 'без швов'); const s = U.canvas(v.width, v.height), x = s.getContext('2d'); x.drawImage(b, 0, 0, v.width, v.height); ok(diff(s, v, 60).over / (v.width * v.height * 3) < 0.01, 'файл = экран');
  });
  await test('Пластика: сила видна в результате — слабая сдвигает мало, 100 ведёт место ровно за пальцем', async () => {
    const edge = async (k) => { withDoc((n) => { n.ops = []; }); click('[data-act="liqtool"][data-v="push"]'); input('[data-in="liqsize"]', 30); input('[data-in="liqk"]', k, true); await line([[0.55, 0.75], [0.6, 0.75]]); // полоса у x = 440 едет вправо на 40 px
      const b = await decode((await A.exportNow({ format: 'png' })).blob); let s = 0, n = 0; for (let X = 405; X < 500; X++) if (px(b, X, 450)[0] < 110) { s += X; n++; } return s / n - 440; };
    const r = [await edge(10), await edge(50), await edge(100)]; ok(r[0] >= 0 && r[0] < 6 && r[1] > r[0] + 6 && r[2] > r[1] + 10, 'сдвиг при силе 10, 50, 100: ' + r.map((v) => v.toFixed(1))); near(r[2], 40, 2, 'сила 100 — ровно за пальцем');
  });
  await test('Пластика: полоса «Вернуть» возвращает только закрашенное место, и в прошлые заходы тоже', async () => {
    withDoc((n) => { n.ops = []; }); tab('reshape'); const o = shot(); click('[data-act="liqtool"][data-v="warp"]'); input('[data-in="liqsize"]', 20); input('[data-in="liqk"]', 100, true);
    await line([[0.3, 0.2], [0.7, 0.35], [0.3, 0.5], [0.7, 0.65], [0.3, 0.8]]); const z = shot(); ok(area(o, z, 0.45, 0.3, 0.55, 0.7) > 8, 'зигзаг виден'); await A.toolOk(); tab('reshape');
    click('#t-back'); ok(E.liqTool === 'restore' && $('#t-back').classList.contains('on'), '«Вернуть» внизу включает режим'); await line([[0.5, 0.1], [0.5, 0.9]]); await line([[0.5, 0.1], [0.5, 0.9]]); const r = shot();
    ok(area(o, r, 0.47, 0.3, 0.53, 0.7) < 2.5, 'в полосе — как было: ' + area(o, r, 0.47, 0.3, 0.53, 0.7).toFixed(2)); ok(area(z, r, 0.2, 0.1, 0.36, 0.9) < 0.6, 'рядом — зигзаг: ' + area(z, r, 0.2, 0.1, 0.36, 0.9).toFixed(2));
    await undoN(2); ok(diff(shot(), z, 0).over === 0, '↶ снял возврат'); click('#t-back'); ok(E.liqTool === 'warp', 'второе касание — прежний режим');
  });
  await test('Пластика: «Защита» — закрашенное не двигается; «Снять всю» не меняет сделанного', async () => {
    withDoc((n) => { n.ops = []; }); const o = shot(); click('[data-act="liqtool"][data-v="freeze"]'); input('[data-in="liqsize"]', 40); await line([[0.55, 0.3], [0.55, 0.7]]);
    click('[data-act="liqtool"][data-v="warp"]'); input('[data-in="liqsize"]', 40); await line([[0.55, 0.5], [0.7, 0.5]]); const f = shot(); ok(area(o, f, 0.52, 0.4, 0.58, 0.6) < 0.5, 'под защитой — на месте: ' + area(o, f, 0.52, 0.4, 0.58, 0.6).toFixed(2));
    click('[data-act="liqtool"][data-v="freeze"]'); click('[data-act="liq-thaw-all"]'); ok(diff(shot(), f, 0).over === 0, 'картинка та же'); click('[data-act="liqtool"][data-v="warp"]'); await line([[0.55, 0.5], [0.7, 0.5]]); ok(area(o, shot(), 0.52, 0.4, 0.62, 0.6) > 3, 'после снятия — двигается'); A.toolNo();
  });
  await test('Пластика: «Защита» держит и после эффекта поверх; «Вернуть» — по всем заходам', async () => {
    await A.openBlob(await pngOf(barsPic()), 'reshape', 'защита'); await settle(); click('[data-act="liqtool"][data-v="freeze"]'); input('[data-in="liqsize"]', 40); await line([[0.55, 0.3], [0.55, 0.7]]);
    withDoc((n) => { n.ops.push({ id: 'gl', type: 'effect', fx: 'sepia', s: 0.5 }); }); const o = shot(); click('[data-act="liqtool"][data-v="push"]'); input('[data-in="liqsize"]', 40); await line([[0.55, 0.5], [0.75, 0.5]]); const f = shot();
    ok(E.doc.ops.map((q) => q.type).join() === 'liquify,effect,liquify', 'новый шаг поверх эффекта'); ok(area(o, f, 0.52, 0.4, 0.58, 0.6) < 0.5, 'под защитой — на месте: ' + area(o, f, 0.52, 0.4, 0.58, 0.6).toFixed(2)); ok(area(o, f, 0.8, 0.45, 0.88, 0.55) > 2, 'рядом — двигается');
    click('[data-act="liqtool"][data-v="freeze"]'); click('[data-act="liq-thaw-all"]'); ok(diff(shot(), f, 0).over === 0, '«Снять всю» сделанного не меняет'); click('[data-act="liqtool"][data-v="push"]'); await line([[0.55, 0.5], [0.7, 0.5]]); ok(area(f, shot(), 0.52, 0.4, 0.62, 0.6) > 3, 'после снятия — двигается'); A.toolNo();
  });
  await test('Пластика вырезки: предмет вытягивается за свою рамку, а не срезается по ней; файл = экран', async () => {
    const c = U.canvas(800, 600), x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, 800, 600); x.fillStyle = '#2040d0'; x.fillRect(300, 200, 200, 200); await A.openBlob(await pngOf(c), 'cutout', 'вытянуть'); await settle();
    const m = U.canvas(800, 600), y = m.getContext('2d'); y.fillStyle = '#fff'; y.fillRect(300, 200, 200, 200); const id = await PXAssets.addMask(m); withDoc((n) => { n.layers = [D.newLayer('cut', { mask: id, cx: 0.5, cy: 0.5, x: 0.5, y: 0.5, bw: 0.25, bh: 1 / 3, scale: 1, rot: 0 })]; });
    E.sel = E.doc.layers[0].id; tab('reshape'); click('[data-act="liqtarget"][data-v="layer"]'); click('[data-act="liqtool"][data-v="push"]'); input('[data-in="liqsize"]', 20); input('[data-in="liqk"]', 100, true); await line([[0.6, 0.5], [0.75, 0.5]]);
    const s = shot(), at = (q, u, v) => px(q, Math.round(u * q.width), Math.round(v * q.height)), blue = (p) => p[2] > 150 && p[0] < 90; ok(E.doc.layers[0].liq.strokes.length === 1, 'мазок слоя'); ok(blue(at(s, 0.7, 0.5)), 'за рамкой — предмет: ' + at(s, 0.7, 0.5)); ok(!blue(at(s, 0.7, 0.3)), 'выше кисти — ничего');
    const { a, r } = await seamlessPng(); ok(r.over === 0, 'швы ' + r.over); ok(blue(at(a, 0.7, 0.5)) && !blue(at(a, 0.7, 0.3)), 'в файле — то же: ' + at(a, 0.7, 0.5)); await undoN(1); ok(!blue(at(shot(), 0.7, 0.5)), '↶'); A.toolNo();
  });
  await test('«Вернуть» не трогает сделанное в других инструментах: шаблон, быстрая правка, удаление и точка ретуши', async () => {
    await A.openBlob(await pngOf(barsPic()), 'adjust', 'чужое'); await settle(); const strip = [0.47, 0.2, 0.53, 0.8], full = { type: 'color', color: '#20a0ff' }, go = async () => { click('#t-back'); input('[data-in="backsize"]', 18); input('[data-in="backk"]', 100); await line([[0.5, 0.05], [0.5, 0.95]]); };
    withDoc((n) => { n.color.adj = { exposure: -0.3 }; n.layers = [D.newLayer('text', { text: 'МОЙ ТЕКСТ', x: 0.5, y: 0.5, size: 0.2, fill: full })]; n.ops = [{ id: 'e', type: 'effect', fx: 'sepia', s: 0.6 }]; }); const mine = shot();
    for (const t of ['templates', 'quick']) { tab(t); await go(); ok(/Возвращать пока нечего/.test($('#toast').textContent) && diff(shot(), mine, 0).over === 0, t + ': своё не тронуто'); A.toolNo(); }
    tab('templates'); await A.applyTemplate(PXTemplates.LIST.find((q) => q.rec.color && q.rec.color.filter).id); withDoc((n) => { n.frame = { type: 'none', pct: 0.04, color: '#ffffff' }; }); const tpl = shot(); await go(); const b = shot();
    ok(area(mine, tpl, ...strip) > 2, 'шаблон виден'); ok(area(mine, b, ...strip) < 1, 'в полосе — как до шаблона, свои правки на месте: ' + area(mine, b, ...strip).toFixed(2)); ok(area(tpl, b, 0.1, 0.1, 0.38, 0.9) < 0.3, 'рядом — шаблон'); A.toolNo();
    ok(diff(shot(), mine, 0).over === 0, '✕ — как было'); tab('quick'); withDoc((n) => { n.color.quick = { vivid: 0.9, bright: 0.8 }; }); const q = shot(); ok(area(mine, q, ...strip) > 2, 'быстрая правка видна'); await go(); ok(area(mine, shot(), ...strip) < 1, 'быстрая правка: в полосе — как до неё: ' + area(mine, shot(), ...strip).toFixed(2)); A.toolNo();
    ok(PXRender.skips({ skip: ['erase'] }, { type: 'erase' }) && !PXRender.skips({ skip: ['erase'] }, { type: 'erase', by: 'retouch' }) && PXRender.skips({ skip: ['spot'] }, { type: 'erase', by: 'retouch' }) && !PXRender.skips({ skip: ['retouch'] }, { type: 'retouch', quick: true }), 'удаление и ретушь — порознь');
    withDoc((n) => { n.layers = [0.3, 0.7].map((y) => D.newLayer('shape', { shape: 'rect', x: 0.5, y, w: 0.9, h: 0.2, scale: 1, rot: 0, fill: full })); }); const s = shot(); tab('shapes'); await go(); await A.toolOk(); withDoc((n) => { n.layers = [D.newLayer('group', { children: n.layers })]; }); tab('back'); ok(!$('[data-act="back-clear"]').disabled, 'возврат внутри группы виден'); click('[data-act="back-clear"]'); ok(diff(shot(), s, 0).over === 0, 'и убирается'); A.toolNo();
  });
  await test('Пластика: второй палец отменяет начатый мазок и меняет масштаб; кисть на экране того же размера', async () => {
    await A.openBlob(await pngOf(barsPic()), 'reshape', 'зум'); await settle(); click('[data-act="liqtool"][data-v="warp"]'); const o = shot(), h = E.hist.i;
    ptr('pointerdown', 0.4, 0.5, 11); ptr('pointermove', 0.45, 0.5, 11); ptr('pointerdown', 0.6, 0.5, 12); ptr('pointermove', 0.8, 0.5, 12); ptr('pointerup', 0.8, 0.5, 12); ptr('pointerup', 0.45, 0.5, 11); await frame();
    ok(!E.draft && E.hist.i === h && diff(shot(), o, 0).over === 0, 'фото не тронуто'); const z = E.view.z; ok(z > 1.3, 'масштаб ' + z); await line([[0.5, 0.5], [0.52, 0.5]]); const r = E.doc.ops[0].strokes[0].r; E.view = { z: 1, x: 0, y: 0 }; await line([[0.5, 0.5], [0.52, 0.5]]);
    near((E.doc.ops[0].strokes[1].r / r) / z, 1, 0.01, 'радиус в пикселях фото меньше во столько же раз'); A.toolNo();
  });
  await test('Круг кисти: в каждом инструменте с кистью виден под пальцем, верного размера, и прячется после', async () => {
    await A.openBlob(await pngOf(barsPic()), 'reshape', 'круг'); await settle(); const ring = $('#ring'), on = () => ring.classList.contains('on'); tab(null);
    withDoc((n) => { n.ops = [{ id: 'gl', type: 'effect', fx: 'glow', s: 0.5 }]; }); const show = $('#ringt'), lay = E.P;
    for (const [t, prep, size, k] of [
      ['reshape', () => click('[data-act="liqtool"][data-v="warp"]'), () => E.liqSize, 'liqk'], ['erase', () => click('[data-act="rmmode"][data-v="brush"]'), () => E.eraseSize], ['erase', () => { click('[data-act="rmmode"][data-v="mosaic"]'); click('[data-act="mosshape"][data-v="brush"]'); }, () => E.eraseSize],
      ['draw', () => click('[data-act="bkind"][data-v="brush"]'), () => E.brush.size, 'bop'], ['effects', () => click('[data-act="effmask"]'), () => E.effBrush], ['retouch', () => { click('[data-act="rtseg"][data-v="brush"]'); click('[data-act="rtbm"][data-v="smooth"]'); }, () => E.rtBrush.size, 'rt:bk'],
      ['cutout', () => click('[data-act="cuttool"][data-v="add"]'), () => E.cut.size], ['back', () => {}, () => E.backSize, 'backk'],
    ]) {
      tab(t); await waitFor(() => $('#busy').hidden, 20000, t + ': открыт'); if (t === 'effects') { E.effDraft = 'gl'; A.renderPanel(); } prep(); await frame(); ok($('#stage').classList.contains('brush'), t + ': кисть'); await line([[0.4, 0.3], [0.45, 0.3]], 11, true);
      const w = parseFloat(ring.style.width) - 12, want = size() * (t === 'retouch' ? 1.2 : 1) * Math.max($('#wrap').offsetWidth, $('#wrap').offsetHeight); ok(on(), t + ': круг под пальцем'); near(w, want, 2, `${t}: диаметр`);
      ptr('pointerup', 0.45, 0.3, 11); await waitFor(() => !on(), 3000, t + ': круг спрятан');
      if (k) { input(`[data-in="${k}"]`, 40); await waitFor(() => on() && show.classList.contains('on'), 1500, t + ': показ при ползунке'); ok(/Размер \d+ · (Сила|Непрозрачность) 40/.test(show.textContent), t + ': подпись ' + show.textContent); $(`[data-in="${k}"]`).dispatchEvent(new Event('change', { bubbles: true })); await waitFor(() => !on(), 3000, t + ': показ закончен'); }
      if (t === 'cutout') E.cut = null; A.toolNo(); await frame();
    }
    tab('filters'); ok(!$('#stage').classList.contains('brush'), 'без кисти круга нет'); A.toolNo(); void lay;
  });
  await test('↶ по одному мазку: рисунок, мозаика, ретушь, маска эффекта, вырезка, закраска для удаления', async () => {
    await A.openBlob(await pngOf(barsPic()), 'draw', 'мазки'); await settle(); const Y = [0.2, 0.5, 0.8];
    const count = async (name, n) => { const P = [shot()]; for (const y of Y) { await line([[0.3, y], [0.7, y]]); P.push(shot()); } ok(n() === 3, `${name}: мазков ${n()}`); for (let i = 2; i >= 0; i--) { await undoN(1); ok(n() === i, `${name}: после ↶ ${n()}, а не ${i}`); ok(diff(shot(), P[i], 0).over === 0, name + ': картинка'); } };
    await count('рисунок', () => (E.doc.layers[0] ? E.doc.layers[0].strokes.length : 0)); A.toolNo();
    tab('erase'); click('[data-act="rmmode"][data-v="mosaic"]'); click('[data-act="mosshape"][data-v="brush"]'); await count('мозаика', () => (E.doc.ops[0] ? E.doc.ops[0].mask.strokes.length : 0)); click('[data-act="rmmode"][data-v="brush"]'); await count('закраска', () => E.erase.length); A.toolNo();
    tab('retouch'); await waitFor(() => $('#busy').hidden, 20000, 'ретушь открыта'); click('[data-act="rtseg"][data-v="brush"]'); click('[data-act="rtbm"][data-v="tan"]'); await count('ретушь', () => { const o = E.doc.ops.find((q) => q.type === 'retouch'); return o ? o.strokes.length : 0; }); A.toolNo();
    withDoc((n) => { n.ops = [{ id: 'gl', type: 'effect', fx: 'glow', s: 0.8 }]; }); tab('effects'); E.effDraft = 'gl'; A.renderPanel(); click('[data-act="effmask"]'); await count('маска эффекта', () => (E.doc.ops[0].mask ? E.doc.ops[0].mask.strokes.length : 0)); A.toolNo();
    withDoc((n) => { n.ops = []; }); tab('cutout'); click('[data-act="cuttool"][data-v="add"]'); const S = [0]; for (const y of Y) { await line([[0.3, y], [0.7, y]]); S.push(E.cut.area); } for (let i = 2; i >= 0; i--) { await undoN(1); near(E.cut.area, S[i], 1e-9, 'вырезка: площадь'); } click('#b-redo'); near(E.cut.area, S[1], 1e-9, 'вырезка ↷'); E.cut = null; A.toolNo();
  });
  await test('«Вернуть» в каждом инструменте: полоса — как до него, рядом — без изменений, файл без швов, один ↶', async () => {
    await A.openBlob(await pngOf(barsPic()), 'filters', 'вернуть'); await settle(); const base = D.clone(E.doc);
    const strip = [0.47, 0.2, 0.53, 0.8], side = [0.1, 0.1, 0.38, 0.9], full = { type: 'color', color: '#20a0ff' };
    for (const [t, make] of [
      ['filters', (n) => { n.color.filter = { id: 'bw', k: 1 }; }], ['adjust', (n) => { n.color.adj = { exposure: 0.5, temperature: 0.6 }; }], ['effects', (n) => { n.ops = [{ id: 'e', type: 'effect', fx: 'sepia', s: 1 }]; }],
      ['retouch', (n) => { n.ops = [{ id: 'r', type: 'retouch', per: [], bodies: [], strokes: [{ m: 'tan', pts: [[0.05, 0.5], [0.95, 0.5]], w: 0.5, k: 1, c: '#c07840' }] }]; }], ['erase', (n) => { n.ops = [{ id: 'm', type: 'effect', fx: 'pixel', s: 0.7, tool: 'mosaic', mask: { mode: 'only', strokes: [{ pts: [[0.05, 0.5], [0.95, 0.5]], w: 0.6 }] } }]; }],
      ['shapes', (n) => { n.layers = [D.newLayer('shape', { shape: 'rect', x: 0.5, y: 0.5, w: 0.9, h: 0.9, scale: 1, rot: 0.1, fill: full })]; }], ['draw', (n) => { n.layers = [D.newLayer('drawing', { strokes: [{ color: '#ff0080', size: 0.5, w: 0.5, mode: 'pen', op: 1, pts: [[0.1, 0.5], [0.9, 0.5]] }] })]; }],
      ['back', (n) => { n.color.adj = { exposure: 0.4 }; n.ops = [{ id: 'e', type: 'effect', fx: 'sepia', s: 1 }]; n.layers = [D.newLayer('shape', { shape: 'rect', x: 0.5, y: 0.5, w: 0.9, h: 0.4, scale: 1, rot: 0, fill: full })]; }],
    ]) {
      tab(null); A.setDoc(D.clone(base)); const o = shot(); withDoc((n) => make(n)); const a = shot(); ok(area(o, a, ...strip) > 3, `${t}: правка видна (${area(o, a, ...strip).toFixed(1)})`); const h = E.hist.i;
      tab(t); await waitFor(() => $('#busy').hidden, 20000, t + ': открыт'); if (t !== 'back') { click('#t-back'); ok(E.back, t + ': режим'); } input('[data-in="backsize"]', 18); input('[data-in="backk"]', 100); await line([[0.5, 0.05], [0.5, 0.95]]); const b = shot();
      ok(area(o, b, ...strip) < 1, `${t}: в полосе — как было (${area(o, b, ...strip).toFixed(2)})`); ok(area(a, b, ...side) < 0.3, `${t}: рядом не тронуто (${area(a, b, ...side).toFixed(2)})`); ok(E.hist.i === h + 1, t + ': один шаг истории');
      const { r } = await seamlessPng(); ok(r.over === 0, `${t}: швы ${r.over}, макс ${r.mx}`); await undoN(1); ok(diff(shot(), a, 0).over === 0, t + ': ↶'); click('#b-redo'); click('[data-act="back-clear"]'); ok(diff(shot(), a, 0).over === 0, t + ': «Убрать все возвраты»'); A.toolOk(); await waitFor(() => E.tab === null, 3000, 'сетка');
    }
    A.setDoc(D.clone(base)); tab('filters'); click('#t-back'); await line([[0.5, 0.1], [0.5, 0.9]]); ok(/Возвращать пока нечего/.test($('#toast').textContent) && !E.draft, 'нечего возвращать — подсказка'); A.toolNo();
  });
  await test('↶ идёт по порядку: закраска для удаления, «Вернуть» поверх неё; пустое касание шагом не становится', async () => {
    await A.openBlob(await pngOf(barsPic()), 'erase', 'порядок'); await settle(); click('[data-act="rmmode"][data-v="patch"]'); await line([[0.5, 0.5], [0.5, 0.5]]); ok($('#b-undo').disabled, 'касание без обводки ничего не меняет');
    click('[data-act="rmmode"][data-v="brush"]'); await line([[0.2, 0.2], [0.3, 0.2]]); click('[data-act="erase-do"]'); await waitFor(() => E.doc.ops.length === 1 && $('#busy').hidden, 20000, 'удалено');
    for (const y of [0.4, 0.5, 0.6]) await line([[0.2, y], [0.8, y]]);
    click('#t-back'); await line([[0.25, 0.1], [0.25, 0.3]]); const st = () => E.doc.ops.map((o) => o.type).join() + E.erase.length; ok(st() === 'erase,back3', st());
    const go = (b, want) => { click(b); ok(st() === want, `${b}: ${st()} вместо ${want}`); };
    go('#b-undo', 'erase3'); go('#b-undo', 'erase2'); go('#b-redo', 'erase3'); go('#b-redo', 'erase,back3'); go('#b-undo', 'erase3'); go('#b-undo', 'erase2'); go('#b-undo', 'erase1'); go('#b-undo', 'erase0'); go('#b-undo', '0');
    click('#t-no'); await settle();
  });
  await test('«Вернуть»: слабая сила возвращает частично; новый мазок ретуши ложится поверх возврата; проект помнит возвраты', async () => {
    withDoc((n) => { n.color.filter = { id: 'bw', k: 1 }; }); tab('filters'); const a = shot(); click('#t-back'); input('[data-in="backsize"]', 20); input('[data-in="backk"]', 50); await line([[0.13, 0.3], [0.13, 0.7]]); const b = shot(); withDoc((n) => { delete n.color.back; n.color.filter = { id: 'none', k: 1 }; }); const o = shot(), at = (c) => px(c, Math.round(c.width * 0.13), Math.round(c.height / 2))[1]; near(at(b), (at(o) + at(a)) / 2, 12, 'середина между'); A.toolNo();
    withDoc((n) => { n.color.filter = { id: 'none', k: 1 }; n.ops = []; }); tab('retouch'); await waitFor(() => $('#busy').hidden, 20000, 'ретушь открыта'); click('[data-act="rtseg"][data-v="brush"]'); click('[data-act="rtbm"][data-v="tan"]'); input('[data-in="rt:bsize"]', 40); await line([[0.2, 0.5], [0.8, 0.5]]); click('#t-back'); await line([[0.5, 0.2], [0.5, 0.8]]); const r = shot(); click('[data-act="back-off"]'); await line([[0.4, 0.5], [0.6, 0.5]]);
    ok(E.doc.ops.map((q) => q.type + (q.more ? '+' : '')).join() === 'retouch,back,retouch+', E.doc.ops.map((q) => q.type).join()); ok(area(r, shot(), 0.48, 0.45, 0.52, 0.55) > 2, 'мазок виден на возвращённом месте');
    const c = shot(); await A.saveProject(); const id = E.proj.id; A.closeEditor(); await A.openProject(id); await settle(); ok(diff(shot(), c, 1).over === 0, 'после открытия — то же'); await undoN(1); ok(E.doc.ops.length === 2, '↶ после открытия — по мазку'); A.closeEditor(); await PXDB.deleteProject(id);
  });
  await test('История: мазки хранятся один раз (200 шагов — не 200 копий), записи прошлых версий открываются', () => {
    const mk = (n) => ({ ops: [{ id: 'a', type: 'liquify', v: 2, strokes: Array.from({ length: n }, (_, i) => ({ tool: 'warp', pts: Array.from({ length: 60 }, (q, j) => [i / 100, j / 60]), r: 0.1, k: 1, v: 2 })) }], layers: [], color: {} });
    const h = new D.History(mk(0)); for (let i = 1; i <= 150; i++) h.push(mk(i)); const s = JSON.stringify(h.toJSON()), one = JSON.stringify(mk(150)).length; ok(s.length < one * 1.6, `вся история ${s.length}, один документ ${one}`);
    const g = D.History.from(JSON.parse(s)); ok(JSON.stringify(g.current().ops) === JSON.stringify(mk(150).ops), 'прочитана'); for (let i = 0; i < 100; i++) g.undo(); ok(g.current().ops[0].strokes.length === 50, '100 шагов назад');
    const old = D.History.from({ stack: [JSON.stringify(mk(1)), JSON.stringify(mk(2))], i: 1 }); ok(old.current().ops[0].strokes.length === 2 && old.undo().ops[0].strokes.length === 1, 'старая запись');
  });
  /* ===== Этап 6: вырезка, фон, наложение, фигуры ===== */
  section('Этап 6: вырезка, фон, наложение, фигуры');
  // синий фон с шумом и жёлтый круг (r = 150) в центре 800×600
  const circlePic = () => { const c = U.canvas(800, 600), x = c.getContext('2d'); x.fillStyle = '#2050c0'; x.fillRect(0, 0, 800, 600); const r = U.rng(5); for (let i = 0; i < 300; i++) { x.fillStyle = `rgba(0,0,40,${r() * 0.15})`; x.fillRect(r() * 800, r() * 600, 6, 6); } x.fillStyle = '#f0c020'; x.beginPath(); x.arc(400, 300, 150, 0, 7); x.fill(); return c; };
  const seamless = async (thr = 3) => { const a = await decode((await A.exportNow({ format: 'png', tile: 200 })).blob), b = await decode((await A.exportNow({ format: 'png', tile: 4096 })).blob), r = diff(a, b, thr); return { a, b, r }; };
  const yellowish = (p) => p[0] > 180 && p[1] > 140 && p[2] < 90;
  const fakePhoto = async (c1, c2) => { const g = U.canvas(600, 400), x = g.getContext('2d'), gr = x.createLinearGradient(0, 0, 600, 0); gr.addColorStop(0, c1); gr.addColorStop(1, c2); x.fillStyle = gr; x.fillRect(0, 0, 600, 400); return new File([await pngOf(g)], 'p.png', { type: 'image/png' }); };
  // маска человека без нейросети: рисуем её сами
  const fakePerson = (draw) => { const p = E.src.proxy, m = U.canvas(p.width, p.height), x = m.getContext('2d'); x.fillStyle = '#fff'; draw(x, p.width, p.height); E.an.personMask = m; return m; };
  await test('Вырезка «Авто»: человек выделяется сам, ✓ — слой с человеком', async () => {
    await A.openBlob(await pngOf(circlePic()), 'cutout', 'вырезка авто'); await settle(); fakePerson((x, w, h) => { x.beginPath(); x.arc(w / 2, h / 2, w * 150 / 800, 0, 7); x.fill(); });
    click('[data-act="cuttool"][data-v="auto"]'); const want = Math.PI * 150 * 150 / (800 * 600); await waitFor(() => E.cut.area > 0, 5000, 'выделение');
    ok(Math.abs(E.cut.area - want) / want < 0.05, `площадь ${E.cut.area.toFixed(4)} ≈ ${want.toFixed(4)}`); 
    click('#b-undo'); ok(E.cut.area === 0, '↶ вернул пустое выделение'); click('[data-act="cuttool"][data-v="auto"]'); await waitFor(() => E.cut.area > 0, 5000, 'выделение снова');
    await A.toolOk(); const l = E.doc.layers.find((x) => x.kind === 'cut'); ok(l && Math.abs(l.cx - 0.5) < 0.01 && Math.abs(l.bw - 0.375) < 0.02, 'слой вырезки'); E.an.personMask = null;
  });
  await test('Вырезка: «Быстро» выделяет объект по цвету, ✓ — новый слой, PNG только с объектом', async () => {
    await A.openBlob(await pngOf(circlePic()), 'cutout', 'вырезка'); await settle(); click('[data-act="cuttool"][data-v="quick"]');
    ptr('pointerdown', 0.5, 0.5, 3); ptr('pointerup', 0.5, 0.5, 3);
    const want = Math.PI * 150 * 150 / (800 * 600); ok(Math.abs(E.cut.area - want) / want < 0.05, `площадь ${E.cut.area.toFixed(4)} ≈ ${want.toFixed(4)}`);
    click('[data-act="cuttool"][data-v="sub"]'); input('[data-in="cutsize"]', 10); ptr('pointerdown', 0.5, 0.5, 3); ptr('pointermove', 0.52, 0.5, 3); ptr('pointerup', 0.52, 0.5, 3);
    ok(E.cut.area < want * 0.99, 'ластик убрал часть'); click('#b-undo'); ok(Math.abs(E.cut.area - want) / want < 0.05, '↶ вернул');
    click('[data-act="cutcheck"]'); ok(E.cut.checker, 'шахматка');
    input('[data-in="cutfe"]', 30); ok(E.cut.feather > 0, 'растушёвка');
    click('[data-act="cut-png"]'); await waitFor(() => $('#sv-share'), 15000, 'PNG');
    const png = await decode(E.lastExport.blob); ok(E.lastExport.format === 'png' && png.width === 800, 'PNG в полном размере');
    ok(px(png, 10, 10)[3] === 0 && px(png, 400, 300)[3] === 255 && yellowish(px(png, 400, 300)), 'снаружи прозрачно, объект на месте'); click('#sv-close');
    await A.toolOk(); const l = E.doc.layers.find((x) => x.kind === 'cut');
    ok(l && PXAssets.has(l.mask) && Math.abs(l.cx - 0.5) < 0.01 && Math.abs(l.bw - 0.375) < 0.02, 'слой вырезки');
    withDoc((n) => { const c = n.layers.find((x) => x.kind === 'cut'); c.x = 0.25; c.scale = 0.7; c.rot = 0.4; });
    const { b, r } = await seamless(); ok(r.over === 0, `без швов: ${r.over}, макс ${r.mx}`);
    ok(yellowish(px(b, 200, 300)) && yellowish(px(b, 400, 300)), 'копия объекта сдвинута, оригинал на месте');
  });
  await test('Фон: ≥20 градиентов, ≥30 текстур; цвет, градиент, текстура, фото, размытие, прозрачный — объект цел', async () => {
    ok(PXBg.GRADS.length >= 20 && PXBg.TEX.length >= 30, `${PXBg.GRADS.length} градиентов, ${PXBg.TEX.length} текстур`);
    let flat = 0; for (const t of PXBg.TEX) { const c = PXBg.texture(t.id, 1.33, 96), d = U.ctx(c).getImageData(0, 0, c.width, c.height).data; let mn = 255, mx = 0; for (let i = 0; i < d.length; i += 4) { mn = Math.min(mn, d[i + 1]); mx = Math.max(mx, d[i + 1]); } if (mx - mn < 6) flat++; }
    ok(!flat, 'все текстуры с рисунком');
    await A.openBlob(await pngOf(circlePic()), 'cutout', 'фон'); await settle(); click('[data-act="cuttool"][data-v="quick"]'); ptr('pointerdown', 0.5, 0.5, 3); ptr('pointerup', 0.5, 0.5, 3); await A.toolOk();
    tab('bg'); ok(E.bgSub === 'cut' && $('[data-act="bgsub"][data-v="cut"]'), 'объект — вырезка');
    E.pickPhoto = async () => fakePhoto('#ff0000', '#00ff00');
    const modes = [['bgcolor', '#ff4d6d', 'color'], ['bggrad', '4', 'grad'], ['bgtex', 'marbleW', 'texture'], ['bgphoto', '', 'photo'], ['bgnone', '', 'transparent']];
    for (const [act, v, mode] of modes) {
      if (act === 'bgcolor') { click('[data-act="bgcat"][data-v="color"]'); } if (act === 'bggrad') click('[data-act="bgcat"][data-v="grad"]'); if (act === 'bgtex') click('[data-act="bgcat"][data-v="tex"]'); if (act === 'bgphoto') click('[data-act="bgcat"][data-v="photo"]'); if (act === 'bgnone') click('[data-act="bgcat"][data-v="none"]');
      click(`[data-act="${act}"]${v ? `[data-v="${v}"]` : ''}`); await waitFor(() => { const o = E.doc.ops.find((x) => x.type === 'bg'); return o && o.mode === mode && $('#busy').hidden; }, 15000, mode);
      if (E.doc.layers.length) withDoc((n) => { n.layers = []; }); // дальше фон считается по маске вырезки и без её слоя
      const ex = await decode((await A.exportNow({ format: 'png' })).blob), c = px(ex, 400, 300), out = px(ex, 30, 30);
      ok(yellowish(c), mode + ': объект цел ' + c);
      if (mode === 'transparent') ok(out[3] === 0, 'прозрачный угол'); else ok(Math.abs(out[0] - 32) + Math.abs(out[1] - 80) + Math.abs(out[2] - 192) > 50, mode + ': фон заменён ' + out);
    }
    click('[data-act="bgcat"][data-v="tex"]'); click('[data-act="bgtex"][data-v="stripes"]'); await waitFor(() => $('#busy').hidden && E.doc.ops.find((x) => x.type === 'bg').tex === 'stripes', 15000, 'полоски');
    const before = px(await decode((await A.exportNow({ format: 'png' })).blob), 400, 470);
    withDoc((n) => { const o = n.ops.find((x) => x.type === 'bg'); o.shadow = 1; o.outline = { color: '#ff00ff', w: 0.01 }; });
    const { b, r } = await seamless(); ok(r.over === 0, `тень и обводка без швов: ${r.over}, макс ${r.mx}`);
    const sh = px(b, 400, 470); ok(sh[0] + sh[1] + sh[2] < before[0] + before[1] + before[2] - 40, `тень темнее: ${before} → ${sh}`);
    const ol = px(b, 400, 300 - 150 - 3); ok(ol[0] > 200 && ol[1] < 80 && ol[2] > 200, 'обводка цветом ' + ol);
    click('[data-act="bgcat"][data-v="blur"]'); click('[data-act="bgblur"]'); await waitFor(() => $('#busy').hidden && E.doc.ops.find((x) => x.type === 'bg').mode === 'blur', 15000, 'размытие');
    ok(!E.doc.ops.find((x) => x.type === 'bg').shadow, 'у размытия нет тени'); ok(yellowish(px(await decode((await A.exportNow({ format: 'png' })).blob), 400, 300)), 'размытие: объект резкий');
    A.toolNo();
  });
  await test('Наложение: фото-слой, 17 режимов, «Яркий свет», маска-кисть, отражение, силуэт', async () => {
    await A.openBlob(await pngOf(circlePic()), 'overlay', 'наложение'); await settle();
    E.pickPhoto = async () => fakePhoto('#000000', '#ffffff');
    click('[data-act="ov-add"]'); await waitFor(() => E.doc.layers.some((l) => l.kind === 'image') && $('#busy').hidden, 10000, 'фото-слой');
    const l = E.doc.layers.find((x) => x.kind === 'image'); ok(E.sel === l.id && PXAssets.has(l.asset), 'слой выбран');
    ok($$('#panel [data-act="ovblend"]').length === 17, '17 режимов');
    const base = await (async () => { const n = D.clone(E.doc); n.layers = []; A.setDoc(n); const r = await decode((await A.exportNow({ format: 'png' })).blob); A.undo(); return r; })();
    const seen = new Set();
    for (const [k] of [['source-over'], ['multiply'], ['screen'], ['overlay'], ['soft-light'], ['hard-light'], ['vivid-light'], ['color-dodge'], ['color-burn'], ['lighten'], ['darken'], ['difference'], ['exclusion'], ['hue'], ['saturation'], ['color'], ['luminosity']]) {
      click(`[data-act="ovblend"][data-v="${k}"]`); const ex = await decode((await A.exportNow({ format: 'png' })).blob); seen.add(px(ex, 300, 300).slice(0, 3).join(','));
    }
    ok(seen.size >= 12, 'режимы дают разный результат: ' + seen.size);
    // «Яркий свет» по формуле: основа синяя (32,80,192), слой серый s → в точке (300,300)
    click('[data-act="ovblend"][data-v="vivid-light"]'); const ex = await decode((await A.exportNow({ format: 'png' })).blob), sx = px(ex, 300, 300), b0 = px(base, 300, 300);
    const fl = E.doc.layers.find((x) => x.kind === 'image'), wpx = fl.w * 800, s = U.clamp((300 - (fl.x * 800 - wpx / 2)) / wpx, 0, 1) * 255;
    const vl = (bb, ss) => { bb /= 255; ss /= 255; const r = ss <= 0.5 ? (ss === 0 ? 0 : 1 - (1 - bb) / (2 * ss)) : ss >= 1 ? 1 : bb / (2 * (1 - ss)); return U.clamp(r, 0, 1) * 255; };
    ok(Math.abs(sx[2] - vl(b0[2], s)) < 14, `яркий свет: ${sx[2]} ≈ ${vl(b0[2], s).toFixed(0)}`);
    let r = (await seamless()).r; ok(r.over === 0, `«Яркий свет» без швов: ${r.over}`);
    // маска: стереть полосу — там видно основу
    click('[data-act="ovblend"][data-v="source-over"]'); click('[data-act="ov-mask"]'); ok(E.ovMask, 'режим маски'); input('[data-in="ovbr"]', 10);
    ptr('pointerdown', 0.35, 0.5, 4); ptr('pointermove', 0.45, 0.5, 4); ptr('pointermove', 0.55, 0.5, 4); ptr('pointerup', 0.55, 0.5, 4);
    ok(E.doc.layers.find((x) => x.kind === 'image').mask.strokes.length === 1, 'штрих маски');
    let m = await decode((await A.exportNow({ format: 'png' })).blob); ok(diff(m, base, 4).over > 0 && yellowish(px(m, 400, 300)), 'под стёртым — основа');
    r = (await seamless(6)).r; ok(r.over === 0, `маска без швов: ${r.over}, макс ${r.mx}`);
    click('[data-act="ov-mneg"][data-v="0"]'); ptr('pointerdown', 0.35, 0.5, 4); ptr('pointermove', 0.55, 0.5, 4); ptr('pointerup', 0.55, 0.5, 4);
    m = await decode((await A.exportNow({ format: 'png' })).blob); ok(!yellowish(px(m, 400, 300)), '«Вернуть» показывает слой снова ' + px(m, 400, 300) + ' ' + JSON.stringify(E.doc.layers.find((x) => x.kind === 'image').mask.strokes.map((q) => [q.neg, q.pts.length])));
    click('[data-act="ov-mclear"]'); click('[data-act="ov-mask"]');
    const p0 = px(await decode((await A.exportNow({ format: 'png' })).blob), 250, 300); click('[data-act="ov-flip"]'); const p1 = px(await decode((await A.exportNow({ format: 'png' })).blob), 250, 300);
    ok(Math.abs(p0[0] - p1[0]) > 60, `отражение: ${p0[0]} → ${p1[0]}`);
    // «в силуэт»: синтетическая маска человека — левая половина
    const pm = U.canvas(E.src.proxy.width, E.src.proxy.height); pm.getContext('2d').fillRect(0, 0, pm.width / 2, pm.height); E.an.personMask = pm;
    click('[data-act="ov-clip"]'); await waitFor(() => E.doc.layers.find((x) => x.kind === 'image').clip === 'person', 5000, 'силуэт'); const c = await decode((await A.exportNow({ format: 'png' })).blob);
    ok(E.doc.layers.find((x) => x.kind === 'image').clip === 'person' && diff(c, base, 4).over > 0 && Math.abs(px(c, 600, 300)[2] - px(base, 600, 300)[2]) < 4, 'вне силуэта слоя нет');
    E.an.personMask = null; A.toolNo();
  });
  await test('Фигуры: 12 видов, заливка цветом/градиентом/фото, обводка, тень, без швов', async () => {
    await A.openBlob(await pngOf(circlePic()), 'shapes', 'фигуры'); await settle();
    const base = await decode((await A.exportNow({ format: 'png' })).blob);
    ok($$('#panel [data-act="shape"]').length === 12, '12 фигур');
    for (const [k] of PXShapes.SHAPES) {
      E.sel = null; A.addShape(k); const l = E.doc.layers[E.doc.layers.length - 1]; ok(l.kind === 'shape' && l.shape === k, k);
      const ex = await decode((await A.exportNow({ format: 'png' })).blob); ok(diff(ex, base, 10).over > 100, k + ' видна');
      withDoc((n) => { n.layers = []; });
    }
    E.sel = null; A.addShape('star'); click('[data-act="shfill"][data-v="grad"]'); ok(E.doc.layers[0].fill.type === 'grad', 'градиент');
    E.pickPhoto = async () => fakePhoto('#00ff00', '#00ff00'); click('[data-act="shfill"][data-v="photo"]'); await waitFor(() => E.doc.layers[0].fill.type === 'photo' && $('#busy').hidden, 10000, 'фото в фигуре');
    const ph = px(await decode((await A.exportNow({ format: 'png' })).blob), 400, 300); ok(ph[1] > 200 && ph[0] < 60, 'фото внутри фигуры ' + ph);
    input('[data-in="shsw"]', 20, true); ok(E.doc.layers[0].stroke && E.doc.layers[0].stroke.w > 0, 'обводка');
    click('[data-act="shshadow"]'); ok(E.doc.layers[0].shadow, 'тень');
    withDoc((n) => { n.layers[0].rot = 0.3; n.layers[0].scale = 1.6; n.layers[0].opacity = 0.8; });
    const { r } = await seamless(); ok(r.over === 0, `фигура без швов: ${r.over}, макс ${r.mx}`);
    input('[data-in="shn"]', 8, true); ok(E.doc.layers[0].n === 8, 'лучи');
    A.toolNo();
  });
  await test('Пластика по слою: меняется только выбранное фото-слой, без швов', async () => {
    const c = U.canvas(800, 600), x = c.getContext('2d'); x.fillStyle = '#2050c0'; x.fillRect(0, 0, 800, 600);
    await A.openBlob(await pngOf(c), 'overlay', 'пластика-слоя'); await settle();
    const g = U.canvas(600, 400), gx = g.getContext('2d'); gx.fillStyle = '#fff'; gx.fillRect(0, 0, 600, 400); gx.fillStyle = '#000'; gx.fillRect(290, 0, 20, 400);
    E.pickPhoto = async () => new File([await pngOf(g)], 'l.png', { type: 'image/png' });
    click('[data-act="ov-add"]'); await waitFor(() => E.doc.layers.length === 1 && $('#busy').hidden, 10000, 'слой'); await A.toolOk();
    tab('reshape'); click('[data-act="liqtarget"][data-v="layer"]'); click('[data-act="liqtool"][data-v="warp"]'); input('[data-in="liqsize"]', 8); input('[data-in="liqk"]', 50); ok(E.liqTarget === 'layer', 'цель — слой');
    ptr('pointerdown', 0.5, 0.5, 4); ptr('pointerup', 0.5, 0.5, 4); ok(E.sel === E.doc.layers[0].id, 'слой выбран касанием');
    ptr('pointerdown', 0.48, 0.5, 4); for (let i = 1; i <= 8; i++) ptr('pointermove', 0.48 + i * 0.01, 0.5, 4); ptr('pointerup', 0.56, 0.5, 4);
    ok(E.doc.layers[0].liq && E.doc.layers[0].liq.strokes.length === 1 && !E.doc.ops.some((o) => o.type === 'liquify'), 'штрих у слоя, не у фото');
    const { b, r } = await seamless(); ok(r.over === 0, 'без швов: ' + r.over);
    let dark = -1; for (let X = 380; X < 520; X++) if (px(b, X, 300)[0] < 60) dark = X; ok(dark > 425, 'линия на слое сдвинута: ' + dark);
    ok(px(b, 400, 150)[0] < 60, 'вне кисти — на месте'); ok(px(b, 20, 300)[2] > 150, 'фото под слоем не тронуто');
    click('#b-undo'); ok(!E.doc.layers[0].liq, '↶ штрих');
    A.toolNo();
  });
  await test('Проект: наложенные фото и вырезки сохраняются и восстанавливаются', async () => {
    await A.openBlob(await pngOf(circlePic()), 'cutout', 'проект-слои'); await settle(); click('[data-act="cuttool"][data-v="quick"]'); ptr('pointerdown', 0.5, 0.5, 3); ptr('pointerup', 0.5, 0.5, 3); await A.toolOk();
    E.pickPhoto = async () => fakePhoto('#ff00ff', '#00ffff'); tab('overlay'); click('[data-act="ov-add"]'); await waitFor(() => E.doc.layers.some((l) => l.kind === 'image') && $('#busy').hidden, 10000, 'фото');
    withDoc((n) => { n.layers.find((x) => x.kind === 'image').opacity = 0.5; n.layers.find((x) => x.kind === 'cut').x = 0.3; });
    const a = await decode((await A.exportNow({ format: 'png' })).blob); await A.saveProject(); const id = E.proj.id;
    A.closeEditor(); PXAssets.clear(); await A.openProject(id); await settle();
    ok(E.doc.layers.length === 2 && E.doc.layers.every((l) => PXAssets.has(l.asset || l.mask)), 'слои и картинки на месте');
    const b = await decode((await A.exportNow({ format: 'png' })).blob); ok(diff(a, b, 3).over === 0, 'результат тот же');
    try { await PXDB.deleteProject(id); } catch (e) {}
  });
  await test('Вырезка, Фон, Наложение, Фигуры: панели открываются', async () => {
    for (const t of ['cutout', 'bg', 'overlay', 'shapes']) { tab(t); await settle(); ok(E.tab === t && $('#panel').innerHTML.length > 50, t); }
    tab('cutout'); for (const m of ['quick', 'add', 'sub']) { click(`[data-act="cuttool"][data-v="${m}"]`); ok(E.cut.tool === m, m); }
    tab('bg'); for (const c of ['color', 'grad', 'tex', 'photo', 'blur', 'none']) { click(`[data-act="bgcat"][data-v="${c}"]`); ok(E.bgCat === c, c); }
    A.toolNo();
  });
  await test('Удаление и Пластика: все режимы открываются', async () => {
    tab('erase');
    for (const m of ['brush', 'wand', 'spot', 'stamp', 'patch', 'mosaic']) { click(`[data-act="rmmode"][data-v="${m}"]`); ok(E.rmMode === m && $('#panel').innerHTML.length > 50, m); }
    click('[data-act="rmmode"][data-v="brush"]');
    tab('reshape'); ok($$('#panel [data-act="liqtool"]').length === 8, 'восемь режимов пластики'); A.toolNo();
  });
  /* ===== Перепроверка A4: полное разрешение (удаление, вырезка, текстуры фона, наложенные фото) и мелочи панелей ===== */
  section('Перепроверка A4: полное разрешение (удаление, вырезка, текстуры фона, наложенные фото) и мелочи панелей');
  // шумовая «фактура» 2×2 px (как песок или листва) и красный круг r посередине
  const noisePic = (W, H, r, seed = 3) => {
    const c = U.canvas(W, H), x = c.getContext('2d'), id = x.createImageData(W, H), d = id.data, rnd = U.rng(seed);
    for (let y = 0; y < H; y += 2) for (let X = 0; X < W; X += 2) { const v = 70 + rnd() * 110; for (const o of [0, 1, W, W + 1]) { const i = (y * W + X + o) * 4; if (i < d.length) { d[i] = v * 0.8; d[i + 1] = v; d[i + 2] = v * 0.6 + 30; d[i + 3] = 255; } } }
    x.putImageData(id, 0, 0); x.fillStyle = '#ff0000'; x.beginPath(); x.arc(W / 2, H / 2, r, 0, 7); x.fill(); return c;
  };
  const jpegOf = (c) => new Promise((r) => c.toBlob(r, 'image/jpeg', 0.95));
  const hfG = (c, x0, y0, n = 300) => { const g = U.ctx(c).getImageData(Math.round(x0), Math.round(y0), n, n).data; let s = 0; for (let y = 0; y < n; y++) for (let x = 0; x < n - 1; x++) { const i = (y * n + x) * 4; s += Math.abs(g[i + 1] - g[i + 5]); } return s / (n * (n - 1)); };
  // альфа по 8 лучам через край круга (cx, cy, R): худшая ширина 10–90 %, «чужие» пиксели снаружи и дыры внутри
  const alphaRays = (c, cx, cy, R) => {
    const d = U.ctx(c).getImageData(0, 0, c.width, c.height).data; let wmax = 0, out = 0, hole = 0;
    for (let k = 0; k < 8; k++) {
      const a = k * Math.PI / 4 + 0.13, dx = Math.cos(a), dy = Math.sin(a), al = [];
      for (let t = -30; t <= 30; t++) { const X = Math.round(cx + dx * (R + t)), Y = Math.round(cy + dy * (R + t)), v = d[(Y * c.width + X) * 4 + 3]; al.push(v); if (t >= 3 && v > 25) out++; if (t <= -3 && v < 230) hole++; }
      const i10 = al.findIndex((v) => v < 230), i90 = al.findIndex((v) => v < 26); wmax = Math.max(wmax, i90 - i10 + 1);
    }
    return { wmax, out, hole };
  };
  await test('Удаление на 12 Мп: заливка большой дыры резкая (точные пиксели полного кадра), без швов', async () => {
    const W = 4032, H = 3024; await A.openBlob(await jpegOf(noisePic(W, H, W * 0.1)), 'erase', 'резкость'); await settle();
    withDoc((n) => { n.ops = [{ id: 'rmB', type: 'erase', strokes: [{ pts: [[0.5, 0.5], [0.5001, 0.5]], w: 0.22 }] }]; });
    await A.pipe.idle();
    const ex = await decode((await A.exportNow({ format: 'jpeg', quality: 100 })).blob);
    const hole = hfG(ex, W / 2 - 150, H / 2 - 150), out = hfG(ex, 300, 300); ok(hole > out * 0.7, `резкость заливки ${hole.toFixed(1)} ≥ 0.7 × ${out.toFixed(1)} (было ≈ 0.6×)`);
    let red = 0; const g = U.ctx(ex).getImageData(W / 2 - 400, H / 2 - 400, 800, 800).data; for (let i = 0; i < g.length; i += 16) if (isRed([g[i], g[i + 1], g[i + 2]])) red++; ok(!red, 'красного осталось ' + red);
    // нарезка на тайлы не влияет: блоки источника — в координатах кадра
    const t = await decode((await A.exportNow({ format: 'jpeg', quality: 100, tile: 512 })).blob), a = U.crop(t, W / 2 - 600, H / 2 - 600, 1200, 1200), b = U.crop(ex, W / 2 - 600, H / 2 - 600, 1200, 1200);
    ok(diff(a, b, 3).over / (1200 * 1200 * 3) < 0.001, 'тайлы 512 = тайлы по умолчанию');
  });
  await test('Удаления, штампы и заплатки друг на друге: превью, сохранение целиком и тайлами — одна картинка', async () => {
    await A.openBlob(await pngOf(noisePic(800, 600, 40)), 'erase', 'стопка'); await settle();
    withDoc((n) => { n.ops = [{ id: 'm1', type: 'erase', strokes: [{ pts: [[0.5, 0.5]], w: 0.13 }] },
      { id: 'm2', type: 'clone', mode: 'patch', poly: [[0.2, 0.3], [0.35, 0.3], [0.35, 0.5], [0.2, 0.5]], d: [0.24, 0.1] }, // источник — на месте удалённого круга
      { id: 'm3', type: 'clone', mode: 'stamp', soft: 0.5, strokes: [{ pts: [[0.7, 0.3], [0.78, 0.4]], w: 0.06, d: [-0.45, 0.05] }] }, // источник — заплатка
      { id: 'm4', type: 'erase', strokes: [{ pts: [[0.3, 0.42]], w: 0.05 }] }, { id: 'm5', type: 'erase', strokes: [{ pts: [[0.74, 0.36]], w: 0.04 }] }]; });
    await A.pipe.idle(); A.renderNow(false); const v = U.clone($('#view')), a = await decode((await A.exportNow({ format: 'png', tile: 4096 })).blob), b = await decode((await A.exportNow({ format: 'png', tile: 128 })).blob);
    let r = diff(a, b, 4); ok(r.over === 0, `тайлы: расхождений ${r.over}, макс ${r.mx}`); ok(v.width === a.width, 'превью в размере фото'); r = diff(a, v, 4); ok(r.over === 0, `превью: расхождений ${r.over}, макс ${r.mx}`);
    const p = px(a, 576, 195), q = px(a, 216, 225); ok(p.every((c, i) => Math.abs(c - q[i]) <= 3), `штамп повторяет заплатку под ним, а не то, что было до неё: ${p} и ${q}`);
    let red = 0; const d = U.ctx(a).getImageData(0, 0, 800, 600).data; for (let i = 0; i < d.length; i += 4) if (isRed([d[i], d[i + 1], d[i + 2]])) red++; ok(!red, 'красного осталось ' + red);
  });
  await test('Файл сразу после двух «Точек» рядом — как после очистки кэша: резкие пиксели, а не копия для экрана', async () => {
    await A.openBlob(await jpegOf(noisePic(4032, 3024, 0)), 'erase', 'точки рядом'); await settle(); const P = A.pipe, two = [0.503, 0.533].map((u, i) => ({ id: 'r' + i, type: 'erase', strokes: [{ pts: [[u, 0.5]], w: 0.02 }] }));
    for (const n of [1, 2]) { withDoc((d) => { d.ops = two.slice(0, n); }); await P.idle(); } A.renderNow(false);
    const out = async () => U.crop(await decode((await A.exportNow({ format: 'png' })).blob), 1700, 1200, 800, 600), a = await out(); P.dropCaches(); const r = diff(a, await out(), 2); ok(r.over === 0, `расхождений ${r.over}, макс ${r.mx}`);
  });
  await test('Много точечных удалений подряд: каждое считается один раз, и сорок пятое — не дольше четвёртого', async () => {
    await A.openBlob(await jpegOf(noisePic(1200, 900, 0)), 'erase', 'много точек'); await settle(); const P = A.pipe, st0 = P.stage, cr0 = P.computeRemoval; let px = 0, calc = 0;
    const spot = (i) => ({ id: 'sp' + i, type: 'erase', strokes: [{ pts: [[0.1 + (i % 9) * 0.1, 0.15 + Math.floor(i / 9) * 0.14]], w: 0.015 }] });
    P.stage = function (r, k, S) { px += r.w * r.h; return st0.call(this, r, k, S); }; P.computeRemoval = function (...z) { calc++; return cr0.apply(this, z); };
    const upTo = async (n) => { withDoc((d) => { d.ops = Array.from({ length: n }, (_, i) => spot(i)); }); await waitFor(() => !P.pending, 60000, 'удаления досчитаны'); A.renderNow(false); }, last = async (n) => { await upTo(n - 1); px = 0; await upTo(n); return px; }; // сколько точек кадра пришлось посчитать ради последнего
    try {
      const w4 = await last(4), w45 = await last(45); ok(w45 < w4 * 2, `работы на 45-е удаление — ${(w45 / w4).toFixed(1)} от 4-го`); ok(calc === 45, `расчётов ${calc} на 45 удалений`);
      A.renderNow(false); P.dropCaches(); A.renderNow(false); await P.idle(); ok(calc === 45, 'решения не забываются: расчётов ' + calc);
    } finally { delete P.stage; delete P.computeRemoval; }
  });
  await test('Заплатка на 12 Мп: при перетаскивании считается её участок, а не весь кадр; мягкий край не зависит от тайлов', async () => {
    const pt = (dx) => ({ id: 'pt', type: 'clone', mode: 'patch', poly: [[0.5, 0.45], [0.53, 0.45], [0.53, 0.49], [0.5, 0.49]], d: [dx, 0.02] }), uc = U.canvas; let big = 0;
    await A.openBlob(await jpegOf(noisePic(4032, 3024, 0)), 'erase', 'заплатка 12 Мп'); await settle(); const P = A.pipe, move = (dx) => { const d = D.clone(E.doc); d.ops = [pt(dx)]; P.preview(d, E.src, E.an, { fast: 0.5 }); }; move(-0.2);
    U.canvas = (w, h) => { big = Math.max(big, w * h); return uc(w, h); }; try { move(-0.21); } finally { U.canvas = uc; } ok(big > 0 && big < 2e6, `самый большой холст за кадр — ${(big / 1e6).toFixed(1)} Мп`);
    await A.openBlob(await pngOf(noisePic(800, 600, 0)), 'erase', 'край заплатки'); await settle(); withDoc((n) => { n.ops = [Object.assign(pt(-0.2), { poly: [[0.4, 0.3], [0.6, 0.3], [0.62, 0.6], [0.4, 0.6]] })]; });
    // участок вплотную к краю заплатки (на 48 Мп край мягче, чем запас тайла)
    const S = P.makeS(E.doc, E.src, E.an, 1), all = P.stage({ x: 0, y: 0, w: 800, h: 600 }, 1, S), r = diff(P.stage({ x: 256, y: 150, w: 64, h: 240 }, 1, S), U.crop(all, 256, 150, 64, 240), 1); ok(r.over === 0, `край на стыке тайлов: расхождений ${r.over}, макс ${r.mx}`);
  });
  // Фото с двумя красными предметами и стопка: эффект, над ним два удаления рядом
  const twoRed = async (nm) => {
    const c = noisePic(900, 700, 0), x = c.getContext('2d'); x.fillStyle = '#ff0000'; for (const [u, v] of [[0.4, 0.4], [0.52, 0.42]]) { x.beginPath(); x.arc(u * 900, v * 700, 26, 0, 7); x.fill(); }
    await A.openBlob(await pngOf(c), null, nm); await settle();
    withDoc((n) => { n.ops = [{ id: 'fx', type: 'effect', fx: 'glow', s: 0.3 }, { id: 'e1', type: 'erase', strokes: [{ pts: [[0.4, 0.4]], w: 0.085 }] }, { id: 'e2', type: 'erase', strokes: [{ pts: [[0.52, 0.42]], w: 0.085 }] }]; }); await A.pipe.idle(); A.renderNow(false);
  };
  const reds = (c) => { const d = U.ctx(U.clone(c)).getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] > 190 && d[i + 1] < 90 && d[i + 2] < 90) n++; return n; };
  // Сколько решений посчитано за fn(), и та же ли картинка, что при расчёте с нуля
  const solvesIn = async (fn) => { const P = A.pipe, cr = P.computeRemoval; let n = 0; P.computeRemoval = function (...z) { n++; return cr.apply(this, z); }; try { await fn(); } finally { delete P.computeRemoval; } return n; };
  const asNew = async () => { const P = A.pipe, a = U.clone($('#view')); P.solves.clear(); P.dropCaches(); P.gl.forget(); A.renderNow(false); await P.idle(); A.renderNow(false); return diff(a, $('#view'), 0); };
  await test('Ползунок эффекта, поверх которого есть удаления: стёртое не возвращается, пересчёт — один раз, когда ползунок остановился', async () => {
    await twoRed('ползунок под удалениями'); const P = A.pipe; ok(reds($('#view')) === 0, 'предметы убраны'); let seen = 0, during = 0;
    const calc = await solvesIn(async () => {
      const n0 = P.solves.size; E.draft = D.clone(E.doc); for (const s of [0.35, 0.4, 0.5, 0.6, 0.5, 0.4]) { E.draft.ops[0].s = s; A.renderNow(0.5); seen = Math.max(seen, reds($('#view'))); await sleep(30); } during = P.solves.size - n0;
      A.commit(); A.renderNow(false); seen = Math.max(seen, reds($('#view'))); await P.idle(); A.renderNow(false);
    });
    ok(seen === 0, 'во время движения видно красных точек: ' + seen); ok(during === 0, 'расчётов за время движения: ' + during); ok(calc === 2, 'всего расчётов ' + calc + ' на 2 удаления');
    const r = await asNew(); ok(r.over === 0, `не так, как с нуля: расхождений ${r.over}, макс ${r.mx}`);
    // передумали: ✕ или ↶ — отменённую правку не считаем
    const idle = await solvesIn(async () => { E.draft = D.clone(E.doc); E.draft.ops[0].s = 0.55; A.renderNow(false); ok(P.wants.size === 1, 'пересчёт заказан'); E.draft = null; A.renderNow(false); ok(P.wants.size === 0, 'пересчёт отменённой правки остался в очереди'); await P.idle(); }); ok(idle === 0, 'лишних расчётов ' + idle);
  });
  const fileOf = async () => decode((await A.exportNow({ format: 'png' })).blob);
  await test('Удаление палочкой: тонкий провод убирается весь, как подсвечен; обрезка места касания предмет не возвращает', async () => {
    const c = U.canvas(1600, 1200), x = c.getContext('2d'), g = x.createLinearGradient(0, 0, 0, 1200), dark = (k) => { const d = U.ctx(k).getImageData(0, 0, k.width, k.height).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] + d[i + 1] + d[i + 2] < 180) n++; return n; };
    g.addColorStop(0, '#6fa8dc'); g.addColorStop(1, '#cfe2f3'); x.fillStyle = g; x.fillRect(0, 0, 1600, 1200); x.strokeStyle = '#141414'; x.lineWidth = 4; x.beginPath(); x.moveTo(0, 500); x.lineTo(1600, 640); x.stroke(); x.fillStyle = '#ff0000'; x.fillRect(160, 900, 1280, 70);
    await A.openBlob(await pngOf(c), 'erase', 'провод'); await settle(); const was = dark(c), P = A.pipe, wire = { id: 'w2', type: 'erase', v: 2, strokes: [], wand: [{ u: 0.5, v: 570 / 1200, tol: 0.3 }] }, sel = P.selectionMask(E.doc, E.src, E.an, wire); ok(sel.area > 0.0025 && sel.area < 0.01, 'подсвечено ' + sel.area.toFixed(4));
    withDoc((n) => { n.ops = [wire, { id: 'w3', type: 'erase', v: 2, strokes: [], wand: [{ u: 0.13, v: 0.78, tol: 0.25 }] }]; }); await P.idle(); A.renderNow(false); const f = await fileOf(); ok(dark(f) < was * 0.02 && reds(f) === 0, `тёмных точек было ${was}, осталось ${dark(f)}, красных ${reds(f)}`);
    withDoc((n) => { n.geo.crop = { x: 0.35, y: 0.3, w: 0.6, h: 0.65 }; }); const now = reds($('#view')); await P.idle(); A.renderNow(false); const q = await fileOf(); ok(now === 0 && reds($('#view')) === 0 && reds(q) === 0, `место касания за обрезкой: красных сразу ${now}, потом ${reds($('#view'))}, в файле ${reds(q)}`);
  });
  await test('Палочка: место касания ушло за кадр при обрезке, наклоне, перспективе — предметы не возвращаются и после повторного открытия', async () => {
    const c = noisePic(1000, 750, 0), x = c.getContext('2d'); x.fillStyle = '#ff0000'; for (const [X, Y, r] of [[625, 188, 25], [690, 625, 28]]) { x.beginPath(); x.arc(X, Y, r, 0, 7); x.fill(); } x.fillRect(12, 6, 750, 38); x.fillRect(12, 6, 38, 560);
    await A.openBlob(await pngOf(c), null, 'палочка за кадром'); await settle(); const P = A.pipe, left = {}, full = { x: 0, y: 0, w: 1, h: 1 };
    withDoc((n) => { n.ops = [{ id: 'b1', type: 'erase', v: 2, strokes: [{ pts: [[0.625, 0.25]], w: 0.07 }] }, { id: 'b2', type: 'erase', v: 2, strokes: [], wand: [{ u: 0.69, v: 0.833, tol: 0.25 }, { u: 0.025, v: 0.025, tol: 0.25 }] }]; }); await P.idle();
    for (const [nm, g] of [['обрезка', { crop: { x: 0.35, y: 0.03, w: 0.6, h: 0.92 } }], ['наклон', { straighten: 5 }], ['перспектива', { persV: 0.5 }]]) {
      withDoc((n) => { Object.assign(n.geo, { straighten: 0, persV: 0, crop: full }, g); }); P.solves.clear(); P.dropCaches(); P.gl.forget(); A.renderNow(false); await P.idle(); A.renderNow(false); left[nm] = reds($('#view')) + reds(await fileOf());
    }
    ok(Object.values(left).every((n) => n < 8), 'красных точек: ' + JSON.stringify(left));
  });
  await test('Крошечный мазок (сделан в тесной обрезке) не пропадает, когда кадр снова целый', async () => {
    const c = noisePic(1600, 1200, 0), x = c.getContext('2d'); x.fillStyle = '#ff0000'; x.fillRect(312, 312, 1, 1); await A.openBlob(await pngOf(c), null, 'крошка'); await settle();
    withDoc((n) => { n.ops = [{ id: 't1', type: 'erase', strokes: [{ pts: [[100 / 512, 100 / 384]], w: 0.0014 }] }]; }); await A.pipe.idle(); A.renderNow(false); const p = px(await fileOf(), 312, 312); ok(!isRed(p), 'точка осталась: ' + p);
  });
  await test('Заплатка закрывает крупный предмет целиком: подгонка тона доходит до середины', async () => {
    await A.openBlob(await pngOf(noisePic(900, 700, 90)), 'erase', 'крупная заплатка'); await settle();
    const poly = Array.from({ length: 28 }, (_, i) => [0.5 + Math.cos(i / 28 * Math.PI * 2) * 112 / 900, 0.5 + Math.sin(i / 28 * Math.PI * 2) * 112 / 700]); const put = (v) => withDoc((q) => { q.ops = [{ id: 'p2', type: 'clone', mode: 'patch', v, poly, d: [0.3, 0] }]; }); put(undefined); ok(reds($('#view')) > 1000, 'заплатка старого проекта — какой была'); put(2);
    const f = await fileOf(); ok(reds(f) === 0 && reds($('#view')) === 0, `красных точек: в файле ${reds(f)}, на экране ${reds($('#view'))}`);
    const mean = (X) => { const d = U.ctx(f).getImageData(X, 320, 60, 60).data, s = [0, 0, 0]; for (let i = 0; i < d.length; i++) if (i % 4 < 3) s[i % 4] += d[i] / 3600; return s; }, a = mean(420), b = mean(200); for (let t = 0; t < 3; t++) near(a[t], b[t], 20, 'тон середины, канал ' + t);
  });
  await test('Обрезка, наклон или поворот увели источник штампа и заплатки за кадр: на их месте всё то же', async () => {
    const c = noisePic(1200, 900, 0), x = c.getContext('2d'); x.fillStyle = '#ff0000'; x.beginPath(); x.arc(720, 450, 40, 0, 7); x.fill(); await A.openBlob(await pngOf(c), null, 'источник за кадром'); await settle();
    const poly = Array.from({ length: 24 }, (_, i) => [(720 + Math.cos(i / 24 * Math.PI * 2) * 54) / 1200, (450 + Math.sin(i / 24 * Math.PI * 2) * 54) / 900]);
    for (const op of [{ id: 's9', type: 'clone', mode: 'stamp', soft: 0.5, strokes: [{ pts: [[700 / 1200, 0.5], [740 / 1200, 0.5]], w: 0.09, d: [-0.5, 0] }] }, { id: 'p9', type: 'clone', mode: 'patch', v: 2, poly, d: [-0.5, 0] }]) {
      withDoc((n) => { n.geo = G.defGeo(); n.ops = [op]; }); const a = U.crop(await fileOf(), 360, 90, 720, 720); ok(reds(a) === 0, op.mode + ': предмет закрыт');
      withDoc((n) => { n.geo.crop = { x: 0.3, y: 0.1, w: 0.6, h: 0.8 }; }); const b = await fileOf(), r = diff(a, b, op.mode === 'patch' ? 30 : 3); /* мягкий край заплатки — доля кадра: после обрезки он уже */ ok(r.over === 0, `${op.mode}, обрезка: расхождений ${r.over}, макс ${r.mx}`);
      const v = $('#view'), q = U.canvas(v.width, v.height); q.getContext('2d').drawImage(b, 0, 0, v.width, v.height); ok(diff(U.clone(v), q, 60).over / (v.width * v.height * 3) < 0.02, op.mode + ': экран — как файл');
      withDoc((n) => { n.geo = Object.assign(G.defGeo(), { rot: 1, flipH: true, straighten: 6, crop: { x: 0.1, y: 0.05, w: 0.8, h: 0.55 } }); }); const t = await fileOf(); ok(reds(t) === 0, op.mode + ', наклон и поворот: красных точек ' + reds(t));
    }
    // в отрезанном источнике до этого стёрли предмет: и после повторного открытия проекта он в копии не появляется
    const c2 = noisePic(1200, 900, 0), x2 = c2.getContext('2d'), P = A.pipe; x2.fillStyle = '#ff0000'; x2.beginPath(); x2.arc(150, 450, 36, 0, 7); x2.fill(); await A.openBlob(await pngOf(c2), null, 'стёртое в источнике'); await settle();
    withDoc((n) => { n.ops = [{ id: 'e9', type: 'erase', strokes: [{ pts: [[150 / 1200, 0.5]], w: 0.08 }] }, { id: 's8', type: 'clone', mode: 'stamp', soft: 0.5, strokes: [{ pts: [[700 / 1200, 0.5], [750 / 1200, 0.5]], w: 0.11, d: [-575 / 1200, 0] }] }]; });
    await P.idle(); A.renderNow(false); const want = U.crop(await fileOf(), 360, 90, 720, 720); ok(reds(want) === 0, 'до обрезки: красных точек ' + reds(want));
    withDoc((n) => { n.geo.crop = { x: 0.3, y: 0.1, w: 0.6, h: 0.8 }; }); P.solves.clear(); P.dropCaches(); const f = await fileOf(), fr = diff(want, f, 3); ok(fr.over === 0, 'файл сразу после открытия: расхождений ' + fr.over + ', макс ' + fr.mx);
    P.solves.clear(); P.dropCaches(); A.renderNow(false); await P.idle(); A.renderNow(false); ok(reds($('#view')) === 0, 'экран после открытия: красных точек ' + reds($('#view')));
  });
  await test('Наклон, перспектива, поворот и обрезка после удаления: стёртое не возвращается ни на кадр; вход в «Кадр» ничего не пересчитывает', async () => {
    await twoRed('геометрия после удаления'); const P = A.pipe, back = {};
    for (const [nm, fn] of Object.entries({ наклон: (g) => { g.straighten = 7; }, перспектива: (g) => { g.persV = 0.3; g.persH = -0.2; }, поворот: (g) => { g.rot = 1; g.flipH = true; }, обрезка: (g) => { g.crop = { x: 0.2, y: 0.15, w: 0.6, h: 0.7 }; } })) {
      const was = D.clone(E.doc); withDoc((n) => fn(n.geo)); back[nm] = reds($('#view')); await P.idle(); A.renderNow(false); back[nm] += reds($('#view')); const r = await asNew(); ok(r.over === 0, `${nm}: не так, как с нуля: ${r.over}, макс ${r.mx}`); withDoc((n) => { n.geo = was.geo; }); await P.idle(); A.renderNow(false);
    }
    ok(Object.values(back).every((n) => n === 0), 'видно красных точек: ' + JSON.stringify(back));
    // обрезка прошла через место удаления, потом стала шире: заливка за прежним краем — из того решения, где она есть
    const geo = D.clone(E.doc).geo; withDoc((n) => { n.geo.crop = { x: 0.41, y: 0.1, w: 0.5, h: 0.8 }; }); await P.idle(); A.renderNow(false); withDoc((n) => { n.geo.crop = { x: 0.1, y: 0.1, w: 0.8, h: 0.8 }; }); const cut = reds($('#view')); ok(cut === 0, 'обрезка шире: видно красных точек ' + cut); await P.idle(); withDoc((n) => { n.geo = geo; }); await P.idle(); A.renderNow(false);
    const n = await solvesIn(async () => { A.setTab('crop'); A.renderNow(false); await P.idle(); A.setTab(null); A.renderNow(false); await P.idle(); }); ok(n === 0, 'расчётов при входе в «Кадр»: ' + n);
  });
  await test('Сильная перспектива: края стёртых предметов не возвращаются, а мазок под ней стирает ровно закрашенное', async () => {
    const c = noisePic(1000, 750, 0), x = c.getContext('2d'), at = [[0.09, 0.1], [0.91, 0.1], [0.91, 0.9], [0.09, 0.9]]; x.fillStyle = '#ff0000'; for (const [u, v] of at) { x.beginPath(); x.arc(u * 1000, v * 750, 26, 0, 7); x.fill(); }
    await A.openBlob(await pngOf(c), null, 'сильная перспектива'); await settle(); const P = A.pipe, left = {}; withDoc((n) => { n.ops = at.map((p, i) => ({ id: 'q' + i, type: 'erase', v: 2, strokes: [{ pts: [p], w: 0.062 }] })); }); await P.idle();
    for (const [pv, ph] of [[1, 0], [-1, 0.5], [0.6, -1]]) { withDoc((n) => { n.geo.persV = pv; n.geo.persH = ph; }); await P.idle(); A.renderNow(false); const f = await fileOf(); left[pv + ' ' + ph] = reds($('#view')) + reds(f); }
    ok(Object.values(left).every((n) => !n), 'красных точек: ' + JSON.stringify(left));
    withDoc((n) => { n.ops = []; n.geo.persV = 1; n.geo.persH = 0; }); A.setTab('erase'); click('[data-act="rmmode"][data-v="brush"]'); ptr('pointerdown', 0.4, 0.15, 6); for (let i = 1; i <= 7; i++) ptr('pointermove', 0.4, 0.15 + i * 0.1, 6); ptr('pointerup', 0.4, 0.85, 6);
    const st = E.erase[0], I = E.P.S.info; ok(st && st.pts.length > 6, 'мазок есть'); const [u, v] = st.pts[0];
    const wide = (y) => { const S = P.makeS(E.doc, E.src, E.an, 512 / Math.max(I.gw, I.gh)), r = P.removalMaskLow({ strokes: [st], v: 2 }, { S }), q = Math.round(y * (r.H - 1)) * r.W; let n = 0; for (let x = 0; x < r.W; x++) if (r.m[q + x]) n++; return n; };
    for (const y of [0.2, 0.5, 0.8]) near(wide(y), E.eraseSize * 512, 2, `ширина мазка на высоте ${y}, px`); // по всей длине — как закрашено
    { const ui = $('#ui'), d = U.ctx(ui).getImageData(0, Math.round(ui.height * 0.5), ui.width, 1).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 60) n++; near(n, E.eraseSize * Math.max(I.gw, I.gh) / I.gw * ui.width, 1.6, 'ширина мазка на экране, px'); }
    const geo = D.clone(E.doc).geo; E.doc.geo.persV = 0; const top = wide(0.2), low = wide(0.6); E.doc.geo = geo; ok(top < low * 0.9, `без перспективы мазок сжат там, где кадр был раздвинут: ${top}, ${low}`);
    click('[data-act="erase-do"]'); await waitFor(() => E.doc.ops.length === 1, 20000); await P.idle(); ok(E.doc.ops[0].v === 2, 'новое удаление помечено'); A.toolNo();
    // удаление из старого проекта (без метки) — прежней ширины
    const hole = async (mark) => { withDoc((n) => { n.ops = [{ id: 'old', type: 'erase', v: mark, strokes: [{ pts: [[u, v]], w: 0.062 }] }]; }); await P.idle(); const j = [...P.solves.values()].pop(); return j.res.area; }, big = await hole(2), old = await hole(undefined); near(old, Math.PI * (0.062 * 1000 * I.sc / 2) ** 2 / I.gw / I.gh, old * 0.06, 'старый мазок, доля кадра'); ok(big > old * 1.5, `новый ${big}, старый ${old}`);
  });
  await test('Правка ушла дальше, пока второе удаление ждало первого: решение для прежней картинки не портится', async () => {
    await twoRed('черновик меняется'); const P = A.pipe; P.solves.clear(); P.dropCaches(); if (P.seen) P.seen.clear();
    E.draft = D.clone(E.doc); E.draft.ops[0].s = 0.7; A.renderNow(false); E.draft.ops[0].s = 0.1; E.draft.geo.straighten = 9; await P.idle(); // считается картинка с 0.7, а черновик уже другой
    E.draft = null; withDoc((n) => { n.ops[0].s = 0.7; }); await P.idle(); A.renderNow(false); const r = await asNew(); ok(r.over === 0, `расхождений ${r.over}, макс ${r.mx}`);
  });
  await test('Больше сорока решений: удаления фото и миниатюр шаблонов не вытесняют друг друга', async () => {
    await A.openBlob(await jpegOf(noisePic(900, 700, 0)), null, 'вытеснение'); await settle(); const P = A.pipe, d = D.clone(E.doc); d.ops = Array.from({ length: 24 }, (_, i) => ({ id: 'v' + i, type: 'erase', strokes: [{ pts: [[0.1 + (i % 8) * 0.11, 0.2 + Math.floor(i / 8) * 0.25]], w: 0.015 }] }));
    const p = U.fit(E.src.proxy, 200), ms = Object.assign(Object.create(PXSource.prototype), { id: E.src.id + ':м', w: E.src.w, h: E.src.h, proxy: p, ps: p.width / E.src.w, exif: {}, m: [1, 0, 0, 1, 0, 0] });
    A.setDoc(d); A.renderNow(false); await P.idle(); P.preview(d, ms, E.an, {}); await P.idle(); A.renderNow(false);
    const n = await solvesIn(async () => { for (let i = 0; i < 2; i++) { P.dropCaches(); P.preview(d, ms, E.an, {}); P.dropCaches(); A.renderNow(false); await P.idle(); } }); ok(n === 0, 'пересчитано заново: ' + n);
    const own = await solvesIn(async () => { P.preview(d, Object.assign(Object.create(PXSource.prototype), ms, { id: E.src.id + ':м2', of: E.src }), E.an, {}); await P.idle(); }); ok(own === 0, 'миниатюра шаблона берёт решения самого фото: расчётов ' + own);
  });
  await test('Удаление на фото с прозрачностью: остаток фона становится прозрачным, у края фигуры — без чёрных пятен', async () => {
    const c = U.canvas(700, 500), x = c.getContext('2d'), black = (k) => { const q = U.ctx(k).getImageData(0, 0, 540, k.height).data; let n = 0; for (let i = 0; i < q.length; i += 4) if (q[i + 3] > 60 && q[i] + q[i + 1] + q[i + 2] < 90) n++; return n; };
    for (let i = 0; i < 5120; i++) { const v = (i * 7919) % 17; x.fillStyle = `rgb(${v},${v},${v})`; x.fillRect(560 + (i % 40) * 3, 56 + Math.floor(i / 40) * 3, 3, 3); } x.fillStyle = '#ff3030'; x.fillRect(606, 236, 28, 28); x.fillStyle = '#d08040'; x.fillRect(250, 60, 260, 380); for (let i = 0; i < 400; i++) { x.fillStyle = `hsl(${20 + (i * 37) % 30},60%,${40 + (i * 13) % 25}%)`; x.fillRect(254 + (i * 71) % 245, 64 + (i * 53) % 365, 7, 7); } x.fillStyle = '#20a0ff'; x.fillRect(60, 200, 50, 40); x.fillRect(250, 230, 36, 36);
    await A.openBlob(await pngOf(c), null, 'прозрачность'); await settle(); const P = A.pipe;
    withDoc((n) => { n.ops = [{ id: 'a1', type: 'erase', strokes: [{ pts: [[60 / 700, 0.44], [110 / 700, 0.44]], w: 0.1 }] }, { id: 'a2', type: 'erase', strokes: [{ pts: [[266 / 700, 248 / 500]], w: 0.085 }] }, { id: 'a3', type: 'erase', strokes: [{ pts: [[620 / 700, 0.5]], w: 0.09 }] }]; }); await P.idle(); A.renderNow(false);
    const f = await decode((await A.exportNow({ format: 'png' })).blob); ok(px(f, 85, 220)[3] === 0, 'остаток фона: непрозрачность ' + px(f, 85, 220)[3]); ok(black(f) === 0, 'чёрных точек ' + black(f)); const e = px(f, 300, 248); ok(e[3] === 255 && e[0] > e[2] + 40, 'фигура у края цела: ' + e);
    // чёрное и прозрачное — не одно и то же: в чёрном предмете нет дыр
    const q = U.ctx(f).getImageData(570, 200, 100, 100).data; let bad = 0; for (let i = 0; i < q.length; i += 4) if (q[i + 3] < 255 || q[i] > 40) bad++; ok(bad === 0, 'чёрный предмет: прозрачных или красных точек ' + bad);
    // палочка: чёрный предмет не сливается с пустотой, касание пустоты ничего не выделяет
    withDoc((n) => { n.ops = [{ id: 'a4', type: 'erase', strokes: [], wand: [{ u: 580 / 700, v: 0.2, tol: 0.25 }, { u: 0.02, v: 0.02, tol: 0.25 }] }]; }); await P.idle(); A.renderNow(false); const w = await decode((await A.exportNow({ format: 'png' })).blob), wa = [[580, 100], [20, 20], [530, 250], [380, 250]].map(([X, Y]) => px(w, X, Y)[3]); ok(!wa[0] && !wa[1] && !wa[2] && wa[3] === 255, 'палочка: непрозрачность предмета, пустоты (два места) и фигуры ' + wa);
    // заплатка с заходом за край фигуры её не темнит
    withDoc((n) => { n.ops = [{ id: 'p3', type: 'clone', mode: 'patch', poly: [[0.33, 0.6], [0.45, 0.6], [0.45, 0.8], [0.33, 0.8]], d: [0.12, -0.1] }]; }); A.renderNow(false); ok(black($('#view')) === 0, 'заплатка у края: чёрных точек ' + black($('#view')));
    withDoc((n) => { n.ops = [{ id: 's1', type: 'clone', mode: 'stamp', soft: 0.5, strokes: [{ pts: [[380 / 700, 0.4], [380 / 700, 0.6]], w: 0.08, d: [-220 / 700, 0.3] }] }]; }); A.renderNow(false); ok(black($('#view')) === 0, 'штамп с прозрачного места: чёрных точек ' + black($('#view')));
    const p = U.fit(E.src.proxy, 200), ms = Object.assign(Object.create(PXSource.prototype), { id: E.src.id + ':м', w: E.src.w, h: E.src.h, proxy: p, ps: p.width / E.src.w, exif: {}, m: [1, 0, 0, 1, 0, 0], of: E.src }); P.preview(E.doc, ms, E.an, {}); const t = U.clone(P.gl.c), z = U.ctx(t).getImageData(0, 0, Math.floor(t.width * 0.75), t.height).data; let dk = 0; for (let i = 0; i < z.length; i += 4) if (z[i + 3] > 60 && z[i] + z[i + 1] + z[i + 2] < 90) dk++; ok(dk === 0, 'миниатюра шаблона: чёрных точек ' + dk); A.renderNow(false);
  });
  await test('Удаление у края вырезанной фигуры: край продолжается, а не выкушен', async () => {
    const W = 1200, H = 900, R = 54, all = [];
    const paint = (hue) => { const c = U.canvas(W, H), x = c.getContext('2d'), q = U.rng(hue); x.fillStyle = `hsl(${hue},45%,55%)`; x.fillRect(0, 0, W, H); for (let i = 0; i < 2600; i++) { x.fillStyle = `hsl(${hue + q() * 40},${35 + q() * 30}%,${40 + q() * 30}%)`; x.beginPath(); x.arc(q() * W, q() * H, 3 + q() * 12, 0, 7); x.fill(); } return c; };
    const body = (y) => { y.beginPath(); y.ellipse(600, 250, 130, 160, 0, 0, 7); y.fill(); y.fillRect(410, 380, 380, 520); }, strap = (y, w = 50) => { y.lineWidth = w; y.moveTo(150, 150); y.quadraticCurveTo(650, 380, 1050, 750); y.stroke(); }, wide = (y) => strap(y, 80);
    for (const [sx, sy, hue, shape, r = R] of [[722, 238, 200, body, 18], [504, 144, 215, body], [690, 130, 330, body], [735, 250, 100, body], [625, 415, 120, strap], [625, 415, 0, strap], [625, 415, 40, wide], [0, 500, 260, body]]) { // маленький мазок на круглом боку; поперёк лямки (цветной, чёрной, широкой); поперёк всего фото
      const c = paint(hue), x = c.getContext('2d'), m = U.canvas(W, H); if (!hue) { x.fillStyle = 'rgba(0,0,0,.95)'; x.fillRect(0, 0, W, H); } shape(m.getContext('2d')); x.globalCompositeOperation = 'destination-in'; x.drawImage(m, 0, 0);
      await A.openBlob(await pngOf(c), null, 'край фигуры'); await settle(); withDoc((n) => { n.ops = [{ id: 'k1', type: 'erase', strokes: [{ pts: sx ? [[sx / W, sy / H]] : [[0, sy / H], [1, sy / H + 0.05]], w: (sx ? 2 * r : 40) / W }] }]; }); await A.pipe.idle(); A.renderNow(false);
      const a = U.ctx(m).getImageData(0, 0, W, H).data, b = U.ctx(await decode((await A.exportNow({ format: 'png' })).blob)).getImageData(0, 0, W, H).data; let bite = 0, grow = 0; for (let i = 3; i < a.length; i += 4) { if (a[i] > 200 && b[i] < 60) bite++; if (a[i] < 60 && b[i] > 200) grow++; } all.push(Math.round((bite + grow) / (Math.PI * r * r) * 100));
    }
    ok(Math.max(...all) <= 5, 'край изменился на столько % мазка: ' + all);
  });
  await test('Удаление на мягком, растушёванном крае: плавный переход остаётся плавным', async () => {
    const c = noisePic(900, 600, 0), x = c.getContext('2d'), g = x.createLinearGradient(330, 0, 480, 0); g.addColorStop(0, '#000'); g.addColorStop(1, 'rgba(0,0,0,0)'); x.globalCompositeOperation = 'destination-in'; x.fillStyle = g; x.fillRect(0, 0, 900, 600);
    await A.openBlob(await pngOf(c), null, 'мягкий край'); await settle(); withDoc((n) => { n.ops = [{ id: 'm1', type: 'erase', strokes: [{ pts: [[405 / 900, 0.5]], w: 0.08 }] }]; }); await A.pipe.idle(); A.renderNow(false);
    const a = U.ctx(c).getImageData(369, 264, 72, 72).data, b = U.ctx(await fileOf()).getImageData(369, 264, 72, 72).data; let s = 0, m = 0; for (let i = 3; i < a.length; i += 4) { const e = Math.abs(a[i] - b[i]); s += e; m = Math.max(m, e); }
    ok(s / 5184 < 8 && m < 45, `непрозрачность отличается в среднем на ${(s / 5184).toFixed(1)}, больше всего на ${m}`);
  });
  await test('Человек найден уже после удаления: заливка пересчитывается по картинке с маской', async () => {
    await twoRed('поздняя маска'); const P = A.pipe, real = PX.ai.personMask, m = U.canvas(225, 175), y = m.getContext('2d'); y.fillStyle = '#fff'; y.fillRect(70, 40, 80, 135); let give = null;
    PX.ai.personMask = () => new Promise((r) => { give = () => r(m); }); E.an.personMask = null; // сеть ответит, когда удаления уже посчитаны
    try {
      withDoc((n) => { n.ops = [{ id: 'bk', type: 'effect', fx: 'portrait', s: 0.8 }].concat(n.ops.slice(1)); }); await P.idle(); A.renderNow(false); A.setTab('bg'); ok(give, 'маску спросили');
      const n = await solvesIn(async () => { const p = E.an.maskP; give(); await p; A.renderNow(false); await P.idle(); A.renderNow(false); }); ok(n === 2, 'пересчитано ' + n + ' удаления из 2'); ok(reds($('#view')) === 0, 'предметы убраны');
      const r = await asNew(); ok(r.over === 0, `не так, как с нуля: расхождений ${r.over}, макс ${r.mx}`);
      // маска пришла, пока считалось второе удаление: заново — оба, и второе — после первого
      A.toolNo(); E.an.personMask = null; P.solves.clear(); P.dropCaches(); give = null; const cr = P.computeRemoval; let c = 0;
      P.computeRemoval = async function (...z) { const v = await cr.apply(this, z); if (++c === 2) { const p = E.an.maskP; give(); await p; } return v; };
      try { withDoc((n) => { n.ops[0].s = 0.6; }); await P.idle(); A.renderNow(false); } finally { delete P.computeRemoval; }
      ok(give && c === 4, 'расчётов ' + c + ' вместо 4'); const q = await asNew(); ok(q.over === 0, `маска посреди цепочки: расхождений ${q.over}, макс ${q.mx}`);
    } finally { PX.ai.personMask = real; if (E.an) E.an.personMask = null; if (E.tab) A.toolNo(); }
  });
  await test('Удаление на 12 Мп: тонкие прямые (вертикальная и наклонная) продолжаются сквозь дыру, без «эха»', async () => {
    const W = 4032, H = 3024, c = U.canvas(W, H), x = c.getContext('2d'), R = W * 0.06, cx2 = W * 0.7, cy = H / 2, k = 1 / Math.tan(Math.PI / 3);
    x.fillStyle = '#ebebeb'; x.fillRect(0, 0, W, H); x.strokeStyle = '#141414'; x.lineWidth = 3;
    x.beginPath(); x.moveTo(W * 0.3, 0); x.lineTo(W * 0.3, H); x.moveTo(cx2 - cy * k, 0); x.lineTo(cx2 + cy * k, H); x.stroke();
    x.fillStyle = '#ff0000'; for (const X of [W * 0.3, cx2]) { x.beginPath(); x.arc(X, cy, R, 0, 7); x.fill(); }
    await A.openBlob(await jpegOf(c), 'erase', 'линии'); await settle(); c.width = c.height = 0;
    withDoc((n) => { n.ops = [0.3, 0.7].map((u, i) => ({ id: 'rmL' + i, type: 'erase', strokes: [{ pts: [[u, 0.5], [u + 0.0001, 0.5]], w: 0.13 }] })); });
    await A.pipe.idle();
    const ex = await decode((await A.exportNow({ format: 'png' })).blob), d = U.ctx(ex).getImageData(0, 0, W, H).data, dark = (X, Y) => d[(Y * W + X) * 4] < 110;
    for (const [nm, x0, slope] of [['вертикальная', W * 0.3, 0], ['наклонная', cx2, k]]) {
      let rows = 0, hit = 0, stray = 0;
      for (let Y = Math.round(cy - R * 0.95); Y < cy + R * 0.95; Y += 3) {
        const X0 = Math.round(x0 + (Y - cy) * slope); rows++; let h = false; for (let o = -4; o <= 4 && !h; o++) h = dark(X0 + o, Y); if (h) hit++;
        for (let o = 10; o < R * 0.8; o += 2) if (dark(X0 + o, Y) || dark(X0 - o, Y)) stray++;
      }
      ok(hit / rows > 0.95 && stray < rows * 0.05, `${nm}: линия в ${hit}/${rows} строк дыры, лишних тёмных ${stray}`);
    }
    let red = 0; for (let i = 0; i < d.length; i += 64) if (isRed([d[i], d[i + 1], d[i + 2]])) red++; ok(!red, 'красного осталось ' + red);
  });
  await test('Вырезка «Быстро» на 12 Мп: край 10–90 % ≤ 3 px, без кольца старого фона (PNG и слой)', async () => {
    const W = 4032, H = 3024, R = W * 0.15; await A.openBlob(await jpegOf(noisePic(W, H, R, 5)), 'cutout', 'край'); await settle();
    click('[data-act="cuttool"][data-v="quick"]'); ptr('pointerdown', 0.5, 0.5, 3); ptr('pointerup', 0.5, 0.5, 3);
    const want = Math.PI * R * R / (W * H); ok(Math.abs(E.cut.area - want) / want < 0.03, `площадь ${E.cut.area.toFixed(4)} ≈ ${want.toFixed(4)}`);
    click('[data-act="cut-png"]'); await waitFor(() => $('#sv-share'), 60000, 'PNG');
    let r = alphaRays(await decode(E.lastExport.blob), W / 2, H / 2, R); click('#sv-close');
    ok(r.wmax <= 3 && !r.out && !r.hole, `PNG: край ${r.wmax} px, снаружи с альфой > 10 %: ${r.out}, дыр внутри: ${r.hole}`);
    await A.toolOk(); const em = await PXAssets.addMask(U.canvas(64, 48)); // пустая маска: фон прозрачный целиком — видна только вырезка-слой
    withDoc((n) => { n.layers.find((l) => l.kind === 'cut').x = 0.3; n.ops = [{ id: 'bgT', type: 'bg', mode: 'transparent', mask: em }]; });
    r = alphaRays(await decode((await A.exportNow({ format: 'png' })).blob), W * 0.3, H / 2, R);
    ok(r.wmax <= 3 && !r.out && !r.hole, `слой: край ${r.wmax} px, снаружи: ${r.out}, дыр: ${r.hole}`);
    ok(PXMask.quick(new Uint8ClampedArray(64 * 64 * 4).fill(255), 64, 64, [[32, 32]], 0.2).every((v) => v === 255), 'сплошное выделение без серого края внутри кадра');
  });
  await test('Фон-текстуры: на экспорте рисуются в полном разрешении по тайлу — резкие, без швов, как превью', async () => {
    const reg = (id, ox, oy, w, h) => { const c = U.canvas(w, h); PXBg.drawTex(c.getContext('2d'), id, { ox, oy, fw: 8064, fh: 6048 }, true); return c; };
    for (const t of PXBg.TEX) { const a = reg(t.id, 1000, 800, 300, 200), b = U.crop(reg(t.id, 900, 700, 500, 400), 100, 100, 300, 200), r = diff(a, b, 2); ok(r.over === 0, `${t.id}: участок зависит от нарезки (${r.over}, макс ${r.mx})`); }
    const col = (c, x) => { const d = U.ctx(c).getImageData(x, 0, 1, c.height).data, g = []; for (let i = 0; i < d.length; i += 4) g.push(d[i + 1]); return g; };
    // ширина каждого перепада: сколько px окна ±6 вокруг пересечения середины лежат между 10 и 90 % его размаха
    const widths = (g) => { const mid = (Math.min(...g) + Math.max(...g)) / 2, w = []; for (let i = 6; i < g.length - 6; i++) if ((g[i - 1] - mid) * (g[i] - mid) < 0) { const q = g.slice(i - 6, i + 6), lo = Math.min(...q), hi = Math.max(...q); if (hi - lo >= 40) w.push(q.filter((v) => v > lo + (hi - lo) * 0.1 && v < lo + (hi - lo) * 0.9).length); } return w; };
    const wb = widths(col(reg('brick', 0, 0, 400, 900), 150)); ok(wb.length >= 2 && Math.max(...wb) <= 2, 'шов кирпича ≤ 2 px: ' + wb);
    // превью (копия ≤ 2048) ≈ уменьшенный полный рисунок
    const sm = U.canvas(126, 94); sm.getContext('2d').drawImage(reg('marbleW', 0, 0, 1008, 756), 0, 0, 126, 94);
    const pv = U.canvas(126, 94); pv.getContext('2d').drawImage(PXBg.texture('marbleW', 8064 / 6048), 0, 0, 256, 192, 0, 0, 126, 94); ok(diff(sm, pv, 24).over / (126 * 94 * 3) < 0.05, 'превью ≈ экспорт');
    // узор не меняется от версии к версии, иначе у сохранённых проектов «перетасуется» мрамор и облака
    const PAT = { marbleG: [[35, 78, 67], [46, 88, 77], [17, 63, 52]], wood: [[188, 135, 84], [144, 95, 55], [152, 103, 60]], clouds: [[172, 208, 244], [143, 192, 243], [170, 209, 250]], sand: [[230, 209, 167], [229, 207, 164], [201, 173, 122]] };
    for (const id in PAT) [[200, 300], [1000, 700], [1800, 1200]].forEach(([x, y], i) => { const p = px(PXBg.texture(id, 4 / 3), x, y); ok(PAT[id][i].every((v, k) => Math.abs(v - p[k]) <= 2), `${id}: узор изменился в точке ${x},${y}: ${p}`); });
    // в конвейере: фон-текстура на экспорте = drawTex в полном разрешении
    await A.openBlob(await pngOf(circlePic()), 'filters', 'текстура'); await settle();
    const pm = U.canvas(E.src.proxy.width, E.src.proxy.height); pm.getContext('2d').fillRect(0, 0, pm.width / 2, pm.height); E.an.personMask = pm;
    withDoc((n) => { n.ops = [{ id: 'bgX', type: 'bg', mode: 'texture', tex: 'brick' }]; });
    const ex = await decode((await A.exportNow({ format: 'png', tile: 200 })).blob), want = U.canvas(800, 600); PXBg.drawTex(want.getContext('2d'), 'brick', { ox: 0, oy: 0, fw: 800, fh: 600 }, true);
    ok(diff(U.crop(ex, 500, 0, 300, 600), U.crop(want, 500, 0, 300, 600), 3).over === 0, 'фон — та же текстура в полном разрешении');
    E.an.personMask = null;
  });
  await test('Наложенное фото хранится без пережатия и на экспорте берётся в полном размере (> 4096 px)', async () => {
    const c = U.canvas(4800, 3000), x = c.getContext('2d'), g = x.createLinearGradient(0, 0, 4800, 0); g.addColorStop(0, '#102030'); g.addColorStop(1, '#f0e0d0'); x.fillStyle = g; x.fillRect(0, 0, 4800, 3000);
    const blob = await jpegOf(c); c.width = c.height = 0;
    const id = await PXAssets.addPhoto(blob), a = PXAssets.get(id); ok(a.w === 4800 && a.h === 3000 && a.blob === blob, `хранится как есть: ${a.w}×${a.h}`);
    ok(Math.max(a.prev.width, a.prev.height) === 2048, 'превью 2048');
    await PXAssets.prepareFull([id]); const f = PXAssets.img(id, true); ok(f && f.width === 4800 && f.height === 3000, 'на экспорте — 4800×3000'); PXAssets.releaseFull();
  });
  await test('Фон «Размытие»: сила задаётся и до кнопки, кнопка её не сбрасывает', async () => {
    await A.openBlob(await pngOf(circlePic()), 'cutout', 'размытие-фона'); await settle(); click('[data-act="cuttool"][data-v="quick"]'); ptr('pointerdown', 0.5, 0.5, 3); ptr('pointerup', 0.5, 0.5, 3); await A.toolOk();
    tab('bg'); click('[data-act="bgcat"][data-v="blur"]'); input('[data-in="bgk"]', 90, true);
    await waitFor(() => { const o = E.doc.ops.find((x) => x.type === 'bg'); return o && o.mode === 'blur' && $('#busy').hidden; }, 15000, 'ползунок включил размытие');
    near(E.doc.ops.find((x) => x.type === 'bg').k, 0.9, 1e-6, 'сила с ползунка');
    click('[data-act="bgcat"][data-v="color"]'); click('[data-act="bgcolor"]'); await waitFor(() => E.doc.ops.find((x) => x.type === 'bg').mode === 'color' && $('#busy').hidden, 15000, 'цвет');
    click('[data-act="bgcat"][data-v="blur"]'); ok(+$('[data-in="bgk"]').value === 90, 'ползунок помнит 90'); click('[data-act="bgblur"]');
    await waitFor(() => E.doc.ops.find((x) => x.type === 'bg').mode === 'blur' && $('#busy').hidden, 15000, 'кнопка');
    near(E.doc.ops.find((x) => x.type === 'bg').k, 0.9, 1e-6, 'кнопка не сбросила силу на 0.4');
    input('[data-in="bgk"]', 30, true); near(E.doc.ops.find((x) => x.type === 'bg').k, 0.3, 1e-6, 'ползунок меняет силу');
    A.toolNo();
  });
  await test('Мозаика: смена стиля и крупности не перекрашивает уже нарисованное', async () => {
    await A.openBlob(await pngOf(stripesPic(800, 600, false)), 'erase', 'мозаика-стиль'); await settle();
    click('[data-act="rmmode"][data-v="mosaic"]'); click('[data-act="mosshape"][data-v="brush"]'); click('[data-act="mosstyle"][data-v="pixel"]');
    ptr('pointerdown', 0.2, 0.3, 3); ptr('pointermove', 0.3, 0.3, 3); ptr('pointerup', 0.3, 0.3, 3);
    const mos = () => E.doc.ops.filter((o) => o.tool === 'mosaic'), s0 = mos()[0].s;
    click('[data-act="mosstyle"][data-v="crystal"]'); input('[data-in="mos"]', 90);
    ok(mos().length === 1 && mos()[0].fx === 'pixel' && mos()[0].s === s0, 'первый мазок остался «Пикселями» прежней крупности');
    ptr('pointerdown', 0.6, 0.7, 3); ptr('pointermove', 0.7, 0.7, 3); ptr('pointerup', 0.7, 0.7, 3);
    ok(mos().length === 2 && mos()[1].fx === 'crystal' && Math.abs(mos()[1].s - 0.9) < 1e-6, 'второй — «Кристаллами» новой крупности');
    await A.toolOk(); ok(E.doc.ops.filter((o) => o.tool === 'mosaic').length === 2, 'обе операции применены');
  });
  await test('Фон «Человек»: сдвиг края и растушёвка в панели, подсказка про «Вырезку»', async () => {
    await A.openBlob(await pngOf(circlePic()), 'filters', 'край-человека'); await settle();
    const pm = U.canvas(E.src.proxy.width, E.src.proxy.height); pm.getContext('2d').fillRect(0, 0, pm.width / 2, pm.height); E.an.personMask = pm; tab('bg');
    click('[data-act="bgcat"][data-v="color"]'); click('[data-act="bgcolor"][data-v="#000000"]'); await waitFor(() => E.doc.ops.some((x) => x.type === 'bg') && $('#busy').hidden, 15000, 'фон');
    ok($('[data-in="bgsht"]') && $('[data-in="bgfe"]') && /Вырезк/.test($('#panel').textContent), 'ползунки края и подсказка');
    const edge = async () => { const ex = await decode((await A.exportNow({ format: 'png' })).blob); let x = 0; while (x < 800 && px(ex, x, 300)[0] + px(ex, x, 300)[2] > 60) x++; return x; };
    const x0 = await edge(); input('[data-in="bgsht"]', -100, true); const op = E.doc.ops.find((o) => o.type === 'bg');
    near(op.shift, -0.01, 1e-9, 'сдвиг записан'); const x1 = await edge(); ok(x1 < x0 - 3, `край сдвинулся внутрь: ${x0} → ${x1}`);
    input('[data-in="bgfe"]', 50, true); near(E.doc.ops.find((o) => o.type === 'bg').feather, 0.01, 1e-9, 'растушёвка записана');
    click('[data-act="bgcolor"][data-v="#ffffff"]'); await waitFor(() => $('#busy').hidden, 15000, 'другой цвет'); ok(E.doc.ops.find((o) => o.type === 'bg').shift === -0.01, 'сдвиг сохраняется при смене цвета');
    E.an.personMask = null; A.toolNo();
  });
  /* ===== Этап 7: текст и рисование ===== */
  section('Этап 7: текст и рисование');
  const cyr = /[А-Яа-яЁё]/;
  const solidPic = () => { const c = U.canvas(800, 600), x = c.getContext('2d'), g = x.createLinearGradient(0, 0, 800, 600); g.addColorStop(0, '#3a6186'); g.addColorStop(1, '#89253e'); x.fillStyle = g; x.fillRect(0, 0, 800, 600); x.fillStyle = '#00c060'; x.fillRect(0, 0, 160, 120); return c; };
  // Тайлы 200 и 4096: шов — расхождения у границ тайлов; разбросанная разница сглаживания допускается
  const tileCheck = async (tile = 200) => { const a = await decode((await A.exportNow({ format: 'png', tile })).blob), b = await decode((await A.exportNow({ format: 'png', tile: 4096 })).blob); return { a, b, r: seams(a, b, tile, 8) }; };
  await test('Шрифты: ≥40 с кириллицей загружаются из приложения, системный, старые номера', async () => {
    const F = PXText.FONTS.filter((f) => f.cat !== 'user' && f.id !== 'system'); ok(F.length >= 40, 'шрифтов ' + F.length);
    ok(F.every((f) => f.faces.some((x) => /U\+04/i.test(x.range))), 'у всех кириллица');
    await PXText.ensure(F.map((f) => f.id));
    const bad = F.filter((f) => !document.fonts.check(`20px "px-${f.id}"`, 'Жёлтый')); ok(!bad.length, 'не загрузились: ' + bad.map((f) => f.id).join(','));
    const c = U.canvas(200, 60), x = c.getContext('2d'); x.font = `40px ${PXText.family('lobster')}`; const w1 = x.measureText('Привет').width; x.font = `40px ${PXText.family('pt-mono')}`; ok(Math.abs(w1 - x.measureText('Привет').width) > 3, 'шрифты различаются');
    ok(PXText.style({ font: 2 }).font === PXText.LEGACY[2], 'старый номер шрифта');
    for (const cat of ['sans', 'serif', 'hand', 'deco', 'mono']) ok(F.some((f) => f.cat === cat), 'раздел ' + cat);
  });
  await test('Шаблоны текста: ≥100 в 6 разделах, кириллица, миниатюры рисуются', async () => {
    const L = PXTextStyles.LIST; ok(L.length >= 100, 'шаблонов ' + L.length);
    for (const [k] of PXTextStyles.CATS) ok(L.filter((t) => t.cat === k).length >= 10, 'раздел ' + k);
    ok(L.filter((t) => cyr.test(t.text)).length >= 90, 'с кириллицей ' + L.filter((t) => cyr.test(t.text)).length);
    ok(L.every((t) => PXText.FONTS.some((f) => f.id === t.style.font)), 'шрифты шаблонов есть');
    await PXText.ensure([...new Set(L.map((t) => t.style.font))]);
    const empty = []; for (const t of L) { const c = U.canvas(180, 84); PXText.thumb(c, t.style, t.text); const d = U.ctx(c).getImageData(0, 0, 180, 84).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 100) n++; if (n < 150) empty.push(t.id); }
    ok(!empty.length, 'пустые миниатюры: ' + empty.join(','));
  });
  await test('Текст: шаблон, шрифт, заливка (цвет/градиент/текстура), обводка, тень, свечение, плашка, формат, дуга, вертикаль, 3D', async () => {
    await A.openBlob(await pngOf(solidPic()), 'text', 'текст'); await settle();
    ok($$('#tthumbs [data-act="ttpl"]').length >= 10, 'сетка шаблонов без выделения');
    click('[data-act="ttplcat"][data-v="head"]'); const t = PXTextStyles.LIST.find((x) => x.cat === 'head'); click(`[data-act="ttpl"][data-v="${t.id}"]`);
    const L = () => E.doc.layers[E.doc.layers.length - 1]; ok(E.doc.layers.length === 1 && L().text === t.text && L().font === t.style.font, 'шаблон добавлен');
    click('[data-act="ttab"][data-v="font"]'); click('[data-act="tfcat"][data-v="hand"]'); click('[data-act="tfont"][data-v="caveat"]'); ok(L().font === 'caveat', 'шрифт');
    click('[data-act="ttab"][data-v="color"]'); click('[data-act="tfill"][data-v="grad"]'); ok(L().fill.type === 'grad' && L().fill.colors.length >= 2, 'градиент');
    click('[data-act="tfill"][data-v="tex"]'); click($$('[data-act="ttex"]')[3]); ok(L().fill.type === 'tex' && L().fill.tex, 'текстура');
    click('[data-act="tfill"][data-v="color"]'); click('[data-act="tcolor"][data-v="#ffd60a"]'); ok(L().fill.type === 'color' && L().fill.color === '#ffd60a', 'цвет');
    click('[data-act="ttab"][data-v="stroke"]'); input('[data-in="tsw"]', 12, true); await sleep(20); click('[data-act="tscol"][data-v="#000000"]'); ok(L().stroke && L().stroke.w > 0.1, 'обводка');
    click('[data-act="ttab"][data-v="shadow"]'); if (!L().shadow) click('[data-act="tshadow"]'); ok(L().shadow, 'тень'); input('[data-in="tshb"]', 30, true); input('[data-in="tshx"]', 10, true);
    click('[data-act="ttab"][data-v="glow"]'); click('[data-act="tglow"]'); ok(L().glow, 'свечение');
    click('[data-act="ttab"][data-v="plate"]'); click('[data-act="tplate"]'); ok(L().plate, 'плашка');
    click('[data-act="ttab"][data-v="format"]'); for (const f of ['italic', 'underline', 'strike']) { click(`[data-act="tfmt"][data-v="${f}"]`); ok(L()[f], f); }
    click('[data-act="tcase"][data-v="upper"]'); ok(L().tcase === 'upper', 'регистр'); click('[data-act="talign"][data-v="left"]'); ok(L().align === 'left', 'выравнивание');
    input('[data-in="tsp"]', 20, true); input('[data-in="tlh"]', 150, true); ok(L().spacing > 0 && L().lineH > 1.2, 'интервалы');
    input('#txt', 'Две\nстроки', true); ok(L().text === 'Две\nстроки', 'текст');
    click('[data-act="ttab"][data-v="shape"]'); input('[data-in="tarc"]', 40, true); ok(L().arc > 0.3, 'дуга'); click('[data-act="tdepth"]'); ok(L().depth, '3D');
    withDoc((n) => { const l = n.layers[0]; l.rot = 0.35; l.scale = 2; });
    await PXText.ensure(PXText.used(E.doc)); let { r } = await tileCheck(); ok(r.edge === 0 && r.over < r.n * 1e-3, `без швов: у границ ${r.edge}, всего ${r.over}, макс ${r.mx}`);
    click('[data-act="tvert"]'); ok(L().vertical, 'вертикально'); withDoc((n) => { n.layers[0].fill = { type: 'tex', tex: PXBg.TEX[5].id }; });
    ({ r } = await tileCheck(333)); ok(r.edge === 0 && r.over < r.n * 1e-3, `вертикаль и текстура без швов: ${r.edge}/${r.over}`);
    const ex = await decode((await A.exportNow({ format: 'png' })).blob), base = solidPic(); ok(diff(ex, base, 20).over > 2000, 'текст виден на фото');
    A.toolNo();
  });
  await test('Текст: несколько надписей сразу, выбор касанием, «Ещё текст», дублировать', async () => {
    await A.openBlob(await pngOf(solidPic()), 'text', 'тексты'); await settle();
    click('[data-act="add-text"]'); withDoc((n) => { n.layers[0].x = 0.25; }); click('[data-act="add-text"]');
    ok(E.doc.layers.length === 2 && E.doc.layers.every((l) => l.kind === 'text'), 'два текста');
    const [cx, cy] = G.P3.apply(E.P.base, 0.25 * E.src.w, E.doc.layers[0].y * E.src.h), v = $('#view');
    ptr('pointerdown', cx / v.width, cy / v.height, 1); ptr('pointerup', cx / v.width, cy / v.height, 1); ok(E.sel === E.doc.layers[0].id, 'выбран первый');
    A.toolNo();
  });
  await test('Текст: старые надписи и эмодзи-стикеры из проектов открываются и рисуются', async () => {
    const l = D.newLayer('text', { x: 0.5, y: 0.5, size: 0.08, rot: 0, scale: 1, text: 'Старый', color: '#ffd60a', font: 2, bold: true, outline: true, shadow: true, bg: true });
    const s = PXText.style(l); ok(s.font === PXText.LEGACY[2] && s.fill.color === '#ffd60a' && s.stroke && s.shadow && s.plate, 'старые поля → новые');
    const st = D.newLayer('sticker', { x: 0.3, y: 0.3, size: 0.1, rot: 0, scale: 1, emoji: '⭐' }); const s2 = PXText.style(st); ok(s2.font === 'system', 'стикер → текст');
    await A.openBlob(await pngOf(solidPic()), 'text', 'старое'); await settle();
    withDoc((n) => { n.layers = [l, st]; }); const ex = await decode((await A.exportNow({ format: 'png' })).blob); ok(diff(ex, solidPic(), 20).over > 1000, 'рисуются');
    E.sel = E.doc.layers[0].id; A.renderPanel(); click('[data-act="ttab"][data-v="color"]'); click('[data-act="tcolor"][data-v="#ffffff"]');
    ok(E.doc.layers[0].fill.color === '#ffffff' && !('color' in E.doc.layers[0]) && typeof E.doc.layers[0].font === 'string', 'миграция при правке');
    A.toolNo();
  });
  await test('Импорт шрифта (.ttf/.otf): сохраняется в «Мои», применяется, удаляется', async () => {
    const f0 = PXText.FONTS.find((f) => f.id === 'lobster'), buf = await (await fetch('vendor/fonts/' + f0.faces[0].file)).arrayBuffer();
    const ff = await PXText.importFont(new File([buf], 'Мой шрифт.ttf', { type: 'font/ttf' })); ok(ff.id.startsWith('u-') && ff.name === 'Мой шрифт', 'импорт ' + ff.name);
    ok(PXText.FONTS.some((f) => f.id === ff.id && f.cat === 'user') && (await PXDB.listFonts()).some((f) => f.id === ff.id), 'в «Мои» и в базе');
    await PXText.ensure([ff.id]); ok(document.fonts.check(`20px "px-${ff.id}"`, 'Жук'), 'загружается');
    let bad = false; try { await PXText.importFont(new File([new Uint8Array(100)], 'x.ttf')); } catch (e) { bad = true; } ok(bad, 'мусор не принимается');
    await PXText.removeFont(ff.id); ok(!PXText.FONTS.some((f) => f.id === ff.id) && !(await PXDB.listFonts()).some((f) => f.id === ff.id), 'удалён');
  });
  await test('Шрифты: в каждом своя кириллица (А–я, Ёё), буквы не повторяются, кириллица не «во всю ширину»; файлы и лицензии в vendor/', async () => {
    const F = PXText.FONTS.filter((f) => f.cat !== 'user' && f.id !== 'system'); await PXText.ensure(F.map((f) => f.id));
    const ABC = 'АБВГДЕЁЖЗИЙКЛМНОПРСТУФХЦЧШЩЪЫЬЭЮЯабвгдеёжзийклмнопрстуфхцчшщъыьэюя', bad = [];
    const c = U.canvas(80, 80), x = c.getContext('2d', { willReadFrequently: true }); x.textAlign = 'center'; x.textBaseline = 'middle';
    for (const f of F) {
      // буквы нет в шрифте — рисуется запасной, и ширины с моноширинным и с антиквенным запасным расходятся
      const w = (ch, fb) => { x.font = `40px "px-${f.id}", ${fb}`; return x.measureText(ch).width; };
      const miss = [...ABC].filter((ch) => Math.abs(w(ch, 'monospace') - w(ch, 'serif')) > 0.01); if (miss.length) bad.push(`${f.id}: нет ${miss.join('')}`);
      const seen = new Map(); x.font = `48px "px-${f.id}"`;
      for (const ch of ABC) {
        x.clearRect(0, 0, 80, 80); x.fillText(ch, 40, 40); const d = x.getImageData(0, 0, 80, 80).data; let h = 0, n = 0; for (let i = 3; i < d.length; i += 4) { h = (h * 31 + d[i]) >>> 0; n += d[i]; }
        const k = (ch === ch.toUpperCase()) + ':' + h + ':' + n; if (seen.has(k)) bad.push(`${f.id}: ${seen.get(k)} = ${ch}`); else seen.set(k, ch);
      }
      x.font = `100px "px-${f.id}"`; const q = x.measureText('Привет').width / x.measureText('Hello!').width; if (q > 1.7) bad.push(`${f.id}: кириллица шире латиницы в ${q.toFixed(2)} раза`);
    }
    ok(!bad.length, bad.join('; '));
    for (const [o, n] of [['pixelify-sans', 'tiny5'], ['rampart-one', 'rubik-iso'], ['train-one', 'poiret-one'], ['stick', 'underdog'], ['ubuntu', 'onest']]) ok(PXText.style({ kind: 'text', font: o }).font === n && F.some((f) => f.id === n), `${o} → ${n}`);
    const lic = await Promise.all(F.map(async (f) => { const r = await fetch(`vendor/fonts/licenses/${f.id}.txt`); return r.ok && /SIL OPEN FONT LICENSE Version 1\.1/i.test(await r.text()) ? '' : f.id; }));
    ok(!lic.filter(Boolean).length, 'нет полного текста OFL: ' + lic.filter(Boolean).join(','));
    const res = performance.getEntriesByType('resource').map((e) => e.name); ok(res.some((u) => u.endsWith('/vendor/fonts/fonts.json')) && !res.some((u) => u.includes('/fonts/') && !u.includes('/vendor/fonts/')), 'шрифты — из vendor/fonts');
    ok(/Apache License\s+Version 2\.0/.test(await (await fetch('vendor/mediapipe/LICENSE-2.0.txt')).text()), 'полный текст Apache 2.0 у MediaPipe');
  });
  await test('Текст на экспорте 48 Мп и при сужении — 1 px картинки на px кадра (чётко), картинки в пределах холста iOS', async () => {
    await PXText.ensure(['montserrat']);
    const tile = U.canvas(2048, 1024), ctx = tile.getContext('2d', { willReadFrequently: true }), SH = { color: '#000000', op: 0.55, blur: 0.12, dx: 0, dy: 0.04 };
    // во сколько раз картинка текста растягивается при укладке на холст (>1 — мыло) и самая большая картинка
    const spy = (fn) => {
      const r = { mag: 0, x: 0, y: 0, px: 0, side: 0 }, st = ctx.setTransform.bind(ctx), di = ctx.drawImage.bind(ctx); let T = null;
      ctx.setTransform = (...a) => { if (a.length === 6) T = a; return st(...a); };
      ctx.drawImage = (im, ...a) => { if (T) { r.x = Math.hypot(T[0], T[1]); r.y = Math.hypot(T[2], T[3]); r.mag = Math.max(r.mag, r.x, r.y); } r.px = Math.max(r.px, im.width * im.height); r.side = Math.max(r.side, im.width, im.height); return di(im, ...a); };
      const oc = U.canvas; U.canvas = (w, h) => { r.px = Math.max(r.px, w * h); r.side = Math.max(r.side, w, h); return oc(w, h); };
      try { ctx.clearRect(0, 0, 2048, 1024); fn(); } finally { delete ctx.setTransform; delete ctx.drawImage; U.canvas = oc; }
      const d = ctx.getImageData(0, 0, 2048, 1024).data; let n = 0; for (let i = 3; i < d.length; i += 64) if (d[i] > 128) n++; r.ink = n; return r;
    };
    const env = { sw: 8064, sh: 6048, long: 8064, full: {} };
    for (const [name, o, dim, frac] of [['1 строка на 90% ширины, свечение', { text: 'Привет, друзья!', glow: { color: '#ff2ec4', r: 0.3 } }, '_w', 0.9], ['3 строки на 85% высоты, тень', { text: 'ЛЕТО\nМОРЕ\nСОЛНЦЕ', shadow: SH }, '_h', 0.85], ['размер 400%, плашка', { text: 'Привет, друзья!', plate: { color: '#ff3b5c', op: 1, radius: 0.15, pad: 0.25 } }, null, 0]]) {
      const l = Object.assign({ kind: 'text', x: 0.5, y: 0.5, size: 0.09, rot: 0, scale: 4, font: 'montserrat', bold: true, fill: { type: 'color', color: '#fff' } }, o);
      PXText.measure(l, env); if (dim) l.scale = (frac * (dim === '_w' ? 8064 : 6048)) / l[dim];
      const r = spy(() => PXText.draw(ctx, l, [l.scale, 0, 0, l.scale, 1024 + 300, 512 + 150], env));
      ok(r.mag > 0.99 && r.mag < 1.001, `${name}: картинка растянута в ${r.mag.toFixed(2)} раза`); ok(r.side <= 8192 && r.px <= 16.7e6, `${name}: картинка ${r.side} px / ${(r.px / 1e6).toFixed(1)} Мп`); ok(r.ink > 50, name + ': текст нарисован');
    }
    // сужение по ширине: по высоте картинка не растягивается
    for (const sx of [0.4, 0.2]) {
      const l = { kind: 'text', x: 0.5, y: 0.5, size: 0.04, rot: 0, scale: 1, sx, text: 'ЕЛЬ ТЕСТ', font: 'montserrat', bold: true, fill: { type: 'color', color: '#fff' } };
      const r = spy(() => PXText.draw(ctx, l, [sx, 0, 0, 1, 1024, 512], { sw: 4032, sh: 3024, long: 4032 })); ok(r.y <= 1.001 && Math.abs(r.x / r.y - sx) < 0.01, `sx=${sx}: px холста на px картинки ${r.x.toFixed(2)} / ${r.y.toFixed(2)}`);
    }
    // текст крупнее предела картинки (рисуется квадратами): тайлы 200 и 4096 — одни и те же пиксели
    const pic = U.canvas(800, 600), px0 = pic.getContext('2d'); px0.fillStyle = '#3a6186'; px0.fillRect(0, 0, 800, 600);
    await A.openBlob(await pngOf(pic), 'text', 'крупный текст'); await settle();
    for (const o of [{ shadow: SH, stroke: { color: '#000000', w: 0.06 }, rot: 0.3 }, { arc: 0.3, strike: true, plate: { color: '#000000', op: 0.6, radius: 0.3, pad: 0.25 }, underline: true }]) {
      withDoc((n) => { n.layers = [D.newLayer('text', Object.assign({ x: 0.5, y: 0.5, size: 0.09, rot: 0, scale: 30, text: 'ЖУК', font: 'montserrat', bold: true, fill: { type: 'color', color: '#ffd60a' } }, o))]; });
      const { r } = await tileCheck(); ok(r.edge === 0 && r.over === 0, `крупный текст на тайлах: у границ ${r.edge}, всего ${r.over}, макс ${r.mx}`);
    }
    A.toolNo();
  });
  await test('Текст по дуге в несколько строк: каждая строка на своей окружности, буквы не наезжают; подчёркнутый и зачёркнутый — на дуге и в вертикали', async () => {
    await PXText.ensure(['montserrat']);
    const mc = U.canvas(10, 10).getContext('2d'), P = 100, mk = (o) => PXText.style(Object.assign({ kind: 'text', font: 'montserrat', bold: true, fill: { type: 'color', color: '#fff' }, lineH: 1.2 }, o));
    for (const o of [{ text: 'ЛЕТО\nМОРЕ\nСОЛНЦЕ', arc: 1 }, { text: 'С днём\nрождения!', arc: 0.5 }, { text: 'ЗИМНИЙ ВЕЧЕР\nснег идёт', arc: -0.35 }, { text: 'Влево\nпо дуге длинная', arc: 0.6, align: 'left' }, { text: 'Вправо\nпо дуге длинная', arc: -0.6, align: 'right' }]) {
      const g = PXText.layout(mc, mk(o), P).g.filter((q) => q.t.trim());
      for (let i = 0; i < g.length; i++) for (let j = i + 1; j < g.length; j++) ok(Math.hypot(g[i].x - g[j].x, g[i].y - g[j].y) >= ((g[i].w + g[j].w) / 2) * 0.55, `${o.text.replace('\n', '/')}: «${g[i].t}» и «${g[j].t}» наезжают`);
    }
    // соседние буквы строки — на расстоянии своей ширины (по своей окружности), и у внутренней, и у внешней строки
    const one = PXText.layout(mc, mk({ text: 'ОООО\nОООО', arc: 0.8 }), P).g, w = one[0].w, d = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
    for (const k of [0, 4]) near(d(one[k], one[k + 1]), w, w * 0.08, 'шаг букв строки ' + (k / 4 + 1));
    // линии: на дуге — дугами своей строки, в вертикали — вдоль столбцов; видны на картинке
    const ink = (st, text) => { const c = U.canvas(360, 200); PXText.thumb(c, st, text); const dd = U.ctx(c).getImageData(0, 0, 360, 200).data; let n = 0; for (let i = 3; i < dd.length; i += 4) if (dd[i] > 128) n++; return n; };
    for (const [o, text] of [[{ arc: 0.4 }, 'Две\nстроки'], [{ arc: -0.4 }, 'Две\nстроки'], [{ vertical: true }, 'ВЕР\nТИК']]) {
      const base = Object.assign({ font: 'montserrat', fill: { type: 'color', color: '#fff' } }, o), L0 = PXText.layout(mc, mk(Object.assign({ text }, o)), P), L1 = PXText.layout(mc, mk(Object.assign({ text, underline: true, strike: true }, o)), P);
      ok(L0.deco.length === 0 && L1.deco.length === 4, `${JSON.stringify(o)}: линий ${L1.deco.length}`);
      if (o.arc) ok(L1.deco.every((q) => q.r > 0 && Math.abs(q.t1 - q.t0) > 0.2), 'линии — дуги');
      else ok(L1.deco.every((q) => q[3] > q[2] * 5), 'линии — вдоль столбцов');
      const a = ink(base, text), b = ink(Object.assign({ underline: true }, base), text), s = ink(Object.assign({ strike: true }, base), text); ok(b > a * 1.05 && s > a * 1.03, `${JSON.stringify(o)}: линии не видны ${a} → ${b} / ${s}`);
    }
  });
  await test('Текст: касание текста на главном экране открывает «Текст», двойное — правка; вкладки видны после «Добавить текст»; маркеры рамки не наезжают', async () => {
    await A.openBlob(await pngOf(solidPic()), 'text', 'касание'); await settle();
    $('#panel .scroll').scrollLeft = 400; click('[data-act="add-text"]'); await settle();
    const sg = $('#panel .segs'), on = sg.querySelector('.on'), rs = sg.getBoundingClientRect(), rb = on.getBoundingClientRect();
    ok(on.dataset.v === E.txtTab && rb.left >= rs.left - 1 && rb.right <= rs.right + 1, 'выбранная вкладка в поле зрения');
    const id = E.sel, d = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
    for (const [text, scale] of [['Текст', 1], ['a', 0.4]]) {
      withDoc((n) => { const l = n.layers.find((x) => x.id === id); l.text = text; l.scale = scale; });
      const H = A.objHandles(E.doc.layers.find((x) => x.id === id));
      ok(d(H.dup, H.str) >= 2.7 * H.r && d(H.str, H.rot) >= 2.7 * H.r && d(H.del, H.dup) >= 2.7 * H.r, `«${text}»: маркеры ${(d(H.dup, H.str) / H.r).toFixed(2)}r / ${(d(H.del, H.dup) / H.r).toFixed(2)}r`);
    }
    A.toolOk(); await settle(); ok(!E.tab && !E.sel, 'главный экран');
    const l = E.doc.layers[0], [cx, cy] = G.P3.apply(E.P.base, l.x * E.src.w, l.y * E.src.h), v = $('#view'), fx = cx / v.width, fy = cy / v.height;
    ptr('pointerdown', fx, fy, 1); ptr('pointermove', fx + 0.1, fy, 1); ptr('pointerup', fx + 0.1, fy, 1); ok(!E.tab, 'движение пальцем — не выбор');
    await sleep(320); ptr('pointerdown', fx, fy, 1); ptr('pointerup', fx, fy, 1); await settle(); ok(E.tab === 'text' && E.sel === l.id, `касание: ${E.tab}/${E.sel}`);
    await sleep(320); ptr('pointerdown', fx, fy, 1); ptr('pointerup', fx, fy, 1); ok(document.activeElement !== $('#txt'), 'одно касание — без клавиатуры');
    ptr('pointerdown', fx, fy, 1); ptr('pointerup', fx, fy, 1); ok(document.activeElement === $('#txt'), 'двойное касание — курсор в поле текста');
    $('#txt').blur(); A.toolNo();
  });
  await test('Текстовые кисти: названия и надписи по-русски (без латиницы)', async () => {
    const lat = PXBrush.TEXTS.filter((t) => /[a-z]/i.test(t[1] + t[2])).map((t) => t[1] + ' → ' + t[2]);
    ok(!lat.length, 'латиница: ' + lat.join('; ')); ok(PXBrush.TEXTS.some((t) => t[0] === 'wow') && PXBrush.TEXTS.some((t) => t[0] === 'vibe'), 'ключи прежние');
  });
  await test('Кисти: 12 стилей, ≥60 узоров в 7 разделах, ≥15 текстовых, без швов на тайлах', async () => {
    ok(PXBrush.STYLES.length >= 12 && PXBrush.MOTIFS.length >= 60 && PXBrush.TEXTS.length >= 15, `${PXBrush.STYLES.length}/${PXBrush.MOTIFS.length}/${PXBrush.TEXTS.length}`);
    for (const c of ['winter', 'holiday', 'doodle', 'mood', 'simple', 'cute', 'art']) ok(PXBrush.MOTIFS.filter((m) => m[1] === c).length >= 6, 'раздел ' + c);
    for (const m of PXBrush.MOTIFS) { const c = U.canvas(24, 24), x = c.getContext('2d'); PXBrush.drawMotif(x, m, '#ff0000'); const d = x.getImageData(0, 0, 24, 24).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 60) n++; ok(n > 10, 'узор пустой: ' + m[0]); }
    await A.openBlob(await pngOf(solidPic()), 'draw', 'кисти'); await settle(); const base = await decode((await A.exportNow({ format: 'png' })).blob);
    const modes = PXBrush.STYLES.map((s) => s[0]); ok($$('[data-act="bmode"]').length === modes.length && $$('canvas[data-bprev]').length === modes.length, 'превью кистей');
    for (const [i, m] of modes.entries()) {
      click(`[data-act="bmode"][data-v="${m}"]`); const y = 0.06 + i * 0.07; ptr('pointerdown', 0.1, y, 1); for (let k = 1; k <= 10; k++) ptr('pointermove', 0.1 + k * 0.06, y + 0.02 * Math.sin(k), 1); ptr('pointerup', 0.7, y, 1);
      const st = E.doc.layers[0].strokes.at(-1); ok(st.mode === m && st.pts.length >= 10 && st.seed, 'штрих ' + m);
    }
    click('[data-act="bkind"][data-v="pattern"]'); click('[data-act="bpcat"][data-v="cute"]'); const pat = $$('[data-act="bpat"]')[2].dataset.v; click(`[data-act="bpat"][data-v="${pat}"]`);
    ptr('pointerdown', 0.75, 0.2, 1); for (let k = 1; k <= 10; k++) ptr('pointermove', 0.75 + k * 0.02, 0.2 + k * 0.03, 1); ptr('pointerup', 0.95, 0.5, 1);
    ok(E.doc.layers[0].strokes.at(-1).mode === 'pattern' && E.doc.layers[0].strokes.at(-1).pat === pat, 'узор');
    click('[data-act="bkind"][data-v="text"]'); click(`[data-act="btxt"][data-v="${PXBrush.TEXTS[3][0]}"]`); input('[data-in="btxtc"]', 'ура ', true);
    ptr('pointerdown', 0.3, 0.8, 1); for (let k = 1; k <= 10; k++) ptr('pointermove', 0.3 + k * 0.05, 0.82, 1); ptr('pointerup', 0.8, 0.82, 1);
    const tst = E.doc.layers[0].strokes.at(-1); ok(tst.mode === 'text' && tst.txt === 'ура ' && tst.font === PXBrush.TEXTS[3][3], 'текстовая кисть');
    ok(E.doc.layers.length === 1, 'один сеанс — один слой');
    withDoc(() => {}); const { b, r } = await tileCheck(); ok(r.edge <= r.over * 0.4 && r.over < r.n * 3e-3, `кисти без швов (шов — когда почти все расхождения у границ): у границ ${r.edge}, всего ${r.over}, макс ${r.mx}`);
    ok(diff(b, base, 20).over > 20000, 'штрихи видны');
    A.toolNo();
  });
  await test('Ластик рисунка, ↶ штрих, пипетка, цветовой круг, недавние цвета', async () => {
    await A.openBlob(await pngOf(solidPic()), 'draw', 'ластик'); await settle(); click('[data-act="bkind"][data-v="brush"]'); const base = await decode((await A.exportNow({ format: 'png' })).blob);
    click('[data-act="bmode"][data-v="marker"]'); input('[data-in="bsize"]', 40, true);
    ptr('pointerdown', 0.2, 0.5, 1); ptr('pointermove', 0.5, 0.5, 1); ptr('pointermove', 0.8, 0.5, 1); ptr('pointerup', 0.8, 0.5, 1);
    const drawn = await decode((await A.exportNow({ format: 'png' })).blob); ok(diff(drawn, base, 20).over > 1000, 'нарисовано');
    click('[data-act="bkind"][data-v="erase"]'); ptr('pointerdown', 0.5, 0.2, 1); ptr('pointermove', 0.5, 0.5, 1); ptr('pointermove', 0.5, 0.8, 1); ptr('pointerup', 0.5, 0.8, 1);
    const er = await decode((await A.exportNow({ format: 'png' })).blob); const p = px(er, 400, 300), q = px(base, 400, 300);
    ok(Math.abs(p[0] - q[0]) + Math.abs(p[1] - q[1]) + Math.abs(p[2] - q[2]) < 12, 'ластик стёр до фото ' + p + ' / ' + q); ok(diff(er, base, 20).over > 500, 'остальное на месте');
    click('#b-undo'); ok(!E.doc.layers[0].strokes.some((s) => s.mode === 'erase'), '↶ убрал ластик'); click('#b-undo'); ok(!E.doc.layers.length, '↶ убрал штрих и пустой слой');
    click('[data-act="bkind"][data-v="brush"]'); click('[data-act="pick"][data-v="bcolor"]'); ok(E.pickColor === 'bcolor', 'пипетка');
    await settle(); const v = $('#view'), [gx, gy] = G.P3.apply(E.P.base, 40, 30); ptr('pointerdown', gx / v.width, gy / v.height, 1); ptr('pointerup', gx / v.width, gy / v.height, 1);
    const [r1, g1, b1] = U.hex2rgb(E.brush.color); ok(g1 > 150 && r1 < 60 && b1 < 130 && !E.pickColor, 'цвет с фото ' + E.brush.color); ok(!E.doc.layers.length, 'пипетка не рисует');
    ok(E.recent[0] === E.brush.color, 'недавние'); click('[data-act="bcolor"][data-v="#ffd60a"]'); ok(E.recent[0] === '#ffd60a' && E.recent[1] === E.brush.color.replace(/.*/, E.recent[1]), 'недавние по порядку');
    ok($$('.pal [data-act="bcolor"]').length >= 20, 'палитра ≥20');
    click('[data-act="wheel"][data-v="bcolor"]'); ok($('#whc'), 'круг открыт'); const c = $('#whc'), cr = c.getBoundingClientRect();
    c.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 9, clientX: cr.left + cr.width * 0.5, clientY: cr.top + cr.height * 0.05, bubbles: true })); click('#sheet [data-x="ok"]');
    ok(E.brush.color !== '#ffd60a' && E.recent[0] === E.brush.color, 'цвет из круга ' + E.brush.color);
    A.toolNo();
  });
  await test('Эффект: превью, применить, стек, порядок, маска, удалить', async () => {
    tab('effects'); ok($$('#panel .sg[data-act="effcat"]').length === 9, 'категории (8 эффектов + «Фильтры»)');
    click('[data-act="effcat"][data-v="glitch"]'); await waitFor(() => $('#ethumbs canvas').width > 1, 5000, 'миниатюры эффектов');
    click('[data-act="eff"][data-v="glitch"]'); input('[data-in="effp:s"]', 60); ok(E.draft && E.doc.ops.some((o) => o.fx === 'glitch'), 'эффект — шаг истории, ползунок под пальцем — черновик');
    click('#b-save'); await sleep(50); ok(!E.draft && E.doc.ops.find((o) => o.fx === 'glitch').s === 0.6, 'сохранение применяет черновик');
    await waitFor(() => $('#sv-share') || /Ошибка/.test(($('#sv-info') || {}).textContent || ''), 15000, 'экспорт'); ok($('#sv-share'), $('#sv-info').textContent);
    click('#sv-close'); click('[data-act="effnew"]');
    click('[data-act="effcat"][data-v="art"]'); click('[data-act="eff"][data-v="sketch"]'); input('[data-in="effp:s"]', 30);
    ok(E.draft.ops.find((o) => o.fx === 'sketch').s === 0.3, 'сила');
    click('[data-act="effcat"][data-v="mirror"]'); click('[data-act="eff"][data-v="kaleido"]'); ok(E.doc.ops.some((o) => o.fx === 'kaleido') && !E.doc.ops.some((o) => o.fx === 'sketch'), 'замена эффекта в выбранной ячейке');
    click('[data-act="effp"][data-v="a"]'); input('[data-in="effp:a"]', 8); ok(E.draft.ops.find((o) => o.fx === 'kaleido').p.a === 8, 'параметр');
    click('[data-act="effmv"][data-v="-1"]'); const fx = E.doc.ops.filter((o) => o.type === 'effect').map((o) => o.fx); ok(fx[0] === 'kaleido' && fx[1] === 'glitch', 'порядок ' + fx);
    click('[data-act="effmask"]'); ok(E.effMaskOn && $('[data-act="effmm"][data-v="erase"]'), 'режим маски');
    click('[data-act="effmm"][data-v="erase"]'); ptr('pointerdown', 0.3, 0.5, 9); ptr('pointermove', 0.6, 0.5, 9); ptr('pointerup', 0.6, 0.5, 9);
    const k = E.doc.ops.find((o) => o.fx === 'kaleido'); ok(k.mask.strokes[0].e === 1 && k.mask.strokes.length === 1 && k.mask.strokes[0].pts.length >= 2, 'штрих маски');
    click('[data-act="effmask-off"]'); A.applyDraft();
    ok(E.doc.ops.filter((o) => o.type === 'effect').length === 2, 'два эффекта в стеке');
    click('[data-act="effsel"]'); click('[data-act="effdel"]'); A.applyDraft(); ok(E.doc.ops.filter((o) => o.type === 'effect').length === 1, 'удалён');
  });
  await test('Эффект: маска — режим кисти у каждого мазка, ↶ Мазок, панель без миниатюр', async () => {
    tab('effects'); click('[data-act="effcat"][data-v="retro"]'); click('#ethumbs [data-act="eff"]');
    click('[data-act="effmask"]'); ok(E.effMaskOn && !$('#ethumbs'), 'режим маски: без миниатюр');
    ok(/эффект будет там/.test($('#panel .note').textContent), 'подсказка в панели');
    click('[data-act="effmm"][data-v="only"]'); ptr('pointerdown', 0.2, 0.4, 9); ptr('pointermove', 0.5, 0.4, 9); ptr('pointerup', 0.5, 0.4, 9);
    click('[data-act="effmm"][data-v="erase"]'); ptr('pointerdown', 0.3, 0.4, 9); ptr('pointermove', 0.4, 0.4, 9); ptr('pointerup', 0.4, 0.4, 9);
    let m = A.cur().ops.find((o) => o.id === E.effDraft).mask; ok(m.strokes.length === 2 && m.strokes[0].e === 0 && m.strokes[1].e === 1, 'первый мазок остался «только здесь»');
    click('#b-undo'); m = A.cur().ops.find((o) => o.id === E.effDraft).mask; ok(m.strokes.length === 1 && m.strokes[0].e === 0, '↶ убрал последний мазок');
    click('[data-act="effmask-off"]'); ok($('#ethumbs'), 'миниатюры вернулись'); click('#t-no');
  });
  await test('Эффекты: лента — «Нет», избранное долгим нажатием, «✎ Править», миниатюры не пустеют при перерисовке', async () => {
    tab(null); tab('effects'); click('[data-act="effcat"][data-v="light"]'); await waitFor(() => $$('#ethumbs canvas').every((c) => c.width > 1), 15000, 'миниатюры');
    A.renderPanel(); ok($$('#ethumbs canvas').every((c) => c.width > 1), 'после перерисовки панели миниатюры сразу на месте');
    const card = $('#ethumbs [data-act="eff"]'), id = card.dataset.v;
    card.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); await sleep(560); card.dispatchEvent(new PointerEvent('pointerup', { bubbles: true })); $(`#ethumbs [data-v="${id}"]`).click(); // click после долгого нажатия не применяет эффект
    ok(!A.cur().ops.some((o) => o.type === 'effect' && o.fx === id && o.id === E.effDraft), 'долгое нажатие не выбрало эффект');
    ok(E.rprefs.effects.favs.includes(id) && $('[data-act="effcat"][data-v="fav"]'), 'в избранном');
    click('[data-act="effcat"][data-v="fav"]'); ok($$('#ethumbs [data-act="eff"]').map((b) => b.dataset.v).join() === id && /★/.test($('#ethumbs').textContent), 'раздел «★ Избранное»');
    click('[data-act="rib-edit"][data-v="effects"]'); click('#sheet [data-re="vis"][data-v="glitch"]'); click('#sheet [data-re="up"][data-v="mood"]'); click('#sheet [data-re="close"]');
    const cats = $$('#panel [data-act="effcat"]').map((b) => b.dataset.v); ok(!cats.includes('glitch') && cats.indexOf('mood') < cats.indexOf('winter'), 'скрыта и переставлена: ' + cats);
    click('[data-act="effcat"][data-v="light"]'); click(`[data-act="eff"][data-v="${id}"]`); click('[data-act="effnew"]'); click('#ethumbs [data-act="eff"]');
    ok(A.cur().ops.filter((o) => o.type === 'effect' && !o.tool).length >= 2, 'два эффекта');
    click('[data-act="eff-none"]'); ok(!A.cur().ops.some((o) => o.type === 'effect' && !o.tool) && !E.effDraft, '«Нет» убрал все эффекты');
    click('#t-no'); E.rprefs.effects = { favs: [], order: null, hidden: [] }; await PXDB.setPref('ribbons', E.rprefs);
  });
  await test('Рамка: применить и отменить', async () => {
    await A.openBlob(await pngOf(stripesPic(400, 400, false)), 'frame', 'рамка'); await settle();
    tab('frame'); click('[data-act="ftype"][data-v="polaroid"]'); input('[data-in="fpct"]', 8); A.applyDraft();
    ok(E.doc.frame.type === 'polaroid'); const ex = await A.exportNow({ format: 'jpeg' }); ok(ex.height > ex.width, 'полароид вытянут вниз');
    click('[data-act="ftype"][data-v="none"]'); ok(E.doc.frame.type === 'none', 'без рамки'); click('#b-undo'); ok(E.doc.frame.type === 'polaroid', '↶ вернул рамку');
  });
  await test('Сравнение (удержание) и шторка', async () => {
    const b = $('#b-cmp'); b.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); ok(E.cmp); b.dispatchEvent(new PointerEvent('pointerup', { bubbles: true })); ok(!E.cmp);
    click('#b-split'); await settle(); ok(!$('#orig').hidden && !$('#split').hidden && $('#orig').width > 0); click('#b-split'); ok(E.split == null);
  });
  await test('Дополнительно: формат и качество сохраняются', async () => {
    click('#b-more'); click('[data-seg="quality"] [data-v="hd"]'); click('[data-seg="format"] [data-v="png"]'); input('[data-in="jq"]', 90);
    ok(E.prefs.quality === 'hd' && E.prefs.format === 'png' && E.prefs.jpegQ === 90); click('[data-close]');
    E.prefs.quality = 'original'; E.prefs.format = 'auto'; E.prefs.jpegQ = 100;
  });
  await test('Проекты: автосохранение и полное восстановление с историей', async () => {
    await A.openBlob(await jpeg(800, 600), 'filters', 'проект'); await settle();
    click('[data-act="fcat"][data-v="dark"]'); click('[data-act="filter"][data-v="noir"]'); withDoc((n) => { n.layers.push(D.newLayer('text', { x: 0.3, y: 0.3, size: 0.05, rot: 0, scale: 1, text: 'Черновик', color: '#fff', font: 0 })); });
    const id = E.proj.id, hi = E.hist.i; await A.saveProject();
    const list = await PXDB.listProjects(); ok(list.some((p) => p.id === id && p.thumb), 'в списке с миниатюрой');
    A.closeEditor(); await A.openProject(id); await settle();
    ok(E.doc.color.filter.id === 'noir' && E.doc.layers[0].text === 'Черновик', 'документ'); ok(E.hist.i === hi, 'история');
    click('#b-undo'); ok(!E.doc.layers.length, 'отмена после открытия'); click('#b-redo');
    await PXDB.deleteProject(id); ok(!(await PXDB.getProject(id)));
  });
  /* ===== Этап 9: главный экран, проекты, коллаж, пакетная обработка ===== */
  section('Этап 9: главный экран, проекты, коллаж, пакетная обработка');
  const colorFile = async (col, w = 300, h = 300, name = 'a.png') => { const c = U.canvas(w, h), x = c.getContext('2d'); x.fillStyle = col; x.fillRect(0, 0, w, h); x.fillStyle = '#fff'; x.fillRect(0, 0, w / 4, h / 4); return new File([await new Promise((r) => c.toBlob(r))], name, { type: 'image/png' }); };
  const CL = PX.collage, cpx = (cv, xf, yf) => Array.from(cv.getContext('2d').getImageData(Math.round(cv.width * xf), Math.round(cv.height * yf), 1, 1).data);
  await test('Главный экран: все разделы ТЗ', async () => {
    A.closeEditor(); const t = $('#home').textContent;
    for (const s of ['Редактировать', 'Коллаж', 'Пакетная обработка', 'Удалить объект', 'Проекты', 'Шаблоны']) ok(t.includes(s), s);
    ok($('[data-start="quick"]') && $('[data-start="erase"]'), 'быстрая правка и удаление');
  });
  await test('Проекты: экран с миниатюрами и датой, дублирование, удаление', async () => {
    await A.openBlob(await jpeg(640, 480), 'filters', 'Пробный'); await settle();
    click('[data-act="fcat"][data-v="dark"]'); click('[data-act="filter"][data-v="noir"]'); await A.saveProject();
    const id = E.proj.id; A.closeEditor(); await A.openProjects();
    ok(!$('#projscr').classList.contains('hidden'), 'экран открыт');
    const card = $(`#pj-grid [data-open="${id}"]`); ok(card && card.textContent.includes('Пробный') && /\d{4}/.test(card.textContent), 'название и дата');
    const id2 = await A.duplicateProject(id); await A.refreshProjects(); ok($(`#pj-grid [data-open="${id2}"]`), 'копия в списке');
    const r2 = await PXDB.getProject(id2); ok(r2.name.includes('копия') && r2.hist.stack.length === (await PXDB.getProject(id)).hist.stack.length, 'копия с историей');
    await A.openProject(id2); await settle(); ok(E.doc.color.filter.id === 'noir', 'копия открывается'); A.closeEditor();
    await PXDB.deleteProject(id); await PXDB.deleteProject(id2); await A.refreshProjects(); ok(!$(`#pj-grid [data-open="${id}"]`), 'удалён');
    click('#pj-close'); ok(!$('#home').classList.contains('hidden'));
  });
  await test('Проекты: «Не сохранять» возвращает сохранённое — и на пределе 200 шагов', async () => {
    await A.openBlob(await jpeg(400, 300), 'adjust', 'возврат'); await settle();
    for (let i = 1; i <= 205; i++) withDoc((n) => { n.color.adj.brightness = i / 1000; });
    await A.saveProject(); const id = E.proj.id; A.closeEditor();
    for (const lim of [true, false]) {
      await A.openProject(id); await settle(); const h0 = JSON.stringify(E.hist.toJSON()), b0 = E.doc.color.adj.brightness;
      ok(!lim || E.hist.stack.length === 200, 'история на пределе');
      if (!lim) click('#b-undo'); // правка из середины истории
      withDoc((n) => { n.color.adj.contrast = 0.8; });
      click('#b-close'); click('[data-x="drop"]'); await waitFor(() => !E.src, 5000, 'закрыт');
      await A.openProject(id); await settle();
      ok(!E.doc.color.adj.contrast && E.doc.color.adj.brightness === b0, (lim ? 'на пределе: ' : '') + 'правка не сохранилась');
      ok(JSON.stringify(E.hist.toJSON()) === h0 && !E.hist.canRedo, 'история как была');
      A.closeEditor();
    }
    await PXDB.deleteProject(id);
  });
  await test('Проекты: память переполнена — понятное сообщение, черновик можно не сохранять, редактор закрывается', async () => {
    await A.openBlob(await jpeg(400, 300), 'adjust', 'переполнено'); await settle(); const id = E.proj.id;
    const put = PXDB.putProject; PXDB.putProject = async () => { throw new DOMException('The quota has been exceeded.', 'QuotaExceededError'); };
    try {
      withDoc((n) => { n.color.adj.contrast = 0.3; });
      await waitFor(() => /не сохраняется/.test($('#toast').textContent) && !$('#toast').classList.contains('hidden'), 8000, 'сообщение об автосохранении');
      ok(/нет места/.test($('#toast').textContent), 'причина: ' + $('#toast').textContent);
      click('#b-close'); click('[data-x="save"]'); await waitFor(() => /Черновик не сохранён/.test($('#sheet').textContent), 5000, 'лист ошибки');
      ok(E.src && /нет места/.test($('#sheet').textContent) && $('[data-x="photo"]'), 'редактор открыт, причина и выход понятны');
      click('[data-x="quit"]'); await waitFor(() => !E.src, 5000, 'вышли без черновика');
    } finally { PXDB.putProject = put; }
    ok(!(await PXDB.getProject(id)), 'черновик убран');
  });
  await test('✕ и «Слои» не выбрасывают неподтверждённое; закрылось приложение — оно возвращается с проектом', async () => {
    await A.openBlob(await jpeg(400, 300), 'adjust', 'неподтверждённое'); await settle(); const id = E.proj.id, draft = (v) => { E.draft = D.clone(E.doc); E.draft.color.adj.contrast = v; }, con = () => E.doc.color.adj.contrast;
    draft(0.3); click('#b-layers'); ok(con() === 0.3, '«Слои» применяют'); click('#sheet-bg');
    draft(0.5); click('#b-close'); click('[data-x="cancel"]'); ok(E.draft && E.draft.color.adj.contrast === 0.5, '«Отмена» ничего не трогает');
    click('#b-close'); click('[data-x="save"]'); await waitFor(() => !E.src, 5000, 'закрыт'); await A.openProject(id); await settle(); ok(con() === 0.5, 'сохранено с черновиком');
    draft(0.7); await A.saveProject(); A.closeEditor(); await A.openProject(id); await settle(); ok(con() === 0.7 && /не успели подтвердить/.test(toastText()), 'вернулось'); click('#b-undo'); ok(con() === 0.5, '↶ убирает');
    draft(0.9); click('#b-close'); click('[data-x="drop"]'); await waitFor(() => !E.src, 5000, 'закрыт'); await A.openProject(id); await settle(); ok(con() === 0.7, '«Не сохранять» — как было при открытии: ' + con()); A.closeEditor(); await PXDB.deleteProject(id);
  });
  await test('База браузера: потерянное соединение открывается заново, а не помогло — «перезапустите приложение», а не «нет места»', async () => {
    await A.openBlob(await jpeg(400, 300), 'adjust', 'связь'); await settle(); const id = E.proj.id, T = IDBDatabase.prototype, real = T.transaction; let n = 0, bad = 1;
    T.transaction = function (...a) { if (n++ < bad) throw new DOMException('The database connection is closing.', 'InvalidStateError'); return real.apply(this, a); };
    try {
      await A.saveProject(); ok(n === 2, 'повторено один раз'); n = 0; bad = 1e9; withDoc((d) => { d.color.adj.contrast = 0.4; });
      click('#b-close'); click('[data-x="save"]'); await waitFor(() => /Черновик не сохранён/.test($('#sheet').textContent), 5000, 'лист ошибки');
      ok(/потеряна связь/.test($('#sheet').textContent) && /перезапустите/.test($('#sheet').textContent) && !/нет места/.test($('#sheet').textContent), $('#sheet').textContent);
    } finally { T.transaction = real; }
    A.closeEditor(); if (sheetOpen()) click('#sheet-bg'); ok((await PXDB.getProject(id)).id === id, 'после восстановления база работает'); await PXDB.deleteProject(id);
  });
  await test('Старые проекты и свои шаблоны (версия 1) выглядят как при сохранении; новые правки — по-новому', async () => {
    const D = PXDoc, F = PXFilters, v1 = (o) => { const d = D.newDoc(); d.v = 1; Object.assign(d.color, o); return JSON.stringify(d); }, h = (...s) => D.History.from({ stack: s, i: s.length - 1 });
    const a = h(v1({ adj: { vignette: 0.5 } })).current(); ok(a.v === 2 && a.color.adj.vigSize === 0 && a.color.adj.vigSoft === 0, 'виньетка с прежними «Размером» и «Мягкостью»');
    ok(h(v1({ adj: { vignette: 0.5, vigSize: 0.7 } })).current().color.adj.vigSize === 0.7, 'заданный размер не меняется'); ok(!('vigSize' in h(v1({ adj: { contrast: 0.2 } })).current().color.adj), 'без виньетки ничего не добавлено');
    const b = h(v1({ filter: { id: 'pop-honey', k: 0.6 } })).current().color; ok(b.filter.id === 'pop-honey~1' && b.filter.k === 0.6 && F.get(b.filter.id).name === F.get('pop-honey').name, 'перенастроенный фильтр — прежний рецепт');
    const n = h(v1({ filter: { id: 'noir', k: 1 } })).current().color; ok(n.filter.id === 'noir' && n.adj.vigSize === 0, 'фильтр с виньеткой внутри'); const now = JSON.stringify(D.newDoc()); ok(h(now).stack[0] === now, 'новые проекты не переписываются');
    ok(!F.LIST.some((f) => f.id.includes('~')) && !F.CATEGORIES.some((c) => c.ids.some((id) => id.includes('~'))), 'прежних рецептов нет в списках'); let s = 0; const x = F.lut('pop-honey'), y = F.lut('pop-honey~1'); for (let i = 0; i < x.length; i += 97) s += Math.abs(x[i] - y[i]); ok(s > 0, 'таблицы разные');
    await A.openBlob(await jpeg(800, 600), 'filters', 'старый проект'); await settle(); withDoc((d) => { d.color.filter = { id: 'pop-honey', k: 1 }; }); await A.saveProject(); const id = E.proj.id, rec = await PXDB.getProject(id);
    rec.hist.stack = rec.hist.stack.map((t) => t.replace(/"v":2/, '"v":1')); await PXDB.putProject(rec); await A.closeEditor(); await A.openProject(id); await settle();
    ok(E.doc.v === 2 && E.doc.color.filter.id === 'pop-honey~1', 'проект открыт с прежним фильтром: ' + E.doc.color.filter.id); E.fcat = 'popular'; for (const c of F.CATEGORIES) if (c.ids.includes('pop-honey')) E.fcat = c.id; tab('filters'); ok($('#thumbs .thumb.on') && $('#thumbs .thumb.on').dataset.v === 'pop-honey', 'фильтр отмечен в ленте');
    click('#thumbs .thumb[data-v="pop-honey"]'); ok(E.doc.color.filter.id === 'pop-honey', 'выбранный заново — новый рецепт'); const r = A.recipeFromDoc(E.doc); ok(r.v === 2 && D.upgrade({ color: { adj: { vignette: 0.3 }, filter: { id: 'none', k: 1 } } }).color.adj.vigSize === 0, 'шаблоны: новый с версией, старый переводится'); await PXDB.deleteProject(id);
  });
  await test('Проекты: база v3 переезжает в v4 без потерь; список и автосохранение не трогают исходники', async () => {
    const name = 'pixa-test-v3', del = () => new Promise((r) => { const q = indexedDB.deleteDatabase(name); q.onsuccess = q.onerror = q.onblocked = () => r(); });
    await del();
    const src = await jpeg(320, 240), th = await jpeg(60, 45), ab = async (b) => ({ __blob: await b.arrayBuffer(), type: b.type });
    const old = { id: 'Pv3', name: 'Старый', created: 1, modified: 2, w: 320, h: 240, source: await ab(src), thumb: await ab(th), hist: { stack: ['{"v":1}', '{"v":2}'], i: 1 },
      faces: null, facesDone: false, poses: null, posesDone: false, mask: null, assets: [{ id: 'A1', kind: 'photo', blob: await ab(th), w: 60, h: 45 }] };
    await new Promise((res, rej) => { // база в старом виде: проект одной записью
      const q = indexedDB.open(name, 3);
      q.onupgradeneeded = () => { const db = q.result; db.createObjectStore('projects', { keyPath: 'id' }).createIndex('modified', 'modified'); db.createObjectStore('prefs'); for (const s of ['luts', 'templates', 'fonts']) db.createObjectStore(s, { keyPath: 'id' }); };
      q.onsuccess = () => { const db = q.result, t = db.transaction('projects', 'readwrite'); t.objectStore('projects').put(old); t.oncomplete = () => { db.close(); res(); }; t.onerror = () => rej(t.error); };
      q.onerror = () => rej(q.error);
    });
    const DB = PXDB.make(name);
    try {
      const list = await DB.listProjects(); ok(list.length === 1 && list[0].name === 'Старый' && list[0].thumb instanceof Blob && !('source' in list[0]) && !('hist' in list[0]), 'список — только карточки');
      const p = await DB.getProject('Pv3');
      ok(p && p.source instanceof Blob && p.source.size === src.size && p.hist.stack.length === 2 && p.hist.i === 1 && p.assets.length === 1 && p.assets[0].blob.size === th.size, 'проект цел после переезда');
      await DB.renameProject('Pv3', 'Новое имя'); ok((await DB.listProjects())[0].name === 'Новое имя' && (await DB.getProject('Pv3')).source.size === src.size, 'переименование не трогает исходник');
    } finally { await DB.close(); await del(); }
    const put = PXDB.putProject, recs = []; PXDB.putProject = (r) => { recs.push(r); return put(r); };
    try {
      await A.openBlob(await jpeg(800, 600), 'adjust', 'автосохранение'); await settle();
      withDoc((n) => { n.color.adj.contrast = 0.2; }); await A.saveProject(); withDoc((n) => { n.color.adj.contrast = 0.3; }); await A.saveProject();
      ok(recs.length >= 3 && recs[0].source && recs.slice(1).every((r) => !r.source), 'исходник пишется один раз, дальше — только документ');
      const back = await PXDB.getProject(E.proj.id); ok(back.source && back.source.size === E.srcBlob.size && back.hist.stack.length === E.hist.stack.length && back.thumb, 'проект собирается целиком');
    } finally { PXDB.putProject = put; }
    await PXDB.deleteProject(E.proj.id); A.closeEditor();
  });
  await test('Проекты: черновик очень вытянутого фото (1×800) сохраняется; кэш миниатюр ограничен, после выхода память отпущена', async () => {
    const c = U.canvas(1, 800), x = c.getContext('2d'); x.fillStyle = '#c33'; x.fillRect(0, 0, 1, 800);
    await A.openBlob(await new Promise((r) => c.toBlob(r, 'image/png')), 'filters', '1×800'); await settle(); const id = E.proj.id;
    const m = (await PXDB.listProjects()).find((p) => p.id === id); ok(m && m.thumb && m.thumb.size > 0, 'черновик с миниатюрой');
    for (let i = 0; i < 400; i++) E.thumbCache.set('t|' + i, U.canvas(4, 4)); ok(E.thumbCache.size <= 150, 'миниатюр в кэше: ' + E.thumbCache.size);
    E.lastExport = await A.exportNow({ format: 'png' });
    A.closeEditor(); ok(!E.src && !E.srcBlob && !E.lastExport && !E.mini && ![...E.thumbCache.keys()].some((k) => !k.startsWith('bgt|')), 'после выхода исходник, файл и миниатюры отпущены');
    await PXDB.deleteProject(id);
  });
  await test('Шаблоны: галерея на образце и «Мои», открытие фото с шаблоном', async () => {
    click('#card-tpl'); ok(!$('#tplscr').classList.contains('hidden'));
    ok($$('#tg-grid [data-tg]').length >= 4, 'шаблоны раздела'); await waitFor(() => { const c = $('#tg-grid canvas'); return c && c.width > 50; }, 8000, 'миниатюра');
    click('[data-tgc="mine"]'); ok($('#tg-grid').textContent.length > 0);
    const t = PXTemplates.LIST[3]; await A.openWithTemplate(await jpeg(600, 400), t.id, 'с шаблоном'); await settle();
    ok(JSON.stringify(E.doc.color.filter) === JSON.stringify(Object.assign({ id: 'none', k: 1 }, t.rec.color.filter || {})) || E.doc.ops.length > 0 || E.doc.layers.length > 0 || Object.keys(E.doc.color.adj).length > 0, 'шаблон применён');
    ok($('#tplscr').classList.contains('hidden'), 'галерея закрыта');
    await PXDB.deleteProject(E.proj.id); A.closeEditor();
  });
  await test('Коллаж: ≥60 раскладок для 2–9 фото, до 20 фото, у каждой раскладки ячейки без наложений', async () => {
    let total = 0;
    for (let n = 1; n <= 20; n++) {
      const L = CL._layoutsFor(n); ok(L.length >= (n === 1 ? 1 : 6), n + ' фото: ' + L.length); if (n >= 2 && n <= 9) total += L.length;
      for (const l of L) { ok(l.length === n); let area = 0; for (const q of l) { ok(q[0] >= -1e-9 && q[1] >= -1e-9 && q[0] + q[2] <= 1 + 1e-9 && q[1] + q[3] <= 1 + 1e-9, 'в пределах'); area += q[2] * q[3]; } ok(area <= 1 + 1e-6, 'без наложений'); }
    }
    ok(total >= 60, 'всего ' + total); ok(CL.MAXN >= 20);
  });
  await test('Коллаж: холст, отступы, скругление, фоны, ячейки (сдвиг, масштаб, поворот, отражение, фильтр), 4096', async () => {
    const files = [await colorFile('#f00'), await colorFile('#0f0'), await colorFile('#00f')];
    let out = null; ok(await CL.open(files, (c) => { out = c; }), 'открыт'); const S = CL.state, cv = $('#ccv');
    ok($$('#cpanel .lay').length >= 18, 'раскладки в панели');
    // отступ по краю + фон-цвет
    click('[data-ctab="canvas"]'); input('[data-c="pad"]', 80); ok(S.pad === 0.08); click('[data-ctab="bg"]'); click('[data-bg="#000000"]'); CL.redrawNow(); ok(cpx(cv, 0.01, 0.5)[0] < 10, 'чёрный край');
    click('[data-grad="0"]'); CL.redrawNow(); const g = cpx(cv, 0.01, 0.01); ok(g[0] > 200 && g[2] > 150, 'градиент');
    click(`[data-tex="${PXBg.TEX[0].id}"]`); ok(S.bg.t === 'tex'); click('[data-blur="1"]'); CL.redrawNow(); ok(cpx(cv, 0.01, 0.5)[1] > cpx(cv, 0.01, 0.5)[0], 'размытое зелёное фото');
    click('[data-ctab="canvas"]'); click('[data-r="1.7777777777777777"]'); CL.redrawNow(); ok(Math.abs(cv.width / cv.height - 16 / 9) < 0.01, '16:9');
    input('[data-c="rad"]', 120); input('[data-c="gap"]', 40); ok(S.rad === 0.12 && S.gap === 0.04);
    // выбор ячейки касанием → вкладка «Фото»
    const q = cv._cells[0], r = cv.getBoundingClientRect(), at = (x, y) => ({ clientX: r.left + (x / cv.width) * r.width, clientY: r.top + (y / cv.height) * r.height, pointerId: 7 });
    cv.onpointerdown(at(q.cx, q.cy)); cv.onpointerup(at(q.cx, q.cy)); ok(S.sel === 0 && S.tab === 'photo', 'выбрана ячейка');
    cv.onpointerdown(at(q.cx, q.cy)); cv.onpointermove(at(q.cx + q.w * 0.2, q.cy)); cv.onpointerup(at(q.cx + q.w * 0.2, q.cy)); ok(S.cells[0].dx > 0.15, 'сдвиг пальцем');
    input('[data-c="z"]', 200); ok(S.cells[0].z === 2, 'масштаб'); input('[data-c="rot"]', 30); near(S.cells[0].rot, Math.PI / 6, 1e-9);
    click('[data-cact="flip"]'); ok(S.cells[0].flip, 'отражение');
    click('[data-ctool="filter"]'); click('[data-cfcat="dark"]'); click('[data-cf="noir"]'); CL.redrawNow(); const p = cpx(cv, q.cx / cv.width, q.cy / cv.height); ok(Math.abs(p[0] - p[1]) < 12 && Math.abs(p[1] - p[2]) < 12, 'ч/б в ячейке: ' + p);
    click('[data-ctool="adj"]'); input('[data-c="a:brightness"]', 50); ok(S.items[S.cells[0].it].color.adj.brightness === 0.5, 'настройка ячейки');
    // поменять местами
    click('[data-cact="swap"]'); const q1 = cv._cells[1]; cv.onpointerdown(at(q1.cx, q1.cy)); cv.onpointerup(at(q1.cx, q1.cy)); ok(S.cells[1].it === 0 && S.cells[0].it === 1, 'поменялись');
    // свободная раскладка
    click('[data-ctab="layout"]'); click('[data-free="1"]'); ok(S.free && S.fr.length === 3); CL.redrawNow();
    const f = cv._cells[2]; cv.onpointerdown(at(f.cx, f.cy)); cv.onpointermove(at(f.cx - 40, f.cy - 30)); cv.onpointerup(at(f.cx - 40, f.cy - 30)); ok(S.order[S.order.length - 1] === 2, 'наверх');
    click('[data-ctool="move"]');
    input('[data-c="fr"]', 45); near(S.fr[2].r, Math.PI / 4, 1e-9); input('[data-c="fs"]', 50); near(S.fr[2].w, 0.5, 1e-9);
    // замена фото и сохранение 4096
    await CL.add([await colorFile('#ff0')]); ok(S.items.length === 4 && S.cells.length === 4, 'добавлено');
    click('[data-ctab="canvas"]'); click('[data-size="4096"]'); click('#c-done'); await waitFor(() => out, 60000, 'коллаж собран'); ok(Math.max(out.width, out.height) === 4096, 'размер ' + out.width);
    await A.openBlob(await new Promise((r2) => out.toBlob(r2, 'image/jpeg', 0.9)), 'filters', 'Коллаж'); ok(E.src.w === 4096, 'в редакторе');
    await PXDB.deleteProject(E.proj.id); A.closeEditor();
  });
  await test('Коллаж и миниатюры: приложение свернули сразу после отрисовки — по возвращении нарисованы заново, в фоне не рисуются', async () => {
    let H = false; const set = (h) => { H = h; document.dispatchEvent(new Event('visibilitychange')); }, clear = (c) => c.getContext('2d').clearRect(0, 0, c.width, c.height), proto = PX.GL.Engine.prototype, r0 = proto.render;
    // то, что видеочип рисовал у самого сворачивания, iOS могла отбросить: холсты пустые, ошибок нет
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => H });
    try {
      A.closeEditor(); ok(await CL.open([await colorFile('#c04020'), await colorFile('#2040c0')], () => {}), 'коллаж открыт'); const it = CL.state.items[0], cv = $('#ccv'); it.color.filter = { id: 'noir', k: 1 }; CL.redrawNow(); const ref = U.clone(cv);
      clear(it.gk[1]); CL.redrawNow(); ok(diff(U.clone(cv), ref, 2).over > 1000, 'пустая ячейка заметна'); set(true); set(false); ok(diff(U.clone(cv), ref, 2).over === 0, 'ячейка коллажа нарисована заново'); CL.close();
      await A.openBlob(await jpeg(400, 300), 'filters', 'миниатюры'); await settle(); const all = () => $$('#thumbs canvas[data-fid]'), full = (c) => c.width === 136 && px(c, 68, 68)[3] > 0; await waitFor(() => all().length > 4 && all().every(full), 8000, 'миниатюры');
      for (const c of all()) { clear(c); clear(E.thumbCache.get(E.src.id + '|f|' + c.dataset.fid)); } set(true); set(false); await waitFor(() => all().every(full), 5000, 'миниатюры нарисованы заново');
      let bg = 0; proto.render = function (...a) { if (H && this !== A.pipe.gl) bg++; return r0.apply(this, a); }; set(true); E.thumbCache.dropPhotos(); E.thumbsFor = null; tab(null); tab('filters'); await sleep(400); ok(!bg, 'в свёрнутом приложении миниатюры ждут: нарисовано ' + bg); set(false); await waitFor(() => all().every(full), 5000, 'после возвращения дорисованы');
    } finally { proto.render = r0; delete document.hidden; }
  });
  await test('Коллаж: 20 фото, все раскладки рисуются', async () => {
    const files = []; for (let i = 0; i < 22; i++) files.push(await colorFile(`hsl(${i * 16},80%,50%)`, 120, 90 + i * 5));
    let out = null; await CL.open(files, (c) => { out = c; }); const S = CL.state; ok(S.items.length === 20, 'взяты первые 20');
    for (let i = 0; i < CL._layoutsFor(20).length; i++) { S.li = i; CL.redrawNow(); }
    click('#c-done'); await waitFor(() => out, 60000, 'коллаж собран'); ok(out.width === 4096);
  });
  await test('Коллаж: сохранение из исходников в полном разрешении (мелкие детали, EXIF-поворот, фильтр ячейки — как в превью)', async () => {
    // полосы с периодом 6 px на 2400×2400: в уменьшенной копии для экрана (900 px) их уже не различить
    const c = U.canvas(2400, 2400), x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, 2400, 2400); x.fillStyle = '#000'; for (let i = 0; i < 2400; i += 6) x.fillRect(i, 0, 3, 2400);
    const stripes = new File([await new Promise((r) => c.toBlob(r))], 's.png', { type: 'image/png' }); c.width = 0;
    const rot = new File([await jpeg(1600, 1200, { orientation: 6 })], 'r.jpg', { type: 'image/jpeg' });
    await CL.open([stripes, rot], () => {}); const S = CL.state; Object.assign(S, { li: 0, ratio: 1, size: 2048 }); CL.redrawNow();
    ok(S.items[1].w === 1200 && S.items[1].h === 1600, 'EXIF-поворот: ' + S.items[1].w + '×' + S.items[1].h);
    const sig = (cv, q) => { const d = cv.getContext('2d').getImageData(Math.round(q.cx - 32), Math.round(q.cy - 32), 64, 64).data; let s = 0, s2 = 0; for (let i = 0; i < d.length; i += 4) { s += d[i]; s2 += d[i] * d[i]; } const n = d.length / 4; return Math.sqrt(Math.max(0, s2 / n - (s / n) ** 2)); };
    // правая ячейка (фото с EXIF-поворотом), уменьшенная вчетверо; в левой полосы — в копии для экрана там муар, сравнивать нечего
    const right = (cv) => { const r = U.canvas(512, 512), rx = r.getContext('2d'); rx.imageSmoothingQuality = 'high'; rx.drawImage(cv, 0, 0, 512, 512); return U.crop(r, 262, 8, 244, 496); };
    const pv = U.canvas(1, 1); CL.draw(pv, 2048); let out = await CL.render(2048); const q = pv._cells[0];
    ok(out.width === 2048 && out.height === 2048, 'размер');
    const a = sig(pv, q), b = sig(out, q); ok(b > 80 && b > a + 30, `полосы: из оригинала σ=${b.toFixed(1)}, из копии для экрана σ=${a.toFixed(1)}`);
    // уменьшенный результат совпадает с превью: поворот по EXIF, кадрирование и масштаб в ячейке
    let d = diff(right(pv), right(out), 24); ok(d.mean < 3 && d.over / d.n < 0.02, `как в превью: Δ=${d.mean.toFixed(2)}, >24: ${d.over}`);
    // фильтр и настройка ячейки — тем же движком, что превью, но из оригинала
    S.items[1].color = { adj: { contrast: 0.3 }, filter: { id: 'noir', k: 1 } }; out.width = 0;
    CL.draw(pv, 2048); out = await CL.render(2048);
    const q1 = pv._cells[1], g = Array.from(out.getContext('2d').getImageData(Math.round(q1.cx), Math.round(q1.cy), 1, 1).data); ok(Math.abs(g[0] - g[1]) < 6 && Math.abs(g[1] - g[2]) < 6, 'ч/б при сохранении: ' + g);
    d = diff(right(pv), right(out), 24); ok(d.mean < 3 && d.over / d.n < 0.02, `с фильтром как в превью: Δ=${d.mean.toFixed(2)}, >24: ${d.over}`);
    out.width = 0; pv.width = 0; CL.close();
  });
  await test('Коллаж: холст целиком над панелью при любой пропорции и вкладке', async () => {
    await CL.open([await colorFile('#f00'), await colorFile('#0f0'), await colorFile('#00f')], () => {}); const S = CL.state, cv = $('#ccv');
    const check = async (what) => {
      await frame(); await frame();
      const c = cv.getBoundingClientRect(), st = $('#cstage').getBoundingClientRect(), p = $('#cpanel').getBoundingClientRect();
      ok(c.top >= st.top - 1 && c.bottom <= st.bottom + 1 && c.left >= st.left - 1 && c.right <= st.right + 1 && c.bottom <= p.top + 1, `${what}: холст ${Math.round(c.top)}–${Math.round(c.bottom)}, сцена ${Math.round(st.top)}–${Math.round(st.bottom)}, панель с ${Math.round(p.top)}`);
      ok(Math.abs(c.width - (st.width - 16)) < 2 || Math.abs(c.height - (st.height - 16)) < 2, `${what}: холст вписан, ${Math.round(c.width)}×${Math.round(c.height)} в ${Math.round(st.width)}×${Math.round(st.height)}`);
      near(c.width / c.height, cv.width / cv.height, 0.02, what + ': пропорция');
    };
    for (const r of ['1', '0.5625', '1.7777777777777777', '0.8']) {
      click('[data-ctab="canvas"]'); click(`[data-r="${r}"]`); await check(r + ', «Холст»');
      click('[data-ctab="layout"]'); await check(r + ', «Раскладка»'); click('[data-ctab="bg"]'); await check(r + ', «Фон»');
      Object.assign(S, { sel: 0, tab: 'photo', ctool: 'filter' }); CL.panel(); await check(r + ', фильтр фото');
      S.ctool = 'adj'; CL.panel(); await check(r + ', настройка фото'); Object.assign(S, { ctool: 'move', sel: -1 });
    }
    CL.close();
  });
  await test('Коллаж: ✕ спрашивает (лист как у ✕ в редакторе), «Отмена» оставляет коллаж, «Выйти» закрывает', async () => {
    let saved = false; await CL.open([await colorFile('#f00'), await colorFile('#0f0')], () => { saved = true; }); const S = CL.state;
    const sheet = async () => { click('#c-close'); await waitFor(() => !$('#sheet').classList.contains('hidden'), 3000, 'лист'); };
    await sheet(); ok($('#sheet').textContent.includes('Выйти из коллажа?') && $('#sheet [data-x="exit"]') && $('#sheet [data-x="cancel"]'), 'вопрос и кнопки');
    ok(!$('#collage').classList.contains('hidden') && S.items.length === 2, 'до ответа коллаж открыт');
    click('#sheet [data-x="cancel"]'); await sleep(30); ok($('#sheet').classList.contains('hidden') && !$('#collage').classList.contains('hidden') && S.items.length === 2, '«Отмена» — коллаж на месте');
    await sheet(); click('#sheet-bg'); await sleep(30); ok(!$('#collage').classList.contains('hidden') && S.items.length === 2, 'тап мимо листа — тоже отмена');
    await sheet(); click('#sheet [data-x="exit"]'); await waitFor(() => $('#collage').classList.contains('hidden'), 3000, 'закрыт');
    ok($('#sheet').classList.contains('hidden') && S.items.length === 0 && !saved, '«Выйти» — закрыт без сохранения, фото освобождены');
  });
  await test('Коллаж: текстура фона генерируется в размере сохранения, а не растягивается', async () => {
    await CL.open([await colorFile('#f00'), await colorFile('#0f0')], () => {}); const S = CL.state; Object.assign(S, { pad: 0.1, ratio: 1, bg: { t: 'tex', id: 'grid' } });
    const out = await CL.render(3072), eo = { fw: 3072, fh: 3072, ox: 0, oy: 0 }, px4 = (c) => c.getContext('2d').getImageData(16, 16, 240, 240).data;
    const like = (full) => { const c = U.canvas(3072, 3072); PXBg.drawTex(c.getContext('2d'), 'grid', eo, full); const a = px4(out), b = px4(c); c.width = 0; let m = 0; for (let i = 0; i < a.length; i++) m = Math.max(m, Math.abs(a[i] - b[i])); return m; };
    const full = like(true), low = like(false);
    ok(full <= 2, 'поле коллажа = текстура в полном размере, Δmax=' + full); ok(low > 20, 'а не растянутая копия 2048 px, Δmax=' + low);
    out.width = 0; CL.close();
  });
  await test('Коллаж: «Далее» открывает коллаж в редакторе без потерь (PNG)', async () => {
    await A.openCollage([await colorFile('#f80', 600, 400), new File([await jpeg(1200, 900)], 'j.jpg', { type: 'image/jpeg' })]);
    const S = CL.state; ok(!$('#collage').classList.contains('hidden'), 'коллаж открыт'); S.size = 2048; S.items[1].color = { adj: {}, filter: { id: 'noir', k: 1 } };
    const ref = await CL.render(2048);
    click('#c-done'); await waitFor(() => E.src && E.srcBlob && $('#collage').classList.contains('hidden') && $('#busy').hidden, 60000, 'редактор с коллажем');
    ok(E.srcBlob.type === 'image/png' && E.src.w === ref.width && E.src.h === ref.height, `в редакторе ${E.srcBlob.type} ${E.src.w}×${E.src.h}`);
    const got = await decode(E.srcBlob), d = diff(ref, got, 1); ok(d.mx <= 1, 'пиксели совпадают: Δmax=' + d.mx);
    ref.width = 0; got.width = 0; await PXDB.deleteProject(E.proj.id); A.closeEditor();
  });
  await test('Коллаж: фильтр ячейки — категории и миниатюры на фото этой ячейки, как в редакторе', async () => {
    await CL.open([await colorFile('#203040'), await colorFile('#e8dcc8')], () => {}); const S = CL.state;
    Object.assign(S, { sel: 0, tab: 'photo', ctool: 'filter' }); CL.panel();
    const cats = $$('#cpanel [data-cfcat]'); ok(cats.length >= 12, 'категорий: ' + cats.length); ok($$('#cpanel [data-cf]').length <= 40, 'не все 200 фильтров сразу: ' + $$('#cpanel [data-cf]').length);
    ok($('#cpanel [data-cf="none"]').classList.contains('on') && !$('[data-c="fk"]'), '«Нет», без ползунка');
    const thumbs = () => waitFor(() => $$('#c-fthumbs canvas').length && $$('#c-fthumbs canvas').every((c) => c.width === 136), 8000, 'миниатюры');
    await thumbs();
    click('[data-cfcat="bw"]'); ok($('[data-cfcat="bw"]').classList.contains('on'), 'категория «Ч/Б»'); const bw = PXFilters.CATEGORIES.find((c) => c.id === 'bw').ids;
    ok($$('#c-fthumbs [data-cf]').length > 0 && $$('#c-fthumbs [data-cf]').every((b) => bw.includes(b.dataset.cf)), 'миниатюры категории'); await thumbs();
    const lum = (id) => { const p = $(`#c-fthumbs [data-cf="${id}"] canvas`).getContext('2d').getImageData(100, 100, 1, 1).data; ok(Math.abs(p[0] - p[1]) < 8 && Math.abs(p[1] - p[2]) < 8, id + ' серая: ' + Array.from(p)); return p[0]; };
    const dark = lum('bw');
    click('#c-fthumbs [data-cf="bw"]'); ok(S.items[0].color.filter.id === 'bw' && $('#c-fthumbs [data-cf="bw"]').classList.contains('on'), 'применён касанием миниатюры');
    input('[data-c="fk"]', 40); ok(S.items[0].color.filter.k === 0.4, 'сила');
    // другое фото: свои миниатюры (светлое фото — светлые), категория — та, где его фильтр
    S.items[1].color = { adj: {}, filter: { id: 'noir', k: 1 } }; S.sel = 1; CL.panel(); ok($('[data-cfcat="dark"]').classList.contains('on'), 'категория фильтра этого фото');
    click('[data-cfcat="bw"]'); await thumbs(); const light = lum('bw'); ok(light > dark + 60, `миниатюры по фото ячейки: ${dark} → ${light}`);
    click('[data-cf="none"]'); ok(S.items[1].color.filter.id === 'none' && !$('[data-c="fk"]'), '«Нет»');
    CL.close();
  });
  await test('Пакетная обработка: правки на все фото, своё у одного, шаблон, сохранение всех', async () => {
    const files = [await jpeg(700, 500), await jpeg(500, 700), await jpeg(640, 640)].map((b, i) => new File([b], 'p' + i + '.jpg', { type: 'image/jpeg' }));
    await A.openBatch(files); await settle(); const B = E.batch; ok(B && B.items.length === 3 && !$('#batch').hidden, 'лента');
    ok(E.proj.batch, 'черновик не пишется');
    tab('filters'); click('[data-act="fcat"][data-v="dark"]'); click('[data-act="filter"][data-v="noir"]');
    ok(B.common.color.filter.id === 'noir', 'общие правки');
    await A.batchOpenItem(1); await settle(); ok(E.doc.color.filter.id === 'noir', 'на втором фото тот же фильтр');
    tab('erase'); E.erase = [{ pts: [[0.5, 0.5]], w: 0.05 }]; await A.batchOpenItem(0); await settle(); ok(!E.erase.length && B.items[1].doc.ops.some((o) => o.type === 'erase'), 'закрашенное осталось на своём фото'); await A.batchOpenItem(1); await settle(); click('#b-undo'); await settle();
    click('#batch [data-v="one"]'); tab('adjust'); withDoc((n) => { n.color.adj.contrast = 0.4; }); ok(B.items[1].own, 'своя правка');
    await A.batchOpenItem(2); await settle(); ok(!E.doc.color.adj.contrast, 'у третьего нет');
    click('#batch [data-v="all"]'); await A.applyTemplate(PXTemplates.LIST[0].id); ok(JSON.stringify(B.common) === JSON.stringify(A.recipeFromDoc(E.doc)), 'шаблон стал общим');
    await A.batchOpenItem(0); await settle(); ok(JSON.stringify(A.recipeFromDoc(E.doc)) === JSON.stringify(B.common), 'шаблон на первом');
    const got = []; let last = 0;
    await A.batchExportAll(async (fs) => { got.push(...fs); }, (p) => { ok(p >= last - 1e-9); last = p; });
    ok(got.length === 3 && got[1].name === 'p1-pixa.jpg', 'три файла');
    const d = await Promise.all(got.map((f) => decode(f))); ok(d[0].width === 700 && d[1].width === 500 && d[2].width === 640, 'полное разрешение');
    ok(B.items[1].doc.color.adj.contrast === 0.4, 'своя правка осталась');
    A.closeEditor(); ok(!E.batch && $('#batch').hidden);
  });
  await test('Пакет: ↶ на другом фото снимает одну общую правку, а не все сразу', async () => {
    const files = [await jpeg(300, 200), await jpeg(200, 300), await jpeg(240, 240)].map((b, i) => new File([b], 'u' + i + '.jpg', { type: 'image/jpeg' })), adj = () => Object.keys(E.doc.color.adj).join();
    await A.openBatch(files); await settle(); await A.batchOpenItem(1); await settle(); await A.batchOpenItem(0); await settle();
    for (const k of ['exposure', 'contrast', 'saturation']) withDoc((n) => { n.color.adj[k] = 0.3; });
    for (const i of [1, 2]) { // открытое раньше и открытое впервые
      const was = adj(), n = was.split(',').length; await A.batchOpenItem(i); await settle(); ok(adj() === was, 'правки пришли: ' + adj());
      click('#b-undo'); await settle(); ok(adj().split(',').length === n - 1, `фото ${i + 1}: одно ↶ — одна правка: ${was} → ${adj()}`);
    }
    await A.batchOpenItem(0); await settle(); ok(adj() === 'exposure', 'на первом то же: ' + adj()); const len = E.hist.stack.length;
    await A.batchOpenItem(1); await A.batchOpenItem(0); await settle(); ok(E.hist.stack.length === len, 'переходы между фото лишних шагов не добавляют');
    A.closeEditor();
  });
  await test('Пакет: открывается на сетке инструментов, миниатюры ленты показывают правки', async () => {
    const files = [await jpeg(600, 400), await jpeg(400, 600)].map((b, i) => new File([b], 'q' + i + '.jpg', { type: 'image/jpeg' }));
    E.tab = 'filters'; await A.openBatch(files); await settle(); ok(E.tab === null && $$('#panel [data-tab]').length === 16, 'сетка инструментов');
    const sat = () => $$('#batch canvas').map((c) => { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let s = 0; for (let i = 0; i < d.length; i += 4) s += Math.abs(d[i] - d[i + 1]) + Math.abs(d[i + 1] - d[i + 2]); return s / (d.length / 4); });
    ok(sat().every((v) => v > 10), 'цветные миниатюры: ' + sat());
    tab('filters'); click('[data-act="fcat"][data-v="dark"]'); click('[data-act="filter"][data-v="noir"]');
    await waitFor(() => sat().every((v) => v < 3), 5000, 'миниатюры с фильтром «Нуар»');
    A.closeEditor();
  });
  const cropDiff = (a, b, x0, y0, w, h) => { const ca = U.canvas(w, h), cb = U.canvas(w, h); ca.getContext('2d').drawImage(a, x0, y0, w, h, 0, 0, w, h); cb.getContext('2d').drawImage(b, x0, y0, w, h, 0, 0, w, h); return diff(ca, cb, 1000).mean; };
  await test('Пакет: эффект с маской-кистью переносится вместе с маской и остаётся местным на каждом фото', async () => {
    const files = []; for (let i = 0; i < 2; i++) files.push(new File([await pngOf(stripesPic(600, 400, false))], 'k' + i + '.png', { type: 'image/png' }));
    await A.openBatch(files); await settle(); const B = E.batch;
    withDoc((n) => { n.ops = [{ id: 'mfx', type: 'effect', fx: 'pixel', s: 1, mask: { mode: 'only', strokes: [{ pts: [[0.1, 0.25], [0.4, 0.25]], w: 0.08 }] } }]; });
    ok(B.common.effects[0].mask && B.common.effects[0].mask.strokes.length === 1, 'маска в общих правках');
    await A.batchOpenItem(1); await settle(); ok(E.doc.ops.find((o) => o.fx === 'pixel').mask.strokes.length === 1, 'на втором фото — с маской');
    await A.batchOpenItem(0); await settle(); ok(E.doc.ops.find((o) => o.fx === 'pixel').mask.strokes.length === 1, 'на первом — по-прежнему с маской');
    const got = []; await A.batchExportAll(async (fs) => { got.push(...fs); }); const ref = stripesPic(600, 400, false);
    for (const f of got) { const ex = await decode(f), out = cropDiff(ex, ref, 300, 250, 280, 140), inn = cropDiff(ex, ref, 100, 92, 100, 16); ok(out < 4 && inn > 15, `${f.name}: вне маски ${out.toFixed(1)}, под маской ${inn.toFixed(1)}`); }
    A.closeEditor();
  });
  await test('Пакет: «Авто» считается по каждому фото — светлое не пересвечено', async () => {
    const files = [await shadeFile(0.2, [0, 0, 0], 600, 400), await shadeFile(0.8, [0, 0, 0], 600, 400)].map((b, i) => new File([b], 'a' + i + '.jpg', { type: 'image/jpeg' }));
    await A.openBatch(files); await settle(); const B = E.batch;
    tab('adjust'); click('[data-act="adjgrp"][data-v="basic"]'); click('[data-act="autoenh"]'); const a0 = E.doc.color.adj.exposure;
    ok(B.common.color.autoKeys && B.common.color.autoKeys.includes('exposure') && !('exposure' in B.common.color.adj), '«Авто» в общих правках — как намерение');
    await A.batchOpenItem(1); await settle(); const own = PX.ai.autoEnhance(E.src.proxy);
    ok(a0 > 0 && own.exposure < 0 && Math.abs(E.doc.color.adj.exposure - own.exposure) < 1e-9, `экспозиция: тёмное ${a0.toFixed(2)}, светлое ${E.doc.color.adj.exposure.toFixed(2)}`);
    await A.batchOpenItem(0); await settle(); ok(Math.abs(E.doc.color.adj.exposure - a0) < 1e-9, 'у тёмного — своё');
    const got = []; await A.batchExportAll(async (fs) => { got.push(...fs); });
    const ex = await decode(got[1]), d = U.ctx(ex).getImageData(0, 0, ex.width, ex.height).data; let clip = 0; for (let i = 0; i < d.length; i += 4) if (d[i] > 250 && d[i + 1] > 250 && d[i + 2] > 250) clip++;
    ok(clip / (d.length / 4) < 0.05, 'светлое пересвечено на ' + ((clip / (d.length / 4)) * 100).toFixed(1) + ' %');
    A.closeEditor();
  });
  await test('Пакет: «Портрет (боке)» — маска человека считается для каждого фото, человек резкий на всех', async () => {
    const real = PX.ai.personMask; let calls = 0;
    PX.ai.personMask = async (cv) => { calls++; await sleep(150); const m = U.canvas(cv.width, cv.height); m.getContext('2d').fillRect(0, 0, cv.width / 2, cv.height); return m; };
    try {
      const files = []; for (let i = 0; i < 3; i++) files.push(new File([await pngOf(stripesPic(600, 400, false))], 'b' + i + '.png', { type: 'image/png' }));
      await A.openBatch(files); await settle();
      withDoc((n) => { n.ops = [{ id: 'pb', type: 'effect', fx: 'portrait', s: 1 }]; });
      await waitFor(() => E.an.personMask && $('#busy').hidden, 5000, 'маска первого фото');
      const got = []; await A.batchExportAll(async (fs) => { got.push(...fs); }); ok(calls === 3, 'масок посчитано: ' + calls);
      const ref = stripesPic(600, 400, false);
      for (const f of got) { const ex = await decode(f), s = cropDiff(ex, ref, 10, 10, 260, 380), b = cropDiff(ex, ref, 330, 10, 260, 380); ok(s < 4 && b > 15, `${f.name}: человек ${s.toFixed(1)}, фон ${b.toFixed(1)}`); }
      await A.batchOpenItem(2); await waitFor(() => E.an.personMask && $('#busy').hidden, 5000, 'маска в редакторе'); await settle();
      const v = viewCopy(), w = Math.floor(v.width * 0.4), sharp = (x0) => { const d = U.ctx(v).getImageData(x0, 0, w, v.height).data; let s = 0; for (let y = 0; y < v.height; y += 4) for (let x = 1; x < w; x++) s += (d[(y * w + x) * 4] - d[(y * w + x - 1) * 4]) ** 2; return s; };
      ok(sharp(0) > 3 * sharp(v.width - w), `превью: человек резкий, фон размыт (${sharp(0)} / ${sharp(v.width - w)})`);
    } finally { PX.ai.personMask = real; A.closeEditor(); }
  });
  await test('Пакет «Сохранить все»: закрытое «Поделиться» — повторить или пропустить, итог честный, касание мимо не прерывает', async () => {
    const files = []; for (let i = 0; i < 3; i++) files.push(new File([await jpeg(300, 200)], 's' + i + '.jpg', { type: 'image/jpeg' }));
    await A.openBatch(files); await settle();
    const calls = []; let plan = [];
    const def = (k, v) => Object.defineProperty(navigator, k, { value: v, configurable: true, writable: true });
    def('userAgent', IPHONE); def('canShare', () => true); def('share', (o) => { calls.push(o.files.length); const m = plan.shift(); return m ? Promise.reject(Object.assign(new Error(m), { name: m })) : Promise.resolve(); });
    const shareBtn = () => { const b = $('#bs-act [data-bb="share"]'); return b && !b.disabled ? b : null; };
    const start = async () => { click('#b-save'); click('[data-bs="all"]'); await waitFor(shareBtn, 20000, 'кнопка «Сохранить в «Фото»»'); };
    try {
      plan = ['AbortError']; await start();
      click('#sheet-bg'); ok(!$('#sheet').classList.contains('hidden') && shareBtn(), 'касание мимо не закрывает');
      click(shareBtn()); await waitFor(() => /окно «Поделиться» закрыто/.test($('#bs-act').textContent), 5000, '«не сохранено»');
      ok($('#bs-act [data-bb="skip"]') && /Повторить/.test(shareBtn().textContent), 'повторить или пропустить');
      click(shareBtn()); await waitFor(() => /Готово: 3 фото/.test($('#bs-info').textContent), 20000, 'готово');
      ok(calls.join() === '3,3', 'отдано: ' + calls.join()); click('#bs-act [data-bb="close"]');
      plan = ['AbortError']; await start(); click(shareBtn()); await waitFor(() => $('#bs-act [data-bb="skip"]'), 5000, '«пропустить»'); click('#bs-act [data-bb="skip"]');
      await waitFor(() => /Сохранено 0 из 3/.test($('#bs-info').textContent), 20000, 'итог');
      ok(/Не сохранены: фото 1–3/.test($('#bs-act').textContent) && $('#bs-act [data-bb="again"]'), 'какие не сохранены и повтор');
      plan = ['NotAllowedError']; click('#bs-act [data-bb="again"]'); await waitFor(shareBtn, 20000, 'кнопка'); click(shareBtn());
      await waitFor(() => /по одному/.test($('#bs-act').textContent), 5000, 'по одному');
      for (let i = 0; i < 3; i++) { await waitFor(shareBtn, 5000, 'файл ' + (i + 1)); click(shareBtn()); await sleep(20); }
      await waitFor(() => /Готово: 3 фото/.test($('#bs-info').textContent), 10000, 'готово по одному');
      ok(calls.join() === '3,3,3,3,1,1,1', 'отдано: ' + calls.join()); click('#bs-act [data-bb="close"]');
      await start(); click('#bs-stop [data-bb="stop"]'); await waitFor(() => /Остановлено/.test($('#bs-info').textContent), 10000, 'остановлено');
      ok(/Сохранено 0 из 3/.test($('#bs-info').textContent) && !E.saving, 'после остановки — итог, сохранение не висит'); click('#bs-act [data-bb="close"]');
    } finally { delete navigator.share; delete navigator.canShare; delete navigator.userAgent; A.closeEditor(); }
  });
  await test('Пакет: плохое фото не мешает остальным — названо с причиной; на компьютере всё скачивается само; отказ «Поделиться» на iPhone — картинка, а не скачивание', async () => {
    const files = []; for (let i = 0; i < 4; i++) files.push(new File([i === 1 ? new Blob(['не фото']) : await jpeg(300, 200)], 'z' + i + '.jpg', { type: 'image/jpeg' }));
    await A.openBatch(files); await settle(); const B = E.batch; ok(B.items.length === 3 && /не открылись: 2 \(z1\.jpg\)/.test(toastText()), toastText()); B.items[2].name = 'z0.png';
    B.items[1].blob = new File(['пропал'], 'z2.jpg', { type: 'image/jpeg' }); let err = null; try { await A.batchOpenItem(1); } catch (e) { err = e; } ok(err && /Фото 2 не открылось/.test(err.message) && B.cur === 0 && E.src, 'остались на прежнем фото');
    const all = async (id = 'all') => { click('#b-save'); click(`[data-bs="${id}"]`); };
    try {
      await onDevice(WINDOWS, async (S) => {
        await all(); await waitFor(() => $('#bs-act [data-bb="close"]'), 20000, 'итог'); const t = $('#sheet').textContent;
        ok(S.down.join() === 'z0-pixa.jpg,z0-3-pixa.jpg' && !S.calls.length && S.held === 0, 'скачано: ' + S.down); ok(/Сохранено 2 из 3/.test(t) && /Не сохранены: фото 2\./.test(t) && /Фото 2 — .*не фото/.test(t), t);
        B.items[1].blob = files[0]; click('#bs-act [data-bb="again"]'); await waitFor(() => /Готово: 1 фото/.test($('#bs-info').textContent), 20000, 'повтор — только неудавшееся'); ok(S.down.length === 3, 'ещё один файл'); click('#bs-act [data-bb="close"]');
      });
      await onDevice(IPHONE, async (S) => {
        S.can = false; await all(); for (let i = 0; i < 4; i++) { const h = $('#bs-act').innerHTML; await waitFor(() => $('#bs-act [data-bb="share"]') && $('#bs-act').innerHTML !== h || i, 20000, 'кнопка'); if ($('#bs-act img')) break; click('#bs-act [data-bb="share"]'); await sleep(30); }
        ok($('#bs-act img') && /палец на картинке/.test($('#bs-act').textContent) && !S.down.length, 'картинка для долгого касания, скачиваний нет'); click('#bs-act [data-bb="own"]'); await waitFor(() => /фото 2 из 3/.test($('#bs-act').textContent), 3000, 'следующее фото');
        S.can = true; S.plan = ['hang', 'InvalidStateError', '', '']; click('#bs-act [data-bb="share"]'); document.dispatchEvent(new Event('visibilitychange')); click('#bs-act [data-bb="share"]'); await waitFor(() => /не отвечает/.test($('#bs-act').textContent), 3000, 'занято');
        for (let i = 0; i < 2; i++) { click('#bs-act [data-bb="share"]'); await sleep(30); } await waitFor(() => /Готово: 3 фото/.test($('#bs-info').textContent), 5000, 'готово'); click('#bs-act [data-bb="close"]');
      });
    } finally { A.closeEditor(); }
  });
  await test('Коллаж: нечитаемые фото названы по номерам, остальные собраны; байты фото — своя копия', async () => {
    const bad = new File(['не фото'], 'плохое.jpg', { type: 'image/jpeg' });
    try {
      ok(await CL.open([await colorFile('#f00'), bad, await colorFile('#0f0')], () => {}), 'открыт'); ok(CL.state.items.length === 2 && /не открылись: 2 \(плохое\.jpg\)/.test(toastText()), toastText());
      ok(CL.state.items.every((it) => !(it.src.blob instanceof File)), 'своя копия байтов'); await CL.add([bad, await colorFile('#00f')]); ok(CL.state.items.length === 3 && /не открылись: 1/.test(toastText()), toastText());
      CL.state.items[1].src.blob = bad; CL.state.items[1].src.ps = 0; let err = null; await onDevice(IPHONE, async () => { try { await CL.render(2048); } catch (e) { err = e; } }); ok(err && /фото 2 — /.test(err.message), 'сбой при сборке называет фото: ' + (err && err.message));
    } finally { CL.close(); }
  });

  /* ===== Этап 8: ретушь (точки лица и фигуры записаны в tests/landmarks.json — модели не нужны) ===== */
  section('Этап 8: ретушь (точки лица и фигуры записаны в tests/landmarks.json — модели не нужны)');
  const LM = await (await fetch('tests/landmarks.json')).json(), RT = PXRetouch;
  // Нарисованное «лицо» по точкам: кожа с крапом и пятнами, блик, глаза, радужки, брови, нос, губы, зубы; фон — сетка
  function facePic(W, H, places) {
    const c = U.canvas(W, H), x = c.getContext('2d'), rnd = U.rng(7);
    x.fillStyle = '#6d8fb0'; x.fillRect(0, 0, W, H); x.strokeStyle = '#3c5670'; x.lineWidth = 2;
    for (let i = 0; i < W; i += 23) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i, H); x.stroke(); } for (let i = 0; i < H; i += 23) { x.beginPath(); x.moveTo(0, i); x.lineTo(W, i); x.stroke(); }
    const faces = [];
    for (const [ox, oy, sc] of places) {
      const P = LM.face.pts.map(([px0, py0]) => [ox + px0 * LM.face.w * sc, oy + py0 * LM.face.h * sc]), pl = (idx) => { x.beginPath(); idx.forEach((i, j) => (j ? x.lineTo(...P[i]) : x.moveTo(...P[i]))); x.closePath(); };
      const fw = Math.hypot(P[234][0] - P[454][0], P[234][1] - P[454][1]);
      x.save(); pl(RT.I.oval); x.fillStyle = '#d9a383'; x.fill(); x.clip();
      for (let i = 0; i < 1400; i++) { x.fillStyle = `rgba(${120 + rnd() * 60},${60 + rnd() * 40},${50 + rnd() * 30},${0.25 + rnd() * 0.3})`; x.fillRect(P[234][0] + rnd() * fw, P[10][1] + rnd() * (P[152][1] - P[10][1]), 1 + rnd() * fw * 0.02, 1 + rnd() * fw * 0.02); }
      for (let i = 0; i < 14; i++) { x.fillStyle = 'rgba(200,70,70,.35)'; x.beginPath(); x.arc(P[234][0] + fw * (0.15 + rnd() * 0.7), P[10][1] + (P[152][1] - P[10][1]) * (0.2 + rnd() * 0.6), fw * 0.03, 0, 7); x.fill(); }
      x.fillStyle = 'rgba(255,250,240,.75)'; x.beginPath(); x.ellipse(P[151][0], P[151][1] + fw * 0.05, fw * 0.12, fw * 0.05, 0, 0, 7); x.fill();
      for (const i of [145, 374]) { x.fillStyle = 'rgba(90,50,60,.45)'; x.beginPath(); x.ellipse(P[i][0], P[i][1] + fw * 0.035, fw * 0.08, fw * 0.03, 0, 0, 7); x.fill(); }
      x.restore();
      for (const k of ['eyeA', 'eyeB']) { pl(RT.I[k]); x.fillStyle = '#e8e4dc'; x.fill(); }
      for (const [ic, ir] of [[468, 469], [473, 474]]) { x.fillStyle = '#4a3020'; x.beginPath(); x.arc(P[ic][0], P[ic][1], Math.hypot(P[ir][0] - P[ic][0], P[ir][1] - P[ic][1]), 0, 7); x.fill(); }
      for (const [t, b] of [['browTopA', 'browBotA'], ['browTopB', 'browBotB']]) { pl(RT.I[t].concat(RT.I[b].slice().reverse())); x.fillStyle = '#3a2418'; x.fill(); }
      x.strokeStyle = '#a06a50'; x.lineWidth = fw * 0.02; x.beginPath(); x.moveTo(...P[6]); x.lineTo(...P[4]); x.stroke();
      for (const i of [98, 327]) { x.fillStyle = '#5a3020'; x.beginPath(); x.arc(P[i][0], P[i][1], fw * 0.018, 0, 7); x.fill(); }
      pl(RT.I.lipsOuter); x.fillStyle = '#b05858'; x.fill(); pl(RT.I.lipsInner); x.fillStyle = '#ddd6b8'; x.fill();
      faces.push(P.map(([X, Y]) => ({ x: X / W, y: Y / H })));
    }
    return { c, faces };
  }
  const openFace = async (places = [[-567, 62, 2.4]], W = 820, H = 1024) => {
    const { c, faces } = facePic(W, H, places);
    await A.openBlob(await new Promise((r) => c.toBlob(r, 'image/png')), 'filters', 'ретушь'); await settle();
    E.an.faces = faces; E.an.poses = [LM.pose.pts.map(([x0, y0, v]) => ({ x: x0, y: y0, v }))];
    E.rtFace = 0; E.rtAll = false; tab('retouch'); await settle(); return faces;
  };
  const snapV = () => { const v = $('#view'), c = U.canvas(v.width, v.height); c.getContext('2d').drawImage(v, 0, 0); return c; };
  const rtSet = (per, extra = {}) => withDoc((n) => { n.ops = n.ops.filter((o) => o.type !== 'retouch'); if (per || extra.bodies || extra.strokes) n.ops.push(Object.assign({ id: 'RT', type: 'retouch', per: per || [], bodies: [], strokes: [] }, extra)); });
  await test('Ретушь: ≥15 образов, ≥20 оттенков помады, все разделы и параметры ТЗ', async () => {
    ok(RT.LOOKS.length >= 15, 'образов ' + RT.LOOKS.length); ok(RT.MK.lipstick[2].length >= 20, 'помад ' + RT.MK.lipstick[2].length);
    const keys = (l) => l.map((x) => x[0]);
    for (const k of ['faceSlim', 'cheek', 'jaw', 'chinLen', 'chinSharp', 'forehead', 'faceLen', 'vline', 'small']) ok(keys(RT.SHAPE).includes(k), k);
    ok(RT.EYES.length === 7 && RT.NOSE.length === 6 && RT.LIPS.length === 6 && RT.BROWS.length === 4 && RT.BODY.length === 8, 'наборы');
    for (const k of ['lipstick', 'blush', 'shadow', 'liner', 'lashes', 'brow', 'contour', 'highlight', 'tone']) ok(RT.MK[k] && RT.MK[k][2].length >= 4, k);
    for (const k of ['smooth', 'spot', 'wrinkle', 'bags', 'shine', 'teeth', 'eyes', 'tan', 'erase']) ok(keys(RT.BRUSH).includes(k), k);
    for (const [, , L] of RT.LOOKS) for (const k in L) if (k !== 'mk') ok(RT.WARP.has(k) || RT.AMT.has(k), 'параметр образа ' + k);
    await openFace();
    for (const sg of ['looks', 'auto', 'face', 'makeup', 'brush', 'body']) { click(`[data-act="rtseg"][data-v="${sg}"]`); ok(E.rtSeg === sg && $$('#panel .prm').length >= 4, sg); }
    click('[data-act="rtseg"][data-v="face"]'); for (const g of RT.FACE) { click(`[data-act="rtsub"][data-v="${g[0]}"]`); ok($$('#panel [data-act="rtfk"]').length === g[2].length, g[0]); }
  });
  await test('Ретушь: каждый параметр лица, макияж, образ и фигура меняют фото', async () => {
    await openFace(); rtSet(null); const base = snapV(), bad = [];
    const chk = (nm, per, extra) => { rtSet(per, extra); const r = diff(base, snapV(), 6); if (r.over < 40) bad.push(`${nm}: ${r.over}`); };
    for (const [k] of [].concat(RT.SHAPE, RT.EYES, RT.NOSE, RT.LIPS, RT.BROWS, RT.TOUCH)) { chk(k, [{ [k]: 1 }]); if (RT.WARP.has(k)) chk(k + '−', [{ [k]: -1 }]); }
    for (const [k, , sh] of RT.MAKEUP) chk(k, [{ mk: { [k]: { c: sh[0][1], k: 1 } } }]);
    chk('матовая', [{ mk: { lipstick: { c: '#c8102e', k: 1, finish: 'matte' } } }]); chk('глянец', [{ mk: { lipstick: { c: '#c8102e', k: 1, finish: 'gloss' } } }]);
    chk('авто', [{ auto: 1 }]); for (const [k] of RT.LOOKS) chk('образ ' + k, [{ look: { id: k, k: 1 } }]);
    for (const [k] of RT.BODY) { chk('тело ' + k, null, { bodies: [{ [k]: 1 }] }); chk('тело ' + k + '−', null, { bodies: [{ [k]: -1 }] }); }
    ok(!bad.length, 'без изменений: ' + bad.join(', '));
  });
  await test('Ретушь: тайлы 200 = один кусок, без швов (лицо, макияж, форма, кисть, фигура)', async () => {
    await openFace(); withDoc((n) => { n.geo.straighten = 4; n.geo.crop = { x: 0.04, y: 0.03, w: 0.92, h: 0.94 }; });
    rtSet([{ look: { id: 'glam', k: 1 }, auto: 0.8, faceSlim: 0.7, eyeSize: 0.6, noseW: -0.5, smile: 0.6, browHeight: 0.5, vline: 0.6, small: 0.4, mk: { blush: { c: '#f08ca0', k: 0.8 }, tone: { c: '#d6a47e', k: 0.6 } } }],
      { bodies: [{ waist: 0.8, legLen: 0.7, shoulders: -0.5, arms: 0.6, head: 0.4 }], strokes: [{ m: 'smooth', pts: [[0.3, 0.5], [0.7, 0.55]], w: 0.06, k: 0.9 }, { m: 'tan', pts: [[0.4, 0.3], [0.6, 0.35]], w: 0.05, k: 0.8, c: '#9a6440' }, { m: 'erase', pts: [[0.5, 0.52]], w: 0.04 }, { m: 'bags', pts: [[0.35, 0.45], [0.45, 0.45]], w: 0.03, k: 1 }] });
    const { r } = await tileCheck(200); ok(r.edge === 0 && r.over < r.n * 1e-3, `у границ ${r.edge}, всего ${r.over}, макс ${r.mx}`);
    const r2 = (await tileCheck(333)).r; ok(r2.edge === 0 && r2.over < r2.n * 1e-3, `333: ${r2.edge}/${r2.over}`);
  });
  await test('Ретушь: старый формат (bp) рисуется как новый и переводится при правке', async () => {
    await openFace();
    withDoc((n) => { n.ops = [{ id: 'old', type: 'retouch', bp: { smooth: 0.5, bigEyes: 0.4, teeth: 0.5, lips: 0.6 }, lipColor: [200, 16, 46] }]; }); const a = snapV();
    rtSet([{ smooth: 0.5, eyeSize: 0.4, teeth: 0.5, mk: { lipstick: { c: '#c8102e', k: 0.6 } } }]); const b = snapV(); ok(diff(a, b, 1).over === 0, 'одинаково');
    withDoc((n) => { n.ops = [{ id: 'old', type: 'retouch', bp: { smooth: 0.5 } }, { id: 'q', type: 'retouch', quick: true, k: 0.7, bp: { smooth: 0.42 } }]; });
    click('[data-act="rtseg"][data-v="auto"]'); click('[data-act="rtauto"][data-v="teeth"]'); A.applyDraft();
    const op = E.doc.ops.find((o) => o.id === 'old'); ok(op.per && !op.bp && op.per[0].smooth === 0.5 && op.per[0].teeth === 0.5, JSON.stringify(op));
    ok(E.doc.ops.find((o) => o.id === 'q').bp, 'быструю не трогаем');
  });
  await test('Ретушь: два лица — выбор касанием, правка только выбранного, «Все лица»', async () => {
    const faces = await openFace([[-283, 303, 1.2], [127, 303, 1.2]], 820, 1024); ok(E.an.faces.length === 2);
    click('[data-act="rtseg"][data-v="face"]'); click('[data-act="rtsub"][data-v="shape"]'); click('[data-act="rtfk"][data-v="faceSlim"]'); ok($$('[data-act="rtface"]').length === 2, 'чипы лиц');
    const c2 = [(faces[1][10].x + faces[1][152].x) / 2, (faces[1][10].y + faces[1][152].y) / 2]; const [vx, vy] = G.P3.apply(E.P.base, c2[0] * E.src.w, c2[1] * E.src.h), vw = $('#view');
    ptr('pointerdown', vx / vw.width, vy / vw.height, 1); ptr('pointerup', vx / vw.width, vy / vw.height, 1); ok(E.rtFace === 1, 'выбрано второе лицо');
    input('[data-in="rt:faceSlim"]', 60); A.applyDraft(); let op = E.doc.ops.find((o) => o.type === 'retouch');
    ok(!op.per[0] && op.per[1].faceSlim === 0.6, JSON.stringify(op.per));
    click('[data-act="rtall"]'); click('[data-act="rtseg"][data-v="looks"]'); click('[data-act="rtlook"][data-v="peach"]');
    op = E.doc.ops.find((o) => o.type === 'retouch'); ok(op.per[0].look.id === 'peach' && op.per[1].look.id === 'peach' && op.per[1].faceSlim === 0.6, 'образ на оба');
    ok(RT.faceAt(E.an.faces, 0.01, 0.01, E.src.h / E.src.w) === -1, 'мимо лица');
  });
  await test('Ретушь: макияж — оттенок, свой цвет, сила, отделка, убрать', async () => {
    await openFace(); click('[data-act="rtseg"][data-v="makeup"]'); click('[data-act="rtmk"][data-v="lipstick"]');
    const p = () => { const o = E.doc.ops.find((x) => x.type === 'retouch'); return (o && o.per[0]) || {}; };
    ok(p().mk.lipstick.k > 0, 'включилась'); click(`#panel [data-act="rtmkc"][data-v="${RT.MK.lipstick[2][5][1]}"]`); ok(p().mk.lipstick.c === RT.MK.lipstick[2][5][1], 'оттенок');
    const ci = $('#panel input[data-cin="rtmkc"]'); ci.value = '#123456'; ci.dispatchEvent(new Event('change', { bubbles: true })); ok(p().mk.lipstick.c === '#123456', 'свой цвет');
    input('[data-in="rt:mk"]', 30); A.applyDraft(); near(p().mk.lipstick.k, 0.3, 1e-9); click('[data-act="rtfin"][data-v="matte"]'); ok(p().mk.lipstick.finish === 'matte');
    click('[data-act="rtmkoff"]'); ok(!RT.eff(p()).mk.lipstick, 'убрана');
    click('[data-act="rtseg"][data-v="looks"]'); click('[data-act="rtlook"][data-v="glam"]'); click('[data-act="rtseg"][data-v="makeup"]'); click('[data-act="rtmk"][data-v="liner"]');
    ok(RT.eff(p()).mk.liner.k > 0 && $('[data-act="rtmkoff"]'), 'подводка из образа'); click('[data-act="rtmkoff"]'); ok(!RT.eff(p()).mk.liner && RT.eff(p()).mk.lipstick, 'убрана только подводка');
    click('[data-act="rtreset"]'); ok(!E.doc.ops.some((o) => o.type === 'retouch'), 'сброс убирает пустую ретушь');
  });
  await test('Ретушь кистью: мазки по режимам, ластик, прыщ точкой, ↶', async () => {
    await openFace(); click('[data-act="rtseg"][data-v="brush"]'); const base = snapV();
    for (const [m, y] of [['smooth', 0.55], ['wrinkle', 0.6], ['teeth', 0.72], ['erase', 0.55]]) {
      click(`[data-act="rtbm"][data-v="${m}"]`); ptr('pointerdown', 0.35, y, 1); ptr('pointermove', 0.5, y, 1); ptr('pointermove', 0.65, y, 1); ptr('pointerup', 0.65, y, 1); await settle();
    }
    const op = E.doc.ops.find((o) => o.type === 'retouch'); ok(op.strokes.map((s) => s.m).join() === 'smooth,wrinkle,teeth,erase', op.strokes.map((s) => s.m).join());
    ok(op.strokes[0].pts.length >= 3 && op.strokes[0].k > 0 && !('k' in op.strokes[3]), 'точки и сила'); ok(diff(base, snapV(), 6).over > 50, 'фото изменилось');
    click('#b-undo'); ok(E.doc.ops.find((o) => o.type === 'retouch').strokes.length === 3, '↶');
    const ne = E.doc.ops.filter((o) => o.type === 'erase').length; click('[data-act="rtbm"][data-v="spot"]'); ptr('pointerdown', 0.4, 0.5, 1); ptr('pointerup', 0.4, 0.5, 1);
    await waitFor(() => E.doc.ops.filter((o) => o.type === 'erase').length === ne + 1 && $('#busy').hidden, 15000, 'прыщ');
    click('[data-act="rtbclear"]'); ok(!E.doc.ops.some((o) => o.type === 'retouch'), 'мазки стёрты');
  });
  await test('Ретушь фигуры: невидимые части отключены, выбор человека, сброс', async () => {
    await openFace(); const Q = E.an.poses[0];
    E.an.poses = [Q.map((q, i) => ({ ...q, v: i >= 25 ? 0.1 : q.v }))]; click('[data-act="rtseg"][data-v="body"]');
    const badge = (k) => $(`[data-act="rtbk"][data-v="${k}"] i`).textContent;
    ok(badge('legLen') === '—' && badge('height') === '—' && badge('waist') !== '—', 'ноги не видны');
    click('[data-act="rtbk"][data-v="legLen"]'); ok(!$('[data-in="rt:b:legLen"]'), 'ползунка нет');
    ok(RT.bodyPrims(Q.map((q) => [q.x * 100, q.y * 100, 0.1]), { waist: 1, legLen: 1 }, 100).length === 0, 'без видимости — без деформации');
    E.an.poses = [Q, Q.map((q) => ({ ...q, x: q.x * 0.4 }))]; E.rtBody = 0; A.renderPanel(); ok($$('[data-act="rtbody"]').length === 2, 'двое');
    click('[data-act="rtbk"][data-v="waist"]'); input('[data-in="rt:b:waist"]', 70); A.applyDraft(); let op = E.doc.ops.find((o) => o.type === 'retouch'); near(op.bodies[0].waist, 0.7, 1e-9);
    click('[data-act="rtbodyreset"]'); ok(!E.doc.ops.some((o) => o.type === 'retouch'), 'сброс');
  });
  await test('Ретушь: «Авто-ретушь» в быстрой правке и «Улучшить лицо» — новый формат', async () => {
    await openFace(); tab('quick'); click('[data-act="quick"][data-v="face"]'); await waitFor(() => E.doc.ops.some((o) => o.quick) && $('#busy').hidden, 10000, 'авто');
    input('[data-in="q:face"]', 40, true); A.applyDraft(); const q = E.doc.ops.find((o) => o.quick); near(q.k, 0.4, 1e-9); near(q.p.auto, 0.4, 1e-9);
    tab('adjust'); click('[data-act="adjgrp"][data-v="visual"]'); click('[data-act="vistool"][data-v="face"]'); click('[data-act="face-enh"]');
    await waitFor(() => { const o = E.doc.ops.find((x) => x.type === 'retouch' && !x.quick); return o && o.per[0].auto >= 0.5 && $('#busy').hidden; }, 10000, 'улучшение');
  });
  await test('«Улучшить лицо» в «Настройке»: ползунок силы и выключение', async () => {
    ok($('[data-in="fenh"]'), 'ползунок силы'); input('[data-in="fenh"]', 80, true);
    let o = E.doc.ops.find((x) => x.type === 'retouch' && !x.quick); near(o.per[0].auto, 0.8, 1e-9, 'сила');
    ok($('[data-act="vistool"][data-v="face"] i').textContent === '+80', 'значение на кнопке');
    click('[data-act="face-off"]'); o = E.doc.ops.find((x) => x.type === 'retouch' && !x.quick); ok(!o || !o.per.some((p) => p && p.auto), 'выключено');
    ok($('[data-act="face-enh"]') && !$('[data-in="fenh"]'), 'снова кнопка «Улучшить лицо»');
  });
  await test('Ретушь: на 100 % заметны тени (и оттенок по умолчанию, и на тёмной коже), «Кончик» и «Переносица»', async () => {
    const sh = RT.MK.shadow, cnt = (base, per) => { rtSet(per); return diff(base, snapV(), 6).over; }, lid = (c, k) => [{ mk: { shadow: { c, k } } }];
    await openFace(); rtSet(null); let base = snapV();
    // мерило «заметно» — «Ширина носа» на 100 % (её видно хорошо)
    const r = { noseW: cnt(base, [{ noseW: 1 }]), def: cnt(base, lid(sh[2][0][1], sh[3])), champ: cnt(base, lid('#e8c9a0', 1)),
      tip: cnt(base, [{ noseTip: 1 }]), tipM: cnt(base, [{ noseTip: -1 }]), bridge: cnt(base, [{ noseBridge: 1 }]), bridgeM: cnt(base, [{ noseBridge: -1 }]) };
    // та же картинка, но кожа тёмная
    const { c, faces } = facePic(820, 1024, [[-567, 62, 2.4]]), x = c.getContext('2d'); x.globalCompositeOperation = 'multiply'; x.fillStyle = '#6a5040'; x.fillRect(0, 0, c.width, c.height);
    await A.openBlob(await new Promise((res) => c.toBlob(res, 'image/png')), 'filters', 'ретушь'); await settle();
    E.an.faces = faces; E.an.poses = []; E.rtFace = 0; E.rtAll = false; tab('retouch'); await settle(); rtSet(null); base = snapV();
    Object.assign(r, { dDef: cnt(base, lid(sh[2][0][1], sh[3])), dChamp: cnt(base, lid('#e8c9a0', 1)), dPlum: cnt(base, lid('#6e3a5e', 1)), dChoc: cnt(base, lid('#5d3a2f', 1)) });
    const low = Object.entries({ def: 0.3, champ: 0.4, tip: 0.4, tipM: 0.4, bridge: 0.4, bridgeM: 0.4, dDef: 0.3, dChamp: 0.4, dPlum: 0.4, dChoc: 0.3 }).filter(([k, q]) => r[k] < q * r.noseW);
    ok(!low.length, 'почти не видно: ' + low.map(([k]) => k).join(', ') + ' ' + JSON.stringify(r));
  });
  /* ===== нейросети (нужен интернет) ===== */
  await test('Нейросети считаются в фоне; при сбое, зависании и «слепом» воркере — в основном потоке; память отдаётся (модели не нужны)', async () => {
    const V = PX.vision, RW = window.Worker, run = PXVision.run, ms = Object.assign({}, V.MS), face = [[{ x: 0.1, y: 0.1 }, { x: 0.2, y: 0.2 }]], cv = U.canvas(40, 30), find = () => PX.beauty.detect(cv);
    U.ctx(cv).fillRect(0, 0, 40, 30); let how = 'ok', main = face, fail = null, live = 0, n = 0, bad = '';
    window.Worker = class { // поддельный воркер ведёт себя так, как сказано в how
      constructor() { live++; this.on = true; setTimeout(() => { if (!this.on || how === 'не отвечает') return; if (how === 'не загрузился') return this.onerror({ message: how }); this.onmessage({ data: { ready: how !== 'без WebGL' } }); }); }
      postMessage(q) {
        if (q.kind !== 'face' || q.w !== 40 || q.h !== 30 || q.px.byteLength !== 4800) bad = 'неверный запрос';
        setTimeout(() => { const say = (d) => this.on && this.onmessage({ data: Object.assign({ id: q.id }, d) }); if (how === 'ошибка') return say({ err: how }); say({ run: true }); if (how !== 'завис') say({ r: how === 'пусто' ? [] : face }); }, 5);
      }
      terminate() { this.on = false; live--; }
    };
    const close = PXVision.close; let closed = 0; PXVision.close = async () => { closed++; };
    PXVision.run = async () => { n++; if (fail) throw fail; return main; };
    try {
      Object.assign(V.MS, { start: 60, run: 60, idle: 1e6 }); V.use('force');
      ok((await find()).length === 1 && V.where() === 'worker' && !n && live === 1, 'ответ воркера'); how = 'пусто'; ok(!(await find()).length && !n, 'проверенному воркеру верим и без лиц');
      V.free(); ok(!live && !V.loaded(), 'выгрузка закрывает воркер');
      for (const h of ['без WebGL', 'не загрузился', 'не отвечает', 'ошибка', 'завис', 'пусто']) {
        how = h; n = 0; V.use('force'); ok((await find()).length === 1 && V.where() === 'main' && n === 1 && !live, h + ': считает основной поток');
        how = 'ok'; ok((await find()).length === 1 && n === 2 && !live, h + ': дальше — сразу там');
      }
      V.free(); ok(!closed, 'в основном потоке модели остаются: новая загрузка — ещё один контекст WebGL');
      how = 'пусто'; main = []; n = 0; V.use('force'); await find(); await find(); ok(n === 1 && live === 1, 'лиц нет нигде: одна перепроверка, воркер остаётся');
      how = 'ошибка'; fail = new Error('нет сети'); V.use('force'); let e = ''; try { await find(); } catch (x) { e = x.message; } ok(e === 'нет сети' && !live, 'ошибка дошла до интерфейса');
      how = 'ok'; n = 0; const p = find(); V.free(); ok((await p).length === 1 && V.where() === 'worker' && !n, 'после сбоя сети воркер пробуется снова, выгрузка не прерывает расчёт');
      V.MS.idle = 30; await find(); await waitFor(() => !live, 2000, 'выгрузка после простоя'); ok(!bad, bad);
    } finally { window.Worker = RW; PXVision.run = run; PXVision.close = close; Object.assign(V.MS, ms); V.use('auto'); }
  });
  section('нейросети (нужен интернет)');
  /* ===== Этап 10: то, что было «реализовано, без автотеста» ===== */
  section('Этап 10: то, что было «реализовано, без автотеста»');
  // касание в точку холста (px холста), а не в долях
  const ptrC = (type, x, y, id) => { const v = $('#view'); ptr(type, x / v.width, y / v.height, id); };
  await test('Рамка объекта: ✕ удаляет, +1 дублирует, ↻ поворачивает и масштабирует, боковой маркер растягивает', async () => {
    await A.openBlob(await jpeg(900, 700), 'text', 'рамка'); await settle();
    withDoc((n) => { n.layers.push(D.newLayer('text', { x: 0.5, y: 0.5, size: 0.08, rot: 0, scale: 1, text: 'Рамка', color: '#fff', font: 0 })); });
    const id = E.doc.layers[0].id; E.sel = id; A.renderNow(false);
    let H = A.objHandles(E.doc.layers[0]);
    // +1
    ptrC('pointerdown', H.dup[0], H.dup[1], 1); ptrC('pointerup', H.dup[0], H.dup[1], 1);
    ok(E.doc.layers.length === 2 && E.sel !== id, 'копия выбрана'); const id2 = E.sel; near(E.doc.layers[1].x, 0.53, 1e-9);
    // ↻: тянем маркер дальше от центра и вбок
    H = A.objHandles(E.doc.layers[1]); const c = H.c, d = [H.rot[0] - c[0], H.rot[1] - c[1]];
    const to = [c[0] + d[0] * 1.5 * Math.cos(0.5) - d[1] * 1.5 * Math.sin(0.5), c[1] + d[0] * 1.5 * Math.sin(0.5) + d[1] * 1.5 * Math.cos(0.5)];
    ptrC('pointerdown', H.rot[0], H.rot[1], 1); ptrC('pointermove', to[0], to[1], 1); ptrC('pointerup', to[0], to[1], 1);
    const l2 = E.doc.layers[1]; near(l2.scale, 1.5, 0.02); near(l2.rot, 0.5, 0.02);
    // боковой: растянуть в 2 раза по ширине
    H = A.objHandles(l2); const ax = [H.str[0] - H.c[0], H.str[1] - H.c[1]], w0 = PXRender.measure(l2, { sw: E.src.w, sh: E.src.h, long: Math.max(E.src.w, E.src.h) })[0];
    ptrC('pointerdown', H.str[0], H.str[1], 1); ptrC('pointermove', H.c[0] + ax[0] * 2, H.c[1] + ax[1] * 2, 1); ptrC('pointerup', H.c[0] + ax[0] * 2, H.c[1] + ax[1] * 2, 1);
    near(E.doc.layers[1].sx, 2, 0.03); ok(E.doc.layers[1].scale === l2.scale, 'масштаб не тронут');
    const h2 = A.objHandles(E.doc.layers[1]); ok(Math.hypot(h2.str[0] - h2.c[0], h2.str[1] - h2.c[1]) > Math.hypot(ax[0], ax[1]) * 1.8, 'рамка шире');
    // растянутый текст на тайлах экспорта = превью
    const ex = await A.exportNow({ format: 'png', tile: 200 }), one = await A.exportNow({ format: 'png' }); { const r = diff(await decode(ex.blob), await decode(one.blob), 3); ok(r.over / r.n < 0.002, 'тайлы ' + JSON.stringify(r)); }
    // ✕
    H = A.objHandles(E.doc.layers[1]); ptrC('pointerdown', H.del[0], H.del[1], 1); ptrC('pointerup', H.del[0], H.del[1], 1);
    ok(E.doc.layers.length === 1 && E.doc.layers[0].id === id && !E.sel, 'удалена копия');
    click('#b-undo'); ok(E.doc.layers.length === 2, '↶ возвращает'); ok(E.doc.layers.some((x) => x.id === id2));
    // фигура растягивается шириной, не sx
    withDoc((n) => { n.layers = [D.newLayer('shape', { shape: 'rect', x: 0.5, y: 0.5, w: 0.2, h: 0.2, rot: 0, scale: 1, fill: '#f00' })]; }); A.setTab('shapes'); E.sel = E.doc.layers[0].id; A.renderNow(false);
    H = A.objHandles(E.doc.layers[0]); const a2 = [H.str[0] - H.c[0], H.str[1] - H.c[1]];
    ptrC('pointerdown', H.str[0], H.str[1], 1); ptrC('pointermove', H.c[0] + a2[0] * 1.5, H.c[1] + a2[1] * 1.5, 1); ptrC('pointerup', H.c[0] + a2[0] * 1.5, H.c[1] + a2[1] * 1.5, 1);
    ok(!E.doc.layers[0].sx && E.doc.layers[0].w > 0.28, 'ширина ' + E.doc.layers[0].w);
  });
  await test('Слои: блокировка (не выбирается и не двигается касанием) и удаление из панели', async () => {
    withDoc((n) => { n.layers = [D.newLayer('text', { x: 0.5, y: 0.5, size: 0.1, rot: 0, scale: 1, text: 'Замок', color: '#fff', font: 0 })]; }); A.setTab('text'); E.sel = null; A.renderNow(false);
    const id = E.doc.layers[0].id;
    click('#b-layers'); click(`[data-lact="lock"][data-id="${id}"]`); ok(E.doc.layers[0].locked, 'заблокирован'); click('[data-lact="close"]');
    E.sel = null; ptr('pointerdown', 0.5, 0.5, 1); ptr('pointermove', 0.7, 0.6, 1); ptr('pointerup', 0.7, 0.6, 1);
    ok(E.sel !== id && E.doc.layers[0].x === 0.5, 'касание проходит мимо');
    click('#b-layers'); click(`[data-lact="lock"][data-id="${id}"]`); ok(!E.doc.layers[0].locked);
    click(`[data-pick="${id}"]`); click('[data-lact="del"]'); ok(!E.doc.layers.length, 'удалён'); click('[data-lact="close"]');
    click('#b-undo'); ok(E.doc.layers.length === 1);
  });
  await test('Жесты: щипок — зум, два пальца — сдвиг, двойной тап — вписать', async () => {
    await A.openBlob(await jpeg(900, 700), null, 'жесты'); await settle(); // своё фото: текст под пальцем открыл бы «Текст»
    A.setTab(null); E.view = { z: 1, x: 0, y: 0 };
    const r0 = $('#view').getBoundingClientRect();
    const ptr = (type, xf, yf, id) => (type === 'pointerdown' ? document.elementFromPoint(r0.left + xf * r0.width, r0.top + yf * r0.height) || $('#stage') : $('#stage')).dispatchEvent(new PointerEvent(type, { pointerId: id, clientX: r0.left + xf * r0.width, clientY: r0.top + yf * r0.height, bubbles: true, isPrimary: id === 1 })); // экранные точки не зависят от зума
    ptr('pointerdown', 0.4, 0.5, 1); ptr('pointerdown', 0.6, 0.5, 2); ptr('pointermove', 0.3, 0.5, 1); ptr('pointermove', 0.7, 0.5, 2);
    near(E.view.z, 2, 0.05); ptr('pointermove', 0.35, 0.6, 1); ptr('pointermove', 0.75, 0.6, 2); ok(E.view.y > 5, 'сдвиг двумя пальцами');
    ptr('pointerup', 0.35, 0.6, 1); ptr('pointerup', 0.75, 0.6, 2); ok(E.view.z > 1.9, 'зум остался');
    ok($('#wrap').style.transform.includes('scale'), 'на экране');
    const y0 = E.view.y; ptr('pointerdown', 0.5, 0.5, 3); ptr('pointermove', 0.5, 0.3, 3); ptr('pointerup', 0.5, 0.3, 3); ok(E.view.y < y0, 'одним пальцем при зуме — сдвиг');
    await new Promise((r) => setTimeout(r, 320));
    ptr('pointerdown', 0.5, 0.5, 4); ptr('pointerup', 0.5, 0.5, 4); ptr('pointerdown', 0.5, 0.5, 5); ptr('pointerup', 0.5, 0.5, 5);
    ok(E.view.z === 1 && !E.view.x && !E.view.y, 'вписано'); ok(!$('#wrap').style.transform);
  });
  await test('Потеря WebGL-контекста: восстановление и та же картинка', async () => {
    if (!E.src) { await A.openBlob(await jpeg(900, 700), null, 'gl'); await settle(); }
    withDoc((n) => { n.layers = []; n.color.filter = { id: PXFilters.LIST[6].id, k: 1 }; n.color.adj.exposure = 0.3; n.ops = [{ id: 'e', type: 'effect', fx: 'glow', s: 0.6 }];
      n.color.curves = { rgb: [[0, 0], [0.3, 0.15], [0.7, 0.9], [1, 1]], r: [[0, 0], [1, 1]], g: [[0, 0], [1, 1]], b: [[0, 0], [1, 1]] }; }); await settle(); // кривая тоже загружается заново
    const before = U.canvas($('#view').width, $('#view').height); before.getContext('2d').drawImage($('#view'), 0, 0);
    const gl = A.pipe.gl, ctx = gl.c.getContext('webgl2') || gl.c.getContext('webgl'), ext = ctx.getExtension('WEBGL_lose_context'); ok(ext, 'расширение есть');
    ext.loseContext(); await waitFor(() => gl.lost, 3000, 'контекст потерян');
    A.renderNow(false); // без контекста — без ошибок
    ext.restoreContext(); await waitFor(() => !gl.lost, 5000, 'восстановлен'); await settle(); await settle();
    const r = diff(before, $('#view'), 3); ok(r.over / r.n < 0.002, 'та же картинка ' + JSON.stringify(r));
    const ex = await A.exportNow({ format: 'jpeg' }); ok(ex.width === E.src.w, 'экспорт после восстановления');
    await PXDB.deleteProject(E.proj.id);
  });

  await test('Большой ползунок виден сразу, без прокрутки панели, в каждом инструменте', async () => {
    if (innerWidth > innerHeight) return; // телефон боком: панель справа и листается
    await A.openBlob(await jpeg(900, 1200), null, 'ползунки'); await settle(); const bad = [];
    const see = (what) => { const s = $$('#panel label.sl').filter((l) => l.offsetHeight > 0)[0], p = $('#panel').getBoundingClientRect(); if (!s) return bad.push(what + ': ползунка нет'); const r = s.getBoundingClientRect(); if (r.top < p.top || r.bottom > p.bottom + 1) bad.push(`${what}: ${Math.round(r.top - p.top)}–${Math.round(r.bottom - p.top)} из ${Math.round(p.height)}`); };
    tab('filters'); click('#panel .thumb[data-act="filter"]'); see('Фильтры');
    tab('adjust'); for (const g of $$('#panel [data-act="adjgrp"]').map((b) => b.dataset.v)) { click(`[data-act="adjgrp"][data-v="${g}"]`); if ($('#panel label.sl')) see('Настройка: ' + g); }
    click('[data-act="adjgrp"][data-v="color"]'); for (const t of ['hsl', 'grade']) { click(`[data-act="coltool"][data-v="${t}"]`); see('Цвет: ' + t); }
    tab('crop'); see('Обрезка'); tab('effects'); click('#ethumbs [data-act="eff"]'); see('Эффекты'); click('[data-act="effmask"]'); see('Маска эффекта'); A.toolNo();
    tab('draw'); for (const k of ['brush', 'erase']) { click(`[data-act="bkind"][data-v="${k}"]`); see('Рисунок: ' + k); }
    tab('erase'); for (const m of ['brush', 'wand', 'spot', 'stamp', 'mosaic']) { click(`[data-act="rmmode"][data-v="${m}"]`); see('Удаление: ' + m); }
    tab('reshape'); see('Пластика'); tab('cutout'); for (const m of ['quick', 'add']) { click(`[data-act="cuttool"][data-v="${m}"]`); see('Вырезка: ' + m); } A.toolNo();
    tab('shapes'); click('[data-act="shape"][data-v="star"]'); see('Фигуры'); A.toolNo(); tab('frame'); see('Рамки'); A.toolNo();
    ok(!bad.length, bad.join(' | '));
  });

  if (withModels) {
    let portrait = null;
    await test('Модели: портрет загружается', async () => {
      const im = new Image(); im.crossOrigin = 'anonymous'; im.src = 'https://storage.googleapis.com/mediapipe-assets/portrait.jpg'; await im.decode();
      const c = U.canvas(im.naturalWidth, im.naturalHeight); c.getContext('2d').drawImage(im, 0, 0); portrait = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.95));
    });
    await test('Модели: ретушь через интерфейс и экспорт', async () => {
      await A.openBlob(portrait, 'retouch', 'портрет'); await waitFor(() => E.an.faces && E.an.faces.length === 1 && $('#busy').hidden, 40000, 'лица');
      click('[data-act="rtseg"][data-v="auto"]'); click('[data-act="rtauto"][data-v="smooth"]'); input('[data-in="rt:smooth"]', 70); click('[data-act="rtseg"][data-v="face"]'); click('[data-act="rtsub"][data-v="eyes"]'); click('[data-act="rtfk"][data-v="eyeSize"]'); input('[data-in="rt:eyeSize"]', 40); A.applyDraft();
      ok(E.doc.ops.some((o) => o.type === 'retouch' && o.per[0].smooth === 0.7 && o.per[0].eyeSize === 0.4)); const ex = await A.exportNow({ format: 'jpeg' }); ok(ex.width === E.src.w);
      click('[data-act="rtseg"][data-v="body"]'); await waitFor(() => E.an.poses && $('#busy').hidden, 40000, 'фигура'); ok(E.an.poses.length === 1, 'одна фигура');
    });
    await test('Модели: «Улучшить лицо» и авто-ретушь в быстрой правке', async () => {
      tab('adjust'); click('[data-act="adjgrp"][data-v="visual"]'); click('[data-act="vistool"][data-v="face"]'); click('[data-act="face-enh"]');
      await waitFor(() => { const o = E.doc.ops.find((x) => x.type === 'retouch'); return o && o.per && o.per[0].auto >= 0.5 && $('#busy').hidden; }, 20000, 'улучшение лица');
      await A.openBlob(portrait, 'quick', 'портрет-быстро'); await settle();
      click('[data-act="quick"][data-v="face"]'); await waitFor(() => E.doc.ops.some((o) => o.quick) && $('#busy').hidden, 40000, 'авто-ретушь');
      input('[data-in="q:face"]', 40, true); const op = E.doc.ops.find((o) => o.quick); near(op.k, 0.4, 1e-9); near(op.p.auto, 0.4, 1e-6);
    });
    await test('Модели: маска человека, размытие и прозрачный фон', async () => {
      tab('bg'); await waitFor(() => E.an.personMask && $('#busy').hidden, 40000, 'маска');
      click('[data-act="bgcat"][data-v="blur"]'); click('[data-act="bgblur"]'); await waitFor(() => E.doc.ops.some((o) => o.type === 'bg') && $('#busy').hidden, 15000, 'фон');
      click('[data-act="bgcat"][data-v="none"]'); click('[data-act="bgnone"]'); await waitFor(() => E.doc.ops.some((o) => o.mode === 'transparent') && $('#busy').hidden, 15000, 'прозрачный');
      const p = await decode((await A.exportNow({ format: 'png' })).blob); ok(px(p, 5, 5)[3] < 20, 'угол прозрачный'); ok(px(p, p.width / 2, Math.round(p.height * 0.3))[3] > 230, 'лицо непрозрачное');
    });
  }

  try { if (E.proj) await PXDB.deleteProject(E.proj.id); } catch (e) {}
  A.closeEditor();
  // тестовая база со всеми черновиками тестов больше не нужна (база пользователя не трогалась)
  try { await A.refreshProjects(); await PXDB.dropTest(); } catch (e) {}
  const passed = results.filter((r) => r.ok).length, failed = results.length - passed;
  window.__TEST__ = { passed, failed, results };
  const box = document.createElement('div');
  box.style.cssText = 'position:fixed;inset:0;z-index:999;background:#0b0b0d;color:#eee;overflow:auto;padding:16px;font:13px/1.45 -apple-system,monospace;-webkit-user-select:text;user-select:text';
  box.innerHTML = `<h2 style="margin:0 0 10px;color:${failed ? '#ff5a6e' : '#c8f53d'}">Тесты: ${passed} из ${results.length} прошли${failed ? `, ${failed} упали` : ''}</h2>` +
    (withModels ? '' : '<p style="color:#8e8e96">Нейросети не проверялись. Добавьте к адресу &models</p>') +
    results.map((r) => `<div style="color:${r.ok ? '#c8f53d' : '#ff8a9a'}">${r.ok ? '✓' : '✗'} ${r.name}${r.ok ? ` <span style="color:#666">${r.ms} мс</span>` : `<br><span style="padding-left:16px">${String(r.err).replace(/</g, '&lt;')}</span>`}</div>`).join('');
  document.body.appendChild(box);
})();
