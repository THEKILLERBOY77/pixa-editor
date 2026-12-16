// Офлайн-режим: Service Worker кэширует оболочку, все шрифты и нейросети при установке.
// Без сети приложение открывается, фото правится, шрифт и модели грузятся из кэша, сохранение работает.
const { test, expect } = require('@playwright/test');
const { makeJpeg, fixture, openPhoto, saveAndGetSize } = require('./helpers');

test('без сети: открытие, фильтр, шрифт, нейросеть, сохранение', async ({ page, context }) => {
  test.setTimeout(300_000);
  await page.goto('index.html');
  const sw = await page.evaluate(async () => {
    if (!('serviceWorker' in navigator)) return 'нет SW';
    await navigator.serviceWorker.ready;
    // ждём, пока установка докэширует шрифты и модели
    for (let i = 0; i < 240; i++) {
      const ks = await caches.keys(), all = [];
      for (const k of ks) all.push(...(await (await caches.open(k)).keys()).map((r) => new URL(r.url).pathname));
      const fonts = await (await fetch('fonts/fonts.json')).json(), need = fonts.flatMap((f) => f.faces.map((x) => 'fonts/' + x.file));
      const have = (p) => all.some((u) => u.endsWith('/' + p));
      if (need.every(have) && have('vendor/mediapipe/models/selfie_segmenter.tflite') && have('vendor/mediapipe/wasm/vision_wasm_internal.wasm') && have('vendor/mediapipe/models/face_landmarker.task')) return { ok: true, files: all.length, fonts: need.length };
      await new Promise((r) => setTimeout(r, 500));
    }
    return 'кэш не заполнился';
  });
  expect(sw.ok, JSON.stringify(sw)).toBe(true);
  await context.setOffline(true);
  await page.reload();
  await expect(page.locator('.logo')).toHaveText('Pixa');
  expect(await page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  // файл, которого нет в кэше, без сети не грузится — значит, всё остальное пришло из кэша
  expect(await page.evaluate(() => fetch('README.md?x=' + Date.now()).then((r) => (r.ok ? 'сеть есть' : 'нет сети'), () => 'нет сети'))).toBe('нет сети');
  await page.goto('index.html?from=offline'); // адрес с параметром тоже открывается из кэша
  await expect(page.locator('.logo')).toHaveText('Pixa');
  const file = fixture('photo-1600x1200.jpg', () => makeJpeg(1600, 1200));
  await openPhoto(page, file);
  const r = await page.evaluate(async () => {
    const A = PXApp, E = A.E, n = PXDoc.clone(E.doc);
    n.color.filter = { id: PXFilters.LIST[5].id, k: 1 };
    const f = PXText.FONTS.find((x) => !x.user && x.id !== PXText.FONTS[0].id);
    n.layers.push(PXDoc.newLayer('text', { x: 0.5, y: 0.5, size: 0.08, rot: 0, scale: 1, text: 'Офлайн', color: '#fff', font: f.id }));
    A.setDoc(n); A.renderNow(false);
    const font = await PXText.load(f.id);
    const mask = await PX.ai.personMask(E.src.proxy);
    return { font, mask: !!mask };
  });
  expect(r).toEqual({ font: true, mask: true });
  expect(await saveAndGetSize(page)).toEqual([1600, 1200]);
  await context.setOffline(false);
});
