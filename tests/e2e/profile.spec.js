// Встроенные тесты (?test — README советует запускать их на телефоне) не трогают профиль пользователя:
// черновики, избранное и скрытые разделы фильтров, настройки экспорта, недавние цвета, буфер правок остаются как были,
// а тестовая база удаляется в конце прогона.
const { test, expect } = require('./helpers');

test('?test не трогает черновики и настройки пользователя', async ({ page }) => {
  test.setTimeout(300_000);
  await page.goto('index.html?nosw');
  await page.waitForFunction(() => window.PXApp);
  await page.evaluate(async () => {
    const c = document.createElement('canvas'); c.width = 400; c.height = 300; const x = c.getContext('2d'); x.fillStyle = '#3a7'; x.fillRect(0, 0, 400, 300);
    await PXApp.openBlob(await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.9)), null, 'Мой отпуск'); await PXApp.saveProject(); PXApp.closeEditor();
    await PXDB.setPref('filters', { favs: ['food-berry', 'film-400'], order: null, hidden: ['retro'] });
    await PXDB.setPref('export', { quality: 'hd', format: 'jpeg', jpegQ: 95 });
    await PXDB.setPref('recent', ['#123456']);
    await PXDB.setPref('clip', { color: { filter: { id: 'noir', k: 1 }, adj: {} } });
  });
  const snap = () => page.evaluate(async () => ({ projects: (await PXDB.listProjects()).map((p) => p.name), filters: await PXDB.getPref('filters'), export: await PXDB.getPref('export'), recent: await PXDB.getPref('recent'), clip: await PXDB.getPref('clip') }));
  const before = await snap();
  // тесты, которые пишут черновики, избранное, порядок и скрытие разделов, настройки экспорта, буфер правок и цвета
  const only = ['Тесты работают в своей базе', 'Офлайн: строка', 'Открытие фото 1600', 'Фильтры: все 14', 'Избранное', '«Править»', 'Дополнительно: формат', 'Проекты:'];
  await page.goto('index.html?nosw&test&only=' + encodeURIComponent(only.join('|')));
  await page.waitForFunction(() => window.__TEST__, null, { timeout: 280_000, polling: 500 });
  const r = await page.evaluate(() => window.__TEST__);
  expect(r.results.filter((x) => !x.ok).map((x) => x.name + ': ' + x.err)).toEqual([]); // и скрытый у пользователя раздел «Ретро» не ломает тесты
  expect(r.results.length).toBeGreaterThanOrEqual(only.length);
  expect(await page.evaluate(async () => (indexedDB.databases ? (await indexedDB.databases()).map((d) => d.name) : ['?']).includes('pixa-test'))).toBe(false);
  await page.goto('index.html?nosw');
  await page.waitForFunction(() => window.PXApp);
  expect(await snap()).toEqual(before);
  expect(await page.evaluate(() => PXApp.E.fprefs.hidden)).toEqual(['retro']);
});
