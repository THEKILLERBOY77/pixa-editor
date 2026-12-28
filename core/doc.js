// Документ Pixa (рецепт правок) и история. Документ — чистый JSON, картинок в нём нет.
//   geo     — геометрия (core/geom.js)
//   color   — настройки и фильтр (шейдер)
//   ops     — стек растровых операций по порядку: effect, retouch, bg, erase, clone, liquify, back (кисть «Вернуть»)
//   frame   — рамка
//   layers  — слои над фото (снизу вверх): text, sticker, drawing, group, image (фото), cut (вырезка), shape (фигура)
// Координаты слоёв и масок — доли ориентированного исходника (0..1), размеры — доли его длинной стороны.
(function (root) {
  'use strict';
  let seq = 0;
  const uid = (p = 'id') => `${p}${Date.now().toString(36)}${(seq++).toString(36)}${Math.random().toString(36).slice(2, 6)}`;

  const VER = 2;
  function newDoc() {
    return { v: VER, geo: root.PXGeom.defGeo(), color: { adj: {}, filter: { id: 'none', k: 1 } }, ops: [], frame: { type: 'none', pct: 0.04, color: '#ffffff' }, layers: [] };
  }
  const clone = (d) => JSON.parse(JSON.stringify(d));

  // Документ (или рецепт шаблона) версии 1 → 2, чтобы сохранённое раньше выглядело так же:
  // нетронутые «Размер» и «Мягкость» виньетки тогда считались нулями, а не 50, и 41 фильтр имел другой рецепт (id~1).
  function upgrade(d) {
    const c = d && d.color; if (!c || d.v >= VER) return d;
    d.v = VER; const F = root.PXFilters, a = c.adj || (c.adj = {}), old = (f) => { if (f && F.get(f.id + '~1')) f.id += '~1'; };
    if (a.vignette || (c.filter && (F.get(c.filter.id) || { extras: {} }).extras.vignette)) { if (a.vigSize == null) a.vigSize = 0; if (a.vigSoft == null) a.vigSoft = 0; }
    old(c.filter); return d;
  }

  // Есть ли в результате прозрачность (тогда по умолчанию PNG)
  const hasAlpha = (d) => d.frame.type === 'round' || d.ops.some((o) => o.type === 'bg' && o.mode === 'transparent');

  // Обход слоёв (включая вложенные в группы)
  function walk(layers, fn, parent = null) { for (const l of layers) { fn(l, parent); if (l.kind === 'group') walk(l.children, fn, l); } }
  function findLayer(d, id) { let r = null; walk(d.layers, (l, p) => { if (l.id === id) r = { layer: l, parent: p }; }); return r; }
  const siblings = (d, parent) => (parent ? parent.children : d.layers);

  const LAYER_NAMES = { text: 'Текст', sticker: 'Стикер', drawing: 'Рисунок', group: 'Объединённый', image: 'Фото', cut: 'Вырезка', shape: 'Фигура' };
  function layerName(l) { if (l.name) return l.name; if (l.kind === 'text') return 'Текст: ' + (l.text || '').split('\n')[0].slice(0, 18); if (l.kind === 'sticker') return 'Стикер ' + l.emoji; return LAYER_NAMES[l.kind] || 'Слой'; }
  function newLayer(kind, data) { return Object.assign({ id: uid('L'), kind, visible: true, locked: false, opacity: 1, blend: 'source-over' }, data); }

  // История: снимки документа в виде JSON-строк (килобайты, не картинки), до 200 шагов — каждый мазок отдельным шагом.
  // Мазки (strokes, back) в снимках не повторяются: лежат по одному в pool, а в снимке — их номера. Иначе сотня мазков занимала бы
  // сотню копий друг друга, и всё это записывалось бы в черновик после каждого движения.
  const LISTS = { strokes: 1, back: 1, f: 1, a: 1 };
  class History {
    constructor(doc, limit = 200) { this.limit = limit; this.pool = []; this.ids = new Map(); this.stack = [this.enc(doc)]; this.i = 0; }
    enc(doc) {
      const id = (s) => { let n = this.ids.get(s); if (n == null) { n = this.pool.length; this.pool.push(s); this.ids.set(s, n); } return n; };
      return JSON.stringify(doc, (k, v) => (LISTS[k] && Array.isArray(v) && v.length && v[0].pts ? { $: v.map((s) => id(JSON.stringify(s))) } : v));
    }
    dec(s) { return JSON.parse(s, (k, v) => (LISTS[k] && v && v.$ ? v.$.map((n) => JSON.parse(this.pool[n])) : v)); }
    push(doc) {
      const s = this.enc(doc);
      if (s === this.stack[this.i]) return false;
      this.stack.length = this.i + 1; this.stack.push(s);
      if (this.stack.length > this.limit) this.stack.shift();
      this.i = this.stack.length - 1; if (this.pool.length > 1500 && this.pool.length > 2 * (this.live || 0)) this.pack(); return true;
    }
    // Мазки, которых уже нет ни в одном снимке, — вон
    pack() { const docs = this.stack.map((s) => this.dec(s)); this.pool = []; this.ids = new Map(); this.stack = docs.map((d) => this.enc(d)); this.live = this.pool.length; }
    get canUndo() { return this.i > 0; }
    get canRedo() { return this.i < this.stack.length - 1; }
    undo() { if (this.canUndo) this.i--; return this.current(); }
    redo() { if (this.canRedo) this.i++; return this.current(); }
    current() { return this.dec(this.stack[this.i]); }
    toJSON() { return { stack: this.stack.slice(), pool: this.pool.slice(), i: this.i }; }
    // Своя копия стека: правки после открытия не меняют загруженную запись проекта (её возвращает «Не сохранять»). До версии 16 pool не было
    static from(o) {
      const h = new History({}); h.pool = (o.pool || []).slice(); h.ids = new Map(h.pool.map((s, n) => [s, n]));
      h.stack = o.stack.map((s) => (o.pool && s.startsWith(`{"v":${VER},`) ? s : h.enc(upgrade(h.dec(s))))); h.i = Math.max(0, Math.min(o.i, h.stack.length - 1)); return h;
    }
  }
  // Цвет: значение по ключу вида «adj.exposure» и цвет без шаблона (color.tpl.set — что он поменял: {ключ: [было, стало]}; изменённое после — остаётся)
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b), cl = (v) => (v === undefined ? null : clone(v));
  const getP = (c, k) => { const [a, b] = k.split('.'); return b ? (c[a] || {})[b] : c[a]; };
  const setP = (c, k, v) => { const [a, b] = k.split('.'), o = b ? (c[a] = Object.assign({}, c[a])) : c, key = b || a; if (v == null) delete o[key]; else o[key] = clone(v); };
  function noTpl(color) { const c = Object.assign({}, color), old = c.tpl; if (old && old.set) for (const k in old.set) if (same(cl(getP(c, k)), old.set[k][1])) setP(c, k, old.set[k][0]); delete c.tpl; return c; }
  root.PXDoc = { same, cl, getP, noTpl, uid, newDoc, clone, upgrade, hasAlpha, walk, findLayer, siblings, layerName, newLayer, History };
})(typeof self !== 'undefined' ? self : globalThis);
