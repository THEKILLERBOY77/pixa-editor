// Машинное зрение на устройстве: MediaPipe Tasks Vision из vendor/mediapipe (без сети).
// Один и тот же код считает в воркере (core/vision.worker.js) и в основном потоке — где именно, решает PX.vision (beauty.js).
//   PXVision.run('person' | 'face' | 'pose', картинка, папка MediaPipe, () => холст) → результат простыми данными
(function (root) {
  'use strict';
  const TASK = {
    person: ['ImageSegmenter', 'selfie_segmenter.tflite', { outputConfidenceMasks: true, outputCategoryMask: false }],
    face: ['FaceLandmarker', 'face_landmarker.task', { numFaces: 6, minFaceDetectionConfidence: 0.4, minFacePresenceConfidence: 0.4 }],
    pose: ['PoseLandmarker', 'pose_landmarker_full.task', { numPoses: 4, minPoseDetectionConfidence: 0.5, minPosePresenceConfidence: 0.5 }],
  };
  let lib = null, line = Promise.resolve(); const made = {};

  // Холст для WebGL библиотеки передаём сами: она узнаёт Safari по строке браузера, а в приложении с экрана «Домой»
  // слова Safari там нет, и на iOS 16 она взяла бы OffscreenCanvas, который WebGL ещё не умеет.
  async function task(kind, base, canvas) {
    if (made[kind]) return made[kind];
    if (!lib) { const v = await import(base + 'vision_bundle.mjs'); lib = { v, files: await v.FilesetResolver.forVisionTasks(base + 'wasm') }; }
    const [cls, model, opt] = TASK[kind];
    return (made[kind] = await lib.v[cls].createFromOptions(lib.files, Object.assign({ baseOptions: { modelAssetPath: base + 'models/' + model, delegate: 'CPU' }, runningMode: 'IMAGE', canvas: canvas() }, opt)));
  }

  // Маска «человек» от модели (256×256): {w, h, a: 0..1}. Из нескольких масок — та, где центр ярче краёв.
  function person(res) {
    const list = res.confidenceMasks || []; if (!list.length) throw new Error('Модель не вернула маску');
    let best = null, top = -1e9;
    for (const m of list) {
      const w = m.width, h = m.height, a = m.getAsFloat32Array(); let cs = 0, cn = 0, bs = 0, bn = 0;
      for (let y = 0; y < h; y += 2) for (let x = 0; x < w; x += 2) {
        const v = a[y * w + x];
        if (x > w * 0.25 && x < w * 0.75 && y > h * 0.25 && y < h * 0.75) { cs += v; cn++; } else if (x < w * 0.1 || x > w * 0.9 || y < h * 0.1 || y > h * 0.9) { bs += v; bn++; }
      }
      const score = cs / Math.max(1, cn) - bs / Math.max(1, bn); if (score > top) { top = score; best = { w, h, a: new Float32Array(a) }; }
    }
    try { list.forEach((m) => m.close && m.close()); } catch (e) { /* уже закрыты */ }
    if (top < 0) for (let i = 0; i < best.a.length; i++) best.a[i] = 1 - best.a[i]; // модель отметила фон
    return best;
  }
  const READ = {
    person: (t, img) => person(t.segment(img)),
    // лица: 478 точек {x, y} в долях кадра; слева направо — номера лиц стабильны
    face: (t, img) => (t.detect(img).faceLandmarks || []).map((f) => f.map((p) => ({ x: p.x, y: p.y }))).sort((a, b) => a[1].x - b[1].x),
    // фигуры: 33 точки {x, y, v}, v — видимость 0..1
    pose: (t, img) => (t.detect(img).landmarks || []).map((f) => f.map((p) => ({ x: p.x, y: p.y, v: p.visibility == null ? 1 : p.visibility }))).sort((a, b) => a[0].x - b[0].x),
  };

  // Запросы — строго по одному: загрузчик MediaPipe хранит модуль в общей переменной, две загрузки сразу мешают друг другу.
  // onRun — модель загружена, начинается сам расчёт.
  function run(kind, img, base, canvas, onRun) {
    const p = line.then(async () => { const t = await task(kind, base, canvas); if (onRun) onRun(); return READ[kind](t, img); });
    line = p.catch(() => {}); return p;
  }
  // Закрыть нейросети (после расчётов, что уже идут). Часто не вызывать: контекст WebGL освободится не сразу, см. free в beauty.js
  function close() { line = line.then(() => { for (const k in made) { try { made[k].close(); } catch (e) { /* уже закрыта */ } delete made[k]; } }); return line; }
  root.PXVision = { run, close };
})(typeof self !== 'undefined' ? self : globalThis);
