// Автотесты Pixa на движке WebKit (тот же, что Safari на iPhone), эмуляция iPhone 15 Pro.
// Тесты идут в три окна сразу (PIXA_WORKERS=1 — по одному). Офлайн-сценарии — со своим сервером: он изображает сбои сети
// и мешал бы соседям; замеры скорости и памяти — в конце, когда остальные окна закрыты.
const { defineConfig, devices } = require('@playwright/test');
const PORT = +process.env.PIXA_PORT || 8777; // свой порт для параллельных прогонов: PIXA_PORT=8819 npx playwright test
const url = (p) => `http://localhost:${p}/`, server = (p) => ({ command: `node tests/serve.js ${p}`, url: url(p) + 'index.html', reuseExistingServer: true, timeout: 20_000 });
const phone = { ...devices['iPhone 15 Pro'], browserName: 'webkit' };

module.exports = defineConfig({
  testDir: './tests/e2e',
  timeout: 120_000,
  expect: { timeout: 15_000 },
  fullyParallel: true,
  workers: +process.env.PIXA_WORKERS || 3,
  retries: 0,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: url(PORT),
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'iPhone 15 Pro (WebKit)', use: phone, testIgnore: /(offline|perf)\.spec/ },
    { name: 'офлайн', use: { ...phone, baseURL: url(PORT + 1) }, testMatch: /offline\.spec/, fullyParallel: false },
    { name: 'замеры', use: phone, testMatch: /perf\.spec/, fullyParallel: false, dependencies: process.env.PIXA_PERF ? [] : ['iPhone 15 Pro (WebKit)', 'офлайн'] },
  ],
  webServer: [server(PORT), server(PORT + 1)],
});
