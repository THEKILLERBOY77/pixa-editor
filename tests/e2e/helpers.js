// Общие помощники для e2e-тестов: генерация тестовых JPEG (в т.ч. 48 Мп и с EXIF) и сбор ошибок консоли.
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
  const mark = (x0, y0, r, g, b) => {
    const s = Math.max(8, Math.round(Math.min(w, h) * 0.08));
    for (let y = y0; y < y0 + s; y++) for (let x = x0; x < x0 + s; x++) { const i = (y * w + x) * 4; data[i] = r; data[i + 1] = g; data[i + 2] = b; }
    return s;
  };
  const s = Math.max(8, Math.round(Math.min(w, h) * 0.08));
  mark(0, 0, 255, 0, 0); // красный — левый верх
  mark(w - s, 0, 0, 255, 0); // зелёный — правый верх
  return jpeg.encode({ data, width: w, height: h }, quality).data;
}

// Вставляет EXIF (APP1) с тегом Orientation сразу после SOI.
function withOrientation(buf, orientation) {
  const tiff = Buffer.from([
    0x4d, 0x4d, 0x00, 0x2a, 0x00, 0x00, 0x00, 0x08, // big-endian TIFF, IFD0 по смещению 8
    0x00, 0x01, // 1 запись
    0x01, 0x12, 0x00, 0x03, 0x00, 0x00, 0x00, 0x01, 0x00, orientation, 0x00, 0x00, // Orientation SHORT
    0x00, 0x00, 0x00, 0x00, // следующего IFD нет
  ]);
  const payload = Buffer.concat([Buffer.from('Exif\0\0', 'binary'), tiff]);
  const app1 = Buffer.concat([Buffer.from([0xff, 0xe1, (payload.length + 2) >> 8, (payload.length + 2) & 255]), payload]);
  return Buffer.concat([buf.subarray(0, 2), app1, buf.subarray(2)]);
}

// Кэширует сгенерированные файлы в tests/fixtures (папка в .gitignore).
function fixture(name, make) {
  fs.mkdirSync(FIX, { recursive: true });
  const f = path.join(FIX, name);
  if (!fs.existsSync(f)) fs.writeFileSync(f, make());
  return f;
}

// Ошибки консоли страницы (служебные логи MediaPipe игнорируются).
function watchErrors(page) {
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/^(INFO:|[IW]\d{4} )/.test(m.text())) errors.push(m.text()); });
  return errors;
}

// Открыть фото через карточку главного экрана, как это делает пользователь.
async function openPhoto(page, file, card = 'filters') {
  const chooser = page.waitForEvent('filechooser');
  await page.locator(`[data-start="${card}"]`).click();
  await (await chooser).setFiles(file);
  await page.locator('#editor').waitFor({ state: 'visible' });
  await page.waitForFunction(() => window.PXApp && PXApp.S.hist.length >= 1 && PXApp.S.shown, null, { timeout: 60_000 });
}

module.exports = { makeJpeg, withOrientation, fixture, watchErrors, openPhoto };
