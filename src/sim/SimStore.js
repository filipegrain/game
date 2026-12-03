// Balance simulation storage shared by the game (Menu → Run Sim) and sim-report.html.
// IndexedDB `cd_sim` / `kv`: 'last' = { report, markdown, savedToDisk, savedAt }, 'lastMeta' = the small summary,
// 'fileHandle' = the File System Access API handle for .verify/last-sim.json. No CONFIG dependency: the report page
// can load this file on its own.

const SimStore = {
  dbName: 'cd_sim',
  storeName: 'kv',
  handle: null,     // cached save-file handle (loaded by initHandle)
  _db: null,
  _handleP: null,

  open() {
    if (this._db) return Promise.resolve(this._db);
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(this.dbName, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(this.storeName);
      req.onerror = () => reject(req.error);
      req.onsuccess = () => { this._db = req.result; resolve(this._db); };
    });
  },

  idb(mode, fn) {
    return this.open().then((db) => new Promise((resolve, reject) => {
      const req = fn(db.transaction(this.storeName, mode).objectStore(this.storeName));
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    }));
  },

  // Full record for the report page.
  saveLast(rec) {
    const meta = {
      savedAt: rec.savedAt, savedToDisk: !!rec.savedToDisk,
      preset: rec.report && rec.report.meta && rec.report.meta.preset,
      generated: rec.report && rec.report.generated,
      completed: rec.report && rec.report.meta && rec.report.meta.completed,
      planned: rec.report && rec.report.meta && rec.report.meta.planned,
    };
    return this.idb('readwrite', (s) => s.put(rec, 'last'))
      .then(() => this.idb('readwrite', (s) => s.put(meta, 'lastMeta')));
  },

  loadLast() { return this.idb('readonly', (s) => s.get('last')); },
  loadLastMeta() { return this.idb('readonly', (s) => s.get('lastMeta')); },

  async initHandle() {
    if (this._handleP) return this._handleP;
    this._handleP = this.idb('readonly', (s) => s.get('fileHandle'))
      .then((h) => (this.handle = h || null))
      .catch(() => { this.handle = null; return null; });
    return this._handleP;
  },

  saveHandle(h) { this.handle = h; return this.idb('readwrite', (s) => s.put(h, 'fileHandle')); },

  // Ask for .verify/last-sim.json. Call it synchronously inside the click that starts the run: the browser
  // consumes the user gesture at the first await. Returns null when unsupported or cancelled.
  async pickHandle() {
    if (!window.showSaveFilePicker) return null;
    try {
      const h = await window.showSaveFilePicker({
        suggestedName: 'last-sim.json',
        types: [{ description: 'Balance simulation report (JSON)', accept: { 'application/json': ['.json'] } }],
      });
      await this.saveHandle(h);
      return h;
    } catch (e) { return null; }   // cancelled: browser storage only
  },

  // Write a file through a stored handle. False when unsupported or permission was denied.
  async writeText(handle, text) {
    if (!handle) return false;
    try {
      if (handle.queryPermission) {
        let p = await handle.queryPermission({ mode: 'readwrite' });
        if (p !== 'granted') p = await handle.requestPermission({ mode: 'readwrite' });
        if (p !== 'granted') return false;
      }
      const w = await handle.createWritable();
      await w.write(text);
      await w.close();
      return true;
    } catch (e) { return false; }
  },
};
