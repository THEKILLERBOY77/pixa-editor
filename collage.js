// Коллаж: 1–20 фото, раскладки (сетки, «большое + остальные», мозаики) и свободная раскладка,
// пропорции холста, отступы, скругление, фон (цвет, градиент, текстура, размытое фото).
// В ячейке: сдвиг, масштаб, поворот (пальцами и ползунками), замена, отражение, свой фильтр и настройки.
// Превью — по уменьшенным копиям (900 px); «Далее» собирает коллаж (до 4096 по длинной стороне) заново
// из исходных файлов в нужном каждой ячейке масштабе и открывает его в редакторе.
(function () {
  const U = PX.U, $ = (s) => document.querySelector(s), MAXN = 20, PREV = 900, LIM = 16 * 1024 * 1024 * 0.95;
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  let uid = 0;

  /* ===== раскладки ===== */
  const even = (n, r) => { const b = Math.floor(n / r), e = n % r; return Array.from({ length: r }, (_, i) => b + (i >= r - e ? 1 : 0)); };
  const rowsL = (counts) => { const out = [], r = counts.length; counts.forEach((c, i) => { for (let j = 0; j < c; j++) out.push([j / c, i / r, 1 / c, 1 / r]); }); return out; };
  const colsL = (counts) => rowsL(counts).map(([x, y, w, h]) => [y, x, h, w]);
  const into = (l, [ax, ay, aw, ah]) => l.map(([x, y, w, h]) => [ax + x * aw, ay + y * ah, w * aw, h * ah]);
  const gridIn = (m, area) => { const a = area[2] / area[3], r = Math.max(1, Math.min(m, Math.round(Math.sqrt(m / a)))); return into(rowsL(even(m, r)), area); };
  function gen(n) {
    const out = [], seen = new Set();
    const add = (l) => { if (l.length !== n || l.some((q) => q[2] < 0.08 || q[3] < 0.08)) return; const k = l.map((q) => q.map((v) => v.toFixed(3)).join(',')).join(';'); if (seen.has(k)) return; seen.add(k); out.push(l); };
    if (n === 1) { add([[0, 0, 1, 1]]); add([[0.08, 0.08, 0.84, 0.84]]); return out; }
    // сетки по рядам и колонкам (лишние ячейки — внизу/справа или вверху/слева)
    for (let r = 1; r <= Math.min(n, 6); r++) { const c = even(n, r); if (Math.max(...c) > 6) continue; for (const cc of [c, c.slice().reverse()]) { add(rowsL(cc)); add(colsL(cc)); } }
    // одно большое + остальные
    if (n >= 3) for (const f of [0.5, 0.62, 0.7]) {
      if (n > 7 && f > 0.62) continue;
      add([[0, 0, f, 1]].concat(gridIn(n - 1, [f, 0, 1 - f, 1]))); add([[1 - f, 0, f, 1]].concat(gridIn(n - 1, [0, 0, 1 - f, 1])));
      add([[0, 0, 1, f]].concat(gridIn(n - 1, [0, f, 1, 1 - f]))); add([[0, 1 - f, 1, f]].concat(gridIn(n - 1, [0, 0, 1, 1 - f])));
    }
    if (n === 2) for (const f of [0.35, 0.65]) { add([[0, 0, f, 1], [f, 0, 1 - f, 1]]); add([[0, 0, 1, f], [0, f, 1, 1 - f]]); }
    // два больших + остальные
    if (n >= 4) { add(rowsL([2]).map((q) => [q[0], 0, q[2], 0.5]).concat(gridIn(n - 2, [0, 0.5, 1, 0.5]))); add(colsL([2]).map((q) => [0, q[1], 0.5, q[3]]).concat(gridIn(n - 2, [0.5, 0, 0.5, 1]))); }
    // большое в центре колонки (3 колонки: края — сетки)
    if (n >= 5) { const s = n - 1, a = Math.ceil(s / 2); add(gridIn(a, [0, 0, 0.25, 1]).concat([[0.25, 0, 0.5, 1]], gridIn(s - a, [0.75, 0, 0.25, 1]))); add(gridIn(a, [0, 0, 1, 0.25]).concat([[0, 0.25, 1, 0.5]], gridIn(s - a, [0, 0.75, 1, 0.25]))); }
    // мозаика: колонки разной высоты ячеек
    for (const k of [2, 3, 4]) {
      if (n < k * 2 - 1 || n > k * 6) continue;
      const cnt = even(n, k), l = [];
      cnt.forEach((c, i) => { const hs = Array.from({ length: c }, (_, j) => ((i + j) % 2 ? 0.7 : 1.3)), sum = hs.reduce((a, b) => a + b, 0); let y = 0; hs.forEach((h) => { l.push([i / k, y, 1 / k, h / sum]); y += h / sum; }); });
      add(l); add(l.map(([x, y, w, h]) => [y, x, h, w]));
    }
    return out;
  }
  const LCACHE = new Map();
  const layoutsFor = (n) => { if (!LCACHE.has(n)) LCACHE.set(n, gen(n)); return LCACHE.get(n); };

  const RATIOS = [['1:1', 1], ['4:5', 0.8], ['3:4', 0.75], ['2:3', 2 / 3], ['9:16', 9 / 16], ['16:9', 16 / 9], ['3:2', 1.5], ['4:3', 4 / 3]];
  const BGS = ['#ffffff', '#000000', '#f2f2f2', '#222222', '#f5e6d3', '#ffd6e0', '#cdeac0', '#bde0fe', '#ffe066', '#ff6b6b', '#9775fa', '#20c997'];
  const SIZES = [[2048, 'Стандарт 2048'], [3072, 'Высокое 3072'], [4096, 'Максимум 4096']];
  const ADJ = [['exposure', 'Экспозиция'], ['brightness', 'Яркость'], ['contrast', 'Контраст'], ['saturation', 'Насыщенность'], ['warmth', 'Температура'], ['highlights', 'Света'], ['shadows', 'Тени']];

  const C = {
    items: [], cells: [], li: 0, free: false, fr: [], order: [], ratio: 1, gap: 0.012, pad: 0.012, rad: 0, size: 4096,
    bg: { t: 'color', c: '#ffffff' }, sel: -1, tab: 'layout', ctool: 'move', swap: false, fcat: null, onDone: null, saving: false,
  };

  /* ===== цвет ячейки через движок редактора (PX.collage.grade / gradeRegion задаёт app.js) ===== */
  // it.src — исходник (PXSource): файл + EXIF-поворот, прокси = уменьшенная копия it.prev; it.w×it.h — размер оригинала
  let glT = -1e9; // когда видеочип рисовал ячейку или миниатюру
  const used = (col) => !!col && ((col.filter && col.filter.id !== 'none') || Object.values(col.adj || {}).some(Boolean));
  function graded(it) {
    if (!used(it.color) || !PX.collage.grade) return it.prev;
    const key = JSON.stringify(it.color); // кэш последнего результата
    if (it.gk && it.gk[0] === key) return it.gk[1];
    if (it.gk) it.gk[1].width = 0;
    const g = PX.collage.grade(it.src, it.color); glT = performance.now();
    it.gk = [key, g];
    return g;
  }
  // Нарисованное видеочипом у самого сворачивания приложения или без видеопамяти (all) могло остаться пустым — заново
  function refresh(all) {
    if (!C.items.length || $('#collage').classList.contains('hidden') || !(all || PXRender.spoiled(glT))) return;
    for (const it of C.items) { if (it.gk) it.gk[1].width = 0; it.gk = it.fsq = it.fth = null; }
    panel(); redrawNow();
  }
  // освободить картинки фото (iPhone выгружает вкладку при перерасходе памяти)
  function release(it) {
    if (!it) return;
    for (const c of [it.prev, it.gk && it.gk[1], it.fsq]) if (c) c.width = 0;
    if (it.fth) for (const c of it.fth.values()) c.width = 0;
    it.gk = null; it.fsq = null; it.fth = null;
  }

  /* ===== геометрия ячеек на холсте W×H ===== */
  function cellRects(W, H) {
    const p = C.pad * Math.min(W, H), g = C.gap * Math.min(W, H), Wi = W - 2 * p, Hi = H - 2 * p;
    if (C.free) return C.fr.map((f) => ({ cx: f.x * W, cy: f.y * H, w: f.w * Math.min(W, H), h: f.h * Math.min(W, H), r: f.r }));
    const lay = layoutsFor(C.items.length)[C.li] || layoutsFor(C.items.length)[0] || [];
    return lay.map(([x, y, w, h]) => {
      let x0 = p + x * Wi, x1 = p + (x + w) * Wi, y0 = p + y * Hi, y1 = p + (y + h) * Hi;
      if (x > 1e-6) x0 += g / 2; if (x + w < 1 - 1e-6) x1 -= g / 2; if (y > 1e-6) y0 += g / 2; if (y + h < 1 - 1e-6) y1 -= g / 2;
      return { cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, w: Math.max(1, x1 - x0), h: Math.max(1, y1 - y0), r: 0 };
    });
  }
  function size(max) { return C.ratio >= 1 ? [max, Math.round(max / C.ratio)] : [Math.round(max * C.ratio), max]; }
  function drawBg(x, W, H, full) {
    const b = C.bg, eo = { fw: W, fh: H, ox: 0, oy: 0 };
    x.fillStyle = b.t === 'color' ? b.c : '#ffffff'; x.fillRect(0, 0, W, H);
    if (b.t === 'grad') { const g = PXBg.GRADS[b.i] || PXBg.GRADS[0]; PXBg.fillGrad(x, { colors: g[1], angle: g[2], radial: g[3] === 'radial' }, W, H, eo); }
    // текстура при сохранении (full) генерируется в размере экспорта, а не растягивается; в превью — готовая копия
    if (b.t === 'tex') PXBg.drawTex(x, b.id, eo, full);
    if (b.t === 'blur') {
      const it = C.items[Math.min(b.i || 0, C.items.length - 1)]; if (!it) return;
      const tiny = U.fit(graded(it), 24), mid = U.canvas(Math.max(2, tiny.width * 4), Math.max(2, tiny.height * 4));
      const mx = mid.getContext('2d'); mx.imageSmoothingQuality = 'high'; mx.drawImage(tiny, 0, 0, mid.width, mid.height);
      x.imageSmoothingQuality = 'high'; PXBg.drawCover(x, mid, eo); x.fillStyle = 'rgba(0,0,0,.08)'; x.fillRect(0, 0, W, H);
    }
  }
  const drawOrder = (rects) => (C.free ? C.order.filter((i) => i < rects.length) : rects.map((_, i) => i));
  // Система координат фото в ячейке: центр ячейки, наклон, подложка с тенью (свободная раскладка), обрезка по ячейке,
  // затем сдвиг (доли ячейки), поворот и отражение фото. Фото рисуется по центру (0,0) размером it.w·s × it.h·s.
  function cellXf(x, q, cell, W, H, rr) {
    const r = Math.min(rr, q.w / 2, q.h / 2);
    x.save(); x.translate(q.cx, q.cy); x.rotate(q.r);
    if (C.free) { x.shadowColor = 'rgba(0,0,0,.28)'; x.shadowBlur = Math.min(W, H) * 0.02; x.shadowOffsetY = Math.min(W, H) * 0.006; x.fillStyle = '#fff'; x.beginPath(); x.roundRect(-q.w / 2, -q.h / 2, q.w, q.h, r); x.fill(); x.shadowColor = 'transparent'; }
    x.beginPath(); x.roundRect(-q.w / 2, -q.h / 2, q.w, q.h, r); x.clip();
    x.translate(cell.dx * q.w, cell.dy * q.h); x.rotate(cell.rot); if (cell.flip) x.scale(-1, 1);
    x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'high';
  }
  // масштаб фото «по размеру ячейки с обрезкой» × зум (px холста на px оригинала)
  const scaleOf = (q, cell, it) => Math.max(q.w / it.w, q.h / it.h) * cell.z;
  function draw(cv, max, ui) {
    const [W, H] = size(max); if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
    const x = cv.getContext('2d'); x.setTransform(1, 0, 0, 1, 0, 0); drawBg(x, W, H);
    const rects = cellRects(W, H), rr = C.rad * Math.min(W, H);
    cv._cells = rects;
    for (const i of drawOrder(rects)) {
      const q = rects[i], cell = C.cells[i], it = cell && C.items[cell.it]; if (!it || q.w < 2 || q.h < 2) continue;
      const s = scaleOf(q, cell, it);
      cellXf(x, q, cell, W, H, rr); x.drawImage(graded(it), (-it.w * s) / 2, (-it.h * s) / 2, it.w * s, it.h * s); x.restore();
      if (ui && C.sel === i) {
        x.save(); x.translate(q.cx, q.cy); x.rotate(q.r); x.strokeStyle = C.swap ? '#ffd60a' : '#c8f53d'; x.lineWidth = Math.max(3, W / 160); x.setLineDash(C.swap ? [W / 60, W / 90] : []);
        x.strokeRect(-q.w / 2, -q.h / 2, q.w, q.h); x.restore();
      }
    }
  }

  /* ===== сохранение: каждая ячейка — из исходного файла в своём масштабе, по одной ===== */
  // Видимая в ячейке часть фото (px оригинала, с запасом на сглаживание) — прообраз углов ячейки
  function seen(q, cell, it, s) {
    const c = Math.cos(cell.rot), sn = Math.sin(cell.rot), m = 2 / s + 2;
    let u0 = Infinity, v0 = Infinity, u1 = -Infinity, v1 = -Infinity;
    for (const [px, py] of [[-q.w / 2, -q.h / 2], [q.w / 2, -q.h / 2], [q.w / 2, q.h / 2], [-q.w / 2, q.h / 2]]) {
      const ax = px - cell.dx * q.w, ay = py - cell.dy * q.h, rx = (ax * c + ay * sn) * (cell.flip ? -1 : 1), ry = -ax * sn + ay * c;
      const u = rx / s + it.w / 2, v = ry / s + it.h / 2;
      u0 = Math.min(u0, u); v0 = Math.min(v0, v); u1 = Math.max(u1, u); v1 = Math.max(v1, v);
    }
    u0 = Math.max(0, u0 - m); v0 = Math.max(0, v0 - m); u1 = Math.min(it.w, u1 + m); v1 = Math.min(it.h, v1 + m);
    return u1 > u0 && v1 > v0 ? { x: u0, y: v0, w: u1 - u0, h: v1 - v0 } : null;
  }
  // Фото с цветом ячейки: участок R в масштабе k (≤ 1) тем же движком, что превью (зерно и виньетка — от всего кадра)
  async function gradedPiece(it, k, R) {
    const GW = Math.max(1, Math.round(it.w * k)), GH = Math.max(1, Math.round(it.h * k)), sx = GW / it.w, sy = GH / it.h;
    const x0 = Math.max(0, Math.floor(R.x * sx)), y0 = Math.max(0, Math.floor(R.y * sy));
    const Rk = { x: x0, y: y0, w: Math.max(1, Math.min(GW, Math.ceil((R.x + R.w) * sx)) - x0), h: Math.max(1, Math.min(GH, Math.ceil((R.y + R.h) * sy)) - y0) };
    const full = k > it.src.ps * 1.001 ? await fullOf(it) : null;
    try { return { c: await PX.collage.gradeRegion(it.src, it.color, full, k, Rk), x: Rk.x / sx, y: Rk.y / sy, w: Rk.w / sx, h: Rk.h / sy }; }
    finally { if (full) full.release(); }
  }
  async function render(max, onProgress) {
    const [W, H] = size(max), out = U.canvas(W, H), x = out.getContext('2d');
    drawBg(x, W, H, true);
    const rects = cellRects(W, H), rr = C.rad * Math.min(W, H), order = drawOrder(rects);
    let n = 0;
    for (const i of order) {
      const q = rects[i], cell = C.cells[i], it = cell && C.items[cell.it], s = it && scaleOf(q, cell, it), R = it && q.w >= 2 && q.h >= 2 && seen(q, cell, it, s);
      if (R && used(it.color) && PX.collage.gradeRegion) {
        // с фильтром/настройкой: кусок в масштабе холста (не крупнее оригинала и в пределах лимита canvas iOS)
        const pc = await gradedPiece(it, Math.min(1, s, Math.sqrt(LIM / (R.w * R.h))), R);
        cellXf(x, q, cell, W, H, rr); x.drawImage(pc.c, -it.w * s / 2 + pc.x * s, -it.h * s / 2 + pc.y * s, pc.w * s, pc.h * s); x.restore();
        pc.c.width = 0;
      } else if (R) {
        // без цвета: прямо из декодированного оригинала (с EXIF-поворотом) — одно масштабирование, без промежуточных копий
        const full = Math.min(1, s) > it.src.ps * 1.001 ? await fullOf(it) : null;
        try {
          cellXf(x, q, cell, W, H, rr); x.translate((-it.w * s) / 2, (-it.h * s) / 2); x.scale(s, s);
          if (full) { x.transform(...full.m); x.drawImage(full.img, 0, 0); } else x.drawImage(it.prev, 0, 0, it.w, it.h);
          x.restore();
        } finally { if (full) full.release(); }
      }
      if (onProgress) onProgress(++n / order.length);
      await new Promise((r) => setTimeout(r, 0));
    }
    return out;
  }
  function drawIcon(cv, lay) {
    cv.width = 48; cv.height = 48;
    const x = cv.getContext('2d'); x.fillStyle = '#8d8d96';
    lay.forEach((q) => x.fillRect(q[0] * 48 + 1.5, q[1] * 48 + 1.5, q[2] * 48 - 3, q[3] * 48 - 3));
  }
  function freeInit() {
    const n = C.items.length, cols = Math.ceil(Math.sqrt(n)), rows = Math.ceil(n / cols), rnd = U.rng(n * 17 + 3), sz = Math.min(0.62, 1.25 / cols);
    C.fr = C.items.map((_, i) => {
      const it = C.items[C.cells[i] ? C.cells[i].it : i], a = it.w / it.h, w = a >= 1 ? sz : sz * a, h = a >= 1 ? sz / a : sz;
      return { x: ((i % cols) + 0.5) / cols + (rnd() - 0.5) * 0.08, y: (Math.floor(i / cols) + 0.5) / rows + (rnd() - 0.5) * 0.08, w, h, r: (rnd() - 0.5) * 0.3 };
    });
    C.order = C.items.map((_, i) => i);
  }
  function resetCells() {
    const old = C.cells; C.cells = C.items.map((_, i) => (old[i] && old[i].it < C.items.length ? old[i] : { it: i, z: 1, dx: 0, dy: 0, rot: 0, flip: false }));
    const used2 = new Set(); C.cells.forEach((c) => { if (used2.has(c.it)) c.it = C.items.findIndex((_, j) => !used2.has(j) && !C.cells.some((d) => d.it === j)); used2.add(c.it); });
    if (C.li >= layoutsFor(C.items.length).length) C.li = 0;
    if (C.free) freeInit();
    if (C.sel >= C.cells.length) C.sel = -1;
  }

  /* ===== панель ===== */
  const chip = (on, attrs, t) => `<button class="chip ${on ? 'on' : ''}" ${attrs}>${t}</button>`;
  const slider = (label, id, min, max, val) => `<label class="sl"><span>${label}</span><input type="range" data-c="${id}" min="${min}" max="${max}" value="${Math.round(val)}"><b>${Math.round(val)}</b></label>`;
  // фильтры ячейки — те же категории (избранное, порядок, скрытые), что в редакторе (PX.collage.filterCats/filterIds задаёт app.js);
  // «Мои» — только если свои LUT уже есть (импорт .cube — в редакторе)
  const fcats = () => (PX.collage.filterCats ? PX.collage.filterCats() : PXFilters.CATEGORIES).filter((c) => c.id !== 'mine' || fids('mine').length);
  const fids = (cat) => (PX.collage.filterIds ? PX.collage.filterIds(cat) : ((PXFilters.CATEGORIES.find((c) => c.id === cat) || {}).ids || []));
  // миниатюры фильтров на фото ячейки (квадрат из центра), по несколько за такт, с кэшем у фото
  let thumbRun = 0;
  function drawFilterThumbs(it) {
    const cvs = Array.from(document.querySelectorAll('#c-fthumbs canvas[data-cfid]')), run = ++thumbRun;
    if (!cvs.length || !PX.collage.filterThumb) return;
    if (!it.fsq) { const p = it.prev, m = Math.min(p.width, p.height); it.fsq = U.canvas(136, 136); const x = it.fsq.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(p, (p.width - m) / 2, (p.height - m) / 2, m, m, 0, 0, 136, 136); it.fth = new Map(); }
    let i = 0;
    const step = () => {
      if (run !== thumbRun || !it.fsq || U.wait(step, PX.collage.filterGl)) return;
      glT = performance.now();
      for (let k = 0; k < 4; k++) {
        const cv = cvs[i++]; if (!cv || !cv.isConnected) return;
        const id = cv.dataset.cfid; let c = it.fth.get(id);
        if (!c) { c = PX.collage.filterThumb(it.fsq, id); it.fth.set(id, c); }
        cv.width = cv.height = 136; cv.getContext('2d').drawImage(c, 0, 0);
      }
      setTimeout(step, 0);
    };
    step();
  }
  let lastView = '', lastCat = '';
  function panel() {
    const p = $('#cpanel'), n = C.items.length, lays = layoutsFor(n), segs = [['layout', 'Раскладка'], ['canvas', 'Холст'], ['bg', 'Фон'], ['photo', 'Фото']];
    // при перерисовке той же вкладки сохраняем прокрутку рядов (как в редакторе), чтобы выбранное не «уезжало»
    const view = C.tab + (C.tab === 'photo' ? '|' + C.ctool + '|' + (C.sel >= 0) : ''), keep = view === lastView ? Array.from(p.querySelectorAll('.scroll,.segs'), (s) => s.scrollLeft) : null, top = p.scrollTop;
    let h = `<div class="segs">${segs.map(([k, t]) => `<button class="sg ${C.tab === k ? 'on' : ''}" data-ctab="${k}">${t}</button>`).join('')}</div>`;
    if (C.tab === 'layout') {
      h += `<div class="scroll" id="c-lays"><button class="lay free ${C.free ? 'on' : ''}" data-free="1" aria-label="Свободная">✦</button>${lays.map((l, i) => `<button class="lay ${!C.free && i === C.li ? 'on' : ''}" data-i="${i}"><canvas></canvas></button>`).join('')}</div>
        <p class="note pp">Раскладок для ${n} фото: ${lays.length}. ✦ — свободная: фото можно двигать, вращать и менять размер пальцами.</p>
        <div class="row pp">${n < MAXN ? '<button class="chip" id="c-add">＋ Фото</button>' : ''}<span class="note">${n} из ${MAXN}</span></div>`;
    } else if (C.tab === 'canvas') {
      h += `<div class="scroll">${RATIOS.map(([t, v]) => chip(Math.abs(v - C.ratio) < 1e-6, `data-r="${v}"`, t)).join('')}</div>
        <div class="pp">${slider('Между фото', 'gap', 0, 60, C.gap * 1000)}${slider('Отступ по краю', 'pad', 0, 100, C.pad * 1000)}${slider('Скругление', 'rad', 0, 150, C.rad * 1000)}</div>
        <div class="lbl pp">Размер при сохранении</div><div class="scroll">${SIZES.map(([v, t]) => chip(C.size === v, `data-size="${v}"`, t)).join('')}</div>`;
    } else if (C.tab === 'bg') {
      const b = C.bg;
      h += `<div class="scroll">${BGS.map((c) => `<button class="sw ${b.t === 'color' && b.c === c ? 'on' : ''}" style="background:${c}" data-bg="${c}"></button>`).join('')}<label class="sw cust ${b.t === 'color' && !BGS.includes(b.c) ? 'on' : ''}" style="background:conic-gradient(red,yellow,lime,cyan,blue,magenta,red)"><input type="color" id="c-bgc" value="${b.t === 'color' ? b.c : '#ffffff'}"></label></div>
        <div class="scroll">${PXBg.GRADS.map((g, i) => `<button class="sw ${b.t === 'grad' && b.i === i ? 'on' : ''}" style="background:linear-gradient(${g[2]}deg,${g[1].join(',')})" data-grad="${i}" aria-label="${g[0]}"></button>`).join('')}</div>
        <div class="scroll" id="c-tex">${PXBg.TEX.map((t) => `<button class="tx ${b.t === 'tex' && b.id === t.id ? 'on' : ''}" data-tex="${t.id}"><canvas data-tid="${t.id}"></canvas><span>${t.name}</span></button>`).join('')}</div>
        <div class="scroll">${C.items.map((_, i) => chip(b.t === 'blur' && (b.i || 0) === i, `data-blur="${i}"`, 'Размыть фото ' + (i + 1))).join('')}</div>`;
    } else if (C.tab === 'photo') {
      const ci = C.sel, cell = C.cells[ci], it = cell && C.items[cell.it];
      if (!it) h += `<p class="note pp">Коснитесь фото на коллаже, чтобы выбрать его.</p>`;
      else {
        const tools = [['move', 'Положение'], ['filter', 'Фильтр'], ['adj', 'Настройка']];
        // действия с ячейкой — одной прокручиваемой строкой (как действия в «Обрезке» редактора), чтобы панель была ниже
        h += `<div class="scroll"><button class="chip" data-cact="replace">Заменить</button><button class="chip" data-cact="flip">⇋ Отразить</button><button class="chip" data-cact="rot90">⟳ 90°</button><button class="chip ${C.swap ? 'on' : ''}" data-cact="swap">Поменять местами</button><button class="chip" data-cact="reset">Сбросить</button>${n > 1 ? '<button class="chip" data-cact="remove">Убрать</button>' : ''}</div>
          <div class="scroll">${tools.map(([k, t]) => chip(C.ctool === k, `data-ctool="${k}"`, t)).join('')}</div>`;
        if (C.ctool === 'move') {
          h += `<div class="pp">${slider('Масштаб', 'z', 100, 400, cell.z * 100)}${slider('Поворот фото', 'rot', -180, 180, (cell.rot * 180) / Math.PI)}`
            + (C.free ? slider('Размер', 'fs', 10, 100, C.fr[ci].w * 100) + slider('Наклон', 'fr', -180, 180, (C.fr[ci].r * 180) / Math.PI) : '') + `</div><p class="note pp">${C.free ? 'Тяните фото пальцем, щипок — размер и поворот.' : 'Тяните фото внутри ячейки, щипок — масштаб и поворот.'}</p>`;
        } else if (C.ctool === 'filter') {
          // как в редакторе: «Нет» и категории, ниже — миниатюры на этом фото, под ними сила
          const f = (it.color.filter && it.color.filter.id) || 'none', cats = fcats();
          if (C.fcatIt !== it) { C.fcatIt = it; const c0 = f !== 'none' && cats.find((c) => c.id !== 'fav' && fids(c.id).includes(f)); if (c0) C.fcat = c0.id; }
          if (!cats.some((c) => c.id === C.fcat)) C.fcat = (cats.find((c) => c.id !== 'fav' && c.id !== 'mine') || cats[0]).id;
          const ids = fids(C.fcat);
          h += `<div class="scroll">${chip(f === 'none', 'data-cf="none"', 'Нет')}${cats.map((c) => chip(C.fcat === c.id, `data-cfcat="${c.id}"`, esc(c.name))).join('')}</div>
            <div class="scroll" id="c-fthumbs">${ids.length ? ids.map((id) => { const x = PXFilters.get(id); return x ? `<button class="thumb ${f === id ? 'on' : ''}" data-cf="${id}"><canvas width="1" height="1" data-cfid="${id}"></canvas>${esc(x.name)}</button>` : ''; }).join('')
              : `<p class="note">${C.fcat === 'mine' ? 'Своих LUT пока нет — импорт .cube: редактор → «Фильтры» → «Мои».' : 'Здесь пока пусто.'}</p>`}</div>
            <div class="pp">${f !== 'none' ? slider('Сила', 'fk', 0, 100, (it.color.filter.k == null ? 1 : it.color.filter.k) * 100) : '<p class="note">Фильтр действует только на это фото.</p>'}</div>`;
        } else {
          h += `<div class="pp">${ADJ.map(([k, t]) => slider(t, 'a:' + k, -100, 100, (it.color.adj[k] || 0) * 100)).join('')}</div>`;
        }
      }
    }
    p.innerHTML = h;
    if (keep) { p.querySelectorAll('.scroll,.segs').forEach((s, i) => { s.scrollLeft = keep[i] || 0; }); p.scrollTop = top; }
    const ft = $('#c-fthumbs'); if (ft && C.fcat !== lastCat) ft.scrollLeft = 0; // другая категория — миниатюры с начала
    lastView = view; lastCat = ft ? C.fcat : '';
    p.querySelectorAll('.lay canvas').forEach((cv, i) => drawIcon(cv, lays[i]));
    if (C.tab === 'bg') requestAnimationFrame(() => p.querySelectorAll('#c-tex canvas').forEach((cv) => { const t = PXBg.texture(cv.dataset.tid, 1, 128); cv.width = cv.height = 112; cv.getContext('2d').drawImage(t, 0, 0, 112, 112); }));
    if (ft) drawFilterThumbs(C.items[C.cells[C.sel].it]);
    more(); fit(); // высота панели могла измениться — холст сразу вписываем в оставшееся место
  }
  // ниже есть ещё ряды — низ панели растворяется (как в редакторе)
  const more = () => { const p = $('#cpanel'); p.classList.toggle('more', p.scrollTop + p.clientHeight < p.scrollHeight - 12); };
  $('#cpanel').addEventListener('scroll', more, { passive: true });
  // Холст целиком в видимой части сцены (над панелью): размер в CSS считаем по сцене, как fitStage в редакторе.
  // Пересчёт — после перерисовки, при смене вкладки/инструмента (панель другой высоты) и по ResizeObserver сцены.
  function fit() {
    const cv = $('#ccv'), st = $('#cstage'); if (!cv || !st || !cv.width || $('#collage').classList.contains('hidden')) return;
    const aw = st.clientWidth - 16, ah = st.clientHeight - 16; if (aw < 4 || ah < 4) return;
    const s = Math.min(aw / cv.width, ah / cv.height);
    cv.style.width = Math.max(2, Math.floor(cv.width * s)) + 'px'; cv.style.height = Math.max(2, Math.floor(cv.height * s)) + 'px';
  }
  let rq = 0, ro = null;
  const redraw = () => { if (rq) return; rq = requestAnimationFrame(() => { rq = 0; draw($('#ccv'), 1100, true); fit(); }); };
  const redrawNow = () => { cancelAnimationFrame(rq); rq = 0; draw($('#ccv'), 1100, true); fit(); };

  // Полное разрешение ячейки; не прочиталось — ошибка называет номер фото
  const fullOf = (it) => it.src.full().catch((e) => { throw new Error(`фото ${C.items.indexOf(it) + 1} — ${e.message}`); });
  // Фото коллажа: исходник (своя копия байтов файла + EXIF-поворот) и уменьшенная копия для экрана; полное разрешение — только при сохранении
  async function loadItem(file) {
    const s = await PXSource.load(await PXSource.own(file), { maxTex: 4096 });
    const prev = U.fit(s.proxy, PREV); if (prev !== s.proxy) s.proxy.width = 0;
    s.proxy = prev; s.ps = Math.max(prev.width / s.w, prev.height / s.h); s.id = 'cell' + ++uid + ':' + Date.now();
    return { src: s, prev, w: s.w, h: s.h, color: { adj: {}, filter: { id: 'none', k: 1 } }, name: file.name || 'фото' };
  }
  // Добавить выбранные фото; какие не прочитались — называем по номерам и идём дальше
  async function loadAll(files) {
    const bad = [];
    for (const [k, f] of files.entries()) if (C.items.length < MAXN) { try { C.items.push(await loadItem(f)); } catch (e) { console.warn(e); bad.push(`${k + 1} (${f.name || 'фото'})`); } }
    if (bad.length && PX.toast) PX.toast(`Из выбранных не открылись: ${bad.join(', ')}. Коллаж — без них.`, 8000);
  }
  function pickFiles(multiple, cb) {
    const inp = $(multiple ? '#f-many' : '#f-one'), prev = inp.onchange;
    inp.onchange = async () => { const fs = Array.from(inp.files || []); inp.value = ''; inp.onchange = prev; if (fs.length) await cb(fs); };
    inp.click();
  }

  function act(name) {
    const ci = C.sel, cell = C.cells[ci]; if (!cell) return;
    if (name === 'flip') cell.flip = !cell.flip;
    if (name === 'rot90') cell.rot = ((Math.round((cell.rot * 2) / Math.PI) + 1) % 4) * (Math.PI / 2);
    if (name === 'reset') { Object.assign(cell, { z: 1, dx: 0, dy: 0, rot: 0, flip: false }); C.items[cell.it].color = { adj: {}, filter: { id: 'none', k: 1 } }; }
    if (name === 'swap') C.swap = !C.swap;
    if (name === 'remove') { const it = cell.it; release(C.items[it]); C.items.splice(it, 1); C.cells.splice(ci, 1); C.cells.forEach((c) => { if (c.it > it) c.it--; }); C.sel = -1; C.swap = false; resetCells(); if (C.free) freeInit(); }
    if (name === 'replace') return pickFiles(false, async ([f]) => { let it; try { it = await loadItem(f); } catch (e) { return PX.toast && PX.toast(e.message, 5000); } const old = C.items[cell.it]; it.color = old.color; release(old); C.items[cell.it] = it; Object.assign(cell, { z: 1, dx: 0, dy: 0 }); panel(); redraw(); });
    panel(); redraw();
  }
  // закрыть экран коллажа и освободить картинки
  function close() {
    $('#collage').classList.add('hidden'); thumbRun++;
    for (const it of C.items) release(it);
    Object.assign(C, { items: [], cells: [], fr: [], order: [], sel: -1, swap: false, fcatIt: null });
    const cv = $('#ccv'); cv.width = cv.height = 1; cv._cells = [];
  }
  // «Далее»: собрать коллаж из исходников (с прогрессом) и отдать дальше; при ошибке экран коллажа остаётся
  async function done() {
    if (C.saving) return; C.saving = true;
    const busy = PX.collage.busy || (() => {}), t = 'Собираю коллаж…', sleep = PX.collage.wake ? PX.collage.wake() : () => {}; // экран не гаснет
    let out = null, ok = false;
    try {
      busy(true, t, 0); await new Promise((r) => requestAnimationFrame(() => r()));
      out = await render(C.size, (p) => busy(true, t, p));
    } catch (e) { console.error(e); if (PX.toast) PX.toast('Не удалось собрать коллаж: ' + (e && e.message ? e.message : e), 5000); }
    finally { busy(false); }
    try { ok = !!out && (C.onDone ? (await C.onDone(out)) !== false : true); } finally { C.saving = false; sleep(); }
    if (ok) close();
  }

  function bind() {
    const p = $('#cpanel');
    p.onclick = (e) => {
      const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
      if (d.ctab) { C.tab = d.ctab; C.swap = false; }
      else if (d.free) { C.free = true; freeInit(); }
      else if (d.i != null) { C.free = false; C.li = +d.i; }
      else if (d.r) C.ratio = +d.r;
      else if (d.size) C.size = +d.size;
      else if (d.bg) C.bg = { t: 'color', c: d.bg };
      else if (d.grad) C.bg = { t: 'grad', i: +d.grad };
      else if (d.tex) C.bg = { t: 'tex', id: d.tex };
      else if (d.blur != null) C.bg = { t: 'blur', i: +d.blur };
      else if (d.ctool) C.ctool = d.ctool;
      else if (d.cact) return act(d.cact);
      else if (d.cfcat) { C.fcat = d.cfcat; return panel(); }
      else if (d.cf) { const it = C.items[C.cells[C.sel].it]; it.color = Object.assign({}, it.color, { filter: { id: d.cf, k: (it.color.filter && it.color.filter.k) || 1 } }); }
      else if (b.id === 'c-add') return PX.collage.addMore();
      else return;
      panel(); redraw();
    };
    p.oninput = (e) => {
      const t = e.target, k = t.dataset.c, v = +t.value; if (t.id === 'c-bgc') { C.bg = { t: 'color', c: t.value }; return redraw(); } if (!k) return;
      const out = t.parentElement.querySelector('b'); if (out) out.textContent = Math.round(v);
      const cell = C.cells[C.sel], it = cell && C.items[cell.it];
      if (k === 'gap') C.gap = v / 1000; else if (k === 'pad') C.pad = v / 1000; else if (k === 'rad') C.rad = v / 1000;
      else if (k === 'z') cell.z = v / 100; else if (k === 'rot') cell.rot = (v * Math.PI) / 180;
      else if (k === 'fs') { const f = C.fr[C.sel], a = f.w / f.h; f.w = v / 100; f.h = f.w / a; } else if (k === 'fr') C.fr[C.sel].r = (v * Math.PI) / 180;
      else if (k === 'fk') it.color = Object.assign({}, it.color, { filter: Object.assign({}, it.color.filter, { k: v / 100 }) });
      else if (k.startsWith('a:')) it.color = Object.assign({}, it.color, { adj: Object.assign({}, it.color.adj, { [k.slice(2)]: v / 100 }) });
      redraw();
    };
    p.onchange = (e) => { if (e.target.id === 'c-bgc') { C.bg = { t: 'color', c: e.target.value }; panel(); redraw(); } };
    // жесты: тап — выбрать (или поменять местами); палец — сдвиг; щипок — масштаб и поворот
    const cv = $('#ccv'), ptrs = new Map(); let g = null;
    const toCv = (e) => { const r = cv.getBoundingClientRect(); return [((e.clientX - r.left) * cv.width) / r.width, ((e.clientY - r.top) * cv.height) / r.height]; };
    const hit = (x, y) => {
      const rs = cv._cells || [], order = C.free ? C.order.slice().reverse() : rs.map((_, i) => i);
      for (const i of order) { const q = rs[i]; if (!q) continue; const c = Math.cos(-q.r), s = Math.sin(-q.r), lx = (x - q.cx) * c - (y - q.cy) * s, ly = (x - q.cx) * s + (y - q.cy) * c; if (Math.abs(lx) <= q.w / 2 && Math.abs(ly) <= q.h / 2) return i; }
      return -1;
    };
    cv.onpointerdown = (e) => {
      try { cv.setPointerCapture(e.pointerId); } catch (err) {}
      ptrs.set(e.pointerId, toCv(e));
      if (ptrs.size === 1) {
        const [x, y] = toCv(e), i = hit(x, y);
        if (C.swap && C.sel >= 0 && i >= 0 && i !== C.sel) { const a = C.cells[C.sel], b = C.cells[i]; [a.it, b.it] = [b.it, a.it]; for (const k of ['z', 'dx', 'dy', 'rot', 'flip']) [a[k], b[k]] = [b[k], a[k]]; C.swap = false; C.sel = i; g = null; panel(); redraw(); return; }
        if (i !== C.sel) { C.sel = i; C.swap = false; if (i >= 0 && C.tab !== 'photo') C.tab = 'photo'; panel(); }
        if (i >= 0 && C.free) { C.order = C.order.filter((k) => k !== i).concat(i); }
        g = i >= 0 ? { i, p0: [x, y], c0: Object.assign({}, C.cells[i]), f0: C.free ? Object.assign({}, C.fr[i]) : null } : null;
        redraw();
      } else if (ptrs.size === 2 && g) {
        const [a, b] = [...ptrs.values()]; g.pinch = { d0: Math.hypot(a[0] - b[0], a[1] - b[1]) || 1, a0: Math.atan2(b[1] - a[1], b[0] - a[0]), c0: Object.assign({}, C.cells[g.i]), f0: C.free ? Object.assign({}, C.fr[g.i]) : null };
      }
    };
    cv.onpointermove = (e) => {
      if (!ptrs.has(e.pointerId) || !g) return; ptrs.set(e.pointerId, toCv(e));
      const q = (cv._cells || [])[g.i]; if (!q) return;
      if (ptrs.size >= 2 && g.pinch) {
        const [a, b] = [...ptrs.values()], k = Math.hypot(a[0] - b[0], a[1] - b[1]) / g.pinch.d0, da = Math.atan2(b[1] - a[1], b[0] - a[0]) - g.pinch.a0;
        if (C.free) { const f = C.fr[g.i], f0 = g.pinch.f0; f.w = U.clamp(f0.w * k, 0.08, 1.5); f.h = (f0.h * f.w) / f0.w; f.r = f0.r + da; }
        else { const c = C.cells[g.i]; c.z = U.clamp(g.pinch.c0.z * k, 1, 6); c.rot = g.pinch.c0.rot + da; }
      } else if (ptrs.size === 1) {
        const [x, y] = toCv(e), dx = x - g.p0[0], dy = y - g.p0[1];
        if (C.free) { const f = C.fr[g.i]; f.x = U.clamp(g.f0.x + dx / cv.width, 0, 1); f.y = U.clamp(g.f0.y + dy / cv.height, 0, 1); }
        else { const c = C.cells[g.i]; c.dx = U.clamp(g.c0.dx + dx / q.w, -1, 1); c.dy = U.clamp(g.c0.dy + dy / q.h, -1, 1); }
      }
      redraw();
    };
    const end = (e) => { ptrs.delete(e.pointerId); if (!ptrs.size) { if (g && C.tab === 'photo' && C.ctool === 'move') panel(); g = null; } else if (g) g.pinch = null; };
    cv.onpointerup = end; cv.onpointercancel = end;
    // ✕: коллаж нигде не сохраняется — сначала спрашиваем (тот же лист, что у ✕ в редакторе; задаёт app.js)
    $('#c-close').onclick = async () => {
      if (C.saving) return;
      if (C.items.length && PX.collage.askExit && !(await PX.collage.askExit())) return;
      close(); if (PX.collage.onClose) PX.collage.onClose();
    };
    $('#c-done').onclick = done;
    if (!ro && window.ResizeObserver) { ro = new ResizeObserver(() => fit()); ro.observe($('#cstage')); }
  }

  PX.collage = {
    _layoutsFor: layoutsFor, MAXN, RATIOS, SIZES, state: C, redrawNow, refresh, fit, close,
    draw: (cv, max) => draw(cv, max, false), // как на экране (по уменьшенным копиям)
    render: (max, onProgress) => render(max || C.size, onProgress), // для сохранения: из исходников в полном разрешении
    async open(files, onDone) {
      for (const it of C.items) release(it);
      Object.assign(C, { onDone, sel: -1, li: 0, free: false, items: [], cells: [], fr: [], order: [], tab: 'layout', swap: false, ctool: 'move', fcatIt: null, bg: { t: 'color', c: '#ffffff' } });
      if (files.length > MAXN && PX.toast) PX.toast(`В коллаже до ${MAXN} фото — взяты первые ${MAXN}`);
      await loadAll(Array.from(files).slice(0, MAXN));
      if (C.items.length < 1) return false;
      resetCells();
      $('#collage').classList.remove('hidden');
      bind(); panel(); redrawNow();
      return true;
    },
    async add(files) { await loadAll(files); resetCells(); panel(); redrawNow(); },
    addMore() { pickFiles(true, (fs) => PX.collage.add(fs)); },
    panel, act,
  };
})();
