// PatchMatch-заливка: дыра посреди полос заполняется полосами (а не серым пятном) и за разумное время.
const { inpaint, silhouette } = require('../../core/inpaint.worker.js');
const W = 320, H = 240, rgba = new Uint8ClampedArray(W * H * 4), hole = new Uint8Array(W * H);
const stripe = (x) => (Math.floor(x / 12) % 2 ? [230, 60, 40] : [30, 70, 200]);
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const c = stripe(x), i = (y * W + x) * 4; rgba[i] = c[0]; rgba[i + 1] = c[1]; rgba[i + 2] = c[2]; rgba[i + 3] = 255; }
// объект: белый круг, его и закрашиваем
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if ((x - 160) ** 2 + (y - 120) ** 2 < 45 ** 2) { const i = (y * W + x) * 4; rgba[i] = rgba[i + 1] = rgba[i + 2] = 255; hole[y * W + x] = 1; }
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if ((x - 160) ** 2 + (y - 120) ** 2 < 49 ** 2) hole[y * W + x] = 1;
const t0 = Date.now(), offs = inpaint(W, H, rgba, hole, 7), ms = Date.now() - t0;
let bad = 0, white = 0, n = 0;
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
  const i = y * W + x; if (!hole[i]) continue; n++;
  const sx = x + offs[i * 2], sy = y + offs[i * 2 + 1], j = (sy * W + sx) * 4;
  if (hole[sy * W + sx]) bad++;
  if (rgba[j] > 240 && rgba[j + 1] > 240) white++;
}
// полосы продолжаются: доля точек, чей цвет совпадает с полосой по столбцу (допускаем сдвиг фазы на краях)
let match = 0; for (let y = 80; y < 160; y++) for (let x = 120; x < 200; x++) { const i = y * W + x; if (!hole[i]) continue; const sx = x + offs[i * 2]; if (stripe(sx)[0] === stripe(x)[0]) match++; }
const tot = [...Array(80)].reduce((a, _, yy) => a + [...Array(80)].filter((__, xx) => hole[(80 + yy) * W + 120 + xx]).length, 0);
console.log(`заливка ${W}×${H}, дыра ${n} px: ${ms} мс; источник в дыре: ${bad}; белых: ${white}; полосы совпали: ${(match / tot * 100).toFixed(1)}%`);
if (bad || white || match / tot < 0.85 || ms > 8000) { console.error('FAIL inpaint'); process.exit(1); }
console.log('ok: удаление (PatchMatch)');

// Силуэт вырезанной фигуры внутри дыры: рука под мазком не рвётся, просвет не зарастает, край продолжается по своему направлению
const seg = (x, y, x0, y0, x1, y1, r) => { const dx = x1 - x0, dy = y1 - y0, t = Math.max(0, Math.min(1, ((x - x0) * dx + (y - y0) * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(x - x0 - t * dx, y - y0 - t * dy) < r; };
const tilt = (x, y, cx, cy, a) => (y - cy) * Math.cos(a) - (x - cx) * Math.sin(a), disk = (cx, cy, r) => (x, y) => Math.hypot(x - cx, y - cy) < r;
// рука дугой от подмышки (215, 60) вниз, бок тела под углом lean; мазок r из двух отрезков вдоль её внутреннего края, до подмышки from точек
const rim = (y) => 391 - Math.sqrt(48400 - (y - 192) ** 2), arm = (lean) => (x, y) => y < 60 || x > 215 + (y - 60) * lean || (x < rim(y) && x > rim(y) - 45);
const along = (lean, from, r) => { const at = (d) => { const y = 60 + (from + r) * 0.8 + d, x = rim(y); return [x - (391 - x) / 440 * r, y - (192 - y) / 440 * r]; }, a = at(0), b = at(70), c = at(150); return (x, y) => seg(x, y, ...a, ...b, r) || seg(x, y, ...b, ...c, r); };
const path = (P, r) => (x, y) => P.some((p, i) => i && seg(x, y, ...P[i - 1], ...p, r));
const person = (x, y) => Math.hypot((x - 160) / 55, (y - 100) / 70) < 1 || (Math.abs(x - 160) < 26 && y > 100 && y < 230) || (y > 200 && Math.abs(x - 160) < 40 + Math.min(80, (y - 200) * 2.2)); // голова, шея, плечи
const loop = (gap, r) => path(Array.from({ length: 61 }, (_, i) => { const a = Math.PI / 2 + gap + (Math.PI * 2 - gap * 2) * i / 60; return [160 + Math.cos(a) * 55, 100 + Math.sin(a) * 70]; }), r); // мазок по контуру головы, у шеи не доведён на gap
const hip = (y) => 110 + 14 * Math.sin((y - 40) / 280 * Math.PI), back = (x) => 170 + 14 * Math.sin(x * 0.02), strap = (x, y) => Math.abs(x - 230 - (y - 160) * 0.2) < 2, none = () => false;
const arch = (r, R, to) => (x, y) => { const d = Math.hypot(x - 160, y - 170); return d >= r && d < R && Math.abs(Math.atan2(x - 160, 170 - y)) < to; }; // дуга над головой
const box = (cx, cy, a, b) => (x, y) => Math.abs(x - cx) < a && Math.abs(y - cy) < b;
const sag = (x, b) => 160 + b * ((x - 160) / 150) ** 2, belt = (half, b) => (x, y) => Math.abs(y - sag(x, b)) < half, rub = (r, b, off, x0, x1) => path(Array.from({ length: 13 }, (_, i) => { const x = x0 + (x1 - x0) * i / 12; return [x, sag(x, b) + off]; }), r); // лямка и мазок вдоль неё
const fur = (x, y) => y > back(x) || (y > back(x) - 26 * (0.6 + 0.4 * Math.sin(x * 0.37)) && (x + 0.35 * y) % 6 < 2.5), zig = (r, step, a, y, n) => path(Array.from({ length: n }, (_, k) => [186 + (k % 2 ? -a : a) * Math.sqrt(Math.max(0.3, 1 - ((k * step - 40) / 42) ** 2 * 0.7)), y + k * step]), r), bag = (x, y) => Math.hypot((x - 184) / 32, (y - 166) / 40) < 1;
const shapes = [
  ['два пальца рядом', (x, y) => seg(x, y, 130, 400, 130, -50, 20) || seg(x, y, 190, 400, 190, -50, 20), disk(160, 160, 60), 8],
  ['развилка: рука отходит от тела', (x, y) => seg(x, y, 160, 400, 160, 160, 26) || seg(x, y, 160, 160, 60, 20, 22) || seg(x, y, 160, 160, 260, 20, 22), disk(160, 160, 60), 8],
  ['рука уходит за нижний край кадра', (x, y) => seg(x, y, 150, 100, 170, 400, 30), disk(165, 300, 55), 4],
  ['бок у нижнего края кадра', (x, y) => x > 100 + (y - 200) * 0.2, disk(120, 310, 50), 5],
  ['тонкая нитка', (x, y) => Math.abs(x - y) < 4, disk(160, 160, 40), 4],
  ['нитка в 4 точки', (x, y) => Math.abs(tilt(x, y, 160, 160, 0.6)) < 2, disk(160, 160, 40), 3],
  ['край круга', disk(160, 160, 120), disk(40, 160, 45), 3],
  ['длинный мазок вдоль края', (x) => x > 150, (x, y) => seg(x, y, 150, 60, 150, 260, 25), 5],
  ['у дыры осталась узкая кромка фигуры', (x, y) => Math.abs(tilt(x, y, 100, 125, 1.77) - 11) < 26, disk(100, 125, 36), 3, 260],
  ['край фигуры почти вровень с краем кадра', (x, y) => tilt(x, y, 97, 260, 2.99) > 7, disk(97, 260, 24), 7, 260],
  ['провод через всё фото поперёк тела и двух рук', (x, y) => Math.abs(x - 50 - 0.3 * (y - 130)) < 15 || Math.abs(x - 130) < 30 || Math.abs(x - 215 + 0.2 * (y - 130)) < 14, (x, y) => Math.abs(y - 130) < 12, 3, 260],
  ['провод почти вдоль руки', (x, y) => Math.abs(tilt(x, y, 148, 144, 0.27) - 12.5) < 12.5, (x, y) => Math.abs(tilt(x, y, 130, 130, 0.19)) < 11, 10, 260],
  ['край изгибается под мазком через всё фото', (x, y) => (y < 90 ? y > 90 + (x - 130) * 0.32 : y > 170 ? y > 170 + (x - 130) * 0.32 : x < 130), (x, y) => Math.abs(y - 130) < 40, 5, 260],
  ['кольцо: внутри него край приподнят', (x, y) => y > 160 - Math.max(0, Math.min(15, (75 - Math.abs(x - 160)) * 0.5)), (x, y) => Math.abs(Math.hypot(x - 160, y - 160) - 60) < 15, 2],
  ['мазок вдоль изогнутого края', disk(160, 160, 90), (x, y) => Math.abs(Math.hypot(x - 160, y - 160) - 93) < 13 && Math.atan2(y - 160, x - 160) < 0.6 && Math.atan2(y - 160, x - 160) > -2.6, 12],
  ['мазок по внутреннему краю руки: до подмышки 12 точек', arm(0), along(0, 12, 14), 4],
  ['мазок по внутреннему краю руки: до подмышки 30 точек', arm(-0.12), along(-0.12, 30, 19), 4],
  ['мазок наискось через пальцы', (x, y) => y > 40 && x > 60 && x < 260 && ![[110, 132], [160, 141], [210, 126]].some(([c, t]) => y > t && Math.abs(x - c) < 2 + (y - t) * 0.06), (x, y) => Math.abs(y - 145 - (x - 160) * 0.6) < 18, 3],
  ['мазок через обе подмышки', (x, y) => y > 60 && Math.abs(x - 160) < 120 && !(y > 150 && x < 100 && x > 99 - (y - 150) * 0.7) && !(y > 160 && x > 220 && x < 221 + (y - 160) * 0.6), (x, y) => Math.abs(y - 158 - (x - 160) * 0.1) < 26, 4],
  ['пушистый край вровень с краем мазка', (x, y) => y > 122 + 5 * Math.sin(x * 0.9), (x, y) => Math.abs(x - 160) < 60 && Math.abs(y - 160) < 40, 8],
  // мазок шириной почти с саму лямку: кривая местами чуть выходит из него; край по самой границе мазка
  ['мазок вдоль широкой лямки', belt(21, -5), rub(22, -5, 1, 110, 250), 2], ['мазок вдоль тонкой лямки', belt(8, 10), rub(8, 10, 0, 80, 230), 2], ['мазок по самому краю круга изнутри', disk(160, 160, 90), path(Array.from({ length: 31 }, (_, i) => [160 + 75 * Math.cos(i * 0.12 - 1.8), 160 + 75 * Math.sin(i * 0.12 - 1.8)]), 15), 1],
  // отдельный предмет почти весь под мазком: он исчезает, а не восстанавливается (последнее — что должно быть фигурой)
  ['от предмета остался узкий серп', disk(100, 100, 40), disk(107, 100, 45), 0, 220, () => false],
  ['от предмета остался тонкий ободок', disk(100, 100, 60), disk(100, 100, 57), 0, 220, () => false],
  // густые волоски под мазком срезаются, а край самой фигуры продолжается; рядом с ними гладкая часть того же мазка — как обычно
  ['волоски на правой половине края', (x, y) => y > 165 || (x > 180 && y > 112 && (x + 0.4 * y) % 6 < 2), (x, y) => x > 40 && x < 280 && Math.abs(y - 160) < 22, 2, 320, (x, y) => y > 165],
  ['точка на волосках у макушки', (x, y) => Math.hypot(x - 160, y - 200) < 90 || (Math.hypot(x - 160, y - 200) < 128 && (Math.atan2(y - 200, x - 160) * 25 + 99) % 1 < 0.4), disk(190, 100, 34), 5, 320, disk(160, 200, 90)],
  ['точка целиком в волосках', (x, y) => y > 220 || (y > 100 && (x + 0.3 * y) % 7 < 3), disk(160, 160, 30), 2.5, 320, () => false],
  ['точка в тонких волосках', (x, y) => y > 220 || (y > 100 && (x + 0.3 * y) % 5 < 2), disk(160, 160, 30), 0, 320, () => false],
  ['ремешок рядом с волосами', (x, y) => y > 220 || strap(x, y) || (x < 130 && x > 40 && y > 90 && (x + 0.3 * y) % 6 < 2.6), (x, y) => seg(x, y, 60, 160, 260, 165, 14), 1, 320, strap],
  ['спина в шерсти, мазок от края до края кадра', fur, (x, y) => Math.abs(y - back(x)) < 14, 2, 320, (x, y) => y > back(x)],
  ['петля вокруг лохматой головы', (x, y) => { const d = Math.hypot(x - 160, y - 160), a = Math.atan2(y - 160, x - 160) * 80; return d < 80 || (d < 102 + 4 * Math.sin(a * 0.3) && (a + 1000) % 6.1 < 2.6); }, (x, y) => Math.abs(Math.hypot(x - 160, y - 160) - 82) < 14, 7, 320, disk(160, 160, 80)],
  ['тонкие пальцы, щели в 3 точки', (x, y) => y > 200 || (y > 60 && x > 130 && x < 167 && (x - 130) % 8 < 5), (x, y) => Math.abs(y - 130) < 8 && x > 110 && x < 190, 1, 320, undefined, none], ['кольцо по краю круга', (x, y) => disk(160, 160, 78)(x, y) || (Math.abs(x - 160) < 24 && y > 160), (x, y) => Math.abs(Math.hypot(x - 150, y - 172) - 67) < 18, 9],
  ['макушка почти у края кадра', disk(160, 74, 72), disk(175, 8, 30), 3], ['бок до нижнего края кадра', (x, y) => y > 40 && x > hip(y), path([170, 200, 230, 260, 290, 330].map((y) => [hip(y), y]), 15), 5], ['петля вокруг головы', person, loop(0, 12), 4],
  // под мазком виден прежний контур (седьмое — предмет, который был там вместе с фигурой): край, который прошёл под мазком, соединяется сам с собой
  ['точка на шее', person, disk(163, 185, 34), 6, 320, person, none], ['точка шире шеи', person, disk(163, 185, 40), 2, 320, person, none], ['незамкнутая петля вокруг головы', person, loop(0.5, 12), 1, 320, person, none],
  ['каракули по сумке, между проходами видны её клинышки', (x) => x < 156, zig(12, 18, 34, 126, 5), 3, 320, undefined, bag], ['каракули гуще', (x) => x < 156, zig(11, 17, 32, 126, 6), 1, 320, undefined, bag], ['каракули чуть ниже сумки', (x) => x < 156, zig(12, 18, 34, 130, 5), 1, 320, undefined, bag], ['каракули закрыли полсумки: куски без метки', (x) => x < 156, zig(13, 15, 36, 134, 4), 66, 320, undefined, bag],
  // предмет торчал и закрашен целиком: его собственный край — не край фигуры
  ['обод на голове, мазок накрыл и макушку', disk(160, 170, 60), arch(34, 100, 1.9), 10, 320, undefined, arch(60, 88, 1.7)], ['мяч у кисти: просвет до тела не зарастает', (x, y) => x < 115 || (x > 145 && x < 185 && y < 175), disk(145, 190, 42), 6, 320, undefined, disk(145, 190, 30)],
  ['коробка у кисти вплотную к телу', (x, y) => x < 100 || (x > 110 && x < 150 && y < 180), box(125, 200, 39, 33), 6, 320, undefined, box(125, 200, 30, 24)],
  ['мяч рядом с телом', (x, y) => x < 80 || disk(130, 110, 40)(x, y), disk(122, 110, 46), 1, 220, (x) => x < 80],
];
let q = 5; const rnd = () => (q = (Math.imul(q, 1664525) + 1013904223) >>> 0) / 4294967296;
for (let i = 0; i < 90; i++) { // лямки и просветы под случайным углом, немного изогнутые
  const w = 16 + rnd() * 100, a = rnd() * Math.PI, b = (rnd() - 0.5) * 0.003, d = w * (1.15 + rnd() * 0.8), gap = i % 4 === 0, u = (x, y) => (x - 160) * Math.cos(a) + (y - 160) * Math.sin(a);
  shapes.push([(gap ? 'просвет ' : 'лямка ') + Math.round(w) + ' под мазком ' + Math.round(d), (x, y) => (Math.abs((y - 160) * Math.cos(a) - (x - 160) * Math.sin(a) - b * u(x, y) ** 2) < w / 2) !== gap, disk(160, 160, d / 2), 8]);
}
let worst = 0; const wrong = [];
for (const [name, inside, under, limit, N = 320, want = inside, thing] of shapes) for (const hidden of thing ? [0] : [0, 1]) { // hidden — предмет закрывал под мазком всё, прежнего контура не видно
  const al = new Float32Array(N * N), h = new Uint8Array(N * N); for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const z = under(x + 0.5, y + 0.5); al[y * N + x] = (hidden && z) || inside(x + 0.5, y + 0.5) || (thing && thing(x + 0.5, y + 0.5)) ? 255 : 0; h[y * N + x] = z ? 1 : 0; }
  const s = silhouette(N, N, h, al); let all = 0, e = 0, more = 0, crack = 0, bare = 0; const body = (i, k = s[i]) => k !== 1 && want(i % N + 0.5, Math.floor(i / N) + 0.5); for (let i = 0; i < N * N; i++) if (h[i]) { all++; if (!s[i]) bare++; if (s[i] === 2 && al[i] < 128) more++; if (s[i] === 1 && body(i, 0) && ((body(i - 1) && body(i + 1)) || (body(i - N) && body(i + N)))) crack++; if (s[i] !== (want(i % N + 0.5, Math.floor(i / N) + 0.5) ? 2 : 1)) e++; }
  if (crack > 12) wrong.push(`${name}: внутри фигуры трещина в точку — ${crack}`);
  if (bare && bare < all) wrong.push(`${name}: осталось без метки — ${bare} точек из ${all}`);
  if (more) wrong.push(`${name}: фигура появилась там, где было пусто, — ${more} точек`);
  const p = e / all * 100; worst = Math.max(worst, limit ? p / limit : p); if (process.argv[2]) console.log(p.toFixed(1), limit, name, hidden ? '(не видно)' : ''); if (p > limit) wrong.push(`${name}${hidden ? ' (прежнего контура не видно)' : ''}: ${p.toFixed(1)} % (допустимо ${limit})`);
}
{ // мягкий край — без границы; дыра целиком в фигуре — без подсказки
  const N = 320, al = new Float32Array(N * N), h = new Uint8Array(N * N); for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { al[y * N + x] = Math.max(0, Math.min(255, 400 - x * 1.7)); h[y * N + x] = Math.hypot(x - 160, y - 160) < 40 ? 1 : 0; }
  if (silhouette(N, N, h, al)[160 * N + 160] !== 4) wrong.push('мягкий край не распознан'); if (silhouette(N, N, h, al.fill(255))[160 * N + 160] !== 0) wrong.push('дыра внутри фигуры');
  if (silhouette(N, N, h, al.fill(110))[160 * N + 160] !== 4) wrong.push('точка посреди ровной тени: тень пропала');
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) al[y * N + x] = x > 140 && Math.hypot(x - 165, y - 160) > 8 ? 255 : 0; if (silhouette(N, N, h, al)[160 * N + 165] !== 2) wrong.push('дырка в фигуре целиком под мазком не заросла');
}
{ // от просвета в фигуре видна полоска уже заплатки поиска: каждая точка всё равно берёт источник своего вида
  const N = 200, px = new Uint8ClampedArray(N * N * 4), h = new Uint8Array(N * N), al = new Float32Array(N * N); for (let i = 0; i < N * N; i++) { const x = i % N + 0.5, y = Math.floor(i / N) + 0.5, f = !disk(100, 100, 70)(x, y); al[i] = f ? 255 : 0; if (f) px.set([90 + (i * 7) % 60, 120, 80, 255], i * 4); h[i] = disk(105, 100, 72)(x, y) ? 1 : 0; }
  const s = silhouette(N, N, h, al), of = inpaint(N, N, px, h.slice(), 5); let e = 0; for (let i = 0; i < N * N; i++) if (h[i]) { const j = i + of[i * 2] + of[i * 2 + 1] * N; if (h[j] || al[j] !== (s[i] === 2 ? 255 : 0)) e++; } if (e) wrong.push(`источник не того вида: ${e} точек`);
  if (s.reduce((n, v) => n + (v === 1 ? 1 : 0), 0) < 4000) wrong.push('почти закрытый просвет: кривая лишь задела границу мазка, а просвет зарос');
}
{ // непрозрачность: тень по обе стороны провода остаётся тенью, ровное полупрозрачное тело — таким же, с чёткой границей
  const N = 200, h = new Uint8Array(N * N), al = new Uint8Array(N * N), px = new Uint8ClampedArray(N * N * 4), check = (name, a, under, limit) => {
    for (let i = 0; i < N * N; i++) { const x = i % N + 0.5, y = Math.floor(i / N) + 0.5; al[i] = a(x, y); h[i] = under(x, y) ? 1 : 0; px.set(al[i] ? [90 + (i * 7) % 60, 120, 80, al[i]] : [0, 0, 0, 0], i * 4); }
    const of = inpaint(N, N, px.slice(), h.slice(), 5); let n = 0, e = 0; for (let i = 0; i < N * N; i++) if (h[i]) { n++; e += Math.abs(al[i] - al[i + of[i * 2] + of[i * 2 + 1] * N]); }
    e /= n; if (process.argv[2]) console.log(e.toFixed(1), limit, name); if (e > limit) wrong.push(`${name}: непрозрачность ушла на ${e.toFixed(1)} (допустимо ${limit})`);
  };
  const wire = (x, y) => Math.abs(y - 100 - (x - 100) * 0.2) < 12 && x > 20 && x < 180;
  check('ровная тень под проводом', (x) => (x < 90 ? 255 : x < 130 ? 110 : 0), wire, 4); check('мягкая тень под проводом', (x) => (x < 90 ? 255 : Math.max(0, 120 - (x - 90) * 3)), wire, 8);
  check('ровное полупрозрачное тело', (x, y) => (x - 100 - (y - 100) * 0.3 < 18 ? 190 : 0), disk(100, 100, 38), 3); check('край мягкостью 24 точки', (x) => Math.max(0, Math.min(255, (112 - x) * 255 / 24)), disk(104, 100, 34), 14);
}
console.log(`силуэт: форм ${shapes.length}, худшая — ${(worst * 100).toFixed(0)} % допустимого`);
if (wrong.length) { console.error('FAIL силуэт\n' + wrong.join('\n')); process.exit(1); }
console.log('ok: силуэт под удалением');
