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
  const fx = (id, s, duo) => ({ fx: id, s, duo: duo || 0 });

  const CATS = [
    ['foryou', 'Для тебя', [
      T('t-warm-evening', 'Тёплый вечер', C('golden', 0.8, { vignette: 0.25, shadows: 0.1 })),
      T('t-clean-light', 'Чистый свет', C('kb-porcelain', 0.7, { sharpen: 0.25, whites: 0.1 })),
      T('t-depth', 'Глубина', C('drama', 0.6, { structure: 0.35, dehaze: 0.2 })),
      T('t-soft-focus', 'Мягкий фокус', C('pop-velvet', 0.8, {}, { shine: { k: 0.45, thr: 0.45, rad: 0.5, warm: 0.3 } })),
      T('t-film-day', 'Плёнка дня', C('film-200', 0.9, { grain: 0.25 })),
      T('t-fresh', 'Свежесть', C('pop-clear', 0.6, { fresh: 0.5, vibrance: 0.1 })),
      T('t-teal-night', 'Бирюзовый вечер', C('cin-teal', 0.75, { vignette: 0.2 })),
      T('t-tender', 'Нежный', C('kb-peach', 0.8, { fade: 0.15 })),
    ]],
    ['winter', 'Зима', [
      T('t-snow-day', 'Снежный день', C('win-snow', 0.85), { texts: [txt('Зима ❄', 0.5, 0.12, 0.07, { font: 1 })] }),
      T('t-frosty', 'Морозец', C('win-frost', 0.8, {}, { ray: { k: 0.4, x: 0.8, y: 0.05, len: 0.5, color: '#fff2d6' } })),
      T('t-fireplace', 'Уют у камина', C('win-fire', 0.8, { vignette: 0.35 }, { amb: { k: 0.5, x: 0.25, y: 0.6, size: 0.5, color: '#ff9f6e' } })),
      T('t-icy', 'Ледяной', C('win-ice', 0.85, { structure: 0.3 })),
      T('t-jan-morning', 'Январское утро', C('win-morning', 0.8), { texts: [txt('Доброе утро', 0.5, 0.88, 0.06, { font: 4, bold: false })] }),
      T('t-northern', 'Северное', C('win-aurora', 0.8, { vignette: 0.3 })),
      T('t-blizzard', 'Вьюга', C('win-blizzard', 0.8, { grain: 0.3 })),
      T('t-mulled', 'Глинтвейн', C('win-mulled', 0.8, { halation: 0.4 })),
    ]],
    ['holiday', 'Праздники', [
      T('t-newyear', 'С Новым годом', C('win-tree', 0.8, { halation: 0.3 }), { frame: { type: 'polaroid', pct: 0.04 }, texts: [txt('С Новым годом!', 0.5, 0.9, 0.065, { color: '#c8102e', font: 1, shadow: false })] }),
      T('t-birthday', 'С днём рождения', C('pop-juicy', 0.7), { frame: { type: 'white', pct: 0.04 }, texts: [txt('С днём рождения!', 0.5, 0.12, 0.07, { color: '#ffd60a', outline: true })] }),
      T('t-lights', 'Огни', C('city-lamps', 0.8, { halation: 0.5, leaks: 0.35, leakHue: 0.08 })),
      T('t-festive', 'Праздничный', C('vivid', 0.8), { fx: [fx('glow', 0.4)] }),
      T('t-tree', 'Ёлка', C('win-tree', 0.9, {}, { amb: { k: 0.45, x: 0.5, y: 0.3, size: 0.6, color: '#ffd08a' } })),
      T('t-spring-holiday', 'С праздником', C('kb-sakura', 0.8), { frame: { type: 'round', pct: 0.04 }, texts: [txt('С праздником!', 0.5, 0.88, 0.065, { color: '#ff6ec7', font: 4, bold: false })] }),
      T('t-party', 'Вечеринка', C('ret-disco', 0.8, { vignette: 0.3 }), { fx: [fx('glitch', 0.25)] }),
      T('t-wedding', 'Свадебный', C('kb-pearl', 0.8, {}, { shine: { k: 0.5, thr: 0.5, rad: 0.5, warm: 0.2 } }), { frame: { type: 'white', pct: 0.05 } }),
    ]],
    ['social', 'Для соцсетей', [
      T('t-stories', 'Сторис', C('pop-day', 0.7), { frame: { type: 'canvas', ratio: 9 / 16, pct: 0, fill: 'blur' }, texts: [txt('Мой день', 0.5, 0.08, 0.07, { bg: true })] }),
      T('t-post45', 'Пост 4:5', C('portrait', 0.7), { frame: { type: 'canvas', ratio: 0.8, pct: 0.03, fill: 'color', color: '#ffffff' } }),
      T('t-cover', 'Обложка', C('cin-block', 0.8), { frame: { type: 'canvas', ratio: 16 / 9, pct: 0, fill: 'blur' }, texts: [txt('Заголовок', 0.5, 0.5, 0.09, { font: 2, outline: true })] }),
      T('t-square', 'Квадрат', C('vivid', 0.6), { frame: { type: 'canvas', ratio: 1, pct: 0.04, fill: 'color', color: '#ffffff' } }),
      T('t-quote', 'Цитата', C('drama', 0.7, { exposure: -0.15 }), { texts: [txt('Всё получится', 0.5, 0.5, 0.075, { font: 1, bg: true })] }),
      T('t-minimal', 'Минимал', C('bw-soft', 0.9), { frame: { type: 'white', pct: 0.08 } }),
      T('t-polaroid', 'Полароид', C('ret-polaroid', 0.9), { frame: { type: 'polaroid', pct: 0.05 } }),
      T('t-bright-post', 'Яркий пост', C('vivid', 1, { vibrance: 0.2, sharpen: 0.3 })),
    ]],
    ['film', 'Плёнка', [
      T('t-film-400', 'Плёнка 400', C('film-400', 0.9, { grain: 0.15 })),
      T('t-slide', 'Слайд-проектор', C('film-slide', 0.85, { vignette: 0.3 })),
      T('t-expired', 'Просроченная', C('film-expired', 0.85, { leaks: 0.45, leakHue: 0.05 })),
      T('t-pns', 'Мыльница-98', C('film-98', 0.9, { grain: 0.25, vignette: 0.25 }), { texts: [txt("'98 08 14", 0.86, 0.94, 0.035, { color: '#ff9f0a', font: 3, shadow: false })] }),
      T('t-lab', 'Проявка', C('film-lab', 0.9, { halation: 0.35 })),
      T('t-soft-neg', 'Мягкий негатив', C('film-neg', 0.9, { fade: 0.1 })),
      T('t-nightfilm', 'Ночная плёнка', C('film-night', 0.85, { halation: 0.4 })),
      T('t-cross', 'Кросс-проявка', C('film-cross', 0.8, { grain: 0.2 })),
    ]],
    ['portrait', 'Портрет', [
      T('t-por-soft', 'Нежный портрет', C('por-soft', 0.8, {}, { shine: { k: 0.35, thr: 0.55, rad: 0.5, warm: 0.4 } })),
      T('t-por-studio', 'Студийный', C('por-studio', 0.8, { vignette: 0.25 })),
      T('t-por-tan', 'Летний загар', C('por-tan', 0.8, { vibrance: 0.1 })),
      T('t-por-window', 'Свет из окна', C('por-window', 0.8, {}, { amb: { k: 0.4, x: 0.15, y: 0.25, size: 0.6, color: '#fff2d6' } })),
      T('t-por-fashion', 'Журнальный', C('por-fashion', 0.8, { structure: 0.2 })),
      T('t-por-classic', 'Классический Ч/Б', C('bw-silver', 0.9, { vignette: 0.3 })),
      T('t-por-caramel', 'Карамельный', C('por-caramel', 0.85, { halation: 0.2 })),
      T('t-por-cover', 'Для обложки', C('por-cover', 0.8, { sharpen: 0.2 }), { frame: { type: 'canvas', ratio: 0.8, pct: 0, fill: 'blur' } }),
    ]],
    ['city', 'Город', [
      T('t-city-night', 'Ночной город', C('city-neon', 0.85, { halation: 0.45 })),
      T('t-city-concrete', 'Бетон и стекло', C('city-glass', 0.85, { structure: 0.35 })),
      T('t-city-street', 'Улица', C('city', 0.8, { structure: 0.25, vignette: 0.25 })),
      T('t-city-fog', 'Город в тумане', C('city-fog', 0.85, { dehaze: -0.3 })),
      T('t-city-rush', 'Ритм', C('city-rush', 0.85, { sharpen: 0.3 })),
      T('t-city-sunrise', 'Утро в городе', C('city-dawn', 0.85, {}, { ray: { k: 0.35, x: 0.85, y: 0.1, len: 0.6, color: '#ffd08a' } })),
      T('t-city-bw', 'Городской Ч/Б', C('bw-contrast', 0.85, { structure: 0.3 })),
      T('t-city-brick', 'Старый квартал', C('city-brick', 0.85, { vignette: 0.3, grain: 0.15 })),
    ]],
    ['nature', 'Природа', [
      T('t-nat-forest', 'Лесная тропа', C('nat-forest', 0.85, {}, { ray: { k: 0.45, x: 0.7, y: 0.05, len: 0.7, color: '#fff2d6' } })),
      T('t-nat-sea', 'Морской бриз', C('nat-sea', 0.85, { dehaze: 0.25 })),
      T('t-nat-mount', 'Горный воздух', C('nat-mount', 0.85, { dehaze: 0.35, structure: 0.25 })),
      T('t-nat-sunset', 'Закат', C('nat-sunset', 0.85, { vignette: 0.2 }, { shine: { k: 0.4, thr: 0.5, rad: 0.6, warm: 0.6 } })),
      T('t-nat-autumn', 'Золотая осень', C('nat-autumn', 0.85, { vibrance: 0.15 })),
      T('t-nat-spring', 'Весенний', C('nat-spring', 0.85, { fresh: 0.3 })),
      T('t-nat-tropic', 'Тропики', C('nat-tropic', 0.85, { vibrance: 0.15 })),
      T('t-nat-lavender', 'Лавандовое поле', C('nat-lavender', 0.85, { halation: 0.2 })),
    ]],
  ];
  const BY_ID = new Map(), LIST = [];
  for (const [cat, , items] of CATS) for (const t of items) { if (BY_ID.has(t.id)) throw new Error('Дубль шаблона ' + t.id); t.cat = cat; BY_ID.set(t.id, t); LIST.push(t); }
  root.PXTemplates = { CATEGORIES: CATS.map(([id, name, items]) => ({ id, name, ids: items.map((t) => t.id) })), LIST, get: (id) => BY_ID.get(id) };
})(typeof self !== 'undefined' ? self : globalThis);
