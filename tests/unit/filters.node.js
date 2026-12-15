// Node-проверки библиотеки фильтров: количество, категории, корректность LUT, отсутствие клонов, .cube.
require('../../content/filters.js');
const F = globalThis.PXFilters;
let fails = 0; const ok = (c, m) => { if (!c) { fails++; console.log('FAIL', m); } };
ok(F.LIST.length >= 200, 'фильтров ' + F.LIST.length);
ok(F.CATEGORIES.length >= 12, 'категорий ' + F.CATEGORIES.length);
const names = new Set(F.LIST.map((f) => f.name)); ok(names.size === F.LIST.length, 'имена уникальны');
// тождественный рецепт = тождественный LUT
const id = F.bake(F.parse('')); let mx = 0; for (let b = 0; b < 33; b++) for (let g = 0; g < 33; g++) for (let r = 0; r < 33; r++) { const i = (g * 33 * 33 + b * 33 + r) * 4; mx = Math.max(mx, Math.abs(id[i] - Math.round(r / 32 * 255)), Math.abs(id[i + 1] - Math.round(g / 32 * 255)), Math.abs(id[i + 2] - Math.round(b / 32 * 255))); }
ok(mx === 0, 'тождественный LUT, макс ' + mx);
// отличие от оригинала и попарная непохожесть (выборка 7³)
const S = []; for (let a = 0; a < 7; a++) for (let b = 0; b < 7; b++) for (let c = 0; c < 7; c++) S.push([a / 6, b / 6, c / 6]);
const sig = F.LIST.map((f) => S.map((c) => F.apply(f.R, c)));
// расстояние по кубу цветов + «добавки» (зерно, виньетка), которые не входят в LUT
const ex = (f) => f ? [f.extras.grain, f.extras.vignette] : [0, 0];
const d = (x, y, fa, fb) => { let s = 0; for (let i = 0; i < x.length; i++) s += Math.abs(x[i][0] - y[i][0]) + Math.abs(x[i][1] - y[i][1]) + Math.abs(x[i][2] - y[i][2]); const a = ex(fa), b = ex(fb); return s / (x.length * 3) + (Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1])) * 0.04; };
const orig = S.map((c) => c.slice());
let minSelf = 1, minPair = 1, pair = '';
sig.forEach((s, i) => { minSelf = Math.min(minSelf, d(s, orig, F.LIST[i], null)); for (let j = i + 1; j < sig.length; j++) { const v = d(s, sig[j], F.LIST[i], F.LIST[j]); if (v < minPair) { minPair = v; pair = F.LIST[i].name + ' ~ ' + F.LIST[j].name; } } });
console.log(`фильтров ${F.LIST.length}, категорий ${F.CATEGORIES.length}; мин. отличие от оригинала ${(minSelf * 255).toFixed(1)}/255; мин. попарное ${(minPair * 255).toFixed(1)}/255 (${pair})`);
ok(minSelf * 255 >= 5, 'каждый фильтр заметно меняет картинку');
ok(minPair * 255 >= 3.5, 'нет клонов: ' + pair);
// .cube: размер 17, инверсия; DOMAIN; ошибки
const cube = (n, fn, extra = '') => { let s = `TITLE "тест"\nLUT_3D_SIZE ${n}\n${extra}`; for (let b = 0; b < n; b++) for (let g = 0; g < n; g++) for (let r = 0; r < n; r++) { const c = fn(r / (n - 1), g / (n - 1), b / (n - 1)); s += c.map((v) => v.toFixed(6)).join(' ') + '\n'; } return s; };
for (const n of [2, 17, 33, 65]) { const p = F.parseCube(cube(n, (r, g, b) => [1 - r, 1 - g, 1 - b])); const i = (0 * 33 * 33 + 0 * 33 + 0) * 4; ok(p.size === n && p.lut[i] === 255 && p.lut[i + 2] === 255, 'инверсия .cube ' + n); }
const pd = F.parseCube(cube(9, (r, g, b) => [r, g, b], 'DOMAIN_MIN 0 0 0\nDOMAIN_MAX 2 2 2\n')); ok(Math.abs(pd.lut[(0 + 0 + 32) * 4] - 128) <= 2, 'DOMAIN_MAX 2 → середина');
let threw = 0; for (const bad of ['LUT_3D_SIZE 3\n0 0 0\n', 'LUT_1D_SIZE 16\n', 'LUT_3D_SIZE 99\n']) { try { F.parseCube(bad); } catch (e) { threw++; } } ok(threw === 3, 'ошибки .cube распознаются');
if (fails) { console.log(fails + ' ошибок'); process.exit(1); } else console.log('ok: фильтры и .cube');
