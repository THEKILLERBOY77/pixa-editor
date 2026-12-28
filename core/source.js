// Исходник: файл хранится как есть (Blob), для превью строится прокси ≤ 2560 px,
// полное разрешение декодируется только на время экспорта.
(function (root) {
  'use strict';
  const PROXY_MAX = 2560;
  let loaded = 0;
  let autoOrient = null; // применяет ли браузер EXIF-ориентацию при декодировании
  // Файл есть, а байты больше не отдаются: iPhone убрал временную копию выбранного фото. Это не «файл повреждён»
  const gone = () => Object.assign(new Error('Исходный файл больше не читается — выберите это фото ещё раз'), { name: 'SourceGone' });

  async function decode(blob) {
    if (typeof createImageBitmap === 'function') {
      try { return await createImageBitmap(blob); } catch (e) { /* например HEIC в старых версиях — пробуем <img> */ }
    }
    const url = URL.createObjectURL(blob);
    try { const img = new Image(); img.src = url; await img.decode(); return img; }
    catch (e) {
      console.warn(e); try { await blob.slice(0, 1).arrayBuffer(); } catch (e2) { throw gone(); }
      throw new Error('Не удалось открыть файл: это не фото или файл повреждён');
    }
    finally { setTimeout(() => URL.revokeObjectURL(url), 1000); }
  }
  // Есть ли в картинке прозрачные точки (просмотр полосами, до первой найденной)
  function alphaIn(c) {
    const x = c.getContext('2d'), W = c.width, H = c.height, band = Math.max(1, Math.floor(262144 / W));
    for (let y = 0; y < H; y += band) {
      const d = x.getImageData(0, y, W, Math.min(band, H - y)).data;
      for (let i = 3; i < d.length; i += 4) if (d[i] < 255) return true;
    }
    return false;
  }
  const dims = (im) => [im.naturalWidth || im.width, im.naturalHeight || im.height];
  const close = (im) => { try { im && im.close && im.close(); } catch (e) {} };

  // Проверка по размерам: JPEG 16×8 с Orientation=6 (поворот 90°). Если браузер поворачивает сам,
  // декодированный кадр будет 8×16. (Проверка по цвету пикселя ненадёжна: JPEG смешивает цвета.)
  async function probeAutoOrient() {
    if (autoOrient !== null) return autoOrient;
    try {
      const c = document.createElement('canvas'); c.width = 16; c.height = 8;
      c.getContext('2d').fillRect(0, 0, 16, 8);
      const jpg = new Uint8Array(await (await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.9))).arrayBuffer());
      const tiff = [0x4d, 0x4d, 0, 0x2a, 0, 0, 0, 8, 0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, 6, 0, 0, 0, 0, 0, 0];
      const app1 = [0xff, 0xe1, 0, tiff.length + 8, 0x45, 0x78, 0x69, 0x66, 0, 0, ...tiff];
      const withExif = new Uint8Array(jpg.length + app1.length); withExif.set(jpg.subarray(0, 2)); withExif.set(app1, 2); withExif.set(jpg.subarray(2), 2 + app1.length);
      const im = await decode(new Blob([withExif], { type: 'image/jpeg' }));
      const [w, h] = dims(im); close(im);
      autoOrient = w === 8 && h === 16;
    } catch (e) { autoOrient = true; } // современные браузеры поворачивают сами
    return autoOrient;
  }

  class Source {
    // Своя копия выбранного файла. File из галереи iPhone — ссылка на временный файл: система удаляет его, когда захочет,
    // и сохранение, которое декодирует исходник заново, падало бы. Байты в памяти никуда не денутся
    static async own(file) {
      if (!(file instanceof File)) return file;
      try { return new Blob([await file.arrayBuffer()], { type: file.type }); } catch (e) { console.warn(e); throw gone(); }
    }
    // Загружает файл/Blob. Возвращает готовый исходник с прокси.
    static async load(blob, opts = {}) {
      const s = new Source(); s.id = 'src' + ++loaded; // ключ всех кэшей конвейера: у двух фото он не должен совпасть (пакет)
      s.blob = blob; s.type = blob.type || 'image/jpeg';
      const head = await blob.slice(0, 256 * 1024).arrayBuffer().catch((e) => { console.warn(e); throw gone(); });
      const ex = root.PXExif.parse(head);
      s.exif = ex.tags; s.fileOrientation = ex.orientation;
      let auto = await probeAutoOrient();
      const im = await decode(blob);
      const [rw, rh] = dims(im);
      // Страховка по конкретному файлу: при повороте на 90° видно по размерам, повернул ли браузер.
      if (ex.size && ex.orientation >= 5 && ex.size.w !== ex.size.h) auto = rw === ex.size.h && rh === ex.size.w ? true : rw === ex.size.w && rh === ex.size.h ? false : auto;
      // Если браузер уже повернул картинку — ориентация 1; иначе поворачиваем сами матрицей.
      s.orientation = auto ? 1 : ex.orientation;
      s.rawW = rw; s.rawH = rh;
      const swap = s.orientation >= 5;
      s.w = swap ? rh : rw; s.h = swap ? rw : rh;
      s.m = root.PXExif.orientMatrix(s.orientation, rw, rh);
      // Safari может уменьшить очень большую картинку при декодировании — проверяем по SOF.
      if (ex.size) { const ow = ex.orientation >= 5 ? ex.size.h : ex.size.w; s.declaredW = ow; s.downscaled = Math.abs(ow - s.w) > 2; }
      const maxTex = opts.maxTex || 4096;
      const pmax = Math.min(PROXY_MAX, maxTex);
      s.ps = Math.min(1, pmax / Math.max(s.w, s.h));
      s.proxy = document.createElement('canvas');
      s.proxy.width = Math.max(1, Math.round(s.w * s.ps)); s.proxy.height = Math.max(1, Math.round(s.h * s.ps));
      const px = s.proxy.getContext('2d');
      px.imageSmoothingEnabled = true; px.imageSmoothingQuality = 'high';
      px.setTransform(...root.PXGeom.M.mul(root.PXGeom.M.S(s.proxy.width / s.w, s.proxy.height / s.h), s.m));
      px.drawImage(im, 0, 0);
      close(im);
      // прозрачность самого файла (PNG, WebP, HEIC с альфой) — такое фото сохраняется только в PNG
      s.hasAlpha = !/jpe?g/i.test(s.type) && alphaIn(s.proxy);
      return s;
    }
    // Полное разрешение для экспорта. Обязательно вызвать .release() у результата.
    // Фото уже открывали, значит оно не повреждено: не раскрылось — пробуем ещё раз, с байтами из «Проектов», если они там есть
    // (again задаёт редактор). Снова нет — либо байты больше не отдают (SourceGone), либо не хватило памяти
    async full() {
      let im;
      try { im = await decode(this.blob); }
      catch (e) {
        const b = this.again && (await this.again().catch((e2) => console.warn(e2)));
        try { im = await decode(b || this.blob); if (b) this.blob = b; }
        catch (e2) { throw e.name === 'SourceGone' ? e : new Error('не хватило памяти, чтобы раскрыть фото в полном размере. Закройте другие приложения и повторите'); }
      }
      return { img: im, m: this.m, release: () => close(im) };
    }
    // Рисует исходник в ctx через матрицу M (px ориентированного исходника → px холста).
    // Если масштаб ≤ прокси — рисуем прокси, иначе нужен full.
    draw(ctx, Mx, full) {
      const G = root.PXGeom.M;
      const sc = G.scale(Mx);
      ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
      if (!full || sc <= this.ps * 1.001) {
        ctx.setTransform(...G.mul(Mx, G.S(this.w / this.proxy.width, this.h / this.proxy.height)));
        ctx.drawImage(this.proxy, 0, 0);
      } else {
        ctx.setTransform(...G.mul(Mx, full.m));
        ctx.drawImage(full.img, 0, 0);
      }
      ctx.setTransform(1, 0, 0, 1, 0, 0);
    }
  }
  root.PXSource = Source;
  root.PXSource.probeAutoOrient = probeAutoOrient;
})(typeof self !== 'undefined' ? self : globalThis);
