// Удаление объектов: экземплярная заливка PatchMatch (многомасштабная, в духе Wexler et al.).
// Вход: участок w×h (RGBA) и маска дыры (1 — заполнить). Выход: для каждой точки дыры — смещение
// до точки-источника (dx, dy) в px участка. Само смещение потом применяется к кадру в любом
// разрешении (до 48 Мп) — поэтому заливка получается резкой, а не «размытой копией».
'use strict';
const PR = 3;        // радиус патча 7×7
const GAMMA = 0.9;   // доверие к точкам дыры падает с расстоянием до края: края решают, что продолжать

function rng(seed) { let s = seed >>> 0 || 1; return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return (s >>> 0) / 4294967296; }; }

// Уровень пирамиды: цвет (Float32 ×3), дыра, где разрешено брать источник
function makeLevel(w, h, col, hole) {
  const N = w * h, ok = new Uint8Array(N);
  // источник — центр патча, в котором нет дыры (дыру расширяем на радиус патча)
  const near = new Uint8Array(hole);
  for (let it = 0; it < PR; it++) {
    const nb = near.slice();
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x; if (near[i]) continue;
      if ((x > 0 && near[i - 1]) || (x < w - 1 && near[i + 1]) || (y > 0 && near[i - w]) || (y < h - 1 && near[i + w])) nb[i] = 1;
    }
    near.set(nb);
  }
  let n = 0; for (let i = 0; i < N; i++) if (!near[i]) { ok[i] = 1; n++; }
  if (n < 16) { n = 0; for (let i = 0; i < N; i++) { ok[i] = hole[i] ? 0 : 1; n += ok[i]; } }
  const list = new Int32Array(n); let j = 0; for (let i = 0; i < N; i++) if (ok[i]) list[j++] = i;
  // доверие: известные точки 1, в дыре — убывает от края (края дыры решают, что продолжать)
  const conf = new Float32Array(N), dd = new Int32Array(N).fill(-1), q = [];
  for (let i = 0; i < N; i++) if (!hole[i]) { conf[i] = 1; dd[i] = 0; q.push(i); }
  for (let qi = 0; qi < q.length; qi++) { const i = q[qi], x = i % w, y = (i / w) | 0; for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, y > 0 ? i - w : -1, y < h - 1 ? i + w : -1]) if (j >= 0 && dd[j] < 0) { dd[j] = dd[i] + 1; conf[j] = Math.pow(GAMMA, dd[j]); q.push(j); } }
  return { w, h, col, hole, ok, list, conf };
}
function down(L) {
  const w = Math.max(1, L.w >> 1), h = Math.max(1, L.h >> 1), col = new Float32Array(w * h * 3), hole = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let r = 0, g = 0, b = 0, n = 0, hh = 0;
    for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) {
      const X = Math.min(L.w - 1, 2 * x + i), Y = Math.min(L.h - 1, 2 * y + j), q = Y * L.w + X;
      if (L.hole[q]) { hh++; continue; } r += L.col[q * 3]; g += L.col[q * 3 + 1]; b += L.col[q * 3 + 2]; n++;
    }
    const o = (y * w + x) * 3; if (n) { col[o] = r / n; col[o + 1] = g / n; col[o + 2] = b / n; }
    hole[y * w + x] = hh >= 3 || !n ? 1 : 0;
  }
  return makeLevel(w, h, col, hole);
}
// начальная заливка самого грубого уровня: «луковица» от краёв дыры
function onion(L) {
  const { w, h, col } = L, known = new Uint8Array(L.hole.length);
  for (let i = 0; i < known.length; i++) known[i] = L.hole[i] ? 0 : 1;
  for (let guard = 0; guard < w + h; guard++) {
    const upd = [];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x; if (known[i]) continue;
      let r = 0, g = 0, b = 0, n = 0;
      for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [1, 1], [-1, 1], [1, -1]]) {
        const X = x + dx, Y = y + dy; if (X < 0 || Y < 0 || X >= w || Y >= h) continue; const j = Y * w + X; if (!known[j]) continue;
        r += col[j * 3]; g += col[j * 3 + 1]; b += col[j * 3 + 2]; n++;
      }
      if (n) upd.push(i, r / n, g / n, b / n);
    }
    if (!upd.length) break;
    for (let k = 0; k < upd.length; k += 4) { const i = upd[k]; col[i * 3] = upd[k + 1]; col[i * 3 + 1] = upd[k + 2]; col[i * 3 + 2] = upd[k + 3]; known[i] = 1; }
  }
}
// расстояние между патчами с центрами t и s (по текущей оценке цвета), с ранним выходом
function dist(L, tx, ty, sx, sy, best) {
  const { w, h, col, conf } = L; let d = 0, n = 0;
  for (let oy = -PR; oy <= PR; oy++) {
    const Ty = ty + oy, Sy = sy + oy; if (Ty < 0 || Ty >= h || Sy < 0 || Sy >= h) continue;
    for (let ox = -PR; ox <= PR; ox++) {
      const Tx = tx + ox, Sx = sx + ox; if (Tx < 0 || Tx >= w || Sx < 0 || Sx >= w) continue;
      const a = (Ty * w + Tx) * 3, b = (Sy * w + Sx) * 3, r = col[a] - col[b], g = col[a + 1] - col[b + 1], bl = col[a + 2] - col[b + 2];
      const cw = conf[Ty * w + Tx]; d += (r * r + g * g + bl * bl) * cw; n += cw;
    }
    if (n > 4 && d / n > best) return 1e30;
  }
  return n ? d / n : 1e30;
}
function solveLevel(L, nnf, cost, targets, iters, R) {
  const { w, h, ok, list } = L;
  const tryS = (t, tx, ty, s) => {
    if (s < 0 || s >= ok.length || !ok[s]) return;
    const d = dist(L, tx, ty, s % w, (s / w) | 0, cost[t]); if (d < cost[t]) { cost[t] = d; nnf[t] = s; }
  };
  for (const t of targets) cost[t] = dist(L, t % w, (t / w) | 0, nnf[t] % w, (nnf[t] / w) | 0, 1e30);
  for (let it = 0; it < iters; it++) {
    // PatchMatch: распространение от соседей и случайный поиск с убывающим радиусом
    for (let pass = 0; pass < 2; pass++) {
      const rev = pass === 1, st = rev ? -1 : 1;
      for (let q = rev ? targets.length - 1 : 0; rev ? q >= 0 : q < targets.length; q += st) {
        const t = targets[q], tx = t % w, ty = (t / w) | 0;
        const nx = tx - st, ny = ty - st;
        if (nx >= 0 && nx < w) { const nb = ty * w + nx, s = nnf[nb]; if (s >= 0) { const sx = s % w + st; if (sx >= 0 && sx < w) tryS(t, tx, ty, s + st); } }
        if (ny >= 0 && ny < h) { const nb = ny * w + tx, s = nnf[nb]; if (s >= 0) { const sy = ((s / w) | 0) + st; if (sy >= 0 && sy < h) tryS(t, tx, ty, s + st * w); } }
        const s0 = nnf[t], sx0 = s0 % w, sy0 = (s0 / w) | 0;
        for (let r = Math.max(w, h); r >= 1; r >>= 1) {
          const sx = Math.round(sx0 + (R() * 2 - 1) * r), sy = Math.round(sy0 + (R() * 2 - 1) * r);
          if (sx >= 0 && sy >= 0 && sx < w && sy < h) tryS(t, tx, ty, sy * w + sx);
        }
        if (R() < 0.05) tryS(t, tx, ty, list[(R() * list.length) | 0]);
      }
    }
    // голосование: каждая точка дыры — среднее из всех патчей-источников, которые её покрывают
    const acc = new Float32Array(w * h * 4);
    const cs = Float32Array.from(targets.map((t) => cost[t])).sort(), sig = Math.max(1, cs[Math.floor(cs.length * 0.75)] || 1);
    for (const t of targets) {
      const tx = t % w, ty = (t / w) | 0, s = nnf[t], sx = s % w, sy = (s / w) | 0, wt = Math.exp(-cost[t] / (2 * sig)) + 1e-6;
      for (let oy = -PR; oy <= PR; oy++) {
        const Ty = ty + oy, Sy = sy + oy; if (Ty < 0 || Ty >= h || Sy < 0 || Sy >= h) continue;
        for (let ox = -PR; ox <= PR; ox++) {
          const Tx = tx + ox, Sx = sx + ox; if (Tx < 0 || Tx >= w || Sx < 0 || Sx >= w) continue;
          const p = Ty * w + Tx; if (!L.hole[p]) continue;
          const b = (Sy * w + Sx) * 3, a = p * 4; acc[a] += L.col[b] * wt; acc[a + 1] += L.col[b + 1] * wt; acc[a + 2] += L.col[b + 2] * wt; acc[a + 3] += wt;
        }
      }
    }
    for (let p = 0; p < w * h; p++) if (L.hole[p] && acc[p * 4 + 3] > 0) { const a = p * 4, k = 1 / acc[a + 3]; L.col[p * 3] = acc[a] * k; L.col[p * 3 + 1] = acc[a + 1] * k; L.col[p * 3 + 2] = acc[a + 2] * k; }
  }
}

function inpaint(w, h, rgba, hole, seed) {
  const R = rng(seed || 12345), N = w * h, col = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) { col[i * 3] = rgba[i * 4]; col[i * 3 + 1] = rgba[i * 4 + 1]; col[i * 3 + 2] = rgba[i * 4 + 2]; }
  const levels = [makeLevel(w, h, col, hole)];
  while (Math.max(levels[0].w, levels[0].h) > 24 && levels.length < 8) levels.unshift(down(levels[0]));
  let nnf = null, prev = null;
  for (let li = 0; li < levels.length; li++) {
    const L = levels[li], targets = []; for (let i = 0; i < L.w * L.h; i++) if (L.hole[i]) targets.push(i);
    const cur = new Int32Array(L.w * L.h).fill(-1), cost = new Float32Array(L.w * L.h);
    if (!prev) {
      onion(L);
      for (const t of targets) cur[t] = L.list[(R() * L.list.length) | 0];
    } else {
      // сверху вниз: смещения с грубого уровня ×2; цвет дыры — из голосования грубого уровня
      for (const t of targets) {
        const x = t % L.w, y = (t / L.w) | 0, cx = Math.min(prev.w - 1, x >> 1), cy = Math.min(prev.h - 1, y >> 1), c = cy * prev.w + cx;
        let s = -1;
        if (nnf[c] >= 0) { const sx = (nnf[c] % prev.w) * 2 + (x & 1), sy = ((nnf[c] / prev.w) | 0) * 2 + (y & 1); if (sx < L.w && sy < L.h && L.ok[sy * L.w + sx]) s = sy * L.w + sx; }
        cur[t] = s >= 0 ? s : L.list[(R() * L.list.length) | 0];
        const o = c * 3; L.col[t * 3] = prev.col[o]; L.col[t * 3 + 1] = prev.col[o + 1]; L.col[t * 3 + 2] = prev.col[o + 2];
      }
    }
    if (targets.length && L.list.length) solveLevel(L, cur, cost, targets, li === levels.length - 1 ? 5 : 7, R);
    nnf = cur; prev = L;
  }
  const offs = new Float32Array(N * 2);
  for (let i = 0; i < N; i++) if (hole[i] && nnf[i] >= 0) { offs[i * 2] = (nnf[i] % w) - (i % w); offs[i * 2 + 1] = ((nnf[i] / w) | 0) - ((i / w) | 0); }
  return offs;
}

if (typeof self !== 'undefined') self.onmessage = (e) => {
  const m = e.data;
  try {
    const offs = inpaint(m.w, m.h, new Uint8ClampedArray(m.rgba), new Uint8Array(m.hole), m.seed);
    self.postMessage({ id: m.id, offs }, [offs.buffer]);
  } catch (err) { self.postMessage({ id: m.id, error: String(err && err.message || err) }); }
};
if (typeof module !== 'undefined') module.exports = { inpaint };
