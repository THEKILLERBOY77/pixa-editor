// Коллаж: 1–20 фото, раскладки (сетки, «большое + остальные», мозаики) и свободная раскладка,
// пропорции холста, отступы, скругление, фон (цвет, градиент, текстура, размытое фото).
// В ячейке: сдвиг, масштаб, поворот (пальцами и ползунками), замена, отражение, свой фильтр и настройки.
// «Далее» — коллаж в высоком разрешении (до 4096 по длинной стороне) открывается в редакторе.
(function () {
  const U = PX.U, $ = (s) => document.querySelector(s), MAXN = 20;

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
    bg: { t: 'color', c: '#ffffff' }, sel: -1, tab: 'layout', ctool: 'move', swap: false, onDone: null,
  };

  /* ===== цвет ячейки через движок редактора (PX.collage.grade задаёт app.js) ===== */
  const used = (col) => !!col && ((col.filter && col.filter.id !== 'none') || Object.values(col.adj || {}).some(Boolean));
  function graded(it, full) {
    const im = full ? it.img : it.prev;
    if (!used(it.color) || !PX.collage.grade) return im;
    // кэш: последний результат для превью и для сохранения
    const key = JSON.stringify(it.color), slot = full ? 'gkF' : 'gkP';
    if (it[slot] && it[slot][0] === key) return it[slot][1];
    const g = PX.collage.grade(im, it.color);
    it[slot] = [key, g];
    return g;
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
    if (b.t === 'tex') { const t = PXBg.texture(b.id, W / H, full ? 2048 : 1024); if (t) PXBg.drawCover(x, t, eo); }
    if (b.t === 'blur') {
      const it = C.items[Math.min(b.i || 0, C.items.length - 1)]; if (!it) return;
      const tiny = U.fit(graded(it, false), 24), mid = U.canvas(Math.max(2, tiny.width * 4), Math.max(2, tiny.height * 4));
      const mx = mid.getContext('2d'); mx.imageSmoothingQuality = 'high'; mx.drawImage(tiny, 0, 0, mid.width, mid.height);
      x.imageSmoothingQuality = 'high'; PXBg.drawCover(x, mid, eo); x.fillStyle = 'rgba(0,0,0,.08)'; x.fillRect(0, 0, W, H);
    }
  }
  function draw(cv, max, ui, full) {
    const [W, H] = size(max); if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
    const x = cv.getContext('2d'); x.setTransform(1, 0, 0, 1, 0, 0); drawBg(x, W, H, full);
    const rects = cellRects(W, H), rr = C.rad * Math.min(W, H);
    cv._cells = rects;
    const order = C.free ? C.order.filter((i) => i < rects.length) : rects.map((_, i) => i);
    for (const i of order) {
      const q = rects[i], cell = C.cells[i], it = cell && C.items[cell.it]; if (!it || q.w < 2 || q.h < 2) continue;
      const im = graded(it, full), iw = im.width, ih = im.height;
      x.save(); x.translate(q.cx, q.cy); x.rotate(q.r);
      if (C.free) { x.shadowColor = 'rgba(0,0,0,.28)'; x.shadowBlur = Math.min(W, H) * 0.02; x.shadowOffsetY = Math.min(W, H) * 0.006; x.fillStyle = '#fff'; x.beginPath(); x.roundRect(-q.w / 2, -q.h / 2, q.w, q.h, Math.min(rr, q.w / 2, q.h / 2)); x.fill(); x.shadowColor = 'transparent'; }
      x.beginPath(); x.roundRect(-q.w / 2, -q.h / 2, q.w, q.h, Math.min(rr, q.w / 2, q.h / 2)); x.clip();
      // фото «по размеру ячейки с обрезкой» × масштаб, сдвиг в долях ячейки, поворот и отражение
      const s = Math.max(q.w / iw, q.h / ih) * cell.z;
      x.translate(cell.dx * q.w, cell.dy * q.h); x.rotate(cell.rot); if (cell.flip) x.scale(-1, 1);
      x.imageSmoothingQuality = 'high'; x.drawImage(im, (-iw * s) / 2, (-ih * s) / 2, iw * s, ih * s);
      x.restore();
      if (ui && C.sel === i) {
        x.save(); x.translate(q.cx, q.cy); x.rotate(q.r); x.strokeStyle = C.swap ? '#ffd60a' : '#c8f53d'; x.lineWidth = Math.max(3, W / 160); x.setLineDash(C.swap ? [W / 60, W / 90] : []);
        x.strokeRect(-q.w / 2, -q.h / 2, q.w, q.h); x.restore();
      }
    }
  }
  function drawIcon(cv, lay) {
    cv.width = 48; cv.height = 48;
    const x = cv.getContext('2d'); x.fillStyle = '#8d8d96';
    lay.forEach((q) => x.fillRect(q[0] * 48 + 1.5, q[1] * 48 + 1.5, q[2] * 48 - 3, q[3] * 48 - 3));
  }
  function freeInit() {
    const n = C.items.length, cols = Math.ceil(Math.sqrt(n)), rows = Math.ceil(n / cols), rnd = U.rng(n * 17 + 3), sz = Math.min(0.62, 1.25 / cols);
    C.fr = C.items.map((_, i) => {
      const it = C.items[C.cells[i] ? C.cells[i].it : i], a = it.img.width / it.img.height, w = a >= 1 ? sz : sz * a, h = a >= 1 ? sz / a : sz;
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
  function panel() {
    const p = $('#cpanel'), n = C.items.length, lays = layoutsFor(n), segs = [['layout', 'Раскладка'], ['canvas', 'Холст'], ['bg', 'Фон'], ['photo', 'Фото']];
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
        h += `<div class="row pp"><button class="chip" data-cact="replace">Заменить</button><button class="chip" data-cact="flip">⇋ Отразить</button><button class="chip" data-cact="rot90">⟳ 90°</button><button class="chip ${C.swap ? 'on' : ''}" data-cact="swap">Поменять местами</button><button class="chip" data-cact="reset">Сбросить</button>${n > 1 ? '<button class="chip" data-cact="remove">Убрать</button>' : ''}</div>
          <div class="scroll">${tools.map(([k, t]) => chip(C.ctool === k, `data-ctool="${k}"`, t)).join('')}</div>`;
        if (C.ctool === 'move') {
          h += `<div class="pp">${slider('Масштаб', 'z', 100, 400, cell.z * 100)}${slider('Поворот фото', 'rot', -180, 180, (cell.rot * 180) / Math.PI)}`
            + (C.free ? slider('Размер', 'fs', 10, 100, C.fr[ci].w * 100) + slider('Наклон', 'fr', -180, 180, (C.fr[ci].r * 180) / Math.PI) : '') + `</div><p class="note pp">${C.free ? 'Тяните фото пальцем, щипок — размер и поворот.' : 'Тяните фото внутри ячейки, щипок — масштаб и поворот.'}</p>`;
        } else if (C.ctool === 'filter') {
          const f = (it.color.filter && it.color.filter.id) || 'none';
          h += `<div class="scroll">${chip(f === 'none', 'data-cf="none"', 'Нет')}${PXFilters.LIST.slice(0, 80).map((x) => chip(f === x.id, `data-cf="${x.id}"`, x.name)).join('')}</div>`
            + (f !== 'none' ? `<div class="pp">${slider('Сила фильтра', 'fk', 0, 100, (it.color.filter.k == null ? 1 : it.color.filter.k) * 100)}</div>` : '');
        } else {
          h += `<div class="pp">${ADJ.map(([k, t]) => slider(t, 'a:' + k, -100, 100, (it.color.adj[k] || 0) * 100)).join('')}</div>`;
        }
      }
    }
    p.innerHTML = h;
    p.querySelectorAll('.lay canvas').forEach((cv, i) => drawIcon(cv, lays[i]));
    if (C.tab === 'bg') requestAnimationFrame(() => p.querySelectorAll('#c-tex canvas').forEach((cv) => { const t = PXBg.texture(cv.dataset.tid, 1, 128); cv.width = cv.height = 56; cv.getContext('2d').drawImage(t, 0, 0, 56, 56); }));
  }
  let rq = 0;
  const redraw = () => { if (rq) return; rq = requestAnimationFrame(() => { rq = 0; draw($('#ccv'), 1100, true, false); }); };
  const redrawNow = () => { cancelAnimationFrame(rq); rq = 0; draw($('#ccv'), 1100, true, false); };

  async function loadItem(file) {
    const n = Math.max(C.items.length + 1, 2), M = Math.round(U.clamp((4096 * 1.25) / Math.sqrt(n), 1100, 3072));
    const s = await PXSource.load(file, { maxTex: 4096 });
    const img = U.fit(s.proxy, M); if (img !== s.proxy) s.proxy.width = 0;
    return { img, prev: U.fit(img, 900), color: { adj: {}, filter: { id: 'none', k: 1 } }, name: file.name || 'фото' };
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
    if (name === 'remove') { const it = cell.it; C.items.splice(it, 1); C.cells.splice(ci, 1); C.cells.forEach((c) => { if (c.it > it) c.it--; }); C.sel = -1; C.swap = false; resetCells(); if (C.free) freeInit(); }
    if (name === 'replace') return pickFiles(false, async ([f]) => { const it = await loadItem(f); it.color = C.items[cell.it].color; C.items[cell.it] = it; Object.assign(cell, { z: 1, dx: 0, dy: 0 }); panel(); redraw(); });
    panel(); redraw();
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
    $('#c-close').onclick = () => { $('#collage').classList.add('hidden'); C.items = []; C.cells = []; PX.collage.onClose && PX.collage.onClose(); };
    $('#c-done').onclick = () => {
      const out = U.canvas(10, 10); draw(out, C.size, false, true);
      $('#collage').classList.add('hidden'); for (const it of C.items) it.gkF = null;
      C.onDone && C.onDone(out);
    };
  }

  PX.collage = {
    _layoutsFor: layoutsFor, MAXN, RATIOS, SIZES, state: C, draw: (cv, max, full) => draw(cv, max, false, full), redrawNow,
    async open(files, onDone) {
      Object.assign(C, { onDone, sel: -1, li: 0, free: false, items: [], cells: [], fr: [], order: [], tab: 'layout', swap: false, ctool: 'move', bg: { t: 'color', c: '#ffffff' } });
      for (const f of Array.from(files).slice(0, MAXN)) C.items.push(await loadItem(f));
      if (C.items.length < 1) return false;
      if (files.length > MAXN && PX.toast) PX.toast(`В коллаже до ${MAXN} фото — взяты первые ${MAXN}`);
      resetCells();
      $('#collage').classList.remove('hidden');
      bind(); panel(); redrawNow();
      return true;
    },
    async add(files) { for (const f of files) if (C.items.length < MAXN) C.items.push(await loadItem(f)); resetCells(); panel(); redrawNow(); },
    addMore() { pickFiles(true, (fs) => PX.collage.add(fs)); },
    panel, act,
  };
})();
