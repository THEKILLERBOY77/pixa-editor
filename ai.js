// AI-инструменты на устройстве: сегментация людей, замена фона, ластик, апскейл, автоулучшение
(function () {
  const U = PX.U;

  // Маска «человек» (альфа-канал) в разрешении входного холста — для Pixa это прокси исходника
  async function personMask(canvas) {
    const best = await PX.vision.ask('person', canvas, 768);
    const mc = U.canvas(best.w, best.h), mx = mc.getContext('2d');
    const id = mx.createImageData(best.w, best.h);
    for (let i = 0; i < best.a.length; i++) { id.data[i * 4 + 3] = U.smooth(0.3, 0.7, best.a[i]) * 255; }
    mx.putImageData(id, 0, 0);
    return guidedEdge(mc, canvas); // край — по фото
  }
  // Край маски по самому фото: «быстрый» направленный фильтр (He и др.) по яркости. Коэффициенты считаются
  // на ~640 px и растягиваются до полного размера, поэтому край ложится по краям на фото, а не по грубой
  // сетке сегментатора (без кайм фона вокруг человека). Где на фото края нет — маска остаётся мягкой, как была.
  function guidedEdge(mc, img) {
    const W = img.width, H = img.height, s = Math.max(1, Math.max(W, H) / 640), w = Math.max(1, Math.round(W / s)), h = Math.max(1, Math.round(H / s)), N = w * h;
    const small = (c) => { const t = U.canvas(w, h), x = U.ctx(t); x.imageSmoothingQuality = 'high'; x.drawImage(c, 0, 0, w, h); const d = x.getImageData(0, 0, w, h).data; t.width = t.height = 0; return d; };
    const sd = small(img), md = small(mc), I = new Float32Array(N), p = new Float32Array(N), II = new Float32Array(N), Ip = new Float32Array(N);
    for (let i = 0; i < N; i++) { const v = (sd[i * 4] * 0.299 + sd[i * 4 + 1] * 0.587 + sd[i * 4 + 2] * 0.114) / 255; I[i] = v; p[i] = md[i * 4 + 3] / 255; II[i] = v * v; Ip[i] = v * p[i]; }
    const box = (a) => U.boxBlur(a, w, h, 4, 1, 1), mI = box(I), mp = box(p), mII = box(II), mIp = box(Ip), A = new Float32Array(N), B = new Float32Array(N);
    for (let i = 0; i < N; i++) { const a = (mIp[i] - mI[i] * mp[i]) / (mII[i] - mI[i] * mI[i] + 0.001); A[i] = a; B[i] = mp[i] - a * mI[i]; }
    const mA = box(A), mB = box(B), fd = U.ctx(img).getImageData(0, 0, W, H).data, out = U.canvas(W, H), ox = out.getContext('2d'), od = ox.createImageData(W, H), o = od.data;
    for (let y = 0; y < H; y++) {
      const gy = Math.min(h - 1.001, Math.max(0, (y + 0.5) / s - 0.5)), y0 = gy | 0, fy = gy - y0;
      for (let x = 0; x < W; x++) {
        const gx = Math.min(w - 1.001, Math.max(0, (x + 0.5) / s - 0.5)), x0 = gx | 0, fx = gx - x0, i = y0 * w + x0, j = (y * W + x) * 4;
        const a = (mA[i] * (1 - fx) + mA[i + 1] * fx) * (1 - fy) + (mA[i + w] * (1 - fx) + mA[i + w + 1] * fx) * fy;
        const b = (mB[i] * (1 - fx) + mB[i + 1] * fx) * (1 - fy) + (mB[i + w] * (1 - fx) + mB[i + w + 1] * fx) * fy;
        o[j + 3] = U.smooth(0.25, 0.75, a * (fd[j] * 0.299 + fd[j + 1] * 0.587 + fd[j + 2] * 0.114) / 255 + b) * 255;
      }
    }
    ox.putImageData(od, 0, 0); return out;
  }
  // Альфа-канал холста маски → массив 0..255
  function maskArray(c) { const d = U.ctx(c).getImageData(0, 0, c.width, c.height).data, m = new Uint8ClampedArray(c.width * c.height); for (let i = 0; i < m.length; i++) m[i] = d[i * 4 + 3]; return m; }
  const bgBlurRadius = (unit) => Math.max(4, Math.round(unit / 70));

  // mode: 'transparent' | 'color' | 'blur' ; fill: строка цвета или [c1,c2] для градиента.
  // o: {unit — длинная сторона кадра (px), ox, oy, fw, fh — положение участка в кадре} — для тайлов.
  function applyBackground(canvas, mask, mode, fill, o) {
    const w = canvas.width, h = canvas.height;
    o = Object.assign({ unit: Math.max(w, h), ox: 0, oy: 0, fw: w, fh: h }, o || {});
    const ctx = U.ctx(U.clone(canvas));
    const id = ctx.getImageData(0, 0, w, h), d = id.data;
    if (mode === 'blur') {
      const bl = U.blur(d, w, h, o.r || bgBlurRadius(o.unit), 4, 3, 3);
      for (let i = 0; i < mask.length; i++) {
        const a = mask[i] / 255, o = i * 4;
        d[o] = d[o] * a + bl[o] * (1 - a); d[o + 1] = d[o + 1] * a + bl[o + 1] * (1 - a); d[o + 2] = d[o + 2] * a + bl[o + 2] * (1 - a);
      }
      ctx.putImageData(id, 0, 0);
      return { canvas: ctx.canvas, alpha: false };
    }
    for (let i = 0; i < mask.length; i++) d[i * 4 + 3] = (d[i * 4 + 3] * mask[i]) / 255;
    ctx.putImageData(id, 0, 0);
    if (mode === 'transparent') return { canvas: ctx.canvas, alpha: true };
    const out = U.canvas(w, h), ox = out.getContext('2d');
    if (Array.isArray(fill)) { const g = ox.createLinearGradient(-o.ox, -o.oy, o.fw * 0.4 - o.ox, o.fh - o.oy); g.addColorStop(0, fill[0]); g.addColorStop(1, fill[1]); ox.fillStyle = g; }
    else ox.fillStyle = fill;
    ox.fillRect(0, 0, w, h);
    ox.drawImage(ctx.canvas, 0, 0);
    return { canvas: out, alpha: false };
  }

  // Ластик: заливка области по маске (диффузия от краёв + шум текстуры)
  function inpaint(canvas, maskCanvas) {
    const W = canvas.width, H = canvas.height;
    const md = maskCanvas.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, W, H).data;
    let x0 = W, y0 = H, x1 = 0, y1 = 0;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (md[(y * W + x) * 4 + 3] > 20) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    if (x1 < x0) return canvas;
    const pad = Math.max(24, Math.round(Math.max(x1 - x0, y1 - y0) * 0.3));
    const rx = Math.max(0, x0 - pad), ry = Math.max(0, y0 - pad), rw = Math.min(W, x1 + pad) - rx, rh = Math.min(H, y1 + pad) - ry;
    const f = Math.min(1, 300 / Math.max(rw, rh));
    const lw = Math.max(4, Math.round(rw * f)), lh = Math.max(4, Math.round(rh * f));

    const lc = U.canvas(lw, lh), lx = lc.getContext('2d', { willReadFrequently: true });
    lx.imageSmoothingQuality = 'high';
    lx.drawImage(canvas, rx, ry, rw, rh, 0, 0, lw, lh);
    const lmc = U.canvas(lw, lh), lmx = lmc.getContext('2d', { willReadFrequently: true });
    lmx.drawImage(maskCanvas, rx, ry, rw, rh, 0, 0, lw, lh);
    const img = lx.getImageData(0, 0, lw, lh).data, mm = lmx.getImageData(0, 0, lw, lh).data;
    const N = lw * lh;
    let unk = new Uint8Array(N);
    for (let i = 0; i < N; i++) unk[i] = mm[i * 4 + 3] > 30 ? 1 : 0;
    // расширяем маску на 2 пикселя
    for (let it = 0; it < 2; it++) {
      const nu = unk.slice();
      for (let y = 1; y < lh - 1; y++) for (let x = 1; x < lw - 1; x++) { const i = y * lw + x; if (unk[i - 1] || unk[i + 1] || unk[i - lw] || unk[i + lw]) nu[i] = 1; }
      unk = nu;
    }
    const col = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) { col[i * 3] = img[i * 4]; col[i * 3 + 1] = img[i * 4 + 1]; col[i * 3 + 2] = img[i * 4 + 2]; }
    const known = new Uint8Array(N);
    for (let i = 0; i < N; i++) known[i] = unk[i] ? 0 : 1;
    // «луковая» заливка
    for (let guard = 0; guard < lw + lh; guard++) {
      const upd = [];
      for (let y = 0; y < lh; y++) for (let x = 0; x < lw; x++) {
        const i = y * lw + x; if (known[i]) continue;
        let r = 0, g = 0, b = 0, n = 0;
        const nb = [x > 0 ? i - 1 : -1, x < lw - 1 ? i + 1 : -1, y > 0 ? i - lw : -1, y < lh - 1 ? i + lw : -1];
        for (const j of nb) if (j >= 0 && known[j]) { r += col[j * 3]; g += col[j * 3 + 1]; b += col[j * 3 + 2]; n++; }
        if (n) upd.push([i, r / n, g / n, b / n]);
      }
      if (!upd.length) break;
      for (const [i, r, g, b] of upd) { col[i * 3] = r; col[i * 3 + 1] = g; col[i * 3 + 2] = b; known[i] = 1; }
    }
    // сглаживание внутри маски
    for (let it = 0; it < 40; it++) {
      for (let y = 1; y < lh - 1; y++) for (let x = 1; x < lw - 1; x++) {
        const i = y * lw + x; if (!unk[i]) continue;
        for (let k = 0; k < 3; k++) col[i * 3 + k] = (col[(i - 1) * 3 + k] + col[(i + 1) * 3 + k] + col[(i - lw) * 3 + k] + col[(i + lw) * 3 + k]) / 4;
      }
    }
    const fill = U.canvas(lw, lh), fx = fill.getContext('2d'), fid = fx.createImageData(lw, lh);
    for (let i = 0; i < N; i++) { fid.data[i * 4] = col[i * 3]; fid.data[i * 4 + 1] = col[i * 3 + 1]; fid.data[i * 4 + 2] = col[i * 3 + 2]; fid.data[i * 4 + 3] = 255; }
    fx.putImageData(fid, 0, 0);
    // маска полного разрешения региона (чуть шире + мягкий край)
    const regC = U.canvas(rw, rh), rcx = regC.getContext('2d', { willReadFrequently: true });
    rcx.imageSmoothingQuality = 'high';
    rcx.drawImage(fill, 0, 0, rw, rh);
    const fd = rcx.getImageData(0, 0, rw, rh).data;
    const mk = U.canvas(rw, rh), mkx = mk.getContext('2d', { willReadFrequently: true });
    const mkid = mkx.createImageData(rw, rh);
    const lmu = U.canvas(lw, lh), lmux = lmu.getContext('2d'), lmid = lmux.createImageData(lw, lh);
    for (let i = 0; i < N; i++) lmid.data[i * 4 + 3] = unk[i] ? 255 : 0;
    lmux.putImageData(lmid, 0, 0);
    mkx.imageSmoothingQuality = 'high'; mkx.drawImage(lmu, 0, 0, rw, rh);
    const mkd = mkx.getImageData(0, 0, rw, rh).data;
    let ma = new Uint8ClampedArray(rw * rh);
    for (let i = 0; i < ma.length; i++) ma[i] = mkd[i * 4 + 3] > 100 ? 255 : 0;
    ma = U.boxBlur(ma, rw, rh, Math.max(2, Math.round(2 / f)), 1, 1);

    const out = U.clone(canvas), ctx = U.ctx(out);
    const od = ctx.getImageData(rx, ry, rw, rh), d = od.data;
    // шум по текстуре окружения
    let s2 = 0, sn = 0;
    for (let y = 2; y < rh - 2; y += 3) for (let x = 2; x < rw - 2; x += 3) {
      const i = y * rw + x; if (ma[i]) continue;
      const o = i * 4, l = U.lum(d[o], d[o + 1], d[o + 2]);
      const nl = (U.lum(d[o - 4], d[o - 3], d[o - 2]) + U.lum(d[o + 4], d[o + 5], d[o + 6]) + U.lum(d[o - rw * 4], d[o - rw * 4 + 1], d[o - rw * 4 + 2]) + U.lum(d[o + rw * 4], d[o + rw * 4 + 1], d[o + rw * 4 + 2])) / 4;
      s2 += (l - nl) * (l - nl); sn++;
    }
    const sigma = Math.min(14, Math.sqrt(s2 / Math.max(1, sn)));
    const rnd = U.rng(11);
    for (let i = 0; i < ma.length; i++) {
      const a = ma[i] / 255; if (!a) continue;
      const o = i * 4, nz = (rnd() + rnd() + rnd() - 1.5) * sigma * 1.6;
      d[o] += (fd[o] + nz - d[o]) * a; d[o + 1] += (fd[o + 1] + nz - d[o + 1]) * a; d[o + 2] += (fd[o + 2] + nz - d[o + 2]) * a;
    }
    ctx.putImageData(od, rx, ry);
    return out;
  }

  // Авто-улучшение: подбирает параметры настроек по гистограмме.
  // Экспозиция ведёт среднюю яркость к ≈ 0,46: тёмное поднимается сильнее (до +1,6 EV), светлое опускается мягче.
  // Контраст считается по диапазону уже после экспозиции (в шейдере он тянет от 0,5 и иначе гасил бы осветление
  // тёмного кадра), света при осветлении придерживаются.
  function autoEnhance(canvas) {
    const s = U.fit(canvas, 256), d = U.ctx(s).getImageData(0, 0, s.width, s.height).data;
    const hist = new Float32Array(256); let n = 0, sum = 0;
    for (let i = 0; i < d.length; i += 4) { if (d[i + 3] < 10) continue; const l = Math.round(U.lum(d[i], d[i + 1], d[i + 2])); hist[l]++; n++; sum += l; }
    const pct = (p) => { let a = 0; for (let i = 0; i < 256; i++) { a += hist[i]; if (a >= n * p) return i / 255; } return 1; };
    const mean = sum / Math.max(1, n) / 255, p2 = pct(0.02), p98 = pct(0.98), p15 = pct(0.15), med = pct(0.5);
    const m = Math.max(0.03, (mean + med) / 2), ev0 = Math.log2(0.46 / m);
    const ev = U.clamp(ev0 * (ev0 > 0 ? 0.8 : 0.6), -1, 1.6), g = Math.pow(2, ev);
    const hi = p98 * g, range = Math.min(1, hi) - p2 * g;
    return {
      exposure: ev / 1.5,
      contrast: U.clamp((0.85 - range) * 0.6, 0, 0.3),
      shadows: U.clamp((0.18 - p15 * g) * 2, 0, 0.35),
      highlights: hi > 0.97 ? -U.clamp((hi - 0.9) * 0.8, 0.1, 0.4) : 0,
      saturation: 0.1, vibrance: 0.15, sharpen: 0.25,
    };
  }

  PX.ai = { personMask, maskArray, bgBlurRadius, applyBackground, inpaint, autoEnhance };
})();
