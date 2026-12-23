// Нейросети MediaPipe в фоне: пока они считают, страница не замирает, а закрытый воркер сразу отдаёт их память.
// Нужен WebGL в воркере (OffscreenCanvas, Safari 17+). Если его нет, страница считает сама (PX.vision в beauty.js).
// Воркер обычный, не модульный: MediaPipe подгружает wasm через importScripts.
importScripts('vision.js?v=' + self.name); // имя воркера — версия, см. U.worker
const canvas = () => new OffscreenCanvas(1, 1);

// Картинка попадает в нейросеть через текстуру WebGL. Проверяем этот путь заранее: положили пиксели — прочитали те же.
function glWorks() {
  const gl = canvas().getContext('webgl2'); if (!gl) return false;
  const px = new Uint8ClampedArray(16).map((_, i) => (i % 4 === 3 ? 255 : 30 + i * 15)), out = new Uint8Array(16), t = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, new ImageData(px, 2, 2));
  gl.bindFramebuffer(gl.FRAMEBUFFER, gl.createFramebuffer()); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
  gl.readPixels(0, 0, 2, 2, gl.RGBA, gl.UNSIGNED_BYTE, out);
  const x = gl.getExtension('WEBGL_lose_context'); if (x) x.loseContext(); // iOS держит мало контекстов WebGL сразу
  return px.every((v, i) => Math.abs(v - out[i]) < 2);
}
let ready = false;
try { ready = glWorks(); } catch (e) { /* OffscreenCanvas или WebGL в воркере нет */ }
postMessage({ ready });

onmessage = async ({ data: { id, kind, px, w, h, base } }) => {
  try {
    const r = await PXVision.run(kind, new ImageData(new Uint8ClampedArray(px), w, h), base, canvas, () => postMessage({ id, run: true }));
    postMessage({ id, r }, r.a ? [r.a.buffer] : []);
  } catch (e) { postMessage({ id, err: (e && e.message) || String(e) }); }
};
