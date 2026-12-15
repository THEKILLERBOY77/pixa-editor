// Конвейер Pixa: документ → картинка в любом масштабе.
//   stage(rect, k)  — участок кадра G после геометрии и первых k растровых операций (CPU),
//                     каждой операции даётся запас по краю (margin), поэтому тайлы стыкуются без швов;
//   GL              — цвет, текстура, атмосфера, оптика, рамка/холст, HD (gl.js);
//   слои            — текст, стикеры, рисунки поверх (векторно, чётко в любом разрешении).
// Геометрия задаётся проективной матрицей F (3×3); без перспективы она аффинная и рисуется canvas,
// с перспективой — через WebGL (Engine.warp).
// Превью: тот же конвейер на прокси (~2560 px). Экспорт: оригинальное разрешение, полосами тайлов,
// строки уходят в воркер-энкодер, кадр целиком в памяти не живёт.
(function (root) {
  'use strict';
  const G = root.PXGeom, M = G.M, P3 = G.P3, U = PX.U;
  const CANVAS_LIMIT = 16 * 1024 * 1024; // площадь canvas в Safari iOS
  const L_SIZE = 512;                    // общая уменьшенная копия кадра для широких эффектов
  const release = (c) => { if (c && c.width) { c.width = 0; c.height = 0; } };
  const FONTS = [
    ['Обычный', '-apple-system, Helvetica, Arial, sans-serif'], ['Serif', 'Georgia, serif'], ['Impact', 'Impact, Haettenschweiler, sans-serif'],
    ['Моно', "'Courier New', monospace"], ['Рукопись', "'Snell Roundhand', cursive"], ['Marker', "'Marker Felt', fantasy"], ['Chalk', 'Chalkduster, fantasy'],
  ];
  const FILL = { color: 0, grad: 1, blur: 2 };

  // ===== Растровые операции =====
  const OPS = {
    // Эффекты — рецепты движка effects.js; доступ к остальному кадру даёт effectCtx
    effect: {
      margin: (op, rc) => PX.effects.margin(op, rc.eo),
      pull: (op) => PX.effects.pullsCur(op),
      apply: (c, op, rc, P, S) => PX.effects.apply(c, op, rc.eo, P.effectCtx(op, rc, S)),
    },
    retouch: {
      margin: (op, rc) => {
        const faces = rc.analysis && rc.analysis.faces; if (!faces || !faces.length) return 0;
        let fw = 0; for (const f of faces) fw = Math.max(fw, Math.hypot((f[234].x - f[454].x) * rc.src.w, (f[234].y - f[454].y) * rc.src.h));
        return Math.ceil(fw * rc.k * 0.45) + 4;
      },
      apply: (c, op, rc) => {
        const faces = rc.analysis && rc.analysis.faces; if (!faces || !faces.length) return c;
        const mapped = faces.map((f) => f.map((q) => { const [x, y] = rc.map(q.x * rc.src.w, q.y * rc.src.h); return { x: x / c.width, y: y / c.height }; }));
        return PX.beauty.apply(c, mapped, Object.assign({}, op.bp, { lipColor: op.lipColor }));
      },
    },
    bg: {
      margin: (op, rc) => (op.mode === 'blur' ? PX.ai.bgBlurRadius(rc.eo.unit) * 3 + 2 : 0),
      apply: (c, op, rc, P, S) => {
        const mk = rc.analysis && rc.analysis.personMask; if (!mk) return c;
        const m = U.canvas(c.width, c.height), mx = m.getContext('2d', { willReadFrequently: true });
        P.drawSrc(mx, rc.rect, S, mk);
        const r = PX.ai.applyBackground(c, PX.ai.maskArray(m), op.mode, op.fill, rc.eo);
        release(m); return r.canvas;
      },
    },
    erase: {
      margin: () => 0,
      apply: (c, op, rc, P, S) => {
        const p = P.patch(op, rc.kIndex, S); if (!p) return c;
        const out = U.clone(c); out.getContext('2d').drawImage(p.canvas, p.x - rc.rect.x, p.y - rc.rect.y, p.w, p.h);
        return out;
      },
    },
  };

  class Pipeline {
    constructor() { this.cache = new Map(); this.patches = new Map(); this.levels = new Map(); this.fxCache = new Map(); this.gl = null; this.glExport = null; this.Lcache = null; }

    // Контекст масштаба: документ, геометрия, масштаб s относительно полного размера кадра G.
    makeS(doc, src, analysis, s, opts = {}) {
      const info = G.info(doc.geo, src.w, src.h, { noCrop: opts.noCrop });
      const GW = Math.max(1, Math.round(info.gw * s)), GH = Math.max(1, Math.round(info.gh * s));
      const sx = GW / info.gw, sy = GH / info.gh;
      const ops = opts.original ? [] : doc.ops.filter((o) => o.enabled !== false);
      const base = `${src.id}|${JSON.stringify(doc.geo)}|${opts.noCrop ? 1 : 0}|${GW}x${GH}`;
      const opsKeys = [base]; for (let i = 0; i < ops.length; i++) opsKeys.push(opsKeys[i] + '|' + JSON.stringify(ops[i]));
      return { doc, src, analysis, info, GW, GH, sx, sy, ops, opsKeys, full: opts.full || null, cache: !!opts.cache, gl: opts.gl || this.gl, noCrop: opts.noCrop };
    }
    // F участка: px исходника → px участка (3×3)
    Fr(rect, S) { return P3.mul(P3.fromA(M.chain(M.T(-rect.x, -rect.y), M.S(S.sx, S.sy))), S.info.F); }
    rc(rect, S) {
      const Fr = this.Fr(rect, S);
      return { rect, Fr, map: (x, y) => P3.apply(Fr, x, y), k: M.scale(M.mul(M.S(S.sx, S.sy), S.info.A)), src: S.src, analysis: S.analysis,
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
      const key = S.cache ? `${S.opsKeys[k]}|${G.R.key(rect)}` : null;
      if (key && this.cache.has(key)) { const v = this.cache.get(key); this.cache.delete(key); this.cache.set(key, v); return v; }
      let out;
      if (k === 0) {
        out = U.canvas(rect.w, rect.h);
        this.drawSrc(out.getContext('2d'), rect, S, null);
      } else {
        const op = S.ops[k - 1], def = OPS[op.type];
        if (!def) out = this.stage(rect, k - 1, S);
        else {
          const m = Math.ceil(def.margin(op, this.rc(rect, S)) || 0);
          const inR = G.R.clamp(G.R.expand(rect, m), S.GW, S.GH);
          // эффект, который сам берёт пиксели из других мест кадра, входной участок не считает
          const input = def.pull && def.pull(op) ? null : this.stage(inR, k - 1, S);
          const rc = this.rc(inR, S); rc.kIndex = k;
          const res = def.apply(input, op, rc, this, S);
          const same = inR.x === rect.x && inR.y === rect.y && inR.w === rect.w && inR.h === rect.h;
          out = same ? res : U.crop(res, rect.x - inR.x, rect.y - inR.y, rect.w, rect.h);
          if (!S.cache) { if (res !== input) release(input); if (!same) release(res); }
        }
      }
      if (key) { this.cache.set(key, out); while (this.cache.size > 10) this.cache.delete(this.cache.keys().next().value); }
      return out;
    }

    // Весь кадр после первых k операций в уменьшенном виде (длинная сторона ≤ long) — общий для всех тайлов.
    level(S, k, long) {
      const s = Math.min(S.sx, long / Math.max(S.info.gw, S.info.gh));
      const S2 = Math.abs(s - S.sx) < 1e-9 ? S : this.makeS(S.doc, S.src, S.analysis, s, { full: S.full, gl: S.gl, noCrop: S.noCrop });
      const key = S2.opsKeys[k] + '|lvl';
      let v = this.levels.get(key);
      if (!v) {
        const whole = { x: 0, y: 0, w: S2.GW, h: S2.GH };
        const c = S2 === S && S.cache ? this.stage(whole, k, S) : this.stage(whole, k, Object.assign({}, S2, { cache: false }));
        v = { c, key, S: S2, buf: null };
        this.levels.set(key, v); while (this.levels.size > 4) this.levels.delete(this.levels.keys().next().value);
      }
      if (!v.buf) v.buf = { w: v.c.width, h: v.c.height, d: U.ctx(v.c).getImageData(0, 0, v.c.width, v.c.height).data };
      return v;
    }
    // Маска человека на участке rect (0..255) или null
    personArr(rect, S) {
      const mk = S.analysis && S.analysis.personMask; if (!mk) return null;
      const m = U.canvas(rect.w, rect.h), mx = m.getContext('2d', { willReadFrequently: true });
      this.drawSrc(mx, rect, S, mk); const r = PX.ai.maskArray(m); release(m); return r;
    }
    // Доступ эффекта к конвейеру: общая уменьшенная копия, другие места кадра, маска человека, маска-кисть
    effectCtx(op, rc, S) {
      const P = this, k = rc.kIndex, inR = rc.rect, LOWL = PX.effects.LOW;
      let lowV = null; const low = () => lowV || (lowV = P.level(S, k - 1, LOWL));
      return {
        w: inR.w, h: inR.h, cache: P.fxCache,
        input: () => P.stage(inR, k - 1, S),
        lowKey: () => low().key, lowBuf: () => low().buf,
        // r — прямоугольник кадра (px масштаба S); буфер покрывает его в масштабе f
        region: (r) => {
          if (S.cache) { const v = P.level(S, k - 1, 1e9); return { buf: v.buf, x: 0, y: 0, f: 1 }; } // превью: весь кадр уже в кэше
          if (r.w * r.h <= 6e6 && Math.max(r.w, r.h) <= S.gl.maxTex) {
            const c = P.stage(r, k - 1, S), buf = { w: c.width, h: c.height, d: U.ctx(c).getImageData(0, 0, c.width, c.height).data }; release(c);
            return { buf, x: r.x, y: r.y, f: 1 };
          }
          const v = P.level(S, k - 1, Math.min(4000, S.gl.maxTex)); return { buf: v.buf, x: 0, y: 0, f: v.S.GW / S.GW };
        },
        person: () => P.personArr(inR, S),
        personLow: () => { const v = low(); return P.personArr({ x: 0, y: 0, w: v.S.GW, h: v.S.GH }, v.S); },
        mask: () => P.effMask(op, rc, S),
      };
    }
    // Маска-кисть эффекта на участке: штрихи в долях исходника, мягкий край из трёх слоёв
    effMask(op, rc, S) {
      const st = op.mask && op.mask.strokes; if (!st || !st.length) return null;
      const r = rc.rect, c = U.canvas(r.w, r.h), x = c.getContext('2d', { willReadFrequently: true }), long = Math.max(S.src.w, S.src.h);
      x.lineCap = x.lineJoin = 'round'; x.globalCompositeOperation = 'lighter';
      for (const s of st) {
        const pts = s.pts.map(([u, v]) => rc.map(u * S.src.w, v * S.src.h)), w = s.w * long * rc.k;
        for (const f of [1, 0.8, 0.6]) {
          x.strokeStyle = x.fillStyle = 'rgba(255,255,255,0.34)'; x.lineWidth = w * f; x.beginPath(); x.moveTo(pts[0][0], pts[0][1]);
          if (pts.length === 1) { x.arc(pts[0][0], pts[0][1], (w * f) / 2, 0, 7); x.fill(); } else { for (const p of pts) x.lineTo(p[0], p[1]); x.stroke(); }
        }
      }
      const r2 = PX.ai.maskArray(c); release(c); return r2;
    }

    // Заплатка ластика: считается один раз на масштаб и переиспользуется всеми тайлами.
    patch(op, k, S) {
      const key = `${op.id}|${S.opsKeys[k - 1]}`;
      if (this.patches.has(key)) return this.patches.get(key);
      const F0 = P3.mul(P3.fromA(M.S(S.sx, S.sy)), S.info.F), kk = M.scale(M.mul(M.S(S.sx, S.sy), S.info.A)), long = Math.max(S.src.w, S.src.h);
      let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9, wmax = 0;
      for (const st of op.strokes) { const w = st.w * long * kk; wmax = Math.max(wmax, w); for (const [u, v] of st.pts) { const [x, y] = P3.apply(F0, u * S.src.w, v * S.src.h); x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); } }
      const pad = Math.max(24, wmax), sz = Math.max(x1 - x0, y1 - y0);
      let r = G.R.clamp({ x: Math.floor(x0 - pad - sz * 0.3), y: Math.floor(y0 - pad - sz * 0.3), w: Math.ceil(x1 - x0 + 2 * pad + sz * 0.6), h: Math.ceil(y1 - y0 + 2 * pad + sz * 0.6) }, S.GW, S.GH);
      if (r.w < 2 || r.h < 2) { this.patches.set(key, null); return null; }
      // Очень большая область: считаем в меньшем масштабе (ластик всё равно сглаживает) и растягиваем.
      const f = Math.min(1, Math.sqrt(12e6 / (r.w * r.h)));
      const S2 = f < 1 ? this.makeS(S.doc, S.src, S.analysis, S.sx * f, { full: S.full, gl: S.gl, noCrop: S.noCrop }) : S;
      const r2 = f < 1 ? G.R.clamp({ x: Math.floor(r.x * f), y: Math.floor(r.y * f), w: Math.ceil(r.w * f), h: Math.ceil(r.h * f) }, S2.GW, S2.GH) : r;
      const input = this.stage(r2, k - 1, Object.assign({}, S2, { cache: false, ops: S.ops }));
      const F2 = this.Fr(r2, S2), k2 = kk * (S2.sx / S.sx);
      const mask = U.canvas(r2.w, r2.h), mx = mask.getContext('2d');
      mx.strokeStyle = mx.fillStyle = '#fff'; mx.lineCap = mx.lineJoin = 'round';
      for (const st of op.strokes) {
        const pts = st.pts.map(([u, v]) => P3.apply(F2, u * S.src.w, v * S.src.h)), w = st.w * long * k2 * 1.15;
        mx.lineWidth = w; mx.beginPath(); mx.moveTo(pts[0][0], pts[0][1]);
        if (pts.length === 1) { mx.arc(pts[0][0], pts[0][1], w / 2, 0, 7); mx.fill(); } else { for (const p of pts) mx.lineTo(p[0], p[1]); mx.stroke(); }
      }
      const res = PX.ai.inpaint(input, mask);
      const q = 4, sm = U.canvas(Math.max(1, r2.w / q), Math.max(1, r2.h / q)); sm.getContext('2d').drawImage(mask, 0, 0, sm.width, sm.height);
      const out = res === input ? U.clone(res) : res, ox = out.getContext('2d');
      ox.globalCompositeOperation = 'destination-in'; ox.imageSmoothingQuality = 'high'; ox.drawImage(sm, 0, 0, r2.w, r2.h);
      release(mask); release(sm); if (res !== input) release(input);
      const p = { canvas: out, x: r.x, y: r.y, w: r.w, h: r.h };
      this.patches.set(key, p); while (this.patches.size > 12) this.patches.delete(this.patches.keys().next().value);
      return p;
    }

    // Общая уменьшенная копия кадра (до цвета) — одна и та же для превью и экспорта.
    // Плюс «воздух» для дымки — средний цвет самых ярких 0,5 % точек.
    globalL(doc, src, analysis, gl, opts = {}) {
      const info = G.info(doc.geo, src.w, src.h, { noCrop: opts.noCrop });
      const sL = Math.min(1, L_SIZE / Math.max(info.gw, info.gh));
      const S = this.makeS(doc, src, analysis, sL, { cache: false, gl, noCrop: opts.noCrop, original: opts.original });
      const key = S.opsKeys[S.ops.length];
      if (this.Lcache && this.Lcache.key === key) return this.Lcache;
      const L = this.stage({ x: 0, y: 0, w: S.GW, h: S.GH }, S.ops.length, S);
      const d = U.ctx(L).getImageData(0, 0, L.width, L.height).data, n = L.width * L.height, lum = new Float32Array(n);
      for (let i = 0; i < n; i++) lum[i] = d[i * 4] * 0.2126 + d[i * 4 + 1] * 0.7152 + d[i * 4 + 2] * 0.0722;
      const sorted = Float32Array.from(lum).sort(), thr = sorted[Math.floor(n * 0.995)];
      let r = 0, g = 0, b = 0, c = 0; for (let i = 0; i < n; i++) if (lum[i] >= thr) { r += d[i * 4]; g += d[i * 4 + 1]; b += d[i * 4 + 2]; c++; }
      this.Lcache = { key, L, air: c ? [r / c / 255, g / c / 255, b / c / 255] : [0.85, 0.85, 0.85] };
      return this.Lcache;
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
      const s = src.ps * (opts.fast ? 0.5 : 1);
      const S = this.makeS(doc, src, analysis, s, { cache: true, noCrop: opts.noCrop, original: opts.original });
      const F = this.frameAt(doc, S, { noFrame: opts.noCrop });
      const Lc = this.globalL(doc, src, analysis, this.gl, opts);
      const params = this.params(doc, S, Lc, opts.original);
      const cpu = this.stage({ x: 0, y: 0, w: S.GW, h: S.GH }, S.ops.length, S);
      this.gl.setGlobal(Lc.L, params, Lc.key);
      this.gl.setCurve(params.curve); this.gl.setLUT(PXFilters.lut(params.lutId), params.lutId);
      this.gl.setImage(cpu);
      const O = { x: 0, y: 0, w: F.FW, h: F.FH };
      this.gl.render(params, this.glView(F, O, S, { T: { x: 0, y: 0, w: S.GW, h: S.GH } }));
      this.lastL = Lc;
      return { S, F, O, base: this.layerBase(S, F, O), params };
    }
    // Матрица (3×3): px исходника → px холста вывода (для слоёв, жестов и выделения)
    layerBase(S, F, O) { return P3.mul(P3.fromA(M.chain(M.T(F.I.x - O.x, F.I.y - O.y), M.S(S.sx, S.sy))), S.info.F); }

    // ===== Экспорт в оригинальном разрешении =====
    // o: {format:'jpeg'|'png', quality, hd, tile} ; onProgress(0..1)
    async export(doc, src, analysis, o, onProgress) {
      const fmt = o.format === 'png' ? 'png' : 'jpeg';
      const full = await src.full();
      if (!this.glExport) { const c = document.createElement('canvas'); this.glExport = new PX.GL.Engine(c); }
      const gl = this.glExport;
      const worker = new Worker(new URL('core/encode.worker.js', document.baseURI));
      let done, fail; const finished = new Promise((r, j) => { done = r; fail = j; });
      const acks = []; let inflight = Promise.resolve();
      worker.onmessage = (e) => { const m = e.data; if (m.cmd === 'done') done(m.blob); else if (m.cmd === 'error') fail(new Error(m.message)); else if (m.cmd === 'ack' && acks.length) acks.shift()(); };
      worker.onerror = (e) => fail(new Error(e.message || 'Ошибка воркера кодирования'));
      try {
        const S = this.makeS(doc, src, analysis, 1, { full, gl });
        const F = this.frameAt(doc, S), FW = F.FW, FH = F.FH;
        const Lc = this.globalL(doc, src, analysis, gl);
        const params = this.params(doc, S, Lc, false), long = Math.max(S.info.gw, S.info.gh);
        gl.setGlobal(Lc.L, params, 'export|' + Lc.key); gl.setCurve(params.curve); gl.setLUT(PXFilters.lut(params.lutId), params.lutId);
        const gm = PX.GL.Engine.margin(params, long, 1, S.info.gw, S.info.gh);
        let maxM = gm; for (let k = 0; k < S.ops.length; k++) { const d = OPS[S.ops[k].type]; if (d) maxM += Math.ceil(d.margin(S.ops[k], this.rc({ x: 0, y: 0, w: 1, h: 1 }, S)) || 0); }
        const lim = Math.floor(Math.sqrt(CANVAS_LIMIT)) - 8, maxT = Math.min(gl.maxTex, 4096);
        const tileW = o.tile || Math.max(256, Math.min(2048, lim - 2 * maxM, maxT - 2 * gm));
        const tileH = o.tile || Math.max(128, Math.min(1024, tileW));
        const exif = root.PXExif.build(src.exif, FW, FH);
        worker.postMessage({ cmd: 'init', format: fmt, width: FW, height: FH, quality: o.quality || 100, alpha: fmt === 'png', exif });
        const one = U.canvas(1, 1);
        for (let y = 0; y < FH; y += tileH) {
          const h = Math.min(tileH, FH - y), strip = new Uint8ClampedArray(FW * h * 4);
          for (let x = 0; x < FW; x += tileW) {
            const w = Math.min(tileW, FW - x), O = { x, y, w, h };
            const Ir = G.R.clamp({ x: x - F.I.x, y: y - F.I.y, w, h }, S.GW, S.GH);
            let T, cpu;
            if (Ir.w > 0 && Ir.h > 0) { T = G.R.clamp(G.R.expand(Ir, gm), S.GW, S.GH); cpu = this.stage(T, S.ops.length, S); }
            else { T = { x: 0, y: 0, w: 1, h: 1 }; cpu = one; }
            gl.setImage(cpu);
            gl.render(params, this.glView(F, O, S, { T, hd: o.hd ? 0.6 : 0 }));
            if (cpu !== one) release(cpu);
            const tc = U.canvas(w, h), tx = tc.getContext('2d', { willReadFrequently: true });
            if (fmt === 'jpeg') { tx.fillStyle = '#fff'; tx.fillRect(0, 0, w, h); }
            tx.drawImage(gl.c, 0, 0);
            drawLayers(tx, doc, src, this.layerBase(S, F, O), S.info.flip, null);
            const d = tx.getImageData(0, 0, w, h).data;
            for (let r = 0; r < h; r++) strip.set(d.subarray(r * w * 4, (r + 1) * w * 4), (r * FW + x) * 4);
            release(tc);
          }
          // не больше одной полосы в очереди кодирования — пока воркер кодирует, рендерим следующую
          await Promise.race([inflight, finished]);
          inflight = new Promise((r) => acks.push(r));
          worker.postMessage({ cmd: 'rows', rgba: strip.buffer, n: h }, [strip.buffer]);
          if (onProgress) onProgress(Math.min(0.99, (y + h) / FH));
          await new Promise((r) => setTimeout(r, 0));
        }
        await Promise.race([inflight, finished]);
        worker.postMessage({ cmd: 'end' });
        const blob = await finished;
        return { blob, width: FW, height: FH, format: fmt };
      } finally {
        full.release(); worker.terminate(); this.patches.clear(); gl.extGlobal = false; gl.gKey = null;
        for (const v of this.levels.values()) if (v.S.full) release(v.c); this.levels.clear(); this.fxCache.clear();
      }
    }
  }

  // ===== Слои =====
  // base: 3×3 px исходника → px холста. flip: кадр отражён (текст дополнительно отражаем, чтобы читался).
  function drawLayers(ctx, doc, src, base, flip, sel) {
    const env = { sw: src.w, sh: src.h, long: Math.max(src.w, src.h), flip };
    for (const l of doc.layers) drawLayer(ctx, l, base, env, sel);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  }
  // Матрица объекта: локальная аффинная аппроксимация base в точке объекта (точна без перспективы)
  function objMatrix(base, l, env) {
    const x = l.x * env.sw, y = l.y * env.sh;
    let m = M.chain(P3.jac(base, x, y), M.T(x, y), M.R(l.rot || 0), M.S(l.scale || 1));
    if (env.flip) m = M.mul(m, M.S(-1, 1));
    return m;
  }
  function drawLayer(ctx, l, base, env, sel) {
    if (!l.visible) return;
    ctx.save();
    ctx.globalAlpha *= l.opacity == null ? 1 : l.opacity;
    ctx.globalCompositeOperation = l.blend || 'source-over';
    if (l.kind === 'group') {
      const g = U.canvas(ctx.canvas.width, ctx.canvas.height), gx = g.getContext('2d');
      for (const ch of l.children) drawLayer(gx, ch, base, env, null);
      ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(g, 0, 0); release(g);
    } else if (l.kind === 'drawing') {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      for (const st of l.strokes) drawStroke(ctx, st, env, base);
    } else if (l.kind === 'text' || l.kind === 'sticker') {
      ctx.setTransform(...objMatrix(base, l, env));
      measureAndDraw(ctx, l, env);
    }
    ctx.restore();
  }
  // Штрих: точки переводятся в px холста (работает и с перспективой), толщина — по местному масштабу
  function drawStroke(ctx, st, env, base) {
    if (!st.pts.length) return;
    const pts = st.pts.map(([u, v]) => P3.apply(base, u * env.sw, v * env.sh));
    const j = P3.jac(base, st.pts[0][0] * env.sw, st.pts[0][1] * env.sh);
    let w = st.w * env.long * Math.sqrt(Math.abs(j[0] * j[3] - j[1] * j[2]));
    ctx.save(); ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = st.color; ctx.fillStyle = st.color;
    if (st.mode === 'marker') { ctx.globalAlpha *= 0.45; w *= 1.8; }
    ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]);
    if (pts.length === 1) ctx.lineTo(pts[0][0] + 0.01, pts[0][1]);
    else {
      for (let i = 1; i < pts.length - 1; i++) { const mx = (pts[i][0] + pts[i + 1][0]) / 2, my = (pts[i][1] + pts[i + 1][1]) / 2; ctx.quadraticCurveTo(pts[i][0], pts[i][1], mx, my); }
      ctx.lineTo(pts[pts.length - 1][0], pts[pts.length - 1][1]);
    }
    if (st.mode === 'neon') {
      // свечение — несколько широких полупрозрачных обводок (shadowBlur рисуется по-разному у краёв тайла)
      const a0 = ctx.globalAlpha;
      for (const [k, a] of [[4.2, 0.07], [3.2, 0.1], [2.3, 0.16], [1.6, 0.28]]) { ctx.globalAlpha = a0 * a; ctx.lineWidth = w * k; ctx.stroke(); }
      ctx.globalAlpha = a0; ctx.lineWidth = w; ctx.stroke();
      ctx.strokeStyle = '#fff'; ctx.lineWidth = w * 0.35; ctx.stroke();
    } else { ctx.lineWidth = w; ctx.stroke(); }
    ctx.restore();
  }
  // Рисует текст/стикер в локальных координатах (центр 0,0) и запоминает размер в l._w/_h (px исходника)
  function measureAndDraw(ctx, l, env) {
    const size = l.size * env.long;
    if (l.kind === 'text') {
      ctx.font = `${l.bold ? '700' : '400'} ${size}px ${FONTS[l.font || 0][1]}`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      const lines = (l.text || ' ').split('\n'), lh = size * 1.2;
      const w = Math.max(...lines.map((t) => ctx.measureText(t).width));
      l._w = w + size * 0.4; l._h = lh * lines.length + size * 0.2;
      const light = U.lum(...U.hex2rgb(l.color)) > 140;
      if (l.bg) { ctx.fillStyle = light ? 'rgba(0,0,0,.6)' : 'rgba(255,255,255,.85)'; ctx.beginPath(); ctx.roundRect(-l._w / 2, -l._h / 2, l._w, l._h, size * 0.25); ctx.fill(); }
      lines.forEach((t, i) => {
        const y = (i - (lines.length - 1) / 2) * lh;
        if (l.outline) { ctx.save(); ctx.lineJoin = 'round'; ctx.lineWidth = size * 0.16; ctx.strokeStyle = light ? '#000' : '#fff'; ctx.strokeText(t, 0, y); ctx.restore(); }
        if (l.shadow) { ctx.save(); const tr = ctx.getTransform(), k = Math.hypot(tr.a, tr.b); ctx.shadowColor = 'rgba(0,0,0,.55)'; ctx.shadowBlur = size * 0.12 * k; ctx.shadowOffsetY = size * 0.04 * k; ctx.fillStyle = l.color; ctx.fillText(t, 0, y); ctx.restore(); }
        else { ctx.fillStyle = l.color; ctx.fillText(t, 0, y); }
      });
    } else {
      ctx.font = `${size}px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(l.emoji, 0, 0);
      l._w = l._h = size * 1.2;
    }
  }
  const measureCtx = document.createElement('canvas').getContext('2d');
  function measure(l, env) { measureCtx.save(); measureCtx.globalAlpha = 0; measureAndDraw(measureCtx, l, env); measureCtx.restore(); return [l._w, l._h]; }

  root.PXRender = { Pipeline, OPS, drawLayers, drawLayer, objMatrix, measure, FONTS, release };
})(typeof self !== 'undefined' ? self : globalThis);
