// Pixa — интерфейс редактора на недеструктивном ядре (core/*).
(() => {
  const U = PX.U, G = PXGeom, M = G.M, P3 = G.P3, D = PXDoc, R = PXRender;
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => Array.from(el.querySelectorAll(s));
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

  /* ================= справочники ================= */
  // Настройка: группы как в Hypic. [ключ, название, мин, макс]; ключи amb/ray — объекты color.amb/color.ray
  const ADJ_GROUPS = [
    ['basic', 'Базовые', [['exposure', 'Экспозиция', -100, 100], ['brightness', 'Яркость', -100, 100], ['contrast', 'Контраст', -100, 100], ['highlights', 'Света', -100, 100],
      ['shadows', 'Тени', -100, 100], ['whites', 'Белые', -100, 100], ['blacks', 'Чёрные', -100, 100], ['brilliance', 'Блеск', -100, 100], ['warmth', 'Температура', -100, 100],
      ['tint', 'Оттенок', -100, 100], ['saturation', 'Насыщенность', -100, 100], ['vibrance', 'Живость', -100, 100], ['fade', 'Выцветание', 0, 100], ['dehaze', 'Дымка', -100, 100]]],
    ['visual', 'Визуал', null],
    ['texture', 'Текстура', [['sharpen', 'Резкость', 0, 100], ['structure', 'Структура', -100, 100], ['blur', 'Размытие', 0, 100], ['refine', 'Детализация', -100, 100],
      ['denoise', 'Шумоподавление', 0, 100], ['grain', 'Зерно', 0, 100]]],
    ['vibe', 'Атмосфера', [['canvasTex', 'Текстура холста', 0, 100], ['fresh', 'Свежесть', -100, 100], ['fadedFilm', 'Выцветшая плёнка', 0, 100], ['amb', 'Рассеянный свет', 0, 100],
      ['ray', 'Эффект Тиндаля', 0, 100], ['halation', 'Блики', 0, 100], ['leaks', 'Засветки', 0, 100]]],
    ['color', 'Цвет', null],
    ['optics', 'Оптика', [['vignette', 'Виньетка', -100, 100], ['ca', 'Аберрация', -100, 100], ['distortion', 'Дисторсия', -100, 100]]],
  ];
  const HSL_SW = [['red', '#ff3b30'], ['orange', '#ff9500'], ['yellow', '#ffcc00'], ['green', '#34c759'], ['aqua', '#30d5c8'], ['blue', '#0a84ff'], ['purple', '#8e5cf7'], ['magenta', '#ff2d92']];
  const LIGHT_COLORS = ['#fff2d6', '#ffd08a', '#ff9f6e', '#ffc2e0', '#c9e4ff', '#d6ffe8'];
  // Значки — контурные SVG одного стиля (path для viewBox 0 0 24 24)
  const ICONS = {
    back: 'M4 10a8 8 0 1 1 2 7M4 4v6h6',
    templates: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
    filters: 'M9 4a5 5 0 1 0 0 10a5 5 0 1 0 0-10M15 4a5 5 0 1 0 0 10a5 5 0 1 0 0-10M12 10a5 5 0 1 0 0 10a5 5 0 1 0 0-10',
    adjust: 'M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1M15 4v4M9 10v4M17 16v4',
    crop: 'M6 2v14a2 2 0 0 0 2 2h14M2 6h14a2 2 0 0 1 2 2v14',
    retouch: 'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18M8.5 14a4 4 0 0 0 7 0M9 9.5h.01M15 9.5h.01',
    effects: 'M12 3l2 6 6 2-6 2-2 6-2-6-6-2 6-2z',
    text: 'M5 7V5h14v2M12 5v14M9 19h6',
    draw: 'M4 20l4-1L19 8l-3-3L5 16zM14 7l3 3',
    erase: 'M16 3l5 5-11 11H5v-5zM13 6l5 5M5 21h14',
    reshape: 'M4 8c3-4 5 4 8 0s5 4 8 0M4 16c3-4 5 4 8 0s5 4 8 0',
    bg: 'M3 5h18v14H3zM12 8a2.2 2.2 0 1 0 0 4.4a2.2 2.2 0 1 0 0-4.4M7.5 19c.5-3 2.4-5 4.5-5s4 2 4.5 5',
    frame: 'M3 3h18v18H3zM7 7h10v10H7z',
    cutout: 'M6 3.5a2.5 2.5 0 1 0 0 5a2.5 2.5 0 1 0 0-5M6 15.5a2.5 2.5 0 1 0 0 5a2.5 2.5 0 1 0 0-5M8.2 7.2L20 17M8.2 16.8L20 7',
    overlay: 'M3 3h12v12H3zM9 9h12v12H9z',
    shapes: 'M3 13h8v8H3zM17 3l4.5 7.5h-9zM17 13a4 4 0 1 0 0 8a4 4 0 1 0 0-8',
    quick: 'M13 2L4 14h7l-1 8 9-12h-7z',
    auto: 'M12 3l2 6 6 2-6 2-2 6-2-6-6-2 6-2zM19 3v4M17 5h4',
    haze: 'M4 9h16M4 13h12M7 17h13M6 5h8',
    bright: 'M12 8a4 4 0 1 0 0 8a4 4 0 1 0 0-8M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4',
    vivid: 'M12 3c3 4 6 7 6 11a6 6 0 0 1-12 0c0-4 3-7 6-11z',
    face: 'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18M8.5 14a4 4 0 0 0 7 0M9 9.5h.01M15 9.5h.01',
  };
  const svgP = (d, s = 22) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
  const svg = (k, s = 26) => svgP(ICONS[k], s);
  // Значки параметров в круглых кнопках (ключ или «инструмент:ключ»): лицо, глаз, нос, губы + стрелки «шире/выше/длиннее»
  const FB = 'M12 3C8 3 5.5 6 5.5 10.5S8.5 21 12 21s6.5-6 6.5-10.5S16 3 12 3z', EY = 'M2.5 12s3.5-5.5 9.5-5.5 9.5 5.5 9.5 5.5-3.5 5.5-9.5 5.5S2.5 12 2.5 12zM12 9.5a2.5 2.5 0 1 0 0 5a2.5 2.5 0 1 0 0-5';
  const NS = 'M12 3c-1 5-4 8-4 11.5A2.5 2.5 0 0 0 10.5 17h3a2.5 2.5 0 0 0 2.5-2.5C16 11 13 8 12 3z', CRN = 'M2 7V3h4M22 7V3h-4M2 17v4h4M22 17v4h-4';
  const AH = (y) => `M5 ${y}h14M5 ${y}l2-2M5 ${y}l2 2M19 ${y}l-2-2M19 ${y}l-2 2`, AIN = 'M1 12h3M2.5 10.5L4 12l-1.5 1.5M23 12h-3M21.5 10.5L20 12l1.5 1.5', AV = 'M19 4v16M17 6l2-2 2 2M17 18l2 2 2-2';
  const LIPS = 'M3 10c2.5-3 5-4.5 6.5-4 1 .3 1.8 1 2.5 1s1.5-.7 2.5-1c1.5-.5 4 1 6.5 4-2.5 3.5-5.5 5-9 5s-6.5-1.5-9-5zM3 10h18';
  const PICONS = {
    'liqtool:warp': 'M3 7c5 0 5 10 10 10h6M16 13.5l3.5 3.5-3.5 3.5M3 12.5c2.5 0 3.5 2 4.5 4', 'liqtool:push': 'M13 4H4v16h9M9 12h12M17.5 8.5L21 12l-3.5 3.5', 'liqtool:restore': 'M4 10a8 8 0 1 1 2 7M4 4v6h6', 'liqtool:freeze': 'M12 3l7.5 3v5.5c0 4.700-3.200 8-7.500 9.500-4.300-1.500-7.500-4.800-7.500-9.500V6zM9 12l2.200 2.200L15.500 10',
    'liqtool:bloat': 'M12 9a3 3 0 1 0 0 6a3 3 0 1 0 0-6M12 6V2M9.800 4L12 2l2.200 2M12 18v4M9.800 20l2.200 2 2.200-2M6 12H2M4 9.800L2 12l2 2.200M18 12h4M20 9.800l2 2.200-2 2.200', 'liqtool:pinch': 'M12 10.500a1.500 1.500 0 1 0 0 3a1.500 1.500 0 1 0 0-3M12 2v5.500M9.800 5.500L12 7.500l2.200-2M12 22v-5.500M9.800 18.500L12 16.500l2.200 2M2 12h5.500M5.500 9.800l2 2.200-2 2.200M22 12h-5.500M18.500 9.800l-2 2.200 2 2.200',
    exposure: 'M4 4h16v16H4zM20 4L4 20M6.5 8.5h4M8.5 6.5v4M13.5 15.5h4', brightness: ICONS.bright, contrast: 'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18M12 3v18M12 7h6M12 11h8.5M12 15h8M12 19h4',
    highlights: 'M5 16a7 7 0 0 1 14 0M3 16h18M12 3v3M4.9 6.9l1.4 1.4M19.1 6.9l-1.4 1.4M7 20h10', shadows: 'M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z',
    whites: 'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18M12 9a3 3 0 1 0 0 6a3 3 0 1 0 0-6', blacks: 'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18M12 7a5 5 0 1 0 0 10a5 5 0 1 0 0-10M12 10.5a1.5 1.5 0 1 0 0 3a1.5 1.5 0 1 0 0-3',
    brilliance: 'M6 4h12l3 5-9 11L3 9zM3 9h18M9 4l3 16M15 4l-3 16', warmth: 'M10 4a2 2 0 0 1 4 0v10a4 4 0 1 1-4 0zM12 9v7', tint: 'M12 3c3 4 6 7 6 11a6 6 0 0 1-12 0c0-4 3-7 6-11zM12 3v17',
    saturation: 'M12 3c3 4 6 7 6 11a6 6 0 0 1-12 0c0-4 3-7 6-11zM6.5 13h11M7 16.5h10', vibrance: 'M9 4c2 3 4 5 4 8a4 4 0 0 1-8 0c0-3 2-5 4-8zM16.5 10c1.5 2 3 3.6 3 5.6a3 3 0 0 1-6 0c0-.6.1-1.2.4-1.8',
    fade: 'M4 6h16M4 10h12M4 14h8M4 18h4', dehaze: ICONS.haze, sharpen: 'M12 3l9 17H3zM12 10v5', structure: 'M4 4h16v16H4zM4 10l6-6M4 16L16 4M8 20L20 8M14 20l6-6',
    blur: 'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18M12 7a5 5 0 1 0 0 10', refine: 'M10 4a6 6 0 1 0 0 12a6 6 0 1 0 0-12M14.5 14.5L20 20M10 7.5v5M7.5 10h5', denoise: 'M3 9c2-3 3 3 5 0s3 3 5 0 3 3 5 0 2 3 3 0M3 16h18',
    grain: 'M5.5 6h1M11.5 6h1M17.5 6h1M8.5 10h1M14.5 10h1M5.5 14h1M11.5 14h1M17.5 14h1M8.5 18h1M14.5 18h1', canvasTex: 'M4 4h16v16H4zM4 8h16M4 12h16M4 16h16M8 4v16M12 4v16M16 4v16',
    fresh: 'M5 19C5 10 11 5 20 4c-1 9-6 15-15 15zM5 19l8-8', fadedFilm: 'M4 4h16v16H4zM8 4v16M16 4v16M4 8h4M4 12h4M4 16h4M16 8h4M16 12h4M16 16h4',
    amb: 'M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9V16h7v-2.1A6 6 0 0 0 12 3z', ray: 'M3 3l18 7M3 3l14 14M3 3l7 18', halation: 'M12 2v20M2 12h20M5 5l14 14M19 5L5 19',
    leaks: 'M4 20L20 4M7.5 6h1M15 12a3 3 0 1 0 0 6a3 3 0 1 0 0-6M18 5.5h1', vignette: 'M3 5h18v14H3zM12 8.5c3.3 0 5.5 1.6 5.5 3.5s-2.2 3.5-5.5 3.5-5.5-1.6-5.5-3.5 2.2-3.5 5.5-3.5z',
    ca: 'M10 6a6 6 0 1 0 0 12a6 6 0 1 0 0-12M14 6a6 6 0 1 0 0 12a6 6 0 1 0 0-12', distortion: 'M4 5c5 2.5 11 2.5 16 0M4 19c5-2.5 11-2.5 16 0M5 4c-2.5 5-2.5 11 0 16M19 4c2.5 5 2.5 11 0 16M12 5.9v12.2M4.2 12h15.6',
    points: 'M12 8a4 4 0 1 0 0 8a4 4 0 1 0 0-8M12 2v4M12 18v4M2 12h4M18 12h4', smart: 'M4 20L15 9M17 3v3M15.5 4.5h3M20 8v2M19 9h2M11 3v2M10 4h2', shine: ICONS.effects, face: ICONS.face,
    hsl: ICONS.filters, curves: 'M3 3v18h18M5 19C11 19 9 5 20 5', grade: 'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18M12 3v9l7.8 4.5M12 12l-7.8 4.5', wb: 'M14.5 4.5l5 5M17 2.5l4.5 4.5-3 3L14 5.5zM15 7l-9.5 9.5L4 20l3.5-1.5L17 9',
    reset: 'M4 4v5h5M4.6 9A8 8 0 1 1 4 12', auto: ICONS.auto, smooth: 'M3 10c3-3 6 1 9 0s6-3 9 0M3 15c3-3 6 1 9 0s6-3 9 0', even: 'M3 7h18v10H3zM9 7v10M15 7v10',
    unshine: 'M12 4l1.6 4.4L18 10l-4.4 1.6L12 16l-1.6-4.4L6 10l4.4-1.6zM4 20L20 4', skinLight: ICONS.bright, eyeBright: 'M2.5 14s3.5-5 9.5-5 9.5 5 9.5 5-3.5 5-9.5 5-9.5-5-9.5-5zM12 12a2 2 0 1 0 0 4a2 2 0 1 0 0-4M12 2v3M5 4l2 2M19 4l-2 2',
    teeth: 'M7.5 4C5.5 4 4 5.5 4 8c0 3 1.5 4 2 7 .4 2.5 1 5 2 5s1.5-3 2-5c.3-1 .7-1.5 2-1.5s1.7.5 2 1.5c.5 2 1 5 2 5s1.6-2.5 2-5c.5-3 2-4 2-7 0-2.5-1.5-4-3.5-4S14 5 12 5s-2.5-1-4.5-1z',
    darkCircles: 'M3 10s3-4.5 9-4.5 9 4.5 9 4.5-3 4.5-9 4.5S3 10 3 10zM12 8.5a1.5 1.5 0 1 0 0 3a1.5 1.5 0 1 0 0-3M6 18.5c4 2 8 2 12 0',
    faceSlim: FB + AIN, cheek: FB + 'M7.8 14.8c.6-1.2 1.7-1.7 2.8-1.4M16.2 14.8c-.6-1.2-1.7-1.7-2.8-1.4', jaw: FB + 'M7.5 15l4.5 4 4.5-4', chinLen: FB + 'M12 12v6M10 16l2 2 2-2',
    chinSharp: 'M12 3C8 3 5.5 6 5.5 10.5c0 4 3 7.5 6.5 10.5 3.5-3 6.5-6.5 6.5-10.5S16 3 12 3z', forehead: FB + 'M12 12V6M10 8l2-2 2 2', faceLen: FB + 'M12 6v12M10 8l2-2 2 2M10 16l2 2 2-2',
    vline: 'M5 4c0 7 3 12 7 16 4-4 7-9 7-16M9 10l3 4 3-4', small: 'M12 7c-2.5 0-4 2-4 4.5S10 18 12 18s4-4 4-6.5S14.5 7 12 7zM3 3l3 3M21 3l-3 3M3 21l3-3M21 21l-3-3',
    eyeSize: 'M4.5 12s2.8-4 7.5-4 7.5 4 7.5 4-2.8 4-7.5 4-7.5-4-7.5-4zM12 10.5a1.5 1.5 0 1 0 0 3a1.5 1.5 0 1 0 0-3' + CRN,
    eyeDist: 'M1.5 10s1.5-2.5 4.5-2.5 4.5 2.5 4.5 2.5-1.5 2.5-4.5 2.5S1.5 10 1.5 10zM13.5 10s1.5-2.5 4.5-2.5 4.5 2.5 4.5 2.5-1.5 2.5-4.5 2.5-4.5-2.5-4.5-2.5z' + AH(18),
    eyeTilt: 'M3 15.5s2.5-6.5 9-8 9 2 9 2-2.5 6.5-9 8-9-2-9-2zM12 9.8a2 2 0 1 0 0 4a2 2 0 1 0 0-4', eyeHeight: 'M3 15s3-4.5 9-4.5 9 4.5 9 4.5-3 4.5-9 4.5S3 15 3 15zM12 13.5a1.5 1.5 0 1 0 0 3a1.5 1.5 0 1 0 0-3M12 8V2M10 4l2-2 2 2',
    sparkle: EY + 'M19.5 1l.8 1.7 1.7.8-1.7.8-.8 1.7-.8-1.7-1.7-.8 1.7-.8z',
    noseW: NS + 'M3 20.5h18M3 20.5l2-2M3 20.5l2 2M21 20.5l-2-2M21 20.5l-2 2', noseWings: 'M12 3v9M7.5 17a2.5 2.5 0 0 1 2.5-3h4a2.5 2.5 0 0 1 2.5 3M5 13.5c-1.5 1.5-1 4 1.5 4.5M19 13.5c1.5 1.5 1 4-1.5 4.5',
    noseTip: NS + 'M12 11.5a1.5 1.5 0 1 0 0 3a1.5 1.5 0 1 0 0-3', noseBridge: 'M10.5 3v9M13.5 3v9M7.5 17c0-2.5 2-4.5 4.5-4.5s4.5 2 4.5 4.5',
    noseLen: 'M9 3c-1 5-4 8-4 11.5A2.5 2.5 0 0 0 7.5 17h3a2.5 2.5 0 0 0 2.5-2.5C13 11 10 8 9 3z' + AV, noseLift: 'M12 3c-1 4.5-4 7-4 10a4 4 0 0 0 8 0c0-3-3-5.5-4-10zM12 22v-5M10 19l2-2 2 2',
    lipSize: 'M5 12c2-2.3 3.8-3.4 5-3.1.8.2 1.4.8 2 .8s1.2-.6 2-.8c1.2-.3 3 .8 5 3.1-2 2.7-4.3 3.9-7 3.9s-5-1.2-7-3.9zM5 12h14' + CRN, lipW: LIPS + AH(20),
    lipH: 'M2 12c2-2.5 4-3.7 5.3-3.3.8.2 1.4.8 2.2.8s1.4-.6 2.2-.8C13 8.3 15 9.5 17 12c-2 2.9-4.5 4.2-7.5 4.2S4 14.9 2 12zM2 12h15M21 4v16M19 6l2-2 2 2M19 18l2 2 2-2',
    smile: 'M4 10c3 6.5 13 6.5 16 0M2.5 8.5l2 1.5M21.5 8.5l-2 1.5', lipUpper: 'M3 14c2.5-3 5-4.5 6.5-4 1 .3 1.8 1 2.5 1s1.5-.7 2.5-1c1.5-.5 4 1 6.5 4zM12 7V2M10 4l2-2 2 2',
    lipLower: 'M3 10h18c-2.5 3.5-5.5 5-9 5s-6.5-1.5-9-5zM12 17v5M10 20l2 2 2-2',
    browThick: 'M3 13c3-5 9-6.5 18-3.5M4 16c3-3.5 8-4.5 16-2.5', browTilt: 'M3 16c3-6 9-9 18-8M15.5 20.5a5 5 0 0 0 5-5M20.5 15.5L19 17M20.5 15.5L22 17', browHeight: 'M3 17c3-4 8-5 13-4M20 13V4M18 6l2-2 2 2',
    browDist: 'M1.5 10c2-2 5-2.5 8-1.5M22.5 10c-2-2-5-2.5-8-1.5' + AH(16),
    waist: 'M7 3h10M7 21h10M8 3c0 5 3.5 6 3.5 9S8 16 8 21M16 3c0 5-3.5 6-3.5 9s3.5 4 3.5 9', legLen: 'M8 3v18M14 3v18M8 3h6' + AV, legSlim: 'M8 3l2 18M16 3l-2 18' + AIN,
    shoulders: 'M12 3a2.5 2.5 0 1 0 0 5a2.5 2.5 0 1 0 0-5M3 15c0-3 4-5.5 9-5.5s9 2.5 9 5.5M7 15v6M17 15v6', arms: 'M12 3a2 2 0 1 0 0 4a2 2 0 1 0 0-4M9 9h6v6H9zM9 9l-4 7M15 9l4 7M10 15l-1 6M14 15l1 6',
    chest: 'M3 5h18M5 5c0 5 3 8 7 8s7-3 7-8M12 13v8', head: 'M12 3a4 4 0 1 0 0 8a4 4 0 1 0 0-8M5 21c0-4.5 3-7.5 7-7.5s7 3 7 7.5', height: 'M9 3a2 2 0 1 0 0 4a2 2 0 1 0 0-4M9 8v7M6 21l3-6 3 6M5 11h8' + AV,
    lipstick: 'M9 21h6v-9H9zM10 12V7l4-3v8', blush: FB + 'M7.5 13.5a1.6 1.6 0 1 0 3.2 0a1.6 1.6 0 1 0-3.2 0M13.3 13.5a1.6 1.6 0 1 0 3.2 0a1.6 1.6 0 1 0-3.2 0',
    shadow: 'M3 14s3-5 9-5 9 5 9 5-3 4-9 4-9-4-9-4zM5 10.5C7 6 17 6 19 10.5M8 8l.7 1.5M12 7v2M16 8l-.7 1.5', liner: 'M2 13s3.5-5 9-5c4 0 6.5 1.5 8.5 3L22 8M2 13s3.5 4 9 4c4 0 7-2.5 7-2.5M11 10.5a2 2 0 1 0 0 4a2 2 0 1 0 0-4',
    lashes: 'M3 14s3.5-4.5 9-4.5 9 4.5 9 4.5-3.5 4-9 4-9-4-9-4zM5 11L3 8M9 9.5L8 6M15 9.5l1-3.5M19 11l2-3', brow: 'M3 13c3-5 9-6.5 18-3.5M4 16c3-3.5 8-4.5 16-2.5',
    contour: FB + 'M7.5 9l-.5 5M16.5 9l.5 5', highlight: FB + 'M15 11.5l.6 1.4 1.4.6-1.4.6-.6 1.4-.6-1.4-1.4-.6 1.4-.6z', tone: 'M9 3h6v4H9zM7 7h10v14H7zM10 12.5h4',
    spot: 'M12 4a8 8 0 1 0 0 16a8 8 0 1 0 0-16M12 10a2 2 0 1 0 0 4a2 2 0 1 0 0-4', wrinkle: 'M3 8l3 2 3-2 3 2 3-2 3 2 3-2M3 14l3 2 3-2 3 2 3-2 3 2 3-2', tan: ICONS.bright, erase: ICONS.erase,
  };
  Object.assign(PICONS, { bags: PICONS.darkCircles, eyes: PICONS.eyeBright, 'rtbm:shine': PICONS.unshine });
  // Все инструменты — одной сеткой под фото (порядок как в макете)
  const TABS = [['templates', 'Шаблоны'], ['filters', 'Фильтры'], ['adjust', 'Настройка'], ['crop', 'Обрезка'], ['retouch', 'Ретушь'], ['reshape', 'Пластика'], ['effects', 'Эффекты'],
    ['text', 'Текст'], ['draw', 'Рисунок'], ['erase', 'Удаление'], ['cutout', 'Вырезка'], ['bg', 'Фон'], ['overlay', 'Наложение'], ['shapes', 'Фигуры'], ['frame', 'Рамки'], ['back', 'Вернуть']];
  const TOOL_NAME = Object.assign({ quick: 'Быстрая правка' }, Object.fromEntries(TABS));
  const RATIOS = [['Свободно', 0], ['Оригинал', -1], ['1:1', 1], ['4:5', 0.8], ['5:4', 1.25], ['3:4', 0.75], ['4:3', 4 / 3], ['2:3', 2 / 3], ['3:2', 1.5], ['9:16', 9 / 16], ['16:9', 16 / 9], ['21:9', 21 / 9],
    ['Сторис', 9 / 16], ['Пост', 0.8], ['Обложка', 16 / 9]];
  // Пропорции холста — тот же список, что у обрезки (кроме «Свободно»); «Оригинал» — пропорции исходного фото
  const CANVAS_RATIOS = RATIOS.slice(1);
  const COLORS = ['#ffffff', '#000000', '#ff3b5c', '#ffd60a', '#30d158', '#0a84ff', '#bf5af2', '#ff9f0a', '#c8f53d', '#ff6ec7'];
  // 24 готовых цвета палитры (рисунок, текст)
  const PALETTE = ['#ffffff', '#000000', '#8e8e93', '#2b2b2b', '#ff3b5c', '#ff6b6b', '#f783ac', '#ff6ec7', '#bf5af2', '#5e5ce6', '#3b5bdb', '#0a84ff', '#64d2ff', '#20c997', '#30d158', '#c8f53d', '#ffe066', '#ffd60a', '#ff9f0a', '#e8590c', '#a0522d', '#e9d8c4', '#ffadad', '#bdb2ff'];
  const BGCOLORS = ['#ffffff', '#000000', '#f2f2f2', '#ff4d6d', '#ff9f0a', '#ffd43b', '#51cf66', '#20c997', '#4dabf7', '#3b5bdb', '#9775fa', '#f783ac', '#e9d8c4', '#2b2b2b'];
  const BGFILL = [['#ffffff'], ['#000000'], ['#ff4d6d'], ['#4dabf7'], ['#51cf66'], ['#ffd43b'], ['#ff9a9e', '#fad0c4'], ['#a18cd1', '#fbc2eb'], ['#0f2027', '#2c5364']];
  const BLENDS = [['source-over', 'Обычный'], ['multiply', 'Умножение'], ['screen', 'Экран'], ['overlay', 'Перекрытие'], ['soft-light', 'Мягкий свет'], ['hard-light', 'Жёсткий свет'], ['vivid-light', 'Яркий свет'],
    ['color-dodge', 'Осветление основы'], ['color-burn', 'Затемнение основы'], ['lighten', 'Замена светлым'], ['darken', 'Замена тёмным'], ['difference', 'Разница'], ['exclusion', 'Исключение'],
    ['hue', 'Цветовой тон'], ['saturation', 'Насыщенность'], ['color', 'Цветность'], ['luminosity', 'Яркость']];
  const FRAMES = [['none', 'Нет'], ['canvas', 'Холст'], ['white', 'Белая'], ['black', 'Чёрная'], ['color', 'Цвет'], ['polaroid', 'Полароид'], ['round', 'Скругление']];

  /* ================= состояние ================= */
  const E = {
    proj: null, src: null, srcBlob: null, an: { faces: undefined, poses: undefined, personMask: null, maskBlob: null },
    doc: null, hist: null, draft: null, tab: 'filters', sel: null, P: null,
    fcat: 'popular', tcat: 'foryou', fprefs: { favs: [], order: null, hidden: [] }, rprefs: {}, clip: null, myT: [], thumbCache: new Map(),
    adjGroup: 'basic', adjKey: 'exposure', visTool: 'points', colTool: 'hsl', hslSel: 0, gradeZone: 'sh', curveCh: 'rgb', ptSel: -1, adjMode: null, quickSel: null, quickMem: {}, rtSeg: 'looks', rtFace: 0, rtAll: false, rtSub: 'shape', rtFk: {}, rtAuto: 'auto', rtMk: 'lipstick', rtBody: 0, rtBk: 'waist', rtBrush: { m: 'smooth', size: 0.05, k: 0.7, c: '#b9825a' }, brush: { kind: 'brush', mode: 'pen', color: '#ff3b5c', size: 0.012, op: 1, pat: 'flake', patCat: 'winter', tint: false, tpre: 'love', font: 'pacifico', txt: '' }, txtTab: 'tpl', tplCat: 'pop', fontCat: 'sans', pickColor: null, recent: [], eraseSize: 0.04, erase: [], drawLayer: null,
    effDraft: null, effCat: 'blur', effParam: 's', effMaskOn: false, effMM: 'only', effBrush: 0.06, rmMode: 'brush', rmNeg: false, rmTol: 0.25, rmWand: [], rmPerson: false, rmSel: null, stampSrc: null, stampD: null, stampSoft: 0.5, patch: null, cloneId: null, mosStyle: 'pixel', mosShape: 'brush', mosS: 0.4, mosId: null, bgK: 0.4, mosRect: null, liqTool: 'warp', liqSize: 0.28, liqK: 0.7, liqKs: { warp: 0.7, push: 1, restore: 1, bloat: 0.5, pinch: 0.5, twirlL: 0.5, twirlR: 0.5, freeze: 1 }, liqThaw: false, liqWas: 'warp', liqTarget: 'photo', back: false, backSize: 0.12, backK: 1, cut: null, bgCat: 'color', bgSub: 'person', ovMask: false, ovNeg: true, ovBrush: 0.06, view: { z: 1, x: 0, y: 0 }, cmp: false, split: null,
    prefs: { quality: 'original', format: 'auto', jpegQ: 100 },
  };
  const pipe = new R.Pipeline();
  pipe.gl = new PX.GL.Engine(document.getElementById('gl'));
  // Удаление считается в фоне (воркер): значок «Удаляю…» и перерисовка по готовности
  pipe.onBusy = (n) => { const el = document.getElementById('solving'); if (el) el.hidden = !n; };
  pipe.onReady = (res) => {
    render();
    if (res && res.area > 0.12) toast('Большая область: заливка может выглядеть неестественно. Лучше удалять по частям.', 5000);
    if (res && res.error) toast('Не удалось удалить: ' + res.error, 5000);
  };
  pipe.gl.onRestore = () => { pipe.cache.clear(); render(); PX.collage.refresh(true); };
  const view = $('#view'), vctx = view.getContext('2d'), uic = $('#ui'), uctx = uic.getContext('2d'), orig = $('#orig');
  const wrap = $('#wrap'), stage = $('#stage'), panel = $('#panel'), cropEl = $('#crop');
  let TR = null;
  const cur = () => E.draft || E.doc;

  /* ================= служебное ================= */
  let toastT;
  function toast(msg, ms = 2800) { const t = $('#toast'); t.textContent = msg; t.dataset.hint = ''; t.classList.remove('hidden'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.add('hidden'), ms); }
  function busy(on, text, progress) {
    $('#busy').hidden = !on; if (text) $('#busyt').textContent = text;
    $('#busybar').hidden = progress == null; if (progress != null) $('#busybar i').style.width = Math.round(progress * 100) + '%';
  }
  async function task(text, fn) {
    busy(true, text); await U.nextFrame();
    try { return await fn(); } catch (e) { console.error(e); toast('Ошибка: ' + (e && e.message ? e.message : e), 5000); } finally { busy(false); }
  }
  function openSheet(html, onClose) { $('#sheet').innerHTML = html; $('#sheet').classList.remove('hidden'); $('#sheet-bg').classList.remove('hidden'); E.sheetClose = onClose || null; }
  function closeSheet() { $('#sheet').classList.add('hidden'); $('#sheet-bg').classList.add('hidden'); $('#sheet').innerHTML = ''; const f = E.sheetClose; E.sheetClose = null; if (f) f(); }
  // Пока идёт сохранение (E.sheetLock — подсказка), касание мимо листа его не закрывает
  $('#sheet-bg').onclick = () => (E.sheetLock ? toast(E.sheetLock) : closeSheet());

  /* ================= документ и история ================= */
  function setDraft(fn, o = {}) { if (!E.draft) E.draft = D.clone(E.doc); fn(E.draft); needMask(); render(o); updHist(); }
  function cancelDraft() { if (!E.draft) return; E.draft = null; render(); updHist(); }
  // Каждый мазок, касание и отпущенный ползунок — отдельный шаг истории: ↶ отменяет одно движение, а не весь инструмент
  function commit() { setDoc(E.draft || E.doc); }
  function setDoc(d) { E.doc = d; E.draft = null; if (E.hist.push(E.doc)) { scheduleSave(); luDoc(); } else if (!rmPending()) luReset(); else updHist(); needMask(); render(); batchSync(); }
  function updHist() {
    if (!E.hist || !E.doc) return;
    $('#b-undo').disabled = !E.hist.canUndo && !E.draft && !LU.i; $('#b-redo').disabled = !!E.draft || (!E.hist.canRedo && LU.i >= LU.s.length - 1);
    let n = 0; D.walk(E.doc.layers, () => n++); $('#layers-n').textContent = E.doc.layers.length;
  }
  // Ещё не применённое — закрашенное для удаления, точки палочки, контур заплатки, вырезка: у него свои ↶ ↷, раньше общей истории
  const LU = { s: [], i: 0 };
  function luSnap() { const c = E.cut; return { erase: E.erase.slice(), wand: E.rmWand.slice(), person: E.rmPerson, patch: E.patch, cut: c && { m: packMask(c.mask), feather: c.feather, shift: c.shift } }; }
  function luReset() { LU.s = [luSnap()]; LU.i = 0; updHist(); }
  const rmPending = () => !!(E.erase.length || E.rmWand.length || E.rmPerson);
  const luSame = (a, b) => ['erase', 'wand', 'person', 'patch'].every((k) => JSON.stringify(a[k]) === JSON.stringify(b[k])) && !!a.cut === !!b.cut && (!a.cut || (a.cut.feather === b.cut.feather && a.cut.shift === b.cut.shift && a.cut.m.length === b.cut.m.length && a.cut.m.every((v, i) => v === b.cut.m[i])));
  // doc — вместе со снимком в общую историю лёг и шаг документа
  function luPush(doc) { const q = luSnap(); if (!doc && LU.s.length && luSame(q, LU.s[LU.i])) return updHist(); q.doc = !!doc; LU.s.length = LU.i + 1; LU.s.push(q); if (LU.s.length > 60) LU.s.shift(); LU.i = LU.s.length - 1; updHist(); }
  // Документ изменился, а закрашенное для удаления осталось (провели «Вернуть») — ↶ идёт по порядку: сначала этот шаг, потом мазки закраски
  function luDoc() { if (LU.i && rmPending()) luPush(true); else luReset(); }
  function luGo(step) {
    if (LU.s[step < 0 ? LU.i : LU.i + 1].doc) { E.doc = step < 0 ? E.hist.undo() : E.hist.redo(); scheduleSave(); needMask(); render(); batchSync(); }
    LU.i += step; const q = LU.s[LU.i], c = E.cut; E.erase = q.erase.slice(); E.rmWand = q.wand.slice(); E.rmPerson = q.person; E.patch = q.patch;
    if (c) { unpackMask(c.mask, q.cut && q.cut.m); c.feather = q.cut ? q.cut.feather : 0; c.shift = q.cut ? q.cut.shift : 0; cutChanged(); }
    updSelection(); updHist(); renderPanel();
  }
  // Маска вырезки → серии одинаковой прозрачности [сколько, значение, …]: снимок весит килобайты, а не мегабайты
  function packMask(c) {
    const d = U.ctx(c).getImageData(0, 0, c.width, c.height).data, out = []; let v = d[3], r = 0;
    for (let i = 3; i < d.length; i += 4) if (d[i] === v) r++; else { out.push(r, v); v = d[i]; r = 1; }
    out.push(r, v); return Uint32Array.from(out);
  }
  function unpackMask(c, q) {
    const x = U.ctx(c), id = x.createImageData(c.width, c.height), d = new Uint32Array(id.data.buffer);
    for (let j = 0, i = 0; q && j < q.length; i += q[j], j += 2) if (q[j + 1]) d.fill(((q[j + 1] << 24) | 0xffffff) >>> 0, i, i + q[j]);
    x.putImageData(id, 0, 0);
  }
  function undo() {
    if (ptrs.size) return; // палец ещё на фото
    if (E.draft) { cancelDraft(); renderPanel(); return drawUI(); }
    if (LU.i > 0) return luGo(-1);
    E.doc = E.hist.undo(); afterHistory();
  }
  function redo() { if (ptrs.size) return; if (!E.draft && LU.i < LU.s.length - 1) return luGo(1); E.draft = null; E.doc = E.hist.redo(); afterHistory(); }
  function afterHistory() {
    if (E.sel && !D.findLayer(E.doc, E.sel)) E.sel = null; if (E.drawLayer && !D.findLayer(E.doc, E.drawLayer)) E.drawLayer = null; if (E.effMaskOn && !effOp()) E.effMaskOn = false;
    if (E.patch) { const op = E.cloneId && E.doc.ops.find((o) => o.id === E.cloneId); E.patch = { poly: E.patch.poly, d: op ? op.d.slice() : [0, 0] }; }
    luDoc(); scheduleSave(); needMask(); render(); renderPanel(); batchSync(); }

  /* ================= рендер ================= */
  let rq = 0, rFast = 0, rHold = 0, rMeasure = null, fullT = 0, drawnT = -1e9, thumbT = -1e9; // когда видеочип рисовал превью и миниатюры
  // Вернулись в приложение. В фоне iOS молча отбрасывает работу видеочипа, и нарисованное около сворачивания могло остаться пустым:
  // забываем, что загружено в видеопамять, и рисуем это заново.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) return;
    for (const g of [pipe.gl, TR, bpipe && bpipe.gl]) if (g) g.forget();
    if (R.spoiled(thumbT)) redoThumbs();
    if (E.src && R.spoiled(drawnT)) { dropCaches(); render(); }
    PX.collage.refresh();
  });
  // Миниатюры, которые рисует видеочип: фильтры, шаблоны, лента пакета
  function redoThumbs() {
    E.thumbsFor = cellSq = null; galThumbs.clear(); E.thumbCache.dropPhotos();
    if (E.batch) { for (const it of E.batch.items) it.vkey = null; batchThumbs(); }
    if (E.tab === 'filters') drawThumbs(); if (E.tab === 'effects') drawEffThumbs(); if (E.tab === 'templates') drawTemplateThumbs();
    if (!$('#tplscr').classList.contains('hidden')) renderGallery();
  }
  // o.fast: true — превью в половину прокси, число — свой масштаб прокси; o.hold — через сколько мс тишины полное превью;
  // o.measure(масштаб, мс) — сколько считался быстрый кадр (ползунки эффектов подбирают по нему масштаб); такой кадр берёт
  // прежнюю общую копию (stale в core/render.js) — она влияет только на чёткость и дымку и обновится при полном превью
  function render(o = {}) {
    if (o.fast) { const f = o.fast === true ? 0.5 : o.fast; rFast = rFast ? Math.min(rFast, f) : f; rHold = Math.max(rHold, o.hold || 300); }
    if (o.measure) rMeasure = o.measure;
    if (rq) return;
    rq = requestAnimationFrame(() => {
      rq = 0; const fast = rFast, hold = rHold, ms = rMeasure; rFast = rHold = 0; rMeasure = null;
      const t0 = performance.now(); renderNow(fast, !!ms && !!fast && !E.cmp); if (ms && fast) ms(fast, performance.now() - t0);
      if (fast) { clearTimeout(fullT); fullT = setTimeout(() => renderNow(false), hold); }
    });
  }
  // Сразу полное превью (по отпусканию ползунка): ждущий кадр станет полным, отложенный — не нужен
  function renderFull() { clearTimeout(fullT); if (rq) { rFast = 0; rMeasure = null; } else render(); }
  function renderNow(fast, stale) {
    if (!E.src) return;
    const live = E.tab === 'reshape'; if (live) stale = !!(gm && gm.mode === 'liq'); // Пластика рисуется прямо под пальцем (liveLiquify в core/heal.js)
    try {
      const d = cur(), noCrop = E.tab === 'crop' && E.cropSub !== 'canvas'; // в «Холсте» видно кадр целиком, с холстом
      if (E.split != null && !E.cmp) { pipe.preview(d, E.src, E.an, { fast, noCrop, original: true }); orig.width = pipe.gl.c.width; orig.height = pipe.gl.c.height; orig.getContext('2d').drawImage(pipe.gl.c, 0, 0); }
      E.P = pipe.preview(d, E.src, E.an, Object.assign({ fast, noCrop, original: E.cmp }, live ? { live, stale } : stale ? { stale } : null));
      compose(); fitStage(); syncCrop(); syncSplit(); drawnT = performance.now();
    } catch (e) { console.error(e); toast('Ошибка отрисовки: ' + e.message, 5000); }
  }
  function env() { return { sw: E.src.w, sh: E.src.h, long: Math.max(E.src.w, E.src.h), flip: E.P.S.info.flip }; }
  function compose() {
    const g = pipe.out;
    if (view.width !== g.width || view.height !== g.height) { view.width = uic.width = g.width; view.height = uic.height = g.height; }
    vctx.setTransform(1, 0, 0, 1, 0, 0); vctx.clearRect(0, 0, view.width, view.height); vctx.drawImage(g, 0, 0);
    if (!E.cmp) R.drawLayers(vctx, cur(), E.src, E.P.base, E.P.S.info.flip, null, { an: E.an, fast: !!(gm && gm.mode === 'lliq') });
    drawUI();
  }
  function drawUI() {
    uctx.setTransform(1, 0, 0, 1, 0, 0); uctx.clearRect(0, 0, uic.width, uic.height);
    if (!E.P || E.cmp) return;
    const k = view.width / Math.max(1, view.getBoundingClientRect().width); // px холста на px экрана
    if (E.tab === 'erase') drawEraseUI(k);
    if (E.tab === 'retouch' && !E.back) drawRetouchUI(k);
    if (E.tab === 'reshape') drawFreeze();
    const eop = E.tab === 'effects' && E.effMaskOn ? effOp() : null, strokes = E.tab === 'erase' ? (E.rmMode === 'brush' ? E.erase : []) : eop && eop.mask ? eop.mask.strokes : [];
    if (strokes.length) {
      uctx.save(); uctx.lineCap = uctx.lineJoin = 'round';
      const long = Math.max(E.src.w, E.src.h), ks = E.tab === 'erase' ? E.P.S.info.sc * E.P.S.sx : M.scale(P3.jac(E.P.base, E.src.w / 2, E.src.h / 2)); // удаление: ровно та ширина, что сотрётся (strokes в core/heal.js)
      for (const s of strokes) {
        // мазки маски эффекта: «стереть эффект» — красным, «только здесь» — салатовым (у старых — по режиму маски)
        uctx.strokeStyle = uctx.fillStyle = E.tab === 'erase' ? 'rgba(255,60,90,.55)' : (s.e != null ? s.e : eop.mask.mode === 'erase') ? 'rgba(255,60,90,.4)' : 'rgba(200,245,61,.4)';
        uctx.globalCompositeOperation = s.neg ? 'destination-out' : 'source-over';
        const pts = s.pts.map(([u, v]) => P3.apply(E.P.base, u * E.src.w, v * E.src.h)); uctx.lineWidth = s.w * long * ks;
        uctx.beginPath(); uctx.moveTo(pts[0][0], pts[0][1]);
        if (pts.length === 1) { uctx.arc(pts[0][0], pts[0][1], uctx.lineWidth / 2, 0, 7); uctx.fill(); } else { for (const p of pts) uctx.lineTo(p[0], p[1]); uctx.stroke(); }
      }
      uctx.restore();
    }
    const f = E.sel && D.findLayer(cur(), E.sel);
    if (E.tab === 'cutout' && E.cut) drawCutUI();
    if (f && ['text', 'sticker', 'image', 'cut', 'shape'].includes(f.layer.kind)) {
      const l = f.layer, H = objHandles(l), sc = M.scale(H.m);
      uctx.save(); uctx.setTransform(...H.m);
      uctx.strokeStyle = '#c8f53d'; uctx.lineWidth = 2 * k / sc; uctx.setLineDash([8 * k / sc, 6 * k / sc]);
      uctx.strokeRect(-H.X, -H.Y, 2 * H.X, 2 * H.Y);
      uctx.restore();
      if (!l.locked && !backOn() && E.tab !== 'reshape' && !(E.tab === 'overlay' && E.ovMask)) drawHandles(H, k); // там палец — кисть, кнопки рамки не нажать
    }
    drawAdjustUI(k); drawLoupe();
  }
  // «Защита» в Пластике: закрашенное не сдвинется — показываем красным
  function drawFreeze() {
    const l = E.liqTarget === 'layer' ? selObj(['image', 'cut']) : null, op = l ? l.liq : cur().ops.filter((o) => o.type === 'liquify').pop();
    if (!op || (E.liqTarget === 'layer' && !l) || !op.strokes.some((s) => s.tool === 'freeze')) return;
    const [w, h] = l ? R.measure(l, env()) : [0, 0], F = l ? PXHeal.liqFieldLayer(l, w, h) : PXHeal.liqField(op, E.P.S.info, E.src), Q = F.mask; if (!Q) return;
    const c = U.canvas(F.nx, F.ny), x = c.getContext('2d'), id = x.createImageData(F.nx, F.ny), d = id.data, I = E.P.F.I, S = E.P.S;
    for (let i = 0, o = 0; i < Q.length; i++, o += 4) if (Q[i] > 0) { d[o] = 255; d[o + 1] = 59; d[o + 2] = 92; d[o + 3] = Q[i] * 115; }
    x.putImageData(id, 0, 0); uctx.save(); uctx.imageSmoothingEnabled = true;
    if (l) { uctx.setTransform(...M.chain(R.objMatrix(E.P.base, l, env()), M.S(l.flipX ? -1 : 1, l.flipY ? -1 : 1), M.T(-w / 2 - F.pad, -h / 2 - F.pad), M.S(F.cell, F.cell))); uctx.drawImage(c, -0.5, -0.5); }
    else { uctx.beginPath(); uctx.rect(I.x, I.y, I.w, I.h); uctx.clip(); uctx.drawImage(c, I.x - 0.5 * F.cell * S.sx, I.y - 0.5 * F.cell * S.sy, F.nx * F.cell * S.sx, F.ny * F.cell * S.sy); }
    uctx.restore(); c.width = 0;
  }
  // Половины рамки объекта (в его единицах): у короткого текста рамка не меньше, чем нужно маркерам —
  // ✕ и +1 не сходятся, а боковой маркер помещается между +1 и ↻ (r — радиус маркера в px холста)
  const frameXY = (m, w, h, pad, r) => [Math.max(w / 2 + pad, (1.6 * r) / (Math.hypot(m[0], m[1]) || 1)), Math.max(h / 2 + pad, (2.9 * r) / (Math.hypot(m[2], m[3]) || 1))];
  // Маркеры рамки объекта (в px холста): ✕ удалить, +1 дублировать, ↻ поворот и масштаб, боковой — растянуть по ширине
  function objHandles(l) {
    const en = env(), [w, h] = R.measure(l, en), m = R.objMatrix(E.P.base, l, en), k = view.width / Math.max(1, view.getBoundingClientRect().width), pad = 8 * k / M.scale(m);
    const at = (x, y) => M.apply(m, x, y), [X, Y] = frameXY(m, w, h, pad, 15 * k);
    return { del: at(-X, -Y), dup: at(X, -Y), rot: at(X, Y), str: at(X, 0), c: at(0, 0), m, w, h, X, Y, r: 15 * k };
  }
  function drawHandles(H, k) {
    const dot = (p, fill, txt, col) => { uctx.beginPath(); uctx.arc(p[0], p[1], H.r, 0, 7); uctx.fillStyle = fill; uctx.fill(); uctx.lineWidth = 1.5 * k; uctx.strokeStyle = 'rgba(0,0,0,.35)'; uctx.stroke();
      uctx.fillStyle = col; uctx.font = `600 ${Math.round(H.r * (txt.length > 1 ? 0.95 : 1.25))}px -apple-system,sans-serif`; uctx.textAlign = 'center'; uctx.textBaseline = 'middle'; uctx.fillText(txt, p[0], p[1] + k * 0.5); };
    uctx.save(); uctx.setTransform(1, 0, 0, 1, 0, 0); uctx.setLineDash([]);
    dot(H.del, '#ff4d5e', '✕', '#fff'); dot(H.dup, '#ffffff', '+1', '#000'); dot(H.rot, '#c8f53d', '↻', '#000');
    const a = Math.atan2(H.m[1], H.m[0]); uctx.translate(H.str[0], H.str[1]); uctx.rotate(a); uctx.fillStyle = '#fff'; uctx.strokeStyle = 'rgba(0,0,0,.35)'; uctx.lineWidth = 1.5 * k;
    uctx.beginPath(); uctx.roundRect(-H.r * 0.4, -H.r * 1.1, H.r * 0.8, H.r * 2.2, H.r * 0.4); uctx.fill(); uctx.stroke();
    uctx.restore();
  }
  // Касание маркера выбранного объекта → действие или жест
  function handleAt(cx, cy) {
    if (!objKinds(E.tab) || !E.sel || !E.P) return null;
    const f = D.findLayer(cur(), E.sel); if (!f || f.layer.locked || !['text', 'sticker', 'image', 'cut', 'shape'].includes(f.layer.kind)) return null;
    const H = objHandles(f.layer), [x, y] = toCanvas(cx, cy);
    // ✕, +1 и ↻ важнее бокового: при касании между ними побеждают они
    for (const n of ['del', 'dup', 'rot', 'str']) if (Math.hypot(x - H[n][0], y - H[n][1]) <= H.r * (n === 'str' ? 1.1 : 1.35)) return { n, H, l: f.layer, x, y };
    return null;
  }
  function objDelete(id) { const n = D.clone(E.doc), f = D.findLayer(n, id); if (!f) return; const arr = D.siblings(n, f.parent); arr.splice(arr.indexOf(f.layer), 1); E.sel = null; setDoc(n); renderPanel(); }
  function objDuplicate(id) { const n = D.clone(E.doc), f = D.findLayer(n, id); if (!f) return; const c = reid(D.clone(f.layer)); if (c.x != null) { c.x += 0.03; c.y += 0.03; } const arr = D.siblings(n, f.parent); arr.splice(arr.indexOf(f.layer) + 1, 0, c); E.sel = c.id; setDoc(n); renderPanel(); }
  // Вырезка на фото: выделение подсвечено, «Шахматка» — показывает результат на прозрачном фоне
  function drawCutUI() {
    const c = E.cut, I = E.P.F.I;
    if (c.uiVer !== c.ver) {
      const m = c.feather || c.shift ? PXMask.refined('ui' + c.ver, c.mask, c.shift, c.feather) : c.mask, t = U.canvas(c.mask.width, c.mask.height), x = t.getContext('2d');
      if (c.checker) { x.drawImage(E.src.proxy, 0, 0); x.globalCompositeOperation = 'destination-in'; x.drawImage(m, 0, 0); }
      else { x.drawImage(m, 0, 0); x.globalCompositeOperation = 'source-in'; x.fillStyle = 'rgba(200,245,61,.5)'; x.fillRect(0, 0, t.width, t.height); }
      c.ui = t; c.uiVer = c.ver; c.uiChecker = c.checker;
    }
    if (c.uiChecker !== c.checker) { c.uiVer = -1; return drawCutUI(); }
    const A = M.mul(P3.jac(E.P.base, E.src.w / 2, E.src.h / 2), M.S(E.src.w / c.mask.width, E.src.h / c.mask.height));
    uctx.save();
    if (c.checker) {
      const s = Math.max(8, Math.round(I.w / 40)); uctx.fillStyle = '#fff'; uctx.fillRect(I.x, I.y, I.w, I.h); uctx.fillStyle = '#ccc';
      for (let y = 0; y < I.h; y += s) for (let x = ((y / s) % 2) * s; x < I.w; x += 2 * s) uctx.fillRect(I.x + x, I.y + y, Math.min(s, I.w - x), Math.min(s, I.h - y));
    }
    uctx.setTransform(...A); uctx.drawImage(c.ui, 0, 0); uctx.restore();
    if (gm && gm.mode === 'cquick' && gm.pts.length > 1) {
      uctx.save(); uctx.strokeStyle = 'rgba(255,255,255,.8)'; uctx.lineWidth = 3; uctx.lineCap = 'round'; uctx.beginPath();
      gm.pts.forEach(([u, v], i) => { const [x, y] = P3.apply(E.P.base, u * E.src.w, v * E.src.h); if (i) uctx.lineTo(x, y); else uctx.moveTo(x, y); }); uctx.stroke(); uctx.restore();
    }
  }
  // Подсказки удаления на фото: выделение палочкой, источник штампа, контур заплатки, рамка мозаики
  function drawEraseUI(k) {
    const toC = ([u, v]) => P3.apply(E.P.base, u * E.src.w, v * E.src.h), I = E.P.F.I;
    if (E.rmMode === 'wand' && E.rmSel) uctx.drawImage(E.rmSel.canvas, I.x, I.y, I.w, I.h);
    const cross = (p, col) => { uctx.save(); uctx.strokeStyle = col; uctx.lineWidth = 2 * k; uctx.beginPath(); uctx.arc(p[0], p[1], 14 * k, 0, 7); uctx.moveTo(p[0] - 20 * k, p[1]); uctx.lineTo(p[0] + 20 * k, p[1]); uctx.moveTo(p[0], p[1] - 20 * k); uctx.lineTo(p[0], p[1] + 20 * k); uctx.stroke(); uctx.restore(); };
    if (E.rmMode === 'stamp' && E.stampSrc) cross(toC(E.stampSrc), '#c8f53d');
    const pl = (pts, col, dash) => { uctx.save(); uctx.strokeStyle = col; uctx.lineWidth = 2 * k; uctx.setLineDash(dash ? [8 * k, 6 * k] : []); uctx.beginPath(); pts.forEach((q, i) => { const [x, y] = toC(q); if (i) uctx.lineTo(x, y); else uctx.moveTo(x, y); }); uctx.closePath(); uctx.stroke(); uctx.restore(); };
    if (E.rmMode === 'patch' && gm && gm.mode === 'lasso') pl(gm.pts, '#c8f53d', false);
    if (E.rmMode === 'patch' && E.patch) { pl(E.patch.poly, '#c8f53d', true); if (E.patch.d[0] || E.patch.d[1]) pl(E.patch.poly.map(([u, v]) => [u + E.patch.d[0], v + E.patch.d[1]]), '#ffffff', true); }
    if (E.rmMode === 'mosaic' && E.mosRect) { const { a, b } = E.mosRect; uctx.save(); uctx.strokeStyle = '#c8f53d'; uctx.lineWidth = 2 * k; uctx.setLineDash([8 * k, 6 * k]); uctx.strokeRect(Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1])); uctx.restore(); }
    if (E.rmMode === 'mosaic' && gm && gm.mode === 'mstroke') { uctx.save(); uctx.strokeStyle = 'rgba(200,245,61,.45)'; uctx.lineCap = uctx.lineJoin = 'round'; const long = Math.max(E.src.w, E.src.h), j = P3.jac(E.P.base, E.src.w / 2, E.src.h / 2), ks = Math.sqrt(Math.abs(j[0] * j[3] - j[1] * j[2])); uctx.lineWidth = gm.st.w * long * ks; uctx.beginPath(); gm.st.pts.forEach((q, i) => { const [x, y] = toC(q); if (i) uctx.lineTo(x, y); else uctx.moveTo(x, y); }); uctx.stroke(); uctx.restore(); }
  }
  function fitStage() {
    const cw = view.width, ch = view.height; if (!cw) return;
    const W = stage.clientWidth, H = stage.clientHeight, aw = W - (E.tab === 'reshape' ? 44 : 16), ah = H - 16; // в Пластике по бокам поле: предмет уводят пальцем за край
    let s = Math.min(aw / cw, ah / ch), mb = 0;
    // Кнопки на фото («Слои» слева, шторка и глаз справа): если фото заходит под них — поднимаем фото над ними
    // или сужаем между ними, когда это стоит не больше 10 % размера; иначе кнопки бледнеют, пока палец ведёт по фото
    const ol = $('.ovl.l', stage), or = $('.ovl.r', stage);
    if (ol && or && ol.offsetWidth) {
      const zh = Math.max(ol.offsetHeight, or.offsetHeight) + 12, zl = ol.offsetLeft + ol.offsetWidth + 4, zr = W - or.offsetLeft + 4;
      const pw = cw * s, x0 = (W - pw) / 2;
      if ((H + ch * s) / 2 > H - zh && (x0 < zl || x0 + pw > W - zr)) {
        const s1 = Math.min(aw / cw, (H - zh - 8) / ch), s2 = Math.min((W - 2 * Math.max(zl, zr)) / cw, ah / ch), sb = Math.max(s1, s2);
        if (sb >= s * 0.9) { if (s1 >= s2) mb = Math.max(0, ch * s1 + 2 * zh - H); s = sb; }
      }
    }
    wrap.style.width = Math.max(10, cw * s) + 'px'; wrap.style.height = Math.max(10, ch * s) + 'px'; wrap.style.marginBottom = mb ? mb + 'px' : '';
    applyView();
  }
  function applyView() { const v = E.view; wrap.style.transform = v.z === 1 && !v.x && !v.y ? '' : `translate(${v.x}px,${v.y}px) scale(${v.z})`; }
  new ResizeObserver(() => fitStage()).observe(stage);

  // координаты
  const toCanvas = (cx, cy) => { const r = view.getBoundingClientRect(); return [((cx - r.left) * view.width) / r.width, ((cy - r.top) * view.height) / r.height]; };
  const canvasToSrc = (x, y) => P3.apply(P3.inv(E.P.base), x, y);
  // px холста → доли кадра G (для источников света)
  const canvasToG = (x, y) => [(x - E.P.F.I.x) / E.P.F.I.w, (y - E.P.F.I.y) / E.P.F.I.h];
  const srcNorm = (x, y) => [x / E.src.w, y / E.src.h];
  // Доля длинной стороны кадра → доля длинной стороны исходника (толщины кистей, размер текста)
  function frameRelToSrc(rel) { const info = E.P.S.info; return (rel * Math.max(info.gw, info.gh)) / info.sc / Math.max(E.src.w, E.src.h); }
  // Точка мазка удаления. Под перспективой запоминаем, во сколько раз крупнее среднего это место сейчас: тогда стирается ровно
  // закрашенное, а если перспективу потом поменять — мазок меняется вместе с предметом (strokes в core/heal.js).
  const rmPt = (u, v) => { const i = E.P.S.info; [u, v] = rp([u, v]); return i.persp ? [u, v, +(P3.stretch(i.F, u * E.src.w, v * E.src.h) / i.sc).toFixed(3)] : [u, v]; };
  // Толщина кисти → доля длинной стороны исходника. На экране кисть одинакова при любом увеличении: приблизили фото — она тоньше
  const bw = (rel) => +(frameRelToSrc(rel) / E.view.z).toFixed(6);
  // Точка мазка: 5 знаков хватает и для 48 Мп, а история и черновик втрое короче
  const rp = ([u, v]) => [+u.toFixed(5), +v.toFixed(5)];
  function centerSrcNorm() { const info = E.P.S.info; const [x, y] = P3.apply(info.Finv, info.gw / 2, info.gh / 2); return srcNorm(x, y); }

  /* ================= вкладки и панели ================= */
  const sl = (label, key, min, max, val, extra = '') => `<label class="sl"><span>${label}</span><input type="range" data-in="${key}" min="${min}" max="${max}" value="${Math.round(val)}" ${extra}><b>${Math.round(val)}</b></label>`;
  // ряд цветов + свой цвет (системная палитра)
  const swatchesC = (list, curv, act) => `<div class="scroll">${list.map((c) => `<button class="sw ${c === curv ? 'on' : ''}" style="background:${c}" data-act="${act}" data-v="${c}"></button>`).join('')}<label class="sw cust ${curv && !list.includes(curv) ? 'on' : ''}" style="background:${curv && !list.includes(curv) ? curv : 'conic-gradient(red,yellow,lime,cyan,blue,magenta,red)'}" aria-label="Свой цвет"><input type="color" data-cin="${act}" value="${curv && /^#[0-9a-f]{6}$/i.test(curv) ? curv : '#ff8800'}"></label></div>`;
  const swatches = (list, curv, act) => `<div class="scroll">${list.map((c) => `<button class="sw ${c === curv ? 'on' : ''}" style="background:${c}" data-act="${act}" data-v="${c}"></button>`).join('')}</div>`;
  // Черновик теперь применяется общей кнопкой ✓ внизу, отменяется ✕ — отдельные кнопки в панелях не нужны
  const pendbar = () => '';
  const opOf = (d, type) => d.ops.find((o) => o.type === type);
  // Ряд разделов инструмента и ряд параметров со значениями
  const segs = (list, curv, act) => `<div class="segs">${list.map(([k, n]) => `<button class="sg ${curv === k ? 'on' : ''}" data-act="${act}" data-v="${k}">${n}</button>`).join('')}</div>`;
  const fmtV = (v) => { const r = Math.round(v * 100); return r > 0 ? '+' + r : String(r); };
  // Значок параметра; у образов ретуши — их цвета (помада и румяна)
  const picon = (k, act) => {
    const L = act === 'rtlook' && PXRetouch.LOOK[k]; if (L) { const m = L[2].mk || {}, a = (m.lipstick || {}).c || '#c98f7c', b = (m.blush || m.shadow || m.highlight || m.contour || m.tone || {}).c || a; return `<b class="lk" style="background:linear-gradient(135deg,${b} 50%,${a} 50%)"></b>`; }
    const d = PICONS[act + ':' + k] || PICONS[k]; return d ? svgP(d) : null;
  };
  // Перенос длинного слова в подписи (в две строки): мягкий дефис ближе к середине — между согласными или после гласной перед слогом
  const hy = (s) => s.replace(/[а-яё]{11,}/gi, (w) => {
    const V = (c) => /[аеёиоуыэюя]/i.test(c || ''), C = (c) => /[бвгджзклмнпрстфхцчшщ]/i.test(c || '');
    let at = 0, bd = 99;
    for (let i = 4; i <= w.length - 4; i++) {
      const a = w[i - 1], b = w[i], ok = C(b) && (C(a) || /[ьъй]/i.test(a) || (V(a) && V(w[i + 1])));
      if (ok && Math.abs(i - w.length / 2) < bd) { bd = Math.abs(i - w.length / 2); at = i; }
    }
    return at ? w.slice(0, at) + '\u00ad' + w.slice(at) : w;
  });
  // Круглая кнопка параметра: изменён — значение, иначе значок; badge — свой знак (✓, число, глиф), «•» — «нет знака»
  const prm = (k, name, on, val, act, badge) => { const bd = badge === '•' ? null : badge; return `<button class="prm ${on ? 'on' : ''} ${val ? 'set' : ''}" data-act="${act}" data-v="${k}"><i>${bd != null ? bd : val ? fmtV(val) : picon(k, act) || '•'}</i><span>${hy(name)}</span></button>`; };

  // Что изменено — точка на значке инструмента в сетке
  function toolTouched(id, d) {
    const c = d.color, g = d.geo;
    switch (id) {
      case 'filters': return c.filter && c.filter.id !== 'none';
      case 'adjust': return Object.keys(c.adj || {}).some((k) => c.adj[k]) || !!(c.points && c.points.length) || !!c.smart || !!(c.shine && c.shine.k) || !!c.hsl || !!c.curves || !!c.grade || !!(c.amb && c.amb.k) || !!(c.ray && c.ray.k);
      case 'crop': return g.rot || g.flipH || g.flipV || g.straighten || g.persV || g.persH || g.crop.w < 1 || g.crop.h < 1;
      case 'retouch': return !!opOf(d, 'retouch');
      case 'effects': return d.ops.some((o) => o.type === 'effect' && !o.tool);
      case 'erase': return d.ops.some((o) => o.type === 'erase' || o.type === 'clone' || (o.type === 'effect' && o.tool === 'mosaic'));
      case 'reshape': { let n = d.ops.some((o) => o.type === 'liquify' && o.strokes.length); D.walk(d.layers, (l) => { if (l.liq && l.liq.strokes && l.liq.strokes.length) n = true; }); return n; }
      case 'bg': return !!opOf(d, 'bg');
      case 'cutout': case 'overlay': case 'shapes': { const ks = { cutout: ['cut'], overlay: ['image'], shapes: ['shape'] }[id]; let n = 0; D.walk(d.layers, (l) => { if (ks.includes(l.kind)) n++; }); return n > 0; }
      case 'frame': return d.frame.type !== 'none';
      case 'back': return backHas(d, 'back');
      case 'text': case 'draw': { const kind = { text: 'text', draw: 'drawing' }[id]; let n = 0; D.walk(d.layers, (l) => { if (l.kind === kind) n++; }); return n > 0; }
    }
    return false;
  }
  const homeGrid = () => `<div class="tgrid">${TABS.map(([id, nm]) => `<button class="tl ${E.doc && toolTouched(id, E.doc) ? 'dot' : ''}" data-tab="${id}">${svg(id)}<span>${nm}</span></button>`).join('')}</div>`;

  let lastPanelTab;
  // Ряды панели с прокруткой: ключ ряда — действие его кнопок (и номер среди рядов с тем же действием)
  const panelRows = () => { const n = {}; return $$('.scroll,.segs', panel).map((s) => { const b = s.querySelector('[data-act],[data-in]'), a = b ? b.dataset.act || b.dataset.in : '-'; n[a] = (n[a] || 0) + 1; return [a + n[a], s]; }); };
  function renderPanel() {
    // при перерисовке того же инструмента сохраняем прокрутку рядов (по ключу ряда, а не по номеру — ряды могут
    // появиться и исчезнуть), чтобы выбранный параметр не «уезжал»; панель с другой шапкой — с начала
    const same = lastPanelTab === E.tab, rows0 = same ? panelRows() : [], keep = new Map(rows0.map(([k, s]) => [k, s.scrollLeft])), top = panel.scrollTop;
    const fn = E.tab && (E.back ? PANELS.back : PANELS[E.tab]);
    panel.innerHTML = fn ? fn() : homeGrid();
    panel.classList.toggle('home', !E.tab); $('#editor').dataset.tab = E.tab || '';
    $('#tbar').hidden = !E.tab; $('#t-name').textContent = E.tab ? TOOL_NAME[E.tab] || '' : '';
    const tb = $('#t-back'); tb.hidden = !E.tab || E.tab === 'back' || !(BACK[E.tab] || E.tab === 'reshape'); tb.classList.toggle('on', E.tab === 'reshape' ? E.liqTool === 'restore' : E.back);
    panelLayout();
    const rows = panelRows();
    for (const [k, s] of rows) if (keep.has(k)) s.scrollLeft = keep.get(k);
    if (same) panel.scrollTop = !rows.length || !rows0.length || rows[0][0] === rows0[0][0] ? top : 0;
    showOn(); cueAll(); // выбранное — в поле зрения, края рядов — с подсказкой
    lastPanelTab = E.tab;
    if (E.src && stage.clientHeight - 16 < wrap.offsetHeight - 0.5) fitStage(); // панель выросла — фото сразу ужимаем, не дожидаясь ResizeObserver
    if (E.tab === 'filters') drawThumbs(); if (E.tab === 'effects') drawEffThumbs(); if (E.tab === 'text') { drawTextThumbs(); if ($('#bthumbs')) drawBgThumbs(); loadPanelFonts(); } if (E.tab === 'draw') { drawBrushPrev(); loadPanelFonts(); } if (E.tab === 'templates') drawTemplateThumbs(); if ($('#curve')) initCurve();
    if (!E.tab && E.src) toolsHint(); // при первом показе сетки
    ringNew();
  }
  // Раскладка панели (только вид): главный ряд разделов закреплён сверху, вложенные ряды — вкладками,
  // несколько ползунков подряд — вкладками-названиями и одним большим ползунком, кривые — крупно поверх фото
  const sgSel = {};
  function panelLayout() {
    const k2 = [...panel.children].slice(0, 2);
    const head = k2.find((el) => el.matches('.segs')) || k2.find((el) => el.matches('.scroll') && !el.querySelector('.prm,.thumb,.sw'));
    if (head) head.classList.add('head');
    for (const s of $$('.segs', panel)) if (s !== head) s.classList.add('sub');
    for (const box of $$('.pp', panel)) {
      const ls = $$(':scope > label.sl', box); if (ls.length < 2 || box.classList.contains('two')) continue; // two — «Размер» и «Сила» кисти видны вместе
      const key = E.tab + '|' + ls.map((l) => l.querySelector('input').dataset.in).join(','), i = Math.min(sgSel[key] || 0, ls.length - 1);
      const row = document.createElement('div'); row.className = 'sgt'; row.dataset.sg = key;
      row.innerHTML = ls.map((l, j) => `<button class="${j === i ? 'on' : ''}" data-sgi="${j}">${l.firstElementChild.innerHTML}<b>${l.lastElementChild.textContent}</b></button>`).join('');
      ls.forEach((l, j) => l.classList.toggle('off', j !== i));
      box.classList.add('sgrp'); box.insertBefore(row, ls[0]);
      for (const n of $$(':scope > .note', box)) if (n.compareDocumentPosition(row) & 4) box.appendChild(n); // подсказка — под ползунком, ползунок важнее
    }
    let cb = $('#cbox', stage); const cv = $('#curve', panel);
    if (cv && !cb) { cb = document.createElement('div'); cb.id = 'cbox'; cb.className = 'ovl cbox'; stage.appendChild(cb); }
    if (cb) { cb.replaceChildren(...(cv ? [cv] : [])); cb.hidden = !cv; }
  }
  // Выбранный раздел/параметр всегда виден целиком (не за краем ряда и не под растворённым краем)
  function showOn() {
    for (const row of $$('.segs,.scroll,.sgt', panel)) {
      const ons = $$(':scope > .on', row), on = ons[ons.length - 1]; if (!on || row.scrollWidth <= row.clientWidth) continue;
      const rr = row.getBoundingClientRect(), br = on.getBoundingClientRect();
      if (br.left < rr.left + 36) row.scrollLeft -= rr.left + 44 - br.left; else if (br.right > rr.right - 36) row.scrollLeft += br.right - rr.right + 44;
    }
  }
  // Подсказки прокрутки: растворённый край у рядов, которые листаются, и низ панели, если ниже есть ещё
  function cue(el) {
    if (el === panel) return panel.classList.toggle('more', panel.scrollTop + panel.clientHeight < panel.scrollHeight - 12);
    el.classList.toggle('fl', el.scrollLeft > 2); el.classList.toggle('fr', el.scrollLeft + el.clientWidth < el.scrollWidth - 2);
  }
  function cueAll() { for (const el of $$('.segs,.scroll,.sgt', panel)) cue(el); cue(panel); }
  panel.addEventListener('scroll', (e) => { const t = e.target; if (t === panel || (t.matches && t.matches('.segs,.scroll,.sgt'))) cue(t); }, true);
  // вкладки группы ползунков: показать выбранный ползунок (без перерисовки панели); значение на вкладке — следом за ползунком
  panel.addEventListener('click', (e) => {
    const b = e.target.closest('[data-sgi]'); if (!b) return;
    const row = b.parentElement, box = row.parentElement, i = +b.dataset.sgi; sgSel[row.dataset.sg] = i;
    $$(':scope > button', row).forEach((x, j) => x.classList.toggle('on', j === i));
    $$(':scope > label.sl', box).forEach((l, j) => l.classList.toggle('off', j !== i));
  });
  panel.addEventListener('input', (e) => {
    const l = e.target.closest && e.target.closest('label.sl'), box = l && l.parentElement; if (!box || !box.classList.contains('sgrp')) return;
    const b = $(`.sgt [data-sgi="${$$(':scope > label.sl', box).indexOf(l)}"] b`, box); if (b) b.textContent = Math.round(+e.target.value);
  });
  // палец ведёт по фото (кисть, рамка, сдвиг) — кнопки на фото бледнеют и не загораживают; обычное касание их не трогает
  let pd0 = null;
  stage.addEventListener('pointerdown', (e) => { pd0 = e.target.closest('.ovl') ? null : [e.clientX, e.clientY]; }, true);
  stage.addEventListener('pointermove', (e) => { if (pd0 && Math.hypot(e.clientX - pd0[0], e.clientY - pd0[1]) > 6) $('#editor').classList.add('painting'); }, true);
  const pUp = () => { pd0 = null; $('#editor').classList.remove('painting'); };
  window.addEventListener('pointerup', pUp); window.addEventListener('pointercancel', pUp);
  function refreshDots() { if (['adjust', 'retouch', 'quick'].includes(E.tab)) renderPanel(); }

  // Эффекты: выбранная операция стека и значения её параметров (сила 0..1, параметры — доли или целые)
  const effOp = () => (E.effDraft ? cur().ops.find((o) => o.id === E.effDraft && o.type === 'effect') || null : null);
  function effVal(op, rec, k) {
    if (k === 's') return op.s == null ? 0.6 : op.s;
    if (k === 'o') return op.opacity == null ? 1 : op.opacity;
    const q = rec.params.find((x) => x.id === k); let v = op.p && op.p[k];
    if (v == null && rec.id === 'duo' && k === 'a' && op.duo != null) v = op.duo;
    return v != null ? v : q.int ? q.def : q.def / 100;
  }
  function effShow(rec, k, v) { const q = k === 's' ? null : rec.params.find((x) => x.id === k); return q && q.int ? Math.round(v) : Math.round(v * 100); }
  // «Дата в углу»: дата съёмки из EXIF, иначе сегодня — в стиле плёночных камер
  function effDate() {
    const t = E.src && E.src.exif && E.src.exif.DateTimeOriginal, m = t && /^(\d{4}):(\d\d):(\d\d)/.exec(t), d = new Date();
    const [y, mo, da] = m ? [m[1], m[2], m[3]] : [String(d.getFullYear()), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')];
    return `'${y.slice(2)} ${mo} ${da}`;
  }
  // drag — правка ползунком: быстрый кадр в масштабе E.fxScale, полное превью — по отпусканию (effRelease) или когда палец
  // замер: через 0,5 с, а если эффект считается медленно (масштаб пришлось уменьшить) — через 1,5 с
  function effEdit(fn, drag) { setDraft((dd) => { const op = E.effDraft && dd.ops.find((o) => o.id === E.effDraft); if (op) fn(op, dd); }, drag ? { fast: E.fxScale || 0.5, hold: (E.fxScale || 0.5) < 0.5 ? 1500 : 500, measure: effMeasure } : { fast: true }); }
  // Масштаб превью при перетаскивании подбирается по времени кадра (≈ FX_FRAME мс): тяжёлым эффектам на 12 Мп — до 1/8 прокси
  const FX_FRAME = 120, FX_STEPS = [0.5, 0.35, 0.25, 0.18, 0.125];
  function effMeasure(scale, ms) { const want = scale * Math.sqrt(FX_FRAME / Math.max(1, ms)); E.fxScale = FX_STEPS.find((x) => x <= want) || FX_STEPS[FX_STEPS.length - 1]; }
  function effRelease() { if (E.draft) renderFull(); }
  // Шаг, выбранный касанием, требует маску человека («Портрет», «Человек резкий») — считаем её, даже если прошлый раз не вышло
  function effNeeds() { const op = effOp(); if (op && PX.effects.needs(op) === 'person') ensureMask(); }
  // Шрифт надписи эффекта («Дата в углу») догрузился — участки с запасным шрифтом в кэше больше не годятся
  PX.effects.onFont = () => { dropCaches(); if (E.src) render(); };

  // Кисть «Вернуть»: что возвращает в каждом инструменте. ops — шаги, color — f (фильтр), a (настройки), q («Быстрая правка») и t (шаблон), layers — виды слоёв
  const BACK = {
    back: { ops: 'all', color: 'faq', layers: 'all' }, quick: { ops: ['quick'], color: 'q' }, templates: { ops: ['tpl'], color: 't', layers: 'tpl' }, filters: { color: 'f' }, adjust: { color: 'a' },
    retouch: { ops: ['retouch', 'spot'] }, effects: { ops: ['effect'] }, erase: { ops: ['erase', 'clone', 'mosaic'] }, bg: { ops: ['bg'] },
    text: { layers: ['text', 'sticker'] }, draw: { layers: ['drawing'] }, overlay: { layers: ['image', 'cut'] }, shapes: { layers: ['shape'] },
  };
  const backOn = () => E.back || E.tab === 'back';
  const backSame = (o, B, all) => o.type === 'back' && ((all && B.ops === 'all') || JSON.stringify(o.skip) === JSON.stringify(B.ops)); // all: плитка «Вернуть» на главном экране отвечает за возвраты всех инструментов
  // deep — и слои внутри групп: у плитки «Вернуть» мазок ложится на группу целиком, а убрать надо и то, что вернули до объединения
  function backLayers(d, B, fn, deep) { if (B.layers) D.walk(d.layers, (l, p) => { if (B.layers === 'all' ? deep || !p : B.layers === 'tpl' ? l.tpl : B.layers.includes(l.kind)) fn(l); }); }
  // Есть ли уже мазки «Вернуть» этого инструмента
  function backHas(d, tab) { const B = BACK[tab]; if (!B) return false; let r = d.ops.some((o) => backSame(o, B, true)); const b = d.color.back; if (b && [...(B.color || '')].some((k) => b[k] && b[k].length)) r = true; backLayers(d, B, (l) => { if (l.back) r = true; }, true); return r; }
  // Мазок — туда, где есть что возвращать. false — здесь пока ничего не менялось
  function backAdd(d, tab, st) {
    const B = BACK[tab]; let n = 0;
    if (B.ops && d.ops.some((o) => R.skips({ skip: B.ops }, o))) {
      let op = d.ops[d.ops.length - 1]; if (!backSame(op, B)) { op = { id: D.uid('K'), type: 'back', skip: B.ops, strokes: [] }; d.ops.push(op); } op.strokes.push(st); n++;
    }
    for (const k of B.color || '') if (R.colorHas(d.color, k)) { const b = d.color.back || (d.color.back = {}); (b[k] || (b[k] = [])).push(st); n++; }
    backLayers(d, B, (l) => { (l.back || (l.back = [])).push(st); n++; }); return n > 0;
  }
  function backClear(d, tab) {
    const B = BACK[tab]; d.ops = d.ops.filter((o) => !backSame(o, B, true)); if (d.color.back) { for (const k of B.color || '') delete d.color.back[k]; if (!Object.keys(d.color.back).length) delete d.color.back; } backLayers(d, B, (l) => { delete l.back; }, true);
  }

  const PANELS = {
    back() {
      const home = E.tab === 'back', has = backHas(cur(), E.tab);
      return `<div class="pp two">${sl('Размер', 'backsize', 1, 50, E.backSize * 100)}${sl('Сила', 'backk', 5, 100, E.backK * 100)}</div>
      <div class="pp acts"><button class="chip" data-act="back-clear" ${has ? '' : 'disabled'}>Убрать все возвраты</button>${home ? '' : '<button class="chip on" data-act="back-off">Готово</button>'}</div>
      <p class="note pp">${home ? 'Проведите по фото — там вернётся исходный снимок. Остальное останется с правками.' : `Проведите по фото — там станет как до инструмента «${TOOL_NAME[E.tab]}». Остальное не изменится.`}</p>`;
    },
    // Быстрая правка: касание пункта — выбрать его (и включить, если выключен); повторное касание выбранного — выключить.
    // Внизу всегда «Редактировать дальше» — к сетке всех инструментов (то же, что ✓).
    quick() {
      const s = E.quickSel, tools = [['auto', 'Авто'], ['haze', 'Убрать дымку'], ['bright', 'Осветлить'], ['vivid', 'Живость'], ['face', 'Авто-ретушь']];
      const body = !s ? '<p class="note">Коснитесь пункта — он включится. Ещё раз — выключится.</p>'
        : quickOn(cur(), s) ? sl('Сила', 'q:' + s, 0, 100, quickVal(cur(), s) * 100) : `<p class="note">«${tools.find((t) => t[0] === s)[1]}» выключено — коснитесь ещё раз, чтобы включить.</p>`;
      return `<div class="scroll qrow">${tools.map(([k, n]) => prm(k, n, s === k, quickOn(cur(), k), 'quick', svg(k, 22))).join('')}</div>
      <div class="pp">${body}<button class="pri wide" data-act="quick-done">Редактировать дальше</button></div>`;
    },
    crop() {
      const head = segs([['crop', 'Обрезка'], ['canvas', 'Холст']], E.cropSub || 'crop', 'cropsub');
      if (E.cropSub === 'canvas') { // холст: расширить кадр до пропорции без обрезки (то же, что «Рамки» → «Холст»)
        const fr = cur().frame, on = fr.type === 'canvas';
        return head + `<div class="scroll"><button class="chip ${on ? '' : 'on'}" data-act="cv-off">Без холста</button>${canvasChips(fr)}</div>${on ? canvasOpts(fr) : ''}
        <div class="pp">${on ? sl('Поля', 'fpct', 0, 15, fr.pct * 100) + sl('Скругление фото', 'frad', 0, 100, (fr.radius || 0) * 100) : '<p class="note">Выберите пропорцию — фото не обрежется, по краям появится фон.</p>'}</div>`;
      }
      syncRatio(); const sel = E.cratioSel, g = cur().geo;
      return head + `<div class="scroll">${RATIOS.map(([n], i) => `<button class="chip ${sel === i ? 'on' : ''}" data-act="ratio" data-v="${i}">${n}</button>`).join('')}</div>
      <div class="scroll"><button class="chip" data-act="rot-l">⟲ Влево</button><button class="chip" data-act="rot-r">⟳ Вправо</button><button class="chip" data-act="flip-h">⇋ Зеркало</button><button class="chip" data-act="flip-v">⇅ Зеркало</button><button class="chip" data-act="geo-reset">Сбросить</button></div>
      <div class="pp">${sl('Выпрямить', 'straight', -45, 45, g.straighten)}${sl('Перспектива ↕', 'persV', -100, 100, (g.persV || 0) * 100)}${sl('Перспектива ↔', 'persH', -100, 100, (g.persH || 0) * 100)}</div>`;
    },
    filters() {
      const f = cur().color.filter, ids = filterIds(E.fcat);
      return `<div class="scroll"><button class="chip ${f.id === 'none' ? 'on' : ''}" data-act="filter" data-v="none">Нет</button>
        ${filterCats().map((c) => `<button class="chip ${E.fcat === c.id ? 'on' : ''}" data-act="fcat" data-v="${c.id}">${esc(c.name)}</button>`).join('')}
        <button class="chip" data-act="fedit">✎ Править</button></div>
      <div class="scroll" id="thumbs">${ids.length ? ids.map((id) => { const x = PXFilters.get(id); return `<button class="thumb ${f.id.split('~')[0] === id ? 'on' : ''}" data-act="filter" data-v="${id}" data-lp="fav"><canvas width="1" height="1" data-fid="${id}"></canvas>${isFav(id) ? '★ ' : ''}${esc(x.name)}</button>`; }).join('')
        : `<p class="note">${E.fcat === 'fav' ? 'Долгое нажатие на фильтр добавляет его в избранное.' : 'Своих LUT пока нет — импортируйте файл .cube.'}</p>`}</div>
      ${E.fcat === 'mine' ? '<div class="pp"><button class="chip on" data-act="cube-import">＋ Импорт .cube</button></div>' : ''}
      <div class="pp">${f.id !== 'none' ? sl('Сила', 'fk', 0, 100, f.k * 100) : '<p class="note">Долгое нажатие — в избранное. Удерживайте глаз на фото, чтобы увидеть оригинал.</p>'}</div>`;
    },
    templates() {
      // лента как у фильтров: «Нет» (сбросить стиль), ★ Избранное, «Мои», категории в своём порядке, «✎ Править»
      E.tcat = ribCat('templates', E.tcat);
      const list = tplList(E.tcat), mine = (t) => t.id.startsWith('my:');
      return `<div class="scroll"><button class="chip" data-act="tpl-none">Нет</button>${ribCats('templates').map((c) => `<button class="chip ${E.tcat === c.id ? 'on' : ''}" data-act="tcat" data-v="${c.id}">${esc(c.name)}</button>`).join('')}<button class="chip" data-act="rib-edit" data-v="templates">✎ Править</button></div>
      <div class="scroll" id="tthumbs">${list.length ? list.map((t) => `<button class="thumb tpl" data-act="tpl" data-v="${t.id}" data-lp="${mine(t) ? 'mytpl' : 'tfav'}"><canvas width="1" height="1" data-tid="${t.id}"></canvas>${!mine(t) && ribFav('templates', t.id) ? '★ ' : ''}${esc(t.name)}${mine(t) ? `<i class="tmore" role="button" data-act="mytpl" data-v="${t.id}" aria-label="Переименовать или удалить">⋯</i>` : ''}</button>`).join('')
        : '<p class="note">Сохраните свои правки как шаблон — кнопка ниже. ⋯ на своём шаблоне — переименовать или удалить.</p>'}</div>
      ${E.tcat === 'mine' && list.length ? '<p class="note pp">⋯ или долгое нажатие — переименовать или удалить.</p>' : E.tcat !== 'mine' && E.tcat !== 'fav' ? '<p class="note pp">Долгое нажатие на шаблон — в избранное.</p>' : ''}
      <div class="scroll"><button class="chip" data-act="tpl-save">＋ Сохранить как шаблон</button><button class="chip" data-act="clip-copy">Копировать правки</button><button class="chip" data-act="clip-paste" ${E.clip ? '' : 'disabled'}>Вставить правки</button></div>`;
    },
    adjust() {
      const d = cur(), c = d.color, grp = ADJ_GROUPS.find((x) => x[0] === E.adjGroup);
      const groups = segs(ADJ_GROUPS.map(([k, n]) => [k, n]), E.adjGroup, 'adjgrp');
      if (grp[2]) {
        const keys = grp[2], a = keys.find((x) => x[0] === E.adjKey) || keys[0];
        let extra = '';
        if (a[0] === 'grain') extra = sl('Размер зерна', 'a:grainSize', 0, 100, (c.adj.grainSize || 0) * 100) + `<div class="row"><button class="chip ${c.adj.grainColor ? 'on' : ''}" data-act="graincol">Цветное зерно</button></div>`;
        if (a[0] === 'canvasTex') extra = sl('Масштаб', 'a:canvasScale', 0, 100, (c.adj.canvasScale || 0) * 100);
        if (a[0] === 'leaks') extra = sl('Оттенок', 'a:leakHue', 0, 100, (c.adj.leakHue || 0) * 100);
        if (a[0] === 'vignette') extra = sl('Размер', 'a:vigSize', 0, 100, (c.adj.vigSize == null ? 0.5 : c.adj.vigSize) * 100) + sl('Мягкость', 'a:vigSoft', 0, 100, (c.adj.vigSoft == null ? 0.5 : c.adj.vigSoft) * 100);
        if (a[0] === 'amb') { const soft = !!(c.amb && c.amb.mode === 'soft'); extra = sl('Размер', 'x:amb.size', 0, 100, ((c.amb && c.amb.size) == null ? 0.5 : c.amb.size) * 100) + `<div class="row"><button class="chip ${soft ? '' : 'on'}" data-act="ambmode" data-v="screen">Экран</button><button class="chip ${soft ? 'on' : ''}" data-act="ambmode" data-v="soft">Мягкий свет</button></div>` + swatches(LIGHT_COLORS, (c.amb && c.amb.color) || LIGHT_COLORS[1], 'ambcol') + '<p class="note">Коснитесь фото, чтобы поставить источник света.</p>'; }
        if (a[0] === 'ray') extra = sl('Длина', 'x:ray.len', 0, 100, ((c.ray && c.ray.len) == null ? 0.5 : c.ray.len) * 100) + swatches(LIGHT_COLORS, (c.ray && c.ray.color) || LIGHT_COLORS[0], 'raycol') + '<p class="note">Коснитесь фото, чтобы указать, откуда идут лучи.</p>';
        const main = sl(a[1], 'a:' + a[0], a[2], a[3], adjVal(c, a[0]) * 100).replace('class="sl"', 'class="sl big"');
        // «Авто» и «Сбросить всё» — первыми в ряду параметров, всегда на виду
        const acts = E.adjGroup === 'basic' ? `<button class="prm pa" data-act="autoenh"><i>${svg('auto', 22)}</i><span>Авто</span></button><button class="prm pa" data-act="adjreset"><i>${svgP(PICONS.reset)}</i><span>Сбросить всё</span></button><i class="psep"></i>` : '';
        return groups + `<div class="scroll">${acts}${keys.map(([k, n]) => prm(k, n, a[0] === k, adjVal(c, k), 'adjkey')).join('')}</div>
        <div class="pp">${main}${extra}</div>`;
      }
      if (E.adjGroup === 'visual') {
        const tools = [['points', 'Выборочная'], ['smart', 'Умная'], ['shine', 'Сияние'], ['face', 'Улучшить лицо']];
        let body = '';
        if (E.visTool === 'points') {
          const pts = c.points || [], p = pts[E.ptSel];
          body = `<p class="note">Коснитесь фото, чтобы добавить точку (до 8). Тяните точку, чтобы сдвинуть. Точек: ${pts.length}.</p>` + (p ? sl('Радиус', 'pt:r', 3, 60, p.r * 100) + sl('Яркость', 'pt:b', -100, 100, (p.b || 0) * 100) + sl('Контраст', 'pt:c', -100, 100, (p.c || 0) * 100) +
            sl('Насыщенность', 'pt:s', -100, 100, (p.s || 0) * 100) + sl('Тепло', 'pt:w', -100, 100, (p.w || 0) * 100) + sl('Структура', 'pt:st', -100, 100, (p.st || 0) * 100) + '<button class="chip" data-act="pt-del">Удалить точку</button>' : '');
        } else if (E.visTool === 'smart') {
          const sm = c.smart || {};
          body = `<div class="row">${[['levels', 'Уровни'], ['wb', 'Баланс белого'], ['local', 'Локальный контраст']].map(([k, n]) => `<button class="chip ${sm.mode === k ? 'on' : ''}" data-act="smart" data-v="${k}">${n}</button>`).join('')}${sm.mode ? '<button class="chip" data-act="smart-off">Выкл</button>' : ''}</div>` + (sm.mode ? sl('Сила', 'x:smart.k', 0, 100, (sm.k == null ? 1 : sm.k) * 100) : '');
        } else if (E.visTool === 'shine') {
          const sh = c.shine || {};
          body = sl('Сила', 'x:shine.k', 0, 100, (sh.k || 0) * 100) + sl('Порог', 'x:shine.thr', 0, 100, (sh.thr == null ? 0.5 : sh.thr) * 100) + sl('Радиус', 'x:shine.rad', 0, 100, (sh.rad == null ? 0.4 : sh.rad) * 100) + sl('Холодное ↔ тёплое', 'x:shine.warm', -100, 100, (sh.warm || 0) * 100);
        } else {
          // «Улучшить лицо» — это «Авто» ретуши у всех лиц: сила и выключение прямо здесь
          const fa = faceAuto(d);
          body = fa ? sl('Сила', 'fenh', 0, 100, fa * 100) + '<div class="row"><button class="chip" data-act="face-off">Выключить</button></div><p class="note">Сглаживание кожи, осветление глаз и чёткость по маске лица. Подробнее — «Ретушь» → «Авто».</p>'
            : '<p class="note">Лёгкое сглаживание кожи, осветление глаз и чёткость по маске лица.</p><button class="chip on" data-act="face-enh">Улучшить лицо</button>';
        }
        const fa = faceAuto(d), visOn = { points: (c.points || []).length ? '' + c.points.length : null, smart: c.smart ? '✓' : null, shine: c.shine && c.shine.k ? fmtV(c.shine.k) : null, face: fa ? fmtV(fa) : null };
        return groups + `<div class="scroll">${tools.map(([k, n]) => prm(k, n, E.visTool === k, visOn[k] ? 1 : 0, 'vistool', visOn[k] || '•')).join('')}</div><div class="pp">${body}</div>`;
      }
      // Цвет
      const tools = [['hsl', 'HSL'], ['curves', 'Кривые'], ['grade', 'Цветокоррекция'], ['wb', 'Баланс белого']];
      let body = '';
      if (E.colTool === 'hsl') {
        const key = HSL_SW[E.hslSel][0], v = (c.hsl && c.hsl[key]) || [0, 0, 0];
        body = `<div class="scroll" style="padding:0 0 6px">${HSL_SW.map(([k, col], i) => `<button class="sw ${E.hslSel === i ? 'on' : ''}" style="background:${col}" data-act="hslsel" data-v="${i}"></button>`).join('')}</div>` + sl('Тон', 'hsl:0', -100, 100, v[0] * 100) + sl('Насыщенность', 'hsl:1', -100, 100, v[1] * 100) + sl('Яркость', 'hsl:2', -100, 100, v[2] * 100);
      } else if (E.colTool === 'curves') {
        body = `<div class="row">${[['rgb', 'RGB'], ['r', 'R'], ['g', 'G'], ['b', 'B']].map(([k, n]) => `<button class="chip ${E.curveCh === k ? 'on' : ''}" data-act="curvech" data-v="${k}">${n}</button>`).join('')}<button class="chip" data-act="curve-reset">Сбросить</button></div>
        <canvas id="curve" width="600" height="360"></canvas><p class="note">Коснитесь, чтобы добавить точку; тяните; двойной тап — удалить.</p>`;
      } else if (E.colTool === 'grade') {
        const z = (c.grade && c.grade[E.gradeZone]) || {};
        body = `<div class="row">${[['sh', 'Тени'], ['mid', 'Средние'], ['hi', 'Света']].map(([k, n]) => `<button class="chip ${E.gradeZone === k ? 'on' : ''}" data-act="gradez" data-v="${k}">${n}</button>`).join('')}</div>` + sl('Оттенок', 'grade:h', 0, 360, (z.h || 0) * 360, 'class="hue"') + sl('Насыщенность', 'grade:s', 0, 100, (z.s || 0) * 100) + sl('Яркость', 'grade:l', -100, 100, (z.l || 0) * 100);
      } else body = `<p class="note">Нажмите «Пипетка» и коснитесь на фото того, что должно быть белым или серым.</p><button class="chip ${E.adjMode === 'wb' ? 'on' : ''}" data-act="wb-pick">Пипетка</button>`;
      const colOn = { hsl: !!c.hsl, curves: !!c.curves, grade: !!c.grade, wb: false };
      return groups + `<div class="scroll">${tools.map(([k, n]) => prm(k, n, E.colTool === k, colOn[k] ? 1 : 0, 'coltool', colOn[k] ? '✓' : '•')).join('')}</div><div class="pp">${body}</div>`;
    },
    retouch() {
      const RT = PXRetouch, seg = E.rtSeg, nf = (E.an.faces || []).length;
      const head = segs([['looks', 'Образы'], ['auto', 'Авто'], ['face', 'Лицо'], ['makeup', 'Макияж'], ['brush', 'Кисть'], ['body', 'Тело']], seg, 'rtseg');
      const op = rtRead(cur()), foot = (x) => `<div class="row pp">${x}${op.has ? '<button class="chip" data-act="retouch-off">Убрать ретушь</button>' : ''}</div>`;
      if (seg === 'brush') {
        const b = E.rtBrush, n = op.strokes.length;
        const tips = { smooth: 'Проведите по коже — сгладит, сохранив текстуру.', spot: 'Коснитесь прыща или пятна — исчезнет.', wrinkle: 'Проведите по морщинам.', bags: 'Проведите под глазами.', shine: 'Проведите по блестящим местам.', teeth: 'Проведите по зубам.', eyes: 'Проведите по глазам.', tan: 'Проведите по коже — добавит загар или тон.', erase: 'Проведите там, где ретушь кистью не нужна.' };
        return head + `<div class="scroll">${RT.BRUSH.map(([k, nm]) => prm(k, nm, b.m === k, 0, 'rtbm', '•')).join('')}</div>
        <div class="pp two">${sl('Размер', 'rt:bsize', 2, 60, b.size * 200)}${b.m !== 'spot' && b.m !== 'erase' ? sl('Сила', 'rt:bk', 5, 100, b.k * 100) : ''}</div>
        ${b.m === 'tan' ? swatchesC(RT.MK.tone[2].map((x) => x[1]), b.c, 'rtbc') : ''}
        <p class="note pp">${tips[b.m]}</p>` + foot(n ? `<button class="chip" data-act="rtbclear">Стереть мазки (${n})</button>` : '');
      }
      if (seg === 'body') {
        if (E.poseBusy) return head + '<p class="note pp">Ищу фигуру…</p>';
        if (E.poseErr) return head + `<div class="pp"><p class="note">Не удалось запустить модель фигуры: ${esc(E.poseErr)}</p><button class="chip" data-act="pose-retry">Повторить</button></div>`;
        if (E.an.poses === undefined) return head + '<div class="pp"><button class="chip on" data-act="pose-retry">Найти фигуру</button></div>';
        const ps = E.an.poses; if (!ps.length) return head + '<p class="note pp">Фигура не найдена. Нужен человек в полный рост или по пояс.</p>' + foot('');
        const bi = Math.min(E.rtBody, ps.length - 1), Q = ps[bi].map((q) => [q.x, q.y, q.v]), bd = op.bodies[bi] || {};
        const key = RT.BODY.some((x) => x[0] === E.rtBk) ? E.rtBk : 'waist', nm = RT.BODY.find((x) => x[0] === key)[1], okk = RT.poseOk(Q, key);
        return head + (ps.length > 1 ? `<div class="scroll">${ps.map((_, i) => `<button class="chip ${i === bi ? 'on' : ''}" data-act="rtbody" data-v="${i}">Человек ${i + 1}</button>`).join('')}</div>` : '')
          + `<div class="scroll">${RT.BODY.map(([k, n]) => prm(k, n, key === k, bd[k] || 0, 'rtbk', RT.poseOk(Q, k) ? undefined : '—')).join('')}</div>
          <div class="pp">${okk ? sl(nm, 'rt:b:' + key, -100, 100, (bd[key] || 0) * 100).replace('class="sl"', 'class="sl big"') : '<p class="note">Эта часть тела плохо видна на фото — настройка недоступна.</p>'}</div>`
          + (ps.length > 1 ? '<p class="note pp">Коснитесь человека на фото, чтобы выбрать.</p>' : '') + foot(`<button class="chip" data-act="rtbodyreset">Сбросить фигуру</button>`);
      }
      if (E.facesBusy) return head + `<p class="note pp">Ищу лица…</p>`;
      if (E.faceErr) return head + `<div class="pp"><p class="note">Не удалось запустить модель лица: ${esc(E.faceErr)}</p><button class="chip" data-act="faces-retry">Повторить</button></div>`;
      if (E.an.faces === undefined) return head + `<div class="pp"><button class="chip on" data-act="faces-retry">Найти лица</button></div>`;
      if (!nf) return head + `<p class="note pp">Лицо не найдено. Лучше всего работает с лицом крупным планом. Кисть и «Тело» работают и без лица.</p>`;
      const fi = Math.min(E.rtFace, nf - 1), p = op.per[fi] || {}, ef = RT.eff(p);
      const faceRow = nf > 1 ? `<div class="scroll"><button class="chip ${E.rtAll ? 'on' : ''}" data-act="rtall">Все лица</button>${E.an.faces.map((_, i) => `<button class="chip ${!E.rtAll && i === fi ? 'on' : ''}" data-act="rtface" data-v="${i}">Лицо ${i + 1}${RT.used(op.per[i]) ? ' •' : ''}</button>`).join('')}</div>` : '';
      const big = (h) => h.replace('class="sl"', 'class="sl big"');
      let body = '';
      if (seg === 'looks') {
        const lk = p.look && RT.LOOK[p.look.id] ? p.look : null;
        body = `<div class="scroll">${prm('none', 'Нет', !lk, 0, 'rtlook', '∅')}${RT.LOOKS.map(([k, n]) => prm(k, n, lk && lk.id === k, lk && lk.id === k ? lk.k : 0, 'rtlook')).join('')}</div>
        <div class="pp">${lk ? big(sl('Сила образа', 'rt:lookk', 0, 100, lk.k * 100)) : '<p class="note">Образ — готовое сочетание ретуши и макияжа. Детали можно донастроить в «Лицо» и «Макияж».</p>'}</div>`;
      } else if (seg === 'auto') {
        const list = [['auto', 'Авто-ретушь']].concat(RT.TOUCH), key = list.some((x) => x[0] === E.rtAuto) ? E.rtAuto : 'auto', nm = list.find((x) => x[0] === key)[1];
        body = `<div class="scroll">${list.map(([k, n]) => prm(k, n, key === k, p[k] || 0, 'rtauto')).join('')}</div><div class="pp">${big(sl(nm, 'rt:' + key, 0, 100, (p[key] || 0) * 100))}</div>`;
      } else if (seg === 'face') {
        const grp = RT.FACE.find((g) => g[0] === E.rtSub) || RT.FACE[0], list = grp[2], key = list.some((x) => x[0] === E.rtFk[grp[0]]) ? E.rtFk[grp[0]] : list[0][0], nm = list.find((x) => x[0] === key)[1], bip = RT.WARP.has(key);
        body = segs(RT.FACE.map((g) => [g[0], g[1]]), grp[0], 'rtsub') + `<div class="scroll">${list.map(([k, n]) => prm(k, n, key === k, p[k] || 0, 'rtfk')).join('')}</div>
        <div class="pp">${big(sl(nm, 'rt:' + key, bip ? -100 : 0, 100, (p[key] || 0) * 100))}</div>`;
      } else if (seg === 'makeup') {
        const it = RT.MK[E.rtMk] ? E.rtMk : 'lipstick', m = RT.MK[it], cm = ef.mk[it];
        body = `<div class="scroll">${RT.MAKEUP.map(([k, n]) => prm(k, n, it === k, ef.mk[k] ? ef.mk[k].k : 0, 'rtmk')).join('')}</div>`
          + swatchesC(m[2].map((x) => x[1]), cm ? cm.c : null, 'rtmkc')
          + `<div class="pp">${cm ? big(sl(m[1] + ' — сила', 'rt:mk', 0, 100, cm.k * 100)) : '<p class="note">Выберите оттенок.</p>'}</div>`
          + (it === 'lipstick' && cm ? segs([['satin', 'Сатин'], ['matte', 'Матовая'], ['gloss', 'Глянец']], cm.finish || 'satin', 'rtfin') : '')
          + (cm ? `<div class="row pp"><button class="chip" data-act="rtmkoff">Убрать: ${m[1].toLowerCase()}</button></div>` : '');
      }
      return head + faceRow + body + (nf > 1 ? '<p class="note pp">Коснитесь лица на фото, чтобы выбрать его.</p>' : '') + foot(RT.used(p) ? '<button class="chip" data-act="rtreset">Сбросить лицо</button>' : '');
    },
    erase() {
      const modes = [['brush', 'Кисть'], ['wand', 'Палочка'], ['spot', 'Точка'], ['stamp', 'Штамп'], ['patch', 'Заплатка'], ['mosaic', 'Мозаика']];
      const n = cur().ops.filter((o) => o.type === 'erase' || o.type === 'clone' || o.tool === 'mosaic').length, m = E.rmMode;
      let h = segs(modes, m, 'rmmode') + (m === 'stamp' ? '<div class="pp two">' : '<div class="pp">');
      const size = sl('Размер', 'esize', 1, 30, E.eraseSize * 100);
      if (m === 'brush') h += `<p class="note">Закрасьте лишнее — оно исчезнет, а на его месте дорисуется фон. Два пальца — зум.</p>${size}</div>
        <div class="pp acts"><button class="chip ${E.rmNeg ? 'on' : ''}" data-act="rmneg">Ластик маски</button><button class="chip" data-act="erase-clear">Сбросить</button><button class="chip on" data-act="erase-do">Удалить</button></div>`;
      else if (m === 'wand') h += `<p class="note">Коснитесь объекта — выделится всё похожее по цвету рядом. Несколько касаний добавляют области.</p>${sl('Допуск', 'rmtol', 5, 60, E.rmTol * 100)}</div>
        <div class="pp acts"><button class="chip ${E.rmPerson ? 'on' : ''}" data-act="rmperson">Человек</button><button class="chip" data-act="rmsel-clear">Сбросить</button><button class="chip on" data-act="rmwand-do">Удалить выделенное</button></div>`;
      else if (m === 'spot') h += `<p class="note">Коснитесь пятна, прыщика или соринки — они исчезнут.</p>${size}</div>`;
      else if (m === 'stamp') h += `<p class="note">${E.stampSrc ? 'Рисуйте там, куда копировать. Долгое нажатие — новый источник.' : 'Удерживайте палец на месте-источнике, затем рисуйте, куда копировать.'}</p>${size}${sl('Мягкость', 'ssoft', 0, 100, E.stampSoft * 100)}</div>`;
      else if (m === 'patch') h += `<p class="note">${E.patch ? 'Перетащите выделение туда, откуда взять замену. Цвет по краю подстроится сам.' : 'Обведите пальцем область, которую нужно заменить.'}</p></div>
        <div class="pp acts"><button class="chip" data-act="patch-new">Новая заплатка</button></div>`;
      else {
        h += '</div>' + `<div class="scroll">${[['pixel', 'Пиксели'], ['blur', 'Размытие'], ['crystal', 'Кристаллы'], ['bars', 'Полосы']].map(([k, nm]) => `<button class="chip ${E.mosStyle === k ? 'on' : ''}" data-act="mosstyle" data-v="${k}">${nm}</button>`).join('')}</div>`
          + segs([['brush', 'Кистью'], ['rect', 'Прямоугольником']], E.mosShape, 'mosshape')
          + `<div class="pp two">${sl('Крупность', 'mos', 0, 100, E.mosS * 100)}${E.mosShape === 'brush' ? size : '<p class="note">Проведите по диагонали — получится прямоугольник.</p>'}</div>`;
      }
      if (n) h += `<p class="note pp">Правок в этом инструменте: ${n} (↶ отменяет по одной)</p>`;
      return h;
    },
    reshape() {
      const tools = [['warp', 'Сдвиг'], ['push', 'Вытолкнуть'], ['restore', 'Вернуть'], ['bloat', 'Раздуть'], ['pinch', 'Сжать'], ['twirlL', 'Вихрь', '↺'], ['twirlR', 'Вихрь', '↻'], ['freeze', 'Защита']], T = E.liqTool;
      const tips = { warp: 'Ведите по фото — место тянется за пальцем. Сила 100 — ровно за пальцем, меньше — отстаёт.', push: 'Предмет внутри пунктира едет целиком. Ведите его за край фото — он уйдёт из кадра.', restore: 'Проведите там, где нужно вернуть, — в этом месте станет как было.',
        freeze: E.liqThaw ? 'Проведите по красному, чтобы снять защиту.' : 'Закрасьте то, что нельзя задеть, — красное не сдвинется.' };
      let hasL = false; D.walk(cur().layers, (x) => { if (x.kind === 'image' || x.kind === 'cut') hasL = true; });
      if (!hasL) E.liqTarget = 'photo';
      const lay = E.liqTarget === 'layer', ls = lay ? selObj(['image', 'cut']) : null;
      const n = lay ? (ls && ls.liq ? ls.liq.strokes.length : 0) : cur().ops.some((o) => o.type === 'liquify');
      return `${hasL ? segs([['photo', 'Всё фото'], ['layer', 'Слой']], E.liqTarget, 'liqtarget') : ''}<div class="scroll">${tools.map(([k, nm, b]) => prm(k, nm, T === k, 0, 'liqtool', b)).join('')}<i class="psep"></i>${prm('', 'Сбросить всё', false, 0, 'liq-reset', '✕').replace('class="prm', `${n ? '' : 'disabled '}class="pa prm`)}</div>
      <div class="pp two">${sl('Размер', 'liqsize', 2, 70, E.liqSize * 100)}${T === 'freeze' ? `<div class="sl"><button class="chip ${E.liqThaw ? 'on' : ''}" data-act="liq-thaw">Стирать защиту</button><button class="chip" data-act="liq-thaw-all">Снять всю</button></div>` : sl('Сила', 'liqk', 1, 100, E.liqK * 100)}</div>
      <p class="note pp two2">${lay && !ls ? 'Коснитесь наложенного фото или вырезки, чтобы выбрать слой.' : (tips[T] || 'Держите палец на месте — действует, пока держите.') + (lay ? ' Меняется только выбранный слой.' : '')}</p>`;
    },
    bg() {
      const op = opOf(cur(), 'bg'), cuts = cutLayers(), sub = op ? (op.mask ? 'cut' : 'person') : E.bgSub, cat = E.bgCat;
      let h = '';
      if (cuts.length) h += `<div class="pp acts"><span class="note">Объект:</span><button class="chip ${sub === 'person' ? 'on' : ''}" data-act="bgsub" data-v="person">Человек</button><button class="chip ${sub === 'cut' ? 'on' : ''}" data-act="bgsub" data-v="cut">Вырезка</button></div>`;
      if (sub === 'person' && E.maskBusy) return h + '<p class="note pp">Ищу человека на фото…</p>';
      h += segs([['color', 'Цвет'], ['grad', 'Градиент'], ['tex', 'Текстура'], ['photo', 'Фото'], ['blur', 'Размытие'], ['none', 'Прозрачный']], cat, 'bgcat');
      if (cat === 'color') h += swatchesC(BGCOLORS, op && op.mode === 'color' ? op.fill : null, 'bgcolor');
      if (cat === 'grad') {
        const g = op && op.mode === 'grad' ? op.grad : null;
        h += `<div class="scroll">${PXBg.GRADS.map((x, i) => `<button class="sw ${g && JSON.stringify(g.colors) === JSON.stringify(x[1]) ? 'on' : ''}" style="background:${PXBg.css({ colors: x[1], angle: x[2] })}" data-act="bggrad" data-v="${i}" aria-label="${x[0]}"></button>`).join('')}</div>`;
        if (g) h += `<div class="pp acts"><span class="note">Свой:</span><label class="sw cust" style="background:${g.colors[0]}"><input type="color" data-cin="bgg0" value="${g.colors[0]}"></label><label class="sw cust" style="background:${g.colors[g.colors.length - 1]}"><input type="color" data-cin="bgg1" value="${g.colors[g.colors.length - 1]}"></label><button class="chip ${g.radial ? 'on' : ''}" data-act="bgradial">Круговой</button></div><div class="pp">${g.radial ? '' : sl('Угол', 'bgang', 0, 360, g.angle || 0)}</div>`;
      }
      if (cat === 'tex') h += `<div class="scroll" id="bthumbs">${PXBg.TEX.map((t) => `<button class="thumb ${op && op.mode === 'texture' && op.tex === t.id ? 'on' : ''}" data-act="bgtex" data-v="${t.id}"><canvas width="1" height="1" data-bid="${t.id}"></canvas>${esc(t.name)}</button>`).join('')}</div>`;
      if (cat === 'photo') h += `<div class="pp acts"><button class="chip on" data-act="bgphoto">${op && op.mode === 'photo' ? 'Другое фото' : 'Выбрать фото из галереи'}</button></div>`;
      if (cat === 'blur') h += `<div class="pp">${sl('Сила размытия', 'bgk', 0, 100, (op && op.mode === 'blur' && op.k != null ? op.k : E.bgK) * 100)}</div><div class="pp acts"><button class="chip ${op && op.mode === 'blur' ? 'on' : ''}" data-act="bgblur">Размыть только фон</button></div>`;
      if (cat === 'none') h += `<div class="pp acts"><button class="chip ${op && op.mode === 'transparent' ? 'on' : ''}" data-act="bgnone">Убрать фон</button></div><p class="note pp">Сохраняется в PNG с прозрачностью.</p>`;
      if (op && op.mode !== 'blur') {
        h += `<div class="pp">${sl('Тень под объектом', 'bgsh', 0, 100, (op.shadow || 0) * 100)}${sl('Обводка', 'bgolw', 0, 100, (op.outline ? op.outline.w : 0) / 0.02 * 100)}</div>`;
        if (op.outline && op.outline.w > 0) h += swatchesC(['#ffffff', '#000000', '#ffd43b', '#ff4d6d', '#4dabf7', '#c8f53d'], op.outline.color, 'bgolc');
      }
      if (op && !op.mask) h += `<div class="pp">${sl('Сдвиг края', 'bgsht', -100, 100, (op.shift || 0) / 0.01 * 100)}${sl('Растушёвка', 'bgfe', 0, 100, (op.feather || 0) / 0.02 * 100)}</div><p class="note pp">Точнее край человека — в «Вырезке»: «Авто», затем «Кисть +» и «Ластик».</p>`;
      if (op) h += '<div class="pp acts"><button class="chip" data-act="bg-off">Вернуть исходный фон</button></div>';
      return h;
    },
    effects() {
      const d = cur(), op = effOp(), rec = op && PX.effects.get(op.fx), stack = d.ops.filter((o) => o.type === 'effect' && !o.tool);
      // маска-кисть: панель без категорий и миниатюр — фото остаётся крупным; режим кисти действует на новые мазки
      if (op && rec && E.effMaskOn) {
        const n = op.mask ? op.mask.strokes.length : 0;
        return segs([['only', 'Только здесь'], ['erase', 'Стереть эффект']], E.effMM, 'effmm')
          + `<div class="pp">${sl('Размер', 'effbr', 1, 50, E.effBrush * 100)}<p class="note">${E.effMM === 'erase' ? 'Проведите по фото — там эффект исчезнет.' : 'Проведите по фото — эффект будет там, где закрасите.'} Два пальца — зум.</p></div>
          <div class="pp acts"><button class="chip" data-act="effmask-clear" ${n ? '' : 'disabled'}>Очистить маску</button><button class="chip on" data-act="effmask-off">Готово</button></div>`;
      }
      // лента: «Нет» (убрать все эффекты), ★ Избранное, категории в своём порядке, «✎ Править»
      E.effCat = ribCat('effects', E.effCat);
      const list = E.effCat === 'fav' ? ribPrefs('effects').favs.map((id) => PX.effects.get(id)).filter(Boolean) : PX.effects.list.filter((x) => x.cat === E.effCat);
      let h = `<div class="segs"><button class="sg" data-act="eff-none">Нет</button>${ribCats('effects').map((c) => `<button class="sg ${E.effCat === c.id ? 'on' : ''}" data-act="effcat" data-v="${c.id}">${esc(c.name)}</button>`).join('')}<button class="sg" data-act="rib-edit" data-v="effects">✎ Править</button></div>`;
      // «Фильтры» — те же LUT, что во вкладке «Фильтры», но шагом стека: между эффектами, с маской и непрозрачностью
      if (E.effCat === 'filter') {
        const cats = filterCats(), fc = (cats.find((c) => c.id === E.effFCat) || cats.find((c) => c.id === 'popular') || cats[0]).id, ids = filterIds(fc);
        h += `<div class="scroll">${cats.map((c) => `<button class="chip ${fc === c.id ? 'on' : ''}" data-act="efffcat" data-v="${c.id}">${esc(c.name)}</button>`).join('')}</div>`;
        h += `<div class="scroll" id="ethumbs">${ids.length ? ids.map((id) => `<button class="thumb ${op && op.fx === 'filter' && op.lut === id ? 'on' : ''}" data-act="efffilter" data-v="${id}"><canvas width="1" height="1" data-eid="filter:${id}"></canvas>${esc(PXFilters.get(id).name)}</button>`).join('') : '<p class="note">Своих LUT пока нет — импорт .cube во вкладке «Фильтры».</p>'}</div>`;
      } else h += `<div class="scroll" id="ethumbs">${list.map((x) => `<button class="thumb ${op && op.fx === x.id ? 'on' : ''}" data-act="eff" data-v="${x.id}" data-lp="efav"><canvas width="1" height="1" data-eid="${x.id}"></canvas>${ribFav('effects', x.id) ? '★ ' : ''}${esc(x.name)}</button>`).join('')}</div>`;
      if (op && rec) {
        // ползунки: сила, свои параметры, непрозрачность шага; переключатели (вкл/выкл) — касанием
        const keys = [['s', 'Сила']].concat(rec.params.filter((q) => !q.bool).map((q) => [q.id, q.n]), [['o', 'Непрозрачность']]);
        const k = keys.some((x) => x[0] === E.effParam) ? E.effParam : 's', hasMask = !!(op.mask && op.mask.strokes.length);
        const chip = ([id, n]) => prm(id, n, k === id, 0, 'effp', String(effShow(rec, id, effVal(op, rec, id))));
        const tog = rec.params.filter((q) => q.bool).map((q) => { const on = effVal(op, rec, q.id) > 0.5; return prm(q.id, q.n, false, on ? 1 : 0, 'efftog', on ? 'Вкл' : 'Выкл'); }).join('');
        h += `<div class="scroll">${keys.slice(0, -1).map(chip).join('')}${tog}${chip(keys[keys.length - 1])}${prm('mask', 'Маска', false, hasMask ? 1 : 0, 'effmask', svg('draw', 22))}</div>`;
        if (rec.id === 'duo' && k === 'a') {
          const pi = effVal(op, rec, 'a'), DU = PX.effects.DUO;
          h += `<div class="scroll">${DU.map((p, i) => `<button class="sw ${pi === i ? 'on' : ''}" style="background:linear-gradient(135deg,${p[0]},${p[1]})" data-act="effduo" data-v="${i}"></button>`).join('')}<button class="chip ${pi === DU.length ? 'on' : ''}" data-act="effduo" data-v="${DU.length}">Свои цвета</button></div>`;
          if (pi === DU.length) { const col = op.col || ['#1b1464', '#f9d423']; h += swatches(COLORS, col[0], 'effc0') + swatches(COLORS, col[1], 'effc1'); }
        } else {
          const q = k === 's' || k === 'o' ? { min: 0, max: 100 } : rec.params.find((x) => x.id === k), lb = k === 's' && rec.sHint ? `Сила (${rec.sHint})` : keys.find((x) => x[0] === k)[1];
          h += `<div class="pp">${sl(lb, 'effp:' + k, q.min, q.max, effShow(rec, k, effVal(op, rec, k))).replace('class="sl"', 'class="sl big"')}</div>`;
        }
      } else h += `<div class="pp"><p class="note">${E.effCat === 'filter' ? 'Фильтр здесь — шаг стека: его можно поставить до или после эффекта, закрасить маской и убавить непрозрачность.' : stack.length ? 'Коснитесь эффекта в стеке, чтобы настроить его, или выберите ещё один.' : 'Выберите эффект. Эффекты складываются в стек и применяются по порядку. Долгое нажатие на миниатюру — в избранное.'}</p></div>`;
      if (stack.length) {
        h += `<div class="scroll">${stack.map((o, i) => `<button class="chip ${op && op.id === o.id ? 'on' : ''}" data-act="effsel" data-v="${o.id}">${i + 1}. ${esc(PX.effects.title(o))}</button>`).join('')}${op ? '<button class="chip" data-act="effnew">＋ Ещё</button>' : ''}</div>`;
        if (op) h += `<div class="pp acts"><button class="chip" data-act="effmv" data-v="-1" ${stack[0].id === op.id ? 'disabled' : ''}>← Раньше</button><button class="chip" data-act="effmv" data-v="1" ${stack[stack.length - 1].id === op.id ? 'disabled' : ''}>Позже →</button><button class="chip" data-act="effdel">Удалить</button></div>`;
      }
      return h;
    },
    text() {
      const l = selObj(['text', 'sticker']);
      if (!l) return `<div class="pp acts"><button class="chip on" data-act="add-text">＋ Добавить текст</button></div>${tplGrid()}<p class="note pp">Коснитесь шаблона — появится текст в этом стиле. Коснитесь текста на фото, чтобы выбрать его. Двумя пальцами — масштаб и поворот.</p>`;
      const s = PXText.style(l), t = E.txtTab;
      let h = `<div class="pp"><textarea id="txt" data-in="txt" rows="2">${esc(s.text)}</textarea></div>`;
      h += segs([['tpl', 'Шаблоны'], ['font', 'Шрифт'], ['color', 'Цвет'], ['stroke', 'Обводка'], ['shadow', 'Тень'], ['glow', 'Свечение'], ['plate', 'Плашка'], ['format', 'Формат'], ['shape', 'Форма']], t, 'ttab');
      const pc = (v) => Math.round(v * 100);
      if (t === 'tpl') h += tplGrid();
      else if (t === 'font') {
        const cats = PXText.CATS.filter(([k]) => k !== 'user' || true), list = PXText.FONTS.filter((f) => f.cat === E.fontCat);
        h += `<div class="scroll">${cats.map(([k, n]) => `<button class="chip ${E.fontCat === k ? 'on' : ''}" data-act="tfcat" data-v="${k}">${n}</button>`).join('')}</div>`;
        h += `<div class="fgrid">${list.map((f) => `<button class="chip ${s.font === f.id ? 'on' : ''}" style="font-family:${esc(PXText.family(f.id))}" data-act="tfont" data-v="${f.id}">${esc(f.name)}</button>`).join('')}`;
        if (E.fontCat === 'user') h += `<button class="chip" data-act="font-imp">＋ Шрифт .ttf/.otf</button>${list.length && s.font.startsWith('u-') ? '<button class="chip" data-act="font-del">Удалить этот шрифт</button>' : ''}`;
        h += '</div>';
        if (E.fontCat === 'user' && !list.length) h += '<p class="note pp">Добавьте свой шрифт из «Файлов» — он сохранится на телефоне.</p>';
      } else if (t === 'color') {
        const f = s.fill;
        h += segs([['color', 'Цвет'], ['grad', 'Градиент'], ['tex', 'Текстура']], f.type, 'tfill');
        if (f.type === 'color') h += palette(f.color, 'tcolor');
        if (f.type === 'grad') {
          const g = f.colors || ['#ffffff', '#000000'];
          h += `<div class="scroll">${PXBg.GRADS.map((q, i) => `<button class="sw ${JSON.stringify(g) === JSON.stringify(q[1]) ? 'on' : ''}" style="background:${PXBg.css({ colors: q[1], angle: q[2] })}" data-act="tgrad" data-v="${i}" aria-label="${q[0]}"></button>`).join('')}</div>`;
          h += `<div class="pp acts"><span class="note">Свой:</span><label class="sw cust" style="background:${g[0]}"><input type="color" data-cin="tg0" value="${g[0]}"></label><label class="sw cust" style="background:${g[g.length - 1]}"><input type="color" data-cin="tg1" value="${g[g.length - 1]}"></label></div>`;
          h += `<div class="pp">${sl('Угол', 'tgang', 0, 360, f.angle == null ? 90 : f.angle)}</div>`;
        }
        if (f.type === 'tex') h += `<div class="scroll" id="bthumbs">${PXBg.TEX.map((q) => `<button class="thumb ${f.tex === q.id ? 'on' : ''}" data-act="ttex" data-v="${q.id}"><canvas width="1" height="1" data-bid="${q.id}"></canvas><span>${q.name}</span></button>`).join('')}</div>`;
        h += `<div class="pp">${sl('Непрозрачность', 'ovop', 0, 100, (l.opacity == null ? 1 : l.opacity) * 100)}</div>`;
      } else if (t === 'stroke') {
        h += `<div class="pp">${sl('Обводка', 'tsw', 0, 30, pc(s.stroke ? s.stroke.w : 0))}</div>`;
        if (s.stroke) h += palette(s.stroke.color, 'tscol');
        h += `<div class="pp">${sl('Вторая обводка (лейбл)', 'ts2w', 0, 30, pc(s.stroke2 ? s.stroke2.w : 0))}</div>`;
        if (s.stroke2) h += palette(s.stroke2.color, 'ts2col');
      } else if (t === 'shadow') {
        h += `<div class="pp acts"><button class="chip ${s.shadow ? 'on' : ''}" data-act="tshadow">${s.shadow ? 'Тень включена' : 'Добавить тень'}</button></div>`;
        if (s.shadow) { const q = s.shadow; h += palette(q.color, 'tshcol') + `<div class="pp">${sl('Размытие', 'tshb', 0, 60, pc(q.blur))}${sl('Смещение →', 'tshx', -40, 40, pc(q.dx))}${sl('Смещение ↓', 'tshy', -40, 40, pc(q.dy))}${sl('Непрозрачность', 'tshop', 0, 100, pc(q.op == null ? 0.6 : q.op))}</div>`; }
      } else if (t === 'glow') {
        h += `<div class="pp acts"><button class="chip ${s.glow ? 'on' : ''}" data-act="tglow">${s.glow ? 'Свечение включено' : 'Добавить свечение'}</button></div>`;
        if (s.glow) h += palette(s.glow.color, 'tglcol') + `<div class="pp">${sl('Сила', 'tglr', 2, 60, pc(s.glow.r))}</div>`;
      } else if (t === 'plate') {
        h += `<div class="pp acts"><button class="chip ${s.plate ? 'on' : ''}" data-act="tplate">${s.plate ? 'Плашка включена' : 'Добавить плашку'}</button></div>`;
        if (s.plate) { const q = s.plate; h += palette(q.color, 'tplcol') + `<div class="pp">${sl('Скругление', 'tplr', 0, 100, pc(q.radius))}${sl('Отступы', 'tplp', 0, 80, pc(q.pad))}${sl('Непрозрачность', 'tplop', 0, 100, pc(q.op == null ? 1 : q.op))}</div>`; }
      } else if (t === 'format') {
        h += `<div class="pp acts">${[['bold', '<b>Ж</b>'], ['italic', '<i>К</i>'], ['underline', '<u>Ч</u>'], ['strike', '<s>З</s>']].map(([k, n]) => `<button class="chip ${s[k] ? 'on' : ''}" data-act="tfmt" data-v="${k}">${n}</button>`).join('')}</div>`;
        h += segs([['none', 'Как есть'], ['upper', 'ВСЕ ЗАГЛАВНЫЕ'], ['lower', 'все строчные'], ['title', 'Каждое Слово']], s.tcase, 'tcase');
        h += segs([['left', '⯇ Влево'], ['center', 'По центру'], ['right', 'Вправо ⯈']], s.align, 'talign');
        h += `<div class="pp">${sl('Межбуквенный', 'tsp', -10, 80, pc(s.spacing))}${sl('Межстрочный', 'tlh', 70, 250, pc(s.lineH))}${sl('Размер', 'tsize', 10, 400, l.scale * 100)}</div>`;
      } else if (t === 'shape') {
        h += `<div class="pp">${sl('Изгиб по дуге', 'tarc', -100, 100, pc(s.arc))}</div>`;
        h += `<div class="pp acts"><button class="chip ${s.vertical ? 'on' : ''}" data-act="tvert">Вертикально</button><button class="chip ${s.depth ? 'on' : ''}" data-act="tdepth">Объём 3D</button></div>`;
        if (s.depth) h += `<div class="pp">${sl('Глубина', 'tdd', 1, 40, pc(s.depth.d))}${sl('Направление', 'tdang', 0, 360, s.depth.angle == null ? 135 : s.depth.angle)}</div>` + palette(s.depth.color || '#555555', 'tdcol');
      }
      h += `<div class="pp acts"><button class="chip" data-act="add-text">＋ Ещё текст</button><button class="chip" data-act="ov-dup">Дублировать</button><button class="chip" data-act="del">Удалить</button></div>`;
      return h;
    },
    cutout() {
      const c = cutState(), t = c.tool;
      let h = segs([['auto', 'Авто'], ['quick', 'Быстро'], ['add', 'Кисть +'], ['sub', 'Ластик']], t, 'cuttool') + '<div class="pp">';
      h += `<p class="note">${t === 'auto' ? (E.maskBusy ? 'Ищу человека на фото…' : 'Человек выделяется автоматически. Поправьте кистью или ластиком.') : t === 'quick' ? 'Коснитесь объекта или проведите по нему — выделится область похожего цвета до чётких краёв.' : t === 'add' ? 'Закрасьте, что добавить к вырезке.' : 'Сотрите лишнее из вырезки.'}</p>`;
      if (t === 'quick') h += sl('Допуск', 'cuttol', 4, 60, c.tol * 100);
      if (t === 'add' || t === 'sub') h += sl('Размер', 'cutsize', 1, 30, c.size * 100) + '</div><div class="pp">';
      h += sl('Растушёвка', 'cutfe', 0, 100, c.feather / 0.02 * 100) + sl('Сдвиг края', 'cutsh', -100, 100, c.shift / 0.01 * 100) + '</div>';
      h += `<div class="pp acts"><button class="chip ${c.checker ? 'on' : ''}" data-act="cutcheck">Шахматка</button><button class="chip" data-act="cut-reset">Сброс</button><button class="chip" data-act="cut-png" ${c.area > 0.0005 ? '' : 'disabled'}>Сохранить PNG</button></div>`;
      h += `<p class="note pp">${c.area > 0.0005 ? `Выделено ${(c.area * 100).toFixed(1)}% кадра. ✓ — вырезка станет новым слоем (двигать — в «Наложении»).` : 'Пока ничего не выделено.'}</p>`;
      return h;
    },
    overlay() {
      const l = selObj(['image', 'cut']);
      if (!l) {
        let n = 0; D.walk(cur().layers, (x) => { if (x.kind === 'image' || x.kind === 'cut') n++; });
        return `<div class="pp acts"><button class="chip on" data-act="ov-add">＋ Фото из галереи</button><button class="chip" data-act="ov-dbl">Двойная экспозиция</button></div>
        <p class="note pp">${n ? 'Коснитесь наложенного фото или вырезки, чтобы выбрать. Пальцем — двигать, двумя — масштаб и поворот.' : 'Добавьте второе фото поверх основного. «Двойная экспозиция» вписывает его в силуэт человека.'}</p>`;
      }
      if (E.ovMask) { // маска-кисть: только она, чтобы размер был перед глазами
        return `<div class="pp two">${sl('Размер', 'ovbr', 1, 50, E.ovBrush * 100)}</div><div class="pp acts"><button class="chip ${E.ovNeg ? 'on' : ''}" data-act="ov-mneg" data-v="1">Стереть</button><button class="chip ${!E.ovNeg ? 'on' : ''}" data-act="ov-mneg" data-v="0">Вернуть</button><button class="chip" data-act="ov-mclear">Сбросить маску</button><button class="chip on" data-act="ov-mask">Готово</button></div>
        <p class="note pp">Проведите по фото-слою: «Стереть» прячет его, «Вернуть» — показывает снова.</p>`;
      }
      let h = `<div class="scroll">${BLENDS.map(([k, nm]) => `<button class="chip ${(l.blend || 'source-over') === k ? 'on' : ''}" data-act="ovblend" data-v="${k}">${nm}</button>`).join('')}</div>`;
      h += `<div class="pp">${sl('Непрозрачность', 'ovop', 0, 100, (l.opacity == null ? 1 : l.opacity) * 100)}${sl('Размер', 'tsize', 5, 400, l.scale * 100)}`;
      h += '</div><div class="pp acts">';
      h += `<button class="chip" data-act="ov-flip">↔ Отразить</button>`;
      if (l.kind === 'image') h += `<button class="chip" data-act="ov-flipy">↕</button><button class="chip" data-act="ov-mask">Маска</button>`;
      if (l.kind === 'image') h += `<button class="chip ${l.clip === 'person' ? 'on' : ''}" data-act="ov-clip">В силуэт</button>`;
      if (l.kind === 'cut') h += `<button class="chip" data-act="cut-png">Сохранить PNG</button>`;
      h += `<button class="chip" data-act="ov-dup">Дублировать</button><button class="chip" data-act="del">Удалить</button><button class="chip" data-act="ov-add">＋ Фото</button></div>`;
      return h;
    },
    shapes() {
      const l = selObj(['shape']), SH = PXShapes.SHAPES;
      const glyph = { rect: '▭', round: '▢', circle: '●', ellipse: '⬭', tri: '▲', star: '★', heart: '♥', poly: '⬢', line: '╱', arrow: '➜', bubble: '💭', frame: '▣' };
      let h = `<div class="scroll">${SH.map(([k, nm]) => prm(k, nm, l && l.shape === k, 0, 'shape', glyph[k])).join('')}</div>`;
      if (!l) return h + '<p class="note pp">Выберите фигуру — она появится в центре. Пальцем — двигать, двумя — масштаб и поворот.</p>';
      const f = l.fill || { type: 'color', color: '#ffffff' };
      if (l.shape !== 'line') h += segs([['color', 'Цвет'], ['grad', 'Градиент'], ['photo', 'Фото'], ['none', 'Без заливки']], f.type, 'shfill');
      if (f.type === 'color' || l.shape === 'line') h += swatchesC(COLORS, f.color, 'shcol');
      if (f.type === 'grad' && l.shape !== 'line') h += `<div class="scroll">${PXBg.GRADS.map((g, i) => `<button class="sw ${JSON.stringify(f.colors) === JSON.stringify(g[1]) ? 'on' : ''}" style="background:${PXBg.css({ colors: g[1], angle: g[2] })}" data-act="shgrad" data-v="${i}" aria-label="${g[0]}"></button>`).join('')}</div>`;
      if (f.type === 'photo' && l.shape !== 'line') h += `<div class="pp acts"><button class="chip on" data-act="shphoto">${f.asset ? 'Другое фото' : 'Выбрать фото'}</button></div>`;
      h += '<div class="pp">';
      h += sl('Ширина', 'shw', 2, 120, l.w * 100) + sl(l.shape === 'line' ? 'Толщина' : 'Высота', 'shh', 1, 120, l.h * 100);
      if (l.shape === 'poly' || l.shape === 'star') h += sl(l.shape === 'star' ? 'Лучи' : 'Углы', 'shn', 3, 12, l.n || (l.shape === 'star' ? 5 : 6));
      if (l.shape === 'round') h += sl('Скругление', 'shr', 0, 50, (l.radius != null ? l.radius : 0.2) * 100);
      if (l.shape === 'frame') h += sl('Толщина рамки', 'sht', 2, 45, (l.thick != null ? l.thick : 0.12) * 100);
      if (l.shape !== 'line') h += sl('Обводка', 'shsw', 0, 40, (l.stroke ? l.stroke.w : 0) * 1000);
      h += sl('Непрозрачность', 'ovop', 0, 100, (l.opacity == null ? 1 : l.opacity) * 100) + '</div>';
      if (l.shape !== 'line' && l.stroke && l.stroke.w > 0) h += swatchesC(COLORS, l.stroke.color, 'shscol');
      h += `<div class="pp acts"><button class="chip ${l.shadow ? 'on' : ''}" data-act="shshadow">Тень</button><button class="chip" data-act="ov-dup">Дублировать</button><button class="chip" data-act="del">Удалить</button><button class="chip" data-act="shape-new">＋ Новая</button></div>`;
      return h;
    },
    draw() {
      const b = E.brush;
      let h = segs([['brush', 'Кисти'], ['pattern', 'Узоры'], ['text', 'Текст'], ['erase', 'Ластик']], b.kind, 'bkind');
      if (b.kind === 'brush') h += `<div class="scroll">${PXBrush.STYLES.map(([k, n]) => `<button class="bst ${b.mode === k ? 'on' : ''}" data-act="bmode" data-v="${k}"><canvas data-bprev="${k}" width="112" height="44"></canvas><span>${n}</span></button>`).join('')}</div>`;
      if (b.kind === 'pattern') {
        h += `<div class="scroll">${PXBrush.CATS.map(([k, n]) => `<button class="chip ${b.patCat === k ? 'on' : ''}" data-act="bpcat" data-v="${k}">${n}</button>`).join('')}<button class="chip ${b.tint ? 'on' : ''}" data-act="btint">Свой цвет</button></div>`;
        h += `<div class="pgrid">${PXBrush.MOTIFS.filter((m) => m[1] === b.patCat).map((m) => `<button class="pat ${b.pat === m[0] ? 'on' : ''}" data-act="bpat" data-v="${m[0]}" aria-label="${m[2]}">${PXBrush.svg(m, b.color)}</button>`).join('')}</div>`;
      }
      if (b.kind === 'text') {
        h += `<div class="scroll">${PXBrush.TEXTS.map((t) => `<button class="chip ${b.tpre === t[0] && !b.txt ? 'on' : ''}" style="font-family:${esc(PXText.family(t[3]))};color:${t[4]}" data-act="btxt" data-v="${t[0]}">${esc(t[1])}</button>`).join('')}</div>`;
        h += `<div class="pp"><input class="tin" data-in="btxtc" placeholder="Свой текст для кисти" value="${esc(b.txt)}"></div>`;
        h += `<div class="scroll">${PXText.FONTS.map((f) => `<button class="chip ${b.font === f.id ? 'on' : ''}" style="font-family:${esc(PXText.family(f.id))}" data-act="bfont" data-v="${f.id}">${esc(f.name)}</button>`).join('')}</div>`;
      }
      if (b.kind !== 'erase') h += palette(b.color, 'bcolor');
      h += `<div class="pp two">${sl('Размер', 'bsize', 1, 40, b.size * 1000)}${b.kind === 'erase' ? '' : sl('Непрозрачность', 'bop', 5, 100, b.op * 100)}</div>`;
      h += `<p class="note pp">${b.kind === 'erase' ? 'Ластик стирает нарисованное (фото не трогает).' : 'Каждый сеанс рисования — отдельный слой. Два пальца — зум, ↶ отменяет по штриху.'}</p>`;
      return h;
    },
    frame() {
      const fr = cur().frame, t = fr.type;
      const bordered = t !== 'none' && t !== 'round';
      let opts = '';
      if (t === 'canvas') opts += `<div class="scroll">${canvasChips(fr)}</div>`;
      if (t === 'canvas' || t === 'color') opts += canvasOpts(fr);
      return `<div class="scroll">${FRAMES.map(([k, n]) => `<button class="chip ${t === k ? 'on' : ''}" data-act="ftype" data-v="${k}">${n}</button>`).join('')}</div>${opts}
      <div class="pp">${bordered || t === 'round' ? sl('Ширина', 'fpct', t === 'canvas' ? 0 : 1, 15, fr.pct * 100) : ''}${t !== 'round' ? sl('Скругление фото', 'frad', 0, 100, (fr.radius || 0) * 100) : ''}</div>${E.draft ? pendbar() : ''}`;
    },
  };

  // Холст (в «Обрезке» и в «Рамках»): пропорции, заливка и цвета
  function canvasChips(fr) { return CANVAS_RATIOS.map(([n, v]) => `<button class="chip ${fr.type === 'canvas' && (fr.rname ? fr.rname === n : Math.abs((fr.ratio || 0) - v) < 1e-6) ? 'on' : ''}" data-act="fratio" data-v="${v}" data-n="${n}">${n}</button>`).join(''); }
  function canvasOpts(fr) {
    const fill = fr.fill || 'color';
    let h = `<div class="scroll">${[['color', 'Цвет'], ['grad', 'Градиент'], ['blur', 'Размытое фото']].map(([k, n]) => `<button class="chip ${fill === k ? 'on' : ''}" data-act="ffill" data-v="${k}">${n}</button>`).join('')}</div>`;
    if (fill !== 'blur') h += swatches(COLORS, fr.color, 'fcolor');
    if (fill === 'grad') h += swatches(COLORS, fr.color2, 'fcolor2');
    return h;
  }
  function drawThumbs() {
    const cvs = $$('#thumbs canvas[data-fid]'); if (!cvs.length || !E.src) return;
    if (!TR) TR = new PX.GL.Engine(U.canvas(136, 136));
    if (E.thumbsFor !== E.src) {
      const sq = U.canvas(136, 136), p = E.src.proxy, m = Math.min(p.width, p.height);
      sq.getContext('2d').drawImage(p, (p.width - m) / 2, (p.height - m) / 2, m, m, 0, 0, 136, 136);
      TR.setImage(sq); E.thumbsFor = E.src;
    }
    // готовые (из кэша) — сразу, без мигания при перерисовке панели; остальные считаем по 4 за шаг
    const put = (cv, c) => { cv.width = cv.height = 136; cv.getContext('2d').drawImage(c, 0, 0); };
    const todo = cvs.filter((cv) => { const c = E.thumbCache.get(E.src.id + '|f|' + cv.dataset.fid); if (c) put(cv, c); return !c; });
    let i = 0;
    const step = () => {
      if (E.tab !== 'filters' || U.wait(step, TR)) return;
      thumbT = performance.now();
      for (let n = 0; n < 4; n++) {
        const cv = todo[i++]; if (!cv || !cv.isConnected) return;
        const id = cv.dataset.fid, key = E.src.id + '|f|' + id;
        let c = E.thumbCache.get(key);
        if (!c) { const pr = PX.GL.colorParams({ adj: {}, filter: { id, k: 1 } }); TR.setLUT(PXFilters.lut(id), id); TR.render(pr); c = U.canvas(136, 136); c.getContext('2d').drawImage(TR.c, 0, 0); E.thumbCache.set(key, c); }
        put(cv, c);
      }
      setTimeout(step, 0);
    };
    step();
  }

  // Миниатюры эффектов — на самом фото (квадрат из центра), считаются по одной, кэшируются
  function drawEffThumbs() {
    const cvs = $$('#ethumbs canvas[data-eid]'); if (!cvs.length || !E.src) return;
    if (E.effThumbSrc !== E.src) {
      const sq = U.canvas(132, 132), p = E.src.proxy, m = Math.min(p.width, p.height);
      sq.getContext('2d').drawImage(p, (p.width - m) / 2, (p.height - m) / 2, m, m, 0, 0, 132, 132);
      E.effThumbSq = sq; E.effThumbSrc = E.src;
    }
    // готовые (из кэша) рисуем сразу — иначе при каждой перерисовке панели ряд на миг пустеет; новые — по одной за шаг
    const src = E.src, put = (cv, c) => { cv.width = cv.height = 132; cv.getContext('2d').drawImage(c, 0, 0); };
    const todo = cvs.filter((cv) => { const c = E.thumbCache.get(src.id + '|e|' + cv.dataset.eid); if (c) put(cv, c); return !c; });
    let i = 0;
    const step = () => {
      if (E.tab !== 'effects' || E.src !== src || U.wait(step)) return;
      const cv = todo[i++]; if (!cv || !cv.isConnected) return;
      const id = cv.dataset.eid, key = src.id + '|e|' + id;
      let c = E.thumbCache.get(key);
      if (!c) { const op = id.startsWith('filter:') ? { fx: 'filter', lut: id.slice(7), s: 1 } : { fx: id, s: 0.7 }; try { c = PX.effects.runSimple(E.effThumbSq, op, { key: src.id }); } catch (e) { console.error(id, e); c = E.effThumbSq; } E.thumbCache.set(key, c); }
      put(cv, c);
      setTimeout(step, 0);
    };
    step();
  }

  // t = null — сетка всех инструментов; иначе экран инструмента с ✕ и ✓ внизу
  function setTab(t) {
    t = t || null;
    if (E.tab === t && panel.innerHTML) return;
    cancelDraft(); E.erase = []; E.drawLayer = null; E.effDraft = null; E.effMaskOn = false; E.back = false; rmReset(); pipe.liqLive = null; R.dropLive(); if (E.view.z < 1) E.view = { z: 1, x: 0, y: 0 };
    if (E.liqTool === 'restore') liqPick(E.liqWas); // Пластика открывается с тем, чем двигали, а не с «Вернуть»
    if (!['text', 'overlay', 'shapes', 'reshape'].includes(t)) E.sel = null;
    E.pickColor = null;
    E.cut = null; E.ovMask = false;
    E.tab = t; E.toolStart = E.doc; E.ptSel = -1; E.cropSub = 'crop'; setAdjMode();
    if (t === 'templates') for (const k of [...E.thumbCache.keys()]) if (!k.includes('|f|') && !k.includes('|e|')) E.thumbCache.delete(k);
    if (t) dropHint('tools');
    luReset(); renderPanel(); fitStage(); render();
    if (t === 'retouch') { if (E.rtSeg === 'body') ensurePose().then(ensureFaces); else ensureFaces(); }
    if (t === 'bg') { const op = opOf(E.doc, 'bg'); E.bgSub = op && op.mask ? 'cut' : cutLayers().length ? 'cut' : 'person'; if (E.bgSub === 'person') ensureMask(); }
    if (t === 'bg' && E.bgCat === 'tex') drawBgThumbs();
  }
  /* ================= этап 7: текст, рисунок, палитра ================= */
  // Палитра: пипетка, цветовой круг, недавние, 24 готовых цвета, свой из системного выбора
  function palette(curv, act) {
    const pip = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14.5 4.5l5 5M17 2.5l4.5 4.5-3 3L14 5.5zM15 7l-9.5 9.5L4 20l3.5-1.5L17 9"/></svg>';
    const rec = E.recent.filter((c) => !PALETTE.includes(c)).slice(0, 8);
    return `<div class="scroll pal"><button class="sw pip ${E.pickColor === act ? 'on' : ''}" data-act="pick" data-v="${act}" aria-label="Пипетка">${pip}</button><button class="sw cw" data-act="wheel" data-v="${act}" aria-label="Цветовой круг"></button>`
      + rec.map((c) => `<button class="sw ${c === curv ? 'on' : ''}" style="background:${c}" data-act="${act}" data-v="${c}"></button>`).join('') + (rec.length ? '<i class="sep"></i>' : '')
      + PALETTE.map((c) => `<button class="sw ${c === curv ? 'on' : ''}" style="background:${c}" data-act="${act}" data-v="${c}"></button>`).join('')
      + `<label class="sw cust ${curv && !PALETTE.includes(curv) && !rec.includes(curv) ? 'on' : ''}" style="background:${curv && !PALETTE.includes(curv) ? curv : 'conic-gradient(red,yellow,lime,cyan,blue,magenta,red)'}"><input type="color" data-cin="${act}" value="${/^#[0-9a-f]{6}$/i.test(curv || '') ? curv : '#ff3b5c'}"></label></div>`;
  }
  function pushRecent(c) { if (!c || !/^#/.test(c)) return; E.recent = [c, ...E.recent.filter((x) => x !== c)].slice(0, 10); PXDB.setPref('recent', E.recent).catch(() => {}); }
  function fireAct(a, v) { const b = document.createElement('button'); b.dataset.act = a; b.dataset.v = v; b.hidden = true; panel.appendChild(b); b.click(); b.remove(); }
  const hex2 = (r, g, b) => '#' + [r, g, b].map((v) => Math.round(U.clamp(v, 0, 255)).toString(16).padStart(2, '0')).join('');
  function hsv2rgb(h, s, v) { const f = (n) => { const k = (n + h * 6) % 6; return v - v * s * Math.max(0, Math.min(k, 4 - k, 1)); }; return [f(5) * 255, f(3) * 255, f(1) * 255]; }
  function rgb2hsv(r, g, b) { r /= 255; g /= 255; b /= 255; const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn; let h = 0; if (d) h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; h = ((h / 6) + 1) % 1; return [h, mx ? d / mx : 0, mx]; }
  // Цветовой круг: тон — угол, насыщенность — радиус, яркость — ползунок
  function openWheel(act, curv) {
    let [h, sat, val] = rgb2hsv(...U.hex2rgb(/^#[0-9a-f]{6}$/i.test(curv || '') ? curv : '#ff3b5c'));
    openSheet(`<h3>Цветовой круг</h3><div class="cwheel"><canvas id="whc" width="260" height="260"></canvas><i id="whm"></i></div>
      <label class="sl"><span>Яркость</span><input type="range" id="whv" min="0" max="100" value="${Math.round(val * 100)}"><b>${Math.round(val * 100)}</b></label>
      <div class="pp acts"><span class="sw" id="whp"></span><span class="note" id="whx"></span><button class="pri" data-x="ok">Готово</button></div>`);
    const c = $('#whc'), x = c.getContext('2d'), R = c.width / 2, mk = $('#whm');
    const paint = () => {
      const id = x.createImageData(c.width, c.height), d = id.data;
      for (let j = 0; j < c.height; j++) for (let i = 0; i < c.width; i++) {
        const dx = i - R + 0.5, dy = j - R + 0.5, r = Math.hypot(dx, dy) / R, o = (j * c.width + i) * 4; if (r > 1) continue;
        const [rr, gg, bb] = hsv2rgb(((Math.atan2(dy, dx) / (2 * Math.PI)) + 1) % 1, r, val); d[o] = rr; d[o + 1] = gg; d[o + 2] = bb; d[o + 3] = r > 0.985 ? (1 - r) / 0.015 * 255 : 255;
      }
      x.putImageData(id, 0, 0); show();
    };
    const cur3 = () => hex2(...hsv2rgb(h, sat, val));
    const show = () => { const a = h * 2 * Math.PI; mk.style.left = (50 + Math.cos(a) * sat * 50) + '%'; mk.style.top = (50 + Math.sin(a) * sat * 50) + '%'; $('#whp').style.background = cur3(); $('#whx').textContent = cur3(); };
    const at = (e) => { const r = c.getBoundingClientRect(), dx = (e.clientX - r.left) / r.width * 2 - 1, dy = (e.clientY - r.top) / r.height * 2 - 1; h = ((Math.atan2(dy, dx) / (2 * Math.PI)) + 1) % 1; sat = Math.min(1, Math.hypot(dx, dy)); show(); };
    c.onpointerdown = (e) => { at(e); try { c.setPointerCapture(e.pointerId); } catch (_) {} }; c.onpointermove = (e) => { if (e.buttons || e.pressure) at(e); };
    $('#whv').oninput = (e) => { val = +e.target.value / 100; e.target.parentElement.querySelector('b').textContent = e.target.value; paint(); };
    $('#sheet').onclick = (e) => { if (e.target.closest('[data-x="ok"]')) { const v = cur3(); closeSheet(); fireAct(act, v); } };
    paint();
  }
  // Цвет с фото в точке холста (то, что видно на экране)
  function pickAt(cx, cy) {
    const d = vctx.getImageData(U.clamp(Math.round(cx) - 1, 0, view.width - 3), U.clamp(Math.round(cy) - 1, 0, view.height - 3), 3, 3).data; let r = 0, g = 0, b = 0;
    for (let i = 0; i < d.length; i += 4) { r += d[i]; g += d[i + 1]; b += d[i + 2]; }
    return hex2(r / 9, g / 9, b / 9);
  }
  // Текст: старые поля (цвет/контур/тень/плашка/номер шрифта, эмодзи-стикер) → новые
  function toText(l) {
    if (l.kind === 'sticker') { l.kind = 'text'; l.text = l.emoji || ''; delete l.emoji; l.font = 'system'; l.fill = { type: 'color', color: '#ffffff' }; l.stroke = null; l.plate = null; return l; }
    if (typeof l.font === 'number' || 'color' in l || 'outline' in l || 'bg' in l || typeof l.shadow === 'boolean' || !l.fill) {
      const st = PXText.style(l); l.font = st.font; l.fill = st.fill; l.stroke = st.stroke; l.shadow = st.shadow; l.plate = st.plate; delete l.color; delete l.outline; delete l.bg;
    }
    return l;
  }
  const tset = (fn) => editSel((l) => { toText(l); fn(l); }, true);
  const tlive = (fn) => layerEdit((l) => { toText(l); fn(l); });
  function newText(text, style) {
    const [x, y] = centerSrcNorm();
    const l = D.newLayer('text', { x, y, size: frameRelToSrc(0.09), rot: 0, scale: 1, text: text || 'Текст' });
    PXText.applyStyle(l, style || { font: 'montserrat', bold: true, fill: { type: 'color', color: '#ffffff' }, shadow: { color: '#000000', op: 0.55, blur: 0.12, dx: 0, dy: 0.04 } });
    PXText.load(l.font);
    const n = D.clone(E.doc); n.layers.push(l); E.sel = l.id; setDoc(n); renderPanel();
  }
  function tplGrid() {
    const C = PXTextStyles.CATS, list = PXTextStyles.LIST.filter((t) => t.cat === E.tplCat);
    return `<div class="scroll">${C.map(([k, n]) => `<button class="chip ${E.tplCat === k ? 'on' : ''}" data-act="ttplcat" data-v="${k}">${n}</button>`).join('')}</div>
      <div class="ttgrid" id="tthumbs">${list.map((t) => `<button class="tt" data-act="ttpl" data-v="${t.id}" aria-label="${esc(t.text)}"><canvas data-tid="${t.id}" width="180" height="84"></canvas></button>`).join('')}</div>`;
  }
  function drawTextThumbs() {
    requestAnimationFrame(() => { for (const cv of $$('#tthumbs canvas[data-tid]')) { const t = PXTextStyles.get(cv.dataset.tid); if (t) PXText.thumb(cv, t.style, t.text); } });
  }
  function drawBrushPrev() {
    requestAnimationFrame(() => { for (const cv of $$('canvas[data-bprev]')) PXBrush.preview(cv, { mode: cv.dataset.bprev, color: E.brush.color, w: 5, op: 1 }); });
  }
  // Шрифты, видимые в панели, — подгрузить (кнопки с названиями сами перерисуются шрифтом)
  function loadPanelFonts() {
    const ids = new Set();
    if (E.tab === 'text') { if (E.txtTab === 'font' || selObj(['text'])) for (const f of PXText.FONTS) if (f.cat === E.fontCat) ids.add(f.id); if ($('#tthumbs')) for (const t of PXTextStyles.LIST) if (t.cat === E.tplCat) ids.add(t.style.font); }
    if (E.tab === 'draw' && E.brush.kind === 'text') { for (const t of PXBrush.TEXTS) ids.add(t[3]); ids.add(E.brush.font); }
    PXText.ensure([...ids]);
  }
  async function importFontFile() {
    const f = await new Promise((res) => {
      const inp = document.createElement('input'); inp.type = 'file'; inp.accept = '.ttf,.otf,.woff,.woff2,font/ttf,font/otf'; inp.style.display = 'none'; document.body.appendChild(inp);
      inp.onchange = () => { const x = inp.files && inp.files[0]; inp.remove(); res(x || null); }; inp.click();
    });
    if (!f) return;
    try { const ff = await PXText.importFont(f); E.fontCat = 'user'; tset((l) => { l.font = ff.id; }); toast('Шрифт «' + ff.name + '» добавлен'); }
    catch (e) { toast('Это не похоже на файл шрифта (.ttf или .otf)'); }
  }
  /* ================= этап 6: вырезка, фон, наложение, фигуры ================= */
  function selObj(kinds) { const f = E.sel && D.findLayer(cur(), E.sel); return f && kinds.includes(f.layer.kind) ? f.layer : null; }
  function cutLayers() { const r = []; D.walk(E.doc.layers, (l) => { if (l.kind === 'cut') r.push(l); }); return r; }
  const objKinds = (t) => ({ text: ['text', 'sticker'], overlay: ['image', 'cut'], shapes: ['shape'] }[t] || null);
  // выбор фото из галереи
  function pickPhoto() {
    return new Promise((res) => {
      const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'image/*'; inp.style.display = 'none'; document.body.appendChild(inp);
      inp.onchange = () => { const f = inp.files && inp.files[0]; inp.remove(); res(f || null); };
      window.addEventListener('focus', () => setTimeout(() => { if (inp.isConnected && !(inp.files && inp.files.length)) { inp.remove(); res(null); } }, 1500), { once: true });
      inp.click();
    });
  }
  E.pickPhoto = pickPhoto; // тесты подменяют выбор файла
  // ----- вырезка -----
  function cutState() {
    if (!E.cut) { const p = E.src.proxy, m = U.canvas(p.width, p.height); E.cut = { mask: m, tool: 'quick', tol: 0.18, size: 0.04, feather: 0, shift: 0, checker: false, area: 0, ver: 0, img: null }; }
    return E.cut;
  }
  function cutChanged() { const c = E.cut; c.ver++; c.area = PXMask.area(c.mask); c.asset = null; drawUI(); }
  async function cutAuto() {
    const c = cutState(); const pm = await ensureMask(); if (!pm) return;
    const x = c.mask.getContext('2d'); x.clearRect(0, 0, c.mask.width, c.mask.height); x.drawImage(pm, 0, 0, c.mask.width, c.mask.height); cutChanged(); luPush(); renderPanel();
  }
  function cutQuick(pts) {
    const c = cutState(), w = c.mask.width, h = c.mask.height;
    if (!c.img) c.img = U.ctx(E.src.proxy).getImageData(0, 0, w, h).data;
    const seeds = [], step = Math.max(w, h) * 0.008;
    for (let i = 0; i < pts.length; i++) { const p = [pts[i][0] * w, pts[i][1] * h]; if (!seeds.length || Math.hypot(p[0] - seeds[seeds.length - 1][0], p[1] - seeds[seeds.length - 1][1]) >= step) seeds.push(p); if (seeds.length >= 40) break; }
    const sel = PXMask.quick(c.img, w, h, seeds, c.tol);
    const x = U.ctx(c.mask), id = x.getImageData(0, 0, w, h), d = id.data;
    for (let i = 0; i < sel.length; i++) if (sel[i] > d[i * 4 + 3]) { d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = 255; d[i * 4 + 3] = sel[i]; }
    x.putImageData(id, 0, 0); cutChanged(); luPush(); renderPanel();
  }
  function cutBrush(a, b, add) {
    const c = E.cut, x = c.mask.getContext('2d'), w = c.mask.width, h = c.mask.height;
    x.save(); x.globalCompositeOperation = add ? 'source-over' : 'destination-out'; x.strokeStyle = x.fillStyle = '#fff'; x.lineCap = 'round';
    x.lineWidth = bw(c.size) * Math.max(w, h); x.beginPath(); x.moveTo(a[0] * w, a[1] * h); x.lineTo(b[0] * w + 0.01, b[1] * h); x.stroke(); x.restore();
    c.ver++; drawUI();
  }
  async function cutAsset() { const c = E.cut; if (!c.asset) c.asset = await PXAssets.addMask(U.clone(c.mask)); return c.asset; }
  async function cutToLayer() {
    const c = E.cut, id = await cutAsset(), bb = PXMask.bbox(c.mask); if (!bb) return;
    const l = D.newLayer('cut', { mask: id, cx: (bb[0] + bb[2]) / 2, cy: (bb[1] + bb[3]) / 2, x: (bb[0] + bb[2]) / 2, y: (bb[1] + bb[3]) / 2, bw: bb[2] - bb[0], bh: bb[3] - bb[1], scale: 1, rot: 0, feather: c.feather, shift: c.shift });
    const n = D.clone(E.doc); n.layers.push(l); setDoc(n); E.cut = null;
    toast('Вырезка — новый слой. Двигать и менять — в «Наложении», заменить фон — в «Фоне».', 4500);
  }
  // PNG только с объектом (прозрачный фон) в полном разрешении
  async function saveCutPng(maskId, shift, feather) {
    const d = D.clone(E.doc); d.layers = []; d.frame = { type: 'none', pct: 0.04, color: '#ffffff' };
    d.ops = d.ops.filter((o) => o.type !== 'bg'); d.ops.push({ id: D.uid('B'), type: 'bg', mode: 'transparent', mask: maskId, shift: shift || 0, feather: feather || 0 });
    const pv = U.canvas(360, 360), px = pv.getContext('2d'), a = PXAssets.get(maskId);
    if (a) { const k = Math.min(360 / E.src.proxy.width, 360 / E.src.proxy.height), w = E.src.proxy.width * k, hh = E.src.proxy.height * k; pv.width = w; pv.height = hh; px.drawImage(E.src.proxy, 0, 0, w, hh); px.globalCompositeOperation = 'destination-in'; px.drawImage(a.prev, 0, 0, w, hh); }
    return saveFlow('png', (onProgress, stop) => exportNow({ doc: d, format: 'png', onProgress, stop }), 'Вырезка в PNG', pv);
  }
  // ----- фон -----
  async function bgSet(fn, label = 'Меняю фон…') {
    const prev = opOf(E.doc, 'bg'), op = prev ? D.clone(prev) : { id: D.uid('B'), type: 'bg', mode: 'color', fill: '#ffffff' };
    if (E.bgSub === 'cut') { const c = cutLayers().pop(); if (c) { op.mask = c.mask; op.shift = c.shift || 0; op.feather = c.feather || 0; } else if (!op.mask) return toast('Сначала сделайте вырезку'); }
    else { if (op.mask) { delete op.shift; delete op.feather; } delete op.mask; if (!(await ensureMask())) return; } // у человека свои сдвиг края и растушёвка
    fn(op); if (op.mode === 'blur') { delete op.shadow; delete op.outline; }
    const n = D.clone(E.doc), i = n.ops.findIndex((o) => o.type === 'bg');
    if (i >= 0 && n.ops.slice(i).some((o) => o.type === 'back' && R.skips(o, op))) n.ops[i] = op; else { n.ops = n.ops.filter((o) => o.type !== 'bg'); n.ops.push(op); } // «Вернуть» лежит выше фона — порядок не меняем
    await task(label, () => { setDoc(n); renderNow(false); });
    renderPanel();
  }
  function bgEdit(fn) { setDraft((dd) => { const op = opOf(dd, 'bg'); if (op) fn(op); }); }
  function drawBgThumbs() {
    requestAnimationFrame(() => {
      for (const cv of $$('#bthumbs canvas[data-bid]')) {
        const k = 'bgt|' + cv.dataset.bid; let t = E.thumbCache.get(k);
        if (!t) { const src = PXBg.texture(cv.dataset.bid, 1, 256); t = U.canvas(120, 120); t.getContext('2d').drawImage(src, 0, 0, 120, 120); E.thumbCache.set(k, t); }
        cv.width = 120; cv.height = 120; cv.getContext('2d').drawImage(t, 0, 0);
      }
    });
  }
  // ----- наложение -----
  function frameW() { const info = E.P.S.info; return { gw: info.gw / info.sc, gh: info.gh / info.sc, long: Math.max(E.src.w, E.src.h) }; }
  async function addPhotoLayer(dbl) {
    const f = await E.pickPhoto(); if (!f) return;
    await task('Добавляю фото…', async () => {
      const id = await PXAssets.addPhoto(f), a = PXAssets.get(id), ar = a.w / a.h, fw = frameW(), [x, y] = centerSrcNorm();
      const wpx = dbl ? Math.max(fw.gw, fw.gh * ar) : Math.min(fw.gw * 0.7, fw.gh * 0.7 * ar);
      const l = D.newLayer('image', { asset: id, x, y, w: wpx / fw.long, h: wpx / ar / fw.long, scale: 1, rot: 0, mask: { strokes: [] } });
      if (dbl) { l.blend = 'screen'; l.opacity = 0.9; if (await ensureMask()) l.clip = 'person'; l.name = 'Двойная экспозиция'; }
      const n = D.clone(E.doc); n.layers.push(l); E.sel = l.id; setDoc(n);
    });
    renderPanel();
  }
  function layerEdit(fn, o) { setDraft((dd) => { const f = D.findLayer(dd, E.sel); if (f) fn(f.layer); }, o); }
  // ----- фигуры -----
  const SHAPE_SIZE = { line: [0.4, 0.012], arrow: [0.4, 0.16], ellipse: [0.4, 0.26], bubble: [0.42, 0.32], frame: [0.5, 0.5] };
  function addShape(kind) {
    const fw = frameW(), base = Math.min(fw.gw, fw.gh) / fw.long, [w, h] = (SHAPE_SIZE[kind] || [0.3, 0.3]).map((v) => v * base * (kind === 'line' ? 1 : 1)), [x, y] = centerSrcNorm();
    const l = D.newLayer('shape', { shape: kind, x, y, w, h, scale: 1, rot: 0, fill: { type: 'color', color: kind === 'frame' ? '#ffffff' : '#ff3b5c' }, stroke: null, shadow: false });
    if (kind === 'star') l.n = 5; if (kind === 'poly') l.n = 6;
    const n = D.clone(E.doc); n.layers.push(l); E.sel = l.id; setDoc(n); renderPanel();
  }
  // Свой цвет из системной палитры → как нажатие кнопки с этим цветом
  panel.addEventListener('change', (e) => {
    const t = e.target, a = t.dataset && t.dataset.cin; if (!a) return;
    fireAct(a, t.value);
  });
  // Удаление: что выделено, но ещё не применено
  function rmReset() { E.erase = []; E.rmWand = []; E.rmPerson = false; E.rmSel = null; E.stampSrc = null; E.stampD = null; E.patch = null; E.cloneId = null; E.mosId = null; E.mosRect = null; }
  async function doErase(op) {
    if (!op) { op = { id: D.uid('E'), type: 'erase', strokes: E.erase }; E.erase = []; }
    op.v = 2; const n = D.clone(E.doc); n.ops.push(op); // что меняет v: 2 — в начале core/heal.js
    await task('Удаляю…', async () => { setDoc(n); renderNow(false); await pipe.idle(); renderNow(false); });
  }
  function wandOp() { return { id: D.uid('E'), type: 'erase', strokes: [], wand: E.rmWand.slice(), person: E.rmPerson || undefined }; }
  function updSelection() { E.rmSel = E.rmWand.length || E.rmPerson ? pipe.selectionMask(cur(), E.src, E.an, wandOp()) : null; drawUI(); }
  // черновые операции инструментов: штамп/заплатка (clone), мозаика (effect с маской), пластика (liquify)
  // Мозаика: стиль и крупность — для следующих мазков. Уже нарисованное остаётся как было: следующий мазок начнёт новую операцию.
  const mosNext = () => { E.mosId = null; };
  function draftOp(idKey, make) {
    if (!E.draft) E.draft = D.clone(E.doc);
    let op = E[idKey] && E.draft.ops.find((o) => o.id === E[idKey]);
    if (!op) { op = make(); E.draft.ops.push(op); E[idKey] = op.id; }
    return op;
  }
  const inPoly = (pts, u, v) => { let c = false; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) { const [xi, yi] = pts[i], [xj, yj] = pts[j]; if ((yi > v) !== (yj > v) && u < ((xj - xi) * (v - yi)) / (yj - yi) + xi) c = !c; } return c; };
  // ✓ — применить всё, что сделано в инструменте, и вернуться к сетке
  async function toolOk() {
    if (E.tab === 'erase' && E.erase.length) await doErase();
    if (E.tab === 'erase' && (E.rmWand.length || E.rmPerson)) await doErase(wandOp());
    if (E.draft) commit();
    if (E.tab === 'cutout' && E.cut && E.cut.area > 0.0005) await cutToLayer();
    setTab(null);
  }
  // ✕ — вернуть фото к состоянию на входе в инструмент (шаг остаётся в истории — его можно вернуть ↷/↶)
  function toolNo() {
    E.draft = null; E.effDraft = null; rmReset();
    if (E.toolStart && E.doc !== E.toolStart && JSON.stringify(E.doc) !== JSON.stringify(E.toolStart)) setDoc(E.toolStart);
    setTab(null);
  }
  panel.addEventListener('click', (e) => { const b = e.target.closest('[data-tab]'); if (b) setTab(b.dataset.tab); });
  $('#t-ok').onclick = () => toolOk();
  $('#t-no').onclick = () => toolNo();
  // «Вернуть» — в любом инструменте на одном и том же месте; в Пластике это её собственный режим
  $('#t-back').onclick = () => { if (E.tab === 'reshape') liqPick(E.liqTool === 'restore' ? E.liqWas : 'restore'); else { E.back = !E.back; if (E.back && E.effMaskOn) E.effMaskOn = false; } renderPanel(); drawUI(); };

  /* ================= анализ (нейросети) ================= */
  async function ensureFaces() {
    if (E.an.faces !== undefined || E.facesBusy) return;
    E.facesBusy = true; E.faceErr = null; renderPanel(); busy(true, 'Загружаю модель лица (первый раз ~10 МБ)…');
    try { E.an.faces = await PX.beauty.detect(E.src.proxy); scheduleSave(); }
    catch (e) { console.error(e); E.faceErr = e.message || String(e); }
    finally { E.facesBusy = false; busy(false); if (E.tab === 'retouch') renderPanel(); }
  }
  async function ensurePose() {
    if (E.an.poses !== undefined || E.poseBusy) return;
    E.poseBusy = true; E.poseErr = null; renderPanel(); busy(true, 'Ищу фигуру (первый раз модель ~9 МБ)…');
    try { E.an.poses = await PX.beauty.detectPose(E.src.proxy); scheduleSave(); }
    catch (e) { console.error(e); E.poseErr = e.message || String(e); }
    finally { E.poseBusy = false; busy(false); if (E.tab === 'retouch') { renderPanel(); drawUI(); } }
  }
  // Маска человека открытого фото — один расчёт на фото, повторные вызовы ждут его же.
  // В ключах кэша конвейера маски нет, поэтому с её появлением кэши сбрасываются и превью перерисовывается.
  function ensureMask() {
    const an = E.an, src = E.src;
    if (!src || an.personMask) return Promise.resolve((an && an.personMask) || null);
    if (an.maskP) return an.maskP;
    E.maskBusy = true; renderPanel(); if (!E.saving) busy(true, 'Ищу человека на фото (первый раз — загрузка модели ~1 МБ)…'); // при сохранении заставка закрыла бы «Отменить»
    an.maskP = (async () => {
      try {
        const m = await PX.ai.personMask(src.proxy);
        an.personMask = m; an.maskFail = false;
        m.toBlob((b) => { an.maskBlob = b; if (E.an === an) scheduleSave(); }, 'image/png');
        if (E.an === an) { pipe.maskCame(); dropCaches(); render(); if (!personFound(m)) toast('Человек на фото не найден', 4000); }
        return m;
      } catch (e) { console.error(e); an.maskFail = true; if (E.an === an) toast('Не удалось загрузить модель: ' + e.message, 5000); return null; }
      finally { an.maskP = null; E.maskBusy = !!(E.an && E.an.maskP); busy(false); if (E.tab === 'bg') renderPanel(); }
    })();
    return an.maskP;
  }
  // Сброс кэшей конвейера, когда меняется то, чего нет в их ключах (маска человека)
  function dropCaches() { pipe.dropCaches(); pipe.gl.forget(); }
  // Есть ли на маске человек (хотя бы ~0,3 % кадра)
  function personFound(m) { const c = U.canvas(48, 48), x = c.getContext('2d'); x.drawImage(m, 0, 0, 48, 48); const d = x.getImageData(0, 0, 48, 48).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 127) n++; return n >= 7; }
  // Нужна ли документу маска человека: «Портрет (боке)» и эффекты с включённым «Человек резкий» (PX.effects.needs),
  // «Фон» по человеку, удаление человека, фото «в силуэт»
  function needsPerson(d) {
    for (const o of d.ops) {
      if (o.enabled === false) continue;
      if ((o.type === 'bg' && !o.mask) || (o.type === 'erase' && o.person)) return true;
      if (o.type === 'effect' && PX.effects.needs(o) === 'person') return true;
    }
    let r = false; D.walk(d.layers, (l) => { if (l.kind === 'image' && l.clip === 'person' && l.visible !== false) r = true; }); return r;
  }
  // Посчитать маску, если документ её требует (после вставки правок, шаблона, в пакете, при открытии проекта).
  // После сбоя модели на этом фото сами не повторяем — только по действию пользователя.
  function needMask() { const an = E.an; if (E.src && an && !an.personMask && !an.maskP && !an.maskFail && needsPerson(cur())) ensureMask(); }


  /* ================= Фильтры: категории, избранное, свои LUT ================= */
  function catOrder() {
    const all = PXFilters.CATEGORIES.map((c) => c.id), o = (E.fprefs.order || []).filter((id) => all.includes(id));
    return o.concat(all.filter((id) => !o.includes(id)));
  }
  function filterCats() {
    const out = [];
    if (E.fprefs.favs.length) out.push({ id: 'fav', name: '★ Избранное' });
    out.push({ id: 'mine', name: 'Мои' });
    for (const id of catOrder()) if (!E.fprefs.hidden.includes(id)) out.push(PXFilters.CATEGORIES.find((c) => c.id === id));
    return out;
  }
  function filterIds(cat) {
    if (cat === 'fav') return E.fprefs.favs.filter((id) => PXFilters.get(id));
    if (cat === 'mine') return [...PXFilters.user.keys()];
    const c = PXFilters.CATEGORIES.find((x) => x.id === cat); return c ? c.ids : [];
  }
  const isFav = (id) => E.fprefs.favs.includes(id);
  function saveFPrefs() { PXDB.setPref('filters', E.fprefs).catch(() => {}); }
  function toggleFav(id) {
    if (!id || id === 'none') return;
    const i = E.fprefs.favs.indexOf(id);
    if (i >= 0) { E.fprefs.favs.splice(i, 1); toast('Убрано из избранного'); } else { E.fprefs.favs.push(id); toast('★ Добавлено в избранное'); }
    if (E.fcat === 'fav' && !E.fprefs.favs.length) E.fcat = 'popular';
    saveFPrefs(); renderPanel();
  }
  function filterEditSheet() {
    const order = catOrder();
    openSheet(`<h3>Категории фильтров</h3><p class="note">Порядок — стрелками, ◉ — показать или скрыть.</p>
      <div class="layers">${order.map((id) => { const c = PXFilters.CATEGORIES.find((x) => x.id === id), hid = E.fprefs.hidden.includes(id);
        return `<div class="lrow"><span class="nm">${esc(c.name)}</span><button class="t" data-fe="up" data-v="${id}">↑</button><button class="t" data-fe="down" data-v="${id}">↓</button><button class="t" data-fe="vis" data-v="${id}">${hid ? '○' : '◉'}</button></div>`; }).join('')}</div>
      <h3>Мои LUT</h3>${[...PXFilters.user.values()].map((l) => `<div class="lrow"><span class="nm">${esc(l.name)}</span><button class="t" data-fe="del" data-v="${l.id}" aria-label="Удалить">✕</button></div>`).join('') || '<p class="note">Пока нет — «Мои» → «Импорт .cube».</p>'}
      <button class="ghost wide" data-fe="close">Готово</button>`, () => renderPanel());
    $('#sheet').onclick = async (e) => {
      const b = e.target.closest('[data-fe]'); if (!b) return; const v = b.dataset.v, act = b.dataset.fe;
      if (act === 'close') return closeSheet();
      if (act === 'up' || act === 'down') { const o = catOrder(), i = o.indexOf(v), j = act === 'up' ? i - 1 : i + 1; if (j >= 0 && j < o.length) { [o[i], o[j]] = [o[j], o[i]]; E.fprefs.order = o; } }
      if (act === 'vis') { const h = E.fprefs.hidden, i = h.indexOf(v); if (i >= 0) h.splice(i, 1); else h.push(v); if (E.fcat === v) E.fcat = 'mine'; }
      if (act === 'del') { if (!confirm('Удалить этот LUT? Фото, где он применён, потеряют фильтр.')) return; await PXDB.deleteLut(v); PXFilters.user.delete(v); E.thumbCache.clear(); }
      saveFPrefs(); filterEditSheet();
    };
  }
  /* ===== Ленты эффектов и шаблонов — как у фильтров: ★ Избранное (долгое нажатие), «✎ Править» (порядок и скрытие категорий), «Нет» ===== */
  const RIB = {
    effects: { title: 'Категории эффектов', cats: () => PX.effects.CATS.concat([['filter', 'Фильтры']]).map(([id, name]) => ({ id, name })) },
    templates: { title: 'Категории шаблонов', cats: () => PXTemplates.CATEGORIES.map((c) => ({ id: c.id, name: c.name })) },
  };
  function ribPrefs(kind) { return E.rprefs[kind] || (E.rprefs[kind] = { favs: [], order: null, hidden: [] }); }
  function ribOrder(kind) { const all = RIB[kind].cats().map((c) => c.id), o = (ribPrefs(kind).order || []).filter((id) => all.includes(id)); return o.concat(all.filter((id) => !o.includes(id))); }
  // ★ Избранное (если есть), «Мои» (у шаблонов), затем видимые категории в выбранном порядке — одинаково в редакторе и в галерее
  function ribCats(kind) {
    const P = ribPrefs(kind), cats = RIB[kind].cats(), out = [];
    if (P.favs.length) out.push({ id: 'fav', name: '★ Избранное' });
    if (kind === 'templates') out.push({ id: 'mine', name: 'Мои' });
    for (const id of ribOrder(kind)) if (!P.hidden.includes(id)) out.push(cats.find((c) => c.id === id));
    return out;
  }
  // выбранная категория, если её скрыли или избранное опустело, — первая видимая
  const ribCat = (kind, cur) => { const cs = ribCats(kind); return cs.some((c) => c.id === cur) ? cur : (cs.find((c) => c.id !== 'fav' && c.id !== 'mine') || cs[0]).id; };
  const ribFav = (kind, id) => ribPrefs(kind).favs.includes(id);
  const saveRPrefs = () => PXDB.setPref('ribbons', E.rprefs).catch(() => {});
  function ribToggleFav(kind, id) {
    const f = ribPrefs(kind).favs, i = f.indexOf(id);
    if (i >= 0) { f.splice(i, 1); toast('Убрано из избранного'); } else { f.push(id); toast('★ Добавлено в избранное'); }
    saveRPrefs(); renderPanel();
  }
  function ribEditSheet(kind, after) {
    const P = ribPrefs(kind), cats = RIB[kind].cats();
    openSheet(`<h3>${RIB[kind].title}</h3><p class="note">Порядок — стрелками, ◉ — показать или скрыть. Долгое нажатие на миниатюру — в избранное.</p>
      <div class="layers">${ribOrder(kind).map((id) => { const c = cats.find((x) => x.id === id), hid = P.hidden.includes(id);
        return `<div class="lrow"><span class="nm">${esc(c.name)}</span><button class="t" data-re="up" data-v="${id}" aria-label="Выше">↑</button><button class="t" data-re="down" data-v="${id}" aria-label="Ниже">↓</button><button class="t" data-re="vis" data-v="${id}" aria-label="${hid ? 'Показать' : 'Скрыть'}">${hid ? '○' : '◉'}</button></div>`; }).join('')}</div>
      ${P.favs.length ? '<button class="ghost wide" data-re="nofav">Очистить избранное</button>' : ''}<button class="ghost wide" data-re="close">Готово</button>`, () => (after || renderPanel)());
    $('#sheet').onclick = (e) => {
      const b = e.target.closest('[data-re]'); if (!b) return; const v = b.dataset.v, act = b.dataset.re;
      if (act === 'close') return closeSheet();
      if (act === 'up' || act === 'down') { const o = ribOrder(kind), i = o.indexOf(v), j = act === 'up' ? i - 1 : i + 1; if (j >= 0 && j < o.length) { [o[i], o[j]] = [o[j], o[i]]; P.order = o; } }
      if (act === 'vis') { const i = P.hidden.indexOf(v); if (i >= 0) P.hidden.splice(i, 1); else if (P.hidden.length + 1 >= cats.length) return toast('Хотя бы одна категория должна остаться'); else P.hidden.push(v); }
      if (act === 'nofav') P.favs = [];
      saveRPrefs(); ribEditSheet(kind, after);
    };
  }
  async function importCube(file) {
    const text = await file.text();
    const r = PXFilters.parseCube(text);
    const id = 'cube:' + D.uid('U'), name = (r.title || file.name.replace(/\.cube$/i, '')).slice(0, 40) || 'Мой LUT';
    const rec = { id, name, size: r.size, lut: r.lut, created: Date.now() };
    await PXDB.putLut(rec); PXFilters.user.set(id, rec);
    return rec;
  }

  /* ================= Шаблоны и копирование правок ================= */
  // Рецепт — правки без привязки к фото. Автокоррекции («Авто» в настройке, быстрое «Авто», «Умная коррекция»)
  // хранятся как намерение и пересчитываются по каждому фото; точки выборочной коррекции остаются у своего фото.
  // Эффекты (и фильтры-шаги стека) переносятся вместе с маской-кистью и непрозрачностью (координаты — доли кадра), то есть
  // остаются местными. Мозаика-цензура (op.tool) закрывает место на своём фото — в рецепт не входит и у фото остаётся.
  const FX_KEYS = ['p', 'col', 'text', 'duo', 'lut', 'opacity', 'mask', 'enabled', 'tpl'];
  function recipeFromDoc(d) {
    const c = D.clone(d.color); delete c.points; delete c.back;
    if (c.quick) delete c.quick.autoD;
    if (c.smart) delete c.smart.d;
    if (c.autoBase) { const ks = Object.keys(c.autoBase).filter((k) => c.adj && c.adj[k] === c.autoBase[k]); for (const k of ks) delete c.adj[k]; if (ks.length) c.autoKeys = ks; delete c.autoBase; }
    return { v: d.v, color: c, effects: d.ops.filter((o) => o.type === 'effect' && !o.tool).map((o) => { const e = { fx: o.fx, s: o.s }; for (const k of FX_KEYS) if (o[k] != null) e[k] = D.clone(o[k]); return e; }), frame: D.clone(d.frame),
      texts: d.layers.filter((l) => l.kind === 'text' || l.kind === 'sticker').map((l) => { const o = D.clone(l); delete o.id; delete o._w; delete o._h; delete o.back; return o; }) };
  }
  // Применяет рецепт к документу: цвет и эффекты заменяются (точки этого фото остаются), рамка — если задана,
  // тексты добавляются. ctx {src, an} — фото, по которому пересчитываются автокоррекции (по умолчанию — открытое).
  function applyRecipe(d, rec, ctx) {
    const pts = d.color && d.color.points, back = d.color && d.color.back;
    d.color = Object.assign({ adj: {}, filter: { id: 'none', k: 1 } }, D.clone(rec.color));
    if (pts && pts.length) d.color.points = pts; if (back) d.color.back = back;
    if (d.color.filter && d.color.filter.id !== 'none' && !PXFilters.get(d.color.filter.id)) d.color.filter = { id: 'none', k: 1 };
    d.ops = d.ops.filter((o) => o.type !== 'effect' || o.tool).concat((rec.effects || []).map((e) => Object.assign({ id: D.uid('F'), type: 'effect' }, D.clone(e))));
    if (rec.frame) d.frame = Object.assign({ type: 'none', pct: 0.04, color: '#ffffff' }, D.clone(rec.frame));
    for (const t of rec.texts || []) { const o = D.clone(t), k = o.kind || 'text'; delete o.kind; d.layers.push(D.newLayer(k, o)); }
    return autoFor(d, ctx);
  }
  // Автокоррекции рецепта → значения для этого фото: «Авто» (autoKeys → adj и autoBase), быстрое «Авто» (autoD),
  // «Умная коррекция» (d — по уменьшенной копии кадра с его эффектами, как у кнопки)
  function autoFor(d, ctx = {}) {
    const c = d.color, src = ctx.src || E.src, keys = c.autoKeys; delete c.autoKeys;
    if (!src || !src.proxy || !src.proxy.width) return d;
    const ae = () => src.autoEnh || (src.autoEnh = PX.ai.autoEnhance(src.proxy));
    if (keys && keys.length) { const a = ae(); c.adj = Object.assign({}, c.adj); c.autoBase = {}; for (const k of keys) if (a[k] != null) c.adj[k] = c.autoBase[k] = a[k]; }
    if (c.quick && c.quick.auto) c.quick = Object.assign({}, c.quick, { autoD: Object.assign({}, ae()) });
    if (c.smart && c.smart.mode) c.smart = Object.assign({}, c.smart, { d: smartDelta(c.smart.mode, pipe.globalL(d, src, ctx.an || (src === E.src ? E.an : { faces: [], poses: [], personMask: null }), pipe.gl).L) });
    return d;
  }
  const tplById = (id) => PXTemplates.get(id) || E.myT.find((t) => t.id === id);
  function tplList(cat) { return cat === 'mine' ? E.myT : cat === 'fav' ? ribPrefs('templates').favs.map((id) => PXTemplates.get(id)).filter(Boolean) : PXTemplates.LIST.filter((t) => t.cat === cat); }
  const NOFRAME = () => ({ type: 'none', pct: 0.04, color: '#ffffff' });
  const { same, cl, getP } = D;
  // Снять шаблон целиком: его тексты, эффекты, рамку и цвета (если их не меняли после); свои правки остаются
  function dropTpl(d) {
    const old = d.color.tpl;
    d.layers = d.layers.filter((l) => !l.tpl); d.ops = d.ops.filter((o) => !(o.type === 'effect' && o.tpl));
    if (d.frame.tpl) d.frame = old && old.frame0 ? D.clone(old.frame0) : NOFRAME();
    d.color = D.noTpl(d.color); return d;
  }
  // Шаблон поверх правок: прежний снимается, свои правки пользователя (настройки, эффекты, точки, рамка) остаются.
  // color.tpl.set — что шаблон поменял: {ключ: [было, стало]}.
  function applyTpl(d, t, ctx) {
    dropTpl(d);
    const c = d.color, rc = D.clone(t.rec.color || {}), keys = [];
    for (const k in rc) {
      if (k === 'adj') for (const a in rc.adj) keys.push('adj.' + a);
      else if (k === 'autoKeys') { for (const a of rc.autoKeys) keys.push('adj.' + a); keys.push('autoBase'); }
      else if (k !== 'points' && k !== 'tpl') keys.push(k);
    }
    const was = keys.map((k) => cl(getP(c, k))), frame0 = D.clone(d.frame);
    for (const k in rc) if (k === 'adj') c.adj = Object.assign({}, c.adj, rc.adj); else if (k !== 'points' && k !== 'tpl') c[k] = rc[k];
    if (c.filter && c.filter.id !== 'none' && !PXFilters.get(c.filter.id)) c.filter = { id: 'none', k: 1 };
    autoFor(d, ctx);
    const set = {}; keys.forEach((k, i) => { set[k] = [was[i], cl(getP(c, k))]; });
    d.ops = d.ops.concat((t.rec.effects || []).map((e) => Object.assign({ id: D.uid('F'), type: 'effect' }, D.clone(e), { tpl: true })));
    if (t.rec.frame) d.frame = Object.assign(NOFRAME(), D.clone(t.rec.frame), { tpl: true });
    for (const x of t.rec.texts || []) { const o = D.clone(x), k = o.kind || 'text'; delete o.kind; o.tpl = true; d.layers.push(D.newLayer(k, o)); }
    c.tpl = { id: t.id, set }; if (t.rec.frame) c.tpl.frame0 = frame0;
    return d;
  }
  async function applyTemplate(id) {
    const t = tplById(id); if (!t) return;
    const n = applyTpl(D.clone(E.doc), t);
    await task('Применяю шаблон…', () => { setDoc(n); renderNow(false); });
    toast('Шаблон «' + t.name + '» применён. Отменить — ↶');
  }
  // Мини-исходник (~200 px) для миниатюр шаблонов: те же нормированные координаты, что у фото
  function miniSrc() {
    if (E.mini && E.mini.of === E.src) return E.mini;
    const p = U.fit(E.src.proxy, 200), m = Object.create(PXSource.prototype);
    Object.assign(m, { id: E.src.id + ':mini', w: E.src.w, h: E.src.h, proxy: p, ps: p.width / E.src.w, exif: {}, m: [1, 0, 0, 1, 0, 0], of: E.src });
    return (E.mini = m);
  }
  // Миниатюра шаблона на этом фото — как при его применении (прежний шаблон снимается), автокоррекции — по мини-копии
  function renderRecipeThumb(t) {
    const ms = miniSrc(), d = applyTpl(D.clone(E.doc), t, { src: ms, an: E.an }), P = pipe.preview(d, ms, E.an, {});
    const c = U.canvas(pipe.out.width, pipe.out.height), x = c.getContext('2d'); x.drawImage(pipe.out, 0, 0);
    R.drawLayers(x, d, ms, P.base, P.S.info.flip, null);
    return c;
  }
  function drawTemplateThumbs() {
    const cvs = $$('#tthumbs canvas'); if (!cvs.length) return;
    let i = 0;
    const step = () => {
      if (E.tab !== 'templates' || !E.src || U.wait(step, pipe.gl)) return;
      thumbT = performance.now();
      const cv = cvs[i++]; if (!cv) { renderNow(false); return; }
      const key = E.src.id + '|' + cv.dataset.tid + '|' + E.hist.i;
      let c = E.thumbCache.get(key);
      if (!c) { const t = tplById(cv.dataset.tid); if (!t) return setTimeout(step, 0); c = renderRecipeThumb(t); E.thumbCache.set(key, c); }
      const s = Math.max(c.width, c.height), sz = 136; cv.width = cv.height = sz;
      cv.getContext('2d').drawImage(c, (sz - (c.width * sz) / s) / 2, (sz - (c.height * sz) / s) / 2, (c.width * sz) / s, (c.height * sz) / s);
      setTimeout(step, 0);
    };
    step();
  }
  function myTemplateSheet(id, after) {
    const t = E.myT.find((x) => x.id === id); if (!t) return;
    openSheet(`<h3>Шаблон</h3><input id="tpl-name" class="inp" value="${esc(t.name)}" maxlength="40">
      <div class="btns"><button data-mt="rename">Переименовать</button><button class="danger" data-mt="del">Удалить</button></div><button class="ghost wide" data-mt="close">Закрыть</button>`);
    $('#sheet').onclick = async (e) => {
      const b = e.target.closest('[data-mt]'); if (!b) return;
      if (b.dataset.mt === 'rename') { t.name = $('#tpl-name').value.trim() || t.name; await PXDB.putTemplate(t); toast('Переименовано'); }
      if (b.dataset.mt === 'del') { if (!confirm('Удалить шаблон «' + t.name + '»?')) return; await PXDB.deleteTemplate(t.id); E.myT = E.myT.filter((x) => x.id !== t.id); toast('Шаблон удалён'); }
      closeSheet(); (after || renderPanel)();
    };
  }
  function saveTemplateSheet() {
    openSheet(`<h3>Сохранить как шаблон</h3><p class="note">Сохранятся фильтр, настройки, эффекты, рамка и тексты — их можно применить к любому фото.</p>
      <input id="tpl-name" class="inp" value="Мой стиль ${E.myT.length + 1}" maxlength="40"><button class="pri wide" data-st="ok">Сохранить</button><button class="ghost wide" data-st="no">Отмена</button>`);
    $('#sheet').onclick = async (e) => {
      const b = e.target.closest('[data-st]'); if (!b) return;
      if (b.dataset.st === 'ok') await saveTemplate($('#tpl-name').value.trim() || 'Мой стиль');
      closeSheet(); E.tcat = 'mine'; renderPanel();
    };
  }
  async function saveTemplate(name) {
    // миниатюра — внутри 160×160 (вытянутое фото не выходит за лимит холста)
    const k = view.width && view.height ? Math.min(160 / view.width, 160 / view.height) : 1, th = U.canvas(Math.max(1, Math.round(view.width * k)), Math.max(1, Math.round(view.height * k)));
    const tx = th.getContext('2d'); if (tx && view.width) tx.drawImage(view, 0, 0, th.width, th.height);
    const t = { id: 'my:' + D.uid('M'), name, created: Date.now(), rec: recipeFromDoc(E.doc), thumb: await new Promise((r) => th.toBlob(r, 'image/jpeg', 0.8)) }; th.width = 0;
    try { await PXDB.putTemplate(t); } catch (e) { console.warn(e); toast('Шаблон не сохранён: ' + storageWhy(e), 5000); return null; }
    E.myT.unshift(t); toast('Шаблон «' + name + '» сохранён');
    return t;
  }
  function copyEdits() { E.clip = recipeFromDoc(E.doc); PXDB.setPref('clip', E.clip).catch(() => {}); toast('Правки скопированы — их можно вставить в другое фото'); }
  async function pasteEdits() {
    if (!E.clip) return toast('Сначала скопируйте правки');
    const n = applyRecipe(D.clone(E.doc), E.clip);
    await task('Вставляю правки…', () => { setDoc(n); renderNow(false); }); toast('Правки вставлены');
  }

  // Долгое нажатие на элементах с data-lp (избранное, меню своего шаблона)
  let lpTimer = 0, lpFired = false;
  panel.addEventListener('pointerdown', (e) => {
    const el = e.target.closest('[data-lp]'); lpFired = false; clearTimeout(lpTimer); if (!el) return;
    lpTimer = setTimeout(() => { lpFired = true; const lp = el.dataset.lp; if (lp === 'fav') toggleFav(el.dataset.v); else if (lp === 'mytpl') myTemplateSheet(el.dataset.v); else if (lp === 'efav') ribToggleFav('effects', el.dataset.v); else if (lp === 'tfav') ribToggleFav('templates', el.dataset.v); }, 480);
  });
  ['pointerup', 'pointercancel', 'pointerleave'].forEach((t) => panel.addEventListener(t, () => clearTimeout(lpTimer)));
  panel.addEventListener('click', (e) => { if (lpFired) { lpFired = false; e.stopImmediatePropagation(); e.preventDefault(); } }, true);

  /* ================= действия панели ================= */
  panel.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-act]'); if (!b) return;
    const v = b.dataset.v, d = cur();
    switch (b.dataset.act) {
      case 'draft-ok': commit(); return renderPanel();
      case 'draft-no': cancelDraft(); return renderPanel();
      case 'rtseg': E.rtSeg = v; if (v === 'body') ensurePose(); if (v !== 'brush' && v !== 'body') ensureFaces(); renderPanel(); return drawUI();
      case 'rtface': E.rtFace = +v; E.rtAll = false; renderPanel(); return drawUI();
      case 'rtall': E.rtAll = !E.rtAll; renderPanel(); return drawUI();
      case 'rtsub': E.rtSub = v; return renderPanel();
      case 'rtfk': E.rtFk[E.rtSub] = v; return renderPanel();
      case 'rtauto': E.rtAuto = v; if (!rtFaceVal(v)) rtEdit((pp) => { pp[v] = v === 'auto' ? 0.7 : 0.5; }); return renderPanel();
      case 'rtlook': rtEdit((pp) => { if (v === 'none') delete pp.look; else { pp.look = { id: v, k: pp.look && pp.look.k ? pp.look.k : 0.8 }; for (const it in pp.mk || {}) if (!(pp.mk[it] && pp.mk[it].k > 0)) delete pp.mk[it]; } }); return renderPanel();
      case 'rtmk': { E.rtMk = v; const m = PXRetouch.MK[v]; if (!PXRetouch.eff(rtFaceP(cur())).mk[v]) rtEdit((pp) => { pp.mk = Object.assign({}, pp.mk, { [v]: { c: m[2][0][1], k: m[3] } }); }); return renderPanel(); }
      case 'rtmkc': { const it = E.rtMk, m = PXRetouch.MK[it]; rtEdit((pp) => { const was = PXRetouch.eff(pp).mk[it]; pp.mk = Object.assign({}, pp.mk, { [it]: Object.assign({}, pp.mk && pp.mk[it], { c: v, k: was ? was.k : m[3] }) }); }); return renderPanel(); }
      case 'rtfin': rtEdit((pp) => { const was = PXRetouch.eff(pp).mk.lipstick; if (was) pp.mk = Object.assign({}, pp.mk, { lipstick: Object.assign({}, pp.mk && pp.mk.lipstick, { c: was.c, k: was.k, finish: v }) }); }); return renderPanel();
      case 'rtmkoff': rtEdit((pp) => { pp.mk = Object.assign({}, pp.mk, { [E.rtMk]: { k: 0 } }); }); return renderPanel();
      case 'rtreset': rtEdit((pp) => { for (const k of Object.keys(pp)) delete pp[k]; }); return renderPanel();
      case 'rtbm': E.rtBrush.m = v; return renderPanel();
      case 'rtbc': E.rtBrush.c = v; return renderPanel();
      case 'rtbclear': { const n = D.clone(E.doc), op = rtOp(n); if (op) op.strokes = []; n.ops = n.ops.filter((o) => o.type !== 'retouch' || !o.more); rtClean(n); setDoc(n); return renderPanel(); }
      // кисть «Вернуть»
      case 'back-off': E.back = false; return renderPanel();
      case 'back-clear': setDraft((dd) => backClear(dd, E.tab)); commit(); return renderPanel();
      case 'rtbody': E.rtBody = +v; renderPanel(); return drawUI();
      case 'rtbk': E.rtBk = v; return renderPanel();
      case 'rtbodyreset': { const n = D.clone(E.doc), op = rtOp(n); if (op) { op.bodies[E.rtBody] = {}; rtClean(n); setDoc(n); } return renderPanel(); }
      case 'pose-retry': E.an.poses = undefined; E.poseErr = null; return ensurePose();
      // обрезка
      case 'ratio': return setRatio(+v);
      // быстрая правка
      case 'quick': return quickToggle(v);
      case 'quick-done': return toolOk();
      case 'rot-l': case 'rot-r': setDoc(Object.assign(D.clone(E.doc), { geo: G.rotate(E.doc.geo, b.dataset.act === 'rot-r') })); return renderPanel();
      case 'flip-h': case 'flip-v': return setDoc(Object.assign(D.clone(E.doc), { geo: G.flip(E.doc.geo, b.dataset.act === 'flip-h') }));
      case 'geo-reset': setDoc(Object.assign(D.clone(E.doc), { geo: G.defGeo() })); return renderPanel();
      // цвет
      case 'filter': { const n = D.clone(E.doc); n.color.filter = { id: v, k: 1 }; setDoc(n); return renderPanel(); }
      case 'fcat': E.fcat = v; return renderPanel();
      case 'fedit': return filterEditSheet();
      case 'cube-import': return $('#f-cube').click();
      case 'tcat': E.tcat = v; return renderPanel();
      case 'tpl': return applyTemplate(v);
      case 'tpl-save': return saveTemplateSheet();
      case 'clip-copy': copyEdits(); return renderPanel();
      case 'clip-paste': return pasteEdits();
      case 'adjgrp': { E.adjGroup = v; const g = ADJ_GROUPS.find((x) => x[0] === v); if (g[2]) E.adjKey = g[2][0][0]; setAdjMode(); return renderPanel(); }
      case 'adjkey': E.adjKey = v; setAdjMode(); return renderPanel();
      // autoBase — какие значения поставило «Авто»: в шаблон/копию правок они уходят как «Авто» и пересчитываются по другому фото
      case 'autoenh': { const n = D.clone(E.doc), ae = E.src.autoEnh || (E.src.autoEnh = PX.ai.autoEnhance(E.src.proxy)); n.color.adj = Object.assign({}, n.color.adj, ae); n.color.autoBase = Object.assign({}, ae); setDoc(n); toast('Улучшено автоматически'); return renderPanel(); }
      case 'adjreset': { const n = D.clone(E.doc); const bf = n.color.back && n.color.back.f; n.color = { adj: {}, filter: n.color.filter }; if (bf) n.color.back = { f: bf }; setDoc(n); return renderPanel(); }
      case 'graincol': { const n = D.clone(E.doc); n.color.adj.grainColor = n.color.adj.grainColor ? 0 : 1; setDoc(n); return renderPanel(); }
      case 'ambcol': { const n = D.clone(E.doc); n.color.amb = Object.assign({ k: 0.5, x: 0.5, y: 0.3, size: 0.5 }, n.color.amb, { color: v }); setDoc(n); return renderPanel(); }
      case 'ambmode': { const n = D.clone(E.doc); n.color.amb = Object.assign({ k: 0.5, x: 0.5, y: 0.3, size: 0.5 }, n.color.amb, { mode: v }); setDoc(n); return renderPanel(); }
      case 'raycol': { const n = D.clone(E.doc); n.color.ray = Object.assign({ k: 0.5, x: 0.2, y: 0.05, len: 0.5 }, n.color.ray, { color: v }); setDoc(n); return renderPanel(); }
      case 'vistool': E.visTool = v; setAdjMode(); return renderPanel();
      case 'coltool': E.colTool = v; setAdjMode(); return renderPanel();
      case 'hslsel': E.hslSel = +v; return renderPanel();
      case 'gradez': E.gradeZone = v; return renderPanel();
      case 'curvech': E.curveCh = v; return renderPanel();
      case 'curve-reset': { const n = D.clone(E.doc); if (n.color.curves) n.color.curves[E.curveCh] = [[0, 0], [1, 1]]; setDoc(n); return renderPanel(); }
      case 'pt-del': { const n = D.clone(E.doc); n.color.points.splice(E.ptSel, 1); E.ptSel = -1; setDoc(n); return renderPanel(); }
      case 'smart': { const n = D.clone(E.doc); n.color.smart = { mode: v, k: (n.color.smart && n.color.smart.k) == null ? 1 : n.color.smart.k, d: smartDelta(v, pipe.globalL(E.doc, E.src, E.an, pipe.gl).L) }; setDoc(n); return renderPanel(); }
      case 'smart-off': { const n = D.clone(E.doc); delete n.color.smart; setDoc(n); return renderPanel(); }
      case 'face-enh': return faceEnhance();
      case 'face-off': { const n = D.clone(E.doc); faceSet(n, 0); setDoc(n); return renderPanel(); }
      case 'wb-pick': E.adjMode = E.adjMode === 'wb' ? null : 'wb'; drawUI(); return renderPanel();
      // ретушь
      case 'faces-retry': E.an.faces = undefined; E.faceErr = null; return ensureFaces();
      case 'retouch-off': { const n = D.clone(E.doc); n.ops = n.ops.filter((o) => o.type !== 'retouch' || o.quick); setDoc(n); return renderPanel(); }
      // удаление
      case 'rmmode': if (E.draft) commit(); rmReset(); luReset(); E.rmMode = v; renderPanel(); return drawUI();
      case 'rmneg': E.rmNeg = !E.rmNeg; return renderPanel();
      case 'erase-clear': E.erase = []; luPush(); return drawUI();
      case 'erase-do': {
        if (!E.erase.some((s) => !s.neg)) return toast('Сначала закрасьте объект');
        await doErase(); return renderPanel();
      }
      case 'rmperson': {
        if (!E.rmPerson && !(await ensureMask())) return;
        E.rmPerson = !E.rmPerson; updSelection(); luPush(); return renderPanel();
      }
      case 'rmsel-clear': E.rmWand = []; E.rmPerson = false; updSelection(); luPush(); return renderPanel();
      case 'rmwand-do': {
        if (!E.rmWand.length && !E.rmPerson) return toast('Сначала коснитесь объекта или нажмите «Человек»');
        const op = wandOp(); E.rmWand = []; E.rmPerson = false; E.rmSel = null; await doErase(op); return renderPanel();
      }
      case 'patch-new': if (E.draft) commit(); E.patch = null; E.cloneId = null; luPush(); renderPanel(); return drawUI();
      case 'mosstyle': E.mosStyle = v; mosNext(); return renderPanel();
      case 'mosshape': E.mosShape = v; return renderPanel();
      case 'liqtool': liqPick(v); renderPanel(); return drawUI();
      case 'liq-thaw': E.liqThaw = !E.liqThaw; return renderPanel();
      case 'liq-thaw-all': { const all = { tool: 'thaw', pts: [[0.5, 0.5]], r: 4, k: 1, v: 2 }, has = (q) => q && q.strokes.some((s) => s.tool === 'freeze'); // один штрих на весь кадр: сделанное под защитой не меняется
        if (E.liqTarget === 'layer') { if (has((selObj(['image', 'cut']) || {}).liq)) layerEdit((l) => { l.liq.strokes.push(Object.assign({}, all, { pts: [[0, 0]] })); }); } else setDraft((dd) => { for (const o of dd.ops) if (o.type === 'liquify' && has(o)) o.strokes.push(all); });
        commit(); return renderPanel(); }
      case 'liqtarget': E.liqTarget = v; if (E.draft) commit(); if (v === 'photo') E.sel = null; drawUI(); return renderPanel();
      case 'liq-reset': if (E.liqTarget === 'layer') { if (selObj(['image', 'cut'])) { layerEdit((l) => { delete l.liq; }); commit(); } return renderPanel(); }
        setDraft((dd) => { dd.ops = dd.ops.filter((o) => o.type !== 'liquify'); }); commit(); return renderPanel();
      // фон
      // вырезка
      case 'cuttool': cutState().tool = v; if (v === 'auto') await cutAuto(); return renderPanel();
      case 'cutcheck': cutState().checker = !E.cut.checker; drawUI(); return renderPanel();
      case 'cut-reset': { const c = cutState(); c.mask.getContext('2d').clearRect(0, 0, c.mask.width, c.mask.height); cutChanged(); luPush(); return renderPanel(); }
      case 'cut-png': {
        if (E.tab === 'cutout') { const c = cutState(); if (c.area <= 0.0005) return; const id = await cutAsset(); return saveCutPng(id, c.shift, c.feather); }
        const l = selObj(['cut']); if (l) return saveCutPng(l.mask, l.shift, l.feather); return;
      }
      // фон
      case 'bgsub': E.bgSub = v; if (opOf(E.doc, 'bg')) await bgSet(() => {}); else { if (v === 'person') ensureMask(); renderPanel(); } return;
      case 'bgcat': E.bgCat = v; renderPanel(); if (v === 'tex') drawBgThumbs(); return;
      case 'bgcolor': return bgSet((op) => { op.mode = 'color'; op.fill = v; delete op.grad; });
      case 'bggrad': { const g = PXBg.GRADS[+v]; return bgSet((op) => { op.mode = 'grad'; op.grad = { colors: g[1].slice(), angle: g[2] }; }); }
      case 'bgg0': case 'bgg1': return bgSet((op) => { const g = op.grad || { colors: ['#ffffff', '#000000'], angle: 135 }; const cs = g.colors.slice(); if (b.dataset.act === 'bgg0') cs[0] = v; else cs[cs.length - 1] = v; op.mode = 'grad'; op.grad = Object.assign({}, g, { colors: cs }); });
      case 'bgradial': return bgSet((op) => { op.grad = Object.assign({}, op.grad, { radial: !(op.grad && op.grad.radial) }); });
      case 'bgtex': return bgSet((op) => { op.mode = 'texture'; op.tex = v; });
      case 'bgphoto': { const f = await E.pickPhoto(); if (!f) return; const id = await task('Загружаю фото…', () => PXAssets.addPhoto(f)); return bgSet((op) => { op.mode = 'photo'; op.asset = id; }); }
      case 'bgblur': return bgSet((op) => { if (op.mode !== 'blur' || op.k == null) op.k = E.bgK; op.mode = 'blur'; });
      case 'bgnone': { await bgSet((op) => { op.mode = 'transparent'; }); return toast('Фон прозрачный — сохраните в PNG (формат «Авто» выберет его сам).'); }
      case 'bgolc': bgEdit((op) => { op.outline = Object.assign({ w: 0.006 }, op.outline, { color: v }); }); commit(); return renderPanel();
      // наложение
      case 'ov-add': return addPhotoLayer(false);
      case 'ov-dbl': return addPhotoLayer(true);
      case 'ovblend': layerEdit((l) => { l.blend = v; }); commit(); return renderPanel();
      case 'ov-flip': layerEdit((l) => { l.flipX = !l.flipX; }); commit(); return;
      case 'ov-flipy': layerEdit((l) => { l.flipY = !l.flipY; }); commit(); return;
      case 'ov-mask': E.ovMask = !E.ovMask; renderPanel(); return drawUI();
      case 'ov-mneg': E.ovNeg = v === '1'; return renderPanel();
      case 'ov-mclear': layerEdit((l) => { l.mask = { strokes: [] }; }); commit(); return;
      case 'ov-clip': { const l = selObj(['image']); if (l && l.clip !== 'person' && !(await ensureMask())) return; layerEdit((x) => { x.clip = x.clip === 'person' ? null : 'person'; }); commit(); return renderPanel(); }
      case 'ov-dup': { const n = D.clone(E.doc), f = D.findLayer(n, E.sel); if (!f) return; const c = reid(D.clone(f.layer)); c.x += 0.03; c.y += 0.03; const arr = D.siblings(n, f.parent); arr.splice(arr.indexOf(f.layer) + 1, 0, c); E.sel = c.id; setDoc(n); return renderPanel(); }
      // фигуры
      case 'shape': { const l = selObj(['shape']); if (!l) return addShape(v); layerEdit((x) => { x.shape = v; if (v === 'star' && !x.n) x.n = 5; if (v === 'poly' && !x.n) x.n = 6; if (v === 'line') { x.h = Math.min(x.h, 0.02); } }); commit(); return renderPanel(); }
      case 'shape-new': E.sel = null; compose(); return renderPanel();
      case 'shfill': {
        if (v === 'photo') { const f = await E.pickPhoto(); if (!f) return; const id = await task('Загружаю фото…', () => PXAssets.addPhoto(f)); layerEdit((l) => { l.fill = { type: 'photo', asset: id }; }); }
        else layerEdit((l) => { const g = PXBg.GRADS[0]; l.fill = v === 'color' ? { type: 'color', color: (l.fill && l.fill.color) || '#ff3b5c' } : v === 'grad' ? { type: 'grad', colors: g[1].slice(), angle: g[2] } : { type: 'none' }; if (v === 'none' && !(l.stroke && l.stroke.w)) l.stroke = { color: '#ffffff', w: 0.006 }; });
        commit(); return renderPanel();
      }
      case 'shphoto': { const f = await E.pickPhoto(); if (!f) return; const id = await task('Загружаю фото…', () => PXAssets.addPhoto(f)); layerEdit((l) => { l.fill = { type: 'photo', asset: id }; }); commit(); return renderPanel(); }
      case 'shcol': layerEdit((l) => { l.fill = { type: 'color', color: v }; }); commit(); return renderPanel();
      case 'shgrad': { const g = PXBg.GRADS[+v]; layerEdit((l) => { l.fill = { type: 'grad', colors: g[1].slice(), angle: g[2] }; }); commit(); return renderPanel(); }
      case 'shscol': layerEdit((l) => { l.stroke = Object.assign({ w: 0.006 }, l.stroke, { color: v }); }); commit(); return renderPanel();
      case 'shshadow': layerEdit((l) => { l.shadow = !l.shadow; }); commit(); return renderPanel();
      case 'bg': {
        if (!(await ensureMask())) return;
        const n = D.clone(E.doc); n.ops = n.ops.filter((o) => o.type !== 'bg');
        const op = { id: D.uid('B'), type: 'bg', mode: v === 'transparent' ? 'transparent' : v === 'blur' ? 'blur' : 'color' };
        if (v.startsWith('fill')) { const c = BGFILL[+v.slice(4)]; op.fill = c.length > 1 ? c : c[0]; }
        n.ops.push(op);
        await task('Меняю фон…', () => { setDoc(n); renderNow(false); });
        if (op.mode === 'transparent') toast('Фон прозрачный — сохраните в PNG (формат «Авто» выберет его сам).');
        return renderPanel();
      }
      case 'bg-off': { const n = D.clone(E.doc); n.ops = n.ops.filter((o) => o.type !== 'bg'); setDoc(n); return renderPanel(); }
      // эффекты
      case 'effcat': E.effCat = v; return renderPanel();
      case 'eff-none': setDraft((dd) => { dd.ops = dd.ops.filter((o) => o.type !== 'effect' || o.tool); }); commit(); E.effDraft = null; E.effMaskOn = false; return renderPanel();
      case 'rib-edit': return ribEditSheet(v);
      case 'mytpl': return myTemplateSheet(v);
      case 'tpl-none': { // «Нет» в шаблонах — снять шаблон (свои правки остаются); если шаблона нет — сбросить стиль целиком (кроме текстов)
        const n = D.clone(E.doc);
        if (n.color.tpl) { setDoc(dropTpl(n)); toast('Шаблон снят, свои правки остались. Вернуть — ↶'); return renderPanel(); }
        n.color = { adj: {}, filter: { id: 'none', k: 1 } }; n.ops = n.ops.filter((o) => o.type !== 'effect' || o.tool); n.frame = { type: 'none', pct: 0.04, color: '#ffffff' };
        setDoc(n); toast('Стиль сброшен: фильтр, настройки, эффекты и рамка. Вернуть — ↶'); return renderPanel();
      }
      case 'eff': {
        const rec = PX.effects.get(v); if (!rec) return;
        setDraft((dd) => {
          let op = E.effDraft && dd.ops.find((o) => o.id === E.effDraft);
          if (!op) { op = { id: D.uid('F'), type: 'effect', fx: v, s: 0.6 }; dd.ops.push(op); E.effDraft = op.id; }
          else if (op.fx !== v) { if (op.fx === 'filter') { op.s = 0.6; delete op.lut; } op.fx = v; delete op.p; delete op.duo; delete op.col; }
          if (v === 'datestamp' && !op.text) op.text = effDate();
        }, { fast: true });
        commit(); E.effParam = 's'; renderPanel();
        return effNeeds();
      }
      case 'efffcat': E.effFCat = v; return renderPanel();
      // фильтр шагом стека: новый шаг или замена выбранного
      case 'efffilter': {
        if (!PXFilters.get(v)) return;
        setDraft((dd) => {
          let op = E.effDraft && dd.ops.find((o) => o.id === E.effDraft);
          if (!op) { op = { id: D.uid('F'), type: 'effect', fx: 'filter', lut: v, s: 1 }; dd.ops.push(op); E.effDraft = op.id; }
          else { if (op.fx !== 'filter') { op.fx = 'filter'; op.s = 1; delete op.p; delete op.duo; delete op.col; delete op.text; } op.lut = v; }
        }, { fast: true });
        commit(); E.effParam = 's'; return renderPanel();
      }
      case 'efftog': effEdit((op) => { const rec = PX.effects.get(op.fx); if (rec) op.p = Object.assign({}, op.p, { [v]: effVal(op, rec, v) > 0.5 ? 0 : 1 }); }); commit(); renderPanel(); return effNeeds();
      case 'effp': E.effParam = v; return renderPanel();
      case 'effduo': effEdit((op) => { op.p = Object.assign({}, op.p, { a: +v }); delete op.duo; if (+v === PX.effects.DUO.length && !op.col) op.col = ['#1b1464', '#f9d423']; }); commit(); return renderPanel();
      case 'effc0': case 'effc1': effEdit((op) => { const c = (op.col || ['#1b1464', '#f9d423']).slice(); c[b.dataset.act === 'effc0' ? 0 : 1] = v; op.col = c; }); commit(); return renderPanel();
      case 'effmask': { // новая маска начинается с кисти «Только здесь»; у начатой — последний выбранный режим
        const o0 = effOp(); if (!(o0 && o0.mask && o0.mask.strokes.length)) E.effMM = 'only';
        if (o0) E.effMaskOn = true; renderPanel(); return drawUI();
      }
      // режим кисти — только для следующих мазков; у каждого мазка свой (e: 1 — «стереть эффект»)
      case 'effmm': E.effMM = v; return renderPanel();
      case 'effmask-clear': effEdit((op) => { delete op.mask; }); commit(); renderPanel(); return drawUI();
      case 'effmask-off': E.effMaskOn = false; renderPanel(); return drawUI();
      case 'effsel': E.effDraft = v; E.effParam = 's'; E.effMaskOn = false; return renderPanel();
      case 'effnew': E.effDraft = null; E.effMaskOn = false; return renderPanel();
      case 'effmv': setDraft((dd) => {
        const fx = dd.ops.filter((o) => o.type === 'effect' && !o.tool), i = fx.findIndex((o) => o.id === E.effDraft), j = i + +v; if (i < 0 || j < 0 || j >= fx.length) return;
        const a = dd.ops.indexOf(fx[i]), b = dd.ops.indexOf(fx[j]); [dd.ops[a], dd.ops[b]] = [dd.ops[b], dd.ops[a]];
      }); commit(); return renderPanel();
      case 'effdel': setDraft((dd) => { dd.ops = dd.ops.filter((o) => o.id !== E.effDraft); }); commit(); E.effDraft = null; E.effMaskOn = false; return renderPanel();
      // текст и стикеры
      case 'add-text': newText(); return;
      case 'ttplcat': E.tplCat = v; renderPanel(); return;
      case 'ttpl': { const t = PXTextStyles.get(v); if (!t) return; PXText.load(t.style.font); if (selObj(['text', 'sticker'])) tset((l) => { PXText.applyStyle(l, t.style); }); else newText(t.text, t.style); return; }
      case 'ttab': E.txtTab = v; return renderPanel();
      case 'tfcat': E.fontCat = v; return renderPanel();
      case 'tfont': PXText.load(v); return tset((l) => { l.font = v; });
      case 'font-imp': return importFontFile();
      case 'font-del': { const l = selObj(['text']); if (!l || !String(l.font).startsWith('u-')) return; await PXText.removeFont(l.font); tset((x) => { x.font = 'system'; }); return; }
      case 'tfill': return tset((l) => { const c = l.fill.color || (l.fill.colors && l.fill.colors[0]) || '#ffffff'; l.fill = v === 'color' ? { type: 'color', color: c } : v === 'grad' ? { type: 'grad', colors: l.fill.colors || PXBg.GRADS[0][1].slice(), angle: l.fill.angle == null ? 90 : l.fill.angle } : { type: 'tex', tex: l.fill.tex || 'marbleW' }; if (v === 'tex') setTimeout(drawBgThumbs, 0); });
      case 'tcolor': return tset((l) => { l.fill = { type: 'color', color: v }; });
      case 'tgrad': return tset((l) => { l.fill = { type: 'grad', colors: PXBg.GRADS[+v][1].slice(), angle: l.fill.angle == null ? 90 : l.fill.angle }; });
      case 'tg0': case 'tg1': return tset((l) => { const g = (l.fill.colors || ['#ffffff', '#000000']).slice(); g[b.dataset.act === 'tg0' ? 0 : g.length - 1] = v; l.fill = { type: 'grad', colors: g, angle: l.fill.angle == null ? 90 : l.fill.angle }; });
      case 'ttex': return tset((l) => { l.fill = { type: 'tex', tex: v }; });
      case 'tscol': return tset((l) => { l.stroke = Object.assign({ w: 0.08 }, l.stroke, { color: v }); });
      case 'ts2col': return tset((l) => { l.stroke2 = Object.assign({ w: 0.08 }, l.stroke2, { color: v }); });
      case 'tshadow': return tset((l) => { l.shadow = l.shadow ? null : { color: '#000000', op: 0.6, blur: 0.12, dx: 0, dy: 0.05 }; });
      case 'tshcol': return tset((l) => { l.shadow = Object.assign({ op: 0.6, blur: 0.12, dx: 0, dy: 0.05 }, l.shadow, { color: v }); });
      case 'tglow': return tset((l) => { l.glow = l.glow ? null : { color: '#ff2ec4', r: 0.25 }; });
      case 'tglcol': return tset((l) => { l.glow = Object.assign({ r: 0.25 }, l.glow, { color: v }); });
      case 'tplate': return tset((l) => { l.plate = l.plate ? null : { color: '#000000', op: 0.6, radius: 0.3, pad: 0.25 }; });
      case 'tplcol': return tset((l) => { l.plate = Object.assign({ op: 1, radius: 0.3, pad: 0.25 }, l.plate, { color: v }); });
      case 'tfmt': return tset((l) => { l[v] = !l[v]; });
      case 'tcase': return tset((l) => { l.tcase = v; });
      case 'talign': return tset((l) => { l.align = v; });
      case 'tvert': return tset((l) => { l.vertical = !l.vertical; });
      case 'tdepth': return tset((l) => { l.depth = l.depth ? null : { color: null, d: 0.1, angle: 135 }; });
      case 'tdcol': return tset((l) => { l.depth = Object.assign({ d: 0.1, angle: 135 }, l.depth, { color: v }); });
      // палитра
      case 'pick': E.pickColor = E.pickColor === v ? null : v; if (E.pickColor) toast('Коснитесь фото — возьму цвет'); return renderPanel();
      case 'wheel': { const cur0 = v === 'bcolor' ? E.brush.color : (() => { const l = selObj(['text']); if (!l) return '#ff3b5c'; const st = PXText.style(l); return { tcolor: st.fill.color, tscol: st.stroke && st.stroke.color, ts2col: st.stroke2 && st.stroke2.color, tshcol: st.shadow && st.shadow.color, tglcol: st.glow && st.glow.color, tplcol: st.plate && st.plate.color, tdcol: st.depth && st.depth.color }[v]; })(); return openWheel(v, cur0); }
      case 'del': { const n = D.clone(E.doc), f = D.findLayer(n, E.sel); if (f) { const arr = D.siblings(n, f.parent); arr.splice(arr.indexOf(f.layer), 1); } E.sel = null; setDoc(n); return renderPanel(); }
      // рисунок
      case 'bkind': E.brush.kind = v; return renderPanel();
      case 'bmode': E.brush.mode = v; return renderPanel();
      case 'bcolor': E.brush.color = v; pushRecent(v); return renderPanel();
      case 'bpcat': E.brush.patCat = v; return renderPanel();
      case 'bpat': E.brush.pat = v; return renderPanel();
      case 'btint': E.brush.tint = !E.brush.tint; return renderPanel();
      case 'btxt': { const t = PXBrush.TEXTS.find((x) => x[0] === v); if (!t) return; Object.assign(E.brush, { tpre: v, font: t[3], color: t[4], txt: '' }); PXText.load(t[3]); return renderPanel(); }
      case 'bfont': E.brush.font = v; PXText.load(v); return renderPanel();
      // рамка
      case 'ftype': setDraft((dd) => { dd.frame.type = v; if (v === 'canvas' && !dd.frame.ratio) { dd.frame.ratio = 1; dd.frame.pct = 0; } if (v !== 'canvas' && !dd.frame.pct) dd.frame.pct = 0.04; }); commit(); return renderPanel();
      case 'fcolor': setDraft((dd) => { dd.frame.color = v; }); commit(); return renderPanel();
      case 'fcolor2': setDraft((dd) => { dd.frame.color2 = v; }); commit(); return renderPanel();
      case 'fratio': { // «Оригинал» (-1) — пропорции фото с учётом поворота
        const info = G.info(E.doc.geo, E.src.w, E.src.h), r = +v === -1 ? info.pw / info.ph : +v;
        setDraft((dd) => { if (dd.frame.type !== 'canvas') { dd.frame.type = 'canvas'; dd.frame.pct = 0; } dd.frame.ratio = r; dd.frame.rname = b.dataset.n; }); commit(); return renderPanel();
      }
      case 'cv-off': setDraft((dd) => { if (dd.frame.type === 'canvas') dd.frame.type = 'none'; }); commit(); return renderPanel();
      case 'cropsub': if (E.draft) commit(); E.cropSub = v; renderPanel(); return render();
      case 'ffill': setDraft((dd) => { dd.frame.fill = v; if (v === 'grad' && !dd.frame.color2) dd.frame.color2 = '#000000'; }); commit(); return renderPanel();
    }
  });
  // Ретушь: одна операция на фото (кроме быстрой «Авто-ретуши»): per — по лицам, bodies — по фигурам, strokes — мазки кисти
  function rtOp(dd, make) {
    let op = dd.ops.find((o) => o.type === 'retouch' && !o.quick && !o.more);
    if (!op && make) { op = { id: D.uid('T'), type: 'retouch', per: [], bodies: [], strokes: [] }; dd.ops.push(op); }
    if (op && !op.per) { const N = PXRetouch.norm(op, (E.an.faces || []).length); op.per = JSON.parse(JSON.stringify(N.per)); delete op.bp; delete op.lipColor; delete op.p; }
    if (op) { op.bodies = op.bodies || []; op.strokes = op.strokes || []; }
    return op;
  }
  // Куда ложится новый мазок кисти: если это место уже «возвращали», мазок должен быть выше возврата — в отдельном шаге (more)
  function rtStrokeOp(dd) {
    const op = rtOp(dd, true); let j = -1; dd.ops.forEach((o, n) => { if (o.type === 'back' && n > dd.ops.indexOf(op) && R.skips(o, op)) j = n; }); if (j < 0) return op;
    let x = dd.ops.find((o, n) => n > j && o.type === 'retouch' && o.more); if (!x) dd.ops.push(x = { id: D.uid('T'), type: 'retouch', more: true, per: [], bodies: [], strokes: [] }); return x;
  }
  function rtRead(d) { const op = d.ops.find((o) => o.type === 'retouch' && !o.quick && !o.more), N = op ? PXRetouch.norm(op, (E.an.faces || []).length) : { per: [], bodies: [], strokes: [] }; N.has = !!op; for (const o of d.ops) if (o.more) N.strokes = N.strokes.concat(o.strokes); return N; }
  const rtFaceP = (d) => rtRead(d).per[Math.min(E.rtFace, Math.max(0, (E.an.faces || []).length - 1))] || {};
  const rtFaceVal = (k) => rtFaceP(cur())[k] || 0;
  // правка параметров выбранного лица (или всех лиц)
  function rtEach(dd, fn) {
    const op = rtOp(dd, true), nf = (E.an.faces || []).length;
    const ids = E.rtAll ? [...Array(nf).keys()] : [Math.min(E.rtFace, Math.max(0, nf - 1))];
    for (const i of ids) { op.per[i] = op.per[i] || {}; fn(op.per[i]); }
    for (let i = 0; i < nf; i++) if (!op.per[i]) op.per[i] = null;
  }
  function rtEdit(fn) { if (!(E.an.faces || []).length) return; const n = D.clone(E.draft || E.doc); rtEach(n, fn); rtClean(n); E.draft = null; setDoc(n); }
  // убрать пустую операцию
  function rtClean(dd) { const op = dd.ops.find((o) => o.type === 'retouch' && !o.quick && !o.more); if (op && op.per && !op.per.some((x) => PXRetouch.used(x)) && !op.bodies.some((x) => x && Object.values(x).some(Boolean)) && !op.strokes.length) dd.ops = dd.ops.filter((o) => o !== op); }
  function rtInput(key, v) {
    if (key === 'bsize') { E.rtBrush.size = v / 200; return; }
    if (key === 'bk') { E.rtBrush.k = v / 100; return; }
    if (key.startsWith('b:')) { const k = key.slice(2); return setDraft((d) => { const op = rtOp(d, true); op.bodies[E.rtBody] = Object.assign({}, op.bodies[E.rtBody], { [k]: v / 100 }); for (let i = 0; i < op.bodies.length; i++) if (!op.bodies[i]) op.bodies[i] = null; }, { fast: true }); }
    if (key === 'lookk') return setDraft((d) => rtEach(d, (pp) => { if (pp.look) pp.look.k = v / 100; }), { fast: true });
    if (key === 'mk') return setDraft((d) => rtEach(d, (pp) => { const it = E.rtMk, was = PXRetouch.eff(pp).mk[it] || { c: PXRetouch.MK[it][2][0][1] }; pp.mk = Object.assign({}, pp.mk, { [it]: Object.assign({ c: was.c }, was.finish ? { finish: was.finish } : {}, pp.mk && pp.mk[it], { k: v / 100 }) }); }), { fast: true });
    setDraft((d) => rtEach(d, (pp) => { pp[key] = v / 100; }), { fast: true });
  }
  // касание фото во вкладке «Ретушь»: выбрать лицо или человека
  function rtPick(u, v) {
    const asp = E.src.h / E.src.w;
    if (E.rtSeg === 'body') { const i = PXRetouch.poseAt(E.an.poses, u, v, asp); if (i >= 0 && i !== E.rtBody) { E.rtBody = i; renderPanel(); drawUI(); } return; }
    const i = PXRetouch.faceAt(E.an.faces, u, v, asp); if (i >= 0 && (i !== E.rtFace || E.rtAll)) { E.rtFace = i; E.rtAll = false; renderPanel(); drawUI(); }
  }
  function drawRetouchUI(k) {
    const pt = (q) => P3.apply(E.P.base, q.x * E.src.w, q.y * E.src.h);
    uctx.save(); uctx.strokeStyle = '#c8f53d'; uctx.lineWidth = 2 * k; uctx.setLineDash([6 * k, 5 * k]);
    if (E.rtSeg === 'body') {
      const ps = E.an.poses || []; if (ps.length > 1 && ps[E.rtBody]) { const q = ps[E.rtBody].filter((x) => x.v > 0.5).map(pt); if (q.length) { const xs = q.map((x) => x[0]), ys = q.map((x) => x[1]), pad = 12 * k; uctx.strokeRect(Math.min(...xs) - pad, Math.min(...ys) - pad, Math.max(...xs) - Math.min(...xs) + 2 * pad, Math.max(...ys) - Math.min(...ys) + 2 * pad); } }
    } else if (E.rtSeg !== 'brush') {
      const fs = E.an.faces || [];
      if (fs.length > 1) fs.forEach((f, i) => { if (!E.rtAll && i !== Math.min(E.rtFace, fs.length - 1)) return; const q = PXRetouch.I.oval.map((j) => pt(f[j])); uctx.beginPath(); q.forEach((p, j) => (j ? uctx.lineTo(p[0], p[1]) : uctx.moveTo(p[0], p[1]))); uctx.closePath(); uctx.stroke(); });
    }
    uctx.restore();
  }
  function editSel(fn, commitNow) {
    setDraft((dd) => { const f = D.findLayer(dd, E.sel); if (f) fn(f.layer); });
    if (commitNow) { commit(); renderPanel(); }
  }


  /* ================= Настройка: значения, режимы, умная коррекция ================= */
  const DEF_OBJ = { amb: { k: 0, x: 0.5, y: 0.3, size: 0.5, color: '#ffd08a' }, ray: { k: 0, x: 0.2, y: 0.05, len: 0.5, color: '#fff2d6' }, shine: { k: 0, thr: 0.5, rad: 0.4, warm: 0 }, smart: { k: 1 } };
  const defObj = (o) => Object.assign({}, DEF_OBJ[o] || {});
  function adjVal(c, key) { if (key === 'amb' || key === 'ray') return (c[key] && c[key].k) || 0; return c.adj[key] || 0; }
  function setAdjVal(c, key, v) { if (key === 'amb' || key === 'ray') c[key] = Object.assign(defObj(key), c[key] || {}, { k: v }); else c.adj[key] = v; }
  // Значение для сброса двойным касанием: у эффекта — сила 60 и исходные значения параметров рецепта,
  // у быстрой правки — 70, у кистей и допусков — их начальные значения
  function sliderDefault(k) {
    if (k === 'effp:o') return 100; // непрозрачность шага
    if (/^effp:/.test(k)) { const op = effOp(), rec = op && PX.effects.get(op.fx), q = rec && rec.params.find((x) => x.id === k.slice(5)); return q ? q.def : 60; }
    if (/^q:/.test(k)) return 70;
    if (k === 'fenh') return 50;
    return { fk: 100, tsize: 100, 'a:vigSize': 50, 'a:vigSoft': 50, 'x:shine.thr': 50, 'x:shine.rad': 40, 'x:amb.size': 50, 'x:ray.len': 50, 'x:smart.k': 100, 'pt:r': 15,
      effbr: 6, esize: 4, liqsize: 28, liqk: ({ warp: 70, push: 100, restore: 100 })[E.liqTool] || 50, backsize: 12, backk: 100, ovbr: 6, rmtol: 25, ssoft: 50, mos: 40, bop: 100, lop: 100, ovop: 100, cutsize: 4, cuttol: 18, bgk: 40, 'rt:bk': 70, 'rt:bsize': 10, jq: 100 }[k] || 0;
  }
  function setAdjMode() {
    let m = null;
    if (E.tab === 'adjust') {
      if (E.adjGroup === 'visual' && E.visTool === 'points') m = 'points';
      else if (E.adjGroup === 'vibe' && (E.adjKey === 'amb' || E.adjKey === 'ray')) m = E.adjKey;
    }
    E.adjMode = m;
    if (E.P) drawUI();
  }
  // Пиксель общей карты L (кадр до цвета) в точке холста → [r,g,b] 0..1
  function sampleL(cx, cy) {
    const L = pipe.lastL && pipe.lastL.L; if (!L) return [0.5, 0.5, 0.5];
    const [gx, gy] = canvasToG(cx, cy), x = U.clamp(Math.round(gx * L.width), 0, L.width - 1), y = U.clamp(Math.round(gy * L.height), 0, L.height - 1);
    const d = U.ctx(L).getImageData(Math.max(0, x - 1), Math.max(0, y - 1), 3, 3).data; let r = 0, g = 0, b = 0, n = d.length / 4;
    for (let i = 0; i < d.length; i += 4) { r += d[i]; g += d[i + 1]; b += d[i + 2]; }
    return [r / n / 255, g / n / 255, b / n / 255];
  }
  // Температура/оттенок, при которых цвет становится нейтрально-серым (обратная формула шейдера)
  function neutralize([r, g, b]) {
    const w = U.clamp((b - r) / 0.24, -1, 1), t = U.clamp((g - r - 0.12 * w) / 0.135, -1, 1);
    return { warmth: w, tint: t };
  }
  // Умная коррекция (Приложение A) по уменьшенной копии кадра L — до цвета, с эффектами:
  //   «Уровни» — полное растяжение 0,5–99,5 % яркости (чёрная и белая точки, контраст не больше ×4);
  //   «Баланс белого» — среднее «серого мира» и «белой точки» (1,5 % самых ярких, без пересвета);
  //   «Локальный контраст» — слабый CLAHE по яркости (считается в шейдере по той же L, здесь добавок нет).
  function smartDelta(mode, L = pipe.lastL.L) {
    if (mode === 'local') return {};
    const d = U.ctx(L).getImageData(0, 0, L.width, L.height).data, n = L.width * L.height, lum = new Float32Array(n);
    for (let i = 0; i < n; i++) lum[i] = (d[i * 4] * 0.2126 + d[i * 4 + 1] * 0.7152 + d[i * 4 + 2] * 0.0722) / 255;
    const s = Float32Array.from(lum).sort();
    if (mode === 'wb') {
      const thr = s[Math.floor(n * 0.985)]; let r = 0, g = 0, b = 0, wr = 0, wg = 0, wb = 0, wn = 0;
      for (let i = 0; i < n; i++) {
        const R = d[i * 4], G2 = d[i * 4 + 1], B2 = d[i * 4 + 2]; r += R; g += G2; b += B2;
        if (lum[i] >= thr && Math.max(R, G2, B2) < 250) { wr += R; wg += G2; wb += B2; wn++; }
      }
      const gw = neutralize([r / n / 255, g / n / 255, b / n / 255]);
      if (wn < n * 0.002) return { warmth: gw.warmth, tint: gw.tint };
      const wp = neutralize([wr / wn / 255, wg / wn / 255, wb / wn / 255]);
      return { warmth: U.clamp((gw.warmth + wp.warmth) / 2, -1, 1), tint: U.clamp((gw.tint + wp.tint) / 2, -1, 1) };
    }
    // яркость → (яркость + 0,35·b − 0,5)·(1 + контраст) + 0,5: точка lo уходит в 0, hi — в 1
    const lo = s[Math.floor(n * 0.005)], hi = s[Math.min(n - 1, Math.floor(n * 0.995))], a = Math.min(4, 1 / Math.max(0.05, hi - lo));
    return { contrast: a - 1, brightness: U.clamp((1 - lo - hi) / 0.7, -1.4, 1.4) };
  }

  async function faceEnhance() {
    await ensureFaces();
    if (!E.an.faces || !E.an.faces.length) return toast('Лицо не найдено');
    const n = D.clone(E.doc), op = rtOp(n, true);
    for (let i = 0; i < E.an.faces.length; i++) { const pp = (op.per[i] = op.per[i] || {}); pp.auto = Math.max(pp.auto || 0, 0.5); }
    await task('Улучшаю лицо…', () => { setDoc(n); renderNow(false); });
    renderPanel();
  }
  // сила «Улучшить лицо» = наибольшее «Авто» ретуши среди лиц; правка — у всех лиц сразу
  function faceAuto(d) { return (E.an.faces || []).length ? Math.max(0, ...rtRead(d).per.map((p) => (p && p.auto) || 0)) : 0; }
  function faceSet(d, v) { const op = rtOp(d, true); for (let i = 0; i < E.an.faces.length; i++) { const pp = (op.per[i] = op.per[i] || {}); pp.auto = v; } if (!v) rtClean(d); }

  /* ================= Быстрая правка ================= */
  // Включён ли пункт и его сила (у «Авто-ретуши» — своя операция ретуши с меткой quick)
  function quickOp(d) { return d.ops.find((o) => o.type === 'retouch' && o.quick); }
  function quickOn(d, k) { return k === 'face' ? !!quickOp(d) : !!d.color.quick && d.color.quick[k] != null; }
  function quickVal(d, k) { if (k === 'face') { const op = quickOp(d); return op ? (op.k != null ? op.k : 0.7) : 0; } return (d.color.quick && d.color.quick[k]) || 0; }
  // Касание невыбранного пункта — выбрать (выключенный при этом включается с прежней силой, впервые — 70);
  // касание выбранного — выключить/включить. Сила выключенного запоминается до повторного включения.
  async function quickToggle(k) {
    const was = E.quickSel, on = quickOn(E.doc, k), mem = E.quickMem;
    E.quickSel = k;
    if (was !== k && on) return renderPanel();
    const n = D.clone(E.doc);
    if (k === 'face') {
      const i = n.ops.findIndex((o) => o.type === 'retouch' && o.quick);
      if (i >= 0) { mem.face = quickVal(n, 'face'); n.ops.splice(i, 1); }
      else {
        await ensureFaces();
        if (!E.an.faces || !E.an.faces.length) { toast('Лицо не найдено'); return renderPanel(); }
        const v = mem.face != null ? mem.face : 0.7;
        n.ops.push({ id: D.uid('T'), type: 'retouch', quick: true, k: v, p: { auto: v } });
      }
      await task('Применяю…', () => { setDoc(n); renderNow(false); });
      return renderPanel();
    }
    const q = (n.color.quick = Object.assign({}, n.color.quick));
    if (on) { mem[k] = q[k]; delete q[k]; }
    else { q[k] = mem[k] != null ? mem[k] : 0.7; if (k === 'auto' && !q.autoD) q.autoD = PX.ai.autoEnhance(E.src.proxy); }
    setDoc(n); renderPanel();
  }
  function quickSet(d, k, v) {
    if (k === 'face') { const op = d.ops.find((o) => o.type === 'retouch' && o.quick); if (op) { op.k = v; op.p = { auto: v }; delete op.bp; delete op.lipColor; } return; }
    d.color.quick = Object.assign({}, d.color.quick); d.color.quick[k] = v;
  }

  /* ================= Кривые ================= */
  function initCurve() {
    const cv = $('#curve'), cx = cv.getContext('2d'), W = cv.width, H = cv.height;
    const pts = () => { const c = cur().color.curves; return ((c && c[E.curveCh]) || [[0, 0], [1, 1]]).map((p) => p.slice()); };
    const col = { rgb: '#ffffff', r: '#ff5a5a', g: '#5aff8a', b: '#5aa8ff' }[E.curveCh];
    function draw() {
      cx.clearRect(0, 0, W, H); cx.fillStyle = 'rgba(16,16,20,.62)'; cx.fillRect(0, 0, W, H); // полупрозрачно: кривая поверх фото
      cx.strokeStyle = '#ffffff22'; cx.lineWidth = 1;
      for (let i = 1; i < 4; i++) { cx.beginPath(); cx.moveTo((W * i) / 4, 0); cx.lineTo((W * i) / 4, H); cx.moveTo(0, (H * i) / 4); cx.lineTo(W, (H * i) / 4); cx.stroke(); }
      cx.strokeStyle = '#ffffff33'; cx.beginPath(); cx.moveTo(0, H); cx.lineTo(W, 0); cx.stroke();
      const p = pts(), t = PX.GL.curveTable(p);
      cx.strokeStyle = col; cx.lineWidth = 3; cx.beginPath();
      for (let i = 0; i < 256; i++) { const x = (i / 255) * W, y = (1 - t[i]) * H; i ? cx.lineTo(x, y) : cx.moveTo(x, y); } cx.stroke();
      cx.fillStyle = col; for (const [x, y] of p) { cx.beginPath(); cx.arc(x * W, (1 - y) * H, 11, 0, 7); cx.fill(); }
    }
    draw();
    let drag = -1, lastTap = 0;
    const pos = (e) => { const r = cv.getBoundingClientRect(); return [U.clamp((e.clientX - r.left) / r.width, 0, 1), U.clamp(1 - (e.clientY - r.top) / r.height, 0, 1)]; };
    const save = (p) => { setDraft((d) => { d.color.curves = Object.assign({ rgb: [[0, 0], [1, 1]], r: [[0, 0], [1, 1]], g: [[0, 0], [1, 1]], b: [[0, 0], [1, 1]] }, d.color.curves); d.color.curves[E.curveCh] = p; }); draw(); };
    cv.onpointerdown = (e) => {
      e.preventDefault(); try { cv.setPointerCapture(e.pointerId); } catch (err) {}
      const [x, y] = pos(e), p = pts(), r = cv.getBoundingClientRect(), tol = 22 / r.width;
      let i = p.findIndex((q) => Math.abs(q[0] - x) < tol && Math.abs(q[1] - y) < tol * (r.width / r.height));
      const now = Date.now();
      if (i > 0 && i < p.length - 1 && now - lastTap < 300) { p.splice(i, 1); save(p); commit(); drag = -1; return; }
      lastTap = now;
      if (i < 0) { p.push([x, y]); p.sort((a, b) => a[0] - b[0]); i = p.findIndex((q) => q[0] === x && q[1] === y); save(p); }
      drag = i;
    };
    cv.onpointermove = (e) => {
      if (drag < 0) return; const p = pts(), [x, y] = pos(e);
      const lo = drag > 0 ? p[drag - 1][0] + 0.01 : 0, hi = drag < p.length - 1 ? p[drag + 1][0] - 0.01 : 1;
      p[drag] = [drag === 0 ? 0 : drag === p.length - 1 ? 1 : U.clamp(x, lo, hi), y]; save(p);
    };
    cv.onpointerup = cv.onpointercancel = () => { if (drag >= 0 && E.draft) commit(); drag = -1; };
  }

  /* ================= Отметки на фото (точки, источники света) ================= */
  function drawAdjustUI(k) {
    if (E.tab !== 'adjust' || !E.P) return;
    const c = cur().color, I = E.P.F.I;
    if (E.adjMode === 'points') {
      (c.points || []).forEach((q, i) => {
        const [x, y] = P3.apply(E.P.base, q.x * E.src.w, q.y * E.src.h), rr = q.r * Math.max(I.w, I.h);
        uctx.save(); uctx.setLineDash([6 * k, 6 * k]); uctx.strokeStyle = '#ffffff99'; uctx.lineWidth = 1.5 * k; uctx.beginPath(); uctx.arc(x, y, rr, 0, 7); uctx.stroke(); uctx.restore();
        uctx.beginPath(); uctx.arc(x, y, 11 * k, 0, 7); uctx.fillStyle = i === E.ptSel ? '#c8f53d' : '#ffffffcc'; uctx.fill(); uctx.lineWidth = 2 * k; uctx.strokeStyle = '#000'; uctx.stroke();
      });
    }
    if (E.adjMode === 'amb' || E.adjMode === 'ray') {
      const o = Object.assign(defObj(E.adjMode), c[E.adjMode] || {}), x = I.x + o.x * I.w, y = I.y + o.y * I.h;
      uctx.beginPath(); uctx.arc(x, y, 14 * k, 0, 7); uctx.fillStyle = '#c8f53d'; uctx.fill(); uctx.lineWidth = 2 * k; uctx.strokeStyle = '#000'; uctx.stroke();
      uctx.fillStyle = '#000'; uctx.font = `${16 * k}px sans-serif`; uctx.textAlign = 'center'; uctx.textBaseline = 'middle'; uctx.fillText(E.adjMode === 'ray' ? '☀' : '✦', x, y);
    }
  }
  // Касание фото во вкладке «Настройка». Возвращает жест или null.
  function adjustPointer(e) {
    const [cx, cy] = toCanvas(e.clientX, e.clientY), k = view.width / Math.max(1, view.getBoundingClientRect().width);
    if (E.adjMode === 'wb') {
      const nz = neutralize(sampleL(cx, cy)), n = D.clone(E.doc); n.color.adj.warmth = nz.warmth; n.color.adj.tint = nz.tint;
      E.adjMode = null; setDoc(n); renderPanel(); toast('Баланс белого выставлен'); return { mode: 'none' };
    }
    if (E.adjMode === 'points') {
      const pts = cur().color.points || [];
      let i = pts.findIndex((q) => { const [x, y] = P3.apply(E.P.base, q.x * E.src.w, q.y * E.src.h); return Math.hypot(x - cx, y - cy) < 26 * k; });
      if (i < 0) {
        if (pts.length >= 8) { toast('Не больше 8 точек'); return { mode: 'none' }; }
        const [sx, sy] = canvasToSrc(cx, cy), [u, v] = srcNorm(sx, sy);
        setDraft((d) => { d.color.points = (d.color.points || []).concat([{ x: u, y: v, r: 0.15, b: 0, c: 0, s: 0, w: 0, st: 0, col: sampleL(cx, cy) }]); });
        i = pts.length; E.ptSel = i; commit(); renderPanel();
      } else if (i !== E.ptSel) { E.ptSel = i; renderPanel(); drawUI(); }
      return { mode: 'pt', i };
    }
    if (E.adjMode === 'amb' || E.adjMode === 'ray') { moveLight(cx, cy); return { mode: 'light' }; }
    return null;
  }
  function moveLight(cx, cy) {
    const [gx, gy] = canvasToG(cx, cy), key = E.adjMode;
    setDraft((d) => { d.color[key] = Object.assign(defObj(key), d.color[key] || {}, { x: U.clamp(gx, 0, 1), y: U.clamp(gy, 0, 1) }); if (!d.color[key].k) d.color[key].k = 0.5; });
  }

  // пока ползунок движется — превью в половинном масштабе (в 4 раза меньше пикселей), полное — через 0,3 с после остановки
  const FAST = { fast: true };
  panel.addEventListener('input', (e) => {
    const t = e.target, k = t.dataset.in; if (!k) return;
    const v = +t.value, out = t.parentElement && t.parentElement.querySelector('b');
    if (out) out.textContent = Math.round(v);
    if (BRUSH_IN.test(k)) setTimeout(() => ringShow(k), 0); // круг кисти в середине фото: видно и размер, и силу
    const [kind, key] = k.includes(':') ? [k.slice(0, k.indexOf(':')), k.slice(k.indexOf(':') + 1)] : [k, null];
    if (kind === 'a') setDraft((d) => setAdjVal(d.color, key, v / 100), FAST);
    else if (kind === 'x') setDraft((d) => { const [o, f] = key.split('.'); d.color[o] = Object.assign(defObj(o), d.color[o] || {}); d.color[o][f] = v / 100; }, FAST);
    else if (kind === 'hsl') setDraft((d) => { const nm = HSL_SW[E.hslSel][0]; d.color.hsl = d.color.hsl || {}; const cur3 = (d.color.hsl[nm] || [0, 0, 0]).slice(); cur3[+key] = v / 100; d.color.hsl[nm] = cur3; }, FAST);
    else if (kind === 'grade') setDraft((d) => { d.color.grade = d.color.grade || {}; const z = Object.assign({}, d.color.grade[E.gradeZone]); z[key] = key === 'h' ? v / 360 : v / 100; d.color.grade[E.gradeZone] = z; }, FAST);
    else if (kind === 'pt') setDraft((d) => { const q = d.color.points[E.ptSel]; if (q) q[key] = v / 100; }, FAST);
    else if (kind === 'q') setDraft((d) => quickSet(d, key, v / 100), FAST);
    else if (k === 'fenh') setDraft((d) => faceSet(d, v / 100), FAST);
    else if (k === 'fk') setDraft((d) => { d.color.filter.k = v / 100; }, FAST);
    else if (k === 'straight') { cropEl.classList.add('fine'); setDraft((d) => { d.geo.straighten = v; }); }
    else if (k === 'persV' || k === 'persH') setDraft((d) => { d.geo[k] = v / 100; });
    else if (kind === 'rt') rtInput(key, v);
    else if (kind === 'effp') {
      effEdit((op) => {
        const rec = PX.effects.get(op.fx), q = key === 's' || key === 'o' ? null : rec.params.find((x) => x.id === key);
        if (key === 'o') { if (v >= 100) delete op.opacity; else op.opacity = v / 100; } else if (!q) op.s = v / 100; else { op.p = Object.assign({}, op.p, { [key]: q.int ? Math.round(v) : v / 100 }); if (rec.id === 'duo') delete op.duo; }
      }, true);
      const b = $('.prm.on i', panel); if (b) b.textContent = String(Math.round(v));
    }
    else if (k === 'effbr') E.effBrush = v / 100;
    else if (k === 'txt') tlive((l) => { l.text = t.value; });
    else if (k === 'tsize') setDraft((d) => { const f = D.findLayer(d, E.sel); if (f) f.layer.scale = v / 100; });
    else if (k === 'bsize') E.brush.size = v / 1000;
    else if (k === 'bop') E.brush.op = v / 100;
    else if (k === 'btxtc') E.brush.txt = t.value;
    else if (k === 'tsw') tlive((l) => { l.stroke = v > 0 ? Object.assign({ color: '#000000' }, l.stroke, { w: v / 100 }) : null; });
    else if (k === 'ts2w') tlive((l) => { l.stroke2 = v > 0 ? Object.assign({ color: '#ffffff' }, l.stroke2, { w: v / 100 }) : null; });
    else if (k === 'tshb' || k === 'tshx' || k === 'tshy' || k === 'tshop') tlive((l) => { l.shadow = Object.assign({ color: '#000000', op: 0.6, blur: 0.12, dx: 0, dy: 0.05 }, l.shadow, { [{ tshb: 'blur', tshx: 'dx', tshy: 'dy', tshop: 'op' }[k]]: v / 100 }); });
    else if (k === 'tglr') tlive((l) => { l.glow = Object.assign({ color: '#ff2ec4' }, l.glow, { r: v / 100 }); });
    else if (k === 'tplr' || k === 'tplp' || k === 'tplop') tlive((l) => { l.plate = Object.assign({ color: '#000000', op: 0.6, radius: 0.3, pad: 0.25 }, l.plate, { [{ tplr: 'radius', tplp: 'pad', tplop: 'op' }[k]]: v / 100 }); });
    else if (k === 'tsp') tlive((l) => { l.spacing = v / 100; });
    else if (k === 'tlh') tlive((l) => { l.lineH = v / 100; });
    else if (k === 'tarc') tlive((l) => { l.arc = v / 100; });
    else if (k === 'tdd') tlive((l) => { l.depth = Object.assign({ color: null, angle: 135 }, l.depth, { d: v / 100 }); });
    else if (k === 'tdang') tlive((l) => { l.depth = Object.assign({ color: null, d: 0.1 }, l.depth, { angle: v }); });
    else if (k === 'tgang') tlive((l) => { if (l.fill && l.fill.type === 'grad') l.fill = Object.assign({}, l.fill, { angle: v }); });
    else if (k === 'esize') E.eraseSize = v / 100;
    else if (k === 'cuttol') cutState().tol = v / 100;
    else if (k === 'cutsize') cutState().size = v / 100;
    else if (k === 'cutfe') { cutState().feather = v / 100 * 0.02; E.cut.ver++; drawUI(); }
    else if (k === 'cutsh') { cutState().shift = v / 100 * 0.01; E.cut.ver++; drawUI(); }
    else if (k === 'bgsh') bgEdit((op) => { op.shadow = v / 100; });
    else if (k === 'bgolw') bgEdit((op) => { op.outline = Object.assign({ color: '#ffffff' }, op.outline, { w: v / 100 * 0.02 }); });
    else if (k === 'bgk') { E.bgK = v / 100; if ((opOf(E.doc, 'bg') || {}).mode === 'blur') bgEdit((op) => { op.k = E.bgK; }); }
    else if (k === 'bgsht') bgEdit((op) => { if (!op.mask) op.shift = v / 100 * 0.01; });
    else if (k === 'bgfe') bgEdit((op) => { if (!op.mask) op.feather = v / 100 * 0.02; });
    else if (k === 'bgang') bgEdit((op) => { if (op.grad) op.grad = Object.assign({}, op.grad, { angle: v }); });
    else if (k === 'ovop') layerEdit((l) => { l.opacity = v / 100; });
    else if (k === 'ovbr') E.ovBrush = v / 100;
    else if (k === 'shw') layerEdit((l) => { l.w = v / 100; });
    else if (k === 'shh') layerEdit((l) => { l.h = v / 100; });
    else if (k === 'shn') layerEdit((l) => { l.n = Math.round(v); });
    else if (k === 'shr') layerEdit((l) => { l.radius = v / 100; });
    else if (k === 'sht') layerEdit((l) => { l.thick = v / 100; });
    else if (k === 'shsw') layerEdit((l) => { l.stroke = v > 0 ? Object.assign({ color: '#ffffff' }, l.stroke, { w: v / 1000 }) : null; });
    else if (k === 'rmtol') E.rmTol = v / 100;
    else if (k === 'ssoft') { E.stampSoft = v / 100; if (E.cloneId && cur().ops.some((o) => o.id === E.cloneId)) setDraft((d) => { d.ops.find((o) => o.id === E.cloneId).soft = E.stampSoft; }, FAST); }
    else if (k === 'mos') { E.mosS = v / 100; mosNext(); }
    else if (k === 'backsize') E.backSize = v / 100;
    else if (k === 'backk') E.backK = v / 100;
    else if (k === 'liqsize') E.liqSize = v / 100;
    else if (k === 'liqk') E.liqK = E.liqKs[E.liqTool] = v / 100;
    else if (k === 'fpct') setDraft((d) => { d.frame.pct = v / 100; });
    else if (k === 'frad') setDraft((d) => { d.frame.radius = v / 100; });
  });
  // Ползунок отпустили — это шаг истории (если он менял фото, а не только кисть)
  panel.addEventListener('change', (e) => {
    const k = e.target.dataset.in || ''; cropEl.classList.remove('fine');
    if (k === 'bgk' && (opOf(E.doc, 'bg') || {}).mode !== 'blur') return fireAct('bgblur'); // ползунок сам включает размытие фона
    if (/^effp:/.test(k)) effRelease();
    if (BRUSH_IN.test(k)) ringHide(700);
    if (k === 'cutfe' || k === 'cutsh') luPush();
    if (!E.draft) return;
    if (/^t(sw|s2w)$/.test(k)) setTimeout(renderPanel, 0);
    if (k === 'bgolw' || k === 'shsw') setTimeout(renderPanel, 0);
    commit(); if (/^(a:|x:|q:|pt:|bp:|fenh)/.test(k)) refreshDots();
    hintOnce('slreset', 'Двойное касание ползунка — сброс к исходному значению');
  });
  // Двойное касание ползунка — сброс. Считаются только касания, а не перетаскивания: палец отпущен быстрее 300 мс
  // и сдвинулся меньше 8 px; оба касания — по одному и тому же ползунку (панель между ними может перерисоваться).
  let slDown = null, slTap = null;
  // время — по меткам самих событий: пока идёт отрисовка, касания копятся в очереди, а их метки остаются точными
  panel.addEventListener('pointerdown', (e) => { const t = e.target; slDown = t.type === 'range' ? { k: t.dataset.in, at: e.timeStamp, x: e.clientX, y: e.clientY } : null; });
  panel.addEventListener('pointercancel', () => { slDown = slTap = null; });
  panel.addEventListener('pointerup', (e) => {
    const t = e.target, d = slDown, now = e.timeStamp; slDown = null;
    if (t.type !== 'range' || !d || d.k !== t.dataset.in || now - d.at > 300 || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 8) { slTap = null; return; }
    if (!slTap || slTap.k !== d.k || now - slTap.at > 400) { slTap = { k: d.k, at: now }; return; }
    slTap = null; t.value = sliderDefault(t.dataset.in); t.dispatchEvent(new Event('input', { bubbles: true })); t.dispatchEvent(new Event('change', { bubbles: true }));
  });

  /* ================= обрезка ================= */
  function syncCrop() {
    const on = E.tab === 'crop' && E.cropSub !== 'canvas' && E.src && !E.cmp;
    cropEl.hidden = !on; if (!on) return;
    const c = cur().geo.crop;
    Object.assign(cropEl.style, { left: c.x * 100 + '%', top: c.y * 100 + '%', width: c.w * 100 + '%', height: c.h * 100 + '%' });
  }
  function setRatio(i) {
    const info = G.info(E.doc.geo, E.src.w, E.src.h), pw = info.pw, ph = info.ph, v = RATIOS[i][1];
    E.cratioSel = i;
    const r = v === -1 ? pw / ph : v; // «Оригинал» — пропорции фото (с учётом поворота)
    const n = D.clone(E.doc);
    if (v === 0) n.geo.crop = { x: 0, y: 0, w: 1, h: 1 };
    else { const rn = (r * ph) / pw; let w = 1, h = w / rn; if (h > 1) { h = 1; w = rn; } n.geo.crop = { x: (1 - w) / 2, y: (1 - h) / 2, w, h }; }
    if (v === 0) delete n.geo.ratio; else n.geo.ratio = RATIOS[i][0]; // выбранная пропорция хранится в документе
    E.cratio = v === 0 ? 0 : (r * ph) / pw;
    setDoc(n); renderPanel();
  }
  // Выбранная пропорция при возврате в «Обрезку» (и после поворота, отмены): подпись из документа, если рамка
  // ей всё ещё соответствует; после поворота на 90° — пропорция той же формы (4:5 → 5:4); иначе «Свободно».
  function syncRatio() {
    const g = cur().geo, info = G.info(g, E.src.w, E.src.h), pw = info.pw, ph = info.ph, a = (g.crop.w * pw) / (g.crop.h * ph);
    const rOf = (v) => (v === -1 ? pw / ph : v), fits = (v) => v !== 0 && Math.abs(rOf(v) / a - 1) < 0.01;
    let i = g.ratio ? RATIOS.findIndex(([n, v]) => n === g.ratio && fits(v)) : 0;
    if (i < 0) i = Math.max(0, RATIOS.findIndex(([, v], j) => j > 1 && fits(v)));
    E.cratioSel = i; E.cratio = i ? (rOf(RATIOS[i][1]) * ph) / pw : 0;
  }
  let cd = null;
  cropEl.addEventListener('pointerdown', (e) => {
    e.stopPropagation(); e.preventDefault();
    try { cropEl.setPointerCapture(e.pointerId); } catch (err) {}
    cd = { h: e.target.dataset.h || 'move', x: e.clientX, y: e.clientY, c: { ...cur().geo.crop } };
  });
  cropEl.addEventListener('pointermove', (e) => {
    if (!cd) return;
    const r = wrap.getBoundingClientRect(), dx = (e.clientX - cd.x) / r.width, dy = (e.clientY - cd.y) / r.height, mn = 0.05;
    let { x, y, w, h } = cd.c;
    if (cd.h === 'move') { x = U.clamp(x + dx, 0, 1 - w); y = U.clamp(y + dy, 0, 1 - h); }
    else {
      let x0 = x, y0 = y, x1 = x + w, y1 = y + h;
      if (cd.h.includes('l')) x0 = U.clamp(x + dx, 0, x1 - mn); else x1 = U.clamp(x1 + dx, x0 + mn, 1);
      if (cd.h.includes('t')) y0 = U.clamp(y + dy, 0, y1 - mn); else y1 = U.clamp(y1 + dy, y0 + mn, 1);
      const rn = E.cratioSel ? E.cratio : 0; // 0 — «Свободно»
      if (rn > 0) { let nw = x1 - x0, nh = y1 - y0; if (nw / nh > rn) nw = nh * rn; else nh = nw / rn; if (cd.h.includes('l')) x0 = x1 - nw; else x1 = x0 + nw; if (cd.h.includes('t')) y0 = y1 - nh; else y1 = y0 + nh; }
      x = x0; y = y0; w = x1 - x0; h = y1 - y0;
    }
    if (!E.draft) E.draft = D.clone(E.doc);
    E.draft.geo.crop = { x, y, w, h }; syncCrop();
  });
  const endCrop = () => { if (cd) { cd = null; if (E.draft) commit(); } };
  cropEl.addEventListener('pointerup', endCrop); cropEl.addEventListener('pointercancel', endCrop);

  /* ================= жесты на сцене ================= */
  const ptrs = new Map(); let gm = null, liqTick = 0, lastTap = { t: 0, x: 0, y: 0 };
  const stagePt = (e) => ({ x: e.clientX, y: e.clientY });
  function hitTest(cx, cy, kinds) {
    const [x, y] = toCanvas(cx, cy), k = view.width / Math.max(1, view.getBoundingClientRect().width), en = env();
    const list = cur().layers;
    for (let i = list.length - 1; i >= 0; i--) {
      const l = list[i]; const ks = kinds || objKinds(E.tab) || ['text', 'sticker']; if (!l.visible || l.locked || !ks.includes(l.kind)) continue;
      const [w, h] = R.measure(l, en), m = R.objMatrix(E.P.base, l, en), [lx, ly] = M.apply(M.inv(m), x, y), [X, Y] = frameXY(m, w, h, 16 * k / M.scale(m), 15 * k);
      if (Math.abs(lx) <= X && Math.abs(ly) <= Y) return l;
    }
    return null;
  }
  stage.addEventListener('pointerdown', (e) => {
    if (!E.src || E.cmp || e.target.closest('#crop') || e.target.closest('#split') || e.target.closest('.ovl')) return;
    try { stage.setPointerCapture(e.pointerId); } catch (err) {}
    ptrs.set(e.pointerId, stagePt(e));
    if (ptrs.size === 1) {
      const now = Date.now();
      const onObj = objKinds(E.tab) && hitTest(e.clientX, e.clientY);
      // главный экран (инструмент не открыт): касание текста на фото открывает «Текст» с ним; второе касание — правка текста
      const homeText = !E.tab && hitTest(e.clientX, e.clientY, ['text', 'sticker']), dbl = now - lastTap.t < 300 && Math.hypot(e.clientX - lastTap.x, e.clientY - lastTap.y) < 30, sel0 = E.sel;
      if (!onObj && !homeText && now - lastTap.t < 280 && Math.hypot(e.clientX - lastTap.x, e.clientY - lastTap.y) < 30 && !['draw', 'erase', 'reshape', 'cutout'].includes(E.tab) && !(E.tab === 'retouch' && E.rtSeg === 'brush') && !E.pickColor && !(E.tab === 'effects' && E.effMaskOn) && !(E.tab === 'overlay' && E.ovMask) && !backOn()) { E.view = { z: 1, x: 0, y: 0 }; applyView(); lastTap.t = 0; gm = null; return; }
      lastTap = { t: now, x: e.clientX, y: e.clientY };
      if (backOn()) {
        const [cx, cy] = toCanvas(e.clientX, e.clientY), st = { pts: [rp(srcNorm(...canvasToSrc(cx, cy)))], w: bw(E.backSize) }; if (E.backK < 1) st.k = E.backK;
        E.draft = D.clone(E.doc); if (!backAdd(E.draft, E.tab, st)) { E.draft = null; gm = { mode: 'none' }; return toast('Возвращать пока нечего: здесь ещё ничего не менялось'); }
        gm = { mode: 'back', id: e.pointerId, st }; return render({ fast: true });
      }
      if (E.tab === 'adjust' && E.adjMode) { gm = adjustPointer(e); if (gm) { gm.id = e.pointerId; return; } }
      const [cx, cy] = toCanvas(e.clientX, e.clientY), [sx, sy] = canvasToSrc(cx, cy), [u, v] = rp(srcNorm(sx, sy));
      if (E.pickColor) { const a = E.pickColor, c = pickAt(cx, cy); E.pickColor = null; gm = { mode: 'none' }; fireAct(a, c); pushRecent(c); return; }
      if (E.tab === 'draw') {
        if (!E.draft) E.draft = D.clone(E.doc);
        const b = E.brush, w = bw(b.size), t0 = Date.now();
        if (b.kind === 'erase') {
          const ls = []; D.walk(E.draft.layers, (x) => { if (x.kind === 'drawing' && x.visible && !x.locked) ls.push(x); });
          if (!ls.length) { toast('Стирать нечего: рисунков пока нет'); gm = null; return; }
          const st = { pts: [[u, v]], w, mode: 'erase', t: t0 }; for (const x of ls) x.strokes.push(st);
          gm = { mode: 'stroke', st, id: e.pointerId, layers: ls }; compose(); return;
        }
        let l = E.drawLayer && D.findLayer(E.draft, E.drawLayer);
        if (!l) { const nl = D.newLayer('drawing', { strokes: [] }); E.draft.layers.push(nl); E.drawLayer = nl.id; l = { layer: nl }; }
        const st = { pts: [[u, v]], w, color: b.color, mode: b.kind === 'brush' ? b.mode : b.kind, seed: (Math.random() * 2147483647) | 0, t: t0 };
        if (b.op < 1) st.op = b.op;
        if (b.kind === 'pattern') { st.pat = b.pat; if (b.tint) st.tint = true; }
        if (b.kind === 'text') { const tp = PXBrush.TEXTS.find((x) => x[0] === b.tpre) || PXBrush.TEXTS[0]; st.txt = b.txt ? b.txt.replace(/\s*$/, ' ') : tp[2]; st.font = b.font || tp[3]; if (tp[5]) st.tstroke = tp[5]; }
        pushRecent(b.color);
        l.layer.strokes.push(st); gm = { mode: 'stroke', st, id: e.pointerId, layers: [l.layer] }; compose(); return;
      }
      if (E.tab === 'effects' && E.effMaskOn && E.effDraft) {
        if (!E.draft) E.draft = D.clone(E.doc);
        const op = E.draft.ops.find((o) => o.id === E.effDraft);
        if (op) { op.mask = op.mask || { mode: 'only', strokes: [] }; const st = { pts: [[u, v]], w: bw(E.effBrush), e: E.effMM === 'erase' ? 1 : 0 }; op.mask.strokes.push(st); gm = { mode: 'emask', st, id: e.pointerId, op }; drawUI(); return; }
      }
      if (E.tab === 'retouch') {
        E.rtDown = { u, v, x: e.clientX, y: e.clientY };
        const b = E.rtBrush;
        if (E.rtSeg === 'brush' && b.m === 'spot') { gm = { mode: 'rtspot', id: e.pointerId, u, v, x: e.clientX, y: e.clientY }; return; }
        if (E.rtSeg === 'brush') {
          if (!E.draft) E.draft = D.clone(E.doc);
          const op = rtStrokeOp(E.draft), st = { m: b.m, pts: [[u, v]], w: bw(b.size) };
          if (b.m !== 'erase') st.k = b.k; if (b.m === 'tan') st.c = b.c;
          op.strokes.push(st); gm = { mode: 'rtstroke', id: e.pointerId, st, op }; render({ fast: true }); return;
        }
      }
      if (E.tab === 'erase') {
        const m = E.rmMode, w = bw(E.eraseSize), id = e.pointerId;
        if (m === 'brush') { const st = { pts: [rmPt(u, v)], w }; if (E.rmNeg) st.neg = true; E.erase.push(st); gm = { mode: 'erase', st, id }; drawUI(); return; }
        if (m === 'wand' || m === 'spot') { gm = { mode: 'tap', id, u, v, x: e.clientX, y: e.clientY }; return; }
        if (m === 'stamp') {
          gm = { mode: 'stamp-wait', id, u, v, x: e.clientX, y: e.clientY };
          gm.timer = setTimeout(() => { if (gm && gm.mode === 'stamp-wait') { E.stampSrc = [gm.u, gm.v]; E.stampD = null; gm = { mode: 'none' }; if (navigator.vibrate) navigator.vibrate(15); renderPanel(); drawUI(); } }, 450);
          return;
        }
        if (m === 'patch') {
          if (E.patch && inPoly(E.patch.poly, u, v)) { gm = { mode: 'pdrag', id, u0: u, v0: v, d0: E.patch.d.slice() }; return; }
          if (E.draft) commit(); E.cloneId = null; E.patch = null;
          gm = { mode: 'lasso', id, pts: [[u, v]] }; drawUI(); return;
        }
        if (m === 'mosaic') {
          const op = draftOp('mosId', () => ({ id: D.uid('F'), type: 'effect', tool: 'mosaic', fx: E.mosStyle, s: E.mosS, mask: { mode: 'only', strokes: [], polys: [] } }));
          if (E.mosShape === 'rect') { E.mosRect = { a: [cx, cy], b: [cx, cy] }; gm = { mode: 'mrect', id, op }; drawUI(); return; }
          const st = { pts: [[u, v]], w }; op.mask.strokes.push(st); gm = { mode: 'mstroke', id, st, op }; drawUI(); return;
        }
      }
      if (E.tab === 'reshape' && E.liqTarget === 'layer') {
        const sel = selObj(['image', 'cut']), hit = hitTest(e.clientX, e.clientY, ['image', 'cut']);
        if (!sel || (hit && hit.id !== sel.id)) { E.sel = hit ? hit.id : null; renderPanel(); drawUI(); gm = null; return; }
        if (!E.draft) E.draft = D.clone(E.doc);
        const l = D.findLayer(E.draft, E.sel).layer; if (!l.liq) l.liq = { strokes: [] };
        if (E.liqTool === 'restore' && !l.liq.strokes.length) { E.draft = null; gm = { mode: 'none' }; return toast('Возвращать пока нечего'); }
        const [w] = R.measure(l, env()), st = liqStroke(rp(liqLocal(l, cx, cy)), (bw(E.liqSize * 0.5) * Math.max(E.src.w, E.src.h)) / (w * (l.scale || 1)));
        l.liq.strokes.push(st); gm = { mode: 'lliq', id: e.pointerId, st, layer: l }; liqHold(); compose(); return;
      }
      if (E.tab === 'reshape') {
        E.draft = D.clone(E.doc); const all = E.draft.ops, st = liqStroke([u, v], bw(E.liqSize * 0.5)); let ops = all.filter((o) => o.type === 'liquify' && o.strokes.length), top = all[all.length - 1];
        if (st.tool === 'restore') { if (!ops.length) { E.draft = null; gm = { mode: 'none' }; return toast('Возвращать пока нечего: фото ещё не двигали'); } } // возвращает всё, что сдвинуто, — и в прошлые заходы
        else { // новый шаг (сверху лёг эффект, удаление…) получает и прежнюю «Защиту»: она показана красным и должна держать
          if (!(top && top.type === 'liquify' && top.v === 2)) { const was = ops.length ? ops[ops.length - 1].strokes : []; all.push(top = { id: D.uid('L'), type: 'liquify', v: 2, strokes: was.slice(was.map((s) => s.tool === 'thaw' && s.r === 4).lastIndexOf(true) + 1).filter((s) => s.tool === 'freeze' || s.tool === 'thaw') }); }
          ops = [top];
        } // v: 2 — за краем кадра отражение, а не растянутый крайний пиксель
        for (const o of ops) o.strokes.push(st);
        gm = { mode: 'liq', id: e.pointerId, st, f: Math.max(0.2, liqScale(st.r) / Math.sqrt(ops.length)) }; liqHold(); // «Вернуть» пересчитывает все прошлые заходы — кадр мельче
        render({ fast: gm.f }); return;
      }
      if (E.tab === 'cutout') {
        const c = cutState();
        if (c.tool === 'quick' || c.tool === 'auto') { gm = { mode: 'cquick', id: e.pointerId, pts: [[u, v]] }; return; }
        gm = { mode: 'cbrush', id: e.pointerId, last: [u, v], add: c.tool === 'add' }; cutBrush([u, v], [u, v], gm.add); return;
      }
      if (E.tab === 'overlay' && E.ovMask && selObj(['image'])) {
        if (!E.draft) E.draft = D.clone(E.doc);
        const l = D.findLayer(E.draft, E.sel).layer; if (!l.mask || !l.mask.strokes) l.mask = { strokes: [] };
        const lp = layerLocal(l, cx, cy), [w] = R.measure(l, env()), st = { pts: [lp], w: (bw(E.ovBrush) * Math.max(E.src.w, E.src.h)) / (w * (l.scale || 1)) };
        if (E.ovNeg) st.neg = true; l.mask.strokes.push(st); gm = { mode: 'ovstroke', id: e.pointerId, st, layer: l }; compose(); return;
      }
      if (objKinds(E.tab)) {
        const hd = handleAt(e.clientX, e.clientY);
        if (hd) {
          if (hd.n === 'del') { gm = { mode: 'none' }; return objDelete(hd.l.id); }
          if (hd.n === 'dup') { gm = { mode: 'none' }; return objDuplicate(hd.l.id); }
          const l = hd.l, c = hd.H.c;
          if (hd.n === 'rot') { gm = { mode: 'hrot', id: l.id, c, d0: Math.hypot(hd.x - c[0], hd.y - c[1]) || 1, a0: Math.atan2(hd.y - c[1], hd.x - c[0]), s0: l.scale || 1, r0: l.rot || 0, changed: false }; return; }
          gm = { mode: 'hstr', id: l.id, inv: M.inv(hd.H.m), X: hd.H.X, w: hd.H.w, sx0: l.sx || 1, w0: l.kind === 'cut' ? l.bw : l.w, changed: false }; return;
        }
        const l = hitTest(e.clientX, e.clientY);
        if ((l && l.id) !== E.sel) { E.sel = l ? l.id : null; renderPanel(); }
        drawUI();
        if (l) { gm = { mode: 'obj', id: l.id, start: [u, v], o: [l.x, l.y], changed: false, edit: E.tab === 'text' && dbl && l.id === sel0 }; return; }
      }
      if (homeText) { gm = { mode: 'totext', id: e.pointerId, lid: homeText.id, x: e.clientX, y: e.clientY, p0: stagePt(e), v0: { ...E.view } }; return; }
      gm = E.view.z > 1 ? { mode: 'pan', p0: stagePt(e), v0: { ...E.view } } : null;
    } else if (ptrs.size === 2) {
      const [a, b] = [...ptrs.values()];
      // второй палец — это зум: начатый мазок снимается целиком (готовые мазки уже в документе, черновик — только этот)
      clearInterval(liqTick); if (gm && gm.mode === 'stamp-wait') clearTimeout(gm.timer);
      if (gm && gm.mode === 'erase') { E.erase.pop(); drawUI(); }
      if (gm && gm.mode === 'cbrush') luGo(0);
      if (gm && gm.mode === 'pdrag') E.patch = { poly: E.patch.poly, d: gm.d0 };
      if (gm && ['pdrag', 'stroke', 'ovstroke', 'lliq', 'mstroke', 'mrect', 'cstroke', 'liq', 'emask', 'rtstroke', 'back'].includes(gm.mode)) { E.mosRect = null; gm = null; cancelDraft(); }
      E.rtDown = null;
      if (gm && (gm.mode === 'obj') && E.sel) {
        const l = D.findLayer(cur(), E.sel).layer;
        gm = { mode: 'pinchObj', d0: Math.hypot(a.x - b.x, a.y - b.y) || 1, a0: Math.atan2(b.y - a.y, b.x - a.x), s0: l.scale, r0: l.rot, changed: gm.changed };
      } else {
        const r = stage.getBoundingClientRect();
        gm = { mode: 'view', d0: Math.hypot(a.x - b.x, a.y - b.y) || 1, mid0: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, v0: { ...E.view }, C: { x: r.left + r.width / 2, y: r.top + r.height / 2 } };
      }
    }
  });
  stage.addEventListener('pointermove', (e) => {
    if (!ptrs.has(e.pointerId) || !gm) return;
    ptrs.set(e.pointerId, stagePt(e));
    // касание текста на главном экране превратилось в движение — это не выбор текста (увеличенное фото — сдвигаем)
    if (gm.mode === 'totext' && Math.hypot(e.clientX - gm.x, e.clientY - gm.y) > 12) gm = E.view.z > 1 ? { mode: 'pan', p0: gm.p0, v0: gm.v0 } : null;
    if (!gm) return;
    if (gm.mode === 'pt' || gm.mode === 'light') {
      if (e.pointerId !== gm.id) return;
      const [cx, cy] = toCanvas(e.clientX, e.clientY);
      if (gm.mode === 'light') moveLight(cx, cy);
      else { const [sx, sy] = canvasToSrc(cx, cy), [u, v] = srcNorm(sx, sy); setDraft((d) => { const q = d.color.points[gm.i]; q.x = u; q.y = v; q.col = sampleL(cx, cy); }); }
      gm.moved = true; return;
    }
    if (gm.mode === 'none') return;
    if (gm.mode === 'stamp-wait' && e.pointerId === gm.id && Math.hypot(e.clientX - gm.x, e.clientY - gm.y) > 8) {
      clearTimeout(gm.timer);
      if (!E.stampSrc) { gm = { mode: 'none' }; toast('Сначала удерживайте палец на месте, откуда копировать'); return; }
      if (!E.stampD) E.stampD = [E.stampSrc[0] - gm.u, E.stampSrc[1] - gm.v];
      const op = draftOp('cloneId', () => ({ id: D.uid('C'), type: 'clone', mode: 'stamp', strokes: [], soft: E.stampSoft }));
      const st = { pts: [[gm.u, gm.v]], w: bw(E.eraseSize), d: E.stampD.slice() }; op.strokes.push(st);
      gm = { mode: 'cstroke', id: gm.id, st, op };
    }
    if (gm.mode === 'lliq' && e.pointerId === gm.id && ptrs.size === 1) { const [cx, cy] = toCanvas(e.clientX, e.clientY); gm.st.pts.push(rp(liqLocal(gm.layer, cx, cy))); gm.still = false; compose(); return; }
    if ((gm.mode === 'cquick' || gm.mode === 'cbrush' || gm.mode === 'ovstroke') && e.pointerId === gm.id && ptrs.size === 1) {
      const [cx, cy] = toCanvas(e.clientX, e.clientY), [u, v] = srcNorm(...canvasToSrc(cx, cy));
      if (gm.mode === 'cquick') { gm.pts.push([u, v]); drawUI(); }
      else if (gm.mode === 'cbrush') { cutBrush(gm.last, [u, v], gm.add); gm.last = [u, v]; }
      else { gm.st.pts.push(rp(layerLocal(gm.layer, cx, cy))); compose(); }
      return;
    }
    if (gm.mode === 'cstroke' || gm.mode === 'mstroke' || gm.mode === 'liq' || gm.mode === 'lasso') {
      if (e.pointerId !== gm.id) return;
      const [cx, cy] = toCanvas(e.clientX, e.clientY), [sx, sy] = canvasToSrc(cx, cy);
      (gm.mode === 'lasso' ? gm.pts : gm.st.pts).push(rp(srcNorm(sx, sy))); gm.still = false;
      if (gm.mode === 'cstroke' || gm.mode === 'liq') render({ fast: gm.f || true }); else drawUI();
      return;
    }
    if (gm.mode === 'pdrag' && e.pointerId === gm.id) {
      const [cx, cy] = toCanvas(e.clientX, e.clientY), [u, v] = srcNorm(...canvasToSrc(cx, cy));
      E.patch = { poly: E.patch.poly, d: rp([gm.d0[0] + u - gm.u0, gm.d0[1] + v - gm.v0]) };
      const op = draftOp('cloneId', () => ({ id: D.uid('C'), type: 'clone', mode: 'patch', v: 2, poly: E.patch.poly, d: [0, 0] })); op.d = E.patch.d.slice();
      render({ fast: true }); return;
    }
    if (gm.mode === 'mrect' && e.pointerId === gm.id) { E.mosRect.b = toCanvas(e.clientX, e.clientY); drawUI(); return; }
    if ((gm.mode === 'rtstroke' || gm.mode === 'back') && e.pointerId === gm.id) { const [cx, cy] = toCanvas(e.clientX, e.clientY); gm.st.pts.push(rp(srcNorm(...canvasToSrc(cx, cy)))); render({ fast: true }); return; }
    if (gm.mode === 'stroke' || gm.mode === 'erase' || gm.mode === 'emask') {
      if (e.pointerId !== gm.id) return;
      const [cx, cy] = toCanvas(e.clientX, e.clientY), [sx, sy] = canvasToSrc(cx, cy);
      gm.st.pts.push(gm.mode === 'erase' ? rmPt(...srcNorm(sx, sy)) : rp(srcNorm(sx, sy)));
      if (gm.mode === 'stroke') compose(); else drawUI();
      return;
    }
    if ((gm.mode === 'hrot' || gm.mode === 'hstr') && ptrs.size === 1) {
      const [cx, cy] = toCanvas(e.clientX, e.clientY);
      if (!E.draft) E.draft = D.clone(E.doc);
      const l = D.findLayer(E.draft, gm.id).layer;
      if (gm.mode === 'hrot') {
        const sign = E.P.S.info.flip && (l.kind === 'text' || l.kind === 'sticker') ? 1 : E.P.S.info.flip ? -1 : 1;
        l.scale = U.clamp(gm.s0 * Math.hypot(cx - gm.c[0], cy - gm.c[1]) / gm.d0, 0.05, 20);
        l.rot = gm.r0 + sign * (Math.atan2(cy - gm.c[1], cx - gm.c[0]) - gm.a0);
      } else {
        // растяжение: положение пальца вдоль оси объекта → во сколько раз шире (0,2–5)
        const lx = Math.abs(M.apply(gm.inv, cx, cy)[0]), f = U.clamp(lx / Math.max(1e-6, gm.X), 0.2, 5);
        if (l.kind === 'text' || l.kind === 'sticker') l.sx = +(gm.sx0 * f).toFixed(4);
        else if (l.kind === 'cut') l.bw = gm.w0 * f; else l.w = gm.w0 * f;
      }
      gm.changed = true; compose(); return;
    }
    if (gm.mode === 'obj' && ptrs.size === 1) {
      const [cx, cy] = toCanvas(e.clientX, e.clientY), [sx, sy] = canvasToSrc(cx, cy), [u, v] = srcNorm(sx, sy);
      if (!E.draft) E.draft = D.clone(E.doc);
      const l = D.findLayer(E.draft, gm.id).layer; l.x = gm.o[0] + u - gm.start[0]; l.y = gm.o[1] + v - gm.start[1]; gm.changed = true; compose(); return;
    }
    const [a, b] = [...ptrs.values()];
    if (gm.mode === 'pinchObj' && ptrs.size >= 2) {
      if (!E.draft) E.draft = D.clone(E.doc);
      const l = D.findLayer(E.draft, E.sel).layer, sign = E.P.S.info.flip ? -1 : 1;
      l.scale = U.clamp(gm.s0 * Math.hypot(a.x - b.x, a.y - b.y) / gm.d0, 0.05, 20);
      l.rot = gm.r0 + sign * (Math.atan2(b.y - a.y, b.x - a.x) - gm.a0); gm.changed = true; compose(); return;
    }
    if (gm.mode === 'view' && ptrs.size >= 2) {
      const z = U.clamp(gm.v0.z * Math.hypot(a.x - b.x, a.y - b.y) / gm.d0, E.tab === 'reshape' ? 0.5 : 1, 8), mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      const px = (gm.mid0.x - gm.C.x - gm.v0.x) / gm.v0.z, py = (gm.mid0.y - gm.C.y - gm.v0.y) / gm.v0.z;
      E.view = { z, x: mid.x - gm.C.x - z * px, y: mid.y - gm.C.y - z * py }; applyView(); return;
    }
    if (gm.mode === 'pan' && ptrs.size === 1) { const p = stagePt(e); E.view = { ...gm.v0, x: gm.v0.x + p.x - gm.p0.x, y: gm.v0.y + p.y - gm.p0.y }; applyView(); }
  });
  const ptrEnd = (e) => {
    if (!ptrs.has(e.pointerId)) return;
    ptrs.delete(e.pointerId); clearInterval(liqTick);
    if (gm && gm.mode === 'back' && e.pointerId === gm.id) { gm = null; E.mosId = E.cloneId = E.drawLayer = E.patch = null; commit(); renderPanel(); return; } // дальше инструмент рисует уже поверх возврата
    if (gm && gm.mode === 'rtstroke' && e.pointerId === gm.id) { gm = null; commit(); renderPanel(); return; }
    if (gm && gm.mode === 'rtspot' && e.pointerId === gm.id) { const g = gm; gm = null; if (Math.hypot(e.clientX - g.x, e.clientY - g.y) <= 12) doErase({ id: D.uid('E'), type: 'erase', strokes: [{ pts: [rmPt(g.u, g.v)], w: bw(E.rtBrush.size) }], by: 'retouch' }).then(renderPanel); return; }
    if (E.tab === 'retouch' && E.rtDown && ptrs.size === 0 && E.rtSeg !== 'brush') { const t = E.rtDown; E.rtDown = null; if (Math.hypot(e.clientX - t.x, e.clientY - t.y) < 10) rtPick(t.u, t.v); }
    if (gm && (gm.mode === 'stroke') && e.pointerId === gm.id) { gm = null; commit(); return; }
    if (gm && gm.mode === 'none') { gm = null; return; }
    if (gm && gm.mode === 'erase' && e.pointerId === gm.id) { gm = null; luPush(); return; }
    if (gm && gm.mode === 'cquick' && e.pointerId === gm.id) { const g = gm; gm = null; cutQuick(g.pts); return; }
    if (gm && gm.mode === 'cbrush' && e.pointerId === gm.id) { gm = null; cutChanged(); luPush(); renderPanel(); return; }
    if (gm && gm.mode === 'ovstroke' && e.pointerId === gm.id) { gm = null; commit(); return; }
    if (gm && gm.mode === 'lliq' && e.pointerId === gm.id) { gm = null; commit(); renderPanel(); return; }
    if (gm && gm.mode === 'tap' && e.pointerId === gm.id) {
      const g = gm; gm = null; if (Math.hypot(e.clientX - g.x, e.clientY - g.y) > 12) return;
      if (E.rmMode === 'wand') { E.rmWand.push({ u: g.u, v: g.v, tol: E.rmTol }); updSelection(); luPush(); renderPanel(); return; }
      doErase({ id: D.uid('E'), type: 'erase', strokes: [{ pts: [rmPt(g.u, g.v)], w: bw(E.eraseSize) }] }).then(renderPanel); return;
    }
    if (gm && gm.mode === 'stamp-wait' && e.pointerId === gm.id) { clearTimeout(gm.timer); gm = null; return; }
    if (gm && (gm.mode === 'cstroke' || gm.mode === 'liq' || gm.mode === 'pdrag') && e.pointerId === gm.id) { gm = null; commit(); renderPanel(); return; }
    if (gm && gm.mode === 'mstroke' && e.pointerId === gm.id) { gm = null; commit(); renderPanel(); return; }
    if (gm && gm.mode === 'lasso' && e.pointerId === gm.id) {
      const g = gm, size = (i, n) => { const a = g.pts.map((p) => p[i] * n); return Math.max(...a) - Math.min(...a); }; gm = null; // случайное касание — не обводка
      if (g.pts.length >= 3 && Math.max(size(0, E.src.w), size(1, E.src.h)) > bw(0.015) * Math.max(E.src.w, E.src.h)) E.patch = { poly: g.pts, d: [0, 0] }; luPush(); renderPanel(); drawUI(); return; }
    if (gm && gm.mode === 'mrect' && e.pointerId === gm.id) {
      const g = gm, r = E.mosRect; gm = null; E.mosRect = null;
      if (Math.abs(r.a[0] - r.b[0]) > 4 && Math.abs(r.a[1] - r.b[1]) > 4) { g.op.mask.polys.push([[r.a[0], r.a[1]], [r.b[0], r.a[1]], [r.b[0], r.b[1]], [r.a[0], r.b[1]]].map(([x, y]) => srcNorm(...canvasToSrc(x, y)))); commit(); renderPanel(); } else cancelDraft();
      drawUI(); return;
    }
    if (gm && gm.mode === 'emask' && e.pointerId === gm.id) {
      const g = gm, ops = E.draft.ops; gm = null; // если это место «возвращали», новый мазок снова пускает сюда эффект
      if (!g.st.e) for (const o of ops.slice(ops.indexOf(g.op))) if (o.type === 'back' && R.skips(o, g.op)) o.strokes.push({ pts: g.st.pts, w: g.st.w, neg: true });
      commit(); renderPanel(); return;
    }
    if (gm && (gm.mode === 'pt' || gm.mode === 'light' || gm.mode === 'none')) { if (E.draft) commit(); gm = null; return; }
    if (gm && gm.mode === 'totext' && e.pointerId === gm.id) {
      const g = gm; gm = null;
      if (e.type === 'pointerup' && Math.hypot(e.clientX - g.x, e.clientY - g.y) <= 12 && D.findLayer(cur(), g.lid)) { E.sel = g.lid; setTab('text'); }
      return;
    }
    if (gm && (gm.mode === 'obj' || gm.mode === 'pinchObj' || gm.mode === 'hrot' || gm.mode === 'hstr')) {
      // жест объекта заканчивается при отпускании любого пальца — сохраняем результат в историю
      if (gm.changed) { commit(); syncSizeSlider(); } else {
        cancelDraft();
        // двойное касание выбранного текста — сразу правка: курсор в поле текста (клавиатура открывается от касания)
        const t = gm.edit && e.type === 'pointerup' && $('#txt'); if (t) { panel.scrollTop = 0; t.focus(); t.setSelectionRange(t.value.length, t.value.length); }
      }
      gm = null;
    }
    if (ptrs.size === 0) { gm = null; if (E.view.z <= 1.01 && (E.tab !== 'reshape' || E.view.z > 0.96)) { E.view = { z: 1, x: 0, y: 0 }; applyView(); } }
    else if (gm && gm.mode !== 'stroke' && gm.mode !== 'erase') gm = null;
  };
  stage.addEventListener('pointerup', ptrEnd); stage.addEventListener('pointercancel', ptrEnd);
  // ----- Пластика -----
  // Своя сила у каждого режима: «Вернуть» и «Вытолкнуть» — в полную, остальное мягче
  function liqPick(t) { E.liqKs[E.liqTool] = E.liqK; if (t !== 'restore') E.liqWas = t; E.liqTool = t; E.liqK = E.liqKs[t]; }
  const LIQ_HOLD = ['bloat', 'pinch', 'twirlL', 'twirlR'];
  function liqStroke(p, r) { const tool = E.liqTool === 'freeze' && E.liqThaw ? 'thaw' : E.liqTool; return { tool, pts: LIQ_HOLD.includes(tool) ? [p, p, p] : [p], r: +r.toFixed(6), k: E.liqK, v: 2 }; }
  // Кадр во время мазка: вполовину, если экрану этого хватает (на телефоне почти всегда) или кисть огромная, — рисунок успевает за пальцем
  const liqScale = (r) => { const d = 2 * r * Math.max(E.src.w, E.src.h) * E.src.ps, need = wrap.offsetWidth * E.view.z * Math.min(3, window.devicePixelRatio || 1); return E.P.S.info.gw * E.src.ps * 0.5 >= need * 0.85 || d * d > 8e5 ? 0.5 : 1; };
  // Раздуть, Сжать и Вихрь действуют, пока палец стоит на месте: повтор той же точки — ещё один шаг
  function liqHold() {
    clearInterval(liqTick); if (!LIQ_HOLD.includes(gm.st.tool)) return; const g = gm;
    liqTick = setInterval(() => { if (gm !== g) return clearInterval(liqTick); if (g.still) { g.st.pts.push(g.st.pts[g.st.pts.length - 1]); if (g.mode === 'lliq') compose(); else render({ fast: g.f }); } g.still = true; }, 60);
  }
  // точка холста → локальные координаты слоя в долях размера (−0.5..0.5), без учёта отражения
  function liqLocal(l, cx, cy) { const p = layerLocal(l, cx, cy); return [l.flipX ? -p[0] : p[0], l.flipY ? -p[1] : p[1]]; }
  function layerLocal(l, cx, cy) { const en = env(), [w, h] = R.measure(l, en), m = R.objMatrix(E.P.base, l, en), [lx, ly] = M.apply(M.inv(m), cx, cy); return [lx / w, ly / h]; }
  function syncSizeSlider() { const s = panel.querySelector('[data-in=tsize]'), f = E.sel && D.findLayer(E.doc, E.sel); if (s && f) { s.value = f.layer.scale * 100; s.parentElement.querySelector('b').textContent = Math.round(f.layer.scale * 100); } }

  /* ================= круг кисти ================= */
  // Размер кисти всегда виден на фото: круг идёт за пальцем (на компьютере — за мышью), а пока двигают ползунок или только что
  // взяли кисть — стоит в середине. Салатовая дуга по кругу — сила; у Пластики внутри ещё сетка: насколько потянет или раздует.
  const BRUSH_IN = /^(liqsize|liqk|esize|effbr|cutsize|ovbr|bsize|bop|backsize|backk|rt:bsize|rt:bk)$/;
  const BRUSH_GM = ['stroke', 'erase', 'emask', 'rtstroke', 'rtspot', 'tap', 'stamp-wait', 'cstroke', 'mstroke', 'liq', 'lliq', 'cbrush', 'ovstroke', 'back'];
  const ringEl = $('#ring'), ringTx = $('#ringt'), loupeEl = $('#loupe'); let ringKey = '', ringId = '', ringT = 0, loupeAt = null;
  // Кисть, которой сейчас рисуют: d — диаметр (доля длинной стороны кадра), k — сила (нет — у кисти её нет), kn — как она подписана, c — цвет
  function brushNow() {
    if (!E.src || !E.P || E.cmp) return null; const m = E.rmMode;
    if (backOn()) return { id: 'back', d: E.backSize, k: E.backK };
    switch (E.tab) {
      case 'reshape': return { id: E.liqTool, d: E.liqSize, k: E.liqTool === 'freeze' ? null : E.liqK, liq: true, c: E.liqTool === 'freeze' ? '#ff3b5c' : null };
      case 'erase': return ['brush', 'spot', 'stamp'].includes(m) || (m === 'mosaic' && E.mosShape === 'brush') ? { id: m, d: E.eraseSize, c: m === 'brush' && !E.rmNeg ? '#ff3b5c' : null } : null;
      case 'retouch': { const b = E.rtBrush; return E.rtSeg === 'brush' ? { id: b.m, d: b.size, g: b.m === 'spot' ? 1 : 1.2, k: b.m === 'spot' || b.m === 'erase' ? null : b.k, c: b.m === 'tan' ? b.c : null } : null; }
      case 'effects': return E.effMaskOn && effOp() ? { id: 'm', d: E.effBrush, c: E.effMM === 'erase' ? '#ff3b5c' : null } : null;
      case 'cutout': return E.cut && (E.cut.tool === 'add' || E.cut.tool === 'sub') ? { id: E.cut.tool, d: E.cut.size, c: E.cut.tool === 'sub' ? '#ff3b5c' : null } : null;
      case 'overlay': return E.ovMask && selObj(['image']) ? { id: 'm', d: E.ovBrush, c: E.ovNeg ? '#ff3b5c' : null } : null;
      case 'draw': return { id: E.brush.kind, d: E.brush.size, k: E.brush.kind === 'erase' ? null : E.brush.op, kn: 'Непрозрачность', c: E.brush.kind === 'erase' ? null : E.brush.color };
    }
    return null;
  }
  const ringPx = (b) => (b.d * (b.g || 1) * Math.max(E.P.S.GW, E.P.S.GH) * wrap.offsetWidth) / Math.max(1, view.width); // диаметр в px экрана; g — мягкий край ретуши выходит за мазок
  // show — показ в середине фото: внутри круга видно, как сильно действует кисть
  function ringPaint(b, D, show) {
    const q = Math.min(3, window.devicePixelRatio || 1), P = 6, sz = Math.ceil(D + 2 * P), x = ringEl.getContext('2d'), c = sz / 2, r = D / 2, col = b.c || '#c8f53d', k = b.k;
    ringEl.width = ringEl.height = Math.round(sz * q); ringEl.style.width = ringEl.style.height = sz + 'px'; x.scale(q, q); x.translate(c, c);
    const circle = (R0) => { x.beginPath(); x.arc(0, 0, Math.max(0.5, R0), 0, 7); };
    if (show && b.liq && b.id !== 'freeze' && r > 14) ringMesh(x, b, r);
    else if (show) { x.globalAlpha = 0.12 + 0.5 * (k == null ? 0.6 : k); x.fillStyle = col; circle(r); x.fill(); x.globalAlpha = 1; }
    x.lineWidth = 4; x.strokeStyle = 'rgba(0,0,0,.45)'; circle(r); x.stroke(); x.lineWidth = 1.6; x.strokeStyle = '#fff'; circle(r); x.stroke();
    if (b.liq && r > 22) { x.lineWidth = 1; x.strokeStyle = 'rgba(255,255,255,.55)'; x.setLineDash([4, 5]); circle(r * (PXHeal.brush.CORE[b.id] || 0.35)); x.stroke(); x.setLineDash([]); } // внутри пунктира — в полную силу
    if (k != null) { x.lineWidth = 4; x.lineCap = 'round'; x.strokeStyle = col === '#000000' ? '#c8f53d' : col; x.beginPath(); x.arc(0, 0, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.max(0.01, k)); x.stroke(); }
  }
  // Сетка внутри круга, сдвинутая так, как сдвинет кисть с этой силой
  function ringMesh(x, b, r) {
    const { flat, rate, CORE } = PXHeal.brush, a = rate(b.k), h = CORE[b.id], N = 24, at = (u, v) => {
      const t = Math.hypot(u, v), f = t >= 1 ? 0 : (h != null ? flat(t, h) : (1 - t * t) ** 2) * a;
      if (b.id === 'warp' || b.id === 'push') return [u + f * 0.5, v];
      if (b.id === 'bloat' || b.id === 'pinch') { const s = 1 + f * (b.id === 'bloat' ? 0.9 : -0.6); return [u * s, v * s]; }
      if (b.id === 'restore') return [u, v]; const w = f * 1.5 * (b.id === 'twirlR' ? 1 : -1); return [u * Math.cos(w) - v * Math.sin(w), u * Math.sin(w) + v * Math.cos(w)];
    };
    x.save(); x.beginPath(); x.arc(0, 0, r, 0, 7); x.clip(); x.fillStyle = b.id === 'restore' ? `rgba(200,245,61,${0.1 + 0.4 * b.k})` : 'rgba(0,0,0,.28)'; x.fillRect(-r, -r, 2 * r, 2 * r); x.lineWidth = 1.2; x.strokeStyle = 'rgba(255,255,255,.9)'; x.beginPath();
    for (let s = -0.75; s < 1; s += 0.25) for (const vert of [0, 1]) for (let i = 0; i <= N; i++) { const t = -1 + (2 * i) / N, [u, v] = vert ? at(s, t) : at(t, s); if (i) x.lineTo(u * r, v * r); else x.moveTo(u * r, v * r); }
    x.stroke(); x.restore();
  }
  function ringAt(cx, cy, show) {
    const b = brushNow(); if (!b) return ringHide(); clearTimeout(ringT);
    const D = ringPx(b), s = stage.getBoundingClientRect(), key = [Math.round(D * 2), b.id, b.k, b.c, !!show].join('|'); if (!(D > 0)) return;
    if (key !== ringKey) { ringKey = key; ringPaint(b, D, show); }
    ringEl.style.transform = `translate(${cx - s.left - D / 2 - 6}px,${cy - s.top - D / 2 - 6}px)`; ringEl.classList.add('on');
    ringTx.classList.toggle('on', !!show); if (!show) return;
    ringTx.textContent = `Размер ${Math.round(b.d * (E.back ? 100 : { draw: 1000, retouch: 200 }[E.tab] || 100))}` + (b.k == null ? '' : ` · ${b.kn || 'Сила'} ${Math.round(b.k * 100)}`);
    ringTx.style.transform = `translate(-50%,0) translate(${cx - s.left}px,${Math.min(cy - s.top + D / 2 + 10, s.height - 36)}px)`;
  }
  // Круг в середине видимой части фото
  function ringShow() { const s = stage.getBoundingClientRect(), v = view.getBoundingClientRect(), mid = (a0, a1, b0, b1) => (Math.max(a0, b0) + Math.min(a1, b1)) / 2; ringAt(mid(s.left, s.right, v.left, v.right), mid(s.top, s.bottom, v.top, v.bottom), true); }
  function ringHide(ms) { clearTimeout(ringT); const off = () => { ringEl.classList.remove('on'); ringTx.classList.remove('on'); }; if (ms) ringT = setTimeout(off, ms); else off(); }
  // Взяли другую кисть — круг на секунду показывает её размер и силу
  function ringNew() { const b = brushNow(), id = b ? E.tab + b.id + backOn() : ''; stage.classList.toggle('brush', !!b); if (id === ringId) return; ringId = id; if (!b) return ringHide(); setTimeout(() => { if (ringId === id && !gm) { ringShow(); ringHide(1300); } }, 60); }
  const ringOn = (e) => {
    if (gm && BRUSH_GM.includes(gm.mode) && brushNow()) { loupeAt = e.pointerType === 'touch' ? [e.clientX, e.clientY] : null; ringAt(e.clientX, e.clientY); drawLoupe(); }
    else if (e.pointerType === 'mouse' && !ptrs.size && !sd && !E.cmp && brushNow() && !e.target.closest('.ovl,#split')) ringAt(e.clientX, e.clientY);
    else if (ptrs.size || e.pointerType === 'mouse') { loupeAt = null; drawLoupe(); ringHide(); }
  };
  stage.addEventListener('pointerdown', ringOn); stage.addEventListener('pointermove', ringOn);
  for (const t of ['pointerup', 'pointercancel', 'pointerleave']) stage.addEventListener(t, (e) => { loupeAt = null; drawLoupe(); if (t === 'pointerleave' || e.pointerType !== 'mouse') ringHide(t === 'pointerup' ? 250 : 0); });
  // Лупа: тонкую кисть закрывает палец — место под ним крупно в углу
  function drawLoupe() {
    const b = loupeAt && brushNow(), D = b ? ringPx(b) : 0, on = !!b && D < 44; loupeEl.classList.toggle('on', on); if (!on) return;
    const Z = 2.2, sz = 116, q = 2, c = loupeEl, x = c.getContext('2d'), s = stage.getBoundingClientRect(), [px, py] = toCanvas(...loupeAt), w = ((sz / Z) * view.width) / view.getBoundingClientRect().width;
    if (c.width !== sz * q) c.width = c.height = sz * q; x.fillStyle = '#000'; x.fillRect(0, 0, c.width, c.height);
    for (const im of [view, uic]) x.drawImage(im, px - w / 2, py - w / 2, w, w, 0, 0, c.width, c.height);
    x.lineWidth = 3; x.strokeStyle = 'rgba(0,0,0,.5)'; x.beginPath(); x.arc(sz, sz, (D / 2) * Z * q, 0, 7); x.stroke(); x.lineWidth = 2; x.strokeStyle = '#fff'; x.stroke();
    c.classList.toggle('rt', loupeAt[0] - s.left < 170 && loupeAt[1] - s.top < 170);
  }

  /* ================= сравнение ================= */
  const cmp = $('#b-cmp');
  const cmpOn = (e) => { e.preventDefault(); E.cmp = true; renderNow(false); }, cmpOff = () => { if (E.cmp) { E.cmp = false; renderNow(false); } };
  cmp.addEventListener('pointerdown', cmpOn); cmp.addEventListener('pointerup', cmpOff); cmp.addEventListener('pointerleave', cmpOff); cmp.addEventListener('pointercancel', cmpOff);
  $('#b-split').onclick = () => { E.split = E.split == null ? 0.5 : null; $('#b-split').classList.toggle('on', E.split != null); renderNow(false); if (E.split != null) hintOnce('split', 'Тяните линию, чтобы сравнить «до» и «после»'); };
  function syncSplit() {
    const on = E.split != null && !E.cmp;
    orig.hidden = !on; $('#split').hidden = !on; if (!on) return;
    orig.style.clipPath = `inset(0 ${(1 - E.split) * 100}% 0 0)`; $('#split').style.left = E.split * 100 + '%';
  }
  const splitEl = $('#split'); let sd = false;
  splitEl.addEventListener('pointerdown', (e) => { e.stopPropagation(); sd = true; try { splitEl.setPointerCapture(e.pointerId); } catch (err) {} });
  splitEl.addEventListener('pointermove', (e) => { if (!sd) return; const r = wrap.getBoundingClientRect(); E.split = U.clamp((e.clientX - r.left) / r.width, 0, 1); syncSplit(); });
  splitEl.addEventListener('pointerup', () => { sd = false; });

  $('#b-undo').onclick = undo; $('#b-redo').onclick = redo;

  /* ================= слои ================= */
  // значки видимости и блокировки слоя
  const LIC = { eye: 'M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12zM12 9a3 3 0 1 0 0 6a3 3 0 1 0 0-6', eyeOff: 'M3 3l18 18M10.6 6.1A10 10 0 0 1 12 6c6.5 0 10 6 10 6a17 17 0 0 1-3.2 3.9M6.6 6.6C3.8 8.4 2 12 2 12s3.5 6 10 6c1.8 0 3.4-.5 4.7-1.2M9.9 10a3 3 0 0 0 4.1 4.1',
    lock: 'M6 11h12v10H6zM8 11V7a4 4 0 0 1 8 0v4', unlock: 'M6 11h12v10H6zM8 11V7a4 4 0 0 1 7.6-1.7' };
  const lic = (d) => `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
  function layersSheet() {
    const d = E.doc, list = d.layers.slice().reverse();
    const sel = E.sel && D.findLayer(d, E.sel), l = sel && sel.layer;
    const kindIc = { text: 'Т', sticker: '☺', drawing: '✎', group: '▤', image: '▣', cut: '✂', shape: '◆' };
    openSheet(`<h3>Слои</h3>${list.length ? '' : '<p class="note">Слоёв пока нет. Добавьте текст, фигуру или рисунок.</p>'}
      <div class="layers">${list.map((x) => `<div class="lrow ${E.sel === x.id ? 'on' : ''}" data-id="${x.id}"><span class="hd" data-drag="${x.id}" aria-label="Перетащите, чтобы поменять порядок">≡</span><span class="nm" data-pick="${x.id}">${kindIc[x.kind] || ''} ${esc(D.layerName(x))}${x.kind === 'group' ? `<small>${x.children.length} слоя</small>` : ''}</span>
        <button class="t" data-lact="vis" data-id="${x.id}" aria-label="${x.visible ? 'Скрыть' : 'Показать'}">${lic(x.visible ? LIC.eye : LIC.eyeOff)}</button><button class="t" data-lact="lock" data-id="${x.id}" aria-label="${x.locked ? 'Разблокировать' : 'Заблокировать'}">${lic(x.locked ? LIC.lock : LIC.unlock)}</button></div>`).join('')}</div>
      ${list.length ? '<p class="note">≡ — перетащите, чтобы поменять порядок. Глаз — показать или скрыть, замок — защитить от случайных правок.</p>' : ''}<div class="lbl">Фото — нижний слой</div>
      ${l ? `<h3 style="margin-top:14px">${esc(D.layerName(l))}</h3>${sl('Непрозрачность', 'lop', 0, 100, l.opacity * 100)}
        <label class="sl"><span>Наложение</span><select data-lin="blend">${BLENDS.map(([k, n]) => `<option value="${k}" ${l.blend === k ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
        <div class="btns"><button data-lact="dup">Дублировать</button><button data-lact="mdown">Объединить вниз</button><button data-lact="mall">Объединить все</button><button class="danger" data-lact="del">Удалить</button></div>` : list.length > 1 ? '<div class="btns"><button data-lact="mall">Объединить все</button></div>' : ''}
      <button class="ghost wide" data-lact="close">Готово</button>`);
    const sh = $('#sheet');
    sh.onclick = (e) => {
      const pick = e.target.closest('[data-pick]'); if (pick) { E.sel = pick.dataset.pick; compose(); return layersSheet(); }
      const b = e.target.closest('[data-lact]'); if (!b) return;
      const act = b.dataset.lact; if (act === 'close') return closeSheet();
      const n = D.clone(E.doc), id = b.dataset.id || E.sel, f = id && D.findLayer(n, id);
      if (act === 'vis' && f) f.layer.visible = !f.layer.visible;
      else if (act === 'lock' && f) f.layer.locked = !f.layer.locked;
      else if (act === 'del' && f) { const arr = D.siblings(n, f.parent); arr.splice(arr.indexOf(f.layer), 1); E.sel = null; }
      else if (act === 'dup' && f) { const c = reid(D.clone(f.layer)); if (c.x != null) { c.x += 0.03; c.y += 0.03; } const arr = D.siblings(n, f.parent); arr.splice(arr.indexOf(f.layer) + 1, 0, c); E.sel = c.id; }
      else if (act === 'mdown' && f) { const arr = D.siblings(n, f.parent), i = arr.indexOf(f.layer); if (i < 1) return toast('Ниже нет слоя'); const g = D.newLayer('group', { children: [arr[i - 1], arr[i]] }); arr.splice(i - 1, 2, g); E.sel = g.id; }
      else if (act === 'mall') { if (n.layers.length < 2) return toast('Нужно хотя бы два слоя'); const g = D.newLayer('group', { children: n.layers }); n.layers = [g]; E.sel = g.id; }
      setDoc(n); layersSheet();
    };
    sh.oninput = (e) => { if (e.target.dataset.in === 'lop') { e.target.parentElement.querySelector('b').textContent = e.target.value; setDraft((dd) => { D.findLayer(dd, E.sel).layer.opacity = e.target.value / 100; }); } };
    sh.onchange = (e) => {
      if (e.target.dataset.in === 'lop') commit();
      if (e.target.dataset.lin === 'blend') { const n = D.clone(E.doc); D.findLayer(n, E.sel).layer.blend = e.target.value; setDoc(n); }
    };
    // перетаскивание за ≡
    $$('[data-drag]', sh).forEach((h) => {
      h.onpointerdown = (e) => {
        e.preventDefault(); const row = h.closest('.lrow'), rows = $$('.lrow', sh), i0 = rows.indexOf(row), rh = row.getBoundingClientRect().height + 6, y0 = e.clientY;
        try { h.setPointerCapture(e.pointerId); } catch (err) {}
        row.classList.add('drag');
        h.onpointermove = (ev) => { row.style.transform = `translateY(${ev.clientY - y0}px)`; };
        h.onpointerup = (ev) => {
          h.onpointermove = h.onpointerup = null; row.classList.remove('drag'); row.style.transform = '';
          const i1 = U.clamp(i0 + Math.round((ev.clientY - y0) / rh), 0, rows.length - 1); if (i1 === i0) return;
          const n = D.clone(E.doc), ui = n.layers.slice().reverse(), [it] = ui.splice(i0, 1); ui.splice(i1, 0, it); n.layers = ui.reverse();
          setDoc(n); layersSheet();
        };
      };
    });
  }
  function reid(l) { l.id = D.uid('L'); if (l.kind === 'group') l.children.forEach(reid); return l; }
  $('#b-layers').onclick = () => { if (E.draft) { commit(); renderPanel(); } layersSheet(); }; // не подтверждённое ✓ применяем, а не выбрасываем

  /* ================= «Дополнительно» и сохранение ================= */
  const seg = (name, opts, val) => `<div class="seg" data-seg="${name}">${opts.map(([k, n]) => `<button class="${val === k ? 'on' : ''}" data-v="${k}">${n}</button>`).join('')}</div>`;
  $('#b-more').onclick = () => {
    const p = E.prefs;
    openSheet(`<h3>Дополнительно</h3>
      <div class="lbl">Качество экспорта</div>${seg('quality', [['original', 'Оригинал'], ['hd', 'HD (резче)']], p.quality)}
      <div class="lbl">Формат</div>${seg('format', [['auto', 'Авто'], ['jpeg', 'JPG'], ['png', 'PNG']], p.format)}
      ${sl('Качество JPG', 'jq', 60, 100, p.jpegQ)}
      <div class="btns"><button data-clip="copy">Копировать правки</button><button data-clip="paste">Вставить правки</button></div>
      <p class="note">Фото с прозрачностью всегда сохраняется в PNG (JPG залил бы её белым), остальные при «Авто» — в JPG. Экспорт всегда в полном разрешении исходного фото (${E.src.w}×${E.src.h}).</p>
      ${hasAlpha(E.doc, E.src) ? '<p class="note">В этом фото есть прозрачность — оно сохранится в PNG при любом формате.</p>' : ''}
      <button class="ghost wide" data-close>Готово</button>`);
    const sh = $('#sheet');
    sh.onclick = (e) => { if (e.target.closest('[data-close]')) return closeSheet();
      const cb = e.target.closest('[data-clip]'); if (cb) { closeSheet(); return cb.dataset.clip === 'copy' ? copyEdits() : pasteEdits(); } const b = e.target.closest('[data-seg] button'); if (!b) return; const g = b.parentElement.dataset.seg; E.prefs[g] = b.dataset.v; $$('button', b.parentElement).forEach((x) => x.classList.toggle('on', x === b)); savePrefs(); };
    sh.oninput = (e) => { if (e.target.dataset.in === 'jq') { E.prefs.jpegQ = +e.target.value; e.target.parentElement.querySelector('b').textContent = e.target.value; savePrefs(); } };
  };
  function savePrefs() { PXDB.setPref('export', E.prefs).catch(() => {}); }
  // Подсказка показывается один раз (запоминается на телефоне)
  // подсказка про сетку инструментов — когда сетка впервые на экране (не поверх экрана быстрой правки)
  function toolsHint() { hintOnce('tools', 'Выберите инструмент. Внутри: ✓ — применить, ✕ — отменить. Глаз на фото — удерживайте, чтобы увидеть оригинал.'); }
  function hintOnce(id, text) { try { const k = 'pixa-hint-' + id; if (localStorage.getItem(k) || /[?&]test\b/.test(location.search)) return; localStorage.setItem(k, '1'); } catch (e) { return; } toast(text, 4000); $('#toast').dataset.hint = id; }
  // подсказка про сетку не нужна, когда инструмент уже открыт
  function dropHint(id) { const t = $('#toast'); if (t.dataset.hint === id) { t.dataset.hint = ''; t.classList.add('hidden'); } }
  // Прозрачность в результате: документ (скругление, прозрачный фон) или сам файл (PNG/WebP с альфой)
  const hasAlpha = (d, src) => D.hasAlpha(d) || !!(src && src.hasAlpha);
  // Формат сохранения: при прозрачности — только PNG (выбор JPG в «Дополнительно» на такие фото не действует)
  function exportFormat(d = E.doc, src = E.src) { return hasAlpha(d, src) ? 'png' : E.prefs.format === 'png' ? 'png' : 'jpeg'; }

  // Экспорты идут строго по одному: у конвейера один GL-контекст экспорта и общие кэши, которые экспорт чистит в конце
  const exportOne = pipe.export.bind(pipe); let exportQ = Promise.resolve();
  const queued = (fn) => { const r = exportQ.then(fn); exportQ = r.catch(() => {}); return r; };
  pipe.export = (...a) => queued(() => exportOne(...a));
  const abortErr = () => Object.assign(new Error('Сохранение отменено'), { name: 'AbortError' });
  // Работа сохранения: stop() отменяет её, off — обещание, которое при этом отклоняется. С ним соревнуется каждое ожидание,
  // поэтому «Отменить» срабатывает сразу, чего бы сохранение ни ждало: сети, нейросети, расчёта удаления
  function saveJob() { const j = { cancel: false, done: false }; j.off = new Promise((_, no) => { j.stop = () => { if (!j.cancel) { j.cancel = true; no(abortErr()); } }; }); j.off.catch(() => {}); return j; }
  const soon = (p, ms) => Promise.race([p, new Promise((r) => setTimeout(r, ms))]); // ждать не дольше ms
  // Экран не гаснет, пока идёт сохранение: погасший останавливает видеочип, а надолго — и саму страницу. Возвращает «отпустить».
  // При сворачивании система снимает запрет сама — на возвращении берём снова
  function keepAwake() {
    let on = true, lock = null; const drop = (l) => { if (l) Promise.resolve(l.release()).catch(() => {}); };
    const take = async () => { try { if (!on || document.hidden || !navigator.wakeLock) return; const l = await navigator.wakeLock.request('screen'); if (on) { drop(lock); lock = l; } else drop(l); } catch (e) { /* не разрешено — сохраняем и так */ } };
    document.addEventListener('visibilitychange', take); take();
    return () => { on = false; document.removeEventListener('visibilitychange', take); drop(lock); lock = null; };
  }
  PX.collage.wake = keepAwake;

  // Большое фото (24 Мп и больше): на время экспорта отдаём ему память превью — оно нарисуется заново
  const BIG = 24e6, freePreview = () => { for (const c of pipe.cache.values()) R.release(c); dropCaches(); };
  // o.doc — что сохранять (по умолчанию документ на экране); o.stop — отмена (saveJob().off)
  async function exportNow(o = {}) {
    const doc = o.doc || E.doc, src = E.src, an = E.an, till = (p) => (o.stop ? Promise.race([p, o.stop]) : p), person = needsPerson(doc), late = person && !an.personMask;
    if (late) { // маска человека нужна и экспорту, но без сети её можно ждать вечно
      if (o.onProgress) o.onProgress(0, 'Ищу человека на фото…');
      await till(soon(ensureMask(), o.maskWait || 30000));
    }
    const mask = an.personMask, big = src.w * src.h > BIG;
    if (big) { await till(soon(saveProject().catch(() => {}), 5000)); if (!E.batch) PX.vision.free(); freePreview(); } // история — на месте, если iOS всё же закроет страницу; нейросети загрузятся снова, если понадобятся
    try {
      // маски нет — экспорт получает свою копию анализа: придёт посреди файла — половина кадра вышла бы с ней, половина без
      const r = await pipe.export(doc, src, mask ? an : Object.assign({}, an), { format: o.format || exportFormat(), quality: o.quality || E.prefs.jpegQ, hd: o.hd != null ? o.hd : E.prefs.quality === 'hd', tile: o.tile, stop: o.stop }, o.onProgress);
      r.noPerson = person && !(mask && personFound(mask)); return r;
    } finally {
      const came = late && !mask && an.personMask; if (came) { pipe.maskCame(); dropCaches(); }
      if ((big || came) && E.src === src) renderNow(false);
    }
  }
  // Документ вместе с недоделанным в открытом инструменте: не подтверждённым ✓ и тем, что закрашено или выделено для удаления.
  // null — недоделанного нет. (Что меняет v: 2 — в начале core/heal.js)
  function pendingDoc() {
    const ops = [], rm = E.tab === 'erase';
    if (rm && E.erase.some((s) => !s.neg)) ops.push({ id: D.uid('E'), type: 'erase', strokes: E.erase, v: 2 });
    if (rm && (E.rmWand.length || E.rmPerson)) ops.push(Object.assign(wandOp(), { v: 2 }));
    if (!E.draft && !ops.length) return null;
    const n = D.clone(cur()); n.ops.push(...D.clone(ops)); return n;
  }
  // Применить его перед сохранением, как по ✓. Удаление здесь не ждём: его досчитает сам экспорт, и «Отменить» всё время доступно
  function applyPending() {
    const was = E.doc; if (E.draft) commit(); const n = pendingDoc();
    if (n) { E.erase = []; E.rmWand = []; E.rmPerson = false; E.rmSel = null; setDoc(n); }
    if (E.doc !== was) renderPanel();
  }
  const cutReady = () => E.tab === 'cutout' && E.cut && E.cut.area > 0.0005; // выделено, но ещё не слой
  const cutKeep = () => task('Готовлю вырезку…', async () => { await cutToLayer(); return true; }); // выделение не пропадает: становится слоем, как по ✓
  const savePhoto = () => saveFlow(exportFormat(), (onProgress, stop) => exportNow({ onProgress, stop }));
  $('#b-save').onclick = () => {
    if (E.saving) return toast('Идёт сохранение — дождитесь окончания');
    applyPending();
    const whole = () => (E.batch ? batchSaveSheet() : savePhoto()); if (!cutReady()) return whole();
    openSheet(`<h3>Что сохранить?</h3><p class="note">На фото выделен объект.</p><button class="pri wide" data-x="cut">Только вырезка (PNG без фона)</button>
      <button class="ghost wide" data-x="all">Фото целиком</button><button class="ghost wide" data-x="no">Отмена</button>`);
    $('#sheet').onclick = async (e) => {
      const b = e.target.closest('[data-x]'); if (!b) return; const x = b.dataset.x; closeSheet();
      if (x === 'cut') { const c = E.cut, id = await task('Готовлю вырезку…', cutAsset); if (id) saveCutPng(id, c.shift, c.feather); }
      if (x === 'all' && (await cutKeep())) { renderPanel(); whole(); }
    };
  };

  /* ----- как отдаём файл: iPhone — только «Поделиться», Android — оно же, а не вышло — скачивание, компьютер — только скачивание ----- */
  // В Windows окно «Поделиться» тоже есть, но сохранить на диск из него нельзя. iPad называет себя Mac — узнаём по касаниям
  const device = () => (/iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1) ? 'ios' : /Android/.test(navigator.userAgent) ? 'android' : 'desk');
  function download(file) { const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = file.name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); }
  // Окно «Поделиться» — прямо в обработчике касания, до любого await, иначе iPhone его не откроет. Итог: ok, dismiss (закрыли),
  // busy (прежнее ещё открыто), noshare (не умеет), fail. Пока окно открывается, кнопка btn погашена — двойное касание не мешает.
  // Окно может не ответить вовсе, поэтому кнопка оживает по возвращении в приложение или через 4 с (под открытым окном её всё равно не нажать)
  function shareFiles(files, btn) {
    let can = false; try { can = !!(navigator.canShare && navigator.share && navigator.canShare({ files })); } catch (e) { /* не умеет */ }
    if (!can) return Promise.resolve({ a: 'noshare' });
    const wake = () => { if (document.hidden) return; btn.disabled = false; clearTimeout(t); document.removeEventListener('visibilitychange', wake); window.removeEventListener('pageshow', wake); }, t = setTimeout(wake, 4000);
    btn.disabled = true; document.addEventListener('visibilitychange', wake); window.addEventListener('pageshow', wake);
    let p; try { p = navigator.share({ files }); } catch (e) { p = Promise.reject(e); }
    return p.then(() => ({ a: 'ok' }), (er) => ({ a: er && er.name === 'AbortError' ? 'dismiss' : er && er.name === 'InvalidStateError' ? 'busy' : 'fail', er })).then((r) => { wake(); return r; });
  }
  const SHARE_BUSY = 'Окно «Поделиться» ещё открыто или не отвечает.';
  // Причина сбоя для человека
  function saveWhy(e) {
    if (e.name === 'SourceGone') return E.batch ? 'исходный файл больше не читается, выберите это фото заново' : `${device() === 'ios' ? 'iPhone закрыл доступ' : 'потерян доступ'} к исходному файлу — откройте фото заново${E.proj && E.proj.srcSaved ? ', правки лежат в «Проектах»' : ''}`;
    const m = String((e && e.message) || e); return /[а-яё]/i.test(m) ? m : `не хватило памяти или сбой браузера (${m})`;
  }
  // Маленькая картинка для листа — с обрезкой: на экране при открытой «Обрезке» фото видно без неё
  function miniPic() {
    const P = pipe.preview(E.doc, E.src, E.an, {}), c = U.clone(pipe.out); R.drawLayers(c.getContext('2d'), E.doc, E.src, P.base, P.S.info.flip, null, { an: E.an }); return c;
  }
  // Лист сохранения: run(onProgress(доля, подпись), stop) → {blob, width, height, format}; prevC — картинка для листа вместо фото с экрана.
  // Пока идёт экспорт и пока готовый файл не сохранён, лист не закрывается касанием мимо. Результат попадает только в свой лист
  // и только для того фото, с которого начали. Файл готов — ещё не значит сохранён: об этом лист говорит прямо.
  async function saveFlow(fmt, run, title = 'Сохранение', prevC = null) {
    if (E.saving) return toast('Идёт сохранение — дождитесь окончания');
    const job = saveJob(), src = E.src, dev = device(); let url = '', ready = false, saved = false, bye = 'Фото не сохранено';
    E.saving = job; E.sheetLock = 'Идёт сохранение. Чтобы прервать, нажмите «Отменить».'; busy(false); // маску человека могли начать искать до сохранения — «Отменить» не должно остаться под заставкой
    const forced = fmt === 'png' && E.prefs.format === 'jpeg' && hasAlpha(E.doc, E.src);
    openSheet(`<h3>${title}</h3><p class="note" id="sv-info">Готовлю ${fmt === 'png' ? 'PNG' : 'JPG'} в полном разрешении…</p>${forced ? '<p class="note">В фото есть прозрачность — сохраняю в PNG: JPG залил бы её белым.</p>' : ''}<div class="progress"><i id="sv-bar"></i></div><div id="sv-done"><button class="ghost wide" id="sv-cancel">Отменить</button></div>`,
      () => { E.lastExport = null; E.sheetLock = null; if (url) URL.revokeObjectURL(url); if (!job.done) job.stop(); else if (ready && !saved) toast(bye, 4000); });
    const box = $('#sv-done'), info = $('#sv-info'), bar = $('#sv-bar'), mine = () => box.isConnected;
    $('#sv-cancel').onclick = job.stop;
    const fail = (e) => {
      console.error(e); if (url) URL.revokeObjectURL(url); url = ''; ready = false; E.lastExport = null; E.sheetLock = null;
      info.textContent = 'Ошибка сохранения: ' + saveWhy(e); box.innerHTML = '<button class="pri wide" id="sv-again">Повторить</button><button class="ghost wide" id="sv-close">Закрыть</button>';
      $('#sv-again').onclick = () => saveFlow(fmt, run, title, prevC); $('#sv-close').onclick = closeSheet;
    };
    const t0 = performance.now(), sleep = keepAwake();
    let r = null, buf = null, err = null;
    try {
      r = await Promise.race([run((p, text) => { if (job.cancel) throw abortErr(); if (mine()) { bar.style.width = Math.round(p * 100) + '%'; info.textContent = text || `Сохраняю ${Math.round(p * 100)} %`; } }, job.off), job.off]);
      // байты — сразу в память: файл из воркера iOS может потерять, пока приложение свёрнуто
      buf = await r.blob.arrayBuffer(); if (!buf.byteLength) throw new Error('файл получился пустым');
    } catch (e) { err = e; } finally { sleep(); }
    const open = mine(); job.done = true; E.saving = null; E.sheetLock = null;
    if (job.cancel) { if (open) closeSheet(); return toast('Сохранение отменено — файл не создан'); }
    if (err && open && E.src === src) return fail(err);
    // фото уже другое или лист заменён другим окном — чужой результат никуда не подставляем
    if (!open || E.src !== src) { if (open) closeSheet(); return toast(err ? 'Ошибка сохранения: ' + saveWhy(err) : 'Сохранение прервано: фото закрыто. Нажмите «Сохранить» ещё раз.', 5000); }
    try {
      const png = r.format === 'png', name = `pixa-${new Date().toISOString().slice(0, 19).replace(/[-:T]/g, '')}.${png ? 'png' : 'jpg'}`; let file = null;
      const pack = () => { r.blob = file = new File([buf], name, { type: png ? 'image/png' : 'image/jpeg' }); }; pack(); E.lastExport = r;
      const what = { ios: 'Сохранить в «Фото»', android: 'Сохранить или отправить', desk: 'Скачать файл' }[dev];
      bar.style.width = '100%'; info.textContent = `${r.width}×${r.height}, ${(buf.byteLength / 1048576).toFixed(1)} МБ, ${((performance.now() - t0) / 1000).toFixed(1)} с`;
      box.innerHTML = `<img alt="" ${png ? 'class="chk"' : ''}><p id="sv-state"></p>${r.noPerson ? '<p class="note">Человек на фото не найден — эффект по человеку применён ко всему кадру.</p>' : ''}
        <div id="sv-act"><button class="pri wide" id="sv-share">${what}</button>${dev === 'ios' ? '<p class="note">В открывшемся окне нажмите «Сохранить изображение».</p>' : ''}${dev === 'android' ? '<button class="ghost wide" id="sv-down">Скачать файл</button>' : ''}<button class="ghost wide" id="sv-close">Закрыть</button></div>`;
      // Картинка на листе — сам файл: долгое касание или правая кнопка сохраняют его в полном размере. Крупнее снимка iPhone в 24 Мп
      // (это сотни мегабайт в памяти) — уменьшенная копия без меню
      const img = $('img', box), real = () => { if (url) URL.revokeObjectURL(url); img.classList.remove('mini'); img.src = url = URL.createObjectURL(file); };
      if (r.width * r.height <= 25e6) real(); else { const c = prevC || miniPic(), s = U.fit(c, 900); img.classList.add('mini'); img.src = s.toDataURL(png ? 'image/png' : 'image/jpeg', 0.85); if (c !== prevC) c.width = 0; if (s !== prevC) s.width = 0; }
      const say = (t, good) => { const el = $('#sv-state', box); el.textContent = t; el.classList.toggle('ok', !!good); };
      const done = (t) => {
        saved = true; if (!mine()) return toast(t, 5000);
        E.sheetLock = null; $('#toast').classList.add('hidden'); say(t, true); $('#sv-act').innerHTML = '<button class="pri wide" id="sv-close">Закрыть</button><button class="ghost wide" id="sv-share">' + (dev === 'desk' ? 'Скачать ещё раз' : 'Сохранить ещё раз') + '</button>'; bind();
      };
      const down = () => { download(file); done(`Загрузка началась: ${name} — в папке «Загрузки».`); };
      const share = () => shareFiles([file], $('#sv-share')).then(({ a, er }) => {
        if (a === 'ok') return done(dev === 'ios' ? `Готово. Если выбрали «Сохранить изображение», снимок — в «Фото» → «Недавно сохранённые»${src.exif && src.exif.DateTimeOriginal ? '; в общей ленте он стоит по дате съёмки' : ''}.` : 'Готово. Файл — там, куда вы его сохранили или отправили.');
        if (saved || !mine()) return; if (er) console.warn(er);
        if (a === 'dismiss') return say('Не сохранено — окно «Поделиться» закрыто. Нажмите кнопку ещё раз.');
        if (dev === 'android' && a !== 'busy') return down();
        // iPhone: сами не скачиваем — в приложении с экрана «Домой» это окно без выхода, а файла может и не быть. Файл цел, есть второй путь
        if (a === 'fail') pack(); real(); bye = 'Если вы не сохранили фото с картинки, оно не сохранено';
        say(`${a === 'busy' ? SHARE_BUSY : a === 'noshare' ? 'Окно «Поделиться» здесь недоступно.' : `Окно «Поделиться» не открылось (${er && er.message}).`} Файл цел: нажмите кнопку ещё раз или удерживайте палец на картинке и выберите «Сохранить в Фото».`);
      });
      const bind = () => { $('#sv-close').onclick = closeSheet; $('#sv-share').onclick = dev === 'desk' ? down : share; if ($('#sv-down')) $('#sv-down').onclick = down; };
      bind(); ready = true; E.sheetLock = `Файл ещё не сохранён. Нажмите «${what.replace(/[«»]/g, '')}» или «Закрыть».`; say(`Файл готов, но ещё не сохранён — нажмите «${what.replace(/[«»]/g, '')}».`);
    } catch (e) { fail(e); }
  }

  /* ================= проекты и автосохранение ================= */
  let saveT = 0, saveBad = false;
  function scheduleSave() { clearTimeout(saveT); saveT = setTimeout(() => saveProject().then(saveOk, saveErr), 2500); }
  // Понятная причина сбоя памяти браузера
  const noRoom = (e) => !!e && (e.name === 'QuotaExceededError' || /quota/i.test(e.message || ''));
  const storageWhy = (e) => (noRoom(e) ? 'нет места в памяти телефона' : e && e.name === 'DbLost' ? 'потеряна связь с памятью браузера' : 'ошибка памяти браузера');
  // Сбой автосохранения сообщается один раз за серию (и снова — после удачного сохранения)
  function saveErr(e) {
    console.warn('Автосохранение', e);
    if (saveBad) return; saveBad = true;
    toast(`Черновик не сохраняется: ${storageWhy(e)}. ${noRoom(e) ? 'Сохраните фото или удалите старые проекты.' : 'Сохраните фото и перезапустите приложение.'}`, 6000);
  }
  function saveOk() { if (saveBad && E.proj) toast('Черновик снова сохраняется'); saveBad = false; }
  // Автосохранение: карточка, история и анализ — каждый раз (килобайты); исходник — один раз, картинки слоёв — только новые.
  // Состояние снимается сразу, запись идёт в очередь проекта (две записи одного проекта не пересекаются,
  // а «Не сохранять» ждёт начатую запись и только потом возвращает сохранённое).
  function saveProject() {
    const P = E.proj, src = E.src; if (!P || !src || P.batch || P.dropped) return Promise.resolve();
    clearTimeout(saveT);
    const all = PXAssets.list(), an = E.an, blob = E.srcBlob, saved = P.saved || (P.saved = new Set());
    // картинки, что были в проекте при открытии, не удаляются до конца работы: их возвращает «Не сохранять»
    const rec = { id: P.id, name: P.name, created: P.created, w: src.w, h: src.h,
      hist: E.hist.toJSON(), draft: pendingDoc(), faces: an.faces === undefined ? null : an.faces, facesDone: an.faces !== undefined, poses: an.poses === undefined ? null : an.poses, posesDone: an.poses !== undefined, mask: an.maskBlob || null,
      assetIds: [...new Set([...saved, ...all.map((a) => a.id)])] };
    // миниатюра — внутри 240×240 (очень вытянутое фото не выходит за лимит холста)
    const k = view.width && view.height ? Math.min(240 / view.width, 240 / view.height) : 1, th = U.canvas(Math.max(1, Math.round(view.width * k)), Math.max(1, Math.round(view.height * k)));
    const tx = th.getContext('2d'); if (tx && view.width) tx.drawImage(view, 0, 0, th.width, th.height);
    const run = (P.q || Promise.resolve()).then(async () => {
      if (P.dropped) return;
      rec.assets = all.filter((a) => !saved.has(a.id));
      if (!P.srcSaved) rec.source = blob;
      rec.thumb = await new Promise((r) => th.toBlob(r, 'image/jpeg', 0.75)); th.width = 0;
      if (P.dropped) return;
      rec.modified = Date.now();
      await PXDB.putProject(rec);
      if (rec.source) P.srcSaved = true; for (const a of rec.assets) saved.add(a.id);
      if (!E.persisted) { E.persisted = true; PXDB.persist(); }
    });
    P.q = run.catch(() => {});
    return run;
  }
  document.addEventListener('visibilitychange', () => { if (document.hidden && E.proj) saveProject().then(saveOk, saveErr); });
  window.addEventListener('pagehide', () => { if (E.proj) saveProject().then(saveOk, saveErr); });

  // Миниатюры (фильтры, эффекты, шаблоны, фоны): не больше 150 холстов, вытесненные освобождаются
  class ThumbCache extends Map {
    get(k) { const v = super.get(k); if (v !== undefined) { super.delete(k); super.set(k, v); } return v; }
    set(k, v) {
      super.delete(k); super.set(k, v);
      while (this.size > 150) { const [k0, c] = this.entries().next().value; super.delete(k0); this.free(c); }
      return this;
    }
    // холст больше нигде не нужен — память отдаём сразу
    free(c) { if (c && c.width && c !== E.effThumbSq && ![...this.values()].includes(c)) c.width = 0; }
    // миниатюры прежних фото (всё, кроме фонов-текстур — они от фото не зависят)
    dropPhotos() { const old = []; for (const [k, c] of [...this]) if (!k.startsWith('bgt|')) { super.delete(k); old.push(c); } old.forEach((c) => this.free(c)); }
  }
  E.thumbCache = new ThumbCache();

  async function startEditor(src, blob, proj, hist, an, tab) {
    if (E.src !== src) E.thumbCache.dropPhotos();
    E.src = src; E.srcBlob = blob; E.proj = proj; src.id = proj.id + ':' + Date.now();
    if (!proj.batch) src.again = () => PXDB.getProject(proj.id).then((r) => r && r.source); // байты исходника перестали читаться — они есть и в «Проектах»
    E.hist = hist; E.doc = hist.current(); E.draft = null; E.sel = null; rmReset(); E.cut = null; E.drawLayer = null; E.view = { z: 1, x: 0, y: 0 }; E.split = null; E.cmp = false;
    E.an = an; E.thumbs = null; E.faceErr = null; E.maskBusy = !!an.maskP; E.mini = null; E.quickSel = null; E.quickMem = {};
    $('#b-split').classList.remove('on'); applyView();
    showScreen(null); $('#editor').classList.remove('hidden');
    E.tab = tab || null; E.toolStart = E.doc; setAdjMode(); renderPanel(); updHist();
    await U.nextFrame(); renderNow(false);
    if (src.downscaled) toast(`Браузер уменьшил фото при открытии до ${src.w}×${src.h} (исходник ${src.declaredW} px по ширине).`, 6000);
    if (E.tab === 'retouch') ensureFaces();
    if (E.tab === 'bg') ensureMask();
    needMask();
  }
  async function openBlob(blob, tab, name) {
    if (E.batch) { E.batch = null; renderBatch(); }
    blob = await PXSource.own(blob); const src = await PXSource.load(blob, { maxTex: pipe.gl.maxTex });
    PXAssets.clear();
    const proj = { id: D.uid('P'), name: name || 'Фото', created: Date.now(), isNew: true };
    await startEditor(src, blob, proj, new D.History(D.newDoc()), { faces: undefined, poses: undefined, personMask: null, maskBlob: null }, tab);
    saveBad = false; await saveProject().then(saveOk, saveErr);
  }
  async function openProject(id) {
    if (E.batch) { E.batch = null; renderBatch(); }
    const rec = await PXDB.getProject(id); if (!rec) return toast('Проект не найден');
    if (!rec.source) return toast('Не удалось открыть проект: исходное фото не найдено в памяти телефона', 5000);
    const src = await PXSource.load(rec.source, { maxTex: pipe.gl.maxTex });
    PXAssets.clear(); await PXAssets.restore(rec.assets);
    const an = { faces: rec.facesDone ? rec.faces || [] : undefined, poses: rec.posesDone ? rec.poses || [] : undefined, personMask: null, maskBlob: rec.mask || null };
    if (rec.mask) { try { const bm = await createImageBitmap(rec.mask); const c = U.canvas(bm.width, bm.height); c.getContext('2d').drawImage(bm, 0, 0); bm.close && bm.close(); an.personMask = c; } catch (e) {} }
    // как было сохранено — для «Не сохранять» (своя копия истории; исходник и картинки не переписываются)
    const assetIds = (rec.assets || []).map((a) => a.id);
    const orig = { id: rec.id, name: rec.name, created: rec.created, modified: rec.modified, w: rec.w, h: rec.h, thumb: rec.thumb, hist: Object.assign({}, rec.hist, { stack: rec.hist.stack.slice() }), draft: rec.draft || null,
      faces: rec.faces, facesDone: rec.facesDone, poses: rec.poses, posesDone: rec.posesDone, mask: rec.mask || null, assetIds };
    saveBad = false;
    // приложение закрылось посреди инструмента: недоделанное — ещё одним шагом истории
    const hist = D.History.from(rec.hist), more = rec.draft && hist.push(D.upgrade(rec.draft));
    await startEditor(src, rec.source, { id: rec.id, name: rec.name, created: rec.created, isNew: false, orig, srcSaved: true, saved: new Set(assetIds) }, hist, an, null);
    if (more) toast('Возвращена и последняя правка, которую не успели подтвердить ✓. Убрать её — ↶', 5000);
  }
  // Выход из редактора: освобождаем исходник, его прокси, миниатюры и последний экспорт
  function closeEditor() {
    const s = E.src;
    E.batch = null; renderBatch(); $('#editor').classList.add('hidden'); showScreen('home');
    E.src = null; E.proj = null; E.srcBlob = null; E.mini = null; E.lastExport = null; E.thumbsFor = null; E.effThumbSq = null; E.effThumbSrc = null;
    E.an = { faces: undefined, poses: undefined, personMask: null, maskBlob: null };
    E.thumbCache.dropPhotos(); dropCaches(); PXAssets.clear();
    if (s && s.proxy) s.proxy.width = 0;
    refreshProjects();
  }
  // «Не сохранять»: новый проект удаляется, у открытого возвращается сохранённое состояние
  async function discardDraft() {
    const P = E.proj; clearTimeout(saveT); P.dropped = true;
    await P.q; // начатая запись должна закончиться раньше, чем вернём сохранённое
    try { if (P.isNew) await PXDB.deleteProject(P.id); else await PXDB.putProject(P.orig); }
    catch (e) { console.warn(e); toast('Не удалось вернуть сохранённый черновик: ' + storageWhy(e), 5000); }
  }
  // Черновик не записался: редактор не закрываем молча — предлагаем сохранить фото или выйти без черновика
  function draftFailSheet(e) {
    console.warn('Черновик', e);
    openSheet(`<h3>Черновик не сохранён</h3><p class="note">Причина: ${storageWhy(e)}. ${noRoom(e) ? 'Сохраните фото или освободите место (удалите старые проекты на главном экране) и попробуйте снова.' : 'Сохраните фото, а потом перезапустите приложение: закройте его полностью и откройте снова.'}</p>
      <button class="pri wide" data-x="photo">Сохранить фото</button><button class="ghost wide" data-x="retry">Попробовать ещё раз</button>
      <button class="ghost wide" data-x="quit">Выйти без черновика</button><button class="ghost wide" data-x="stay">Остаться в редакторе</button>`);
    $('#sheet').onclick = (ev) => {
      const b = ev.target.closest('[data-x]'); if (!b) return; const x = b.dataset.x; closeSheet();
      if (x === 'photo') return savePhoto();
      if (x === 'retry') return closeWithDraft();
      if (x === 'quit') return discardDraft().then(closeEditor);
    };
  }
  async function closeWithDraft() {
    try { await saveProject(); } catch (e) { return draftFailSheet(e); }
    saveOk(); closeEditor();
  }
  $('#b-close').onclick = () => {
    if (E.saving) return toast('Идёт сохранение — дождитесь окончания');
    if (E.batch) { if (!confirm('Выйти из пакетной обработки? Несохранённые фото пропадут.')) return; E.batch = null; renderBatch(); return closeEditor(); }
    openSheet(`<h3>Сохранить черновик?</h3><p class="note">Черновик можно будет открыть с главного экрана в «Проектах».</p>
      <button class="pri wide" data-x="save">Сохранить черновик</button><button class="ghost wide" data-x="drop">Не сохранять</button><button class="ghost wide" data-x="cancel">Отмена</button>`);
    $('#sheet').onclick = async (e) => {
      const b = e.target.closest('[data-x]'); if (!b) return; const x = b.dataset.x; closeSheet();
      if (x === 'cancel') return; // недоделанное в инструменте остаётся как было
      if (x === 'save') { applyPending(); if (cutReady() && !(await cutKeep())) return; return closeWithDraft(); }
      E.draft = null; await discardDraft(); closeEditor();
    };
  };
  /* ================= Проекты ================= */
  const fmtDate = (t) => { const d = new Date(t); return d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'short', year: 'numeric' }) + ', ' + d.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' }); };
  const thumbURLs = [];
  const thumbURL = (b) => { const u = URL.createObjectURL(b); thumbURLs.push(u); return u; };
  async function refreshProjects() {
    try {
      while (thumbURLs.length) URL.revokeObjectURL(thumbURLs.pop());
      const list = await PXDB.listProjects(), box = $('#projects');
      $('#projects-box').hidden = !list.length;
      box.innerHTML = list.slice(0, 8).map((p) => `<div class="proj" data-open="${p.id}"><img alt="" data-thumb="${p.id}"><small>${new Date(p.modified).toLocaleDateString('ru-RU')}</small></div>`).join('');
      for (const p of list.slice(0, 8)) { const img = box.querySelector(`[data-thumb="${p.id}"]`); if (img && p.thumb) img.src = thumbURL(p.thumb); }
      {
        $('#pj-n').textContent = list.length ? list.length + ' шт.' : ''; $('#pj-empty').hidden = !!list.length;
        const g = $('#pj-grid');
        g.innerHTML = list.map((p) => `<div class="pj" data-open="${p.id}"><img alt="" data-thumb="${p.id}"><div class="meta"><b>${esc(p.name || 'Фото')}</b><small>${fmtDate(p.modified)}</small><small>${p.w && p.h ? p.w + '×' + p.h : ''}</small></div><button class="more" data-pmore="${p.id}" aria-label="Действия">⋯</button></div>`).join('');
        for (const p of list) { const img = g.querySelector(`[data-thumb="${p.id}"]`); if (img && p.thumb) img.src = thumbURL(p.thumb); }
      }
      return list;
    } catch (e) { console.error(e); return []; }
  }
  async function duplicateProject(id) {
    const rec = await PXDB.getProject(id); if (!rec) return null;
    const now = Date.now(), n = Object.assign({}, rec, { id: D.uid('P'), name: (rec.name || 'Фото') + ' (копия)', created: now, modified: now });
    await PXDB.putProject(n); return n.id;
  }
  function projectSheet(id, name) {
    openSheet(`<h3>${esc(name || 'Проект')}</h3><input id="pj-name" class="inp" value="${esc(name || '')}" maxlength="60">
      <div class="btns"><button data-pj="open">Открыть</button><button data-pj="dup">Дублировать</button><button data-pj="rename">Переименовать</button><button class="danger" data-pj="del">Удалить</button></div>
      <button class="ghost wide" data-pj="close">Закрыть</button>`);
    $('#sheet').onclick = async (e) => {
      const b = e.target.closest('[data-pj]'); if (!b) return; const a = b.dataset.pj;
      if (a === 'close') return closeSheet();
      if (a === 'open') { closeSheet(); return task('Открываю проект…', () => openProject(id)); }
      if (a === 'dup') { try { await duplicateProject(id); toast('Копия создана'); } catch (e2) { console.warn(e2); toast('Не удалось создать копию: ' + storageWhy(e2), 5000); } closeSheet(); }
      if (a === 'rename') { const nm = $('#pj-name').value.trim(); if (nm) await PXDB.renameProject(id, nm).catch((e2) => toast('Не удалось переименовать: ' + storageWhy(e2), 5000)); closeSheet(); }
      if (a === 'del') { if (!confirm('Удалить проект? Это нельзя отменить.')) return; await PXDB.deleteProject(id); closeSheet(); toast('Проект удалён'); }
      refreshProjects();
    };
  }
  const projClick = async (e) => {
    const m = e.target.closest('[data-pmore]');
    if (m) { e.stopPropagation(); const card = m.closest('.pj'); return projectSheet(m.dataset.pmore, card && card.querySelector('b').textContent); }
    const o = e.target.closest('[data-open]'); if (o) await task('Открываю проект…', () => openProject(o.dataset.open));
  };
  $('#projects').onclick = projClick; $('#pj-grid').onclick = projClick;
  function showScreen(id) { for (const s of ['home', 'projscr', 'tplscr']) $('#' + s).classList.toggle('hidden', s !== id); if (id) $('#toast').classList.add('hidden'); } // подсказки редактора не переносим на другие экраны
  const openProjects = () => { showScreen('projscr'); return refreshProjects(); };
  $('#card-proj').onclick = openProjects; $('#proj-all').onclick = openProjects;
  $('#pj-close').onclick = () => { showScreen('home'); refreshProjects(); };

  /* ================= Галерея шаблонов (без фото — на образце) ================= */
  let sample = null;
  function sampleSrc() {
    if (sample) return sample;
    const W = 240, H = 300, c = U.canvas(W, H), x = c.getContext('2d');
    let g = x.createLinearGradient(0, 0, 0, H * 0.6); g.addColorStop(0, '#6fa8dc'); g.addColorStop(1, '#f6c89f'); x.fillStyle = g; x.fillRect(0, 0, W, H);
    x.fillStyle = '#ffe9a8'; x.beginPath(); x.arc(W * 0.75, H * 0.22, 22, 0, 7); x.fill();
    x.fillStyle = '#4f6d5a'; x.beginPath(); x.moveTo(0, H * 0.6); x.lineTo(W * 0.3, H * 0.38); x.lineTo(W * 0.55, H * 0.55); x.lineTo(W * 0.8, H * 0.4); x.lineTo(W, H * 0.58); x.lineTo(W, H); x.lineTo(0, H); x.fill();
    g = x.createLinearGradient(0, H * 0.6, 0, H); g.addColorStop(0, '#7a9a5a'); g.addColorStop(1, '#3d4f2c'); x.fillStyle = g; x.fillRect(0, H * 0.68, W, H);
    x.fillStyle = '#2f3b55'; x.beginPath(); x.ellipse(W * 0.4, H * 0.95, 48, 70, 0, 0, 7); x.fill();
    x.fillStyle = '#e0ac8a'; x.beginPath(); x.ellipse(W * 0.4, H * 0.62, 24, 30, 0, 0, 7); x.fill();
    x.fillStyle = '#3b2a20'; x.beginPath(); x.ellipse(W * 0.4, H * 0.55, 26, 18, 0, Math.PI, 0); x.fill();
    const m = Object.create(PXSource.prototype);
    Object.assign(m, { id: 'sample-tpl', w: W, h: H, proxy: c, ps: 1, exif: {}, m: [1, 0, 0, 1, 0, 0] });
    return (sample = m);
  }
  const galThumbs = new Map();
  function galleryThumb(rec) {
    const ms = sampleSrc(), d = applyRecipe(D.newDoc(), rec, { src: ms, an: { faces: [], poses: [], personMask: null } }), P = pipe.preview(d, ms, { faces: [] }, {});
    const c = U.canvas(pipe.out.width, pipe.out.height), x = c.getContext('2d'); x.drawImage(pipe.out, 0, 0);
    R.drawLayers(x, d, ms, P.base, P.S.info.flip, null);
    return c;
  }
  let tgCat = null, tgPick = null;
  function renderGallery() {
    // те же категории и порядок, что в редакторе (★ Избранное, «Мои», затем по «✎ Править»); у своих — «⋯»
    tgCat = ribCat('templates', tgCat || PXTemplates.CATEGORIES[0].id);
    $('#tg-cats').innerHTML = ribCats('templates').map((c) => `<button class="chip ${tgCat === c.id ? 'on' : ''}" data-tgc="${c.id}">${esc(c.name)}</button>`).join('');
    const list = tplList(tgCat);
    $('#tg-grid').innerHTML = list.length ? list.map((t) => `<button class="tg" data-tg="${t.id}">${t.thumb ? `<img alt="" data-tgimg="${t.id}">` : `<canvas data-tgcv="${t.id}"></canvas>`}<span>${esc(t.name)}</span>${t.id.startsWith('my:') ? `<i class="tmore" role="button" data-tgm="${t.id}" aria-label="Переименовать или удалить">⋯</i>` : ''}</button>`).join('')
      : '<p class="note">Своих шаблонов пока нет. В редакторе: «Шаблоны» → «Сохранить как шаблон».</p>';
    for (const t of list) { const im = $(`[data-tgimg="${t.id}"]`); if (im) im.src = thumbURL(t.thumb); }
    const cvs = $$('#tg-grid canvas[data-tgcv]'); let i = 0;
    const step = () => {
      if ($('#tplscr').classList.contains('hidden') || U.wait(step, pipe.gl)) return;
      const cv = cvs[i++]; if (!cv) return;
      thumbT = performance.now();
      const id = cv.dataset.tgcv; let c = galThumbs.get(id);
      if (!c) { const t = PXTemplates.get(id); if (t) { try { c = galleryThumb(t.rec); galThumbs.set(id, c); } catch (e) { console.error(e); } } }
      if (c) { cv.width = c.width; cv.height = c.height; cv.getContext('2d').drawImage(c, 0, 0); }
      setTimeout(step, 0);
    };
    step();
  }
  $('#card-tpl').onclick = () => { showScreen('tplscr'); renderGallery(); };
  $('#tg-close').onclick = () => showScreen('home');
  $('#tg-cats').onclick = (e) => { const b = e.target.closest('[data-tgc]'); if (b) { tgCat = b.dataset.tgc; renderGallery(); } };
  // шаблон → выбрать фото → открыть с применённым шаблоном
  $('#tg-grid').onclick = (e) => {
    const m = e.target.closest('[data-tgm]'); if (m) return myTemplateSheet(m.dataset.tgm, renderGallery);
    const b = e.target.closest('[data-tg]'); if (!b) return; tgPick = b.dataset.tg; startTab = 'tpl:' + tgPick; $('#f-one').click();
  };
  async function openWithTemplate(blob, id, name) {
    await openBlob(blob, null, name); showScreen(null);
    const t = tplById(id); if (!t) return;
    setDoc(applyTpl(D.clone(E.doc), t)); renderNow(false); toast('Шаблон «' + t.name + '» применён. Отменить — ↶');
  }

  /* ================= главный экран ================= */
  let startTab = null;
  $$('[data-start]').forEach((b) => (b.onclick = () => { startTab = b.dataset.start || null; $('#f-one').click(); }));
  $('#f-one').onchange = async (e) => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    if (startTab && startTab.startsWith('tpl:')) { const id = startTab.slice(4); startTab = null; return task('Открываю фото…', () => openWithTemplate(f, id, f.name)); }
    await task('Открываю фото…', () => openBlob(f, startTab, f.name));
  };
  $('#f-cube').onchange = async (e) => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    try { const r = await importCube(f); E.fcat = 'mine'; const n = D.clone(E.doc); n.color.filter = { id: r.id, k: 1 }; setDoc(n); renderPanel(); toast(`LUT «${r.name}» (${r.size}³) добавлен в «Мои»`); }
    catch (err) { toast('Не удалось прочитать .cube: ' + err.message, 5000); }
  };
  // Коллаж: цвет ячейки считает тот же движок, что и редактор. src — исходник ячейки (размер оригинала, прокси ≈ 900 px),
  // поэтому зерно и виньетка в превью и при сохранении считаются одинаково — от размера оригинала и от всего кадра.
  const cellDoc = (color) => { const d = D.newDoc(); d.color = Object.assign(d.color, D.clone(color)); return d; };
  PX.collage.grade = (src, color) => {
    pipe.preview(cellDoc(color), src, { faces: [] }, {});
    const c = U.canvas(pipe.out.width, pipe.out.height); c.getContext('2d').drawImage(pipe.out, 0, 0);
    return c;
  };
  // Сохранение: участок Rk (px кадра в масштабе k) — по тайлам, как экспорт редактора, из полного кадра full (или прокси)
  // (в общей очереди сохранений: движок экспорта один)
  PX.collage.gradeRegion = (src, color, full, k, Rk) => queued(() => pipe.onGL((gl) => {
    const d = cellDoc(color), an = { faces: [] }, S = pipe.makeS(d, src, an, k, { full, gl }), F = pipe.frameAt(d, S), Lc = pipe.globalL(d, src, an, gl), p = pipe.params(d, S, Lc, false);
    const long = Math.max(S.info.gw, S.info.gh), TS = 1024, out = U.canvas(Rk.w, Rk.h), ox = out.getContext('2d');
    gl.setGlobal(Lc.L, p, Lc.id); gl.setCurve(p.curve); gl.setLUT(PXFilters.lut(p.lutId), p.lutId);
    for (let y = Rk.y; y < Rk.y + Rk.h; y += TS) for (let x = Rk.x; x < Rk.x + Rk.w; x += TS) {
      const O = { x, y, w: Math.min(TS, Rk.x + Rk.w - x), h: Math.min(TS, Rk.y + Rk.h - y) }, T = PXGeom.R.clamp(PX.GL.Engine.srcRect(p, O, S.GW, S.GH, S.sx, long), S.GW, S.GH);
      const cpu = pipe.stage(T, 0, S); gl.setImage(cpu); gl.render(p, pipe.glView(F, O, S, { T })); cpu.width = 0;
      ox.drawImage(gl.c, x - Rk.x, y - Rk.y);
    }
    return out;
  }));
  // ✕ в коллаже — тот же лист, что у ✕ в редакторе (а не системный confirm)
  PX.collage.askExit = () => new Promise((res) => {
    openSheet(`<h3>Выйти из коллажа?</h3><p class="note">Коллаж не сохранится: фото, раскладка и правки ячеек пропадут.</p>
      <button class="ghost wide danger" data-x="exit">Выйти</button><button class="ghost wide" data-x="cancel">Отмена</button>`, () => res(false));
    $('#sheet').onclick = (e) => { const b = e.target.closest('[data-x]'); if (!b) return; res(b.dataset.x === 'exit'); closeSheet(); };
  });
  // Фильтр ячейки: категории (с избранным, «Мои», порядком и скрытыми — как в редакторе) и миниатюры тем же движком
  PX.collage.filterCats = () => filterCats();
  PX.collage.filterIds = (cat) => filterIds(cat);
  let cellSq = null;
  PX.collage.filterThumb = (sq, id) => {
    if (!TR) TR = new PX.GL.Engine(U.canvas(136, 136));
    if (cellSq !== sq || E.thumbsFor !== null) { TR.setImage(sq); cellSq = sq; E.thumbsFor = null; } // редактор потом снова загрузит своё фото
    TR.setLUT(PXFilters.lut(id), id); TR.render(PX.GL.colorParams({ adj: {}, filter: { id, k: 1 } }));
    const c = U.canvas(136, 136); c.getContext('2d').drawImage(TR.c, 0, 0); return c;
  };
  PX.collage.filterGl = { isLost: () => !!TR && TR.isLost() };
  PX.collage.busy = busy;
  PX.toast = toast;
  async function openCollage(fs) {
    await task('Готовлю коллаж…', () => PX.collage.open(fs, async (c) => {
      // в редактор — без потерь (PNG): этот файл станет исходником проекта, JPEG дал бы лишнее поколение сжатия
      const ok = await task('Открываю коллаж…', async () => {
        const blob = await new Promise((r) => c.toBlob(r, 'image/png')); c.width = 0;
        if (!blob) throw new Error('не удалось сохранить коллаж');
        await openBlob(blob, null, 'Коллаж'); return true;
      });
      return !!ok;
    }));
  }
  $('#card-collage').onclick = () => {
    const inp = $('#f-many');
    inp.onchange = async () => { const fs = Array.from(inp.files || []); inp.value = ''; if (fs.length) await openCollage(fs); };
    inp.click();
  };
  PX.collage.onClose = () => {};

  /* ================= Пакетная обработка ================= */
  // Все фото держатся как файлы; открыто одно. Режим «Все фото»: правки (фильтр, настройка, эффекты, рамка, тексты)
  // переносятся на все фото без своих правок. «Только это»: правки только этого фото (у него появляется своя метка).
  const BATCH_MAX = 50;
  // Общие правки снимаются, точки выборочной коррекции этого фото остаются (как при «Вставить правки»)
  const strip = (d) => { const n = D.clone(d), pts = n.color && n.color.points; n.color = { adj: {}, filter: { id: 'none', k: 1 } }; if (pts && pts.length) n.color.points = pts; n.ops = n.ops.filter((o) => o.type !== 'effect' || o.tool); n.layers = n.layers.filter((l) => l.kind !== 'text' && l.kind !== 'sticker'); n.frame = { type: 'none', pct: 0.04, color: '#ffffff' }; return n; };
  // Документ фото пакета: общие правки, автокоррекции — по этому фото (src — его исходник)
  const batchDoc = (it, src, an, rec) => (it.own ? it.doc : applyRecipe(strip(it.doc || D.newDoc()), rec || E.batch.common, { src, an: an || it.an || { faces: [], poses: [], personMask: null } }));
  function batchSync() {
    const B = E.batch; if (!B || !E.src) return;
    const it = B.items[B.cur]; it.doc = E.doc;
    if (B.mode === 'one') { if (JSON.stringify(recipeFromDoc(E.doc)) !== JSON.stringify(B.common)) it.own = true; }
    else if (!it.own) { // log — общие правки по порядку: на другом фото каждая станет своим шагом ↶; отменили здесь — уходит и оттуда
      const r = recipeFromDoc(E.doc), s = JSON.stringify(r); let j = B.log.length - 1; while (j >= 0 && JSON.stringify(B.log[j]) !== s) j--;
      if (j >= 0) B.log.length = j + 1; else { B.log.push(r); if (B.log.length > 60) B.log.shift(); }
      it.at = B.common = B.log[B.log.length - 1];
    }
    renderBatch();
  }
  function renderBatch() {
    const B = E.batch, el = $('#batch'); el.hidden = !B; if (!B) { el.innerHTML = ''; return; }
    el.innerHTML = `<div class="bth">${B.items.map((it, i) => `<button class="bt ${i === B.cur ? 'on' : ''}" data-bi="${i}" aria-label="Фото ${i + 1}"><canvas data-bthumb="${i}"></canvas>${it.own ? '<i></i>' : ''}</button>`).join('')}</div>
      <div class="seg" data-bmode><button class="${B.mode === 'all' ? 'on' : ''}" data-v="all">Все фото</button><button class="${B.mode === 'one' ? 'on' : ''}" data-v="one">Только это</button></div>`;
    B.items.forEach((it, i) => { const cv = el.querySelector(`[data-bthumb="${i}"]`), im = it.view || it.thumb; if (cv && im) { cv.width = im.width; cv.height = im.height; cv.getContext('2d').drawImage(im, 0, 0); } });
    batchThumbs();
  }
  // Миниатюры ленты — с правками каждого фото (цвет, эффекты, рамка, тексты, обрезка). Считаются отдельным маленьким
  // конвейером (основное превью не трогается), с задержкой после правки и только у тех фото, чей вид изменился.
  let bthT = 0, bpipe = null;
  function batchThumbs() {
    clearTimeout(bthT);
    bthT = setTimeout(() => {
      const B = E.batch; if (!B) return;
      const blank = JSON.stringify([G.defGeo(), recipeFromDoc(D.newDoc())]);
      const mini = (it) => it.ms || (it.ms = Object.assign(Object.create(PXSource.prototype), { id: 'bt:' + it.sid, w: it.w, h: it.h, proxy: it.thumb, ps: it.thumb.width / it.w, exif: {}, m: [1, 0, 0, 1, 0, 0] }));
      const todo = B.items.map((it, i) => { if (!it.thumb) return null; const d = batchDoc(it, mini(it)), rec = recipeFromDoc(d), key = JSON.stringify([d.geo, rec]); return { it, i, d, rec, key }; }).filter((x) => x && x.it.vkey !== x.key);
      const step = () => {
        if (E.batch !== B || U.wait(step, bpipe && bpipe.gl)) return;
        const x = todo.shift(); if (!x) return;
        thumbT = performance.now();
        const { it, i, rec, key } = x; it.vkey = key;
        if (key === blank) it.view = null;
        else {
          try {
            if (!bpipe) { bpipe = new R.Pipeline(); bpipe.gl = new PX.GL.Engine(U.canvas(96, 96)); }
            const ms = mini(it), d = applyRecipe(Object.assign(D.newDoc(), { geo: D.clone(x.d.geo) }), rec, { src: ms, an: { faces: [], poses: [], personMask: null } });
            const P = bpipe.preview(d, ms, { faces: [] }, {}), c = U.canvas(bpipe.out.width, bpipe.out.height), cx = c.getContext('2d');
            cx.drawImage(bpipe.out, 0, 0); R.drawLayers(cx, d, ms, P.base, P.S.info.flip, null);
            it.view = c;
          } catch (e) { console.warn(e); it.view = null; }
        }
        const cv = $(`#batch [data-bthumb="${i}"]`), im = it.view || it.thumb;
        if (cv) { cv.width = im.width; cv.height = im.height; cv.getContext('2d').drawImage(im, 0, 0); }
        setTimeout(step, 0);
      };
      step();
    }, 250);
  }
  async function batchOpenItem(i) {
    const B = E.batch; if (i === B.cur && E.src) return;
    applyPending(); if (cutReady()) await cutToLayer(); // недоделанное на прежнем фото остаётся на нём
    const it = B.items[i], tab = E.tab; let src, blob; // не прочиталось — остаёмся на прежнем фото, поэтому сначала читаем
    try { blob = await PXSource.own(it.blob); src = await PXSource.load(blob, { maxTex: pipe.gl.maxTex }); } catch (e) { throw new Error(`Фото ${i + 1} не открылось: ${e.message}`); }
    if (E.src) { const cur = B.items[B.cur]; cur.doc = E.doc; cur.an = E.an; cur.hist = E.hist; }
    B.cur = i;
    const hist = it.hist || new D.History(batchDoc(it, src, null, B.log[0])), from = it.hist ? B.log.indexOf(it.at) : 0;
    if (!it.own) { for (const r of from < 0 ? [B.common] : B.log.slice(from + 1)) hist.push(batchDoc(it, src, null, r)); it.at = B.common; }
    pipe.cache.clear();
    await startEditor(src, blob, { id: 'batch-' + i, name: it.name, created: Date.now(), isNew: true, batch: true }, hist, it.an || { faces: undefined, poses: undefined, personMask: null, maskBlob: null }, tab);
    renderBatch();
  }
  async function openBatch(files) {
    files = Array.from(files).filter((f) => /^image\//.test(f.type) || /\.(jpe?g|png|heic|heif|webp)$/i.test(f.name || ''));
    if (!files.length) return;
    if (files.length > BATCH_MAX) toast(`Можно до ${BATCH_MAX} фото — взяты первые ${BATCH_MAX}`);
    files = files.slice(0, BATCH_MAX);
    const items = [], bad = [];
    for (const [k, f] of files.entries()) {
      let thumb = null, w = 1, h = 1; try { const s = await PXSource.load(f, { maxTex: 1024 }); thumb = U.fit(s.proxy, 96); w = s.w; h = s.h; if (thumb !== s.proxy) s.proxy.width = 0; } catch (e) { console.warn(e); bad.push(k); continue; }
      items.push({ blob: f, name: f.name || 'фото', thumb, w, h, sid: D.uid('B'), view: null, vkey: null, doc: null, own: false, an: null, hist: null });
    }
    if (!items.length) return toast('Не удалось открыть фото');
    E.batch = { items, cur: -1, mode: 'all', common: recipeFromDoc(D.newDoc()) }; E.batch.log = [E.batch.common];
    E.src = null; E.tab = null; await batchOpenItem(0); // открываем на сетке инструментов
    toast(`Пакетная обработка: ${items.length} фото. ${bad.length ? `Из выбранных не открылись: ${nums(bad)} (${bad.map((k) => files[k].name).join(', ')}) — без них.` : 'Правки в режиме «Все фото» применяются ко всем.'}`, bad.length ? 8000 : 4500);
  }
  $('#batch').onclick = async (e) => {
    const b = e.target.closest('[data-bi]'); if (b) return task('Открываю фото…', () => batchOpenItem(+b.dataset.bi));
    const m = e.target.closest('[data-bmode] button'); if (!m) return;
    const B = E.batch; B.mode = m.dataset.v;
    if (B.mode === 'all') { const it = B.items[B.cur]; if (it.own && confirm('У этого фото свои правки. Сделать как у всех?')) { it.own = false; setDoc(applyRecipe(strip(E.doc), B.common, { src: E.src, an: E.an })); } }
    renderBatch();
  };
  $('#card-batch').onclick = () => {
    const inp = $('#f-many');
    inp.onchange = async () => { const fs = Array.from(inp.files || []); inp.value = ''; if (fs.length) await task('Открываю фото…', () => openBatch(fs)); };
    inp.click();
  };
  // Сохранение всех: по одному фото в полном разрешении; готовые файлы отдаются частями (≤ 8 фото или ≤ 150 МБ),
  // чтобы на телефоне не держать в памяти все сразу. onChunk(files, idx) — отдать часть (idx — номера фото);
  // onProgress(p, i, k) — ход (исключение из него прерывает сохранение); only — какие фото (по умолчанию все); stop — отмена (saveJob().off).
  // Сбой на одном фото не мешает остальным: оно попадает в B.failed с причиной.
  // Фото, которому нужна маска человека («Портрет (боке)» и т. п.), сначала получает её — как в редакторе.
  async function batchExportAll(onChunk, onProgress, only, stop) {
    const B = E.batch; if (E.draft) commit(); batchSync();
    const list = only || B.items.map((_, i) => i), n = list.length;
    B.noPerson = []; B.failed = [];
    const till = (p) => (stop ? Promise.race([p, stop]) : p);
    let chunk = [], idx = [], bytes = 0;
    const flush = async (k) => { const f = chunk, x = idx; chunk = []; idx = []; bytes = 0; await onChunk(f, x, k, n); };
    for (let k = 0; k < n; k++) {
      const i = list[k], it = B.items[i], cur = i === B.cur;
      if (onProgress) onProgress(k / n, i, k);
      let mask = null, src = null;
      try {
        src = cur ? E.src : await till(PXSource.load(it.blob, { maxTex: pipe.gl.maxTex }));
        if (src.w * src.h > BIG) freePreview();
        let an = cur ? E.an : it.an || { faces: [], poses: [], personMask: null };
        const doc = cur ? E.doc : batchDoc(it, src, an);
        if (needsPerson(doc) && !an.personMask) {
          // модель может не скачаться никогда — ждём её не дольше 30 с на фото
          if (cur) await till(soon(ensureMask(), 30000));
          else { try { mask = await till(soon(PX.ai.personMask(src.proxy), 30000)); an = Object.assign({}, an, { personMask: mask || null }); } catch (e) { if (e.name === 'AbortError') throw e; console.error(e); } }
          const m = cur ? E.an.personMask : mask; if (!m || !personFound(m)) B.noPerson.push(i);
          if (!m) an = Object.assign({}, an); // придёт посреди файла — половина кадра вышла бы с ней
        }
        const fmt = exportFormat(doc, src);
        const r = await pipe.export(doc, src, an, { format: fmt, quality: E.prefs.jpegQ, hd: E.prefs.quality === 'hd', stop }, (p) => onProgress && onProgress((k + p) / n, i, k)), buf = await r.blob.arrayBuffer();
        if (!buf.byteLength) throw new Error('файл получился пустым');
        // одинаковые имена (галерея называет снимки «image.jpg») — с номером фото, чтобы файлы не заменили друг друга
        const bare = (x) => (x.name || 'фото').replace(/\.[^.]+$/, ''), base = bare(it) + (B.items.some((x, j) => j < i && bare(x) === bare(it)) ? '-' + (i + 1) : '');
        chunk.push(new File([buf], `${base}-pixa.${fmt === 'png' ? 'png' : 'jpg'}`, { type: r.blob.type })); idx.push(i); bytes += buf.byteLength;
      } catch (e) { if (e.name === 'AbortError') throw e; console.error(e); B.failed.push({ i, why: saveWhy(e) }); }
      finally { if (!cur && src && src.proxy) src.proxy.width = 0; if (mask) mask.width = 0; }
      if (chunk.length >= 8 || bytes > 150 * 1048576) await flush(k + 1);
    }
    if (chunk.length) await flush(n);
    if (E.src) renderNow(false);
  }
  // Номера фото для людей: [0,1,2,4] → «1–3, 5»
  const nums = (a) => { const s = [...a].sort((x, y) => x - y), r = []; for (let j = 0; j < s.length; j++) { let e = j; while (e + 1 < s.length && s[e + 1] === s[e] + 1) e++; r.push(e > j ? `${s[j] + 1}–${s[e] + 1}` : `${s[j] + 1}`); j = e; } return r.join(', '); };
  function batchSaveSheet() {
    const B = E.batch, n = B.items.length;
    openSheet(`<h3>Сохранение</h3><button class="pri wide" data-bs="all">Сохранить все (${n})</button><button class="ghost wide" data-bs="one">Только это фото</button><button class="ghost wide" data-bs="close">Отмена</button>`);
    $('#sheet').onclick = (e) => {
      const b = e.target.closest('[data-bs]'); if (!b) return; const a = b.dataset.bs;
      if (a === 'close') return closeSheet();
      if (a === 'one') { closeSheet(); return savePhoto(); }
      batchSaveRun(B.items.map((_, i) => i));
    };
  }
  // «Сохранить все»: части отдаются в «Поделиться» по кнопке (iPhone открывает окно только по касанию; несколько файлов
  // за раз — сознательное отступление от «одного файла» ради 50 фото). Закрытое окно «Поделиться» — не «Готово»:
  // часть можно повторить или пропустить; если сразу несколько файлов не отдаются — по одному. В конце — сколько
  // сохранено, какие фото не удались и почему. Пока идёт работа, лист не закрывается касанием мимо — только «Остановить».
  // На компьютере окна «Поделиться» нет: готовые файлы сразу скачиваются.
  async function batchSaveRun(list) {
    const B = E.batch, n = list.length, total = B.items.length, saved = new Set(), dev = device(), sleep = keepAwake(); let dl = 0;
    const job = saveJob(); E.saving = job; E.sheetLock = 'Идёт сохранение. Чтобы прервать, нажмите «Остановить».';
    openSheet(`<h3>Сохраняю ${n} фото</h3><p class="note" id="bs-info">Фото 1 из ${n}…</p><div class="progress"><i id="bs-bar"></i></div><div id="bs-act">${dev === 'desk' ? '<p class="note">Файлы скачиваются в папку «Загрузки». Если браузер спросит, можно ли скачать несколько файлов, — разрешите.</p>' : ''}</div><div id="bs-stop"><button class="ghost wide" data-bb="stop">Остановить</button></div>`, job.stop);
    const box = $('#bs-act'), mine = () => box.isConnected;
    $('#bs-stop').onclick = (e) => { if (e.target.closest('[data-bb="stop"]')) job.stop(); };
    const t0 = performance.now();
    // Ждём касания. Кнопка «share» вызывает navigator.share прямо в обработчике касания — иначе iPhone не откроет окно.
    // Ответ может прийти и поздно, после второго касания: файлы всё равно сохранены
    const step = (html, part) => Promise.race([new Promise((res) => {
      box.innerHTML = html;
      box.onclick = (e) => {
        const b = e.target.closest('[data-bb]'); if (!b) return; const a = b.dataset.bb;
        if (a !== 'share') return res({ a });
        shareFiles(part.map((x) => x[0]), b).then((r) => { if (r.a === 'ok') part.forEach((x) => saved.add(x[1])); res(r); });
      };
    }), job.off]).finally(() => { box.onclick = null; });
    const save = (x) => { download(x[0]); saved.add(x[1]); dl++; };
    const give = async (files, idx) => {
      let rest = files.map((f, j) => [f, idx[j]]), one = false, msg = '', pic = '';
      // браузер теряет скачивания, начатые разом, — по одному с паузой
      if (dev === 'desk') { for (const x of rest) { if (job.cancel) throw abortErr(); save(x); await new Promise((r) => setTimeout(r, 300)); } return; }
      while ((rest = rest.filter((x) => !saved.has(x[1]))).length) {
        if (job.cancel || !mine()) throw abortErr();
        const part = one ? rest.slice(0, 1) : rest, what = part.length > 1 ? `${part.length} шт. (${nums(part.map((x) => x[1]))} из ${total})` : `фото ${part[0][1] + 1} из ${total}`;
        const url = pic && URL.createObjectURL(pic); // сам файл: второй путь, если «Поделиться» не работает
        const r = await step(`${msg ? `<p class="note">${msg}</p>` : ''}${url ? `<img src="${url}" alt=""><button class="ghost wide" data-bb="own">Уже сохранено с картинки</button>` : ''}<button class="pri wide" data-bb="share">${msg ? 'Повторить' : dev === 'ios' ? 'Сохранить в «Фото»' : 'Сохранить или отправить'}: ${what}</button>${msg ? '<button class="ghost wide" data-bb="skip">Пропустить</button>' : ''}${dev === 'ios' ? '<p class="note">В окне «Поделиться» выберите «Сохранить изображения».</p>' : ''}`, part).finally(() => { if (url) URL.revokeObjectURL(url); });
        msg = pic = '';
        if (r.a === 'own') { saved.add(part[0][1]); continue; }
        if (r.a === 'skip') { rest = rest.slice(part.length); continue; }
        if (r.a === 'ok') continue;
        if (r.a === 'busy') { msg = SHARE_BUSY + ' Повторите или пропустите эти фото.'; continue; }
        if (r.a === 'dismiss') { msg = 'Не сохранено — окно «Поделиться» закрыто. Повторите или пропустите эти фото.'; continue; }
        if (r.er) console.warn(r.er);
        // окно «Поделиться» не берёт сразу несколько файлов (или сбой) — по одному
        if (part.length > 1) { one = true; msg = `Не получилось отдать ${part.length} фото сразу — сохраните по одному.`; continue; }
        if (dev === 'android') { save(part[0]); continue; }
        msg = `Окно «Поделиться» ${r.er ? `не открылось (${r.er.message})` : 'здесь недоступно'}. Повторите или удерживайте палец на картинке и выберите «Сохранить в Фото».`; pic = part[0][0];
      }
    };
    let err = null;
    try { await batchExportAll(give, (p, i, k) => { if (job.cancel || !mine()) throw abortErr(); $('#bs-bar').style.width = Math.round(p * 100) + '%'; $('#bs-info').textContent = `Фото ${k + 1} из ${n}…`; }, list, job.off); }
    catch (e) { err = e; if (e.name !== 'AbortError') console.error(e); } finally { sleep(); }
    E.saving = null; E.sheetLock = null;
    const left = list.filter((i) => !saved.has(i)), np = B.noPerson.filter((i) => saved.has(i)), where = dl ? ` Скачано в «Загрузки»: ${dl}.` : '';
    const sum = `Сохранено ${saved.size} из ${n}.${where}`;
    if (!mine()) { if (left.length) toast(`${sum} Остальные — «Сохранить» → «Сохранить все» ещё раз.`, 6000); return; }
    $('#bs-stop').innerHTML = '';
    if (!left.length) $('#bs-bar').style.width = '100%';
    $('#bs-info').textContent = !left.length ? `Готово: ${n} фото за ${((performance.now() - t0) / 1000).toFixed(0)} с.${where}`
      : (err && err.name !== 'AbortError' ? 'Ошибка: ' + saveWhy(err) + '. ' : err ? 'Остановлено. ' : '') + sum;
    box.innerHTML = (np.length ? `<p class="note">На фото ${nums(np)} человек не найден — эффект по человеку применён ко всему кадру.</p>` : '')
      + (left.length ? `<p class="note">Не сохранены: фото ${nums(left)}.${B.failed.map((f) => `<br>Фото ${f.i + 1} — ${esc(f.why)}.`).join('')}</p><button class="pri wide" data-bb="again">Сохранить оставшиеся (${left.length})</button>` : dl ? '<button class="ghost wide" data-bb="all">Скачать ещё раз</button>' : '') + '<button class="ghost wide" data-bb="close">Закрыть</button>';
    box.onclick = (e) => { const b = e.target.closest('[data-bb]'); if (!b) return; if (b.dataset.bb === 'again') batchSaveRun(left); else if (b.dataset.bb === 'all') batchSaveRun(list); else closeSheet(); };
  }
  PXText.init();
  PXText.onLoad = () => { if (E.src) render(); if (E.tab === 'text') drawTextThumbs(); if (E.tab === 'draw') drawBrushPrev(); };

  (async () => {
    try { const p = await PXDB.getPref('export'); if (p) Object.assign(E.prefs, p); } catch (e) {}
    try { const fp = await PXDB.getPref('filters'); if (fp) Object.assign(E.fprefs, fp); } catch (e) {}
    try { E.rprefs = (await PXDB.getPref('ribbons')) || {}; } catch (e) {}
    try { E.clip = D.upgrade(await PXDB.getPref('clip')) || null; } catch (e) {}
    try { for (const l of await PXDB.listLuts()) PXFilters.user.set(l.id, l); } catch (e) {}
    try { E.myT = await PXDB.listTemplates(); for (const t of E.myT) D.upgrade(t.rec); } catch (e) {}
    try { E.recent = (await PXDB.getPref('recent')) || []; } catch (e) {}
    refreshProjects();
  })();
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost') && !/[?&]nosw\b/.test(location.search)) navigator.serviceWorker.register('sw.js').catch(() => {});
  /* ================= офлайн: всё ли скачано (шрифты, нейросети) ================= */
  // Спрашивает Service Worker; fill — докачать недостающее. Ответ {total, missing, busy, failed} или null (SW нет/не ответил).
  async function offlineAsk(fill) {
    try {
      const reg = 'serviceWorker' in navigator && (await navigator.serviceWorker.getRegistration()), sw = reg && (reg.active || reg.waiting || reg.installing);
      if (!sw) return null;
      return await new Promise((res) => { const ch = new MessageChannel(), t = setTimeout(() => res(null), 5000); ch.port1.onmessage = (e) => { clearTimeout(t); res(e.data); }; sw.postMessage({ type: 'pixa-offline', fill: !!fill }, [ch.port2]); });
    } catch (e) { return null; }
  }
  const nFiles = (n) => n + ' ' + (n % 10 === 1 && n % 100 !== 11 ? 'файл' : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? 'файла' : 'файлов');
  function offlineText(s) {
    if (!s) return !('serviceWorker' in navigator) || !window.isSecureContext ? 'Офлайн: недоступен — нужен HTTPS' : /[?&]nosw\b/.test(location.search) ? 'Офлайн: выключен (адрес с ?nosw)' : 'Офлайн: устанавливается…';
    if (!s.missing) return 'Офлайн: всё скачано — Pixa работает без интернета';
    return s.busy ? `Офлайн: докачиваю ещё ${nFiles(s.missing)}…` : `Офлайн: осталось скачать ${nFiles(s.missing)} — докачаю, когда будет интернет`;
  }
  // при каждом запуске и возвращении в приложение — докачать то, что не скачалось раньше
  let offT = 0;
  const offlineKick = () => { if (Date.now() - offT > 60000) { offT = Date.now(); offlineAsk(true); } };
  setTimeout(offlineKick, 4000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) offlineKick(); });
  // строка в «Дополнительно»: обновляется, пока лист открыт и идёт докачка
  $('#b-more').addEventListener('click', () => {
    const done = $('#sheet [data-close]'); if (!done || $('#off-st')) return;
    done.insertAdjacentHTML('beforebegin', '<p class="note" id="off-st">Офлайн: проверяю…</p>');
    let fill = true;
    const upd = async () => { const s = await offlineAsk(fill), el = $('#off-st'); fill = false; if (!el) return; el.textContent = offlineText(s); if (s && s.missing && s.busy) setTimeout(upd, 1500); };
    upd();
  });
  PX.offline = { ask: offlineAsk, text: offlineText };

  window.PXApp = { objHandles, openBatch, batchOpenItem, batchExportAll, batchSync, openProjects, duplicateProject, refreshProjects, renderGallery, galleryThumb, openWithTemplate, openCollage, showScreen, newText, toText, palette, pickAt, renderPanel, saveFlow, cutState, cutQuick, cutAuto, addShape, toolOk, toolNo, applyDraft: () => { commit(); renderPanel(); }, cancelDraftUI: () => { cancelDraft(); renderPanel(); }, applyRecipe, recipeFromDoc, importCube, saveTemplate, copyEdits, pasteEdits, applyTemplate, toggleFav, E, pipe, openBlob, openProject, exportNow, setTab, commit, setDoc, renderNow, undo, redo, saveProject, closeEditor, cur };
  if (/[?&]test\b/.test(location.search)) { const s = document.createElement('script'); s.src = 'tests.js?' + Date.now(); document.body.appendChild(s); }
})();
