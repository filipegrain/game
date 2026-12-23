// Balance simulation CLI: runs hero × loadout × strategy × seed jobs in Node worker threads (no browser),
// across the configured scenarios (3/4 mechs normal/hard by default), merges them into a report under
// .verify/artifacts/ and prints a per-scenario summary.
//
//   node tools/sim.mjs --hero mage --waves 30 --quick
//
//   --hero a,b        heroes (default: all)
//   --loadout x,y     loadout names from CONFIG.sim.loadouts (default: every loadout of each hero)
//   --party a,b,c     mixed party (hero keys, optional hero:loadout), e.g. warrior,mage,archer; players = party size
//   --strategy s,t    strategies from CONFIG.sim.strategies (default: all but sweep: false ones; --quick: CONFIG.sim.quick.strategies)
//   --seeds N         runs per combination (default: CONFIG.sim.defaultSeeds; --quick: CONFIG.sim.quick.seeds)
//   --waves N         wave cap: a run that clears this many waves ends as "cap" (default: CONFIG.sim.defaultWaveCap);
//                     clearing CONFIG.waves.finalWave ends it as "won"
//   --players N       only the scenarios with N mechs (5 and 6 come from CONFIG.sim.extraScenarios)
//   --difficulty d    only the scenarios on difficulty d
//   --mode m          play a CONFIG.modes mode (bossFight: only the boss waves; default normal)
//   --map id          run the scenarios on this map (default: CONFIG.defaultMatch().map)
//   --quick           the CONFIG.sim.quick preset, for a fast check after a change
//   --workers N       worker threads (default: one per logical core)
//   --profile         run serially on this thread under the V8 profiler; print the top self-time functions
//   --set path=value  override a CONFIG number for this sweep (repeatable), e.g. --set sim.bot.retreatHp=0.3
//   --full-json       keep every run's raw log in the JSON report (default: aggregate scenarios only, config at the root)
//   --compare file    after the sweep, print the delta against a previous report JSON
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
    hero: { type: 'string' }, loadout: { type: 'string' }, party: { type: 'string' }, strategy: { type: 'string' },
    seeds: { type: 'string' }, waves: { type: 'string' }, quick: { type: 'boolean' }, workers: { type: 'string' },
    profile: { type: 'boolean' }, players: { type: 'string' }, map: { type: 'string' }, difficulty: { type: 'string' }, mode: { type: 'string' },
    set: { type: 'string', multiple: true }, 'full-json': { type: 'boolean' }, compare: { type: 'string' },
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
const party = a.party ? list(a.party).map(tok => {
  const i = tok.indexOf(':');
  return i > 0 ? { hero: tok.slice(0, i), loadout: tok.slice(i + 1) } : { hero: tok };
}) : null;
const baseSettings = {
  heroes,
  strategies: a.strategy ? list(a.strategy) : preset.strategies || Object.keys(S.strategies).filter(k => S.strategies[k].sweep !== false),
  seeds: Number(a.seeds || preset.seeds || S.defaultSeeds),
  waveCap: Number(a.waves || S.defaultWaveCap),
};
if (party) { baseSettings.party = party; baseSettings.players = party.length; }
if (a.loadout && !party) {
  const want = list(a.loadout);
  baseSettings.loadouts = {};
  for (const h of heroes) {
    const have = want.filter(l => S.loadouts[h] && S.loadouts[h][l]);
    if (!have.length) throw new Error(`no loadout of ${h} is named ${want.join(' or ')} (have: ${Object.keys(S.loadouts[h] || {}).join(', ')})`);
    baseSettings.loadouts[h] = have;
  }
}
let scenarios = S.scenarios.concat(a.players ? S.extraScenarios : []);
if (a.players) {
  const n = Number(a.players);
  if (!Number.isFinite(n)) throw new Error(`--players wants a number, got '${a.players}'`);
  scenarios = scenarios.filter(sc => sc.players === n);
}
if (a.difficulty) scenarios = scenarios.filter(sc => sc.difficulty === a.difficulty);
if (party) scenarios = scenarios.filter(sc => sc.players === party.length);
if (!scenarios.length) throw new Error(`no scenario matches players=${a.players || '*'}, difficulty=${a.difficulty || '*'}${party ? `, party=${party.length}` : ''}`);
const mapId = a.map || CONFIG.defaultMatch().map;
if (!CONFIG.isMap(mapId)) throw new Error(`unknown map '${mapId}' (have: ${MAPS.map(m => m.id).join(', ')})`);

const slices = [], entries = [];
for (const sc of scenarios) {
  const scSettings = { ...baseSettings, players: party ? party.length : sc.players, match: { map: mapId, difficulty: sc.difficulty, mode: a.mode } };
  const scJobs = SimRunner.jobsFor(scSettings);
  const slot = slices.length;
  slices.push({ sc, settings: scSettings });
  for (const job of scJobs) entries.push({ job, slice: slot });
}
// Longest jobs first (more players, active strategies before idle/carry) so workers don't finish on one straggler.
const jobCost = (j) => {
  const strat = CONFIG.sim.strategies[j.strategy];
  return (j.players || 1) * (strat && strat.hero === 'idle' ? 0.6 : strat && !strat.opening.length && !strat.loop.length ? 0.85 : 1);
};
entries.sort((x, y) => jobCost(y.job) - jobCost(x.job) || x.slice - y.slice);
const jobs = entries.map(e => e.job);
const workers = a.profile ? 0 : Math.min(jobs.length, Number(a.workers) || os.availableParallelism());

const progress = (done) => { if (process.stderr.isTTY) process.stderr.write(`\r[sim] ${done}/${jobs.length} runs`); };
const t0 = performance.now();
const runs = a.profile ? await profiled(jobs) : await pooled(jobs, workers);
const realTime = (performance.now() - t0) / 1000;
if (process.stderr.isTTY) process.stderr.write('\r');

const bySlice = slices.map(() => []);
runs.forEach((r, i) => bySlice[entries[i].slice].push(r));
const reports = slices.map(({ sc, settings }, i) => ({
  sc,
  rep: SimReport.build(bySlice[i], settings, { realTime, planned: bySlice[i].length, workers }),
}));
const generated = reports[0].rep.generated;
const md = reports.map(({ sc, rep }) => `<!-- ${sc.players}p ${sc.difficulty} -->\n## Scenario: ${SimReport.scenarioName(sc, rep.settings)}\n\n` + SimReport.markdown(rep)).join('\n\n---\n\n');
const summaryText = reports.map(({ sc, rep }) => `\n=== ${SimReport.scenarioName(sc, rep.settings).toUpperCase()} ===\n` + SimReport.summary(rep)).join('\n');
const rootConfig = reports[0].rep.config;
const scenarioOut = reports.map(({ rep }) => {
  const { config, runs: rawRuns, ...rest } = rep;
  return a['full-json'] ? { ...rest, runs: rawRuns } : rest;
});
fs.mkdirSync(OUT, { recursive: true });
const stem = path.join(OUT, 'balance-report-' + generated.slice(0, 19).replace(/[:T]/g, '-'));
fs.writeFileSync(stem + '.json', JSON.stringify({ version: 3, generated, config: rootConfig, scenarios: scenarioOut }, null, 2));
fs.writeFileSync(stem + '.md', md);
const gameS = runs.reduce((s, r) => s + r.time, 0);
process.stdout.write(summaryText + '\n');
console.log(`\n${runs.length} runs · ${workers ? workers + ' worker(s)' : 'profiled on 1 thread'} · ${realTime.toFixed(1)} s real · ${Math.round(gameS / realTime)} game-s per real s`);
console.log(`report: ${path.relative(REPO, stem)}.md (+ .json)`);
if (a.compare) printCompare(a.compare, reports);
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

// --compare: print the delta in waves, deaths, DPS and flags against an older report (formatting lives in SimReport).
function printCompare(prevPath, current) {
  const abs = path.resolve(prevPath);
  const prev = JSON.parse(fs.readFileSync(abs, 'utf8'));
  console.log('\n' + SimReport.compare(prev, current, path.relative(REPO, abs)));
}
