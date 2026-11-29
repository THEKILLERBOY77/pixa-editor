// Node-проверки: PNG-поток (CompressionStream и stored), EXIF build/parse.
const zlib = require('zlib');
require('../../core/png-stream.js'); require('../../core/exif.js');
const { PXPngStream, PXExif, PXcrc32 } = globalThis;
function readPng(buf) {
  let p = 8, idat = [], ihdr = null, exif = null;
  while (p < buf.length) {
    const len = buf.readUInt32BE(p), type = buf.toString('ascii', p + 4, p + 8), data = buf.subarray(p + 8, p + 8 + len);
    const crc = buf.readUInt32BE(p + 8 + len); if (crc !== zlib.crc32(buf.subarray(p + 4, p + 8 + len))) throw new Error('CRC ' + type);
    if (type === 'IHDR') ihdr = { w: data.readUInt32BE(0), h: data.readUInt32BE(4), ct: data[9] };
    if (type === 'IDAT') idat.push(data); if (type === 'eXIf') exif = data;
    p += 12 + len;
  }
  const raw = zlib.inflateSync(Buffer.concat(idat)), bpp = ihdr.ct === 6 ? 4 : 3, st = ihdr.w * bpp;
  const out = Buffer.alloc(ihdr.w * ihdr.h * 4); let prev = Buffer.alloc(st);
  for (let y = 0; y < ihdr.h; y++) {
    const f = raw[y * (st + 1)], row = Buffer.from(raw.subarray(y * (st + 1) + 1, (y + 1) * (st + 1)));
    for (let i = 0; i < st; i++) { const a = i >= bpp ? row[i - bpp] : 0, b = prev[i]; if (f === 1) row[i] = (row[i] + a) & 255; else if (f === 2) row[i] = (row[i] + b) & 255; else if (f !== 0) throw new Error('filter ' + f); }
    for (let x = 0; x < ihdr.w; x++) { for (let c = 0; c < 3; c++) out[(y * ihdr.w + x) * 4 + c] = row[x * bpp + c]; out[(y * ihdr.w + x) * 4 + 3] = bpp === 4 ? row[x * 4 + 3] : 255; }
    prev = row;
  }
  return { ...ihdr, data: out, exif };
}
(async () => {
  const W = 301, H = 157, d = new Uint8ClampedArray(W * H * 4);
  for (let i = 0; i < d.length; i++) d[i] = (i * 31 + (i >> 9)) & 255;
  const tags = { Make: 'Apple', Model: 'iPhone 15 Pro', DateTimeOriginal: '2026:11:01 12:34:56', OffsetTimeOriginal: '+03:00' };
  const tiff = PXExif.build(tags, W, H);
  for (const forceStored of [false, true]) for (const alpha of [true, false]) {
    const e = new PXPngStream({ width: W, height: H, alpha, exif: tiff, forceStored });
    const parts = [...e.header()]; let y = 0;
    for (const n of [7, 50, 1, 200]) { const k = Math.min(n, H - y); if (k <= 0) break; await e.rows(d.subarray(y * W * 4, (y + k) * W * 4), k); y += k; }
    parts.push(...(await e.finish()));
    const r = readPng(Buffer.concat(parts.map((p) => Buffer.from(p))));
    let bad = 0; for (let i = 0; i < d.length; i++) { const want = (i % 4 === 3 && !alpha) ? 255 : d[i]; if (r.data[i] !== want) bad++; }
    if (r.w !== W || r.h !== H || bad) throw new Error(`PNG ${forceStored ? 'stored' : 'deflate'} alpha=${alpha}: ${bad} неверных байт`);
    const ex = PXExif.parse(Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe1, (tiff.length + 8) >> 8, (tiff.length + 8) & 255]), Buffer.from('Exif\0\0', 'binary'), Buffer.from(r.exif), Buffer.from([0xff, 0xd9])]));
    if (ex.tags.DateTimeOriginal !== tags.DateTimeOriginal || ex.tags.Model !== tags.Model || ex.orientation !== 1) throw new Error('EXIF ' + JSON.stringify(ex));
    console.log(`ok PNG ${forceStored ? 'stored ' : 'deflate'} alpha=${alpha} + eXIf`);
  }
})().catch((e) => { console.error('FAIL', e.message); process.exit(1); });
