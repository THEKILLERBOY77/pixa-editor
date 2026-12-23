// Кисти рисования: 12 стилей, кисти-узоры (66 SVG-мотивов в 7 категориях), текстовые кисти, ластик.
// Всё случайное — от зерна штриха (st.seed), а позиции считаются вдоль всего штриха, поэтому тайлы совпадают.
(function (root) {
  'use strict';
  const U = PX.U, P3 = root.PXGeom.P3;

  const STYLES = [
    ['pen', 'Ручка'], ['marker', 'Маркер'], ['highlight', 'Выделитель'], ['neon', 'Неон'], ['double', 'Двойная'], ['dashed', 'Пунктир'],
    ['crayon', 'Мелок'], ['watercolor', 'Акварель'], ['airbrush', 'Аэрограф'], ['callig', 'Каллиграфия'], ['outline', 'Контур'], ['rainbow', 'Радуга'],
  ];

  /* ================= SVG-мотивы (поле 24×24) ================= */
  const f = (n) => +n.toFixed(2);
  const circ = (cx, cy, r) => `M${f(cx - r)} ${cy}a${r} ${r} 0 1 0 ${f(2 * r)} 0a${r} ${r} 0 1 0 ${f(-2 * r)} 0Z`;
  const star = (n, R, r, cx = 12, cy = 12, rot = -Math.PI / 2) => { let d = ''; for (let i = 0; i < 2 * n; i++) { const a = rot + (i * Math.PI) / n, q = i % 2 ? r : R; d += (i ? 'L' : 'M') + f(cx + q * Math.cos(a)) + ' ' + f(cy + q * Math.sin(a)); } return d + 'Z'; };
  const poly = (n, R, cx = 12, cy = 12, rot = -Math.PI / 2) => { let d = ''; for (let i = 0; i < n; i++) { const a = rot + (i * 2 * Math.PI) / n; d += (i ? 'L' : 'M') + f(cx + R * Math.cos(a)) + ' ' + f(cy + R * Math.sin(a)); } return d + 'Z'; };
  const petals = (n, d0, r, cx = 12, cy = 12) => { let d = ''; for (let i = 0; i < n; i++) { const a = (i * 2 * Math.PI) / n - Math.PI / 2; d += circ(cx + d0 * Math.cos(a), cy + d0 * Math.sin(a), r); } return d; };
  const rays = (n, r0, r1, cx = 12, cy = 12, rot = 0) => { let d = ''; for (let i = 0; i < n; i++) { const a = rot + (i * 2 * Math.PI) / n; d += `M${f(cx + r0 * Math.cos(a))} ${f(cy + r0 * Math.sin(a))}L${f(cx + r1 * Math.cos(a))} ${f(cy + r1 * Math.sin(a))}`; } return d; };
  const flake = (() => { let d = rays(6, 0, 10); for (let i = 0; i < 6; i++) { const a = (i * Math.PI) / 3, bx = 12 + 6 * Math.cos(a), by = 12 + 6 * Math.sin(a); for (const s of [-1, 1]) { const b = a + s * 0.7; d += `M${f(bx)} ${f(by)}L${f(bx + 3.2 * Math.cos(b))} ${f(by + 3.2 * Math.sin(b))}`; } } return d; })();
  const HEART = 'M12 21.2S3.2 15.8 2.2 10.1C1.5 6.4 4 3.8 7 3.8c2.1 0 3.7 1.2 5 3 1.3-1.8 2.9-3 5-3 3 0 5.5 2.6 4.8 6.3C20.8 15.8 12 21.2 12 21.2Z';
  const SPARK = 'M12 1.5C12.9 8.3 15.7 11.1 22.5 12 15.7 12.9 12.9 15.7 12 22.5 11.1 15.7 8.3 12.9 1.5 12 8.3 11.1 11.1 8.3 12 1.5Z';
  const CLOUD = 'M6.5 19A4.5 4.5 0 0 1 5.8 10 6 6 0 0 1 17.3 8.6 5.2 5.2 0 1 1 17.8 19Z';
  // [id, категория, название, слои [d, цвет ('c' — цвет кисти), толщина линии (0 — заливка), evenodd]]
  const MOTIFS = [
    // Зима
    ['flake', 'winter', 'Снежинка', [[flake, '#9fd8ff', 1.8]]],
    ['flake2', 'winter', 'Звёздочка-снег', [[star(6, 11, 4.2), '#cfeeff'], [circ(12, 12, 2), '#ffffff']]],
    ['snowman', 'winter', 'Снеговик', [[circ(12, 16, 6) + circ(12, 7.5, 4), '#ffffff'], [circ(10.6, 6.8, 0.7) + circ(13.4, 6.8, 0.7), '#222222'], ['M12 8.3l3.2 1-3.2.9Z', '#ff8a2a']]],
    ['tree', 'winter', 'Ёлка', [['M12 1.5l5.5 6.5h-3l5.5 6.5h-3.2l4.7 5.5H2.5l4.7-5.5H4l5.5-6.5h-3Z', '#2fa84f'], ['M10.5 20h3v3h-3Z', '#8a5a2b'], [star(5, 2.6, 1.1, 12, 2.2), '#ffd43b']]],
    ['mitten', 'winter', 'Варежка', [['M8 22V10.5C8 6 10 3 13 3s5 2.6 5 6.2V14l2.6-2.4c1-.9 2.4.4 1.5 1.5L18 17.6V22Z', '#ff4d6d'], ['M7.5 19h11v3h-11Z', '#ffffff']]],
    ['hat', 'winter', 'Шапка', [['M4 18c0-7 3.6-12 8-12s8 5 8 12Z', '#4dabf7'], ['M3 17h18v4H3Z', '#ffffff'], [circ(12, 4.5, 2.4), '#ffffff']]],
    ['crystal', 'winter', 'Кристалл', [[poly(6, 10), '#b9e6ff'], [poly(6, 5.5), '#ffffff']]],
    ['cane', 'winter', 'Леденец', [['M9 22V8a4 4 0 0 1 8 0', '#ffffff', 3.4], ['M9 22V8a4 4 0 0 1 8 0', '#ff3b5c', 3.4, false, [2.2, 2.2]]]],
    ['ginger', 'winter', 'Пряник', [[circ(12, 5.5, 3.6) + 'M8 9.5h8l4.5 3.5-1.5 1.8-3-1.8V16l3 5.5-2 1.2L12 18l-3 4.7-2-1.2L10 16v-3l-3 1.8L5.5 13Z', '#c97b3a'], [circ(10.8, 5, 0.6) + circ(13.2, 5, 0.6) + circ(12, 12, 0.7) + circ(12, 14.5, 0.7), '#ffffff']]],
    ['snowball', 'winter', 'Снежок', [[circ(12, 12, 8), '#eef8ff'], [circ(9.5, 9.5, 2.5), '#ffffff']]],
    // Праздники
    ['gift', 'holiday', 'Подарок', [['M3 9h18v4H3ZM4.5 13h15v9h-15Z', '#ff4d6d'], ['M10.7 9h2.6v13h-2.6Z', '#ffd43b'], ['M12 9C9 9 6.5 7.6 7.5 5.5S11 5.2 12 9c1-3.8 3.5-5.6 4.5-3.5S15 9 12 9Z', '#ffd43b']]],
    ['balloon', 'holiday', 'Шарик', [['M12 2a6.5 7.5 0 0 1 0 15 6.5 7.5 0 0 1 0-15Z', 'c'], ['M11 17h2l-1 1.6Z', 'c'], ['M12 18.5c-1 1.5 1 2.5 0 4', '#888888', 0.8]]],
    ['ornament', 'holiday', 'Ёлочный шар', [[circ(12, 14, 7.5), 'c'], ['M10 5h4v2.5h-4Z', '#ffd43b'], ['M5 13c4 2 10 2 14 0', '#ffffff', 1.2]]],
    ['bell', 'holiday', 'Колокольчик', [['M12 3c3.5 0 6 2.8 6 6.5v4.5l2 3.5H4l2-3.5V9.5C6 5.8 8.5 3 12 3Z', '#ffc93c'], [circ(12, 19.5, 2), '#e8a000']]],
    ['firework', 'holiday', 'Салют', [[rays(12, 3, 10.5), 'c', 1.4], [petals(12, 11, 0.9), '#ffd43b']]],
    ['confetti', 'holiday', 'Конфетти', [['M3 5l3-1.5 1 2.5-3 1.5Z', '#ff4d6d'], ['M15 3l3 .5-.5 3-3-.5Z', '#4dabf7'], ['M8 13l2.5-2 1.8 2.2-2.5 2Z', '#51cf66'], ['M17 13l3 1-1 3-3-1Z', '#ffd43b'], ['M5 19l3 .5-.5 2.8-3-.5Z', '#9775fa'], ['M13 19l2.6-1.6 1.4 2.6-2.6 1.4Z', '#ff9f0a']]],
    ['cake', 'holiday', 'Торт', [['M4 13h16v8H4Z', '#ffb3c6'], ['M4 13h16v2.5c-2 1-3 0-4 0s-2 1-4 1-2-1-4-1-2 1-4 0Z', '#ffffff'], ['M11.2 7h1.6v6h-1.6Z', '#4dabf7'], ['M12 2.5c1.2 1.4 1.2 2.8 0 3.6-1.2-.8-1.2-2.2 0-3.6Z', '#ff9f0a']]],
    ['candle', 'holiday', 'Свеча', [['M9 10h6v12H9Z', '#ffffff'], ['M12 2c2 2.6 2.2 5 0 6.5-2.2-1.5-2-3.9 0-6.5Z', '#ffa94d'], ['M12 4.5c.8 1.2.8 2.2 0 3-.8-.8-.8-1.8 0-3Z', '#ffe066']]],
    ['partyhat', 'holiday', 'Колпак', [['M12 2l7 19H5Z', 'c'], ['M7.5 14l8-3M6.4 17.5l10.5-3.8', '#ffffff', 1.4], [circ(12, 2.5, 2), '#ffd43b']]],
    ['bow', 'holiday', 'Бантик', [['M12 12L3 6v12ZM12 12l9-6v12Z', 'c'], [circ(12, 12, 2.4), 'c'], ['M10 13l-2.5 8 2.5-1 1.5 2 .5-9ZM14 13l2.5 8-2.5-1-1.5 2-.5-9Z', 'c']]],
    // Дудл
    ['spiral', 'doodle', 'Спираль', [['M12 12c0-1 1.5-1 1.5 0s-1 2.5-2.5 2.5-3-1.5-3-3.5 2-4.5 4.5-4.5 5 2.5 5 5.5-3 6.5-6.5 6.5-7-3-7-7.5', 'c', 1.6]]],
    ['zigzag', 'doodle', 'Зигзаг', [['M2 15l4-6 4 6 4-6 4 6 4-6', 'c', 2]]],
    ['swirl', 'doodle', 'Завиток', [['M3 16c3-8 9-8 9-3s-5 4-4 0 7-9 13-4', 'c', 1.8]]],
    ['loop', 'doodle', 'Петли', [['M2 14c3 0 4-6 7-6s2 6-1 6 1-6 4-6 2 6-1 6 1-6 4-6 2 6 4 6', 'c', 1.6]]],
    ['arrow', 'doodle', 'Стрелка', [['M3 18C8 12 13 9 20 7M15 5l5 2-2 5', 'c', 2]]],
    ['bolt', 'doodle', 'Молния', [['M13.5 2L5 13.5h6L9.5 22 19 9.5h-6Z', '#ffd43b']]],
    ['crown', 'doodle', 'Корона', [['M3 18l-1-11 5.5 4.5L12 4l4.5 7.5L22 7l-1 11Z', '#ffd43b'], ['M3 19.5h18V22H3Z', '#e8a000']]],
    ['smile', 'doodle', 'Улыбка', [[circ(12, 12, 9.5), '#ffd43b'], [circ(8.8, 9.5, 1.2) + circ(15.2, 9.5, 1.2), '#333333'], ['M7.5 14c2.5 3.5 6.5 3.5 9 0', '#333333', 1.5]]],
    ['squiggle', 'doodle', 'Волна-каракуль', [['M2 12c2-5 4 5 6 0s4 5 6 0 4 5 6 0', 'c', 1.8]]],
    // Настроение
    ['heart', 'mood', 'Сердце', [[HEART, '#ff3b5c']]],
    ['heart2', 'mood', 'Сердце-контур', [[HEART, 'c', 1.8]]],
    ['hearteyes', 'mood', 'Влюблённый', [[circ(12, 12, 9.5), '#ffd43b'], ['M8.5 11.5S5.5 9.7 5.6 8.1c.1-1.3 1.9-1.6 2.9-.4 1-1.2 2.8-.9 2.9.4.1 1.6-2.9 3.4-2.9 3.4ZM15.5 11.5s-3-1.8-2.9-3.4c.1-1.3 1.9-1.6 2.9-.4 1-1.2 2.8-.9 2.9.4.1 1.6-2.9 3.4-2.9 3.4Z', '#ff3b5c'], ['M7.5 14.5c2.5 3.5 6.5 3.5 9 0', '#333333', 1.5]]],
    ['rain', 'mood', 'Дождик', [[CLOUD, '#adb5bd'], ['M8 20l-1 2.5M12 20l-1 2.5M16 20l-1 2.5', '#4dabf7', 1.4]]],
    ['sun', 'mood', 'Солнце', [[circ(12, 12, 5), '#ffc93c'], [rays(10, 7.2, 10.5), '#ffc93c', 1.8]]],
    ['moon', 'mood', 'Месяц', [['M15.5 2.5A9.5 9.5 0 1 0 21.5 19 7.8 7.8 0 0 1 15.5 2.5Z', '#ffe066']]],
    ['rainbow', 'mood', 'Радуга', [['M2 19a10 10 0 0 1 20 0', '#ff6b6b', 2.2], ['M4.6 19a7.4 7.4 0 0 1 14.8 0', '#ffd43b', 2.2], ['M7.2 19a4.8 4.8 0 0 1 9.6 0', '#4dabf7', 2.2]]],
    ['lips', 'mood', 'Поцелуй', [['M2 12c2.5-4 5.5-5 7.5-3.5L12 9.6l2.5-1.1C16.5 7 19.5 8 22 12c-3 5-6.5 6.5-10 6.5S5 17 2 12Z', '#e8364f'], ['M3.5 12c3 .8 6 1.2 8.5.4 2.5.8 5.5.4 8.5-.4', '#9e1b30', 1]]],
    // Простые
    ['dot', 'simple', 'Точка', [[circ(12, 12, 7), 'c']]],
    ['ring', 'simple', 'Кольцо', [[circ(12, 12, 8), 'c', 2.4]]],
    ['square', 'simple', 'Квадрат', [['M5 5h14v14H5Z', 'c']]],
    ['tri', 'simple', 'Треугольник', [[poly(3, 9.5, 12, 13.5), 'c']]],
    ['diamond', 'simple', 'Ромб', [['M12 2l8 10-8 10-8-10Z', 'c']]],
    ['plus', 'simple', 'Плюс', [['M10 3h4v7h7v4h-7v7h-4v-7H3v-4h7Z', 'c']]],
    ['cross', 'simple', 'Крестик', [['M5 5l14 14M19 5L5 19', 'c', 3.2]]],
    ['dots3', 'simple', 'Три точки', [[circ(5, 12, 2.6) + circ(12, 12, 2.6) + circ(19, 12, 2.6), 'c']]],
    ['hex', 'simple', 'Шестиугольник', [[poly(6, 9.5, 12, 12, 0), 'c']]],
    ['star5', 'simple', 'Звезда', [[star(5, 10.5, 4.4, 12, 12.6), '#ffd43b']]],
    // Милые
    ['paw', 'cute', 'Лапка', [['M12 12c3.5 0 6 3.5 6 6 0 2-2 3-3.5 2.4-1.6-.6-3.4-.6-5 0C8 21 6 20 6 18c0-2.5 2.5-6 6-6Z' + circ(5.5, 10, 2.2) + circ(9.3, 6, 2.3) + circ(14.7, 6, 2.3) + circ(18.5, 10, 2.2), 'c']]],
    ['cat', 'cute', 'Котик', [['M4 21V8l3.5-5L10 7h4l2.5-4L20 8v13Z', '#ffa94d'], [circ(9, 13, 1.3) + circ(15, 13, 1.3), '#333333'], ['M11 16h2l-1 1.2Z', '#ff6b8a'], ['M3 15h5M3 17.5l5-1M21 15h-5M21 17.5l-5-1', '#333333', 0.7]]],
    ['bear', 'cute', 'Мишка', [[circ(6, 6, 3.4) + circ(18, 6, 3.4) + circ(12, 13, 8.5), '#b07a4a'], [circ(12, 16, 3.6), '#e8c29c'], [circ(9, 11.5, 1.1) + circ(15, 11.5, 1.1) + circ(12, 14.8, 1.2), '#2b1a0e']]],
    ['bunny', 'cute', 'Зайка', [['M7.5 11C6 6 6.2 1.5 8.4 1.5s2.6 4.5 2 9.5ZM16.5 11c1.5-5 1.3-9.5-.9-9.5s-2.6 4.5-2 9.5Z' + circ(12, 15.5, 7), '#f1f3f5'], [circ(9.5, 14.5, 1) + circ(14.5, 14.5, 1), '#333333'], [circ(12, 17, 1), '#ff8fab']]],
    ['mushroom', 'cute', 'Грибок', [['M2.5 12C2.5 6.5 7 3 12 3s9.5 3.5 9.5 9Z', '#ff4d4d'], ['M9 12h6v7.5a3 3 0 0 1-6 0Z', '#fff4e6'], [circ(8, 8, 1.5) + circ(14, 6.5, 1.3) + circ(17, 10, 1.1), '#ffffff']]],
    ['cherry', 'cute', 'Вишенки', [[circ(7.5, 17, 4.2) + circ(16.5, 17, 4.2), '#e8364f'], ['M7.5 13C9 8 12 4 16 2.5M16.5 13c-.5-4-1-7.5-.5-10.5', '#2f9e44', 1.3], ['M16 2.5c2.5-1 5 .2 5.5 2-2.8.9-4.6.2-5.5-2Z', '#40c057']]],
    ['berry', 'cute', 'Клубника', [['M12 22c-4.5-2-8-6.5-8-10.5C4 8.5 6.5 7 9 7.5c1.2.2 2 .7 3 .7s1.8-.5 3-.7c2.5-.5 5 1 5 4 0 4-3.5 8.5-8 10.5Z', '#ff3b5c'], ['M7 6.5L9 3l1.5 2L12 2l1.5 3L15 3l2 3.5c-1.6.5-3.2.6-5 .6S8.6 7 7 6.5Z', '#2f9e44'], [circ(9, 12, 0.6) + circ(12, 11, 0.6) + circ(15, 12, 0.6) + circ(10.5, 15, 0.6) + circ(13.5, 15, 0.6) + circ(12, 18, 0.6), '#ffe066']]],
    ['butterfly', 'cute', 'Бабочка', [['M12 12C9 4 2 2 2.5 7c.4 3.4 4 5 9.5 5ZM12 12c3-8 10-10 9.5-5-.4 3.4-4 5-9.5 5ZM12 12c-3 1-7.5 2.5-7 6s5 2.5 7-6ZM12 12c3 1 7.5 2.5 7 6s-5 2.5-7-6Z', 'c'], ['M11.3 6h1.4v13h-1.4Z', '#333333']]],
    ['ghost', 'cute', 'Призрачок', [['M5 21V11a7 7 0 0 1 14 0v10l-2.3-1.8L14.3 21 12 19.2 9.7 21l-2.4-1.8Z', '#ffffff'], [circ(9.5, 11, 1.3) + circ(14.5, 11, 1.3), '#333333']]],
    // Арт
    ['sparkle', 'art', 'Искра', [[SPARK, '#fff3bf']]],
    ['flower', 'art', 'Цветок', [[petals(5, 5.5, 4.2), 'c'], [circ(12, 12, 3.2), '#ffd43b']]],
    ['daisy', 'art', 'Ромашка', [[petals(10, 6.8, 2.6), '#ffffff'], [circ(12, 12, 3.6), '#ffc93c']]],
    ['tulip', 'art', 'Тюльпан', [['M7 3l2.5 3L12 2.5 14.5 6 17 3c1.5 4 1 9-5 9.5C6 12 5.5 7 7 3Z', '#ff4d6d'], ['M12 12.5V22', '#2f9e44', 1.6], ['M12 19c-3-.3-5-2-5.5-4.5 3 .2 5 1.8 5.5 4.5ZM12 17.5c2.6-.3 4.4-2 4.9-4.3-2.7.3-4.5 1.8-4.9 4.3Z', '#40c057']]],
    ['leaf', 'art', 'Листик', [['M4 20C4 10 10 4 20 4c0 10-6 16-16 16Z', '#51cf66'], ['M4 20L15 9', '#2b8a3e', 1.2]]],
    ['wave', 'art', 'Волна', [['M2 14c3-6 7-6 10 0s7 6 10 0', 'c', 2.2]]],
    ['drop', 'art', 'Капля', [['M12 2C9 7 5.5 10.5 5.5 14.5a6.5 6.5 0 0 0 13 0C18.5 10.5 15 7 12 2Z', '#4dabf7'], ['M9 14.5a3 3 0 0 0 2.6 3', '#ffffff', 1.3]]],
    ['note', 'art', 'Нота', [['M9 19a3 3 0 1 1-2-2.8V4.5L19 2v13a3 3 0 1 1-2-2.8V6.6L9 8.4Z', 'c']]],
    ['planet', 'art', 'Планета', [[circ(12, 12, 6.5), '#9775fa'], ['M2.5 15c3.5 2 15.5-3 19-8', '#ffd43b', 1.6]]],
    ['eye', 'art', 'Глаз', [['M1.5 12C5 6 19 6 22.5 12 19 18 5 18 1.5 12Z', '#ffffff'], [circ(12, 12, 4), 'c'], [circ(12, 12, 1.8), '#111111']]],
  ];
  const CATS = [['winter', 'Зима'], ['holiday', 'Праздники'], ['doodle', 'Дудл'], ['mood', 'Настроение'], ['simple', 'Простые'], ['cute', 'Милые'], ['art', 'Арт']];
  const motif = new Map(MOTIFS.map((m) => [m[0], m]));
  const pathCache = new Map();
  const path = (d) => { let p = pathCache.get(d); if (!p) { p = new Path2D(d); pathCache.set(d, p); } return p; };
  const isMono = (c) => c === '#ffffff' || c === '#111111' || c === '#222222' || c === '#333333' || c === '#2b1a0e';
  function drawMotif(x, m, color, tint) {
    for (const [d, c0, sw, eo, dash] of m[3]) {
      const c = c0 === 'c' || (tint && !isMono(c0)) ? color : c0;
      if (sw) { x.save(); x.lineWidth = sw; x.lineCap = 'round'; x.lineJoin = 'round'; x.strokeStyle = c; if (dash) x.setLineDash(dash); x.stroke(path(d)); x.restore(); }
      else { x.fillStyle = c; x.fill(path(d), eo ? 'evenodd' : 'nonzero'); }
    }
  }
  const svg = (m, color) => `<svg viewBox="0 0 24 24" aria-hidden="true">${m[3].map(([d, c0, sw, eo, dash]) => { const c = c0 === 'c' ? color : c0; return sw ? `<path d="${d}" fill="none" stroke="${c}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round"${dash ? ` stroke-dasharray="${dash.join(' ')}"` : ''}/>` : `<path d="${d}" fill="${c}"${eo ? ' fill-rule="evenodd"' : ''}/>`; }).join('')}</svg>`;

  /* ================= Текстовые кисти ================= */
  const TEXTS = [
    ['love', 'Любовь', 'любовь ♥ ', 'pacifico', '#ff3b5c', null],
    ['hello', 'Привет', 'привет! ', 'caveat', '#ffffff', { color: '#ff4d6d', w: 0.12 }],
    ['wow', 'Вау!', 'ВАУ! ', 'russo-one', '#ffd43b', { color: '#000000', w: 0.1 }],
    ['haha', 'Ха-ха', 'ха-ха ', 'neucha', '#ffffff', { color: '#4dabf7', w: 0.12 }],
    ['ny', 'С Новым годом', 'С Новым годом ✦ ', 'lobster', '#ffffff', { color: '#c92a2a', w: 0.1 }],
    ['winter', 'Зима', 'зима ❄ ', 'comfortaa', '#e7f5ff', { color: '#1c7ed6', w: 0.1 }],
    ['stars', 'Звёзды', '★ ☆ ', 'system', '#ffd43b', null],
    ['meow', 'Мяу', 'мяу ', 'pangolin', '#ffa94d', { color: '#ffffff', w: 0.12 }],
    ['vibe', 'Вайб', 'хороший вайб ', 'great-vibes', '#ffffff', null],
    ['retro', 'Ретро', 'РЕТРО ', 'press-start-2p', '#ff6bcb', { color: '#2b0040', w: 0.08 }],
    ['mood', 'Настроение', 'настроение ', 'marck-script', '#ffe066', null],
    ['yes', 'Да!', 'ДА! ', 'dela-gothic-one', '#51cf66', { color: '#ffffff', w: 0.1 }],
    ['dream', 'Мечтай', 'мечтай ✧ ', 'bad-script', '#e599f7', null],
    ['code', 'Код', '<1/0> ', 'jetbrains-mono', '#69db7c', null],
    ['glitch', 'Глитч', 'ГЛИТЧ ', 'rubik-glitch', '#ffffff', { color: '#7048e8', w: 0.06 }],
    ['sun', 'Лето', 'лето ☀ ', 'amatic-sc', '#ff922b', { color: '#ffffff', w: 0.1 }],
  ];

  /* ================= Рисование штриха ================= */
  // точки штриха в px холста; w — толщина в px холста
  function project(st, env, base) {
    const spts = st.pts.map(([u, v]) => [u * env.sw, v * env.sh]), pts = spts.map(([x, y]) => P3.apply(base, x, y));
    const j = P3.jac(base, spts[0][0], spts[0][1]), k = Math.sqrt(Math.abs(j[0] * j[3] - j[1] * j[2]));
    // равный шаг считаем в px исходника — набор точек не зависит от тайла
    const along = (step, start = 0) => resample(spts, step / k, start / k).map(([x, y, a, d]) => {
      const [px, py] = P3.apply(base, x, y), [qx, qy] = P3.apply(base, x + Math.cos(a), y + Math.sin(a));
      return [px, py, Math.atan2(qy - py, qx - px), d * k];
    });
    return { pts, w: st.w * env.long * k, along };
  }
  function smoothPath(x, pts) {
    x.beginPath(); x.moveTo(pts[0][0], pts[0][1]);
    if (pts.length === 1) { x.lineTo(pts[0][0] + 0.01, pts[0][1]); return; }
    for (let i = 1; i < pts.length - 1; i++) { const mx = (pts[i][0] + pts[i + 1][0]) / 2, my = (pts[i][1] + pts[i + 1][1]) / 2; x.quadraticCurveTo(pts[i][0], pts[i][1], mx, my); }
    x.lineTo(pts[pts.length - 1][0], pts[pts.length - 1][1]);
  }
  // Точки через равный шаг вдоль ломаной: [x, y, угол, пройденный путь]
  function resample(pts, step, start = 0) {
    const out = []; if (!pts.length) return out;
    if (pts.length === 1) return [[pts[0][0], pts[0][1], 0, 0]];
    let acc = 0, next = start;
    for (let i = 1; i < pts.length; i++) {
      const [ax, ay] = pts[i - 1], [bx, by] = pts[i], L = Math.hypot(bx - ax, by - ay); if (L < 1e-6) continue;
      const a = Math.atan2(by - ay, bx - ax);
      while (next <= acc + L) { const t = (next - acc) / L; out.push([ax + (bx - ax) * t, ay + (by - ay) * t, a, next]); next += step; }
      acc += L;
    }
    if (!out.length) out.push([pts[0][0], pts[0][1], Math.atan2(pts[1][1] - pts[0][1], pts[1][0] - pts[0][0]), 0]);
    return out;
  }
  const pathLen = (pts) => { let s = 0; for (let i = 1; i < pts.length; i++) s += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); return s; };
  // Нужна ли штриху своя подложка (непрозрачность целиком, выбивание внутри штриха)
  const OWN = new Set(['neon', 'double', 'crayon', 'watercolor', 'airbrush', 'outline', 'rainbow', 'pattern', 'text', 'marker', 'highlight']);
  let scratch = null;
  function scratchFor(w, h) {
    if (!scratch) scratch = document.createElement('canvas');
    if (scratch.width !== w || scratch.height !== h) { scratch.width = w; scratch.height = h; }
    const x = scratch.getContext('2d'); x.setTransform(1, 0, 0, 1, 0, 0); x.globalAlpha = 1; x.globalCompositeOperation = 'source-over'; x.clearRect(0, 0, w, h);
    return x;
  }
  function stroke(ctx, st, env, base) {
    if (!st.pts || !st.pts.length) return;
    const P = project(st, env, base), { pts, w } = P, op = st.op == null ? 1 : st.op, mode = st.mode || 'pen';
    if (mode === 'erase') {
      ctx.save(); ctx.globalCompositeOperation = 'destination-out'; ctx.globalAlpha = op; ctx.lineCap = ctx.lineJoin = 'round'; ctx.lineWidth = w * 2; ctx.strokeStyle = '#000';
      smoothPath(ctx, pts); ctx.stroke(); ctx.restore(); return;
    }
    if (!OWN.has(mode) && op >= 1) { ctx.save(); paintStroke(ctx, st, pts, w, mode, P.along); ctx.restore(); return; }
    const x = scratchFor(ctx.canvas.width, ctx.canvas.height);
    paintStroke(x, st, pts, w, mode, P.along);
    ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha *= op * (mode === 'marker' ? 0.5 : mode === 'highlight' ? 0.42 : 1); ctx.drawImage(scratch, 0, 0); ctx.restore();
  }
  // мягкое пятно аэрографа — картинкой (градиент рисуется с дизерингом, зависящим от положения на холсте)
  const dabs = new Map();
  function dab(color) {
    let c = dabs.get(color); if (c) return c;
    c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), [r, g, b] = U.hex2rgb(color);
    const id = x.createImageData(64, 64); for (let j = 0; j < 64; j++) for (let i = 0; i < 64; i++) { const d = Math.hypot(i - 31.5, j - 31.5) / 32, o = (j * 64 + i) * 4; id.data[o] = r; id.data[o + 1] = g; id.data[o + 2] = b; id.data[o + 3] = d >= 1 ? 0 : Math.round(41 * (1 - d) * (1 - d)); }
    x.putImageData(id, 0, 0); dabs.set(color, c); if (dabs.size > 16) dabs.delete(dabs.keys().next().value); return c;
  }
  function paintStroke(x, st, pts, w, mode, along) {
    const color = st.color || '#ff3b5c', rnd = U.rng((st.seed || 1) >>> 0);
    x.lineCap = 'round'; x.lineJoin = 'round'; x.strokeStyle = color; x.fillStyle = color;
    switch (mode) {
      case 'marker': smoothPath(x, pts); x.lineWidth = w * 1.8; x.stroke(); return;
      case 'highlight': smoothPath(x, pts); x.lineCap = 'butt'; x.lineJoin = 'bevel'; x.lineWidth = w * 2.8; x.stroke(); return;
      case 'neon': {
        smoothPath(x, pts);
        for (const [k, a] of [[4.2, 0.07], [3.2, 0.1], [2.3, 0.16], [1.6, 0.28]]) { x.globalAlpha = a; x.lineWidth = w * k; x.stroke(); }
        x.globalAlpha = 1; x.lineWidth = w; x.stroke(); x.strokeStyle = '#fff'; x.lineWidth = w * 0.35; x.stroke(); return;
      }
      case 'double': {
        smoothPath(x, pts); x.lineWidth = w * 1.9; x.stroke();
        x.globalCompositeOperation = 'destination-out'; x.lineWidth = w * 0.9; x.stroke(); x.globalCompositeOperation = 'source-over'; return;
      }
      case 'dashed': smoothPath(x, pts); x.lineWidth = w; x.setLineDash([w * 1.8, w * 1.7]); x.stroke(); x.setLineDash([]); return;
      case 'outline': {
        smoothPath(x, pts); x.lineWidth = w * 1.9; x.stroke();
        x.strokeStyle = U.lum(...U.hex2rgb(color)) > 200 ? '#222222' : '#ffffff'; x.lineWidth = w * 0.95; x.stroke(); return;
      }
      case 'crayon': {
        smoothPath(x, pts); x.lineWidth = w * 1.3; x.globalAlpha = 0.9; x.stroke(); x.globalAlpha = 1;
        // зерно: выбиваем мелкие точки по всей ширине
        x.globalCompositeOperation = 'destination-out'; x.fillStyle = '#000';
        for (const [px, py, a] of along(w * 0.22)) {
          const nx = -Math.sin(a), ny = Math.cos(a);
          for (let i = 0; i < 7; i++) { const o = (rnd() - 0.5) * w * 1.4, t = (rnd() - 0.5) * w * 0.22, r = w * (0.04 + rnd() * 0.07); x.globalAlpha = 0.5 + rnd() * 0.5; x.beginPath(); x.arc(px + nx * o + Math.cos(a) * t, py + ny * o + Math.sin(a) * t, r, 0, 7); x.fill(); }
        }
        x.globalAlpha = 1; x.globalCompositeOperation = 'source-over'; return;
      }
      case 'watercolor': {
        for (let i = 0; i < 6; i++) {
          const dx = (rnd() - 0.5) * w * 0.35, dy = (rnd() - 0.5) * w * 0.35;
          x.save(); x.translate(dx, dy); smoothPath(x, pts); x.globalAlpha = 0.13 + rnd() * 0.08; x.lineWidth = w * (1.4 + rnd() * 1.4); x.stroke(); x.restore();
        }
        smoothPath(x, pts); x.globalAlpha = 0.18; x.lineWidth = w * 0.8; x.stroke(); x.globalAlpha = 1; return;
      }
      case 'airbrush': {
        const R = w * 1.6, im = dab(color); x.imageSmoothingEnabled = true;
        for (const [px, py] of along(w * 0.3)) x.drawImage(im, px - R, py - R, 2 * R, 2 * R);
        return;
      }
      case 'callig': {
        const a = -Math.PI / 4, nx = Math.cos(a) * w * 0.9, ny = Math.sin(a) * w * 0.9, sm = along(Math.max(1, w * 0.25));
        x.beginPath();
        for (let i = 1; i < sm.length; i++) {
          const [ax, ay] = sm[i - 1], [bx, by] = sm[i];
          const q = [[ax + nx, ay + ny], [bx + nx, by + ny], [bx - nx, by - ny], [ax - nx, ay - ny]];
          const cr = (q[1][0] - q[0][0]) * (q[2][1] - q[0][1]) - (q[1][1] - q[0][1]) * (q[2][0] - q[0][0]); if (cr < 0) q.reverse();
          x.moveTo(...q[0]); x.lineTo(...q[1]); x.lineTo(...q[2]); x.lineTo(...q[3]); x.closePath();
        }
        x.fill('nonzero');
        x.lineWidth = Math.max(1, w * 0.18); smoothPath(x, sm.map((p) => [p[0] + nx, p[1] + ny])); x.stroke(); smoothPath(x, sm.map((p) => [p[0] - nx, p[1] - ny])); x.stroke();
        return;
      }
      case 'rainbow': {
        const sm = along(Math.max(1, w * 0.4)), h0 = (st.seed || 0) % 360; x.lineWidth = w;
        if (sm.length < 2) { x.strokeStyle = `hsl(${h0},90%,60%)`; smoothPath(x, pts); x.stroke(); return; }
        for (let i = 1; i < sm.length; i++) { x.strokeStyle = `hsl(${(h0 + (sm[i][3] / (w * 10)) * 360) % 360},92%,58%)`; x.beginPath(); x.moveTo(sm[i - 1][0], sm[i - 1][1]); x.lineTo(sm[i][0], sm[i][1]); x.stroke(); }
        return;
      }
      case 'pattern': {
        const mo = motif.get(st.pat) || MOTIFS[0], size = w * 4.5, tint = st.tint;
        for (const [px, py, a] of along(size * 0.95, size * 0.3)) {
          const s = (size * (0.72 + rnd() * 0.5)) / 24, rot = (rnd() - 0.5) * 1.1, o = (rnd() - 0.5) * size * 0.35;
          x.save(); x.translate(px - Math.sin(a) * o, py + Math.cos(a) * o); x.rotate(rot); x.scale(s, s); x.translate(-12, -12); drawMotif(x, mo, color, tint); x.restore();
        }
        return;
      }
      case 'text': {
        const P = w * 3.4, T = Array.from(st.txt || 'текст '), fam = root.PXText ? root.PXText.family(st.font || 'system') : 'sans-serif';
        if (root.PXText && !root.PXText.isLoaded(st.font || 'system')) root.PXText.load(st.font || 'system');
        x.font = `${st.bold === false ? 400 : 700} ${P}px ${fam}`; x.textAlign = 'center'; x.textBaseline = 'middle';
        const sm = along(Math.max(1, P * 0.08)), L = sm[sm.length - 1][3]; let s = 0, i = 0;
        const at = (d) => { let k = Math.min(sm.length - 1, Math.max(0, Math.round(d / Math.max(1, P * 0.08)))); return sm[k]; };
        while (s <= L + 1e-6 && i < 4000) {
          const ch = T[i % T.length], cw = x.measureText(ch).width; if (s + cw / 2 > L && i) break;
          const p = at(s + cw / 2); x.save(); x.translate(p[0], p[1]); x.rotate(p[2]);
          if (st.tstroke) { x.lineJoin = 'round'; x.strokeStyle = st.tstroke.color; x.lineWidth = st.tstroke.w * P * 2; x.strokeText(ch, 0, 0); }
          x.fillStyle = color; x.fillText(ch, 0, 0); x.restore();
          s += cw + P * 0.04; i++;
        }
        return;
      }
      default: smoothPath(x, pts); x.lineWidth = w; x.stroke();
    }
  }
  // Слой рисунка: если есть ластик — рисуем в свою подложку, иначе прямо в ctx
  function drawLayer(ctx, l, env, base) {
    const strokes = l.strokes || [];
    if (!strokes.some((s) => s.mode === 'erase')) { for (const st of strokes) stroke(ctx, st, env, base); return; }
    const T = document.createElement('canvas'); T.width = ctx.canvas.width; T.height = ctx.canvas.height;
    const t = T.getContext('2d');
    for (const st of strokes) stroke(t, st, env, base);
    ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(T, 0, 0); ctx.restore(); T.width = 0;
  }
  // Образец кисти в canvas (волна)
  function preview(c, st) {
    const x = c.getContext('2d'); x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, c.width, c.height);
    const W = c.width, H = c.height, pts = []; for (let i = 0; i <= 24; i++) { const t = i / 24; pts.push([W * (0.1 + 0.8 * t), H * (0.5 + 0.22 * Math.sin(t * Math.PI * 2))]); }
    const s = Object.assign({ seed: 7 }, st, { pts, w: st.w || H * 0.07 });
    stroke(x, s, { sw: 1, sh: 1, long: 1 }, [1, 0, 0, 0, 1, 0, 0, 0, 1]);
  }
  root.PXBrush = { STYLES, MOTIFS, CATS, TEXTS, motif: (id) => motif.get(id), svg, drawMotif, stroke, drawLayer, preview, resample };
})(typeof self !== 'undefined' ? self : globalThis);
