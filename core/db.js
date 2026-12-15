// IndexedDB: проекты (исходник + документ + история + анализ), настройки.
(function (root) {
  'use strict';
  const NAME = 'pixa', VER = 3;
  let dbp = null;
  function open() {
    if (dbp) return dbp;
    dbp = new Promise((res, rej) => {
      const r = indexedDB.open(NAME, VER);
      r.onupgradeneeded = () => {
        const db = r.result;
        if (!db.objectStoreNames.contains('projects')) db.createObjectStore('projects', { keyPath: 'id' }).createIndex('modified', 'modified');
        if (!db.objectStoreNames.contains('prefs')) db.createObjectStore('prefs');
        if (!db.objectStoreNames.contains('luts')) db.createObjectStore('luts', { keyPath: 'id' });          // свои .cube
        if (!db.objectStoreNames.contains('templates')) db.createObjectStore('templates', { keyPath: 'id' }); // «Мои шаблоны»
        if (!db.objectStoreNames.contains('fonts')) db.createObjectStore('fonts', { keyPath: 'id' });         // свои .ttf/.otf
      };
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
    return dbp;
  }
  const tx = async (store, mode, fn) => {
    const db = await open();
    return new Promise((res, rej) => {
      const t = db.transaction(store, mode), s = t.objectStore(store);
      let out; const r = fn(s); if (r) r.onsuccess = () => { out = r.result; };
      t.oncomplete = () => res(out); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error);
    });
  };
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
  const DB = {
    putProject: async (p) => { const o = await pack(p); return tx('projects', 'readwrite', (s) => s.put(o)); },
    getProject: async (id) => unpack(await tx('projects', 'readonly', (s) => s.get(id))),
    deleteProject: (id) => tx('projects', 'readwrite', (s) => s.delete(id)),
    // Список без тяжёлых полей, свежие сверху
    async listProjects() {
      const all = await tx('projects', 'readonly', (s) => s.getAll());
      return (all || []).map((p) => unpack({ id: p.id, name: p.name, created: p.created, modified: p.modified, thumb: p.thumb, w: p.w, h: p.h })).sort((a, b) => b.modified - a.modified);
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
  };
  root.PXDB = DB;
})(typeof self !== 'undefined' ? self : globalThis);
