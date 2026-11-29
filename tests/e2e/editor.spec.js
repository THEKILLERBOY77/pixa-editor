// Сценарии пользователя в редакторе: открыть фото, править, сохранить. Плюс требования к разрешению экспорта.
const { test, expect } = require('@playwright/test');
const { makeJpeg, withOrientation, fixture, watchErrors, openPhoto } = require('./helpers');

const exportedSize = async (page) => {
  await page.locator('#b-save').click();
  await expect(page.locator('#m-info')).toContainText('×', { timeout: 120_000 });
  const m = (await page.locator('#m-info').textContent()).match(/(\d+)×(\d+)/);
  return [+m[1], +m[2]];
};

test('открыть фото, фильтр, настройка, сохранить (скачивание)', async ({ page }) => {
  const errors = watchErrors(page);
  const file = fixture('photo-1600x1200.jpg', () => makeJpeg(1600, 1200));
  await page.goto('index.html');
  await openPhoto(page, file);
  await page.locator('[data-act="filter"][data-v="film"]').click();
  await page.locator('[data-tab="adjust"]').click();
  await page.locator('[data-act="autoenh"]').click();
  expect(await exportedSize(page)).toEqual([1600, 1200]);
  // В WebKit без системного «Поделиться» срабатывает запасной путь — скачивание файла.
  const canShare = await page.evaluate(() => !!(navigator.canShare && navigator.canShare({ files: [new File([new Blob(['x'])], 'a.jpg', { type: 'image/jpeg' })] })));
  if (!canShare) {
    const dl = page.waitForEvent('download');
    await page.locator('#m-share').click();
    expect((await dl).suggestedFilename()).toMatch(/^pixa-\d+\.jpg$/);
  }
  expect(errors).toEqual([]);
});

test('EXIF-ориентация 6 (портрет с iPhone) поворачивает кадр', async ({ page }) => {
  const file = fixture('exif6-1600x1200.jpg', () => withOrientation(makeJpeg(1600, 1200), 6));
  await page.goto('index.html');
  await openPhoto(page, file);
  const dims = await page.evaluate(() => [PXApp.S.base.width, PXApp.S.base.height]);
  expect(dims).toEqual([1200, 1600]);
});

test('все вкладки открываются на тач-устройстве без ошибок', async ({ page }) => {
  const errors = watchErrors(page);
  const file = fixture('photo-1600x1200.jpg', () => makeJpeg(1600, 1200));
  await page.goto('index.html');
  await openPhoto(page, file);
  for (const t of ['crop', 'filters', 'adjust', 'ai', 'effects', 'text', 'stickers', 'draw', 'frame']) {
    await page.locator(`[data-tab="${t}"]`).tap();
    await expect(page.locator(`[data-tab="${t}"]`)).toHaveClass(/on/);
  }
  expect(errors).toEqual([]);
});

test('коллаж из 3 фото открывается в редакторе', async ({ page }) => {
  const files = [1, 2, 3].map((i) => fixture(`c${i}.jpg`, () => makeJpeg(800 + i * 100, 600)));
  await page.goto('index.html');
  const chooser = page.waitForEvent('filechooser');
  await page.locator('#card-collage').click();
  await (await chooser).setFiles(files);
  await page.locator('#collage').waitFor({ state: 'visible' });
  await page.locator('#c-done').click();
  await page.waitForFunction(() => PXApp.S.base && PXApp.S.base.width === 2600);
});

// ===== Требования ТЗ, которые текущая версия НЕ выполняет (MAX_SIDE = 3072). =====
// test.fail: тест ожидаемо падает сейчас; когда этап 1 сделает экспорт в оригинале, его нужно перевести в обычный test.
test('экспорт 12 Мп (4032×3024) в оригинальном разрешении [этап 1]', async ({ page }) => {
  test.fail(true, 'Сейчас рабочее разрешение режется до 3072 px — исправляется на этапе 1');
  test.setTimeout(180_000);
  const file = fixture('photo-4032x3024.jpg', () => makeJpeg(4032, 3024, 90));
  await page.goto('index.html');
  await openPhoto(page, file);
  expect(await exportedSize(page)).toEqual([4032, 3024]);
});

test('экспорт 48 Мп (8064×6048) в оригинальном разрешении [этап 1]', async ({ page }) => {
  test.fail(true, 'Сейчас рабочее разрешение режется до 3072 px — тайловый экспорт делается на этапе 1');
  test.setTimeout(300_000);
  const file = fixture('photo-8064x6048.jpg', () => makeJpeg(8064, 6048, 90));
  await page.goto('index.html');
  await openPhoto(page, file);
  expect(await exportedSize(page)).toEqual([8064, 6048]);
});
