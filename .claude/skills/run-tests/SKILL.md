---
name: run-tests
description: Run all automated Litoral Defense checks and tests to validate code changes. Use before finishing any change, after bug fixes, or when asked to run tests/verify the project.
---

# Run tests

Run checks in order; stop and fix failures before advancing.

## 1. Syntax check
Run `node --check` on every modified `.js` / `.mjs` file.
- **Done when:** every command exits `0` with no syntax errors.

## 2. Unit & regression suite
```sh
node tools/tests.mjs
```
Covers pathing, boss/enemy/ally/summon/bot AI, combat combos, hero kits, structures, relics, items, map events, commands, Cangaceiro double-E self-cast, and boss AoE scales.
- **Done when:** output ends with `0 failed` and exit code `0`.

## 3. Map, lane reachability & placement suite
```sh
node tools/check.mjs --fast
```
Runs `tools/tests.mjs` plus `verify-lane-reachability` (`P1`–`P7`) and its 9 self-test mutants.
- **Done when:** output ends with `all checks passed` and exit code `0`.

## 4. Co-op online server tests (when `server/`, `Net*`, or `Commands.js` changed, or full run requested)
```sh
node server/test-clients.mjs
```
- **Done when:** exits `0` with all client assertions passing.

## 5. Balance check (when gameplay/stats/AI changed and full run requested)
```sh
node tools/balance.mjs
```
(Or a targeted `node tools/sim.mjs --quick` / `--mode bossFight --quick`.)
- **Done when:** exit code `0` (report any balance drift warnings; run `--save` only after intentional balance changes approved by the user).
