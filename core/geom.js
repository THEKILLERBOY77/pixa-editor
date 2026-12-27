// Геометрия Pixa: аффинные матрицы (формат canvas [a,b,c,d,e,f]) и цепочка
// исходник → отражение → поворот 90° → выпрямление → обрезка (кадр G) → рамка (итоговый кадр F).
(function (root) {
  'use strict';
  const M = {
    I: () => [1, 0, 0, 1, 0, 0],
    // mul(A,B): сначала B, потом A
    mul: (A, B) => [
      A[0] * B[0] + A[2] * B[1], A[1] * B[0] + A[3] * B[1],
      A[0] * B[2] + A[2] * B[3], A[1] * B[2] + A[3] * B[3],
      A[0] * B[4] + A[2] * B[5] + A[4], A[1] * B[4] + A[3] * B[5] + A[5],
    ],
    inv: (m) => { const d = m[0] * m[3] - m[1] * m[2]; return [m[3] / d, -m[1] / d, -m[2] / d, m[0] / d, (m[2] * m[5] - m[3] * m[4]) / d, (m[1] * m[4] - m[0] * m[5]) / d]; },
    apply: (m, x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]],
    T: (x, y) => [1, 0, 0, 1, x, y],
    S: (sx, sy = sx) => [sx, 0, 0, sy, 0, 0],
    R: (a) => [Math.cos(a), Math.sin(a), -Math.sin(a), Math.cos(a), 0, 0],
    det: (m) => m[0] * m[3] - m[1] * m[2],
    scale: (m) => Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2])),
    angle: (m) => Math.atan2(m[1], m[0]),
  };
  const chain = (...ms) => ms.reduce((acc, m) => M.mul(acc, m), M.I());
  M.chain = chain;

  // ===== Проективные матрицы 3×3 (по строкам): [a b c; d e f; g h i] =====
  const P3 = {
    I: () => [1, 0, 0, 0, 1, 0, 0, 0, 1],
    fromA: (m) => [m[0], m[2], m[4], m[1], m[3], m[5], 0, 0, 1],
    mul: (A, B) => { const r = new Array(9); for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) r[i * 3 + j] = A[i * 3] * B[j] + A[i * 3 + 1] * B[3 + j] + A[i * 3 + 2] * B[6 + j]; return r; },
    inv: (m) => {
      const [a, b, c, d, e, f, g, h, i] = m, A = e * i - f * h, B = -(d * i - f * g), C = d * h - e * g, det = a * A + b * B + c * C;
      return [A / det, -(b * i - c * h) / det, (b * f - c * e) / det, B / det, (a * i - c * g) / det, -(a * f - c * d) / det, C / det, -(a * h - b * g) / det, (a * e - b * d) / det];
    },
    apply: (H, x, y) => { const w = H[6] * x + H[7] * y + H[8]; return [(H[0] * x + H[1] * y + H[2]) / w, (H[3] * x + H[4] * y + H[5]) / w]; },
    isAffine: (H) => Math.abs(H[6]) < 1e-12 && Math.abs(H[7]) < 1e-12,
    toA: (H) => [H[0] / H[8], H[3] / H[8], H[1] / H[8], H[4] / H[8], H[2] / H[8], H[5] / H[8]],
    // Локальная аффинная аппроксимация в точке (x,y) — матрица canvas
    jac: (H, x, y) => {
      const u = H[0] * x + H[1] * y + H[2], v = H[3] * x + H[4] * y + H[5], w = H[6] * x + H[7] * y + H[8], w2 = w * w;
      const xx = (H[0] * w - u * H[6]) / w2, xy = (H[1] * w - u * H[7]) / w2, yx = (H[3] * w - v * H[6]) / w2, yy = (H[4] * w - v * H[7]) / w2;
      const X = u / w, Y = v / w;
      return [xx, yx, xy, yy, X - xx * x - xy * y, Y - yx * x - yy * y];
    },
    // Во сколько раз увеличено место у точки (x,y) — вдоль самого растянутого направления
    stretch: (H, x, y) => { const m = P3.jac(H, x, y), e = m[0] ** 2 + m[1] ** 2 + m[2] ** 2 + m[3] ** 2, d = m[0] * m[3] - m[1] * m[2]; return Math.sqrt((e + Math.sqrt(Math.max(0, e * e - 4 * d * d))) / 2); },
    // Единичный квадрат (0,0),(1,0),(1,1),(0,1) → четырёхугольник q (метод Хекберта)
    sq2quad: (q) => {
      const [x0, y0, x1, y1, x2, y2, x3, y3] = q;
      const dx1 = x1 - x2, dx2 = x3 - x2, dx3 = x0 - x1 + x2 - x3, dy1 = y1 - y2, dy2 = y3 - y2, dy3 = y0 - y1 + y2 - y3;
      if (Math.abs(dx3) < 1e-12 && Math.abs(dy3) < 1e-12) return [x1 - x0, x2 - x1, x0, y1 - y0, y2 - y1, y0, 0, 0, 1];
      const den = dx1 * dy2 - dx2 * dy1, g = (dx3 * dy2 - dx2 * dy3) / den, h = (dx1 * dy3 - dx3 * dy1) / den;
      return [x1 - x0 + g * x1, x3 - x0 + h * x3, x0, y1 - y0 + g * y1, y3 - y0 + h * y3, y0, g, h, 1];
    },
  };

  const defGeo = () => ({ flipH: false, flipV: false, rot: 0, straighten: 0, persV: 0, persH: 0, crop: { x: 0, y: 0, w: 1, h: 1 } });

  // Перспектива в пространстве P (после поворота): одна сторона «раздвигается» наружу,
  // поэтому пустых углов не бывает. pv>0 — шире верх, pv<0 — шире низ; ph>0 — выше правый край.
  function keystone(pv, ph, W, H) {
    const av = Math.abs(pv) * 0.35 * W, ah = Math.abs(ph) * 0.35 * H;
    const q = [0, 0, W, 0, W, H, 0, H]; // TL TR BR BL
    if (pv > 0) { q[0] -= av; q[2] += av; } else if (pv < 0) { q[6] -= av; q[4] += av; }
    if (ph > 0) { q[3] -= ah; q[5] += ah; } else if (ph < 0) { q[1] -= ah; q[7] += ah; }
    return P3.mul(P3.sq2quad(q), P3.fromA(M.S(1 / W, 1 / H)));
  }

  // Возвращает F (3×3: px ориентированного исходника → px кадра G), аффинную A (если перспективы нет —
  // совпадает с F; иначе — без перспективы, для оценок масштаба и зеркальности) и размеры.
  function info(geo, sw, sh, opts = {}) {
    geo = geo || defGeo();
    let m = M.I(), W = sw, H = sh;
    if (geo.flipH) m = M.mul([-1, 0, 0, 1, W, 0], m);
    if (geo.flipV) m = M.mul([1, 0, 0, -1, 0, H], m);
    for (let k = 0; k < ((geo.rot % 4) + 4) % 4; k++) { m = M.mul([0, 1, -1, 0, H, 0], m); [W, H] = [H, W]; }
    const pw = W, ph = H, Rm = m;
    const th = (geo.straighten || 0) * Math.PI / 180, at = Math.abs(th);
    const sc = Math.cos(at) + Math.sin(at) * Math.max(pw / ph, ph / pw);
    const St = th ? chain(M.T(pw / 2, ph / 2), M.R(th), M.S(sc), M.T(-pw / 2, -ph / 2)) : M.I();
    const c = opts.noCrop ? { x: 0, y: 0, w: 1, h: 1 } : (geo.crop || { x: 0, y: 0, w: 1, h: 1 });
    const gw = Math.max(1, Math.round(c.w * pw)), gh = Math.max(1, Math.round(c.h * ph));
    const Ct = M.T(-Math.round(c.x * pw), -Math.round(c.y * ph));
    const persp = !!(geo.persV || geo.persH);
    const A = chain(Ct, St, Rm), Apre = chain(St, Rm);
    const F = persp ? P3.mul(P3.fromA(chain(Ct, St)), P3.mul(keystone(geo.persV || 0, geo.persH || 0, pw, ph), P3.fromA(Rm))) : P3.fromA(A);
    return { A, Ainv: M.inv(A), F, Finv: P3.inv(F), persp, Apre, pw, ph, gw, gh, sc, flip: M.det(A) < 0 };
  }

  // Рамка/холст вокруг кадра G. pct — доля меньшей стороны. radius — скругление фото (доля).
  // fill: 'color' | 'grad' | 'blur' — чем заливаются поля.
  function frame(fr, gw, gh) {
    fr = fr || {};
    const t = fr.type && fr.type !== 'none' ? fr.type : 'none';
    const m = Math.min(gw, gh), pct = fr.pct == null ? 0.04 : fr.pct, pad = t === 'none' || t === 'round' ? 0 : Math.round(m * pct);
    const base = { type: t, fill: fr.fill || 'color', color2: fr.color2 || '#ffffff', angle: fr.angle || 0, radius: (fr.radius || 0) * m * 0.25 };
    if (t === 'polaroid') return Object.assign(base, { ox: pad, oy: pad, fw: gw + 2 * pad, fh: gh + 5 * pad, color: fr.fill && fr.fill !== 'color' ? fr.color || '#f7f4ec' : '#f7f4ec' });
    if (t === 'round') return Object.assign(base, { ox: 0, oy: 0, fw: gw, fh: gh, color: null, fill: 'color', radius: m * (0.04 + pct * 2) });
    if (t === 'none') return Object.assign(base, { ox: 0, oy: 0, fw: gw, fh: gh, color: null, fill: 'color' });
    if (t === 'canvas') {
      // расширить кадр до пропорции без обрезки
      let fw = gw, fh = gh; const r = fr.ratio > 0 ? fr.ratio : gw / gh;
      if (r > gw / gh) fw = Math.round(gh * r); else fh = Math.round(gw / r);
      fw += 2 * pad; fh += 2 * pad;
      return Object.assign(base, { ox: Math.round((fw - gw) / 2), oy: Math.round((fh - gh) / 2), fw, fh, color: fr.color || '#ffffff' });
    }
    return Object.assign(base, { ox: pad, oy: pad, fw: gw + 2 * pad, fh: gh + 2 * pad, color: t === 'black' ? '#000000' : t === 'color' ? fr.color || '#ffffff' : '#ffffff' });
  }

  // Пересчёт обрезки при «экранных» поворотах/отражениях, чтобы кадр не уезжал.
  const cropRotCW = (c) => ({ x: 1 - c.y - c.h, y: c.x, w: c.h, h: c.w });
  const cropRotCCW = (c) => ({ x: c.y, y: 1 - c.x - c.w, w: c.h, h: c.w });
  const cropFlipH = (c) => ({ ...c, x: 1 - c.x - c.w });
  const cropFlipV = (c) => ({ ...c, y: 1 - c.y - c.h });

  function rotate(geo, cw) {
    const g = JSON.parse(JSON.stringify(geo));
    g.rot = (((g.rot + (cw ? 1 : -1)) % 4) + 4) % 4;
    g.crop = cw ? cropRotCW(g.crop) : cropRotCCW(g.crop);
    // перспектива поворачивается вместе с кадром: верх → правый край (по часовой) и т. д.
    const pv = g.persV || 0, ph = g.persH || 0;
    if (cw) { g.persH = pv; g.persV = -ph; } else { g.persH = -pv; g.persV = ph; }
    return g;
  }
  // Отражение «как на экране»: при нечётном повороте горизонталь экрана = вертикаль исходника.
  function flip(geo, horizontal) {
    const g = JSON.parse(JSON.stringify(geo));
    const odd = g.rot % 2 === 1;
    if (horizontal !== odd) g.flipH = !g.flipH; else g.flipV = !g.flipV;
    g.straighten = -g.straighten;
    g.crop = horizontal ? cropFlipH(g.crop) : cropFlipV(g.crop);
    if (horizontal) g.persH = -(g.persH || 0); else g.persV = -(g.persV || 0);
    return g;
  }
  // Прямоугольники
  const R = {
    clamp: (r, W, H) => { const x0 = Math.max(0, r.x), y0 = Math.max(0, r.y), x1 = Math.min(W, r.x + r.w), y1 = Math.min(H, r.y + r.h); return { x: x0, y: y0, w: Math.max(0, x1 - x0), h: Math.max(0, y1 - y0) }; },
    expand: (r, m, my = m) => ({ x: r.x - m, y: r.y - my, w: r.w + 2 * m, h: r.h + 2 * my }), // запас m по x и my по y
    key: (r) => `${r.x},${r.y},${r.w},${r.h}`,
  };
  root.PXGeom = { M, P3, chain, defGeo, info, frame, rotate, flip, R, keystone };
})(typeof self !== 'undefined' ? self : globalThis);
