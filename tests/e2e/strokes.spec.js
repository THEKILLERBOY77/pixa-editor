// Кисти пальцем: Пластика за край, ↶ по одному движению, круг кисти, «Вернуть» — и то же в файле 48 Мп (WebKit, iPhone 15 Pro).
const { test, expect } = require('./helpers');
const { makeJpeg, fixture, watchErrors, openPhoto, saveAndGetSize, IOS_LIMITS, tool, expectLikePreview } = require('./helpers');

test.beforeEach(async ({ page }) => { await page.addInitScript(IOS_LIMITS); });
const go = (page) => page.goto('index.html?nosw');
// движение пальца по фото (доли кадра); up: false — палец остаётся
const drag = (page, pts, up = true) => page.evaluate(async ([pts, up]) => {
  const st = document.querySelector('#stage'), v = document.querySelector('#view').getBoundingClientRect(), wait = () => new Promise((r) => requestAnimationFrame(() => r()));
  const ev = (t, [x, y]) => st.dispatchEvent(new PointerEvent(t, { pointerId: 5, pointerType: 'touch', isPrimary: true, bubbles: true, clientX: v.left + v.width * x, clientY: v.top + v.height * y }));
  ev('pointerdown', pts[0]); for (let i = 1; i < pts.length; i++) for (let k = 1; k <= 6; k++) { ev('pointermove', [0, 1].map((n) => pts[i - 1][n] + ((pts[i][n] - pts[i - 1][n]) * k) / 6)); await wait(); }
  if (up) { ev('pointerup', pts[pts.length - 1]); await wait(); }
}, [pts, up]);

test('Пластика: размер и сила на виду, три движения — три ↶, «Вернуть» полосой, сохранение', async ({ page }) => {
  const errors = watchErrors(page), n = () => page.evaluate(() => PXApp.E.doc.ops.reduce((s, o) => s + (o.strokes || []).length, 0));
  await go(page); await openPhoto(page, fixture('photo-1600x1200.jpg', () => makeJpeg(1600, 1200))); await tool(page, 'reshape');
  await expect(page.locator('#ringt')).toHaveText(/Размер \d+ · Сила \d+/); await expect(page.locator('#ring')).toHaveClass(/on/); // только что взяли кисть — видно, какая она
  await expect(page.locator('#panel input[data-in="liqsize"]')).toBeVisible(); await expect(page.locator('#panel input[data-in="liqk"]')).toBeVisible();
  await page.locator('[data-act="liqtool"][data-v="push"]').tap();
  await drag(page, [[0.1, 0.5], [-0.15, 0.5]], false); await expect(page.locator('#ring')).toHaveClass(/on/); await drag(page, [[-0.15, 0.5], [-0.3, 0.5]]);
  expect(await n()).toBe(1); await drag(page, [[0.4, 0.3], [0.6, 0.3]]); await drag(page, [[0.4, 0.7], [0.6, 0.7]]); expect(await n()).toBe(3);
  for (const left of [2, 1, 0]) { await page.locator('#b-undo').tap(); expect(await n()).toBe(left); }
  await expect(page.locator('#tbar')).toBeVisible(); for (let i = 0; i < 3; i++) await page.locator('#b-redo').tap(); expect(await n()).toBe(3);
  await page.locator('#t-back').tap(); await expect(page.locator('#t-back')).toHaveClass(/on/); await drag(page, [[0.5, 0.1], [0.5, 0.9]]); expect(await n()).toBe(4);
  expect(await saveAndGetSize(page)).toEqual([1600, 1200]); await expectLikePreview(page, 4); expect(errors).toEqual([]);
});

test('экспорт 48 Мп: Пластика за край кадра и «Вернуть» у пластики, эффекта, цвета и слоя', async ({ page }) => {
  test.setTimeout(300_000);
  await go(page); await openPhoto(page, fixture('photo-8064x6048.jpg', () => makeJpeg(8064, 6048, 90)));
  await page.evaluate(async () => {
    const n = PXDoc.clone(PXApp.E.doc), S = (tool, pts, r, k) => ({ tool, pts, r, k, v: 2 }), strip = [[0.5, 0.05], [0.5, 0.95]];
    n.ops = [
      { id: 'e', type: 'effect', fx: 'blur', s: 0.6 }, { id: 'k1', type: 'back', skip: ['effect'], strokes: [{ pts: strip, w: 0.12 }] },
      { id: 'l', type: 'liquify', v: 2, strokes: [S('push', [[0.1, 0.5], [-0.1, 0.5], [-0.35, 0.5]], 0.16, 1), S('warp', [[0.3, 0.3], [0.5, 0.35], [0.7, 0.3]], 0.1, 1), S('restore', [[0.5, 0.2], [0.5, 0.5]], 0.05, 1)] },
      { id: 'k2', type: 'back', skip: 'all', strokes: [{ pts: [[0.8, 0.1], [0.9, 0.9]], w: 0.06 }] },
    ];
    n.color.adj = { exposure: 0.3, contrast: 0.2 }; n.color.back = { a: [{ pts: [[0.1, 0.75], [0.9, 0.8]], w: 0.08 }] };
    n.layers = [PXDoc.newLayer('shape', { shape: 'rect', x: 0.5, y: 0.2, w: 0.6, h: 0.15, scale: 1, rot: 0.2, fill: { type: 'color', color: '#ff0000' }, back: [{ pts: [[0.4, 0.05], [0.4, 0.4]], w: 0.06, k: 0.8 }] })];
    PXApp.setDoc(n); PXApp.renderNow(false); await PXApp.pipe.idle();
  });
  const t0 = Date.now(); expect(await saveAndGetSize(page)).toEqual([8064, 6048]);
  test.info().annotations.push({ type: 'export-48mp-back', description: `${((Date.now() - t0) / 1000).toFixed(1)} с` });
  await expectLikePreview(page, 4, 10); expect(await page.evaluate(() => window.__iosLimitHits)).toBe(0);
});
