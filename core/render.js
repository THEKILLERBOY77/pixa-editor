// Конвейер Pixa: документ → картинка в любом масштабе.
//   stage(rect, k)  — участок кадра G после геометрии и первых k растровых операций (CPU),
//                     каждой операции даётся запас по краю (margin), поэтому тайлы стыкуются без швов;
//   GL              — цвет, текстура, атмосфера, оптика, рамка/холст, HD (gl.js);
//   слои            — текст, рисунки, фото, вырезки и фигуры поверх (в разрешении экспорта).
// Геометрия задаётся проективной матрицей F (3×3); без перспективы она аффинная и рисуется canvas,
// с перспективой — через WebGL (Engine.warp).
// Превью: тот же конвейер на прокси (~2560 px). Экспорт: оригинальное разрешение, полосами тайлов,
// строки уходят в воркер-энкодер, кадр целиком в памяти не живёт.
(function (root) {
  'use strict';
  const G = root.PXGeom, M = G.M, P3 = G.P3, U = PX.U;
  const CANVAS_LIMIT = 16 * 1024 * 1024; // площадь canvas в Safari iOS
  const SIDE_LIMIT = 8192;               // сторона холста участка (с запасом под iOS)
  const TEX_AREA = 2048 * 2048;          // текстура участка в GL (их 3–5 таких на тайл — бережём видеопамять)
  const L_SIZE = 512;                    // общая уменьшенная копия кадра для широких эффектов
  // Размеры тайлов экспорта по убыванию: берётся первый, у которого все холсты конвейера в лимите
  const TILES = [[2048, 1024], [1536, 1024], [1024, 1024], [1024, 768], [1024, 512], [768, 512], [512, 512], [512, 384], [384, 384], [384, 256], [256, 256], [256, 128], [128, 128], [128, 64], [64, 64]];
  const LOST = 'Видеопамять сброшена системой — повторите сохранение';
  const TOO_BIG = 'Эффекты сдвигают пиксели слишком далеко для сохранения в полном размере. Уменьшите силу самых сильных эффектов или уберите часть из них';
  const release = (c) => { if (c && c.width) { c.width = 0; c.height = 0; } };
  // Приложение свернули — iOS молча отбрасывает работу видеочипа: контекст цел, ошибок нет, а холст пустой.
  // hides — сколько раз сворачивали; shown() — ждёт, пока страница на экране: в фоне кадр анимации не приходит
  // (таймер — на случай, когда браузер не рисует и видимую страницу); spoiled(t) — нарисованное в момент t могло пропасть:
  // приложение было свёрнуто или его свернули не позже 1,5 с после этого (событие приходит чуть позже, чем отказывает видеочип).
  let hides = 0, hidAt = -1e9, backAt = -1e9;
  if (root.document) document.addEventListener('visibilitychange', () => { if (document.hidden) { hides++; hidAt = performance.now(); } else backAt = performance.now(); });
  const spoiled = (t) => t > hidAt - 1500 && (document.hidden || t < backAt);
  const shown = () => new Promise((r) => { const ok = () => { if (!document.hidden) { clearInterval(t); r(); } }, t = setInterval(ok, 500); requestAnimationFrame(ok); });
  const FILL = { color: 0, grad: 1, blur: 2 };
  // Запас операции по краю: число (одинаково по осям) или [по x, по y] → [mx, my] в целых px
  const mxy = (m) => (Array.isArray(m) ? [Math.ceil(m[0] || 0), Math.ceil(m[1] || 0)] : [Math.ceil(m || 0), Math.ceil(m || 0)]);

  // ===== Кисть «Вернуть» =====
  // Покрытие мазками: холст w×h, непрозрачность — насколько вернуть (null — здесь мазков нет). map — px исходника → px холста, k — масштаб.
  // Мазок: {pts, w — ширина в долях длинной стороны, k — сила, neg — здесь снова рисовали инструментом}. Мягкий край — шесть вложенных линий.
  function strokeMask(list, src, map, k, w, h) {
    let c = null, t = null; const long = Math.max(src.w, src.h);
    for (const s of list) {
      const pts = s.pts.map(([u, v]) => map(u * src.w, v * src.h)), W = s.w * long * k; let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
      for (const [x, y] of pts) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
      x0 = Math.max(0, Math.floor(x0 - W / 2) - 1); y0 = Math.max(0, Math.floor(y0 - W / 2) - 1); const bw = Math.min(w, Math.ceil(x1 + W / 2) + 1) - x0, bh = Math.min(h, Math.ceil(y1 + W / 2) + 1) - y0;
      if (bw <= 0 || bh <= 0 || (s.neg && !c)) continue;
      c = c || U.canvas(w, h); t = t || U.canvas(w, h); const x = c.getContext('2d'), tx = t.getContext('2d');
      tx.clearRect(x0, y0, bw, bh); tx.lineCap = tx.lineJoin = 'round'; tx.globalCompositeOperation = 'lighter'; tx.strokeStyle = tx.fillStyle = 'rgba(255,255,255,0.17)';
      for (const f of [1, 0.92, 0.84, 0.76, 0.68, 0.6]) {
        tx.beginPath(); if (pts.length === 1) { tx.arc(pts[0][0], pts[0][1], (W * f) / 2, 0, 7); tx.fill(); continue; }
        tx.lineWidth = W * f; tx.moveTo(pts[0][0], pts[0][1]); for (const p of pts) tx.lineTo(p[0], p[1]); tx.stroke();
      }
      x.globalAlpha = s.k == null ? 1 : s.k; x.globalCompositeOperation = s.neg ? 'destination-out' : 'source-over'; x.drawImage(t, x0, y0, bw, bh, x0, y0, bw, bh);
    }
    if (t) release(t); return c;
  }
  // out = out·(1 − m) + b·m — точно, без потери прозрачности; холст b портится
  function blendBack(out, b, m) {
    const x = out.getContext('2d'), y = b.getContext('2d'), put = (q, op, im) => { q.setTransform(1, 0, 0, 1, 0, 0); q.globalAlpha = 1; q.globalCompositeOperation = op; q.drawImage(im, 0, 0); };
    put(x, 'destination-out', m); put(y, 'destination-in', m); put(x, 'lighter', b); x.globalCompositeOperation = y.globalCompositeOperation = 'source-over';
  }
  // Какие шаги под собой убирает возврат: skip — 'all' или список видов (spot — точечные удаления из «Ретуши»)
  // quick — авто-ретушь «Быстрой правки», tpl — эффекты шаблона: у них свои инструменты
  const SKIP = { mosaic: (o) => o.tool === 'mosaic', effect: (o) => o.type === 'effect' && !o.tool, tpl: (o) => o.type === 'effect' && !!o.tpl, spot: (o) => o.by === 'retouch', erase: (o) => o.type === 'erase' && o.by !== 'retouch', quick: (o) => o.type === 'retouch' && !!o.quick, retouch: (o) => o.type === 'retouch' && !o.quick };
  const skips = (op, o) => op.skip === 'all' || op.skip.some((t) => (SKIP[t] ? SKIP[t](o) : o.type === t));
  // Цвет без того, что возвращает кисть: f — без фильтра, a — без настроек, q — без «Быстрой правки», t — без шаблона
  const LESS = { f: (c) => Object.assign({}, c, { filter: null }), a: (c) => ({ adj: {}, filter: c.filter, quick: c.quick, tpl: c.tpl }), q: (c) => Object.assign({}, c, { quick: null }), t: (c) => root.PXDoc.noTpl(c) };
  const seen = (c) => JSON.stringify(Object.keys(c).sort().map((k) => { const v = c[k]; return !v || ['back', 'tpl', 'autoBase'].includes(k) || (k === 'filter' && v.id === 'none') || (typeof v === 'object' && !Object.keys(v).length) ? 0 : k === 'adj' ? Object.keys(v).filter((a) => v[a]).sort().map((a) => [a, v[a]]) : [k, v]; }).filter((v) => v && v.length));
  const colorHas = (c, k) => seen(LESS[k](c)) !== seen(c); // есть ли что возвращать

  // ===== Растровые операции =====
  const OPS = {
    // Там, где провели кистью «Вернуть», — картинка без шагов skip, которые стоят ниже; всё, что добавят позже, ляжет и сюда
    back: {
      margin: () => 0,
      apply(c, op, rc, P, S) {
        if (!S.ops.slice(0, rc.kIndex - 1).some((o) => skips(op, o))) return c; // убирать нечего
        const m = strokeMask(op.strokes, S.src, rc.map, rc.k, rc.rect.w, rc.rect.h); if (!m) return c;
        const A = P.altS(S, rc.kIndex), b0 = P.stage(rc.rect, A.ops.length, A), b = A.cache ? U.clone(b0) : b0, out = U.clone(c);
        blendBack(out, b, m); release(b); release(m); return out;
      },
    },
    // Эффекты — рецепты движка effects.js; доступ к остальному кадру даёт effectCtx
    effect: {
      margin: (op, rc) => PX.effects.margin(op, rc.eo),
      pull: (op) => PX.effects.pullsCur(op),
      apply: (c, op, rc, P, S) => PX.effects.apply(c, op, rc.eo, P.effectCtx(op, rc, S)),
    },
    // Ретушь лица, макияж, кисть, фигура — core/retouch.js (по точкам лиц и фигур из analysis)
    retouch: {
      margin: (op, rc) => root.PXRetouch.margin(op, rc),
      apply: (c, op, rc) => root.PXRetouch.apply(c, op, rc),
    },
    // Фон вокруг объекта. Объект — вырезка (op.mask, id маски) или человек (сегментатор).
    // mode: transparent | color | grad | photo | texture | blur ; shadow — сила тени, outline — {color, w}
    bg: {
      margin: (op, rc) => (op.mode === 'blur' ? bgBlurR(op, rc.eo.unit) * 3 + 2 : 0),
      apply: (c, op, rc, P, S) => {
        const sub = subjectOf(op, S); if (!sub) return c;
        const w = c.width, h = c.height, eo = rc.eo;
        const toTile = (img) => { const m = U.canvas(w, h); P.drawSrc(m.getContext('2d'), rc.rect, S, img); return m; };
        const mt = root.PXMask.sharpen(toTile(sub.c), c, op.mask && !op.shift && !op.feather ? op.mask : null, sub.c, S.src, rc.k * S.src.w / sub.c.width, toTile); // край вырезки — по фото в полном разрешении
        if (op.mode === 'blur') {
          const r = PX.ai.applyBackground(c, PX.ai.maskArray(mt), 'blur', null, Object.assign({ r: bgBlurR(op, eo.unit) }, eo));
          release(mt); return r.canvas;
        }
        const out = U.canvas(w, h), ox = out.getContext('2d');
        if (op.mode === 'color') { ox.fillStyle = Array.isArray(op.fill) ? op.fill[0] : op.fill || '#ffffff'; ox.fillRect(0, 0, w, h); }
        if (op.mode === 'color' && Array.isArray(op.fill) && op.fill.length > 1) root.PXBg.fillGrad(ox, { colors: op.fill, angle: 135 }, w, h, eo);
        if (op.mode === 'grad' && op.grad) root.PXBg.fillGrad(ox, op.grad, w, h, eo);
        if (op.mode === 'photo') { const im = root.PXAssets.img(op.asset, !!S.full); if (im) root.PXBg.drawCover(ox, im, eo); }
        if (op.mode === 'texture') root.PXBg.drawTex(ox, op.tex, eo, !!S.full); // на экспорте — в полном разрешении по тайлу
        if (op.shadow > 0) { const sh = toTile(root.PXMask.shadow(sub.key, sub.c, 0.018, 0.022)); ox.globalAlpha = Math.min(1, op.shadow); ox.drawImage(sh, 0, 0); ox.globalAlpha = 1; release(sh); }
        if (op.outline && op.outline.w > 0) {
          const ol = toTile(root.PXMask.outline(sub.key, sub.c, op.outline.w)), olx = ol.getContext('2d');
          olx.globalCompositeOperation = 'source-in'; olx.fillStyle = op.outline.color || '#ffffff'; olx.fillRect(0, 0, w, h); ox.drawImage(ol, 0, 0); release(ol);
        }
        const subj = U.clone(c), sx = subj.getContext('2d'); sx.globalCompositeOperation = 'destination-in'; sx.drawImage(mt, 0, 0);
        ox.drawImage(subj, 0, 0); release(subj); release(mt);
        return out;
      },
    },
  };

  const bgBlurR = (op, unit) => Math.round(PX.ai.bgBlurRadius(unit) * (op.k != null ? 0.35 + op.k * 1.65 : 1));
  // Маска объекта для «Фона» в пространстве исходника: {key, c}
  function subjectOf(op, S) {
    let key, c;
    if (op.mask) { const a = root.PXAssets && root.PXAssets.get(op.mask); if (!a) return null; key = op.mask; c = a.prev; }
    else { c = S.analysis && S.analysis.personMask; if (!c) return null; key = 'person|' + S.src.id; }
    if (op.shift || op.feather) { c = root.PXMask.refined(key, c, op.shift || 0, op.feather || 0); key += `|${op.shift || 0}|${op.feather || 0}`; }
    return { key, c };
  }

  let lcN = 0; // номер общей копии: видеокарта держит карты именно этой копии (список правок тот же, а картинка могла измениться)
  class Pipeline {
    constructor() { this.cache = new Map(); this.levels = new Map(); this.fxCache = new Map(); this.gl = null; this.glExport = null; this.Lcache = this.LcacheO = null; this.glWait = 5000; }

    // Контекст масштаба: документ, геометрия, масштаб s относительно полного размера кадра G.
    makeS(doc, src, analysis, s, opts = {}) {
      const info = G.info(doc.geo, src.w, src.h, { noCrop: opts.noCrop });
      const GW = Math.max(1, Math.round(info.gw * s)), GH = Math.max(1, Math.round(info.gh * s));
      const sx = GW / info.gw, sy = GH / info.gh;
      const ops = opts.original ? [] : doc.ops.filter((o) => o.enabled !== false);
      const base = `${src.id}|${JSON.stringify(doc.geo)}|${opts.noCrop ? 1 : 0}|${GW}x${GH}${opts.full ? 'F' : ''}${doc.aside ? 'A' : ''}`; // F — из полного кадра, а не из копии для экрана: масштаб может совпасть, резкость — нет
      const opsKeys = [base]; for (let i = 0; i < ops.length; i++) opsKeys.push(opsKeys[i] + '|' + JSON.stringify(ops[i]));
      return { doc, src, analysis, info, s, GW, GH, sx, sy, ops, opsKeys, full: opts.full || null, cache: !!opts.cache, gl: opts.gl || this.gl, noCrop: opts.noCrop };
    }
    // Те же правки до шага k, но без тех, что убирает возврат op = S.ops[k − 1]. Удаления в них — с теми же решениями, что у самого кадра (aside)
    altS(S, k) {
      const m = S.alts || (S.alts = []), op = S.ops[k - 1];
      return m[k] || (m[k] = this.makeS(Object.assign({}, S.doc, { ops: S.ops.slice(0, k - 1).filter((o) => !skips(op, o)), aside: true }), S.src, S.analysis, S.s, { full: S.full, gl: S.gl, cache: S.cache, noCrop: S.noCrop }));
    }
    // F участка: px исходника → px участка (3×3)
    Fr(rect, S) { return P3.mul(P3.fromA(M.chain(M.T(-rect.x, -rect.y), M.S(S.sx, S.sy))), S.info.F); }
    rc(rect, S) {
      const Fr = this.Fr(rect, S);
      return { rect, Fr, map: (x, y) => P3.apply(Fr, x, y), k: M.scale(M.mul(M.S(S.sx, S.sy), S.info.A)), src: S.src, analysis: S.analysis, info: S.info,
        eo: { unit: Math.max(S.GW, S.GH), ox: rect.x, oy: rect.y, fw: S.GW, fh: S.GH } };
    }

    // Рисует в ctx участок rect кадра G. img — картинка в пространстве исходника (маска и т. п.);
    // без img рисуется сам исходник (прокси или полное разрешение).
    drawSrc(ctx, rect, S, img) {
      const src = S.src, scale = M.scale(S.info.A) * S.sx;
      ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
      if (!S.info.persp) {
        const Mx = M.chain(M.T(-rect.x, -rect.y), M.S(S.sx, S.sy), S.info.A);
        if (!img) return src.draw(ctx, Mx, S.full);
        ctx.setTransform(...M.mul(Mx, M.S(src.w / img.width, src.h / img.height))); ctx.drawImage(img, 0, 0); ctx.setTransform(1, 0, 0, 1, 0, 0); return;
      }
      // перспектива: px участка → px исходника → px картинки
      const Gi = P3.inv(this.Fr(rect, S));
      let pic = img, k, ox = 0, oy = 0, tmp = null;
      if (img) k = img.width / src.w;
      else if (!S.full || scale <= src.ps * 1.001) { pic = src.proxy; k = src.proxy.width / src.w; }
      else {
        // берём из полного кадра только прообраз участка
        let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
        for (const [x, y] of [[0, 0], [rect.w, 0], [rect.w, rect.h], [0, rect.h]]) { const [u, v] = P3.apply(Gi, x, y); x0 = Math.min(x0, u); y0 = Math.min(y0, v); x1 = Math.max(x1, u); y1 = Math.max(y1, v); }
        x0 = Math.max(0, Math.floor(x0) - 2); y0 = Math.max(0, Math.floor(y0) - 2); x1 = Math.min(src.w, Math.ceil(x1) + 2); y1 = Math.min(src.h, Math.ceil(y1) + 2);
        const cw = Math.max(1, x1 - x0), ch = Math.max(1, y1 - y0);
        k = Math.min(1, Math.sqrt(CANVAS_LIMIT * 0.95 / (cw * ch)), S.gl.maxTex / Math.max(cw, ch));
        tmp = U.canvas(cw * k, ch * k); const tx = tmp.getContext('2d'); tx.imageSmoothingQuality = 'high';
        tx.setTransform(...M.chain(M.S(tmp.width / cw, tmp.height / ch), M.T(-x0, -y0), S.full.m)); tx.drawImage(S.full.img, 0, 0);
        pic = tmp; ox = x0; oy = y0; k = tmp.width / cw;
      }
      const GiImg = P3.mul(P3.fromA([k, 0, 0, k, -ox * k, -oy * k]), Gi);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.drawImage(S.gl.warp(pic, GiImg, rect.w, rect.h), 0, 0);
      if (tmp) release(tmp);
    }

    stage(rect, k, S) {
      if (S.live && k && k === S.ops.length && OPS[S.ops[k - 1].type].live) return OPS[S.ops[k - 1].type].live(this, S.ops[k - 1], k, S); // верхний шаг рисуют пальцем
      const key = S.cache ? `${S.opsKeys[k]}|${G.R.key(rect)}` : null;
      if (key && this.cache.has(key)) { const v = this.cache.get(key); this.cache.delete(key); this.cache.set(key, v); return v; }
      if (!key && k > 0) { const b = this.readyAt(rect, k, S); if (b) { const c = U.canvas(b.w, b.h); U.ctx(c).putImageData(new ImageData(b.d, b.w, b.h), 0, 0); return c; } }
      let out;
      if (k === 0) {
        out = U.canvas(rect.w, rect.h);
        this.drawSrc(out.getContext('2d'), rect, S, null);
      } else {
        const op = S.ops[k - 1], def = OPS[op.type];
        if (!def) out = this.stage(rect, k - 1, S);
        else if (def.run) { // удаления, штампы и заплатки подряд — на одном холсте, от ближайшего готового шага
          let j = k - 1; while (j > 0 && (OPS[S.ops[j - 1].type] || {}).run && !this.readyAt(rect, j, S)) j--;
          out = def.run(this, rect, j, k, S);
        } else if (def.from) { // пластика: каждый участок берётся со своего места — нужна ровно эта часть кадра
          const inR = rect.w === S.GW && rect.h === S.GH ? rect : def.from(op, rect, S), input = this.stage(inR, k - 1, S);
          out = def.draw(input, op, inR, rect, S); if (!S.cache) release(input);
        } else {
          const [mx, my] = mxy(def.margin(op, this.rc(rect, S)));
          const inR = G.R.clamp(G.R.expand(rect, mx, my), S.GW, S.GH);
          // эффект, который сам берёт пиксели из других мест кадра, входной участок не считает
          const input = def.pull && def.pull(op) ? null : this.stage(inR, k - 1, S);
          const rc = this.rc(inR, S); rc.kIndex = k; rc.need = { x: rect.x - inR.x, y: rect.y - inR.y, w: rect.w, h: rect.h }; // остальное — запас, его обрежем
          const res = def.apply(input, op, rc, this, S);
          const same = inR.x === rect.x && inR.y === rect.y && inR.w === rect.w && inR.h === rect.h;
          out = same ? res : U.crop(res, rect.x - inR.x, rect.y - inR.y, rect.w, rect.h);
          if (!S.cache) { if (res !== input) release(input); if (!same) release(res); }
        }
      }
      // keep — холст хранит конвейер и больше не меняет: движок эффектов может держать его в видеопамяти
      if (key) { out.keep = true; this.cache.set(key, out); while (this.cache.size > 10) this.cache.delete(this.cache.keys().next().value); }
      return out;
    }

    // Весь кадр после первых k операций в уменьшенном виде (длинная сторона ≤ long) — общий для всех тайлов.
    level(S, k, long) {
      const s = Math.min(S.sx, long / Math.max(S.info.gw, S.info.gh));
      const S2 = Math.abs(s - S.sx) < 1e-9 ? S : this.makeS(S.doc, S.src, S.analysis, s, { full: S.full, gl: S.gl, noCrop: S.noCrop });
      const key = S2.opsKeys[k] + '|lvl';
      let v = this.levels.get(key);
      if (v) { this.levels.delete(key); this.levels.set(key, v); } // нужная сейчас — в конец очереди на удаление
      else {
        const whole = { x: 0, y: 0, w: S2.GW, h: S2.GH };
        const c = S2 === S && S.cache ? this.stage(whole, k, S) : this.stage(whole, k, Object.assign({}, S2, { cache: false }));
        c.keep = true;
        // buf — пиксели копии: читаются, только если нужны (эффект на видеочипе берёт сам холст)
        v = { c, key, S: S2, b: null, get buf() { return this.b || (this.b = { w: this.c.width, h: this.c.height, d: U.ctx(this.c).getImageData(0, 0, this.c.width, this.c.height).data }); } };
        this.levels.set(key, v); while (this.levels.size > 4) this.levels.delete(this.levels.keys().next().value);
      }
      return v;
    }
    // Маска человека на участке rect (0..255) или null
    personArr(rect, S) {
      const mk = S.analysis && S.analysis.personMask; if (!mk) return null;
      const m = U.canvas(rect.w, rect.h), mx = m.getContext('2d', { willReadFrequently: true });
      this.drawSrc(mx, rect, S, mk); const r = PX.ai.maskArray(m); release(m); return r;
    }
    // В картинке после k шагов может быть прозрачность (и у своего фото-фона — PNG)
    seeThrough(S, k) { return !!(S.src.of || S.src).hasAlpha || S.ops.slice(0, k).some((o) => o.type === 'bg' && (o.mode === 'transparent' || o.mode === 'photo')); }
    // Доступ эффекта к конвейеру: общая уменьшенная копия, другие места кадра, маска человека, маска-кисть
    effectCtx(op, rc, S) {
      const P = this, k = rc.kIndex, inR = rc.rect, LOWL = PX.effects.LOW;
      let lowV = null; const low = () => lowV || (lowV = P.level(S, k - 1, LOWL));
      return {
        w: inR.w, h: inR.h, need: rc.need, cache: P.fxCache, own: !S.cache, // own — холст input() никому больше не нужен
        alpha: P.seeThrough(S, k - 1),
        input: () => P.stage(inR, k - 1, S),
        lowKey: () => low().key, lowBuf: () => low().buf, lowCanvas: () => low().c,
        // r — прямоугольник кадра (px масштаба S); буфер (или холст) покрывает его в масштабе f
        region: (r) => P.regionAt(S, k - 1, r), regionCanvas: (r) => P.regionCv(S, k - 1, r),
        person: () => P.personArr(inR, S),
        personLow: () => { const v = low(); return P.personArr({ x: 0, y: 0, w: v.S.GW, h: v.S.GH }, v.S); },
        mask: () => P.effMask(op, rc, S),
      };
    }
    // Маска-кисть эффекта на участке: где эффект есть (255) и где нет (0). Штрихи в долях исходника, мягкий край из трёх слоёв.
    // У каждого мазка свой режим: e = 1 — «стереть эффект», иначе «только здесь» (у старых мазков без e — общий mask.mode).
    // Мазки идут по порядку: подряд идущие одного режима складываются, затем добавляются к маске или вычитаются из неё.
    // Если первым идёт стирание — эффект сначала есть везде.
    effMask(op, rc, S) {
      const M0 = op.mask || {}, st = M0.strokes || [], polys = M0.polys || []; if (!st.length && !polys.length) return null;
      const r = rc.rect, c = U.canvas(r.w, r.h), x = c.getContext('2d', { willReadFrequently: true }), long = Math.max(S.src.w, S.src.h);
      const isE = (s) => (s.e != null ? !!s.e : M0.mode === 'erase');
      x.fillStyle = '#fff';
      if (!polys.length && isE(st[0])) x.fillRect(0, 0, r.w, r.h);
      // прямоугольники мозаики — чёткие многоугольники (углы в долях исходника)
      for (const pg of polys) { x.beginPath(); pg.forEach(([u, v], i) => { const [px, py] = rc.map(u * S.src.w, v * S.src.h); if (i) x.lineTo(px, py); else x.moveTo(px, py); }); x.closePath(); x.fill(); }
      for (let i = 0; i < st.length;) {
        const er = isE(st[i]), t = U.canvas(r.w, r.h), tx = t.getContext('2d');
        tx.lineCap = tx.lineJoin = 'round'; tx.globalCompositeOperation = 'lighter';
        for (; i < st.length && isE(st[i]) === er; i++) {
          const s = st[i], pts = s.pts.map(([u, v]) => rc.map(u * S.src.w, v * S.src.h)), w = s.w * long * rc.k;
          for (const f of [1, 0.8, 0.6]) {
            tx.strokeStyle = tx.fillStyle = 'rgba(255,255,255,0.34)'; tx.lineWidth = w * f; tx.beginPath(); tx.moveTo(pts[0][0], pts[0][1]);
            if (pts.length === 1) { tx.arc(pts[0][0], pts[0][1], (w * f) / 2, 0, 7); tx.fill(); } else { for (const p of pts) tx.lineTo(p[0], p[1]); tx.stroke(); }
          }
        }
        x.globalCompositeOperation = er ? 'destination-out' : 'source-over'; x.drawImage(t, 0, 0); release(t);
      }
      const r2 = PX.ai.maskArray(c); release(c); return r2;
    }

    // Общая уменьшенная копия кадра (до цвета) — одна и та же для превью и экспорта.
    // Плюс «воздух» для дымки — средний цвет самых ярких 0,5 % точек.
    globalL(doc, src, analysis, gl, opts = {}) {
      const info = G.info(doc.geo, src.w, src.h, { noCrop: opts.noCrop });
      const sL = Math.min(1, L_SIZE / Math.max(info.gw, info.gh));
      const S = this.makeS(doc, src, analysis, sL, { cache: false, gl, noCrop: opts.noCrop, original: opts.original });
      const key = S.opsKeys[S.ops.length];
      // stale — быстрый кадр при перетаскивании: годится прежняя копия того же фото и кадрирования
      // копия исходника («до» в сравнении половинками) — отдельно: иначе её взяла бы вместо своей половина «после»
      const slot = opts.original ? 'LcacheO' : 'Lcache', C = this[slot];
      if (C && (C.key === key || (opts.stale && (C.key + '|').startsWith(S.opsKeys[0] + '|')))) return C;
      const L = this.stage({ x: 0, y: 0, w: S.GW, h: S.GH }, S.ops.length, S);
      const d = U.ctx(L).getImageData(0, 0, L.width, L.height).data, n = L.width * L.height, lum = new Float32Array(n);
      for (let i = 0; i < n; i++) lum[i] = d[i * 4] * 0.2126 + d[i * 4 + 1] * 0.7152 + d[i * 4 + 2] * 0.0722;
      const sorted = Float32Array.from(lum).sort(), thr = sorted[Math.floor(n * 0.995)];
      let r = 0, g = 0, b = 0, c = 0; for (let i = 0; i < n; i++) if (lum[i] >= thr) { r += d[i * 4]; g += d[i * 4 + 1]; b += d[i * 4 + 2]; c++; }
      return (this[slot] = { key, id: ++lcN, L, air: c ? [r / c / 255, g / c / 255, b / c / 255] : [0.85, 0.85, 0.85] });
    }

    // Параметры рамки/холста в масштабе
    frameAt(doc, S, opts = {}) {
      const fr = G.frame(opts.noFrame ? { type: 'none' } : doc.frame, S.info.gw, S.info.gh);
      const ox = Math.round(fr.ox * S.sx), oy = Math.round(fr.oy * S.sy);
      const FW = Math.max(S.GW, Math.round(fr.fw * S.sx)), FH = Math.max(S.GH, Math.round(fr.fh * S.sy));
      const frame = fr.color ? PX.GL.hex2f(fr.color).concat(1) : [0, 0, 0, 0];
      return { fr, I: { x: ox, y: oy, w: S.GW, h: S.GH }, FW, FH, frame, frame2: PX.GL.hex2f(fr.color2 || '#ffffff'), fill: fr.color ? FILL[fr.fill] || 0 : 0, fillAng: (fr.angle || 0) * Math.PI / 180, radius: fr.radius * S.sx };
    }
    glView(F, O, S, extra) { return Object.assign({ O, I: F.I, s: S.sx, long: Math.max(S.info.gw, S.info.gh), frame: F.frame, frame2: F.frame2, fill: F.fill, fillAng: F.fillAng, radius: F.radius, FW: F.FW, FH: F.FH }, extra); }
    params(doc, S, Lc, original) {
      if (original) return { air: Lc.air };
      const p = PX.GL.colorParams(doc.color, S.info, S.src); p.air = Lc.air; return p;
    }

    // ===== Превью =====
    preview(doc, src, analysis, opts = {}) {
      // контекст терялся: участки с перспективой (Engine.warp) могли закэшироваться пустыми
      if (this.gl.gen !== this.glGen) { if (this.glGen != null) this.dropCaches(); this.glGen = this.gl.gen; }
      // fast: true — половина прокси; число — свой масштаб (ползунки эффектов, мельче половины — без пересчёта общей копии)
      const f = opts.fast === true ? 0.5 : opts.fast || 1, s = src.ps * f, was = [...this.cache.values()];
      const S = this.makeS(doc, src, analysis, s, { cache: true, noCrop: opts.noCrop, original: opts.original }); this.ask(S); S.live = opts.live;
      const F = this.frameAt(doc, S, { noFrame: opts.noCrop });
      const Lc = this.globalL(doc, src, analysis, this.gl, Object.assign({ stale: (f < 0.5 || opts.live) && !opts.original }, opts));
      const params = this.params(doc, S, Lc, opts.original);
      const cpu = this.stage({ x: 0, y: 0, w: S.GW, h: S.GH }, S.ops.length, S);
      this.gl.setGlobal(Lc.L, params, Lc.id);
      this.gl.setCurve(params.curve); this.gl.setLUT(PXFilters.lut(params.lutId), params.lutId);
      this.gl.setImage(cpu);
      const O = { x: 0, y: 0, w: F.FW, h: F.FH }, view = this.glView(F, O, S, { T: { x: 0, y: 0, w: S.GW, h: S.GH } });
      if (this.lastOut) { release(this.lastOut); this.lastOut = null; }
      const out = this.lastOut = opts.original ? null : this.colorBack(doc, S, F, O, Lc, this.gl, view); if (!out) this.gl.render(params, view);
      this.lastL = Lc;
      // Холсты, ушедшие из кэша за этот кадр, освобождаем сразу: ползунок даёт десятки кадров в секунду, сборщик мусора не успевает
      const live = new Set(this.cache.values()); for (const v of this.levels.values()) live.add(v.c);
      for (const c of was) if (!live.has(c)) release(c);
      return { S, F, O, base: this.layerBase(S, F, O), params, out };
    }
    // Готовая картинка последнего превью (с возвратами по цвету)
    get out() { return this.lastOut || this.gl.c; }
    // «Вернуть» для цвета: color.back.f — где вернули фильтр, .a — настройки, .q — «Быструю правку», .t — шаблон. Участок O считается ещё раз без них и смешивается по маске.
    // Возвращает холст или null (мазков здесь нет — рисуйте как обычно). Полная картинка считается последней: движок остаётся с её параметрами.
    colorBack(doc, S, F, O, Lc, gl, view) {
      const c = doc.color, b = c.back; if (!b) return null;
      const base = this.layerBase(S, F, O), k = M.scale(P3.jac(base, S.src.w / 2, S.src.h / 2)), G = [];
      for (const n of ['a', 'q', 't', 'f']) if (b[n] && b[n].length && colorHas(c, n)) { const key = JSON.stringify(b[n]), g = G.find((x) => x.key === key); if (g) g.on.push(n); else G.push({ key, on: [n], m: strokeMask(b[n], S.src, (x, y) => P3.apply(base, x, y), k, O.w, O.h) }); }
      const L = G.filter((g) => g.m); if (!L.length) return null;
      const shot = (color) => { const p = this.params({ color }, S, Lc, false); gl.setGlobal(Lc.L, p, Lc.id); gl.setCurve(p.curve); gl.setLUT(PXFilters.lut(p.lutId), p.lutId); gl.render(p, view); return U.clone(gl.c); };
      const build = (q, i) => { if (i === L.length) return shot(q); const w = build(L[i].on.reduce((x, n) => LESS[n](x), q), i + 1), out = build(q, i + 1); blendBack(out, w, L[i].m); release(w); return out; };
      const out = build(c, 0); for (const g of L) release(g.m); return out;
    }
    // Матрица (3×3): px исходника → px холста вывода (для слоёв, жестов и выделения)
    layerBase(S, F, O) { return P3.mul(P3.fromA(M.chain(M.T(F.I.x - O.x, F.I.y - O.y), M.S(S.sx, S.sy))), S.info.F); }

    // Сброс кэшей кадра (после потери контекста: участки с перспективой могли посчитаться на пустом контексте)
    dropCaches() {
      this.cache.clear(); this.Lcache = this.LcacheO = this.liqLive = null; this.fxCache.clear(); if (this.regCache) this.regCache.clear(); if (this.heals) this.heals.clear();
      for (const v of this.levels.values()) if (v.S.full) release(v.c); this.levels.clear();
    }
    // Наибольший холст (площадь и сторона), который понадобится конвейеру для участка rect кадра:
    // запасы операций по краю набираются сверху вниз по стеку и обрезаются кадром — как в stage()
    need(rect, S) {
      let r = rect, a = r.w * r.h, side = Math.max(r.w, r.h);
      for (let k = S.ops.length; k >= 1; k--) {
        const op = S.ops[k - 1], def = OPS[op.type]; if (!def) continue;
        if (def.from) r = def.from(op, r, S);
        else { const [mx, my] = mxy(def.margin(op, this.rc(r, S))); r = G.R.clamp(G.R.expand(r, mx, my), S.GW, S.GH); }
        a = Math.max(a, r.w * r.h); side = Math.max(side, r.w, r.h);
        if (op.type === 'back') { const A = this.altS(S, k), n = this.need(r, A); a = Math.max(a, n.a); side = Math.max(side, n.side); }
        if (def.pull && def.pull(op)) break; // такой эффект сам берёт нужные пиксели (regionAt)
      }
      return { a, side };
    }
    // В свёрнутом приложении работа видеочипа пропадает: расчёт, начатый там, сначала ждёт возвращения
    async awake() { if (root.document && document.hidden) await shown(); }
    // Движок экспорта. Потерянный контекст ждём glWait мс; не вернулся — новый холст и контекст.
    async exportGL() {
      await this.awake();
      let gl = this.glExport;
      if (gl && !(await gl.ready(this.glWait))) { this.glExport = null; try { gl = this.glExport = new PX.GL.Engine(document.createElement('canvas')); } catch (e) { throw new Error(LOST); } }
      if (!gl) gl = this.glExport = new PX.GL.Engine(document.createElement('canvas'));
      return gl;
    }

    // Короткая работа на движке экспорта вне export() (ячейки коллажа): fn(gl) → холст, синхронно.
    // Контекст потерян по ходу — ждём и считаем заново; не вернулся — понятная ошибка, а не испорченная картинка.
    async onGL(fn) {
      for (let att = 0; ;) {
        const gl = await this.exportGL(), v0 = hides; let c = null;
        try { c = fn(gl); } finally { gl.extGlobal = false; gl.gKey = null; }
        await shown(); // приложение сворачивали по ходу — картинка могла выйти пустой
        if (!gl.isLost() && hides === v0) return c;
        if (c) release(c);
        if (gl.isLost() && ++att > 2) throw new Error(LOST);
        this.dropCaches(); gl.forget();
      }
    }

    // ===== Экспорт в оригинальном разрешении =====
    // o: {format:'jpeg'|'png', quality, hd, tile, canvasLimit} ; onProgress(0..1)
    // Тайлы подбираются так, чтобы ни один холст конвейера не превысил лимит Safari (canvasLimit — меньший лимит для тестов);
    // участок, которому лимита не хватает (большой сдвиг у эффектов, дисторсия у края), делится пополам.
    // Потеря WebGL-контекста посреди сохранения: ждём восстановления, загружаем состояние заново и перерисовываем тайл.
    // o.stop — отмена: обещание, которое только отклоняется. Любое ожидание (память видеочипа, сеть, воркер, возвращение
    // в приложение) идёт через till() и обрывается сразу: зависший экспорт не держит очередь следующих.
    async export(doc, src, analysis, o, onProgress) {
      const fmt = o.format === 'png' ? 'png' : 'jpeg', LIM = o.canvasLimit || CANVAS_LIMIT;
      let seen = hides; // сколько раз приложение сворачивали к началу: общая копия кадра считается ещё до первой полосы
      let off = false, pics = null; const stop = o.stop || new Promise(() => {}), till = (p) => Promise.race([p, stop]); stop.catch(() => { off = true; });
      const gl = await till(this.exportGL()); // контекст потерян и не вернулся — не начинаем
      const opening = src.full(), full = await till(opening).catch((e) => { opening.then((f) => f.release(), () => {}); throw e; });
      this.exporting = true;
      const worker = U.worker('core/encode.worker.js');
      let done, fail; const finished = new Promise((r, j) => { done = r; fail = j; }); finished.catch(() => {});
      const acks = []; let inflight = Promise.resolve();
      worker.onmessage = (e) => { const m = e.data; if (m.cmd === 'done') done(m.blob); else if (m.cmd === 'error') fail(new Error(m.message)); else if (m.cmd === 'ack' && acks.length) acks.shift()(); };
      worker.onerror = (e) => fail(new Error(e.message || 'Ошибка воркера кодирования'));
      try {
        const S = this.makeS(doc, src, analysis, 1, { full, gl });
        // Удаления (PatchMatch в воркере). Сбой расчёта хранится как пустое решение, и стёртое молча вернулось бы в файл:
        // такое считаем ещё раз, снова не вышло — ошибка вместо файла
        const failed = () => { const n = S.ops.length, u = this.under(S, n), at = (q, m) => q.ops.slice(0, m).map((op, i) => op.type === 'erase' && this.solved(q, i + 1) && this.removalFor(op, i + 1, q)).filter((r) => r && r.error); return at(S, n).concat(u ? at(this.whole(S).S, u) : []); };
        const healed = async () => {
          for (let again = false; ; again = true) {
            await till(this.prepare(S, S.ops.length, () => !off));
            const bad = failed(); if (!bad.length) return;
            if (again) throw new Error(`не получилось рассчитать удаление объекта (${bad[0].error}). Повторите или отмените это удаление кнопкой ↶`);
            const keys = [...this.solves].filter(([, j]) => bad.includes(j.res)).map(([key]) => key); // и удаления выше: они посчитаны по картинке с этим предметом
            for (const key of [...this.solves.keys()]) if (keys.some((q) => key.startsWith(q))) this.solves.delete(key);
          }
        };
        if (onProgress && S.ops.some((op, i) => op.type === 'erase' && !this.solved(S, i + 1))) onProgress(0, 'Досчитываю удаления…');
        this.hold('файл', S); await healed(); // до тайлов
        if (root.PXAssets) { // наложенные фото — в полном размере
          pics = root.PXAssets.prepareFull(root.PXAssets.used(doc)).catch((e) => { console.warn(e); throw new Error('добавленное фото не прочиталось — уберите этот слой и добавьте фото ещё раз'); });
          await till(pics);
        }
        if (root.PXText) await till(root.PXText.ensure(root.PXText.used(doc))); // шрифты текстов и текстовых кистей
        const F = this.frameAt(doc, S), FW = F.FW, FH = F.FH, long = Math.max(S.info.gw, S.info.gh);
        let Lc = null, params = null, gen = null;
        // Перед тайлом: контекст на месте (иначе ждём восстановления), карты кадра, LUT и кривая загружены в этот контекст.
        // Контекст сменился — всё, что могло считаться через потерянный (перспектива рисуется через GL), считаем заново.
        const sync = async () => {
          for (let att = 0; ; att++) {
            if (gl.isLost()) { await till(this.awake()); if (!(await till(gl.ready(this.glWait)))) throw new Error(LOST); } // свёрнутому приложению контекст не вернут
            if (gen === gl.gen) return;
            if (gen !== null) { this.dropCaches(); gl.forget(); }
            const g0 = gl.gen;
            Lc = this.globalL(doc, src, analysis, gl); params = this.params(doc, S, Lc, false);
            gl.setGlobal(Lc.L, params, Lc.id); gl.setCurve(params.curve); gl.setLUT(PXFilters.lut(params.lutId), params.lutId);
            if (!gl.isLost() && gl.gen === g0) { gen = g0; return; }
            if (att >= 2) throw new Error(LOST);
            gen = -1;
          }
        };
        await sync();
        const maxT = Math.min(gl.maxTex, 4096), MIN = 64, one = U.canvas(1, 1), base0 = this.layerBase(S, F, { x: 0, y: 0 });
        // Участок вывода O → входной участок кадра T для шейдера (обратное отображение дисторсии) и проверка лимитов
        const plan = (O) => {
          const Ir = G.R.clamp({ x: O.x - F.I.x, y: O.y - F.I.y, w: O.w, h: O.h }, S.GW, S.GH);
          if (Ir.w <= 0 || Ir.h <= 0) return { T: null, ok: true };
          let T = PX.GL.Engine.srcRect(params, Ir, S.GW, S.GH, 1, long);
          if (doc.color.back) { const q = PX.GL.Engine.srcRect({}, Ir, S.GW, S.GH, 1, long), x = Math.min(T.x, q.x), y = Math.min(T.y, q.y); T = { x, y, w: Math.max(T.x + T.w, q.x + q.w) - x, h: Math.max(T.y + T.h, q.y + q.h) - y }; } // без настроек нет и дисторсии
          T = G.R.clamp(T, S.GW, S.GH);
          if (T.w > maxT || T.h > maxT || T.w * T.h > TEX_AREA) return { T, ok: false };
          const n = this.need(T, S); return { T, ok: n.a <= LIM && n.side <= SIDE_LIMIT };
        };
        // в центре кадра запасы не обрезаются — худший случай для тайла этого размера
        const mid = (w, h) => plan({ x: Math.max(0, Math.round((FW - w) / 2)), y: Math.max(0, Math.round((FH - h) / 2)), w, h }).ok;
        if (!mid(MIN, MIN)) throw new Error(TOO_BIG); // сразу, а не через минуту тайлов
        const [tileW, tileH] = o.tile ? [o.tile, o.tile] : TILES.find(([w, h]) => mid(w, h)) || [MIN, MIN];
        const exif = root.PXExif.build(src.exif, FW, FH);
        worker.postMessage({ cmd: 'init', format: fmt, width: FW, height: FH, quality: o.quality || 100, alpha: fmt === 'png', exif });
        // Тайл O → строки полосы strip (её верх — y0). Не влезает в лимит — пополам по длинной стороне.
        const drawTile = async (O, strip, y0) => {
          const pl = plan(O);
          if (!pl.ok) {
            if (O.w <= MIN && O.h <= MIN) throw new Error(TOO_BIG);
            const byW = O.w >= O.h, a = Math.ceil((byW ? O.w : O.h) / 2);
            await drawTile(byW ? { x: O.x, y: O.y, w: a, h: O.h } : { x: O.x, y: O.y, w: O.w, h: a }, strip, y0);
            return drawTile(byW ? { x: O.x + a, y: O.y, w: O.w - a, h: O.h } : { x: O.x, y: O.y + a, w: O.w, h: O.h - a }, strip, y0);
          }
          const { x, y, w, h } = O, tc = U.canvas(w, h), tx = tc.getContext('2d', { willReadFrequently: true });
          for (let att = 0; ; att++) {
            await healed(); // решения удалений на месте (их мог вытеснить расчёт другого фото): без решения предмет вернулся бы в файл
            await sync();
            // дальше до проверки — синхронно: восстановиться контекст не успеет, потерю покажет isLost()
            tx.clearRect(0, 0, w, h); if (fmt === 'jpeg') { tx.fillStyle = '#fff'; tx.fillRect(0, 0, w, h); }
            const T = pl.T || { x: 0, y: 0, w: 1, h: 1 }, cpu = pl.T ? this.stage(T, S.ops.length, S) : one;
            gl.setImage(cpu);
            const view = this.glView(F, O, S, { T, hd: o.hd ? 0.6 : 0 }), mixed = this.colorBack(doc, S, F, O, Lc, gl, view); if (!mixed) gl.render(params, view);
            tx.drawImage(mixed || gl.c, 0, 0); if (mixed) release(mixed);
            if (cpu !== one) release(cpu);
            if (!gl.isLost()) break;
            if (att >= 2) throw new Error(LOST);
            gen = -1; // следующий sync() дождётся восстановления, сбросит кэши и загрузит всё заново
          }
          drawLayers(tx, doc, src, this.layerBase(S, F, O), S.info.flip, null, { full, an: analysis, org: [x, y], base0 });
          const d = tx.getImageData(0, 0, w, h).data;
          for (let r = 0; r < h; r++) strip.set(d.subarray(r * w * 4, (r + 1) * w * 4), ((y - y0 + r) * FW + x) * 4);
          release(tc);
        };
        if (onProgress) onProgress(0);
        for (let y = 0; y < FH; y += tileH) {
          const h = Math.min(tileH, FH - y), strip = new Uint8ClampedArray(FW * h * 4);
          for (;;) {
            for (let x = 0; x < FW; x += tileW) await drawTile({ x, y, w: Math.min(tileW, FW - x), h }, strip, y);
            await till(shown()); if (hides === seen) break;
            seen = hides; gen = -1; // приложение сворачивали: кэши и текстуры — заново, полосу — ещё раз
          }
          // не больше одной полосы в очереди кодирования — пока воркер кодирует, рендерим следующую
          await till(Promise.race([inflight, finished]));
          inflight = new Promise((r) => acks.push(r));
          worker.postMessage({ cmd: 'rows', rgba: strip.buffer, n: h }, [strip.buffer]);
          if (onProgress) onProgress(Math.min(0.99, (y + h) / FH));
          await new Promise((r) => setTimeout(r, 0));
        }
        await till(Promise.race([inflight, finished]));
        worker.postMessage({ cmd: 'end' });
        const blob = await till(finished);
        return { blob, width: FW, height: FH, format: fmt };
      } finally {
        this.exporting = false; const free = () => { if (root.PXAssets && !this.exporting) root.PXAssets.releaseFull(); }; free();
        if (off && pics) pics.then(free, free); // отменили, пока фото слоёв ещё декодировались: придут — отпустим и их
        this.hold('файл', null); full.release(); for (const [k2, v2] of shapeCache) if (k2.endsWith('true]')) { release(v2.c); shapeCache.delete(k2); } for (const k2 of [...liqCache.keys()]) if (k2.includes(',true,4096]')) liqCache.delete(k2); worker.terminate(); if (this.regCache) this.regCache.clear(); gl.extGlobal = false; gl.gKey = null;
        for (const v of this.levels.values()) if (v.S.full) release(v.c); this.levels.clear(); this.fxCache.clear();
      }
    }
  }

  // ===== Слои =====
  // base: 3×3 px исходника → px холста. flip: кадр отражён (текст дополнительно отражаем, чтобы читался).
  // o: {full — полный исходник на экспорте, an — анализ (маска человека для «двойной экспозиции»)}
  function drawLayers(ctx, doc, src, base, flip, sel, o = {}) {
    // org — где участок лежит в кадре, base0 — base для всего кадра (экспорт: фигуры рисуются блоками сетки кадра)
    const env = { sw: src.w, sh: src.h, long: Math.max(src.w, src.h), flip, src, full: o.full || null, an: o.an || null, fast: !!o.fast, org: o.org || [0, 0], base0: o.base0 || null };
    for (const l of doc.layers) drawLayer(ctx, l, base, env, sel);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  }
  // Матрица объекта: локальная аффинная аппроксимация base в точке объекта (точна без перспективы)
  function objMatrix(base, l, env) {
    const x = l.x * env.sw, y = l.y * env.sh;
    const sc = l.scale || 1;
    let m = M.chain(P3.jac(base, x, y), M.T(x, y), M.R(l.rot || 0), M.S(sc * (l.sx || 1), sc)); // sx — растяжение по ширине (текст)
    if (env.flip && (l.kind === 'text' || l.kind === 'sticker')) m = M.mul(m, M.S(-1, 1)); // текст остаётся читаемым
    return m;
  }
  function drawLayer(ctx, l, base, env, sel) {
    if (!l.visible) return;
    // «Вернуть» по слою (l.back — мазки в координатах фото): под ними остаётся то, что было до этого слоя
    const cv = ctx.canvas, bk = l.back && l.back.length ? strokeMask(l.back, env.src, (x, y) => P3.apply(base, x, y), M.scale(P3.jac(base, env.sw / 2, env.sh / 2)), cv.width, cv.height) : null, was = bk && U.clone(cv);
    ctx.save();
    ctx.globalAlpha *= l.opacity == null ? 1 : l.opacity;
    ctx.globalCompositeOperation = l.blend && l.blend !== 'vivid-light' ? l.blend : 'source-over';
    if (l.kind === 'group') {
      // Группа «Обычный» — сквозная: слои смешиваются с тем, что под ними, как до объединения.
      // Своя непрозрачность — поверх копии фона; свой режим наложения — изолированно, затем режимом группы.
      const pass = !l.blend || l.blend === 'source-over';
      if (pass && ctx.globalAlpha >= 1) for (const ch of l.children) drawLayer(ctx, ch, base, env, null);
      else {
        const g = U.canvas(ctx.canvas.width, ctx.canvas.height), gx = g.getContext('2d');
        if (pass) gx.drawImage(ctx.canvas, 0, 0);
        for (const ch of l.children) drawLayer(gx, ch, base, env, null);
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        if (l.blend === 'vivid-light') vividOnto(ctx, g); else ctx.drawImage(g, 0, 0);
        release(g);
      }
    } else if (l.kind === 'drawing') {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      root.PXBrush.drawLayer(ctx, l, env, base);
    } else if (l.kind === 'text' || l.kind === 'sticker') {
      root.PXText.draw(ctx, l, objMatrix(base, l, env), env);
    } else if (l.kind === 'image' || l.kind === 'cut' || l.kind === 'shape') drawObj(ctx, l, base, env);
    ctx.restore(); if (bk) { ctx.save(); blendBack(cv, was, bk); ctx.restore(); release(was); release(bk); }
  }
  // Размер объекта (px исходника при scale = 1)
  function objSize(l, env) {
    if (l.kind === 'cut') return [l.bw * env.sw, l.bh * env.sh];
    return [l.w * env.long, l.h * env.long];
  }
  // Холст слоя top (размером с ctx) — на ctx режимом «Яркий свет» с текущей непрозрачностью ctx
  function vividOnto(ctx, top) {
    const a = ctx.globalAlpha, x = top.getContext('2d');
    if (a < 1) { x.setTransform(1, 0, 0, 1, 0, 0); x.globalCompositeOperation = 'destination-in'; x.fillStyle = `rgba(0,0,0,${a})`; x.fillRect(0, 0, top.width, top.height); }
    root.PXBlend.vividLight(ctx, top);
  }
  // Холст размером с ctx, в который нарисована картинка в пространстве исходника (маска) через base
  function srcSpaceTile(ctx, img, Mx) {
    const t = U.canvas(ctx.canvas.width, ctx.canvas.height), x = t.getContext('2d');
    x.imageSmoothingQuality = 'high'; x.setTransform(...M.mul(Mx, M.S(1, 1))); x.drawImage(img, 0, 0); return t;
  }
  // Фото, вырезка, фигура. Маски и «Яркий свет» — через холст слоя размером с участок (одинаково на любом тайле).
  function drawObj(ctx, l, base, env) {
    const m = objMatrix(base, l, env), [w, h] = objSize(l, env);
    const strokes = l.kind === 'image' && l.mask && l.mask.strokes && l.mask.strokes.length ? l.mask.strokes : null;
    const clip = l.kind === 'image' && l.clip === 'person' && env.an && env.an.personMask;
    const vivid = l.blend === 'vivid-light', temp = l.kind === 'cut' || strokes || clip || vivid;
    if (l.kind === 'shape') {
      ctx.save();
      if (env.full && env.base0) {
        // Экспорт: контур рисуется векторно в полном разрешении — край чёткий при любом размере фигуры
        // (одна картинка была бы не больше 4096 px). Сглаживание зависит от положения контура на холсте,
        // поэтому рисуем блоками сетки кадра SHAPE_BLOCK px: блок одинаков при любой нарезке на тайлы — без швов.
        // Режим наложения и непрозрачность — к фигуре целиком (заливка, обводка и тень вместе).
        const cw = ctx.canvas.width, ch = ctx.canvas.height, [ox, oy] = env.org, B = SHAPE_BLOCK, m0 = objMatrix(env.base0, l, env);
        const pad = shapePad(l, w, h, env); let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
        for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const [X, Y] = M.apply(m0, u * (w / 2 + pad), v * (h / 2 + pad)); x0 = Math.min(x0, X); y0 = Math.min(y0, Y); x1 = Math.max(x1, X); y1 = Math.max(y1, Y); }
        const T2 = U.canvas(cw, ch), t2 = T2.getContext('2d'), blk = U.canvas(B, B), bc = blk.getContext('2d');
        for (let by = Math.floor(Math.max(oy, y0) / B) * B; by < Math.min(oy + ch, y1); by += B) for (let bx = Math.floor(Math.max(ox, x0) / B) * B; bx < Math.min(ox + cw, x1); bx += B) {
          bc.setTransform(1, 0, 0, 1, 0, 0); bc.clearRect(0, 0, B, B); bc.imageSmoothingQuality = 'high';
          drawShape(bc, l, M.mul(M.T(-bx, -by), m0), w, h, env); t2.drawImage(blk, bx - ox, by - oy);
        }
        release(blk); ctx.setTransform(1, 0, 0, 1, 0, 0);
        if (vivid) vividOnto(ctx, T2); else ctx.drawImage(T2, 0, 0);
        release(T2); ctx.restore(); return;
      }
      // Превью: фигура растрируется один раз в свою картинку (кэш — быстро при перетаскивании),
      // а в участок кладётся этой картинкой через ту же матрицу.
      const bm = shapeBitmap(l, w, h, M.scale(m), env), Mb = M.chain(m, M.S(1 / bm.k, 1 / bm.k), M.T(-bm.c.width / 2, -bm.c.height / 2));
      if (vivid) {
        const T2 = U.canvas(ctx.canvas.width, ctx.canvas.height), t2 = T2.getContext('2d'); t2.imageSmoothingQuality = 'high'; t2.setTransform(...Mb); t2.drawImage(bm.c, 0, 0);
        ctx.setTransform(1, 0, 0, 1, 0, 0); vividOnto(ctx, T2); release(T2);
      } else { ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high'; ctx.setTransform(...Mb); ctx.drawImage(bm.c, 0, 0); }
      ctx.restore(); return;
    }
    const T = temp ? U.canvas(ctx.canvas.width, ctx.canvas.height) : null, x = temp ? T.getContext('2d') : ctx;
    x.save(); x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'high';
    const liq = (l.kind === 'image' || l.kind === 'cut') && l.liq && l.liq.strokes && l.liq.strokes.length;
    if (liq) { // пластика слоя: картинка слоя деформируется своим полем и кладётся в локальный прямоугольник
      const bmp = liqBitmap(l, w, h, env);
      if (bmp) { x.setTransform(...M.chain(m, M.S(l.flipX ? -1 : 1, l.flipY ? -1 : 1))); x.drawImage(bmp.c, bmp.x - w / 2, bmp.y - h / 2, bmp.w, bmp.h); }
    } else if (l.kind === 'image') {
      const im = root.PXAssets && root.PXAssets.img(l.asset, !!env.full);
      if (im) { x.setTransform(...M.chain(m, M.S(l.flipX ? -1 : 1, l.flipY ? -1 : 1))); x.drawImage(im, -w / 2, -h / 2, w, h); }
    } else if (l.kind === 'cut') {
      const a = root.PXAssets && root.PXAssets.get(l.mask);
      if (a) {
        const Mx = M.chain(m, M.S(l.flipX ? -1 : 1, 1), M.T(-l.cx * env.sw, -l.cy * env.sh));
        env.src.draw(x, Mx, env.full);
        const mk = root.PXMask.refined(l.mask, a.prev, l.shift || 0, l.feather || 0), Mq = M.mul(Mx, M.S(env.sw / mk.width, env.sh / mk.height));
        const q = root.PXMask.sharpen(srcSpaceTile(x, mk, Mq), T, !l.shift && !l.feather ? l.mask : null, mk, env.src, M.scale(Mq), (im) => srcSpaceTile(x, im, M.mul(Mq, M.S(mk.width / im.width, mk.height / im.height)))); // край — по фото в полном разрешении
        x.setTransform(1, 0, 0, 1, 0, 0); x.globalCompositeOperation = 'destination-in'; x.drawImage(q, 0, 0); release(q);
      }
    } else drawShape(x, l, m, w, h, env);
    x.restore();
    if (strokes) { // маска-кисть слоя: штрихи в долях размера слоя (−0.5..0.5), w — доля ширины
      const q = U.canvas(T.width, T.height), qx = q.getContext('2d'), e = liq ? Math.max(w, h) : 1; // пластика могла вытянуть картинку за её рамку
      qx.setTransform(...m); qx.fillStyle = '#fff'; qx.fillRect(-w / 2 - e, -h / 2 - e, w + 2 * e, h + 2 * e);
      qx.lineCap = qx.lineJoin = 'round';
      for (const st of strokes) {
        qx.globalCompositeOperation = st.neg ? 'destination-out' : 'source-over'; qx.strokeStyle = qx.fillStyle = '#fff'; qx.lineWidth = st.w * w;
        qx.beginPath(); st.pts.forEach(([u, v], i) => (i ? qx.lineTo(u * w, v * h) : qx.moveTo(u * w, v * h))); if (st.pts.length === 1) qx.lineTo(st.pts[0][0] * w + 0.01, st.pts[0][1] * h); qx.stroke();
      }
      x.setTransform(1, 0, 0, 1, 0, 0); x.globalCompositeOperation = 'destination-in'; x.drawImage(q, 0, 0); x.globalCompositeOperation = 'source-over'; release(q);
    }
    if (clip) { // «двойная экспозиция»: фото видно только внутри силуэта человека
      const pm = env.an.personMask, q = srcSpaceTile(x, pm, M.mul(P3.jac(base, env.sw / 2, env.sh / 2), M.S(env.sw / pm.width, env.sh / pm.height)));
      x.setTransform(1, 0, 0, 1, 0, 0); x.globalCompositeOperation = 'destination-in'; x.drawImage(q, 0, 0); x.globalCompositeOperation = 'source-over'; release(q);
    }
    if (!temp) return;
    ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (vivid) { const a = ctx.globalAlpha; if (a < 1) { x.globalCompositeOperation = 'destination-in'; x.fillStyle = `rgba(0,0,0,${a})`; x.fillRect(0, 0, T.width, T.height); } root.PXBlend.vividLight(ctx, T); }
    else ctx.drawImage(T, 0, 0);
    ctx.restore(); release(T);
  }
  // Картинка слоя с пластикой (кэш по штрихам). Для вырезки — кусок исходника по её рамке, с маской.
  const liqCache = new Map(); let liqPic = null; // liqPic — та же картинка без деформации: под пальцем она не меняется
  function liqBitmap(l, w, h, env) {
    const full = !!env.full, lim = full ? 4096 : env.fast ? 800 : 2048;
    const need = full ? Math.min(8192, Math.max(lim, Math.ceil(Math.max(w, h) * (l.scale || 1)))) : lim, area = (W, H) => Math.min(1, need / Math.max(W, H), Math.sqrt(16e6 / (W * H))); // экспорт — в размере слоя в кадре
    const key = JSON.stringify([l.id, l.asset, l.mask, l.cx, l.cy, l.bw, l.bh, l.shift, l.feather, l.liq, need, full, lim]);
    const hit = liqCache.get(key); if (hit) return hit;
    const pk = env.fast ? JSON.stringify([l.id, l.asset, l.mask, l.cx, l.cy, l.bw, l.bh, l.shift, l.feather, need, w, h]) : '';
    if (env.fast && liqPic && liqPic.key === pk) return root.PXHeal.warpLive(liqPic.pic, root.PXHeal.liqFieldLayer(l, w, h), w, h);
    let pic;
    if (l.kind === 'image') { pic = root.PXAssets && root.PXAssets.img(l.asset, full); if (!pic) return null; }
    else {
      const a = root.PXAssets && root.PXAssets.get(l.mask); if (!a) return null;
      const k = area(w, h), c = U.canvas(Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k))), cx = c.getContext('2d');
      const Mc = M.chain(M.S(k, k), M.T(w / 2 - l.cx * env.sw, h / 2 - l.cy * env.sh));
      env.src.draw(cx, Mc, env.full);
      const mk = root.PXMask.refined(l.mask, a.prev, l.shift || 0, l.feather || 0);
      cx.globalCompositeOperation = 'destination-in'; cx.setTransform(...M.mul(Mc, M.S(env.sw / mk.width, env.sh / mk.height))); cx.drawImage(mk, 0, 0); cx.setTransform(1, 0, 0, 1, 0, 0);
      pic = c;
    }
    const pw = pic.naturalWidth || pic.width, ph = pic.naturalHeight || pic.height, kk = area(pw, ph);
    if (kk < 1 || !pic.getContext) { const c2 = U.canvas(Math.max(1, Math.round(pw * kk)), Math.max(1, Math.round(ph * kk))); const c2x = c2.getContext('2d'); c2x.imageSmoothingQuality = 'high'; c2x.drawImage(pic, 0, 0, c2.width, c2.height); pic = c2; }
    if (env.fast) { liqPic = { key: pk, pic }; return root.PXHeal.warpLive(pic, root.PXHeal.liqFieldLayer(l, w, h), w, h); }
    const F = root.PXHeal.liqFieldLayer(l, w, h), out = F.max ? root.PXHeal.warpImage(pic, F, w, h) : { c: pic, x: 0, y: 0, w, h };
    liqCache.set(key, out); if (liqCache.size > (full ? 2 : 6)) liqCache.delete(liqCache.keys().next().value);
    return out;
  }
  // Картинка фигуры: k — px картинки на единицу локальных координат (≈ масштаб вывода, не больше 4096 px)
  const shapeCache = new Map();
  // Запас вокруг фигуры w×h (px) под тень, обводку и толщину линии
  const shapePad = (l, w, h, env) => Math.max(w, h) * 0.25 + (l.stroke && l.stroke.w ? l.stroke.w * env.long : 0) + (root.PXShapes.open(l) ? h : 0);
  const SHAPE_BLOCK = 512; // блок сетки кадра, которым фигура рисуется на экспорте
  function shapeBitmap(l, w, h, sc, env) {
    const pad = shapePad(l, w, h, env);
    const W = w + 2 * pad, H = h + 2 * pad, k = Math.min(sc * 1.02, 4096 / Math.max(W, H), Math.sqrt(15e6 / (W * H)));
    const kq = Math.pow(2, Math.round(Math.log2(k) * 8) / 8); // ступеньки, чтобы кэш работал при небольших изменениях зума
    const f = l.fill || {}, key = JSON.stringify([l.shape, l.w, l.h, l.n, l.radius, l.thick, l.inner, f, l.stroke, l.shadow, env.long, kq, !!env.full]);
    const hit = shapeCache.get(key); if (hit) return hit;
    const c = U.canvas(Math.max(1, Math.ceil(W * kq)), Math.max(1, Math.ceil(H * kq))), x = c.getContext('2d');
    x.imageSmoothingQuality = 'high';
    drawShape(x, l, M.chain(M.T(c.width / 2, c.height / 2), M.S(kq, kq)), w, h, env);
    const r = { c, k: kq }; shapeCache.set(key, r);
    if (shapeCache.size > 12) { const old = shapeCache.keys().next().value; release(shapeCache.get(old).c); shapeCache.delete(old); }
    return r;
  }
  function drawShape(x, l, m, w, h, env) {
    const S = root.PXShapes, path = S.path(l, w, h), rule = S.evenodd(l) ? 'evenodd' : 'nonzero', L = Math.min(w, h);
    x.setTransform(...m); x.lineJoin = 'round'; x.lineCap = 'round';
    if (l.shadow) { // мягкая тень — несколько полупрозрачных копий (shadowBlur по-разному считается у краёв тайла)
      const off = L * 0.06; x.save(); x.translate(off * 0.4, off); x.fillStyle = x.strokeStyle = '#000';
      for (const [k, a] of [[0.9, 0.07], [0.55, 0.09], [0.25, 0.12], [0, 0.16]]) { x.globalAlpha = a; x.lineWidth = L * 0.12 * k + (S.open(l) ? h : 0); if (!S.open(l)) x.fill(path, rule); x.stroke(path); }
      x.restore();
    }
    const f = l.fill || { type: 'color', color: '#ffffff' };
    if (S.open(l)) { x.strokeStyle = f.color || '#ffffff'; x.lineWidth = Math.max(1, h); x.stroke(path); return; }
    if (f.type === 'color') { x.fillStyle = f.color; x.fill(path, rule); }
    else if (f.type === 'grad') {
      const a = ((f.angle || 0) - 90) * Math.PI / 180, dx = Math.cos(a), dy = Math.sin(a), half = (Math.abs(dx) * w + Math.abs(dy) * h) / 2, g = x.createLinearGradient(-dx * half, -dy * half, dx * half, dy * half);
      (f.colors || ['#ff9a9e', '#fad0c4']).forEach((c, i, arr) => g.addColorStop(i / Math.max(1, arr.length - 1), c)); x.fillStyle = g; x.fill(path, rule);
    } else if (f.type === 'photo') {
      const im = root.PXAssets && root.PXAssets.img(f.asset, !!env.full);
      if (im) { x.save(); x.clip(path, rule); const iw = im.naturalWidth || im.width, ih = im.naturalHeight || im.height, k = Math.max(w / iw, h / ih); x.drawImage(im, -iw * k / 2, -ih * k / 2, iw * k, ih * k); x.restore(); }
      else { x.fillStyle = '#888'; x.fill(path, rule); }
    }
    if (l.stroke && l.stroke.w > 0) { x.strokeStyle = l.stroke.color || '#000'; x.lineWidth = l.stroke.w * env.long; x.stroke(path); }
  }
  // Размер объекта в px исходника (при scale = 1) — для рамки выделения и попадания пальцем
  function measure(l, env) {
    if (l.kind === 'text' || l.kind === 'sticker') return root.PXText.measure(l, env);
    [l._w, l._h] = objSize(l, env); return [l._w, l._h];
  }

  root.PXRender = { dropLive: () => { liqPic = null; root.PXHeal.dropLive(); }, Pipeline, OPS, skips, colorHas, drawLayers, drawLayer, objMatrix, measure, release, spoiled };
})(typeof self !== 'undefined' ? self : globalThis);
