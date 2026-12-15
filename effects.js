// Движок эффектов Pixa. Эффект — JSON-рецепт из базовых операций (BASE), а не отдельная функция.
//
// Рецепт: { id, name, cat, params:[{id:'a'|'b'|'c', n, min, max, def, int?}], mix?, needs?,
//           low:[шаги]   — считаются один раз на общей уменьшенной копии всего кадра (≤1024 px):
//                          широкие размытия, лучи, свечение — результат мягкий, поэтому апскейл незаметен;
//           pull:[{as, map, ...}] — пиксели берутся из другого места кадра (зеркало, сфера, калейдоскоп);
//           steps:[шаги] — считаются на участке (тайле) в полном разрешении }.
// Шаг: { op:'blur', r:'=2+s*10', ... }. Строка с «=» — выражение от s (сила 0..1) и a, b, c (параметры 0..1).
// Всё, что зависит от места (шум, частицы, сетки, полосы), привязано к координатам кадра, а не тайла,
// поэтому экспорт 48 Мп полосами даёт ту же картинку, что и целиком. Радиусы — доли длинной стороны (o.unit).
//
// Операция эффекта в документе: { type:'effect', fx, s, p:{a,b,c}, col:[c1,c2], text, mask:{mode:'only'|'erase', strokes} }.
(function () {
  const U = PX.U;
  const LOW = 1024;

  /* ===================== буферы и выборка ===================== */
  const Buf = {
    of(c) { return { w: c.width, h: c.height, d: U.ctx(c).getImageData(0, 0, c.width, c.height).data }; },
    make(w, h) { return { w, h, d: new Uint8ClampedArray(w * h * 4) }; },
    copy(b) { return { w: b.w, h: b.h, d: new Uint8ClampedArray(b.d) }; },
    canvas(b) { const c = U.canvas(b.w, b.h); c.getContext('2d').putImageData(new ImageData(b.d, b.w, b.h), 0, 0); return c; },
  };
  // билинейная выборка (координаты в px буфера, центр пикселя i — в i), с прижатием к краю
  function bil(b, x, y, out, oi) {
    const W = b.w - 1, H = b.h - 1;
    x = x < 0 ? 0 : x > W ? W : x; y = y < 0 ? 0 : y > H ? H : y;
    const x0 = x | 0, y0 = y | 0, x1 = x0 < W ? x0 + 1 : W, y1 = y0 < H ? y0 + 1 : H, fx = x - x0, fy = y - y0, d = b.d;
    const a = (y0 * b.w + x0) * 4, bb = (y0 * b.w + x1) * 4, c = (y1 * b.w + x0) * 4, e = (y1 * b.w + x1) * 4;
    for (let k = 0; k < 4; k++) out[oi + k] = (d[a + k] * (1 - fx) + d[bb + k] * fx) * (1 - fy) + (d[c + k] * (1 - fx) + d[e + k] * fx) * fy;
  }
  const lum = (d, i) => 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
  const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a || 1e-6))); return t * t * (3 - 2 * t); };
  const R = (o, r) => (r * o.unit) / 1024; // «единицы 1024» → px текущего масштаба

  // детерминированный шум, привязанный к координатам кадра
  function hash(x, y, s) {
    let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul((s | 0) + 1, 982451653)) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16; return (h >>> 0) / 4294967296;
  }
  function vnoise(x, y, s) {
    const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi, u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
    const a = hash(xi, yi, s), b = hash(xi + 1, yi, s), c = hash(xi, yi + 1, s), d = hash(xi + 1, yi + 1, s);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  }
  function fbm(x, y, s, oct = 4) { let t = 0, a = 0.5, f = 1, n = 0; for (let i = 0; i < oct; i++) { t += a * vnoise(x * f, y * f, s + i * 17); n += a; a *= 0.5; f *= 2.03; } return t / n; }

  const hex = (h) => U.hex2rgb(h);
  const MODES = {
    normal: (a, b) => b, screen: (a, b) => 255 - ((255 - a) * (255 - b)) / 255, multiply: (a, b) => (a * b) / 255, add: (a, b) => Math.min(255, a + b),
    overlay: (a, b) => (a < 128 ? (2 * a * b) / 255 : 255 - (2 * (255 - a) * (255 - b)) / 255),
    soft: (a, b) => { const A = a / 255, B = b / 255; return 255 * (B < 0.5 ? A - (1 - 2 * B) * A * (1 - A) : A + (2 * B - 1) * ((A < 0.25 ? ((16 * A - 12) * A + 4) * A : Math.sqrt(A)) - A)); },
    lighten: (a, b) => (a > b ? a : b), darken: (a, b) => (a < b ? a : b), diff: (a, b) => Math.abs(a - b),
  };
  // out = base + (mode(base, top) − base)·k   (в base)
  function blendInto(base, top, mode, k) {
    const f = MODES[mode] || MODES.normal, a = base.d, b = top.d;
    if (k <= 0) return base;
    for (let i = 0; i < a.length; i += 4) for (let c = 0; c < 3; c++) { const v = a[i + c]; a[i + c] = v + (f(v, b[i + c]) - v) * k; }
    return base;
  }
  function pointwise(B, fn) { const d = B.d, px = [0, 0, 0]; for (let i = 0; i < d.length; i += 4) { px[0] = d[i]; px[1] = d[i + 1]; px[2] = d[i + 2]; fn(px, i); d[i] = px[0]; d[i + 1] = px[1]; d[i + 2] = px[2]; } return B; }
  // выборка по смещённым координатам кадра: fn(X, Y, out) даёт координату-источник (px кадра) для пикселя (X, Y)
  function resample(B, o, fn) {
    const out = Buf.make(B.w, B.h), t = [0, 0], q = [0, 0, 0, 0];
    for (let y = 0; y < B.h; y++) for (let x = 0; x < B.w; x++) {
      fn(o.ox + x, o.oy + y, t); bil(B, t[0] - o.ox, t[1] - o.oy, q, 0);
      const i = (y * B.w + x) * 4; out.d[i] = q[0]; out.d[i + 1] = q[1]; out.d[i + 2] = q[2]; out.d[i + 3] = 255;
    }
    return out;
  }
  // усреднение n×m выборок вдоль направления (dx, dy) — двухуровнево, чтобы не было «лесенки»
  function lineAvg(B, o, vec, n = 8) {
    const pass = (src, scale) => {
      const out = Buf.make(src.w, src.h), q = [0, 0, 0, 0], v = [0, 0];
      for (let y = 0; y < src.h; y++) for (let x = 0; x < src.w; x++) {
        vec(o.ox + x, o.oy + y, v); let r = 0, g = 0, b = 0;
        for (let k = 0; k < n; k++) { const t = ((k + 0.5) / n - 0.5) * scale; bil(src, x + v[0] * t, y + v[1] * t, q, 0); r += q[0]; g += q[1]; b += q[2]; }
        const i = (y * src.w + x) * 4; out.d[i] = r / n; out.d[i + 1] = g / n; out.d[i + 2] = b / n; out.d[i + 3] = 255;
      }
      return out;
    };
    return pass(pass(B, 1), 1 / n);
  }
  // рисование на участке средствами canvas (частицы, блики, текст) в координатах кадра
  function draw(B, o, fn, composite) {
    const c = Buf.canvas(B), x = c.getContext('2d');
    x.translate(-o.ox, -o.oy); if (composite) x.globalCompositeOperation = composite;
    fn(x); const r = Buf.of(c); c.width = 0; return r;
  }
  const inView = (o, B, cx, cy, r) => cx + r >= o.ox && cx - r <= o.ox + B.w && cy + r >= o.oy && cy - r <= o.oy + B.h;
  function rgba(h, a) { const [r, g, b] = hex(h); return `rgba(${r},${g},${b},${a})`; }

  /* ===================== палитры ===================== */
  const DUO = [['#1b1464', '#f9d423'], ['#0f2027', '#ff6a88'], ['#42275a', '#ffd8a8'], ['#003d33', '#caff6b'], ['#14213d', '#fca311'], ['#2b0a3d', '#00f5d4'],
    ['#3a0ca3', '#f72585'], ['#00296b', '#fdc500'], ['#1a1a1a', '#e63946'], ['#264653', '#e9c46a'], ['#22223b', '#c9ada7'], ['#0b3d20', '#f1faee']];
  const TRI = [['#10002b', '#c77dff', '#fff3b0'], ['#03045e', '#00b4d8', '#ffe8d6'], ['#2d0000', '#e85d04', '#ffea00'], ['#0d1b2a', '#778da9', '#e0e1dd'],
    ['#1b4332', '#95d5b2', '#fefae0'], ['#0b0630', '#b5179e', '#4cc9f0'], ['#3c1642', '#ff7b9c', '#fff1e6'], ['#1d3557', '#e63946', '#f1faee']];
  const POP = [['#1d0b5b', '#ff3cac'], ['#00204a', '#ffe156'], ['#3a0000', '#00e5ff'], ['#002b10', '#ff8a00']];
  // засветки: [x, y, радиус, цвет] в долях кадра
  const LEAKS = [
    [[0, 0.1, 0.7, '#ff8a3d'], [0.05, 0.9, 0.45, '#ffcf6b']], [[1, 0, 0.75, '#ff5fa2'], [0.85, 0.5, 0.35, '#ffb3d1']],
    [[0, 1, 0.8, '#ff4e1f'], [0.4, 1, 0.5, '#ffc04d'], [1, 0.95, 0.4, '#ff2f6d']], [[0.95, 0.3, 0.7, '#ffb000'], [0, 0, 0.35, '#ff7a00']],
    [[0, 0.5, 0.65, '#6bffcf'], [1, 0.1, 0.4, '#d4ff9a']], [[1, 1, 0.8, '#8a3dff'], [0, 0.2, 0.45, '#ff6bd6']],
    [[0, 0.3, 0.5, '#ff3b3b'], [0.25, 0.1, 0.4, '#ffd23b'], [0.5, 0, 0.4, '#3bff8a'], [0.75, 0.05, 0.4, '#3bb0ff']],
    [[0, 0, 0.6, '#ff7b39'], [1, 0, 0.6, '#ffb15c'], [0, 1, 0.6, '#ff5f3a'], [1, 1, 0.6, '#ffc76b']],
    [[0.12, 0.5, 0.35, '#ff9b42', 'band'], [0.2, 0.5, 0.25, '#ffe0a3', 'band']], [[0.5, 0.5, 0.9, '#fff1d6'], [0.5, 0.45, 0.35, '#ffd37a']],
  ];

  /* ===================== базовые операции ===================== */
  // m(P, o) — запас по краю в px; f(B, P, env) — результат (можно менять B на месте)
  const BASE = {
    save: { f: (B, P, env) => { env.bufs[P.as] = Buf.copy(B); return B; } },
    load: { f: (B, P, env) => Buf.copy(env.get(P.from)) },
    // результат = from ⊕ текущий (режим mode, сила k)
    blend: { f: (B, P, env) => blendInto(Buf.copy(env.get(P.from)), B, P.mode, P.k == null ? 1 : P.k) },
    // результат = текущий ⊕ from
    over: { f: (B, P, env) => blendInto(B, env.get(P.from), P.mode, P.k == null ? 1 : P.k) },
    mat: { f: (B, P) => { const m = P.m; return pointwise(B, (p) => { const [r, g, b] = p; p[0] = m[0] * r + m[1] * g + m[2] * b + m[3] * 255; p[1] = m[4] * r + m[5] * g + m[6] * b + m[7] * 255; p[2] = m[8] * r + m[9] * g + m[10] * b + m[11] * 255; }); } },
    sat: { f: (B, P) => pointwise(B, (p) => { const l = 0.299 * p[0] + 0.587 * p[1] + 0.114 * p[2]; for (let k = 0; k < 3; k++) p[k] = l + (p[k] - l) * P.k; }) },
    bc: { f: (B, P) => { const b = (P.b || 0) * 255, c = P.c == null ? 1 : P.c; return pointwise(B, (p) => { for (let k = 0; k < 3; k++) p[k] = (p[k] - 128) * c + 128 + b; }); } },
    gray: { f: (B) => pointwise(B, (p) => { const l = 0.299 * p[0] + 0.587 * p[1] + 0.114 * p[2]; p[0] = p[1] = p[2] = l; }) },
    invert: { f: (B) => pointwise(B, (p) => { p[0] = 255 - p[0]; p[1] = 255 - p[1]; p[2] = 255 - p[2]; }) },
    // по каналу: [подъём чёрного, гамма, белая точка]
    chan: { f: (B, P) => {
      const lut = ['r', 'g', 'b'].map((ch) => { const [lo, g, hi] = P[ch] || [0, 1, 1], t = new Uint8ClampedArray(256); for (let i = 0; i < 256; i++) t[i] = 255 * (lo + (hi - lo) * Math.pow(i / 255, g)); return t; });
      return pointwise(B, (p) => { p[0] = lut[0][p[0] | 0]; p[1] = lut[1][p[1] | 0]; p[2] = lut[2][p[2] | 0]; });
    } },
    tint: { f: (B, P) => { const c = hex(P.color); return pointwise(B, (p) => { for (let k = 0; k < 3; k++) p[k] = MODES[P.mode || 'soft'](p[k], c[k]) * P.k + p[k] * (1 - P.k); }); } },
    colorize: { f: (B, P) => { // серое → неоновый цвет по оттенку hue (0..1)
      const h = P.hue * 6, c = [0, 0, 0]; for (let k = 0; k < 3; k++) { const x = Math.abs(((h + [0, 4, 2][k]) % 6) - 3) - 1; c[k] = 255 * Math.min(1, Math.max(0, x)); }
      return pointwise(B, (p) => { const l = (0.299 * p[0] + 0.587 * p[1] + 0.114 * p[2]) / 255; for (let k = 0; k < 3; k++) p[k] = Math.min(255, c[k] * l * 1.2 + 255 * Math.max(0, l - 0.8)); });
    } },
    duo: { f: (B, P, env) => {
      const i = Math.round(P.pair || 0), pr = i >= DUO.length && env.op.col ? env.op.col : DUO[Math.min(DUO.length - 1, i)];
      const a = hex(pr[0]), b = hex(pr[1]), k = P.k == null ? 1 : P.k;
      return pointwise(B, (p) => { const t = (0.299 * p[0] + 0.587 * p[1] + 0.114 * p[2]) / 255; for (let c = 0; c < 3; c++) p[c] = p[c] * (1 - k) + (a[c] + (b[c] - a[c]) * t) * k; });
    } },
    tri: { f: (B, P) => {
      const pal = TRI[Math.round(P.pal || 0) % TRI.length].map(hex), k = P.k == null ? 1 : P.k;
      return pointwise(B, (p) => {
        const t = (0.299 * p[0] + 0.587 * p[1] + 0.114 * p[2]) / 255, [a, b] = t < 0.5 ? [pal[0], pal[1]] : [pal[1], pal[2]], u = t < 0.5 ? t * 2 : t * 2 - 1;
        for (let c = 0; c < 3; c++) p[c] = p[c] * (1 - k) + (a[c] + (b[c] - a[c]) * u) * k;
      });
    } },
    poster: { f: (B, P) => { const n = Math.max(2, Math.round(P.n)); return pointwise(B, (p) => { for (let k = 0; k < 3; k++) p[k] = (Math.round((p[k] / 255) * (n - 1)) / (n - 1)) * 255; }); } },
    // выделить светлое (для свечения)
    thr: { f: (B, P) => pointwise(B, (p) => { const k = sm(P.t - P.soft, P.t + P.soft, (0.299 * p[0] + 0.587 * p[1] + 0.114 * p[2]) / 255); p[0] *= k; p[1] *= k; p[2] *= k; }) },
    blur: {
      m: (P, o) => Math.ceil(R(o, P.r) * 3) + 2,
      f: (B, P, env) => { const r = R(env.o, P.r); if (r < 0.5) return B; B.d.set(U.blur(B.d, B.w, B.h, r, 4, 3, 3)); return B; },
    },
    motion: {
      m: (P, o) => Math.ceil(P.len * o.unit * 0.6) + 3,
      f: (B, P, env) => { const L = P.len * env.o.unit, a = (P.ang * Math.PI) / 180, dx = Math.cos(a) * L, dy = Math.sin(a) * L; if (L < 1) return B; return lineAvg(B, env.o, (X, Y, v) => { v[0] = dx; v[1] = dy; }); },
    },
    // зум-размытие к точке (cx, cy) — доли кадра
    zoom: {
      m: (P, o) => Math.ceil(P.amt * Math.hypot(o.fw, o.fh)) + 3,
      f: (B, P, env) => { const o = env.o, cx = P.cx * o.fw, cy = P.cy * o.fh; return lineAvg(B, o, (X, Y, v) => { v[0] = (cx - X) * P.amt; v[1] = (cy - Y) * P.amt; }, 10); },
    },
    spin: {
      m: (P, o) => Math.ceil(P.amt * Math.hypot(o.fw, o.fh)) + 3,
      f: (B, P, env) => { const o = env.o, cx = P.cx * o.fw, cy = P.cy * o.fh; return lineAvg(B, o, (X, Y, v) => { v[0] = -(Y - cy) * P.amt; v[1] = (X - cx) * P.amt; }, 10); },
    },
    // несколько направленных лучей от ярких точек (звёздный фильтр)
    streak: {
      m: (P, o) => Math.ceil(P.len * o.unit * 0.6) + 3,
      f: (B, P, env) => {
        const acc = Buf.make(B.w, B.h); acc.d.fill(0);
        for (const ang of P.angs) { const a = (ang * Math.PI) / 180, L = P.len * env.o.unit, r = lineAvg(B, env.o, (X, Y, v) => { v[0] = Math.cos(a) * L; v[1] = Math.sin(a) * L; }, 10); for (let i = 0; i < acc.d.length; i++) acc.d[i] = Math.min(255, acc.d[i] + r.d[i] * 1.6); }
        for (let i = 3; i < acc.d.length; i += 4) acc.d[i] = 255; return acc;
      },
    },
    // размазывание по полю направлений (шум, привязанный к кадру)
    flow: {
      m: (P, o) => Math.ceil(P.len * o.unit * 0.6) + 3,
      f: (B, P, env) => { const o = env.o, L = P.len * o.unit, sc = 2.5 / o.unit; return lineAvg(B, o, (X, Y, v) => { const a = fbm(X * sc, Y * sc, P.seed || 3, 3) * Math.PI * 4; v[0] = Math.cos(a) * L; v[1] = Math.sin(a) * L; }); },
    },
    edges: {
      m: (P, o) => Math.ceil(Math.max(1, R(o, P.r || 1))) + 2,
      f: (B, P, env) => {
        const st = Math.max(1, Math.round(R(env.o, P.r || 1))), w = B.w, h = B.h, g = new Float32Array(w * h), out = Buf.make(w, h), k = P.k || 1;
        for (let i = 0; i < w * h; i++) g[i] = lum(B.d, i * 4);
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
          const xl = Math.max(0, x - st), xr = Math.min(w - 1, x + st), yu = Math.max(0, y - st), yd = Math.min(h - 1, y + st);
          const gx = g[y * w + xr] - g[y * w + xl], gy = g[yd * w + x] - g[yu * w + x], v = Math.min(255, Math.hypot(gx, gy) * k), i = (y * w + x) * 4;
          out.d[i] = out.d[i + 1] = out.d[i + 2] = v; out.d[i + 3] = 255;
        }
        return out;
      },
    },
    // тиснение (рельеф мазков для «масла»)
    emboss: {
      m: (P, o) => Math.ceil(R(o, 1.5)) + 2,
      f: (B, P, env) => {
        const st = Math.max(1, Math.round(R(env.o, 1.5))), w = B.w, h = B.h, g = new Float32Array(w * h); for (let i = 0; i < w * h; i++) g[i] = lum(B.d, i * 4);
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const e = g[Math.max(0, y - st) * w + Math.max(0, x - st)] - g[Math.min(h - 1, y + st) * w + Math.min(w - 1, x + st)], i = (y * w + x) * 4; for (let c = 0; c < 3; c++) B.d[i + c] += e * P.k; }
        return B;
      },
    },
    // фильтр Кувахары (масло/акварель): полосами по 64 строки, интегральные суммы в Float64
    kuwahara: {
      m: (P, o) => Math.ceil(R(o, P.r)) + 2,
      f: (B, P, env) => {
        const r = Math.max(1, Math.round(R(env.o, P.r))), w = B.w, h = B.h, out = Buf.make(w, h), d = B.d, BAND = 64;
        for (let y0 = 0; y0 < h; y0 += BAND) {
          const y1 = Math.min(h, y0 + BAND), ya = Math.max(0, y0 - r), yb = Math.min(h, y1 + r), bh = yb - ya, W1 = w + 1;
          const S = [0, 1, 2, 3, 4].map(() => new Float64Array(W1 * (bh + 1)));
          for (let y = 0; y < bh; y++) {
            let s0 = 0, s1 = 0, s2 = 0, s3 = 0, s4 = 0;
            for (let x = 0; x < w; x++) {
              const i = ((ya + y) * w + x) * 4, l = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
              s0 += d[i]; s1 += d[i + 1]; s2 += d[i + 2]; s3 += l; s4 += l * l;
              const j = (y + 1) * W1 + x + 1, jp = y * W1 + x + 1;
              S[0][j] = S[0][jp] + s0; S[1][j] = S[1][jp] + s1; S[2][j] = S[2][jp] + s2; S[3][j] = S[3][jp] + s3; S[4][j] = S[4][jp] + s4;
            }
          }
          const sum = (A, xa, ya2, xb, yb2) => A[yb2 * W1 + xb] - A[ya2 * W1 + xb] - A[yb2 * W1 + xa] + A[ya2 * W1 + xa];
          for (let y = y0; y < y1; y++) for (let x = 0; x < w; x++) {
            let best = 1e18, br = 0, bg = 0, bb = 0; const yy = y - ya;
            for (let q = 0; q < 4; q++) {
              const xa = q & 1 ? x : Math.max(0, x - r), xb = q & 1 ? Math.min(w, x + r + 1) : x + 1;
              const qa = q & 2 ? yy : Math.max(0, yy - r), qb = q & 2 ? Math.min(bh, yy + r + 1) : yy + 1;
              const n = (xb - xa) * (qb - qa); if (n <= 0) continue;
              const m = sum(S[3], xa, qa, xb, qb) / n, v = sum(S[4], xa, qa, xb, qb) / n - m * m;
              if (v < best) { best = v; br = sum(S[0], xa, qa, xb, qb) / n; bg = sum(S[1], xa, qa, xb, qb) / n; bb = sum(S[2], xa, qa, xb, qb) / n; }
            }
            const i = (y * w + x) * 4; out.d[i] = br; out.d[i + 1] = bg; out.d[i + 2] = bb; out.d[i + 3] = 255;
          }
        }
        return out;
      },
    },
    // карандашный эскиз (осветление основы по размытому негативу)
    sketch: {
      m: (P, o) => Math.ceil(R(o, P.r) * 3) + 2,
      f: (B, P, env) => {
        const w = B.w, h = B.h, d = B.d, g = new Uint8ClampedArray(w * h * 4);
        for (let i = 0; i < w * h; i++) { const l = lum(d, i * 4); g[i * 4] = 255 - l; g[i * 4 + 1] = l; }
        const bl = U.blur(g, w, h, Math.max(1, R(env.o, P.r)), 4, 1, 3);
        for (let i = 0; i < w * h; i++) { const v = Math.min(255, (g[i * 4 + 1] * 255) / (255 - bl[i * 4] + 1)); d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = v; }
        return B;
      },
    },
    cartoon: {
      m: (P, o) => Math.ceil(R(o, 2)) * 3 + Math.ceil(o.unit / 1024) + 3,
      f: (B, P, env) => {
        const o = env.o, w = B.w, h = B.h, s = P.s, sm2 = U.blur(B.d, w, h, R(o, 2), 4, 3, 2), d = B.d;
        const L = Math.round(8 - s * 5), g = new Float32Array(w * h); for (let i = 0; i < w * h; i++) g[i] = lum(sm2, i * 4);
        const thr = (40 - s * 20) * Math.min(1.5, Math.max(0.5, 1024 / o.unit) ** 0.3), st = Math.max(1, Math.round(o.unit / 1024));
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
          const i = y * w + x, xl = Math.max(0, x - st), xr = Math.min(w - 1, x + st), yu = Math.max(0, y - st), yd = Math.min(h - 1, y + st);
          const e = Math.abs(g[y * w + xr] - g[y * w + xl]) + Math.abs(g[yd * w + x] - g[yu * w + x]) > thr ? 0.25 : 1;
          for (let k = 0; k < 3; k++) d[i * 4 + k] = (Math.round((sm2[i * 4 + k] / 255) * L) / L) * 255 * e;
        }
        return B;
      },
    },
    /* --- сетки, привязанные к кадру --- */
    pixelate: {
      // ar — вытянутость клетки по вертикали (полосы-мозаика)
      m: (P, o) => Math.ceil(Math.max(2, P.size * o.unit) * Math.max(1, P.ar || 1)) + 2,
      f: (B, P, env) => {
        const o = env.o, b = Math.max(2, P.size * o.unit), by = b * (P.ar || 1), out = Buf.make(B.w, B.h), w = B.w, h = B.h;
        const kx0 = Math.floor(o.ox / b), kx1 = Math.floor((o.ox + w - 1) / b), ky0 = Math.floor(o.oy / by), ky1 = Math.floor((o.oy + h - 1) / by);
        for (let ky = ky0; ky <= ky1; ky++) for (let kx = kx0; kx <= kx1; kx++) {
          const X0 = Math.round(kx * b), X1 = Math.min(Math.round((kx + 1) * b), o.fw), Y0 = Math.round(ky * by), Y1 = Math.min(Math.round((ky + 1) * by), o.fh);
          const x0 = Math.max(0, X0 - o.ox), x1 = Math.min(w, X1 - o.ox), y0 = Math.max(0, Y0 - o.oy), y1 = Math.min(h, Y1 - o.oy);
          if (x1 <= x0 || y1 <= y0) continue;
          // среднее по всей клетке (запас по краю гарантирует, что клетка целиком в буфере)
          const sx0 = Math.max(0, X0 - o.ox), sx1 = Math.min(w, X1 - o.ox), sy0 = Math.max(0, Y0 - o.oy), sy1 = Math.min(h, Y1 - o.oy);
          let r = 0, g = 0, bl = 0, n = 0; const st = Math.max(1, Math.floor(Math.min(sx1 - sx0, sy1 - sy0) / 6));
          for (let yy = sy0; yy < sy1; yy += st) for (let xx = sx0; xx < sx1; xx += st) { const i = (yy * w + xx) * 4; r += B.d[i]; g += B.d[i + 1]; bl += B.d[i + 2]; n++; }
          r /= n; g /= n; bl /= n;
          for (let yy = y0; yy < y1; yy++) for (let xx = x0; xx < x1; xx++) { const i = (yy * w + xx) * 4; out.d[i] = r; out.d[i + 1] = g; out.d[i + 2] = bl; out.d[i + 3] = 255; }
        }
        return out;
      },
    },
    mosaic: {
      m: (P, o) => Math.ceil(P.size * o.unit) + 2,
      f: (B, P, env) => {
        const o = env.o, cs = Math.max(3, P.size * o.unit), gap = P.gap, r = BASE.pixelate.f(Buf.copy(B), { size: P.size }, env), w = B.w;
        for (let y = 0; y < B.h; y++) for (let x = 0; x < w; x++) {
          const fx = ((o.ox + x) / cs) % 1, fy = ((o.oy + y) / cs) % 1, e = Math.min(fx, 1 - fx, fy, 1 - fy), i = (y * w + x) * 4;
          const k = sm(gap * 0.25, gap * 0.25 + 0.04, e), bev = 1 + 0.12 * (0.5 - fy) + 0.06 * (0.5 - fx);
          for (let c = 0; c < 3; c++) r.d[i + c] = r.d[i + c] * bev * k + 46 * (1 - k);
        }
        return r;
      },
    },
    halftone: {
      m: (P, o) => Math.ceil(P.size * o.unit * 1.5) + 2,
      f: (B, P, env) => {
        const o = env.o, cs = Math.max(2, P.size * o.unit), a = ((P.ang || 45) * Math.PI) / 180, ca = Math.cos(a), sa = Math.sin(a), out = Buf.make(B.w, B.h), q = [0, 0, 0, 0];
        for (let y = 0; y < B.h; y++) for (let x = 0; x < B.w; x++) {
          const X = o.ox + x + 0.5, Y = o.oy + y + 0.5, u = X * ca + Y * sa, v = -X * sa + Y * ca;
          const cu = (Math.floor(u / cs) + 0.5) * cs, cv = (Math.floor(v / cs) + 0.5) * cs, CX = cu * ca - cv * sa, CY = cu * sa + cv * ca;
          bil(B, CX - o.ox - 0.5, CY - o.oy - 0.5, q, 0);
          const l = (0.299 * q[0] + 0.587 * q[1] + 0.114 * q[2]) / 255, rad = cs * 0.62 * Math.sqrt(1 - l), dist = Math.hypot(u - cu, v - cv), ink = sm(rad + 0.7, rad - 0.7, dist), i = (y * B.w + x) * 4;
          for (let c = 0; c < 3; c++) out.d[i + c] = P.color ? 255 - (255 - q[c] * 0.85) * ink : 255 * (1 - ink) + 20 * ink;
          out.d[i + 3] = 255;
        }
        return out;
      },
    },
    crystal: {
      m: (P, o) => Math.ceil(P.size * o.unit * 2) + 2,
      f: (B, P, env) => {
        const o = env.o, cs = Math.max(3, P.size * o.unit), out = Buf.make(B.w, B.h), q = [0, 0, 0, 0];
        for (let y = 0; y < B.h; y++) for (let x = 0; x < B.w; x++) {
          const X = o.ox + x, Y = o.oy + y, gx = Math.floor(X / cs), gy = Math.floor(Y / cs);
          let best = 1e18, sec = 1e18, bx = 0, by = 0;
          for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
            const cx = (gx + i + 0.15 + 0.7 * hash(gx + i, gy + j, 5)) * cs, cy = (gy + j + 0.15 + 0.7 * hash(gx + i, gy + j, 9)) * cs, dd = (cx - X) ** 2 + (cy - Y) ** 2;
            if (dd < best) { sec = best; best = dd; bx = cx; by = cy; } else if (dd < sec) sec = dd;
          }
          bil(B, bx - o.ox, by - o.oy, q, 0); const e = sm(0, cs * 0.08, Math.sqrt(sec) - Math.sqrt(best)), i = (y * B.w + x) * 4;
          for (let c = 0; c < 3; c++) out.d[i + c] = q[c] * (0.75 + 0.25 * e); out.d[i + 3] = 255;
        }
        return out;
      },
    },
    ascii: {
      m: (P, o) => Math.ceil(P.size * o.unit) + 2,
      f: (B, P, env) => {
        const o = env.o, cs = Math.max(4, P.size * o.unit), ramp = ' .:-=+*#%@', q = [0, 0, 0, 0];
        // +1 клетка с каждой стороны: глиф чуть шире клетки и может заходить на соседний участок
        const cells = [], kx0 = Math.floor(o.ox / cs) - 1, kx1 = Math.floor((o.ox + B.w) / cs) + 1, ky0 = Math.floor(o.oy / cs) - 1, ky1 = Math.floor((o.oy + B.h) / cs) + 1;
        for (let ky = ky0; ky <= ky1; ky++) for (let kx = kx0; kx <= kx1; kx++) {
          let r = 0, g = 0, b = 0;
          for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) { bil(B, (kx + (i + 0.5) / 3) * cs - o.ox, (ky + (j + 0.5) / 3) * cs - o.oy, q, 0); r += q[0]; g += q[1]; b += q[2]; }
          cells.push([kx, ky, r / 9, g / 9, b / 9]);
        }
        const bg = Buf.make(B.w, B.h); for (let i = 3; i < bg.d.length; i += 4) bg.d[i] = 255;
        return draw(bg, o, (x) => {
          x.font = `bold ${cs * 1.15}px Menlo, 'Courier New', monospace`; x.textAlign = 'center'; x.textBaseline = 'middle';
          for (const [kx, ky, r, g, b] of cells) {
            const l = (0.299 * r + 0.587 * g + 0.114 * b) / 255, ch = ramp[Math.min(ramp.length - 1, Math.floor(l * ramp.length))]; if (ch === ' ') continue;
            x.fillStyle = P.color > 0.5 ? `rgb(${r | 0},${g | 0},${b | 0})` : `rgb(${(80 + 175 * l) | 0},${(255 * l) | 0},${(80 + 120 * l) | 0})`;
            x.fillText(ch, (kx + 0.5) * cs, (ky + 0.55) * cs);
          }
        });
      },
    },
    engrave: {
      m: () => 1,
      f: (B, P, env) => {
        const o = env.o, per = Math.max(2, R(o, P.period)), a = (P.ang * Math.PI) / 180, ca = Math.cos(a), sa = Math.sin(a), ink = [40, 28, 18], paper = [244, 236, 220];
        return pointwise(B, (p, i) => {
          const q = i >> 2, X = o.ox + (q % B.w), Y = o.oy + ((q / B.w) | 0), t = (X * ca + Y * sa) / per, wave = 0.5 + 0.5 * Math.cos(t * Math.PI * 2);
          const dk = 1 - (0.299 * p[0] + 0.587 * p[1] + 0.114 * p[2]) / 255, m = sm(wave - 0.12, wave + 0.12, dk) * P.k;
          for (let c = 0; c < 3; c++) p[c] = p[c] * (1 - P.k) + (paper[c] + (ink[c] - paper[c]) * m) * P.k;
        });
      },
    },
    paper: { f: (B, P, env) => { const o = env.o, sc = 180 / o.unit; return pointwise(B, (p, i) => { const q = i >> 2, n = fbm((o.ox + (q % B.w)) * sc, (o.oy + ((q / B.w) | 0)) * sc, 41, 3); const k = 1 - P.k * 0.22 * n; p[0] *= k; p[1] *= k * 0.995; p[2] *= k * 0.98; }); } },
    popcolor: { f: (B, P, env) => {
      const o = env.o, k = P.k == null ? 1 : P.k;
      return pointwise(B, (p, i) => {
        const q = i >> 2, X = o.ox + (q % B.w), Y = o.oy + ((q / B.w) | 0), qi = (X >= o.fw / 2 ? 1 : 0) + (Y >= o.fh / 2 ? 2 : 0), [a, b] = POP[qi].map(hex);
        const t = Math.round(((0.299 * p[0] + 0.587 * p[1] + 0.114 * p[2]) / 255) * 3) / 3; for (let c = 0; c < 3; c++) p[c] = p[c] * (1 - k) + (a[c] + (b[c] - a[c]) * t) * k;
      });
    } },
    /* --- глитч --- */
    rgbshift: {
      m: (P, o) => Math.ceil((Math.abs(P.dx) + Math.abs(P.dy || 0)) * o.unit) + 2,
      f: (B, P, env) => {
        const o = env.o, dx = P.dx * o.unit, dy = (P.dy || 0) * o.unit, out = Buf.copy(B), q = [0, 0, 0, 0];
        for (let y = 0; y < B.h; y++) for (let x = 0; x < B.w; x++) { const i = (y * B.w + x) * 4; bil(B, x + dx, y + dy, q, 0); out.d[i] = q[0]; bil(B, x - dx, y - dy, q, 0); out.d[i + 2] = q[2]; }
        return out;
      },
    },
    prism: {
      m: (P, o) => Math.ceil(P.amt * Math.hypot(o.fw, o.fh) * 0.6) + 2,
      f: (B, P, env) => {
        const o = env.o, cx = o.fw / 2, cy = o.fh / 2, out = Buf.copy(B), q = [0, 0, 0, 0];
        for (let y = 0; y < B.h; y++) for (let x = 0; x < B.w; x++) {
          const X = o.ox + x, Y = o.oy + y, i = (y * B.w + x) * 4;
          bil(B, cx + (X - cx) * (1 - P.amt) - o.ox, cy + (Y - cy) * (1 - P.amt) - o.oy, q, 0); out.d[i] = q[0];
          bil(B, cx + (X - cx) * (1 + P.amt) - o.ox, cy + (Y - cy) * (1 + P.amt) - o.oy, q, 0); out.d[i + 2] = q[2];
        }
        return out;
      },
    },
    rainbow: { f: (B, P, env) => {
      const o = env.o, a = (P.ang * Math.PI) / 180, ca = Math.cos(a), sa = Math.sin(a), L = Math.hypot(o.fw, o.fh);
      return pointwise(B, (p, i) => {
        const q = i >> 2, X = o.ox + (q % B.w) - o.fw / 2, Y = o.oy + ((q / B.w) | 0) - o.fh / 2, t = (X * ca + Y * sa) / L + 0.5, band = Math.exp(-(((t - 0.55) / 0.12) ** 2)) * P.k;
        for (let c = 0; c < 3; c++) { const h = 255 * Math.max(0, Math.min(1, Math.abs(((t * 9 + [0, 4, 2][c]) % 6) - 3) - 1)); p[c] = MODES.screen(p[c], h * band); }
      });
    } },
    rowshift: {
      m: (P, o) => Math.ceil(P.amt * o.fw) + 2,
      f: (B, P, env) => {
        const o = env.o, rnd = U.rng(P.seed || 7), bands = [];
        for (let i = 0; i < Math.round(P.n); i++) bands.push([rnd() * o.fh, (P.thin ? 0.002 + rnd() * 0.012 : 0.01 + rnd() * 0.06) * o.fh, (rnd() - 0.5) * 2 * P.amt * o.fw]);
        const out = Buf.copy(B), q = [0, 0, 0, 0];
        for (let y = 0; y < B.h; y++) {
          const Y = o.oy + y; let dx = 0; for (const [y0, hh, d] of bands) if (Y >= y0 && Y < y0 + hh) dx = d; if (!dx) continue; // полосы не складываются — сдвиг не выходит за запас
          for (let x = 0; x < B.w; x++) { bil(B, x - dx, y, q, 0); const i = (y * B.w + x) * 4; out.d[i] = q[0]; out.d[i + 1] = q[1]; out.d[i + 2] = q[2]; }
        }
        return out;
      },
    },
    stripes: { f: (B, P, env) => {
      const o = env.o, rnd = U.rng(P.seed || 11), bands = [];
      for (let i = 0; i < Math.round(P.n); i++) bands.push([rnd() * o.fh, (0.004 + rnd() * 0.03) * o.fh, Math.floor(rnd() * 4)]);
      return pointwise(B, (p, i) => {
        const Y = o.oy + ((i >> 2) / B.w | 0); let kind = -1; for (const [y0, hh, kk] of bands) if (Y >= y0 && Y < y0 + hh) kind = kk; if (kind < 0) return;
        const r = p[0], g = p[1], b = p[2], k = P.k;
        const n = kind === 0 ? [255 - r, 255 - g, 255 - b] : kind === 1 ? [b, r, g] : kind === 2 ? [r * 1.4, g * 0.3, b * 1.4] : [g * 0.3, g * 1.3, b * 0.4];
        for (let c = 0; c < 3; c++) p[c] = p[c] * (1 - k) + n[c] * k;
      });
    } },
    blocks: {
      m: (P, o) => Math.ceil((P.amt + P.size) * o.unit) + 2,
      f: (B, P, env) => {
        const o = env.o, cs = Math.max(4, P.size * o.unit), out = Buf.copy(B), q = [0, 0, 0, 0], md = P.amt * o.unit;
        for (let y = 0; y < B.h; y++) for (let x = 0; x < B.w; x++) {
          const gx = Math.floor((o.ox + x) / cs), gy = Math.floor((o.oy + y) / cs); if (hash(gx, gy, P.seed) > P.n) continue;
          const dx = (hash(gx, gy, P.seed + 1) - 0.5) * 2 * md, dy = (hash(gx, gy, P.seed + 2) - 0.5) * md;
          bil(B, x + dx, y + dy, q, 0); const i = (y * B.w + x) * 4; out.d[i] = q[0]; out.d[i + 1] = q[1]; out.d[i + 2] = q[2];
        }
        return out;
      },
    },
    scan: { f: (B, P, env) => { const o = env.o, per = Math.max(2, R(o, P.period)); return pointwise(B, (p, i) => { const Y = o.oy + ((i >> 2) / B.w | 0), f = 0.5 + 0.5 * Math.cos((Y / per) * Math.PI * 2), k = 1 - P.k * f; p[0] *= k; p[1] *= k; p[2] *= k; }); } },
    rgbmask: { f: (B, P, env) => { const o = env.o, per = Math.max(3, R(o, P.period)); return pointwise(B, (p, i) => { const X = o.ox + ((i >> 2) % B.w), c = Math.floor(((X / per) * 3) % 3); for (let k = 0; k < 3; k++) if (k !== c) p[k] *= 1 - P.k; }); } },
    noise: { f: (B, P, env) => {
      const o = env.o, cell = Math.max(1, R(o, P.size || 1));
      return pointwise(B, (p, i) => {
        const q = i >> 2, X = (o.ox + (q % B.w)) / cell, Y = (o.oy + ((q / B.w) | 0)) / cell;
        if (P.mono) { const n = (vnoise(X, Y, 3) - 0.5) * 255 * P.k * 2; p[0] += n; p[1] += n; p[2] += n; }
        else for (let c = 0; c < 3; c++) p[c] += (vnoise(X, Y, 3 + c * 7) - 0.5) * 255 * P.k * 2;
      });
    } },
    vig: { f: (B, P, env) => {
      const o = env.o, c = hex(P.color || '#000000'), A = o.fw / o.fh;
      return pointwise(B, (p, i) => {
        const q = i >> 2, u = (o.ox + (q % B.w) + 0.5) / o.fw - 0.5, v = (o.oy + ((q / B.w) | 0) + 0.5) / o.fh - 0.5, d = Math.hypot(u * Math.max(1, A), v * Math.max(1, 1 / A)) * 1.414;
        const m = sm(P.r, P.r + P.soft, d) * P.k; for (let k = 0; k < 3; k++) p[k] += (c[k] - p[k]) * m;
      });
    } },
    /* --- смешение со «слоем» low и маски по форме --- */
    tiltmix: { f: (B, P, env) => { const o = env.o, L = env.get('low'); for (let y = 0; y < B.h; y++) { const v = (o.oy + y + 0.5) / o.fh, m = sm(P.width, P.width + P.soft, Math.abs(v - P.pos)); if (m <= 0) continue; for (let x = 0; x < B.w; x++) { const i = (y * B.w + x) * 4; for (let c = 0; c < 3; c++) B.d[i + c] += (L.d[i + c] - B.d[i + c]) * m; } } return B; } },
    radialmix: { f: (B, P, env) => {
      const o = env.o, L = env.get('low'), A = o.fw / o.fh;
      for (let y = 0; y < B.h; y++) for (let x = 0; x < B.w; x++) {
        const u = (o.ox + x + 0.5) / o.fw - P.cx, v = (o.oy + y + 0.5) / o.fh - P.cy, d = Math.hypot(u * Math.max(1, A), v * Math.max(1, 1 / A)), m = sm(P.r, P.r + P.soft, d), i = (y * B.w + x) * 4;
        for (let c = 0; c < 3; c++) B.d[i + c] += (L.d[i + c] - B.d[i + c]) * m;
      }
      return B;
    } },
    // портрет: фон — размытый слой low, человек — резкий
    personmix: { f: (B, P, env) => { const pm = env.person(), L = env.get('low'); for (let i = 0, j = 0; i < B.d.length; i += 4, j++) { const m = pm ? pm[j] / 255 : 0, k = (1 - m) * P.k; for (let c = 0; c < 3; c++) B.d[i + c] += (L.d[i + c] - B.d[i + c]) * k; } return B; } },
    // вернуть сохранённый буфер там, где человек (длинная выдержка с резким человеком)
    personkeep: { f: (B, P, env) => { if (!(P.k > 0)) return B; const pm = env.person(); if (!pm) return B; const O = env.get(P.from); for (let i = 0, j = 0; i < B.d.length; i += 4, j++) { const m = (pm[j] / 255) * P.k; for (let c = 0; c < 3; c++) B.d[i + c] += (O.d[i + c] - B.d[i + c]) * m; } return B; } },
    dualframe: { f: (B, P, env) => {
      const o = env.o, L = env.get('low'), f = P.f, rw = o.fw * f, rh = o.fh * f, x0 = (o.fw - rw) / 2, y0 = (o.fh - rh) / 2, rad = Math.min(rw, rh) * P.radius * 0.25;
      const shw = o.unit * 0.035;
      for (let y = 0; y < B.h; y++) for (let x = 0; x < B.w; x++) {
        const X = o.ox + x + 0.5, Y = o.oy + y + 0.5, qx = Math.abs(X - (x0 + rw / 2)) - (rw / 2 - rad), qy = Math.abs(Y - (y0 + rh / 2)) - (rh / 2 - rad);
        const sd = Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - rad, m = Math.min(1, Math.max(0, 0.5 - sd)), i = (y * B.w + x) * 4;
        const sh = sd > 0 ? 1 - P.shadow * 0.55 * (1 - sm(0, shw, sd - shw * 0.3)) : 1;
        for (let c = 0; c < 3; c++) B.d[i + c] = L.d[i + c] * sh * (1 - m) + B.d[i + c] * m;
      }
      return B;
    } },
    fog: { f: (B, P, env) => {
      const o = env.o, L = env.get('low'), sc = 3 / o.unit, fc = [222, 228, 234];
      for (let y = 0; y < B.h; y++) for (let x = 0; x < B.w; x++) {
        const X = o.ox + x, Y = o.oy + y, v = Y / o.fh, n = fbm(X * sc, Y * sc * 1.6, 77, 4), vert = sm(1 - P.h - 0.35, 1 - P.h + 0.45, v), m = Math.min(1, P.k * (0.25 + 0.75 * n) * (0.35 + 0.65 * vert) * 1.3), i = (y * B.w + x) * 4;
        for (let c = 0; c < 3; c++) { const t = fc[c] * 0.7 + L.d[i + c] * 0.3; B.d[i + c] += (t - B.d[i + c]) * m; }
      }
      return B;
    } },
    frost: { f: (B, P, env) => {
      const o = env.o, sc = 22 / o.unit, mn = Math.min(o.fw, o.fh);
      return pointwise(B, (p, i) => {
        const q = i >> 2, X = o.ox + (q % B.w), Y = o.oy + ((q / B.w) | 0), dn = Math.min(X, Y, o.fw - X, o.fh - Y) / mn;
        const n = fbm(X * sc, Y * sc, 19, 5), ridge = Math.pow(1 - Math.abs(2 * fbm(X * sc * 2.3, Y * sc * 2.3, 29, 4) - 1), 4);
        const edge = 1 - sm(0.02, 0.12 + 0.18 * n, dn), m = Math.min(1, edge * (0.45 + ridge * 0.9)) * P.k;
        p[0] = MODES.screen(p[0], 225 * m); p[1] = MODES.screen(p[1], 238 * m); p[2] = MODES.screen(p[2], 255 * m);
      });
    } },
    blinds: { f: (B, P, env) => {
      const o = env.o, a = (P.ang * Math.PI) / 180, ca = Math.cos(a), sa = Math.sin(a), per = Math.max(4, P.w * o.unit);
      return pointwise(B, (p, i) => {
        const q = i >> 2, X = o.ox + (q % B.w), Y = o.oy + ((q / B.w) | 0), t = (X * ca + Y * sa) / per, s = 0.5 + 0.5 * Math.sin(t * Math.PI * 2), lit = sm(0.5 - P.soft, 0.5 + P.soft, s);
        const dark = 1 - P.k * 0.55 * (1 - lit); p[0] = p[0] * dark + P.k * 26 * lit; p[1] = p[1] * dark + P.k * 16 * lit; p[2] = p[2] * dark;
      });
    } },
    /* --- нарисованное поверх (частицы, засветки, блики, дата) --- */
    particles: { f: (B, P, env) => {
      const o = env.o, list = particles(P, o, env), k = P.k == null ? 1 : P.k, U2 = o.unit;
      const comp = P.kind === 'confetti' || P.kind === 'dust' ? 'source-over' : 'screen';
      return draw(B, o, (x) => {
        for (const q of list) {
          const X = q.u * o.fw, Y = q.v * o.fh, r = q.r * U2; if (!inView(o, B, X, Y, r * (q.reach || 1.2))) continue;
          x.save(); x.globalAlpha = Math.min(1, q.a * k); x.translate(X, Y); x.rotate(q.rot || 0);
          SHAPES[q.shape](x, r, q.color);
          x.restore();
        }
      }, comp);
    } },
    leak: { f: (B, P, env) => {
      const o = env.o, set = LEAKS[Math.round(P.v) % LEAKS.length], fl = P.shift > 0.5, L = Math.max(o.fw, o.fh);
      return draw(B, o, (x) => {
        for (const [u0, v, r, col, shape] of set) {
          const u = fl ? 1 - u0 : u0, X = u * o.fw, Y = v * o.fh, rr = r * L;
          if (shape === 'band') { const g = x.createLinearGradient(X - rr, 0, X + rr, 0); g.addColorStop(0, rgba(col, 0)); g.addColorStop(0.5, rgba(col, 0.85 * P.k)); g.addColorStop(1, rgba(col, 0)); x.fillStyle = g; x.fillRect(X - rr, 0, rr * 2, o.fh); continue; }
          const g = x.createRadialGradient(X, Y, 0, X, Y, rr); g.addColorStop(0, rgba(col, 0.9 * P.k)); g.addColorStop(0.45, rgba(col, 0.4 * P.k)); g.addColorStop(1, rgba(col, 0));
          x.fillStyle = g; x.fillRect(X - rr, Y - rr, rr * 2, rr * 2);
        }
      }, 'screen');
    } },
    flare: { f: (B, P, env) => {
      const o = env.o, SX = P.x * o.fw, SY = P.y * o.fh, CX = o.fw / 2, CY = o.fh / 2, U2 = o.unit, k = P.k;
      return draw(B, o, (x) => {
        const blob = (X, Y, r, col, a) => { const g = x.createRadialGradient(X, Y, 0, X, Y, r); g.addColorStop(0, rgba(col, a)); g.addColorStop(0.7, rgba(col, a * 0.35)); g.addColorStop(1, rgba(col, 0)); x.fillStyle = g; x.fillRect(X - r, Y - r, r * 2, r * 2); };
        blob(SX, SY, 0.35 * U2, '#fff1cf', 0.75 * k); blob(SX, SY, 0.08 * U2, '#ffffff', 0.9 * k);
        const sg = x.createLinearGradient(SX - 0.6 * U2, 0, SX + 0.6 * U2, 0); sg.addColorStop(0, 'rgba(255,220,170,0)'); sg.addColorStop(0.5, `rgba(255,235,200,${0.55 * k})`); sg.addColorStop(1, 'rgba(255,220,170,0)');
        x.fillStyle = sg; x.fillRect(SX - 0.6 * U2, SY - 0.004 * U2, 1.2 * U2, 0.008 * U2);
        const ghosts = [[0.35, 0.03, '#7fd7ff', 0.35], [0.6, 0.06, '#ffb36b', 0.25], [0.85, 0.02, '#b7ff8a', 0.4], [1.2, 0.09, '#c08bff', 0.2], [1.5, 0.04, '#ff7aa8', 0.3]];
        for (const [t, r, col, a] of ghosts) blob(SX + (CX - SX) * t, SY + (CY - SY) * t, r * U2, col, a * k);
      }, 'screen');
    } },
    stamp: { f: (B, P, env) => {
      const o = env.o, t = env.op.text || "'26 12 15", fs = 0.042 * o.unit, X = o.fw - 0.05 * o.unit, Y = o.fh - 0.045 * o.unit;
      return draw(B, o, (x) => {
        x.font = `bold ${fs}px 'DS-Digital', 'Courier New', monospace`; x.textAlign = 'right'; x.textBaseline = 'alphabetic';
        x.globalCompositeOperation = 'screen';
        for (const [w, a] of [[0.5, 0.12], [0.3, 0.2], [0.12, 0.35]]) { x.lineWidth = fs * w; x.lineJoin = 'round'; x.strokeStyle = `rgba(255,110,30,${a * P.k})`; x.strokeText(t, X, Y); }
        x.fillStyle = `rgba(255,170,60,${0.95 * P.k})`; x.fillText(t, X, Y);
      });
    } },
    border8: { f: (B, P, env) => {
      const o = env.o, mn = Math.min(o.fw, o.fh);
      return pointwise(B, (p, i) => {
        const q = i >> 2, X = o.ox + (q % B.w) + 0.5, Y = o.oy + ((q / B.w) | 0) + 0.5, ex = Math.min(X, o.fw - X) / mn, ey = Math.min(Y, o.fh - Y) / mn;
        const rr = 0.06, qx = Math.max(0, rr - ex), qy = Math.max(0, rr - ey), sd = Math.hypot(qx, qy) - rr + 0.035, m = 1 - sm(-0.01, 0.012, sd) * P.k;
        p[0] *= m; p[1] *= m; p[2] *= m;
      });
    } },
    // переназначение координат на весь кадр (только в low: там кадр целиком)
    lmap: { f: (B, P, env) => { const o = env.o, fn = MAPS[P.map]; return resample(B, o, (X, Y, t) => { const r = fn((X + 0.5) / o.fw, (Y + 0.5) / o.fh, P, o.fw / o.fh) || [(X + 0.5) / o.fw, (Y + 0.5) / o.fh]; t[0] = r[0] * o.fw - 0.5; t[1] = r[1] * o.fh - 0.5; }); } },
  };

  /* ===================== частицы (детерминированные, в долях кадра) ===================== */
  const SHAPES = {
    soft(x, r, col) { const g = x.createRadialGradient(0, 0, 0, 0, 0, r); g.addColorStop(0, rgba(col, 1)); g.addColorStop(0.55, rgba(col, 0.7)); g.addColorStop(1, rgba(col, 0)); x.fillStyle = g; x.fillRect(-r, -r, 2 * r, 2 * r); },
    bokeh(x, r, col) { const g = x.createRadialGradient(0, 0, 0, 0, 0, r); g.addColorStop(0, rgba(col, 0.55)); g.addColorStop(0.82, rgba(col, 0.75)); g.addColorStop(0.92, rgba(col, 0.9)); g.addColorStop(1, rgba(col, 0)); x.fillStyle = g; x.beginPath(); x.arc(0, 0, r, 0, 7); x.fill(); },
    rect(x, r, col) { x.fillStyle = col; x.fillRect(-r, -r * 0.45, 2 * r, r * 0.9); },
    disc(x, r, col) { x.fillStyle = col; x.beginPath(); x.arc(0, 0, r * 0.7, 0, 7); x.fill(); },
    heart(x, r, col) {
      const g = x.createRadialGradient(0, 0, 0, 0, 0, r * 1.3); g.addColorStop(0, rgba(col, 0.95)); g.addColorStop(0.75, rgba(col, 0.6)); g.addColorStop(1, rgba(col, 0)); x.fillStyle = g;
      x.beginPath(); x.moveTo(0, r * 0.35); x.bezierCurveTo(r * 1.2, -r * 0.5, r * 0.45, -r * 1.25, 0, -r * 0.5); x.bezierCurveTo(-r * 0.45, -r * 1.25, -r * 1.2, -r * 0.5, 0, r * 0.35);
      x.closePath(); x.scale(1, 1); x.fill(); SHAPES.soft(x, r * 1.6, col);
    },
    star(x, r, col) {
      SHAPES.soft(x, r * 2.2, col); x.fillStyle = '#fff'; x.beginPath();
      for (let i = 0; i < 10; i++) { const a = (i * Math.PI) / 5 - Math.PI / 2, rr = i % 2 ? r * 0.42 : r; x.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); }
      x.closePath(); x.fill();
    },
    twinkle(x, r, col) {
      SHAPES.soft(x, r * 0.9, '#ffffff');
      for (const a of [0, Math.PI / 2]) { x.save(); x.rotate(a); const g = x.createLinearGradient(-r * 3, 0, r * 3, 0); g.addColorStop(0, rgba(col, 0)); g.addColorStop(0.5, rgba(col, 1)); g.addColorStop(1, rgba(col, 0)); x.fillStyle = g; x.fillRect(-r * 3, -r * 0.08, r * 6, r * 0.16); x.restore(); }
    },
    drop(x, r, col) { const g = x.createLinearGradient(0, -r * 6, 0, r * 6); g.addColorStop(0, rgba(col, 0)); g.addColorStop(0.5, rgba(col, 0.9)); g.addColorStop(1, rgba(col, 0)); x.fillStyle = g; x.fillRect(-r * 0.5, -r * 6, r, r * 12); },
    speck(x, r, col) { x.fillStyle = col; x.beginPath(); x.ellipse(0, 0, r, r * 0.6, 0, 0, 7); x.fill(); },
    scratch(x, r, col) { x.strokeStyle = col; x.lineWidth = Math.max(0.6, r * 0.05); x.beginPath(); x.moveTo(0, -r * 0.5); x.quadraticCurveTo(r * 0.02, 0, -r * 0.01, r * 0.5); x.stroke(); },
  };
  const pcache = new Map();
  function particles(P, o, env) {
    const key = JSON.stringify([P.kind, Math.round(P.n), P.size, P.seed, P.ang, P.bright, P.scratches, (o.fw / o.fh).toFixed(3), env.lumKey || '']);
    if (pcache.has(key)) return pcache.get(key);
    const rnd = U.rng((P.seed || 1) * 7919 + 13), out = [], n = Math.round(P.n), A = o.fw / o.fh;
    const pick = (arr) => arr[Math.floor(rnd() * arr.length)];
    for (let i = 0; i < n; i++) {
      const u = rnd(), v = rnd(), z = rnd();
      switch (P.kind) {
        case 'snow': out.push({ u, v, r: P.size * (z < 0.08 ? 3 + rnd() * 2 : 0.4 + rnd() * 1.1), a: z < 0.08 ? 0.35 : 0.55 + rnd() * 0.45, shape: 'soft', color: '#ffffff' }); break;
        case 'confetti': out.push({ u, v, r: P.size * (0.6 + rnd() * 0.8), a: 0.95, rot: rnd() * 6.3, shape: rnd() < 0.7 ? 'rect' : 'disc', color: pick(['#ff3b5c', '#ffd60a', '#30d158', '#0a84ff', '#bf5af2', '#ff9f0a', '#ffffff', '#64d2ff']) }); break;
        case 'hearts': out.push({ u, v, r: P.size * (0.5 + rnd() * 0.9), a: 0.35 + rnd() * 0.45, rot: (rnd() - 0.5) * 0.6, shape: 'heart', color: pick(['#ff4d7d', '#ff8fb1', '#ff2d55', '#ffc2d4']), reach: 2 }); break;
        case 'stars': out.push({ u, v, r: P.size * (0.4 + rnd() * 1), a: 0.6 + rnd() * 0.4, rot: rnd() * 1.2, shape: 'star', color: pick(['#ffe08a', '#fff4cf', '#ffd166']), reach: 2.4 }); break;
        case 'garland': { // огни вдоль двух провисающих нитей у верха кадра
          const line = i % 2, t = (i / n + rnd() * 0.02) % 1, vv = 0.06 + line * 0.1 + 0.08 * Math.sin(t * Math.PI) + (rnd() - 0.5) * 0.02;
          out.push({ u: t, v: vv, r: P.size * (0.6 + rnd() * 0.8), a: 0.65 + rnd() * 0.35, shape: 'bokeh', color: pick(['#ffcf70', '#ff9f43', '#ffe6a7', '#ff6b6b', '#fff3c4']), reach: 1.1 }); break;
        }
        case 'rain': out.push({ u, v, r: P.size * (0.6 + rnd() * 0.8), a: 0.18 + rnd() * 0.3, rot: (((P.ang || 100) - 90) * Math.PI) / 180, shape: 'drop', color: '#dfe9f5', reach: 7 }); break;
        case 'dust': out.push({ u, v, r: P.size * (0.5 + rnd() * 1.5), a: 0.5 + rnd() * 0.5, rot: rnd() * 6.3, shape: 'speck', color: rnd() < 0.6 ? '#1a1612' : '#f4efe6' }); break;
        case 'sparkle': {
          if (P.bright != null && env.lumAt && env.lumAt(u, v) < P.bright) continue;
          out.push({ u, v, r: P.size * (0.5 + rnd()), a: 0.7 + rnd() * 0.3, rot: rnd() * 0.8, shape: 'twinkle', color: pick(['#ffffff', '#fff4d6', '#e6f3ff']), reach: 3.2 }); break;
        }
      }
    }
    if (P.kind === 'dust') for (let i = 0; i < Math.round(P.scratches || 0); i++) out.push({ u: rnd(), v: 0.5, r: 0.5 + rnd() * 0.9, a: 0.25 + rnd() * 0.35, rot: (rnd() - 0.5) * 0.03, shape: 'scratch', color: rnd() < 0.5 ? '#f3eee4' : '#18140f', reach: 0.6 });
    pcache.set(key, out); while (pcache.size > 24) pcache.delete(pcache.keys().next().value);
    return out;
  }

  /* ===================== переназначение координат (зеркала, сфера…) ===================== */
  // (u, v) выхода → (u', v') источника в долях кадра; null — пусто
  const MAPS = {
    mirrorL: (u, v) => [u > 0.5 ? 1 - u : u, v], mirrorR: (u, v) => [u < 0.5 ? 1 - u : u, v],
    mirrorT: (u, v) => [u, v > 0.5 ? 1 - v : v], mirrorB: (u, v) => [u, v < 0.5 ? 1 - v : v],
    zoom: (u, v, P) => [0.5 + (u - 0.5) / P.z, 0.5 + (v - 0.5) / P.z],
    shrink: (u, v, P) => { const x = 0.5 + (u - 0.5) / P.f, y = 0.5 + (v - 0.5) / P.f; return x < -0.01 || x > 1.01 || y < -0.01 || y > 1.01 ? null : [x, y]; },
    quad: (u, v) => [(u * 2) % 1, (v * 2) % 1],
    dbl: (u, v, P) => [0.5 + (0.5 - u) / P.z + 0.08, 0.5 + (v - 0.5) / P.z - 0.04],
    kaleido: (u, v, P, A) => {
      const n = Math.max(2, Math.round(P.n)), x = (u - 0.5) * A, y = v - 0.5, r = Math.hypot(x, y), seg = Math.PI / n;
      let a = Math.atan2(y, x) + (P.rot || 0); a = ((a % (2 * seg)) + 2 * seg) % (2 * seg); if (a > seg) a = 2 * seg - a;
      let su = 0.5 + (r * Math.cos(a - (P.rot || 0))) / A, sv = 0.5 + r * Math.sin(a - (P.rot || 0));
      su = su < 0 ? -su : su > 1 ? 2 - su : su; sv = sv < 0 ? -sv : sv > 1 ? 2 - sv : sv; return [su, sv];
    },
    fisheye: (u, v, P, A) => { const x = (u - 0.5) * A, y = v - 0.5, R0 = 0.5 * Math.hypot(A, 1), r = Math.hypot(x, y) / R0, f = 1 - P.k * (1 - r * r); return [0.5 + (x * f) / A, 0.5 + y * f]; },
    sphere: (u, v, P, A) => {
      const x = (u - 0.5) * A, y = v - 0.5, Rr = P.r * 0.5 * Math.min(A, 1) * 2, r = Math.hypot(x, y); if (r >= Rr || r < 1e-9) return [u, v];
      const t = r / Rr, f = ((Math.asin(t) * 2) / Math.PI) / t, ff = 1 + (f - 1) * P.k; return [0.5 + (x * ff) / A, 0.5 + y * ff];
    },
  };

  /* ===================== рецепты ===================== */
  const P1 = (id, n, def, min = 0, max = 100, int) => ({ id, n, def, min, max, int });
  const CATS = [['blur', 'Размытие'], ['light', 'Свет'], ['retro', 'Плёнка и ретро'], ['glitch', 'Глитч'], ['art', 'Арт'], ['mirror', 'Зеркало'], ['winter', 'Зима и праздники'], ['mood', 'Настроение']];
  const WARM = [1.08, 0.02, 0, 0.02, 0, 1.0, 0, 0.01, 0, 0, 0.88, 0];
  const COOL = [0.92, 0, 0.02, 0, 0, 1.0, 0.02, 0, 0.02, 0, 1.1, 0.03];
  const SEPIA = [0.393, 0.769, 0.189, 0, 0.349, 0.686, 0.168, 0, 0.272, 0.534, 0.131, 0];
  const L = [];
  const add = (cat, id, name, rec) => L.push(Object.assign({ id, name, cat, params: [] }, rec));

  // — Размытие —
  add('blur', 'blur', 'Гауссово', { steps: [{ op: 'blur', r: '=1+s*18' }] });
  add('blur', 'spin', 'Радиальное', { params: [P1('a', 'Ясный центр', 25), P1('b', 'Центр X', 50), P1('c', 'Центр Y', 50)], low: [{ op: 'spin', cx: '=b', cy: '=c', amt: '=0.05+s*0.3' }], steps: [{ op: 'radialmix', cx: '=b', cy: '=c', r: '=a*0.6', soft: 0.25 }] });
  add('blur', 'zoom', 'Зум', { params: [P1('a', 'Ясный центр', 20), P1('b', 'Центр X', 50), P1('c', 'Центр Y', 50)], low: [{ op: 'zoom', cx: '=b', cy: '=c', amt: '=0.05+s*0.3' }], steps: [{ op: 'radialmix', cx: '=b', cy: '=c', r: '=a*0.6', soft: 0.25 }] });
  add('blur', 'motion', 'Движение', { params: [P1('a', 'Угол', 0, 0, 180)], steps: [{ op: 'motion', len: '=0.006+s*0.05', ang: '=a*100' }] });
  add('blur', 'portrait', 'Портрет (боке)', { needs: 'person', params: [P1('a', 'Свет боке', 30)], low: [{ op: 'save', as: 'o' }, { op: 'thr', t: 0.7, soft: 0.15 }, { op: 'blur', r: 10 }, { op: 'save', as: 'h' }, { op: 'load', from: 'o' }, { op: 'blur', r: '=4+s*12' }, { op: 'over', from: 'h', mode: 'screen', k: '=a*1.5' }], steps: [{ op: 'personmix', k: 1 }] });
  add('blur', 'tilt', 'Тилт-шифт', { params: [P1('a', 'Положение', 55), P1('b', 'Ширина', 20)], low: [{ op: 'blur', r: '=3+s*10' }], steps: [{ op: 'tiltmix', pos: '=a', width: '=b*0.5', soft: 0.18 }, { op: 'sat', k: 1.15 }] });
  add('blur', 'dualframe', 'Двойная рамка', { params: [P1('a', 'Масштаб', 74, 50, 95), P1('b', 'Скругление', 30), P1('c', 'Тень', 60)], low: [{ op: 'lmap', map: 'zoom', z: 1.25 }, { op: 'blur', r: '=6+s*16' }], pull: [{ as: 'cur', map: 'shrink', f: '=a' }], steps: [{ op: 'dualframe', f: '=a', radius: '=b', shadow: '=c' }] });
  add('blur', 'smudge', 'Размазывание', { params: [P1('a', 'Длина', 50)], steps: [{ op: 'flow', len: '=(0.01+a*0.05)*(0.3+s*0.7)', seed: 3 }] });
  add('blur', 'longexp', 'Длинная выдержка', { params: [P1('a', 'Угол', 0, 0, 180), P1('b', 'Человек резкий', 0)], low: [{ op: 'motion', len: '=0.05+s*0.2', ang: '=a*100' }], steps: [{ op: 'save', as: 'o' }, { op: 'over', from: 'low', mode: 'normal', k: '=0.35+s*0.5' }, { op: 'personkeep', from: 'o', k: '=b' }] });
  add('blur', 'fuzzy', 'Пушистость', { low: [{ op: 'thr', t: 0.55, soft: 0.2 }, { op: 'blur', r: 12 }], steps: [{ op: 'save', as: 'o' }, { op: 'rgbshift', dx: '=0.002+s*0.004', dy: 0 }, { op: 'blur', r: '=0.6+s*1.5' }, { op: 'blend', from: 'o', mode: 'lighten', k: 0.7 }, { op: 'over', from: 'low', mode: 'screen', k: '=s*0.5' }] });
  add('blur', 'velvet', 'Бархатная дымка', { low: [{ op: 'blur', r: '=10+s*14' }], steps: [{ op: 'over', from: 'low', mode: 'soft', k: '=0.4+s*0.5' }, { op: 'over', from: 'low', mode: 'screen', k: '=s*0.35' }, { op: 'bc', b: 0, c: '=1-s*0.15' }, { op: 'mat', m: [1.04, 0.02, 0, 0.01, 0, 1, 0, 0.005, 0, 0, 0.94, 0] }] });

  // — Свет —
  add('light', 'glow', 'Свечение', { params: [P1('a', 'Порог', 45)], low: [{ op: 'thr', t: '=0.3+a*0.5', soft: 0.25 }, { op: 'blur', r: 14 }], steps: [{ op: 'over', from: 'low', mode: 'screen', k: '=s*1.4' }] });
  ['тёплая', 'розовая', 'закат', 'янтарь', 'мята', 'фиолет', 'радуга', 'края', 'полоса', 'вспышка'].forEach((nm, i) =>
    add('light', 'leak' + (i + 1), 'Засветка: ' + nm, { params: [P1('a', 'Отразить', 0)], steps: [{ op: 'leak', v: i, k: '=s', shift: '=a' }] }));
  add('light', 'flare', 'Блик объектива', { params: [P1('a', 'Источник X', 78), P1('b', 'Источник Y', 22)], steps: [{ op: 'flare', x: '=a', y: '=b', k: '=s' }] });
  add('light', 'prism', 'Призма', { params: [P1('a', 'Угол радуги', 35, 0, 180)], steps: [{ op: 'prism', amt: '=0.003+s*0.01' }, { op: 'rainbow', k: '=s*0.4', ang: '=a*100' }] });
  add('light', 'rays', 'Лучи', { params: [P1('a', 'Источник X', 70), P1('b', 'Источник Y', 10)], low: [{ op: 'thr', t: 0.6, soft: 0.2 }, { op: 'zoom', cx: '=a', cy: '=b', amt: 0.45 }], steps: [{ op: 'over', from: 'low', mode: 'screen', k: '=s*1.6' }] });
  add('light', 'neonedge', 'Неон-контур', { params: [P1('a', 'Цвет', 85)], steps: [{ op: 'save', as: 'o' }, { op: 'edges', r: 1.2, k: 3 }, { op: 'colorize', hue: '=a' }, { op: 'save', as: 'e' }, { op: 'blur', r: 3 }, { op: 'save', as: 'g' }, { op: 'load', from: 'o' }, { op: 'bc', b: '=-0.35*s', c: 1 }, { op: 'over', from: 'e', mode: 'screen', k: 1 }, { op: 'over', from: 'g', mode: 'screen', k: '=0.4+s*0.8' }] });
  add('light', 'sparkle', 'Искры', { params: [P1('a', 'Количество', 50), P1('b', 'Размер', 40)], steps: [{ op: 'particles', kind: 'sparkle', n: '=60+a*400', size: '=0.006+b*0.02', bright: 0.6, seed: 5, k: '=0.5+s*0.5' }] });
  add('light', 'starfilter', 'Звёздный фильтр', { low: [{ op: 'thr', t: 0.72, soft: 0.12 }, { op: 'streak', len: '=0.06+s*0.14', angs: [45, 135] }], steps: [{ op: 'over', from: 'low', mode: 'screen', k: '=0.6+s*1.2' }] });

  // — Плёнка и ретро —
  add('retro', 'dust', 'Пыль и царапины', { params: [P1('a', 'Царапины', 50)], steps: [{ op: 'particles', kind: 'dust', n: '=120+s*600', size: 0.0015, scratches: '=a*12', seed: 9, k: 1 }, { op: 'noise', k: '=s*0.05', size: 1.2, mono: 1 }] });
  add('retro', 'vhs', 'VHS', { steps: [{ op: 'motion', len: '=0.002+s*0.003', ang: 0 }, { op: 'rgbshift', dx: '=0.002+s*0.004', dy: 0 }, { op: 'sat', k: '=1-s*0.25' }, { op: 'scan', period: 3, k: '=s*0.25' }, { op: 'rowshift', n: 6, amt: '=s*0.015', seed: 5, thin: 1 }, { op: 'noise', k: '=s*0.1', size: 1, mono: 0 }, { op: 'mat', m: [1, 0, 0.04, 0, 0, 0.96, 0.04, 0.01, 0.03, 0, 1, 0.02] }] });
  add('retro', 'crt', 'CRT-экран', { params: [P1('a', 'Строки', 30)], steps: [{ op: 'scan', period: '=2.5+a*4', k: '=s*0.55' }, { op: 'rgbmask', k: '=s*0.35', period: '=2.5+a*4' }, { op: 'bc', b: 0.04, c: 1.1 }, { op: 'vig', k: '=s*0.7', r: 0.55, soft: 0.5 }] });
  add('retro', 'polaroid', 'Полароид', { mix: true, steps: [{ op: 'chan', r: [0.06, 0.95, 1], g: [0.05, 1, 0.97], b: [0.1, 1.05, 0.9] }, { op: 'sat', k: 0.85 }, { op: 'vig', k: 0.35, r: 0.6, soft: 0.5, color: '#3a2a1a' }] });
  add('retro', 'sepia', 'Сепия', { mix: true, steps: [{ op: 'mat', m: SEPIA }] });
  add('retro', 'burnt', 'Выгоревшая плёнка', { mix: true, steps: [{ op: 'chan', r: [0.12, 0.9, 1], g: [0.08, 1, 0.9], b: [0.15, 1.1, 0.8] }, { op: 'sat', k: 0.7 }, { op: 'leak', v: 7, k: 0.7, shift: 0 }, { op: 'noise', k: 0.05, size: 1.4, mono: 1 }] });
  add('retro', 'datestamp', 'Дата в углу', { steps: [{ op: 'stamp', k: '=0.5+s*0.5' }] });
  add('retro', 'crossproc', 'Кросс-процесс', { mix: true, steps: [{ op: 'chan', r: [0, 0.85, 1.05], g: [0.02, 0.9, 1], b: [0.15, 1.25, 0.85] }, { op: 'sat', k: 1.2 }, { op: 'bc', b: 0, c: 1.1 }] });
  add('retro', 'infrared', 'Инфракрасная плёнка', { mix: true, steps: [{ op: 'mat', m: [0.2, 1.0, 0, 0, 0.8, 0.15, 0, 0, 0, 0.1, 0.9, 0] }, { op: 'sat', k: 1.1 }, { op: 'bc', b: 0.03, c: 1.05 }] });
  add('retro', 'film8', 'Плёнка 8 мм', { steps: [{ op: 'chan', r: [0.05, 0.95, 1], g: [0.04, 1, 0.95], b: [0.08, 1, 0.85] }, { op: 'noise', k: '=0.04+s*0.1', size: 1.6, mono: 1 }, { op: 'particles', kind: 'dust', n: '=60+s*200', size: 0.0015, scratches: 4, seed: 17, k: 1 }, { op: 'border8', k: '=s' }] });
  add('retro', 'lomo', 'Ломо', { steps: [{ op: 'sat', k: '=1+s*0.5' }, { op: 'bc', b: 0, c: '=1+s*0.3' }, { op: 'chan', r: [0, 0.95, 1], g: [0, 0.95, 1], b: [0.05, 1.1, 0.9] }, { op: 'vig', k: '=0.4+s*0.5', r: 0.45, soft: 0.45 }] });

  // — Глитч —
  add('glitch', 'rgbshift', 'RGB-сдвиг', { params: [P1('a', 'По вертикали', 0)], steps: [{ op: 'rgbshift', dx: '=0.002+s*0.02', dy: '=a*s*0.02' }] });
  add('glitch', 'glitch', 'Цифровой глитч', { steps: [{ op: 'rowshift', n: '=6+s*22', amt: '=s*0.09', seed: 7 }, { op: 'rgbshift', dx: '=0.004+s*0.02', dy: 0 }] });
  add('glitch', 'stripes', 'Полосы', { steps: [{ op: 'stripes', n: '=4+s*20', seed: 11, k: '=0.5+s*0.5' }] });
  add('glitch', 'rowshift', 'Сдвиг строк', { steps: [{ op: 'rowshift', n: '=20+s*80', amt: '=0.01+s*0.05', seed: 13, thin: 1 }] });
  add('glitch', 'pixel', 'Пикселизация', { steps: [{ op: 'pixelate', size: '=0.01+s*0.05' }] });
  add('glitch', 'bars', 'Мозаика-полосы', { steps: [{ op: 'pixelate', size: '=0.006+s*0.025', ar: 8 }] });
  add('glitch', 'datamosh', 'Датамош', { params: [P1('a', 'Блоки', 40)], steps: [{ op: 'blocks', size: '=0.02+a*0.04', n: '=0.15+s*0.45', amt: '=0.03+s*0.1', seed: 21 }, { op: 'rgbshift', dx: '=s*0.006', dy: 0 }] });

  // — Арт —
  add('art', 'sketch', 'Эскиз карандашом', { steps: [{ op: 'save', as: 'o' }, { op: 'sketch', r: '=2+s*8' }, { op: 'blend', from: 'o', mode: 'normal', k: '=0.75+s*0.15' }] });
  add('art', 'pencilcolor', 'Цветной карандаш', { steps: [{ op: 'save', as: 'o' }, { op: 'sketch', r: '=2+s*6' }, { op: 'blend', from: 'o', mode: 'multiply', k: 0.85 }, { op: 'sat', k: 0.8 }, { op: 'paper', k: 0.5 }] });
  add('art', 'cartoon', 'Мультик', { steps: [{ op: 'cartoon', s: '=s' }] });
  add('art', 'watercolor', 'Акварель', { steps: [{ op: 'kuwahara', r: '=2+s*3' }, { op: 'save', as: 'k' }, { op: 'edges', r: 1, k: 1.5 }, { op: 'invert' }, { op: 'blend', from: 'k', mode: 'multiply', k: 0.6 }, { op: 'sat', k: 1.15 }, { op: 'paper', k: '=0.5+s*0.5' }, { op: 'bc', b: 0.05, c: 0.95 }] });
  add('art', 'oil', 'Масло', { steps: [{ op: 'kuwahara', r: '=3+s*5' }, { op: 'sat', k: 1.2 }, { op: 'emboss', k: 0.25 }] });
  add('art', 'halftone', 'Полутона', { params: [P1('a', 'Размер точек', 30)], steps: [{ op: 'save', as: 'o' }, { op: 'halftone', size: '=0.006+a*0.02', ang: 45 }, { op: 'blend', from: 'o', mode: 'normal', k: '=s' }] });
  add('art', 'comic', 'Комикс', { steps: [{ op: 'save', as: 'o' }, { op: 'poster', n: 5 }, { op: 'sat', k: 1.4 }, { op: 'save', as: 'p' }, { op: 'halftone', size: 0.008, ang: 30, color: 1 }, { op: 'blend', from: 'p', mode: 'multiply', k: 0.6 }, { op: 'save', as: 'h' }, { op: 'load', from: 'o' }, { op: 'edges', r: 1.2, k: 3 }, { op: 'invert' }, { op: 'blend', from: 'h', mode: 'multiply', k: 1 }, { op: 'blend', from: 'o', mode: 'normal', k: '=s' }] });
  add('art', 'posterize', 'Постеризация', { steps: [{ op: 'poster', n: '=2+Math.round((1-s)*6)' }] });
  add('art', 'duo', 'Дуотон', { params: [P1('a', 'Пара цветов', 0, 0, DUO.length, true)], steps: [{ op: 'duo', pair: '=a', k: '=s' }] });
  add('art', 'tritone', 'Тритон', { params: [P1('a', 'Палитра', 0, 0, TRI.length - 1, true)], steps: [{ op: 'tri', pal: '=a', k: '=s' }] });
  add('art', 'engrave', 'Гравюра', { params: [P1('a', 'Шаг линий', 30), P1('b', 'Угол', 30, 0, 180)], steps: [{ op: 'engrave', period: '=3+a*5', ang: '=b*100', k: '=s' }] });
  add('art', 'popart', 'Поп-арт', { pull: [{ as: 'cur', map: 'quad' }], steps: [{ op: 'popcolor', k: '=s' }] });
  add('art', 'mosaic', 'Мозаика', { params: [P1('a', 'Швы', 30)], steps: [{ op: 'mosaic', size: '=0.015+s*0.04', gap: '=0.08+a*0.2' }] });
  add('art', 'crystal', 'Кристаллы', { steps: [{ op: 'crystal', size: '=0.012+s*0.045' }] });
  add('art', 'ascii', 'ASCII', { params: [P1('a', 'Цветные символы', 0)], steps: [{ op: 'ascii', size: '=0.008+s*0.02', color: '=a' }] });

  // — Зеркало и геометрия —
  [['mirrorL', 'Зеркало: левое'], ['mirrorR', 'Зеркало: правое'], ['mirrorT', 'Зеркало: верх'], ['mirrorB', 'Зеркало: низ']].forEach(([id, nm]) => add('mirror', id, nm, { mix: true, pull: [{ as: 'cur', map: id }] }));
  add('mirror', 'kaleido', 'Калейдоскоп', { mix: true, params: [P1('a', 'Сегменты', 6, 3, 12, true), P1('b', 'Поворот', 0)], pull: [{ as: 'cur', map: 'kaleido', n: '=a', rot: '=b*6.283' }] });
  add('mirror', 'doubleexp', 'Двойная экспозиция', { params: [P1('a', 'Масштаб копии', 40)], pull: [{ as: 'b', map: 'dbl', z: '=1.2+a*0.8' }], steps: [{ op: 'save', as: 'o' }, { op: 'load', from: 'b' }, { op: 'gray' }, { op: 'bc', b: 0.05, c: 1.2 }, { op: 'blend', from: 'o', mode: 'screen', k: '=s*0.9' }] });
  add('mirror', 'echo', 'Эхо', { params: [P1('a', 'Расстояние', 40)], pull: [{ as: 'e1', map: 'zoom', z: '=1+a*0.12' }, { as: 'e2', map: 'zoom', z: '=1+a*0.24' }, { as: 'e3', map: 'zoom', z: '=1+a*0.36' }], steps: [{ op: 'over', from: 'e3', mode: 'lighten', k: '=s*0.35' }, { op: 'over', from: 'e2', mode: 'lighten', k: '=s*0.55' }, { op: 'over', from: 'e1', mode: 'lighten', k: '=s*0.75' }] });
  add('mirror', 'fisheye', 'Рыбий глаз', { pull: [{ as: 'cur', map: 'fisheye', k: '=s*0.6' }] });
  add('mirror', 'sphere', 'Сфера', { params: [P1('a', 'Размер', 60)], pull: [{ as: 'cur', map: 'sphere', k: '=s', r: '=0.3+a*0.6' }] });

  // — Зима и праздники —
  add('winter', 'snow', 'Снег', { params: [P1('a', 'Плотность', 50), P1('b', 'Размер', 40)], steps: [{ op: 'particles', kind: 'snow', n: '=80+a*900', size: '=0.002+b*0.008', seed: 2, k: '=0.5+s*0.5' }] });
  add('winter', 'frost', 'Иней по краям', { steps: [{ op: 'frost', k: '=s' }] });
  add('winter', 'garland', 'Гирлянда-боке', { params: [P1('a', 'Огни', 50), P1('b', 'Размер', 40)], steps: [{ op: 'particles', kind: 'garland', n: '=30+a*60', size: '=0.012+b*0.025', seed: 4, k: '=s' }] });
  add('winter', 'confetti', 'Конфетти', { params: [P1('a', 'Количество', 50), P1('b', 'Размер', 40)], steps: [{ op: 'particles', kind: 'confetti', n: '=60+a*400', size: '=0.004+b*0.01', seed: 6, k: '=0.6+s*0.4' }] });
  add('winter', 'hearts', 'Сердечки-боке', { params: [P1('a', 'Количество', 40), P1('b', 'Размер', 40)], steps: [{ op: 'particles', kind: 'hearts', n: '=12+a*50', size: '=0.015+b*0.035', seed: 8, k: '=0.5+s*0.5' }] });
  add('winter', 'stars', 'Звёзды', { params: [P1('a', 'Количество', 40), P1('b', 'Размер', 40)], steps: [{ op: 'particles', kind: 'stars', n: '=20+a*150', size: '=0.005+b*0.015', seed: 10, k: '=0.5+s*0.5' }] });

  // — Настроение —
  add('mood', 'fog', 'Туман', { params: [P1('a', 'Высота', 50)], low: [{ op: 'blur', r: 18 }], steps: [{ op: 'fog', k: '=s', h: '=a' }] });
  add('mood', 'rain', 'Дождь', { params: [P1('a', 'Интенсивность', 50), P1('b', 'Наклон', 50)], steps: [{ op: 'bc', b: '=-0.06*s', c: '=1-0.1*s' }, { op: 'mat', m: COOL }, { op: 'particles', kind: 'rain', n: '=200+a*1200', size: 0.0012, seed: 12, ang: '=100+(b-0.5)*40', k: '=0.4+s*0.6' }] });
  add('mood', 'blinds', 'Тень жалюзи', { params: [P1('a', 'Угол', 30, 0, 90), P1('b', 'Ширина полос', 40)], steps: [{ op: 'blinds', ang: '=a*100-20', w: '=0.02+b*0.08', soft: 0.2, k: '=s' }] });
  add('mood', 'warmvibe', 'Тёплый вайб', { mix: true, low: [{ op: 'blur', r: 10 }], steps: [{ op: 'mat', m: WARM }, { op: 'over', from: 'low', mode: 'soft', k: 0.35 }] });
  add('mood', 'coldvibe', 'Холодный вайб', { mix: true, low: [{ op: 'blur', r: 10 }], steps: [{ op: 'mat', m: COOL }, { op: 'sat', k: 0.9 }, { op: 'over', from: 'low', mode: 'soft', k: 0.3 }] });
  add('mood', 'nightneon', 'Ночной неон', { mix: true, low: [{ op: 'thr', t: 0.5, soft: 0.2 }, { op: 'blur', r: 12 }], steps: [{ op: 'tri', pal: 5, k: 0.55 }, { op: 'sat', k: 1.3 }, { op: 'over', from: 'low', mode: 'screen', k: 0.5 }] });
  add('mood', 'dreamy', 'Мечта', { low: [{ op: 'blur', r: 12 }], steps: [{ op: 'over', from: 'low', mode: 'screen', k: '=s*0.5' }, { op: 'chan', r: [0.06, 1, 1], g: [0.04, 1, 0.98], b: [0.08, 1, 0.98] }, { op: 'sat', k: 0.9 }] });

  /* ===================== выполнение ===================== */
  const fcache = new Map();
  function ev(v, sc) {
    if (typeof v === 'string' && v[0] === '=') {
      let f = fcache.get(v); if (!f) { f = new Function('s', 'a', 'b', 'c', 'return (' + v.slice(1) + ');'); fcache.set(v, f); }
      return f(sc.s, sc.a, sc.b, sc.c);
    }
    if (Array.isArray(v)) return v.map((x) => ev(x, sc));
    return v;
  }
  const evStep = (st, sc) => { const P = {}; for (const k in st) P[k] = ev(st[k], sc); return P; };
  // значения параметров операции: p хранит доли (0..1) или целые (int)
  function scope(rec, op) {
    const sc = { s: op.s == null ? 0.6 : op.s, a: 0, b: 0, c: 0 }, p = op.p || {};
    for (const q of rec.params) { let v = p[q.id]; if (v == null && q.id === 'a' && op.duo != null && rec.id === 'duo') v = op.duo; sc[q.id] = v != null ? v : q.int ? q.def : q.def / 100; }
    return sc;
  }
  function margin(op, o) {
    const rec = get(op.fx); if (!rec) return 0;
    const sc = scope(rec, op); let m = 0;
    for (const st of rec.steps || []) { const b = BASE[st.op]; if (b && b.m) m += b.m(evStep(st, sc), o); }
    return m;
  }
  const pullsCur = (op) => { const rec = get(op.fx); return !!(rec && rec.pull && rec.pull.some((p) => p.as === 'cur')); };
  const lowKeyOf = (op) => JSON.stringify([op.fx, op.s, op.p || null, op.col || null, op.duo]);

  // Участок кадра из другого места: для каждого пикселя — координата источника, затем выборка.
  function pull(spec, sc, o, w, h, ctx) {
    const fn = MAPS[spec.map], P = evStep(spec, sc), A = o.fw / o.fh, src = new Float32Array(w * h * 2);
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const r = fn((o.ox + x + 0.5) / o.fw, (o.oy + y + 0.5) / o.fh, P, A), j = (y * w + x) * 2;
      if (!r) { src[j] = NaN; continue; }
      const X = r[0] * o.fw - 0.5, Y = r[1] * o.fh - 0.5; src[j] = X; src[j + 1] = Y;
      if (X < x0) x0 = X; if (Y < y0) y0 = Y; if (X > x1) x1 = X; if (Y > y1) y1 = Y;
    }
    const out = Buf.make(w, h); if (x1 < x0) return out;
    const pad = 3, rx = Math.max(0, Math.floor(x0) - pad), ry = Math.max(0, Math.floor(y0) - pad);
    const rect = { x: rx, y: ry, w: Math.max(1, Math.min(o.fw, Math.ceil(x1) + pad + 1) - rx), h: Math.max(1, Math.min(o.fh, Math.ceil(y1) + pad + 1) - ry) };
    const reg = ctx.region(rect), b = reg.buf, f = reg.f, q = [0, 0, 0, 0];
    for (let i = 0, j = 0; i < out.d.length; i += 4, j += 2) {
      if (src[j] !== src[j]) continue;
      bil(b, (src[j] + 0.5) * f - 0.5 - reg.x, (src[j + 1] + 0.5) * f - 0.5 - reg.y, q, 0);
      out.d[i] = q[0]; out.d[i + 1] = q[1]; out.d[i + 2] = q[2]; out.d[i + 3] = 255;
    }
    return out;
  }
  // «Слой» low: рецепт на общей уменьшенной копии кадра, затем выборка под участок
  function lowLayer(rec, op, sc, o, w, h, ctx) {
    const key = ctx.lowKey() + '|' + lowKeyOf(op);
    let res = ctx.cache.get(key);
    if (!res) {
      const lb = Buf.copy(ctx.lowBuf()), lo = { unit: Math.max(lb.w, lb.h), ox: 0, oy: 0, fw: lb.w, fh: lb.h };
      const env = mkEnv(lo, op, sc, ctx, { person: () => ctx.personLow(lb.w, lb.h) });
      let B = lb; for (const st of rec.low) B = BASE[st.op].f(B, evStep(st, sc), env);
      res = B; ctx.cache.set(key, res); while (ctx.cache.size > 8) ctx.cache.delete(ctx.cache.keys().next().value);
    }
    const out = Buf.make(w, h), q = [0, 0, 0, 0], kx = res.w / o.fw, ky = res.h / o.fh;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { bil(res, (o.ox + x + 0.5) * kx - 0.5, (o.oy + y + 0.5) * ky - 0.5, q, 0); const i = (y * w + x) * 4; out.d[i] = q[0]; out.d[i + 1] = q[1]; out.d[i + 2] = q[2]; out.d[i + 3] = 255; }
    return out;
  }
  function mkEnv(o, op, sc, ctx, extra) {
    const env = Object.assign({ o, op, sc, bufs: {}, lumKey: ctx.lowKey ? ctx.lowKey() : '' }, extra);
    env.get = (n) => { const b = env.bufs[n]; if (!b) throw new Error('Нет слоя эффекта «' + n + '»'); return b; };
    // яркость общей копии кадра в точке (доли) — чтобы искры стояли в одних и тех же местах на всех тайлах
    env.lumAt = (u, v) => { const lb = ctx.lowBuf(), x = Math.min(lb.w - 1, Math.max(0, Math.floor(u * lb.w))), y = Math.min(lb.h - 1, Math.max(0, Math.floor(v * lb.h))); return lum(lb.d, (y * lb.w + x) * 4) / 255; };
    return env;
  }
  // c — участок (canvas) с запасом по краю или null, если эффект сам берёт пиксели (pull 'cur').
  // o — положение участка в кадре; ctx — доступ к конвейеру (см. render.js effectCtx).
  function apply(c, op, o, ctx) {
    const rec = get(op.fx); if (!rec) return c;
    const sc = scope(rec, op), w = c ? c.width : ctx.w, h = c ? c.height : ctx.h;
    const needInput = !!(c || rec.mix || op.mask && ((op.mask.strokes && op.mask.strokes.length) || (op.mask.polys && op.mask.polys.length)));
    const inp = needInput ? Buf.of(c || ctx.input()) : null;
    const env = mkEnv(o, op, sc, ctx, { person: () => ctx.person() });
    if (rec.low) env.bufs.low = lowLayer(rec, op, sc, o, w, h, ctx);
    let B = null;
    for (const p of rec.pull || []) { const b = pull(p, sc, o, w, h, ctx); if (p.as === 'cur') B = b; else env.bufs[p.as] = b; }
    if (!B) B = Buf.copy(inp);
    for (const st of rec.steps || []) B = BASE[st.op].f(B, evStep(st, sc), env);
    if (rec.mix && sc.s < 1) blendInto(B, inp, 'normal', 1 - sc.s);
    // маска-кисть: «только здесь» / «стереть эффект»
    const mk = ctx.mask && ctx.mask();
    if (mk) { const only = op.mask.mode !== 'erase'; for (let i = 0, j = 0; i < B.d.length; i += 4, j++) { const m = only ? 1 - mk[j] / 255 : mk[j] / 255; if (m) for (let k = 0; k < 3; k++) B.d[i + k] += (inp.d[i + k] - B.d[i + k]) * m; } }
    for (let i = 3; i < B.d.length; i += 4) B.d[i] = inp ? inp.d[i] : 255;
    return Buf.canvas(B);
  }
  // Простой запуск на одной картинке (миниатюры, тесты): кадр = вся картинка
  function runSimple(c, op, opts = {}) {
    const lowC = U.fit(c, LOW), lb = Buf.of(lowC), whole = Buf.of(c), o = { unit: Math.max(c.width, c.height), ox: 0, oy: 0, fw: c.width, fh: c.height };
    const pm = opts.person || null;
    const ctx = { w: c.width, h: c.height, cache: new Map(), lowKey: () => 'simple:' + (opts.key || ''), lowBuf: () => lb, input: () => c,
      region: () => ({ buf: whole, x: 0, y: 0, f: 1 }), person: () => (pm ? pm(c.width, c.height) : null), personLow: (w, h) => (pm ? pm(w, h) : null), mask: null };
    return apply(c, op, o, ctx);
  }
  // размер «слоя» low (для render.js)
  const get = (id) => L.find((e) => e.id === id);
  PX.effects = { list: L, CATS, DUO, TRI, LOW, get, margin, pullsCur, apply, runSimple, BASE, MAPS };
})();
