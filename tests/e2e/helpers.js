// Общие помощники для e2e-тестов: тестовые JPEG (в т.ч. 48 Мп и с EXIF), эмуляция лимитов iOS, ошибки консоли.
const fs = require('fs'), path = require('path');
const jpeg = require('jpeg-js');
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

module.exports = { makeJpeg, withOrientation, fixture, watchErrors, openPhoto, saveAndGetSize, IOS_LIMITS, tool };
