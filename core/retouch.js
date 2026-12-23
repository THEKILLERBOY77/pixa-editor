// Ретушь (PXRetouch): лицо, макияж, авто-ретушь, кисть, фигура — по точкам MediaPipe (478 на лицо, 33 на фигуру).
// Всё считается от координат кадра, поэтому превью и экспорт по тайлам (до 48 Мп) совпадают и не дают швов:
//   1) цвет — маски из контуров лица и мазков кисти; широкие размытия — на уменьшенной сетке, привязанной к кадру;
//   2) форма — одно поле смещений из простых примитивов (сдвиг, масштаб, поворот, растяжение полосы), обратное отображение.
(function (root) {
  'use strict';
  const U = PX.U;

  // ===== Точки сетки лица MediaPipe =====
  const I = {
    oval: [10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378, 400, 377, 152, 148, 176, 149, 150, 136, 172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109],
    lipsOuter: [61, 146, 91, 181, 84, 17, 314, 405, 321, 375, 291, 409, 270, 269, 267, 0, 37, 39, 40, 185],
    lipsInner: [78, 95, 88, 178, 87, 14, 317, 402, 318, 324, 308, 415, 310, 311, 312, 13, 82, 81, 80, 191],
    eyeA: [33, 7, 163, 144, 145, 153, 154, 155, 133, 173, 157, 158, 159, 160, 161, 246],
    eyeB: [263, 249, 390, 373, 374, 380, 381, 382, 362, 398, 384, 385, 386, 387, 388, 466],
    lidA: [33, 246, 161, 160, 159, 158, 157, 173, 133], lidB: [263, 466, 388, 387, 386, 385, 384, 398, 362],
    lowA: [33, 7, 163, 144, 145, 153, 154, 155, 133], lowB: [263, 249, 390, 373, 374, 380, 381, 382, 362],
    browTopA: [70, 63, 105, 66, 107], browBotA: [46, 53, 52, 65, 55],
    browTopB: [300, 293, 334, 296, 336], browBotB: [276, 283, 282, 295, 285],
  };

  // ===== Параметры =====
  // Форма: -1..1 (0 — без изменений); цвет и авто: 0..1
  const SHAPE = [['faceSlim', 'Сузить лицо'], ['cheek', 'Скулы'], ['jaw', 'Челюсть'], ['chinLen', 'Подбородок'], ['chinSharp', 'Острый подбородок'], ['forehead', 'Лоб'], ['faceLen', 'Длина лица'], ['vline', 'V-линия'], ['small', 'Маленькое лицо']];
  const EYES = [['eyeSize', 'Размер'], ['eyeDist', 'Расстояние'], ['eyeTilt', 'Наклон'], ['eyeHeight', 'Высота'], ['eyeBright', 'Осветлить', 1], ['darkCircles', 'Мешки и круги', 1], ['sparkle', 'Блеск', 1]];
  const NOSE = [['noseW', 'Ширина'], ['noseWings', 'Крылья'], ['noseTip', 'Кончик'], ['noseBridge', 'Переносица'], ['noseLen', 'Длина'], ['noseLift', 'Подъём']];
  const LIPS = [['lipSize', 'Размер'], ['lipW', 'Ширина'], ['lipH', 'Высота'], ['smile', 'Улыбка'], ['lipUpper', 'Верхняя губа'], ['lipLower', 'Нижняя губа']];
  const BROWS = [['browThick', 'Толщина'], ['browTilt', 'Наклон'], ['browHeight', 'Высота'], ['browDist', 'Расстояние']];
  const FACE = [['shape', 'Форма', SHAPE], ['eyes', 'Глаза', EYES], ['nose', 'Нос', NOSE], ['lips', 'Губы', LIPS], ['brows', 'Брови', BROWS]];
  const TOUCH = [['smooth', 'Гладкая кожа'], ['even', 'Ровный тон'], ['unshine', 'Без блеска'], ['skinLight', 'Светлее кожа'], ['eyeBright', 'Глаза ярче'], ['teeth', 'Белые зубы'], ['darkCircles', 'Без кругов']];
  // «Авто»: одно нажатие — набор авто-ретуши
  const AUTO = { smooth: 0.6, even: 0.45, unshine: 0.5, eyeBright: 0.4, teeth: 0.55, darkCircles: 0.45, skinLight: 0.15 };
  const BODY = [['waist', 'Талия'], ['legLen', 'Длина ног'], ['legSlim', 'Стройные ноги'], ['shoulders', 'Плечи'], ['arms', 'Тонкие руки'], ['chest', 'Грудь'], ['head', 'Голова'], ['height', 'Рост']];
  const AMT = new Set([...EYES.filter((x) => x[2]).map((x) => x[0]), ...TOUCH.map((x) => x[0])]);
  const WARP = new Set([...SHAPE, ...EYES, ...NOSE, ...LIPS, ...BROWS].filter((x) => !x[2]).map((x) => x[0]));

  // Макияж: [ключ, название, [[название оттенка, цвет]...], сила по умолчанию]
  const MAKEUP = [
    ['lipstick', 'Помада', [['Классика', '#c8102e'], ['Вишня', '#8b0a2a'], ['Ягода', '#9c2753'], ['Слива', '#6e2348'], ['Винный', '#5a1428'], ['Малина', '#d6336c'], ['Фуксия', '#e0218a'], ['Розовый', '#f06292'], ['Пыльная роза', '#c27c88'], ['Нюд', '#c98f7c'], ['Карамель', '#b5694f'], ['Персик', '#f4978e'], ['Коралл', '#ff6f61'], ['Терракота', '#b5523b'], ['Кирпич', '#9b3b2d'], ['Мокко', '#8a5a44'], ['Тёплый нюд', '#d4a08a'], ['Розовый нюд', '#e3a3a6'], ['Красный мак', '#e0302f'], ['Оранжевый', '#ff7a3d'], ['Лаванда', '#b48ab9'], ['Сангрия', '#a4243b'], ['Шоколад', '#5d3a2f'], ['Холодный розовый', '#e88aa7']], 0.6],
    ['blush', 'Румяна', [['Персик', '#f7a28b'], ['Роза', '#f08ca0'], ['Коралл', '#ff7f6e'], ['Абрикос', '#f9a66c'], ['Ягода', '#c94f7c'], ['Нюд', '#d9927f'], ['Холодный розовый', '#f2a1c2'], ['Терракота', '#c7694e'], ['Сирень', '#c79bd0'], ['Красный', '#e0525a']], 0.45],
    ['shadow', 'Тени', [['Бронза', '#a0622d'], ['Шампань', '#e8c9a0'], ['Шоколад', '#5d3a2f'], ['Розовое золото', '#d49a89'], ['Персик', '#f0a07a'], ['Слива', '#6e3a5e'], ['Сливовый дым', '#5a4a6a'], ['Хаки', '#7d7a4b'], ['Графит', '#3b3b45'], ['Морская', '#2f6f8f'], ['Изумруд', '#2e7d5b'], ['Бордо', '#7a2335']], 0.5],
    ['liner', 'Подводка', [['Чёрная', '#141414'], ['Коричневая', '#4a2c20'], ['Графит', '#3a3a44'], ['Синяя', '#1f3f8f'], ['Изумруд', '#16604a'], ['Слива', '#4f1f45']], 0.75],
    ['lashes', 'Ресницы', [['Чёрные', '#121212'], ['Коричневые', '#3d2418'], ['Графит', '#2e2e36'], ['Синие', '#1c2f6e']], 0.6],
    ['brow', 'Брови', [['Тёмно-коричневый', '#3b2a20'], ['Коричневый', '#5a3e2b'], ['Тауп', '#6b5a4e'], ['Пепельный', '#5c5650'], ['Рыжий', '#8a4b2a'], ['Чёрный', '#1d1a18']], 0.45],
    ['contour', 'Контур', [['Холодный', '#7a5a4c'], ['Тёплый', '#8a5a40'], ['Мягкий', '#a07a64'], ['Глубокий', '#5e3e30']], 0.45],
    ['highlight', 'Хайлайтер', [['Жемчуг', '#fff4e8'], ['Шампань', '#ffe4bf'], ['Розовое золото', '#ffd2c2'], ['Лунный', '#eef4ff']], 0.45],
    ['tone', 'Тон кожи', [['Фарфор', '#f4ddcf'], ['Светлый', '#eccab3'], ['Натуральный', '#ddb294'], ['Тёплый беж', '#d6a47e'], ['Персиковый', '#e8b69c'], ['Оливковый', '#c49a6c'], ['Загар', '#b9825a'], ['Бронзовый', '#9a6440']], 0.35],
  ];
  const MK = Object.fromEntries(MAKEUP.map((m) => [m[0], m]));

  // Образы: авто-ретушь + макияж + немного формы
  const mk = (c, k, o) => Object.assign({ c, k }, o);
  const LOOKS = [
    ['natural', 'Естественный', { smooth: 0.4, even: 0.35, unshine: 0.3, eyeBright: 0.2, teeth: 0.3, mk: { lipstick: mk('#c98f7c', 0.3), blush: mk('#f7a28b', 0.25) } }],
    ['fresh', 'Свежий', { smooth: 0.5, even: 0.4, skinLight: 0.2, eyeBright: 0.35, darkCircles: 0.5, mk: { lipstick: mk('#f4978e', 0.4, { finish: 'gloss' }), blush: mk('#ff7f6e', 0.35), highlight: mk('#fff4e8', 0.3) } }],
    ['peach', 'Персик', { smooth: 0.5, even: 0.4, mk: { lipstick: mk('#f4978e', 0.55), blush: mk('#f9a66c', 0.45), shadow: mk('#f0a07a', 0.35), highlight: mk('#ffe4bf', 0.3) } }],
    ['kbeauty', 'K-beauty', { smooth: 0.7, even: 0.6, skinLight: 0.35, unshine: 0.4, eyeSize: 0.2, faceSlim: 0.25, vline: 0.2, sparkle: 0.4, mk: { lipstick: mk('#e88aa7', 0.5, { finish: 'gloss' }), blush: mk('#f2a1c2', 0.35), tone: mk('#f4ddcf', 0.3) } }],
    ['glam', 'Гламур', { smooth: 0.6, even: 0.5, unshine: 0.5, sparkle: 0.4, mk: { lipstick: mk('#c8102e', 0.75), liner: mk('#141414', 0.8), lashes: mk('#121212', 0.7), contour: mk('#7a5a4c', 0.45), highlight: mk('#ffe4bf', 0.45), shadow: mk('#a0622d', 0.4), brow: mk('#3b2a20', 0.4) } }],
    ['evening', 'Вечерний', { smooth: 0.55, even: 0.5, unshine: 0.5, mk: { lipstick: mk('#8b0a2a', 0.7), shadow: mk('#3b3b45', 0.55), liner: mk('#141414', 0.85), lashes: mk('#121212', 0.8), contour: mk('#5e3e30', 0.4) } }],
    ['berry', 'Ягодный', { smooth: 0.5, even: 0.45, mk: { lipstick: mk('#9c2753', 0.65), blush: mk('#c94f7c', 0.35), shadow: mk('#6e3a5e', 0.4), lashes: mk('#121212', 0.5) } }],
    ['nude', 'Нюд', { smooth: 0.5, even: 0.5, unshine: 0.4, mk: { lipstick: mk('#d4a08a', 0.55, { finish: 'matte' }), shadow: mk('#e8c9a0', 0.35), contour: mk('#a07a64', 0.35), brow: mk('#6b5a4e', 0.35) } }],
    ['rosy', 'Розовый', { smooth: 0.5, even: 0.4, skinLight: 0.2, mk: { lipstick: mk('#f06292', 0.55, { finish: 'gloss' }), blush: mk('#f08ca0', 0.45), shadow: mk('#d49a89', 0.35) } }],
    ['coral', 'Коралл', { smooth: 0.45, even: 0.4, mk: { lipstick: mk('#ff6f61', 0.6), blush: mk('#ff7f6e', 0.4), highlight: mk('#ffe4bf', 0.3) } }],
    ['glow', 'Сияние', { smooth: 0.55, even: 0.5, skinLight: 0.2, sparkle: 0.5, eyeBright: 0.4, mk: { highlight: mk('#fff4e8', 0.65), lipstick: mk('#e3a3a6', 0.4, { finish: 'gloss' }), blush: mk('#f7a28b', 0.3) } }],
    ['snow', 'Снежная', { smooth: 0.7, even: 0.6, skinLight: 0.45, unshine: 0.4, sparkle: 0.5, mk: { tone: mk('#f4ddcf', 0.4), lipstick: mk('#b48ab9', 0.45), shadow: mk('#eef4ff', 0.3), highlight: mk('#eef4ff', 0.5), lashes: mk('#2e2e36', 0.5) } }],
    ['bronze', 'Бронза', { smooth: 0.5, even: 0.45, unshine: 0.4, mk: { tone: mk('#b9825a', 0.35), contour: mk('#8a5a40', 0.55), shadow: mk('#a0622d', 0.5), lipstick: mk('#b5694f', 0.55), highlight: mk('#ffe4bf', 0.4) } }],
    ['retro', 'Ретро', { smooth: 0.6, even: 0.55, unshine: 0.5, mk: { lipstick: mk('#e0302f', 0.8, { finish: 'matte' }), liner: mk('#141414', 0.9), lashes: mk('#121212', 0.6), brow: mk('#3b2a20', 0.5), tone: mk('#eccab3', 0.25) } }],
    ['doll', 'Кукла', { smooth: 0.75, even: 0.6, skinLight: 0.3, eyeSize: 0.35, sparkle: 0.6, small: 0.2, mk: { lipstick: mk('#f06292', 0.5, { finish: 'gloss' }), blush: mk('#f2a1c2', 0.5), lashes: mk('#121212', 0.75) } }],
    ['soft', 'Мягкий фокус', { smooth: 0.85, even: 0.65, unshine: 0.6, darkCircles: 0.6, eyeBright: 0.25, mk: { blush: mk('#f7a28b', 0.25), lipstick: mk('#e3a3a6', 0.3) } }],
    ['sculpt', 'Скульптор', { smooth: 0.45, even: 0.4, faceSlim: 0.3, cheek: 0.25, jaw: 0.3, noseW: -0.25, mk: { contour: mk('#7a5a4c', 0.6), highlight: mk('#fff4e8', 0.5), lipstick: mk('#c27c88', 0.45) } }],
  ];
  const LOOK = Object.fromEntries(LOOKS.map((l) => [l[0], l]));

  // ===== Итоговые параметры лица =====
  const clampP = (k, v) => (WARP.has(k) ? U.clamp(v, -1, 1) : U.clamp(v, 0, 1));
  function eff(p) {
    p = p || {}; const e = { mk: {} };
    const add = (k, v) => { if (typeof v === 'number' && v) e[k] = (e[k] || 0) + v; };
    if (p.auto) for (const k in AUTO) add(k, AUTO[k] * p.auto);
    const L = p.look && LOOK[p.look.id];
    if (L) {
      const lk = p.look.k == null ? 0.8 : p.look.k;
      for (const k in L[2]) if (k !== 'mk') add(k, L[2][k] * lk);
      for (const it in L[2].mk || {}) { const m = L[2].mk[it]; e.mk[it] = Object.assign({}, m, { k: m.k * lk }); }
    }
    for (const k in p) if (k !== 'auto' && k !== 'look' && k !== 'mk') add(k, p[k]);
    for (const it in p.mk || {}) { const m = p.mk[it]; if (m) e.mk[it] = Object.assign({}, e.mk[it], m); }
    for (const k in e) if (k !== 'mk') e[k] = clampP(k, e[k]);
    for (const it in e.mk) { const m = e.mk[it]; if (!(m.k > 0)) delete e.mk[it]; else m.k = Math.min(1, m.k); }
    return e;
  }
  const hex = (r, g, b) => '#' + [r, g, b].map((v) => Math.round(U.clamp(v, 0, 255)).toString(16).padStart(2, '0')).join('');
  // Операция ретуши → {per: [параметры по лицам], bodies, strokes}. Понимает и старый формат (bp — общий для всех лиц).
  function norm(op, nFaces) {
    let per = op.per;
    if (!per) {
      let p = op.p;
      if (!p && op.bp) {
        const b = op.bp; p = {};
        if (b.smooth) p.smooth = b.smooth; if (b.whiten) p.skinLight = b.whiten; if (b.slim) p.faceSlim = b.slim; if (b.bigEyes) p.eyeSize = b.bigEyes;
        if (b.eyes) p.eyeBright = b.eyes; if (b.teeth) p.teeth = b.teeth;
        if (b.lips) p.mk = { lipstick: { c: op.lipColor ? hex(...op.lipColor) : '#c8102e', k: b.lips } };
      }
      per = Array.from({ length: nFaces }, () => p || {});
    }
    return { per, bodies: op.bodies || [], strokes: op.strokes || [] };
  }

  // ===== Геометрия лица (в px участка) =====
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1]], addv = (a, b) => [a[0] + b[0], a[1] + b[1]], mul = (a, k) => [a[0] * k, a[1] * k];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1], len = (a) => Math.hypot(a[0], a[1]), lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  const cen = (P, idx) => { let x = 0, y = 0; for (const i of idx) { x += P[i][0]; y += P[i][1]; } return [x / idx.length, y / idx.length]; };
  function faceGeo(P) {
    const eA = P[468] ? P[468] : cen(P, I.eyeA), eB = P[473] ? P[473] : cen(P, I.eyeB);
    let u = sub(eB, eA); const ul = len(u) || 1; u = mul(u, 1 / ul);
    let v = [-u[1], u[0]]; if (dot(v, sub(P[152], P[10])) < 0) v = mul(v, -1);
    const fw = len(sub(P[234], P[454])), fh = len(sub(P[10], P[152])), c = lerp(P[10], P[152], 0.5);
    const side = (pt) => Math.sign(dot(sub(pt, c), u)) || 1;
    return {
      P, u, v, fw, fh, c, side, eA, eB, ewA: len(sub(P[33], P[133])), ewB: len(sub(P[263], P[362])),
      mouth: lerp(P[13], P[14], 0.5), mw: len(sub(P[61], P[291])), bwA: len(sub(P[70], P[107])), bwB: len(sub(P[300], P[336])),
      bcA: cen(P, I.browTopA.concat(I.browBotA)), bcB: cen(P, I.browTopB.concat(I.browBotB)),
    };
  }

  // ===== Поле деформации =====
  // Примитив: центр c, оси u/v, радиусы ru/rv (эллипс, плавный спад (1-d²)²) и действие:
  // push (сдвиг на D), scale (a>0 — увеличить), scaleU/scaleV (вдоль оси), rot (угол th), band — растяжение полосы y0..y1 вниз.
  function facePrims(F, e) {
    const out = [], P = F.P, { u, v, fw, fh } = F;
    const push = (c, D, ru, rv) => { if (len(D) > 0.05) out.push({ t: 'push', c, u, v, ru, rv: rv || ru, D }); };
    const inward = (pt) => mul(u, -F.side(pt));
    const s = (k) => e[k] || 0;
    // форма
    if (s('faceSlim')) for (const i of [234, 93, 132, 58, 172, 454, 323, 361, 288, 397]) push(P[i], mul(inward(P[i]), s('faceSlim') * 0.045 * fw), 0.22 * fw);
    if (s('cheek')) for (const i of [116, 345, 123, 352]) push(P[i], mul(inward(P[i]), s('cheek') * 0.03 * fw), 0.15 * fw);
    if (s('jaw')) for (const i of [172, 136, 150, 397, 365, 379]) push(P[i], mul(inward(P[i]), s('jaw') * 0.04 * fw), 0.16 * fw);
    if (s('chinLen')) { push(P[152], mul(v, s('chinLen') * 0.06 * fh), 0.24 * fw, 0.2 * fw); for (const i of [148, 377]) push(P[i], mul(v, s('chinLen') * 0.035 * fh), 0.14 * fw); }
    if (s('chinSharp')) { for (const i of [149, 150, 378, 379]) push(P[i], mul(inward(P[i]), s('chinSharp') * 0.03 * fw), 0.12 * fw); push(P[152], mul(v, s('chinSharp') * 0.015 * fh), 0.12 * fw); }
    if (s('forehead')) { push(P[10], mul(v, -s('forehead') * 0.05 * fh), 0.4 * fw, 0.22 * fw); for (const i of [109, 338]) push(P[i], mul(v, -s('forehead') * 0.03 * fh), 0.18 * fw); }
    if (s('faceLen')) { push(P[152], mul(v, s('faceLen') * 0.045 * fh), 0.36 * fw, 0.26 * fw); push(P[10], mul(v, -s('faceLen') * 0.025 * fh), 0.36 * fw, 0.22 * fw); }
    if (s('vline')) { for (const i of [172, 136, 150, 149, 397, 365, 379, 378]) push(P[i], mul(inward(P[i]), s('vline') * 0.035 * fw), 0.14 * fw); push(P[152], mul(v, s('vline') * 0.02 * fh), 0.16 * fw); }
    if (s('small')) out.push({ t: 'scale', c: F.c, u, v, ru: 0.78 * fh, rv: 0.78 * fh, a: -s('small') * 0.12 });
    // глаза
    for (const [ec, ew] of [[F.eA, F.ewA], [F.eB, F.ewB]]) {
      const sd = F.side(ec);
      if (s('eyeSize')) out.push({ t: 'scale', c: ec, u, v, ru: 1.05 * ew, rv: 0.8 * ew, a: s('eyeSize') * 0.28 });
      if (s('eyeDist')) push(ec, mul(u, sd * s('eyeDist') * 0.03 * fw), 0.95 * ew, 0.75 * ew);
      if (s('eyeTilt')) out.push({ t: 'rot', c: ec, u, v, ru: 1.05 * ew, rv: 0.8 * ew, th: -sd * s('eyeTilt') * 0.14 });
      if (s('eyeHeight')) push(ec, mul(v, -s('eyeHeight') * 0.03 * fh), 0.95 * ew, 0.85 * ew);
    }
    // нос
    if (s('noseW')) for (const i of [64, 294, 98, 327, 48, 278]) push(P[i], mul(u, F.side(P[i]) * s('noseW') * 0.018 * fw), 0.09 * fw);
    if (s('noseWings')) for (const i of [64, 294, 219, 439]) push(P[i], mul(u, F.side(P[i]) * s('noseWings') * 0.014 * fw), 0.06 * fw);
    if (s('noseTip')) out.push({ t: 'scale', c: P[4], u, v, ru: 0.105 * fw, rv: 0.09 * fw, a: s('noseTip') * 0.5 });
    if (s('noseBridge')) for (const i of [196, 419, 122, 351]) push(P[i], mul(u, F.side(P[i]) * s('noseBridge') * 0.03 * fw), 0.065 * fw);
    if (s('noseLen')) { push(P[1], mul(v, s('noseLen') * 0.025 * fh), 0.12 * fw, 0.09 * fw); push(P[2], mul(v, s('noseLen') * 0.02 * fh), 0.12 * fw, 0.07 * fw); }
    if (s('noseLift')) { push(P[1], mul(v, -s('noseLift') * 0.016 * fh), 0.07 * fw); push(P[2], mul(v, -s('noseLift') * 0.01 * fh), 0.06 * fw); }
    // губы
    const mw = F.mw || 0.4 * fw;
    if (s('lipSize')) out.push({ t: 'scale', c: F.mouth, u, v, ru: 0.72 * mw, rv: 0.48 * mw, a: s('lipSize') * 0.22 });
    if (s('lipW')) for (const i of [61, 291]) push(P[i], mul(u, F.side(P[i]) * s('lipW') * 0.03 * fw), 0.1 * fw);
    if (s('lipH')) { push(P[0], mul(v, -s('lipH') * 0.012 * fh), 0.35 * mw, 0.16 * mw); push(P[17], mul(v, s('lipH') * 0.012 * fh), 0.35 * mw, 0.16 * mw); }
    if (s('smile')) for (const i of [61, 291]) push(P[i], addv(mul(v, -s('smile') * 0.018 * fh), mul(u, F.side(P[i]) * s('smile') * 0.006 * fw)), 0.08 * fw);
    if (s('lipUpper')) push(P[0], mul(v, -s('lipUpper') * 0.012 * fh), 0.42 * mw, 0.13 * mw);
    if (s('lipLower')) push(P[17], mul(v, s('lipLower') * 0.012 * fh), 0.42 * mw, 0.13 * mw);
    // брови
    for (const [bc, bw] of [[F.bcA, F.bwA], [F.bcB, F.bwB]]) {
      const sd = F.side(bc);
      if (s('browThick')) out.push({ t: 'scaleV', c: bc, u, v, ru: 0.8 * bw, rv: 0.42 * bw, a: s('browThick') * 0.35 });
      if (s('browTilt')) out.push({ t: 'rot', c: bc, u, v, ru: 0.8 * bw, rv: 0.5 * bw, th: -sd * s('browTilt') * 0.12 });
      if (s('browHeight')) push(bc, mul(v, -s('browHeight') * 0.03 * fh), 0.8 * bw, 0.5 * bw);
      if (s('browDist')) push(bc, mul(u, sd * s('browDist') * 0.028 * fw), 0.8 * bw, 0.5 * bw);
    }
    return out;
  }
  // Фигура: 0 нос, 11/12 плечи, 13/14 локти, 15/16 запястья, 23/24 бёдра, 25/26 колени, 27/28 лодыжки
  const POSE_NEED = { waist: [11, 12, 23, 24], legLen: [23, 24, 27, 28], legSlim: [23, 24, 25, 26, 27, 28], shoulders: [11, 12], arms: [11, 12, 13, 14, 15, 16], chest: [11, 12, 23, 24], head: [0, 11, 12], height: [11, 12, 27, 28] };
  const poseOk = (Q, k) => POSE_NEED[k].every((i) => Q[i] && Q[i][2] > 0.5);
  function bodyPrims(Q, b, yb) {
    const out = [], s = (k) => (poseOk(Q, k) ? b[k] || 0 : 0);
    const sw = len(sub(Q[11], Q[12])) || 1, mS = lerp(Q[11], Q[12], 0.5), mH = lerp(Q[23], Q[24], 0.5);
    let ax = sub(mH, mS); ax = mul(ax, 1 / (len(ax) || 1)); const px = [ax[1], -ax[0]]; // ось тела и поперёк
    const sideOf = (pt, c) => Math.sign(dot(sub(pt, c), px)) || 1;
    if (s('waist')) {
      const c = lerp(mS, mH, 0.72), half = len(sub(Q[23], Q[24])) * 0.68;
      for (const sd of [-1, 1]) out.push({ t: 'push', c: addv(c, mul(px, sd * half)), u: px, v: ax, ru: 0.32 * sw, rv: 0.55 * sw, D: mul(px, -sd * s('waist') * 0.06 * sw) });
    }
    if (s('shoulders')) for (const i of [11, 12]) out.push({ t: 'push', c: Q[i], u: px, v: ax, ru: 0.32 * sw, rv: 0.3 * sw, D: mul(px, sideOf(Q[i], mS) * s('shoulders') * 0.06 * sw) });
    if (s('chest')) out.push({ t: 'scale', c: lerp(mS, mH, 0.28), u: px, v: ax, ru: 0.5 * sw, rv: 0.32 * sw, a: s('chest') * 0.12 });
    if (s('head')) { const hc = addv(Q[0], mul(ax, -0.12 * sw)); out.push({ t: 'scale', c: hc, u: px, v: ax, ru: 0.78 * sw, rv: 0.85 * sw, a: s('head') * 0.15 }); }
    const limb = (a, bq, r, k) => { const d = sub(bq, a), L = len(d) || 1, dv = mul(d, 1 / L), du = [dv[1], -dv[0]]; for (const t of [0.3, 0.65]) out.push({ t: 'scaleU', c: lerp(a, bq, t), u: du, v: dv, ru: r, rv: 0.42 * L, a: k }); };
    if (s('arms')) for (const [a, bq, c] of [[11, 13, 15], [12, 14, 16]].map((x) => x.map((i) => Q[i]))) { limb(a, bq, 0.24 * sw, -s('arms') * 0.16); limb(bq, c, 0.2 * sw, -s('arms') * 0.14); }
    if (s('legSlim')) for (const [a, bq, c] of [[23, 25, 27], [24, 26, 28]].map((x) => x.map((i) => Q[i]))) { limb(a, bq, 0.4 * sw, -s('legSlim') * 0.12); limb(bq, c, 0.3 * sw, -s('legSlim') * 0.12); }
    const yH = (Q[23][1] + Q[24][1]) / 2, yA = (Q[27][1] + Q[28][1]) / 2, yS = (Q[11][1] + Q[12][1]) / 2;
    if (s('legLen') && yA > yH) out.push({ t: 'band', y0: yH, y1: yA, yb, s: s('legLen') * 0.12 });
    if (s('height') && yA > yS) out.push({ t: 'band', y0: yS, y1: yA, yb, s: s('height') * 0.07 });
    return out;
  }
  // Наибольшее смещение примитива (для запаса участка)
  function primDisp(q) {
    if (q.t === 'push') return len(q.D);
    if (q.t === 'band') return Math.abs(q.s) * (q.y1 - q.y0) * 1.05;
    if (q.t === 'rot') return Math.abs(q.th) * Math.max(q.ru, q.rv);
    return Math.abs(q.a) * Math.max(q.ru, q.rv) * 0.6;
  }
  // Обратное отображение: точка результата → откуда брать пиксель
  function mapBack(prims, x, y) {
    for (let i = prims.length - 1; i >= 0; i--) {
      const q = prims[i];
      if (q.t === 'band') {
        // растяжение полосы y0..y1; ниже — сжатие до нижнего края фото (если хватает места), иначе сдвиг
        if (y > q.y0) {
          const L = q.y1 - q.y0, sh = q.s * L, t = Math.min(1, (y - q.y0) / L); let k = t * t * (3 - 2 * t);
          if (y > q.y1 && q.yb - q.y1 > 2.5 * Math.abs(sh)) k = Math.max(0, 1 - (y - q.y1) / (q.yb - q.y1));
          y -= sh * k;
        }
        continue;
      }
      if (x < q.bx0 || x > q.bx1 || y < q.by0 || y > q.by1) continue;
      const dx = x - q.c[0], dy = y - q.c[1], du = dx * q.u[0] + dy * q.u[1], dv = dx * q.v[0] + dy * q.v[1];
      const d2 = (du * du) / (q.ru * q.ru) + (dv * dv) / (q.rv * q.rv); if (d2 >= 1) continue;
      const f = (1 - d2) * (1 - d2);
      if (q.t === 'push') { x -= q.D[0] * f; y -= q.D[1] * f; }
      else if (q.t === 'scale') { const m = 1 - q.a * f; x = q.c[0] + dx * m; y = q.c[1] + dy * m; }
      else if (q.t === 'scaleU' || q.t === 'scaleV') {
        const m = 1 - q.a * f, nu = q.t === 'scaleU' ? du * m : du, nv = q.t === 'scaleV' ? dv * m : dv;
        x = q.c[0] + nu * q.u[0] + nv * q.v[0]; y = q.c[1] + nu * q.u[1] + nv * q.v[1];
      } else if (q.t === 'rot') { const a = -q.th * f, cs = Math.cos(a), sn = Math.sin(a); x = q.c[0] + dx * cs - dy * sn; y = q.c[1] + dx * sn + dy * cs; }
    }
    return [x, y];
  }
  function warp(c, prims) {
    const W = c.width, H = c.height;
    let x0 = W, y0 = H, x1 = 0, y1 = 0, md = 0;
    for (const q of prims) {
      md = Math.max(md, primDisp(q));
      if (q.t === 'band') { x0 = 0; x1 = W; y0 = Math.min(y0, Math.floor(q.y0)); y1 = H; continue; }
      const r = Math.max(q.ru, q.rv); q.bx0 = q.c[0] - r; q.bx1 = q.c[0] + r; q.by0 = q.c[1] - r; q.by1 = q.c[1] + r;
      x0 = Math.min(x0, Math.floor(q.bx0)); y0 = Math.min(y0, Math.floor(q.by0)); x1 = Math.max(x1, Math.ceil(q.bx1)); y1 = Math.max(y1, Math.ceil(q.by1));
    }
    x0 = Math.max(0, x0); y0 = Math.max(0, y0); x1 = Math.min(W, x1); y1 = Math.min(H, y1); if (x1 - x0 < 2 || y1 - y0 < 2) return c;
    // источник — с запасом на смещение
    const sx0 = Math.max(0, Math.floor(x0 - md - 2)), sy0 = Math.max(0, Math.floor(y0 - md - 2)), sx1 = Math.min(W, Math.ceil(x1 + md + 2)), sy1 = Math.min(H, Math.ceil(y1 + md + 2));
    const ctx = U.ctx(c), sw = sx1 - sx0, sh = sy1 - sy0, S = ctx.getImageData(sx0, sy0, sw, sh).data;
    const bw = x1 - x0, bh = y1 - y0, out = ctx.createImageData(bw, bh), D = out.data;
    for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) {
      const [qx, qy] = mapBack(prims, x0 + x + 0.5, y0 + y + 0.5);
      const fx = U.clamp(qx - 0.5 - sx0, 0, sw - 1.001), fy = U.clamp(qy - 0.5 - sy0, 0, sh - 1.001), ix = fx | 0, iy = fy | 0, ax = fx - ix, ay = fy - iy;
      const i00 = (iy * sw + ix) * 4, i10 = i00 + 4, i01 = i00 + sw * 4, i11 = i01 + 4, o = (y * bw + x) * 4;
      // смешиваем с учётом прозрачности (прозрачный фон не даёт тёмной каймы)
      const w00 = (1 - ax) * (1 - ay) * S[i00 + 3], w10 = ax * (1 - ay) * S[i10 + 3], w01 = (1 - ax) * ay * S[i01 + 3], w11 = ax * ay * S[i11 + 3], wa = w00 + w10 + w01 + w11;
      D[o + 3] = wa;
      if (wa > 0) for (let k = 0; k < 3; k++) D[o + k] = (S[i00 + k] * w00 + S[i10 + k] * w10 + S[i01 + k] * w01 + S[i11 + k] * w11) / wa;
    }
    ctx.putImageData(out, x0, y0);
    return c;
  }

  // ===== Цвет =====
  // Уменьшенная сетка: клетка f×f px, привязана к началу кадра (gx, gy — сдвиг участка в кадре)
  function gridOf(B, gx, gy, f) {
    const X0 = Math.floor((gx + B.x) / f) * f - gx, Y0 = Math.floor((gy + B.y) / f) * f - gy;
    return { X0, Y0, f, nx: Math.ceil((B.x + B.w - X0) / f), ny: Math.ceil((B.y + B.h - Y0) / f) };
  }
  // Работа с участком R (ImageData) и сеткой g внутри него
  function down(R, g) {
    const { nx, ny, f, X0, Y0 } = g, out = new Float32Array(nx * ny * 4), d = R.d;
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      let r = 0, gg = 0, b = 0, n = 0;
      const ya = Math.max(R.y, Y0 + j * f), yb = Math.min(R.y + R.h, Y0 + (j + 1) * f), xa = Math.max(R.x, X0 + i * f), xb = Math.min(R.x + R.w, X0 + (i + 1) * f);
      for (let y = ya; y < yb; y++) for (let x = xa; x < xb; x++) { const o = ((y - R.y) * R.w + (x - R.x)) * 4; r += d[o]; gg += d[o + 1]; b += d[o + 2]; n++; }
      const o = (j * nx + i) * 4; if (n) { out[o] = r / n; out[o + 1] = gg / n; out[o + 2] = b / n; out[o + 3] = 1; }
    }
    // пустые клетки (за краем участка) — соседние значения
    return out;
  }
  // Билинейная выборка с сетки в точке участка (px)
  function sampler(g) {
    const { nx, ny, f, X0, Y0 } = g;
    return (a, st, x, y, k) => {
      const sx = U.clamp((x + 0.5 - X0) / f - 0.5, 0, nx - 1.001), sy = U.clamp((y + 0.5 - Y0) / f - 0.5, 0, ny - 1.001), ix = sx | 0, iy = sy | 0, fx = sx - ix, fy = sy - iy;
      const o = (iy * nx + ix) * st + k, o2 = o + nx * st;
      return (a[o] * (1 - fx) + a[o + st] * fx) * (1 - fy) + (a[o2] * (1 - fx) + a[o2 + st] * fx) * fy;
    };
  }
  // Маска 0..1 на сетке: рисуем в координатах участка, размываем на сетке
  function gridMask(g, draw, feather) {
    const c = U.canvas(g.nx, g.ny), x = c.getContext('2d', { willReadFrequently: true });
    x.setTransform(1 / g.f, 0, 0, 1 / g.f, -g.X0 / g.f, -g.Y0 / g.f); x.fillStyle = '#fff'; x.strokeStyle = '#fff'; draw(x);
    const d = x.getImageData(0, 0, g.nx, g.ny).data; let m = new Float32Array(g.nx * g.ny), any = false;
    for (let i = 0; i < m.length; i++) { m[i] = d[i * 4 + 3] / 255; if (m[i]) any = true; }
    c.width = 0; if (!any) return null;
    const r = Math.round(feather / g.f); if (r >= 1) m = U.blur(m, g.nx, g.ny, r, 1, 1, 2);
    return m;
  }
  // Чёткая маска в полном разрешении на прямоугольнике B участка
  function fineMask(B, draw, feather) {
    const c = U.canvas(B.w, B.h), x = c.getContext('2d', { willReadFrequently: true });
    x.setTransform(1, 0, 0, 1, -B.x, -B.y); x.fillStyle = '#fff'; x.strokeStyle = '#fff'; draw(x);
    const d = x.getImageData(0, 0, B.w, B.h).data; let m = new Float32Array(B.w * B.h);
    for (let i = 0; i < m.length; i++) m[i] = d[i * 4 + 3] / 255;
    c.width = 0; const r = Math.round(feather); if (r >= 1) m = U.blur(m, B.w, B.h, r, 1, 1, 2);
    return m;
  }
  const poly = (x, pts) => { x.beginPath(); pts.forEach((p, i) => (i ? x.lineTo(p[0], p[1]) : x.moveTo(p[0], p[1]))); x.closePath(); };
  const ell = (x, c, u, ru, rv) => { x.beginPath(); x.ellipse(c[0], c[1], ru, rv, Math.atan2(u[1], u[0]), 0, Math.PI * 2); };
  const boxOf = (pts, pad, R) => {
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (const p of pts) { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); }
    x0 = Math.max(R.x, Math.floor(x0 - pad)); y0 = Math.max(R.y, Math.floor(y0 - pad)); x1 = Math.min(R.x + R.w, Math.ceil(x1 + pad)); y1 = Math.min(R.y + R.h, Math.ceil(y1 + pad));
    return x1 - x0 >= 2 && y1 - y0 >= 2 ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : null;
  };
  const lum = (r, g, b) => 0.299 * r + 0.587 * g + 0.114 * b;
  // Оттенок: цвет поверх с сохранением светотени (часть «цвет», часть «умножение»)
  // Тени для век: цвет оттенка при яркости, сдвинутой к яркости оттенка, — светлый оттенок высветляет веко,
  // тёмный затемняет, цветной даёт цвет; видно и на светлой, и на тёмной коже (просто тонировка по яркости кожи почти не видна)
  function lidPx(d, o, c, Lc, a) {
    if (a <= 0) return;
    const L = lum(d[o], d[o + 1], d[o + 2]), q = (L + (Lc - L) * 0.45) / Lc;
    for (let k = 0; k < 3; k++) d[o + k] += (Math.min(255, c[k] * q) - d[o + k]) * a;
  }
  function tintPx(d, o, c, a) {
    if (a <= 0) return;
    const L = lum(d[o], d[o + 1], d[o + 2]), Lc = Math.max(30, lum(c[0], c[1], c[2]));
    for (let k = 0; k < 3; k++) { const t = 0.62 * c[k] * (L / Lc) + 0.38 * (d[o + k] * c[k] / 255) * 1.18; d[o + k] += (t - d[o + k]) * a; }
  }
  // Применить fn(o, m, x, y) ко всем точкам маски на сетке (с выборкой) в пределах B
  function eachGrid(R, g, m, B, fn) {
    const smp = sampler(g);
    for (let y = B.y; y < B.y + B.h; y++) for (let x = B.x; x < B.x + B.w; x++) {
      const mv = smp(m, 1, x, y, 0); if (mv < 0.004) continue;
      fn(((y - R.y) * R.w + (x - R.x)) * 4, mv, x, y, smp);
    }
  }
  function eachFine(R, m, B, fn) {
    for (let y = 0; y < B.h; y++) for (let x = 0; x < B.w; x++) {
      const mv = m[y * B.w + x]; if (mv < 0.004) continue;
      fn(((y + B.y - R.y) * R.w + (x + B.x - R.x)) * 4, mv, x + B.x, y + B.y);
    }
  }
  // Частоты кожи на сетке: rgb низких частот двух радиусов
  function lows(R, g, rs, rl) {
    const sm = down(R, g), a = U.blur(sm, g.nx, g.ny, Math.max(1, Math.round(rs / g.f)), 4, 3, 2), b = U.blur(sm, g.nx, g.ny, Math.max(1, Math.round(rl / g.f)), 4, 3, 3);
    return { sm, a, b };
  }

  function colorFace(R, F, e, gx, gy, st) {
    const d = R.d, P = F.P, fw = F.fw, M = e.mk;
    const has = (k) => (e[k] || 0) > 0.004;
    const anySkin = ['smooth', 'even', 'unshine', 'skinLight', 'darkCircles'].some(has) || M.tone || M.blush || M.contour || M.highlight;
    const oval = I.oval.map((i) => P[i]);
    const SB = anySkin ? boxOf(oval, 0.05 * fw, R) : null;
    if (SB) {
      const B = SB, f = Math.max(1, Math.round(fw / 420)), g = gridOf(B, gx, gy, f);
      const skin = gridMask(g, (x) => {
        poly(x, oval); x.fill(); x.globalCompositeOperation = 'destination-out';
        x.lineWidth = 0.07 * fw; x.lineJoin = 'round'; poly(x, oval); x.stroke(); // не заходим на край лица (фон, волосы)
        for (const k of ['eyeA', 'eyeB', 'lipsOuter']) { poly(x, I[k].map((i) => P[i])); x.fill(); }
        for (const [t, b] of [['browTopA', 'browBotA'], ['browTopB', 'browBotB']]) { poly(x, I[t].concat(I[b].slice().reverse()).map((i) => P[i])); x.fill(); }
        x.lineWidth = 0.035 * fw; for (const k of ['eyeA', 'eyeB']) { poly(x, I[k].map((i) => P[i])); x.stroke(); }
      }, 0.025 * fw);
      if (skin) {
        const lw = lows(R, g, fw / 110, fw / 28), smp = sampler(g);
        const onSkin = (m) => { if (m) for (let i = 0; i < m.length; i++) m[i] *= Math.min(1, skin[i] * 1.6); return m; };
        // средний цвет кожи
        // средний цвет кожи — по всему лицу на исходнике (одинаков для всех тайлов)
        const [mr, mg, mb] = st, mn = 1, mL = lum(mr, mg, mb);
        const sm = e.smooth || 0, ev = e.even || 0, us = e.unshine || 0, sl = e.skinLight || 0;
        eachGrid(R, g, skin, B, (o, m, x, y) => {
          const ar = smp(lw.a, 4, x, y, 0), ag = smp(lw.a, 4, x, y, 1), ab = smp(lw.a, 4, x, y, 2), br = smp(lw.b, 4, x, y, 0), bg = smp(lw.b, 4, x, y, 1), bb = smp(lw.b, 4, x, y, 2);
          const La = lum(ar, ag, ab), Lb = lum(br, bg, bb);
          if (sm > 0) {
            // убираем средние частоты (пятна, неровности), мелкую текстуру кожи оставляем
            const guard = Math.exp(-((La - Lb) * (La - Lb)) / (2 * (16 + 14 * sm) * (16 + 14 * sm))), a = m * Math.min(1, sm * 1.15) * (0.35 + 0.65 * guard);
            d[o] -= (ar - br) * a; d[o + 1] -= (ag - bg) * a; d[o + 2] -= (ab - bb) * a;
            const ft = m * sm * 0.3; d[o] += (ar - d[o]) * ft; d[o + 1] += (ag - d[o + 1]) * ft; d[o + 2] += (ab - d[o + 2]) * ft;
          }
          if (ev > 0 && mn) { const k = m * ev * 0.5, dr = mr - br, dg = mg - bg, db = mb - bb, dl = lum(dr, dg, db) * 0.55; d[o] += (dr - dl) * k; d[o + 1] += (dg - dl) * k; d[o + 2] += (db - dl) * k; }
          if (us > 0) { const ex = Math.max(0, La - Math.max(mL, Lb) - 10) * us * m * 0.75, L = lum(d[o], d[o + 1], d[o + 2]); if (ex > 0 && L > 1) { const q = Math.max(0.6, (L - ex) / L); d[o] *= q; d[o + 1] *= q; d[o + 2] *= q; } }
          if (sl > 0) { const a = m * sl * 0.28; d[o] += (255 - d[o]) * a; d[o + 1] += (255 - d[o + 1]) * a * 0.96; d[o + 2] += (255 - d[o + 2]) * a * 0.92; }
        });
        if (M.tone) { const c = U.hex2rgb(M.tone.c), k = M.tone.k, sh = (lum(c[0], c[1], c[2]) - mL) * 0.3 * k; eachGrid(R, g, skin, B, (o, m) => { tintPx(d, o, c, m * k * 0.45); d[o] += sh * m; d[o + 1] += sh * m; d[o + 2] += sh * m; }); }
        // круги под глазами
        if (has('darkCircles') && mn) {
          const dm = onSkin(gridMask(g, (x) => { for (const [ec, ew] of [[F.eA, F.ewA], [F.eB, F.ewB]]) { ell(x, addv(ec, mul(F.v, 0.62 * ew)), F.u, 0.62 * ew, 0.3 * ew); x.fill(); } }, 0.1 * fw));
          if (dm) eachGrid(R, g, dm, B, (o, m, x, y) => {
            const L = lum(smp(lw.a, 4, x, y, 0), smp(lw.a, 4, x, y, 1), smp(lw.a, 4, x, y, 2)), up = Math.max(0, mL * 0.98 - L) * e.darkCircles * m * 0.9;
            d[o] += up + (mr - mL - (d[o] - L)) * 0.25 * e.darkCircles * m; d[o + 1] += up; d[o + 2] += up * 0.92;
          });
        }
        // румяна, контур, хайлайтер
        if (M.blush) {
          const c = U.hex2rgb(M.blush.c), bm = onSkin(gridMask(g, (x) => { for (const [a, b] of [[50, 234], [280, 454]]) { ell(x, lerp(P[a], P[b], 0.18), F.u, 0.15 * fw, 0.1 * fw); x.fill(); } }, 0.06 * fw));
          if (bm) eachGrid(R, g, bm, B, (o, m) => tintPx(d, o, c, m * M.blush.k * 0.5));
        }
        if (M.contour) {
          const c = U.hex2rgb(M.contour.c), cm = onSkin(gridMask(g, (x) => {
            for (const [a, b] of [[234, 61], [454, 291]]) { const p = addv(lerp(P[a], P[b], 0.32), mul(F.v, 0.055 * F.fh)); const dir = sub(P[b], P[a]); ell(x, p, mul(dir, 1 / (len(dir) || 1)), 0.17 * fw, 0.045 * fw); x.fill(); }
            for (const i of [172, 397]) { ell(x, P[i], F.u, 0.07 * fw, 0.14 * fw); x.fill(); }
            ell(x, addv(P[10], mul(F.v, 0.02 * F.fh)), F.u, 0.34 * fw, 0.06 * fw); x.fill();
          }, 0.05 * fw));
          if (cm) eachGrid(R, g, cm, B, (o, m) => { const a = m * M.contour.k * 0.42; for (let k = 0; k < 3; k++) d[o + k] *= 1 - a * (1 - (c[k] / 255) * 0.9); });
        }
        if (M.highlight) {
          const c = U.hex2rgb(M.highlight.c), hm = onSkin(gridMask(g, (x) => {
            for (const i of [116, 345]) { ell(x, addv(P[i], mul(F.v, -0.02 * F.fh)), F.u, 0.08 * fw, 0.035 * fw); x.fill(); }
            const nb = sub(P[4], P[6]); ell(x, lerp(P[6], P[4], 0.45), [nb[1], -nb[0]].map((q) => q / (len(nb) || 1)), 0.012 * fw, len(nb) * 0.45); x.fill();
            ell(x, addv(P[152], mul(F.v, -0.03 * F.fh)), F.u, 0.05 * fw, 0.025 * fw); x.fill();
            ell(x, addv(P[0], mul(F.v, -0.012 * F.fh)), F.u, 0.03 * fw, 0.012 * fw); x.fill();
          }, 0.03 * fw));
          if (hm) eachGrid(R, g, hm, B, (o, m) => { const a = m * M.highlight.k * 0.5; for (let k = 0; k < 3; k++) d[o + k] += (255 - d[o + k]) * (c[k] / 255) * a; });
        }
      }
    }
    // глаза: осветлить, блеск
    for (const [ek, ic, ir] of [['eyeA', 468, 469], ['eyeB', 473, 474]]) {
      const pts = I[ek].map((i) => P[i]), B = boxOf(pts, 0.02 * fw, R); if (!B) continue;
      if (has('eyeBright')) { const m = fineMask(B, (x) => { poly(x, pts); x.fill(); }, Math.max(1, 0.006 * fw)); eachFine(R, m, B, (o, mv) => { const a = mv * e.eyeBright; for (let k = 0; k < 3; k++) d[o + k] = U.clamp((d[o + k] - 128) * (1 + 0.22 * a) + 128 + 24 * a, 0, 255); }); }
      if (has('sparkle') && P[ic]) {
        const r = Math.max(1, len(sub(P[ir], P[ic]))), cc = P[ic];
        const m = fineMask(B, (x) => { x.save(); poly(x, pts); x.clip(); x.beginPath(); x.arc(cc[0], cc[1], r, 0, 7); x.fill(); x.restore(); }, Math.max(1, r * 0.08));
        const hl = addv(cc, addv(mul(F.u, -0.32 * r), mul(F.v, -0.36 * r)));
        eachFine(R, m, B, (o, mv, x, y) => {
          const a = mv * e.sparkle, L = lum(d[o], d[o + 1], d[o + 2]);
          for (let k = 0; k < 3; k++) d[o + k] = U.clamp(L + (d[o + k] - L) * (1 + 0.5 * a) + (d[o + k] - 110) * 0.35 * a, 0, 255);
          const q = Math.hypot(x + 0.5 - hl[0], y + 0.5 - hl[1]) / (0.24 * r); if (q < 1) { const s = (1 - q * q) * (1 - q * q) * a * 0.85; for (let k = 0; k < 3; k++) d[o + k] += (255 - d[o + k]) * s; }
        });
      }
    }
    // зубы
    if (has('teeth')) {
      const pts = I.lipsInner.map((i) => P[i]), B = boxOf(pts, 0.01 * fw, R);
      if (B) { const m = fineMask(B, (x) => { poly(x, pts); x.fill(); }, Math.max(1, 0.004 * fw)); eachFine(R, m, B, (o, mv) => whiten(d, o, mv * e.teeth)); }
    }
    // помада
    if (M.lipstick) {
      const out = I.lipsOuter.map((i) => P[i]), inn = I.lipsInner.map((i) => P[i]), B = boxOf(out, 0.02 * fw, R);
      if (B) {
        const m = fineMask(B, (x) => { poly(x, out); x.fill(); x.globalCompositeOperation = 'destination-out'; poly(x, inn); x.fill(); }, Math.max(1, 0.005 * fw));
        const c = U.hex2rgb(M.lipstick.c), k = M.lipstick.k, fin = M.lipstick.finish || 'satin';
        let sL = 0, n = 0; eachFine(R, m, B, (o, mv) => { if (mv > 0.5) { sL += lum(d[o], d[o + 1], d[o + 2]); n++; } }); const mL = n ? sL / n : 128;
        const gl = addv(lerp(P[14], P[17], 0.45), [0, 0]), glr = 0.22 * (F.mw || 0.4 * fw);
        eachFine(R, m, B, (o, mv, x, y) => {
          const L0 = lum(d[o], d[o + 1], d[o + 2]); tintPx(d, o, c, mv * k * 0.74);
          if (fin === 'gloss') {
            let s = U.smooth(mL + 5, mL + 55, L0) * 0.55; const q = Math.hypot((x + 0.5 - gl[0]) / glr, (y + 0.5 - gl[1]) / (glr * 0.35)); if (q < 1) s += (1 - q * q) * 0.35;
            s *= mv * k; for (let j = 0; j < 3; j++) d[o + j] += (255 - d[o + j]) * s;
          } else if (fin === 'matte') {
            const L = lum(d[o], d[o + 1], d[o + 2]), ex = Math.max(0, L - mL - 6) * 0.6 * mv * k; if (L > 1) { const q = (L - ex) / L; for (let j = 0; j < 3; j++) d[o + j] = (d[o + j] * q) * 0.92 + L * q * 0.08; }
          }
        });
      }
    }
    // брови: цвет и заполнение
    if (M.brow) {
      const c = U.hex2rgb(M.brow.c);
      for (const [t, b] of [['browTopA', 'browBotA'], ['browTopB', 'browBotB']]) {
        const pts = I[t].concat(I[b].slice().reverse()).map((i) => P[i]), B = boxOf(pts, 0.02 * fw, R); if (!B) continue;
        const m = fineMask(B, (x) => { poly(x, pts); x.fill(); }, Math.max(1, 0.008 * fw));
        eachFine(R, m, B, (o, mv) => { tintPx(d, o, c, mv * M.brow.k * 0.55); const a = mv * M.brow.k * 0.35; for (let k = 0; k < 3; k++) d[o + k] *= 1 - a * (1 - c[k] / 255); });
      }
    }
    // тени, подводка, ресницы
    for (const [lid, eye, bot, ec, ew] of [['lidA', 'eyeA', 'browBotA', F.eA, F.ewA], ['lidB', 'eyeB', 'browBotB', F.eB, F.ewB]]) {
      const L = I[lid].map((i) => P[i]), br = I[bot].map((i) => P[i]).reverse(), ey = I[eye].map((i) => P[i]);
      const B = boxOf(L.concat(br), 0.04 * fw, R); if (!B) continue;
      const sd = F.side(ec), outer = L[0];
      if (M.shadow) {
        const c = U.hex2rgb(M.shadow.c), Lc = Math.max(30, lum(c[0], c[1], c[2])), top = br.map((p) => lerp(p, ec, 0.38));
        const m = fineMask(B, (x) => { poly(x, L.concat(top.slice().reverse())); x.fill(); x.globalCompositeOperation = 'destination-out'; poly(x, ey); x.fill(); }, Math.max(1, 0.02 * fw));
        eachFine(R, m, B, (o, mv) => lidPx(d, o, c, Lc, mv * M.shadow.k));
      }
      if (M.liner) {
        const c = U.hex2rgb(M.liner.c), wing = addv(outer, addv(mul(F.u, sd * 0.055 * fw * (0.6 + 0.4 * M.liner.k)), mul(F.v, -0.022 * fw)));
        const m = fineMask(B, (x) => {
          x.lineCap = 'round'; x.lineJoin = 'round';
          const path = L.slice().reverse(); // от внутреннего угла к внешнему
          for (let i = 1; i < path.length; i++) { x.lineWidth = Math.max(1, fw * (0.0035 + 0.0065 * (i / (path.length - 1)))); x.beginPath(); x.moveTo(...path[i - 1]); x.lineTo(...path[i]); x.stroke(); }
          x.beginPath(); x.moveTo(...lerp(outer, path[path.length - 3], 0.5)); x.lineTo(...wing); x.lineTo(...addv(outer, mul(F.v, 0.004 * fw))); x.closePath(); x.fill();
        }, 0.6);
        eachFine(R, m, B, (o, mv) => { const a = mv * M.liner.k; for (let k = 0; k < 3; k++) d[o + k] += (c[k] - d[o + k]) * a; });
      }
      if (M.lashes) {
        const c = U.hex2rgb(M.lashes.c), k = M.lashes.k, path = L.slice().reverse();
        const m = fineMask(B, (x) => {
          x.lineCap = 'round'; const n = 16;
          for (let i = 2; i < n; i++) {
            const t = i / (n - 1), seg = t * (path.length - 1), j = Math.min(path.length - 2, seg | 0), p = lerp(path[j], path[j + 1], seg - j);
            const ln = fw * (0.014 + 0.016 * t) * (0.6 + 0.7 * k), dir = addv(mul(F.v, -1), mul(F.u, sd * (0.15 + 0.7 * t)));
            const dn = mul(dir, 1 / len(dir)), end = addv(p, mul(dn, ln)), ctl = addv(lerp(p, end, 0.5), mul(F.u, sd * ln * 0.25));
            x.lineWidth = Math.max(0.8, fw * 0.0028); x.beginPath(); x.moveTo(p[0], p[1]); x.quadraticCurveTo(ctl[0], ctl[1], end[0], end[1]); x.stroke();
          }
          x.lineWidth = Math.max(1, fw * 0.004); x.beginPath(); path.forEach((p, i) => (i ? x.lineTo(p[0], p[1]) : x.moveTo(p[0], p[1]))); x.stroke();
        }, 0.5);
        eachFine(R, m, B, (o, mv) => { const a = mv * Math.min(1, 0.55 + 0.45 * k); for (let q = 0; q < 3; q++) d[o + q] += (c[q] - d[o + q]) * a; });
      }
    }
  }
  function whiten(d, o, a) {
    if (a <= 0) return;
    const r = d[o], g = d[o + 1], b = d[o + 2], l = lum(r, g, b), red = r - g;
    const w = a * (1 - U.smooth(30, 70, red)) * U.smooth(55, 110, l), t = Math.min(255, l * 1.1 + 22);
    d[o] = r + (t - r) * w; d[o + 1] = g + (t - g) * w; d[o + 2] = b + (t * 1.02 - b) * w;
  }

  // ===== Кисть =====
  const BRUSH = [['smooth', 'Сгладить'], ['spot', 'Прыщи'], ['wrinkle', 'Морщины'], ['bags', 'Мешки'], ['shine', 'Блеск'], ['teeth', 'Зубы'], ['eyes', 'Глаза'], ['tan', 'Загар'], ['erase', 'Ластик']];
  function brushes(R, strokes, rc, gx, gy, orig) {
    const d = R.d, long = Math.max(rc.src.w, rc.src.h), unit = rc.eo.unit, f = Math.max(1, Math.round(unit / 1400));
    const by = {}; for (const s of strokes) if (s.m !== 'spot') (by[s.m] = by[s.m] || []).push(s);
    const tile = (s) => ({ pts: s.pts.map(([u, v]) => rc.map(u * rc.src.w, v * rc.src.h)), w: s.w * long * rc.k });
    const all = strokes.filter((s) => s.m !== 'spot').map(tile); if (!all.length) return;
    let pts = []; let wmax = 0; for (const s of all) { pts = pts.concat(s.pts); wmax = Math.max(wmax, s.w); }
    const B = boxOf(pts, wmax * 0.8 + unit / 120, R); if (!B) return;
    const g = gridOf(B, gx, gy, f), smp = sampler(g);
    const maskFor = (list) => gridMask(g, (x) => {
      x.lineCap = x.lineJoin = 'round';
      for (const s0 of list) { const s = tile(s0); x.globalAlpha = U.clamp(s0.k == null ? 0.7 : s0.k, 0.05, 1); x.lineWidth = s.w; x.beginPath(); x.moveTo(s.pts[0][0], s.pts[0][1]); if (s.pts.length === 1) x.lineTo(s.pts[0][0] + 0.01, s.pts[0][1]); for (const p of s.pts) x.lineTo(p[0], p[1]); x.stroke(); }
    }, Math.max(f, wmax * 0.18));
    let lw = null; const L = () => lw || (lw = lows(R, g, unit / 700, unit / 160));
    for (const m of ['smooth', 'wrinkle', 'bags', 'shine', 'teeth', 'eyes', 'tan']) {
      if (!by[m]) continue; const mm = maskFor(by[m]); if (!mm) continue;
      const lv = ['smooth', 'wrinkle', 'bags', 'shine'].includes(m) ? L() : null, tc = m === 'tan' ? U.hex2rgb(by[m][by[m].length - 1].c || '#b9825a') : null;
      eachGrid(R, g, mm, B, (o, a, x, y) => {
        if (m === 'teeth') return whiten(d, o, a);
        if (m === 'eyes') { for (let k = 0; k < 3; k++) d[o + k] = U.clamp((d[o + k] - 128) * (1 + 0.2 * a) + 128 + 22 * a, 0, 255); return; }
        if (m === 'tan') { tintPx(d, o, tc, a * 0.55); return; }
        const ar = smp(lv.a, 4, x, y, 0), ag = smp(lv.a, 4, x, y, 1), ab = smp(lv.a, 4, x, y, 2), br = smp(lv.b, 4, x, y, 0), bg = smp(lv.b, 4, x, y, 1), bb = smp(lv.b, 4, x, y, 2);
        if (m === 'smooth') { d[o] -= (ar - br) * a; d[o + 1] -= (ag - bg) * a; d[o + 2] -= (ab - bb) * a; const t = a * 0.35; d[o] += (ar - d[o]) * t; d[o + 1] += (ag - d[o + 1]) * t; d[o + 2] += (ab - d[o + 2]) * t; }
        else if (m === 'wrinkle') { const up = Math.max(0, lum(br, bg, bb) - lum(d[o], d[o + 1], d[o + 2])) * 0.75 * a; d[o] -= (ar - br) * a; d[o + 1] -= (ag - bg) * a; d[o + 2] -= (ab - bb) * a; d[o] += up; d[o + 1] += up; d[o + 2] += up; }
        else if (m === 'bags') { const up = Math.max(0, lum(br, bg, bb) * 1.02 - lum(ar, ag, ab)) * 0.95 * a; d[o] += up + (br - ar) * 0.3 * a; d[o + 1] += up + (bg - ag) * 0.3 * a; d[o + 2] += up + (bb - ab) * 0.3 * a; }
        else if (m === 'shine') { const ex = Math.max(0, lum(ar, ag, ab) - lum(br, bg, bb) - 6) * 0.85 * a, l0 = lum(d[o], d[o + 1], d[o + 2]); if (ex > 0 && l0 > 1) { const q = Math.max(0.55, (l0 - ex) / l0); d[o] *= q; d[o + 1] *= q; d[o + 2] *= q; } }
      });
    }
    if (by.erase) { const mm = maskFor(by.erase); if (mm) eachGrid(R, g, mm, B, (o, a) => { for (let k = 0; k < 3; k++) d[o + k] += (orig[o + k] - d[o + k]) * Math.min(1, a * 1.2); }); }
  }

  // Средний цвет кожи лица по уменьшенному исходнику (кэш по фото и лицу)
  const STATS = new Map();
  function skinStats(src, f) {
    const key = src.id + '|' + f[1].x.toFixed(5) + ',' + f[1].y.toFixed(5) + ',' + f[152].y.toFixed(5);
    if (STATS.has(key)) return STATS.get(key);
    const pr = src.proxy, pw = pr.width, ph = pr.height, pts = (idx) => idx.map((i) => [f[i].x * pw, f[i].y * ph]);
    const ov = pts(I.oval); let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (const [x, y] of ov) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
    x0 = Math.max(0, Math.floor(x0)); y0 = Math.max(0, Math.floor(y0)); x1 = Math.min(pw, Math.ceil(x1)); y1 = Math.min(ph, Math.ceil(y1));
    let out = [200, 160, 140];
    if (x1 - x0 >= 2 && y1 - y0 >= 2) {
      const sc = Math.min(1, 96 / Math.max(x1 - x0, y1 - y0)), w = Math.max(2, Math.round((x1 - x0) * sc)), h = Math.max(2, Math.round((y1 - y0) * sc));
      const a = U.canvas(w, h), ax = a.getContext('2d', { willReadFrequently: true }); ax.drawImage(pr, x0, y0, x1 - x0, y1 - y0, 0, 0, w, h);
      const m = U.canvas(w, h), mx = m.getContext('2d', { willReadFrequently: true }); mx.setTransform(sc, 0, 0, sc, -x0 * sc, -y0 * sc); mx.fillStyle = '#fff';
      poly(mx, ov); mx.fill(); mx.globalCompositeOperation = 'destination-out';
      for (const k of ['eyeA', 'eyeB', 'lipsOuter']) { poly(mx, pts(I[k])); mx.fill(); }
      for (const [t, b] of [['browTopA', 'browBotA'], ['browTopB', 'browBotB']]) { poly(mx, pts(I[t].concat(I[b].slice().reverse()))); mx.fill(); }
      const d = ax.getImageData(0, 0, w, h).data, md = mx.getImageData(0, 0, w, h).data; let r = 0, g = 0, b = 0, n = 0;
      for (let i = 0; i < w * h; i++) if (md[i * 4 + 3] > 200) { r += d[i * 4]; g += d[i * 4 + 1]; b += d[i * 4 + 2]; n++; }
      if (n) out = [r / n, g / n, b / n]; a.width = m.width = 0;
    }
    if (STATS.size > 64) STATS.clear(); STATS.set(key, out);
    return out;
  }

  // ===== Операция конвейера =====
  const mapPts = (list, rc, three) => (list || []).map((f) => f.map((q) => { const [x, y] = rc.map(q.x * rc.src.w, q.y * rc.src.h); return three ? [x, y, q.v == null ? 1 : q.v] : [x, y]; }));
  function prims(op, rc) {
    const an = rc.analysis || {}, faces = mapPts(an.faces, rc), poses = mapPts(an.poses, rc, true), N = norm(op, faces.length), out = [];
    faces.forEach((P, i) => { if (N.per[i]) out.push(...facePrims(faceGeo(P), eff(N.per[i]))); });
    const yb = rc.map(0, rc.src.h)[1], yb2 = rc.map(rc.src.w, rc.src.h)[1];
    poses.forEach((Q, i) => { if (N.bodies[i]) out.push(...bodyPrims(Q, N.bodies[i], Math.max(yb, yb2))); });
    return { out, faces, N };
  }
  function margin(op, rc) {
    const { out, faces, N } = prims(op, rc); let m = 0;
    for (const q of out) m = Math.max(m, primDisp(q));
    let cm = 0; faces.forEach((P, i) => { if (N.per[i] && Object.keys(eff(N.per[i])).length > 1) cm = Math.max(cm, 0.26 * faceGeo(P).fw); });
    if (N.strokes.some((s) => s.m !== 'spot')) { let w = 0; for (const s of N.strokes) w = Math.max(w, s.w); cm = Math.max(cm, w * Math.max(rc.src.w, rc.src.h) * rc.k * 0.55 + rc.eo.unit / 40); }
    return Math.ceil(m + cm) + 4;
  }
  function apply(c0, op, rc) {
    const { out, faces, N } = prims(op, rc), gx = rc.rect.x, gy = rc.rect.y, W = c0.width, H = c0.height;
    // вход — кэш конвейера: работаем на копии
    const c = U.canvas(W, H); c.getContext('2d').drawImage(c0, 0, 0);
    const colorFaces = faces.map((P, i) => (N.per[i] ? [faceGeo(P), eff(N.per[i]), i] : null)).filter((x) => x && Object.keys(x[1]).length + Object.keys(x[1].mk).length > 1);
    const strokes = N.strokes.filter((s) => s.m !== 'spot');
    if (colorFaces.length || strokes.length) {
      // участок цвета: лица и мазки
      let bx = [];
      for (const [F] of colorFaces) bx.push(...I.oval.map((i) => F.P[i]).map((p) => [p[0], p[1]]), addv(F.c, mul(F.v, -0.75 * F.fh)), addv(F.c, mul(F.v, 0.75 * F.fh)));
      for (const s of strokes) for (const [u, v] of s.pts) bx.push(rc.map(u * rc.src.w, v * rc.src.h));
      let pad = 0; for (const [F] of colorFaces) pad = Math.max(pad, 0.12 * F.fw); for (const s of strokes) pad = Math.max(pad, s.w * Math.max(rc.src.w, rc.src.h) * rc.k + rc.eo.unit / 100);
      const B = boxOf(bx, pad, { x: 0, y: 0, w: W, h: H });
      if (B) {
        const ctx = U.ctx(c), img = ctx.getImageData(B.x, B.y, B.w, B.h), R = { x: B.x, y: B.y, w: B.w, h: B.h, d: new Float32Array(img.data) };
        const orig = strokes.some((s) => s.m === 'erase') ? new Float32Array(img.data) : null;
        for (const [F, e, i] of colorFaces) colorFace(R, F, e, gx, gy, skinStats(rc.src, rc.analysis.faces[i]));
        if (strokes.length) brushes(R, strokes, rc, gx, gy, orig);
        img.data.set(R.d); ctx.putImageData(img, B.x, B.y);
      }
    }
    if (out.length) warp(c, out);
    return c;
  }
  // Лицо под точкой (u, v — доли исходника) или -1
  function faceAt(faces, u, v, aspect = 1) {
    let best = -1, bd = 1e9;
    (faces || []).forEach((f, i) => {
      const pts = I.oval.map((k) => [f[k].x, f[k].y * aspect]); let inside = false;
      for (let a = 0, b = pts.length - 1; a < pts.length; b = a++) { const [xa, ya] = pts[a], [xb, yb] = pts[b]; if ((ya > v * aspect) !== (yb > v * aspect) && u < ((xb - xa) * (v * aspect - ya)) / (yb - ya) + xa) inside = !inside; }
      const c = [(f[10].x + f[152].x) / 2, ((f[10].y + f[152].y) / 2) * aspect], dd = Math.hypot(u - c[0], v * aspect - c[1]), r = Math.hypot(f[234].x - f[454].x, (f[234].y - f[454].y) * aspect);
      const score = inside ? dd * 0.1 : dd / r; if ((inside || dd < r * 1.2) && score < bd) { bd = score; best = i; }
    });
    return best;
  }
  function poseAt(poses, u, v, aspect = 1) {
    let best = -1, bd = 1e9;
    (poses || []).forEach((q, i) => {
      const ok = q.filter((p) => p.v > 0.5); if (!ok.length) return;
      let x0 = 1, y0 = 1, x1 = 0, y1 = 0; for (const p of ok) { x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y); }
      const pad = (x1 - x0) * 0.25; if (u < x0 - pad || u > x1 + pad || v < y0 - pad || v > y1 + pad) return;
      const dd = Math.abs(u - (x0 + x1) / 2); if (dd < bd) { bd = dd; best = i; }
    });
    return best;
  }
  // Есть ли у лица/фигуры хоть одна правка
  const used = (p) => !!p && (Object.keys(p).some((k) => k !== 'mk' && k !== 'look' && p[k]) || (p.look && p.look.k > 0) || Object.values(p.mk || {}).some((m) => m && m.k > 0));

  root.PXRetouch = { I, SHAPE, EYES, NOSE, LIPS, BROWS, FACE, TOUCH, AUTO, BODY, MAKEUP, MK, LOOKS, LOOK, BRUSH, AMT, WARP, POSE_NEED, poseOk, eff, norm, margin, apply, faceAt, poseAt, used, faceGeo, facePrims, bodyPrims, mapBack };
})(window);
