// Потоковый PNG-энкодер Pixa: строки → фильтр Sub/Up → zlib (CompressionStream 'deflate', либо stored-блоки).
// Работает и в окне, и в воркере. RGBA 8 бит, опционально чанк eXIf.
(function (root) {
  'use strict';
  const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  function crc32(buf) { let crc = 0xffffffff; for (let i = 0; i < buf.length; i++) crc = CRC[(crc ^ buf[i]) & 255] ^ (crc >>> 8); return (crc ^ 0xffffffff) >>> 0; }
  function chunk(type, data) {
    const out = new Uint8Array(12 + data.length), dv = new DataView(out.buffer);
    dv.setUint32(0, data.length);
    for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
    out.set(data, 8);
    dv.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
    return out;
  }

  class PXPngStream {
    // opts: {width, height, alpha (true — RGBA, false — RGB), exif: Uint8Array TIFF}
    constructor(opts) {
      this.w = opts.width; this.h = opts.height; this.alpha = opts.alpha !== false; this.exif = opts.exif;
      this.bpp = this.alpha ? 4 : 3; this.parts = []; this.prev = new Uint8Array(this.w * this.bpp); this.rowsDone = 0;
      this.native = typeof CompressionStream === 'function' && !opts.forceStored;
      if (this.native) {
        const cs = new CompressionStream('deflate');
        this.writer = cs.writable.getWriter();
        this.reader = cs.readable.getReader();
        this.pump = (async () => { for (;;) { const { value, done } = await this.reader.read(); if (done) break; if (value && value.length) this.parts.push(chunk('IDAT', value)); } })();
      } else { this.adler = [1, 0]; this.pending = []; this.pendingLen = 0; this.parts.push(chunk('IDAT', new Uint8Array([0x78, 0x01]))); }
    }
    header() {
      const ih = new Uint8Array(13), dv = new DataView(ih.buffer);
      dv.setUint32(0, this.w); dv.setUint32(4, this.h); ih[8] = 8; ih[9] = this.alpha ? 6 : 2;
      const head = [new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ih)];
      if (this.exif && this.exif.length) head.push(chunk('eXIf', this.exif));
      return head;
    }
    _filterRow(src) { // src: RGBA строки
      const w = this.w, bpp = this.bpp, row = new Uint8Array(1 + w * bpp);
      const cur = new Uint8Array(w * bpp);
      if (bpp === 4) cur.set(src); else for (let x = 0, j = 0; x < w; x++, j += 3) { cur[j] = src[x * 4]; cur[j + 1] = src[x * 4 + 1]; cur[j + 2] = src[x * 4 + 2]; }
      // эвристика: фильтр Up для всех строк кроме первой (Sub), хорошо для фото
      if (this.rowsDone === 0) { row[0] = 1; for (let i = 0; i < cur.length; i++) row[1 + i] = cur[i] - (i >= bpp ? cur[i - bpp] : 0); }
      else { row[0] = 2; const p = this.prev; for (let i = 0; i < cur.length; i++) row[1 + i] = cur[i] - p[i]; }
      this.prev = cur; this.rowsDone++;
      return row;
    }
    async rows(rgba, n) {
      const stride = this.w * 4;
      for (let i = 0; i < n && this.rowsDone < this.h; i++) {
        const r = this._filterRow(rgba.subarray(i * stride, (i + 1) * stride));
        if (this.native) await this.writer.write(r); else this._stored(r);
      }
    }
    _stored(data) { // несжатые deflate-блоки (запасной вариант без CompressionStream)
      let [a, b] = this.adler;
      for (let i = 0; i < data.length; i++) { a = (a + data[i]) % 65521; b = (b + a) % 65521; }
      this.adler = [a, b];
      this.pending.push(data); this.pendingLen += data.length;
      while (this.pendingLen >= 65535) this._flushStored(false);
    }
    _flushStored(final) {
      const all = new Uint8Array(this.pendingLen); let o = 0; for (const p of this.pending) { all.set(p, o); o += p.length; }
      const n = Math.min(65535, all.length), blk = new Uint8Array(5 + n);
      blk[0] = final && n === all.length ? 1 : 0; blk[1] = n & 255; blk[2] = n >> 8; blk[3] = ~n & 255; blk[4] = (~n >> 8) & 255;
      blk.set(all.subarray(0, n), 5);
      this.parts.push(chunk('IDAT', blk));
      this.pending = [all.subarray(n)]; this.pendingLen = all.length - n;
    }
    async finish() {
      if (this.native) { await this.writer.close(); await this.pump; }
      else {
        do { this._flushStored(true); } while (this.pendingLen > 0); // последний блок помечается final
        const [a, b] = this.adler, ad = new Uint8Array(4); new DataView(ad.buffer).setUint32(0, ((b << 16) | a) >>> 0);
        this.parts.push(chunk('IDAT', ad));
      }
      this.parts.push(chunk('IEND', new Uint8Array(0)));
      const p = this.parts; this.parts = []; return p;
    }
  }
  root.PXPngStream = PXPngStream; root.PXcrc32 = crc32;
})(typeof self !== 'undefined' ? self : globalThis);
