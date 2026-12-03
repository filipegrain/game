// Balance simulation orchestrator: runs hero × loadout × strategy × seed jobs through the real GameScene
// (driven by SimBot) and returns SimRecorder results. Driven by tools/simpar.mjs and by SimSession (Menu → Run Sim).
// While it runs: Math.random is seeded per run, Feel effects and sound are off, best scores are not written.

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const SimRunner = {
  active: false,      // a sim session is open: Feel and sound off, best scores not written
  results: [],        // runs finished by start()
  current: null,      // GameScene of the run in progress
  launchScene: null,  // scene the next run launches from (the menu, then the last run's GameScene)
  pending: null,      // resolves runJob's promise
  origRandom: null,
  cancelled: false,

  // In-menu runs (Menu → Run Sim) keep MenuScene alive under an invisible sim GameScene: the first job launches
  // GameScene, later jobs restart it. The CLI leaves keepScene false and gets the original start/close behavior.
  keepScene: false,
  simScene: null,     // the sim GameScene, stopped by close() in keepScene mode

  // settings: { heroes: [], loadouts?: { hero: [names] }, strategies: [], seeds, waveCap }
  // Loadouts default to every one in CONFIG.sim.loadouts[hero].
  // Throws on an unknown hero, loadout or strategy: a bad name would crash GameScene.create, and that run would never end.
  jobsFor(settings) {
    const unknown = (kind, name) => { throw new Error(`SimRunner: unknown ${kind} '${name}'`); };
    for (const s of settings.strategies) if (!CONFIG.sim.strategies[s]) unknown('strategy', s);
    for (const hero of settings.heroes) {
      if (!CONFIG.sim.loadouts[hero]) unknown('hero', hero);
      for (const l of SimRunner.loadoutsOf(settings, hero)) if (!CONFIG.sim.loadouts[hero][l]) unknown(`${hero} loadout`, l);
    }
    const jobs = [];
    for (const hero of settings.heroes)
      for (const loadout of SimRunner.loadoutsOf(settings, hero))
        for (const strategy of settings.strategies)
          for (let i = 0; i < settings.seeds; i++)
            jobs.push({ hero, loadout, strategy, seed: CONFIG.sim.baseSeed + i, waveCap: settings.waveCap });
    return jobs;
  },

  loadoutsOf(settings, hero) {
    return (settings.loadouts && settings.loadouts[hero]) || Object.keys(CONFIG.sim.loadouts[hero]);
  },

  // Whole sweep in this window (tools/simprofile.mjs, simbench.sh): poll `active`, `results` fills as runs end.
  start(fromScene, settings) {
    const jobs = this.jobsFor(settings);
    if (!jobs.length) return false;
    this.open(fromScene);
    this.results = [];
    (async () => {
      try {
        for (const job of jobs) {
          const r = await this.runJob(job);
          if (!r) break;
          this.results.push(r);
        }
      } finally { this.close(); }   // pollers wait on `active`: always clear it
    })();
    return true;
  },

  open(fromScene, opts = {}) {
    Object.assign(this, {
      active: true, launchScene: fromScene, current: null, pending: null, cancelled: false,
      keepScene: !!opts.keepScene, simScene: null,
    });
    Feel.enabled = false;
    Sfx.suppressed = true;
  },

  // One run in a fresh GameScene; resolves with its SimRecorder result (null if cancelled).
  // tools/simpar.mjs feeds each window one job at a time from a shared queue.
  runJob(job) {
    return new Promise((resolve) => {
      this.pending = resolve;
      const data = { hero: job.hero, skills: CONFIG.sim.loadouts[job.hero][job.loadout], sim: job };
      if (this.keepScene && !this.simScene) this.launchScene.scene.launch('GameScene', data);
      else this.launchScene.scene.start('GameScene', data);
    });
  },

  // GameScene.create (first thing): deterministic dice for this run.
  beginRun(scene) {
    if (!this.origRandom) this.origRandom = Math.random;
    Math.random = mulberry32(scene.simJob.seed);
    this.current = scene;
    this.simScene = scene;
  },

  checkRunEnd(scene) {
    if (this.cancelled) this.endRun(scene, 'cancelled');
    else if (scene.stats.wavesCleared >= scene.simJob.waveCap) this.endRun(scene, 'cap');
    else if (scene.waves.nextIn == null && scene.stats.time - scene.recorder.waveStartT > CONFIG.sim.stallTime) this.endRun(scene, 'stalled');
  },

  endRun(scene, reason) {
    scene.ended = true;
    this.launchScene = scene;
    this.current = null;
    const resolve = this.pending;
    this.pending = null;
    if (resolve) resolve(this.cancelled ? null : scene.recorder.result(reason));
  },

  // Stop at the next sim tick; `results` keeps the runs that finished.
  cancel() { if (this.active) this.cancelled = true; },

  close() {
    if (this.origRandom) { Math.random = this.origRandom; this.origRandom = null; }
    Feel.enabled = true;
    Sfx.suppressed = false;
    this.active = false;
    if (this.keepScene) {
      if (this.simScene && this.simScene.scene.isActive('GameScene')) this.simScene.scene.stop('GameScene');
    } else {
      this.launchScene.scene.start('MenuScene');
    }
    this.keepScene = false;
    this.simScene = null;
  },
};
