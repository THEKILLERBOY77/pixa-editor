// Память и отклик: аудит больших canvas при экспорте 48 Мп и скорость перерисовки превью при движении ползунка.
const { test, expect } = require('./helpers');
const { makeJpeg, fixture, openPhoto, saveAndGetSize, IOS_LIMITS } = require('./helpers');

// Каждый canvas ≥ 4 Мп запоминается со стеком; после экспорта смотрим, какие не обнулены (width = 0 освобождает память сразу)
const TRACK = () => {
  const ce = Document.prototype.createElement, live = (window.__bigC = []);
  const wd = Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, 'width'), hd = Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, 'height');
  const check = (c) => { if (c.width * c.height >= 4e6 && !c.__t) { c.__t = 1; live.push({ c, at: (new Error().stack || '').split('\n').slice(2, 6).join(' | '), t: window.__phase || '' }); } };
  Object.defineProperty(HTMLCanvasElement.prototype, 'width', { get() { return wd.get.call(this); }, set(v) { wd.set.call(this, v); check(this); }, configurable: true });
  Object.defineProperty(HTMLCanvasElement.prototype, 'height', { get() { return hd.get.call(this); }, set(v) { hd.set.call(this, v); check(this); }, configurable: true });
  window.__bigReport = () => live.filter((x) => x.c.width * x.c.height > 0).map((x) => ({ size: x.c.width + '×' + x.c.height, mp: +((x.c.width * x.c.height) / 1e6).toFixed(1), at: x.at, t: x.t }));
};

test('память: после экспорта 48 Мп не остаётся больших canvas, кроме прокси и экрана', async ({ page }) => {
  test.setTimeout(300_000);
  await page.addInitScript(IOS_LIMITS); await page.addInitScript(TRACK);
  const file = fixture('photo-8064x6048.jpg', () => makeJpeg(8064, 6048, 90));
  await page.goto('index.html?nosw'); await openPhoto(page, file);
  await page.evaluate(() => {
    const A = PXApp, n = PXDoc.clone(A.E.doc);
    n.color.filter = { id: PXFilters.LIST[8].id, k: 1 }; n.color.adj.clarity = 0.4; n.color.adj.grain = 0.3;
    n.ops.push({ id: 'f1', type: 'effect', fx: 'glow', s: 0.6 });
        A.setDoc(n); A.renderNow(false); window.__phase = 'export';
  });
  const before = await page.evaluate(() => window.__bigReport().length);
  expect(await saveAndGetSize(page)).toEqual([8064, 6048]);
  await page.locator('#sv-close, [data-sv="close"], #sheet .ghost').first().click().catch(() => {});
  await page.waitForTimeout(500);
  const rep = await page.evaluate(() => window.__bigReport());
  const fromExport = rep.filter((x) => x.t === 'export'); // холсты превью здесь тоже: на время экспорта они отпущены и нарисованы заново
  test.info().annotations.push({ type: 'big-canvas', description: JSON.stringify({ before, after: rep.length, fromExport: fromExport.map((x) => x.size + ' ' + x.at.slice(0, 160)) }) });
  console.log(JSON.stringify(rep, null, 1));
  const total = rep.reduce((a, x) => a + x.mp, 0);
  expect(rep.length, `больших canvas было ${before}, после экспорта осталось больше`).toBeLessThanOrEqual(before);
  expect(total, 'всего живых больших canvas, Мп').toBeLessThan(40);
});

test('отклик: ползунок на фото 12 Мп с фильтром и настройками — кадр превью быстрый', async ({ page }) => {
  await page.addInitScript(IOS_LIMITS);
  const file = fixture('photo-4032x3024.jpg', () => makeJpeg(4032, 3024, 90));
  await page.goto('index.html?nosw'); await openPhoto(page, file);
  const r = await page.evaluate(async () => {
    const A = PXApp, E = A.E, pipe = A.pipe, n = PXDoc.clone(E.doc);
    n.color.filter = { id: PXFilters.LIST[8].id, k: 1 }; n.color.adj.clarity = 0.3; n.color.adj.vignette = 0.3;
    A.setDoc(n); A.renderNow(false);
    A.setTab('adjust'); await new Promise((res) => setTimeout(res, 300));
    const inp = document.querySelector('#panel input[type=range]'); if (!inp) return { err: 'нет ползунка' };
    // время работы конвейера на кадр
    const orig = pipe.preview.bind(pipe); let pc = 0, pt = 0, fastN = 0;
    pipe.preview = (d, s, a, o = {}) => { const t0 = performance.now(); const res = orig(d, s, a, o); pt += performance.now() - t0; pc++; if (o.fast) fastN++; return res; };
    // от движения ползунка до готового кадра (конец кадра, в котором перерисовано превью); вывод на экран — дело браузера
    const js = [];
    for (let i = 0; i < 30; i++) {
      inp.value = String(-50 + ((i * 7) % 100)); const t0 = performance.now();
      inp.dispatchEvent(new Event('input', { bubbles: true }));
      js.push(await new Promise((res) => requestAnimationFrame(() => res(performance.now() - t0))));
      await new Promise((res) => requestAnimationFrame(res));
    }
    pipe.preview = orig;
    inp.dispatchEvent(new Event('change', { bubbles: true }));
    js.sort((a, b) => a - b);
    const full = await new Promise((res) => setTimeout(() => res(document.querySelector('#view').width), 600));
    return { frame: +js[15].toFixed(1), p90: +js[27].toFixed(1), previewMs: +(pt / pc).toFixed(1), fast: fastN === pc, viewAfter: full, proxy: E.src.proxy.width };
  });
  test.info().annotations.push({ type: 'slider', description: JSON.stringify(r) });
  console.log('ползунок', JSON.stringify(r));
  expect(r.err).toBeUndefined();
  expect(r.fast, 'во время движения — быстрый режим').toBe(true);
  expect(r.previewMs).toBeLessThan(16);
  expect(r.frame).toBeLessThan(50);
  expect(r.viewAfter, 'после остановки — полное качество').toBe(r.proxy);
});
