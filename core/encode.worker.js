// Воркер кодирования: принимает полосы строк RGBA и потоково собирает JPEG или PNG.
// Сообщения: {cmd:'init', format, width, height, quality, alpha, exif} → {cmd:'rows', rgba(ArrayBuffer), n} … → {cmd:'end'}
importScripts('../vendor/jpeg-stream/jpeg-stream.js?v=' + self.name, 'png-stream.js?v=' + self.name); // имя воркера — версия, см. U.worker
let enc = null, fmt = null, parts = [];
self.onmessage = async (e) => {
  const m = e.data;
  try {
    if (m.cmd === 'init') {
      fmt = m.format; parts = [];
      if (fmt === 'jpeg') { enc = new PXJpegStream({ width: m.width, height: m.height, quality: m.quality, exif: m.exif }); parts.push(enc.header()); }
      else { enc = new PXPngStream({ width: m.width, height: m.height, alpha: m.alpha, exif: m.exif }); parts.push(...enc.header()); }
      self.postMessage({ cmd: 'ready' });
    } else if (m.cmd === 'rows') {
      const rgba = new Uint8ClampedArray(m.rgba);
      if (fmt === 'jpeg') parts.push(enc.rows(rgba, m.n)); else await enc.rows(rgba, m.n);
      self.postMessage({ cmd: 'ack', id: m.id });
    } else if (m.cmd === 'end') {
      if (fmt === 'jpeg') parts.push(enc.finish()); else parts.push(...(await enc.finish()));
      const blob = new Blob(parts, { type: fmt === 'jpeg' ? 'image/jpeg' : 'image/png' });
      parts = []; enc = null;
      self.postMessage({ cmd: 'done', blob });
    }
  } catch (err) { self.postMessage({ cmd: 'error', message: String(err && err.message || err) }); }
};
