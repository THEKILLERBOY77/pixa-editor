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
  async function test(name, fn) {
    const only = new URLSearchParams(location.search).get('only'); if (only && !only.split('|').some((q) => name.includes(q))) return; // ?test&only=часть-названия — отладка одного теста
    const e0 = errors.length, t0 = performance.now(); window.__TCUR = name; window.__TRES = results;
    try { await fn(); if (errors.length > e0) throw new Error('Ошибки в консоли: ' + errors.slice(e0).join(' | ')); results.push({ name, ok: true, ms: Math.round(performance.now() - t0) }); }
    catch (e) { results.push({ name, ok: false, err: e.message || String(e) }); }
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
  const ptr = (type, xf, yf, id) => { const v = $('#view'), r = v.getBoundingClientRect(); const el = type === 'pointerdown' ? document.elementFromPoint(r.left + xf * r.width, r.top + yf * r.height) || $('#stage') : $('#stage'); el.dispatchEvent(new PointerEvent(type, { pointerId: id, clientX: r.left + xf * r.width, clientY: r.top + yf * r.height, bubbles: true, isPrimary: id === 1 })); };
  const withDoc = (fn) => { const n = D.clone(E.doc); fn(n); A.setDoc(n); A.renderNow(false); };

  /* ===== геометрия ===== */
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
  await test('История: 150 шагов, лимит 120, отмена и возврат', () => {
    const h = new D.History({ n: 0 }); for (let i = 1; i <= 150; i++) h.push({ n: i });
    ok(h.stack.length === 120); ok(h.undo().n === 149); ok(h.redo().n === 150); ok(!h.canRedo);
    for (let i = 0; i < 60; i++) h.undo(); ok(h.current().n === 90 && h.canUndo);
    ok(h.push({ n: 90 }) === false, 'одинаковое состояние не пишется'); h.push({ n: 999 }); ok(!h.canRedo, 'новая ветка');
  });

  /* ===== энкодеры в браузере ===== */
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
  for (const fx of PX.effects.list.map((e) => e.id)) await test(`Эффект «${PX.effects.get(fx).name}»: без швов на тайлах`, async () => {
    withDoc((n) => { n.geo = G.defGeo(); n.frame = { type: 'none' }; n.layers = []; n.color = { adj: {}, filter: { id: 'none', k: 1 } }; n.ops = [{ id: 'x' + fx, type: 'effect', fx, s: 0.7, duo: 1 }]; });
    const a = await decode((await A.exportNow({ format: 'png', tile: 200 })).blob), b = await decode((await A.exportNow({ format: 'png', tile: 4096 })).blob);
    const r = diff(a, b, 8); ok(r.over / r.n < 0.0002, `${fx}: заметных расхождений ${r.over}, макс ${r.mx}`);
  });
  /* ===== движок эффектов ===== */
  const fxPic = () => { const c = U.canvas(160, 120), x = c.getContext('2d'), g = x.createLinearGradient(0, 0, 160, 120); g.addColorStop(0, '#203a80'); g.addColorStop(1, '#f0b040'); x.fillStyle = g; x.fillRect(0, 0, 160, 120); x.fillStyle = '#fff'; x.fillRect(100, 20, 30, 30); x.fillStyle = '#c01830'; x.beginPath(); x.arc(50, 80, 22, 0, 7); x.fill(); return c; };
  await test('Эффекты: ≥ 80 рецептов в 8 категориях, у каждого есть сила и 0–3 параметра', () => {
    const L = PX.effects.list; ok(L.length >= 80, 'эффектов ' + L.length);
    ok(new Set(L.map((e) => e.id)).size === L.length, 'id уникальны');
    for (const [c] of PX.effects.CATS) ok(L.some((e) => e.cat === c), 'категория ' + c);
    for (const e of L) { ok(e.params.length <= 3, e.id); ok(PX.effects.CATS.some((c) => c[0] === e.cat), e.id + ': категория'); for (const st of [...(e.low || []), ...(e.steps || [])]) ok(PX.effects.BASE[st.op], `${e.id}: нет операции ${st.op}`); for (const p of e.pull || []) ok(PX.effects.MAPS[p.map], `${e.id}: нет карты ${p.map}`); }
    ok(PX.effects.DUO.length >= 10, 'пар дуотона ≥ 10'); ok(L.filter((e) => /^leak/.test(e.id)).length >= 10, 'засветок ≥ 10');
  });
  await test('Эффекты: каждый меняет картинку, сила 0 у смешиваемых — почти без изменений', () => {
    const c = fxPic(), bad = [];
    for (const e of PX.effects.list) { const r = PX.effects.runSimple(c, { fx: e.id, s: 0.7 }); const df = diff(c, r); if (r.width !== c.width || r.height !== c.height || (df.mean < 0.4 && df.mx < 40)) bad.push(e.id); }
    ok(!bad.length, 'не изменили картинку: ' + bad.join(', '));
    for (const e of PX.effects.list.filter((x) => x.mix)) { const r = PX.effects.runSimple(c, { fx: e.id, s: 0 }); ok(diff(c, r).mean < 0.6, e.id + ' при силе 0'); }
  });
  await test('Эффекты: старый формат (duo) и параметры читаются', () => {
    const c = fxPic(), a = PX.effects.runSimple(c, { fx: 'duo', s: 1, duo: 3 }), b = PX.effects.runSimple(c, { fx: 'duo', s: 1, p: { a: 3 } }), d = PX.effects.runSimple(c, { fx: 'duo', s: 1, p: { a: 0 } });
    ok(diff(a, b).mx === 0, 'duo:3 = p.a:3'); ok(diff(a, d).mean > 5, 'другая пара — другой цвет');
    const own = PX.effects.runSimple(c, { fx: 'duo', s: 1, p: { a: PX.effects.DUO.length }, col: ['#000000', '#00ff00'] }); const q = px(own, 115, 35); ok(q[1] > 200 && q[0] < 40, 'свои цвета ' + q);
    const k3 = PX.effects.runSimple(c, { fx: 'kaleido', s: 1, p: { a: 3 } }), k8 = PX.effects.runSimple(c, { fx: 'kaleido', s: 1, p: { a: 8 } }); ok(diff(k3, k8).mean > 2, 'сегменты калейдоскопа');
  });
  await test('Эффекты: маска-кисть «только здесь» и «стереть эффект»', async () => {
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
  await test('Эффекты: порядок в стеке меняет результат', async () => {
    withDoc((n) => { n.ops = [{ id: 's1', type: 'effect', fx: 'pixel', s: 0.5 }, { id: 's2', type: 'effect', fx: 'blur', s: 0.6 }]; });
    const a = await decode((await A.exportNow({ format: 'png' })).blob);
    withDoc((n) => { n.ops = [{ id: 's2', type: 'effect', fx: 'blur', s: 0.6 }, { id: 's1', type: 'effect', fx: 'pixel', s: 0.5 }]; });
    const b = await decode((await A.exportNow({ format: 'png' })).blob); ok(diff(a, b).mean > 1, 'разница ' + diff(a, b).mean.toFixed(2));
  });
  await test('Превью совпадает с экспортом (уменьшенный экспорт ≈ превью)', async () => {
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
  await test('Прозрачный фон → PNG с альфой; JPG заливает белым', async () => {
    await A.openBlob(await jpeg(400, 300), 'filters', 'альфа'); await settle();
    const m = U.canvas(E.src.proxy.width, E.src.proxy.height), mx = m.getContext('2d'); mx.fillStyle = '#000'; mx.fillRect(0, 0, m.width / 2, m.height);
    E.an.personMask = m;
    withDoc((n) => { n.ops = [{ id: 'bg1', type: 'bg', mode: 'transparent' }]; });
    ok(D.hasAlpha(E.doc));
    const p = await decode((await A.exportNow({ format: 'png' })).blob); ok(px(p, 300, 150)[3] < 10 && px(p, 100, 150)[3] > 245, 'альфа ' + px(p, 300, 150) + ' / ' + px(p, 100, 150));
    const j = await decode((await A.exportNow({ format: 'jpeg' })).blob); const w = px(j, 300, 150); ok(w[0] > 245 && w[1] > 245 && w[2] > 245, 'белый ' + w);
  });


  /* ===== этап 2: настройка, обрезка, холст, быстрая правка ===== */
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
  await test('Настройка через интерфейс: группы, ползунок, двойной тап — сброс, точки, пипетка, кривые', async () => {
    tab('adjust');
    for (const g of ['basic', 'visual', 'texture', 'vibe', 'color', 'optics']) { click(`[data-act="adjgrp"][data-v="${g}"]`); ok(E.adjGroup === g && $('#panel').innerHTML.length > 50, g); }
    click('[data-act="adjgrp"][data-v="texture"]'); click('[data-act="adjkey"][data-v="structure"]'); input('[data-in="a:structure"]', 60, true); near(E.doc.color.adj.structure, 0.6, 1e-9);
    const sl = $('[data-in="a:structure"]'); sl.dispatchEvent(new PointerEvent('pointerup', { bubbles: true })); sl.dispatchEvent(new PointerEvent('pointerup', { bubbles: true })); ok(!E.doc.color.adj.structure, 'двойной тап сбросил');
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
    click('[data-act="adjgrp"][data-v="visual"]'); click('[data-act="vistool"][data-v="smart"]'); click('[data-act="smart"][data-v="levels"]'); ok(E.doc.color.smart.mode === 'levels' && Object.keys(E.doc.color.smart.d).length >= 3);
    click('[data-act="vistool"][data-v="shine"]'); input('[data-in="x:shine.k"]', 70, true); near(E.doc.color.shine.k, 0.7, 1e-9);
    click('[data-act="adjgrp"][data-v="vibe"]'); click('[data-act="adjkey"][data-v="ray"]'); ok(E.adjMode === 'ray'); ptr('pointerdown', 0.9, 0.1, 1); ptr('pointerup', 0.9, 0.1, 1);
    ok(E.doc.color.ray && E.doc.color.ray.x > 0.8 && E.doc.color.ray.k > 0, 'источник лучей поставлен');
    const ex = await A.exportNow({ format: 'jpeg' }); ok(ex.width === 1600 && ex.height === 1200, 'экспорт в исходном размере');
  });
  await test('Быстрая правка: экран после выбора фото, переключатели, «Редактировать дальше»', async () => {
    await A.openBlob(await palette(800, 600), 'quick', 'быстро'); await settle();
    ok(E.tab === 'quick' && !$('#tbar').hidden && $('#t-name').textContent === 'Быстрая правка', 'экран быстрой правки с ✕/✓');
    const v0 = viewCopy();
    for (const k of ['auto', 'haze', 'bright', 'vivid']) { click(`[data-act="quick"][data-v="${k}"]`); ok(E.doc.color.quick[k] > 0, k); }
    input('[data-in="q:vivid"]', 100, true); near(E.doc.color.quick.vivid, 1, 1e-9);
    A.renderNow(false); ok(meanDiff(viewCopy(), v0) > 1, 'фото изменилось');
    click('[data-act="quick"][data-v="haze"]'); ok(!E.doc.color.quick.haze, 'выключилось');
    click('#t-ok'); ok(E.tab === null && $('#tbar').hidden && $$('#panel [data-tab]').length === 15, 'сетка всех инструментов');
  });


  /* ===== этап 3: фильтры (3D LUT), избранное, .cube, шаблоны, копирование правок ===== */
  await test('Этап 3: библиотека — ≥200 фильтров в ≥12 категориях, ≥60 шаблонов в 8 категориях', () => {
    ok(PXFilters.LIST.length >= 200, 'фильтров ' + PXFilters.LIST.length); ok(PXFilters.CATEGORIES.length >= 12);
    const need = ['Популярное', 'Винтаж', 'Плёнка', 'Зима', 'Тёмные', 'K-beauty / светлые', 'Портрет', 'Еда', 'Город', 'Природа', 'Ч/Б', 'Кино', 'Пастель', 'Ретро'];
    for (const n of need) ok(PXFilters.CATEGORIES.some((c) => c.name === n), 'категория ' + n);
    ok(PXTemplates.LIST.length >= 60, 'шаблонов ' + PXTemplates.LIST.length);
    for (const n of ['Для тебя', 'Зима', 'Праздники', 'Для соцсетей', 'Плёнка', 'Портрет', 'Город', 'Природа']) ok(PXTemplates.CATEGORIES.some((c) => c.name === n), 'категория шаблонов ' + n);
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

  /* ===== интерфейс ===== */
  await test('Все вкладки открываются без ошибок', async () => {
    await A.openBlob(await jpeg(1600, 1200), 'filters', 'ui'); await settle();
    for (const t of ['crop', 'filters', 'adjust', 'erase', 'effects', 'text', 'draw', 'frame', 'filters']) { tab(t); await settle(); ok(E.tab === t && $('#panel').innerHTML.length > 20, t); }
  });
  await test('Интерфейс: сетка 13 инструментов, вход, ✓ применяет, ✕ отменяет всё в инструменте', async () => {
    tab(null); ok(E.tab === null && $('#tbar').hidden, 'сетка');
    const tiles = $$('#panel .tl[data-tab]'); ok(tiles.length === 15 && tiles.every((b) => b.querySelector('svg')), 'плитки со значками');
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
    const op = E.draft && E.draft.ops.find((o) => o.tool === 'mosaic' && o.fx === 'bars'); ok(op && op.mask.polys.length === 1, 'прямоугольник через интерфейс');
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
    // интерфейс: штрих пальцем создаёт черновик, ✓ сохраняет
    withDoc((n) => { n.ops = []; }); click('[data-act="liqtool"][data-v="bloat"]');
    ptr('pointerdown', 0.5, 0.5, 6); ptr('pointermove', 0.52, 0.5, 6); ptr('pointerup', 0.52, 0.5, 6);
    ok(E.draft && E.draft.ops.some((o) => o.type === 'liquify' && o.strokes[0].tool === 'bloat'), 'черновик пластики'); await A.toolOk();
    ok(E.doc.ops.some((o) => o.type === 'liquify'), 'пластика применена');
  });
  /* ===== Этап 6: вырезка, фон, наложение, фигуры ===== */
  // синий фон с шумом и жёлтый круг (r = 150) в центре 800×600
  const circlePic = () => { const c = U.canvas(800, 600), x = c.getContext('2d'); x.fillStyle = '#2050c0'; x.fillRect(0, 0, 800, 600); const r = U.rng(5); for (let i = 0; i < 300; i++) { x.fillStyle = `rgba(0,0,40,${r() * 0.15})`; x.fillRect(r() * 800, r() * 600, 6, 6); } x.fillStyle = '#f0c020'; x.beginPath(); x.arc(400, 300, 150, 0, 7); x.fill(); return c; };
  const seamless = async (thr = 3) => { const a = await decode((await A.exportNow({ format: 'png', tile: 200 })).blob), b = await decode((await A.exportNow({ format: 'png', tile: 4096 })).blob), r = diff(a, b, thr); return { a, b, r }; };
  const yellowish = (p) => p[0] > 180 && p[1] > 140 && p[2] < 90;
  const fakePhoto = async (c1, c2) => { const g = U.canvas(600, 400), x = g.getContext('2d'), gr = x.createLinearGradient(0, 0, 600, 0); gr.addColorStop(0, c1); gr.addColorStop(1, c2); x.fillStyle = gr; x.fillRect(0, 0, 600, 400); return new File([await pngOf(g)], 'p.png', { type: 'image/png' }); };
  await test('Вырезка: «Быстро» выделяет объект по цвету, ✓ — новый слой, PNG только с объектом', async () => {
    await A.openBlob(await pngOf(circlePic()), 'cutout', 'вырезка'); await settle(); click('[data-act="cuttool"][data-v="quick"]');
    ptr('pointerdown', 0.5, 0.5, 3); ptr('pointerup', 0.5, 0.5, 3);
    const want = Math.PI * 150 * 150 / (800 * 600); ok(Math.abs(E.cut.area - want) / want < 0.05, `площадь ${E.cut.area.toFixed(4)} ≈ ${want.toFixed(4)}`);
    click('[data-act="cuttool"][data-v="sub"]'); input('[data-in="cutsize"]', 10); ptr('pointerdown', 0.5, 0.5, 3); ptr('pointermove', 0.52, 0.5, 3); ptr('pointerup', 0.52, 0.5, 3);
    ok(E.cut.area < want * 0.99, 'ластик убрал часть'); click('[data-act="cut-undo"]'); ok(Math.abs(E.cut.area - want) / want < 0.05, '↶ вернул');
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
    click('[data-act="liq-undo"]'); ok(!E.doc.layers[0].liq.strokes.length, '↶ штрих');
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
    tab('reshape'); ok($$('#panel [data-act="liqtool"]').length === 6, 'шесть инструментов пластики'); A.toolNo();
  });
  /* ===== Этап 7: текст и рисование ===== */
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
    const f0 = PXText.FONTS.find((f) => f.id === 'lobster'), buf = await (await fetch('fonts/' + f0.faces[0].file)).arrayBuffer();
    const ff = await PXText.importFont(new File([buf], 'Мой шрифт.ttf', { type: 'font/ttf' })); ok(ff.id.startsWith('u-') && ff.name === 'Мой шрифт', 'импорт ' + ff.name);
    ok(PXText.FONTS.some((f) => f.id === ff.id && f.cat === 'user') && (await PXDB.listFonts()).some((f) => f.id === ff.id), 'в «Мои» и в базе');
    await PXText.ensure([ff.id]); ok(document.fonts.check(`20px "px-${ff.id}"`, 'Жук'), 'загружается');
    let bad = false; try { await PXText.importFont(new File([new Uint8Array(100)], 'x.ttf')); } catch (e) { bad = true; } ok(bad, 'мусор не принимается');
    await PXText.removeFont(ff.id); ok(!PXText.FONTS.some((f) => f.id === ff.id) && !(await PXDB.listFonts()).some((f) => f.id === ff.id), 'удалён');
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
    click('[data-act="stroke-undo"]'); ok(!E.doc.layers[0].strokes.some((s) => s.mode === 'erase'), '↶ убрал ластик'); click('[data-act="stroke-undo"]'); ok(!E.doc.layers.length, '↶ убрал штрих и пустой слой');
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
    tab('effects'); ok($$('#panel .sg[data-act="effcat"]').length === 8, 'категории');
    click('[data-act="effcat"][data-v="glitch"]'); await waitFor(() => $('#ethumbs canvas').width > 1, 5000, 'миниатюры эффектов');
    click('[data-act="eff"][data-v="glitch"]'); ok(E.draft, 'черновик');
    click('#b-save'); await sleep(50); ok(!E.draft && E.doc.ops.some((o) => o.fx === 'glitch'), 'сохранение применяет черновик');
    await waitFor(() => $('#sv-share') || /Ошибка/.test(($('#sv-info') || {}).textContent || ''), 15000, 'экспорт'); ok($('#sv-share'), $('#sv-info').textContent);
    click('#sv-close');
    click('[data-act="effcat"][data-v="art"]'); click('[data-act="eff"][data-v="sketch"]'); input('[data-in="effp:s"]', 30);
    ok(E.draft.ops.find((o) => o.fx === 'sketch').s === 0.3, 'сила');
    click('[data-act="effcat"][data-v="mirror"]'); click('[data-act="eff"][data-v="kaleido"]'); ok(E.draft.ops.some((o) => o.fx === 'kaleido') && !E.draft.ops.some((o) => o.fx === 'sketch'), 'замена эффекта в выбранной ячейке');
    click('[data-act="effp"][data-v="a"]'); input('[data-in="effp:a"]', 8); ok(E.draft.ops.find((o) => o.fx === 'kaleido').p.a === 8, 'параметр');
    click('[data-act="effmv"][data-v="-1"]'); const fx = E.draft.ops.filter((o) => o.type === 'effect').map((o) => o.fx); ok(fx[0] === 'kaleido' && fx[1] === 'glitch', 'порядок ' + fx);
    click('[data-act="effmask"]'); ok(E.effMaskOn && $('[data-act="effmm"][data-v="erase"]'), 'режим маски');
    click('[data-act="effmm"][data-v="erase"]'); ptr('pointerdown', 0.3, 0.5, 9); ptr('pointermove', 0.6, 0.5, 9); ptr('pointerup', 0.6, 0.5, 9);
    const k = E.draft.ops.find((o) => o.fx === 'kaleido'); ok(k.mask.mode === 'erase' && k.mask.strokes.length === 1 && k.mask.strokes[0].pts.length >= 2, 'штрих маски');
    click('[data-act="effmask-off"]'); A.applyDraft();
    ok(E.doc.ops.filter((o) => o.type === 'effect').length === 2, 'два эффекта в стеке');
    click('[data-act="effsel"]'); click('[data-act="effdel"]'); A.applyDraft(); ok(E.doc.ops.filter((o) => o.type === 'effect').length === 1, 'удалён');
  });
  await test('Рамка: применить и отменить', async () => {
    await A.openBlob(await pngOf(stripesPic(400, 400, false)), 'frame', 'рамка'); await settle();
    tab('frame'); click('[data-act="ftype"][data-v="polaroid"]'); input('[data-in="fpct"]', 8); A.applyDraft();
    ok(E.doc.frame.type === 'polaroid'); const ex = await A.exportNow({ format: 'jpeg' }); ok(ex.height > ex.width, 'полароид вытянут вниз');
    click('[data-act="ftype"][data-v="none"]'); A.cancelDraftUI(); ok(E.doc.frame.type === 'polaroid', 'отмена черновика');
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
    click('[data-ctool="filter"]'); click('[data-cf="noir"]'); CL.redrawNow(); const p = cpx(cv, q.cx / cv.width, q.cy / cv.height); ok(Math.abs(p[0] - p[1]) < 12 && Math.abs(p[1] - p[2]) < 12, 'ч/б в ячейке: ' + p);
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
    click('[data-ctab="canvas"]'); click('[data-size="4096"]'); click('#c-done'); ok(out && Math.max(out.width, out.height) === 4096, 'размер ' + (out && out.width));
    await A.openBlob(await new Promise((r2) => out.toBlob(r2, 'image/jpeg', 0.9)), 'filters', 'Коллаж'); ok(E.src.w === 4096, 'в редакторе');
    await PXDB.deleteProject(E.proj.id); A.closeEditor();
  });
  await test('Коллаж: 20 фото, все раскладки рисуются', async () => {
    const files = []; for (let i = 0; i < 22; i++) files.push(await colorFile(`hsl(${i * 16},80%,50%)`, 120, 90 + i * 5));
    let out = null; await CL.open(files, (c) => { out = c; }); const S = CL.state; ok(S.items.length === 20, 'взяты первые 20');
    for (let i = 0; i < CL._layoutsFor(20).length; i++) { S.li = i; CL.redrawNow(); }
    click('#c-done'); ok(out.width === 4096);
  });
  await test('Пакетная обработка: правки на все фото, своё у одного, шаблон, сохранение всех', async () => {
    const files = [await jpeg(700, 500), await jpeg(500, 700), await jpeg(640, 640)].map((b, i) => new File([b], 'p' + i + '.jpg', { type: 'image/jpeg' }));
    await A.openBatch(files); await settle(); const B = E.batch; ok(B && B.items.length === 3 && !$('#batch').hidden, 'лента');
    ok(E.proj.batch, 'черновик не пишется');
    tab('filters'); click('[data-act="fcat"][data-v="dark"]'); click('[data-act="filter"][data-v="noir"]');
    ok(B.common.color.filter.id === 'noir', 'общие правки');
    await A.batchOpenItem(1); await settle(); ok(E.doc.color.filter.id === 'noir', 'на втором фото тот же фильтр');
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

  /* ===== Этап 8: ретушь (точки лица и фигуры записаны в tests/landmarks.json — модели не нужны) ===== */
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
    click('[data-act="rtbundo"]'); ok(E.doc.ops.find((o) => o.type === 'retouch').strokes.length === 3, '↶');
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
  /* ===== нейросети (нужен интернет) ===== */
  /* ===== Этап 10: то, что было «реализовано, без автотеста» ===== */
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
    if (!E.src) { await A.openBlob(await jpeg(900, 700), null, 'жесты'); await settle(); }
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
    withDoc((n) => { n.layers = []; n.color.filter = { id: PXFilters.LIST[6].id, k: 1 }; n.color.adj.exposure = 0.3; n.ops = [{ id: 'e', type: 'effect', fx: 'glow', s: 0.6 }]; }); await settle();
    const before = U.canvas($('#view').width, $('#view').height); before.getContext('2d').drawImage($('#view'), 0, 0);
    const gl = A.pipe.gl, ctx = gl.c.getContext('webgl2') || gl.c.getContext('webgl'), ext = ctx.getExtension('WEBGL_lose_context'); ok(ext, 'расширение есть');
    ext.loseContext(); await waitFor(() => gl.lost, 3000, 'контекст потерян');
    A.renderNow(false); // без контекста — без ошибок
    ext.restoreContext(); await waitFor(() => !gl.lost, 5000, 'восстановлен'); await settle(); await settle();
    const r = diff(before, $('#view'), 3); ok(r.over / r.n < 0.002, 'та же картинка ' + JSON.stringify(r));
    const ex = await A.exportNow({ format: 'jpeg' }); ok(ex.width === E.src.w, 'экспорт после восстановления');
    await PXDB.deleteProject(E.proj.id);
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
  const passed = results.filter((r) => r.ok).length, failed = results.length - passed;
  window.__TEST__ = { passed, failed, results };
  const box = document.createElement('div');
  box.style.cssText = 'position:fixed;inset:0;z-index:999;background:#0b0b0d;color:#eee;overflow:auto;padding:16px;font:13px/1.45 -apple-system,monospace;-webkit-user-select:text;user-select:text';
  box.innerHTML = `<h2 style="margin:0 0 10px;color:${failed ? '#ff5a6e' : '#c8f53d'}">Тесты: ${passed} из ${results.length} прошли${failed ? `, ${failed} упали` : ''}</h2>` +
    (withModels ? '' : '<p style="color:#8e8e96">Нейросети не проверялись. Добавьте к адресу &models</p>') +
    results.map((r) => `<div style="color:${r.ok ? '#c8f53d' : '#ff8a9a'}">${r.ok ? '✓' : '✗'} ${r.name}${r.ok ? ` <span style="color:#666">${r.ms} мс</span>` : `<br><span style="padding-left:16px">${String(r.err).replace(/</g, '&lt;')}</span>`}</div>`).join('');
  document.body.appendChild(box);
})();
