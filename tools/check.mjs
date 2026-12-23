#!/usr/bin/env node
// The checks to run before every commit: node tools/check.mjs. Exit code 0 = all passed (a balance change only warns).
//   --fast  skip the balance guard, which simulates for a few minutes when the game's code changed
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CHECKS = [
  ['tools/tests.mjs'],
  ['.claude/skills/verify-lane-reachability/scripts/check.mjs', '--self-test'],
  ...(process.argv.includes('--fast') ? [] : [['tools/balance.mjs']]),
];

const failed = CHECKS.filter(([file, ...args]) => spawnSync(process.execPath, [path.join(REPO, file), ...args], { stdio: 'inherit' }).status !== 0);
console.log(failed.length ? 'FAILED: ' + failed.map(c => c.join(' ')).join(', ') : 'all checks passed');
process.exit(failed.length ? 1 : 0);
