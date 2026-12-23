// Мини-сервер статики для тестов (без зависимостей). node tests/serve.js [порт]
// Для e2e-тестов офлайна умеет изображать плохую сеть и выкладку новой версии (только этот тестовый сервер):
//   /__fault?hang=1 — не отвечать вовсе («лай-фай»); /__fault?code=503&match=часть-пути&n=1 — ответить ошибкой
//   (n раз, без n — всегда; без match — на всё); /__fault?deploy=метка — «новая версия»: в sw.js к VER, в util.js к PX.VER и в конец app.js
//   добавляется метка (window.__DEPLOY); /__fault?reset — всё как обычно. Ответ — состояние и сколько отдано шрифтов и моделей.
const http = require('http'), fs = require('fs'), path = require('path');
const root = path.resolve(__dirname, '..');
const port = +process.argv[2] || +process.env.PORT || 8777;
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.webmanifest': 'application/manifest+json',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.wasm': 'application/wasm',
  '.task': 'application/octet-stream', '.tflite': 'application/octet-stream', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.cube': 'text/plain',
};
const fresh = () => ({ hang: false, rules: [], deploy: '', served: { fonts: 0, models: 0 } });
let fault = fresh();
const hung = [];
http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]);
  if (p === '/__fault') {
    const q = new URL(req.url, 'http://localhost').searchParams;
    if (q.has('reset')) { fault = fresh(); for (const r of hung.splice(0)) r.destroy(); }
    if (q.has('hang')) fault.hang = q.get('hang') === '1';
    if (q.has('code')) fault.rules.push({ code: +q.get('code'), match: q.get('match') || '', n: q.has('n') ? +q.get('n') : -1, hits: 0 });
    if (q.has('deploy')) fault.deploy = q.get('deploy');
    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    return res.end(JSON.stringify(fault));
  }
  if (fault.hang) { hung.push(res); return; }
  for (const f of fault.rules) if (f.n !== 0 && p.includes(f.match)) { if (f.n > 0) f.n--; f.hits++; res.writeHead(f.code, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }); return res.end(`<h1>${f.code}</h1>`); }
  if (p.endsWith('/')) p += 'index.html';
  const file = path.join(root, p);
  if (!file.startsWith(root) || file.includes(`${path.sep}node_modules${path.sep}`)) { res.writeHead(403); return res.end(); }
  fs.readFile(file, (err, buf) => {
    if (err) { res.writeHead(404); return res.end('not found'); }
    if (fault.deploy && p === '/sw.js') buf = Buffer.from(String(buf).replace(/const VER = '([^']+)'/, `const VER = '$1-${fault.deploy}'`));
    if (fault.deploy && p === '/util.js') buf = Buffer.from(String(buf).replace(/PX\.VER = '([^']+)'/, `PX.VER = '$1-${fault.deploy}'`));
    if (fault.deploy && p === '/app.js') buf = Buffer.concat([buf, Buffer.from(`\nwindow.__DEPLOY = ${JSON.stringify(fault.deploy)};\n`)]);
    if (/\.(woff2?|ttf|otf)$/.test(p)) fault.served.fonts++; else if (p.includes('/vendor/mediapipe/')) fault.served.models++;
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    res.end(buf);
  });
}).listen(port, () => console.log(`Pixa: http://localhost:${port}/`));
