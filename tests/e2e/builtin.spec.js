// Прогоняет встроенный набор tests.js (index.html?test) внутри WebKit — частями (&part=1/6), чтобы они шли одновременно.
// С переменной окружения PIXA_MODELS=1 проверяются и нейросети MediaPipe (они лежат в vendor/, интернет не нужен), PIXA_ONLY=текст — только тесты с этим текстом в названии.
const { test, expect } = require('./helpers');
const models = !!process.env.PIXA_MODELS, only = process.env.PIXA_ONLY, N = only ? 1 : 6;

for (let k = 1; k <= N; k++) test(`встроенные тесты ?test проходят в WebKit: часть ${k} из ${N}`, async ({ page }) => {
  test.setTimeout(620_000);
  await page.goto(`index.html?nosw&test&part=${k}/${N}` + (models ? '&models' : '') + (only ? '&only=' + encodeURIComponent(only) : ''));
  try { await page.waitForFunction(() => window.__TEST__, null, { timeout: 600_000, polling: 500 }); }
  catch (e) {
    const st = await page.evaluate(() => ({ cur: window.__TCUR, done: (window.__TRES || []).map((x) => (x.ok ? 'ok ' : 'FAIL ') + x.name + (x.ok ? '' : ': ' + x.err)) }));
    throw new Error(['Зависли на тесте: ' + st.cur, ...st.done].join('\n'));
  }
  const r = await page.evaluate(() => window.__TEST__);
  const fails = r.results.filter((x) => !x.ok).map((x) => `${x.name}: ${x.err}`);
  test.info().annotations.push({ type: 'builtin', description: `${r.passed}/${r.results.length}` });
  console.log(`Встроенные тесты, часть ${k}: ${r.passed}/${r.results.length}`);
  expect(fails, fails.join('\n')).toEqual([]);
  expect(r.passed, 'в части слишком мало тестов — часть набора не запустилась').toBeGreaterThanOrEqual(only ? 1 : 30);
});
