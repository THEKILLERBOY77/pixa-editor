// Текст: шрифты (Google Fonts с кириллицей в fonts/, свои .ttf/.otf), раскладка (интервалы, дуга, вертикаль)
// и растеризация со стилями (заливка цветом/градиентом/текстурой, обводки, тень, свечение, плашка, объём).
// Текст рисуется в свою картинку один раз (кэш), а в кадр/тайл кладётся матрицей — поэтому на тайлах нет швов.
(function (root) {
  'use strict';
  const U = PX.U, M = root.PXGeom.M;
  const FALLBACK = '-apple-system, "Segoe UI", Roboto, Arial, "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif';
  const CATS = [['sans', 'Гротески'], ['serif', 'Антиквы'], ['hand', 'Рукописные'], ['deco', 'Декоративные'], ['mono', 'Моно'], ['pixel', 'Пиксельные'], ['user', 'Мои']];
  const SYSTEM = { id: 'system', name: 'Системный', cat: 'sans', sys: true };
  // старые номера шрифтов (до этапа 7) → новые
  const LEGACY = ['system', 'pt-serif', 'oswald', 'pt-mono', 'great-vibes', 'caveat', 'amatic-sc'];
  let FONTS = [SYSTEM];
  const byId = new Map([['system', SYSTEM]]);
  const state = new Map(); // id → 'loading' | 'ok' | 'err'
  const waits = new Map();
  let onLoad = null, loadT = 0, ready = null;

  function init() {
    if (ready) return ready;
    ready = (async () => {
      try {
        const r = await fetch('fonts/fonts.json'); const list = await r.json();
        for (const f of list) { byId.set(f.id, f); }
        FONTS = [SYSTEM, ...list];
      } catch (e) { console.warn('Шрифты недоступны', e); }
      try { for (const f of (root.PXDB ? await root.PXDB.listFonts() : [])) addUser(f); } catch (e) { console.warn(e); }
    })();
    return ready;
  }
  function addUser(rec) {
    const f = { id: rec.id, name: rec.name, cat: 'user', user: true, buf: rec.buf };
    if (!byId.has(f.id)) FONTS.push(f);
    byId.set(f.id, f); return f;
  }
  const get = (id) => byId.get(typeof id === 'number' ? LEGACY[id] || 'system' : id) || SYSTEM;
  const family = (id) => { const f = get(id); return f.sys ? FALLBACK : `"px-${f.id}", ${FALLBACK}`; };
  const isLoaded = (id) => { const f = get(id); return f.sys || state.get(f.id) === 'ok'; };
  function load(id) {
    const f = get(id); if (f.sys) return Promise.resolve(true);
    if (waits.has(f.id)) return waits.get(f.id);
    state.set(f.id, 'loading');
    const p = (async () => {
      try {
        if (ready) await ready;
        const faces = f.user ? [new FontFace('px-' + f.id, f.buf)] : f.faces.map((fc) => new FontFace('px-' + f.id, `url(fonts/${fc.file})`, { weight: String(fc.weight), unicodeRange: fc.range }));
        await Promise.all(faces.map((x) => { document.fonts.add(x); return x.load(); }));
        state.set(f.id, 'ok');
      } catch (e) { console.warn('Шрифт не загрузился', f.id, e); state.set(f.id, 'err'); }
      clearTimeout(loadT); loadT = setTimeout(() => { cache.clear(); onLoad && onLoad(); }, 30);
      return state.get(f.id) === 'ok';
    })();
    waits.set(f.id, p); return p;
  }
  const ensure = (ids) => Promise.all([...new Set(ids)].map(load));
  // Шрифты документа: тексты и текстовые кисти рисунков
  function used(doc) {
    const s = new Set();
    root.PXDoc.walk(doc.layers, (l) => {
      if (l.kind === 'text') s.add(get(l.font).id);
      if (l.kind === 'drawing') for (const st of l.strokes || []) if (st.mode === 'text') s.add(get(st.font).id);
    });
    return [...s];
  }
  async function importFont(file) {
    const buf = await file.arrayBuffer();
    const name = file.name.replace(/\.(ttf|otf|woff2?)$/i, '').slice(0, 40) || 'Мой шрифт';
    const rec = { id: 'u-' + Date.now().toString(36), name, buf, created: Date.now() };
    const ff = new FontFace('px-' + rec.id, buf); await ff.load(); // проверка, что это шрифт
    document.fonts.add(ff); state.set(rec.id, 'ok'); waits.set(rec.id, Promise.resolve(true));
    if (root.PXDB) await root.PXDB.putFont(rec);
    return addUser(rec);
  }
  async function removeFont(id) { const f = byId.get(id); if (!f || !f.user) return; byId.delete(id); FONTS = FONTS.filter((x) => x.id !== id); if (root.PXDB) await root.PXDB.deleteFont(id); }

  /* ================= Стиль ================= */
  // Поля стиля в слое (всё, что меняют шаблоны текста)
  const KEYS = ['font', 'bold', 'italic', 'underline', 'strike', 'tcase', 'align', 'spacing', 'lineH', 'fill', 'stroke', 'stroke2', 'shadow', 'glow', 'plate', 'depth', 'arc', 'vertical'];
  const LEGACY_KEYS = ['color', 'outline', 'bg'];
  const jc = (o) => JSON.parse(JSON.stringify(o));
  const light = (c) => { try { return U.lum(...U.hex2rgb(c)) > 140; } catch (e) { return true; } };
  function style(l) {
    const st = l.kind === 'sticker';
    const fill = l.fill || { type: 'color', color: l.color || '#ffffff' }, fc = fill.color || (fill.colors && fill.colors[0]) || '#ffffff';
    return {
      text: st ? l.emoji || '' : l.text == null ? '' : String(l.text),
      font: st ? 'system' : get(l.font).id, bold: !st && !!l.bold, italic: !!l.italic, underline: !!l.underline, strike: !!l.strike,
      tcase: l.tcase || 'none', align: l.align || 'center', spacing: l.spacing || 0, lineH: l.lineH || 1.2, fill,
      stroke: l.stroke !== undefined ? l.stroke : l.outline ? { color: light(fc) ? '#000000' : '#ffffff', w: 0.08 } : null,
      stroke2: l.stroke2 || null,
      shadow: l.shadow && typeof l.shadow === 'object' ? l.shadow : l.shadow ? { color: '#000000', op: 0.55, blur: 0.12, dx: 0, dy: 0.04 } : null,
      glow: l.glow || null,
      plate: l.plate !== undefined ? l.plate : l.bg ? { color: light(fc) ? '#000000' : '#ffffff', op: light(fc) ? 0.6 : 0.85, radius: 0.25, pad: 0.2 } : null,
      depth: l.depth || null, arc: l.arc || 0, vertical: !!l.vertical,
    };
  }
  // Переносит стиль шаблона в слой (старые поля удаляются)
  function applyStyle(l, s) {
    for (const k of KEYS.concat(LEGACY_KEYS)) delete l[k];
    for (const k of KEYS) if (s[k] !== undefined && s[k] !== null && s[k] !== false && s[k] !== 0) l[k] = jc(s[k]);
    if (!l.fill) l.fill = { type: 'color', color: '#ffffff' };
    l.stroke = s.stroke ? jc(s.stroke) : null; l.plate = s.plate ? jc(s.plate) : null;
    return l;
  }
  function caseOf(t, c) {
    if (c === 'upper') return t.toLocaleUpperCase('ru');
    if (c === 'lower') return t.toLocaleLowerCase('ru');
    if (c === 'title') return t.toLocaleLowerCase('ru').replace(/(^|[\s\-«"(])(\S)/g, (m, a, b) => a + b.toLocaleUpperCase('ru'));
    return t;
  }
  const fontStr = (s, P) => `${s.italic ? 'italic ' : ''}${s.bold ? '700' : '400'} ${P}px ${family(s.font)}`;

  /* ================= Раскладка ================= */
  // P — кегль в px. Глифы: {t, x, y, r, w} (центр глифа), линии подчёркивания/зачёркивания, рамка содержимого.
  function layout(x, s, P) {
    x.font = fontStr(s, P); x.textAlign = 'center'; x.textBaseline = 'middle';
    const lines = caseOf(s.text || ' ', s.tcase).split('\n'), n = lines.length, sp = s.spacing * P, lh = P * s.lineH;
    const g = [], deco = [];
    const chars = (t) => Array.from(t);
    const wOf = (t) => x.measureText(t).width;
    if (s.vertical) {
      const step = P * Math.max(0.6, s.lineH * 0.85) + sp, colW = P * 1.3;
      const cols = lines.map((t) => chars(t || ' ')), maxN = Math.max(...cols.map((c) => c.length));
      cols.forEach((c, i) => {
        const cx = (i - (n - 1) / 2) * colW, hh = (c.length - 1) * step, top = s.align === 'left' ? -(maxN - 1) * step / 2 : s.align === 'right' ? (maxN - 1) * step / 2 - hh : -hh / 2;
        c.forEach((ch, j) => g.push({ t: ch, x: cx, y: top + j * step, r: 0, w: wOf(ch) }));
      });
    } else {
      const per = sp !== 0 || Math.abs(s.arc) > 0.005;
      const rows = lines.map((t) => {
        if (!per) return { t, w: wOf(t || ' '), cs: null };
        const cs = chars(t).map((ch) => ({ ch, w: wOf(ch) })), w = cs.reduce((a, c) => a + c.w, 0) + sp * Math.max(0, cs.length - 1);
        return { t, w, cs };
      });
      const maxW = Math.max(1, ...rows.map((r) => r.w));
      rows.forEach((r, i) => {
        const y = (i - (n - 1) / 2) * lh, x0 = s.align === 'left' ? -maxW / 2 : s.align === 'right' ? maxW / 2 - r.w : -r.w / 2;
        if (Math.abs(s.arc) > 0.005) {
          const th = s.arc * 2 * Math.PI * 0.95, R0 = Math.max(maxW, P) / Math.abs(th), up = s.arc > 0;
          const Ri = up ? R0 - y : R0 + y, cy = up ? R0 : -R0;
          let pos = x0;
          for (const c of r.cs) {
            const sc = pos + c.w / 2, phi = sc / R0; pos += c.w + sp;
            if (up) g.push({ t: c.ch, x: Ri * Math.sin(phi), y: cy - Ri * Math.cos(phi), r: phi, w: c.w });
            else g.push({ t: c.ch, x: Ri * Math.sin(phi), y: cy + Ri * Math.cos(phi), r: -phi, w: c.w });
          }
          return;
        }
        if (!r.cs) g.push({ t: r.t, x: x0 + r.w / 2, y, r: 0, w: r.w });
        else { let pos = x0; for (const c of r.cs) { g.push({ t: c.ch, x: pos + c.w / 2, y, r: 0, w: c.w }); pos += c.w + sp; } }
        if (r.t.trim()) {
          const th = Math.max(1, P * 0.065);
          if (s.underline) deco.push([x0, y + P * 0.42 - th / 2, r.w, th]);
          if (s.strike) deco.push([x0, y + P * 0.04 - th / 2, r.w, th]);
        }
      });
    }
    // рамка содержимого (повёрнутые глифы — по описанной окружности)
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    const hh = P * 0.62;
    for (const q of g) {
      const hw = q.w / 2; let ex = hw, ey = hh;
      if (q.r) { const c = Math.abs(Math.cos(q.r)), sn = Math.abs(Math.sin(q.r)); ex = hw * c + hh * sn; ey = hw * sn + hh * c; }
      x0 = Math.min(x0, q.x - ex); x1 = Math.max(x1, q.x + ex); y0 = Math.min(y0, q.y - ey); y1 = Math.max(y1, q.y + ey);
    }
    if (!g.length) { x0 = -P / 2; x1 = P / 2; y0 = -hh; y1 = hh; }
    // центрируем содержимое в 0,0
    const ox = (x0 + x1) / 2, oy = (y0 + y1) / 2;
    for (const q of g) { q.x -= ox; q.y -= oy; }
    for (const d of deco) { d[0] -= ox; d[1] -= oy; }
    return { g, deco, w: x1 - x0, h: y1 - y0, P };
  }
  function glyphs(x, L, op) {
    for (const q of L.g) {
      if (q.r) { x.save(); x.translate(q.x, q.y); x.rotate(q.r); op === 'fill' ? x.fillText(q.t, 0, 0) : x.strokeText(q.t, 0, 0); x.restore(); }
      else op === 'fill' ? x.fillText(q.t, q.x, q.y) : x.strokeText(q.t, q.x, q.y);
    }
    if (op === 'fill') for (const d of L.deco) x.fillRect(...d);
    else for (const d of L.deco) x.strokeRect(...d);
  }
  const rgba = (c, a) => { const [r, g, b] = U.hex2rgb(c || '#000000'); return `rgba(${r},${g},${b},${a == null ? 1 : a})`; };
  const shade = (c, k) => { const [r, g, b] = U.hex2rgb(c); const f = (v) => Math.round(U.clamp(v * k, 0, 255)); return `rgb(${f(r)},${f(g)},${f(b)})`; };
  // Поля вокруг содержимого под эффекты (px)
  function padOf(s, P) {
    let p = P * 0.08;
    const sw = (s.stroke ? s.stroke.w : 0) + (s.stroke2 ? s.stroke2.w : 0);
    p = Math.max(p, sw * P + 2);
    if (s.shadow) p = Math.max(p, (s.shadow.blur * 2.2 + Math.max(Math.abs(s.shadow.dx), Math.abs(s.shadow.dy))) * P + sw * P + 2);
    if (s.glow) p = Math.max(p, s.glow.r * 2.4 * P + sw * P + 2);
    if (s.depth) p = Math.max(p, s.depth.d * P + sw * P + 2);
    if (s.plate) p = Math.max(p, s.plate.pad * P + 2);
    return Math.ceil(p);
  }
  function plateRect(L, s) { const pd = s.plate.pad * L.P; return [-L.w / 2 - pd, -L.h / 2 - pd * 0.7, L.w + 2 * pd, L.h + 1.4 * pd]; }
  // Тень/свечение без самого текста: текст уносится за край, его тень — на место
  function shadowPass(x, L, s, color, blur, dx, dy, OFF) {
    x.save(); x.shadowColor = color; x.shadowBlur = blur; x.shadowOffsetX = dx + OFF; x.shadowOffsetY = dy;
    x.translate(-OFF, 0); x.fillStyle = '#000'; x.strokeStyle = '#000'; x.lineJoin = 'round';
    const sw = (s.stroke ? s.stroke.w : 0) + (s.stroke2 ? s.stroke2.w : 0);
    if (sw > 0) { x.lineWidth = 2 * sw * L.P; glyphs(x, L, 'stroke'); }
    glyphs(x, L, 'fill'); x.restore();
  }
  // Рисует текст в x (центр — 0,0, единицы — px картинки)
  function paint(x, s, L) {
    const P = L.P;
    x.font = fontStr(s, P); x.textAlign = 'center'; x.textBaseline = 'middle'; x.lineJoin = 'round'; x.miterLimit = 2;
    const OFF = 20000 + L.w * 4;
    if (s.plate) {
      const [px, py, pw, ph] = plateRect(L, s); x.fillStyle = rgba(s.plate.color, s.plate.op == null ? 1 : s.plate.op);
      x.beginPath(); x.roundRect(px, py, pw, ph, Math.min(ph / 2, pw / 2, s.plate.radius * P)); x.fill();
    }
    if (s.shadow) shadowPass(x, L, s, rgba(s.shadow.color, s.shadow.op == null ? 0.6 : s.shadow.op), s.shadow.blur * P, s.shadow.dx * P, s.shadow.dy * P, OFF);
    if (s.glow) { const c = rgba(s.glow.color, 1); shadowPass(x, L, s, c, s.glow.r * P, 0, 0, OFF); shadowPass(x, L, s, c, s.glow.r * P * 0.45, 0, 0, OFF); }
    if (s.depth && s.depth.d > 0) {
      const steps = Math.min(48, Math.max(2, Math.ceil(s.depth.d * P))), a = ((s.depth.angle == null ? 135 : s.depth.angle) * Math.PI) / 180, dx = Math.sin(a), dy = -Math.cos(a);
      const dc = s.depth.color || shade(s.fill.color || '#888888', 0.55);
      x.fillStyle = dc; x.strokeStyle = dc;
      const sw = s.stroke ? s.stroke.w : 0;
      for (let i = steps; i >= 1; i--) {
        const k = (s.depth.d * P * i) / steps; x.save(); x.translate(dx * k, dy * k);
        if (sw > 0) { x.lineWidth = 2 * sw * P; glyphs(x, L, 'stroke'); }
        glyphs(x, L, 'fill'); x.restore();
      }
    }
    if (s.stroke2 && s.stroke2.w > 0) { x.strokeStyle = s.stroke2.color; x.lineWidth = 2 * (s.stroke2.w + (s.stroke ? s.stroke.w : 0)) * P; glyphs(x, L, 'stroke'); }
    if (s.stroke && s.stroke.w > 0) { x.strokeStyle = s.stroke.color; x.lineWidth = 2 * s.stroke.w * P; glyphs(x, L, 'stroke'); }
    const f = s.fill;
    if (!f || f.type === 'color') { x.fillStyle = (f && f.color) || '#ffffff'; glyphs(x, L, 'fill'); return; }
    // градиент/текстура: маска текста → source-in
    const c = x.canvas, T = U.canvas(c.width, c.height), t = T.getContext('2d');
    t.setTransform(x.getTransform()); t.font = x.font; t.textAlign = 'center'; t.textBaseline = 'middle'; t.fillStyle = '#fff'; glyphs(t, L, 'fill');
    t.globalCompositeOperation = 'source-in';
    const bw = L.w, bh = L.h;
    if (f.type === 'grad') {
      const a = ((f.angle == null ? 90 : f.angle) * Math.PI) / 180, dx = Math.sin(a), dy = -Math.cos(a), hl = Math.abs(bw / 2 * dx) + Math.abs(bh / 2 * dy);
      const gr = t.createLinearGradient(-dx * hl, -dy * hl, dx * hl, dy * hl), cs = f.colors || ['#ffffff', '#000000'];
      cs.forEach((col, i) => gr.addColorStop(cs.length === 1 ? 0 : i / (cs.length - 1), col));
      t.fillStyle = gr; t.fillRect(-bw / 2 - 4, -bh / 2 - 4, bw + 8, bh + 8);
    } else if (f.type === 'tex' && root.PXBg) {
      const im = root.PXBg.texture(f.tex, bw / Math.max(1, bh), 1024), k = im ? Math.max(bw / im.width, bh / im.height) : 1;
      t.imageSmoothingQuality = 'high'; if (im) t.drawImage(im, -im.width * k / 2, -im.height * k / 2, im.width * k, im.height * k);
    }
    x.save(); x.setTransform(1, 0, 0, 1, 0, 0); x.drawImage(T, 0, 0); x.restore(); T.width = 0;
  }

  /* ================= Картинка текста ================= */
  const cache = new Map();
  const mctx = document.createElement('canvas').getContext('2d');
  // k — px картинки на px исходника; size — кегль в px исходника
  function bitmap(s, size, k) {
    const kq = Math.pow(2, Math.round(Math.log2(Math.max(1e-4, k)) * 8) / 8);
    const key = JSON.stringify([s, size, kq, isLoaded(s.font)]);
    const hit = cache.get(key); if (hit) { cache.delete(key); cache.set(key, hit); return hit; }
    let P = size * kq, L = layout(mctx, s, P), pad = padOf(s, P);
    let W = Math.ceil(L.w + 2 * pad) + 2, H = Math.ceil(L.h + 2 * pad) + 2;
    const lim = Math.min(1, 8192 / Math.max(W, H), Math.sqrt(12e6 / (W * H)));
    let kk = kq;
    if (lim < 1) { kk = kq * lim; P = size * kk; L = layout(mctx, s, P); pad = padOf(s, P); W = Math.ceil(L.w + 2 * pad) + 2; H = Math.ceil(L.h + 2 * pad) + 2; }
    const c = U.canvas(W, H), x = c.getContext('2d');
    x.translate(W / 2, H / 2); paint(x, s, L);
    let bw = L.w, bh = L.h; if (s.plate) { const r = plateRect(L, s); bw = r[2]; bh = r[3]; }
    const r = { c, k: kk, w: bw / kk, h: bh / kk };
    cache.set(key, r);
    while (cache.size > 24) { const old = cache.keys().next().value; const o = cache.get(old); o.c.width = 0; cache.delete(old); }
    if (!isLoaded(s.font)) load(s.font);
    return r;
  }
  // Слой текста: m — матрица локальных координат слоя (px исходника, центр 0,0) → px холста
  function draw(ctx, l, m, env) {
    const s = style(l), size = l.size * env.long, sc = Math.hypot(m[0], m[1]) || 1;
    const b = bitmap(s, size, sc * 1.02);
    l._w = b.w; l._h = b.h;
    ctx.save(); ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
    ctx.setTransform(...M.chain(m, M.S(1 / b.k, 1 / b.k), M.T(-b.c.width / 2, -b.c.height / 2)));
    ctx.drawImage(b.c, 0, 0); ctx.restore();
  }
  function measure(l, env) {
    const s = style(l), size = l.size * env.long, P = Math.min(size, 400), L = layout(mctx, s, P);
    let w = L.w, h = L.h; if (s.plate) { const r = plateRect(L, s); w = r[2]; h = r[3]; }
    l._w = (w * size) / P; l._h = (h * size) / P; return [l._w, l._h];
  }
  // Миниатюра стиля в canvas (вписана с полями)
  function thumb(c, st, text) {
    const s = style(Object.assign({ kind: 'text', text }, st)), x = c.getContext('2d'); x.clearRect(0, 0, c.width, c.height);
    let P = c.height * 0.42, L = layout(mctx, s, P), pad = padOf(s, P);
    const k = Math.min(1, (c.width * 0.92) / (L.w + 2 * pad), (c.height * 0.92) / (L.h + 2 * pad)); P *= k; L = layout(mctx, s, P);
    x.save(); x.translate(c.width / 2, c.height / 2); paint(x, s, L); x.restore();
    if (!isLoaded(s.font)) load(s.font);
  }
  root.PXText = {
    init, CATS, LEGACY, KEYS, get, family, load, ensure, isLoaded, used, importFont, removeFont, style, applyStyle, layout, draw, measure, thumb, fontStr,
    get FONTS() { return FONTS; }, set onLoad(f) { onLoad = f; }, clear: () => { for (const v of cache.values()) v.c.width = 0; cache.clear(); },
  };
})(typeof self !== 'undefined' ? self : globalThis);
