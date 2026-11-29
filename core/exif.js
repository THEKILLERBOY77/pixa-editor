// EXIF: чтение ориентации и важных тегов из JPEG, запись минимального EXIF (TIFF) для результата.
(function (root) {
  'use strict';
  const TAGS = { 0x010f: 'Make', 0x0110: 'Model', 0x0131: 'Software', 0x0132: 'DateTime', 0x9003: 'DateTimeOriginal', 0x9004: 'DateTimeDigitized', 0x9010: 'OffsetTime', 0x9011: 'OffsetTimeOriginal', 0xa434: 'LensModel' };
  const IFD0_OUT = [[0x010f, 'Make'], [0x0110, 'Model'], [0x0131, 'Software'], [0x0132, 'DateTime']];
  const EXIF_OUT = [[0x9003, 'DateTimeOriginal'], [0x9004, 'DateTimeDigitized'], [0x9010, 'OffsetTime'], [0x9011, 'OffsetTimeOriginal'], [0xa434, 'LensModel']];

  // Находит TIFF-блок EXIF в JPEG. Возвращает DataView или null.
  function findTiff(buf) {
    const b = new Uint8Array(buf);
    if (b[0] !== 0xff || b[1] !== 0xd8) return null;
    let p = 2;
    while (p + 4 < b.length) {
      if (b[p] !== 0xff) return null;
      const m = b[p + 1], len = (b[p + 2] << 8) | b[p + 3];
      if (m === 0xda || m === 0xd9) return null;
      if (m === 0xe1 && b[p + 4] === 0x45 && b[p + 5] === 0x78 && b[p + 6] === 0x69 && b[p + 7] === 0x66) return new DataView(b.buffer, b.byteOffset + p + 10, len - 8);
      p += 2 + len;
    }
    return null;
  }
  // Размер кадра из SOF (до EXIF-поворота).
  function jpegSize(buf) {
    const b = new Uint8Array(buf); let p = 2;
    while (p + 9 < b.length) {
      if (b[p] !== 0xff) return null;
      const m = b[p + 1], len = (b[p + 2] << 8) | b[p + 3];
      if ((m >= 0xc0 && m <= 0xc3) || (m >= 0xc5 && m <= 0xc7) || (m >= 0xc9 && m <= 0xcb) || (m >= 0xcd && m <= 0xcf)) return { h: (b[p + 5] << 8) | b[p + 6], w: (b[p + 7] << 8) | b[p + 8] };
      p += 2 + len;
    }
    return null;
  }
  function parse(buf) {
    const res = { orientation: 1, tags: {}, size: null };
    try { res.size = jpegSize(buf); } catch (e) {}
    const dv = (() => { try { return findTiff(buf); } catch (e) { return null; } })();
    if (!dv || dv.byteLength < 8) return res;
    const le = dv.getUint16(0) === 0x4949;
    const u16 = (o) => dv.getUint16(o, le), u32 = (o) => dv.getUint32(o, le);
    const ascii = (o, n) => { let s = ''; for (let i = 0; i < n; i++) { const c = dv.getUint8(o + i); if (!c) break; s += String.fromCharCode(c); } return s; };
    const readIfd = (off, cb) => {
      if (off + 2 > dv.byteLength) return;
      const n = u16(off);
      for (let i = 0; i < n; i++) {
        const e = off + 2 + i * 12; if (e + 12 > dv.byteLength) break;
        const tag = u16(e), type = u16(e + 2), cnt = u32(e + 4), vo = e + 8;
        cb(tag, type, cnt, vo, () => (cnt > 4 ? u32(vo) : vo));
      }
    };
    try {
      let exifOff = 0;
      readIfd(u32(4), (tag, type, cnt, vo, ptr) => {
        if (tag === 0x0112) res.orientation = u16(vo) || 1;
        else if (tag === 0x8769) exifOff = u32(vo);
        else if (TAGS[tag] && type === 2) res.tags[TAGS[tag]] = ascii(ptr(), cnt);
      });
      if (exifOff) readIfd(exifOff, (tag, type, cnt, vo, ptr) => { if (TAGS[tag] && type === 2) res.tags[TAGS[tag]] = ascii(ptr(), cnt); });
    } catch (e) {}
    if (res.orientation < 1 || res.orientation > 8) res.orientation = 1;
    return res;
  }

  // Минимальный EXIF для результата (big-endian TIFF): Orientation=1, размеры, дата съёмки, камера.
  function build(tags, w, h) {
    tags = tags || {};
    const ifd0 = IFD0_OUT.filter(([, k]) => tags[k]).map(([t, k]) => ({ t, type: 2, s: tags[k] }));
    ifd0.push({ t: 0x0112, type: 3, v: 1 });
    const exif = EXIF_OUT.filter(([, k]) => tags[k]).map(([t, k]) => ({ t, type: 2, s: tags[k] }));
    exif.push({ t: 0xa002, type: 4, v: w }, { t: 0xa003, type: 4, v: h });
    ifd0.push({ t: 0x8769, type: 4, v: 0 }); // указатель на Exif IFD, заполняется ниже
    ifd0.sort((a, b) => a.t - b.t); exif.sort((a, b) => a.t - b.t);
    const ifdSize = (n) => 2 + n * 12 + 4;
    const strBytes = (list) => list.filter((e) => e.type === 2 && e.s.length + 1 > 4).reduce((s, e) => s + e.s.length + 1 + ((e.s.length + 1) & 1), 0);
    const off0 = 8, data0 = off0 + ifdSize(ifd0.length), offE = data0 + strBytes(ifd0), dataE = offE + ifdSize(exif.length);
    const total = dataE + strBytes(exif);
    const out = new Uint8Array(total), dv = new DataView(out.buffer);
    out.set([0x4d, 0x4d, 0, 42]); dv.setUint32(4, off0);
    const writeIfd = (list, off, dataOff) => {
      dv.setUint16(off, list.length);
      list.forEach((e, i) => {
        const p = off + 2 + i * 12; dv.setUint16(p, e.t); dv.setUint16(p + 2, e.type);
        if (e.type === 2) {
          const bytes = e.s.length + 1; dv.setUint32(p + 4, bytes);
          const dst = bytes > 4 ? dataOff : p + 8;
          for (let k = 0; k < e.s.length; k++) out[dst + k] = e.s.charCodeAt(k) & 0x7f;
          if (bytes > 4) { dv.setUint32(p + 8, dataOff); dataOff += bytes + (bytes & 1); }
        } else if (e.type === 3) { dv.setUint32(p + 4, 1); dv.setUint16(p + 8, e.v); }
        else { dv.setUint32(p + 4, 1); dv.setUint32(p + 8, e.t === 0x8769 ? offE : e.v); }
      });
      dv.setUint32(off + 2 + list.length * 12, 0);
    };
    writeIfd(ifd0, off0, data0);
    writeIfd(exif, offE, dataE);
    return out;
  }

  // Применяет EXIF-ориентацию как матрицу canvas: из «сырых» координат (w×h) в ориентированные.
  function orientMatrix(o, w, h) {
    switch (o) {
      case 2: return [-1, 0, 0, 1, w, 0];
      case 3: return [-1, 0, 0, -1, w, h];
      case 4: return [1, 0, 0, -1, 0, h];
      case 5: return [0, 1, 1, 0, 0, 0];
      case 6: return [0, 1, -1, 0, h, 0];
      case 7: return [0, -1, -1, 0, h, w];
      case 8: return [0, -1, 1, 0, 0, w];
      default: return [1, 0, 0, 1, 0, 0];
    }
  }
  root.PXExif = { parse, build, jpegSize, orientMatrix, findTiff };
})(typeof self !== 'undefined' ? self : globalThis);
