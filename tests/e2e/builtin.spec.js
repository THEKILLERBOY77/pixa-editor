// Прогоняет встроенный набор tests.js (index.html?test) внутри WebKit.
// С переменной окружения PIXA_MODELS=1 проверяются и нейросети MediaPipe (нужен интернет).
const { test, expect } = require('@playwright/test');

test('встроенные тесты ?test проходят в WebKit', async ({ page }) => {
  test.setTimeout(240_000);
  const models = !!process.env.PIXA_MODELS;
  await page.goto('index.html?test' + (models ? '&models' : ''));
  await page.waitForFunction(() => window.__TEST__, null, { timeout: 220_000 });
  const r = await page.evaluate(() => window.__TEST__);
  const fails = r.results.filter((x) => !x.ok).map((x) => `${x.name}: ${x.err}`);
  test.info().annotations.push({ type: 'builtin', description: `${r.passed}/${r.results.length}` });
  expect(fails, fails.join('\n')).toEqual([]);
  expect(r.passed).toBeGreaterThanOrEqual(models ? 43 : 38);
});
