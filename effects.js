// Художественные эффекты. Работают с участком кадра (тайлом): fn(canvas, сила 0..1, o)
//   o.unit — длинная сторона всего кадра в px текущего масштаба (радиусы считаются от неё),
//   o.ox/o.oy — где участок лежит в кадре, o.fw/o.fh — размер кадра. margin(s, o) — нужный запас по краю.
(function () {
  const U = PX.U;
  const R = (o, r) => Math.max(1, Math.round((r * o.unit) / 1024));
  const def = (c, o) => Object.assign({ unit: Math.max(c.width, c.height), ox: 0, oy: 0, fw: c.width, fh: c.height }, o || {});

  const DUO = [['#1b1464', '#f9d423'], ['#0f2027', '#ff6a88'], ['#42275a', '#ffd8a8'], ['#003d33', '#caff6b']];

  const EFFECTS = [
    { id: 'sketch', name: 'Эскиз', icon: '✏️', margin: (s, o) => R(o, 2 + s * 8) * 2 * 2 + 2, fn(c, s, o) {
      o = def(c, o);
      const w = c.width, h = c.height, ctx = U.ctx(U.clone(c));
      const id = ctx.getImageData(0, 0, w, h), d = id.data;
      const g = new Uint8ClampedArray(w * h), inv = new Uint8ClampedArray(w * h);
      for (let i = 0; i < w * h; i++) { g[i] = U.lum(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]); inv[i] = 255 - g[i]; }
      const b = U.blur(inv, w, h, R(o, 2 + s * 8), 1, 1, 2);
      for (let i = 0; i < w * h; i++) {
        const v = Math.min(255, (g[i] * 255) / (255 - b[i] + 1)), m = 0.15 + 0.1 * (1 - s);
        d[i * 4] = v * (1 - m) + d[i * 4] * m; d[i * 4 + 1] = v * (1 - m) + d[i * 4 + 1] * m; d[i * 4 + 2] = v * (1 - m) + d[i * 4 + 2] * m;
      }
      ctx.putImageData(id, 0, 0); return ctx.canvas;
    } },
    { id: 'cartoon', name: 'Мультик', icon: '🎨', margin: (s, o) => R(o, 2) * 2 + 3, fn(c, s, o) {
      o = def(c, o);
      const w = c.width, h = c.height, ctx = U.ctx(U.clone(c));
      const id = ctx.getImageData(0, 0, w, h);
      const sm = U.blur(id.data, w, h, R(o, 2), 4, 3, 2), d = id.data;
      const L = Math.round(8 - s * 5), g = new Float32Array(w * h);
      for (let i = 0; i < w * h; i++) g[i] = U.lum(sm[i * 4], sm[i * 4 + 1], sm[i * 4 + 2]);
      const thr = (40 - s * 20) * Math.min(1.5, Math.max(0.5, 1024 / o.unit) ** 0.3);
      const st = Math.max(1, Math.round(o.unit / 1024));
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const i = y * w + x, xl = Math.max(0, x - st), xr = Math.min(w - 1, x + st), yu = Math.max(0, y - st), yd = Math.min(h - 1, y + st);
        const e = Math.abs(g[y * w + xr] - g[y * w + xl]) + Math.abs(g[yd * w + x] - g[yu * w + x]) > thr ? 0.25 : 1;
        for (let k = 0; k < 3; k++) d[i * 4 + k] = (Math.round((sm[i * 4 + k] / 255) * L) / L) * 255 * e;
      }
      ctx.putImageData(id, 0, 0); return ctx.canvas;
    } },
    { id: 'pixel', name: 'Пиксели', icon: '🟦', margin: (s, o) => Math.ceil((0.01 + s * 0.05) * o.unit) + 2, fn(c, s, o) {
      o = def(c, o);
      const b = Math.max(2, (0.01 + s * 0.05) * o.unit); // размер блока — доля кадра
      // сетка привязана к началу кадра: блок k занимает [k*b, (k+1)*b)
      const w = c.width, h = c.height, src = U.ctx(c).getImageData(0, 0, w, h).data;
      const out = U.canvas(w, h), ox = out.getContext('2d');
      const kx0 = Math.floor(o.ox / b), kx1 = Math.floor((o.ox + w - 1) / b), ky0 = Math.floor(o.oy / b), ky1 = Math.floor((o.oy + h - 1) / b);
      for (let ky = ky0; ky <= ky1; ky++) for (let kx = kx0; kx <= kx1; kx++) {
        const x0 = Math.max(0, Math.round(kx * b - o.ox)), x1 = Math.min(w, Math.round((kx + 1) * b - o.ox));
        const y0 = Math.max(0, Math.round(ky * b - o.oy)), y1 = Math.min(h, Math.round((ky + 1) * b - o.oy));
        if (x1 <= x0 || y1 <= y0) continue;
        let r = 0, g = 0, bl = 0, a = 0, n = 0;
        const step = Math.max(1, Math.floor(Math.min(x1 - x0, y1 - y0) / 6));
        for (let y = y0; y < y1; y += step) for (let x = x0; x < x1; x += step) { const i = (y * w + x) * 4; r += src[i]; g += src[i + 1]; bl += src[i + 2]; a += src[i + 3]; n++; }
        ox.fillStyle = `rgba(${r / n | 0},${g / n | 0},${bl / n | 0},${a / n / 255})`;
        ox.fillRect(x0, y0, x1 - x0, y1 - y0);
      }
      return out;
    } },
    { id: 'glitch', name: 'Глитч', icon: '📺', margin: (s, o) => Math.ceil(s * 0.09 * o.fw + (0.004 + s * 0.02) * o.fw) + 2, fn(c, s, o) {
      o = def(c, o);
      const w = c.width, h = c.height, rnd = U.rng(7);
      const out = U.clone(c), x = out.getContext('2d');
      const n = Math.round(6 + s * 22);
      for (let i = 0; i < n; i++) {
        const yn = rnd(), hn = 0.01 + rnd() * 0.06, dxn = (rnd() - 0.5) * s * 0.18; // в долях кадра
        const y = yn * o.fh - o.oy, hh = hn * o.fh, dx = dxn * o.fw;
        if (y + hh < 0 || y > h) continue;
        x.drawImage(c, 0, y, w, hh, dx, y, w, hh);
      }
      const ctx = U.ctx(out), id = ctx.getImageData(0, 0, w, h), d = id.data, src = new Uint8ClampedArray(d);
      const sh = Math.max(1, Math.round(o.fw * (0.004 + s * 0.02)));
      for (let yy = 0; yy < h; yy++) for (let xx = 0; xx < w; xx++) {
        const i = (yy * w + xx) * 4;
        d[i] = src[(yy * w + Math.min(w - 1, xx + sh)) * 4];
        d[i + 2] = src[(yy * w + Math.max(0, xx - sh)) * 4 + 2];
      }
      ctx.putImageData(id, 0, 0); return out;
    } },
    { id: 'duo', name: 'Дуотон', icon: '🌗', opt: 'duo', margin: () => 0, fn(c, s, o = {}) {
      const pair = DUO[(o.duo || 0) % DUO.length].map(U.hex2rgb);
      const w = c.width, h = c.height, ctx = U.ctx(U.clone(c)), id = ctx.getImageData(0, 0, w, h), d = id.data;
      for (let i = 0; i < d.length; i += 4) {
        const t = U.lum(d[i], d[i + 1], d[i + 2]) / 255;
        for (let k = 0; k < 3; k++) d[i + k] = d[i + k] * (1 - s) + (pair[0][k] + (pair[1][k] - pair[0][k]) * t) * s;
      }
      ctx.putImageData(id, 0, 0); return ctx.canvas;
    } },
    { id: 'glow', name: 'Свечение', icon: '💫', margin: (s, o) => R(o, 14) * 3 + 2, fn(c, s, o) {
      o = def(c, o);
      const w = c.width, h = c.height, ctx = U.ctx(U.clone(c)), id = ctx.getImageData(0, 0, w, h), d = id.data;
      const bright = new Uint8ClampedArray(d.length);
      for (let i = 0; i < d.length; i += 4) {
        const k = U.smooth(110, 230, U.lum(d[i], d[i + 1], d[i + 2]));
        bright[i] = d[i] * k; bright[i + 1] = d[i + 1] * k; bright[i + 2] = d[i + 2] * k; bright[i + 3] = 255;
      }
      const bl = U.blur(bright, w, h, R(o, 14), 4, 3, 3);
      for (let i = 0; i < d.length; i += 4) for (let k = 0; k < 3; k++) {
        const a = d[i + k] / 255, b = (bl[i + k] / 255) * s * 1.4;
        d[i + k] = (1 - (1 - a) * (1 - Math.min(1, b))) * 255;
      }
      ctx.putImageData(id, 0, 0); return ctx.canvas;
    } },
    { id: 'blur', name: 'Размытие', icon: '🌫', margin: (s, o) => R(o, 1 + s * 14) * 3 + 2, fn(c, s, o) {
      o = def(c, o);
      const w = c.width, h = c.height, ctx = U.ctx(U.clone(c)), id = ctx.getImageData(0, 0, w, h);
      const b = U.blur(id.data, w, h, R(o, 1 + s * 14), 4, 4, 3);
      id.data.set(b); ctx.putImageData(id, 0, 0); return ctx.canvas;
    } },
  ];

  PX.effects = { list: EFFECTS, DUO, get: (id) => EFFECTS.find((e) => e.id === id) };
})();
