// Встроенные шаблоны (стили) Pixa: 8 категорий × 8. Шаблон — рецепт правок без привязки к фото:
//   color   — фильтр, настройки, атмосфера (координаты источников — доли кадра)
//   effects — эффекты по порядку ({fx, s, duo})
//   frame   — рамка/холст (или null — не трогать рамку фото)
//   texts   — текстовые слои (координаты — доли кадра, размер — доля длинной стороны)
(function (root) {
  'use strict';
  const C = (filter, k, adj, more) => Object.assign({ adj: adj || {}, filter: { id: filter, k: k == null ? 1 : k } }, more || {});
  const txt = (text, x, y, size, o) => Object.assign({ kind: 'text', text, x, y, size, rot: 0, scale: 1, color: '#ffffff', font: 0, bold: true, outline: false, shadow: true, bg: false }, o || {});
  const T = (id, name, color, opt = {}) => ({ id, name, rec: { color, effects: opt.fx || [], frame: opt.frame || null, texts: opt.texts || [] } });
  const fx = (id, s, p) => Object.assign({ fx: id, s, duo: 0 }, p ? { p } : {});
  // цветокоррекция по зонам (тени, средние, света): [оттенок°, сила 0..1, яркость −1..1]
  const G = (sh, mid, hi) => { const z = (a) => ({ h: a[0] / 360, s: a[1], l: a[2] || 0 }), g = {}; if (sh) g.sh = z(sh); if (mid) g.mid = z(mid); if (hi) g.hi = z(hi); return g; };
  // кривые: «матовая» (приподнятые тени, мягкие света) и S-кривая (контраст)
  const MATTE = (b, w) => ({ rgb: [[0, b], [0.25, 0.24 + b / 3], [0.75, 0.77], [1, w]] });
  const S = (k) => ({ rgb: [[0, 0], [0.25, 0.25 - k], [0.75, 0.75 + k], [1, 1]] });

  // Каждый шаблон — цельный образ: фильтр + тон (свет/тени/контраст) + цвет (HSL, цветокоррекция или кривые),
  // где уместно — эффект, свет, рамка и подпись. Коэффициенты подобраны так, чтобы фото не «ломалось» на любой сцене.
  const CATS = [
    ['foryou', 'Для тебя', [
      T('t-warm-evening', 'Тёплый вечер', C('golden', 0.8, { vignette: 0.25, shadows: 0.1, highlights: -0.1, warmth: 0.06 }, { hsl: { orange: [0, 0.1, 0.05], blue: [0, -0.2, 0] }, grade: G([220, 0.12], null, [35, 0.18]) }), { fx: [fx('glow', 0.25)] }),
      T('t-clean-light', 'Чистый свет', C('kb-porcelain', 0.7, { sharpen: 0.25, whites: 0.1, shadows: 0.12, vibrance: 0.1 }, { hsl: { orange: [0, -0.1, 0.1], blue: [0, 0.15, 0.05] } })),
      T('t-depth', 'Глубина', C('drama', 0.6, { structure: 0.35, dehaze: 0.2, blacks: -0.1, vignette: 0.2 }, { curves: S(0.04), grade: G([200, 0.15], null, [40, 0.1]) })),
      T('t-soft-focus', 'Мягкий фокус', C('pop-velvet', 0.8, { contrast: -0.1, highlights: -0.1 }, { shine: { k: 0.45, thr: 0.45, rad: 0.5, warm: 0.3 }, hsl: { orange: [0, -0.05, 0.1] } }), { fx: [fx('velvet', 0.35)] }),
      T('t-film-day', 'Плёнка дня', C('film-200', 0.9, { grain: 0.25, fade: 0.08, warmth: 0.05 }, { curves: MATTE(0.06, 0.96), grade: G([190, 0.1], null, [45, 0.12]) }), { fx: [fx('dust', 0.2, { a: 0 })] }),
      T('t-fresh', 'Свежесть', C('pop-clear', 0.6, { fresh: 0.5, vibrance: 0.1, shadows: 0.1 }, { hsl: { green: [0.05, 0.2, 0.05], aqua: [0, 0.2, 0], blue: [0, 0.15, 0] } })),
      T('t-teal-night', 'Бирюзовый вечер', C('cin-teal', 0.75, { vignette: 0.2, contrast: 0.1, highlights: -0.15 }, { hsl: { orange: [0, 0.1, 0], blue: [-0.1, 0.1, -0.1] }, grade: G([190, 0.25, -0.05], null, [30, 0.2]) })),
      T('t-tender', 'Нежный', C('kb-peach', 0.8, { fade: 0.15, contrast: -0.08, highlights: -0.1 }, { hsl: { orange: [0, -0.1, 0.12], red: [0.05, -0.1, 0.05] }, grade: G(null, null, [20, 0.1]) }), { fx: [fx('dreamy', 0.3)] }),
    ]],
    ['winter', 'Зима', [
      T('t-snow-day', 'Снежный день', C('win-snow', 0.85, { whites: 0.1, shadows: 0.1, warmth: -0.05 }, { hsl: { blue: [0, 0.2, 0.05], aqua: [0, 0.15, 0] } }), { fx: [fx('snow', 0.5)], texts: [txt('Зима ❄', 0.5, 0.12, 0.07, { font: 1 })] }),
      T('t-frosty', 'Морозец', C('win-frost', 0.8, { structure: 0.2, warmth: -0.1 }, { ray: { k: 0.4, x: 0.8, y: 0.05, len: 0.5, color: '#fff2d6' }, grade: G([210, 0.15], null, [200, 0.08]) }), { fx: [fx('frost', 0.45)] }),
      T('t-fireplace', 'Уют у камина', C('win-fire', 0.8, { vignette: 0.35, shadows: 0.1, highlights: -0.1 }, { amb: { k: 0.5, x: 0.25, y: 0.6, size: 0.5, color: '#ff9f6e' }, hsl: { orange: [0, 0.15, 0.05], red: [0, 0.1, 0] }, grade: G([20, 0.12], null, [35, 0.15]) }), { fx: [fx('warmvibe', 0.35)] }),
      T('t-icy', 'Ледяной', C('win-ice', 0.85, { structure: 0.3, contrast: 0.1, whites: 0.08 }, { hsl: { blue: [0.05, 0.3, 0], aqua: [0, 0.3, 0.05], orange: [0, -0.2, 0] }, curves: { b: [[0, 0.06], [0.5, 0.53], [1, 1]] } })),
      T('t-jan-morning', 'Январское утро', C('win-morning', 0.8, { exposure: 0.08, shadows: 0.15, highlights: -0.1 }, { ray: { k: 0.3, x: 0.15, y: 0.1, len: 0.5, color: '#ffe2b8' }, grade: G([215, 0.12], null, [40, 0.12]) }), { texts: [txt('Доброе утро', 0.5, 0.88, 0.06, { font: 4, bold: false })] }),
      T('t-northern', 'Северное', C('win-aurora', 0.8, { vignette: 0.3, contrast: 0.12, dehaze: 0.15 }, { hsl: { green: [0.1, 0.3, 0.05], aqua: [0, 0.3, 0.05], purple: [0, 0.2, 0] }, grade: G([230, 0.2, -0.05]) }), { fx: [fx('stars', 0.4)] }),
      T('t-blizzard', 'Вьюга', C('win-blizzard', 0.8, { grain: 0.3, dehaze: -0.2, contrast: -0.05 }, { curves: MATTE(0.08, 0.95), grade: G([210, 0.12], null, [210, 0.06]) }), { fx: [fx('snow', 0.8, { a: 0.85, b: 0.3 })] }),
      T('t-mulled', 'Глинтвейн', C('win-mulled', 0.8, { halation: 0.4, vignette: 0.2, shadows: 0.05 }, { hsl: { red: [0, 0.15, -0.05], orange: [0, 0.1, 0] }, grade: G([350, 0.12], null, [30, 0.15]) }), { fx: [fx('garland', 0.4)] }),
    ]],
    ['holiday', 'Праздники', [
      T('t-newyear', 'С Новым годом', C('win-tree', 0.8, { halation: 0.3, vibrance: 0.1, vignette: 0.15 }, { hsl: { red: [0, 0.15, 0], green: [0, 0.1, -0.05] } }), { fx: [fx('garland', 0.5)], frame: { type: 'polaroid', pct: 0.04 }, texts: [txt('С Новым годом!', 0.5, 0.9, 0.065, { color: '#c8102e', font: 1, shadow: false })] }),
      T('t-birthday', 'С днём рождения', C('pop-juicy', 0.7, { vibrance: 0.15, exposure: 0.05, shadows: 0.1 }, { hsl: { orange: [0, -0.05, 0.08] } }), { fx: [fx('confetti', 0.5)], frame: { type: 'white', pct: 0.04 }, texts: [txt('С днём рождения!', 0.5, 0.12, 0.07, { color: '#ffd60a', outline: true })] }),
      T('t-lights', 'Огни', C('city-lamps', 0.8, { halation: 0.5, leaks: 0.35, leakHue: 0.08, vignette: 0.2 }, { grade: G([230, 0.15], null, [40, 0.18]) }), { fx: [fx('garland', 0.3)] }),
      T('t-festive', 'Праздничный', C('vivid', 0.8, { vibrance: 0.1, structure: 0.1, highlights: -0.08 }, { hsl: { red: [0, 0.15, 0], yellow: [-0.05, 0.15, 0.05] } }), { fx: [fx('glow', 0.4), fx('sparkle', 0.35)] }),
      T('t-tree', 'Ёлка', C('win-tree', 0.9, { shadows: 0.1, vignette: 0.2 }, { amb: { k: 0.45, x: 0.5, y: 0.3, size: 0.6, color: '#ffd08a' }, grade: G([150, 0.1], null, [40, 0.15]) }), { fx: [fx('garland', 0.45, { a: 0.6, b: 0.45 })] }),
      T('t-spring-holiday', 'С праздником', C('kb-sakura', 0.8, { exposure: 0.05, vibrance: 0.1 }, { hsl: { magenta: [0, 0.2, 0.05], red: [0.05, 0.1, 0.05] } }), { fx: [fx('hearts', 0.35)], frame: { type: 'round', pct: 0.04 }, texts: [txt('С праздником!', 0.5, 0.88, 0.065, { color: '#ff6ec7', font: 4, bold: false })] }),
      T('t-party', 'Вечеринка', C('ret-disco', 0.8, { vignette: 0.3, contrast: 0.15, vibrance: 0.15 }, { hsl: { purple: [0, 0.3, 0], magenta: [0, 0.3, 0.05], blue: [0, 0.2, 0] }, grade: G([280, 0.2], null, [320, 0.12]) }), { fx: [fx('glitch', 0.25), fx('sparkle', 0.3)] }),
      T('t-wedding', 'Свадебный', C('kb-pearl', 0.8, { highlights: -0.1, shadows: 0.1, contrast: -0.05 }, { shine: { k: 0.5, thr: 0.5, rad: 0.5, warm: 0.2 }, hsl: { orange: [0, -0.1, 0.1] }, curves: MATTE(0.04, 0.98) }), { fx: [fx('dreamy', 0.25)], frame: { type: 'white', pct: 0.05 } }),
    ]],
    ['social', 'Для соцсетей', [
      T('t-stories', 'Сторис', C('pop-day', 0.7, { vibrance: 0.15, shadows: 0.1, sharpen: 0.15 }, { hsl: { orange: [0, -0.05, 0.08], blue: [0, 0.15, 0] } }), { frame: { type: 'canvas', ratio: 9 / 16, pct: 0, fill: 'blur' }, texts: [txt('Мой день', 0.5, 0.08, 0.07, { bg: true }), txt('сегодня', 0.5, 0.93, 0.035, { font: 5, bold: false })] }),
      T('t-post45', 'Пост 4:5', C('portrait', 0.7, { vibrance: 0.1, shadows: 0.08, sharpen: 0.2 }, { hsl: { orange: [0, -0.05, 0.08] }, curves: S(0.03) }), { frame: { type: 'canvas', ratio: 0.8, pct: 0.03, fill: 'color', color: '#ffffff' } }),
      T('t-cover', 'Обложка', C('cin-block', 0.8, { contrast: 0.1, vignette: 0.2 }, { grade: G([200, 0.2], null, [35, 0.15]) }), { frame: { type: 'canvas', ratio: 16 / 9, pct: 0, fill: 'blur' }, texts: [txt('Заголовок', 0.5, 0.45, 0.09, { font: 2, outline: true }), txt('подзаголовок', 0.5, 0.6, 0.04, { bold: false })] }),
      T('t-square', 'Квадрат', C('vivid', 0.6, { structure: 0.15, vibrance: 0.1, highlights: -0.05 }, { hsl: { blue: [0, 0.15, 0], green: [0, 0.1, 0] } }), { frame: { type: 'canvas', ratio: 1, pct: 0.04, fill: 'color', color: '#ffffff' } }),
      T('t-quote', 'Цитата', C('drama', 0.7, { exposure: -0.2, blur: 0.1, vignette: 0.3 }, { curves: MATTE(0.05, 0.92) }), { frame: { type: 'canvas', ratio: 0.8, pct: 0, fill: 'blur' }, texts: [txt('Всё получится', 0.5, 0.47, 0.075, { font: 1, bg: true }), txt('— сегодня и всегда', 0.5, 0.58, 0.035, { font: 5, bold: false })] }),
      T('t-minimal', 'Минимал', C('bw-soft', 0.9, { contrast: 0.08, grain: 0.1 }, { curves: MATTE(0.05, 0.97) }), { frame: { type: 'white', pct: 0.08 } }),
      T('t-polaroid', 'Полароид', C('ret-polaroid', 0.9, { fade: 0.08, warmth: 0.05 }, { grade: G([180, 0.1], null, [50, 0.12]) }), { frame: { type: 'polaroid', pct: 0.05 }, texts: [txt('лето', 0.5, 0.92, 0.05, { font: 5, bold: false, color: '#3a3a3a', shadow: false })] }),
      T('t-bright-post', 'Яркий пост', C('vivid', 1, { vibrance: 0.2, sharpen: 0.3, shadows: 0.1, highlights: -0.1 }, { hsl: { orange: [0, -0.1, 0.05], blue: [0, 0.2, -0.05] } }), { frame: { type: 'canvas', ratio: 0.8, pct: 0.04, fill: 'grad', color: '#ffd60a', color2: '#ff6ec7', angle: 135 } }),
    ]],
    ['film', 'Плёнка', [
      T('t-film-400', 'Плёнка 400', C('film-400', 0.9, { grain: 0.15, fade: 0.06, halation: 0.15 }, { curves: MATTE(0.05, 0.96), grade: G([190, 0.1], null, [40, 0.1]) }), { fx: [fx('dust', 0.15, { a: 0.1 })] }),
      T('t-slide', 'Слайд-проектор', C('film-slide', 0.85, { vignette: 0.3, contrast: 0.1, vibrance: 0.1 }, { hsl: { blue: [0, 0.2, -0.05], red: [0, 0.1, 0] }, curves: S(0.04) }), { frame: { type: 'black', pct: 0.03 } }),
      T('t-expired', 'Просроченная', C('film-expired', 0.85, { leaks: 0.45, leakHue: 0.05, grain: 0.2, fade: 0.1 }, { hsl: { green: [0.1, -0.2, 0], blue: [0.05, -0.2, 0] }, grade: G([300, 0.12], null, [60, 0.15]) }), { fx: [fx('burnt', 0.35)] }),
      T('t-pns', 'Мыльница-98', C('film-98', 0.9, { grain: 0.25, vignette: 0.25, sharpen: 0.1 }, { curves: { rgb: [[0, 0.04], [0.5, 0.52], [1, 0.97]], b: [[0, 0.04], [1, 0.94]] } }), { texts: [txt("'98 08 14", 0.86, 0.94, 0.035, { color: '#ff9f0a', font: 3, shadow: false })] }),
      T('t-lab', 'Проявка', C('film-lab', 0.9, { halation: 0.35, grain: 0.12, shadows: 0.08 }, { curves: MATTE(0.04, 0.97), grade: G([200, 0.1], [30, 0.05], [40, 0.12]) })),
      T('t-soft-neg', 'Мягкий негатив', C('film-neg', 0.9, { fade: 0.1, contrast: -0.08, highlights: -0.1 }, { hsl: { orange: [0, 0.05, 0.08], green: [0.08, -0.15, 0] }, grade: G([180, 0.08], null, [35, 0.1]) })),
      T('t-nightfilm', 'Ночная плёнка', C('film-night', 0.85, { halation: 0.4, grain: 0.2, shadows: 0.1 }, { grade: G([210, 0.18, -0.05], null, [30, 0.15]) }), { fx: [fx('glow', 0.2)] }),
      T('t-cross', 'Кросс-проявка', C('film-cross', 0.8, { grain: 0.2, contrast: 0.1, vibrance: 0.1 }, { curves: { r: [[0, 0], [0.25, 0.2], [0.75, 0.82], [1, 1]], b: [[0, 0.1], [1, 0.88]] } })),
    ]],
    ['portrait', 'Портрет', [
      T('t-por-soft', 'Нежный портрет', C('por-soft', 0.8, { highlights: -0.1, shadows: 0.1, contrast: -0.05 }, { shine: { k: 0.35, thr: 0.55, rad: 0.5, warm: 0.4 }, hsl: { orange: [0, -0.1, 0.12], red: [0.03, -0.1, 0.05] } }), { fx: [fx('velvet', 0.25)] }),
      T('t-por-studio', 'Студийный', C('por-studio', 0.8, { vignette: 0.25, structure: 0.15, blacks: -0.05 }, { hsl: { orange: [0, -0.05, 0.05] }, curves: S(0.04) })),
      T('t-por-tan', 'Летний загар', C('por-tan', 0.8, { vibrance: 0.1, warmth: 0.08, shadows: 0.08 }, { hsl: { orange: [-0.05, 0.15, -0.05], red: [0, 0.05, 0], aqua: [0, 0.2, 0] }, grade: G(null, null, [40, 0.12]) }), { fx: [fx('flare', 0.25)] }),
      T('t-por-window', 'Свет из окна', C('por-window', 0.8, { shadows: 0.12, highlights: -0.12 }, { amb: { k: 0.4, x: 0.15, y: 0.25, size: 0.6, color: '#fff2d6' }, hsl: { orange: [0, -0.05, 0.1] }, grade: G([210, 0.08], null, [40, 0.08]) }), { fx: [fx('blinds', 0.25)] }),
      T('t-por-fashion', 'Журнальный', C('por-fashion', 0.8, { structure: 0.2, contrast: 0.12, blacks: -0.08 }, { hsl: { orange: [0, -0.15, 0.05], red: [0, -0.1, 0] }, grade: G([195, 0.15], null, [30, 0.1]) }), { texts: [txt('СТИЛЬ', 0.5, 0.1, 0.11, { font: 2, shadow: false })] }),
      T('t-por-classic', 'Классический Ч/Б', C('bw-silver', 0.9, { vignette: 0.3, structure: 0.15, grain: 0.1 }, { curves: S(0.05) })),
      T('t-por-caramel', 'Карамельный', C('por-caramel', 0.85, { halation: 0.2, warmth: 0.05, shadows: 0.08 }, { hsl: { orange: [0, 0.1, 0.05] }, grade: G([30, 0.1], null, [40, 0.12]) }), { fx: [fx('warmvibe', 0.3)] }),
      T('t-por-cover', 'Для обложки', C('por-cover', 0.8, { sharpen: 0.2, structure: 0.15, vignette: 0.15 }, { hsl: { orange: [0, -0.05, 0.08] }, curves: S(0.03) }), { frame: { type: 'canvas', ratio: 0.8, pct: 0, fill: 'blur' } }),
    ]],
    ['city', 'Город', [
      T('t-city-night', 'Ночной город', C('city-neon', 0.85, { halation: 0.45, contrast: 0.1, vibrance: 0.15 }, { hsl: { blue: [0, 0.2, 0], purple: [0, 0.2, 0], magenta: [0, 0.2, 0.05] }, grade: G([230, 0.2, -0.05], null, [320, 0.1]) }), { fx: [fx('nightneon', 0.35)] }),
      T('t-city-concrete', 'Бетон и стекло', C('city-glass', 0.85, { structure: 0.35, contrast: 0.1, blacks: -0.05 }, { hsl: { blue: [0, 0.15, -0.05], orange: [0, -0.2, 0] }, curves: S(0.04) })),
      T('t-city-street', 'Улица', C('city', 0.8, { structure: 0.25, vignette: 0.25, grain: 0.1 }, { grade: G([200, 0.12], null, [40, 0.1]) })),
      T('t-city-fog', 'Город в тумане', C('city-fog', 0.85, { dehaze: -0.2, highlights: -0.05 }, { curves: MATTE(0.06, 0.96) }), { fx: [fx('fog', 0.3)] }),
      T('t-city-rush', 'Ритм', C('city-rush', 0.85, { sharpen: 0.3, contrast: 0.1 }, { hsl: { yellow: [0, 0.2, 0], blue: [0, 0.15, 0] }, grade: G([190, 0.15], null, [30, 0.12]) })),
      T('t-city-sunrise', 'Утро в городе', C('city-dawn', 0.85, { shadows: 0.1, highlights: -0.1 }, { ray: { k: 0.35, x: 0.85, y: 0.1, len: 0.6, color: '#ffd08a' }, grade: G([220, 0.12], null, [35, 0.2]) }), { fx: [fx('flare', 0.3, { a: 0.85, b: 0.1 })] }),
      T('t-city-bw', 'Городской Ч/Б', C('bw-contrast', 0.85, { structure: 0.3, grain: 0.15, vignette: 0.2 }, { curves: S(0.06) })),
      T('t-city-brick', 'Старый квартал', C('city-brick', 0.85, { vignette: 0.3, grain: 0.15, structure: 0.15 }, { hsl: { red: [0.02, 0.1, -0.05], orange: [0, 0.1, -0.03] }, grade: G([200, 0.08], null, [35, 0.12]) }), { fx: [fx('dust', 0.15, { a: 0 })] }),
    ]],
    ['nature', 'Природа', [
      T('t-nat-forest', 'Лесная тропа', C('nat-forest', 0.85, { shadows: 0.1, structure: 0.15 }, { ray: { k: 0.45, x: 0.7, y: 0.05, len: 0.7, color: '#fff2d6' }, hsl: { green: [-0.05, 0.1, -0.05], yellow: [-0.05, 0.1, 0] } }), { fx: [fx('fog', 0.25)] }),
      T('t-nat-sea', 'Морской бриз', C('nat-sea', 0.85, { dehaze: 0.25, vibrance: 0.1, highlights: -0.1 }, { hsl: { aqua: [0, 0.2, 0.05], blue: [-0.05, 0.2, -0.05], orange: [0, 0.05, 0.05] }, grade: G([190, 0.1], null, [45, 0.08]) })),
      T('t-nat-mount', 'Горный воздух', C('nat-mount', 0.85, { dehaze: 0.35, structure: 0.25, highlights: -0.1 }, { hsl: { blue: [0, 0.25, -0.1], green: [0, 0.1, -0.05] }, curves: S(0.03) })),
      T('t-nat-sunset', 'Закат', C('nat-sunset', 0.85, { vignette: 0.2, highlights: -0.1 }, { shine: { k: 0.4, thr: 0.5, rad: 0.6, warm: 0.6 }, hsl: { orange: [0, 0.2, 0], red: [0, 0.1, 0], purple: [0, 0.15, 0] }, grade: G([270, 0.15], null, [30, 0.2]) }), { fx: [fx('flare', 0.3)] }),
      T('t-nat-autumn', 'Золотая осень', C('nat-autumn', 0.85, { vibrance: 0.15, warmth: 0.05, shadows: 0.05 }, { hsl: { yellow: [-0.05, 0.2, 0], orange: [0, 0.2, 0], green: [-0.15, -0.1, 0] }, grade: G(null, null, [40, 0.12]) })),
      T('t-nat-spring', 'Весенний', C('nat-spring', 0.85, { fresh: 0.3, exposure: 0.05 }, { hsl: { green: [0.05, 0.15, 0.05], magenta: [0, 0.15, 0.05] }, grade: G(null, null, [60, 0.08]) }), { fx: [fx('dreamy', 0.2)] }),
      T('t-nat-tropic', 'Тропики', C('nat-tropic', 0.85, { vibrance: 0.15, contrast: 0.08, highlights: -0.08 }, { hsl: { aqua: [0, 0.25, 0.05], green: [0.05, 0.15, 0], yellow: [0, 0.1, 0] } }), { fx: [fx('flare', 0.2)] }),
      T('t-nat-lavender', 'Лавандовое поле', C('nat-lavender', 0.85, { halation: 0.2, shadows: 0.08 }, { hsl: { purple: [0, 0.25, 0], magenta: [0, 0.15, 0], blue: [0.05, 0.1, 0] }, grade: G([260, 0.12], null, [40, 0.1]) }), { fx: [fx('dreamy', 0.25)] }),
    ]],
  ];
  const BY_ID = new Map(), LIST = [];
  for (const [cat, , items] of CATS) for (const t of items) { if (BY_ID.has(t.id)) throw new Error('Дубль шаблона ' + t.id); t.cat = cat; BY_ID.set(t.id, t); LIST.push(t); }
  root.PXTemplates = { CATEGORIES: CATS.map(([id, name, items]) => ({ id, name, ids: items.map((t) => t.id) })), LIST, get: (id) => BY_ID.get(id) };
})(typeof self !== 'undefined' ? self : globalThis);
