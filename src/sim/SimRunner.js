// Balance simulation orchestrator: runs one hero × loadout × strategy × seed job through the real GameScene (each of
// the job's `players` heroes plays that hero and loadout, driven by its own SimBot) and returns its SimRecorder result. Runs in plain Node (tools/sim/realm.mjs stands in for Phaser),
// driven by tools/sim.mjs. While it runs: Math.random is seeded per run, Feel effects and sound are off.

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
  // settings: { heroes: [], loadouts?: { hero: [names] }, party?: [{ hero, loadout? }], strategies: [], seeds, waveCap,
  //             players, match?: { map?, difficulty? } }
  // (match: a MAPS id and a CONFIG.difficulty key; missing fields get CONFIG.defaultMatch's).
  // Loadouts default to every one in CONFIG.sim.loadouts[hero]; a `party` plays a mixed composition (one seat per entry,
  // its default loadout unless given) and sets players to the party size.
  // Throws on an unknown hero, loadout or strategy: a bad name would crash GameScene.create.
  jobsFor(settings) {
    const unknown = (kind, name) => { throw new Error(`SimRunner: unknown ${kind} '${name}'`); };
    for (const s of settings.strategies) if (!CONFIG.sim.strategies[s]) unknown('strategy', s);
    const D = CONFIG.defaultMatch(), m = settings.match || {}, match = { map: m.map || D.map, difficulty: m.difficulty || D.difficulty };
    if (!CONFIG.isMap(match.map)) unknown('map', match.map);
    if (!CONFIG.isDifficulty(match.difficulty)) unknown('difficulty', match.difficulty);
    const party = settings.party && settings.party.length ? settings.party.map(p => {
      if (!CONFIG.sim.loadouts[p.hero]) unknown('hero', p.hero);
      const loadout = p.loadout || Object.keys(CONFIG.sim.loadouts[p.hero])[0];
      if (!CONFIG.sim.loadouts[p.hero][loadout]) unknown(`${p.hero} loadout`, loadout);
      return { hero: p.hero, loadout };
    }) : null;
    if (!party) for (const hero of settings.heroes) {
      if (!CONFIG.sim.loadouts[hero]) unknown('hero', hero);
      for (const l of SimRunner.loadoutsOf(settings, hero)) if (!CONFIG.sim.loadouts[hero][l]) unknown(`${hero} loadout`, l);
    }
    const jobs = [];
    if (party) {
      const uniform = party.every(p => p.hero === party[0].hero && p.loadout === party[0].loadout);
      const hero = uniform ? party[0].hero : 'mixed', loadout = uniform ? party[0].loadout : party.map(p => p.hero).join('+');
      for (const strategy of settings.strategies)
        for (let i = 0; i < settings.seeds; i++)
          jobs.push({ hero, loadout, strategy, seed: CONFIG.sim.baseSeed + i, waveCap: settings.waveCap, players: party.length, match, party });
      return jobs;
    }
    for (const hero of settings.heroes)
      for (const loadout of SimRunner.loadoutsOf(settings, hero))
        for (const strategy of settings.strategies)
          for (let i = 0; i < settings.seeds; i++)
            jobs.push({ hero, loadout, strategy, seed: CONFIG.sim.baseSeed + i, waveCap: settings.waveCap, players: settings.players || 1, match });
    return jobs;
  },

  loadoutsOf(settings, hero) {
    return (settings.loadouts && settings.loadouts[hero]) || Object.keys(CONFIG.sim.loadouts[hero]);
  },

  // One run, start to end, in fixed ticks. A game exception ends the run as 'error' instead of the whole sweep.
  run(job) {
    Feel.enabled = false;
    Sfx.suppressed = true;
    const scene = new GameScene();
    const entry = job.party ? null : { hero: job.hero, skills: CONFIG.sim.loadouts[job.hero][job.loadout] };
    const party = job.party
      ? job.party.map(p => ({ hero: p.hero, skills: CONFIG.sim.loadouts[p.hero][p.loadout] }))
      : Array.from({ length: job.players }, () => entry);
    scene.init({ party, sim: job, match: job.match });
    scene.create();
    const dt = CONFIG.sim.step;
    try {
      while (!scene.ended) {
        scene.step(dt);   // the bots play first thing in each step
        scene.recorder.tick(dt);
        if (!scene.ended) this.checkRunEnd(scene);
      }
    } catch (err) {
      scene.recorder.error = String(err && err.stack || err).split('\n').slice(0, 3).join(' | ');
      this.endRun(scene, 'error');
    }
    scene.events.emit('shutdown');
    return scene.simResult;
  },

  // GameScene.create (first thing): deterministic dice for this run.
  beginRun(scene) { Math.random = mulberry32(scene.simJob.seed); },

  checkRunEnd(scene) {
    if (scene.stats.wavesCleared >= scene.simJob.waveCap) this.endRun(scene, 'cap');
    else if (scene.waves.nextIn == null && scene.stats.time - scene.recorder.waveStartT > CONFIG.sim.stallTime) this.endRun(scene, 'stalled');
  },

  // The result is taken the moment the run ends (mid-tick when the Keep falls), not after the rest of that tick.
  endRun(scene, reason) {
    scene.ended = true;
    scene.simResult = scene.recorder.result(reason);
  },
};
