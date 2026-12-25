#!/usr/bin/env node
// Balance guard: plays fixed seeds with every hero and compares the waves cleared with tools/balance-baseline.json.
//
//   node tools/balance.mjs          compare; the sim runs only when the game's code changed since the last result
//   node tools/balance.mjs --save   make the current balance the new baseline (commit it with the change that caused it)
//
// A difference is a warning, never a failure: exit code 1 means the sim itself failed.
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { gameFiles } from './sim/realm.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BASELINE = path.join(REPO, 'tools/balance-baseline.json');
const LAST = path.join(REPO, '.verify/balance-last.json');   // the newest result, so unchanged code isn't simulated again
const PLAYERS = 3, SEEDS = 24;   // single runs vary by many waves: with few seeds a mean moves by WARN on chance alone
const WARN = 2;   // waves a hero's mean may move before it is reported

const read = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { if (e.code === 'ENOENT') return null; throw e; } };
const mean = (xs) => xs.reduce((s, x) => s + x, 0) / xs.length;

// The code a sim run depends on, whatever the line endings of the checkout.
function codeHash() {
  const h = crypto.createHash('sha256').update(`${PLAYERS} ${SEEDS}`);
  for (const f of gameFiles(REPO)) h.update(f).update(fs.readFileSync(path.join(REPO, f), 'utf8').replace(/\r\n/g, '\n'));
  return h.digest('hex').slice(0, 16);
}

// { hash, waves: { '<difficulty> <hero>': { seed: waves cleared } } }
function simulate(hash) {
  const workers = Math.max(1, os.availableParallelism() - 2);
  console.log('balance: the game changed, simulating (a few minutes)...');
  const r = spawnSync(process.execPath, [path.join(REPO, 'tools/sim.mjs'), '--quick', '--players', String(PLAYERS), '--seeds', String(SEEDS), '--workers', String(workers)], { encoding: 'utf8', maxBuffer: 1e8 });
  const report = /^report: (.+)\.md/m.exec(r.stdout || '');
  if (r.status !== 0 || !report) { console.error((r.stdout || '') + (r.stderr || '') + '\nbalance: the sim failed'); process.exit(1); }
  const waves = {};
  for (const sc of read(path.join(REPO, report[1] + '.json')).scenarios)
    for (const c of sc.combos) waves[`${sc.settings.match.difficulty} ${c.hero}`] = c.waves.bySeed;
  return { hash, waves };
}

const hash = codeHash(), base = read(BASELINE), last = read(LAST);
const now = [base, last].find(r => r && r.hash === hash) || simulate(hash);
fs.mkdirSync(path.dirname(LAST), { recursive: true });
fs.writeFileSync(LAST, JSON.stringify(now, null, 2) + '\n');

if (process.argv.includes('--save')) {
  fs.writeFileSync(BASELINE, JSON.stringify(now, null, 2) + '\n');
  console.log('balance: baseline saved to ' + path.relative(REPO, BASELINE));
} else if (!base) {
  console.log('balance: no baseline yet; node tools/balance.mjs --save makes one');
} else if (base.hash === hash) {
  console.log('balance: unchanged since the baseline');
} else {
  let moved = 0;
  console.log(`balance: mean waves cleared, baseline -> now (${PLAYERS} players, ${SEEDS} seeds)`);
  for (const key of new Set([...Object.keys(base.waves), ...Object.keys(now.waves)])) {
    const b = base.waves[key], n = now.waves[key];
    if (!b || !n) { console.log(`  ${key.padEnd(16)} ${b ? 'gone' : 'new'}`); continue; }
    const diffs = Object.keys(n).filter(s => s in b).map(s => n[s] - b[s]), d = mean(diffs);
    const se = Math.sqrt(diffs.reduce((s, x) => s + (x - d) ** 2, 0) / Math.max(1, diffs.length - 1) / diffs.length);
    const warn = Math.abs(d) >= WARN;
    if (warn) moved++;
    console.log(`  ${key.padEnd(16)} ${mean(Object.values(b)).toFixed(1)} -> ${mean(Object.values(n)).toFixed(1)}  (${d >= 0 ? '+' : ''}${d.toFixed(1)})`
      + (warn ? `  WARNING: ${d < 0 ? 'weaker' : 'stronger'}${Math.abs(d) < 2 * se ? ', but may be chance: confirm with node tools/sim.mjs and more seeds' : ''}` : ''));
  }
  console.log(moved ? 'balance: intended? Then node tools/balance.mjs --save and commit the baseline too' : 'balance: no hero moved by ' + WARN + ' waves or more');
}
