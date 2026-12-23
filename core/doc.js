// Документ Pixa (рецепт правок) и история. Документ — чистый JSON, картинок в нём нет.
//   geo     — геометрия (core/geom.js)
//   color   — настройки и фильтр (шейдер)
//   ops     — стек растровых операций по порядку: effect, retouch, bg, erase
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

  // История: снимки документа в виде JSON-строк (килобайты, не картинки). ≥ 100 шагов.
  class History {
    constructor(doc, limit = 120) { this.limit = limit; this.stack = [JSON.stringify(doc)]; this.i = 0; }
    push(doc) {
      const s = JSON.stringify(doc);
      if (s === this.stack[this.i]) return false;
      this.stack.length = this.i + 1; this.stack.push(s);
      if (this.stack.length > this.limit) this.stack.shift();
      this.i = this.stack.length - 1; return true;
    }
    get canUndo() { return this.i > 0; }
    get canRedo() { return this.i < this.stack.length - 1; }
    undo() { if (this.canUndo) this.i--; return JSON.parse(this.stack[this.i]); }
    redo() { if (this.canRedo) this.i++; return JSON.parse(this.stack[this.i]); }
    current() { return JSON.parse(this.stack[this.i]); }
    toJSON() { return { stack: this.stack, i: this.i }; }
    // Своя копия стека: правки после открытия не меняют загруженную запись проекта (её возвращает «Не сохранять»)
    static from(o) { const h = new History({}); h.stack = o.stack.map((s) => (s.startsWith(`{"v":${VER},`) ? s : JSON.stringify(upgrade(JSON.parse(s))))); h.i = Math.max(0, Math.min(o.i, h.stack.length - 1)); return h; }
  }
  root.PXDoc = { uid, newDoc, clone, upgrade, hasAlpha, walk, findLayer, siblings, layerName, newLayer, History };
})(typeof self !== 'undefined' ? self : globalThis);
