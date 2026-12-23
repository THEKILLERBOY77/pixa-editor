// Удаление, штамп, заплатка и пластика — растровые операции конвейера (дополняют core/render.js).
//
// Удаление {type:'erase', strokes:[{pts,w,neg?}], wand:[{u,v,tol}], person?}
//   Маска собирается на общей уменьшенной копии кадра (кисть, волшебная палочка, человек), заливка
//   PatchMatch считается в воркере на участке ≤ 768 px и даёт поле смещений «откуда взять пиксель».
//   Поле не зависит от масштаба: превью и экспорт 48 Мп копируют резкие пиксели самого кадра.
//   Решение асинхронное: пока его нет, превью показывает кадр без удаления, экспорт ждёт (prepare).
// Штамп / заплатка {type:'clone', mode:'stamp'|'patch', strokes|poly, d:[du,dv], soft}
//   d — смещение до источника в долях исходника. Заплатка ещё и «лечится»: разница цвета по краю
//   плавно разносится внутрь (мембрана), поэтому кусок вписывается по тону.
// Пластика {type:'liquify', strokes:[{tool, pts, r, k}]}
//   Сетка смещений в координатах кадра (512 узлов по длинной стороне) — одна для любого масштаба.
(function (root) {
  'use strict';
  const { Pipeline, OPS, release } = root.PXRender, G = root.PXGeom, M = G.M, P3 = G.P3, U = PX.U;
  const WORK = 768; // наибольший участок (px), на котором считается заливка: крупнее — точнее повторяет мелкий узор

  function bil(b, x, y, out) {
    const W = b.w - 1, H = b.h - 1;
    x = x < 0 ? 0 : x > W ? W : x; y = y < 0 ? 0 : y > H ? H : y;
    const x0 = x | 0, y0 = y | 0, x1 = x0 < W ? x0 + 1 : W, y1 = y0 < H ? y0 + 1 : H, fx = x - x0, fy = y - y0, d = b.d;
    const a = (y0 * b.w + x0) * 4, bb = (y0 * b.w + x1) * 4, c = (y1 * b.w + x0) * 4, e = (y1 * b.w + x1) * 4;
    for (let k = 0; k < 3; k++) out[k] = (d[a + k] * (1 - fx) + d[bb + k] * fx) * (1 - fy) + (d[c + k] * (1 - fx) + d[e + k] * fx) * fy;
  }
  const bufOf = (c) => ({ w: c.width, h: c.height, d: U.ctx(c).getImageData(0, 0, c.width, c.height).data });
  const alphaOf = (c) => PX.ai.maskArray(c);
  // точка исходника (доли) → px полного кадра G
  const toFrame = (S, u, v) => P3.apply(S.info.F, u * S.src.w, v * S.src.h);
  const srcLong = (S) => Math.max(S.src.w, S.src.h);
  // ключ решения: всё, от чего оно зависит, но не масштаб
  const keyOf = (S, k) => `${S.src.id}|${JSON.stringify(S.doc.geo)}|${S.noCrop ? 1 : 0}|${JSON.stringify(S.ops.slice(0, k))}`;
  // оставить в кэше не больше max записей, отобранных sel (удаляются самые старые)
  function cacheTrim(map, sel, max) { let n = 0; for (const k of map.keys()) if (sel(k)) n++; for (const k of [...map.keys()]) { if (n <= max) break; if (sel(k)) { map.delete(k); n--; } } }

  // Штрихи кисти в участок rect масштаба S. Мягкий край — три слоя разной ширины.
  function strokes(ctx, rect, S, list, soft) {
    const Fr = Pipeline.prototype.Fr(rect, S), kk = M.scale(M.mul(M.S(S.sx, S.sy), S.info.A)), long = srcLong(S);
    ctx.lineCap = ctx.lineJoin = 'round';
    const layers = soft ? [[1, 0.34], [1 - 0.45 * soft, 0.34], [1 - 0.9 * soft, 0.34]] : [[1, 1]];
    for (const st of list) {
      const pts = st.pts.map(([u, v]) => P3.apply(Fr, u * S.src.w, v * S.src.h)), w = st.w * long * kk;
      ctx.globalCompositeOperation = st.neg ? 'destination-out' : soft ? 'lighter' : 'source-over';
      for (const [f, a] of layers) {
        ctx.strokeStyle = ctx.fillStyle = `rgba(255,255,255,${st.neg ? 1 : a})`; ctx.lineWidth = Math.max(0.5, w * f);
        ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]);
        if (pts.length === 1) { ctx.arc(pts[0][0], pts[0][1], ctx.lineWidth / 2, 0, 7); ctx.fill(); } else { for (const p of pts) ctx.lineTo(p[0], p[1]); ctx.stroke(); }
      }
    }
    ctx.globalCompositeOperation = 'source-over';
  }
  function poly(ctx, rect, S, pts) {
    const Fr = Pipeline.prototype.Fr(rect, S); ctx.fillStyle = '#fff'; ctx.beginPath();
    pts.forEach(([u, v], i) => { const [x, y] = P3.apply(Fr, u * S.src.w, v * S.src.h); if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); });
    ctx.closePath(); ctx.fill();
  }
  // Волшебная палочка: заливка по цвету и связности от точки (x, y) буфера b
  function flood(b, x, y, tol, m) {
    x = Math.round(x); y = Math.round(y); if (x < 0 || y < 0 || x >= b.w || y >= b.h) return;
    const d = b.d, s = (y * b.w + x) * 4, r0 = d[s], g0 = d[s + 1], b0 = d[s + 2], t2 = (tol * 255 * 1.2) ** 2, seen = new Uint8Array(b.w * b.h), st = [y * b.w + x];
    seen[st[0]] = 1;
    while (st.length) {
      const i = st.pop(), px = i % b.w, py = (i / b.w) | 0; m[i] = 255;
      const nb = [px > 0 ? i - 1 : -1, px < b.w - 1 ? i + 1 : -1, py > 0 ? i - b.w : -1, py < b.h - 1 ? i + b.w : -1];
      for (const j of nb) { if (j < 0 || seen[j]) continue; seen[j] = 1; const q = j * 4, dr = d[q] - r0, dg = d[q + 1] - g0, db = d[q + 2] - b0; if (dr * dr + dg * dg + db * db <= t2) st.push(j); }
    }
  }
  // Прямые сквозь дыру (провод, шов плитки, кромка, горизонт). PatchMatch на рабочем участке тонкую линию часто
  // обрывает: там она шириной 1–2 px. Ищем прямые с опорой по обе стороны дыры (Хаф по краям в кольце вокруг неё)
  // и вдоль каждой переписываем сдвиги: клетки полосы ±2.5 px берут пиксели с той же прямой снаружи дыры —
  // на экспорте это точная копия линии в полном разрешении.
  function findLines(rgba, hole, w, h) {
    const N = w * h, RING = 10, g = new Float32Array(N);
    for (let i = 0; i < N; i++) g[i] = rgba[i * 4] * 0.299 + rgba[i * 4 + 1] * 0.587 + rgba[i * 4 + 2] * 0.114;
    const far = hole.slice(), near = hole.slice(); dilate(far, w, h, RING + 4); dilate(near, w, h, 2);
    const NT = 180, D = Math.ceil(Math.hypot(w, h)), R2 = 2 * D + 1, acc = new Uint16Array(NT * R2), cs = new Float32Array(NT), sn = new Float32Array(NT);
    for (let t = 0; t < NT; t++) { cs[t] = Math.cos(t * Math.PI / NT); sn[t] = Math.sin(t * Math.PI / NT); }
    const GX = new Float32Array(N), GY = new Float32Array(N);
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      const i = y * w + x, gx = g[i - w + 1] + 2 * g[i + 1] + g[i + w + 1] - g[i - w - 1] - 2 * g[i - 1] - g[i + w - 1], gy = g[i + w - 1] + 2 * g[i + w] + g[i + w + 1] - g[i - w - 1] - 2 * g[i - w] - g[i - w + 1];
      if (gx * gx + gy * gy < 6400) continue;
      GX[i] = gx; GY[i] = gy; if (!far[i] || near[i]) continue; // голосуют края в кольце вокруг дыры
      let th = Math.atan2(gy, gx); if (th < 0) th += Math.PI;
      const tc = Math.round(th / Math.PI * NT);
      for (let dt = -3; dt <= 3; dt++) { const t = (tc + dt + 2 * NT) % NT; acc[t * R2 + Math.round(x * cs[t] + y * sn[t]) + D]++; }
    }
    const cand = [];
    for (let t = 0; t < NT; t++) for (let r = 1; r < R2 - 1; r++) {
      const v = acc[t * R2 + r]; if (v < 12) continue;
      let top = true; for (let dt = -1; dt <= 1 && top; dt++) { const q = ((t + dt + NT) % NT) * R2 + r; if (acc[q - 1] > v || acc[q + 1] > v || (dt && acc[q] > v)) top = false; }
      if (top) cand.push([v, t, r - D]);
    }
    cand.sort((a, b) => b[0] - a[0]);
    const lines = [];
    const edgeAt = (x, y, c, s) => { const i = Math.round(y) * w + Math.round(x), gx = GX[i], gy = GY[i]; return (gx || gy) && Math.abs(gx * c + gy * s) > 0.9 * Math.hypot(gx, gy); };
    // проход вдоль прямой: шаги T = tmin + k; st — −1 вне участка, 1 дыра, 0 снаружи
    const walk = (c, s, rho) => {
      const ux = -s, uy = c, x0 = rho * c, y0 = rho * s, ts = [[0, 0], [w, 0], [0, h], [w, h]].map(([x, y]) => x * ux + y * uy), tmin = Math.floor(Math.min(...ts)), L = Math.ceil(Math.max(...ts)) - tmin + 1, st = new Int8Array(L);
      for (let k = 0; k < L; k++) { const T = tmin + k, x = Math.round(x0 + ux * T), y = Math.round(y0 + uy * T); st[k] = x < 1 || y < 1 || x >= w - 1 || y >= h - 1 ? -1 : hole[y * w + x] ? 1 : 0; }
      return { c, s, ux, uy, x0, y0, tmin, L, st };
    };
    // опора на 3…RING шагов от дыры (k — последний шаг снаружи): края, параллельные прямой (±3 px поперёк),
    // и их центр с весом по силе края — у тонкой линии это середина между двумя её краями
    const sup = (P, k, dir) => {
      let n = 0, tot = 0, m = 0, sx = 0, sy = 0;
      for (let j = 3; j <= RING; j++) {
        const kk = k + dir * j; if (kk < 0 || kk >= P.L || P.st[kk] !== 0) break; tot++; const T = P.tmin + kk; let hit = false, last = -1;
        for (let o = -3; o <= 3; o++) {
          const x = Math.round(P.x0 + P.ux * T + P.c * o), y = Math.round(P.y0 + P.uy * T + P.s * o), i = y * w + x;
          if (i === last || x < 0 || y < 0 || x >= w || y >= h) continue; last = i;
          if (edgeAt(x, y, P.c, P.s)) { const q = Math.hypot(GX[i], GY[i]); hit = true; m += q; sx += x * q; sy += y * q; }
        }
        if (hit) n++;
      }
      return tot >= 6 && n >= tot * 0.7 ? [sx / m, sy / m] : null;
    };
    for (const [, t, rho0] of cand.slice(0, 40)) {
      if (lines.length >= 16) break;
      const P = walk(cs[t], sn[t], rho0);
      for (let k = 0; k < P.L; k++) {
        if (P.st[k] !== 1) continue; let e = k; while (e + 1 < P.L && P.st[e + 1] === 1) e++;
        let Q = P, k1 = k, e1 = e, A = P.st[k - 1] === 0 && P.st[e + 1] === 0 && sup(P, k - 1, -1), Bp = A && sup(P, e + 1, 1);
        // уточнить прямую по центрам опоры с двух сторон (шаг Хафа 1° — на длине дыры копия ушла бы вбок): 3 раза,
        // каждый раз опора ищется уже около уточнённой прямой
        for (let it = 0; it < 3 && Bp; it++) {
          const dl = Math.hypot(Bp[0] - A[0], Bp[1] - A[1]); if (dl < 8) break;
          const ux = (Bp[0] - A[0]) / dl, uy = (Bp[1] - A[1]) / dl; if (Math.abs(ux * Q.ux + uy * Q.uy) < 0.998) break;
          const R = walk(uy, -ux, uy * (A[0] + Bp[0]) / 2 - ux * (A[1] + Bp[1]) / 2), Tm = Q.tmin + (k1 + e1) / 2, km = Math.round((Q.x0 + Q.ux * Tm) * R.ux + (Q.y0 + Q.uy * Tm) * R.uy) - R.tmin;
          if (R.st[km] !== 1) break; let a2 = km, b2 = km; while (R.st[a2 - 1] === 1) a2--; while (R.st[b2 + 1] === 1) b2++;
          if (R.st[a2 - 1] !== 0 || R.st[b2 + 1] !== 0) break;
          Q = R; k1 = a2; e1 = b2; const A2 = sup(Q, k1 - 1, -1), B2 = A2 && sup(Q, e1 + 1, 1); if (!B2) break; A = A2; Bp = B2;
        }
        if (Bp) {
          const rho = Q.c * Q.x0 + Q.s * Q.y0, Tm = Q.tmin + (k1 + e1) / 2, mx = Q.x0 + Q.ux * Tm, my = Q.y0 + Q.uy * Tm;
          // та же прямая уже есть (второй край тонкой линии, соседний угол Хафа) — пропускаем
          if (!lines.some((l) => Math.abs(l.c * Q.c + l.s * Q.s) > 0.9995 && Math.abs(l.c * mx + l.s * my - l.rho) < 2.5)) lines.push({ c: Q.c, s: Q.s, ux: Q.ux, uy: Q.uy, rho, t0: Q.tmin + k1, t1: Q.tmin + e1 });
        }
        k = e;
      }
    }
    return { lines, hole: hole.slice(), near, edgeAt };
  }
  // Сдвиги клеток вдоль каждой найденной прямой (offs меняется на месте): полоса ±2.5 px — всегда; до 12 px от
  // прямой — если PatchMatch копировал туда край, параллельный ей (иначе рядом с продолженной линией её «эхо»).
  // Все клетки одной половины берут один сдвиг — целый в px полного кадра (qx, qy — его px на рабочий) и почти
  // точно вдоль прямой: копия линии цельная, без ступенек от округления сдвигов соседних клеток.
  function applyLines({ lines, hole, near, edgeAt }, offs, w, h, qx, qy) {
    const outside = (x, y) => { x = Math.round(x); y = Math.round(y); return x >= 0 && y >= 0 && x < w && y < h && !near[y * w + x]; };
    for (const l of lines) {
      const B = 2.5, G = 12, xs = [l.rho * l.c + l.ux * l.t0, l.rho * l.c + l.ux * l.t1], ys = [l.rho * l.s + l.uy * l.t0, l.rho * l.s + l.uy * l.t1];
      const bx0 = Math.max(0, Math.floor(Math.min(...xs) - G)), bx1 = Math.min(w - 1, Math.ceil(Math.max(...xs) + G)), by0 = Math.max(0, Math.floor(Math.min(...ys) - G)), by1 = Math.min(h - 1, Math.ceil(Math.max(...ys) + G));
      const cells = [], dmax = [0, 0];
      for (let y = by0; y <= by1; y++) for (let x = bx0; x <= bx1; x++) {
        const i = y * w + x, dn = Math.abs(x * l.c + y * l.s - l.rho); if (!hole[i] || dn > G) continue;
        if (dn > B) { const sx = x + offs[i * 2], sy = y + offs[i * 2 + 1]; let e = false; for (let o = -2; o <= 2 && !e; o++) { const X = sx + l.c * o, Y = sy + l.s * o; e = X >= 0 && Y >= 0 && X < w - 0.5 && Y < h - 0.5 && edgeAt(X, Y, l.c, l.s); } if (!e) continue; }
        const T = x * l.ux + y * l.uy; if (T < l.t0 - G || T > l.t1 + G) continue;
        let best = 0; // ближайшая точка той же прямой снаружи дыры (с запасом), в одну или другую сторону
        for (const dir of [-1, 1]) for (let d = 1; d < l.t1 - l.t0 + 12; d++) {
          const X = Math.round(x + dir * d * l.ux), Y = Math.round(y + dir * d * l.uy); if (X < 0 || Y < 0 || X >= w || Y >= h) break;
          if (!near[Y * w + X]) { if (!best || d < Math.abs(best)) best = dir * d; break; }
        }
        if (best) { cells.push(i, best); const sd = best > 0 ? 1 : 0; dmax[sd] = Math.max(dmax[sd], Math.abs(best)); }
      }
      // общий сдвиг половины: целый (X, Y) в px кадра не короче нужного, с наименьшим уходом поперёк прямой
      const vec = (d, dir) => {
        let bx = 0, by = 0, be = 9; const q = Math.max(qx, qy);
        for (let D = Math.ceil(d * q); D < d * q + 24 && be > 0.05; D++) { const X = Math.round(dir * D * l.ux), Y = Math.round(dir * D * l.uy), e = Math.abs(X * l.c + Y * l.s); if (e < be) { be = e; bx = X; by = Y; } }
        return [bx / qx, by / qy];
      };
      const V = [vec(dmax[0], -1), vec(dmax[1], 1)];
      for (let j = 0; j < cells.length; j += 2) {
        const i = cells[j], best = cells[j + 1], x = i % w, y = (i - x) / w, v = V[best > 0 ? 1 : 0];
        if (outside(x + v[0], y + v[1])) { offs[i * 2] = v[0]; offs[i * 2 + 1] = v[1]; } else { offs[i * 2] = best * l.ux; offs[i * 2 + 1] = best * l.uy; }
      }
    }
  }
  function dilate(m, w, h, n) {
    for (let it = 0; it < n; it++) {
      const o = m.slice();
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; if (m[i]) continue; if ((x > 0 && m[i - 1]) || (x < w - 1 && m[i + 1]) || (y > 0 && m[i - w]) || (y < h - 1 && m[i + w])) o[i] = 1; }
      m.set(o);
    }
  }

  /* ===================== решатель удаления (воркер) ===================== */
  let ipw = null, ipSeq = 0; const ipWait = new Map();
  function workerSolve(w, h, rgba, hole) {
    if (!ipw) {
      ipw = U.worker('core/inpaint.worker.js');
      ipw.onmessage = (e) => { const r = ipWait.get(e.data.id); if (!r) return; ipWait.delete(e.data.id); if (e.data.error) r[1](new Error(e.data.error)); else r[0](e.data.offs); };
      ipw.onerror = (e) => { for (const [, r] of ipWait) r[1](new Error(e.message || 'Ошибка воркера удаления')); ipWait.clear(); ipw = null; };
    }
    const id = ++ipSeq;
    return new Promise((res, rej) => { ipWait.set(id, [res, rej]); ipw.postMessage({ id, w, h, rgba: rgba.buffer, hole: hole.buffer, seed: 1234 }, [rgba.buffer, hole.buffer]); });
  }

  Object.assign(Pipeline.prototype, {
    // Пиксели прямоугольника r кадра масштаба S после первых k операций: {buf, x, y, f}
    // (точка кадра X ↔ буфер (X + 0.5)·f − 0.5 − x). Превью — весь кадр из кэша; экспорт — ровно участок
    // (до 6 Мп) или средняя копия кадра (~4000 px), если участок огромный.
    regionAt(S, k, r) {
      if (S.cache) { const v = this.level(S, k, 1e9); return { buf: v.buf, x: 0, y: 0, f: 1 }; }
      r = G.R.clamp(r, S.GW, S.GH);
      if (r.w * r.h <= 6e6 && Math.max(r.w, r.h) <= S.gl.maxTex) {
        const key = `${S.opsKeys[k]}|${G.R.key(r)}`; this.regCache = this.regCache || new Map();
        let v = this.regCache.get(key);
        if (!v) { const c = this.stage(r, k, S); v = { buf: bufOf(c), x: r.x, y: r.y, f: 1 }; release(c); this.regCache.set(key, v); cacheTrim(this.regCache, (kk) => !kk.startsWith('blk|'), 3); }
        return v;
      }
      const v = this.level(S, k, Math.min(4000, S.gl.maxTex)); return { buf: v.buf, x: 0, y: 0, f: v.S.GW / S.GW };
    },
    // Точные пиксели кадра масштаба S после первых k операций в точках (xs[i], ys[i]) (целые px кадра) → rgb[3i…].
    // Превью — из кэша всего кадра. Экспорт — блоками ≤ 1024², и только теми, куда реально попали точки:
    // заливка удаления и штамп берут резкие пиксели полного кадра, а не его уменьшенную копию (48 Мп — тоже).
    pixelsAt(S, k, xs, ys, n, rgb) {
      const GW = S.GW, GH = S.GH;
      for (let i = 0; i < n; i++) { const x = xs[i], y = ys[i]; xs[i] = x < 0 ? 0 : x >= GW ? GW - 1 : x; ys[i] = y < 0 ? 0 : y >= GH ? GH - 1 : y; }
      if (S.cache) { const b = this.level(S, k, 1e9).buf, d = b.d; for (let i = 0; i < n; i++) { const o = (ys[i] * b.w + xs[i]) * 4; rgb[i * 3] = d[o]; rgb[i * 3 + 1] = d[o + 1]; rgb[i * 3 + 2] = d[o + 2]; } return; }
      const B = 1024, nbx = Math.ceil(GW / B), nb = nbx * Math.ceil(GH / B), cnt = new Int32Array(nb + 1), bid = new Int32Array(n);
      for (let i = 0; i < n; i++) { const b = ((ys[i] / B) | 0) * nbx + ((xs[i] / B) | 0); bid[i] = b; cnt[b + 1]++; }
      for (let b = 0; b < nb; b++) cnt[b + 1] += cnt[b];
      const ord = new Int32Array(n), pos = cnt.slice(0, nb); for (let i = 0; i < n; i++) ord[pos[bid[i]]++] = i;
      for (let b = 0; b < nb; b++) {
        if (cnt[b] === cnt[b + 1]) continue;
        const bx = (b % nbx) * B, by = ((b / nbx) | 0) * B, blk = this.blockAt(S, k, bx, by, B), d = blk.d, w = blk.w;
        for (let j = cnt[b]; j < cnt[b + 1]; j++) { const i = ord[j], o = ((ys[i] - by) * w + (xs[i] - bx)) * 4; rgb[i * 3] = d[o]; rgb[i * 3 + 1] = d[o + 1]; rgb[i * 3 + 2] = d[o + 2]; }
      }
    },
    // Блок кадра (после k операций) для pixelsAt; держим последние 12 (≈ 48 МБ), кэш чистится в конце экспорта
    blockAt(S, k, bx, by, B) {
      const key = `blk|${S.opsKeys[k]}|${bx},${by}`; this.regCache = this.regCache || new Map();
      let v = this.regCache.get(key);
      if (v) { this.regCache.delete(key); this.regCache.set(key, v); return v; }
      const r = { x: bx, y: by, w: Math.min(B, S.GW - bx), h: Math.min(B, S.GH - by) }, c = this.stage(r, k, S);
      v = { w: r.w, h: r.h, d: U.ctx(c).getImageData(0, 0, r.w, r.h).data }; release(c);
      this.regCache.set(key, v); cacheTrim(this.regCache, (kk) => kk.startsWith('blk|'), 12);
      return v;
    },

    /* ---------- удаление ---------- */
    // маска удаления на всём кадре уменьшенной копии v (кисть + палочка + человек − ластик маски)
    removalMaskLow(op, v) {
      const S2 = v.S, W = v.buf.w, H = v.buf.h, whole = { x: 0, y: 0, w: W, h: H };
      const c = U.canvas(W, H), x = c.getContext('2d', { willReadFrequently: true });
      strokes(x, whole, S2, (op.strokes || []).filter((s) => !s.neg));
      const m = alphaOf(c); release(c);
      for (let i = 0; i < m.length; i++) m[i] = m[i] > 40 ? 255 : 0;
      const k2 = S2.sx;
      for (const s of op.wand || []) { const [X, Y] = toFrame(S2, s.u, s.v); flood(v.buf, X * k2, Y * S2.sy, s.tol == null ? 0.25 : s.tol, m); }
      if (op.person) { const pa = this.personArr(whole, S2); if (pa) for (let i = 0; i < m.length; i++) if (pa[i] > 127) m[i] = 255; }
      const neg = (op.strokes || []).filter((s) => s.neg);
      if (neg.length) { const n = U.canvas(W, H), nx = n.getContext('2d', { willReadFrequently: true }); strokes(nx, whole, S2, neg.map((s) => Object.assign({}, s, { neg: false }))); const a = alphaOf(n); release(n); for (let i = 0; i < m.length; i++) if (a[i] > 40) m[i] = 0; }
      return { m, W, H };
    },
    async computeRemoval(op, k, S) {
      const v = this.level(S, k - 1, 1024), { m, W, H } = this.removalMaskLow(op, v);
      let x0 = W, y0 = H, x1 = -1, y1 = -1, area = 0;
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (m[y * W + x]) { area++; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
      if (x1 < 0) return { empty: true };
      const pad = Math.round(Math.max(x1 - x0 + 1, y1 - y0 + 1) * 0.7 + Math.max(W, H) * 0.03);
      const fx0 = Math.max(0, x0 - pad) / W, fy0 = Math.max(0, y0 - pad) / H, fx1 = Math.min(W, x1 + 1 + pad) / W, fy1 = Math.min(H, y1 + 1 + pad) / H;
      const info = S.info, regLong = Math.max((fx1 - fx0) * info.gw, (fy1 - fy0) * info.gh), sw = Math.min(1, WORK / regLong);
      const Sw = this.makeS(S.doc, S.src, S.analysis, sw, { full: S.full, gl: S.gl, noCrop: S.noCrop }); Sw.ops = S.ops;
      const rw = G.R.clamp({ x: Math.floor(fx0 * Sw.GW), y: Math.floor(fy0 * Sw.GH), w: Math.ceil((fx1 - fx0) * Sw.GW) + 1, h: Math.ceil((fy1 - fy0) * Sw.GH) + 1 }, Sw.GW, Sw.GH);
      const inp = this.stage(rw, k - 1, Sw), rgba = new Uint8ClampedArray(U.ctx(inp).getImageData(0, 0, rw.w, rw.h).data); release(inp);
      // дыра на рабочем участке: маска уменьшенной копии + сами штрихи (чётче для мелочей)
      const mc = U.canvas(W, H), mcx = mc.getContext('2d'), id = mcx.createImageData(W, H);
      for (let i = 0; i < m.length; i++) { id.data[i * 4 + 3] = m[i]; } mcx.putImageData(id, 0, 0);
      const hc = U.canvas(rw.w, rw.h), hx = hc.getContext('2d', { willReadFrequently: true }); hx.imageSmoothingQuality = 'high';
      hx.drawImage(mc, (rw.x / Sw.GW) * W, (rw.y / Sw.GH) * H, (rw.w / Sw.GW) * W, (rw.h / Sw.GH) * H, 0, 0, rw.w, rw.h); release(mc);
      strokes(hx, rw, Sw, op.strokes || []);
      const a = alphaOf(hc); release(hc);
      const N = rw.w * rw.h, hole = new Uint8Array(N); for (let i = 0; i < N; i++) hole[i] = a[i] > 60 ? 1 : 0;
      dilate(hole, rw.w, rw.h, 2);
      // мягкая маска для вклейки: ещё +1 px и лёгкое размытие
      const sh = new Uint8ClampedArray(N * 4); const h2 = hole.slice(); dilate(h2, rw.w, rw.h, 1);
      for (let i = 0; i < N; i++) sh[i * 4] = h2[i] * 255;
      const soft = U.blur(sh, rw.w, rw.h, 1.2, 4, 1, 2), sm = new Uint8Array(N); for (let i = 0; i < N; i++) sm[i] = soft[i * 4];
      for (let i = 0; i < N; i++) if (hole[i]) sm[i] = 255;
      const lines = findLines(rgba, hole, rw.w, rw.h), offs = await workerSolve(rw.w, rw.h, rgba, hole); // rgba и hole уходят в воркер
      applyLines(lines, offs, rw.w, rw.h, info.gw / Sw.GW, info.gh / Sw.GH); (root.__dbgLines = root.__dbgLines || []).push({ w: rw.w, h: rw.h, sw, lines: lines.lines });
      return { gx: rw.x / Sw.GW, gy: rw.y / Sw.GH, gw: rw.w / Sw.GW, gh: rw.h / Sw.GH, ww: rw.w, wh: rw.h, offs, soft: sm, area: area / (W * H) };
    },
    // Решение для операции: есть — отдаём, нет — запускаем в фоне (превью перерисуется по готовности)
    removalFor(op, k, S) {
      const key = keyOf(S, k); let j = this.solves && this.solves.get(key);
      if (j && j.done) return j.res;
      if (!j) this.startRemoval(op, k, S, key);
      return null;
    },
    startRemoval(op, k, S, key) {
      this.solves = this.solves || new Map(); this.pending = this.pending || 0;
      const j = { done: false }; this.solves.set(key, j); this.pending++;
      if (this.onBusy) this.onBusy(this.pending);
      j.promise = (async () => {
        try { j.res = await this.computeRemoval(op, k, S); } catch (e) { console.error(e); j.res = { empty: true, error: e.message }; }
        j.done = true; this.pending--;
        while (this.solves.size > 40) this.solves.delete(this.solves.keys().next().value);
        // кэш превью построен без этого удаления — сбрасываем
        this.cache.clear(); this.Lcache = null; for (const [kk, v] of this.levels) if (!v.S.full) this.levels.delete(kk); this.fxCache.clear();
        if (this.onBusy) this.onBusy(this.pending);
        if (this.onReady) this.onReady(j.res);
      })();
      return j;
    },
    // Перед экспортом: досчитать все удаления по порядку
    async prepare(S) {
      for (let k = 1; k <= S.ops.length; k++) {
        if (S.ops[k - 1].type !== 'erase') continue;
        const key = keyOf(S, k); let j = this.solves && this.solves.get(key);
        if (!j) j = this.startRemoval(S.ops[k - 1], k, S, key);
        await j.promise;
      }
    },
    async idle() { while (this.pending) await Promise.all([...this.solves.values()].filter((j) => !j.done).map((j) => j.promise)); },
    applyRemoval(c, op, rc, S) {
      const sol = this.removalFor(op, rc.kIndex, S); if (!sol || sol.empty) return c;
      const r = rc.rect, X0 = sol.gx * S.GW, Y0 = sol.gy * S.GH, q = (sol.gw * S.GW) / sol.ww, qy = (sol.gh * S.GH) / sol.wh;
      const ix0 = Math.max(r.x, Math.floor(X0)), iy0 = Math.max(r.y, Math.floor(Y0)), ix1 = Math.min(r.x + r.w, Math.ceil(X0 + sol.gw * S.GW)), iy1 = Math.min(r.y + r.h, Math.ceil(Y0 + sol.gh * S.GH));
      if (ix1 <= ix0 || iy1 <= iy0) return c;
      const out = U.clone(c), ox = out.getContext('2d', { willReadFrequently: true }), id = ox.getImageData(0, 0, r.w, r.h), od = id.data;
      const { ww, wh, offs, soft } = sol, W = ix1 - ix0, RB = Math.max(1, Math.floor(262144 / W)), cap = W * RB * 4;
      // Каждая точка — смесь (по весам соседних клеток решения) копий кадра со сдвигами этих клеток. Сдвиг округляется
      // до целого px: копия точная, без пересэмплирования. Полосами по RB строк — память не растёт с размером дыры.
      const xs = new Int32Array(cap), ys = new Int32Array(cap), wt = new Float32Array(cap), pi = new Int32Array(cap), rgb = new Uint8ClampedArray(cap * 3);
      const mm = new Float32Array(W * RB), acc = new Float32Array(W * RB * 3), cs = new Int32Array(4), ws = new Float32Array(4);
      for (let yb = iy0; yb < iy1; yb += RB) {
        const ye = Math.min(iy1, yb + RB); let n = 0;
        for (let Y = yb; Y < ye; Y++) {
          const wy = (Y + 0.5 - Y0) / qy - 0.5, y0 = Math.max(0, Math.min(wh - 1, Math.floor(wy))), y1 = Math.min(wh - 1, y0 + 1), fy = Math.min(1, Math.max(0, wy - y0));
          for (let X = ix0; X < ix1; X++) {
            const wx = (X + 0.5 - X0) / q - 0.5, x0 = Math.max(0, Math.min(ww - 1, Math.floor(wx))), x1 = Math.min(ww - 1, x0 + 1), fx = Math.min(1, Math.max(0, wx - x0));
            cs[0] = y0 * ww + x0; cs[1] = y0 * ww + x1; cs[2] = y1 * ww + x0; cs[3] = y1 * ww + x1;
            ws[0] = (1 - fx) * (1 - fy); ws[1] = fx * (1 - fy); ws[2] = (1 - fx) * fy; ws[3] = fx * fy;
            const p = (Y - yb) * W + (X - ix0), m = (soft[cs[0]] * ws[0] + soft[cs[1]] * ws[1] + soft[cs[2]] * ws[2] + soft[cs[3]] * ws[3]) / 255;
            mm[p] = m; if (m < 0.004) continue;
            const n0 = n;
            for (let t = 0; t < 4; t++) {
              if (ws[t] <= 0) continue;
              const sx = X + Math.round(offs[cs[t] * 2] * q), sy = Y + Math.round(offs[cs[t] * 2 + 1] * qy);
              let j = n0; while (j < n && (xs[j] !== sx || ys[j] !== sy)) j++;
              if (j < n) wt[j] += ws[t]; else { xs[n] = sx; ys[n] = sy; wt[n] = ws[t]; pi[n] = p; n++; }
            }
          }
        }
        if (!n) continue;
        this.pixelsAt(S, rc.kIndex - 1, xs, ys, n, rgb);
        acc.fill(0, 0, (ye - yb) * W * 3);
        for (let j = 0; j < n; j++) { const p = pi[j] * 3, w = wt[j]; acc[p] += rgb[j * 3] * w; acc[p + 1] += rgb[j * 3 + 1] * w; acc[p + 2] += rgb[j * 3 + 2] * w; }
        for (let Y = yb; Y < ye; Y++) for (let X = ix0, p = (Y - yb) * W; X < ix1; X++, p++) {
          const m = mm[p]; if (m < 0.004) continue;
          const i = ((Y - r.y) * r.w + (X - r.x)) * 4;
          od[i] += (acc[p * 3] - od[i]) * m; od[i + 1] += (acc[p * 3 + 1] - od[i + 1]) * m; od[i + 2] += (acc[p * 3 + 2] - od[i + 2]) * m;
        }
      }
      ox.putImageData(id, 0, 0); return out;
    },
    // Выделение палочкой/человеком для показа на экране: маска в долях кадра (уменьшенная копия)
    selectionMask(doc, src, analysis, op) {
      const S = this.makeS(doc, src, analysis, src.ps, { cache: true }), v = this.level(S, S.ops.length, 1024);
      const { m, W, H } = this.removalMaskLow(op, v), c = U.canvas(W, H), x = c.getContext('2d'), id = x.createImageData(W, H);
      let n = 0; for (let i = 0; i < m.length; i++) if (m[i]) { id.data[i * 4] = 255; id.data[i * 4 + 1] = 60; id.data[i * 4 + 2] = 90; id.data[i * 4 + 3] = 150; n++; }
      x.putImageData(id, 0, 0); return { canvas: c, area: n / (W * H) };
    },

    /* ---------- штамп и заплатка ---------- */
    // смещение до источника d (доли исходника) от точки p → px кадра масштаба S
    cloneShift(S, p, d) { const a = toFrame(S, p[0], p[1]), b = toFrame(S, p[0] + d[0], p[1] + d[1]); return [(b[0] - a[0]) * S.sx, (b[1] - a[1]) * S.sy]; },
    healField(op, k, S) {
      const key = 'heal|' + keyOf(S, k); this.heals = this.heals || new Map();
      if (this.heals.has(key)) return this.heals.get(key);
      const fr = op.poly.map(([u, v]) => toFrame(S, u, v)), xs = fr.map((p) => p[0]), ys = fr.map((p) => p[1]);
      const bx0 = Math.min(...xs), by0 = Math.min(...ys), bx1 = Math.max(...xs), by1 = Math.max(...ys), sh = Math.min(1, 160 / Math.max(1, bx1 - bx0, by1 - by0));
      const Sh = this.makeS(S.doc, S.src, S.analysis, sh, { full: S.full, gl: S.gl, noCrop: S.noCrop }); Sh.ops = S.ops;
      const rect = G.R.clamp({ x: Math.floor(bx0 * Sh.sx) - 3, y: Math.floor(by0 * Sh.sy) - 3, w: Math.ceil((bx1 - bx0) * Sh.sx) + 7, h: Math.ceil((by1 - by0) * Sh.sy) + 7 }, Sh.GW, Sh.GH);
      if (rect.w < 2 || rect.h < 2) { this.heals.set(key, null); return null; }
      const [dx, dy] = this.cloneShift(Sh, op.poly[0], op.d), sr = { x: Math.round(rect.x + dx), y: Math.round(rect.y + dy), w: rect.w, h: rect.h };
      const dst = bufOf(this.stage(rect, k - 1, Sh));
      // источник может частично выходить за кадр — берём клампом из всего кадра
      const whole = this.stage({ x: 0, y: 0, w: Sh.GW, h: Sh.GH }, k - 1, Sh), wb = bufOf(whole); release(whole);
      const mc = U.canvas(rect.w, rect.h), mx = mc.getContext('2d', { willReadFrequently: true }); poly(mx, rect, Sh, op.poly); const ma = alphaOf(mc); release(mc);
      const w = rect.w, h = rect.h, N = w * h, D = new Float32Array(N * 3), inside = new Uint8Array(N), q = [0, 0, 0];
      for (let i = 0; i < N; i++) inside[i] = ma[i] > 100 ? 1 : 0;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; bil(wb, sr.x + x, sr.y + y, q); for (let c = 0; c < 3; c++) D[i * 3 + c] = dst.d[i * 4 + c] - q[c]; }
      // мембрана: внутри — гармоническая интерполяция разницы с края
      for (let it = 0; it < 500; it++) for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const i = y * w + x; if (!inside[i]) continue;
        const l = x > 0 ? i - 1 : i, rr = x < w - 1 ? i + 1 : i, u = y > 0 ? i - w : i, dd = y < h - 1 ? i + w : i;
        for (let c = 0; c < 3; c++) D[i * 3 + c] = (D[l * 3 + c] + D[rr * 3 + c] + D[u * 3 + c] + D[dd * 3 + c]) * 0.25;
      }
      const res = { gx: rect.x / Sh.GW, gy: rect.y / Sh.GH, gw: rect.w / Sh.GW, gh: rect.h / Sh.GH, w, h, D };
      this.heals.set(key, res); while (this.heals.size > 20) this.heals.delete(this.heals.keys().next().value);
      return res;
    },
    applyClone(c, op, rc, S) {
      const r = rc.rect, k = rc.kIndex;
      const groups = op.mode === 'patch' ? [{ d: op.d, p: op.poly[0], list: null }] : [];
      if (op.mode !== 'patch') for (const st of op.strokes || []) { const d = st.d || op.d; if (!d) continue; let g = groups.find((x) => x.d[0] === d[0] && x.d[1] === d[1]); if (!g) groups.push(g = { d, p: st.pts[0], list: [] }); g.list.push(st); }
      if (!groups.length) return c;
      const out = U.clone(c), ox = out.getContext('2d', { willReadFrequently: true }), id = ox.getImageData(0, 0, r.w, r.h), od = id.data, smp = [0, 0, 0];
      const heal = op.mode === 'patch' ? this.healField(op, k, S) : null, N = r.w * r.h;
      for (const g of groups) {
        const mc = U.canvas(r.w, r.h), mx = mc.getContext('2d', { willReadFrequently: true });
        if (g.list) strokes(mx, r, S, g.list, op.soft == null ? 0.5 : op.soft);
        else poly(mx, r, S, op.poly);
        let ma = alphaOf(mc); release(mc);
        if (!g.list) { // мягкий край заплатки
          const t = new Uint8ClampedArray(r.w * r.h * 4); for (let i = 0; i < ma.length; i++) t[i * 4] = ma[i];
          const rad = Math.max(1, rc.eo.unit * 0.003), b = U.blur(t, r.w, r.h, rad, 4, 1, 2); ma = new Uint8ClampedArray(ma.length); for (let i = 0; i < ma.length; i++) ma[i] = b[i * 4];
        }
        let n = 0; for (let i = 0; i < N; i++) if (ma[i]) n++; if (!n) continue;
        // источник — тот же кадр со сдвигом на целое число px: точная копия (на экспорте — полное разрешение)
        const [dx, dy] = this.cloneShift(S, g.p, g.d), rdx = Math.round(dx), rdy = Math.round(dy), xs = new Int32Array(n), ys = new Int32Array(n), rgb = new Uint8ClampedArray(n * 3);
        for (let i = 0, j = 0; i < N; i++) if (ma[i]) { xs[j] = r.x + (i % r.w) + rdx; ys[j] = r.y + ((i / r.w) | 0) + rdy; j++; }
        this.pixelsAt(S, k - 1, xs, ys, n, rgb);
        for (let y = 0, j = 0; y < r.h; y++) for (let x = 0; x < r.w; x++) {
          const i = y * r.w + x, m = ma[i] / 255; if (!m) continue;
          const X = r.x + x, Y = r.y + y; smp[0] = rgb[j * 3]; smp[1] = rgb[j * 3 + 1]; smp[2] = rgb[j * 3 + 2]; j++;
          if (heal) {
            const hx = ((X + 0.5) / S.GW - heal.gx) / heal.gw * heal.w - 0.5, hy = ((Y + 0.5) / S.GH - heal.gy) / heal.gh * heal.h - 0.5;
            const x0 = Math.max(0, Math.min(heal.w - 1, Math.floor(hx))), y0 = Math.max(0, Math.min(heal.h - 1, Math.floor(hy))), x1 = Math.min(heal.w - 1, x0 + 1), y1 = Math.min(heal.h - 1, y0 + 1);
            const fx = Math.min(1, Math.max(0, hx - x0)), fy = Math.min(1, Math.max(0, hy - y0)), D = heal.D;
            for (let cc = 0; cc < 3; cc++) smp[cc] += (D[(y0 * heal.w + x0) * 3 + cc] * (1 - fx) + D[(y0 * heal.w + x1) * 3 + cc] * fx) * (1 - fy) + (D[(y1 * heal.w + x0) * 3 + cc] * (1 - fx) + D[(y1 * heal.w + x1) * 3 + cc] * fx) * fy;
          }
          const o = i * 4; od[o] += (smp[0] - od[o]) * m; od[o + 1] += (smp[1] - od[o + 1]) * m; od[o + 2] += (smp[2] - od[o + 2]) * m;
        }
      }
      ox.putImageData(id, 0, 0); return out;
    },
  });

  /* ===================== пластика ===================== */
  const LQ = 512;
  let lq = null; // последнее поле всего фото (дорисовываем при продолжении штриха, а не считаем заново)
  const lqLayer = new Map(); // поля слоёв: id слоя → поле
  // Поле для сетки gw×gh: продолжает prev, если штрихи лишь дополнены, иначе — новое
  function fieldFor(prev, base, list, gw, gh) {
    const cell = Math.max(gw, gh) / LQ, nx = Math.ceil(gw / cell) + 1, ny = Math.ceil(gh / cell) + 1;
    let ok = prev && prev.base === base && list.length >= prev.done.length;
    if (ok) for (let i = 0; i < prev.done.length; i++) {
      const s = list[i], d = prev.done[i];
      if (s.tool !== d.tool || s.r !== d.r || s.k !== d.k || s.pts.length < d.n || (i < prev.done.length - 1 && s.pts.length !== d.n)) { ok = false; break; }
      const p = s.pts[d.n - 1]; if (p[0] !== d.last[0] || p[1] !== d.last[1]) { ok = false; break; }
    }
    return ok ? prev : { base, cell, nx, ny, dx: new Float32Array(nx * ny), dy: new Float32Array(nx * ny), done: [], max: 0 };
  }
  // Штампы инструментов по штрихам. map(точка) → px сетки, rpx(штрих) → радиус в px сетки.
  function runStrokes(F, list, map, rpx) {
    const { cell, nx, ny } = F;
    const sample = (x, y) => {
      const gx = Math.min(nx - 1.001, Math.max(0, x / cell)), gy = Math.min(ny - 1.001, Math.max(0, y / cell)), x0 = gx | 0, y0 = gy | 0, fx = gx - x0, fy = gy - y0, i = y0 * nx + x0;
      return [(F.dx[i] * (1 - fx) + F.dx[i + 1] * fx) * (1 - fy) + (F.dx[i + nx] * (1 - fx) + F.dx[i + nx + 1] * fx) * fy,
        (F.dy[i] * (1 - fx) + F.dy[i + 1] * fx) * (1 - fy) + (F.dy[i + nx] * (1 - fx) + F.dy[i + nx + 1] * fx) * fy];
    };
    function stamp(tool, cx, cy, r, k, ddx, ddy) {
      const i0 = Math.max(0, Math.floor((cx - r) / cell)), i1 = Math.min(nx - 1, Math.ceil((cx + r) / cell)), j0 = Math.max(0, Math.floor((cy - r) / cell)), j1 = Math.min(ny - 1, Math.ceil((cy + r) / cell));
      const upd = [];
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const px = i * cell, py = j * cell, t = Math.hypot(px - cx, py - cy) / r; if (t >= 1) continue;
        const f = (1 - t * t) ** 2, n = j * nx + i; let qx, qy;
        if (tool === 'restore') { upd.push(n, F.dx[n] * (1 - f * 0.35 * k), F.dy[n] * (1 - f * 0.35 * k)); continue; }
        if (tool === 'warp') { const s = f * (0.35 + 0.65 * k); qx = px - ddx * s; qy = py - ddy * s; }
        else if (tool === 'bloat' || tool === 'pinch') { const a = f * 0.07 * k * (tool === 'bloat' ? 1 : -1); qx = cx + (px - cx) * (1 - a); qy = cy + (py - cy) * (1 - a); }
        else { const th = f * 0.12 * k * (tool === 'twirlR' ? 1 : -1), co = Math.cos(th), si = Math.sin(th); qx = cx + (px - cx) * co - (py - cy) * si; qy = cy + (px - cx) * si + (py - cy) * co; }
        const [sx, sy] = sample(qx, qy); upd.push(n, qx + sx - px, qy + sy - py);
      }
      for (let q = 0; q < upd.length; q += 3) { F.dx[upd[q]] = upd[q + 1]; F.dy[upd[q]] = upd[q + 2]; }
    }
    for (let si = 0; si < list.length; si++) {
      const s = list[si], r = Math.max(cell * 1.5, rpx(s)), step = Math.max(cell * 0.5, r * 0.12), k = s.k == null ? 0.5 : s.k;
      let d = F.done[si]; if (!d) { d = F.done[si] = { tool: s.tool, r: s.r, k: s.k, n: 0, last: null, pos: null }; }
      for (let pi = d.n; pi < s.pts.length; pi++) {
        const [x, y] = map(s.pts[pi]);
        if (!d.pos) { d.pos = [x, y]; if (s.tool !== 'warp') stamp(s.tool, x, y, r, k, 0, 0); }
        else {
          // штампы через равный шаг от последнего штампа; остаток пути достанется следующей точке
          const [px, py] = d.pos, L = Math.hypot(x - px, y - py);
          for (let t = step; t <= L; t += step) {
            const nx2 = px + ((x - px) * t) / L, ny2 = py + ((y - py) * t) / L;
            stamp(s.tool, nx2, ny2, r, k, nx2 - d.pos[0], ny2 - d.pos[1]); d.pos = [nx2, ny2];
          }
        }
        d.n = pi + 1; d.last = s.pts[pi];
      }
    }
    let mx = 0; for (let i = 0; i < F.dx.length; i++) { const v = Math.abs(F.dx[i]) + Math.abs(F.dy[i]); if (v > mx) mx = v; }
    F.max = mx; return F;
  }
  function liqField(op, info, src) {
    const list = op.strokes || [], long = Math.max(src.w, src.h), sA = M.scale(info.A);
    lq = fieldFor(lq, `${op.id}|${info.gw}x${info.gh}|${JSON.stringify(info.F)}`, list, info.gw, info.gh);
    return runStrokes(lq, list, (p) => P3.apply(info.F, p[0] * src.w, p[1] * src.h), (s) => s.r * long * sA);
  }
  // Пластика слоя: сетка в локальных px слоя W×H (масштаб 1); точки — доли размера (−0.5..0.5), r — доля ширины
  function liqFieldLayer(l, W, H) {
    const list = (l.liq && l.liq.strokes) || [], F = fieldFor(lqLayer.get(l.id), `${l.id}|${W}x${H}`, list, W, H);
    lqLayer.set(l.id, F); if (lqLayer.size > 8) lqLayer.delete(lqLayer.keys().next().value);
    return runStrokes(F, list, (p) => [(p[0] + 0.5) * W, (p[1] + 0.5) * H], (s) => s.r * W);
  }
  // Деформирует картинку слоя (она покрывает локальный прямоугольник W×H) полем F
  function warpImage(img, F, W, H) {
    const iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height, inp = bufOf(img), out = U.canvas(iw, ih), ox = out.getContext('2d'), id = ox.createImageData(iw, ih), od = id.data;
    const kx = W / iw, ky = H / ih, { cell, nx, ny } = F, smp = [0, 0, 0];
    for (let y = 0; y < ih; y++) {
      const Y = (y + 0.5) * ky, gy = Math.min(ny - 1.001, Math.max(0, Y / cell)), y0 = gy | 0, fy = gy - y0;
      for (let x = 0; x < iw; x++) {
        const X = (x + 0.5) * kx, gx = Math.min(nx - 1.001, Math.max(0, X / cell)), x0 = gx | 0, fx = gx - x0, i = y0 * nx + x0;
        const ddx = (F.dx[i] * (1 - fx) + F.dx[i + 1] * fx) * (1 - fy) + (F.dx[i + nx] * (1 - fx) + F.dx[i + nx + 1] * fx) * fy;
        const ddy = (F.dy[i] * (1 - fx) + F.dy[i + 1] * fx) * (1 - fy) + (F.dy[i + nx] * (1 - fx) + F.dy[i + nx + 1] * fx) * fy;
        const sx = (X + ddx) / kx - 0.5, sy = (Y + ddy) / ky - 0.5, o = (y * iw + x) * 4;
        if (sx < -0.5 || sy < -0.5 || sx > iw - 0.5 || sy > ih - 0.5) { od[o + 3] = 0; continue; }
        bilA(inp, sx, sy, smp, od, o);
      }
    }
    ox.putImageData(id, 0, 0); return out;
  }
  // билинейная выборка с альфой (премультиплицированно, чтобы прозрачный край не темнел)
  function bilA(b, x, y, out, od, o) {
    const W = b.w - 1, H = b.h - 1; x = x < 0 ? 0 : x > W ? W : x; y = y < 0 ? 0 : y > H ? H : y;
    const x0 = x | 0, y0 = y | 0, x1 = x0 < W ? x0 + 1 : W, y1 = y0 < H ? y0 + 1 : H, fx = x - x0, fy = y - y0, d = b.d;
    const p = [(y0 * b.w + x0) * 4, (y0 * b.w + x1) * 4, (y1 * b.w + x0) * 4, (y1 * b.w + x1) * 4], w = [(1 - fx) * (1 - fy), fx * (1 - fy), (1 - fx) * fy, fx * fy];
    let r = 0, g = 0, bb = 0, a = 0;
    for (let k = 0; k < 4; k++) { const al = d[p[k] + 3] * w[k]; r += d[p[k]] * al; g += d[p[k] + 1] * al; bb += d[p[k] + 2] * al; a += al; }
    if (a > 0) { od[o] = r / a; od[o + 1] = g / a; od[o + 2] = bb / a; } od[o + 3] = a;
  }
  function applyLiquify(c, op, rc, S) {
    const F = liqField(op, S.info, S.src); if (!F.max) return c;
    const r = rc.rect, inp = bufOf(c), out = U.canvas(r.w, r.h), ox = out.getContext('2d'), id = ox.createImageData(r.w, r.h), od = id.data, smp = [0, 0, 0], sx = S.sx, sy = S.sy, cell = F.cell, nx = F.nx, ny = F.ny;
    for (let y = 0; y < r.h; y++) {
      const Yf = (r.y + y + 0.5) / sy, gy = Math.min(ny - 1.001, Math.max(0, Yf / cell)), y0 = gy | 0, fy = gy - y0;
      for (let x = 0; x < r.w; x++) {
        const Xf = (r.x + x + 0.5) / sx, gx = Math.min(nx - 1.001, Math.max(0, Xf / cell)), x0 = gx | 0, fx = gx - x0, i = y0 * nx + x0;
        const ddx = (F.dx[i] * (1 - fx) + F.dx[i + 1] * fx) * (1 - fy) + (F.dx[i + nx] * (1 - fx) + F.dx[i + nx + 1] * fx) * fy;
        const ddy = (F.dy[i] * (1 - fx) + F.dy[i + 1] * fx) * (1 - fy) + (F.dy[i + nx] * (1 - fx) + F.dy[i + nx + 1] * fx) * fy;
        const o = (y * r.w + x) * 4;
        bil(inp, (Xf + ddx) * sx - 0.5 - r.x, (Yf + ddy) * sy - 0.5 - r.y, smp);
        od[o] = smp[0]; od[o + 1] = smp[1]; od[o + 2] = smp[2]; od[o + 3] = inp.d[o + 3];
      }
    }
    ox.putImageData(id, 0, 0); return out;
  }

  Object.assign(OPS, {
    erase: { margin: () => 0, apply: (c, op, rc, P, S) => P.applyRemoval(c, op, rc, S) },
    clone: { margin: () => 0, apply: (c, op, rc, P, S) => P.applyClone(c, op, rc, S) },
    liquify: {
      margin: (op, rc) => { const F = liqField(op, rc.info, rc.src); return F.max ? Math.ceil(F.max * (rc.eo.fw / rc.info.gw)) + 3 : 0; },
      apply: (c, op, rc, P, S) => applyLiquify(c, op, rc, S),
    },
  });
  root.PXHeal = { liqField, liqFieldLayer, warpImage, flood };
})(typeof self !== 'undefined' ? self : globalThis);
