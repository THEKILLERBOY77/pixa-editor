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

  const defGeo = () => ({ flipH: false, flipV: false, rot: 0, straighten: 0, crop: { x: 0, y: 0, w: 1, h: 1 } });

  // Возвращает матрицу A (px ориентированного исходника → px кадра G) и размеры.
  function info(geo, sw, sh, opts = {}) {
    geo = geo || defGeo();
    let m = M.I(), W = sw, H = sh;
    if (geo.flipH) m = M.mul([-1, 0, 0, 1, W, 0], m);
    if (geo.flipV) m = M.mul([1, 0, 0, -1, 0, H], m);
    for (let k = 0; k < ((geo.rot % 4) + 4) % 4; k++) { m = M.mul([0, 1, -1, 0, H, 0], m); [W, H] = [H, W]; }
    const pw = W, ph = H;
    const th = (geo.straighten || 0) * Math.PI / 180, at = Math.abs(th);
    const sc = Math.cos(at) + Math.sin(at) * Math.max(pw / ph, ph / pw);
    if (th) m = chain(M.T(pw / 2, ph / 2), M.R(th), M.S(sc), M.T(-pw / 2, -ph / 2), m);
    const Apre = m;
    const c = opts.noCrop ? { x: 0, y: 0, w: 1, h: 1 } : (geo.crop || { x: 0, y: 0, w: 1, h: 1 });
    const gw = Math.max(1, Math.round(c.w * pw)), gh = Math.max(1, Math.round(c.h * ph));
    const A = M.mul(M.T(-Math.round(c.x * pw), -Math.round(c.y * ph)), Apre);
    return { A, Ainv: M.inv(A), Apre, pw, ph, gw, gh, sc, flip: M.det(A) < 0 };
  }

  // Рамка вокруг кадра G. pct — доля меньшей стороны.
  function frame(fr, gw, gh) {
    const t = fr && fr.type && fr.type !== 'none' ? fr.type : 'none';
    const m = Math.min(gw, gh), pad = t === 'none' || t === 'round' ? 0 : Math.round(m * (fr.pct || 0.04));
    if (t === 'polaroid') return { type: t, ox: pad, oy: pad, fw: gw + 2 * pad, fh: gh + 5 * pad, color: '#f7f4ec', radius: 0 };
    if (t === 'round') return { type: t, ox: 0, oy: 0, fw: gw, fh: gh, color: null, radius: m * (0.04 + (fr.pct || 0.04) * 2) };
    if (t === 'none') return { type: t, ox: 0, oy: 0, fw: gw, fh: gh, color: null, radius: 0 };
    return { type: t, ox: pad, oy: pad, fw: gw + 2 * pad, fh: gh + 2 * pad, color: t === 'black' ? '#000000' : t === 'color' ? fr.color || '#ffffff' : '#ffffff', radius: 0 };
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
    return g;
  }
  // Отражение «как на экране»: при нечётном повороте горизонталь экрана = вертикаль исходника.
  function flip(geo, horizontal) {
    const g = JSON.parse(JSON.stringify(geo));
    const odd = g.rot % 2 === 1;
    if (horizontal !== odd) g.flipH = !g.flipH; else g.flipV = !g.flipV;
    g.straighten = -g.straighten;
    g.crop = horizontal ? cropFlipH(g.crop) : cropFlipV(g.crop);
    return g;
  }
  // Прямоугольники
  const R = {
    clamp: (r, W, H) => { const x0 = Math.max(0, r.x), y0 = Math.max(0, r.y), x1 = Math.min(W, r.x + r.w), y1 = Math.min(H, r.y + r.h); return { x: x0, y: y0, w: Math.max(0, x1 - x0), h: Math.max(0, y1 - y0) }; },
    expand: (r, m) => ({ x: r.x - m, y: r.y - m, w: r.w + 2 * m, h: r.h + 2 * m }),
    key: (r) => `${r.x},${r.y},${r.w},${r.h}`,
  };
  root.PXGeom = { M, chain, defGeo, info, frame, rotate, flip, R };
})(typeof self !== 'undefined' ? self : globalThis);
