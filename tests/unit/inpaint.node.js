// PatchMatch-заливка: дыра посреди полос заполняется полосами (а не серым пятном) и за разумное время.
const { inpaint } = require('../../core/inpaint.worker.js');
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
