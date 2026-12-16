// Прогоняет встроенный набор tests.js (index.html?test) внутри WebKit.
// С переменной окружения PIXA_MODELS=1 проверяются и нейросети MediaPipe (нужен интернет), PIXA_ONLY=текст — только тесты с этим текстом в названии.
const { test, expect } = require('@playwright/test');

test('встроенные тесты ?test проходят в WebKit', async ({ page }) => {
  test.setTimeout(620_000);
  const models = !!process.env.PIXA_MODELS;
  const only = process.env.PIXA_ONLY; // один тест по части названия
  await page.goto('index.html?nosw&test' + (models ? '&models' : '') + (only ? '&only=' + encodeURIComponent(only) : ''));
  try { await page.waitForFunction(() => window.__TEST__, null, { timeout: 600_000, polling: 500 }); }
  catch (e) {
    const st = await page.evaluate(() => ({ cur: window.__TCUR, done: (window.__TRES || []).map((x) => (x.ok ? 'ok ' : 'FAIL ') + x.name + (x.ok ? '' : ': ' + x.err)) }));
    throw new Error(['Зависли на тесте: ' + st.cur, ...st.done].join('\n'));
  }
  const r = await page.evaluate(() => window.__TEST__);
  const fails = r.results.filter((x) => !x.ok).map((x) => `${x.name}: ${x.err}`);
  test.info().annotations.push({ type: 'builtin', description: `${r.passed}/${r.results.length}` });
  console.log(`Встроенные тесты: ${r.passed}/${r.results.length}`); console.log(r.results.filter((x) => x.ms > 3000).map((x) => x.ms + " мс  " + x.name).join("\n"));
  expect(fails, fails.join('\n')).toEqual([]);
  if (!only) expect(r.passed).toBeGreaterThanOrEqual(models ? 99 : 95);
});
