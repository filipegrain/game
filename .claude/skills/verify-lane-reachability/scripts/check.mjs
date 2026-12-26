#!/usr/bin/env node
// Exhaustive check of the reachability promises on the REAL game code (no hand model).
// Loads the scripts in FILES (map, config, pathing, combat, structures, BuildSystem and SimBot)
// into a Node vm the way index.html's <script> tags would, with rendering/sound stubbed out.
//
//   node check.mjs              run the properties against the working tree, on every map in MAPS
//   node check.mjs --map id     only that map
//   node check.mjs --self-test  also run each mutant (one process each, side by side) and require that the check FAILS on it
//   node check.mjs --mutant name  only that mutant: exit 0 if it was caught
//
// Exit code 0 = all properties hold (and, with --self-test, every mutant was caught).

import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const FILES = ['src/map.js', 'src/config.js', 'src/systems/Pathing.js', 'src/systems/Combat.js', 'src/entities/Structure.js', 'src/entities/Building.js', 'src/entities/Tower.js', 'src/entities/Keep.js', 'src/systems/BuildSystem.js', 'src/sim/SimBot.js'];

// Broken variants used to prove the check can fail. Each is a literal text edit on one real source file,
// or an `edit` of MUTANT_MAP's entry in MAPS, relative to its own markers so that moving them does not break it.
// With both, the `edit` alone must pass, so that a catch proves the code break and not the edited map.
const MUTANTS = {
  'build-allows-trees-and-rocks': { file: 'src/systems/BuildSystem.js', find: 'if (!p.isBuildable(x, y)) terrain = true;', replace: '', expect: 'P3' },
  'route-rule-skipped': { file: 'src/systems/BuildSystem.js', find: 'if (this.scene.pathing.wouldDisconnect(tx, ty, CONFIG.buildings.footprint))', replace: 'if (false)', expect: 'P4' },
  'spawn-inside-rock': { edit: m => Object.assign(m.spawns[1], { x: 4.5, y: 2.5 }), expect: 'P1' },
  'flow-field-hole': { file: 'src/systems/Pathing.js', find: 'if (nd < field[ni]) { field[ni] = nd; heap.push(ni, nd); }', replace: 'if (nd < field[ni] && ni !== 36 * W + 60) { field[ni] = nd; heap.push(ni, nd); }', expect: 'P1' },   // (60,36): sand between the NORTE and CENTRO avenues
  'outer-waypoint-wrong-lane': { file: 'src/systems/Pathing.js', find: 'const outer = this.layer(unit.ghost).outerDist[unit.lane];', replace: 'const outer = this.layer(unit.ghost).outerDist[(unit.lane + 1) % this.outerDist.length];', expect: 'P2' },   // on this map a lane's direct route already passes its towers, so skipping the outer tower alone is not a failure
  'lane-guessed-in-junction': { file: 'src/config.js', find: 'laneKeepRadius: 800', replace: 'laneKeepRadius: 128', expect: 'P5' },
  'battery-reaches-spawn': { edit: m => Object.assign(m.towers[0].at(-1), { x: m.spawns[0].x - 3.5, y: m.spawns[0].y }), expect: 'P6' },
  'boss-wedges-on-corner': { file: 'src/systems/Pathing.js', find: 'if (!slid && r > this.T / 2) this.sidestep(', replace: 'if (false) this.sidestep(', edit: rockGates, expect: 'P7' },
  'boss-too-wide': { file: 'src/config.js', find: 'maxCollisionRadius: 30', replace: 'maxCollisionRadius: 34', edit: rockGates, expect: 'P7' },
};

// A rock wall across the battlefield, halfway between the outer batteries and the spawns, with a gap 2 tiles wide (the
// narrowest a lane may have) beside each lane's avenue: bosses must squeeze round its corners however open the map is.
function rockGates(m) {
  const x = Math.round((Math.max(...m.towers.map(l => l.at(-1).x)) + Math.min(...m.spawns.map(s => s.x))) / 2);
  const gaps = new Set(m.spawns.flatMap(s => [Math.floor(s.y) + 1, Math.floor(s.y) + 2]));
  m.grid = m.grid.map((row, y) => gaps.has(y) ? row : row.slice(0, x) + '#' + row.slice(x + 1));
}

const MUTANT_MAP = 'orla';   // the map the MUTANTS break

function load(mutant) {
  // Anything the code under test touches for drawing or sound is a no-op that returns itself.
  const noop = new Proxy(function () {}, { get: (t, k) => k === Symbol.toPrimitive ? () => 0 : noop, apply: () => noop });
  const ctx = vm.createContext({ Phaser: { Math: { Clamp: (v, a, b) => Math.max(a, Math.min(b, v)) } }, Feel: noop, Sfx: noop, StructureSprite: { make: () => null }, Settings: { data: {} }, drawShadow: noop, drawFace: noop, drawRaisedTop: noop, shade: () => 0, console, Math });
  for (const f of FILES) {
    let src = fs.readFileSync(path.join(REPO, f), 'utf8');
    if (mutant && mutant.file === f) {
      if (!src.includes(mutant.find)) throw new Error(`mutant text not found in ${f}; update MUTANTS in check.mjs to match the code`);
      src = src.replace(mutant.find, mutant.replace);
    }
    vm.runInContext(src, ctx, { filename: f });
  }
  const game = vm.runInContext('({ CONFIG, MAPS, TILE_T, Pathing, Building, Tower, Keep, BuildSystem, SimBot })', ctx);
  if (mutant?.edit) mutant.edit(game.MAPS.find(m => m.id === MUTANT_MAP));
  return game;
}

// mapId: the MAPS id to check (CONFIG.useMap); none: the first map. The mutants are written for MUTANT_MAP.
// `only`: skip the slow sweeps (P3, P4) unless it names them.
function run(mutant, mapId, only) {
  const wants = (prop) => !only || only === prop;
  const { CONFIG, TILE_T, Pathing, Tower, Keep, BuildSystem, SimBot } = load(mutant);
  if (mapId) CONFIG.useMap(mapId);
  let nextId = 1;
  const scene = { buildings: [], towers: [], newId: () => nextId++ };   // stable entity ids (GameScene.newId)
  const chain = new Proxy(function () {}, { get: () => chain, apply: () => chain });
  scene.add = chain;
  scene.me = { economy: { gold: 0, canAfford: () => true } };   // the local player: gold never limits the domain
  scene.pathing = new Pathing(scene);
  scene.keep = new Keep(scene);
  CONFIG.map.towers.forEach((lane, li) => lane.forEach((def, i) => scene.towers.push(new Tower(scene, li, i, def))));
  const build = new BuildSystem(scene);
  const p = scene.pathing, W = p.W, H = p.H, T = CONFIG.TILE, m = CONFIG.map;
  const fails = [];
  const fail = (prop, msg) => { if (fails.filter(f => f.prop === prop).length < 5) fails.push({ prop, msg }); else if (!fails.some(f => f.prop === prop && f.more)) fails.push({ prop, more: true, msg: '(more counterexamples omitted)' }); };

  // P1: every spawn and tower sits on walkable ground with a route to the Keep, and from every tile with a
  // route, following the enemy flow field (Pathing.flowNext) strictly descends to a goal tile next to the Keep.
  const marks = [...m.spawns.map(s => ['spawn ' + s.name, s]), ...m.towers.flat().map((t, i) => ['tower ' + i, t])];
  for (const [name, s] of marks) {
    const tx = Math.floor(s.x), ty = Math.floor(s.y);
    if (!p.isWalkable(tx, ty)) fail('P1', `${name} at tile (${tx},${ty}) is not walkable`);
    else if (!Number.isFinite(p.dist[p.idx(tx, ty)])) fail('P1', `${name} at tile (${tx},${ty}) has no route to the Keep`);
  }
  // every tile 4-connected to the Keep must have a route (no holes in the field)
  const seen = new Uint8Array(W * H), queue = [...p.keepGoals];
  queue.forEach(i => { seen[i] = 1; });
  for (let q = 0; q < queue.length; q++) {
    const i = queue[q], x = i % W, y = (i / W) | 0;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy;
      if (!p.isWalkable(nx, ny) || seen[p.idx(nx, ny)]) continue;
      seen[p.idx(nx, ny)] = 1; queue.push(p.idx(nx, ny));
      if (!Number.isFinite(p.dist[p.idx(nx, ny)])) fail('P1', `tile (${nx},${ny}) is connected to the Keep but has no flow route`);
    }
  }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (!p.isWalkable(x, y) || !Number.isFinite(p.dist[p.idx(x, y)])) continue;
    let cx = x, cy = y, steps = 0;
    for (;;) {
      const nx = p.flowNext(cx * T + 16, cy * T + 16);
      if (!nx) break;
      const before = p.dist[p.idx(cx, cy)], after = p.dist[p.idx(nx.tx, nx.ty)];
      if (!(after < before)) { fail('P1', `enemy at (${x},${y}) gets stuck at (${cx},${cy}): next (${nx.tx},${nx.ty}) is not closer (${before} -> ${after})`); break; }
      cx = nx.tx; cy = nx.ty;
      if (++steps > W * H) { fail('P1', `enemy at (${x},${y}) loops forever`); break; }
    }
  }

  // P2: lane routes. An enemy from spawn i (Pathing.laneNext via the lane's outer tower) reaches the Keep and passes
  // every tower of lane i; a creep from lane i's first tower reaches spawn i the same way in reverse.
  // "Passes" the outer tower = comes within PASS_R, the radius at which laneNext counts it as reached (flow distance 3);
  // a looser radius would let a dropped outer waypoint go unnoticed (the outer-waypoint-wrong-lane mutant). "Passes" an
  // inner tower = comes near enough for every Kaiju that attacks to notice it (Enemy.pickTarget: its edge within aggro).
  const PASS_R = 3 * T;
  const NOTICE = Math.min(...Object.values(CONFIG.enemies).filter(d => !d.noAttack).map(d => d.structureBreaker || d.aggro));
  const passes = (t, u) => t.order === m.towers[t.lane].length - 1 ? Math.hypot(t.x - u.x, t.y - u.y) <= PASS_R : t.edgeDist(u.x, u.y) <= NOTICE;
  const walk = (x, y, lane, field) => {
    const u = { x, y, lane, viaOuter: true }, near = new Set(), otherOuter = new Set();
    for (let steps = 0; steps < W * H; steps++) {
      for (const t of scene.towers) if (t.lane === lane && passes(t, u)) near.add(t.order);
      for (let ol = 0; ol < p.outerDist.length; ol++) {
        if (ol !== lane && p.flowDistAt(u.x, u.y, p.outerDist[ol]) <= 3) otherOuter.add(m.spawns[ol].name);
      }
      const n = p.laneNext(u, field);
      if (!n) return { done: field[p.idx(p.tileOf(u.x), p.tileOf(u.y))] <= 3 || field[p.idx(p.tileOf(u.x), p.tileOf(u.y))] === 0, near, otherOuter };
      u.x = n.tx * T + 16; u.y = n.ty * T + 16;
      if (field === p.spawnDist[lane] && field[p.idx(n.tx, n.ty)] <= 3) return { done: true, near, otherOuter };
    }
    return { done: false, near, otherOuter };
  };
  m.spawns.forEach((s, lane) => {
    const n = m.towers[lane].length;
    const e = walk(s.x * T, s.y * T, lane, p.dist);
    if (!e.done) fail('P2', `enemies from ${s.name} never reach the Keep`);
    else if (e.near.size !== n) fail('P2', `enemies from ${s.name} pass only ${e.near.size}/${n} of their lane's towers`);
    else if (e.otherOuter.size) fail('P2', `enemies from ${s.name} detour via outer tower of ${[...e.otherOuter].join(', ')}`);
    const t0 = scene.towers.find(t => t.lane === lane && t.order === 0);
    const c = walk(t0.x, t0.y, lane, p.spawnDist[lane]);
    if (!c.done) fail('P2', `creeps of lane ${s.name} never reach their spawn`);
    else if (c.near.size !== n) fail('P2', `creeps of lane ${s.name} pass only ${c.near.size}/${n} of their lane's towers`);
    else if (c.otherOuter.size) fail('P2', `creeps of lane ${s.name} detour via outer tower of ${[...c.otherOuter].join(', ')}`);
  });

  // P5: a hero walking out from the Keep along lane i's route, or up to 2 tiles beside it, is never taken for being in
  // another lane (SimBot.heroLane, which decides the lanes bots leave to the players), and is placed in lane i by its end.
  p.laneDistances(0, 0);   // fills p.laneRoutes
  m.spawns.forEach((s, lane) => {
    for (const [ox, oy] of [[0, 0], [-2, 0], [2, 0], [0, -2], [0, 2]]) {
      const pl = { hero: { alive: true, x: 0, y: 0 } }, sc = { pathing: p, keep: scene.keep, laneGuess: new Map() };
      let last = null;
      for (const [rx, ry] of [...p.laneRoutes[lane]].reverse()) {
        const x = rx + ox * T, y = ry + oy * T;
        if (!p.isWalkable(p.tileOf(x), p.tileOf(y))) continue;
        pl.hero.x = x; pl.hero.y = y;
        last = SimBot.heroLane(sc, pl);
        if (last != null && last !== lane) { fail('P5', `a hero on ${s.name}'s route at tile (${p.tileOf(x)},${p.tileOf(y)}) is taken for being in ${m.spawns[last].name}`); break; }
      }
      if (last == null) fail('P5', `a hero who walked all of ${s.name}'s route is in no lane`);
    }
  });

  // P6: no battery can shoot enemies right at a spawn.
  m.towers.forEach((l, lane) => l.forEach((t, j) => m.spawns.forEach(s => {
    if (Tower.reachesSpawn(t, s)) fail('P6', `battery ${j + 1} of ${m.spawns[lane].name} reaches the ${s.name} spawn (${Math.round(CONFIG.px(Math.hypot(t.x - s.x, t.y - s.y)))} px, range ${CONFIG.tower.range})`);
  })));

  // P7: every boss body fits down every lane: walking the enemy route with the game's collision (Pathing.moveUnit), as
  // Enemy.followFlow does, it reaches the Keep without wedging on a rock, a pond or a narrow gap.
  const STEP = 3;   // px per move, about a boss's step in one tick
  for (const [type, d] of Object.entries(CONFIG.bosses)) m.spawns.forEach((s, lane) => {
    const u = { x: s.x * T, y: s.y * T, radius: d.radius, lane, viaOuter: true };
    let best = Infinity, idle = 0, via = true;
    for (;;) {
      if (scene.keep.edgeDist(u.x, u.y) - u.radius <= d.range) break;   // in reach of the Keep
      const n = p.laneNext(u, p.dist);
      if (!n) break;
      const dx = n.tx * T + T / 2 - u.x, dy = n.ty * T + T / 2 - u.y, l = Math.hypot(dx, dy) || 1;
      p.moveUnit(u, dx / l * STEP, dy / l * STEP);
      if (via !== u.viaOuter) { via = u.viaOuter; best = Infinity; }
      const left = p.flowDistAt(u.x, u.y, via ? p.outerDist[lane] : p.dist);
      if (left < best) { best = left; idle = 0; }
      else if (++idle > 200) { fail('P7', `${type} (radius ${d.radius}) coming from ${s.name} wedges at tile (${(u.x / T).toFixed(1)},${(u.y / T).toFixed(1)})`); break; }
    }
  });

  // P3: for every building type and tile, BuildSystem.checkPlace accepts only sand/road footprints, and an
  // accepted footprint leaves every spawn with a route to the Keep. Keep levels gate no building, so level 1 covers all.
  const fp = CONFIG.buildings.footprint;
  const types = Object.keys(CONFIG.buildings).filter(k => CONFIG.buildings[k] && CONFIG.buildings[k].cost);
  let accepted = 0;
  if (wants('P3')) for (let ty = -fp; ty < H + fp; ty++) for (let tx = -fp; tx < W + fp; tx++) {
    const ok = types.filter(t => build.checkPlace(t, tx, ty).ok);
    if (!ok.length) continue;
    accepted++;
    let terrain = true;
    p.forEachFootprint(tx, ty, fp, (x, y) => { if (!p.isBuildable(x, y)) terrain = false; });
    if (!terrain) { fail('P3', `${ok[0]} accepted at (${tx},${ty}) on rock, trees or water`); continue; }
    const idx = [];
    p.forEachFootprint(tx, ty, fp, (x, y) => { const i = p.idx(x, y); idx.push(i); p.setBuilding(i, true); });
    p.fillField(p.dist, p.keepGoals);
    for (const [i, si] of p.spawnTiles.entries()) if (!Number.isFinite(p.dist[si])) fail('P3', `${ok[0]} accepted at (${tx},${ty}) cuts ${m.spawns[i].name} off from the Keep`);
    for (const i of idx) p.setBuilding(i, null);
  }
  p.computeFlowField();

  // P4: an adversarial builder that keeps placing on the current enemy route (BuildSystem.checkPlace, then
  // Pathing.occupyBuilding as the game does) never walls a spawn off from the Keep, however many buildings pile up.
  let placed = 0;
  if (wants('P4')) for (let round = 0; round < 400; round++) {
    let spot = null;
    for (const [lane, s] of m.spawns.entries()) {
      let x = s.x * T, y = s.y * T;
      for (let steps = 0; steps < W * H && !spot; steps++) {
        const n = p.flowNext(x, y);
        if (!n) break;
        for (const [ox, oy] of [[0, 0], [-1, 0], [0, -1], [-1, -1]]) if (!spot && build.checkPlace('arrow', n.tx + ox, n.ty + oy).ok) spot = { tx: n.tx + ox, ty: n.ty + oy };
        x = n.tx * T + 16; y = n.ty * T + 16;
      }
      if (spot) break;
    }
    if (!spot) break;                                  // nothing on any route can be built on any more
    const b = { tx: spot.tx, ty: spot.ty, fp };
    scene.buildings.push(b); p.occupyBuilding(b); p.flush(); placed++;
    const cut = p.spawnTiles.findIndex(si => !Number.isFinite(p.dist[si]));
    if (cut >= 0) { fail('P4', `after ${placed} buildings on the route, the one at (${spot.tx},${spot.ty}) cuts ${m.spawns[cut].name} off from the Keep`); break; }
  }
  return { fails, stats: { routeBuildings: placed, walkableTiles: p.tiles.filter((t, i) => p.isGround(i % W, (i / W) | 0)).length, acceptedPlacements: accepted } };
}

const report = (name, r) => {
  const props = ['P1', 'P2', 'P3', 'P4', 'P5', 'P6', 'P7'];
  console.log(`${name}: ${JSON.stringify(r.stats)}`);
  for (const pr of props) {
    const fs_ = r.fails.filter(f => f.prop === pr);
    console.log(`  ${pr} ${fs_.length ? 'FAIL' : 'ok'}`);
    for (const f of fs_) console.log(`     - ${f.msg}`);
  }
};

// One mutant: whether the property it breaks reported a failure.
const mutantArg = process.argv.includes('--mutant') ? process.argv[process.argv.indexOf('--mutant') + 1] : null;
if (mutantArg) {
  const mu = MUTANTS[mutantArg];
  if (!mu) { console.error('no mutant ' + mutantArg); process.exit(1); }
  const control = mu.file && mu.edit && run({ edit: mu.edit }, MUTANT_MAP, mu.expect).fails.find(f => f.prop === mu.expect);
  if (control) { console.log(`mutant ${mutantArg}: its map edit alone already fails ${mu.expect} (${control.msg})`); process.exit(1); }
  const hit = run(mu, MUTANT_MAP, mu.expect).fails.find(f => f.prop === mu.expect);
  console.log(`mutant ${mutantArg}: ${hit ? `caught by ${mu.expect} (${hit.msg})` : `NOT CAUGHT (expected ${mu.expect})`}`);
  process.exit(hit ? 0 : 1);
}

const argMap = process.argv.includes('--map') ? process.argv[process.argv.indexOf('--map') + 1] : null;
const mapIds = load(null).MAPS.map(m => m.id).filter(id => !argMap || id === argMap);
if (!mapIds.length) { console.error('no map with id ' + argMap); process.exit(1); }
let exit = 0;
// the mutants run in their own processes beside the maps below; their output waits until the maps are reported
const mutants = !process.argv.includes('--self-test') ? [] : Object.keys(MUTANTS).map(name => new Promise(done =>
  execFile(process.execPath, [fileURLToPath(import.meta.url), '--mutant', name], (err, out, errOut) => done({ failed: !!err, text: out + errOut }))));
for (const id of mapIds) {
  const base = run(null, id);
  report('working tree, map ' + id, base);
  if (base.fails.length) exit = 1;
}
for (const m of await Promise.all(mutants)) {
  process.stdout.write(m.text);
  if (m.failed) exit = 1;
}
process.exit(exit);
