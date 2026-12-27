// Эффекты на видеочипе (WebGL 2): те же операции, что BASE в effects.js, но шейдерами — на больших фото в десятки раз быстрее.
// Расчёт на процессоре (effects.js) остаётся эталоном и запасным путём: iPhone без WebGL 2, потеря контекста, нехватка
// видеопамяти, ошибка шейдера. Картинка совпадает с ним до округления (встроенные тесты сравнивают каждый эффект).
//
// run(J) → холст участка или null (тогда считает процессор). Свой холст и контекст, один на превью и экспорт:
// холст редактора (pipe.gl) эффекты не затирают. Каждый шаг рецепта — проход в текстуру RGBA8: округление до 8 бит между
// шагами — как у буферов на процессоре. Строка 0 текстуры — верх картинки, координаты — px участка (+ox, +oy — px кадра).
// Большой участок экспорта считается частями (S.area), чтобы не занимать видеопамять.
(function (root) {
  'use strict';
  const U = PX.U, FXE = PX.effects, X = FXE.X, BASE = FXE.BASE, MAPS = FXE.MAPS;
  const MIN_AREA = 1e5;            // кадр меньше (миниатюры) быстрее посчитать на процессоре: не ждём сборки шейдеров
  const AREA = 2600 * 2600;        // за один раз считаем не больше, px: превью (до 2560×2560) — целиком, большой участок экспорта — частями
  const KEEP = 64 * 1024 * 1024;   // свободных текстур держим не больше, байт
  const IDLE = 5000;               // мс без эффектов — отдать всю видеопамять
  const REST = 60000;              // мс — столько считает процессор, если видеочип не справился дважды
  const BLUR_R = 24;               // радиус всех проходов вместе, больше которого размытие считается на уменьшенной копии

  /* ===================== шейдеры ===================== */
  const VS = '#version 300 es\nin vec2 p; void main() { gl_Position = vec4(p, 0., 1.); }';
  const HEAD = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D; precision highp usampler2D;
uniform vec4 uO; uniform vec2 uF; // uO: ox, oy, unit; uF: размер кадра, px
const float C8 = 1. / 255., PI = 3.141592653589793;
float lum(vec3 c) { return dot(c, vec3(.299, .587, .114)); }
float sm(float a, float b, float x) { float d = b - a, t = clamp((x - a) / (d == 0. ? 1e-6 : d), 0., 1.); return t * t * (3. - 2. * t); }
float hash(int x, int y, int s) { uint h = uint(x) * 374761393u + uint(y) * 668265263u + uint(s + 1) * 982451653u; h = (h ^ (h >> 13)) * 1274126177u; h ^= h >> 16; return float(h) / 4294967296.; }
float vnoise(vec2 p, int s) {
  vec2 i = floor(p), f = p - i, w = f * f * (3. - 2. * f); ivec2 k = ivec2(i);
  float a = hash(k.x, k.y, s), b = hash(k.x + 1, k.y, s), c = hash(k.x, k.y + 1, s), d = hash(k.x + 1, k.y + 1, s);
  return a + (b - a) * w.x + (c - a) * w.y + (a - b - c + d) * w.x * w.y;
}
float fbm(vec2 p, int s, int n) { float t = 0., a = .5, f = 1., m = 0.; for (int i = 0; i < n; i++) { t += a * vnoise(p * f, s + i * 17); m += a; a *= .5; f *= 2.03; } return t / m; }
`;
  const PIC = `uniform sampler2D tA, tB; uniform int iLow; out vec4 o;
ivec2 px() { return ivec2(gl_FragCoord.xy); }
vec3 at(ivec2 p) { return texelFetch(tA, clamp(p, ivec2(0), textureSize(tA, 0) - 1), 0).rgb; }
vec2 q8(vec2 f) { return (floor(f * 256. + .5) + .25) / 256.; } // доля пикселя с точностью видеочипа и запасом до соседнего шага: в разных тайлах она выходит одной и той же
vec3 bl(vec2 p) { vec2 i = floor(p); return textureLod(tA, (i + .5 + q8(p - i)) / vec2(textureSize(tA, 0)), 0.).rgb; } // билинейно: центр пикселя i — в i, за краем — крайний пиксель
vec3 r8(vec3 c) { return roundEven(floor(c * 16320. + .5) / 64.) * C8; } // до уровня 0..255, ровно половина — к чётному, как Uint8ClampedArray
vec3 r10(vec3 c) { return (floor(c * 1023. + .5) + .25) / 1023.; } // то же для 10 бит; четверть шага — запас: часть видеочипов при записи отбрасывает хвост числа
vec3 two(vec2 X) { return iLow == 1 ? textureLod(tB, (X + .5) / uF, 0.).rgb : texelFetch(tB, px(), 0).rgb; } // второй слой: общая уменьшенная копия или буфер участка
`;
  // «поточечные» операции: f(цвет, целые координаты кадра) → цвет
  const PT = 'void main() { ivec2 p = px(); o = vec4(f(texelFetch(tA, p, 0).rgb, uO.xy + vec2(p)), 1.); }';
  const F = (u, body) => u + '\nvec3 f(vec3 c, vec2 X) { ' + body + ' }\n' + PT;
  const LG = 'float g(ivec2 p) { return lum(at(p)); }\n';
  // уровень k из L в шкале 0..255 с округлением как у Uint8ClampedArray (половина — к чётному): второй такой же эффект в стопке видит те же числа
  const LV = 'vec3 lv(vec3 k, float L) { ivec3 n = ivec3(k + .5) * 255, d = ivec3(int(L + .5)), q = n / d, r = (n - q * d) * 2; return vec3(q + ivec3(greaterThan(r, d)) + ivec3(equal(r, d)) * (q & 1)) * C8; }\n';
  const SH = {
    copy: F('', 'return c;'),
    mat: F('uniform vec4 uA, uB, uC;', 'vec4 q = vec4(c, 1.); return vec3(dot(uA, q), dot(uB, q), dot(uC, q));'),
    sat: F('uniform float uK;', 'float l = lum(c); return l + (c - l) * uK;'),
    bc: F('uniform float uB, uC;', 'return (c - 128. * C8) * uC + 128. * C8 + uB;'),
    gray: F('', 'return vec3(lum(c));'),
    invert: F('', 'return 1. - c;'),
    chan: F('uniform vec3 uL, uG, uH;', 'return uL + (uH - uL) * pow(max(c, vec3(1e-7)), uG);'),
    colorize: F('uniform vec3 uC;', 'float l = lum(c); return min(vec3(1.), uC * l * 1.2 + max(0., l - .8));'),
    duo: F('uniform vec3 uA, uB; uniform float uK;', 'return c * (1. - uK) + (uA + (uB - uA) * lum(c)) * uK;'),
    tri: F('uniform vec3 uA, uB, uC; uniform float uK;', 'float t = lum(c); return c * (1. - uK) + (t < .5 ? uA + (uB - uA) * t * 2. : uB + (uC - uB) * (t * 2. - 1.)) * uK;'),
    poster: F(LV + 'uniform float uN;', 'return lv(floor(c * uN + .5), uN);'),
    thr: F('uniform vec2 uT;', 'return c * sm(uT.x, uT.y, lum(c));'),
    // 3D LUT фильтра (атлас N·N × N: строка — зелёный, столбец — синий·N + красный) и его добавки: выцветание, виньетка, зерно
    lut: F(`uniform sampler2D tL; uniform float uN; uniform vec4 uE;
vec3 T(ivec3 i) { return texelFetch(tL, ivec2(i.b * int(uN) + i.r, i.g), 0).rgb; }`, `
  vec3 q = c * (uN - 1.), i0 = min(vec3(uN - 2.), floor(q)), d = q - i0; ivec3 a = ivec3(i0); ivec2 e = ivec2(1, 0);
  vec3 c00 = mix(T(a), T(a + e.xyy), d.r), c10 = mix(T(a + e.yxy), T(a + e.xxy), d.r), c01 = mix(T(a + e.yyx), T(a + e.xyx), d.r), c11 = mix(T(a + e.yxx), T(a + e.xxx), d.r);
  vec3 r = mix(mix(c00, c10, d.g), mix(c01, c11, d.g), d.b); vec2 Q = X + .5;
  if (uE.x > 0.) r = r * (1. - uE.x * .25) + uE.x * .1;
  if (uE.y > 0.) r *= 1. - uE.y * .85 * sm(.15, .3, length(Q / uF - .5) * 1.45);
  if (uE.z > 0.) { vec2 g = Q * uE.w; float n = (vnoise(g, 3) - .5) * .75 + (hash(int(g.x), int(g.y), 7) - .5) * .25; r += n * uE.z * .34 * (1. - .55 * sm(.55, 1., lum(r))); }
  return r;`),
    // смешение двух слоёв: iSwap = 0 — под ⊕ текущий сверху «from» (over), 1 — под «from» сверху текущий (blend)
    two: F(`uniform int iM, iSwap; uniform float uK;
vec3 soft(vec3 A, vec3 B) { vec3 lo = A - (1. - 2. * B) * A * (1. - A), D = mix(sqrt(A), ((16. * A - 12.) * A + 4.) * A, vec3(lessThan(A, vec3(.25)))); return mix(A + (2. * B - 1.) * (D - A), lo, vec3(lessThan(B, vec3(.5)))); }
vec3 md(vec3 a, vec3 b) {
  if (iM == 1) return 1. - (1. - a) * (1. - b); if (iM == 2) return a * b; if (iM == 3) return min(vec3(1.), a + b);
  if (iM == 4) return mix(1. - 2. * (1. - a) * (1. - b), 2. * a * b, vec3(lessThan(a, vec3(127.5 * C8)))); if (iM == 5) return soft(a, b);
  if (iM == 6) return max(a, b); if (iM == 7) return min(a, b); if (iM == 8) return abs(a - b); return b;
}`, 'vec3 s = two(X), a = iSwap == 1 ? s : c, b = iSwap == 1 ? c : s; return a + (md(a, b) - a) * uK;'),
    // усреднение вдоль направления (lineAvg): iKind 0 — постоянное, 1 — зум к точке, 2 — вращение, 3 — поле шума
    line: `uniform int iKind, iN, iSeed; uniform float uS, uSc, uRn; uniform vec4 uV;
vec2 dir(vec2 X) {
  if (iKind == 1) return (uV.xy - X) * uV.z; if (iKind == 2) return vec2(uV.y - X.y, X.x - uV.x) * uV.z;
  if (iKind == 3) { float a = uV.x + (fbm(X * uSc, iSeed, 3) - .5) * PI * 4. * uRn; return vec2(cos(a), sin(a)) * uV.z; }
  return uV.xy;
}
void main() { vec2 p = gl_FragCoord.xy - .5, v = dir(uO.xy + p); vec3 s = vec3(0.); float n = float(iN); for (int k = 0; k < iN; k++) s += bl(p + v * (((float(k) + .5) / n - .5) * uS)); o = vec4(s / n, 1.); }`,
    acc: F('uniform float uK;', 'return min(vec3(1.), c * uK + texelFetch(tB, px(), 0).rgb * 1.6);'),
    jitter: 'uniform vec2 v2_off[4]; void main() { vec3 s = vec3(0.); for (int k = 0; k < 4; k++) s += at(px() + ivec2(v2_off[k])); o = vec4(s / 4., 1.); }',
    edges: LG + 'uniform int iSt; uniform float uK; void main() { ivec2 p = px(), e = ivec2(iSt, 0); o = vec4(vec3(min(1., length(vec2(g(p + e) - g(p - e), g(p + e.yx) - g(p - e.yx))) * uK)), 1.); }',
    emboss: LG + 'uniform int iSt; uniform float uK; void main() { ivec2 p = px(); o = vec4(at(p) + (g(p - iSt) - g(p + iSt)) * uK, 1.); }',
    neg: F('', 'return vec3(1. - lum(c));'),
    sketch: F('', 'float l = floor(lum(c) * 255. + .5) * C8; return vec3(min(1., l / (256. * C8 - texelFetch(tB, px(), 0).r)));'),
    cartoon: LG + LV + `uniform int iSt; uniform float uLv, uTh, uEd;
void main() { ivec2 p = px(), e = ivec2(iSt, 0); float k = abs(g(p + e) - g(p - e)) + abs(g(p + e.yx) - g(p - e.yx)) > uTh ? uEd : 1.; vec3 q = floor(at(p) * uLv + .5); o = vec4(k == 1. ? lv(q, uLv) : q / uLv * k, 1.); }`,
    /* --- размытие: проход box по одной оси; uC — границы кадра в текстуре, за ними повторяется край --- */
    conv: 'uniform vec2 v2_k[16], uD; uniform vec4 uC; uniform int iN; void main() { vec2 q = gl_FragCoord.xy / vec2(textureSize(tA, 0)); vec3 s = textureLod(tA, q, 0.).rgb * v2_k[0].y; for (int i = 1; i < iN; i++) { vec2 d = uD * v2_k[i].x; s += (textureLod(tA, clamp(q + d, uC.xy, uC.zw), 0.).rgb + textureLod(tA, clamp(q - d, uC.xy, uC.zw), 0.).rgb) * v2_k[i].y; } o = vec4(s, 1.); }',
    half: 'uniform vec2 uQ; void main() { o = vec4(textureLod(tA, (gl_FragCoord.xy * 2. + uQ + .25 / 256.) / vec2(textureSize(tA, 0)), 0.).rgb, 1.); }', // среднее 2×2
    // подъём с уменьшенной копии: кубический B-сплайн четырьмя билинейными выборками
    up: `uniform vec3 uQ; void main() {
  vec2 S = vec2(textureSize(tA, 0)), q = (uO.xy + gl_FragCoord.xy) / uQ.z - uQ.xy - .5, i = floor(q), f = q - i, f2 = f * f, f3 = f2 * f;
  vec2 w0 = (1. - 3. * f + 3. * f2 - f3) / 6., w1 = (4. - 6. * f2 + 3. * f3) / 6., w3 = f3 / 6., g0 = w0 + w1, g1 = 1. - g0, a = (i - .5 + q8(w1 / g0)) / S, b = (i + 1.5 + q8(w3 / g1)) / S;
  o = vec4((textureLod(tA, a, 0.).rgb * g0.x + textureLod(tA, vec2(b.x, a.y), 0.).rgb * g1.x) * g0.y + (textureLod(tA, vec2(a.x, b.y), 0.).rgb * g0.x + textureLod(tA, b, 0.).rgb * g1.x) * g1.y, 1.);
}`,
    /* --- сетки, привязанные к кадру --- */
    cells: `uniform sampler2D tC; uniform ivec4 iC; uniform int iSeed, iVor; uniform vec4 uG, uE; // uG: клетка px, 1/клетка; uE: шов (<0 — нет), объём, сетка, грани
void main() {
  vec2 Q = uO.xy + gl_FragCoord.xy; ivec2 k; float m = 1., add = 0.;
  if (iVor == 1) {
    ivec2 c0 = ivec2(floor(Q * uG.zw)); float best = 1e18, sec = 1e18;
    for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
      ivec2 g = c0 + ivec2(i, j); vec2 d = (vec2(g) + .15 + .7 * vec2(hash(g.x, g.y, iSeed), hash(g.x, g.y, iSeed + 4))) * uG.xy - Q; float dd = dot(d, d);
      if (dd < best) { sec = best; best = dd; k = g; } else if (dd < sec) sec = dd;
    }
    if (uE.w > 0.) m = 1. - uE.w * (1. - sm(0., uG.x * .08, sqrt(sec) - sqrt(best)));
  } else {
    vec2 q = Q * uG.zw, i = floor(q), f = q - i, e = min(f, 1. - f); k = ivec2(i);
    if (uE.x >= 0.) { float s = sm(uE.x * .25, uE.x * .25 + .04, min(e.x, e.y)); m = (1. + uE.y * (.12 * (.5 - f.y) + .06 * (.5 - f.x))) * s; add = 46. * C8 * (1. - s); }
    if (uE.z > 0.) m *= 1. - uE.z * .75 * (1. - sm(0., max(1., uG.x * .06), min(e.x * uG.x, e.y * uG.y)));
  }
  o = vec4(texelFetch(tC, clamp(k - iC.xy, ivec2(0), iC.zw - 1), 0).rgb * C8 * m + add, 1.);
}`,
    halftone: F('uniform float uCs, uCol; uniform vec2 uR;', `
  vec2 Q = X + .5, a = vec2(dot(Q, uR), Q.y * uR.x - Q.x * uR.y), b = (floor(a / uCs + 1e-4) + .5) * uCs, C = vec2(b.x * uR.x - b.y * uR.y, b.x * uR.y + b.y * uR.x);
  vec3 q = bl(C - uO.xy - .5); float r = uCs * .62 * sqrt(max(0., 1. - lum(q))), k = sm(r + .7, r - .7, distance(a, b));
  return uCol > 0. ? 1. - (1. - q * .85) * k : vec3(1. - k + 20. * C8 * k);`),
    engrave: F('uniform float uP, uK; uniform vec2 uR;', `
  float w = .5 + .5 * cos(fract(dot(X, uR) / uP) * PI * 2.), m = sm(w - .12, w + .12, 1. - lum(c)) * uK;
  return c * (1. - uK) + mix(vec3(244., 236., 220.), vec3(40., 28., 18.), m) * C8 * uK;`),
    paper: F('uniform float uK, uSc;', 'float k = 1. - uK * .22 * fbm(X * uSc, 41, 3); return c * k * vec3(1., .995, .98);'),
    popcolor: F('uniform vec3 v3_p[8]; uniform float uK, uN;', 'int i = ((X.x >= uF.x / 2. ? 1 : 0) + (X.y >= uF.y / 2. ? 2 : 0)) * 2; float t = floor(lum(c) * uN + .5) / uN; return c * (1. - uK) + (v3_p[i] + (v3_p[i + 1] - v3_p[i]) * t) * uK;'),
    /* --- глитч --- */
    rgbshift: F('uniform vec2 uD;', 'vec2 p = vec2(px()); return vec3(bl(p + uD).r, c.g, bl(p - uD).b);'),
    prism: F('uniform float uK;', 'vec2 C = uF / 2., d = X - C; return vec3(bl(C + d * (1. - uK) - uO.xy).r, c.g, bl(C + d * (1. + uK) - uO.xy).b);'),
    rainbow: F('uniform vec2 uR; uniform float uK;', 'float t = dot(X - uF / 2., uR) / length(uF) + .5, q = (t - .55) / .12, b = exp(-q * q) * uK; vec3 h = clamp(abs(mod(t * 9. + vec3(0., 4., 2.), 6.) - 3.) - 1., 0., 1.); return 1. - (1. - c) * (1. - h * b);'),
    rows: F('uniform sampler2D tR;', 'ivec2 p = px(); float d = texelFetch(tR, ivec2(p.y, 0), 0).r; return d == 0. ? c : bl(vec2(float(p.x) - d, p.y));'), // сдвиг строк: таблица «строка → сдвиг»
    stripes: F('uniform sampler2D tR; uniform float uK;', `
  float k = texelFetch(tR, ivec2(px().y, 0), 0).r; if (k < 0.) return c;
  return c * (1. - uK) + (k < .5 ? 1. - c : k < 1.5 ? c.brg : k < 2.5 ? c * vec3(1.4, 0., 1.4) + vec3(0., c.g * .3, 0.) : vec3(c.g * .3, c.g * 1.3, c.b * .4)) * uK;`),
    blocks: F('uniform sampler2D tG; uniform float uN, uM; uniform int iSeed;', `
  ivec2 g = ivec2(texelFetch(tG, ivec2(px().x, 0), 0).r, texelFetch(tG, ivec2(px().y, 1), 0).r); if (hash(g.x, g.y, iSeed) > uN) return c;
  return bl(vec2(px()) + (vec2(hash(g.x, g.y, iSeed + 1), hash(g.x, g.y, iSeed + 2)) - .5) * vec2(2., 1.) * uM);`),
    scan: F('uniform float uP, uK;', 'return c * (1. - uK * (.5 + .5 * cos(fract(X.y / uP) * PI * 2.)));'),
    rgbmask: F('uniform float uP, uK;', 'float k = floor(mod(X.x / uP * 3. + 1e-4, 3.)); return c * mix(vec3(1. - uK), vec3(1.), vec3(equal(vec3(k), vec3(0., 1., 2.))));'),
    noise: F('uniform float uC, uK, uMono;', 'vec2 q = X / uC; return c + (uMono > 0. ? vec3(vnoise(q, 3) - .5) : vec3(vnoise(q, 3), vnoise(q, 10), vnoise(q, 17)) - .5) * uK * 2.;'),
    vig: F('uniform vec3 uC; uniform vec4 uV;', 'float A = uF.x / uF.y, d = length(((X + .5) / uF - .5) * vec2(max(1., A), max(1., 1. / A))) * 1.414; return c + (uC - c) * sm(uV.x, uV.x + uV.y, d) * uV.z;'),
    /* --- смешение со «слоем» low и маски по форме --- */
    tiltmix: F('uniform vec3 uV;', 'return c + (two(X) - c) * sm(uV.y, uV.y + uV.z, abs((X.y + .5) / uF.y - uV.x));'),
    radialmix: F('uniform vec4 uV;', 'float A = uF.x / uF.y, d = length(((X + .5) / uF - uV.xy) * vec2(max(1., A), max(1., 1. / A))); return c + (two(X) - c) * sm(uV.z, uV.z + uV.w, d);'),
    person: F('uniform sampler2D tM; uniform ivec2 iOff; uniform vec2 uV;', 'float m = texelFetch(tM, px() + iOff, 0).r; return c + (two(X) - c) * (uV.x > 0. ? 1. - m : m) * uV.y;'), // uV.x = 1 — слой вне человека, 0 — на человеке
    dualframe: F('uniform vec4 uR; uniform vec3 uS;', `
  vec2 q = abs(X + .5 - uR.xy) - uR.zw; float d = length(max(q, 0.)) + min(max(q.x, q.y), 0.) - uS.x, m = clamp(.5 - d, 0., 1.);
  return two(X) * (d > 0. ? 1. - uS.z * .55 * (1. - sm(0., uS.y, d - uS.y * .3)) : 1.) * (1. - m) + c * m;`),
    fog: F('uniform float uK, uH, uSc;', `
  float n = fbm(X * uSc * vec2(1., 1.6), 77, 4), v = sm(1. - uH - .35, 1. - uH + .45, X.y / uF.y), m = min(1., uK * (.25 + .75 * n) * (.35 + .65 * v) * 1.3);
  return c + (vec3(222., 228., 234.) * C8 * .7 + two(X) * .3 - c) * m;`),
    frost: F('uniform float uK, uW, uSc;', `
  float d = min(min(X.x, X.y), min(uF.x - X.x, uF.y - X.y)) / min(uF.x, uF.y), n = fbm(X * uSc, 19, 5), r = pow(1. - abs(2. * fbm(X * uSc * 2.3, 29, 4) - 1.), 4.);
  float e = 1. - sm(.02 * uW, (.12 + .18 * n) * uW, d), m = min(1., e * (.45 + r * .9)) * uK; return 1. - (1. - c) * (1. - vec3(225., 238., 255.) * C8 * m);`),
    blinds: F('uniform vec2 uR; uniform float uP, uSf, uK;', 'float s = .5 + .5 * sin(fract(dot(X, uR) / uP) * PI * 2.), l = sm(.5 - uSf, .5 + uSf, s); return c * (1. - uK * .55 * (1. - l)) + uK * l * vec3(26., 16., 0.) * C8;'),
    border8: F('uniform float uK;', 'vec2 Q = X + .5, e = min(Q, uF - Q) / min(uF.x, uF.y); return c * (1. - sm(-.01, .012, length(max(vec2(0.), .06 - e)) - .025) * uK);'),
    /* --- пиксели из другого места кадра (MAPS в effects.js) --- */
    pull: `uniform int iMap; uniform vec4 uP; uniform vec3 uR; // uR: масштаб буфера, его x, y
bool map(vec2 t, float A, out vec2 q) {
  vec2 d = t - .5;
  if (iMap == 0) q = vec2((t.x > .5 ? 1. - t.x : t.x) + uP.x, t.y); else if (iMap == 1) q = vec2((t.x < .5 ? 1. - t.x : t.x) - uP.x, t.y);
  else if (iMap == 2) q = vec2(t.x, (t.y > .5 ? 1. - t.y : t.y) + uP.x); else if (iMap == 3) q = vec2(t.x, (t.y < .5 ? 1. - t.y : t.y) - uP.x);
  else if (iMap == 4) q = .5 + d / uP.x;
  else if (iMap == 5) { q = .5 + d / uP.x; return all(greaterThanEqual(q, vec2(-.01))) && all(lessThanEqual(q, vec2(1.01))); }
  else if (iMap == 6) q = fract(t * 2.);
  else if (iMap == 7) q = vec2(.58 - d.x / uP.x, .46 + d.y / uP.x);
  else if (iMap == 8) {
    float r = length(d * vec2(A, 1.)), g = PI / uP.x, a = mod(atan(d.y, r == 0. ? 1. : d.x * A) + uP.y, 2. * g); if (a > g) a = 2. * g - a;
    q = .5 + r * vec2(cos(a - uP.y) / A, sin(a - uP.y)); vec2 z = q; q = mix(q, -z, vec2(lessThan(z, vec2(0.)))); q = mix(q, 2. - z, vec2(greaterThan(z, vec2(1.)))); // одно отражение, как в MAPS
  }
  else if (iMap == 9) { vec2 c = uP.yz, v = (t - c) * vec2(A, 1.); float R = .5 * length(vec2(A, 1.)), r = length(v) / R; q = c + v * (1. - uP.x * (1. - r * r)) / vec2(A, 1.); }
  else { vec2 v = d * vec2(A, 1.); float R = uP.y * min(A, 1.), r = length(v); q = t; if (r < R && r >= 1e-9) { float s = r / R, k = atan(s, sqrt(max(0., 1. - s * s))) * 2. / PI / s; q = .5 + v * (1. + (k - 1.) * uP.x) / vec2(A, 1.); } }
  return true;
}
void main() { vec2 q; if (!map((uO.xy + gl_FragCoord.xy) / uF, uF.x / uF.y, q)) { o = vec4(0., 0., 0., 1.); return; } o = vec4(bl(q * uF * uR.x - .5 - uR.yz), 1.); }`,
    // вывод на холст: вес шага × маска-кисть, прозрачность — как у входа; строки холста идут снизу вверх
    fin: `uniform sampler2D tM; uniform ivec2 iOff; uniform vec4 uM; // вес, есть вход, есть маска, высота холста
void main() {
  ivec2 p = ivec2(gl_FragCoord.x, uM.w - gl_FragCoord.y); vec3 c = texelFetch(tA, p, 0).rgb; float a = 1.;
  if (uM.y > 0.) { vec4 i = texelFetch(tB, p, 0); float m = uM.x * (uM.z > 0. ? texelFetch(tM, p + iOff, 0).r : 1.); if (m < 1.) c = i.rgb + (c - i.rgb) * m; a = i.a; }
  o = vec4(c * a, a);
}`,
  };
  // Пыль и царапины: каждая — прямоугольник, смешанный с картинкой по порядку (как put() в effects.js)
  const DUST_VS = `#version 300 es
in vec2 p; in vec4 qA, qB, qC; in float qD; uniform vec2 uWH; flat out vec4 vA, vB, vC; flat out float vD;
void main() { vA = qA; vB = qB; vC = qC; vD = qD; gl_Position = vec4((qA.xy + p * qA.zw) / uWH * 2. - 1., 0., 1.); }`;
  const DUST_FS = `flat in vec4 vA, vB, vC; flat in float vD; out vec4 o;
void main() {
  vec2 d = gl_FragCoord.xy - vA.xy; float a;
  if (vD > 0.) { // царапина: vB — длина, наклон, изгиб, полутолщина
    float t = d.y / vB.x; if (abs(t) > .5) discard;
    a = sm(0., .06, .5 - abs(t)) * (.45 + .55 * vnoise(vec2(t * 18., .5), int(vD))) * clamp(vB.w + .5 - abs(d.x - d.y * vB.y - (1. - 4. * t * t) * vB.z), 0., 1.);
  } else { vec2 q = vec2(dot(d, vB.zw), d.y * vB.z - d.x * vB.w); a = clamp(.5 - (length(q / vB.xy) - 1.) * max(.5, vB.y), 0., 1.); } // пятнышко: радиусы, cos, sin
  if (a <= 0.) discard; o = vec4(vC.rgb, vC.a * a);
}`;
  // Проход box целыми числами: суммы по строке, затем по столбцу и деление с округлением (окно нечётное — ровно половины не бывает).
  // Кувахара: точные целочисленные суммы по окну (r+1)² удвоением окна; a — суммы R, G, B и яркости, b — её квадратов.
  // Разброс яркости считается от яркости самой точки: числа маленькие, float32 их не портит, и выбирается та же четверть, что на процессоре
  const KW_OUT = 'layout(location = 0) out uvec4 a; layout(location = 1) out uvec4 b;\n';
  const KW = {
    boxH: `uniform sampler2D tA; uniform int iR; out uvec4 o;
void main() { ivec2 p = ivec2(gl_FragCoord.xy); int m = textureSize(tA, 0).x - 1; uvec3 s = uvec3(0u); for (int i = -iR; i <= iR; i++) s += uvec3(texelFetch(tA, ivec2(clamp(p.x + i, 0, m), p.y), 0).rgb * 255. + .5); o = uvec4(s, 0u); }`,
    boxV: `uniform usampler2D sA; uniform int iR; out vec4 o;
void main() { ivec2 p = ivec2(gl_FragCoord.xy); int m = textureSize(sA, 0).y - 1; uvec3 s = uvec3(0u); for (int i = -iR; i <= iR; i++) s += texelFetch(sA, ivec2(p.x, clamp(p.y + i, 0, m)), 0).rgb; uint d = uint((2 * iR + 1) * (2 * iR + 1)); o = vec4(vec3((s * 2u + d) / (2u * d)) * C8, 1.); }`,
    kw0: KW_OUT + `uniform sampler2D tA; uniform ivec2 iOff; uniform float uS;
void main() { ivec2 p = ivec2(gl_FragCoord.xy) + iOff, s = textureSize(tA, 0); if (p.x < 0 || p.y < 0 || p.x >= s.x || p.y >= s.y) { a = uvec4(0u); b = uvec4(0u); return; }
  vec3 c = floor(texelFetch(tA, p, 0).rgb * 255. + .5); uint l = uint(lum(c) * uS + .5); a = uvec4(uvec3(c), l); b = uvec4(l * l, 0u, 0u, 0u); }`,
    kwS: KW_OUT + `uniform usampler2D sA, sB, fA, fB; uniform ivec2 iM; uniform ivec3 iE; // сдвиг на m; сдвиг на 2m и есть ли добавка
uvec4 g(usampler2D t, ivec2 p) { ivec2 s = textureSize(t, 0); return p.x < s.x && p.y < s.y ? texelFetch(t, p, 0) : uvec4(0u); }
void main() { ivec2 p = ivec2(gl_FragCoord.xy); a = g(sA, p) + g(sA, p + iM); b = g(sB, p) + g(sB, p + iM); if (iE.z == 1) { a += g(fA, p + iE.xy); b += g(fB, p + iE.xy); } }`,
    kwF: `uniform sampler2D tA; uniform usampler2D sA, sB; uniform ivec4 iW; uniform int iR; uniform float uS; out vec4 o; // iW: размер участка, начало полосы сумм
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy); float best = 1e18; vec3 c = vec3(0.); uint e = uint(lum(floor(texelFetch(tA, p, 0).rgb * 255. + .5)) * uS + .5);
  for (int q = 0; q < 4; q++) {
    ivec2 s = p - ivec2((q & 1) == 1 ? 0 : iR, (q & 2) == 2 ? 0 : iR), n2 = min(iW.xy, s + iR + 1) - max(ivec2(0), s); float n = float(n2.x * n2.y);
    uvec4 A = texelFetch(sA, s - ivec2(-iR, iW.w), 0); uint N = uint(n2.x * n2.y), B = texelFetch(sB, s - ivec2(-iR, iW.w), 0).r; // суммы (l − e) и (l − e)²: переполнение по пути не мешает — результат в 32 бита влезает
    float m = float(int(A.a - N * e)) / n, v = float(B - 2u * e * A.a + N * e * e) / n - m * m;
    if (v < best) { best = v; c = vec3(A.rgb) / n; }
  }
  o = vec4(c * C8, 1.);
}`,
  };
  const MODE = { normal: 0, screen: 1, multiply: 2, add: 3, overlay: 4, soft: 5, lighten: 6, darken: 7, diff: 8 };
  const MAPN = { mirrorL: 0, mirrorR: 1, mirrorT: 2, mirrorB: 3, zoom: 4, shrink: 5, quad: 6, dbl: 7, kaleido: 8, fisheye: 9, sphere: 10 };
  const CANVAS = new Set(['particles', 'leak', 'flare', 'label', 'ascii']); // рисуются средствами canvas, как и раньше
  const rad = (a) => (a * Math.PI) / 180, R = X.R, col = (h) => X.hex(h).map((v) => v / 255);
  const nz = (v, d) => (v == null ? d : v);

  /* ===================== движок ===================== */
  // Картинка в работе: T = {t, w, h, f, n} — текстура со счётчиком владельцев — или {cv, own} — холст, ещё не загруженный в текстуру
  class Fx {
    constructor() {
      this.c = document.createElement('canvas'); this.c.width = this.c.height = 1;
      this.gl = this.c.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, preserveDrawingBuffer: false });
      if (!this.gl) throw new Error('нет WebGL 2');
      this.c.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.isLost(); });
      this.c.addEventListener('webglcontextrestored', () => { this.init(); this.lostAt = 0; });
      this.lostAt = 0; this.init();
    }
    isLost() { if (!this.lostAt && this.gl.isContextLost()) this.lostAt = performance.now(); return !!this.lostAt; }
    init() {
      const gl = this.gl; this.P = {}; this.all = new Set(); this.pool = []; this.lows = new Map(); this.held = []; this.depth = 0; this.cur = null; this.maxTex = gl.getParameter(gl.MAX_TEXTURE_SIZE);
      this.fb = gl.createFramebuffer(); this.fb2 = gl.createFramebuffer();
      this.quad = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, this.quad); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      gl.disable(gl.DITHER); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    }
    prog(name) {
      if (this.P[name]) return this.P[name];
      const gl = this.gl, dust = name === 'dust', fs = HEAD + (dust ? DUST_FS : KW[name] || PIC + SH[name].replace('void main()', 'void draw()') + `\nvoid main() { draw(); o.rgb = ${name === 'half' || name === 'conv' ? 'r10' : 'r8'}(o.rgb); }`);
      const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
      const pr = gl.createProgram(), a = sh(gl.VERTEX_SHADER, dust ? DUST_VS : VS), b = sh(gl.FRAGMENT_SHADER, fs);
      gl.attachShader(pr, a); gl.attachShader(pr, b); gl.bindAttribLocation(pr, 0, 'p');
      if (dust) ['qA', 'qB', 'qC', 'qD'].forEach((n, i) => gl.bindAttribLocation(pr, i + 1, n));
      gl.linkProgram(pr);
      if (!gl.getProgramParameter(pr, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(name + ': ' + (gl.getShaderInfoLog(b) || gl.getShaderInfoLog(a) || gl.getProgramInfoLog(pr)));
      gl.deleteShader(a); gl.deleteShader(b); pr.u = {}; return (this.P[name] = pr);
    }
    /* --- текстуры: запас для повторного использования --- */
    fmt(f) { const gl = this.gl; return { rgba8: [gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, 4], rgb10: [gl.RGB10_A2, gl.RGBA, gl.UNSIGNED_INT_2_10_10_10_REV, 4], u2: [gl.RGBA16UI, gl.RGBA_INTEGER, gl.UNSIGNED_SHORT, 8], u4: [gl.RGBA32UI, gl.RGBA_INTEGER, gl.UNSIGNED_INT, 16], u1: [gl.R32UI, gl.RED_INTEGER, gl.UNSIGNED_INT, 4], r8: [gl.R8, gl.RED, gl.UNSIGNED_BYTE, 1], f1: [gl.R32F, gl.RED, gl.FLOAT, 4], f4: [gl.RGBA32F, gl.RGBA, gl.FLOAT, 16] }[f]; }
    take(w, h, f = 'rgba8', data) {
      const gl = this.gl, F4 = this.fmt(f), i = this.pool.findIndex((t) => t.w === w && t.h === h && t.f === f);
      let T = i >= 0 ? this.pool.splice(i, 1)[0] : null;
      if (T) { T.n = 1; if (data) { gl.bindTexture(gl.TEXTURE_2D, T.t); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, w, h, F4[1], F4[2], data); } return T; }
      T = { t: gl.createTexture(), w, h, f, n: 1, b: w * h * F4[3] }; this.all.add(T); gl.bindTexture(gl.TEXTURE_2D, T.t);
      const lin = f === 'rgba8' || f === 'rgb10' ? gl.LINEAR : gl.NEAREST;
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, lin); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, lin);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texImage2D(gl.TEXTURE_2D, 0, F4[0], w, h, 0, F4[1], F4[2], data || null);
      return T;
    }
    upload(c) { const gl = this.gl, T = this.take(c.width, c.height); gl.bindTexture(gl.TEXTURE_2D, T.t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, c); return T; }
    // Текстура холста, который конвейер хранит у себя и не меняет (c.keep: вход шага в превью, общая копия кадра), — две последние
    // остаются загруженными: ползунок тянут на одной и той же картинке. Остальные холсты загружаются на один раз.
    hold(c) {
      if (!c.keep) return this.upload(c);
      const i = this.held.findIndex((v) => v.c === c), v = i >= 0 ? this.held.splice(i, 1)[0] : { c, T: this.upload(c) };
      this.held.push(v); while (this.held.length > 2) this.rel(this.held.shift().T);
      v.T.n++; return v.T;
    }
    rel(T) {
      if (!T) return; if (T.cv) { if (T.own) T.cv.width = 0; return; }
      if (--T.n > 0) return; this.pool.push(T);
      let s = 0; for (let i = this.pool.length - 1; i >= 0; i--) { s += this.pool[i].b; if (s > KEEP) { this.gl.deleteTexture(this.pool[i].t); this.all.delete(this.pool[i]); this.pool.splice(i, 1); } }
    }
    free() { // отдать всю видеопамять: после простоя и после ошибки
      const gl = this.gl; gl.deleteFramebuffer(this.fb); gl.deleteFramebuffer(this.fb2); this.fb = gl.createFramebuffer(); this.fb2 = gl.createFramebuffer(); // иначе текстура последнего прохода живёт, пока привязана
      for (const T of this.all) gl.deleteTexture(T.t);
      this.all.clear(); this.pool = []; this.lows.clear(); this.held = []; this.c.width = this.c.height = 1;
    }
    // Сколько раз каждую текстуру держит внешний расчёт (без запаса): столько же должно остаться, если вложенный прервётся на полпути
    owned() { const m = new Map(); for (const T of this.all) m.set(T, T.n); for (const v of [...this.lows.values(), ...this.held]) m.set(v.T, m.get(v.T) - 1); return m; }
    // Ошибка посреди расчёта: всё, что лежит про запас, под подозрением — выбросить. То, чем занят внешний эффект (had), останется у него
    purge(had) {
      const gl = this.gl; for (const v of this.lows.values()) this.rel(v.T); this.lows.clear(); for (const v of this.held) this.rel(v.T); this.held = [];
      for (const T of this.pool) { gl.deleteTexture(T.t); this.all.delete(T); } this.pool = [];
      if (had) for (const T of this.all) { const n = had.get(T); if (n) T.n = n; else { gl.deleteTexture(T.t); this.all.delete(T); } }
    }
    // Ошибки WebGL с прошлой проверки; заодно — обычное состояние, если проход прервался на полпути
    errors() {
      const gl = this.gl, a = []; for (let g; a.length < 6 && (g = gl.getError());) a.push(g);
      gl.bindVertexArray(null); gl.disable(gl.BLEND); gl.disable(gl.SCISSOR_TEST); return a.length ? 'WebGL ' + a.join() : '';
    }
    /* --- проход --- */
    use(name, tex, uni, o) {
      const gl = this.gl, pr = this.prog(name); gl.useProgram(pr);
      const loc = (n) => (n in pr.u ? pr.u[n] : (pr.u[n] = gl.getUniformLocation(pr, n)));
      let i = 0; for (const n in tex) {
        const l = loc(n); if (!l) continue;
        if (!tex[n]) { gl.uniform1i(l, 0); continue; } // не нужен шейдеру, но должен смотреть на обычную текстуру: блок 0 — всегда tA
        gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, tex[n].t); gl.uniform1i(l, i++);
      }
      gl.activeTexture(gl.TEXTURE0 + 7); // дальнейшие bindTexture при загрузке не трогают текстуры прохода
      if (o) { gl.uniform4f(loc('uO'), o.ox, o.oy, o.unit, 0); gl.uniform2f(loc('uF'), o.fw, o.fh); }
      for (const n in uni) {
        const v = uni[n], l = loc(n); if (!l) continue;
        if (typeof v === 'number') { if (n[0] === 'i') gl.uniform1i(l, v); else gl.uniform1f(l, v); }
        else if (n[0] === 'i') gl['uniform' + v.length + 'iv'](l, v);
        else if (n[0] === 'v') gl['uniform' + n[1] + 'fv'](l, v); // массивы: v2_…, v3_…
        else gl['uniform' + v.length + 'fv'](l, v);
      }
    }
    to(T) { const gl = this.gl; gl.bindFramebuffer(gl.FRAMEBUFFER, this.fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, T.t, 0); gl.viewport(0, 0, T.w, T.h); }
    tri4() { this.gl.drawArrays(this.gl.TRIANGLE_STRIP, 0, 4); }
    // шейдер name из текстуры A (и других) в новую текстуру w × h
    pass(name, A, uni, o, more, w = A.w, h = A.h, f) { const T = this.take(w, h, f); this.use(name, Object.assign({ tA: A }, more), uni, o); this.to(T); this.tri4(); return T; }

    /* --- размытие --- */
    // То же, что U.blur: passes проходов box радиуса r, в каждом край кадра повторяется. Небольшой радиус — точь-в-точь как
    // на процессоре (целые суммы по окну, округление после каждого прохода), большой — на копии, уменьшенной в f раз (сетка
    // привязана к кадру, поэтому тайлы сходятся), с кубическим подъёмом. exact — размытие идёт под порог: точно и при радиусе побольше.
    blur(A, r, passes, o, exact) {
      r = Math.max(1, Math.round(r)); const { w, h } = A, N = r * passes;
      if (N <= BLUR_R || (exact && r <= 16)) {
        let T = A; for (let p = 0; p < passes; p++) { const S = this.pass('boxH', T, { iR: r }, null, null, w, h, 'u2'), B = this.pass('boxV', null, { iR: r }, null, { sA: S }, w, h); this.rel(S); if (T !== A) this.rel(T); T = B; }
        return T;
      }
      let f = 2; while (N / f > BLUR_R) f *= 2;
      // Дисперсия прохода на копии: из общей вычитаются уменьшение (box f) и подъём (кубический сплайн). Ширина окна D — дробная:
      // крайние отсчёты берутся с весом меньше 1
      const v = ((passes * ((2 * r + 1) ** 2 - 1)) / 12 - (f * f - 1) / 12 - (f * f) / 3) / (f * f) / passes;
      const box = (D) => { const m = Math.floor((D - 1) / 2), K = new Array(m + 1).fill(1); K.push((D - 1 - 2 * m) / 2); return K; };
      const disp = (K) => { let s = K[0], q = 0; for (let i = 1; i < K.length; i++) { s += 2 * K[i]; q += 2 * K[i] * i * i; } return q / s; };
      let lo = 1, hi = 2 * BLUR_R; for (let i = 0; i < 30; i++) { const D = (lo + hi) / 2; if (disp(box(D)) < v) lo = D; else hi = D; }
      const K = box(lo), pad = Math.ceil(N / f) + 3, I = Math.floor(o.ox / f) - pad, J = Math.floor(o.oy / f) - pad, W = Math.ceil((o.ox + w) / f) + pad - I, H = Math.ceil((o.oy + h) / f) + pad - J;
      let T = null; for (let q = f / 2; q >= 1; q /= 2) { const n = this.pass('half', T || A, { uQ: T ? [0, 0] : [I * f - o.ox, J * f - o.oy] }, null, null, W * q, H * q, 'rgb10'); this.rel(T); T = n; }
      // за краем кадра копия продолжена крайними пикселями — первому проходу этого достаточно, следующие повторяют край сами
      const C = [(0.5 / f - I) / W, (0.5 / f - J) / H, ((o.fw - 0.5) / f - I) / W, ((o.fh - 0.5) / f - J) / H]; for (let p = 0; p < passes; p++) T = this.conv(T, K, p ? C : null);
      const out = this.pass('up', T, { uQ: [I, J, f] }, o, null, w, h); this.rel(T); return out;
    }
    // свёртка с симметричным ядром K[0..n] по обеим осям; соседние отсчёты берутся парами одной билинейной выборкой
    conv(A, K, C) {
      const a = [0, K[0]]; let s = K[0]; for (let i = 1; i < K.length; i += 2) { const p = K[i], q = K[i + 1] || 0; a.push(i + (Math.round((q / (p + q)) * 256) + 0.25) / 256, p + q); // место между отсчётами — как q8
        s += 2 * (p + q); }
      const k = new Float32Array(32); a.forEach((v, i) => { k[i] = i & 1 ? v / s : v; }); const u = { v2_k: k, iN: a.length / 2, uC: C || [-9, -9, 9, 9] };
      const T = this.pass('conv', A, Object.assign({ uD: [1 / A.w, 0] }, u), null, null, A.w, A.h, 'rgb10'); this.rel(A);
      const B = this.pass('conv', T, Object.assign({ uD: [0, 1 / A.h] }, u), null, null, A.w, A.h, 'rgb10'); this.rel(T); return B;
    }
    // среднее n × n выборок вдоль направления — два прохода, как lineAvg
    line(A, o, n, u) { const T = this.pass('line', A, Object.assign({ iN: n, uS: 1 }, u), o), B = this.pass('line', T, Object.assign({ iN: n, uS: 1 / n }, u), o); this.rel(T); return B; }

    // Кувахара радиуса r: полосами, чтобы суммы (20 байт на точку) занимали не больше ~50 МБ
    kuwahara(A, r) {
      const gl = this.gl, { w, h } = A, out = this.take(w, h), W = w + r, step = Math.max(32, Math.floor(9e5 / W) - 2 * r), bits = (r + 1).toString(2).slice(1).split('').map(Number), uS = 250 / (r + 1); // uS — шаг яркости: сумма квадратов по окну должна влезть в 32 бита
      const mk = (H) => ({ a: this.take(W, H, 'u4'), b: this.take(W, H, 'u1') }), drop = (s) => { this.rel(s.a); this.rel(s.b); };
      const into = (s, name, tex, uni) => {
        this.use(name, tex, uni); gl.bindFramebuffer(gl.FRAMEBUFFER, this.fb2); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, s.a.t, 0); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT1, gl.TEXTURE_2D, s.b.t, 0);
        gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]); gl.viewport(0, 0, s.a.w, s.a.h); this.tri4(); return s;
      };
      for (let y0 = 0; y0 < h; y0 += step) {
        const y1 = Math.min(h, y0 + step), H = y1 - y0 + 2 * r; let S = into(mk(H), 'kw0', { tA: A }, { iOff: [-r, y0 - r], uS });
        for (const ax of [0, 1]) { // окно 1 → 2m (+1) → … → r + 1
          const f = S; let m = 1;
          for (const bit of bits) {
            const sh = (d) => (ax ? [0, d] : [d, 0]), n = into(mk(H), 'kwS', { sA: S.a, sB: S.b, fA: f.a, fB: f.b }, { iM: sh(m), iE: [...sh(2 * m), bit] });
            if (S !== f) drop(S); S = n; m = 2 * m + bit;
          }
          if (S !== f) drop(f);
        }
        this.use('kwF', { tA: A, sA: S.a, sB: S.b }, { iW: [w, h, 0, y0 - r], iR: r, uS }); this.to(out); gl.enable(gl.SCISSOR_TEST); gl.scissor(0, y0, w, y1 - y0); this.tri4(); gl.disable(gl.SCISSOR_TEST); drop(S);
      }
      return out;
    }
    dust(A, P, o) {
      const gl = this.gl, k = nz(P.k, 1), d = [];
      for (const q of X.dustList(P)) {
        const c = q.c.map((v) => v / 255);
        if (q.line) { const L = q.len * o.unit, wd = q.wd * o.unit, hw = Math.max(0.5, wd / 2), ta = Math.tan(q.rot), b = q.bend * L; d.push(q.u * o.fw - o.ox, o.fh / 2 - o.oy, (Math.abs(ta) * L) / 2 + Math.abs(b) + hw + 2, L / 2 + 1, L, ta, b, hw, ...c, q.a * k * Math.min(1, wd), q.seed); }
        else { const r = Math.max(0.35, q.r * o.unit), ry = r * 0.6; d.push(q.u * o.fw - o.ox, q.v * o.fh - o.oy, r + 1.5, r + 1.5, r, ry, Math.cos(q.rot), Math.sin(q.rot), ...c, q.a * k * Math.min(1, ry * 2), 0); }
      }
      const T = this.pass('copy', A, {}, o); if (!d.length) return T;
      const vao = gl.createVertexArray(), buf = gl.createBuffer(); gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.quad); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(d), gl.STREAM_DRAW);
      [[1, 4, 0], [2, 4, 16], [3, 4, 32], [4, 1, 48]].forEach(([l, n, of]) => { gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, n, gl.FLOAT, false, 52, of); gl.vertexAttribDivisor(l, 1); });
      this.use('dust', {}, { uWH: [A.w, A.h] }); this.to(T); gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, d.length / 13); gl.disable(gl.BLEND); gl.bindVertexArray(null); gl.deleteVertexArray(vao); gl.deleteBuffer(buf); return T;
    }

    /* --- участок --- */
    // Прямоугольник кадра, из которого берёт пиксели карта: весь кадр (превью) или по сетке с шагом 4 px и запасом на шаг
    bounds(map, P, o, w, h) {
      if (w >= o.fw && h >= o.fh) return { x: 0, y: 0, w: o.fw, h: o.fh };
      const fn = MAPS[map], A = o.fw / o.fh; let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
      const ax = (n) => { const a = []; for (let i = 0; i < n - 1; i += 4) a.push(i); a.push(n - 1); return a; }, xs = ax(w);
      for (const y of ax(h)) for (const x of xs) { const r = fn((o.ox + x + 0.5) / o.fw, (o.oy + y + 0.5) / o.fh, P, A); if (!r) continue; const a = r[0] * o.fw, b = r[1] * o.fh; if (a < x0) x0 = a; if (a > x1) x1 = a; if (b < y0) y0 = b; if (b > y1) y1 = b; }
      if (x1 < x0) return null;
      const m = 20 + (map === 'sphere' ? Math.sqrt(8 * P.r * Math.min(A, 1) * o.fh) : 0), rx = Math.min(o.fw - 1, Math.max(0, Math.floor(x0 - m))), ry = Math.min(o.fh - 1, Math.max(0, Math.floor(y0 - m))); // у края сферы пиксели «сжимаются» — запас больше
      return { x: rx, y: ry, w: Math.max(1, Math.min(o.fw, Math.ceil(x1 + m)) - rx), h: Math.max(1, Math.min(o.fh, Math.ceil(y1 + m)) - ry) };
    }
    mapU(map, P) { return { iMap: MAPN[map], uP: { mirrorL: [nz(P.off, 0)], mirrorR: [nz(P.off, 0)], mirrorT: [nz(P.off, 0)], mirrorB: [nz(P.off, 0)], zoom: [P.z], shrink: [P.f], quad: [0], dbl: [P.z], kaleido: [Math.max(2, Math.round(P.n)), P.rot || 0], fisheye: [P.k, nz(P.cx, 0.5), nz(P.cy, 0.5)], sphere: [P.k, P.r] }[map].concat(0, 0, 0).slice(0, 4) }; }
    pull(spec, e) {
      const P = X.evStep(spec, e.sc), { o, w, h, ctx } = e, r = this.bounds(spec.map, P, o, w, h);
      if (!r) { const T = this.take(w, h); this.to(T); this.gl.clearColor(0, 0, 0, 1); this.gl.clear(this.gl.COLOR_BUFFER_BIT); return T; }
      const g = ctx.regionCanvas(r), T = this.hold(g.c); if (g.own) g.c.width = 0;
      const out = this.pass('pull', T, Object.assign({ uR: [g.f, g.x, g.y] }, this.mapU(spec.map, P)), o, null, w, h); this.rel(T); return out;
    }
    // Метка кэша конвейера: после его сброса (новая маска человека, другое фото) сохранённые текстуры не годятся
    token(ctx) { let t = ctx.cache.get('gpu'); if (!t) ctx.cache.set('gpu', (t = {})); return t; }
    // «Слой» low: рецепт на общей уменьшенной копии кадра; один на все тайлы
    low(e) {
      const { rec, op, sc, ctx } = e, key = ctx.lowKey() + '|' + X.lowKeyOf(op), tok = this.token(ctx), hit = this.lows.get(key);
      if (hit) { this.lows.delete(key); if (hit.tok === tok) { this.lows.set(key, hit); hit.T.n++; return hit.T; } this.rel(hit.T); }
      const c = ctx.lowCanvas(), w = c.width, h = c.height, o = { unit: Math.max(w, h), ox: 0, oy: 0, fw: w, fh: h };
      const f = { o, w, h, op, sc, ctx, bufs: {}, off: [0, 0], person: () => null }, T = this.steps(rec.low, this.hold(c), f); for (const k in f.bufs) this.rel(f.bufs[k]);
      T.n++; this.lows.set(key, { T, tok }); while (this.lows.size > 4) { const k = this.lows.keys().next().value; this.rel(this.lows.get(k).T); this.lows.delete(k); }
      return T;
    }
    input(e) { if (!e.inT) e.inT = this.hold(e.inC); e.inT.n++; return e.inT; }
    tex(cur, e) { if (!cur.cv) return cur; if (cur.cv === e.inC) return this.input(e); const T = this.upload(cur.cv); this.rel(cur); return T; }
    // Текущая картинка на холсте — для операций, которые рисуют средствами canvas (прозрачность — как у входа, в конце она вернётся в точности)
    canvas(cur, e) {
      if (cur.cv) return cur.own ? cur.cv : U.clone(cur.cv);
      const I = e.inC && e.ctx.alpha ? this.input(e) : null; this.show(cur, I, null, 1, [0, 0]); this.rel(I);
      const c = U.canvas(e.w, e.h); c.getContext('2d').drawImage(this.c, 0, 0, e.w, e.h, 0, 0, e.w, e.h); this.rel(cur); return c;
    }
    // Вывод на свой холст. Пересоздавать его на каждый кадр дорого, поэтому он только растёт — пока не больше AREA
    show(T, I, M, wt, off) {
      const gl = this.gl, c = this.c; 
      if (c.width < T.w || c.height < T.h) {
        let w = Math.max(c.width, T.w), h = Math.max(c.height, T.h); if (w * h > AREA) { w = T.w; h = T.h; } c.width = w; c.height = h;
        if (gl.drawingBufferWidth !== w || gl.drawingBufferHeight !== h) throw new Error('холст ' + w + '×' + h + ' не создан');
      }
      this.use('fin', { tA: T, tB: I, tM: M }, { uM: [wt, I ? 1 : 0, M ? 1 : 0, c.height], iOff: off }); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, c.height - T.h, T.w, T.h); this.tri4();
    }
    steps(list, cur, e) {
      for (const st of list || []) {
        const P = X.evStep(st, e.sc), op = st.op;
        if (op === 'save') { const T = this.tex(cur, e); T.n++; if (e.bufs[P.as]) this.rel(e.bufs[P.as]); e.bufs[P.as] = T; cur = T; continue; }
        if (op === 'load') { const T = this.buf(e, P.from); T.n++; this.rel(cur); cur = T; continue; }
        if (CANVAS.has(op)) { const cv = this.canvas(cur, e); BASE[op].f({ w: e.w, h: e.h, cv }, P, e.env || (e.env = X.mkEnv(e.o, e.op, e.sc, e.ctx))); cur = { cv, own: true }; continue; }
        const T = this.tex(cur, e), n = OPS[op].call(this, T, P, e); if (n !== T) this.rel(T); cur = n;
      }
      return cur;
    }
    buf(e, n) { const T = e.bufs[n]; if (!T) throw new Error('Нет слоя эффекта «' + n + '»'); return T; }
    // Часть участка: холст (если последним рисовал canvas и смешивать не с чем) или null — картинка на this.c
    part(J, inC, o, w, h, off, M, person) {
      const { rec, op, sc, ctx, wt } = J, e = { rec, op, sc, ctx, o, w, h, off, inC, person, bufs: {}, inT: null };
      if (rec.low && (!rec.lowOn || X.ev(rec.lowOn, sc))) e.bufs.low = e.lowT = this.low(e);
      let cur = null; for (const p of rec.pull || []) { const T = this.pull(p, e); if (p.as === 'cur') cur = T; else e.bufs[p.as] = T; }
      cur = this.steps(rec.steps, cur || { cv: inC, own: false }, e);
      let out = null;
      if (cur.cv && cur.own && wt >= 1 && !M && !(inC && ctx.alpha)) { out = cur.cv; if (inC) { const x = out.getContext('2d'); x.globalCompositeOperation = 'destination-in'; x.drawImage(inC, 0, 0); x.globalCompositeOperation = 'source-over'; } }
      else { const T = this.tex(cur, e), I = inC ? this.input(e) : null; this.show(T, I, M, wt, off); this.rel(T); this.rel(I); }
      if (e.inT) this.rel(e.inT); for (const k in e.bufs) this.rel(e.bufs[k]);
      return out;
    }
    render(J) {
      const { c: inC, mk, o, w, h, ctx } = J, parts = split(w, h, FXE.margin(J.op, o), Math.min(this.maxTex, 8192), ctx.need);
      if (!parts) return null;
      const M = mk ? this.take(w, h, 'r8', mk) : null; let pT; // маска человека — одна на все части
      const person = () => { if (pT === undefined) { const a = ctx.person(); pT = a ? this.take(w, h, 'r8', a) : null; } return pT; };
      let out = null;
      for (const p of parts) {
        const all = p.W === w && p.H === h, ic = inC && !all ? U.crop(inC, p.X, p.Y, p.W, p.H) : inC;
        const r = this.part(J, ic, Object.assign({}, o, { ox: o.ox + p.X, oy: o.oy + p.Y }), p.W, p.H, [p.X, p.Y], M, person);
        if (r && all && parts.length === 1) out = r; else { out = out || U.canvas(w, h); out.getContext('2d').drawImage(r || this.c, p.x - p.X, p.y - p.Y, p.w, p.h, p.x, p.y, p.w, p.h); if (r) r.width = 0; }
        if (ic && ic !== inC) ic.width = 0;
      }
      this.rel(M); this.rel(pT); return out;
    }
  }
  // Части участка: {x, y, w, h} — что выводим, {X, Y, W, H} — что считаем (с запасом операции по краю). nd — какой прямоугольник
  // участка нужен: остальное — запас для соседних пикселей, его потом обрежут. null — слишком много лишней работы (огромный сдвиг
  // на панораме): процессор справится быстрее
  function split(w, h, [mx, my], side, nd) {
    nd = nd || { x: 0, y: 0, w, h }; mx = Math.ceil(mx); my = Math.ceil(my);
    let a = nd.w, b = nd.h; const ew = () => Math.min(w, a + 2 * mx), eh = () => Math.min(h, b + 2 * my);
    while (ew() * eh() > S.area || ew() > side || eh() > side) { if (a >= b) a = Math.ceil(a / 2); else b = Math.ceil(b / 2); if (Math.max(a, b) < 64) return null; }
    const out = []; let sum = 0;
    for (let y = nd.y; y < nd.y + nd.h; y += b) for (let x = nd.x; x < nd.x + nd.w; x += a) {
      const pw = Math.min(a, nd.x + nd.w - x), ph = Math.min(b, nd.y + nd.h - y), X = Math.max(0, x - mx), Y = Math.max(0, y - my), W = Math.min(w, x + pw + mx) - X, H = Math.min(h, y + ph + my) - Y;
      out.push({ x, y, w: pw, h: ph, X, Y, W, H }); sum += W * H;
    }
    return out.length > 1 && sum > 3 * w * h ? null : out;
  }

  /* ===================== операции (this — движок, A — текущая картинка, e — участок) ===================== */
  const isLow = (e, B) => (B === e.lowT ? 1 : 0); // общая уменьшенная копия кадра, а не буфер участка
  const two = (swap) => function (A, P, e) {
    const k = nz(P.k, 1); if (!swap && k <= 0) return A;
    const B = this.buf(e, P.from); if (swap && k <= 0 && !isLow(e, B)) { if (B !== A) B.n++; return B; }
    return this.pass('two', A, { iM: MODE[P.mode] || 0, iSwap: swap ? 1 : 0, iLow: isLow(e, B), uK: Math.max(0, k) }, e.o, { tB: B });
  };
  const rows = (o, h, list, off) => { const t = new Float32Array(h).fill(off); for (let y = 0; y < h; y++) { const Y = o.oy + y; for (const [y0, hh, v] of list) if (Y >= y0 && Y < y0 + hh) t[y] = v; } return t; };
  const tab = (fx, name, A, uni, e, n, T) => { const r = fx.pass(name, A, uni, e.o, { [n]: T }); fx.rel(T); return r; };
  const dirU = (a) => [Math.cos(a), Math.sin(a)];
  const OPS = {
    blend: two(true), over: two(false),
    mat(A, { m }, e) { return this.pass('mat', A, { uA: m.slice(0, 4), uB: m.slice(4, 8), uC: m.slice(8, 12) }, e.o); },
    sat(A, P, e) { return this.pass('sat', A, { uK: P.k }, e.o); },
    bc(A, P, e) { return this.pass('bc', A, { uB: P.b || 0, uC: nz(P.c, 1) }, e.o); },
    gray(A, P, e) { return this.pass('gray', A, {}, e.o); },
    invert(A, P, e) { return this.pass('invert', A, {}, e.o); },
    chan(A, P, e) { const c = ['r', 'g', 'b'].map((k) => P[k] || [0, 1, 1]); return this.pass('chan', A, { uL: c.map((v) => v[0]), uG: c.map((v) => v[1]), uH: c.map((v) => v[2]) }, e.o); },
    lut(A, P, e) {
      const F3 = root.PXFilters, id = P.id || e.op.lut, L = F3 && id ? F3.lut(id) : null; if (!L) return A; const f = F3.get(id), x = (f && f.extras) || {}, N = F3.N;
      return tab(this, 'lut', A, { uN: N, uE: [x.fade || 0, x.vignette || 0, x.grain || 0, 4000 / e.o.unit] }, e, 'tL', this.take(N * N, N, 'rgba8', L));
    },
    colorize(A, P, e) { const h = P.hue * 6; return this.pass('colorize', A, { uC: [0, 4, 2].map((d) => Math.min(1, Math.max(0, Math.abs(((h + d) % 6) - 3) - 1))) }, e.o); },
    duo(A, P, e) { const D = FXE.DUO, i = Math.round(P.pair || 0), p = i >= D.length && e.op.col ? e.op.col : D[Math.min(D.length - 1, i)]; return this.pass('duo', A, { uA: col(p[0]), uB: col(p[1]), uK: nz(P.k, 1) }, e.o); },
    tri(A, P, e) { const p = FXE.TRI[Math.round(P.pal || 0) % FXE.TRI.length].map(col); return this.pass('tri', A, { uA: p[0], uB: p[1], uC: p[2], uK: nz(P.k, 1) }, e.o); },
    poster(A, P, e) { return this.pass('poster', A, { uN: Math.max(2, Math.round(P.n)) - 1 }, e.o); },
    thr(A, P, e) { return this.pass('thr', A, { uT: [P.t - P.soft, P.t + P.soft] }, e.o); },
    blur(A, P, e) { const r = R(e.o, P.r); return r < 0.5 ? A : this.blur(A, r, 3, e.o); },
    motion(A, P, e) { const L = P.len * e.o.unit, a = rad(P.ang); return L < 1 ? A : this.line(A, e.o, 8, { iKind: 0, uV: [Math.cos(a) * L, Math.sin(a) * L, 0, 0] }); },
    zoom(A, P, e) { return this.line(A, e.o, 10, { iKind: 1, uV: [P.cx * e.o.fw, P.cy * e.o.fh, P.amt, 0] }); },
    spin(A, P, e) { return this.line(A, e.o, 10, { iKind: 2, uV: [P.cx * e.o.fw, P.cy * e.o.fh, P.amt, 0] }); },
    flow(A, P, e) { return this.line(A, e.o, 8, { iKind: 3, iSeed: P.seed || 3, uSc: 2.5 / e.o.unit, uRn: nz(P.rnd, 1), uV: [rad(P.ang || 0), 0, P.len * e.o.unit, 0] }); },
    streak(A, P, e) {
      let S = null; const L = P.len * e.o.unit;
      for (const g of P.angs) { const a = rad(g), r = this.line(A, e.o, 10, { iKind: 0, uV: [Math.cos(a) * L, Math.sin(a) * L, 0, 0] }), n = this.pass('acc', S || A, { uK: S ? 1 : 0 }, e.o, { tB: r }); this.rel(r); this.rel(S); S = n; }
      return S || A;
    },
    jitter(A, P, e) { const r = R(e.o, P.r); return r < 0.5 ? A : this.pass('jitter', A, { v2_off: new Float32Array([1, 0.35, -0.8, 0.6, -0.3, -1, 0.55, -0.45].map((v) => Math.round(v * r))) }, e.o); },
    edges(A, P, e) { return this.pass('edges', A, { iSt: Math.max(1, Math.round(R(e.o, P.r || 1))), uK: P.k || 1 }, e.o); },
    emboss(A, P, e) { return this.pass('emboss', A, { iSt: Math.max(1, Math.round(R(e.o, 1.5))), uK: P.k }, e.o); },
    kuwahara(A, P, e) { return this.kuwahara(A, Math.max(1, Math.round(R(e.o, P.r)))); },
    sketch(A, P, e) { const N = this.pass('neg', A, {}, e.o), B = this.blur(N, Math.max(1, R(e.o, P.r)), 3, e.o, true); this.rel(N); return tab(this, 'sketch', A, {}, e, 'tB', B); },
    cartoon(A, P, e) {
      const o = e.o, B = this.blur(A, R(o, 2), 2, o, true), T = this.pass('cartoon', B, { iSt: Math.max(1, Math.round(o.unit / 1024)), uLv: Math.max(2, Math.round(P.lv)), uTh: (P.th * Math.min(1.5, Math.max(0.5, 1024 / o.unit) ** 0.3)) / 255, uEd: Math.max(0, Math.min(1, P.ed)) }, o);
      this.rel(B); return T;
    },
    cells(A, P, e) {
      const o = e.o, g = X.cellGrid(P), C = X.cellColors(g, e.env || (e.env = X.mkEnv(o, e.op, e.sc, e.ctx))), cw = g.sx * o.unit, ch = g.sy * o.unit;
      return tab(this, 'cells', A, { iC: [C.gx0, C.gy0, C.nx, C.ny], iSeed: g.seed, iVor: g.kind === 'vor' ? 1 : 0, uG: [cw, ch, 1 / cw, 1 / ch], uE: [nz(P.gap, -1), nz(P.bev, 1), P.grid || 0, P.edge || 0] }, e, 'tC', this.take(C.nx, C.ny, 'f4', new Float32Array(C.c)));
    },
    halftone(A, P, e) { return this.pass('halftone', A, { uCs: Math.max(2, P.size * e.o.unit), uCol: P.color ? 1 : 0, uR: dirU(rad(P.ang || 45)) }, e.o); },
    engrave(A, P, e) { return this.pass('engrave', A, { uP: Math.max(2, R(e.o, P.period)), uK: P.k, uR: dirU(rad(P.ang)) }, e.o); },
    paper(A, P, e) { return this.pass('paper', A, { uK: P.k, uSc: 180 / e.o.unit }, e.o); },
    popcolor(A, P, e) { const sh = Math.round(P.pal || 0), N = X.POP.length; return this.pass('popcolor', A, { v3_p: new Float32Array(X.POP.flatMap((_, i) => X.POP[(i + sh) % N].flatMap(col))), uK: nz(P.k, 1), uN: Math.max(1, Math.round(nz(P.lv, 3))) }, e.o); },
    rgbshift(A, P, e) { return this.pass('rgbshift', A, { uD: [P.dx * e.o.unit, (P.dy || 0) * e.o.unit] }, e.o); },
    prism(A, P, e) { return this.pass('prism', A, { uK: P.amt }, e.o); },
    rainbow(A, P, e) { return this.pass('rainbow', A, { uR: dirU(rad(P.ang)), uK: P.k }, e.o); },
    rowshift(A, P, e) { return tab(this, 'rows', A, {}, e, 'tR', this.take(A.h, 1, 'f1', rows(e.o, A.h, X.rowBands(P, e.o), 0))); },
    stripes(A, P, e) { return tab(this, 'stripes', A, { uK: P.k }, e, 'tR', this.take(A.h, 1, 'f1', rows(e.o, A.h, X.stripeBands(P, e.o), -1))); },
    blocks(A, P, e) { // номера блоков считаем здесь и отдаём таблицей: на границе блока float32 округлил бы не так, как процессор
      const o = e.o, cs = Math.max(4, P.size * o.unit), n = Math.max(A.w, A.h), t = new Float32Array(n * 2);
      for (let i = 0; i < n; i++) { t[i] = Math.floor((o.ox + i) / cs); t[n + i] = Math.floor((o.oy + i) / cs); }
      return tab(this, 'blocks', A, { uN: P.n, uM: P.amt * o.unit, iSeed: P.seed }, e, 'tG', this.take(n, 2, 'f1', t));
    },
    scan(A, P, e) { return this.pass('scan', A, { uP: Math.max(2, R(e.o, P.period)), uK: P.k }, e.o); },
    rgbmask(A, P, e) { return this.pass('rgbmask', A, { uP: Math.max(3, R(e.o, P.period)), uK: P.k }, e.o); },
    noise(A, P, e) { return this.pass('noise', A, { uC: Math.max(1, R(e.o, P.size || 1)), uK: P.k, uMono: P.mono ? 1 : 0 }, e.o); },
    vig(A, P, e) { return this.pass('vig', A, { uC: col(P.color || '#000000'), uV: [P.r, P.soft, P.k, 0] }, e.o); },
    tiltmix(A, P, e) { const B = this.buf(e, 'low'); return this.pass('tiltmix', A, { uV: [P.pos, P.width, P.soft], iLow: isLow(e, B) }, e.o, { tB: B }); },
    radialmix(A, P, e) { const B = this.buf(e, 'low'); return this.pass('radialmix', A, { uV: [P.cx, P.cy, P.r, P.soft], iLow: isLow(e, B) }, e.o, { tB: B }); },
    personmix(A, P, e) {
      const B = this.buf(e, 'low'), M = e.person(); if (!M) return this.pass('two', A, { iM: 0, iSwap: 0, iLow: isLow(e, B), uK: P.k }, e.o, { tB: B });
      return this.pass('person', A, { uV: [1, P.k], iOff: e.off, iLow: isLow(e, B) }, e.o, { tB: B, tM: M });
    },
    personkeep(A, P, e) { if (!(P.k > 0)) return A; const M = e.person(); if (!M) return A; const B = this.buf(e, P.from); return this.pass('person', A, { uV: [0, P.k], iOff: e.off, iLow: isLow(e, B) }, e.o, { tB: B, tM: M }); },
    dualframe(A, P, e) {
      const o = e.o, B = this.buf(e, 'low'), rw = o.fw * P.f, rh = o.fh * P.f, r = Math.min(rw, rh) * P.radius * 0.25;
      return this.pass('dualframe', A, { uR: [o.fw / 2, o.fh / 2, rw / 2 - r, rh / 2 - r], uS: [r, o.unit * 0.035, P.shadow], iLow: isLow(e, B) }, o, { tB: B });
    },
    fog(A, P, e) { const B = this.buf(e, 'low'); return this.pass('fog', A, { uK: P.k, uH: P.h, uSc: 3 / e.o.unit, iLow: isLow(e, B) }, e.o, { tB: B }); },
    frost(A, P, e) { return this.pass('frost', A, { uK: P.k, uW: P.w || 1, uSc: (22 * (P.pat || 1)) / e.o.unit }, e.o); },
    blinds(A, P, e) { return this.pass('blinds', A, { uR: dirU(rad(P.ang)), uP: Math.max(4, P.w * e.o.unit), uSf: P.soft, uK: P.k }, e.o); },
    dust(A, P, e) { return this.dust(A, P, e.o); },
    border8(A, P, e) { return this.pass('border8', A, { uK: P.k }, e.o); },
    lmap(A, P, e) { return this.pass('pull', A, Object.assign({ uR: [1, e.o.ox, e.o.oy] }, this.mapU(P.map, P)), e.o); },
  };
  const known = (rec) => [...(rec.low || []), ...(rec.steps || [])].every((s) => OPS[s.op] || CANVAS.has(s.op) || s.op === 'save' || s.op === 'load') && (rec.pull || []).every((p) => p.map in MAPN);

  /* ===================== вход ===================== */
  let fx = null, off = 0, renew = 3, idle = 0, bad = {}; // off, bad[эффект].t — до какого времени считает процессор
  const S = {
    mode: 'auto', // 'off' — всегда процессор, 'force' — видеочип и для мелких картинок (тесты)
    area: AREA, // наибольшая часть участка, px
    n: 0, last: '',    // сколько участков посчитано здесь; последняя ошибка
    // J: {rec, op, sc, c — участок с запасом или null, mk — маска-кисть, o — место участка в кадре, ctx, wt — вес шага, w, h}
    run(J) {
      const now = performance.now(), id = J.rec.id, ban = bad[id];
      if (S.mode === 'off' || now < off || (ban && now < ban.t) || (S.mode !== 'force' && J.o.fw * J.o.fh < MIN_AREA) || !known(J.rec)) return null;
      if (fx && fx.isLost()) { // пока контекста нет, считает процессор; не вернулся сам за 5 с — новый (не больше трёх раз и не посреди внешнего расчёта)
        if (fx.depth || now - fx.lostAt < 5000 || !renew) return null; renew--; fx = null;
      }
      if (!fx) { try { fx = new Fx(); } catch (e) { off = root.WebGL2RenderingContext ? now + REST : Infinity; S.last = e.message; return null; } }
      clearTimeout(idle); idle = setTimeout(S.free, IDLE);
      // Эффекты вкладываются: верхний посреди расчёта просит у конвейера картинку под ним, а её считает этот же движок.
      // Ошибка WebGL остаётся до первой проверки, поэтому у каждого расчёта она своя (up, me): иначе её списал бы на себя вложенный,
      // а внешний отдал бы испорченную картинку как хорошую.
      const f = fx, d = f.depth, up = f.cur;
      if (up) { const q = f.errors(); if (q) { up.err = up.err || q; f.purge(); } }
      for (let att = 0; att < 2; att++) {
        const me = (f.cur = { err: '' }), had = d ? f.owned() : null; let r = null, err = ''; f.depth = d + 1;
        try { r = f.render(J); } catch (e) { err = e.message || String(e); }
        f.depth = d; f.cur = up; err = [err, me.err, f.errors()].filter(Boolean).join(', '); const lost = f.isLost(), oom = /\b1285\b/.test(err);
        if (!err && !lost) { if (r) S.n++; return r; }
        if (r) r.width = 0; S.last = err || 'контекст потерян'; console.warn('Эффект «' + J.rec.name + '» на видеочипе не вышел: ' + S.last);
        if (lost) { if (!d) smaller(); break; } // потерю увидит и внешний расчёт — уменьшать один раз
        if (d) { f.purge(had); if (oom) smaller(); break; } // текстуры внешнего эффекта ещё в работе
        f.free(); if (!oom || !smaller()) break; // не хватило видеопамяти — ещё раз, частями поменьше
      }
      if (!f.isLost()) { const q = ban || (bad[id] = { n: 0, t: 0 }); if (++q.n > 1) q.t = performance.now() + REST; } // дважды не вышло — минуту этот эффект считает процессор
      return null;
    },
    free() { if (fx && !fx.isLost()) fx.free(); },
    // для тестов: начать заново (прежний контекст закрывается)
    reset() { if (fx && !fx.isLost()) { const x = fx.gl.getExtension('WEBGL_lose_context'); fx.free(); if (x) x.loseContext(); } fx = null; S.fresh(); },
    fresh() { off = 0; renew = 3; bad = {}; S.area = AREA; }, // прошлые неудачи не в счёт
    get fx() { return fx; },
  };
  // Вдвое меньше точек за один раз (до 1 Мп)
  function smaller() { if (S.area <= 1e6) return false; S.area = Math.max(1e6, S.area / 2); return true; }
  if (root.document) document.addEventListener('visibilitychange', () => { S.free(); if (!document.hidden) S.fresh(); }); // свёрнутому приложению видеопамять не нужна, а загруженное в фоне могло пропасть
  root.PXFxGL = S;
})(typeof self !== 'undefined' ? self : globalThis);
