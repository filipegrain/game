// In-menu balance simulation session: preset → settings → jobs → one run at a time through SimRunner, then build
// SimReport + Markdown and save them (IndexedDB always, .verify/last-sim.json when a file handle is available).
// MenuScene polls `active` / `done` / `error` / `progress()` every frame. The CLI path (tools/simpar.mjs) does not use this.

const SimSession = {
  active: false, done: false, error: null, cancelled: false,
  preset: null, settings: null, jobs: [], runs: [], job: null,
  startedAt: 0, cancelArmed: false, result: null,
  _guard: null,

  presetKeyOf(key) { return CONFIG.sim.presets[key] ? key : CONFIG.sim.defaultPreset; },
  presetDef(key) { return CONFIG.sim.presets[this.presetKeyOf(key)]; },
  runsFor(key) {
    const p = this.presetDef(key);
    let combos = 0;
    for (const h in CONFIG.heroes) combos += Object.keys(CONFIG.sim.loadouts[h]).length;
    return combos * Object.keys(CONFIG.sim.strategies).length * p.seeds;
  },

  // opts: { keepScene, menuScene }. Never rejects: every failure lands in `error`, then `done` is set.
  async start(presetKey, opts = {}) {
    if (this.active) return false;
    const key = this.presetKeyOf(presetKey);
    const p = this.presetDef(key);
    this.preset = key;
    this.settings = {
      heroes: Object.keys(CONFIG.heroes),
      strategies: Object.keys(CONFIG.sim.strategies),
      seeds: p.seeds,
      waveCap: p.waveCap,
    };
    this.jobs = []; this.runs = []; this.job = null; this.done = false; this.error = null; this.cancelled = false;
    this.cancelArmed = false; this.result = null; this.startedAt = Date.now();
    this.active = true;
    let opened = false;

    try {
      this.jobs = SimRunner.jobsFor(this.settings);
      SimRunner.open(opts.menuScene, { keepScene: !!opts.keepScene });
      opened = true;
      this._guard = (e) => { if (this.active) { e.preventDefault(); e.returnValue = ''; } };
      window.addEventListener('beforeunload', this._guard);

      for (const job of this.jobs) {
        if (this.cancelled) break;
        this.job = job;
        const r = await SimRunner.runJob(job);
        if (!r) break;
        this.runs.push(r);
      }
      if (this.cancelled || this.runs.length === 0) {
        this.cancelled = true;     // discard: the previous saved report stays untouched
      } else {
        await this.finish();
      }
    } catch (err) {
      this.error = String(err && err.stack || err).split('\n').slice(0, 4).join(' | ');
      console.error('[sim session]', err);
    } finally {
      if (this._guard) { window.removeEventListener('beforeunload', this._guard); this._guard = null; }
      if (opened) SimRunner.close();
      this.job = null;
      this.active = false;
      this.done = true;
    }
    return true;
  },

  async finish() {
    const meta = {
      completed: this.runs.length, planned: this.jobs.length, tabs: 1,
      realTime: Math.round((Date.now() - this.startedAt) / 1000),
      preset: this.preset, cancelled: false,
    };
    const report = SimReport.build(this.runs, this.settings, meta);
    const markdown = SimReport.markdown(report);
    const json = JSON.stringify(report, null, 2);
    const savedToDisk = await SimStore.writeText(SimStore.handle, json);
    await SimStore.saveLast({ report, markdown, savedToDisk, savedAt: Date.now() });
    this.result = { report, markdown, savedToDisk };
  },

  // Two-step cancel: first click arms, second calls requestCancel(). The menu owns the labels.
  armCancel() { if (!this.active || this.runs.length >= this.jobs.length) return false; if (this.cancelArmed) return false; this.cancelArmed = true; return true; },
  requestCancel() {
    if (!this.active || this.runs.length >= this.jobs.length) return;
    this.cancelArmed = false;
    this.cancelled = true;
    SimRunner.cancel();
  },

  progress() {
    const total = this.jobs.length;
    const finished = this.runs.length;
    const elapsed = this.active ? (Date.now() - this.startedAt) / 1000 : 0;
    let eta = null;
    if (finished > 0 && total > 0) eta = (elapsed / finished) * (total - finished);
    return {
      index: Math.min(total, finished + (this.job ? 1 : 0)),
      total, finished, elapsed, eta,
      job: this.job,
      wave: SimRunner.current && SimRunner.current.waves ? SimRunner.current.waves.wave : 0,
    };
  },
};
