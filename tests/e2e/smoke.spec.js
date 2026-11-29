const { test, expect } = require('@playwright/test');
const { watchErrors } = require('./helpers');

test('главный экран открывается без ошибок', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('index.html');
  await expect(page.locator('.logo')).toHaveText('Pixa');
  await expect(page.locator('#home .card')).toHaveCount(5);
  await page.waitForTimeout(500);
  expect(errors).toEqual([]);
});

test('манифест, иконки и все файлы Service Worker доступны', async ({ page, request }) => {
  const man = await (await request.get('manifest.webmanifest')).json();
  expect(man.display).toBe('standalone');
  for (const ic of man.icons) expect((await request.get(ic.src)).ok()).toBeTruthy();
  const sw = await (await request.get('sw.js')).text();
  const list = JSON.parse(sw.match(/SHELL = (\[[^\]]+\])/)[1].replace(/'/g, '"'));
  for (const f of list) expect((await request.get(f)).ok(), f).toBeTruthy();
});

// Не проверка, а замер возможностей движка: результаты пишутся в отчёт и нужны для архитектуры (тайлы, WebGL2).
test('замер возможностей WebKit (WebGL, лимиты canvas)', async ({ page }) => {
  await page.goto('index.html');
  const caps = await page.evaluate(() => {
    const c = document.createElement('canvas');
    const gl2 = c.getContext('webgl2');
    const gl = gl2 || document.createElement('canvas').getContext('webgl');
    const probe = (w, h) => {
      try {
        const k = document.createElement('canvas'); k.width = w; k.height = h;
        const x = k.getContext('2d'); if (!x) return false;
        x.fillStyle = '#f00'; x.fillRect(w - 2, h - 2, 2, 2);
        const ok = x.getImageData(w - 1, h - 1, 1, 1).data[0] === 255;
        k.width = k.height = 1; return ok;
      } catch (e) { return false; }
    };
    return {
      webgl2: !!gl2,
      maxTexture: gl && gl.getParameter(gl.MAX_TEXTURE_SIZE),
      maxRenderbuffer: gl && gl.getParameter(gl.MAX_RENDERBUFFER_SIZE),
      float32Color: !!(gl2 && gl2.getExtension('EXT_color_buffer_float')),
      canvas_4096x4096: probe(4096, 4096),
      canvas_8064x6048: probe(8064, 6048),
      offscreenCanvas: typeof OffscreenCanvas !== 'undefined',
      offscreenWebgl2: (() => { try { return !!new OffscreenCanvas(4, 4).getContext('webgl2'); } catch (e) { return false; } })(),
      createImageBitmap: typeof createImageBitmap === 'function',
      compressionStream: typeof CompressionStream === 'function',
      indexedDB: typeof indexedDB !== 'undefined',
      moduleWorker: (() => { try { let ok = false; new Worker('data:text/javascript,', { get type() { ok = true; return 'module'; } }).terminate(); return ok; } catch (e) { return false; } })(),
      ua: navigator.userAgent,
    };
  });
  test.info().annotations.push({ type: 'webkit-caps', description: JSON.stringify(caps) });
  console.log('WebKit caps:', JSON.stringify(caps, null, 1));
  expect(caps.maxTexture).toBeGreaterThanOrEqual(4096);
});
