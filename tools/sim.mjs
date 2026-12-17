// Balance simulation CLI: runs hero × loadout × strategy × seed jobs in Node worker threads (no browser),
// always across 4 scenarios (3 mechs normal/hard and 4 mechs normal/hard), merges them into a report under
// .verify/artifacts/ and prints a per-scenario summary.
//
//   node tools/sim.mjs --hero mage --waves 30 --quick
//
//   --hero a,b        heroes (default: all)
//   --loadout x,y     loadout names from CONFIG.sim.loadouts (default: every loadout of each hero)
//   --strategy s,t    strategies from CONFIG.sim.strategies (default: all; --quick: CONFIG.sim.quick.strategies)
//   --seeds N         runs per combination (default: CONFIG.sim.defaultSeeds; --quick: CONFIG.sim.quick.seeds)
//   --waves N         wave cap: a run that clears this many waves ends as "cap" (default: CONFIG.sim.defaultWaveCap);
//                     clearing CONFIG.waves.finalWave ends it as "won"
//   --quick           the CONFIG.sim.quick preset, for a fast check after a change
//   --workers N       worker threads (default: one per logical core)
//   --profile         run serially on this thread under the V8 profiler; print the top self-time functions
//   --set path=value  override a CONFIG number for this sweep (repeatable), e.g. --set sim.bot.retreatHp=0.3
// Every run is seeded by its job alone, so results do not depend on the worker count or job order.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Worker } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { loadGame, applyOverrides } from './sim/realm.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(REPO, '.verify/artifacts');
const { values: a } = parseArgs({
  options: {
    hero: { type: 'string' }, loadout: { type: 'string' }, strategy: { type: 'string' }, seeds: { type: 'string' },
    waves: { type: 'string' }, quick: { type: 'boolean' }, workers: { type: 'string' }, profile: { type: 'boolean' },
    players: { type: 'string' }, map: { type: 'string' }, difficulty: { type: 'string' }, set: { type: 'string', multiple: true },
  },
});
const overrides = (a.set || []).map(s => {
  const i = s.indexOf('='), key = i > 0 ? s.slice(0, i) : '', value = i > 0 ? s.slice(i + 1) : undefined;
  if (!key || value === undefined || !Number.isFinite(+value)) throw new Error(`--set wants path=number, got '${s}'`);
  return [key, +value];
});
const list = (s) => s.split(',').map(x => x.trim()).filter(Boolean);

loadGame(REPO);
applyOverrides(CONFIG, overrides);
const S = CONFIG.sim, preset = a.quick ? S.quick : {};
const heroes = a.hero ? list(a.hero) : Object.keys(CONFIG.heroes);
const baseSettings = {
  heroes,
  strategies: a.strategy ? list(a.strategy) : preset.strategies || Object.keys(S.strategies),
  seeds: Number(a.seeds || preset.seeds || S.defaultSeeds),
  waveCap: Number(a.waves || S.defaultWaveCap),
};
if (a.loadout) {
  const want = list(a.loadout);
  baseSettings.loadouts = {};
  for (const h of heroes) {
    const have = want.filter(l => S.loadouts[h] && S.loadouts[h][l]);
    if (!have.length) throw new Error(`no loadout of ${h} is named ${want.join(' or ')} (have: ${Object.keys(S.loadouts[h] || {}).join(', ')})`);
    baseSettings.loadouts[h] = have;
  }
}

const slices = [];
const jobs = [];
for (const sc of S.scenarios) {
  const scSettings = { ...baseSettings, players: sc.players, match: { map: CONFIG.defaultMatch().map, difficulty: sc.difficulty } };
  const scJobs = SimRunner.jobsFor(scSettings);
  slices.push({ sc, settings: scSettings, start: jobs.length, count: scJobs.length });
  jobs.push(...scJobs);
}
const workers = a.profile ? 0 : Math.min(jobs.length, Number(a.workers) || os.availableParallelism());

const progress = (done) => { if (process.stderr.isTTY) process.stderr.write(`\r[sim] ${done}/${jobs.length} runs`); };
const t0 = performance.now();
const runs = a.profile ? await profiled(jobs) : await pooled(jobs, workers);
const realTime = (performance.now() - t0) / 1000;
if (process.stderr.isTTY) process.stderr.write('\r');

const reports = slices.map(({ sc, settings: scSettings, start, count }) => ({
  sc,
  rep: SimReport.build(runs.slice(start, start + count), scSettings, { realTime, planned: count, workers }),
}));
const generated = reports[0].rep.generated;
fs.mkdirSync(OUT, { recursive: true });
const stem = path.join(OUT, 'balance-report-' + generated.slice(0, 19).replace(/[:T]/g, '-'));
fs.writeFileSync(stem + '.json', JSON.stringify({ version: 2, generated, scenarios: reports.map(x => x.rep) }, null, 2));
fs.writeFileSync(stem + '.md', reports.map(({ sc, rep }) => `<!-- ${sc.players}p ${sc.difficulty} -->\n## Scenario: ${sc.players} Mechs · ${sc.difficulty}\n\n` + SimReport.markdown(rep)).join('\n\n---\n\n'));
const gameS = runs.reduce((s, r) => s + r.time, 0);
for (const { sc, rep } of reports) {
  console.log(`\n=== ${sc.players} Mechs · ${sc.difficulty.toUpperCase()} ===`);
  console.log(SimReport.summary(rep));
}
console.log(`\n${runs.length} runs · ${workers ? workers + ' worker(s)' : 'profiled on 1 thread'} · ${realTime.toFixed(1)} s real · ${Math.round(gameS / realTime)} game-s per real s`);
console.log(`report: ${path.relative(REPO, stem)}.md (+ .json)`);
if (runs.some(r => r.error)) process.exitCode = 1;

// A shared queue: each worker takes the next job as soon as it finishes one, so long runs don't hold the others up.
async function pooled(jobs, n) {
  const slots = new Array(jobs.length);
  let next = 0, done = 0;
  await Promise.all(Array.from({ length: n }, () => new Promise((resolve, reject) => {
    const w = new Worker(new URL('./sim/worker.mjs', import.meta.url), { workerData: { repo: REPO, overrides } });
    let k = -1;
    const feed = () => { if ((k = next++) < jobs.length) w.postMessage(jobs[k]); else w.terminate().then(resolve); };
    w.on('message', (r) => { slots[k] = r; progress(++done); feed(); });
    w.on('error', reject);
    feed();
  })));
  return slots;
}

// --profile: every job on this thread under the sampling profiler, then the functions with the most self time.
async function profiled(jobs) {
  const { Session } = await import('node:inspector/promises');
  const s = new Session();
  s.connect();
  await s.post('Profiler.enable');
  await s.post('Profiler.setSamplingInterval', { interval: 200 });
  await s.post('Profiler.start');
  const out = jobs.map((j, i) => { const r = SimRunner.run(j); progress(i + 1); return r; });
  const { profile } = await s.post('Profiler.stop');
  fs.mkdirSync(OUT, { recursive: true });
  fs.writeFileSync(path.join(OUT, 'sim.cpuprofile'), JSON.stringify(profile));
  const self = new Map(), byId = new Map(profile.nodes.map(n => [n.id, n]));
  let total = 0;
  profile.samples.forEach((id, i) => {
    const cf = byId.get(id).callFrame, dt = profile.timeDeltas[i] || 0;
    const key = `${cf.functionName || '(anon)'}  ${cf.url.split(/[\\/]/).slice(-2).join('/')}:${cf.lineNumber + 1}`;
    self.set(key, (self.get(key) || 0) + dt); total += dt;
  });
  console.log('top self time (full profile: .verify/artifacts/sim.cpuprofile):');
  [...self].sort((x, y) => y[1] - x[1]).slice(0, 25).forEach(([k, v]) => console.log(`${(v / total * 100).toFixed(1).padStart(5)}%  ${k}`));
  return out;
}
