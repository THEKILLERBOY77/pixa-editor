// Нейросети для редактора: лица (478 точек), фигура (33 точки), маска человека. Сами расчёты — core/vision.js,
// обработка пикселей — core/retouch.js и ai.js. Здесь решается, где считать: в воркере или в основном потоке.
(function () {
  const U = PX.U;
  const BASE = new URL('vendor/mediapipe/', location.href).href;
  const MS = { start: 10000, run: 30000, idle: 60000 }; // ответ воркера при запуске; сам расчёт; простой до выгрузки
  const FOUND = { person: (r) => r.a.some((v) => v > 0.5), face: (r) => r.length > 0, pose: (r) => r.length > 0 };
  const EMPTY = new Error('в воркере ничего не нашлось, а в основном потоке нашлось');
  // 'auto' — воркер, если он работает; 'main' — только основной поток
  let mode, wk = null, seq = 0, active = 0, idleT = 0, last = ''; const wait = new Map(), good = new Set();

  function stop(why) {
    if (wk) { wk.w.terminate(); wk.rej(why || new Error('воркер остановлен')); wk = null; }
    for (const p of wait.values()) { clearTimeout(p.t); p.rej(why || new Error('воркер остановлен')); } wait.clear();
  }
  function worker() {
    if (wk) return wk.ready;
    const w = U.worker('core/vision.worker.js'), me = (wk = { w });
    me.ready = new Promise((res, rej) => {
      const t = setTimeout(() => rej(new Error('воркер не ответил')), MS.start); me.rej = (e) => { clearTimeout(t); rej(e); };
      w.onerror = (e) => { if (e.preventDefault) e.preventDefault(); if (wk === me) stop(new Error(e.message || 'ошибка воркера')); };
      w.onmessage = ({ data: m }) => {
        if ('ready' in m) { clearTimeout(t); if (m.ready) res(w); else rej(new Error('в воркере нет WebGL')); return; }
        const p = wait.get(m.id); if (!p) return;
        if (m.run) { p.t = setTimeout(() => stop(new Error('расчёт в воркере завис')), MS.run); return; } // загрузка модели — без ограничения
        clearTimeout(p.t); wait.delete(m.id); if (m.err) p.rej(new Error(m.err)); else p.res(m.r);
      };
    });
    me.ready.catch(() => {}); return me.ready;
  }
  async function inWorker(kind, c) {
    const w = await worker(), d = U.ctx(c).getImageData(0, 0, c.width, c.height).data.buffer, id = ++seq;
    return new Promise((res, rej) => { wait.set(id, { res, rej, t: 0 }); w.postMessage({ id, kind, px: d, w: c.width, h: c.height, base: BASE }, [d]); });
  }
  // Расчёт по картинке не больше side px. Воркер не справился — тот же расчёт в основном потоке, и дальше сразу там.
  // Первый пустой ответ воркера тоже перепроверяется: на незнакомом устройстве он мог просто не увидеть картинку.
  // Если не вышло нигде (например, модель не скачалась), воркер в следующий раз пробуем снова.
  async function ask(kind, canvas, side) {
    const c = U.fit(canvas, side); let why = null; clearTimeout(idleT); active++;
    try {
      if (mode === 'auto') {
        try { const r = await inWorker(kind, c); if (good.has(kind) || FOUND[kind](r)) { good.add(kind); last = 'worker'; return r; } why = EMPTY; }
        catch (e) { why = e; stop(e); }
      }
      const r = await PXVision.run(kind, c, BASE, () => document.createElement('canvas')); last = 'main';
      if (why === EMPTY && !FOUND[kind](r)) { good.add(kind); PXVision.close(); } // на фото и правда никого — воркеру можно верить
      else if (why) { mode = 'main'; stop(); console.info('Нейросети считаются в основном потоке: ' + why.message); }
      return r;
    } finally { active--; if (c !== canvas) c.width = c.height = 0; clearTimeout(idleT); idleT = setTimeout(free, MS.idle); }
  }
  // Закрыть воркер с нейросетями: после простоя и перед сохранением большого фото. Идущий расчёт не прерывается.
  // В основном потоке они остаются загруженными: каждая новая загрузка — ещё один контекст WebGL, а iOS держит их мало
  // и при избытке отбирает самый старый, то есть холст редактора.
  function free() { if (active) return; clearTimeout(idleT); stop(); }
  function use(m) { mode = m === 'main' || typeof Worker === 'undefined' || (m !== 'force' && typeof OffscreenCanvas === 'undefined') ? 'main' : 'auto'; good.clear(); stop(); }
  use('auto');

  PX.vision = { ask, free, use, MS, where: () => last, loaded: () => !!wk };
  PX.beauty = { detect: (canvas) => ask('face', canvas, 1280), detectPose: (canvas) => ask('pose', canvas, 1024) };
})();
