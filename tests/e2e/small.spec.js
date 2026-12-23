// Маленькие экраны: iPhone SE первого поколения (320×568) и iPhone SE 2/3 в Safari (375×553).
// Большой ползунок виден в каждом инструменте, сетка инструментов и панели коллажа помещаются целиком.
const { test, expect, fixture, makeJpeg, openPhoto } = require('./helpers');

for (const [w, h] of [[320, 568], [375, 553]]) test(`экран ${w}×${h}: ползунки, сетка инструментов и панели коллажа видны целиком`, async ({ page }) => {
  page.setDefaultTimeout(15_000);
  await page.setViewportSize({ width: w, height: h });
  await page.goto('index.html?nosw&test&only=' + encodeURIComponent('Большой ползунок'));
  await page.waitForFunction(() => window.__TEST__, null, { timeout: 60_000 });
  const r = await page.evaluate(() => window.__TEST__);
  expect(r.results.filter((x) => !x.ok).map((x) => x.name + ': ' + x.err)).toEqual([]);
  expect(r.passed).toBe(1);

  await page.goto('index.html?nosw');
  await page.waitForFunction(() => window.PXApp);
  const files = [1, 2, 3].map((i) => fixture(`c${i}.jpg`, () => makeJpeg(800 + i * 100, 600)));
  const chooser = page.waitForEvent('filechooser');
  await page.locator('#card-collage').tap();
  await (await chooser).setFiles(files);
  await page.waitForFunction(() => !document.querySelector('#collage').classList.contains('hidden') && document.querySelector('#busy').hidden);
  await page.locator('#ccv').tap(); // выбрать фото — на вкладке «Фото» появятся его ползунки
  for (const t of ['layout', 'canvas', 'bg', 'photo']) {
    await page.locator(`#cpanel [data-ctab="${t}"]`).tap();
    const m = await page.evaluate(() => { const p = document.querySelector('#cpanel'), c = document.querySelector('#ccv').getBoundingClientRect(); return { over: p.scrollHeight - p.clientHeight, photo: Math.round(Math.min(c.width, c.height)) }; });
    expect(m.over, `коллаж, вкладка ${t}: ряды не помещаются на ${m.over}px`).toBeLessThanOrEqual(1);
    expect(m.photo, `коллаж, вкладка ${t}: картинка слишком мелкая`).toBeGreaterThanOrEqual(150);
  }

  await page.goto('index.html?nosw');
  await page.waitForFunction(() => window.PXApp);
  await openPhoto(page, files[0]); // ✓ в «Быстрой правке» — и видна сетка инструментов
  const grid = await page.evaluate(() => { const p = document.querySelector('#panel').getBoundingClientRect(), t = [...document.querySelectorAll('#panel .tl[data-tab]')]; return { n: t.length, out: t.filter((b) => { const r = b.getBoundingClientRect(); return r.top < p.top - 1 || r.bottom > Math.min(p.bottom, innerHeight) + 1 || r.left < 0 || r.right > innerWidth; }).map((b) => b.dataset.tab) }; });
  expect(grid).toEqual({ n: 15, out: [] });
});
