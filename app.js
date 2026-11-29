// Pixa — интерфейс редактора на недеструктивном ядре (core/*).
(() => {
  const U = PX.U, G = PXGeom, M = G.M, D = PXDoc, R = PXRender;
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => Array.from(el.querySelectorAll(s));
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

  /* ================= справочники ================= */
  const ADJ = [['exposure', 'Экспозиция', -100, 100], ['brightness', 'Яркость', -100, 100], ['contrast', 'Контраст', -100, 100], ['saturation', 'Насыщенность', -100, 100],
    ['vibrance', 'Живость', -100, 100], ['warmth', 'Температура', -100, 100], ['tint', 'Оттенок', -100, 100], ['highlights', 'Света', -100, 100], ['shadows', 'Тени', -100, 100],
    ['fade', 'Выцветание', 0, 100], ['sharpen', 'Резкость', 0, 100], ['vignette', 'Виньетка', -100, 100], ['grain', 'Зерно', 0, 100]];
  const TABS = [['crop', '✂️', 'Обрезка'], ['filters', '🎨', 'Фильтры'], ['adjust', '🎚', 'Настройка'], ['retouch', '💄', 'Ретушь'], ['erase', '🧽', 'Удаление'], ['bg', '🌄', 'Фон'],
    ['effects', '🪄', 'Эффекты'], ['text', '🔤', 'Текст'], ['stickers', '😀', 'Стикеры'], ['draw', '✏️', 'Рисунок'], ['frame', '🖼', 'Рамки']];
  const RATIOS = [['Свободно', 0], ['Оригинал', -1], ['1:1', 1], ['4:5', 0.8], ['3:4', 0.75], ['9:16', 9 / 16], ['16:9', 16 / 9], ['3:2', 1.5], ['2:3', 2 / 3]];
  const COLORS = ['#ffffff', '#000000', '#ff3b5c', '#ffd60a', '#30d158', '#0a84ff', '#bf5af2', '#ff9f0a', '#c8f53d', '#ff6ec7'];
  const EMOJI = '😀 😂 🥹 😍 🥰 😎 🤩 😭 😡 🥳 😴 🤔 🙈 👍 👏 🙌 🙏 💪 ✌️ 👀 💋 ❤️ 🧡 💛 💚 💙 💜 🖤 💔 💖 ✨ ⭐ 🌟 💫 🔥 💥 💯 ✅ 🎉 🎊 🎈 🎁 🎂 🍕 🍩 🍦 ☕ 🌸 🌹 🌻 🌈 ☀️ 🌙 ⚡ ❄️ 🌊 🍀 🐶 🐱 🦊 🦄 🦋 🐾 ✈️ 🎵 🎧 📸 👑 💎 🎀 🚀 👻'.split(' ');
  const LIPS = [['Нюд', '#c98a7a'], ['Роза', '#e0607e'], ['Красная', '#c8102e'], ['Коралл', '#ff6f61'], ['Вишня', '#8b1a3a'], ['Фиолет', '#9b3d7a']];
  const BP = [['smooth', 'Гладкая кожа'], ['whiten', 'Осветлить кожу'], ['slim', 'Овал лица'], ['bigEyes', 'Размер глаз'], ['eyes', 'Блеск глаз'], ['teeth', 'Белые зубы'], ['lips', 'Помада']];
  const BGFILL = [['#ffffff'], ['#000000'], ['#ff4d6d'], ['#4dabf7'], ['#51cf66'], ['#ffd43b'], ['#ff9a9e', '#fad0c4'], ['#a18cd1', '#fbc2eb'], ['#0f2027', '#2c5364']];
  const BLENDS = [['source-over', 'Обычный'], ['multiply', 'Умножение'], ['screen', 'Экран'], ['overlay', 'Перекрытие'], ['soft-light', 'Мягкий свет'], ['hard-light', 'Жёсткий свет'],
    ['color-dodge', 'Осветление основы'], ['color-burn', 'Затемнение основы'], ['lighten', 'Замена светлым'], ['darken', 'Замена тёмным'], ['difference', 'Разница'], ['exclusion', 'Исключение'],
    ['hue', 'Цветовой тон'], ['saturation', 'Насыщенность'], ['color', 'Цветность'], ['luminosity', 'Яркость']];
  const FRAMES = [['none', 'Нет'], ['white', 'Белая'], ['black', 'Чёрная'], ['polaroid', 'Полароид'], ['round', 'Скругление'], ['color', 'Цвет']];

  /* ================= состояние ================= */
  const E = {
    proj: null, src: null, srcBlob: null, an: { faces: undefined, personMask: null, maskBlob: null },
    doc: null, hist: null, draft: null, tab: 'filters', sel: null, P: null,
    adjKey: 'exposure', lip: 0, brush: { mode: 'pen', color: '#ff3b5c', size: 0.012 }, eraseSize: 0.04, erase: [], drawLayer: null,
    effDraft: null, view: { z: 1, x: 0, y: 0 }, cmp: false, split: null,
    prefs: { quality: 'original', format: 'auto', jpegQ: 100 },
  };
  const pipe = new R.Pipeline();
  pipe.gl = new PX.GL.Renderer(document.getElementById('gl'));
  pipe.gl.onRestore = () => { pipe.cache.clear(); render(); };
  const view = $('#view'), vctx = view.getContext('2d'), uic = $('#ui'), uctx = uic.getContext('2d'), orig = $('#orig');
  const wrap = $('#wrap'), stage = $('#stage'), panel = $('#panel'), cropEl = $('#crop');
  let TR = null;
  const cur = () => E.draft || E.doc;

  /* ================= служебное ================= */
  let toastT;
  function toast(msg, ms = 2800) { const t = $('#toast'); t.textContent = msg; t.classList.remove('hidden'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.add('hidden'), ms); }
  function busy(on, text, progress) {
    $('#busy').hidden = !on; if (text) $('#busyt').textContent = text;
    $('#busybar').hidden = progress == null; if (progress != null) $('#busybar i').style.width = Math.round(progress * 100) + '%';
  }
  async function task(text, fn) {
    busy(true, text); await U.nextFrame();
    try { return await fn(); } catch (e) { console.error(e); toast('Ошибка: ' + (e && e.message ? e.message : e), 5000); } finally { busy(false); }
  }
  function openSheet(html, onClose) { $('#sheet').innerHTML = html; $('#sheet').classList.remove('hidden'); $('#sheet-bg').classList.remove('hidden'); E.sheetClose = onClose || null; }
  function closeSheet() { $('#sheet').classList.add('hidden'); $('#sheet-bg').classList.add('hidden'); $('#sheet').innerHTML = ''; const f = E.sheetClose; E.sheetClose = null; if (f) f(); }
  $('#sheet-bg').onclick = closeSheet;

  /* ================= документ и история ================= */
  function setDraft(fn, o = {}) { if (!E.draft) E.draft = D.clone(E.doc); fn(E.draft); render(o); }
  function cancelDraft() { if (!E.draft) return; E.draft = null; E.effDraft = null; render(); }
  function commit() {
    if (E.draft) { E.doc = E.draft; E.draft = null; }
    E.effDraft = null;
    if (E.hist.push(E.doc)) scheduleSave();
    updHist(); render();
  }
  function setDoc(d) { E.doc = d; E.draft = null; if (E.hist.push(E.doc)) scheduleSave(); updHist(); render(); }
  function updHist() {
    $('#b-undo').disabled = !E.hist.canUndo; $('#b-redo').disabled = !E.hist.canRedo;
    let n = 0; D.walk(E.doc.layers, () => n++); $('#layers-n').textContent = E.doc.layers.length;
  }
  function undo() { E.draft = null; E.doc = E.hist.undo(); afterHistory(); }
  function redo() { E.draft = null; E.doc = E.hist.redo(); afterHistory(); }
  function afterHistory() { if (E.sel && !D.findLayer(E.doc, E.sel)) E.sel = null; E.drawLayer = null; updHist(); scheduleSave(); render(); renderPanel(); }

  /* ================= рендер ================= */
  let rq = 0, rFast = false, fullT = 0;
  function render(o = {}) {
    rFast = rFast || !!o.fast;
    if (rq) return;
    rq = requestAnimationFrame(() => { rq = 0; const fast = rFast; rFast = false; renderNow(fast); if (fast) { clearTimeout(fullT); fullT = setTimeout(() => renderNow(false), 300); } });
  }
  function renderNow(fast) {
    if (!E.src) return;
    try {
      const d = cur(), noCrop = E.tab === 'crop';
      if (E.split != null && !E.cmp) { pipe.preview(d, E.src, E.an, { fast, noCrop, original: true }); orig.width = pipe.gl.c.width; orig.height = pipe.gl.c.height; orig.getContext('2d').drawImage(pipe.gl.c, 0, 0); }
      E.P = pipe.preview(d, E.src, E.an, { fast, noCrop, original: E.cmp });
      compose(); fitStage(); syncCrop(); syncSplit();
    } catch (e) { console.error(e); toast('Ошибка отрисовки: ' + e.message, 5000); }
  }
  function env() { return { sw: E.src.w, sh: E.src.h, long: Math.max(E.src.w, E.src.h), flip: E.P.S.info.flip }; }
  function compose() {
    const g = pipe.gl.c;
    if (view.width !== g.width || view.height !== g.height) { view.width = uic.width = g.width; view.height = uic.height = g.height; }
    vctx.setTransform(1, 0, 0, 1, 0, 0); vctx.clearRect(0, 0, view.width, view.height); vctx.drawImage(g, 0, 0);
    if (!E.cmp) R.drawLayers(vctx, cur(), E.src, E.P.base, E.P.S.info.flip, null);
    drawUI();
  }
  function drawUI() {
    uctx.setTransform(1, 0, 0, 1, 0, 0); uctx.clearRect(0, 0, uic.width, uic.height);
    if (!E.P || E.cmp) return;
    const k = view.width / Math.max(1, view.getBoundingClientRect().width); // px холста на px экрана
    if (E.tab === 'erase' && E.erase.length) {
      uctx.save(); uctx.setTransform(...E.P.base); uctx.strokeStyle = uctx.fillStyle = 'rgba(255,60,90,.55)'; uctx.lineCap = uctx.lineJoin = 'round';
      const long = Math.max(E.src.w, E.src.h);
      for (const s of E.erase) {
        const pts = s.pts.map(([u, v]) => [u * E.src.w, v * E.src.h]); uctx.lineWidth = s.w * long;
        uctx.beginPath(); uctx.moveTo(pts[0][0], pts[0][1]);
        if (pts.length === 1) { uctx.arc(pts[0][0], pts[0][1], uctx.lineWidth / 2, 0, 7); uctx.fill(); } else { for (const p of pts) uctx.lineTo(p[0], p[1]); uctx.stroke(); }
      }
      uctx.restore();
    }
    const f = E.sel && D.findLayer(cur(), E.sel);
    if (f && (f.layer.kind === 'text' || f.layer.kind === 'sticker')) {
      const l = f.layer, [w, h] = R.measure(l, env()), m = R.objMatrix(E.P.base, l, env());
      uctx.save(); uctx.setTransform(...m);
      const sc = M.scale(m), pad = 8 * k / sc;
      uctx.strokeStyle = '#c8f53d'; uctx.lineWidth = 2 * k / sc; uctx.setLineDash([8 * k / sc, 6 * k / sc]);
      uctx.strokeRect(-w / 2 - pad, -h / 2 - pad, w + 2 * pad, h + 2 * pad);
      uctx.restore();
    }
  }
  function fitStage() {
    const cw = view.width, ch = view.height; if (!cw) return;
    const aw = stage.clientWidth - 16, ah = stage.clientHeight - 16, s = Math.min(aw / cw, ah / ch);
    wrap.style.width = Math.max(10, cw * s) + 'px'; wrap.style.height = Math.max(10, ch * s) + 'px';
    applyView();
  }
  function applyView() { const v = E.view; wrap.style.transform = v.z === 1 && !v.x && !v.y ? '' : `translate(${v.x}px,${v.y}px) scale(${v.z})`; }
  new ResizeObserver(() => fitStage()).observe(stage);

  // координаты
  const toCanvas = (cx, cy) => { const r = view.getBoundingClientRect(); return [((cx - r.left) * view.width) / r.width, ((cy - r.top) * view.height) / r.height]; };
  const canvasToSrc = (x, y) => M.apply(M.inv(E.P.base), x, y);
  const srcNorm = (x, y) => [x / E.src.w, y / E.src.h];
  // Доля длинной стороны кадра → доля длинной стороны исходника (толщины кистей, размер текста)
  function frameRelToSrc(rel) { const info = E.P.S.info; return (rel * Math.max(info.gw, info.gh)) / info.sc / Math.max(E.src.w, E.src.h); }
  function centerSrcNorm() { const info = E.P.S.info; const [x, y] = M.apply(info.Ainv, info.gw / 2, info.gh / 2); return srcNorm(x, y); }

  /* ================= вкладки и панели ================= */
  const sl = (label, key, min, max, val, extra = '') => `<label class="sl"><span>${label}</span><input type="range" data-in="${key}" min="${min}" max="${max}" value="${Math.round(val)}" ${extra}><b>${Math.round(val)}</b></label>`;
  const swatches = (list, curv, act) => `<div class="scroll">${list.map((c) => `<button class="sw ${c === curv ? 'on' : ''}" style="background:${c}" data-act="${act}" data-v="${c}"></button>`).join('')}</div>`;
  const pendbar = (okLabel = 'Применить') => `<div class="pendbar"><button data-act="draft-no">Отмена</button><button class="pri" data-act="draft-ok">${okLabel}</button></div>`;
  const opOf = (d, type) => d.ops.find((o) => o.type === type);

  function renderTabs() { $('#tabs').innerHTML = TABS.map(([id, ic, nm]) => `<button data-tab="${id}" class="${E.tab === id ? 'on' : ''}"><i>${ic}</i>${nm}</button>`).join(''); }
  function renderPanel() { const fn = PANELS[E.tab]; panel.innerHTML = fn ? fn() : ''; if (E.tab === 'filters') drawThumbs(); renderTabs(); }

  const PANELS = {
    crop() {
      const sel = E.cratioSel == null ? 0 : E.cratioSel;
      return `<div class="scroll">${RATIOS.map(([n, v]) => `<button class="chip ${sel === v ? 'on' : ''}" data-act="ratio" data-v="${v}">${n}</button>`).join('')}</div>
      <div class="scroll"><button class="chip" data-act="rot-l">⟲ Влево</button><button class="chip" data-act="rot-r">⟳ Вправо</button><button class="chip" data-act="flip-h">⇋ Зеркало</button><button class="chip" data-act="flip-v">⇅ Зеркало</button><button class="chip" data-act="geo-reset">Сбросить</button></div>
      <div class="pp">${sl('Выпрямить', 'straight', -45, 45, cur().geo.straighten)}</div>`;
    },
    filters() {
      const f = cur().color.filter;
      return `<div class="scroll" id="thumbs">${PX.GL.FILTERS.map((x, i) => `<button class="thumb ${f.id === x.id ? 'on' : ''}" data-act="filter" data-v="${x.id}"><canvas width="1" height="1" data-i="${i}"></canvas>${x.name}</button>`).join('')}</div>
      <div class="pp">${f.id !== 'none' ? sl('Сила', 'fk', 0, 100, f.k * 100) : '<p class="note">Выберите фильтр</p>'}</div>`;
    },
    adjust() {
      const a = ADJ.find((x) => x[0] === E.adjKey), adj = cur().color.adj;
      return `<div class="scroll">${ADJ.map(([k, n]) => `<button class="chip ${E.adjKey === k ? 'on' : ''} ${adj[k] ? 'dot' : ''}" data-act="adjkey" data-v="${k}">${n}</button>`).join('')}</div>
      <div class="pp">${sl(a[1], 'adj', a[2], a[3], (adj[a[0]] || 0) * 100)}
      <div class="row"><button class="chip" data-act="autoenh">✨ Авто</button><button class="chip" data-act="adjreset">Сбросить всё</button></div></div>`;
    },
    retouch() {
      if (E.facesBusy) return `<p class="note pp">Ищу лица…</p>`;
      if (E.faceErr) return `<div class="pp"><p class="note">Не удалось загрузить модель лица: ${esc(E.faceErr)}. При первом запуске нужен интернет.</p><button class="chip" data-act="faces-retry">Повторить</button></div>`;
      if (E.an.faces === undefined) return `<div class="pp"><button class="chip on" data-act="faces-retry">Найти лица</button></div>`;
      if (!E.an.faces.length) return `<p class="note pp">Лицо не найдено. Лучше всего работает с лицом крупным планом.</p>`;
      const op = opOf(cur(), 'retouch'), bp = (op && op.bp) || {};
      return `<div class="pp"><p class="note">Найдено лиц: ${E.an.faces.length}</p>${BP.map(([k, n]) => sl(n, 'bp:' + k, 0, 100, (bp[k] || 0) * 100)).join('')}</div>
      ${swatches(LIPS.map((l) => l[1]), LIPS[E.lip][1], 'lipcol')}
      ${E.draft ? pendbar() : opOf(E.doc, 'retouch') ? '<div class="pp"><button class="chip" data-act="retouch-off">Убрать ретушь</button></div>' : ''}`;
    },
    erase() {
      const n = cur().ops.filter((o) => o.type === 'erase').length;
      return `<div class="pp"><p class="note">Закрасьте пальцем то, что нужно убрать. Лучше всего — небольшие объекты на ровном фоне. Два пальца — зум.</p>
      ${sl('Размер кисти', 'esize', 1, 15, E.eraseSize * 100)}</div>
      <div class="pendbar"><button data-act="erase-clear">Сбросить</button><button class="pri" data-act="erase-do">Стереть</button></div>
      ${n ? `<p class="note pp">Применено удалений: ${n} (отменяются кнопкой ↶)</p>` : ''}`;
    },
    bg() {
      if (E.maskBusy) return `<p class="note pp">Ищу человека на фото…</p>`;
      const op = opOf(cur(), 'bg');
      return `<div class="pp"><p class="note">Фон определяется автоматически вокруг человека.</p></div>
      <div class="scroll"><button class="chip ${op && op.mode === 'transparent' ? 'on' : ''}" data-act="bg" data-v="transparent">Прозрачный</button><button class="chip ${op && op.mode === 'blur' ? 'on' : ''}" data-act="bg" data-v="blur">Размыть фон</button>
      ${BGFILL.map((c, i) => `<button class="sw" style="background:${c.length > 1 ? `linear-gradient(135deg,${c[0]},${c[1]})` : c[0]}" data-act="bg" data-v="fill${i}"></button>`).join('')}</div>
      ${op ? '<div class="pp"><button class="chip" data-act="bg-off">Вернуть исходный фон</button></div>' : ''}`;
    },
    effects() {
      const d = cur(), eop = E.effDraft && d.ops.find((o) => o.id === E.effDraft), applied = E.doc.ops.filter((o) => o.type === 'effect');
      const e = eop && PX.effects.get(eop.fx);
      return `<div class="scroll">${PX.effects.list.map((x) => `<button class="chip ${eop && eop.fx === x.id ? 'on' : ''}" data-act="eff" data-v="${x.id}">${x.icon} ${x.name}</button>`).join('')}</div>
      <div class="pp">${e ? sl('Сила', 'effs', 0, 100, eop.s * 100) : '<p class="note">Выберите эффект. Эффекты накладываются друг на друга.</p>'}
      ${e && e.opt === 'duo' ? `<div class="scroll" style="padding:0">${PX.effects.DUO.map((p, i) => `<button class="sw ${eop.duo === i ? 'on' : ''}" style="background:linear-gradient(135deg,${p[0]},${p[1]})" data-act="duo" data-v="${i}"></button>`).join('')}</div>` : ''}</div>
      ${applied.length && !E.draft ? `<div class="scroll">${applied.map((o) => `<button class="chip" data-act="eff-del" data-v="${o.id}">${PX.effects.get(o.fx).name}<span class="x">✕</span></button>`).join('')}</div>` : ''}
      ${E.draft ? pendbar() : ''}`;
    },
    text() {
      const f = E.sel && D.findLayer(cur(), E.sel), l = f && f.layer.kind === 'text' ? f.layer : null;
      if (!l) return `<div class="pp"><button class="chip on" data-act="add-text">＋ Добавить текст</button><p class="note">Коснитесь текста, чтобы выбрать. Двумя пальцами — масштаб и поворот.</p></div>`;
      return `<div class="pp"><textarea id="txt" data-in="txt">${esc(l.text)}</textarea></div>
      <div class="scroll">${R.FONTS.map((f, i) => `<button class="chip ${l.font === i ? 'on' : ''}" style="font-family:${esc(f[1])}" data-act="font" data-v="${i}">${f[0]}</button>`).join('')}</div>
      <div class="scroll">${[['bold', 'Жирный'], ['outline', 'Контур'], ['shadow', 'Тень'], ['bg', 'Плашка']].map(([k, n]) => `<button class="chip ${l[k] ? 'on' : ''}" data-act="tg" data-v="${k}">${n}</button>`).join('')}<button class="chip" data-act="add-text">＋ Ещё</button><button class="chip" data-act="del">🗑 Удалить</button></div>
      ${swatches(COLORS, l.color, 'tcolor')}<div class="pp">${sl('Размер', 'tsize', 10, 400, l.scale * 100)}</div>`;
    },
    stickers() {
      const f = E.sel && D.findLayer(cur(), E.sel), l = f && f.layer.kind === 'sticker' ? f.layer : null;
      return `<div class="emo">${EMOJI.map((e) => `<button data-act="emoji" data-v="${e}">${e}</button>`).join('')}</div>
      ${l ? `<div class="pp">${sl('Размер', 'tsize', 10, 400, l.scale * 100)}<button class="chip" data-act="del">🗑 Удалить стикер</button></div>` : '<p class="note pp">Выберите стикер. Двигайте пальцем, двумя пальцами — размер и поворот.</p>'}`;
    },
    draw() {
      return `<div class="scroll">${[['pen', 'Ручка'], ['marker', 'Маркер'], ['neon', 'Неон']].map(([k, n]) => `<button class="chip ${E.brush.mode === k ? 'on' : ''}" data-act="bmode" data-v="${k}">${n}</button>`).join('')}<button class="chip" data-act="stroke-undo">↶ Штрих</button></div>
      ${swatches(COLORS.concat(['#8e8e93']), E.brush.color, 'bcolor')}<div class="pp">${sl('Толщина', 'bsize', 1, 40, E.brush.size * 1000)}<p class="note">Каждый сеанс рисования — отдельный слой.</p></div>`;
    },
    frame() {
      const fr = cur().frame;
      return `<div class="scroll">${FRAMES.map(([k, n]) => `<button class="chip ${fr.type === k ? 'on' : ''}" data-act="ftype" data-v="${k}">${n}</button>`).join('')}</div>
      ${fr.type === 'color' ? swatches(COLORS, fr.color, 'fcolor') : ''}<div class="pp">${fr.type !== 'none' ? sl('Ширина', 'fpct', 1, 15, fr.pct * 100) : ''}</div>${E.draft ? pendbar() : ''}`;
    },
  };

  function drawThumbs() {
    setTimeout(() => {
      if (E.tab !== 'filters' || !E.src) return;
      if (!E.thumbs || E.thumbsFor !== E.src) {
        const sq = U.canvas(136, 136), p = E.src.proxy, m = Math.min(p.width, p.height);
        sq.getContext('2d').drawImage(p, (p.width - m) / 2, (p.height - m) / 2, m, m, 0, 0, 136, 136);
        if (!TR) TR = new PX.GL.Renderer(U.canvas(136, 136));
        TR.setImage(sq);
        E.thumbs = PX.GL.FILTERS.map((f) => { TR.render(PX.GL.colorParams({ adj: {}, filter: { id: f.id, k: 1 } })); const c = U.canvas(136, 136); c.getContext('2d').drawImage(TR.c, 0, 0); return c; });
        E.thumbsFor = E.src;
      }
      $$('#thumbs canvas').forEach((cv) => { cv.width = cv.height = 136; cv.getContext('2d').drawImage(E.thumbs[+cv.dataset.i], 0, 0); });
    }, 0);
  }

  function setTab(t) {
    if (E.tab === t && panel.innerHTML) return;
    cancelDraft(); E.erase = []; E.drawLayer = null; E.effDraft = null;
    if (!['text', 'stickers'].includes(t)) E.sel = null;
    E.tab = t; E.cratioSel = 0;
    renderPanel(); render();
    if (t === 'retouch') ensureFaces();
    if (t === 'bg') ensureMask();
  }
  $('#tabs').addEventListener('click', (e) => { const b = e.target.closest('[data-tab]'); if (b) setTab(b.dataset.tab); });

  /* ================= анализ (нейросети) ================= */
  async function ensureFaces() {
    if (E.an.faces !== undefined || E.facesBusy) return;
    E.facesBusy = true; E.faceErr = null; renderPanel(); busy(true, 'Загружаю модель лица (первый раз ~10 МБ)…');
    try { E.an.faces = await PX.beauty.detect(E.src.proxy); scheduleSave(); }
    catch (e) { console.error(e); E.faceErr = e.message || String(e); }
    finally { E.facesBusy = false; busy(false); if (E.tab === 'retouch') renderPanel(); }
  }
  async function ensureMask() {
    if (E.an.personMask || E.maskBusy) return E.an.personMask;
    E.maskBusy = true; renderPanel(); busy(true, 'Загружаю модель (первый раз ~1 МБ)…');
    try {
      E.an.personMask = await PX.ai.personMask(E.src.proxy);
      E.an.personMask.toBlob((b) => { E.an.maskBlob = b; scheduleSave(); }, 'image/png');
    } catch (e) { console.error(e); toast('Не удалось загрузить модель: ' + e.message, 5000); }
    finally { E.maskBusy = false; busy(false); if (E.tab === 'bg') renderPanel(); }
    return E.an.personMask;
  }

  /* ================= действия панели ================= */
  panel.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-act]'); if (!b) return;
    const v = b.dataset.v, d = cur();
    switch (b.dataset.act) {
      case 'draft-ok': commit(); return renderPanel();
      case 'draft-no': cancelDraft(); return renderPanel();
      // обрезка
      case 'ratio': return setRatio(+v);
      case 'rot-l': case 'rot-r': return setDoc(Object.assign(D.clone(E.doc), { geo: G.rotate(E.doc.geo, b.dataset.act === 'rot-r') }));
      case 'flip-h': case 'flip-v': return setDoc(Object.assign(D.clone(E.doc), { geo: G.flip(E.doc.geo, b.dataset.act === 'flip-h') }));
      case 'geo-reset': setDoc(Object.assign(D.clone(E.doc), { geo: G.defGeo() })); return renderPanel();
      // цвет
      case 'filter': { const n = D.clone(E.doc); n.color.filter = { id: v, k: 1 }; setDoc(n); return renderPanel(); }
      case 'adjkey': E.adjKey = v; return renderPanel();
      case 'autoenh': { const n = D.clone(E.doc); n.color.adj = PX.ai.autoEnhance(E.src.proxy); setDoc(n); toast('Улучшено автоматически'); return renderPanel(); }
      case 'adjreset': { const n = D.clone(E.doc); n.color.adj = {}; setDoc(n); return renderPanel(); }
      // ретушь
      case 'faces-retry': E.an.faces = undefined; E.faceErr = null; return ensureFaces();
      case 'lipcol': E.lip = LIPS.findIndex((l) => l[1] === v); setDraft((dd) => { const op = retouchOp(dd); op.lipColor = U.hex2rgb(v); if (!op.bp.lips) op.bp.lips = 0.6; }, { fast: true }); return renderPanel();
      case 'retouch-off': { const n = D.clone(E.doc); n.ops = n.ops.filter((o) => o.type !== 'retouch'); setDoc(n); return renderPanel(); }
      // удаление
      case 'erase-clear': E.erase = []; return drawUI();
      case 'erase-do': {
        if (!E.erase.length) return toast('Сначала закрасьте объект');
        const n = D.clone(E.doc); n.ops.push({ id: D.uid('E'), type: 'erase', strokes: E.erase }); E.erase = [];
        await task('Удаляю…', () => { setDoc(n); renderNow(false); }); return renderPanel();
      }
      // фон
      case 'bg': {
        if (!(await ensureMask())) return;
        const n = D.clone(E.doc); n.ops = n.ops.filter((o) => o.type !== 'bg');
        const op = { id: D.uid('B'), type: 'bg', mode: v === 'transparent' ? 'transparent' : v === 'blur' ? 'blur' : 'color' };
        if (v.startsWith('fill')) { const c = BGFILL[+v.slice(4)]; op.fill = c.length > 1 ? c : c[0]; }
        n.ops.push(op);
        await task('Меняю фон…', () => { setDoc(n); renderNow(false); });
        if (op.mode === 'transparent') toast('Фон прозрачный — сохраните в PNG (формат «Авто» выберет его сам).');
        return renderPanel();
      }
      case 'bg-off': { const n = D.clone(E.doc); n.ops = n.ops.filter((o) => o.type !== 'bg'); setDoc(n); return renderPanel(); }
      // эффекты
      case 'eff': setDraft((dd) => { let op = E.effDraft && dd.ops.find((o) => o.id === E.effDraft); if (!op) { op = { id: D.uid('F'), type: 'effect', fx: v, s: 0.6, duo: 0 }; dd.ops.push(op); E.effDraft = op.id; } op.fx = v; }, { fast: true }); return renderPanel();
      case 'duo': setDraft((dd) => { dd.ops.find((o) => o.id === E.effDraft).duo = +v; }, { fast: true }); return renderPanel();
      case 'eff-del': { const n = D.clone(E.doc); n.ops = n.ops.filter((o) => o.id !== v); setDoc(n); return renderPanel(); }
      // текст и стикеры
      case 'add-text': {
        const [x, y] = centerSrcNorm(), l = D.newLayer('text', { x, y, size: frameRelToSrc(0.09), rot: 0, scale: 1, text: 'Текст', color: '#ffffff', font: 0, bold: true, outline: false, shadow: true, bg: false });
        const n = D.clone(E.doc); n.layers.push(l); E.sel = l.id; setDoc(n); return renderPanel();
      }
      case 'emoji': {
        const [x, y] = centerSrcNorm(), info = E.P.S.info;
        const l = D.newLayer('sticker', { x, y, size: (0.22 * Math.min(info.gw, info.gh)) / info.sc / Math.max(E.src.w, E.src.h), rot: 0, scale: 1, emoji: v });
        const n = D.clone(E.doc); n.layers.push(l); E.sel = l.id; setDoc(n); return renderPanel();
      }
      case 'font': return editSel((l) => { l.font = +v; }, true);
      case 'tg': return editSel((l) => { l[v] = !l[v]; }, true);
      case 'tcolor': return editSel((l) => { l.color = v; }, true);
      case 'del': { const n = D.clone(E.doc), f = D.findLayer(n, E.sel); if (f) { const arr = D.siblings(n, f.parent); arr.splice(arr.indexOf(f.layer), 1); } E.sel = null; setDoc(n); return renderPanel(); }
      // рисунок
      case 'bmode': E.brush.mode = v; return renderPanel();
      case 'bcolor': E.brush.color = v; return renderPanel();
      case 'stroke-undo': {
        const n = D.clone(E.doc), l = n.layers.slice().reverse().find((x) => x.kind === 'drawing' && x.strokes.length);
        if (!l) return toast('Штрихов нет');
        l.strokes.pop(); if (!l.strokes.length) n.layers.splice(n.layers.indexOf(l), 1);
        setDoc(n); return;
      }
      // рамка
      case 'ftype': setDraft((dd) => { dd.frame.type = v; }); return renderPanel();
      case 'fcolor': setDraft((dd) => { dd.frame.color = v; }); return renderPanel();
    }
  });
  function retouchOp(dd) { let op = opOf(dd, 'retouch'); if (!op) { op = { id: D.uid('T'), type: 'retouch', bp: {}, lipColor: U.hex2rgb(LIPS[E.lip][1]) }; dd.ops.push(op); } return op; }
  function editSel(fn, commitNow) {
    setDraft((dd) => { const f = D.findLayer(dd, E.sel); if (f) fn(f.layer); });
    if (commitNow) { commit(); renderPanel(); }
  }

  panel.addEventListener('input', (e) => {
    const t = e.target, k = t.dataset.in; if (!k) return;
    const v = +t.value, out = t.parentElement && t.parentElement.querySelector('b');
    if (out) out.textContent = Math.round(v);
    if (k === 'adj') setDraft((d) => { d.color.adj[E.adjKey] = v / 100; });
    else if (k === 'fk') setDraft((d) => { d.color.filter.k = v / 100; });
    else if (k === 'straight') setDraft((d) => { d.geo.straighten = v; });
    else if (k.startsWith('bp:')) { setDraft((d) => { retouchOp(d).bp[k.slice(3)] = v / 100; }, { fast: true }); showPendbar(); }
    else if (k === 'effs') setDraft((d) => { d.ops.find((o) => o.id === E.effDraft).s = v / 100; }, { fast: true });
    else if (k === 'txt') { setDraft((d) => { const f = D.findLayer(d, E.sel); if (f) f.layer.text = t.value; }); }
    else if (k === 'tsize') setDraft((d) => { const f = D.findLayer(d, E.sel); if (f) f.layer.scale = v / 100; });
    else if (k === 'bsize') E.brush.size = v / 1000;
    else if (k === 'esize') E.eraseSize = v / 100;
    else if (k === 'fpct') setDraft((d) => { d.frame.pct = v / 100; });
  });
  panel.addEventListener('change', (e) => { const k = e.target.dataset.in; if (['adj', 'fk', 'straight', 'txt', 'tsize'].includes(k)) commit(); });
  function showPendbar() { if (!panel.querySelector('.pendbar')) panel.insertAdjacentHTML('beforeend', pendbar()); }
  // двойной тап по слайдеру — сброс
  let lastSlTap = 0;
  panel.addEventListener('pointerup', (e) => {
    const t = e.target; if (t.type !== 'range') return;
    const now = Date.now(); if (now - lastSlTap < 300) { t.value = t.dataset.in === 'fk' || t.dataset.in === 'tsize' ? 100 : 0; t.dispatchEvent(new Event('input', { bubbles: true })); t.dispatchEvent(new Event('change', { bubbles: true })); }
    lastSlTap = now;
  });

  /* ================= обрезка ================= */
  function syncCrop() {
    const on = E.tab === 'crop' && E.src && !E.cmp;
    cropEl.hidden = !on; if (!on) return;
    const c = cur().geo.crop;
    Object.assign(cropEl.style, { left: c.x * 100 + '%', top: c.y * 100 + '%', width: c.w * 100 + '%', height: c.h * 100 + '%' });
  }
  function setRatio(v) {
    const info = G.info(E.doc.geo, E.src.w, E.src.h), pw = info.pw, ph = info.ph;
    E.cratioSel = v;
    const r = v === -1 ? pw / ph : v; // «Оригинал» — пропорции фото (с учётом поворота)
    const n = D.clone(E.doc);
    if (v === 0) n.geo.crop = { x: 0, y: 0, w: 1, h: 1 };
    else { const rn = (r * ph) / pw; let w = 1, h = w / rn; if (h > 1) { h = 1; w = rn; } n.geo.crop = { x: (1 - w) / 2, y: (1 - h) / 2, w, h }; }
    E.cratio = v === 0 ? 0 : (r * ph) / pw;
    setDoc(n); renderPanel();
  }
  let cd = null;
  cropEl.addEventListener('pointerdown', (e) => {
    e.stopPropagation(); e.preventDefault();
    try { cropEl.setPointerCapture(e.pointerId); } catch (err) {}
    cd = { h: e.target.dataset.h || 'move', x: e.clientX, y: e.clientY, c: { ...cur().geo.crop } };
  });
  cropEl.addEventListener('pointermove', (e) => {
    if (!cd) return;
    const r = wrap.getBoundingClientRect(), dx = (e.clientX - cd.x) / r.width, dy = (e.clientY - cd.y) / r.height, mn = 0.05;
    let { x, y, w, h } = cd.c;
    if (cd.h === 'move') { x = U.clamp(x + dx, 0, 1 - w); y = U.clamp(y + dy, 0, 1 - h); }
    else {
      let x0 = x, y0 = y, x1 = x + w, y1 = y + h;
      if (cd.h.includes('l')) x0 = U.clamp(x + dx, 0, x1 - mn); else x1 = U.clamp(x1 + dx, x0 + mn, 1);
      if (cd.h.includes('t')) y0 = U.clamp(y + dy, 0, y1 - mn); else y1 = U.clamp(y1 + dy, y0 + mn, 1);
      const rn = E.cratioSel ? E.cratio : 0;
      if (rn > 0) { let nw = x1 - x0, nh = y1 - y0; if (nw / nh > rn) nw = nh * rn; else nh = nw / rn; if (cd.h.includes('l')) x0 = x1 - nw; else x1 = x0 + nw; if (cd.h.includes('t')) y0 = y1 - nh; else y1 = y0 + nh; }
      x = x0; y = y0; w = x1 - x0; h = y1 - y0;
    }
    if (!E.draft) E.draft = D.clone(E.doc);
    E.draft.geo.crop = { x, y, w, h }; syncCrop();
  });
  const endCrop = () => { if (cd) { cd = null; if (E.draft) commit(); } };
  cropEl.addEventListener('pointerup', endCrop); cropEl.addEventListener('pointercancel', endCrop);

  /* ================= жесты на сцене ================= */
  const ptrs = new Map(); let gm = null, lastTap = { t: 0, x: 0, y: 0 };
  const stagePt = (e) => ({ x: e.clientX, y: e.clientY });
  function hitTest(cx, cy) {
    const [x, y] = toCanvas(cx, cy), k = view.width / Math.max(1, view.getBoundingClientRect().width), en = env();
    const list = cur().layers;
    for (let i = list.length - 1; i >= 0; i--) {
      const l = list[i]; if (!l.visible || l.locked || (l.kind !== 'text' && l.kind !== 'sticker')) continue;
      const [w, h] = R.measure(l, en), m = R.objMatrix(E.P.base, l, en), [lx, ly] = M.apply(M.inv(m), x, y), pad = 16 * k / M.scale(m);
      if (Math.abs(lx) <= w / 2 + pad && Math.abs(ly) <= h / 2 + pad) return l;
    }
    return null;
  }
  stage.addEventListener('pointerdown', (e) => {
    if (!E.src || E.cmp || e.target.closest('#crop') || e.target.closest('#split')) return;
    try { stage.setPointerCapture(e.pointerId); } catch (err) {}
    ptrs.set(e.pointerId, stagePt(e));
    if (ptrs.size === 1) {
      const now = Date.now();
      const onObj = (E.tab === 'text' || E.tab === 'stickers') && hitTest(e.clientX, e.clientY);
      if (!onObj && now - lastTap.t < 280 && Math.hypot(e.clientX - lastTap.x, e.clientY - lastTap.y) < 30 && !['draw', 'erase'].includes(E.tab)) { E.view = { z: 1, x: 0, y: 0 }; applyView(); lastTap.t = 0; gm = null; return; }
      lastTap = { t: now, x: e.clientX, y: e.clientY };
      const [cx, cy] = toCanvas(e.clientX, e.clientY), [sx, sy] = canvasToSrc(cx, cy), [u, v] = srcNorm(sx, sy);
      if (E.tab === 'draw') {
        if (!E.draft) E.draft = D.clone(E.doc);
        let l = E.drawLayer && D.findLayer(E.draft, E.drawLayer);
        if (!l) { const nl = D.newLayer('drawing', { strokes: [] }); E.draft.layers.push(nl); E.drawLayer = nl.id; l = { layer: nl }; }
        const st = { pts: [[u, v]], w: frameRelToSrc(E.brush.size), color: E.brush.color, mode: E.brush.mode };
        l.layer.strokes.push(st); gm = { mode: 'stroke', st, id: e.pointerId, layer: l.layer }; compose(); return;
      }
      if (E.tab === 'erase') { const st = { pts: [[u, v]], w: frameRelToSrc(E.eraseSize) }; E.erase.push(st); gm = { mode: 'erase', st, id: e.pointerId }; drawUI(); return; }
      if (E.tab === 'text' || E.tab === 'stickers') {
        const l = hitTest(e.clientX, e.clientY);
        if ((l && l.id) !== E.sel) { E.sel = l ? l.id : null; renderPanel(); }
        drawUI();
        if (l) { gm = { mode: 'obj', id: l.id, start: [u, v], o: [l.x, l.y], changed: false }; return; }
      }
      gm = E.view.z > 1 ? { mode: 'pan', p0: stagePt(e), v0: { ...E.view } } : null;
    } else if (ptrs.size === 2) {
      const [a, b] = [...ptrs.values()];
      if (gm && gm.mode === 'stroke') { gm.layer.strokes.pop(); compose(); }
      if (gm && gm.mode === 'erase') { E.erase.pop(); drawUI(); }
      if (gm && (gm.mode === 'obj') && E.sel) {
        const l = D.findLayer(cur(), E.sel).layer;
        gm = { mode: 'pinchObj', d0: Math.hypot(a.x - b.x, a.y - b.y) || 1, a0: Math.atan2(b.y - a.y, b.x - a.x), s0: l.scale, r0: l.rot, changed: gm.changed };
      } else {
        const r = stage.getBoundingClientRect();
        gm = { mode: 'view', d0: Math.hypot(a.x - b.x, a.y - b.y) || 1, mid0: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, v0: { ...E.view }, C: { x: r.left + r.width / 2, y: r.top + r.height / 2 } };
      }
    }
  });
  stage.addEventListener('pointermove', (e) => {
    if (!ptrs.has(e.pointerId) || !gm) return;
    ptrs.set(e.pointerId, stagePt(e));
    if (gm.mode === 'stroke' || gm.mode === 'erase') {
      if (e.pointerId !== gm.id) return;
      const [cx, cy] = toCanvas(e.clientX, e.clientY), [sx, sy] = canvasToSrc(cx, cy);
      gm.st.pts.push(srcNorm(sx, sy));
      if (gm.mode === 'stroke') compose(); else drawUI();
      return;
    }
    if (gm.mode === 'obj' && ptrs.size === 1) {
      const [cx, cy] = toCanvas(e.clientX, e.clientY), [sx, sy] = canvasToSrc(cx, cy), [u, v] = srcNorm(sx, sy);
      if (!E.draft) E.draft = D.clone(E.doc);
      const l = D.findLayer(E.draft, gm.id).layer; l.x = gm.o[0] + u - gm.start[0]; l.y = gm.o[1] + v - gm.start[1]; gm.changed = true; compose(); return;
    }
    const [a, b] = [...ptrs.values()];
    if (gm.mode === 'pinchObj' && ptrs.size >= 2) {
      if (!E.draft) E.draft = D.clone(E.doc);
      const l = D.findLayer(E.draft, E.sel).layer, sign = E.P.S.info.flip ? -1 : 1;
      l.scale = U.clamp(gm.s0 * Math.hypot(a.x - b.x, a.y - b.y) / gm.d0, 0.05, 20);
      l.rot = gm.r0 + sign * (Math.atan2(b.y - a.y, b.x - a.x) - gm.a0); gm.changed = true; compose(); return;
    }
    if (gm.mode === 'view' && ptrs.size >= 2) {
      const z = U.clamp(gm.v0.z * Math.hypot(a.x - b.x, a.y - b.y) / gm.d0, 1, 8), mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      const px = (gm.mid0.x - gm.C.x - gm.v0.x) / gm.v0.z, py = (gm.mid0.y - gm.C.y - gm.v0.y) / gm.v0.z;
      E.view = { z, x: mid.x - gm.C.x - z * px, y: mid.y - gm.C.y - z * py }; applyView(); return;
    }
    if (gm.mode === 'pan' && ptrs.size === 1) { const p = stagePt(e); E.view = { ...gm.v0, x: gm.v0.x + p.x - gm.p0.x, y: gm.v0.y + p.y - gm.p0.y }; applyView(); }
  });
  const ptrEnd = (e) => {
    if (!ptrs.has(e.pointerId)) return;
    ptrs.delete(e.pointerId);
    if (gm && (gm.mode === 'stroke') && e.pointerId === gm.id) { gm = null; commit(); return; }
    if (gm && gm.mode === 'erase' && e.pointerId === gm.id) { gm = null; return; }
    if (gm && (gm.mode === 'obj' || gm.mode === 'pinchObj')) {
      // жест объекта заканчивается при отпускании любого пальца — сохраняем результат в историю
      if (gm.changed) { commit(); syncSizeSlider(); } else cancelDraft();
      gm = null;
    }
    if (ptrs.size === 0) { gm = null; if (E.view.z <= 1.01) { E.view = { z: 1, x: 0, y: 0 }; applyView(); } }
    else if (gm && gm.mode !== 'stroke' && gm.mode !== 'erase') gm = null;
  };
  stage.addEventListener('pointerup', ptrEnd); stage.addEventListener('pointercancel', ptrEnd);
  function syncSizeSlider() { const s = panel.querySelector('[data-in=tsize]'), f = E.sel && D.findLayer(E.doc, E.sel); if (s && f) { s.value = f.layer.scale * 100; s.parentElement.querySelector('b').textContent = Math.round(f.layer.scale * 100); } }

  /* ================= сравнение ================= */
  const cmp = $('#b-cmp');
  const cmpOn = (e) => { e.preventDefault(); E.cmp = true; renderNow(false); }, cmpOff = () => { if (E.cmp) { E.cmp = false; renderNow(false); } };
  cmp.addEventListener('pointerdown', cmpOn); cmp.addEventListener('pointerup', cmpOff); cmp.addEventListener('pointerleave', cmpOff); cmp.addEventListener('pointercancel', cmpOff);
  $('#b-split').onclick = () => { E.split = E.split == null ? 0.5 : null; $('#b-split').classList.toggle('on', E.split != null); renderNow(false); };
  function syncSplit() {
    const on = E.split != null && !E.cmp;
    orig.hidden = !on; $('#split').hidden = !on; if (!on) return;
    orig.style.clipPath = `inset(0 ${(1 - E.split) * 100}% 0 0)`; $('#split').style.left = E.split * 100 + '%';
  }
  const splitEl = $('#split'); let sd = false;
  splitEl.addEventListener('pointerdown', (e) => { e.stopPropagation(); sd = true; try { splitEl.setPointerCapture(e.pointerId); } catch (err) {} });
  splitEl.addEventListener('pointermove', (e) => { if (!sd) return; const r = wrap.getBoundingClientRect(); E.split = U.clamp((e.clientX - r.left) / r.width, 0, 1); syncSplit(); });
  splitEl.addEventListener('pointerup', () => { sd = false; });

  $('#b-undo').onclick = undo; $('#b-redo').onclick = redo;

  /* ================= слои ================= */
  function layersSheet() {
    const d = E.doc, list = d.layers.slice().reverse();
    const sel = E.sel && D.findLayer(d, E.sel), l = sel && sel.layer;
    const kindIc = { text: '🔤', sticker: '😀', drawing: '✏️', group: '🗂' };
    openSheet(`<h3>Слои</h3>${list.length ? '' : '<p class="note">Слоёв пока нет. Добавьте текст, стикер или рисунок.</p>'}
      <div class="layers">${list.map((x) => `<div class="lrow ${E.sel === x.id ? 'on' : ''}" data-id="${x.id}"><span class="hd" data-drag="${x.id}">≡</span><span class="nm" data-pick="${x.id}">${kindIc[x.kind] || ''} ${esc(D.layerName(x))}${x.kind === 'group' ? `<small>${x.children.length} слоя</small>` : ''}</span>
        <button class="t" data-lact="vis" data-id="${x.id}">${x.visible ? '👁' : '◌'}</button><button class="t" data-lact="lock" data-id="${x.id}">${x.locked ? '🔒' : '🔓'}</button></div>`).join('')}</div>
      <div class="lbl">🖼 Фото — нижний слой</div>
      ${l ? `<h3 style="margin-top:14px">${esc(D.layerName(l))}</h3>${sl('Непрозрачность', 'lop', 0, 100, l.opacity * 100)}
        <label class="sl"><span>Наложение</span><select data-lin="blend">${BLENDS.map(([k, n]) => `<option value="${k}" ${l.blend === k ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
        <div class="btns"><button data-lact="dup">Дублировать</button><button data-lact="mdown">Объединить вниз</button><button data-lact="mall">Объединить все</button><button class="danger" data-lact="del">Удалить</button></div>` : list.length > 1 ? '<div class="btns"><button data-lact="mall">Объединить все</button></div>' : ''}
      <button class="ghost wide" data-lact="close">Готово</button>`);
    const sh = $('#sheet');
    sh.onclick = (e) => {
      const pick = e.target.closest('[data-pick]'); if (pick) { E.sel = pick.dataset.pick; compose(); return layersSheet(); }
      const b = e.target.closest('[data-lact]'); if (!b) return;
      const act = b.dataset.lact; if (act === 'close') return closeSheet();
      const n = D.clone(E.doc), id = b.dataset.id || E.sel, f = id && D.findLayer(n, id);
      if (act === 'vis' && f) f.layer.visible = !f.layer.visible;
      else if (act === 'lock' && f) f.layer.locked = !f.layer.locked;
      else if (act === 'del' && f) { const arr = D.siblings(n, f.parent); arr.splice(arr.indexOf(f.layer), 1); E.sel = null; }
      else if (act === 'dup' && f) { const c = reid(D.clone(f.layer)); if (c.x != null) { c.x += 0.03; c.y += 0.03; } const arr = D.siblings(n, f.parent); arr.splice(arr.indexOf(f.layer) + 1, 0, c); E.sel = c.id; }
      else if (act === 'mdown' && f) { const arr = D.siblings(n, f.parent), i = arr.indexOf(f.layer); if (i < 1) return toast('Ниже нет слоя'); const g = D.newLayer('group', { children: [arr[i - 1], arr[i]] }); arr.splice(i - 1, 2, g); E.sel = g.id; }
      else if (act === 'mall') { if (n.layers.length < 2) return toast('Нужно хотя бы два слоя'); const g = D.newLayer('group', { children: n.layers }); n.layers = [g]; E.sel = g.id; }
      setDoc(n); layersSheet();
    };
    sh.oninput = (e) => { if (e.target.dataset.in === 'lop') { e.target.parentElement.querySelector('b').textContent = e.target.value; setDraft((dd) => { D.findLayer(dd, E.sel).layer.opacity = e.target.value / 100; }); } };
    sh.onchange = (e) => {
      if (e.target.dataset.in === 'lop') commit();
      if (e.target.dataset.lin === 'blend') { const n = D.clone(E.doc); D.findLayer(n, E.sel).layer.blend = e.target.value; setDoc(n); }
    };
    // перетаскивание за ≡
    $$('[data-drag]', sh).forEach((h) => {
      h.onpointerdown = (e) => {
        e.preventDefault(); const row = h.closest('.lrow'), rows = $$('.lrow', sh), i0 = rows.indexOf(row), rh = row.getBoundingClientRect().height + 6, y0 = e.clientY;
        try { h.setPointerCapture(e.pointerId); } catch (err) {}
        row.classList.add('drag');
        h.onpointermove = (ev) => { row.style.transform = `translateY(${ev.clientY - y0}px)`; };
        h.onpointerup = (ev) => {
          h.onpointermove = h.onpointerup = null; row.classList.remove('drag'); row.style.transform = '';
          const i1 = U.clamp(i0 + Math.round((ev.clientY - y0) / rh), 0, rows.length - 1); if (i1 === i0) return;
          const n = D.clone(E.doc), ui = n.layers.slice().reverse(), [it] = ui.splice(i0, 1); ui.splice(i1, 0, it); n.layers = ui.reverse();
          setDoc(n); layersSheet();
        };
      };
    });
  }
  function reid(l) { l.id = D.uid('L'); if (l.kind === 'group') l.children.forEach(reid); return l; }
  $('#b-layers').onclick = () => { cancelDraft(); layersSheet(); };

  /* ================= «Дополнительно» и сохранение ================= */
  const seg = (name, opts, val) => `<div class="seg" data-seg="${name}">${opts.map(([k, n]) => `<button class="${val === k ? 'on' : ''}" data-v="${k}">${n}</button>`).join('')}</div>`;
  $('#b-more').onclick = () => {
    const p = E.prefs;
    openSheet(`<h3>Дополнительно</h3>
      <div class="lbl">Качество экспорта</div>${seg('quality', [['original', 'Оригинал'], ['hd', 'HD (резче)']], p.quality)}
      <div class="lbl">Формат</div>${seg('format', [['auto', 'Авто'], ['jpeg', 'JPG'], ['png', 'PNG']], p.format)}
      ${sl('Качество JPG', 'jq', 60, 100, p.jpegQ)}
      <p class="note">«Авто» сохраняет в PNG, если есть прозрачность, иначе в JPG. Экспорт всегда в полном разрешении исходного фото (${E.src.w}×${E.src.h}).</p>
      <button class="ghost wide" data-close>Готово</button>`);
    const sh = $('#sheet');
    sh.onclick = (e) => { if (e.target.closest('[data-close]')) return closeSheet(); const b = e.target.closest('[data-seg] button'); if (!b) return; const g = b.parentElement.dataset.seg; E.prefs[g] = b.dataset.v; $$('button', b.parentElement).forEach((x) => x.classList.toggle('on', x === b)); savePrefs(); };
    sh.oninput = (e) => { if (e.target.dataset.in === 'jq') { E.prefs.jpegQ = +e.target.value; e.target.parentElement.querySelector('b').textContent = e.target.value; savePrefs(); } };
  };
  function savePrefs() { PXDB.setPref('export', E.prefs).catch(() => {}); }
  function exportFormat() { return E.prefs.format === 'auto' ? (D.hasAlpha(E.doc) ? 'png' : 'jpeg') : E.prefs.format; }

  async function exportNow(o = {}) {
    const fmt = o.format || exportFormat();
    return pipe.export(E.doc, E.src, E.an, { format: fmt, quality: o.quality || E.prefs.jpegQ, hd: o.hd != null ? o.hd : E.prefs.quality === 'hd', tile: o.tile }, o.onProgress);
  }
  $('#b-save').onclick = async () => {
    if (E.draft) { commit(); renderPanel(); }
    const fmt = exportFormat();
    openSheet(`<h3>Сохранение</h3><p class="note" id="sv-info">Готовлю ${fmt === 'png' ? 'PNG' : 'JPG'} в полном разрешении…</p><div class="progress"><i id="sv-bar"></i></div><div id="sv-done"></div>`);
    const t0 = performance.now();
    try {
      const r = await exportNow({ onProgress: (p) => { const bar = $('#sv-bar'); if (bar) bar.style.width = Math.round(p * 100) + '%'; } });
      E.lastExport = r;
      const name = `pixa-${new Date().toISOString().slice(0, 19).replace(/[-:T]/g, '')}.${r.format === 'png' ? 'png' : 'jpg'}`;
      const file = new File([r.blob], name, { type: r.blob.type });
      const prev = U.canvas(Math.min(600, view.width), Math.min(600, view.width) * view.height / view.width); prev.getContext('2d').drawImage(view, 0, 0, prev.width, prev.height);
      if (!$('#sv-done')) return;
      $('#sv-bar').style.width = '100%';
      $('#sv-info').textContent = `${r.width}×${r.height}, ${(r.blob.size / 1048576).toFixed(1)} МБ, ${((performance.now() - t0) / 1000).toFixed(1)} с`;
      $('#sv-done').innerHTML = `<img src="${prev.toDataURL('image/jpeg', 0.8)}" alt=""><button class="pri wide" id="sv-share">Сохранить в «Фото»</button>
        <p class="note">В открывшемся окне нажмите «Сохранить изображение».</p><button class="ghost wide" id="sv-close">Закрыть</button>`;
      $('#sv-close').onclick = closeSheet;
      $('#sv-share').onclick = async () => {
        try { if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file] }); return; } } catch (e) { if (e && e.name === 'AbortError') return; }
        const a = document.createElement('a'); a.href = URL.createObjectURL(r.blob); a.download = name; document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(a.href), 60000);
        toast('Файл скачан в «Файлы» → «Загрузки».');
      };
    } catch (e) { console.error(e); if ($('#sv-info')) $('#sv-info').textContent = 'Ошибка сохранения: ' + e.message; }
  };

  /* ================= проекты и автосохранение ================= */
  let saveT = 0;
  function scheduleSave() { clearTimeout(saveT); saveT = setTimeout(() => saveProject().catch((e) => console.warn('Автосохранение', e)), 2500); }
  async function saveProject() {
    if (!E.proj || !E.src) return;
    clearTimeout(saveT);
    const th = U.canvas(240, Math.max(1, Math.round((240 * view.height) / Math.max(1, view.width))));
    if (view.width) th.getContext('2d').drawImage(view, 0, 0, th.width, th.height);
    const thumb = await new Promise((r) => th.toBlob(r, 'image/jpeg', 0.75));
    const rec = { id: E.proj.id, name: E.proj.name, created: E.proj.created, modified: Date.now(), w: E.src.w, h: E.src.h, source: E.srcBlob,
      hist: E.hist.toJSON(), faces: E.an.faces === undefined ? null : E.an.faces, facesDone: E.an.faces !== undefined, mask: E.an.maskBlob || null, thumb };
    await PXDB.putProject(rec);
    if (!E.persisted) { E.persisted = true; PXDB.persist(); }
  }
  document.addEventListener('visibilitychange', () => { if (document.hidden && E.proj) saveProject().catch(() => {}); });

  async function startEditor(src, blob, proj, hist, an, tab) {
    E.src = src; E.srcBlob = blob; E.proj = proj; src.id = proj.id + ':' + Date.now();
    E.hist = hist; E.doc = hist.current(); E.draft = null; E.sel = null; E.erase = []; E.drawLayer = null; E.view = { z: 1, x: 0, y: 0 }; E.split = null; E.cmp = false;
    E.an = an; E.thumbs = null; E.faceErr = null;
    $('#b-split').classList.remove('on'); applyView();
    $('#home').classList.add('hidden'); $('#editor').classList.remove('hidden');
    E.tab = tab || 'filters'; renderPanel(); updHist();
    await U.nextFrame(); renderNow(false);
    if (src.downscaled) toast(`Браузер уменьшил фото при открытии до ${src.w}×${src.h} (исходник ${src.declaredW} px по ширине).`, 6000);
    if (E.tab === 'retouch') ensureFaces();
    if (E.tab === 'bg') ensureMask();
  }
  async function openBlob(blob, tab, name) {
    const src = await PXSource.load(blob, { maxTex: pipe.gl.maxTex });
    const proj = { id: D.uid('P'), name: name || 'Фото', created: Date.now(), isNew: true };
    await startEditor(src, blob, proj, new D.History(D.newDoc()), { faces: undefined, personMask: null, maskBlob: null }, tab);
    try { await saveProject(); } catch (e) { console.warn('Автосохранение недоступно', e); toast('Не удалось сохранить черновик в память телефона', 4000); }
  }
  async function openProject(id) {
    const rec = await PXDB.getProject(id); if (!rec) return toast('Проект не найден');
    const src = await PXSource.load(rec.source, { maxTex: pipe.gl.maxTex });
    const an = { faces: rec.facesDone ? rec.faces || [] : undefined, personMask: null, maskBlob: rec.mask || null };
    if (rec.mask) { try { const bm = await createImageBitmap(rec.mask); const c = U.canvas(bm.width, bm.height); c.getContext('2d').drawImage(bm, 0, 0); an.personMask = c; } catch (e) {} }
    await startEditor(src, rec.source, { id: rec.id, name: rec.name, created: rec.created, isNew: false, orig: rec }, D.History.from(rec.hist), an, 'filters');
  }
  function closeEditor() { $('#editor').classList.add('hidden'); $('#home').classList.remove('hidden'); E.src = null; E.proj = null; pipe.cache.clear(); pipe.patches.clear(); refreshProjects(); }
  $('#b-close').onclick = () => {
    cancelDraft();
    openSheet(`<h3>Сохранить черновик?</h3><p class="note">Черновик можно будет открыть с главного экрана в «Проектах».</p>
      <button class="pri wide" data-x="save">Сохранить черновик</button><button class="ghost wide" data-x="drop">Не сохранять</button><button class="ghost wide" data-x="cancel">Отмена</button>`);
    $('#sheet').onclick = async (e) => {
      const b = e.target.closest('[data-x]'); if (!b) return; const x = b.dataset.x; closeSheet();
      if (x === 'cancel') return;
      if (x === 'save') await saveProject();
      else { clearTimeout(saveT); if (E.proj.isNew) await PXDB.deleteProject(E.proj.id); else await PXDB.putProject(E.proj.orig); }
      closeEditor();
    };
  };
  async function refreshProjects() {
    try {
      const list = await PXDB.listProjects(), box = $('#projects');
      $('#projects-box').hidden = !list.length;
      box.innerHTML = list.slice(0, 30).map((p) => `<div class="proj" data-open="${p.id}"><img alt="" data-thumb="${p.id}"><small>${new Date(p.modified).toLocaleDateString('ru-RU')}</small><button class="del" data-delp="${p.id}">✕</button></div>`).join('');
      for (const p of list.slice(0, 30)) { const img = box.querySelector(`[data-thumb="${p.id}"]`); if (img && p.thumb) img.src = URL.createObjectURL(p.thumb); }
    } catch (e) { console.error(e); }
  }
  $('#projects').onclick = async (e) => {
    const del = e.target.closest('[data-delp]');
    if (del) { e.stopPropagation(); if (confirm('Удалить проект? Это нельзя отменить.')) { await PXDB.deleteProject(del.dataset.delp); refreshProjects(); } return; }
    const o = e.target.closest('[data-open]'); if (o) await task('Открываю проект…', () => openProject(o.dataset.open));
  };

  /* ================= главный экран ================= */
  let startTab = 'filters';
  $$('[data-start]').forEach((b) => (b.onclick = () => { startTab = b.dataset.start; $('#f-one').click(); }));
  $('#f-one').onchange = async (e) => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    await task('Открываю фото…', () => openBlob(f, startTab, f.name));
  };
  $('#card-collage').onclick = () => {
    const inp = $('#f-many');
    inp.onchange = async () => {
      const fs = Array.from(inp.files || []); inp.value = ''; if (!fs.length) return;
      await task('Готовлю коллаж…', () => PX.collage.open(fs, async (c) => {
        const blob = await new Promise((r) => c.toBlob(r, 'image/png'));
        await task('Открываю коллаж…', () => openBlob(blob, 'filters', 'Коллаж'));
      }));
    };
    inp.click();
  };
  PX.collage.onClose = () => {};

  (async () => {
    try { const p = await PXDB.getPref('export'); if (p) Object.assign(E.prefs, p); } catch (e) {}
    refreshProjects();
  })();
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost') && !/[?&]nosw\b/.test(location.search)) navigator.serviceWorker.register('sw.js').catch(() => {});

  window.PXApp = { E, pipe, openBlob, openProject, exportNow, setTab, commit, setDoc, renderNow, undo, redo, saveProject, closeEditor, cur };
  if (/[?&]test\b/.test(location.search)) { const s = document.createElement('script'); s.src = 'tests.js?' + Date.now(); document.body.appendChild(s); }
})();
