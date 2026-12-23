// Библиотека фильтров Pixa: рецепты → 3D LUT 33³ (вычисления во float), импорт .cube.
// Все рецепты собственные: кривые, сплит-тонинг, HSL-сдвиги, матрицы, точка чёрного, «плечо» светов.
//
// Мини-язык рецептов (токены через пробел):
//   e  экспозиция (ступени)     c  контраст (S-кривая)      s  насыщенность     v  живость
//   t  температура              n  оттенок (пурпур/зелень)  l  подъём чёрного   g  уровень белого
//   m  гамма (>1 светлее)       h  «плечо» светов           x  кросс-процесс    tl бирюза-оранж
//   fs обесцветить тени         sp:hТ,sТ/hС,sС  сплит-тонинг (оттенок 0..1, сила) для теней/светов
//   bw:кR,кG,кB  ч/б со своими весами каналов      tone:h,s  тонирование (сепия, селен…)
//   hsl:цвет=dH,dS,dL;…  (red orange yellow green aqua blue purple magenta)
//   mx:9 чисел  матрица смешения каналов
//   gr зерно, vg виньетка, fd выцветание — «добавки», идут в шейдер и масштабируются силой фильтра
(function (root) {
  'use strict';
  const N = 33;
  const HSL_C = { red: 0, orange: 0.083, yellow: 0.167, green: 0.333, aqua: 0.5, blue: 0.639, purple: 0.75, magenta: 0.861 };

  function parse(str) {
    const r = {};
    for (const tok of (str || '').trim().split(/\s+/)) {
      if (!tok) continue;
      let m;
      if ((m = tok.match(/^sp:([\d.]+),([-\d.]+)\/([\d.]+),([-\d.]+)$/))) r.sp = [+m[1], +m[2], +m[3], +m[4]];
      else if ((m = tok.match(/^bw:([-\d.]+),([-\d.]+),([-\d.]+)$/))) r.bw = [+m[1], +m[2], +m[3]];
      else if ((m = tok.match(/^tone:([\d.]+),([\d.]+)$/))) r.tone = [+m[1], +m[2]];
      else if ((m = tok.match(/^mx:(.+)$/))) r.mx = m[1].split(',').map(Number);
      else if ((m = tok.match(/^hsl:(.+)$/))) { r.hsl = {}; for (const part of m[1].split(';')) { const [k, v] = part.split('='); r.hsl[k] = v.split(',').map(Number); } }
      else if ((m = tok.match(/^(tl|fs|gr|vg|fd|[ecsvtnlgmhx])(-?[\d.]+)$/))) r[m[1]] = +m[2];
      else throw new Error('Не понял токен рецепта: ' + tok);
    }
    return r;
  }

  const lum = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  function rgb2hsv(r, g, b) { const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn; let h = 0; if (d > 1e-9) { if (mx === r) h = ((g - b) / d) % 6; else if (mx === g) h = (b - r) / d + 2; else h = (r - g) / d + 4; h /= 6; if (h < 0) h += 1; } return [h, mx > 0 ? d / mx : 0, mx]; }
  function hsv2rgb(h, s, v) { const f = (n) => { const k = (n + h * 6) % 6; return v - v * s * Math.max(0, Math.min(k, 4 - k, 1)); }; return [f(5), f(3), f(1)]; }
  const S = (x, k) => x + k * (x - 0.5) * 4 * x * (1 - x); // S-кривая, 0 и 1 на месте

  // Применение рецепта к цвету (0..1), float
  function apply(R, c) {
    let [r, g, b] = c;
    if (R.mx) { const m = R.mx; [r, g, b] = [m[0] * r + m[1] * g + m[2] * b, m[3] * r + m[4] * g + m[5] * b, m[6] * r + m[7] * g + m[8] * b]; }
    if (R.e) { const k = Math.pow(2, R.e); r *= k; g *= k; b *= k; }
    if (R.t) { r += R.t * 0.1; b -= R.t * 0.1; }
    if (R.n) { g -= R.n * 0.08; r += R.n * 0.04; b += R.n * 0.04; }
    r = Math.min(1.2, Math.max(0, r)); g = Math.min(1.2, Math.max(0, g)); b = Math.min(1.2, Math.max(0, b));
    if (R.c) { r = S(Math.min(1, r), R.c); g = S(Math.min(1, g), R.c); b = S(Math.min(1, b), R.c); }
    if (R.h) { const sh = (x) => x - R.h * 0.3 * sstep(0.55, 1.2, x) * (x - 0.55); r = sh(r); g = sh(g); b = sh(b); }
    if (R.x) { const k = R.x; r = S(Math.min(1, r), 0.35 * k); g = S(Math.min(1, g), 0.15 * k); b = 0.12 * k + b * (1 - 0.3 * k); }
    if (R.hsl) {
      let [h, s, v] = rgb2hsv(Math.min(1, r), Math.min(1, g), Math.min(1, b)), dh = 0, ds = 0, dl = 0;
      for (const k in R.hsl) { let d = Math.abs(h - HSL_C[k]); d = Math.min(d, 1 - d); const w = sstep(0, 1, 1 - d / 0.09); dh += R.hsl[k][0] * w; ds += R.hsl[k][1] * w; dl += R.hsl[k][2] * w; }
      const sw = sstep(0.05, 0.25, s); h = (h + dh * 0.08 * sw + 1) % 1; s = Math.min(1, Math.max(0, s * (1 + ds * sw))); v = Math.min(1, Math.max(0, v * (1 + dl * 0.5 * sw)));
      [r, g, b] = hsv2rgb(h, s, v);
    }
    let L = lum(r, g, b);
    if (R.s) { r = L + (r - L) * (1 + R.s); g = L + (g - L) * (1 + R.s); b = L + (b - L) * (1 + R.s); }
    if (R.v) { const mx = Math.max(r, g, b), mn = Math.min(r, g, b), k = 1 + R.v * (1 - (mx - mn)); L = lum(r, g, b); r = L + (r - L) * k; g = L + (g - L) * k; b = L + (b - L) * k; }
    if (R.fs) { L = lum(r, g, b); const w = R.fs * (1 - sstep(0.1, 0.5, L)); r += (L - r) * w; g += (L - g) * w; b += (L - b) * w; }
    if (R.sp) {
      L = lum(r, g, b); const ws = 1 - sstep(0.05, 0.65, L), wh = sstep(0.35, 0.95, L);
      const a = hsv2rgb(R.sp[0], 1, 1), z = hsv2rgb(R.sp[2], 1, 1);
      r += (a[0] - 0.5) * R.sp[1] * 0.3 * ws + (z[0] - 0.5) * R.sp[3] * 0.3 * wh;
      g += (a[1] - 0.5) * R.sp[1] * 0.3 * ws + (z[1] - 0.5) * R.sp[3] * 0.3 * wh;
      b += (a[2] - 0.5) * R.sp[1] * 0.3 * ws + (z[2] - 0.5) * R.sp[3] * 0.3 * wh;
    }
    if (R.tl) { L = lum(r, g, b); const ws = 1 - L, wh = L; r += R.tl * (-0.05 * ws + 0.07 * wh); g += R.tl * (0.03 * ws + 0.02 * wh); b += R.tl * (0.07 * ws - 0.06 * wh); }
    if (R.bw) {
      const w = R.bw, sum = w[0] + w[1] + w[2] || 1; let y = Math.min(1, Math.max(0, (r * w[0] + g * w[1] + b * w[2]) / sum));
      r = g = b = y;
    }
    if (R.tone) { L = lum(r, g, b); const col = hsv2rgb(R.tone[0], 1, 1), w = R.tone[1] * 0.35 * (4 * L * (1 - L) + 0.2); r += (col[0] - 0.5) * w; g += (col[1] - 0.5) * w; b += (col[2] - 0.5) * w; }
    if (R.m) { const p = 1 / R.m; r = Math.pow(Math.max(0, r), p); g = Math.pow(Math.max(0, g), p); b = Math.pow(Math.max(0, b), p); }
    if (R.g) { r *= R.g; g *= R.g; b *= R.g; }
    if (R.l) { r = R.l + r * (1 - R.l); g = R.l + g * (1 - R.l); b = R.l + b * (1 - R.l); }
    return [Math.min(1, Math.max(0, r)), Math.min(1, Math.max(0, g)), Math.min(1, Math.max(0, b))];
  }

  // LUT 33³ как атлас (N*N) × N, RGBA8: x = z*N + r, y = g (z — синий срез)
  function bake(R) {
    const out = new Uint8Array(N * N * N * 4);
    for (let bz = 0; bz < N; bz++) for (let gy = 0; gy < N; gy++) for (let rx = 0; rx < N; rx++) {
      const c = apply(R, [rx / (N - 1), gy / (N - 1), bz / (N - 1)]), i = (gy * N * N + bz * N + rx) * 4;
      out[i] = Math.round(c[0] * 255); out[i + 1] = Math.round(c[1] * 255); out[i + 2] = Math.round(c[2] * 255); out[i + 3] = 255;
    }
    return out;
  }
  // Трилинейная выборка из float-таблицы size³ (для пересэмплинга .cube и тестов)
  function sample3(table, size, r, g, b) {
    const f = (x) => Math.min(size - 1, Math.max(0, x * (size - 1)));
    const x = f(r), y = f(g), z = f(b), x0 = Math.floor(x), y0 = Math.floor(y), z0 = Math.floor(z), x1 = Math.min(size - 1, x0 + 1), y1 = Math.min(size - 1, y0 + 1), z1 = Math.min(size - 1, z0 + 1);
    const fx = x - x0, fy = y - y0, fz = z - z0, at = (i, j, k, c) => table[((k * size + j) * size + i) * 3 + c], out = [0, 0, 0];
    for (let c = 0; c < 3; c++) {
      const c00 = at(x0, y0, z0, c) * (1 - fx) + at(x1, y0, z0, c) * fx, c10 = at(x0, y1, z0, c) * (1 - fx) + at(x1, y1, z0, c) * fx;
      const c01 = at(x0, y0, z1, c) * (1 - fx) + at(x1, y0, z1, c) * fx, c11 = at(x0, y1, z1, c) * (1 - fx) + at(x1, y1, z1, c) * fx;
      out[c] = (c00 * (1 - fy) + c10 * fy) * (1 - fz) + (c01 * (1 - fy) + c11 * fy) * fz;
    }
    return out;
  }
  // Разбор .cube (Adobe/Resolve): LUT_3D_SIZE 2..65, DOMAIN_MIN/MAX, порядок R быстрее всех
  function parseCube(text) {
    let size = 0, dmin = [0, 0, 0], dmax = [1, 1, 1], title = '';
    const vals = [];
    for (const raw of text.split(/\r?\n/)) {
      const line = raw.trim(); if (!line || line[0] === '#') continue;
      const p = line.split(/\s+/), k = p[0].toUpperCase();
      if (k === 'TITLE') title = line.replace(/^TITLE\s+/i, '').replace(/^"|"$/g, '');
      else if (k === 'LUT_3D_SIZE') size = +p[1];
      else if (k === 'LUT_1D_SIZE') throw new Error('1D LUT не поддерживается — нужен 3D (LUT_3D_SIZE)');
      else if (k === 'DOMAIN_MIN') dmin = p.slice(1, 4).map(Number);
      else if (k === 'DOMAIN_MAX') dmax = p.slice(1, 4).map(Number);
      else if (/^[-+\d.]/.test(k)) { if (p.length < 3) throw new Error('Строка данных .cube: ' + line); vals.push(+p[0], +p[1], +p[2]); }
    }
    if (!(size >= 2 && size <= 65)) throw new Error('LUT_3D_SIZE должен быть от 2 до 65');
    if (vals.length !== size * size * size * 3) throw new Error(`В файле ${vals.length / 3} точек, а нужно ${size ** 3}`);
    if (vals.some((v) => !isFinite(v))) throw new Error('Неверные числа в .cube');
    const table = new Float32Array(vals);
    // пересэмплинг в наш формат 33³ с учётом DOMAIN
    const out = new Uint8Array(N * N * N * 4);
    for (let bz = 0; bz < N; bz++) for (let gy = 0; gy < N; gy++) for (let rx = 0; rx < N; rx++) {
      const q = [rx / (N - 1), gy / (N - 1), bz / (N - 1)].map((v, i) => (v - dmin[i]) / (dmax[i] - dmin[i] || 1));
      const c = sample3(table, size, q[0], q[1], q[2]), i = (gy * N * N + bz * N + rx) * 4;
      out[i] = Math.round(Math.min(1, Math.max(0, c[0])) * 255); out[i + 1] = Math.round(Math.min(1, Math.max(0, c[1])) * 255); out[i + 2] = Math.round(Math.min(1, Math.max(0, c[2])) * 255); out[i + 3] = 255;
    }
    return { size, title, lut: out };
  }

  // ===== Библиотека: 14 категорий × 15 фильтров =====
  const CATS = [
    ['popular', 'Популярное', [
      ['vivid', 'Яркий', 'c.12 s.3 v.2'], ['warm', 'Тёплый', 't.35 s.1 c.05'], ['cool', 'Холодный', 't-.35 n-.05 c.08 s-.08'], ['golden', 'Золотой час', 't.5 e.1 s.2 h.3'],
      ['dream', 'Мечта', 'l.08 e.15 s.15 n.15 h.3'], ['neon', 'Неон', 'c.2 s.4 sp:.8,.3/.45,.3'], ['pop-day', 'Свет дня', 'e.12 c.08 v.25 t.05'], ['pop-honey', 'Мёд', 't.38 n-.15 e.1 h.35 s.15 m1.05'],
      ['pop-clear', 'Ясно', 'c.18 v.3 t-.08 h.2'], ['pop-juicy', 'Сочный', 's.5 c.2 t.08 hsl:red=0,.25,0;green=.3,.25,0'], ['pop-velvet', 'Бархат', 'c.05 s.05 m.9 t.15 n.12 l.04'],
      ['pop-noon', 'Полдень', 'e.2 c.2 t.12 s.1'], ['pop-light', 'Лёгкость', 'e.22 c-.12 l.05 s-.1 t-.02 h.2'], ['pop-shine', 'Сияние', 'm1.15 h.5 s.12 t.1'], ['pop-aqua', 'Акварель', 'l.1 s-.25 c-.2 sp:.55,.2/.1,.15'],
    ]],
    ['vintage', 'Винтаж', [
      ['vintage', 'Винтаж', 'l.1 t.25 s-.2 gr.3 vg.3 g.95'], ['vin-album', 'Старый альбом', 'l.14 t.3 s-.35 c-.08 g.92 gr.2'], ['vin-faded', 'Выгоревший', 'l.16 s-.4 e.05 c-.1 t.15'],
      ['vin-tobacco', 'Табак', 't.4 n.12 c.12 s-.25 l.06 vg.3'], ['vin-tea', 'Чайная роза', 'n.25 t.2 l.1 s-.2 sp:.95,.2/.08,.2'], ['vin-chest', 'Бабушкин сундук', 't.25 c.2 s-.3 g.9 vg.4 gr.25'],
      ['vin-dust', 'Пыль дорог', 't.32 s-.4 l.12 c.05 hsl:blue=0,-.6,0'], ['vin-copper', 'Медь', 'sp:.07,.4/.06,.35 c.15 s-.2'], ['vin-ochre', 'Охра', 'hsl:yellow=-.4,.2,0;green=-.8,-.3,0 t.3 l.06'],
      ['vin-yellowed', 'Пожелтевший', 'sp:.13,.35/.15,.3 s-.15 l.08 g.94'], ['vin-dresser', 'Комод', 'c.25 t.18 s-.5 l.04 vg.45'], ['vin-patina', 'Патина', 'sp:.45,.3/.12,.2 s-.3 l.08 c.08'],
      ['vin-phono', 'Граммофон', 'bw:.35,.5,.15 tone:.08,.6 l.08 gr.35'], ['vin-box', 'Шкатулка', 'x.4 t.2 s-.15 l.07'], ['vin-attic', 'Осенний чердак', 't.45 hsl:green=-1,-.4,0;orange=0,.3,0 c.1 l.05'],
    ]],
    ['film', 'Плёнка', [
      ['film-200', 'Зерно 200', 'c.08 s.05 t.08 gr.25 l.03'], ['film-400', 'Зерно 400', 'c.14 s-.05 l.05 gr.5'], ['film-slide', 'Слайд', 'c.35 s.3 h.2 t-.05'], ['film-neg', 'Тёплый негатив', 't.2 c-.05 l.06 h.4 s.05 sp:.5,.12/.08,.15'],
      ['film-soft', 'Мягкая плёнка', 'c-.12 l.08 s-.08 h.4 n.06'], ['film-cslide', 'Холодный слайд', 'c.3 t-.2 s.2 sp:.6,.2/.55,.1'], ['film-expired', 'Просрочка', 'x.6 l.1 n-.2 s-.1 gr.3'],
      ['film-lab', 'Фотолаборатория', 'c.22 s-.25 sp:.45,.3/.12,.3 l.07 n.05'], ['film-pns', 'Мыльница', 'c.22 s.15 t.12 vg.3 h.3'], ['film-flash', 'Вспышка', 'e.25 c.3 h.6 s-.05 vg.25'],
      ['film-double', 'Двойная проявка', 'c.4 s.1 l.06 m.92'], ['film-night', 'Ночной ISO', 'c.12 s-.3 t-.15 gr.6 l.05'], ['film-beach', 'Пляжная', 'e.15 t.12 hsl:aqua=0,.45,.1;blue=-.3,.3,0 c.12 sp:.5,.15/.1,.1'],
      ['film-98', 'Лето-1998', 'x.3 t.22 s.1 l.05 vg.2'], ['film-cross', 'Кросс', 'x1 s.15'],
    ]],
    ['winter', 'Зима', [
      ['win-frost', 'Иней', 't-.35 s-.2 e.1 l.04'], ['win-snow', 'Снегопад', 't-.2 e.2 c-.12 s-.3 l.06'], ['win-morning', 'Морозное утро', 'sp:.6,.25/.08,.15 t-.2 n.08 c.08 h.3 e.08'],
      ['win-ice', 'Голубой лёд', 'hsl:blue=0,.4,.1;aqua=.2,.4,0 t-.4 c.12'], ['win-jan', 'Январь', 't-.4 s-.4 c.12 e.05 n.05'], ['win-aurora', 'Северное сияние', 'hsl:green=.3,.5,0;blue=.2,.3,0 c.2 sp:.45,.3/.75,.2'],
      ['win-tree', 'Ёлочная', 'hsl:green=-.2,.45,-.15;red=0,.35,0 t.18 c.18 m.95 vg.15'], ['win-fire', 'Камин', 't.55 n.05 c.1 s.05 vg.35'], ['win-queen', 'Снежная королева', 't-.45 s-.6 e.15 c.05'],
      ['win-blizzard', 'Метель', 'l.15 s-.4 t-.25 c-.2'], ['win-drift', 'Сугроб', 'e.3 c-.05 t-.15 h.5'], ['win-crystal', 'Хрусталь', 'c.25 s.05 t-.3 e.08 h.35'],
      ['win-polar', 'Полярная ночь', 'e-.2 t-.5 c.2 s-.2 vg.4'], ['win-mulled', 'Глинтвейн', 't.3 n.25 c.2 m.9 sp:.97,.35/.05,.2 s.05'], ['win-thaw', 'Оттепель', 't-.15 n-.05 s-.2 l.06 hsl:green=0,.3,0 c.05'],
    ]],
    ['dark', 'Тёмные', [
      ['noir', 'Нуар', 'bw:.3,.59,.11 c.4 vg.5 m.9'], ['drama', 'Драма', 'c.35 s.15 vg.3 m.95'], ['dark-midnight', 'Полночь', 'e-.3 t-.3 c.2 s-.2'], ['dark-graphite', 'Графит', 's-.7 c.3 m.85 t-.05'],
      ['dark-storm', 'Гроза', 'e-.2 c.35 s-.3 t-.2 vg.4'], ['dark-shadow', 'Тень', 'm.8 c.15 s-.1'], ['dark-coal', 'Уголь', 'bw:.2,.4,.4 c.5 m.8'], ['dark-abyss', 'Бездна', 'e-.35 sp:.6,.4/.6,.1 c.25'],
      ['dark-gothic', 'Готика', 'hsl:red=0,.3,-.2 s-.4 c.3 m.85 vg.4'], ['dark-tempest', 'Шторм', 't-.15 n-.1 c.3 s-.25 sp:.5,.3/.1,.1'], ['dark-dusk', 'Сумрак', 'e-.15 t.1 n.15 s-.2 c.12'],
      ['dark-ink', 'Чернила', 'sp:.65,.5/.6,.2 s-.3 c.25 m.9'], ['dark-cellar', 'Подвал', 't.25 e-.25 c.3 s-.3 vg.5'], ['dark-moon', 'Луна', 'bw:.25,.45,.3 tone:.6,.4 m.88 c.2'], ['dark-gloom', 'Мрак', 'e-.4 c.15 s-.5'],
    ]],
    ['kbeauty', 'K-beauty / светлые', [
      ['kb-porcelain', 'Фарфор', 'e.25 c-.1 s-.15 t-.08 h.5'], ['kb-peach', 'Персик', 'e.2 n.12 t.12 c-.08 hsl:orange=0,-.1,.15'], ['kb-milk', 'Молоко', 'e.32 l.06 s-.3 t-.06 c-.1'],
      ['kb-sakura', 'Сакура', 'e.18 n.22 hsl:red=.2,-.1,.1;magenta=0,.2,.1 c-.05'], ['kb-cloud', 'Облако', 'e.35 c-.25 s-.15 l.05 t-.05'], ['kb-rice', 'Рисовая бумага', 'e.22 s-.32 l.08 c-.12 t.02'],
      ['kb-zephyr', 'Зефир', 'e.25 n.15 t.05 s-.05 h.6'], ['kb-seoul', 'Сеульское утро', 'e.2 t-.12 n.06 c-.05 hsl:orange=0,-.15,.2'], ['kb-cotton', 'Хлопок', 'e.12 l.1 s-.2 t.22 n.06 c-.25 h.35'],
      ['kb-petal', 'Лепесток', 'e.15 sp:.9,.25/.95,.25 c-.1 l.03'], ['kb-pinkhaze', 'Розовая дымка', 'l.08 n.25 e.12 s-.1'], ['kb-vanilla', 'Ваниль', 'e.2 t.2 s-.12 h.4'],
      ['kb-pearl', 'Жемчуг', 'e.2 t-.18 n.04 s-.28 h.6 c.12'], ['kb-firefly', 'Светлячок', 'e.15 t.25 m1.1 s.05'], ['kb-tender', 'Нежность', 'e.2 c-.15 n.1 s-.08 hsl:orange=0,-.2,.1'],
    ]],
    ['portrait', 'Портрет', [
      ['portrait', 'Портрет', 't.12 s.08 c.06 e.05 h.3'], ['por-skin', 'Кожа', 'hsl:orange=0,-.1,.12;red=.1,-.1,0 c.05 e.05'], ['por-blush', 'Румянец', 'n.2 hsl:red=0,.25,0;orange=-.1,.05,.08 e.08 t.05'],
      ['por-tan', 'Загар', 't.3 e-.05 hsl:orange=-.05,.35,-.15;red=0,.1,-.05 c.08 m.97'], ['por-studio', 'Студия', 'c.18 s-.25 h.4 e.05'], ['por-window', 'Окно', 'e.15 c-.12 t-.12 sp:.6,.12/.1,.08 h.2'],
      ['por-caramel', 'Карамель', 't.3 n.1 c.2 m.92 hsl:orange=0,.12,0 l.02'], ['por-bronze', 'Бронза', 'sp:.08,.3/.1,.25 c.18 s-.1'], ['por-soft', 'Мягкий свет', 'c-.15 e.12 h.5 s-.05'],
      ['por-classic', 'Классика', 'c.1 s-.1 t.06 vg.2'], ['por-warmskin', 'Тёплая кожа', 'n.08 t.08 hsl:orange=.08,.3,.22;red=.05,.15,.08 e.05 c-.08 l.02'], ['por-cooltone', 'Холодный тон', 't-.2 n-.1 hsl:orange=-.15,-.25,.12 c.15 l.03'],
      ['por-fashion', 'Фэшн', 'c.3 s-.25 tl.6 h.3'], ['por-cover', 'Обложка', 'c.2 v.2 e.08 h.4 vg.15'], ['por-lite', 'Ретушь-лайт', 'e.12 c-.06 hsl:orange=0,-.12,.15;red=0,-.1,.05'],
    ]],
    ['food', 'Еда', [
      ['food', 'Еда', 's.25 t.2 c.15 hsl:red=0,.15,0;green=.1,.15,0 e.04'], ['food-cafe', 'Кофейня', 't.3 c.15 s-.15 l.04 vg.25'], ['food-bake', 'Выпечка', 't.25 e.1 n.06 hsl:orange=0,.25,.1;yellow=0,.2,0 l.03'],
      ['food-veg', 'Свежие овощи', 'hsl:green=0,.4,.05;red=0,.25,0 c.12 e.05'], ['food-berry', 'Ягоды', 'hsl:red=-.1,.4,0;magenta=0,.3,0;purple=0,.3,0 c.1'], ['food-choc', 'Шоколад', 't.2 c.25 m.92 s.05'],
      ['food-grill', 'Мясо гриль', 't.3 c.2 hsl:red=.1,.2,-.05;orange=0,.2,0 vg.2'], ['food-juice', 'Сок', 's.45 e.1 hsl:orange=0,.3,0;yellow=0,.3,0'], ['food-dessert', 'Десерт', 'e.12 n.1 t.1 s.15 c-.05 h.4'],
      ['food-breakfast', 'Завтрак', 'e.15 t.25 n.05 c.08 h.4 l.03 s.08'], ['food-picnic', 'Пикник', 'e.1 v.35 t.18 hsl:green=.15,.15,0;red=0,.2,0 l.03'], ['food-spice', 'Пряности', 'hsl:orange=-.2,.45,0;yellow=-.3,.3,0 t.1 c.22 s.1'],
      ['food-sea', 'Морепродукты', 't-.05 c.18 hsl:aqua=-.1,.15,.1;orange=0,.3,.05;red=0,.15,0'], ['food-cheese', 'Мёд и сыр', 'hsl:yellow=-.2,.35,.1;orange=0,.25,0 t.25 e.03'], ['food-bistro', 'Бистро', 'c.2 s-.1 t.12 vg.35 m.95'],
    ]],
    ['city', 'Город', [
      ['city', 'Город', 'c.25 s-.15 t-.1'], ['city-concrete', 'Бетон', 's-.6 c.28 n-.05 m.95'], ['city-neon', 'Неоновая ночь', 'sp:.8,.35/.5,.3 c.25 s.25 e-.1'],
      ['city-metro', 'Метро', 'n-.3 t-.05 c.2 s-.25 l.03'], ['city-roofs', 'Крыши', 't.2 c.15 hsl:orange=0,.25,.05;blue=.2,-.3,.05 e.05'], ['city-asphalt', 'Асфальт', 's-.4 c.3 m.9 t-.08'],
      ['city-glass', 'Стекло и сталь', 't-.4 n-.05 c.32 s-.2 h.3 hsl:blue=0,.25,0'], ['city-lamps', 'Фонари', 't.3 sp:.6,.35/.1,.3 c.2'], ['city-rush', 'Час пик', 'c.3 s-.1 tl.5 vg.25 e.05'],
      ['city-industrial', 'Индастриал', 's-.5 c.32 t-.12 n-.05 m.9 tl.3'], ['city-brick', 'Кирпич', 'hsl:red=.15,.35,-.1 s-.2 c.25 t.05 m.95'], ['city-quay', 'Набережная', 't-.12 hsl:blue=0,.2,0;aqua=0,.2,0 c.12 e.05'],
      ['city-fog', 'Туман над городом', 'l.16 c-.28 s-.45 t.06 n-.1 e.05 h.25'], ['city-graffiti', 'Граффити', 's.5 c.25 v.2'], ['city-dawn', 'Рассвет в мегаполисе', 'sp:.62,.25/.07,.3 e.08 c.1'],
    ]],
    ['nature', 'Природа', [
      ['nat-forest', 'Лес', 'hsl:green=-.2,.3,-.15;yellow=-.3,.1,0 c.15 t-.05 n-.1 m.95'], ['nat-meadow', 'Луг', 'hsl:green=.15,.45,.08;yellow=-.1,.3,0 e.08 v.15 t-.05'], ['nat-mount', 'Горы', 'c.15 t-.12 l.05 h.3 s.05 hsl:blue=0,.45,-.1;aqua=0,.3,0;green=-.1,.25,-.05'],
      ['nat-sea', 'Море', 'hsl:blue=-.1,.4,0;aqua=0,.4,.05 c.12 t-.1'], ['nat-sunset', 'Закат', 't.45 n.15 sp:.75,.2/.06,.35 c.12'], ['nat-sunrise', 'Рассвет', 't.2 n.2 e.1 sp:.6,.2/.95,.2'],
      ['nat-tropic', 'Тропики', 'hsl:green=.2,.45,0;aqua=0,.4,0;yellow=0,.2,0 v.3 c.1 t.12'], ['nat-desert', 'Пустыня', 't.4 hsl:orange=0,.2,.1;blue=0,-.3,0 c.15 s-.05'], ['nat-autumn', 'Осень', 'hsl:green=-1.2,-.1,0;yellow=-.5,.35,0;orange=0,.25,-.05 t.35 n.06 c.15 m.92'],
      ['nat-spring', 'Весна', 'e.12 hsl:green=.15,.3,.1;magenta=0,.2,0 c-.05'], ['nat-pine', 'Хвоя', 'hsl:green=.3,-.1,-.2;yellow=.4,-.2,0 t-.25 n-.05 c.2 m.92 s-.1'], ['nat-lavender', 'Лаванда', 'hsl:purple=0,.5,.05;magenta=-.2,.3,0;blue=.2,.2,0 n.18 c.05 t-.05'],
      ['nat-lake', 'Озеро', 'sp:.55,.35/.15,.2 c.1 hsl:blue=0,.3,0;aqua=0,.2,0 t-.08'], ['nat-jungle', 'Джунгли', 'hsl:green=0,.5,-.2 c.25 m.95'], ['nat-steppe', 'Степь', 't.25 s-.25 hsl:yellow=-.1,.2,.05 c.08 l.04'],
    ]],
    ['bw', 'Ч/Б', [
      ['bw', 'Ч/Б', 'bw:.3,.59,.11 c.15'], ['bw-contrast', 'Контраст', 'bw:.3,.59,.11 c.55'], ['bw-soft', 'Мягкий Ч/Б', 'bw:.3,.59,.11 c-.15 l.06'], ['bw-sepia', 'Сепия', 'bw:.3,.59,.11 tone:.08,.55 c.08'],
      ['bw-selenium', 'Селен', 'bw:.3,.59,.11 tone:.75,.3 c.2'], ['bw-platinum', 'Платина', 'bw:.3,.59,.11 tone:.12,.2 h.5 c-.05'], ['bw-paper', 'Газета', 'bw:.33,.33,.33 c.4 l.1 gr.4'],
      ['bw-red', 'Красный фильтр', 'bw:.8,.2,0 c.2'], ['bw-yellow', 'Жёлтый фильтр', 'bw:.55,.45,0 c.15'], ['bw-green', 'Зелёный фильтр', 'bw:.1,.8,.1 c.15'], ['bw-blue', 'Синий фильтр', 'bw:0,.25,.75 c.15'],
      ['bw-high', 'Высокий ключ', 'bw:.3,.59,.11 e.4 c-.1'], ['bw-low', 'Низкий ключ', 'bw:.3,.59,.11 e-.35 c.3'], ['bw-cyano', 'Цианотипия', 'bw:.3,.59,.11 tone:.58,.75 c.1'], ['bw-silver', 'Серебро', 'bw:.25,.5,.25 m1.15 c.25 h.4'],
    ]],
    ['cinema', 'Кино', [
      ['film', 'Кино', 'c.15 s-.1 l.06 sp:.55,.25/.08,.25'], ['cin-block', 'Блокбастер', 'tl1 c.25 s.1'], ['cin-teal', 'Бирюза и оранж', 'tl1.4 s.05 c.15 hsl:orange=0,.2,0'],
      ['cin-noir', 'Нуар-кино', 'c.4 s-.75 t-.1 vg.45'], ['cin-western', 'Вестерн', 't.45 s-.3 c.25 hsl:blue=0,-.5,0 vg.3'], ['cin-scifi', 'Фантастика', 'sp:.5,.4/.55,.2 t-.2 c.2'],
      ['cin-arthouse', 'Артхаус', 'l.1 s-.35 c.05 n-.08'], ['cin-detective', 'Детектив', 'sp:.33,.3/.12,.2 s-.4 c.25'], ['cin-melodrama', 'Мелодрама', 'n.15 t.15 l.06 h.4 c-.05'],
      ['cin-action', 'Боевик', 'c.35 tl.8 s-.1 m.95'], ['cin-horror', 'Ужасы', 'n-.35 s-.45 c.35 m.8 fs.4'], ['cin-nostalgia', 'Ностальгия', 't.25 l.1 s-.2 h.4 gr.2'],
      ['cin-code', 'Код', 'sp:.33,.5/.3,.3 hsl:green=0,.3,0 c.2 s-.2'], ['cin-sequel', 'Сиквел', 'tl.7 c.28 m.9 h.35 s-.05 fs.3'], ['cin-fest', 'Фестиваль', 'x.55 c.1 s-.15 l.04 t-.05'],
    ]],
    ['pastel', 'Пастель', [
      ['pastel', 'Пастель', 'l.12 s-.15 e.12 c-.1'], ['pas-mint', 'Мятный', 'l.1 s-.2 sp:.4,.25/.45,.2 e.1'], ['pas-lavender', 'Лавандовый', 'l.1 s-.2 sp:.75,.4/.8,.3 e.1'],
      ['pas-cream', 'Сливочный', 'l.12 t.2 s-.25 e.12'], ['pas-powder', 'Пудра', 'l.1 n.2 s-.3 e.1'], ['pas-icecream', 'Мороженое', 'l.08 e.15 s.05 sp:.9,.2/.5,.15'],
      ['pas-caramel', 'Карамельный', 'l.1 t.3 n.08 s-.1'], ['pas-sky', 'Небесный', 'l.1 t-.2 e.12 s-.15'], ['pas-lemon', 'Лимонад', 'l.1 hsl:yellow=0,.3,.1 sp:.15,.25/.17,.35 e.1 n-.08'],
      ['pas-lilac', 'Сирень', 'l.12 sp:.8,.3/.85,.15 s-.15'], ['pas-apricot', 'Абрикос', 'l.1 t.25 n.12 sp:.07,.25/.08,.25 s.05'], ['pas-chalk', 'Мел', 'l.2 s-.6 c-.25 e.15 t-.08'],
      ['pas-watercolor', 'Акварельный', 'l.14 c-.25 s-.05 v.2'], ['pas-smoky', 'Дымчатый', 'l.15 s-.35 t-.05 c-.15 m.95'], ['pas-blue', 'Нежно-голубой', 'l.08 sp:.6,.45/.58,.3 e.08 s-.3'],
    ]],
    ['retro', 'Ретро', [
      ['ret-70', '70-е', 't.35 hsl:green=-.6,-.2,0;orange=0,.2,0 l.08 s-.1 c.05'], ['ret-80', '80-е', 's.2 c.1 sp:.85,.35/.12,.2 n.12 l.07'], ['ret-90', '90-е', 'x.3 c.18 s.1 t.15 n.05 l.04 gr.15'],
      ['ret-disco', 'Диско', 'sp:.85,.4/.15,.3 c.25 s.2'], ['ret-polaroid', 'Полароид-ретро', 'l.1 t.15 n-.1 s-.15 h.5 vg.2'], ['ret-tape', 'Кассета', 't.2 s-.25 c.15 gr.35 vg.25'],
      ['ret-garage', 'Гараж', 's-.45 t.15 c.3 gr.4'], ['ret-tube', 'Ламповый', 't.4 n.1 s-.15 l.06 h.4'], ['ret-hippie', 'Хиппи', 'x.5 s.25 n.15'],
      ['ret-synth', 'Синтвейв', 'sp:.8,.5/.55,.4 c.2 s.2 n.2'], ['ret-vhs', 'VHS-цвет', 'n-.15 s.2 l.06 c.15 gr.3'], ['ret-soviet', 'Советский', 'hsl:red=0,.2,0;blue=-.2,-.3,0;green=-.3,-.2,0 t.15 l.06 c.12'],
      ['ret-tv', 'Телевизор', 'c.3 s.35 t-.05 vg.4'], ['ret-plein', 'Пленэр', 'e.1 l.04 t.12 hsl:green=-.2,.4,.12;yellow=-.1,.2,.05 c-.1 s.05'], ['ret-auto', 'Автомат', 'c.3 s.05 t.3 n.08 vg.4 h.5 m.95'],
    ]],
  ];
  const BY_ID = new Map();
  const LIST = [];
  for (const [cid, cname, items] of CATS) for (const [id, name, rec] of items) {
    if (BY_ID.has(id)) throw new Error('Дубль id фильтра ' + id);
    const R = parse(rec), f = { id, name, cat: cid, rec, R, extras: { grain: R.gr || 0, vignette: R.vg || 0, fade: R.fd || 0 } };
    BY_ID.set(id, f); LIST.push(f);
  }
  const CATEGORIES = CATS.map(([id, name, items]) => ({ id, name, ids: items.map((x) => x[0]) }));

  // Прежние рецепты фильтров, перенастроенных в версии 14 (раньше были почти неотличимы от соседних): id~1.
  // В списках их нет — только для проектов и шаблонов, сохранённых раньше: они выглядят как при сохранении (PXDoc.upgrade).
  const OLD1 = {
    'pop-honey': 't.42 n.08 s-.05 c.1 l.03', 'pop-juicy': 's.45 c.15 hsl:red=0,.2,0;green=.3,.2,0', 'pop-velvet': 'c-.1 s-.08 l.06 t.15 n.1', 'pop-light': 'e.2 c-.1 l.05 s-.05 t.08',
    'film-beach': 'e.15 t.18 hsl:aqua=0,.3,.1;blue=-.3,.2,0 c.08', 'win-morning': 't-.25 n.08 c.1 h.3 sp:.6,.2/.55,.15', 'win-jan': 't-.3 s-.45 c.15', 'win-tree': 'hsl:green=-.2,.4,-.1;red=0,.3,0 t.1 c.15',
    'win-crystal': 'c.3 s.1 t-.2 h.3', 'win-mulled': 't.4 n.2 c.15 sp:.97,.3/.08,.25', 'win-thaw': 't-.05 s-.15 l.06 hsl:green=0,.3,0', 'kb-milk': 'e.3 l.06 s-.25 c-.12', 'kb-rice': 'e.22 t.06 s-.3 l.08 c-.1',
    'kb-cotton': 'e.28 l.05 s-.18 t.04 c-.15', 'kb-petal': 'e.15 sp:.9,.15/.95,.15 c-.08', 'kb-pearl': 'e.22 t-.05 s-.2 h.6 c.05', 'por-window': 'e.1 c-.08 t-.1 sp:.6,.15/.1,.1',
    'por-caramel': 't.3 n.05 c.08 hsl:orange=0,.1,.05 l.03', 'por-cooltone': 't-.1 n-.12 hsl:orange=-.15,-.25,.12 c.15 l.03', 'food-bake': 't.25 e.1 hsl:orange=0,.2,.1;yellow=0,.2,0',
    'food-dessert': 'e.15 n.1 s.1 c-.05 h.4', 'food-breakfast': 'e.18 t.18 c.05 h.4', 'city-concrete': 's-.55 c.2 t-.05', 'city-metro': 'n-.15 t-.1 c.2 s-.2', 'city-glass': 't-.25 c.3 s-.1 h.2',
    'city-industrial': 'tl.8 s-.3 c.25', 'city-fog': 'l.14 c-.25 s-.35 t-.18 e.05', 'nat-forest': 'hsl:green=-.2,.3,-.15;yellow=-.3,.1,0 c.15 t-.1 m.97', 'nat-mount': 'c.25 t-.12 hsl:blue=0,.25,-.05 h.2',
    'nat-tropic': 'hsl:green=.2,.45,0;aqua=0,.4,0;yellow=0,.2,0 v.3 c.1', 'nat-autumn': 'hsl:green=-1.2,-.1,0;yellow=-.4,.3,0 t.3 c.1', 'nat-pine': 'hsl:green=.3,-.1,-.15;yellow=.4,-.2,0 t-.1 c.15',
    'cin-horror': 'n-.25 s-.5 c.3 m.85', 'cin-sequel': 'tl.6 l.05 c.1 h.3', 'cin-fest': 'x.5 c.1 s-.1 l.04', 'pas-lavender': 'l.1 s-.2 sp:.75,.25/.8,.2 e.1',
    'pas-lemon': 'l.1 hsl:yellow=0,.2,.1 sp:.15,.2/.17,.2 e.1', 'pas-apricot': 'l.1 t.25 n.12 sp:.07,.2/.08,.15', 'ret-80': 's.3 c.2 sp:.8,.3/.5,.2 n.1', 'ret-90': 'x.35 c.15 s-.05 t.08 l.04',
    'ret-plein': 'l.06 t.2 hsl:green=-.2,.1,.05 c-.05',
  };
  for (const id in OLD1) { const f = BY_ID.get(id), R = parse(OLD1[id]); BY_ID.set(id + '~1', Object.assign({}, f, { id: id + '~1', rec: OLD1[id], R, extras: { grain: R.gr || 0, vignette: R.vg || 0, fade: R.fd || 0 } })); }

  const lutCache = new Map();
  // Пользовательские LUT (.cube), загружаются из IndexedDB при старте: id → {id,name,lut}
  const user = new Map();
  function get(id) { return BY_ID.get(id) || (user.has(id) ? Object.assign({ cat: 'mine', extras: { grain: 0, vignette: 0, fade: 0 } }, user.get(id)) : null); }
  function lut(id) {
    if (!id || id === 'none') return null;
    if (user.has(id)) return user.get(id).lut;
    if (lutCache.has(id)) return lutCache.get(id);
    const f = BY_ID.get(id); if (!f) return null;
    const l = bake(f.R); lutCache.set(id, l); return l;
  }
  root.PXFilters = { N, parse, apply, bake, parseCube, sample3, CATEGORIES, LIST, get, lut, user, hsv2rgb };
})(typeof self !== 'undefined' ? self : globalThis);
