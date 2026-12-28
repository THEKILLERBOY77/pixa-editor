// Удаление, штамп, заплатка и пластика — растровые операции конвейера (дополняют core/render.js).
//
// Удаление {type:'erase', v?, strokes:[{pts,w,neg?}], wand:[{u,v,tol}], person?}. v: 2 — сделано в версии 15 или новее: под
// перспективой мазок растёт вместе с предметом, а палочка ищет дыру на той же копии, что подсвечена (SEEN). У прежних удалений v
// нет, и считаются они как раньше: старые проекты не должны меняться. Точка мазка — [u, v] или [u, v, k]: k — во сколько раз крупнее
// среднего было это место, когда мазок рисовали под перспективой (rmPt в app.js).
//   Маска собирается на общей уменьшенной копии кадра (кисть, волшебная палочка, человек), заливка
//   PatchMatch считается в воркере на участке ≤ 768 px и даёт поле смещений «откуда взять пиксель».
//   Поле не зависит от масштаба: превью и экспорт 48 Мп копируют резкие пиксели самого кадра.
//   Решение асинхронное: пока его нет, превью показывает кадр без удаления, экспорт ждёт (prepare). Если изменилось то, что под
//   готовым удалением (ползунок эффекта, наклон кадра), превью показывает прежнюю заливку, а точную считает, когда правка остановилась.
// Штамп / заплатка {type:'clone', mode:'stamp'|'patch', strokes|poly, d:[du,dv], soft}
//   d — смещение до источника в долях исходника. Заплатка ещё и «лечится»: разница цвета по краю
//   плавно разносится внутрь (мембрана), поэтому кусок вписывается по тону. v: 2 у заплатки — мембрана посчитана до конца.
// Пластика {type:'liquify', strokes:[{tool, pts, r, k}]}
//   Сетка смещений в координатах кадра (512 узлов по длинной стороне) — одна для любого масштаба.
(function (root) {
  'use strict';
  const { Pipeline, OPS, release, spoiled } = root.PXRender, G = root.PXGeom, R = G.R, M = G.M, P3 = G.P3, U = PX.U;
  const WORK = 768; // наибольший участок (px), на котором считается заливка: крупнее — точнее повторяет мелкий узор
  const LOW = 512;  // копия кадра, по которой ищется дыра
  const SEEN = 1024; // …а с палочкой — та же, что подсвечивает выделение на экране: на копии мельче тонкий провод сливается с небом
  const CALM = 250; // сколько мс без новых правок ждём, прежде чем пересчитать готовые удаления (кадры ползунка идут реже — ждём два кадра, но не больше секунды)

  function bil(b, x, y, out) {
    const W = b.w - 1, H = b.h - 1;
    x = x < 0 ? 0 : x > W ? W : x; y = y < 0 ? 0 : y > H ? H : y;
    const x0 = x | 0, y0 = y | 0, x1 = x0 < W ? x0 + 1 : W, y1 = y0 < H ? y0 + 1 : H, fx = x - x0, fy = y - y0, d = b.d;
    const a = (y0 * b.w + x0) * 4, bb = (y0 * b.w + x1) * 4, c = (y1 * b.w + x0) * 4, e = (y1 * b.w + x1) * 4;
    for (let k = 0; k < 3; k++) out[k] = (d[a + k] * (1 - fx) + d[bb + k] * fx) * (1 - fy) + (d[c + k] * (1 - fx) + d[e + k] * fx) * fy;
  }
  const exact = (S, r) => r.w * r.h <= 6e6 && Math.max(r.w, r.h) <= S.gl.maxTex; // участок берётся из кадра точно, крупнее — из уменьшенной копии
  const bufOf = (c) => ({ w: c.width, h: c.height, d: U.ctx(c).getImageData(0, 0, c.width, c.height).data });
  const alphaOf = (c) => PX.ai.maskArray(c);
  // точка исходника (доли) → px полного кадра G
  const toFrame = (S, u, v) => P3.apply(S.info.F, u * S.src.w, v * S.src.h);
  const srcLong = (S) => Math.max(S.src.w, S.src.h);
  // точка палочки за краем кадра
  const beyond = (S, s) => { const [x, y] = toFrame(S, s.u, s.v); return x < 0 || y < 0 || x >= S.info.gw || y >= S.info.gh; };
  // шаги 1…k в ключах конвейера (без фото и масштаба)
  const tailOf = (S, k) => S.opsKeys[k].slice(S.opsKeys[0].length);
  // чьё решение: у уменьшенной копии для миниатюр (of) — самого фото
  const photoOf = (S) => S.src.of || S.src;
  // фото и геометрия кадра: пока обрезки нет, кадр инструмента «Кадр» — тот же самый, и решения годятся
  const geoOf = (S) => S.gk || (S.gk = `${photoOf(S).id}|${S.info.gw}x${S.info.gh}|${S.info.F.join()}`);
  // ключ решения: всё, от чего оно зависит, но не масштаб
  const keyOf = (S, k) => { const m = S.sk || (S.sk = []); return m[k] || (m[k] = geoOf(S) + tailOf(S, k)); };
  // обрезка, наклон или перспектива оставили часть фото за кадром
  const cutOff = (S) => { const g = S.doc.geo || {}, c = g.crop; return !!((c && !S.noCrop && (c.w < 1 || c.h < 1)) || g.straighten || g.persV || g.persH); };
  // штрихи штампа с одним и тем же сдвигом — вместе; заплатка — одна
  function cloneGroups(op) {
    if (op.mode === 'patch') return [{ d: op.d, p: op.poly[0], list: null }];
    const out = []; for (const st of op.strokes || []) { const d = st.d || op.d; if (!d) continue; const g = out.find((x) => x.d[0] === d[0] && x.d[1] === d[1]); if (g) g.list.push(st); else out.push({ d, p: st.pts[0], list: [st] }); }
    return out;
  }
  // шагу нужна маска человека
  const byPerson = (o) => (o.type === 'bg' && !o.mask) || (o.type === 'erase' && !!o.person) || (o.type === 'effect' && !!PX.effects && PX.effects.needs(o) === 'person');
  // само удаление (шаг k), на каком бы кадре и картинке оно ни считалось
  const opKey = (S, k) => photoOf(S).id + S.opsKeys[k].slice(S.opsKeys[k - 1].length);
  const blkKey = (S, k, x, y, B) => `blk|${S.opsKeys[k]}|${x},${y}|${B}`;
  // оставить в кэше не больше max записей, отобранных sel (удаляются самые старые)
  function cacheTrim(map, sel, max) { let n = 0; for (const k of map.keys()) if (sel(k)) n++; for (const k of [...map.keys()]) { if (n <= max) break; if (sel(k)) { map.delete(k); n--; } } }

  // Штрихи кисти в участок rect масштаба S. Мягкий край — три слоя разной ширины. soft не задан — мазки удаления: на уменьшенной
  // копии не тоньше полутора px, иначе крошечный мазок (сделан в тесной обрезке, а её потом расширили) пропал бы. near — под
  // перспективой ширина мазка в каждой точке своя: растёт и сжимается вместе с предметом, иначе его края вернулись бы (только v: 2).
  function strokes(ctx, rect, S, list, soft, near) {
    const Fr = Pipeline.prototype.Fr(rect, S), kk = M.scale(M.mul(M.S(S.sx, S.sy), S.info.A)), long = srcLong(S);
    ctx.lineCap = ctx.lineJoin = 'round';
    const layers = soft ? [[1, 0.34], [1 - 0.45 * soft, 0.34], [1 - 0.9 * soft, 0.34]] : [[1, 1]], min = soft == null ? 1.5 : 0.5;
    const size = ([u, v, k]) => (S.info.persp ? P3.stretch(Fr, u * S.src.w, v * S.src.h) : kk) / (k || 1);
    for (const st of list) {
      const pts = st.pts.map(([u, v]) => P3.apply(Fr, u * S.src.w, v * S.src.h)), w = st.w * long * kk;
      ctx.globalCompositeOperation = st.neg ? 'destination-out' : soft ? 'lighter' : 'source-over';
      for (const [f, a] of layers) {
        ctx.strokeStyle = ctx.fillStyle = `rgba(255,255,255,${st.neg ? 1 : a})`; ctx.lineWidth = Math.max(min, w * f);
        if (near && (S.info.persp || st.pts.some((p) => p[2]))) {
          const ws = st.pts.map((p) => Math.max(min, st.w * long * size(p)));
          pts.forEach((p, i) => { ctx.beginPath(); ctx.arc(p[0], p[1], ws[i] / 2, 0, 7); ctx.fill(); if (i) { ctx.lineWidth = Math.max(ws[i], ws[i - 1]); ctx.beginPath(); ctx.moveTo(pts[i - 1][0], pts[i - 1][1]); ctx.lineTo(p[0], p[1]); ctx.stroke(); } });
          continue;
        }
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
  // Рамка точек pts (доли исходника) с запасом pad в px кадра масштаба S
  function boxOf(S, pts, pad) {
    const F = Pipeline.prototype.Fr({ x: 0, y: 0 }, S); let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (const [u, v] of pts) { const [x, y] = P3.apply(F, u * S.src.w, v * S.src.h); if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    x0 = Math.floor(x0 - pad); y0 = Math.floor(y0 - pad); return { x: x0, y: y0, w: Math.ceil(x1 + pad) - x0, h: Math.ceil(y1 + pad) - y0 };
  }
  const join = (a, b) => { const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y); return { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y }; };
  const cross = (a, b) => { const x = Math.max(a.x, b.x), y = Math.max(a.y, b.y); return { x, y, w: Math.max(0, Math.min(a.x + a.w, b.x + b.w) - x), h: Math.max(0, Math.min(a.y + a.h, b.y + b.h) - y) }; };
  const patchR = (S) => Math.max(1, Math.max(S.GW, S.GH) * 0.003); // радиус мягкого края заплатки, px
  // Где штамп или заплатка вообще что-то меняет, px кадра (запас — толщина мазка или мягкий край)
  function strokeBox(S, list) {
    const kk = M.scale(M.mul(M.S(S.sx, S.sy), S.info.A)) * srcLong(S);
    return list.map((st) => boxOf(S, st.pts, st.w * kk / 2 + 2)).reduce(join);
  }
  function cloneBox(op, S) { if (op.mode === 'patch') return boxOf(S, op.poly, Math.round(patchR(S)) * 2 + 2); const l = (op.strokes || []).filter((st) => st.d || op.d); return l.length ? strokeBox(S, l) : null; }

  /* ---------- решение удаления: из чего складывается точка ---------- */
  // Решение s в масштабе S: клетка ↔ px кадра; [x0, x1) × [y0, y1) — где дыра вообще может быть
  function holeAt(s, S) {
    if (s.from) return holeMoved(s, S);
    const X0 = s.gx * S.GW, Y0 = s.gy * S.GH, q = (s.gw * S.GW) / s.ww, qy = (s.gh * S.GH) / s.wh;
    return { X0, Y0, q, qy,
      x0: Math.max(0, Math.floor(X0), Math.floor(X0 + (s.cx - 0.5) * q) - 1), x1: Math.min(S.GW, Math.ceil(X0 + s.gw * S.GW), Math.ceil(X0 + (s.cx + s.cw + 0.5) * q) + 1),
      y0: Math.max(0, Math.floor(Y0), Math.floor(Y0 + (s.cy - 0.5) * qy) - 1), y1: Math.min(S.GH, Math.ceil(Y0 + s.gh * S.GH), Math.ceil(Y0 + (s.cy + s.ch + 0.5) * qy) + 1) };
  }
  // Решение посчитано при другой геометрии кадра (наклон, перспектива, поворот, обрезка), точного ещё нет — заливка переносится на
  // новое место: Q — px кадра → прежний кадр, B — обратно
  function holeMoved(s, S) {
    const I = s.from, Q = P3.mul(I.F, S.info.Finv), B = P3.mul(S.info.F, I.Finv), q = (s.gw * I.gw) / s.ww, qy = (s.gh * I.gh) / s.wh, X0 = s.gx * I.gw, Y0 = s.gy * I.gh;
    const cs = [[0, 0], [s.cw, 0], [0, s.ch], [s.cw, s.ch]].map(([x, y]) => P3.apply(B, X0 + (s.cx + x) * q, Y0 + (s.cy + y) * qy)), bx = cs.map((p) => p[0] * S.sx), by = cs.map((p) => p[1] * S.sy);
    return { X0, Y0, q, qy, Q, B, sx: S.sx, sy: S.sy, x0: Math.max(0, Math.floor(Math.min(...bx)) - 1), x1: Math.min(S.GW, Math.ceil(Math.max(...bx)) + 1), y0: Math.max(0, Math.floor(Math.min(...by)) - 1), y1: Math.min(S.GH, Math.ceil(Math.max(...by)) + 1) };
  }
  const HOLE = 0.004; // меньший вес дыры — точка не меняется
  // Точки кадра (px, py), cnt штук, после удаления s (H — holeAt). mm — вес дыры в точке; сама дыра — смесь (по весам соседних
  // клеток решения) копий кадра со сдвигами этих клеток: откуда — xs, ys, вес — wt, номер точки — pi. Вернёт число копий.
  // Сдвиг округляется до целого px: копия точная, без пересэмплирования.
  function mix(s, H, px, py, cnt, mm, xs, ys, wt, pi) {
    if (H.Q) return mixMoved(s, H, px, py, cnt, mm, xs, ys, wt, pi);
    const { ww, wh, cx, cy, cw, ch, offs, soft } = s, { X0, Y0, q, qy } = H, cs = new Int32Array(4), ws = new Float32Array(4); let n = 0;
    for (let p = 0; p < cnt; p++) {
      const X = px[p], Y = py[p]; mm[p] = 0;
      const wy = (Y + 0.5 - Y0) / qy - 0.5, y0 = Math.max(0, Math.min(wh - 1, Math.floor(wy))), y1 = Math.min(wh - 1, y0 + 1); if (y0 < cy || y1 >= cy + ch) continue;
      const wx = (X + 0.5 - X0) / q - 0.5, x0 = Math.max(0, Math.min(ww - 1, Math.floor(wx))), x1 = Math.min(ww - 1, x0 + 1); if (x0 < cx || x1 >= cx + cw) continue;
      const fy = Math.min(1, Math.max(0, wy - y0)), fx = Math.min(1, Math.max(0, wx - x0)), a = (y0 - cy) * cw - cx, b = (y1 - cy) * cw - cx;
      cs[0] = a + x0; cs[1] = a + x1; cs[2] = b + x0; cs[3] = b + x1;
      ws[0] = (1 - fx) * (1 - fy); ws[1] = fx * (1 - fy); ws[2] = (1 - fx) * fy; ws[3] = fx * fy;
      const m = (soft[cs[0]] * ws[0] + soft[cs[1]] * ws[1] + soft[cs[2]] * ws[2] + soft[cs[3]] * ws[3]) / 255; if (m < HOLE) continue;
      mm[p] = m; const n0 = n;
      for (let t = 0; t < 4; t++) {
        if (ws[t] <= 0) continue;
        const sx = X + Math.round(offs[cs[t] * 2] * q), sy = Y + Math.round(offs[cs[t] * 2 + 1] * qy);
        let j = n0; while (j < n && (xs[j] !== sx || ys[j] !== sy)) j++;
        if (j < n) wt[j] += ws[t]; else { xs[n] = sx; ys[n] = sy; wt[n] = ws[t]; pi[n] = p; n++; }
      }
    }
    return n;
  }
  // То же для перенесённой заливки (holeMoved). Это вид на время правки, поэтому проще точного: одна копия на точку, без смеси соседних
  function mixMoved(s, H, px, py, cnt, mm, xs, ys, wt, pi) {
    const { cx, cy, cw, ch, offs, soft } = s, { X0, Y0, q, qy, Q, B, sx, sy } = H; let n = 0;
    for (let p = 0; p < cnt; p++) {
      mm[p] = 0; const [a, b] = P3.apply(Q, (px[p] + 0.5) / sx, (py[p] + 0.5) / sy), wx = (a - X0) / q - 0.5 - cx, wy = (b - Y0) / qy - 0.5 - cy, c0 = Math.floor(wx), r0 = Math.floor(wy);
      if (!(c0 >= 0 && r0 >= 0 && c0 + 1 < cw && r0 + 1 < ch)) continue;
      const fx = wx - c0, fy = wy - r0, i = r0 * cw + c0, m = ((soft[i] * (1 - fx) + soft[i + 1] * fx) * (1 - fy) + (soft[i + cw] * (1 - fx) + soft[i + cw + 1] * fx) * fy) / 255; if (m < HOLE) continue;
      const o = (i + (fx > 0.5 ? 1 : 0) + (fy > 0.5 ? cw : 0)) * 2, [u, v] = P3.apply(B, a + offs[o] * q, b + offs[o + 1] * qy);
      mm[p] = m; xs[n] = Math.floor(u * sx); ys[n] = Math.floor(v * sy); wt[n] = 1; pi[n++] = p;
    }
    return n;
  }
  // Копии (rgb с места at) сложить по весам в цвет точек дыры
  function gather(acc, cnt, n, rgb, at, wt, pi) {
    acc.fill(0, 0, cnt * 3);
    for (let j = 0, o = at * 3; j < n; j++, o += 3) { const p = pi[j] * 3, w = wt[j]; acc[p] += rgb[o] * w; acc[p + 1] += rgb[o + 1] * w; acc[p + 2] += rgb[o + 2] * w; }
  }
  // точка картинки d (с места o) → rgb[i…]; ch — см. pixelsAt
  function take(d, o, rgb, i, ch) {
    if (!ch) { rgb[i] = d[o]; rgb[i + 1] = d[o + 1]; rgb[i + 2] = d[o + 2]; return; }
    const a = d[o + 3]; if (ch === 2) { rgb[i] = rgb[i + 1] = rgb[i + 2] = a; return; }
    rgb[i] = (d[o] * a) / 255; rgb[i + 1] = (d[o + 1] * a) / 255; rgb[i + 2] = (d[o + 2] * a) / 255;
  }
  // Положить заливку на точку od[i…] с весом m: acc[a…] — цвет; у кадра с прозрачностью (al) — цвет, умноженный на непрозрачность al[a]
  function lay(od, i, acc, a, m, al) {
    if (!al) { od[i] += (acc[a] - od[i]) * m; od[i + 1] += (acc[a + 1] - od[i + 1]) * m; od[i + 2] += (acc[a + 2] - od[i + 2]) * m; return; }
    const w = (od[i + 3] / 255) * (1 - m), A = (al[a] / 255) * m + w; if (A < 0.002) { od[i] = od[i + 1] = od[i + 2] = od[i + 3] = 0; return; }
    for (let t = 0; t < 3; t++) od[i + t] = (acc[a + t] * m + od[i + t] * w) / A; od[i + 3] = A * 255;
  }
  // Удаления, штампы и заплатки, идущие подряд (шаги j+1…k), на участке rect: все на одном холсте — кадр после каждого никому не
  // нужен. Пиксели для заливки берутся из-под стопки: если точка внутри участка — из него же (base), иначе — pixelsAt сам досчитает.
  // Маленький участок (общая копия, рабочий участок удаления) помним: новое удаление не пересчитывает всё, что под стопкой.
  function run(P, rect, j, k, S) {
    const w = rect.w, h = rect.h, key = !S.cache && w * h <= 1.1e6 ? `base|${S.opsKeys[j]}|${R.key(rect)}` : null, reg = P.regCache || (P.regCache = new Map()), had = key && reg.get(key);
    let c = null, d = null, out = null;
    if (had) { d = had.d; reg.delete(key); reg.set(key, had); } else c = P.stage(rect, j, S);
    const px = () => { if (!d) { d = U.ctx(c).getImageData(0, 0, w, h).data; if (key) { reg.set(key, { d }); cacheTrim(reg, (q) => q.startsWith('base|'), 4); } } return d; };
    const own = () => { if (!out) { out = U.canvas(w, h); const x = U.ctx(out); if (S.cache) x.drawImage(c, 0, 0); else x.putImageData(new ImageData(px(), w, h), 0, 0); } return out; };
    const base = S.cache ? null : { k: j, r: rect, px };
    for (let i = j + 1; i <= k; i++) { const op = S.ops[i - 1]; if (op.type === 'erase') P.applyRemoval(own, op, i, rect, S, base); else P.applyClone(own, op, i, rect, S, base); }
    if (!out) return c || own();
    if (c && !S.cache) release(c);
    return out;
  }

  // Волшебная палочка: заливка по цвету и связности от точки (x, y) буфера b. Прозрачное — «темнее чёрного», как и при поиске
  // похожих мест: чёрный предмет с ним не сливается. Точка на прозрачном ничего не выделяет.
  function flood(b, x, y, tol, m) {
    x = Math.round(x); y = Math.round(y); if (x < 0 || y < 0 || x >= b.w || y >= b.h) return;
    const d = b.d, s = (y * b.w + x) * 4; if (d[s + 3] < 8) return;
    const val = (q, t) => { const a = d[q + 3]; return a === 255 ? d[q + t] : (d[q + t] * a) / 255 - (255 - a); }, r0 = val(s, 0), g0 = val(s, 1), b0 = val(s, 2), t2 = (tol * 255 * 1.2) ** 2, seen = new Uint8Array(b.w * b.h), st = [y * b.w + x];
    seen[st[0]] = 1;
    while (st.length) {
      const i = st.pop(), px = i % b.w, py = (i / b.w) | 0; m[i] = 255;
      const nb = [px > 0 ? i - 1 : -1, px < b.w - 1 ? i + 1 : -1, py > 0 ? i - b.w : -1, py < b.h - 1 ? i + b.w : -1];
      for (const j of nb) { if (j < 0 || seen[j]) continue; seen[j] = 1; const q = j * 4, dr = val(q, 0) - r0, dg = val(q, 1) - g0, db = val(q, 2) - b0; if (dr * dr + dg * dg + db * db <= t2) st.push(j); }
    }
  }
  // Палочка s, чья точка за кадром: выделение на копии целого фото wide → маска m копии S
  function floodWide(wide, S, s, tol, m) {
    const N = wide.S, m2 = new Uint8Array(N.GW * N.GH), [X, Y] = toFrame(N, s.u, s.v), T = P3.mul(N.info.F, S.info.Finv); flood(wide.buf, X * N.sx, Y * N.sy, tol, m2);
    for (let y = 0, i = 0; y < S.GH; y++) for (let x = 0; x < S.GW; x++, i++) { const [a, b] = P3.apply(T, (x + 0.5) / S.sx, (y + 0.5) / S.sy), u = Math.floor(a * N.sx), v = Math.floor(b * N.sy); if (u >= 0 && v >= 0 && u < N.GW && v < N.GH && m2[v * N.GW + u]) m[i] = 255; }
  }
  // Прямые сквозь дыру (провод, шов плитки, кромка, горизонт). PatchMatch на рабочем участке тонкую линию часто
  // обрывает: там она шириной 1–2 px. Ищем прямые с опорой по обе стороны дыры (Хаф по краям в кольце вокруг неё)
  // и вдоль каждой переписываем сдвиги: клетки полосы ±2.5 px берут пиксели с той же прямой снаружи дыры —
  // на экспорте это точная копия линии в полном разрешении.
  function findLines(rgba, hole, w, h) {
    const N = w * h, RING = 10, g = new Float32Array(N);
    for (let i = 0; i < N; i++) { const a = rgba[i * 4 + 3], v = rgba[i * 4] * 0.299 + rgba[i * 4 + 1] * 0.587 + rgba[i * 4 + 2] * 0.114; g[i] = a < 255 ? (v * a) / 255 - (255 - a) : v; } // прозрачное — темнее чёрного, как в воркере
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
  // al — непрозрачность участка (или null): что в дыре фигура, а что пусто, решил воркер; прямая, принятая за слегка круглый край, его не режет.
  function applyLines({ lines, hole, near, edgeAt }, offs, w, h, qx, qy, al) {
    const same = (i, dx, dy) => !al || Math.abs(al[i + Math.round(dy) * w + Math.round(dx)] - al[i + Math.round(offs[i * 2 + 1]) * w + Math.round(offs[i * 2])]) < 128;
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
        const [dx, dy] = outside(x + v[0], y + v[1]) ? v : [best * l.ux, best * l.uy]; if (same(i, dx, dy)) { offs[i * 2] = dx; offs[i * 2 + 1] = dy; }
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
      r = G.R.clamp(r, S.GW, S.GH);
      if (!S.cache && exact(S, r)) {
        const key = `reg|${S.opsKeys[k]}|${R.key(r)}`; this.regCache = this.regCache || new Map();
        let v = this.regCache.get(key);
        if (!v) { const c = this.stage(r, k, S); v = { buf: bufOf(c), x: r.x, y: r.y, f: 1 }; release(c); this.regCache.set(key, v); cacheTrim(this.regCache, (kk) => kk.startsWith('reg|'), 3); }
        return v;
      }
      const v = this.level(S, k, S.cache ? 1e9 : Math.min(4000, S.gl.maxTex)); return { buf: v.buf, x: 0, y: 0, f: v.S.GW / S.GW };
    },
    // То же холстом (расчёт эффекта на видеочипе); own — холст отдаётся насовсем
    regionCv(S, k, r) {
      r = G.R.clamp(r, S.GW, S.GH);
      if (!S.cache && exact(S, r)) return { c: this.stage(r, k, S), x: r.x, y: r.y, f: 1, own: true };
      const v = this.level(S, k, S.cache ? 1e9 : Math.min(4000, S.gl.maxTex)); return { c: v.c, x: 0, y: 0, f: v.S.GW / S.GW };
    },
    // Точные пиксели кадра масштаба S после первых k операций в точках (xs[i], ys[i]) (целые px кадра) → rgb[3i…].
    // Превью — из кэша всего кадра. Экспорт — блоками ≤ 1024², и только теми, куда реально попали точки:
    // заливка удаления и штамп берут резкие пиксели полного кадра, а не его уменьшенную копию (48 Мп — тоже).
    // base — уже посчитанный участок кадра после base.k шагов (см. run): точки внутри него берутся оттуда.
    // ch — для кадра с прозрачностью: 1 — цвет, умноженный на непрозрачность, 2 — сама непрозрачность (во всех трёх каналах).
    pixelsAt(S, k, xs, ys, n, rgb, base, ch) {
      const GW = S.GW, GH = S.GH;
      for (let i = 0; i < n; i++) { const x = xs[i], y = ys[i]; xs[i] = x < 0 ? 0 : x >= GW ? GW - 1 : x; ys[i] = y < 0 ? 0 : y >= GH ? GH - 1 : y; }
      // Удаления подряд: точка вне дыры такая же, как под ней, а в дыре — смесь точек под ней. Спускаемся сразу до картинки под
      // всеми удалениями: считать кадр после каждого из них нельзя — на два десятка точечных удалений уходили бы минуты.
      // Штамп и заплатку, на которые не попала ни одна точка, пропускаем.
      const hits = (b) => { let c = 0; for (let i = 0; i < n; i++) if (xs[i] >= b.x0 && xs[i] < b.x1 && ys[i] >= b.y0 && ys[i] < b.y1) c++; return c; };
      for (; k > 0 && !(base && base.k === k); k--) {
        const op = S.ops[k - 1];
        if (op.type === 'clone') { const b = cloneBox(op, S); if (b && hits({ x0: b.x, y0: b.y, x1: b.x + b.w, y1: b.y + b.h })) break; continue; }
        if (op.type !== 'erase') break;
        const sol = this.removalFor(op, k, S); if (!sol || sol.empty) continue;
        const H = holeAt(sol, S), c = hits(H); if (!c) continue;
        if (c > 65536 && n > 65536) { // большую дыру — по частям: на каждом уровне стопки свои буферы
          for (let a = 0; a < n; a += 65536) { const b = Math.min(n, a + 65536); this.pixelsAt(S, k, xs.subarray(a, b), ys.subarray(a, b), b - a, rgb.subarray(a * 3, b * 3), base, ch); }
          return;
        }
        const at = new Int32Array(c), px = new Int32Array(c), py = new Int32Array(c), mm = new Float32Array(c), x2 = new Int32Array(c * 4), y2 = new Int32Array(c * 4), wt = new Float32Array(c * 4), pi = new Int32Array(c * 4);
        for (let i = 0, j = 0; i < n; i++) if (xs[i] >= H.x0 && xs[i] < H.x1 && ys[i] >= H.y0 && ys[i] < H.y1) { at[j] = i; px[j] = xs[i]; py[j++] = ys[i]; }
        const m = mix(sol, H, px, py, c, mm, x2, y2, wt, pi); if (!m) continue;
        // ниже по стопке нужны сами точки (кроме тех, что закрыты дырой целиком) и копии, из которых складывается дыра
        const full = new Uint8Array(n); for (let p = 0; p < c; p++) if (mm[p] > 0.99999) full[at[p]] = 1;
        let nb = 0; for (let i = 0; i < n; i++) if (!full[i]) nb++;
        const N = nb + m, X = new Int32Array(N), Y = new Int32Array(N), C = new Uint8ClampedArray(N * 3);
        for (let i = 0, j = 0; i < n; i++) if (!full[i]) { X[j] = xs[i]; Y[j++] = ys[i]; }
        X.set(x2.subarray(0, m), nb); Y.set(y2.subarray(0, m), nb);
        this[sol.from ? 'pixelsWide' : 'pixelsAt'](S, k - 1, X, Y, N, C, base, ch);
        for (let i = 0, j = 0; i < n; i++) { const o = i * 3; if (full[i]) rgb[o] = rgb[o + 1] = rgb[o + 2] = 0; else { rgb[o] = C[j]; rgb[o + 1] = C[j + 1]; rgb[o + 2] = C[j + 2]; j += 3; } }
        const acc = new Float32Array(c * 3); gather(acc, c, m, C, nb, wt, pi);
        for (let p = 0; p < c; p++) { const w = mm[p]; if (w < HOLE) continue; const o = at[p] * 3, a = p * 3; rgb[o] += (acc[a] - rgb[o]) * w; rgb[o + 1] += (acc[a + 1] - rgb[o + 1]) * w; rgb[o + 2] += (acc[a + 2] - rgb[o + 2]) * w; }
        return;
      }
      if (S.cache) { const b = this.level(S, k, 1e9).buf, d = b.d; for (let i = 0; i < n; i++) take(d, (ys[i] * b.w + xs[i]) * 4, rgb, i * 3, ch); return; }
      if (base && base.k === k) {
        const r = base.r, d = base.px(), out = []; for (let i = 0; i < n; i++) { const x = xs[i] - r.x, y = ys[i] - r.y; if (x < 0 || y < 0 || x >= r.w || y >= r.h) { out.push(i); continue; } take(d, (y * r.w + x) * 4, rgb, i * 3, ch); }
        const m = out.length; if (!m) return;
        const X = new Int32Array(m), Y = new Int32Array(m), C = new Uint8ClampedArray(m * 3); for (let j = 0; j < m; j++) { X[j] = xs[out[j]]; Y[j] = ys[out[j]]; }
        this.pixelsAt(S, k, X, Y, m, C, null, ch); for (let j = 0; j < m; j++) { const o = out[j] * 3; rgb[o] = C[j * 3]; rgb[o + 1] = C[j * 3 + 1]; rgb[o + 2] = C[j * 3 + 2]; }
        return;
      }
      // Точек горстка (точечное удаление) — блоки мелкие: незачем считать ради них мегапиксельные
      const nq = Math.ceil(GW / 256), seen = new Uint8Array(nq * Math.ceil(GH / 256)), bigs = new Set(); let few = 0; for (let i = 0; i < n; i++) { const x = xs[i] >> 8, y = ys[i] >> 8, b = y * nq + x; if (!seen[b]) { seen[b] = 1; few++; bigs.add((y >> 2) * nq + (x >> 2)); } }
      const B = few * 2.5 <= bigs.size * 16 ? 256 : 1024, nbx = Math.ceil(GW / B), nb = nbx * Math.ceil(GH / B), cnt = new Int32Array(nb + 1), bid = new Int32Array(n);
      for (let i = 0; i < n; i++) { const b = ((ys[i] / B) | 0) * nbx + ((xs[i] / B) | 0); bid[i] = b; cnt[b + 1]++; }
      for (let b = 0; b < nb; b++) cnt[b + 1] += cnt[b];
      const ord = new Int32Array(n), pos = cnt.slice(0, nb); for (let i = 0; i < n; i++) ord[pos[bid[i]]++] = i;
      for (let b = 0; b < nb; b++) {
        if (cnt[b] === cnt[b + 1]) continue;
        const bx = (b % nbx) * B, by = ((b / nbx) | 0) * B, blk = this.blockAt(S, k, bx, by, B), d = blk.d, w = blk.w;
        for (let j = cnt[b]; j < cnt[b + 1]; j++) { const i = ord[j]; take(d, ((ys[i] - by) * w + (xs[i] - bx)) * 4, rgb, i * 3, ch); }
      }
    },
    // Блок B×B кадра (после k операций) для pixelsAt; держим последние 48 МБ, кэш чистится в конце экспорта
    blockAt(S, k, bx, by, B) {
      const key = blkKey(S, k, bx, by, B); this.regCache = this.regCache || new Map();
      let v = this.regCache.get(key);
      if (v) { this.regCache.delete(key); this.regCache.set(key, v); return v; }
      const r = { x: bx, y: by, w: Math.min(B, S.GW - bx), h: Math.min(B, S.GH - by) }, c = this.stage(r, k, S);
      v = { k, x: bx, y: by, w: r.w, h: r.h, d: U.ctx(c).getImageData(0, 0, r.w, r.h).data }; release(c); this.regCache.set(key, v);
      let sum = 0; for (const b of this.regCache.values()) if (b.k != null) sum += b.d.length; for (const [q, b] of [...this.regCache]) { if (sum <= 48e6) break; if (b.k != null && q !== key) { this.regCache.delete(q); sum -= b.d.length; } }
      return v;
    },
    // Готовый участок rect после k шагов, если он есть (превью — в кэше, экспорт — блок): стопка штампов считается от него, а не с начала
    readyAt(rect, k, S) {
      if (S.cache) return this.cache.has(`${S.opsKeys[k]}|${R.key(rect)}`);
      if (this.regCache) for (const [key, b] of this.regCache) if (b.k === k && b.x === rect.x && b.y === rect.y && b.w === rect.w && b.h === rect.h && key.startsWith(blkKey(S, k, b.x, b.y, ''))) return b;
      return null;
    },

    /* ---------- удаление ---------- */
    // маска удаления на всём кадре уменьшенной копии v (кисть + палочка + человек − ластик маски); wide — копия целого фото
    removalMaskLow(op, v, wide) {
      const S2 = v.S, W = S2.GW, H = S2.GH, whole = { x: 0, y: 0, w: W, h: H };
      const c = U.canvas(W, H), x = c.getContext('2d', { willReadFrequently: true });
      strokes(x, whole, S2, (op.strokes || []).filter((s) => !s.neg), null, op.v > 1);
      const m = alphaOf(c); release(c);
      for (let i = 0; i < m.length; i++) m[i] = m[i] > 40 ? 255 : 0;
      const k2 = S2.sx;
      for (const s of op.wand || []) {
        const tol = s.tol == null ? 0.25 : s.tol; if (wide && beyond(S2, s)) { floodWide(wide, S2, s, tol, m); continue; }
        const [X, Y] = toFrame(S2, s.u, s.v); flood(v.buf, X * k2, Y * S2.sy, tol, m);
      }
      if (op.person) { const pa = this.personArr(whole, S2); if (pa) for (let i = 0; i < m.length; i++) if (pa[i] > 127) m[i] = 255; }
      const neg = (op.strokes || []).filter((s) => s.neg);
      if (neg.length) { const n = U.canvas(W, H), nx = n.getContext('2d', { willReadFrequently: true }); strokes(nx, whole, S2, neg.map((s) => Object.assign({}, s, { neg: false })), null, op.v > 1); const a = alphaOf(n); release(n); for (let i = 0; i < m.length; i++) if (a[i] > 40) m[i] = 0; }
      return { m, W, H };
    },
    async computeRemoval(op, k, S) {
      // Масштабы и пиксели — всегда одни и те же (копия для экрана, не полный кадр): решение не зависит от того, кто спросил первым — превью или сохранение
      const at = (s) => Object.assign(this.makeS(S.doc, S.src, S.analysis, s, { gl: S.gl, noCrop: S.noCrop }), { ops: S.ops });
      const wand = !!(op.wand && op.wand.length), low = wand && op.v > 1 ? SEEN : LOW, Sl = at(Math.min(1, low / Math.max(S.info.gw, S.info.gh))), v = wand ? this.level(Sl, k - 1, low) : { S: Sl }; // сама картинка нужна только палочке
      let wide = null; // точка касания ушла за кадр (обрезка, наклон, перспектива) — выделение ищем на целом фото, иначе остаток предмета вернулся бы
      if (wand && op.wand.some((s) => beyond(S, s))) {
        v.buf; // пиксели копии берём сейчас: удаление, досчитанное ниже, выбросит её вместе с холстом
        const Sn = this.whole(at(S.src.ps)).S; this.hold('целое фото', Sn);
        try { await this.prepare(Sn, k - 1); wide = this.level(Sn, k - 1, low); wide.buf; } finally { this.hold('целое фото', null); }
      }
      const { m, W, H } = this.removalMaskLow(op, v, wide);
      let x0 = W, y0 = H, x1 = -1, y1 = -1, area = 0;
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (m[y * W + x]) { area++; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
      if (x1 < 0) return { empty: true };
      const pad = Math.round(Math.max(x1 - x0 + 1, y1 - y0 + 1) * 0.7 + Math.max(W, H) * 0.03);
      const fx0 = Math.max(0, x0 - pad) / W, fy0 = Math.max(0, y0 - pad) / H, fx1 = Math.min(W, x1 + 1 + pad) / W, fy1 = Math.min(H, y1 + 1 + pad) / H;
      const info = S.info, regLong = Math.max((fx1 - fx0) * info.gw, (fy1 - fy0) * info.gh), sw = Math.min(1, WORK / regLong);
      const Sw = at(sw);
      const rw = G.R.clamp({ x: Math.floor(fx0 * Sw.GW), y: Math.floor(fy0 * Sw.GH), w: Math.ceil((fx1 - fx0) * Sw.GW) + 1, h: Math.ceil((fy1 - fy0) * Sw.GH) + 1 }, Sw.GW, Sw.GH);
      const inp = this.stage(rw, k - 1, Sw), rgba = new Uint8ClampedArray(U.ctx(inp).getImageData(0, 0, rw.w, rw.h).data); release(inp);
      // дыра на рабочем участке: маска уменьшенной копии + сами штрихи (чётче для мелочей)
      const mc = U.canvas(W, H), mcx = mc.getContext('2d'), id = mcx.createImageData(W, H);
      for (let i = 0; i < m.length; i++) { id.data[i * 4 + 3] = m[i]; } mcx.putImageData(id, 0, 0);
      const hc = U.canvas(rw.w, rw.h), hx = hc.getContext('2d', { willReadFrequently: true }); hx.imageSmoothingQuality = 'high';
      hx.drawImage(mc, (rw.x / Sw.GW) * W, (rw.y / Sw.GH) * H, (rw.w / Sw.GW) * W, (rw.h / Sw.GH) * H, 0, 0, rw.w, rw.h); release(mc);
      strokes(hx, rw, Sw, op.strokes || [], null, op.v > 1);
      const a = alphaOf(hc); release(hc);
      const N = rw.w * rw.h, hole = new Uint8Array(N); for (let i = 0; i < N; i++) hole[i] = a[i] > 60 ? 1 : 0;
      dilate(hole, rw.w, rw.h, 2);
      // мягкая маска для вклейки: ещё +1 px и лёгкое размытие
      const sh = new Uint8ClampedArray(N * 4); const h2 = hole.slice(); dilate(h2, rw.w, rw.h, 1);
      for (let i = 0; i < N; i++) sh[i * 4] = h2[i] * 255;
      const soft = U.blur(sh, rw.w, rw.h, 1.2, 4, 1, 2), sm = new Uint8Array(N); for (let i = 0; i < N; i++) sm[i] = soft[i * 4];
      for (let i = 0; i < N; i++) if (hole[i]) sm[i] = 255;
      let alpha = false; for (let i = 3; i < rgba.length; i += 4) if (rgba[i] < 255) { alpha = true; break; } // рядом есть прозрачное — заливка переносит и прозрачность
      const al = alpha ? new Uint8Array(N) : null; if (al) for (let i = 0; i < N; i++) al[i] = rgba[i * 4 + 3];
      const lines = findLines(rgba, hole, rw.w, rw.h), offs = await workerSolve(rw.w, rw.h, rgba, hole); // rgba и hole уходят в воркер
      applyLines(lines, offs, rw.w, rw.h, info.gw / Sw.GW, info.gh / Sw.GH, al);
      // храним только клетки у самой дыры (cx, cy, cw, ch): рабочий участок у точечного удаления в десятки раз больше неё
      let hx0 = rw.w, hy0 = rw.h, hx1 = -1, hy1 = -1; for (let y = 0, i = 0; y < rw.h; y++) for (let x = 0; x < rw.w; x++, i++) if (sm[i]) { if (x < hx0) hx0 = x; if (x > hx1) hx1 = x; if (y < hy0) hy0 = y; if (y > hy1) hy1 = y; }
      if (hx1 < 0) return { empty: true };
      const cx = Math.max(0, hx0 - 1), cy = Math.max(0, hy0 - 1), cw = Math.min(rw.w, hx1 + 2) - cx, ch = Math.min(rw.h, hy1 + 2) - cy, so = new Uint8Array(cw * ch), of = new Float32Array(cw * ch * 2);
      for (let y = 0; y < ch; y++) { const q = (cy + y) * rw.w + cx; so.set(sm.subarray(q, q + cw), y * cw); of.set(offs.subarray(q * 2, (q + cw) * 2), y * cw * 2); }
      return { gx: rw.x / Sw.GW, gy: rw.y / Sw.GH, gw: rw.w / Sw.GW, gh: rw.h / Sw.GH, ww: rw.w, wh: rw.h, cx, cy, cw, ch, offs: of, soft: so, alpha, area: area / (W * H) };
    },
    // Чьи решения нельзя забывать: последние показанные стопки (фото, миниатюра шаблона) и та, что сохраняется. Без самого
    // фото: от стопки нужны только ключи и размеры кадра.
    hold(id, S) {
      const m = this.held || (this.held = new Map()), brief = (q) => ({ src: { id: photoOf(q).id }, info: q.info, opsKeys: q.opsKeys, ops: q.ops, sx: q.sx, sy: q.sy, GW: q.GW, GH: q.GH }); m.delete(id);
      if (S) m.set(id, Object.assign(brief(S), { wide: this.under(S, S.ops.length) ? brief(this.whole(S).S) : null }));
      while (m.size > 4) m.delete(m.keys().next().value);
    },
    solved(S, k) { const j = this.solves && this.solves.get(keyOf(S, k)); return !!(j && j.done); },
    // Решение для операции: есть — отдаём; нет — считаем в фоне (превью перерисуется по готовности), а пока отдаём прежнее решение
    // этого же удаления: под ним изменилась картинка или (from — прежняя геометрия) сам кадр
    removalFor(op, k, S) {
      const j = this.solves && this.solves.get(keyOf(S, k)); if (j && j.done) return j.res;
      this.want(S); const n = this.similar(S, k); if (!n) return null;
      return n.g === geoOf(S) ? n.res : Object.assign({}, n.res, { from: n.info });
    },
    similar(S, k) {
      const id = opKey(S, k), g = geoOf(S); let same = null, other = null, best = 0;
      if (this.solves) for (const j of this.solves.values()) if (j.done && j.id === id && !j.res.empty) {
        if (j.g === g) { same = j; continue; }
        // кадр другой: последнее из тех, что закрывают больше всего, — у обрезанного впритык заливки за обрезкой нет
        const H = holeMoved(Object.assign({}, j.res, { from: j.info }), S), a = Math.max(0, H.x1 - H.x0) * Math.max(0, H.y1 - H.y0); if (a >= best * 0.99) { other = j; best = Math.max(a, best); }
      }
      return same || other;
    },
    // Показанной картинке нужны точные решения, даже если вся она взята из кэша: там может лежать вид с прежней заливкой
    ask(S) {
      if (!S.ops.some((o) => o.type === 'erase')) return; this.hold(S.src.id, S);
      const lacks = (q, n) => { for (let k = n; k; k--) if (q.ops[k - 1].type === 'erase' && !this.solved(q, k)) return true; return false; }, u = this.under(S, S.ops.length);
      if (lacks(S, S.ops.length) || (u && lacks(this.whole(S).S, u))) return this.want(S);
      const w = this.wants && this.wants.get(S.src.id); if (w) { clearTimeout(w.t); this.wants.delete(S.src.id); } // вернулись к посчитанному (↶, ползунок назад) — очередь для прежней картинки не нужна
    },
    // Картинке S не хватает решений. Новое удаление считаем сразу. Если же изменилось то, что под готовыми, — когда правка
    // остановится: иначе каждый кадр ползунка ставил бы в очередь пересчёт всех удалений, и ждать пришлось бы минуты.
    // Для каждого фото помним только последнюю показанную картинку: очередь для прежних обрывается.
    want(S) {
      if (S.doc.aside) return; // целое фото ради источника штампа (см. whole): очередь показанной картинки не трогаем
      let n = S.ops.length; while (S.ops[n - 1].type !== 'erase') n--;
      const ws = this.wants || (this.wants = new Map()), id = S.src.id, key = keyOf(S, n), was = ws.get(id); if (was && was.key === key) return;
      const seen = this.seen || (this.seen = new Set()); let again = false; if (seen.size > 400) seen.clear();
      for (let k = 1; k <= n; k++) if (S.ops[k - 1].type === 'erase' && !this.solved(S, k)) { const q = opKey(S, k); if (seen.has(q)) again = true; else seen.add(q); }
      // черновик меняется на месте, а считать будем позже — запоминаем копию правок
      const doc = Object.assign({}, S.doc, JSON.parse(JSON.stringify({ geo: S.doc.geo, ops: S.ops })));
      const w = { key, n: S.ops.length, S: this.makeS(doc, S.src, S.analysis, S.sx, { gl: S.gl, noCrop: S.noCrop }), t: 0, run: null }; ws.set(id, w);
      if (was) clearTimeout(was.t); const now = performance.now(), gap = now - (this.wantAt || 0); this.wantAt = now;
      if (again) w.t = setTimeout(() => this.begin(w), gap < 1000 ? Math.min(1000, Math.max(CALM, gap * 2)) : CALM); else this.begin(w);
    },
    begin(w) {
      clearTimeout(w.t); const id = w.S.src.id, live = () => this.wants.get(id) === w, busy = (n) => { this.pending = (this.pending || 0) + n; if (this.onBusy) this.onBusy(this.pending); };
      if (w.run) return w.run; busy(1); // вся цепочка — одна работа: значок не мигает между удалениями
      return (w.run = this.prepare(w.S, w.n, live).catch((e) => console.error(e)).then(() => { busy(-1); if (!live()) return; this.wants.delete(id); if (this.onReady) this.onReady(null); }));
    },
    startRemoval(op, k, S, key) {
      if (S.src.of) S = Object.assign(this.makeS(S.doc, S.src.of, S.analysis, S.src.of.ps, { gl: S.gl, noCrop: S.noCrop }), { ops: S.ops }); // считаем по фото, а не по миниатюре
      this.solves = this.solves || new Map(); this.pending = this.pending || 0;
      const had = this.similar(S, k), j = { done: false, id: opKey(S, k), g: geoOf(S), info: S.info, who: S.ops.slice(0, k).some(byPerson), redo: false }; this.solves.set(key, j); this.pending++;
      if (this.onBusy) this.onBusy(this.pending);
      j.promise = (async () => {
        try {
          // решение хранится до конца работы: если картинку под ним читали в свёрнутом приложении или у самого сворачивания, она могла быть пустой — считаем заново
          for (let t0 = 0; !t0 || spoiled(t0) || j.redo;) {
            if (t0) this.dropCaches(); j.redo = false;
            await this.prepare(S, k - 1); // решение зависит от картинки под ним — сначала удаления ниже по стопке (пришла маска — и они заново)
            if (document.hidden) await this.awake();
            if (!S.src.proxy.width) { j.res = { empty: true }; break; } // фото уже закрыли
            t0 = performance.now(); j.res = await this.computeRemoval(op, k, S);
          }
        } catch (e) { console.error(e); j.res = { empty: true, error: e.message }; }
        j.done = true; this.pending--;
        this.trimSolves(S); this.stale(S, k);
        if (this.onBusy) this.onBusy(this.pending);
        if (this.onReady && (!had || j.res.error)) this.onReady(j.res); // пересчёт готовых виден только в конце — перерисует begin()
      })();
      return j;
    },
    // Лишние решения (отменённые правки): держим 40 последних и все решения этой стопки и тех, что под защитой (hold), иначе они
    // вытесняли бы друг друга без конца, а стёртое возвращалось бы на экран и в файл
    trimSolves(S) {
      if (this.solves.size <= 40) return;
      const keep = new Set(); for (const q of [S, ...(this.held ? this.held.values() : [])].flatMap((q) => (q.wide ? [q, q.wide] : [q]))) q.ops.forEach((o, i) => { if (o.type === 'erase') keep.add(this.solved(q, i + 1) ? this.solves.get(keyOf(q, i + 1)) : this.similar(q, i + 1)); }); // точное, а если его ещё нет — прежнее: оно на экране
      for (const [key, j] of [...this.solves]) { if (this.solves.size <= 40) break; if (j.done && !keep.has(j)) this.solves.delete(key); }
    },
    // Нашёлся человек на фото: маски в ключах нет, и решения, посчитанные по картинке без неё, теперь только прежние — точные посчитаются заново
    maskCame() { if (this.solves) for (const [key, j] of [...this.solves]) if (j.who) { if (!j.done) j.redo = true; else if (key[0] !== '~') { this.solves.delete(key); this.solves.set('~' + key, j); } } },
    // Удаление k готово: забыть всё, что посчитано без него; шаги ниже него остаются
    stale(S, k) {
      const t = tailOf(S, k), gone = []; // …и то, что считалось в стороне (aside: возврат без части шагов, целое фото)
      for (const m of [this.cache, this.regCache, this.heals, this.levels]) if (m) for (const [key, v] of [...m]) if (key.includes(t) || /x\d+F?A\|/.test(key)) { m.delete(key); if (m === this.cache) gone.push(v); else if (m === this.levels) gone.push(v.c); }
      // незаконченное удаление отдаёт холст шага под ним — такой ещё нужен
      const live = new Set(this.cache.values()); for (const v of this.levels.values()) live.add(v.c);
      for (const c of gone) if (!live.has(c)) release(c);
      this.fxCache.clear(); this.Lcache = null;
    },
    // Перед экспортом и перед новым удалением: досчитать удаления среди первых n шагов по порядку (live — пока это ещё нужно)
    async prepare(S, n = S.ops.length, live) {
      const u = this.under(S, n); if (u) await this.prepare(this.whole(S).S, u, live);
      for (let k = 1; k <= n; k++) {
        if (S.ops[k - 1].type !== 'erase') continue; if (live && !live()) return;
        const key = keyOf(S, k); let j = this.solves && this.solves.get(key);
        if (!j) j = this.startRemoval(S.ops[k - 1], k, S, key);
        await j.promise;
      }
    },
    async idle() { for (;;) { const a = this.wants ? [...this.wants.values()].map((w) => this.begin(w)) : []; if (this.solves) for (const j of this.solves.values()) if (!j.done) a.push(j.promise); if (!a.length) return; await Promise.all(a); } },
    // Удаление op (шаг k) на участке r; own() — холст, на котором можно рисовать
    applyRemoval(own, op, k, r, S, base) {
      const sol = this.removalFor(op, k, S); if (!sol || sol.empty) return;
      const H = holeAt(sol, S), x0 = Math.max(r.x, H.x0), y0 = Math.max(r.y, H.y0), x1 = Math.min(r.x + r.w, H.x1), y1 = Math.min(r.y + r.h, H.y1), W = x1 - x0;
      if (W <= 0 || y1 <= y0) return;
      const ox = U.ctx(own()), id = ox.getImageData(x0 - r.x, y0 - r.y, W, y1 - y0), od = id.data;
      // полосами по RB строк — память не растёт с размером дыры
      const RB = Math.min(y1 - y0, Math.max(1, Math.floor(262144 / W))), cap = W * RB, px = new Int32Array(cap), py = new Int32Array(cap), mm = new Float32Array(cap), acc = new Float32Array(cap * 3), al = sol.alpha ? new Float32Array(cap * 3) : null;
      const xs = new Int32Array(cap * 4), ys = new Int32Array(cap * 4), wt = new Float32Array(cap * 4), pi = new Int32Array(cap * 4), rgb = new Uint8ClampedArray(cap * 12);
      for (let yb = y0; yb < y1; yb += RB) {
        const ye = Math.min(y1, yb + RB); let c = 0; for (let Y = yb; Y < ye; Y++) for (let X = x0; X < x1; X++) { px[c] = X; py[c++] = Y; }
        const n = mix(sol, H, px, py, c, mm, xs, ys, wt, pi); if (!n) continue;
        const get = sol.from ? 'pixelsWide' : 'pixelsAt', xa = al && xs.slice(0, n), ya = al && ys.slice(0, n);
        this[get](S, k - 1, xs, ys, n, rgb, base, al ? 1 : 0); gather(acc, c, n, rgb, 0, wt, pi);
        if (al) { this[get](S, k - 1, xa, ya, n, rgb, base, 2); gather(al, c, n, rgb, 0, wt, pi); }
        for (let p = 0, i = (yb - y0) * W * 4, a = 0; p < c; p++, i += 4, a += 3) { const m = mm[p]; if (m >= HOLE) lay(od, i, acc, a, m, al); }
      }
      ox.putImageData(id, x0 - r.x, y0 - r.y);
    },
    // Выделение палочкой/человеком для показа на экране: маска в долях кадра (уменьшенная копия)
    selectionMask(doc, src, analysis, op) {
      const S = this.makeS(doc, src, analysis, src.ps, { cache: true }), v = this.level(S, S.ops.length, SEEN);
      const { m, W, H } = this.removalMaskLow(op, v), c = U.canvas(W, H), x = c.getContext('2d'), id = x.createImageData(W, H);
      let n = 0; for (let i = 0; i < m.length; i++) if (m[i]) { id.data[i * 4] = 255; id.data[i * 4 + 1] = 60; id.data[i * 4 + 2] = 90; id.data[i * 4 + 3] = 150; n++; }
      x.putImageData(id, 0, 0); return { canvas: c, area: n / (W * H) };
    },

    /* ---------- штамп и заплатка ---------- */
    // смещение до источника d (доли исходника) от точки p → px кадра масштаба S
    cloneShift(S, p, d) { const a = toFrame(S, p[0], p[1]), b = toFrame(S, p[0] + d[0], p[1] + d[1]); return [(b[0] - a[0]) * S.sx, (b[1] - a[1]) * S.sy]; },
    // Целое фото — для источника, который обрезка, наклон или перспектива увели за кадр: S — его масштаб, T — px кадра → px целого
    // фото. Своей очереди у него нет (aside): решения удалений на нём готовит prepare() самого кадра. Масштаб превью — как у самого
    // кадра, без поправки на наклон: пока двигают ползунок, целое фото одно и то же и берётся из кэша.
    whole(S) {
      if (S.wh) return S.wh;
      const geo = Object.assign({}, S.doc.geo, { straighten: 0, persV: 0, persH: 0, crop: { x: 0, y: 0, w: 1, h: 1 } }), doc = Object.assign({}, S.doc, { geo, aside: true });
      const W = Object.assign(this.makeS(doc, S.src, S.analysis, S.full ? Math.min(S.s * S.info.sc, 1) : S.s, { full: S.full, gl: S.gl, cache: S.cache }), { ops: S.ops });
      return (S.wh = { S: W, T: P3.mul(P3.mul(P3.fromA(M.S(W.sx, W.sy)), W.info.F), P3.mul(S.info.Finv, P3.fromA(M.S(1 / S.sx, 1 / S.sy)))) });
    },
    // Среди шагов 1…n есть штамп или заплатка с источником за кадром. Там могли что-то стереть, а на обрезанном кадре этой дыры нет,
    // поэтому удаления под ним нужны и на целом фото: до какого шага (0 — не нужны)
    under(S, n) {
      if (S.doc.aside || !cutOff(S)) return 0;
      const first = S.ops.findIndex((o) => o.type === 'erase') + 1;
      for (let k = n; first && k > first; k--) {
        const op = S.ops[k - 1]; if (op.type !== 'clone') continue;
        for (const g of cloneGroups(op)) {
          const b = R.clamp(g.list ? strokeBox(S, g.list) : cloneBox(op, S), S.GW, S.GH), [dx, dy] = this.cloneShift(S, g.p, g.d);
          if (b.w > 0 && b.h > 0 && (b.x + dx < 0 || b.y + dy < 0 || b.x + b.w + dx > S.GW || b.y + b.h + dy > S.GH)) return k - 1;
        }
      }
      return 0;
    },
    // pixelsAt для источника штампа, заплатки и перенесённой заливки: точки, оставшиеся за кадром, берём с целого фото, а не с края кадра
    pixelsWide(S, k, xs, ys, n, rgb, base, ch) {
      const out = []; if (cutOff(S)) for (let i = 0; i < n; i++) if (xs[i] < 0 || ys[i] < 0 || xs[i] >= S.GW || ys[i] >= S.GH) out.push(i);
      const m = out.length; if (!m) return this.pixelsAt(S, k, xs, ys, n, rgb, base, ch);
      const { S: W, T } = this.whole(S), X = new Int32Array(m), Y = new Int32Array(m), C = new Uint8ClampedArray(m * 3);
      for (let j = 0; j < m; j++) { const [a, b] = P3.apply(T, xs[out[j]] + 0.5, ys[out[j]] + 0.5); X[j] = Math.floor(a); Y[j] = Math.floor(b); }
      if (m < n) this.pixelsAt(S, k, xs, ys, n, rgb, base, ch);
      this.pixelsAt(W, k, X, Y, m, C, null, ch); for (let j = 0; j < m; j++) { const o = out[j] * 3; rgb[o] = C[j * 3]; rgb[o + 1] = C[j * 3 + 1]; rgb[o + 2] = C[j * 3 + 2]; }
    },
    healField(op, k, S) {
      const key = 'heal|' + keyOf(S, k); this.heals = this.heals || new Map();
      if (this.heals.has(key)) { const v = this.heals.get(key); this.heals.delete(key); this.heals.set(key, v); return v; }
      const fr = op.poly.map(([u, v]) => toFrame(S, u, v)), xs = fr.map((p) => p[0]), ys = fr.map((p) => p[1]);
      const bx0 = Math.min(...xs), by0 = Math.min(...ys), bx1 = Math.max(...xs), by1 = Math.max(...ys), sh = Math.min(1, 160 / Math.max(1, bx1 - bx0, by1 - by0));
      const Sh = this.makeS(S.doc, S.src, S.analysis, sh, { gl: S.gl, noCrop: S.noCrop }); Sh.ops = S.ops; // всегда по копии для экрана: поле одно и то же для превью и файла
      const rect = G.R.clamp({ x: Math.floor(bx0 * Sh.sx) - 3, y: Math.floor(by0 * Sh.sy) - 3, w: Math.ceil((bx1 - bx0) * Sh.sx) + 7, h: Math.ceil((by1 - by0) * Sh.sy) + 7 }, Sh.GW, Sh.GH);
      if (rect.w < 2 || rect.h < 2) { this.heals.set(key, null); return null; }
      const [dx, dy] = this.cloneShift(Sh, op.poly[0], op.d), w = rect.w, h = rect.h, N = w * h, X = Math.round(rect.x + dx), Y = Math.round(rect.y + dy);
      const read = (x, y) => { const c = this.stage({ x, y, w, h }, k - 1, Sh), b = bufOf(c).d; release(c); return b; }, dst = read(rect.x, rect.y); let src;
      if (X >= 0 && Y >= 0 && X + w <= Sh.GW && Y + h <= Sh.GH) src = read(X, Y);
      else { // источник выходит за кадр
        const get = (ch) => { const xs = new Int32Array(N), ys = new Int32Array(N), o = new Uint8ClampedArray(N * 3); for (let i = 0; i < N; i++) { xs[i] = X + (i % w); ys[i] = Y + ((i / w) | 0); } this.pixelsWide(Sh, k - 1, xs, ys, N, o, null, ch); return o; };
        const c = get(0), a = this.seeThrough(Sh, k - 1) ? get(2) : null; src = new Uint8ClampedArray(N * 4); for (let i = 0; i < N; i++) { for (let t = 0; t < 3; t++) src[i * 4 + t] = c[i * 3 + t]; src[i * 4 + 3] = a ? a[i * 3] : 255; }
      }
      const mc = U.canvas(rect.w, rect.h), mx = mc.getContext('2d', { willReadFrequently: true }); poly(mx, rect, Sh, op.poly); const ma = alphaOf(mc); release(mc);
      const D = new Float32Array(N * 3), inside = new Uint8Array(N); let far = Math.max(w, h), free = false;
      for (let i = 0; i < N; i++) {
        // у прозрачного цвета нет: такая точка ничего не задаёт, иначе её чернота растеклась бы по заплатке
        const none = dst[i * 4 + 3] < 250 || src[i * 4 + 3] < 250; inside[i] = none || ma[i] > 100 ? 1 : 0; if (!none) for (let c = 0; c < 3; c++) D[i * 3 + c] = dst[i * 4 + c] - src[i * 4 + c];
        if (inside[i] && (i < w || i >= N - w || i % w === 0 || i % w === w - 1)) free = true;
      }
      // Мембрана: внутри — гармоническая интерполяция разницы с края. Верхняя релаксация: простые проходы (их было 500) до середины
      // большой заплатки не доходили, и закрытый ею предмет проступал. У края кадра край заплатки свободен — путь вдвое длиннее.
      // Заплатки старых проектов (без v) — прежними проходами: их вид не меняется.
      if (free) far *= 2; const om = op.v > 1 ? 2 / (1 + Math.sin(Math.PI / far)) : 1;
      for (let it = op.v > 1 ? far * 2 : 500; it; it--) for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const i = y * w + x; if (!inside[i]) continue;
        const l = x > 0 ? i - 1 : i, rr = x < w - 1 ? i + 1 : i, u = y > 0 ? i - w : i, dd = y < h - 1 ? i + w : i;
        for (let c = 0; c < 3; c++) D[i * 3 + c] += ((D[l * 3 + c] + D[rr * 3 + c] + D[u * 3 + c] + D[dd * 3 + c]) * 0.25 - D[i * 3 + c]) * om;
      }
      const res = { gx: rect.x / Sh.GW, gy: rect.y / Sh.GH, gw: rect.w / Sh.GW, gh: rect.h / Sh.GH, w, h, D };
      this.heals.set(key, res); while (this.heals.size > Math.max(40, S.ops.length)) this.heals.delete(this.heals.keys().next().value);
      return res;
    },
    applyClone(own, op, k, r, S, base) {
      const patch = op.mode === 'patch', smp = [0, 0, 0];
      for (const g of cloneGroups(op)) {
        // мягкий край заплатки размывается с запасом вокруг участка: на стыке тайлов сохранения он тот же, что в целом кадре
        const rad = patchR(S), pad = patch ? Math.round(rad) * 2 + 2 : 0, b = R.clamp(cross(patch ? cloneBox(op, S) : strokeBox(S, g.list), R.expand(r, pad)), S.GW, S.GH), e = cross(b, r); if (!e.w || !e.h) continue;
        const mc = U.canvas(b.w, b.h), mx = U.ctx(mc);
        if (g.list) strokes(mx, b, S, g.list, op.soft == null ? 0.5 : op.soft);
        else poly(mx, b, S, op.poly);
        let ma = alphaOf(mc); release(mc);
        if (patch) { const t = new Uint8ClampedArray(b.w * b.h * 4); for (let i = 0; i < ma.length; i++) t[i * 4] = ma[i]; const q = U.blur(t, b.w, b.h, rad, 4, 1, 2); ma = new Uint8ClampedArray(ma.length); for (let i = 0; i < ma.length; i++) ma[i] = q[i * 4]; }
        const at = (x, y) => (y - b.y) * b.w + x - b.x;
        let n = 0; for (let y = e.y; y < e.y + e.h; y++) for (let x = e.x, i = at(x, y); x < e.x + e.w; x++, i++) if (ma[i]) n++; if (!n) continue;
        const heal = patch ? this.healField(op, k, S) : null;
        // источник — тот же кадр со сдвигом на целое число px: точная копия (на экспорте — полное разрешение)
        const [dx, dy] = this.cloneShift(S, g.p, g.d), rdx = Math.round(dx), rdy = Math.round(dy), xs = new Int32Array(n), ys = new Int32Array(n), rgb = new Uint8ClampedArray(n * 3);
        for (let y = e.y, j = 0; y < e.y + e.h; y++) for (let x = e.x, i = at(x, y); x < e.x + e.w; x++, i++) if (ma[i]) { xs[j] = x + rdx; ys[j] = y + rdy; j++; }
        const al = this.seeThrough(S, k - 1) ? new Uint8ClampedArray(n * 3) : null, xa = al && xs.slice(), ya = al && ys.slice(); // из прозрачного ничего не берём
        this.pixelsWide(S, k - 1, xs, ys, n, rgb, base, al ? 1 : 0); if (al) this.pixelsWide(S, k - 1, xa, ya, n, al, base, 2);
        const ox = U.ctx(own()), id = ox.getImageData(e.x - r.x, e.y - r.y, e.w, e.h), od = id.data;
        for (let Y = e.y, j = 0; Y < e.y + e.h; Y++) for (let X = e.x, i = at(X, Y); X < e.x + e.w; X++, i++) {
          let m = ma[i] / 255; if (!m) continue; const a = al ? al[j * 3] / 255 : 1; if (!a) { j++; continue; }
          smp[0] = rgb[j * 3] / a; smp[1] = rgb[j * 3 + 1] / a; smp[2] = rgb[j * 3 + 2] / a; j++; m *= a;
          if (heal) {
            const hx = ((X + 0.5) / S.GW - heal.gx) / heal.gw * heal.w - 0.5, hy = ((Y + 0.5) / S.GH - heal.gy) / heal.gh * heal.h - 0.5;
            const x0 = Math.max(0, Math.min(heal.w - 1, Math.floor(hx))), y0 = Math.max(0, Math.min(heal.h - 1, Math.floor(hy))), x1 = Math.min(heal.w - 1, x0 + 1), y1 = Math.min(heal.h - 1, y0 + 1);
            const fx = Math.min(1, Math.max(0, hx - x0)), fy = Math.min(1, Math.max(0, hy - y0)), D = heal.D;
            for (let cc = 0; cc < 3; cc++) smp[cc] += (D[(y0 * heal.w + x0) * 3 + cc] * (1 - fx) + D[(y0 * heal.w + x1) * 3 + cc] * fx) * (1 - fy) + (D[(y1 * heal.w + x0) * 3 + cc] * (1 - fx) + D[(y1 * heal.w + x1) * 3 + cc] * fx) * fy;
          }
          const o = ((Y - e.y) * e.w + X - e.x) * 4; od[o] += (smp[0] - od[o]) * m; od[o + 1] += (smp[1] - od[o + 1]) * m; od[o + 2] += (smp[2] - od[o + 2]) * m;
        }
        ox.putImageData(id, e.x - r.x, e.y - r.y);
      }
    },

  });

  /* ===================== пластика ===================== */
  // Поле сдвигов на сетке ≤ 512: точка кадра p показывает то, что было в p + (dx, dy). Штрихи по порядку «проводят» его.
  // Штрихи с v: 2 (версия 16): сила — доля движения пальца (100 — предмет идёт ровно за пальцем), кисть с плоской серединой,
  // «Вернуть» возвращает за один проход, «Защита» не даёт ничего менять. Штрихи без v считаются как раньше.
  const LQ = 512;
  // Последние поля: дорисовываем при продолжении штриха, а не считаем заново. Слои — отдельно
  const lq = new Map(), lqLayer = new Map();
  const field = (map, base, list, gw, gh, size, marks) => { const F = fieldFor(map.get(base), base, list, gw, gh, marks); map.delete(base); for (const q of map.values()) if (q.marks.length > 2) q.marks.splice(0, q.marks.length - 2); map.set(base, F); cacheTrim(map, () => true, size); return F; }; // снимки для ↶ — у того поля, которым заняты
  const all = (F) => { F.dirty = { i0: 0, i1: F.nx - 1, j0: 0, j1: F.ny - 1 }; F.scan = true; return F; };
  // Поле для сетки gw×gh: продолжает prev, если штрихи лишь дополнены; если последние отменены — берёт поле, запомненное перед ними
  function fieldFor(prev, base, list, gw, gh, keep) {
    const cell = Math.max(gw, gh) / LQ, nx = Math.ceil(gw / cell) + 1, ny = Math.ceil(gh / cell) + 1;
    if (prev) {
      const D = prev.done, eq = (p, q) => p[0] === q[0] && p[1] === q[1];
      const like = (s, q, part) => s && s.tool === q.tool && s.r === q.r && s.k === q.k && s.v === q.v && (part ? s.pts.length >= q.n : s.pts.length === q.n) && (!q.n || (eq(s.pts[0], q.first) && eq(s.pts[q.n - 1], q.last)));
      let n = 0; while (n < D.length && like(list[n], D[n], false)) n++;
      if (n === D.length || (n === D.length - 1 && like(list[n], D[n], true))) return prev; // последний штрих мог стать длиннее
      const m = prev.marks.filter((q) => q.n <= n).pop();
      if (m) { prev.dx.set(m.dx); prev.dy.set(m.dy); prev.mask = m.mask && m.mask.slice(); D.length = m.n; prev.marks = prev.marks.filter((q) => q.n < m.n); return all(prev); }
    }
    return all({ base, cell, nx, ny, dx: new Float32Array(nx * ny), dy: new Float32Array(nx * ny), mask: null, done: [], marks: [], keep, max: 0, box: null });
  }
  // Плоская середина до доли h радиуса, дальше плавный спад к краю
  const flat = (t, h) => { if (t <= h) return 1; const u = (t - h) / (1 - h); return 1 - u * u * (3 - 2 * u); };
  const CORE = { warp: 0.2, push: 0.8, restore: 0.62, freeze: 0.78, thaw: 0.78 };
  // Сила 0…1 → доля движения (Сдвиг) или скорость (Раздуть, Сжать, Вихрь): у слабых значений — тонкая подстройка
  const rate = (k) => 0.02 + 0.98 * Math.pow(k, 1.4);
  // Штампы инструментов по штрихам. map(точка) → px сетки, rpx(штрих) → радиус в px сетки.
  function runStrokes(F, list, map, rpx) {
    const { cell, nx, ny } = F, S2 = [0, 0];
    const sample = (x, y) => {
      const gx = Math.min(nx - 1.001, Math.max(0, x / cell)), gy = Math.min(ny - 1.001, Math.max(0, y / cell)), x0 = gx | 0, y0 = gy | 0, fx = gx - x0, fy = gy - y0, i = y0 * nx + x0;
      S2[0] = (F.dx[i] * (1 - fx) + F.dx[i + 1] * fx) * (1 - fy) + (F.dx[i + nx] * (1 - fx) + F.dx[i + nx + 1] * fx) * fy;
      S2[1] = (F.dy[i] * (1 - fx) + F.dy[i + 1] * fx) * (1 - fy) + (F.dy[i + nx] * (1 - fx) + F.dy[i + nx + 1] * fx) * fy; return S2;
    };
    // узлы под кистью; заодно запоминаем, какая часть поля изменилась (F.dirty)
    const span = (cx, cy, r) => {
      const i0 = Math.max(0, Math.floor((cx - r) / cell)), i1 = Math.min(nx - 1, Math.ceil((cx + r) / cell)), j0 = Math.max(0, Math.floor((cy - r) / cell)), j1 = Math.min(ny - 1, Math.ceil((cy + r) / cell));
      if (i1 >= i0 && j1 >= j0) { const q = F.dirty; F.dirty = q ? { i0: Math.min(q.i0, i0), i1: Math.max(q.i1, i1), j0: Math.min(q.j0, j0), j1: Math.max(q.j1, j1) } : { i0, i1, j0, j1 }; F.scan = true; }
      return [i0, i1, j0, j1];
    };
    let ux = new Float32Array(4096), uy = new Float32Array(4096), un = new Int32Array(4096);
    const shift = (tool, cx, cy, r, amt, ddx, ddy, v2) => {
      const [i0, i1, j0, j1] = span(cx, cy, r), cap = Math.max(0, i1 - i0 + 1) * Math.max(0, j1 - j0 + 1), M = F.mask, h = CORE[tool]; let c = 0;
      if (cap > un.length) { ux = new Float32Array(cap); uy = new Float32Array(cap); un = new Int32Array(cap); }
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const px = i * cell, py = j * cell, t = Math.hypot(px - cx, py - cy) / r; if (t >= 1) continue;
        const n = j * nx + i; let f = v2 && h != null ? flat(t, h) : (1 - t * t) ** 2, qx, qy; if (M) f *= 1 - M[n]; if (f <= 0) continue;
        if (tool === 'warp' || tool === 'push') { const s = f * amt; qx = px - ddx * s; qy = py - ddy * s; }
        else if (tool === 'bloat' || tool === 'pinch') { const a = f * amt * (tool === 'bloat' ? 1 : -1); qx = cx + (px - cx) * (1 - a); qy = cy + (py - cy) * (1 - a); }
        else { const th = f * amt * (tool === 'twirlR' ? 1 : -1), co = Math.cos(th), si = Math.sin(th); qx = cx + (px - cx) * co - (py - cy) * si; qy = cy + (px - cx) * si + (py - cy) * co; }
        sample(qx, qy); un[c] = n; ux[c] = qx + S2[0] - px; uy[c++] = qy + S2[1] - py;
      }
      for (let q = 0; q < c; q++) { F.dx[un[q]] = ux[q]; F.dy[un[q]] = uy[q]; }
    };
    const fade = (cx, cy, r, k) => { // «Вернуть» прежних версий: понемногу за каждый штамп
      const [i0, i1, j0, j1] = span(cx, cy, r);
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const t = Math.hypot(i * cell - cx, j * cell - cy) / r; if (t >= 1) continue; const n = j * nx + i, q = 1 - (1 - t * t) ** 2 * 0.35 * k; F.dx[n] *= q; F.dy[n] *= q; }
    };
    // «Вернуть», «Защита» и её снятие: важно, что закрасили, а не сколько раз провели. cov — наибольшее покрытие за этот штрих
    const cover = (tool, cx, cy, r, k, cov) => {
      const [i0, i1, j0, j1] = span(cx, cy, r), h = CORE[tool];
      if (tool === 'freeze' && !F.mask) F.mask = new Float32Array(nx * ny); const M = F.mask; if (tool === 'thaw' && !M) return;
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const t = Math.hypot(i * cell - cx, j * cell - cy) / r; if (t >= 1) continue;
        const n = j * nx + i, a = cov[n], b = flat(t, h) * k * (tool === 'restore' && M ? 1 - M[n] : 1); if (b <= a) continue;
        cov[n] = b; const q = a >= 1 ? 0 : (1 - b) / (1 - a);
        if (tool === 'restore') { F.dx[n] *= q; F.dy[n] *= q; } else if (tool === 'thaw') M[n] *= q; else M[n] = 1 - (1 - M[n]) * q;
      }
    };
    for (let si = 0; si < list.length; si++) {
      const s = list[si], v2 = s.v === 2, r = Math.max(cell * 1.5, rpx(s)), k = s.k == null ? 0.5 : s.k, T = s.tool, area = T === 'freeze' || T === 'thaw' || (v2 && T === 'restore'), drag = T === 'warp' || T === 'push';
      let d = F.done[si];
      if (!d) {
        // снимок поля перед каждым из последних штрихов: ↶ возвращает его, а не пересчитывает всё с начала
        if (list.length - si <= F.keep) { F.marks.push({ n: si, dx: F.dx.slice(), dy: F.dy.slice(), mask: F.mask && F.mask.slice() }); if (F.marks.length > F.keep) F.marks.shift(); }
        d = F.done[si] = { tool: T, r: s.r, k: s.k, v: s.v, n: 0, first: null, last: null, pos: null, cov: null };
      }
      if (area && d.n < s.pts.length && !d.cov) d.cov = new Float32Array(nx * ny);
      const amt = !v2 ? (drag ? 0.35 + 0.65 * k : (T === 'bloat' || T === 'pinch' ? 0.07 : 0.12) * k) : drag ? rate(k) : (T === 'bloat' || T === 'pinch' ? 0.06 : 0.11) * rate(k);
      const put = (x, y, ddx, ddy) => { if (area) cover(T, x, y, r, T === 'restore' ? k : 1, d.cov); else if (T === 'restore') fade(x, y, r, k); else shift(T, x, y, r, amt, ddx, ddy, v2); };
      for (let pi = d.n; pi < s.pts.length; pi++) {
        const [x, y] = map(s.pts[pi]);
        if (!d.pos) { d.pos = [x, y]; if (!drag) put(x, y, 0, 0); }
        else {
          const [px, py] = d.pos, L = Math.hypot(x - px, y - py);
          if (v2 && (drag || area)) { // шаг не крупнее 5 % радиуса и всегда до самой точки пальца — предмет не отстаёт и не дёргается
            const m = Math.ceil(L / Math.max(cell * 0.5, r * (area ? 0.12 : 0.05))), ex = (x - px) / m, ey = (y - py) / m;
            for (let q = 1; q <= m; q++) put(px + ex * q, py + ey * q, ex, ey); d.pos = [x, y];
          } else {
            if (v2 && !L) put(x, y, 0, 0); // палец держат на месте: раздуваем и закручиваем дальше
            // штампы через равный шаг от последнего штампа; остаток пути достанется следующей точке
            const step = Math.max(cell * 0.5, r * 0.12);
            for (let t = step; t <= L; t += step) { const nx2 = px + ((x - px) * t) / L, ny2 = py + ((y - py) * t) / L; put(nx2, ny2, nx2 - d.pos[0], ny2 - d.pos[1]); d.pos = [nx2, ny2]; }
          }
        }
        d.n = pi + 1; d.last = s.pts[pi]; d.first = s.pts[0];
      }
      if (si < list.length - 1) d.cov = null; // штрих закончен
    }
    if (F.scan) { // где есть сдвиг (box, узлы) и какой наибольший: вне этой части картинка не меняется
      let mx = 0, i0 = nx, i1 = -1, j0 = ny, j1 = -1; F.scan = false;
      for (let j = 0, n = 0; j < ny; j++) for (let i = 0; i < nx; i++, n++) { const v = Math.abs(F.dx[n]) + Math.abs(F.dy[n]); if (v > 1e-3) { if (v > mx) mx = v; if (i < i0) i0 = i; if (i > i1) i1 = i; if (j < j0) j0 = j; j1 = j; } }
      F.max = mx; F.box = mx ? { i0: Math.max(0, i0 - 1), i1: Math.min(nx - 1, i1 + 1), j0: Math.max(0, j0 - 1), j1: Math.min(ny - 1, j1 + 1) } : null;
    }
    return F;
  }
  function liqField(op, info, src) {
    const list = op.strokes || [], long = Math.max(src.w, src.h), sA = M.scale(info.A);
    return runStrokes(field(lq, `${op.id}|${info.gw}x${info.gh}|${JSON.stringify(info.F)}`, list, info.gw, info.gh, 6, 8), list, (p) => P3.apply(info.F, p[0] * src.w, p[1] * src.h), (s) => s.r * long * sA);
  }
  // Пластика слоя: сетка в локальных px слоя W×H (масштаб 1); точки — доли размера (−0.5..0.5), r — доля ширины.
  // pad — запас вокруг слоя: вытянутое за его рамку не обрезается по прямой (мазки v: 2). Растёт ступенями, чтобы сетка не пересчитывалась на каждой точке
  function layerPad(list, W, H) {
    const L = Math.max(W, H); let p = 0;
    for (const s of list) if (s.v === 2 && !['restore', 'freeze', 'thaw'].includes(s.tool)) for (const [x, y] of s.pts) p = Math.max(p, Math.abs(x) * W - W / 2 + s.r * W, Math.abs(y) * H - H / 2 + s.r * W);
    return Math.min(1, Math.ceil((p / L) * 4 - 1e-6) / 4) * L;
  }
  function liqFieldLayer(l, W, H) {
    const list = (l.liq && l.liq.strokes) || [], pad = layerPad(list, W, H), F = field(lqLayer, `${l.id}|${W}x${H}|${pad}`, list, W + 2 * pad, H + 2 * pad, 6, 4); F.pad = pad;
    return runStrokes(F, list, (p) => [(p[0] + 0.5) * W + pad, (p[1] + 0.5) * H + pad], (s) => s.r * W);
  }
  // Деформирует картинку слоя (она покрывает локальный прямоугольник W×H) полем F. Ответ: холст c и его место x, y, w, h в том же прямоугольнике —
  // с запасом pad холст больше слоя, но не больше, чем нужно для видимого
  function warpImage(img, F, W, H) {
    const iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height, kx = W / iw, ky = H / ih, { cell, nx, ny } = F, pad = F.pad || 0; let bx = 0, by = 0, bw = iw, bh = ih, q = 1;
    if (pad) {
      let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
      for (let j = 0, n = 0; j < ny; j++) for (let i = 0; i < nx; i++, n++) { const X = i * cell - pad, Y = j * cell - pad, u = X + F.dx[n], v = Y + F.dy[n]; if (u < -cell || v < -cell || u > W + cell || v > H + cell) continue; if (X < x0) x0 = X; if (X > x1) x1 = X; if (Y < y0) y0 = Y; if (Y > y1) y1 = Y; }
      if (x1 < x0) return { c: U.canvas(1, 1), x: 0, y: 0, w: 1, h: 1 };
      bx = Math.floor(Math.max(-pad, x0 - cell) / kx); by = Math.floor(Math.max(-pad, y0 - cell) / ky); bw = Math.ceil(Math.min(W + pad, x1 + cell) / kx) - bx; bh = Math.ceil(Math.min(H + pad, y1 + cell) / ky) - by; q = Math.min(1, Math.sqrt(16e6 / (bw * bh)));
    }
    const ow = Math.max(1, Math.floor(bw * q)), oh = Math.max(1, Math.floor(bh * q)), out = U.canvas(ow, oh);
    warpRect(bufOf(img), F, W, H, out, bx, by, bw / ow, bh / oh, { x: 0, y: 0, w: ow, h: oh }); return { c: out, x: bx * kx, y: by * ky, w: bw * kx, h: bh * ky };
  }
  // То же под пальцем: холст — весь слой с запасом, пересчитывается только то, что изменил палец
  let live = null;
  function warpLive(img, F, W, H) {
    const iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height, kx = W / iw, ky = H / ih, pad = F.pad || 0, bx = Math.floor(-pad / kx), by = Math.floor(-pad / ky), ow = Math.ceil((W + pad) / kx) - bx, oh = Math.ceil((H + pad) / ky) - by;
    if (!live || live.img !== img || live.F !== F) { dropLive(); live = { img, F, inp: bufOf(img), cv: U.canvas(ow, oh) }; all(F); }
    const d = F.dirty; F.dirty = null;
    if (d) { const c = F.cell, x0 = Math.max(0, Math.floor(((d.i0 - 1) * c - pad) / kx) - bx), y0 = Math.max(0, Math.floor(((d.j0 - 1) * c - pad) / ky) - by), x1 = Math.min(ow, Math.ceil(((d.i1 + 1) * c - pad) / kx) - bx), y1 = Math.min(oh, Math.ceil(((d.j1 + 1) * c - pad) / ky) - by); if (x1 > x0 && y1 > y0) warpRect(live.inp, F, W, H, live.cv, bx, by, 1, 1, { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }); }
    return { c: live.cv, x: bx * kx, y: by * ky, w: ow * kx, h: oh * ky };
  }
  function dropLive() { if (live) live.cv.width = 0; live = null; }
  // Участок R холста out: точка (x, y) холста — точка (bx + x·qx, by + y·qy) картинки inp
  function warpRect(inp, F, W, H, out, bx, by, qx, qy, R) {
    const iw = inp.w, ih = inp.h, kx = W / iw, ky = H / ih, { cell, nx, ny } = F, pad = F.pad || 0, ox = out.getContext('2d'), id = ox.createImageData(R.w, R.h), od = id.data;
    for (let y = 0; y < R.h; y++) {
      const Y = (by + (R.y + y + 0.5) * qy) * ky, gy = Math.min(ny - 1.001, Math.max(0, (Y + pad) / cell)), y0 = gy | 0, fy = gy - y0;
      for (let x = 0; x < R.w; x++) {
        const X = (bx + (R.x + x + 0.5) * qx) * kx, gx = Math.min(nx - 1.001, Math.max(0, (X + pad) / cell)), x0 = gx | 0, fx = gx - x0, i = y0 * nx + x0;
        const ddx = (F.dx[i] * (1 - fx) + F.dx[i + 1] * fx) * (1 - fy) + (F.dx[i + nx] * (1 - fx) + F.dx[i + nx + 1] * fx) * fy;
        const ddy = (F.dy[i] * (1 - fx) + F.dy[i + 1] * fx) * (1 - fy) + (F.dy[i + nx] * (1 - fx) + F.dy[i + nx + 1] * fx) * fy;
        const sx = (X + ddx) / kx - 0.5, sy = (Y + ddy) / ky - 0.5, o = (y * R.w + x) * 4;
        if (pad) { const e = Math.min(1, sx + 1, sy + 1, iw - sx, ih - sy); if (e <= 0) continue; bilA(inp, sx, sy, od, o); if (e < 1) od[o + 3] *= e; continue; } // край картинки — гладкий
        if (sx < -0.5 || sy < -0.5 || sx > iw - 0.5 || sy > ih - 0.5) { od[o + 3] = 0; continue; }
        bilA(inp, sx, sy, od, o);
      }
    }
    ox.putImageData(id, R.x, R.y);
  }
  // билинейная выборка с альфой (премультиплицированно, чтобы прозрачный край не темнел)
  function bilA(b, x, y, od, o) {
    const W = b.w - 1, H = b.h - 1; x = x < 0 ? 0 : x > W ? W : x; y = y < 0 ? 0 : y > H ? H : y;
    const x0 = x | 0, y0 = y | 0, x1 = x0 < W ? x0 + 1 : W, y1 = y0 < H ? y0 + 1 : H, fx = x - x0, fy = y - y0, d = b.d;
    const p = (y0 * b.w + x0) * 4, q = (y0 * b.w + x1) * 4, r = (y1 * b.w + x0) * 4, s = (y1 * b.w + x1) * 4;
    const wp = d[p + 3] * ((1 - fx) * (1 - fy)), wq = d[q + 3] * (fx * (1 - fy)), wr = d[r + 3] * ((1 - fx) * fy), ws = d[s + 3] * (fx * fy), a = wp + wq + wr + ws;
    if (a > 0) for (let k = 0; k < 3; k++) od[o + k] = (d[p + k] * wp + d[q + k] * wq + d[r + k] * wr + d[s + k] * ws) / a;
    od[o + 3] = a;
  }
  // Откуда берутся пиксели участка r кадра S: ровно эта часть кадра и нужна на входе (не «запас» шириной в наибольший сдвиг:
  // предмет, убранный за край, превращал сохранение 24 Мп в тысячи крошечных тайлов). Внутри клетки сетки точка источника —
  // среднее между её углами, поэтому хватает узлов вокруг участка.
  function liqSrc(op, r, S) {
    const F = liqField(op, S.info, S.src); if (!F.max) return r;
    const kx = F.cell * S.sx, ky = F.cell * S.sy, { nx, ny } = F, i0 = Math.min(nx - 2, Math.max(0, Math.floor(r.x / kx))), i1 = Math.min(nx - 1, Math.ceil((r.x + r.w) / kx)), j0 = Math.min(ny - 2, Math.max(0, Math.floor(r.y / ky))), j1 = Math.min(ny - 1, Math.ceil((r.y + r.h) / ky));
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (let j = j0; j <= j1; j++) for (let i = i0, n = j * nx + i0; i <= i1; i++, n++) { const X = i * kx + F.dx[n] * S.sx, Y = j * ky + F.dy[n] * S.sy; if (X < x0) x0 = X; if (X > x1) x1 = X; if (Y < y0) y0 = Y; if (Y > y1) y1 = Y; }
    const fold = (a, b, W) => { // за краем кадра — отражение (v: 2) или крайний пиксель
      if (op.v === 2) { if (a < 0) { b = Math.max(b, -a); a = Math.min(Math.max(0, b), 0); } if (b > W) { a = Math.min(a, 2 * W - b); b = W; } }
      a = Math.max(0, Math.min(W - 2, Math.floor(a) - 2)); return [a, Math.min(W, Math.max(a + 2, Math.ceil(b) + 2))];
    };
    const [ax, bx] = fold(x0, x1, S.GW), [ay, by] = fold(y0, y1, S.GH), X0 = Math.min(ax, r.x), Y0 = Math.min(ay, r.y), q = boxPx(F, F.box, S, r);
    if (q.w === r.w && q.h === r.h) return { x: ax, y: ay, w: bx - ax, h: by - ay }; // сдвинут весь участок — то, что было на его месте, не нужно
    return G.R.clamp({ x: X0, y: Y0, w: Math.max(bx, r.x + r.w) - X0, h: Math.max(by, r.y + r.h) - Y0 }, S.GW, S.GH);
  }
  // Деформация участка q (px кадра S) из inp (часть кадра с углом ix, iy) в пиксели od холста с углом ox, oy и шириной ow
  function liqPixels(F, inp, ix, iy, S, q, od, ox, oy, ow, mirror, clear) {
    const { cell, nx, ny } = F, sx = S.sx, sy = S.sy, W = S.GW, H = S.GH, d = inp.d, iw = inp.w, mx = iw - 1, my = inp.h - 1, D = F.dx, V = F.dy;
    for (let y = q.y; y < q.y + q.h; y++) {
      const Yf = (y + 0.5) / sy, gy = Math.min(ny - 1.001, Math.max(0, Yf / cell)), y0 = gy | 0, fy = gy - y0;
      for (let x = q.x, o = ((y - oy) * ow + q.x - ox) * 4; x < q.x + q.w; x++, o += 4) {
        const Xf = (x + 0.5) / sx, gx = Math.min(nx - 1.001, Math.max(0, Xf / cell)), x0 = gx | 0, fx = gx - x0, i = y0 * nx + x0;
        let X = (Xf + (D[i] * (1 - fx) + D[i + 1] * fx) * (1 - fy) + (D[i + nx] * (1 - fx) + D[i + nx + 1] * fx) * fy) * sx, Y = (Yf + (V[i] * (1 - fx) + V[i + 1] * fx) * (1 - fy) + (V[i + nx] * (1 - fx) + V[i + nx + 1] * fx) * fy) * sy;
        if (mirror) { if (X < 0) X = -X; else if (X > W) X = 2 * W - X; if (Y < 0) Y = -Y; else if (Y > H) Y = 2 * H - Y; X = X < 0 ? 0 : X > W ? W : X; Y = Y < 0 ? 0 : Y > H ? H : Y; }
        X -= 0.5 + ix; Y -= 0.5 + iy; if (clear) { bilA(inp, X, Y, od, o); continue; }
        X = X < 0 ? 0 : X > mx ? mx : X; Y = Y < 0 ? 0 : Y > my ? my : Y;
        const u = X | 0, v = Y | 0, a = X - u, b = Y - v, p = (v * iw + u) * 4, r = u < mx ? 4 : 0, t = v < my ? iw * 4 : 0, w0 = (1 - a) * (1 - b), w1 = a * (1 - b), w2 = (1 - a) * b, w3 = a * b;
        od[o] = d[p] * w0 + d[p + r] * w1 + d[p + t] * w2 + d[p + t + r] * w3; od[o + 1] = d[p + 1] * w0 + d[p + r + 1] * w1 + d[p + t + 1] * w2 + d[p + t + r + 1] * w3;
        od[o + 2] = d[p + 2] * w0 + d[p + r + 2] * w1 + d[p + t + 2] * w2 + d[p + t + r + 2] * w3; od[o + 3] = 255;
      }
    }
  }
  const hasClear = (b) => { for (let i = 3; i < b.d.length; i += 4) if (b.d[i] < 255) return true; return false; }; // прозрачное едет вместе с цветом, иначе за краем фигуры тянулась бы чернота
  // Узлы сетки {i0…j1} → px кадра S, не шире участка r
  const boxPx = (F, b, S, r) => { const kx = F.cell * S.sx, ky = F.cell * S.sy, x0 = Math.max(r.x, Math.floor(b.i0 * kx) - 1), y0 = Math.max(r.y, Math.floor(b.j0 * ky) - 1); return { x: x0, y: y0, w: Math.max(0, Math.min(r.x + r.w, Math.ceil(b.i1 * kx) + 1) - x0), h: Math.max(0, Math.min(r.y + r.h, Math.ceil(b.j1 * ky) + 1) - y0) }; };
  // Участок r кадра из холста c, который покрывает inR (см. liqSrc)
  function applyLiquify(c, op, inR, r, S) {
    const F = liqField(op, S.info, S.src), out = U.canvas(r.w, r.h), x = out.getContext('2d'); x.drawImage(c, inR.x - r.x, inR.y - r.y);
    const q = F.box && boxPx(F, F.box, S, r); if (!q || !q.w || !q.h) return out;
    const inp = bufOf(c), id = x.createImageData(q.w, q.h); liqPixels(F, inp, inR.x, inR.y, S, q, id.data, q.x, q.y, q.w, op.v === 2, hasClear(inp));
    x.putImageData(id, q.x - r.x, q.y - r.y); return out;
  }
  // Пластика под пальцем: вход и готовая картинка остаются в памяти, пересчитывается только то, что изменил палец.
  // Холст один и тот же на все кадры — в кэш шагов он не попадает. Их два: во время мазка (вполовину) и полный, у каждого своё «ещё не пересчитано».
  const uni = (a, b) => (!a ? b : !b ? a : { i0: Math.min(a.i0, b.i0), i1: Math.max(a.i1, b.i1), j0: Math.min(a.j0, b.j0), j1: Math.max(a.j1, b.j1) });
  function liveLiquify(P, op, k, S) {
    const whole = { x: 0, y: 0, w: S.GW, h: S.GH }, key = `${S.opsKeys[k - 1]}|${op.id}|${op.v}|${S.GW}x${S.GH}`, F = liqField(op, S.info, S.src), all = P.liqLive || (P.liqLive = new Map()), n = S.GW + 'x' + S.GH; let L = all.get(n);
    if (F.dirty) { for (const q of all.values()) if (q.F === F) q.dirty = uni(q.dirty, F.dirty); F.dirty = null; }
    if (!L || L.key !== key || L.F !== F) {
      const c = P.stage(whole, k - 1, S), inp = bufOf(c), cv = U.canvas(S.GW, S.GH); cv.getContext('2d').drawImage(c, 0, 0);
      if (L) L.cv.width = 0; all.delete(n); if (all.size > 1) { const [m, old] = all.entries().next().value; old.cv.width = 0; all.delete(m); }
      all.set(n, L = { key, F, inp, cv, clear: hasClear(inp), dirty: F.box });
    }
    const q = L.dirty && boxPx(F, L.dirty, S, whole); L.dirty = null;
    if (q && q.w > 0 && q.h > 0) { const x = L.cv.getContext('2d'), id = x.createImageData(q.w, q.h); liqPixels(F, L.inp, 0, 0, S, q, id.data, q.x, q.y, q.w, op.v === 2, L.clear); x.putImageData(id, q.x, q.y); }
    return L.cv;
  }

  Object.assign(OPS, {
    erase: { margin: () => 0, run },
    clone: { margin: () => 0, run },
    liquify: {
      from: liqSrc, draw: applyLiquify, live: liveLiquify,
    },
  });
  root.PXHeal = { liqField, liqFieldLayer, warpImage, warpLive, dropLive, flood, brush: { flat, rate, CORE } };
})(typeof self !== 'undefined' ? self : globalThis);
