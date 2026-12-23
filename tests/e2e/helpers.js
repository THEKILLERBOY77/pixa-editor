// Общие помощники для e2e-тестов: тестовые JPEG (в т.ч. 48 Мп и с EXIF), эмуляция лимитов iOS, ошибки консоли.
const fs = require('fs'), path = require('path');
const jpeg = require('jpeg-js');
const os = require('os'), { test: base, expect } = require('@playwright/test');

// Окна идут одновременно, а сохранение 48 Мп занимает больше гигабайта: тест ждёт, пока освободится память
// (не дольше минуты), и первые окна открываются не разом.
const test = base.extend({
  room: [async ({}, use, info) => {
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    if (info.config.workers > 1) { await wait(info.parallelIndex * 1500); for (let i = 0; i < 60 && os.freemem() < 1.3e9; i++) await wait(1000); }
    await use();
  }, { auto: true, timeout: 90_000 }],
});
const FIX = path.resolve(__dirname, '..', 'fixtures');

// Градиент + цветные метки по углам, чтобы проверять ориентацию и кадрирование.
function makeJpeg(w, h, quality = 85) {
  const data = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++) {
    const fy = y / h;
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4, fx = x / w;
      data[i] = 40 + 180 * fx; data[i + 1] = 60 + 120 * fy; data[i + 2] = 200 - 150 * fx; data[i + 3] = 255;
    }
  }
  const s = Math.max(8, Math.round(Math.min(w, h) * 0.08));
  const mark = (x0, y0, r, g, b) => { for (let y = y0; y < y0 + s; y++) for (let x = x0; x < x0 + s; x++) { const i = (y * w + x) * 4; data[i] = r; data[i + 1] = g; data[i + 2] = b; } };
  mark(0, 0, 255, 0, 0); // красный — левый верх
  mark(w - s, 0, 0, 255, 0); // зелёный — правый верх
  return jpeg.encode({ data, width: w, height: h }, quality).data;
}

// Вставляет EXIF (APP1) с тегом Orientation и датой съёмки сразу после SOI.
function withOrientation(buf, orientation) {
  const tiff = Buffer.from([
    0x4d, 0x4d, 0x00, 0x2a, 0x00, 0x00, 0x00, 0x08,
    0x00, 0x01,
    0x01, 0x12, 0x00, 0x03, 0x00, 0x00, 0x00, 0x01, 0x00, orientation, 0x00, 0x00,
    0x00, 0x00, 0x00, 0x00,
  ]);
  const payload = Buffer.concat([Buffer.from('Exif\0\0', 'binary'), tiff]);
  const app1 = Buffer.concat([Buffer.from([0xff, 0xe1, (payload.length + 2) >> 8, (payload.length + 2) & 255]), payload]);
  return Buffer.concat([buf.subarray(0, 2), app1, buf.subarray(2)]);
}

function fixture(name, make) {
  fs.mkdirSync(FIX, { recursive: true });
  const f = path.join(FIX, name);
  if (!fs.existsSync(f)) fs.writeFileSync(f, make());
  return f;
}

// Эмуляция ограничений Safari на iPhone: canvas больше 16 777 216 px не получает контекст и не читается,
// WebGL сообщает MAX_TEXTURE_SIZE не больше 8192. WebKit для Windows этих лимитов не имеет.
const IOS_LIMITS = () => {
  const LIMIT = 16777216;
  window.__iosLimitHits = 0;
  const big = (c) => c && c.width * c.height > LIMIT;
  const hit = (c) => { window.__iosLimitHits++; console.warn(`[iOS-лимит] canvas ${c.width}×${c.height} превышает 16,7 Мп`); };
  const gc = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (t, o) { if (big(this)) { hit(this); return null; } return gc.call(this, t, o); };
  const gid = CanvasRenderingContext2D.prototype.getImageData;
  CanvasRenderingContext2D.prototype.getImageData = function (...a) { if (big(this.canvas)) { hit(this.canvas); throw new DOMException('canvas too large', 'InvalidStateError'); } return gid.apply(this, a); };
  const tb = HTMLCanvasElement.prototype.toBlob;
  HTMLCanvasElement.prototype.toBlob = function (cb, ...a) { if (big(this)) { hit(this); return cb(null); } return tb.call(this, cb, ...a); };
  for (const P of [window.WebGLRenderingContext, window.WebGL2RenderingContext]) {
    if (!P) continue;
    const gp = P.prototype.getParameter;
    P.prototype.getParameter = function (p) { const v = gp.call(this, p); return p === this.MAX_TEXTURE_SIZE ? Math.min(v, 8192) : v; };
  }
};

function watchErrors(page) {
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/^(INFO:|[IW]\d{4} )/.test(m.text())) errors.push(m.text()); });
  return errors;
}

async function openPhoto(page, file, card = 'quick') {
  const chooser = page.waitForEvent('filechooser');
  await page.locator(`[data-start="${card}"]`).click();
  await (await chooser).setFiles(file);
  await page.locator('#editor').waitFor({ state: 'visible', timeout: 120_000 });
  await page.waitForFunction(() => window.PXApp && PXApp.E.src && document.querySelector('#view').width > 0 && document.querySelector('#busy').hidden, null, { timeout: 120_000 });
  // «Редактировать» сначала открывает экран быстрой правки
  if (card === 'quick') { await page.locator('#t-ok').tap(); await page.waitForFunction(() => PXApp.E.tab === null); }
}

// Открыть инструмент как пользователь: ✓ (если внутри другого инструмента), затем плитка в сетке
async function tool(page, t) {
  if (await page.evaluate(() => PXApp.E.tab !== null)) { await page.locator('#t-ok').tap(); await page.waitForFunction(() => PXApp.E.tab === null); }
  await page.locator(`#panel .tl[data-tab="${t}"]`).tap();
  await page.waitForFunction((x) => PXApp.E.tab === x, t);
}

// Нажать «Сохранить» и дождаться результата. Возвращает [ширина, высота] из строки результата.
async function saveAndGetSize(page) {
  await page.locator('#b-save').click();
  await page.locator('#sv-share').waitFor({ state: 'visible', timeout: 280_000 });
  const m = (await page.locator('#sv-info').textContent()).match(/(\d+)×(\d+)/);
  return [+m[1], +m[2]];
}

// Экспорт выглядит как превью: последний сохранённый файл (уменьшенный декодером) сравнивается с картинкой на экране (#view)
// того же размера, по блокам 1/64 кадра (потерянная на одном тайле правка видна в своём блоке, а не тонет в среднем).
// Разница — средняя по каналам, 0–255; vsOriginal — разница с исходным фото (правки действительно попали в файл).
async function likePreview(page) {
  return page.evaluate(async () => {
    const E = PXApp.E, r = E.lastExport, v = document.querySelector('#view'), W = 400, H = Math.round((W * r.height) / r.width), B = 8;
    const px = (src) => { const c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(src, 0, 0, W, H); return x.getImageData(0, 0, W, H).data; };
    const dec = async (blob) => { const b = await createImageBitmap(blob, { resizeWidth: W, resizeHeight: H, resizeQuality: 'high' }); const d = px(b); if (b.close) b.close(); return d; };
    const cmp = (a, b) => {
      const sum = new Float64Array(B * B), cnt = new Float64Array(B * B); let s = 0;
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = (y * W + x) * 4, d = (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2])) / 3, k = Math.min(B - 1, ((y * B) / H) | 0) * B + Math.min(B - 1, ((x * B) / W) | 0); s += d; sum[k] += d; cnt[k]++; }
      let worst = 0; for (let k = 0; k < B * B; k++) worst = Math.max(worst, sum[k] / cnt[k]);
      return { mean: +(s / (W * H)).toFixed(2), worst: +worst.toFixed(2) };
    };
    const ex = await dec(r.blob), o = cmp(px(v), ex);
    if (r.width === E.src.w && r.height === E.src.h) o.vsOriginal = cmp(await dec(E.srcBlob), ex).mean;
    return o;
  });
}
// Проверка «экспорт = превью» для e2e: worst — допустимая разница в худшем блоке; changed — правки заметны (разница с исходником больше)
async function expectLikePreview(page, worst, changed = 0) {
  const r = await likePreview(page);
  test.info().annotations.push({ type: 'export-vs-preview', description: JSON.stringify(r) });
  expect(r.worst, 'экспорт не совпадает с превью ' + JSON.stringify(r)).toBeLessThan(worst);
  if (changed && r.vsOriginal != null) expect(r.vsOriginal, 'правок не видно в файле ' + JSON.stringify(r)).toBeGreaterThan(changed);
  return r;
}

module.exports = { test, expect, makeJpeg, withOrientation, fixture, watchErrors, openPhoto, saveAndGetSize, IOS_LIMITS, tool, likePreview, expectLikePreview };
