// Удаление объектов: экземплярная заливка PatchMatch (многомасштабная, в духе Wexler et al.).
// Вход: участок w×h (RGBA) и маска дыры (1 — заполнить). Выход: для каждой точки дыры — смещение
// до точки-источника (dx, dy) в px участка. Само смещение потом применяется к кадру в любом
// разрешении (до 48 Мп) — поэтому заливка получается резкой, а не «размытой копией».
'use strict';
const PR = 3;        // радиус патча 7×7
const GAMMA = 0.9;   // доверие к точкам дыры падает с расстоянием до края: края решают, что продолжать

function rng(seed) { let s = seed >>> 0 || 1; return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return (s >>> 0) / 4294967296; }; }

// Уровень пирамиды: цвет (Float32 ×3), дыра, где разрешено брать источник; у вырезанной фигуры ещё непрозрачность a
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
  const w = Math.max(1, L.w >> 1), h = Math.max(1, L.h >> 1), col = new Float32Array(w * h * 3), hole = new Uint8Array(w * h), a = L.a && new Float32Array(w * h), tg = a && new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let r = 0, g = 0, b = 0, n = 0, hh = 0, t = 0; const sil = [0, 0, 0, 0, 0];
    for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) {
      const X = Math.min(L.w - 1, 2 * x + i), Y = Math.min(L.h - 1, 2 * y + j), q = Y * L.w + X;
      if (L.hole[q]) { hh++; if (a) sil[L.t[q]]++; continue; } r += L.col[q * 3]; g += L.col[q * 3 + 1]; b += L.col[q * 3 + 2]; n++; if (a) t += L.a[q];
    }
    const o = (y * w + x) * 3; if (n) { col[o] = r / n; col[o + 1] = g / n; col[o + 2] = b / n; }
    hole[y * w + x] = hh >= 3 || !n ? 1 : 0; if (a) { tg[y * w + x] = sil[3] ? 3 : sil[4] ? 4 : sil[1] + sil[2] ? (sil[2] >= sil[1] ? 2 : 1) : 0; if (n) a[y * w + x] = t / n; }
  }
  return Object.assign(makeLevel(w, h, col, hole), { a, t: tg });
}
// Какой непрозрачности g держаться поиску внутри дыры: без этого на краю вырезанной фигуры часто оставалась «выкушенная» дырка.
// Непрозрачность с краёв дыры плавно продолжается внутрь (гармоническая интерполяция f), но не через границу из silhouette (t): фигура
// остаётся фигурой, пустота пустотой, а мягкая тень — тенью. Начинаем с уровня грубее (prev) — поэтому хватает немногих проходов.
function outline(L, prev) {
  const { w, h, hole, a, t } = L, f = L.f = Float32Array.from(a), H = [], sure = (i) => t[i] === 1 || t[i] === 2, kind = (i) => (hole[i] ? t[i] : a[i] > 127 ? 2 : 1);
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) if (hole[i]) {
    const p = prev ? prev.f[Math.min(prev.h - 1, y >> 1) * prev.w + Math.min(prev.w - 1, x >> 1)] : 128, my = sure(i), to = (j) => (my && kind(j) !== t[i] ? i : j);
    f[i] = my && (!prev || p > 127 !== (t[i] === 2)) ? (t[i] === 2 ? 255 : 0) : p;
    H.push(i, x > 0 ? to(i - 1) : i, x < w - 1 ? to(i + 1) : i, y > 0 ? to(i - w) : i, y < h - 1 ? to(i + w) : i);
  }
  for (let it = prev ? 30 : 100; it; it--) for (let q = 0; q < H.length; q += 5) f[H[q]] += ((f[H[q + 1]] + f[H[q + 2]] + f[H[q + 3]] + f[H[q + 4]]) * 0.25 - f[H[q]]) * 1.6;
  L.g = f.slice(); for (let q = 0; q < H.length; q += 5) { const i = H[q]; if (t[i] !== 4 && !sure(i)) L.g[i] = f[i] > 127 ? 255 : 0; }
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
// Силуэт вырезанной фигуры внутри дыры: её край продолжается с обеих сторон по своему направлению. Мазок поперёк руки — рука идёт
// дальше, поперёк просвета — просвет остаётся, на кончике пальца — палец закругляется. Обходим дыру по контуру, находим места, где
// фигура сменяется прозрачным, соединяем их попарно с наименьшим изломом (линии не пересекаются) или выводим за край кадра.
// Ответ для точек дыры: 1 — прозрачно, 2 — фигура, 3 — непонятно (решает сам поиск), 4 — край мягкий, растушёванный (границы нет, непрозрачность
// просто продолжается плавно), 0 — вокруг дыры всё одинаковое.
function silhouette(w, h, hole, al) {
  const N = w * h, id = new Int32Array(N), been = new Uint8Array(N), out = new Uint8Array(N), was = new Int32Array(N), open = [0], DX = [1, 0, -1, 0], DY = [0, 1, 0, -1]; let n = 0;
  const near = (i, r, f) => { const x = i % w, y = (i / w) | 0; for (let b = Math.max(0, y - r); b <= Math.min(h - 1, y + r); b++) for (let a = Math.max(0, x - r); a <= Math.min(w - 1, x + r); a++) f(b * w + a); };
  let ramp = 0; const mean = (i) => { let s = 0, c = 0, lo = 255, hi = 0; near(i, 3, (j) => { if (!hole[j]) { const v = al[j]; s += v; c++; if (v < lo) lo = v; if (v > hi) hi = v; } }); ramp = hi - lo; return s / c; }; // среднее вокруг точки: волоски — не край; ramp — перепад там
  const bald = {}, shave = (r) => { // фигура без волосков: только то, что покрывается видными кружками радиуса r без прозрачных точек
    if (bald[r]) return bald[r];
    const dist = (D) => { // до ближайшей точки, где 0
      for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) { let d = D[i]; if (x) d = Math.min(d, D[i - 1] + 1); if (y) { d = Math.min(d, D[i - w] + 1); if (x) d = Math.min(d, D[i - w - 1] + 1.41); if (x < w - 1) d = Math.min(d, D[i - w + 1] + 1.41); } D[i] = d; }
      for (let y = h - 1, i = N - 1; y >= 0; y--) for (let x = w - 1; x >= 0; x--, i--) { let d = D[i]; if (x < w - 1) d = Math.min(d, D[i + 1] + 1); if (y < h - 1) { d = Math.min(d, D[i + w] + 1); if (x) d = Math.min(d, D[i + w - 1] + 1.41); if (x < w - 1) d = Math.min(d, D[i + w + 1] + 1.41); } D[i] = d; }
      return D;
    };
    const F = new Float32Array(N), C = new Float32Array(N); for (let i = 0; i < N; i++) F[i] = hole[i] || al[i] > 127 ? 99 : 0; dist(F); for (let i = 0; i < N; i++) C[i] = !hole[i] && F[i] > r ? 0 : 99; dist(C);
    const B = bald[r] = new Uint8Array(N); for (let i = 0; i < N; i++) if (C[i] < r) B[i] = 255; return B;
  };
  for (let i0 = 0; i0 < N; i0++) if (hole[i0] && !id[i0]) {
    const pix = [i0]; id[i0] = ++n; for (let k = 0; k < pix.length; k++) near(pix[k], 1, (j) => { if (hole[j] && !id[j]) { id[j] = n; pix.push(j); } }); // связная часть дыры
    // контуры по часовой стрелке — внешний и вокруг островков: точка дыры i, точка снаружи o и что там (v — в ней самой, c — вокруг неё: 1, 2; c = 0 — край кадра), конец шага x, y
    const inn = (x, y, d) => { const a = x - (d === 1 || d === 2 ? 1 : 0), b = y - (d > 1 ? 1 : 0); return a >= 0 && b >= 0 && a < w && b < h && id[b * w + a] === n ? b * w + a : -1; };
    // под мазком видно, что там было, — фигура вместе с предметом (al > 127) или пусто; was — номер связного куска, open — пустота, которая продолжается и снаружи
    for (const p of pix) if (!was[p]) {
      const m = open.length, f = al[p] > 127, Q = [p]; was[p] = m; open.push(0); for (const q of Q) { const X = q % w, Y = (q / w) | 0; for (let e = 0; e < 4; e++) { const a = X + DX[e], b = Y + DY[e], j = b * w + a; if (a < 0 || b < 0 || a >= w || b >= h || al[j] > 127 !== f) continue; if (!hole[j]) { if (!f) open[m] = 1; } else if (!was[j]) { was[j] = m; Q.push(j); } } }
    }
    const rings = []; let soft = 0, half = 0, all = 0;
    for (const p of pix) for (let d0 = 0; d0 < 4; d0++) {
      const X = p % w, Y = (p / w) | 0, a0 = X + DX[(d0 + 3) & 3], b0 = Y + DY[(d0 + 3) & 3]; if (been[p] & (1 << d0) || (a0 >= 0 && b0 >= 0 && a0 < w && b0 < h && id[b0 * w + a0] === n)) continue;
      const E = [], x0 = X + (d0 === 1 || d0 === 2 ? 1 : 0), y0 = Y + (d0 > 1 ? 1 : 0); let x = x0, y = y0, d = d0;
      do {
        const a = x - (d > 1 ? 1 : 0), b = y - (d === 0 || d === 3 ? 1 : 0), i = inn(x, y, d), o = a < 0 || b < 0 || a >= w || b >= h ? -1 : b * w + a, v = o < 0 ? -1 : al[o], c = o < 0 ? 0 : mean(o) > 127 ? 2 : 1;
        if (c) { all++; if (v > 20 && v < 235) { half++; if (ramp > 8) soft++; } } // ровное полупрозрачное — не мягкий край
        been[i] |= 1 << d; x += DX[d]; y += DY[d]; E.push({ i, o, c, x, y, v: v > 127 ? 2 : 1 }); d = [d + 3, d, d + 1].find((e) => inn(x, y, e & 3) >= 0) & 3;
      } while (x !== x0 || y !== y0 || d !== d0);
      rings.push(E);
    }
    if (soft > all / 2) { for (const i of pix) out[i] = 4; continue; }
    // T — места, где край фигуры входит в дыру; spans — куски вдоль края кадра и меняется ли на них фигура (odd)
    const T = [], spans = [], scan = () => { T.length = spans.length = 0; for (const E of rings) {
      const M = E.length, runs = () => { const l = []; for (let k = 0; k < M; k++) if (E[k].c !== E[(k + 1) % M].c) l.push(k); return l; }; // концы одинаковых кусков
      let R = runs(); R.forEach((z, q) => { // вокруг пусто, а у самой дыры узкая кромка фигуры (или наоборот) — верим самим точкам
        const a = R[(q + R.length - 1) % R.length], m = (z - a + M) % M; let s = 0; for (let k = 1; k <= m; k++) if (E[(a + k) % M].v !== E[z].c) s++;
        if (E[z].c && s > m * 0.7) { const c = 3 - E[z].c; for (let k = 1; k <= m; k++) E[(a + k) % M].c = c; }
      });
      R = runs();
      const len = (q) => (R[q % R.length] - R[(q + R.length - 1) % R.length] + M) % M; // длина куска, который кончается на R[q]
      R = R.map((k, q) => { // точное место смены — по самим точкам: среднее вокруг сдвинуто, а у края, идущего почти вдоль дыры, — далеко
        const a = E[k].c, b = E[(k + 1) % M].c; if (!a || !b) return k;
        for (let s = 0; s * 2 < M; s++) for (const g of [s, -s]) {
          const j = (k + g + M) % M; if (s * 2 >= len(g > 0 ? q + 1 : q) || E[j].v !== a || E[(j + 1) % M].v !== b) continue;
          for (let z = 1; z <= s; z++) E[(g > 0 ? k + z : k - z + 1 + M) % M].c = g > 0 ? a : b; return j;
        }
        return k;
      });
      R.forEach((k, q) => {
        if (E[k].c && E[(k + 1) % M].c) T.push({ E, k, x: E[k].x, y: E[k].y });
        if (!E[(k + 1) % M].c) { const z = R[(q + 1) % R.length]; spans.push({ E, k, m: (z - k + M) % M, odd: E[k].c !== E[(z + 1) % M].c ? 1 : 0 }); }
      });
    } };
    scan();
    // Густые волоски: граница фигуры вокруг места идёт так плотно, что продолжать её нельзя. Под мазком они срезаются, а продолжается край самой фигуры — без них (A)
    let A = al; const furry = T.filter((t) => { let s = 0, v = 0; near(t.E[t.k].o, 10, (i) => { if (hole[i]) return; v++; const f = al[i] > 127; if (i % w < w - 1 && !hole[i + 1] && al[i + 1] > 127 !== f) s++; if (i + w < N && !hole[i + w] && al[i + w] > 127 !== f) s++; }); return s > v * 0.18 && s > 30; });
    if (furry.length) {
      const at = new Uint8Array(N); A = Float32Array.from(al); // у корней волосы слиплись в пучки — вплотную к ним стрижём сильнее, а тонкая лямка поодаль цела
      for (const t of furry) for (const [r, R] of [[2.4, 40], [4.4, 16]]) { const B = shave(r); near(t.E[t.k].o, R, (i) => { A[i] = Math.min(A[i], B[i]); at[i] = 1; }); }
      for (const E of rings) for (const e of E) if (e.o >= 0 && at[e.o]) e.c = e.v = A[e.o] > 127 ? 2 : 1; scan();
    }
    const side = (i, f) => { const X = i % w, Y = (i / w) | 0; for (let e = 0; e < 4; e++) { const a = X + DX[e], b = Y + DY[e]; if (a >= 0 && b >= 0 && a < w && b < h && id[b * w + a] === n) f(b * w + a); } };
    // Кусок фигуры Q внутри дыры, от которого снаружи видна лишь узкая полоска (в 4 раза меньше его самого): предмет стирают целиком, а не чинят его край
    const lost = (Q) => {
      const s = new Set(); let v = 0; for (const i of Q) been[i] |= 32;
      for (const E of rings) for (const e of E) if (e.o >= 0 && been[e.i] & 32) { if (e.v === 2) { s.add(e.o); v++; } else v--; }
      for (const i of Q) been[i] &= 31; if (!T.length && v < 0) return false; // вокруг пусто — и так ясно
      for (const i of s) { if (s.size * 4 > Q.length) return false; near(i, 1, (j) => { if (!hole[j] && A[j] > 127) s.add(j); }); } return s.size * 4 <= Q.length;
    };
    const votes = new Map(), poll = (dumb = new Set()) => { for (const E of rings) for (const e of E) if (e.c && !dumb.has(e.i)) { const v = votes.get(e.i) || [0, 0, 0]; v[e.c]++; votes.set(e.i, v); } };
    // снаружи с одной стороны фигура, с другой пусто, а границы нет (петля вокруг головы, мазок от края до края кадра) — делим кусок Q посередине
    const split = (Q) => { const F = []; for (const q of Q) { const v = votes.get(q); out[q] = v ? (v[2] >= v[1] ? 2 : 1) : 0; if (v) F.push(q); } const s = new Set(Q); for (const q of F) side(q, (j) => { if (!out[j] && s.has(j)) { out[j] = out[q]; F.push(j); } }); };
    if (!T.length) { // фигура нигде не сменяется пустотой
      poll(); let a = 0, b = 0; for (const v of votes.values()) { a += v[1]; b += v[2]; }
      const c = lost(pix) ? 1 : Math.min(a, b) * 10 > a + b ? 9 : half > all / 4 ? 4 : A !== al ? (a > b ? 1 : 2) : 0; if (c === 9) split(pix); else if (c) for (const i of pix) out[i] = c; continue;
    }
    // направление края у каждой смены — от него самого снаружи дыры внутрь
    const size = Math.sqrt(pix.length), wide = 2 * pix.length / rings.reduce((s, E) => s + E.length, 0), // wide — ширина мазка
       rad = Math.max(18, Math.min(40, size * 0.5));
    const rim = (i) => { // крайняя точка фигуры снаружи дыры → место границы рядом с ней
      if (hole[i] || A[i] <= 127) return null; const X = i % w, Y = (i / w) | 0; let p = 0, q = 0, c = 0;
      for (let e = 0; e < 4; e++) { const a = X + DX[e], b = Y + DY[e], j = b * w + a; if (a >= 0 && b >= 0 && a < w && b < h && !hole[j] && A[j] <= 127) { p += DX[e]; q += DY[e]; c += 2; } }
      return c ? [X + 0.5 + p / c, Y + 0.5 + q / c] : null;
    };
    const bits = new Map(), crumb = (o) => { // снаружи от фигуры видна крошка, и мазок её облегает — это остаток предмета между его проходами: направления у её краёв нет. Вернёт её номер
      if (A[o] <= 127) return 0; const s = new Set([o]); let m = o, c = 0; // s — её точки
      for (const i of s) {
        if (s.size > Math.max(60, 0.3 * wide * wide)) return 0; if (i < m) m = i; const X = i % w, Y = (i / w) | 0;
        for (let e = 0; e < 4; e++) { const a = X + DX[e], b = Y + DY[e], j = b * w + a; if (a < 0 || b < 0 || a >= w || b >= h) continue; if (hole[j]) c += 0.8; else if (A[j] > 127) s.add(j); else c--; }
      }
      bits.set(m + 1, s); return c < 0 ? 0 : m + 1;
    };
    for (const t of T) {
      const seen = new Map(), far = (p) => Math.hypot(p[0] - t.x, p[1] - t.y); let s = -1, m = 6; t.dx = t.dy = 0;
      near(Math.min(h - 1, t.y) * w + Math.min(w - 1, t.x), 5, (i) => { const p = rim(i), r = p ? far(p) : 9; if (r < m) { m = r; s = i; } }); if (s >= 0) seen.set(s, rim(s));
      for (const [i, p] of seen) { // идём по краю от мазка; повернул назад (острая подмышка) — дальше уже другой край; p[2] — самое далёкое место до этой точки
        const top = Math.max(p[2] || 1, far(p)); near(i, 1, (j) => { if (seen.has(j)) return; const g = rim(j), r = g ? far(g) : 99; if (r <= rad && r > top - 1 - 40 / top) { g.push(top); seen.set(j, g); } });
      }
      t.bit = crumb(t.E[t.k].o) || crumb(t.E[(t.k + 1) % t.E.length].o);
      for (let R = rad; !t.bit; R *= 0.75) { // за углом край уже другой: если дальняя половина отрезка смотрит иначе, чем ближняя, берём отрезок короче
        let X = 0, Y = 0, U = 0, V = 0; for (const p of seen.values()) { const r = far(p), x = (t.x - p[0]) / r, y = (t.y - p[1]) / r; if (r > R || r <= R * 0.3) continue; if (r < R * 0.5) { X += x; Y += y; } else { U += x; V += y; } if (r > R * 0.4) { t.dx += x; t.dy += y; } }
        if (R < 11 || X * U + Y * V > Math.hypot(X, Y) * Math.hypot(U, V) * 0.87) break; t.dx = t.dy = 0;
      }
      const l = Math.hypot(t.dx, t.dy) || 1; t.dx /= l; t.dy /= l;
    }
    // пары с наименьшим изломом, без пересечений; у дыры на краю кадра граница может и выйти за него
    // самый крутой разворот стоит как закруглённый кончик: предмет мог кончиться под мазком, и это вероятнее, чем перемычка к соседнему.
    // Длина тоже не бесплатна: иначе щели между пальцами или у подмышек соединялись бы вдоль мазка, сквозь тело
    const turn = (a, b) => { const X = b.x - a.x, Y = b.y - a.y, l = Math.hypot(X, Y) || 1; return Math.min(a.bit && a.bit === b.bit ? 1 : 2, 2 - (a.dx * X + a.dy * Y) / l + (b.dx * X + b.dy * Y) / l) + 0.15 * l / wide; };
    const had = (E, k, f) => { for (let s = 0; s < 5; s++) for (const g of [-s, s + 1]) { const i = E[(k + g + E.length) % E.length].i; if (al[i] > 127 === f) return was[i]; } return 0; };
    for (const a of T) { a.f = had(a.E, a.k, true); a.g = had(a.E, a.k, false); }
    const kin = (a, b) => a.f && a.g && !a.bit && !b.bit && a.f === b.f && a.g === b.g; // под мазком это был один и тот же край
    // плавная кривая между парой; 0.85 — изгиб чуть слабее: направление у пушистого края неточное
    const curve = (a, b) => { const X = b.x - a.x, Y = b.y - a.y, z = Math.hypot(X, Y) * 0.85; return (s) => { const s2 = s * s, s3 = s2 * s, u = s3 - 2 * s2 + s, v = s2 - s3, g = 3 * s2 - 2 * s3; return [a.x + X * g + (a.dx * u + b.dx * v) * z, a.y + Y * g + (a.dy * u + b.dy * v) * z]; }; };
    const before = (a, b) => { // край и раньше шёл примерно по этой кривой: от неё до смены фигуры на пусто — не дальше 0.4 ширины мазка. У торчащего предмета край дальше
      if (!kin(a, b)) return false; const X = b.x - a.x, Y = b.y - a.y, E = a.E, M = E.length, m = (b.k - a.k + M) % M;
      if (E === b.E && a.dx * X + a.dy * Y - b.dx * X - b.dy * Y < 0.5 * Math.hypot(X, Y) && E[((m * 2 < M ? a : b).k + 1) % M].c === 1) return false; // щель кончилась не сама — упёрлась в предмет
      const P = curve(a, b), e = E[(a.k + 1) % M].c === 2 ? 1 : -1, at = (x, y) => { const p = Math.floor(x), q = Math.floor(y); return p < 0 || q < 0 || p >= w || q >= h ? -1 : al[q * w + p] > 127 ? 1 : 0; }; let [x, y] = P(0), ok = 0;
      for (let k = 1; k <= 24; k++) {
        const [X, Y] = P(k / 24), l = Math.hypot(X - x, Y - y) || 1, u = (X + x) / 2, v = (Y + y) / 2, f = at(u, v), g = (f ? -e : e) / l, p = (Y - y) * g, q = (x - X) * g;
        let d = 0; while (d < 0.4 * wide && at(u + p * d, v + q * d) === f) d++; if (d < 0.4 * wide || f < 0) ok++; x = X; y = Y;
      }
      return ok > 19;
    };
    for (const a of T) {
      a.to = T.filter((b) => b !== a && b.E[b.k].c !== a.E[a.k].c).map((b) => ({ b, cost: turn(a, b) - (before(a, b) ? 0.5 : 0) })); // по каждую сторону границы — что-то одно: фигура или пустота
      for (const out of spans) { // ближайшее к направлению края место выхода; если само направление мимо мазка — и поближе к середине
        const E = out.E, M = E.length, z = (q) => { const e = E[(out.k + q) % M]; return a.dx * (e.x - a.x) + a.dy * (e.y - a.y) > 0 ? a.dx * (e.y - a.y) - a.dy * (e.x - a.x) : NaN; }, off = z(1) * z(out.m - 1) < 0 ? 0.02 : 0.08;
        let b = null, cost = 9; for (let q = 1; q < out.m; q++) { const k = (out.k + q) % M, X = E[k].x - a.x, Y = E[k].y - a.y, l = Math.hypot(X, Y) || 1, c = 1.3 - (a.dx * X + a.dy * Y) / l + off * (q / out.m - 0.5) ** 2; if (c < cost) { cost = c; b = { E, k, x: E[k].x, y: E[k].y, dx: -X / l, dy: -Y / l, out }; } }
        if (b) a.to.push({ b, cost: cost + 0.15 * Math.hypot(b.x - a.x, b.y - a.y) / wide });
      }
      a.to.sort((p, q) => p.cost - q.cost); a.low = Math.min(...a.to.map((p) => (p.b.out ? p.cost : p.cost / 2)));
    }
    const inside = (k, a, b) => (a < b ? k > a && k < b : k > a || k < b);
    const free = (l, a, b) => a.E !== b.E || l.every(([c, e]) => c.E !== a.E || e.E !== a.E || inside(c.k, a.k, b.k) === inside(e.k, a.k, b.k)); // ни с кем не пересекается
    const good = (l) => spans.every((s) => l.filter((p) => p[1].out === s).length % 2 === s.odd);
    let best = null, min = 1e9, steps = 0; const go = (left, l, cost) => {
      if (++steps > 5e4 || left.reduce((s, t) => s + t.low, cost) >= min) return; if (!left.length) { if (good(l)) { min = cost; best = l; } return; }
      const a = left[0]; for (const p of a.to) if ((p.b.out || left.includes(p.b)) && free(l, a, p.b)) go(left.filter((t) => t !== a && t !== p.b), l.concat([[a, p.b]]), cost + p.cost);
    };
    go(T, [], 0); if (!best) { for (const i of pix) out[i] = 3; continue; }
    // граница внутри дыры: плавная кривая между парой
    const dumb = new Set(); // точки дыры, у которых соседи снаружи — уже за границей: они не голосуют
    const line = new Map(), mark = (i, r, c) => { if (id[i] !== n) return; const p = line.get(i); if (!p || r < p.r) line.set(i, { r, c }); out[i] = 9; }; // точка границы → чья она
    let f = null, px = 0, py = 0; const put = (X, Y) => { // слева от хода кривой — то, что за сменой, справа — то, что до неё
      const a = Math.floor(X), b = Math.floor(Y), p = a + 0.5 - X, q = b + 0.5 - Y; if (a >= 0 && b >= 0 && a < w && b < h) mark(b * w + a, Math.hypot(p, q), f.E[((X - px) * q - (Y - py) * p < 0 ? f.k + 1 : f.k) % f.E.length].c); px = X; py = Y;
    };
    const here = (X, Y) => { const a = Math.floor(X), b = Math.floor(Y); return a >= 0 && b >= 0 && a < w && b < h && id[b * w + a] === n ? b * w + a : -1; };
    const NEAR = [[0, 0], [2.5, 0], [-2.5, 0], [0, 2.5], [0, -2.5]]; // задеть границу мазка — ещё не выйти из него
    // Мазок вёл вдоль изогнутого края: плавная кривая срезала бы угол и вышла из дыры, а край точно внутри неё. Тогда он идёт вдоль самого мазка —
    // на той доле ширины, на которой вошёл с каждого конца
    const along = (a, b) => {
      const E = a.E, M = E.length, to = (from, till) => { // расстояние до куска контура: S — его ближайшая точка, D — квадрат расстояния до неё
        const S = new Int32Array(N).fill(-1), D = new Int32Array(N), Q = [];
        for (let k = from; k !== till;) { k = (k + 1) % M; const i = E[k].i; if (S[i] < 0) { S[i] = i; Q.push(i); } }
        for (let z = 0; z < Q.length; z++) {
          const i = Q[z], s = S[i], x = i % w, y = (i / w) | 0, sx = s % w, sy = (s / w) | 0;
          for (let e = 0; e < 4; e++) { const X = x + DX[e], Y = y + DY[e], j = Y * w + X; if (X < 0 || Y < 0 || X >= w || Y >= h || id[j] !== n) continue; const v = (X - sx) * (X - sx) + (Y - sy) * (Y - sy); if (S[j] < 0 || v < D[j]) { S[j] = s; D[j] = v; Q.push(j); } }
        }
        return (i) => Math.sqrt(D[i]) + 0.5;
      };
      const A = to(a.k, b.k), B = to(b.k, a.k), part = (i) => A(i) / (A(i) + B(i));
      let [ca, cb] = [a, b].map((t) => { // край вошёл почти вдоль самой границы мазка — он у этой стороны и идёт
        if (!t.dx && !t.dy) return 0.5;
        const p = E[(t.k + 5) % M], q = E[(t.k + M - 5) % M]; let c = (p.x - q.x) * t.dx + (p.y - q.y) * t.dy > 0 === (t === a) ? 0 : 1;
        for (let s = 1; s < 80; s++) { const i = here(t.x + t.dx * s, t.y + t.dy * s); if (i < 0) { if (s > 3) break; continue; } c = part(i); if (s * 2 >= A(i) + B(i)) break; } return c;
      });
      if (kin(a, b)) { // край под мазком виден целиком. Мазок вёл вдоль него (берега почти одной длины, и край не у пустого берега), а не накрыл торчащий предмет — оставляем край, где был: на средней доле ширины с запасом, срезаются только выступы
        const l = []; for (const i of pix) if (was[i] === a.f) side(i, (j) => { if (was[j] === a.g) l.push(part(i)); }); l.sort((p, q) => p - q);
        const c = l[l.length >> 1], m = ((b.k - a.k + M) % M) / M; if (E[(a.k + 1) % M].c === 2 ? c * (1 - m) < m : (1 - c) * m < 1 - m) ca = cb = c + (E[(a.k + 1) % M].c === 2 ? 0.12 : -0.12);
      }
      const S = new Uint8Array(N); for (const i of pix) { const x = i % w + 0.5, y = ((i / w) | 0) + 0.5, p = Math.hypot(x - a.x, y - a.y), q = Math.hypot(x - b.x, y - b.y); S[i] = part(i) * (p + q) < ca * q + cb * p ? 1 : 0; }
      let z = 0; for (const i of pix) side(i, (j) => { if (S[j] !== S[i]) { z++; mark(i, 0.2, E[(a.k + S[i]) % M].c); } });
      if (!z) for (let [k, t] = S[pix[0]] ? [b.k, a.k] : [a.k, b.k]; k !== t;) { k = (k + 1) % M; dumb.add(E[k].i); } // край прошёл по самой границе мазка — вся дыра по одну сторону от него
    };
    for (const [a, b] of best) {
      if (a.bit && a.bit === b.bit) { const s = bits.get(a.bit); for (const E of rings) for (const e of E) if (s.has(e.o)) e.c = 0; continue; } // крошка закрывается сама — её как не было
      const at = curve(a, b), k = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) * 3) + 1, P = []; let miss = 0;
      for (let q = 0; q <= k; q++) { const p = at(q / k); P.push(p); if (q > 6 && q < k - 6 && NEAR.every(([u, v]) => here(p[0] + u, p[1] + v) < 0)) miss++; }
      if (miss > k * 0.1) { if (a.E === b.E) along(a, b); continue; } // между разными контурами — без границы, см. split
      if (A === al) P.forEach(([x, y], q) => { if (q > 3 && q < k - 3 && here(x, y) < 0) near(Math.max(0, Math.min(h - 1, Math.floor(y))) * w + Math.max(0, Math.min(w - 1, Math.floor(x))), 3, (i) => dumb.add(i)); }); // кривая чуть вышла из дыры
      f = a; px = a.x - a.dx; py = a.y - a.dy; for (const p of P) put(...p);
    }
    // граница делит дыру на куски; чей кусок — решает большинство точек снаружи вокруг него
    for (const skip of [dumb, undefined]) { poll(skip); for (const i of votes.keys()) if (!out[i]) { // второй раз — для крошечных кусков, где не голосовал никто
      const Q = [i]; let a = 0, b = 0; out[i] = 9; for (const q of Q) { const v = votes.get(q); if (v) { a += v[1]; b += v[2]; } side(q, (j) => { if (!out[j]) { out[j] = 9; Q.push(j); } }); }
      if (Math.min(a, b) * 4 > a + b) split(Q); else for (const q of Q) out[q] = b >= a ? 2 : 1;
    } }
    const thin = []; for (const [i, p] of line) { let s = 0; side(i, (j) => { if (!line.has(j)) s |= 1 << out[j]; }); thin.push(i, !s || s & 1 << p.c ? p.c : 3 - p.c); } // по обе стороны границы одно и то же — нет и её
    for (let k = 0; k < thin.length; k += 2) out[thin[k]] = thin[k + 1];
    for (const p of pix) if (out[p] === 2 && !(been[p] & 16)) {
      const Q = [p]; been[p] |= 16; for (const q of Q) side(q, (j) => { if (out[j] === 2 && !(been[j] & 16)) { been[j] |= 16; Q.push(j); } }); if (lost(Q)) for (const q of Q) out[q] = 1;
    }
  }
  for (let i = 0; i < N; i++) if (open[was[i]] && out[i] !== 4) out[i] = 1; // удаление ничего не добавляет: где и раньше была пустота, фигуры не будет
  return out;
}
// расстояние между патчами с центрами t и s (по текущей оценке цвета), с ранним выходом
function dist(L, tx, ty, sx, sy, best) {
  const { w, h, col, conf } = L, al = L.g && L.t[ty * w + tx] !== 3 ? L.g : null; let d = 0, n = 0;
  for (let oy = -PR; oy <= PR; oy++) {
    const Ty = ty + oy, Sy = sy + oy; if (Ty < 0 || Ty >= h || Sy < 0 || Sy >= h) continue;
    for (let ox = -PR; ox <= PR; ox++) {
      const Tx = tx + ox, Sx = sx + ox; if (Tx < 0 || Tx >= w || Sx < 0 || Sx >= w) continue;
      const a = (Ty * w + Tx) * 3, b = (Sy * w + Sx) * 3, r = col[a] - col[b], g = col[a + 1] - col[b + 1], bl = col[a + 2] - col[b + 2];
      const cw = conf[Ty * w + Tx]; d += (r * r + g * g + bl * bl) * cw; n += cw;
      if (al) { const e = al[Ty * w + Tx] - al[Sy * w + Sx]; d += e * e * 6 * cw; }
    }
    if (n > 4 && d / n > best) return 1e30;
  }
  return n ? d / n : 1e30;
}
function solveLevel(L, nnf, cost, targets, iters, R) {
  const { w, h, ok, list, a: al, g: sil, t: kind } = L;
  const wrong = (t, s) => !!sil && kind[t] !== 3 && (kind[t] === 1 || kind[t] === 2 ? al[s] > 127 !== (kind[t] === 2) : Math.abs(al[s] - sil[t]) > 127); // по силуэту здесь фигура, а источник прозрачный, или наоборот
  const tryS = (t, tx, ty, s) => {
    if (s < 0 || s >= ok.length || !ok[s] || wrong(t, s)) return;
    const d = dist(L, tx, ty, s % w, (s / w) | 0, cost[t]); if (d < cost[t]) { cost[t] = d; nnf[t] = s; }
  };
  for (const t of targets) cost[t] = wrong(t, nnf[t]) ? 1e30 : dist(L, t % w, (t / w) | 0, nnf[t] % w, (nnf[t] / w) | 0, 1e30);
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
  // прозрачное — «цвет», которого на фото не бывает: край фигуры продолжается, а не заливается чёрным
  let al = null;
  for (let i = 0; i < N; i++) { const a = rgba[i * 4 + 3]; if (a < 255) { al = al || new Float32Array(N).fill(255); al[i] = a; for (let t = 0; t < 3; t++) col[i * 3 + t] = (col[i * 3 + t] * a) / 255 - (255 - a); } }
  const levels = [Object.assign(makeLevel(w, h, col, hole), { a: al, t: al && silhouette(w, h, hole, al) })];
  while (Math.max(levels[0].w, levels[0].h) > 24 && levels.length < 8) levels.unshift(down(levels[0]));
  let nnf = null, prev = null;
  for (let li = 0; li < levels.length; li++) {
    const L = levels[li], targets = []; for (let i = 0; i < L.w * L.h; i++) if (L.hole[i]) targets.push(i);
    const cur = new Int32Array(L.w * L.h).fill(-1), cost = new Float32Array(L.w * L.h); if (al) outline(L, prev);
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
  if (al) { // у узкой полоски чистого источника (без дыры вокруг) нет — берём ближайшую к месту точку нужного вида
    const t = prev.t, rim = [0, [], []], kind = (i) => (al[i] > 127 ? 2 : 1), bad = []; for (let i = 0; i < N; i++) if (hole[i] && (t[i] === 1 || t[i] === 2) && kind(nnf[i]) !== t[i]) bad.push(i);
    if (bad.length) for (let i = 0; i < N; i++) if (!hole[i] && ((i % w && hole[i - 1]) || (i % w < w - 1 && hole[i + 1]) || hole[i - w] || hole[i + w])) rim[kind(i)].push(i);
    for (const i of bad) { let m = 1e9; for (const j of rim[t[i]]) { const r = Math.hypot(j % w - i % w, ((j / w) | 0) - ((i / w) | 0)); if (r < m) { m = r; nnf[i] = j; } } }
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
if (typeof module !== 'undefined') module.exports = { inpaint, silhouette };
