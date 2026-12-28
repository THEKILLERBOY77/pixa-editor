// IndexedDB: проекты, настройки, свои LUT, «Мои шаблоны», свои шрифты.
// Проект (с версии 4) хранится частями, чтобы список и автосохранение не трогали тяжёлое:
//   meta     — карточка для списка: название, даты, размер, миниатюра;
//   projects — документ: история правок и анализ (лица, фигуры, маска человека);
//   sources  — исходный файл (пишется один раз);
//   assets   — картинки слоёв, каждая отдельно (пишутся только новые, лишние удаляются).
// Снаружи проект по-прежнему выглядит одной записью (getProject / putProject).
(function (root) {
  'use strict';
  // Встроенные тесты (?test) работают в своей базе: она очищается при запуске набора и удаляется в конце,
  // черновики, настройки, свои LUT, шаблоны и шрифты пользователя (база 'pixa') не трогаются.
  const TEST = typeof location !== 'undefined' && /[?&]test\b/.test(location.search || '');
  const drop = (name) => new Promise((res) => { const q = indexedDB.deleteDatabase(name); q.onsuccess = q.onerror = q.onblocked = () => res(); });
  const VER = 4, PARTS = ['meta', 'projects', 'sources', 'assets'];
  const META = ['id', 'name', 'created', 'modified', 'w', 'h', 'thumb'], DOC = ['id', 'hist', 'draft', 'faces', 'facesDone', 'poses', 'posesDone', 'mask'];
  const pick = (o, keys) => { const r = {}; for (const k of keys) if (o[k] !== undefined) r[k] = o[k]; return r; };
  // Запись проекта целиком (уже упакованная) → части. keep — id картинок, которые должны остаться (null — не трогать).
  function split(p) {
    const assets = Array.isArray(p.assets) ? p.assets : [];
    return { meta: pick(p, META), doc: pick(p, DOC), source: p.source ? { id: p.id, source: p.source } : null,
      assets: assets.map((a) => Object.assign({}, a, { key: p.id + '/' + a.id, pid: p.id })),
      keep: p.assetIds ? new Set(p.assetIds) : Array.isArray(p.assets) ? new Set(assets.map((a) => a.id)) : null };
  }
  // Blob в IndexedDB поддерживается не везде (например, WebKit для Windows) — храним байты.
  const BLOB_FIELDS = ['source', 'thumb', 'mask'];
  async function pack(p) {
    const o = Object.assign({}, p);
    for (const k of BLOB_FIELDS) if (o[k] instanceof Blob) o[k] = { __blob: await o[k].arrayBuffer(), type: o[k].type };
    if (Array.isArray(o.assets)) o.assets = await Promise.all(o.assets.map(async (a) => Object.assign({}, a, { blob: a.blob instanceof Blob ? { __blob: await a.blob.arrayBuffer(), type: a.blob.type } : a.blob })));
    return o;
  }
  function unpack(p) {
    if (!p) return p;
    for (const k of BLOB_FIELDS) if (p[k] && p[k].__blob) p[k] = new Blob([p[k].__blob], { type: p[k].type });
    if (Array.isArray(p.assets)) for (const a of p.assets) if (a.blob && a.blob.__blob) a.blob = new Blob([a.blob.__blob], { type: a.blob.type });
    return p;
  }

  // Своя база под именем NAME (основная — 'pixa'; тесты переезда открывают отдельную); clean — начать с пустой
  function make(NAME, clean) {
    let dbp = null;
    function open() {
      if (dbp) return dbp;
      const first = clean ? drop(NAME) : Promise.resolve(); clean = false;
      const me = (dbp = first.then(() => new Promise((res, rej) => {
        const r = indexedDB.open(NAME, VER);
        r.onupgradeneeded = (ev) => {
          const db = r.result, has = (s) => db.objectStoreNames.contains(s);
          if (!has('projects')) db.createObjectStore('projects', { keyPath: 'id' }).createIndex('modified', 'modified');
          if (!has('prefs')) db.createObjectStore('prefs');
          if (!has('luts')) db.createObjectStore('luts', { keyPath: 'id' });          // свои .cube
          if (!has('templates')) db.createObjectStore('templates', { keyPath: 'id' }); // «Мои шаблоны»
          if (!has('fonts')) db.createObjectStore('fonts', { keyPath: 'id' });         // свои .ttf/.otf
          if (!has('meta')) db.createObjectStore('meta', { keyPath: 'id' });
          if (!has('sources')) db.createObjectStore('sources', { keyPath: 'id' });
          if (!has('assets')) db.createObjectStore('assets', { keyPath: 'key' }).createIndex('pid', 'pid');
          // 3 → 4: проекты старого вида делятся на части в той же транзакции обновления.
          // Если что-то пойдёт не так, откатывается всё обновление — старые данные остаются целыми.
          if (ev.oldVersion && ev.oldVersion < 4) {
            const t = r.transaction, st = {}; for (const s of PARTS) st[s] = t.objectStore(s);
            st.projects.openCursor().onsuccess = (e) => {
              const c = e.target.result; if (!c) return;
              const s = split(c.value);
              st.meta.put(s.meta); if (s.source) st.sources.put(s.source); for (const a of s.assets) st.assets.put(a);
              c.update(s.doc); c.continue();
            };
          }
        };
        // onclose — iOS сама закрыла базу (приложение было в фоне): следующий запрос откроет её заново
        r.onsuccess = () => { const db = r.result; db.onversionchange = () => { db.close(); dbp = null; }; db.onclose = () => forget(me); res(db); };
        r.onerror = () => { dbp = null; rej(r.error); };
        r.onblocked = () => console.warn('IndexedDB: обновление базы ждёт, пока закроются другие вкладки Pixa');
      })));
      return dbp;
    }
    // Забыть соединение p (если его ещё не сменило новое)
    function forget(p) { if (dbp === p) dbp = null; p.then((db) => db.close(), () => {}); }
    // Запросы к одному или нескольким хранилищам в одной транзакции. fn(store | {имя: store}, set) — set(v) задаёт результат;
    // если fn вернула запрос, результат — его result. Соединение потеряно — открываем базу заново и повторяем один раз
    // (все наши записи — «положить» и «удалить», повтор ничего не портит); не помогло — ошибка DbLost.
    const tx = async (names, mode, fn, again) => {
      const p = open();
      try { return await run(await p, names, mode, fn); }
      catch (e) {
        if (!e || !['InvalidStateError', 'UnknownError', 'AbortError'].includes(e.name)) throw e;
        forget(p); if (again) throw Object.assign(new Error('Потеряна связь с памятью браузера'), { name: 'DbLost', cause: e });
        console.warn('IndexedDB: открываю базу заново', e); return tx(names, mode, fn, true);
      }
    };
    const run = (db, names, mode, fn) => new Promise((res, rej) => {
      const list = [].concat(names), t = db.transaction(list, mode), st = {};
      for (const s of list) st[s] = t.objectStore(s);
      let out; const r = fn(Array.isArray(names) ? st : st[names], (v) => { out = v; });
      if (r && 'onsuccess' in r) r.onsuccess = () => { out = r.result; };
      t.oncomplete = () => res(out);
      // причина — у самого запроса (t.error появится только в onabort); AbortError у запроса — следствие, причину скажет onabort
      t.onerror = (e) => { const er = e.target && e.target.error; if (!er || er.name !== 'AbortError') rej(er || new Error('Ошибка записи в память браузера')); };
      t.onabort = () => rej(t.error || Object.assign(new Error('Запись в память браузера прервана'), { name: 'AbortError' }));
    });
    // удалить картинки проекта pid, кроме keep (null — все)
    const dropAssets = (A, pid, keep) => {
      A.index('pid').openKeyCursor(IDBKeyRange.only(pid)).onsuccess = (e) => {
        const c = e.target.result; if (!c) return;
        if (!keep || !keep.has(c.primaryKey.slice(pid.length + 1))) A.delete(c.primaryKey);
        c.continue();
      };
    };
    return {
      // Проект: карточка и документ пишутся всегда; исходник — если передан (source);
      // картинки — переданные (assets) пишутся, а не попавшие в assetIds (или в assets) — удаляются.
      async putProject(p) {
        const s = split(await pack(p));
        return tx(PARTS, 'readwrite', (st) => {
          st.meta.put(s.meta); st.projects.put(s.doc); if (s.source) st.sources.put(s.source);
          for (const a of s.assets) st.assets.put(a);
          if (s.keep) dropAssets(st.assets, p.id, s.keep);
        });
      },
      // Проект целиком (с исходником и картинками) или undefined
      async getProject(id) {
        const r = await tx(PARTS, 'readonly', (st, set) => {
          const o = {}; set(o);
          st.meta.get(id).onsuccess = (e) => { o.meta = e.target.result; };
          st.projects.get(id).onsuccess = (e) => { o.doc = e.target.result; };
          st.sources.get(id).onsuccess = (e) => { o.src = e.target.result; };
          st.assets.index('pid').getAll(IDBKeyRange.only(id)).onsuccess = (e) => { o.assets = e.target.result; };
        });
        if (!r.meta || !r.doc) return undefined;
        const assets = (r.assets || []).map((a) => { const x = Object.assign({}, a); delete x.key; delete x.pid; return x; });
        return unpack(Object.assign({}, r.doc, r.meta, { source: r.src ? r.src.source : null, assets }));
      },
      deleteProject: (id) => tx(PARTS, 'readwrite', (st) => { st.meta.delete(id); st.projects.delete(id); st.sources.delete(id); dropAssets(st.assets, id, null); }),
      renameProject: (id, name) => tx('meta', 'readwrite', (s) => { s.get(id).onsuccess = (e) => { const m = e.target.result; if (m) { m.name = name; s.put(m); } }; }),
      // Список — только карточки (без исходников), свежие сверху
      async listProjects() {
        const all = await tx('meta', 'readonly', (s) => s.getAll());
        return (all || []).map(unpack).sort((a, b) => b.modified - a.modified);
      },
      putLut: (l) => tx('luts', 'readwrite', (s) => s.put(l)),
      listLuts: async () => (await tx('luts', 'readonly', (s) => s.getAll())) || [],
      deleteLut: (id) => tx('luts', 'readwrite', (s) => s.delete(id)),
      putTemplate: async (t) => { const o = await pack(t); return tx('templates', 'readwrite', (s) => s.put(o)); },
      listTemplates: async () => ((await tx('templates', 'readonly', (s) => s.getAll())) || []).map(unpack).sort((a, b) => b.created - a.created),
      deleteTemplate: (id) => tx('templates', 'readwrite', (s) => s.delete(id)),
      putFont: (f) => tx('fonts', 'readwrite', (s) => s.put(f)),
      listFonts: async () => ((await tx('fonts', 'readonly', (s) => s.getAll())) || []).sort((a, b) => a.created - b.created),
      deleteFont: (id) => tx('fonts', 'readwrite', (s) => s.delete(id)),
      getPref: (k) => tx('prefs', 'readonly', (s) => s.get(k)),
      setPref: (k, v) => tx('prefs', 'readwrite', (s) => s.put(v, k)),
      async persist() { try { if (navigator.storage && navigator.storage.persist) return await navigator.storage.persist(); } catch (e) {} return false; },
      async close() { if (!dbp) return; const p = dbp; dbp = null; try { (await p).close(); } catch (e) {} },
      name: NAME,
    };
  }
  const DB = make(TEST ? 'pixa-test' : 'pixa', TEST);
  // конец тестов: удалить тестовую базу со всеми черновиками тестов (вне ?test ничего не делает)
  DB.dropTest = async () => { if (!TEST) return false; await DB.close(); await drop(DB.name); return true; };
  root.PXDB = Object.assign(DB, { make });
})(typeof self !== 'undefined' ? self : globalThis);
