// Автотесты Pixa на движке WebKit (тот же, что Safari на iPhone), эмуляция iPhone 15 Pro.
const { defineConfig, devices } = require('@playwright/test');
const PORT = 8777;

module.exports = defineConfig({
  testDir: './tests/e2e',
  timeout: 120_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: `http://localhost:${PORT}/`,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'iPhone 15 Pro (WebKit)', use: { ...devices['iPhone 15 Pro'], browserName: 'webkit' } },
  ],
  webServer: {
    command: `node tests/serve.js ${PORT}`,
    url: `http://localhost:${PORT}/index.html`,
    reuseExistingServer: true,
    timeout: 20_000,
  },
});
