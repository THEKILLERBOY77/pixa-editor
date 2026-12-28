// Картинки слоёв и всё, что нужно новым слоям и «Фону» (этап 6):
//   PXAssets — наложенные фото, маски вырезки и фото для фона. В документе хранится только id,
//              сами файлы — в проекте (IndexedDB). Фото хранятся как есть; для превью — копия ≤ 2048,
//              на экспорте — полный размер (до предела холста iOS).
//   PXMask   — уточнение края маски (сдвиг, растушёвка), тень и обводка объекта. Всё считается в пространстве
//              исходника в разрешении маски, поэтому на тайлах экспорта нет швов.
//   PXBg     — пресеты градиентов и ≥ 30 процедурных фонов-текстур.
//   PXShapes — контуры фигур.
//   PXBlend  — «Яркий свет», которого нет среди режимов canvas.
(function (root) {
  'use strict';
  const U = PX.U;

  /* ============================ PXAssets ============================ */
  const PREV = 2048, MAXFULL = 16e6; // MAXFULL — площадь полной копии наложенного фото на экспорте (холст iOS ≤ 16.7 Мп)
  const store = new Map(); // id → { id, kind: 'photo'|'mask', blob, w, h, prev, full }
  let seq = 0;
  const newId = (p) => `${p}${Date.now().toString(36)}${(seq++).toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  async function decodeBlob(blob) {
    try { return await createImageBitmap(blob, { imageOrientation: 'from-image' }); }
    catch (e) { try { return await createImageBitmap(blob); } catch (e2) {} }
    const url = URL.createObjectURL(blob);
    try { const im = new Image(); im.src = url; await im.decode(); return im; } finally { setTimeout(() => URL.revokeObjectURL(url), 1000); }
  }
  const dims = (im) => [im.naturalWidth || im.width, im.naturalHeight || im.height];
  const close = (im) => { try { im && im.close && im.close(); } catch (e) {} };
  const toBlob = (c, type = 'image/png', q) => new Promise((r) => c.toBlob(r, type, q));
  function scaled(im, w, h, max) {
    const k = Math.min(1, max / Math.max(w, h)), c = U.canvas(Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k))), x = c.getContext('2d');
    x.imageSmoothingQuality = 'high'; x.drawImage(im, 0, 0, c.width, c.height); return c;
  }
  const Assets = {
    // Фото из галереи хранится как есть, без пережатия и уменьшения (прозрачность — тоже); для превью — копия ≤ 2048
    async addPhoto(file) {
      const blob = await root.PXSource.own(file), im = await decodeBlob(blob), [w, h] = dims(im), prev = scaled(im, w, h, PREV); close(im);
      const id = newId('A'); store.set(id, { id, kind: 'photo', blob, w, h, prev, full: null }); return id;
    },
    // Маска (альфа холста) — хранится целиком, она и так не больше прокси
    async addMask(canvas) {
      const id = newId('K'), blob = await toBlob(canvas);
      store.set(id, { id, kind: 'mask', blob, w: canvas.width, h: canvas.height, prev: canvas, full: null }); return id;
    },
    get: (id) => store.get(id) || null,
    has: (id) => store.has(id),
    // картинка для рисования: при экспорте — полная (если подготовлена), иначе превью
    img(id, full) { const a = store.get(id); if (!a) return null; return (full && a.full) || a.prev; },
    // на экспорте — в полном размере, но не больше предела холста iOS (MAXFULL px², сторона ≤ 8192)
    async prepareFull(ids) {
      for (const id of ids) {
        const a = store.get(id); if (!a || a.kind !== 'photo' || a.full || Math.max(a.w, a.h) <= PREV) continue;
        const k = Math.min(1, Math.sqrt(MAXFULL / (a.w * a.h)), 8192 / Math.max(a.w, a.h));
        if (k >= 1) { a.full = await decodeBlob(a.blob); continue; }
        const W = Math.max(1, Math.round(a.w * k)), H = Math.max(1, Math.round(a.h * k));
        try { a.full = await createImageBitmap(a.blob, { resizeWidth: W, resizeHeight: H, resizeQuality: 'high', imageOrientation: 'from-image' }); if (a.full.width !== W || a.full.height !== H) throw new Error('размер'); }
        catch (e) { close(a.full); const im = await decodeBlob(a.blob); a.full = scaled(im, a.w, a.h, Math.max(W, H)); close(im); }
      }
    },
    releaseFull() { for (const a of store.values()) if (a.full) { close(a.full); a.full = null; } },
    clear() { this.releaseFull(); store.clear(); Mask.clear(); },
    // для проекта: [{id, kind, blob, w, h}]
    list() { return [...store.values()].map((a) => ({ id: a.id, kind: a.kind, blob: a.blob, w: a.w, h: a.h })); },
    async restore(list) {
      for (const r of list || []) {
        if (!r || !r.blob || store.has(r.id)) continue;
        try {
          const im = await decodeBlob(r.blob), [w, h] = dims(im);
          const prev = r.kind === 'mask' ? scaled(im, w, h, 1e9) : scaled(im, w, h, PREV); close(im);
          store.set(r.id, { id: r.id, kind: r.kind, blob: r.blob, w: r.w || w, h: r.h || h, prev, full: null });
        } catch (e) { console.warn('Не удалось восстановить картинку слоя', e); }
      }
    },
    // id картинок, на которые ссылается документ
    used(doc) {
      const s = new Set();
      root.PXDoc.walk(doc.layers, (l) => { if (l.asset) s.add(l.asset); if (l.mask && typeof l.mask === 'string') s.add(l.mask); if (l.fill && l.fill.asset) s.add(l.fill.asset); });
      for (const o of doc.ops) { if (o.type === 'bg') { if (o.asset) s.add(o.asset); if (o.mask) s.add(o.mask); } }
      return [...s];
    },
  };

  /* ============================ PXMask ============================ */
  // Альфа маски → Float32 0..1
  function alphaF(c) { const d = U.ctx(c).getImageData(0, 0, c.width, c.height).data, a = new Float32Array(c.width * c.height); for (let i = 0; i < a.length; i++) a[i] = d[i * 4 + 3] / 255; return a; }
  function boxF(a, w, h, r) { // размытие одного канала, 3 прохода box
    r = Math.max(1, Math.round(r)); let s = a;
    for (let p = 0; p < 3; p++) s = U.boxBlur(s, w, h, r, 1, 1);
    return s;
  }
  function canvasOf(a, w, h, rgb = [255, 255, 255]) {
    const c = U.canvas(w, h), x = c.getContext('2d'), id = x.createImageData(w, h), d = id.data;
    for (let i = 0; i < a.length; i++) { d[i * 4] = rgb[0]; d[i * 4 + 1] = rgb[1]; d[i * 4 + 2] = rgb[2]; d[i * 4 + 3] = U.clamp(a[i], 0, 1) * 255; }
    x.putImageData(id, 0, 0); return c;
  }
  // Кэш производных масок: до 24 штук и не больше ~150 МБ пикселей (ползунки края на маске 2560×1920 иначе
  // набирали бы сотни мегабайт)
  const mcache = new Map(); let mbytes = 0;
  const bytesOf = (v) => (!v ? 0 : v.width ? v.width * v.height * 4 : bytesOf(v.F) + bytesOf(v.B));
  function cached(key, fn) {
    if (mcache.has(key)) { const v = mcache.get(key); mcache.delete(key); mcache.set(key, v); return v; }
    const v = fn(); mcache.set(key, v); mbytes += bytesOf(v);
    for (const [k, x] of mcache) { if (mcache.size <= 1 || (mcache.size <= 24 && mbytes <= 150e6)) break; mcache.delete(k); mbytes -= bytesOf(x); }
    return v;
  }
  // Сдвиг края (shift < 0 — внутрь, > 0 — наружу) и растушёвка; величины — доли длинной стороны маски
  function refineA(a, w, h, shift, feather) {
    const L = Math.max(w, h);
    if (shift) {
      const r = Math.max(1, Math.abs(shift) * L), b = boxF(a, w, h, r / 1.7), t = shift > 0 ? 0.12 : 0.88, o = new Float32Array(a.length);
      for (let i = 0; i < a.length; i++) o[i] = U.smooth(t - 0.1, t + 0.1, b[i]);
      a = o;
    }
    if (feather) a = boxF(a, w, h, Math.max(1, feather * L / 1.7));
    return a;
  }
  // Цвет объекта (F) и фона (B) у края маски: среднее уверенно-внутренних / уверенно-внешних пикселей прокси рядом
  // (смешанные пиксели края не берутся). В ½ разрешения маски; альфа 255 — цвет есть, 0 — рядом не нашлось.
  function edgeFields(key, mask, src) {
    return cached(`e|${key}`, () => {
      const k = Math.max(mask.width, mask.height) > 1400 ? 0.5 : 1, w = Math.max(1, Math.round(mask.width * k)), h = Math.max(1, Math.round(mask.height * k)), N = w * h;
      const get = (im) => { const c = U.canvas(w, h), x = U.ctx(c); x.imageSmoothingQuality = 'high'; x.drawImage(im, 0, 0, w, h); const d = x.getImageData(0, 0, w, h).data; c.width = c.height = 0; return d; };
      const md = get(mask), sd = get(src), e = new Float32Array(N);
      for (let i = 0; i < N; i++) { const v = md[i * 4 + 3]; if (v > 4 && v < 251) e[i] = 1; }
      const near = U.boxBlur(e, w, h, 1, 1, 1), out = [];
      for (const inside of [true, false]) {
        const s = new Float32Array(N * 4);
        for (let i = 0; i < N; i++) { const v = md[i * 4 + 3]; if (near[i] > 0 || (inside ? v < 251 : v > 4)) continue; s[i * 4] = sd[i * 4]; s[i * 4 + 1] = sd[i * 4 + 1]; s[i * 4 + 2] = sd[i * 4 + 2]; s[i * 4 + 3] = 1; }
        const b = U.boxBlur(s, w, h, 3, 4, 4), c = U.canvas(w, h), x = c.getContext('2d'), id = x.createImageData(w, h), d = id.data;
        for (let i = 0; i < N; i++) { const q = b[i * 4 + 3]; if (q < 0.03) continue; d[i * 4] = b[i * 4] / q; d[i * 4 + 1] = b[i * 4 + 1] / q; d[i * 4 + 2] = b[i * 4 + 2] / q; d[i * 4 + 3] = 255; }
        x.putImageData(id, 0, 0); out.push(c);
      }
      return { F: out[0], B: out[1] };
    });
  }
  const Mask = {
    clear: () => { mcache.clear(); mbytes = 0; },
    // id маски (или холст) с уточнением края → холст той же величины
    refined(key, canvas, shift = 0, feather = 0) {
      if (!shift && !feather) return canvas;
      return cached(`r|${key}|${shift}|${feather}`, () => { const w = canvas.width, h = canvas.height; return canvasOf(refineA(alphaF(canvas), w, h, shift, feather), w, h); });
    },
    // тень: размытая маска, сдвинутая вниз (dist, blur — доли длинной стороны маски)
    shadow(key, canvas, dist, blur) {
      return cached(`s|${key}|${dist}|${blur}`, () => {
        const w = canvas.width, h = canvas.height, L = Math.max(w, h), a = alphaF(canvas), dy = Math.round(dist * L), o = new Float32Array(a.length);
        for (let y = 0; y < h; y++) { const sy = y - dy; if (sy < 0 || sy >= h) continue; o.set(a.subarray(sy * w, sy * w + w), y * w); }
        return canvasOf(boxF(o, w, h, Math.max(1, blur * L / 1.7)), w, h, [0, 0, 0]);
      });
    },
    // обводка («стикер»): расширенная маска минус сама маска
    outline(key, canvas, width) {
      return cached(`o|${key}|${width}`, () => {
        const w = canvas.width, h = canvas.height, L = Math.max(w, h), a = alphaF(canvas), r = Math.max(1, width * L);
        const b = boxF(a, w, h, r / 1.7), o = new Float32Array(a.length);
        for (let i = 0; i < a.length; i++) o[i] = U.smooth(0.02, 0.12, b[i]);
        return canvasOf(o, w, h);
      });
    },
    // рамка объекта по маске в долях (0..1): [u0, v0, u1, v1] или null
    bbox(canvas) {
      const w = canvas.width, h = canvas.height, d = U.ctx(canvas).getImageData(0, 0, w, h).data;
      let x0 = w, y0 = h, x1 = -1, y1 = -1;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (d[(y * w + x) * 4 + 3] > 24) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
      return x1 < 0 ? null : [x0 / w, y0 / h, (x1 + 1) / w, (y1 + 1) / h];
    },
    // «Быстрое» выделение: заливка от точек по цвету с допуском, которая не переходит сильные края,
    // затем закрытие дырок и сглаживание. d — RGBA w×h, seeds — [[x,y], …] в px. Возвращает Uint8Array 0/255.
    quick(d, w, h, seeds, tol) {
      const N = w * h, out = new Uint8Array(N), t2 = (tol * 255 * 1.25) ** 2, e2 = (tol * 255 * 0.9 + 18) ** 2, seen = new Uint32Array(N);
      let pass = 0;
      for (const [sx0, sy0] of seeds) {
        const sx = Math.round(sx0), sy = Math.round(sy0); if (sx < 0 || sy < 0 || sx >= w || sy >= h) continue;
        const s0 = sy * w + sx; if (out[s0]) continue;
        pass++; const r0 = d[s0 * 4], g0 = d[s0 * 4 + 1], b0 = d[s0 * 4 + 2], st = [s0]; seen[s0] = pass;
        while (st.length) {
          const i = st.pop(), px = i % w, py = (i / w) | 0, q = i * 4; out[i] = 255;
          for (const j of [px > 0 ? i - 1 : -1, px < w - 1 ? i + 1 : -1, py > 0 ? i - w : -1, py < h - 1 ? i + w : -1]) {
            if (j < 0 || seen[j] === pass || out[j]) continue; seen[j] = pass;
            const k = j * 4, dr = d[k] - r0, dg = d[k + 1] - g0, db = d[k + 2] - b0, er = d[k] - d[q], eg = d[k + 1] - d[q + 1], eb = d[k + 2] - d[q + 2];
            if (dr * dr + dg * dg + db * db <= t2 && er * er + eg * eg + eb * eb <= e2) st.push(j);
          }
        }
      }
      // закрыть мелкие дырки (радиус ~0.3% стороны): расширить и сузить на одну и ту же величину (порог 0.3 и 0.7 —
      // симметрично), край остаётся на месте; затем сгладить край на ±1 px по его центру — без кольца старого фона
      const r = Math.max(1, Math.round(Math.max(w, h) * 0.003)), f = new Float32Array(N); for (let i = 0; i < N; i++) f[i] = out[i] / 255;
      const b = boxF(f, w, h, r); for (let i = 0; i < N; i++) f[i] = b[i] > 0.3 ? 1 : 0;
      const b2 = boxF(f, w, h, r); for (let i = 0; i < N; i++) f[i] = b2[i] > 0.7 ? 1 : 0;
      const a = U.boxBlur(f, w, h, 1, 1, 1); for (let i = 0; i < N; i++) out[i] = Math.round(a[i] * 255);
      return out;
    },
    // Резкий край вырезки на экспорте. Маска хранится в разрешении прокси; когда участок крупнее (sc — px участка
    // на px маски, > 1.25), в полосе её мягкого края доля объекта считается заново по цвету самого пикселя:
    // где он между цветом объекта (F) и фона (B) рядом. Поля F/B — из прокси, точечно: на тайлах нет швов.
    // mt — маска в участке (меняется), img — пиксели участка, put(картинка в пространстве маски) → холст участка.
    sharpen(mt, img, key, mask, src, sc, put) {
      if (!key || !src || !src.proxy || !(sc > 1.25)) return mt;
      const w = mt.width, h = mt.height, mx = U.ctx(mt), md = mx.getImageData(0, 0, w, h), a = md.data;
      let x0 = w, y0 = h, x1 = -1, y1 = -1;
      for (let y = 0; y < h; y++) for (let x = 0, i = y * w * 4 + 3; x < w; x++, i += 4) { const v = a[i]; if (v > 0 && v < 255) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; } }
      if (x1 < 0) return mt;
      const f = edgeFields(`${key}|${src.id}`, mask, src.proxy), Fc = put(f.F), Bc = put(f.B), bw = x1 - x0 + 1, bh = y1 - y0 + 1;
      const I = U.ctx(img).getImageData(x0, y0, bw, bh).data, F = U.ctx(Fc).getImageData(x0, y0, bw, bh).data, B = U.ctx(Bc).getImageData(x0, y0, bw, bh).data;
      Fc.width = Fc.height = Bc.width = Bc.height = 0;
      for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) {
        const i = (y * bw + x) * 4, o = ((y0 + y) * w + x0 + x) * 4 + 3, v = a[o];
        if (v === 0 || v === 255 || F[i + 3] < 128 || B[i + 3] < 128 || I[i + 3] < 128) continue;
        const dr = F[i] - B[i], dg = F[i + 1] - B[i + 1], db = F[i + 2] - B[i + 2], dd = dr * dr + dg * dg + db * db; if (dd < 225) continue;
        const ir = I[i] - B[i], ig = I[i + 1] - B[i + 1], ib = I[i + 2] - B[i + 2], t = (ir * dr + ig * dg + ib * db) / dd, dl = Math.sqrt(dd);
        const er = ir - t * dr, eg = ig - t * dg, eb = ib - t * db; if (er * er + eg * eg + eb * eb > (0.45 * dl + 12) ** 2) continue; // цвет не из этой пары — оставить как было
        const k = U.smooth(15, 45, dl); a[o] = Math.round(v + (U.smooth(0.15, 0.85, t) * 255 - v) * k);
      }
      mx.putImageData(md, 0, 0); return mt;
    },
    area(canvas) { const d = U.ctx(canvas).getImageData(0, 0, canvas.width, canvas.height).data; let s = 0; for (let i = 3; i < d.length; i += 4) s += d[i]; return s / 255 / (canvas.width * canvas.height); },
  };

  /* ============================ PXBg ============================ */
  // Градиенты: [название, цвета, угол°]
  const GRADS = [
    ['Персик', ['#ff9a9e', '#fad0c4'], 135], ['Лаванда', ['#a18cd1', '#fbc2eb'], 135], ['Ночь', ['#0f2027', '#2c5364'], 160], ['Рассвет', ['#ffecd2', '#fcb69f'], 135],
    ['Море', ['#2193b0', '#6dd5ed'], 120], ['Мята', ['#d4fc79', '#96e6a1'], 135], ['Закат', ['#ff512f', '#f09819'], 135], ['Слива', ['#41295a', '#2f0743'], 150],
    ['Небо', ['#89f7fe', '#66a6ff'], 180], ['Розовое золото', ['#f6d365', '#fda085'], 135], ['Карамель', ['#c79081', '#dfa579'], 135], ['Аврора', ['#00c9ff', '#92fe9d'], 120],
    ['Вишня', ['#eb3349', '#f45c43'], 135], ['Графит', ['#232526', '#414345'], 160], ['Сирень', ['#e0c3fc', '#8ec5fc'], 135], ['Лимонад', ['#fff1a8', '#ffb199'], 160],
    ['Изумруд', ['#11998e', '#38ef7d'], 135], ['Фламинго', ['#ff758c', '#ff7eb3'], 135], ['Космос', ['#1d2671', '#c33764'], 135], ['Песок', ['#e6dada', '#c9b7a5'], 160],
    ['Облако', ['#ffffff', '#dfe9f3'], 180], ['Неон', ['#f72585', '#4cc9f0'], 120], ['Хвоя', ['#134e5e', '#71b280'], 150], ['Радуга', ['#ff6a88', '#ffd56a', '#6affb1', '#6ac8ff'], 120],
  ];
  // Размер эталона: кадр той же пропорции с длинной стороной 2048 px
  const refSize = (fw, fh) => { const a = fw / fh; return a >= 1 ? [2048, Math.max(1, Math.round(2048 / a))] : [Math.max(1, Math.round(2048 * a)), 2048]; };
  // Шум «значение на решётке», oct октав, участок (ox, oy, w×h) кадра; k — px кадра на 1 px эталона rw×rh, cell — клетка
  // первой октавы в px эталона. Узлы решётки берутся сразу для всего эталона от одного генератора, поэтому тайл экспорта
  // совпадает с тем же местом целой картинки и превью, а рисунок не зависит от разрешения.
  function fbmRect(ox, oy, w, h, k, cell, oct, rnd, rw, rh) {
    const o = new Float32Array(w * h), ix = new Int32Array(w), sx = new Float32Array(w); let amp = 0.5, tot = 0;
    for (let n = 0; n < oct; n++) {
      const cr = Math.max(1, cell / 2 ** n), c = Math.max(1, cell * k / 2 ** n), gw = Math.ceil(rw / cr) + 2, gh = Math.ceil(rh / cr) + 2, g = new Float32Array(gw * gh);
      for (let i = 0; i < g.length; i++) g[i] = rnd();
      for (let x = 0; x < w; x++) { const f = (ox + x) / c, i = Math.min(gw - 2, Math.floor(f)), t = f - i; ix[x] = i; sx[x] = t * t * (3 - 2 * t); }
      for (let y = 0; y < h; y++) {
        const f = (oy + y) / c, iy = Math.min(gh - 2, Math.floor(f)), t = f - iy, sy = t * t * (3 - 2 * t), row = iy * gw;
        for (let x = 0, q = y * w; x < w; x++, q++) { const i = row + ix[x], s = sx[x], a = g[i] + (g[i + 1] - g[i]) * s, b = g[i + gw] + (g[i + gw + 1] - g[i + gw]) * s; o[q] += (a + (b - a) * sy) * amp; }
      }
      tot += amp; amp *= 0.5;
    }
    for (let i = 0; i < o.length; i++) o[i] /= tot;
    return o;
  }
  const hex = (s) => U.hex2rgb(s);
  // цвет a→b (t 0..1) прямо в RGBA-буфер
  const put = (d, o, a, b, t) => { d[o] = a[0] + (b[0] - a[0]) * t; d[o + 1] = a[1] + (b[1] - a[1]) * t; d[o + 2] = a[2] + (b[2] - a[2]) * t; d[o + 3] = 255; };
  // Генератор текстуры рисует участок (ox, oy, w×h) кадра fw×fh в холст участка x (без трансформации).
  // Пиксельная: fbm (клетка cell при длинной стороне 512 px, oct октав), раскраска paint(d, o, шум, X, Y, fw, fh) —
  // считается в каждой точке участка, то есть в разрешении экспорта.
  function pixTex(cell, oct, paint) {
    return (x, fw, fh, ox, oy, w, h, seed, [rw, rh] = refSize(fw, fh)) => {
      const R = Math.max(rw, rh), f = fbmRect(ox, oy, w, h, Math.max(fw, fh) / R, cell * R / 512, oct, U.rng(seed), rw, rh), id = x.createImageData(w, h), d = id.data;
      for (let j = 0, i = 0; j < h; j++) for (let q = 0; q < w; q++, i++) paint(d, i * 4, f[i], ox + q, oy + j, fw, fh);
      x.putImageData(id, 0, 0);
    };
  }
  const grain = (c1, c2, cell, oct, k = 1) => { const a = hex(c1), b = hex(c2); return pixTex(cell, oct, (d, o, n) => put(d, o, a, b, U.clamp((n - 0.5) * k + 0.5, 0, 1))); };
  const marble = (c1, c2, freq) => { const a = hex(c2), b = hex(c1); return pixTex(160, 5, (d, o, n, X, Y, fw) => put(d, o, a, b, Math.pow(Math.abs(Math.sin((X / fw) * freq + (Y / fw) * freq * 0.6 + n * 9)), 0.25))); };
  // Векторная: рисуется в координатах кадра (участок — сдвигом), поэтому края резкие в любом разрешении
  const vec = (draw) => Object.assign((x, fw, fh, ox, oy, w, h, seed) => { x.save(); x.setTransform(1, 0, 0, 1, -ox, -oy); draw(x, fw, fh, Math.max(fw, fh), U.rng(seed)); x.restore(); }, { vec: true });
  const bokeh = (bg1, bg2, cols, n) => vec((x, w, h, L, rnd) => {
    const g = x.createLinearGradient(0, 0, w, h); g.addColorStop(0, bg1); g.addColorStop(1, bg2); x.fillStyle = g; x.fillRect(0, 0, w, h);
    for (let i = 0; i < n; i++) { const r = L * (0.02 + rnd() * 0.07), cx = rnd() * w, cy = rnd() * h, col = cols[(rnd() * cols.length) | 0], gr = x.createRadialGradient(cx, cy, 0, cx, cy, r);
      gr.addColorStop(0, col + 'aa'); gr.addColorStop(0.75, col + '55'); gr.addColorStop(1, col + '00'); x.fillStyle = gr; x.beginPath(); x.arc(cx, cy, r, 0, 7); x.fill(); }
  });
  const stars = (bg1, bg2, n, neb) => vec((x, w, h, L, rnd) => {
    const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, bg1); g.addColorStop(1, bg2); x.fillStyle = g; x.fillRect(0, 0, w, h);
    if (neb) for (let i = 0; i < 6; i++) { const cx = rnd() * w, cy = rnd() * h, r = L * (0.15 + rnd() * 0.3), gr = x.createRadialGradient(cx, cy, 0, cx, cy, r), col = neb[i % neb.length]; gr.addColorStop(0, col + '55'); gr.addColorStop(1, col + '00'); x.fillStyle = gr; x.fillRect(0, 0, w, h); }
    for (let i = 0; i < n; i++) { const s = L * 0.0012 * (0.5 + rnd() * rnd() * 3); x.fillStyle = `rgba(255,255,${220 + rnd() * 35},${0.4 + rnd() * 0.6})`; x.beginPath(); x.arc(rnd() * w, rnd() * h, s, 0, 7); x.fill(); }
  });
  const meshGrad = (cols) => vec((x, w, h, L, rnd) => {
    x.fillStyle = cols[0]; x.fillRect(0, 0, w, h);
    cols.slice(1).forEach((col, i) => { const cx = (0.15 + 0.7 * rnd()) * w, cy = (0.1 + 0.8 * ((i + rnd()) / (cols.length - 1))) * h, r = L * (0.45 + rnd() * 0.3), gr = x.createRadialGradient(cx, cy, 0, cx, cy, r); gr.addColorStop(0, col); gr.addColorStop(1, col + '00'); x.fillStyle = gr; x.fillRect(0, 0, w, h); });
  });
  const pattern = (bg, fg, draw) => vec((x, w, h, L, rnd) => { x.fillStyle = bg; x.fillRect(0, 0, w, h); x.fillStyle = fg; x.strokeStyle = fg; draw(x, w, h, L, rnd); });
  const C = (s) => hex(s);
  const TEX = [
    ['paper', 'Бумага', grain('#f4f1ea', '#e2dccf', 24, 5, 1.6)],
    ['kraft', 'Крафт', grain('#c9a87a', '#a9855a', 18, 5, 1.8)],
    ['canvas', 'Холст', ((a, b) => pixTex(6, 2, (d, o, n, X, Y, fw) => { const L = fw / 512, t = (Math.sin(X / (1.6 * L)) * Math.sin(Y / (1.6 * L)) + 1) / 2; put(d, o, a, b, t * 0.6 + n * 0.4); }))(C('#e9e2d3'), C('#cfc5b0'))],
    ['linen', 'Лён', ((a, b) => pixTex(3, 2, (d, o, n, X, Y, fw) => { const L = fw / 512; put(d, o, a, b, (Math.abs(Math.sin(X / L * 0.9)) * 0.4 + Math.abs(Math.sin(Y / L * 1.1)) * 0.4 + n * 0.4) / 1.2); }))(C('#ece7dc'), C('#d5cdbd'))],
    ['marbleW', 'Мрамор белый', marble('#f7f7f5', '#9a9a9a', 7)],
    ['marbleB', 'Мрамор чёрный', marble('#141414', '#bfa76a', 6)],
    ['marbleG', 'Мрамор зелёный', marble('#0f3d32', '#cfe8dc', 8)],
    ['concrete', 'Бетон', grain('#a7a7a3', '#7d7d79', 40, 6, 2.2)],
    ['plaster', 'Штукатурка', grain('#efe9e1', '#cfc6ba', 70, 6, 2.5)],
    ['sand', 'Песок', grain('#e8d3a9', '#c9ad7a', 6, 4, 2)],
    ['wood', 'Дерево', ((a, b) => pixTex(120, 4, (d, o, n, X, Y, fw) => put(d, o, a, b, (Math.sin((Y / fw) * 90 + n * 14) + 1) / 2)))(C('#8a5a33'), C('#c08a57'))],
    ['stone', 'Камень', grain('#6e6a66', '#a39e97', 30, 6, 2.4)],
    ['ice', 'Лёд', marble('#e8f6ff', '#7fb6d9', 10)],
    ['watercolor', 'Акварель', ((a, b, c) => pixTex(200, 5, (d, o, n) => (n < 0.45 ? put(d, o, a, b, n / 0.45) : put(d, o, b, c, (n - 0.45) / 0.55))))(C('#fbe3e8'), C('#cfe3f7'), C('#f9f1c9'))],
    ['clouds', 'Облака', ((a, b, wt) => pixTex(220, 6, (d, o, n, X, Y, fw, fh) => { const t = Y / fh, s = U.smooth(0.45, 0.8, n); for (let k = 0; k < 3; k++) { const v = a[k] + (b[k] - a[k]) * t; d[o + k] = v + (wt - v) * s; } d[o + 3] = 255; }))(C('#6aa9e9'), C('#bcdcff'), 255)],
    ['fog', 'Туман', ((a, b) => pixTex(260, 5, (d, o, n, X, Y, fw, fh) => put(d, o, a, b, U.clamp(n * 0.8 + (1 - Y / fh) * 0.4, 0, 1))))(C('#8e9aa5'), C('#e6ebef'))],
    ['bokehW', 'Боке тёплое', bokeh('#2a1608', '#5a3410', ['#ffcf7a', '#ffad4d', '#fff1c1'], 70)],
    ['bokehC', 'Боке холодное', bokeh('#081a2a', '#10345a', ['#7ad1ff', '#b9a3ff', '#e1f6ff'], 70)],
    ['bokehP', 'Боке розовое', bokeh('#2a0818', '#5a1040', ['#ff7ab8', '#ffc1e0', '#ffd6a0'], 70)],
    ['stars', 'Звёзды', stars('#020611', '#0b1838', 900, null)],
    ['galaxy', 'Галактика', stars('#05010f', '#120526', 700, ['#7b2ff7', '#f107a3', '#00d4ff'])],
    ['meshDawn', 'Сетка «Рассвет»', meshGrad(['#ffe3c4', '#ff9aa2', '#ffd36e', '#c39bff'])],
    ['meshOcean', 'Сетка «Океан»', meshGrad(['#0b3d91', '#00c2d1', '#5ee7df', '#b490ca'])],
    ['meshLav', 'Сетка «Лаванда»', meshGrad(['#e9e4ff', '#b8a1ff', '#ffc4ec', '#a1e3ff'])],
    ['meshMint', 'Сетка «Мята»', meshGrad(['#e6fff5', '#7af0c1', '#b7f7ff', '#fff4b3'])],
    ['meshSunset', 'Сетка «Закат»', meshGrad(['#2b1055', '#ff6b6b', '#ffa94d', '#7f00ff'])],
    ['dots', 'Горошек', pattern('#fdf0f3', '#f4a3b8', (x, w, h, L) => { const s = L / 24; for (let yy = 0, r = 0; yy < h + s; yy += s, r++) for (let xx = (r % 2) * s / 2; xx < w + s; xx += s) { x.beginPath(); x.arc(xx, yy, s * 0.18, 0, 7); x.fill(); } })],
    ['check', 'Клетка', pattern('#f6efe4', 'rgba(170,60,50,.35)', (x, w, h, L) => { const s = L / 16; for (let k = 0; k < w; k += s) x.fillRect(k, 0, s / 2, h); for (let k = 0; k < h; k += s) x.fillRect(0, k, w, s / 2); })],
    ['stripes', 'Полоски', pattern('#eef5ff', '#bcd6ff', (x, w, h, L) => { const s = L / 20; x.lineWidth = s / 2; for (let k = -h; k < w + h; k += s) { x.beginPath(); x.moveTo(k, 0); x.lineTo(k + h, h); x.stroke(); } })],
    ['grid', 'Тетрадь', pattern('#ffffff', 'rgba(70,130,200,.35)', (x, w, h, L) => { const s = L / 40; x.lineWidth = Math.max(1, L / 900); for (let k = 0; k < w; k += s) { x.beginPath(); x.moveTo(k, 0); x.lineTo(k, h); x.stroke(); } for (let k = 0; k < h; k += s) { x.beginPath(); x.moveTo(0, k); x.lineTo(w, k); x.stroke(); } })],
    ['hex', 'Соты', pattern('#fff7e0', 'rgba(220,160,40,.55)', (x, w, h, L) => { const s = L / 26, dx = s * Math.sqrt(3); x.lineWidth = Math.max(1, L / 500); for (let r = 0, yy = 0; yy < h + s; yy += s * 1.5, r++) for (let xx = (r % 2) * dx / 2; xx < w + dx; xx += dx) { x.beginPath(); for (let k = 0; k < 6; k++) { const a = Math.PI / 3 * k + Math.PI / 6; x.lineTo(xx + s * Math.cos(a), yy + s * Math.sin(a)); } x.closePath(); x.stroke(); } })],
    ['waves', 'Волны', pattern('#e7f6ff', 'rgba(40,140,210,.45)', (x, w, h, L) => { const s = L / 18; x.lineWidth = s / 4; for (let yy = 0; yy < h + s; yy += s / 1.4) { x.beginPath(); for (let xx = 0; xx <= w; xx += L / 200) x.lineTo(xx, yy + Math.sin(xx / s * 2) * s * 0.25); x.stroke(); } })],
    ['terrazzo', 'Терраццо', pattern('#f3eee7', '#000', (x, w, h, L, rnd) => { const cols = ['#e07a5f', '#3d405b', '#81b29a', '#f2cc8f', '#999']; for (let i = 0; i < 500; i++) { x.fillStyle = cols[i % cols.length]; const cx = rnd() * w, cy = rnd() * h, r = L * (0.004 + rnd() * 0.012); x.beginPath(); for (let k = 0; k < 5; k++) { const a = k / 5 * 6.28 + rnd(), rr = r * (0.6 + rnd() * 0.6); x.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr); } x.fill(); } })],
    ['glitter', 'Блёстки', pattern('#1b1026', '#fff', (x, w, h, L, rnd) => { for (let i = 0; i < 2600; i++) { x.fillStyle = `hsla(${280 + rnd() * 80},90%,${60 + rnd() * 35}%,${0.3 + rnd() * 0.7})`; const s = L * (0.001 + rnd() * 0.003); x.fillRect(rnd() * w, rnd() * h, s, s); } })],
    ['brick', 'Кирпич', pattern('#d8d0c4', '#a4513a', (x, w, h, L, rnd) => { const bh = L / 28, bw = bh * 2.2, gap = bh * 0.12; for (let r = 0, yy = 0; yy < h; yy += bh, r++) for (let xx = (r % 2 ? -bw / 2 : 0); xx < w; xx += bw) { x.fillStyle = `hsl(${12 + rnd() * 8},${45 + rnd() * 15}%,${35 + rnd() * 10}%)`; x.fillRect(xx + gap / 2, yy + gap / 2, bw - gap, bh - gap); } })],
    ['confetti', 'Конфетти', pattern('#fffaf0', '#000', (x, w, h, L, rnd) => { const cols = ['#ff595e', '#ffca3a', '#8ac926', '#1982c4', '#6a4c93']; for (let i = 0; i < 400; i++) { x.save(); x.translate(rnd() * w, rnd() * h); x.rotate(rnd() * 6.28); x.fillStyle = cols[i % 5]; x.fillRect(0, 0, L * 0.012, L * 0.005); x.restore(); } })],
  ];
  const texCache = new Map();
  const Bg = {
    GRADS, TEX: TEX.map(([id, name]) => ({ id, name })),
    // Готовая текстура для кадра заданной пропорции (long — длинная сторона): превью, миниатюры, заливка текста.
    // Та же картинка, что drawTex рисует в полном разрешении, только меньше.
    texture(id, aspect, long = 2048) {
      const key = `${id}|${aspect.toFixed(3)}|${long}`; if (texCache.has(key)) return texCache.get(key);
      const t = TEX.find((x) => x[0] === id); if (!t) return null;
      const w = Math.max(1, aspect >= 1 ? long : Math.round(long * aspect)), h = Math.max(1, aspect >= 1 ? Math.round(long / aspect) : long), c = U.canvas(w, h);
      t[2](c.getContext('2d'), w, h, 0, 0, w, h, 7 + id.length * 131, [w, h]); texCache.set(key, c); if (texCache.size > 6) texCache.delete(texCache.keys().next().value); return c;
    },
    // Текстура на участке кадра. ctx — холст участка (без трансформации), eo — {ox, oy, fw, fh}: где участок в кадре fw×fh.
    // full — экспорт (и коллаж): текстура генерируется прямо в этом разрешении, по тайлу, а не растягивается;
    // иначе (превью) — готовая копия ≤ 2048 px.
    drawTex(ctx, id, eo, full) {
      if (!full) { const t = this.texture(id, eo.fw / eo.fh); if (t) this.drawCover(ctx, t, eo); return; }
      const t = TEX.find((x) => x[0] === id); if (!t) return;
      const g = t[2], seed = 7 + id.length * 131, fw = Math.round(eo.fw), fh = Math.round(eo.fh), ox = Math.round(eo.ox || 0), oy = Math.round(eo.oy || 0), w = ctx.canvas.width, h = ctx.canvas.height;
      const B = 1024; if (!g.vec && w * h <= 4 * B * B) return g(ctx, fw, fh, ox, oy, w, h, seed);
      // векторные — блоками кадра по 1024 px: блок растеризуется одинаково, как бы ни резались тайлы (без швов);
      // остальные — тоже блоками, если участок велик (холст коллажа): не держать в памяти второй такой же
      ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0);
      for (let by = Math.floor(oy / B) * B; by < Math.min(fh, oy + h); by += B) for (let bx = Math.floor(ox / B) * B; bx < Math.min(fw, ox + w); bx += B) {
        const bw = Math.min(B, fw - bx), bh = Math.min(B, fh - by), c = U.canvas(bw, bh);
        g(c.getContext('2d'), fw, fh, bx, by, bw, bh, seed); ctx.drawImage(c, bx - ox, by - oy); c.width = c.height = 0;
      }
      ctx.restore();
    },
    // CSS-строка градиента (для миниатюр)
    css(g) { return `linear-gradient(${g.angle}deg,${g.colors.join(',')})`; },
    // заливка градиентом в координатах кадра: участок с ox, oy внутри кадра fw×fh
    fillGrad(ctx, g, w, h, eo) {
      let gr;
      if (g.radial) { const cx = eo.fw / 2 - eo.ox, cy = eo.fh / 2 - eo.oy; gr = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.hypot(eo.fw, eo.fh) / 2); }
      else { const a = ((g.angle || 0) - 90) * Math.PI / 180, dx = Math.cos(a), dy = Math.sin(a), half = (Math.abs(dx) * eo.fw + Math.abs(dy) * eo.fh) / 2, cx = eo.fw / 2 - eo.ox, cy = eo.fh / 2 - eo.oy;
        gr = ctx.createLinearGradient(cx - dx * half, cy - dy * half, cx + dx * half, cy + dy * half); }
      g.colors.forEach((c, i) => gr.addColorStop(i / Math.max(1, g.colors.length - 1), c));
      ctx.fillStyle = gr; ctx.fillRect(0, 0, w, h);
    },
    // картинка «по размеру кадра с обрезкой» (cover) в координатах кадра
    drawCover(ctx, img, eo) {
      const iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height, k = Math.max(eo.fw / iw, eo.fh / ih), dw = iw * k, dh = ih * k;
      ctx.imageSmoothingQuality = 'high'; ctx.drawImage(img, (eo.fw - dw) / 2 - eo.ox, (eo.fh - dh) / 2 - eo.oy, dw, dh);
    },
  };

  /* ============================ PXShapes ============================ */
  const SHAPES = [['rect', 'Прямоугольник'], ['round', 'Скруглённый'], ['circle', 'Круг'], ['ellipse', 'Эллипс'], ['tri', 'Треугольник'], ['star', 'Звезда'], ['heart', 'Сердце'],
    ['poly', 'Многоугольник'], ['line', 'Линия'], ['arrow', 'Стрелка'], ['bubble', 'Выноска'], ['frame', 'Рамка']];
  // Контур в локальных координатах (центр 0,0), w×h — размер в px
  function shapePath(l, w, h) {
    const p = new Path2D(), hw = w / 2, hh = h / 2;
    switch (l.shape) {
      case 'rect': p.rect(-hw, -hh, w, h); break;
      case 'round': p.roundRect(-hw, -hh, w, h, Math.min(w, h) * (l.radius != null ? l.radius : 0.2)); break;
      case 'circle': { const r = Math.min(hw, hh); p.arc(0, 0, r, 0, Math.PI * 2); break; }
      case 'ellipse': p.ellipse(0, 0, hw, hh, 0, 0, Math.PI * 2); break;
      case 'tri': p.moveTo(0, -hh); p.lineTo(hw, hh); p.lineTo(-hw, hh); p.closePath(); break;
      case 'star': { const n = l.n || 5, r2 = l.inner != null ? l.inner : 0.45; for (let i = 0; i < n * 2; i++) { const a = -Math.PI / 2 + (i * Math.PI) / n, k = i % 2 ? r2 : 1; p.lineTo(Math.cos(a) * hw * k, Math.sin(a) * hh * k); } p.closePath(); break; }
      case 'heart': p.moveTo(0, hh * 0.95); p.bezierCurveTo(-hw * 1.35, hh * 0.05, -hw * 0.75, -hh * 1.05, 0, -hh * 0.45); p.bezierCurveTo(hw * 0.75, -hh * 1.05, hw * 1.35, hh * 0.05, 0, hh * 0.95); p.closePath(); break;
      case 'poly': { const n = Math.max(3, l.n || 6); for (let i = 0; i < n; i++) { const a = -Math.PI / 2 + (i * 2 * Math.PI) / n; p.lineTo(Math.cos(a) * hw, Math.sin(a) * hh); } p.closePath(); break; }
      case 'line': p.moveTo(-hw, 0); p.lineTo(hw, 0); break;
      case 'arrow': { const t = h * 0.32, hl = Math.min(w * 0.4, h); p.moveTo(-hw, -t / 2); p.lineTo(hw - hl, -t / 2); p.lineTo(hw - hl, -hh); p.lineTo(hw, 0); p.lineTo(hw - hl, hh); p.lineTo(hw - hl, t / 2); p.lineTo(-hw, t / 2); p.closePath(); break; }
      case 'bubble': { // облако-выноска: овал из «кругов» и хвостик
        const bh = h * 0.78, cy = -hh + bh / 2, n = 9;
        for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2, x = Math.cos(a) * hw * 0.78, y = cy + Math.sin(a) * bh * 0.36, r = Math.min(hw, bh) * 0.32; p.moveTo(x + r, y); p.arc(x, y, r, 0, Math.PI * 2); }
        p.moveTo(hw * 0.55 + Math.min(hw, bh) * 0.5, cy); p.ellipse(0, cy, hw * 0.62, bh * 0.36, 0, 0, Math.PI * 2);
        const r1 = Math.min(w, h) * 0.07, r2 = r1 * 0.6; p.moveTo(-hw * 0.45 + r1, hh - h * 0.17); p.arc(-hw * 0.45, hh - h * 0.17, r1, 0, 7); p.moveTo(-hw * 0.62 + r2, hh - r2); p.arc(-hw * 0.62, hh - r2, r2, 0, 7);
        break;
      }
      case 'frame': { const t = Math.min(w, h) * (l.thick != null ? l.thick : 0.12); p.rect(-hw, -hh, w, h); p.rect(-hw + t, -hh + t, w - 2 * t, h - 2 * t); break; }
      default: p.rect(-hw, -hh, w, h);
    }
    return p;
  }
  const Shapes = { SHAPES, path: shapePath, evenodd: (l) => l.shape === 'frame', open: (l) => l.shape === 'line' };

  /* ============================ PXBlend ============================ */
  // «Яркий свет»: base — контекст под слоем, top — холст слоя того же размера (уже с непрозрачностью)
  function vividLight(baseCtx, top) {
    const w = top.width, h = top.height, B = baseCtx.getImageData(0, 0, w, h), T = U.ctx(top).getImageData(0, 0, w, h).data, d = B.data;
    for (let i = 0; i < d.length; i += 4) {
      const a = T[i + 3] / 255; if (!a) continue;
      for (let k = 0; k < 3; k++) {
        const b = d[i + k] / 255, s = T[i + k] / 255;
        const r = s <= 0.5 ? (s === 0 ? 0 : 1 - (1 - b) / (2 * s)) : (s >= 1 ? 1 : b / (2 * (1 - s)));
        d[i + k] = (b + (U.clamp(r, 0, 1) - b) * a) * 255;
      }
    }
    baseCtx.save(); baseCtx.setTransform(1, 0, 0, 1, 0, 0); baseCtx.putImageData(B, 0, 0); baseCtx.restore();
  }

  root.PXAssets = Assets; root.PXMask = Mask; root.PXBg = Bg; root.PXShapes = Shapes; root.PXBlend = { vividLight };
})(typeof self !== 'undefined' ? self : globalThis);
