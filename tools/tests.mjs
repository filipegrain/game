#!/usr/bin/env node
// Fast deterministic unit & regression tests for gameplay, AI, pathing, combat, kits, structures and commands.
// Run: node tools/tests.mjs (also invoked by tools/check.mjs). Exit 0 = all passed.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { loadGame } from './sim/realm.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
loadGame(REPO, [
  'GameScene', 'Feel', 'Sfx', 'Hero', 'Unit', 'Ally', 'Summon', 'Enemy', 'Boss',
  'Building', 'Tower', 'Keep', 'Projectile', 'Pathing', 'Combat', 'BuildSystem',
  'WaveManager', 'Economy', 'ItemPicks', 'Ascension', 'Relics', 'MapEvents',
  'Commands', 'NetFlags', 'SimBot', 'MatchStats', 'Player', 'SKILL_KEYS', 'REGULAR_KEYS', 'ULT_KEY', 'separateUnits',
]);

let passed = 0, failed = 0;
function test(name, fn) {
  try {
    fn();
    passed++;
    console.log(`  ok  ${name}`);
  } catch (err) {
    failed++;
    console.error(`  FAIL ${name}\n    ${err.stack || err}`);
  }
}

function makeScene(heroKey = 'warrior', party = null) {
  const sc = new GameScene();
  sc.init({
    server: true,
    match: CONFIG.defaultMatch(),
    party: party || [
      { name: 'P1', hero: heroKey, bot: false },
      { name: 'P2', hero: heroKey === 'mage' ? 'warrior' : 'mage', bot: true, strategy: 'balanced' },
      { name: 'P3', hero: heroKey === 'archer' ? 'warrior' : 'archer', bot: true, strategy: 'economy' },
    ],
  });
  sc.create();
  Combat.rebuildEnemies(); Combat.rebuildPlayers();
  return sc;
}

// ------------------------------------------------------------------ 1. Config & requested features
test('config: Cangaceiro de Ferro banner has selfCast: true', () => {
  assert.equal(CONFIG.skills.warrior.banner.selfCast, true);
});

test('config: boss AoEs are enlarged (2x regular, 3x final tyrant)', () => {
  assert.equal(CONFIG.bosses.warlord.slamRadius, 290);
  assert.equal(CONFIG.bosses.warlord.tsunamiRange, 1120);
  assert.equal(CONFIG.bosses.warlord.tsunamiHalfWidth, 460);
  assert.equal(CONFIG.bosses.necromancer.vortexRadius, 460);
  assert.equal(CONFIG.bosses.necromancer.puddleRadius, 164);
  assert.equal(CONFIG.bosses.stormcaller.spinLen, 640);
  assert.equal(CONFIG.bosses.stormcaller.stormRadius, 720);
  assert.equal(CONFIG.bosses.ravager.chargeRange, 980);
  assert.equal(CONFIG.bosses.ravager.chargeWidth, 184);
  assert.equal(CONFIG.bosses.ravager.chargeHitPad, 36);
  assert.equal(CONFIG.bosses.siegebreaker.mortarRadius, 240);
  assert.equal(CONFIG.bosses.siegebreaker.sweepLen, 430);
  assert.equal(CONFIG.bosses.tyrant.breathLen, 1440);
  assert.equal(CONFIG.bosses.tyrant.breathWidth, 114);
  assert.equal(CONFIG.bosses.tyrant.riftLen, 1560);
  assert.equal(CONFIG.bosses.tyrant.pulseRadius, 1560);
});

test('pressSkill: double-press E on Cangaceiro self-casts banner at hero position', () => {
  const sc = makeScene('warrior');
  const h = sc.me.hero;
  const eKey = SKILL_KEYS.find(k => h.skillIds[k] === 'banner');
  assert.ok(eKey, 'warrior should have banner skill');
  h.aiming = null;
  h.cooldowns[eKey] = 0;
  // First press enters aiming mode
  sc.pressSkill(eKey, h.x + 250, h.y);
  assert.equal(h.aiming, eKey);
  assert.equal(h.kit.effects.length, 0);
  // Second press casts at hero feet
  sc.pressSkill(eKey, h.x + 250, h.y);
  assert.equal(h.aiming, null);
  assert.equal(h.kit.effects.length, 1);
  assert.equal(h.kit.effects[0].x, h.x);
  assert.equal(h.kit.effects[0].y, h.y);
});

// ------------------------------------------------------------------ 2. Pathing & movement
test('Pathing.nearestWalkable: large radius (r > 16) never breaks tile clamp', () => {
  const sc = makeScene();
  const p = sc.pathing;
  // Find a blocked tile adjacent to walkable sand so rad=1..12 finds a candidate
  let bx = null, by = null;
  outer: for (let ty = 1; ty < CONFIG.MAP_H - 1; ty++) {
    for (let tx = 1; tx < CONFIG.MAP_W - 1; tx++) {
      if (!p.isWalkable(tx, ty, true) && p.isWalkable(tx + 1, ty, true)) { bx = CONFIG.px(tx + 0.5); by = CONFIG.px(ty + 0.5); break outer; }
    }
  }
  assert.ok(bx != null, 'expected a blocked tile next to walkable ground');
  // Tyrant has radius 92; snap must land on a walkable tile inside the map
  const pt = p.nearestWalkable(bx, by, 92, true);
  assert.ok(p.isWalkable(p.tileOf(pt.x), p.tileOf(pt.y), true), `expected walkable tile, got (${pt.x}, ${pt.y})`);
  assert.ok(pt.x >= 0 && pt.x <= CONFIG.WORLD_W && pt.y >= 0 && pt.y <= CONFIG.WORLD_H);
});

test('Pathing.moveUnit: stuck large unit does not walk through wall when nearestWalkable returns same point', () => {
  const sc = makeScene();
  const p = sc.pathing;
  const b = new Boss(sc, 'warlord', 16, 16, { wave: 5, hp: 1, dmg: 1, gold: 1 });
  b.x = 16; b.y = 16; // blocked tile corner
  const orig = p.nearestWalkable;
  p.nearestWalkable = (x, y) => ({ x, y });
  const bumped = p.moveUnit(b, 20, 0, true);
  p.nearestWalkable = orig;
  assert.equal(bumped, true);
  assert.equal(b.x, 16);
  assert.equal(b.y, 16);
});

test('separateUnits: exact-overlap units (d = 0) are pushed apart deterministically', () => {
  const sc = makeScene();
  const { x, y } = sc.keep.front;
  const a = new Ally(sc, 'soldier', x, y, 1, 1);
  const b = new Ally(sc, 'soldier', x, y, 1, 1);
  sc.allies.push(a, b);
  Combat.rebuildEnemies(); Combat.rebuildPlayers();
  separateUnits(sc.allies, Combat.ugrid, 200, 0.9, 0.05, true);
  assert.ok(Math.hypot(a.x - b.x, a.y - b.y) > 0, 'exact-overlap units should separate');
});

test('Hero.followPath: stuckT survives stuck-triggered planPath so timeout can fire', () => {
  const sc = makeScene('warrior');
  const h = sc.me.hero;
  h.path = [{ x: h.x + 200, y: h.y }];
  h.pathIdx = 0;
  h.stuckT = 0.24;
  // Force steer to not move hero
  h.steer = () => false;
  h.followPath(0.05);
  assert.ok(h.stuckT >= 0.25, 'stuckT should not be wiped by stuck-triggered planPath');
});

// ------------------------------------------------------------------ 3. Enemy, Boss & Polymorph
test('Enemy.trackProgress: viaOuter transition resets lastFd (no false stuck)', () => {
  const sc = makeScene();
  const e = sc.spawnEnemy('grunt', sc.keep.front.x, sc.keep.front.y, { hp: 1, dmg: 1, speed: 1, gold: 1 });
  e.lane = 1;
  e.viaOuter = true;
  e._lastViaOuter = true;
  e.lastFd = 1.0; // small outerDist
  e.progT = 0;
  e.viaOuter = false; // crossed outer tower; p.dist is larger than 1.0
  e.trackProgress(0.05);
  assert.equal(e.stuck, false);
});

test('Enemy.trackProgress: holding shaman never flags stuck', () => {
  const sc = makeScene();
  const e = sc.spawnEnemy('shaman', sc.keep.front.x, sc.keep.front.y, { hp: 1, dmg: 1, speed: 1, gold: 1 });
  e.lane = 1;
  e.holding = true;
  e.lastFd = 1.0;
  e.progT = 0;
  e.trackProgress(0.05);
  assert.equal(e.stuck, false);
});

test('Boss: Polymorph interrupts active casts and prevents attacks', () => {
  const sc = makeScene();
  const b = new Boss(sc, 'warlord', sc.keep.front.x, sc.keep.front.y, { wave: 5, hp: 1, dmg: 1, gold: 1 });
  sc.enemies.push(b);
  b.addCast(2, () => {}, () => {}, true);
  assert.equal(b.casts.length, 1);
  b.applyPoly(1.5);
  assert.equal(b.polymorphed, true);
  assert.equal(b.casts.length, 0, 'Polymorph should clear active boss casts');
});

test('Boss (Sereia): tickVortexSummon uses shown only (no c.danger) so bots can interrupt', () => {
  const sc = makeScene();
  const b = new Boss(sc, 'necromancer', sc.keep.front.x, sc.keep.front.y, { wave: 5, hp: 1, dmg: 1, gold: 1 });
  sc.enemies.push(b);
  sc.me.hero.x = b.x + 100; sc.me.hero.y = b.y;   // skills start only near a foe
  b.summonT = 0;
  b.tickVortexSummon(0.05);
  assert.equal(b.casts.length, 1);
  assert.equal(b.casts[0].danger, null);
  assert.ok(b.casts[0].shown && b.casts[0].shown.length === 1);
});

test('Boss (Sinistro): breakSiege clears old 2.0x exposure and applies siegeBreakMul/siegeBreakStun', () => {
  const sc = makeScene();
  const b = new Boss(sc, 'siegebreaker', sc.keep.front.x, sc.keep.front.y, { wave: 10, hp: 1, dmg: 1, gold: 1 });
  sc.enemies.push(b);
  b.siege = { active: true, t: 5, rearDmg: 0, sweepPhase: 0, sweepAngle: 0, sweepTick: 0.2 };
  b.exposedT = 5.0; b.exposedMul = 2.0; b.exposedDir = 0; b.exposedArc = 2;
  b.breakSiege(sc.me.hero);
  assert.equal(b.exposedMul, CONFIG.bosses.siegebreaker.siegeBreakMul);
  assert.equal(b.exposedT, CONFIG.bosses.siegebreaker.siegeBreakStun);
  assert.equal(b.exposedDir, null);
});

test('Boss (Sinistro): stun pauses siege without closing rear weak point', () => {
  const sc = makeScene();
  const b = new Boss(sc, 'siegebreaker', sc.keep.front.x, sc.keep.front.y, { wave: 10, hp: 1, dmg: 1, gold: 1 });
  sc.enemies.push(b);
  b.siege = { active: true, t: 5, rearDmg: 0, sweepPhase: 0, sweepAngle: 0, sweepTick: 0.2 };
  b.exposedT = 5.0; b.exposedMul = 2.0; b.exposedDir = Math.PI; b.exposedArc = 2;
  b.status.stunT = 1.0;
  b.update(0.05);
  assert.ok(b.siege && b.siege.active, 'siege should stay active while stunned');
  assert.ok(b.exposedT > 0, 'rear weak point should remain open while stunned');
});

test('Boss (Agora F*deu): tectonicRift blocks simultaneous extinctionPulse', () => {
  const sc = makeScene();
  const b = new Boss(sc, 'tyrant', sc.keep.front.x, sc.keep.front.y, { wave: 30, hp: 1, dmg: 1, gold: 1 });
  sc.enemies.push(b);
  sc.me.hero.x = b.x + 100; sc.me.hero.y = b.y;   // skills start only near a foe
  b.enraged = true;
  b.riftT = 0;
  b.pulseT = 0;
  b.tickTectonicRift(0.05);
  assert.ok(b.casts.some(c => c.rift), 'rift cast should be queued');
  b.tickExtinctionPulse(0.05);
  assert.ok(!b.casts.some(c => c.tyrantMajor), 'extinctionPulse must not overlap tectonicRift');
});

test('Boss: every boss is melee, closes in on a mech and starts no skill from afar', () => {
  const sc = makeScene();
  const { x, y } = sc.keep.front;
  for (const type of Object.keys(CONFIG.bosses)) {
    const d = CONFIG.bosses[type];
    assert.ok(!d.ranged && !d.keepRange && d.range <= 60, type + ' must fight in melee');
    const b = new Boss(sc, type, x, y, { wave: 10, hp: 1, dmg: 1, gold: 1, speed: 1 });
    sc.enemies = [b];
    for (const h of sc.heroes) { h.x = x + 5000; h.y = y; }
    const h = sc.me.hero;
    h.hp = h.maxHp;
    h.x = x + 460; h.y = y;
    Combat.rebuildEnemies(); Combat.rebuildPlayers();
    assert.ok(b.pickTarget() === h, type + ' hunts the mech');
    assert.ok(b.engaged() === null, type + ' is too far to start a skill');
    b.target = h; b.retargetT = 9;
    const before = h.edgeDist(b.x, b.y);
    for (let i = 0; i < 5; i++) b.moveAndAttack(0.05);
    assert.ok(h.edgeDist(b.x, b.y) < before, type + ' closes in');
    h.x = b.x + b.radius + h.radius + 10; h.y = b.y;
    assert.ok(b.engaged() === h, type + ' starts skills up close');
    const bx = b.x, hp = h.hp;
    b.atkCd = 0;
    b.moveAndAttack(0.05);
    assert.equal(b.x, bx, type + ' does not back off');
    assert.ok(h.hp < hp || h.shieldHp > 0, type + ' hits at once, with no projectile');
  }
});

test('Boss: starts no skill at a mech in jetpack flight', () => {
  const sc = makeScene();
  const { x, y } = sc.keep.front, h = sc.me.hero;
  const b = new Boss(sc, 'warlord', x, y, { wave: 10, hp: 1, dmg: 1, gold: 1, speed: 1 });
  sc.enemies = [b];
  for (const o of sc.heroes) { o.x = x + 5000; o.y = y; }
  h.x = x + 150; h.y = y;
  h.invulnerable = true;
  b.tsunamiT = 0;
  b.tickTsunami(0.05);
  assert.equal(b.casts.length, 0);
  assert.equal(b.tsunamiT, CONFIG.bosses.warlord.tsunamiRetry);
  h.invulnerable = false;
  b.tsunamiT = 0;
  b.tickTsunami(0.05);
  assert.equal(b.casts.length, 1);
});

test('Boss (Pombo Raio): killed by thorns, its blow does not chain and its state is not drawn again', () => {
  const sc = makeScene();
  const { x, y } = sc.keep.front, [h, h2, h3] = sc.heroes;
  const b = new Boss(sc, 'stormcaller', x, y, { wave: 10, hp: 1, dmg: 1, gold: 1, speed: 1 });
  sc.enemies = [b];
  h.x = x + b.radius + h.radius + 5; h.y = y;
  h2.x = h.x + 40; h2.y = y;
  h3.x = x + 5000; h3.y = y;
  Combat.rebuildEnemies(); Combat.rebuildPlayers();
  h.stats.thorns = 1; h.shieldHp = 0; h.wardHp = 0;
  b.hp = 1; b.atkCd = 0; b.spinT = b.stormT = 99;
  let drawn = 0;
  b.drawStateGfx = () => { drawn++; };
  const hp = h.hp, hp2 = h2.hp;
  b.update(0.01);
  assert.ok(h.hp < hp, 'the blow lands');
  assert.equal(b.alive, false);
  assert.equal(h2.hp, hp2, 'a dead boss chains no further');
  assert.equal(drawn, 0);
});

test('Boss.dangerTimeAt: returns 0 inside an active beam', () => {
  const sc = makeScene();
  const b = new Boss(sc, 'stormcaller', 500, 500, { wave: 10, hp: 1, dmg: 1, gold: 1 });
  b.spin = { t: 2, angle: 0, dir: 1, count: 1, len: 300, w: 40, speed: 0, tickT: 0.1, zoneT: 1 };
  assert.equal(b.dangerTimeAt(600, 500, 0), 0);
});

// ------------------------------------------------------------------ 4. Ally, Summon & SimBot
test('Ally: stun zeroes velocity', () => {
  const sc = makeScene();
  const a = new Ally(sc, 'soldier', sc.keep.front.x, sc.keep.front.y, 1, 1);
  a.vx = 100; a.vy = 50;
  a.status.stunT = 1;
  a.update(0.05);
  assert.equal(a.vx, 0);
  assert.equal(a.vy, 0);
});

test('Summon: atkSpeedMul affects rate and attack cooldown', () => {
  const sc = makeScene('archer');
  const h = sc.me.hero;
  const s = new Summon(sc, h.kit, {
    def: CONFIG.skills.archer.turret, x: h.x, y: h.y, radius: 12, hp: 200,
    damage: () => 20, interval: () => 1.0, range: 300, aggro: 300, speed: 0, life: 10, color: 0x22c55e,
  });
  s.applyAtkSpeed(1.0, 5, 'rapid'); // 2x attack speed
  assert.equal(s.rate, 2);
  const e = sc.spawnEnemy('grunt', h.x + 50, h.y, { hp: 10, dmg: 1, speed: 1, gold: 1 });
  s.attack(e);
  assert.equal(s.atkCd, 0.5);
});

test('Mini Torreta: fights on alone while its hero is dead, then escorts again', () => {
  const sc = makeScene('archer');
  const h = sc.me.hero, spawn = sc.pathing.nearestWalkable(CONFIG.px(CONFIG.map.spawns[1].x), CONFIG.px(CONFIG.map.spawns[1].y), 20, true);
  h.kit.turret(h.skillDef('R'));
  const s = h.kit.miniTurret;
  const run = (n) => { for (let i = 0; i < n; i++) { Combat.rebuildEnemies(); s.update(0.05); } };
  const e = sc.spawnEnemy('grunt', spawn.x, spawn.y, { hp: 1000, dmg: 1, speed: 1, gold: 1 });
  h.die();
  const before = Math.hypot(e.x - s.x, e.y - s.y);
  run(40);
  assert.ok(s.alive);
  assert.ok(s.target === e, 'should hunt the far enemy');   // not equal(): its diff would print the whole scene
  assert.ok(Math.hypot(e.x - s.x, e.y - s.y) < before - 100, 'should walk toward the far enemy');
  // no enemy left: goes to its lane's hold point
  e.alive = false;
  s.life = 99;
  run(600);
  const p = sc.waves.holdPoint(s.soloLane);
  assert.ok(Math.hypot(p.x - s.x, p.y - s.y) <= CONFIG.summon.returnDist, 'should wait at the hold point');
  h.respawn();
  run(40);
  assert.equal(s.soloLane, null);
  assert.ok(Math.hypot(h.x - s.x, h.y - s.y) < 120, 'should be back beside the hero');
});

test('Mini Torreta: alone, hunts its own lane before a nearer enemy in another', () => {
  const sc = makeScene('archer');
  const h = sc.me.hero;
  h.kit.turret(h.skillDef('R'));
  const s = h.kit.miniTurret;
  h.die();
  s.update(0.05);
  const lane = s.soloLane, reach = s.spec.aggro * CONFIG.summon.leash;
  const put = (d, l) => {
    const e = sc.spawnEnemy('grunt', s.x, s.y - d, { hp: 1000, dmg: 1, speed: 1, gold: 1 });
    e.lane = l;
    return e;
  };
  const near = put(reach + 100, (lane + 1) % CONFIG.map.spawns.length), own = put(reach + 400, lane);
  Combat.rebuildEnemies();
  s.retargetT = 0;
  s.update(0.05);
  assert.ok(s.target === own, 'should pick the enemy in its own lane');
  own.alive = false;
  s.update(0.05);
  assert.ok(s.target === near, 'should fall back to the nearest anywhere');
});

test('SimBot: Keep.onDamaged notifies bot leak tracker directly without SimRecorder', () => {
  const sc = makeScene();
  sc.recorder = null;
  const bot = sc.players[1].bot;
  assert.equal(bot.leak[2], 0);
  sc.keep.invulnerable = false;
  const e = sc.spawnEnemy('grunt', sc.keep.x, sc.keep.y, { hp: 1, dmg: 1, speed: 1, gold: 1 });
  e.lane = 2;
  Combat.dealDamage(sc.keep, 50, { source: e });
  assert.ok(bot.leak[2] > 0, 'bot should record keep damage on lane 2');
});

test('SimBot: keepOwed is capped at 1 while Keep is wave-locked', () => {
  const sc = makeScene();
  const bot = sc.players[1].bot;
  bot.strat = { opening: ['keep', 'keep', 'keep'], loop: ['keep'] };
  bot.inOpening = true;
  bot.stepIdx = 0;
  bot.keepOwed = 0;
  bot.spend();
  assert.equal(bot.keepOwed, 1);
});

// ------------------------------------------------------------------ 5. Combat, Kits, Structures & Items
test('Combat: lifesteal does not heal on overkill damage', () => {
  const sc = makeScene('warrior');
  const h = sc.me.hero;
  h.hp = 100;
  h.stats.lifesteal = 0.5;
  const e = sc.spawnEnemy('grunt', h.x + 30, h.y, { hp: 1, dmg: 1, speed: 1, gold: 1 });
  e.hp = 10; e.armor = 0;
  Combat.dealDamage(e, 1000, { source: h, isAttack: true });
  assert.ok(h.hp <= 106, `expected heal capped near 5 HP (10*0.5), got hp=${h.hp}`);
});

test('Combat: Overload triggers in reverse order (shock then applyVuln)', () => {
  const sc = makeScene('warrior');
  const h = sc.me.hero;
  const e = sc.spawnEnemy('grunt', h.x + 40, h.y, { hp: 5, dmg: 1, speed: 1, gold: 1 });
  e.armor = 0;
  e.status.shockT = 2.0;
  e._lastHitBy = h;
  Combat.rebuildEnemies(); Combat.rebuildPlayers();
  const hpBefore = e.hp;
  e.applyVuln(0.2, 3.0);
  assert.ok(e.hp < hpBefore, 'Overload should deal damage when vuln is applied to a shocked enemy');
  assert.ok(e.status.comboCd > 0, 'combo cooldown should be triggered');
});

test('ArcherKit.onAttack: Rapid Fire Tier III multishot does not double-crit', () => {
  const sc = makeScene('archer');
  const h = sc.me.hero;
  h.skillTiers.Q = 2; // tier III rapid
  h.kit.rapidDef = h.skillDef('Q');
  h.kit.rapidT = 3;
  const t = sc.spawnEnemy('grunt', h.x + 100, h.y, { hp: 100, dmg: 1, speed: 1, gold: 1 });
  const extra = sc.spawnEnemy('grunt', h.x + 120, h.y + 40, { hp: 100, dmg: 1, speed: 1, gold: 1 });
  extra.armor = 0;
  Combat.rebuildEnemies(); Combat.rebuildPlayers();
  // Force Math.random to always crit if rollCrit were called
  const origRand = Math.random;
  Math.random = () => 0;
  const hpBefore = extra.hp;
  h.kit.onAttack(t, 100, true);
  // Step projectiles until hit
  for (let i = 0; i < 30; i++) for (const pr of sc.projectiles) if (pr.alive) pr.update(0.05);
  Math.random = origRand;
  const dealt = hpBefore - extra.hp;
  const expected = Math.round(100 * h.kit.rapidDef.multiMul);
  assert.ok(Math.abs(dealt - expected) <= 2, `expected ~${expected} (no double-crit), got ${dealt}`);
});

test('MageKit.update: missileTick does not accumulate negative debt while stunned', () => {
  const sc = makeScene('mage');
  const h = sc.me.hero;
  h.kit.missileDef = h.skillDef('Q');
  h.kit.missileT = 5;
  h.kit.missileTick = 0.2;
  h.status.stunT = 2.0;
  h.kit.update(1.0);
  assert.equal(h.kit.missileTick, 0.2, 'missileTick should not decrease while stunned');
});

test('Hero.respawn: clears frozen/vuln/poly debuffs and temp shields', () => {
  const sc = makeScene('warrior');
  const h = sc.me.hero;
  h.status.frozen = true;
  h.status.vulnT = 5;
  h.status.polyT = 3;
  h.tempShieldHp = 100;
  h.tempShieldT = 5;
  h.die();
  h.respawn();
  assert.equal(h.status.frozen, false);
  assert.equal(h.status.vulnT, 0);
  assert.equal(h.status.polyT, 0);
  assert.equal(h.tempShieldHp, 0);
});

test('Relics.pick: warEng does not apply Keep level HP scaling to Gold Mines', () => {
  const sc = makeScene();
  sc.keep.level = 5;
  sc.me.economy.gold = 99999;
  const p = sc.build.place('mine', 60, 40, sc.me, 1, false);
  assert.ok(p, 'mine should be placed');
  const mineHpBefore = p.maxHp;
  sc.me.relics.choices = ['warEng'];
  sc.me.relics.pick('warEng');
  assert.equal(p.maxHp, mineHpBefore, 'Gold Mine HP must not rescale on warEng relic pick');
});

test('ItemPicks.synergyHint: returns null if item already >= Lv 2', () => {
  const sc = makeScene('warrior');
  const p = sc.me.picks;
  const syn = Object.values(CONFIG.synergies)[0];
  const key = syn.req[0];
  sc.me.hero.itemLevels[key] = 2;
  assert.equal(p.synergyHint(key), null);
});

test('MapEvents: carrier timer ticks down and fails event at 0', () => {
  const sc = makeScene();
  sc.waves.regMods = { hp: 1, dmg: 1, speed: 1, gold: 1 };
  sc.mapEvents.pickType = () => 'carrier';
  sc.mapEvents.spawn();
  const a = sc.mapEvents.active;
  assert.ok(a && a.type === 'carrier');
  const before = a.left;
  sc.mapEvents.update(1.0);
  assert.equal(a.left, before - 1.0);
});

test('BuildSystem.specialize: refuses dead buildings', () => {
  const sc = makeScene();
  sc.me.economy.gold = 99999;
  const b = sc.build.place('arrow', 60, 40, sc.me, 3, false);
  assert.ok(b && b.needsSpec);
  b.alive = false;
  assert.equal(sc.build.specialize(b, 'a'), false);
});

test('Commands.continueEndless: only host (id 0) can decide on server or online', () => {
  const sc = makeScene();
  sc.server = true;
  sc.online = null;
  sc.victoryPending = true;
  let called = false;
  sc.continueEndless = () => { called = true; };
  Commands.run(sc, sc.players[1], { c: 'continueEndless', go: true });
  assert.equal(called, false, 'non-host must not trigger continueEndless on server');
  Commands.run(sc, sc.players[0], { c: 'continueEndless', go: true });
  assert.equal(called, true, 'host should trigger continueEndless on server');
  sc.server = false;
  sc.online = {};
  called = false;
  Commands.run(sc, sc.players[1], { c: 'continueEndless', go: true });
  assert.equal(called, false, 'non-host must not trigger continueEndless online');
  Commands.run(sc, sc.players[0], { c: 'continueEndless', go: true });
  assert.equal(called, true, 'host should trigger continueEndless online');
});

test('Hero.recalcStats: preserves partial shield and adds only max-shield delta', () => {
  const sc = makeScene('warrior');
  const h = sc.me.hero;
  h.itemLevels.aegis = 1;
  h.recalcStats();
  const oldMax = Math.round(h.maxHp * h.stats.shield);
  assert.ok(oldMax > 0, 'aegis should grant shield');
  const half = Math.floor(oldMax / 2);
  h.shieldHp = half;
  h.level += 5;
  h.recalcStats();
  const newMax = Math.round(h.maxHp * h.stats.shield);
  assert.ok(newMax > oldMax, 'leveling should increase max shield');
  assert.equal(h.shieldHp, half + (newMax - oldMax), 'shield should increase only by delta, not refill to full');
  h.itemLevels.aegis = 0;
  h.recalcStats();
  assert.equal(h.shieldHp, 0, 'removing shield stat should clear shieldHp');
});

test('Hero.update: skill and jetpack cooldowns keep ticking while dead', () => {
  const sc = makeScene('warrior');
  const h = sc.me.hero;
  h.cooldowns.Q = 5;
  h.cooldowns.R = 10;
  h.jetCd = 4;
  h.die();
  h.respawnT = 20;
  h.update(2);
  assert.equal(h.alive, false, 'hero should still be dead');
  assert.equal(h.cooldowns.Q, 3, 'Q cooldown should tick while dead');
  assert.equal(h.cooldowns.R, 8, 'R cooldown should tick while dead');
  assert.equal(h.jetCd, 2, 'jetpack cooldown should tick while dead');
});

test('Hero.commandJetpack: flies forward in hero.facing direction without steering', () => {
  const sc = makeScene('warrior');
  const h = sc.me.hero;
  const startX = h.x, startY = h.y;
  h.facing = 0; // facing east
  assert.equal(h.commandJetpack(), true, 'jetpack should activate');
  assert.equal(h.jetA, 0, 'jetpack heading should match hero.facing');
  h.updateJetpack(0.2);
  assert.ok(h.x > startX + 20, 'jetpack should move forward along +x');
  assert.ok(Math.abs(h.y - startY) < 0.01, 'jetpack should not drift in y');
  assert.equal(h.setJetTarget, undefined, 'setJetTarget should be removed');
});

test('ItemPicks: preserves previous hotkey slot for recurring items on offer and reroll', () => {
  const sc = makeScene('warrior');
  const p = sc.me.picks;
  p.lastChoices = ['hourglass', 'sigil', 'fang', 'aegis'];
  const ordered = p.orderLikeLast(['aegis', 'sword', 'hourglass', 'edge']);
  assert.deepEqual(ordered, ['hourglass', 'sword', 'edge', 'aegis'], 'recurring items should keep their previous slot');
  const short = p.orderLikeLast(['sword', 'aegis']);
  assert.deepEqual(short, ['sword', 'aegis'], 'out-of-range previous slot should fall back cleanly without holes');
  assert.equal(short.length, 2);
});

test('BuildSystem.drawGhost: draws additive levelMul.range bonus instead of multiplying', () => {
  const sc = makeScene('warrior');
  sc.me.economy.gold = 99999;
  const b = sc.build;
  b.placing = 'arrow';
  let lastRadius = null;
  const g = {
    clear() {},
    setVisible() {},
    fillStyle() {},
    fillRect() {},
    lineStyle() {},
    strokeRect() {},
    lineBetween() {},
    strokeCircle(_x, _y, r) { lastRadius = r; },
  };
  const prevMax = Settings.data.maxBuild;
  Settings.data.maxBuild = true;
  try {
    b.drawGhost(g, CONFIG.px(60), CONFIG.px(40));
  } finally {
    Settings.data.maxBuild = prevMax;
  }
  const expected = CONFIG.buildings.arrow.range + CONFIG.buildings.levelMul.range[2];
  assert.equal(lastRadius, expected, `expected range preview ${expected}, got ${lastRadius}`);
});

test('SimBot.SKILL_AI.trap: uses def.trigger instead of undefined triggerRadius', () => {
  const sc = makeScene('archer');
  const bot = sc.players[0].bot || new SimBot(sc, sc.players[0], 'balanced', 1);
  const h = sc.players[0].hero;
  const def = CONFIG.skills.archer.trap;
  h.x = CONFIG.px(CONFIG.map.rally[1].x); h.y = CONFIG.px(CONFIG.map.rally[1].y);   // open road: a hero spawn may stand beside rock
  const e = sc.spawnEnemy('grunt', h.x + 120, h.y, { hp: 100, dmg: 1, speed: 1, gold: 1 });
  e.vx = 0; e.vy = 0;
  // Armed traps at max count: dist = def.trigger * 2 - 1 (67) blocks; dist = def.trigger * 2 + 5 (73) allows (fallback 40*2=80 would wrongly block).
  h.kit.traps = new Array(def.max).fill(null).map(() => ({ x: e.x + (def.trigger * 2 - 1), y: e.y, armT: 0 }));
  assert.equal(SimBot.SKILL_AI.trap.call(bot, def, [e]), null, 'trap within 2x trigger should suppress re-trap');
  h.kit.traps = new Array(def.max).fill(null).map(() => ({ x: e.x + (def.trigger * 2 + 5), y: e.y, armT: 0 }));
  assert.ok(SimBot.SKILL_AI.trap.call(bot, def, [e]) != null, 'trap outside 2x trigger should allow re-trap');
});

test('Hero.itemStatSum: sums item-only stats across itemLevels', () => {
  const sc = makeScene('warrior');
  const h = sc.me.hero;
  h.itemLevels = { sword: 2, edge: 3 };
  assert.equal(h.itemStatSum('itemDamage'), CONFIG.items.sword.stats.itemDamage * 2);
  assert.equal(h.itemStatSum('critDamage'), CONFIG.items.edge.stats.critDamage * 3);
  assert.equal(h.itemStatSum('nonexistent'), 0);
});

test('Hero: HP regenerates twice as fast beside the Base, only with no enemy near', () => {
  const sc = makeScene('warrior'), h = sc.me.hero, k = sc.keep, H = CONFIG.keep.heal;
  sc.enemies.length = 0;
  const gain = (x, foe) => {
    sc.enemies.length = 0;
    if (foe) sc.spawnEnemy('grunt', x + foe, k.y, sc.waves.regMods);
    Combat.rebuildEnemies(); Combat.rebuildPlayers();
    h.x = x; h.y = k.y; h.hp = 100; h.order = null; h.autoTarget = null;
    h.update(0.05);
    return [(h.hp - 100) / 0.05 / h.stats.hpRegen, h.baseHealing, !!(NetFlags.ofHero(h) & NetFlags.BASE_HEAL)];
  };
  const at = k.rx + k.rw + H.radius - 20, near = (r, mul, on) => { assert.ok(Math.abs(r[0] - mul) < 1e-6, `×${r[0]}`); assert.equal(r[1], on); assert.equal(r[2], on); };
  near(gain(at, 0), 2, true);
  near(gain(at, H.foeRange - 50), 1, false);
  near(gain(at, H.foeRange + 100), 2, true);
  near(gain(k.rx + k.rw + H.radius + 20, 0), 1, false);
  gain(at, 0);
  h.hp = h.maxHp; h.update(0.05);
  assert.equal(h.baseHealing, false, 'nothing to show at full HP');
});

// ------------------------------------------------------------------ Spectator (bots-only match)
// The lobby and the loading screen are skipped by the sim's loader: load them to follow a match from its button.
for (const f of ['LobbyScene', 'LoadingScene']) vm.runInThisContext(fs.readFileSync(path.join(REPO, 'src/scenes', f + '.js'), 'utf8') + `;globalThis.${f} = ${f};`, { filename: f + '.js' });
globalThis.location ??= { search: '' };

// The data GameScene gets after a lobby button (`startBots` or `startLocal`).
function lobbyMatch(button) {
  const lobby = new LobbyScene();
  let sent = null;
  lobby.init({ hero: 'mage' });
  lobby.net = { close() { } };
  lobby.scene.start = (key, data) => { sent = data; };
  lobby[button]();
  const loading = new LoadingScene();
  loading.init(sent);
  return loading.startData;
}

function spectated() {
  const sc = new GameScene();
  sc.init({ ...lobbyMatch('startBots'), server: true });
  sc.create();
  return sc;
}

// Runs `frames` screen frames of `ms` each; returns the length of every simulation step they took.
function play(sc, frames, ms) {
  sc.drawOverlays = () => { };   // browser only
  const steps = [], step = sc.step;
  sc.step = function (dt) { steps.push(dt); step.call(this, dt); };
  try { for (let i = 0; i < frames; i++) sc.update(0, ms); } finally { delete sc.step; }
  return steps;
}

test('spectator: the lobby button starts a match where every seat is a bot; INICIAR keeps yours human', () => {
  const sc = spectated();
  assert.equal(sc.spectate, true);
  assert.equal(sc.players.length, CONFIG.coop.minPlayers);
  assert.ok(sc.players.every(p => p.bot instanceof SimBot), 'every player should be driven by a SimBot');
  assert.equal(sc.players[0].heroKey, 'mage', 'seat 1 plays the hero picked in the lobby');
  const normal = new GameScene();
  normal.init({ ...lobbyMatch('startLocal'), server: true });
  normal.create();
  assert.equal(normal.spectate, false);
  assert.equal(normal.players[0].bot, null);
});

test('spectator: the player\'s commands are refused, but not the choice after the final wave', () => {
  const sc = spectated(), h = sc.me.hero;
  sc.me.economy.gold = 1e6;
  sc.act({ c: 'move', x: h.x + 200, y: h.y });
  sc.act({ c: 'keepUpgrade' });
  sc.act({ c: 'place', type: 'mine', x: CONFIG.px(60), y: CONFIG.px(40) });
  assert.equal(h.order, null);
  assert.equal(sc.me.economy.gold, 1e6);
  assert.equal(sc.buildings.length, 0);
  sc.victoryPending = true;
  sc.act({ c: 'continueEndless', go: true });
  assert.equal(sc.victoryPending, false);
  assert.equal(sc.waves.endless, true);
  // the same order in a normal match goes through
  const mine = makeScene('mage'), g = mine.me.hero;
  mine.act({ c: 'move', x: g.x + 200, y: g.y });
  assert.equal(g.order.type, 'move');
});

test('spectator: each speed plays that many game seconds, in steps no longer than 0.05 s', () => {
  const budget = CONFIG.spectator.frameBudget;
  CONFIG.spectator.frameBudget = Infinity;   // this machine's load must not decide the result
  try {
    for (const [presses, speed] of [[-1, 0.5], [0, 1], [1, 2], [2, 4], [3, 8]]) {
      const sc = spectated();
      for (let i = 0; i < Math.abs(presses); i++) sc.changeSpeed(Math.sign(presses));
      sc.hitstop = 5;   // must not hold a spectated match
      const steps = play(sc, 60, 1000 / 60);
      assert.ok(Math.abs(sc.stats.time - speed) < 1e-6, `${speed}x: 1 s on screen played ${sc.stats.time} s`);
      assert.ok(Math.max(...steps) <= 0.05, `${speed}x: step of ${Math.max(...steps)} s`);
    }
  } finally { CONFIG.spectator.frameBudget = budget; }
});

test('spectator: a machine too slow for the speed drops game time instead of piling it up', () => {
  const budget = CONFIG.spectator.frameBudget, sc = spectated();
  for (let i = 0; i < 3; i++) sc.changeSpeed(1);
  CONFIG.spectator.frameBudget = 0;   // every step is over budget
  try {
    assert.equal(play(sc, 10, 50).length, 10, 'one step per frame');
    assert.ok(sc.stats.time > 0 && sc.stats.time < 0.5);
  } finally { CONFIG.spectator.frameBudget = budget; }
});

test('spectator: results leave the best score and the run history alone; a normal match writes them', () => {
  const best = CONFIG.score.bestKey, history = CONFIG.score.historyKey;
  const finish = (sc) => {
    localStorage.setItem(best, '10'); localStorage.setItem(history, '[]');
    sc.stats.kills = 1000;
    const data = sc.endData(sc.me, false);
    sc.showResults(data);
    MatchStats.record(data.stats, data.unranked);
    return { data, best: localStorage.getItem(best), runs: JSON.parse(localStorage.getItem(history)).length };
  };
  const seen = finish(spectated());
  assert.deepEqual([seen.data.spectate, seen.data.newBest, seen.best, seen.runs], [true, false, '10', 0]);
  assert.ok(seen.data.party.every(e => e.bot), 'watching again keeps every seat a bot');
  const played = finish(makeScene());
  assert.deepEqual([played.data.spectate, played.data.newBest, played.runs], [false, true, 1]);
  assert.ok(+played.best > 10);
});

test('spectator: watching another bot moves the camera and the HUD events to it', () => {
  const sc = spectated(), p = sc.players[2];
  let shown = null;
  sc.events.on('watching', (q) => { shown = q; });
  p.hero.x = CONFIG.WORLD_W / 2; p.hero.y = CONFIG.WORLD_H / 2;
  Combat.rebuildPlayers();
  sc.camLocked = false;
  sc.camTarget = { x: 0, y: 0 };
  sc.selectAt(p.hero.x, bodyY(p.hero));
  assert.equal(sc.me, p);
  assert.equal(shown, p);
  assert.equal(sc.camLocked, true);
  assert.ok(Math.abs(sc.camTarget.x + sc.viewW / 2 - p.hero.x) < 1 && Math.abs(sc.camTarget.y + sc.viewH / 2 - p.hero.y) < 1, 'camera centred on the bot');
});

test('spectator: a hidden tab is not reported as a slow machine', () => {
  const sc = spectated();
  sc.changeSpeed(1);
  sc.pace.at -= 6000;
  sc.advance(1 / 60);
  assert.equal(sc.shortSpeed, null);
  sc.pace.at -= CONFIG.spectator.paceEvery * 1100;
  sc.advance(1 / 60);
  assert.ok(sc.shortSpeed < sc.speed, 'a slow second still shows');
});

test('Golden Carrier: a taunt does not make it attack', () => {
  const sc = makeScene('warrior');
  const h = sc.me.hero, e = sc.spawnEnemy('carrier', h.x + 20, h.y, sc.waves.regMods);
  Combat.rebuildEnemies();
  e.status.tauntT = 3; e.status.tauntBy = h;
  let attacks = 0;
  e.playAttack = () => { attacks++; };
  for (let i = 0; i < 90; i++) e.update(1 / 30);
  assert.equal(attacks, 0);
});

test('jetpack: a flight lasts 0.8 s', () => {
  const sc = makeScene('warrior');
  const h = sc.me.hero;
  h.facing = 0;
  h.commandJetpack();
  let t = 0;
  while (h.flying && t < 5) { h.updateJetpack(1 / 60); t += 1 / 60; }
  assert.ok(Math.abs(t - 0.8) < 0.04, `flight took ${t.toFixed(2)} s`);
});

for (const [hero, id, timer] of [['warrior', 'whirlwind', 'spinT'], ['warrior', 'taunt', 'tauntT'], ['mage', 'missiles', 'missileT']]) {
  test(`jetpack: ${id} pauses in flight and resumes on landing`, () => {
    const sc = makeScene(hero);
    const h = sc.me.hero, e = sc.spawnEnemy('grunt', h.x + 40, h.y, sc.waves.regMods), key = SKILL_KEYS.find(k => h.skillIds[k] === id);
    h.skillTiers[key] = 2;   // Taunt pulses from an ascension tier on
    e.hp = e.maxHp = 1e6;
    const step = () => { e.x = h.x + 40; e.y = h.y; Combat.rebuildEnemies(); Combat.rebuildPlayers(); h.atkCd = 9; h.update(1 / 60); for (const p of sc.projectiles) p.update(1 / 60); };
    assert.ok(h.tryCast(key, h.x, h.y));
    h.commandJetpack();
    const left = h.kit[timer], hp = e.hp;
    while (h.flying) step();
    assert.equal(h.kit[timer], left, 'its time does not run in the air');
    assert.equal(e.hp, hp, 'no damage from the air');
    for (let i = 0; i < 150; i++) step();
    assert.ok(e.hp < hp, 'it strikes again on the ground');
  });
}

test('jetpack: a taunted enemy lets go of the hero in flight and returns to it on landing', () => {
  const sc = makeScene('warrior');
  const h = sc.me.hero, e = sc.spawnEnemy('grunt', h.x + 40, h.y, sc.waves.regMods);
  Combat.rebuildEnemies();
  e.applyTaunt(h, 5);
  assert.equal(e.pickTarget(), h);
  h.commandJetpack();
  assert.notEqual(e.pickTarget(), h);
  while (h.flying) h.update(1 / 60);
  assert.equal(e.pickTarget(), h);
});

test('jetpack: the marching banner heals its hero in flight but strikes only on the ground', () => {
  const sc = makeScene('warrior');
  const h = sc.me.hero, e = sc.spawnEnemy('grunt', h.x + 40, h.y, sc.waves.regMods), key = SKILL_KEYS.find(k => h.skillIds[k] === 'banner');
  h.skillTiers[key] = 2;
  e.hp = e.maxHp = 1e6;
  const step = () => { e.x = h.x + 40; e.y = h.y; Combat.rebuildEnemies(); Combat.rebuildPlayers(); h.atkCd = 9; h.update(1 / 60); };
  assert.ok(h.tryCast(key, h.x, h.y));
  while (e.hp === e.maxHp) step();   // the first stomp; the next would fall inside the flight
  for (let t = 0; t < h.skillDef(key).stompEvery - 0.4; t += 1 / 60) step();
  h.commandJetpack();
  h.stats.hpRegen = 0; h.hp = h.maxHp / 2;
  const hp = e.hp;
  while (h.flying) step();
  assert.equal(e.hp, hp, 'no stomp from the air');
  assert.ok(h.hp > h.maxHp / 2, 'its heal reaches the flying hero');
  for (let i = 0; i < 90; i++) step();
  assert.ok(e.hp < hp, 'it stomps again on the ground');
});

test('jetpack: the spin is drawn to its end even with two flights in it', () => {
  const time = 9.6, J = CONFIG.jetpack, h = { alive: true, flying: false, x: 0, y: 0 };
  let tw, drawn = false;
  const g = { setDepth: () => g, setAlpha: () => g, clear() {}, setPosition() {}, destroy() {} };
  const fx = Object.assign(Object.create(Feel), { enabled: true, seen: () => 1, crescent: () => { drawn = true; }, scene: { add: { graphics: () => g }, tweens: { add: (o) => (tw = o) } } });
  fx.whirl(h, 100, time, 0xffffff);
  let shown = 0;
  for (let t = 0.01; t <= tw.duration / 1000; t += 0.01) {
    h.flying = t % J.cd < J.duration;   // two flights: at 0 s and when the cooldown is over
    tw.targets.t = t; drawn = false;
    tw.onUpdate();
    if (h.flying) assert.ok(!drawn, 'hidden in the air');
    if (drawn) shown += 0.01;
  }
  assert.ok(Math.abs(shown - time) < 0.05, `drawn for ${shown.toFixed(2)} s of ${time}`);
});

for (const hero of ['warrior', 'mage', 'archer']) {
  test(`jetpack: the ${hero} is immune and does not attack in flight, and both end on landing`, () => {
    const sc = makeScene(hero);
    const h = sc.me.hero, e = sc.spawnEnemy('grunt', h.x + 40, h.y, sc.waves.regMods);
    e.hp = e.maxHp = 1e6;
    const near = () => { e.x = h.x + 40; e.y = h.y; Combat.rebuildEnemies(); Combat.rebuildPlayers(); };
    h.commandJetpack();
    h.commandAttack(e);
    const hp = h.hp = h.maxHp / 2;
    h.stats.hpRegen = 0;
    while (h.flying) {
      near();
      assert.equal(Combat.dealDamage(h, 50, { source: e, knock: { x: 1, y: 0, force: 500 } }), 0);
      assert.ok(!Combat.playerUnitsInRadius(h.x, h.y, 50).includes(h), 'enemy areas skip it');
      assert.ok(Combat.playerUnitsInRadius(h.x, h.y, 50, true).includes(h), 'allied areas still reach it');
      assert.notEqual(e.pickTarget(), h, 'enemies do not target it');
      h.update(1 / 60);
    }
    assert.equal(h.hp, hp);
    assert.equal(h.kvx, 0);
    assert.equal(h.attackCount, 0, 'no basic attack in the air');
    near();
    assert.ok(Combat.dealDamage(h, 50, { source: e }) > 0, 'vulnerable again on the ground');
    for (let i = 0; i < 120 && !h.attackCount; i++) { near(); h.update(1 / 60); }
    assert.ok(h.attackCount > 0, 'the attack ordered in the air starts after landing');
  });
}

test('waves: regular enemies get the pressure of their wave, bosses do not', () => {
  const sc = makeScene('warrior');
  const saved = CONFIG.waves.pressure, plans = {};
  for (const [name, mul] of [['flat', 1], ['hard', 3]]) {
    CONFIG.waves.pressure = [{ wave: 1, hp: 1, dmg: 1 }, { wave: 11, hp: mul, dmg: mul }];
    plans[name] = [1, 5, 6, 20].map(n => sc.waves.planWave(n));
  }
  CONFIG.waves.pressure = saved;
  const ratio = (i, set, stat) => +(plans.hard[i][set][stat] / plans.flat[i][set][stat]).toFixed(6);
  const waveMod = (i) => (CONFIG.waves.modifiers.types[plans.hard[i].modifier]?.hp ?? 1) / (CONFIG.waves.modifiers.types[plans.flat[i].modifier]?.hp ?? 1);
  assert.equal(ratio(0, 'regMods', 'hp'), 1, 'first point');
  assert.equal(ratio(2, 'regMods', 'dmg'), 2, 'halfway between two points');
  assert.equal(ratio(3, 'regMods', 'dmg'), 3, 'the last point holds');
  assert.ok(Math.abs(ratio(2, 'regMods', 'hp') / waveMod(2) - 2) < 1e-4, 'HP follows the same line');
  assert.equal(ratio(1, 'mods', 'hp'), 1, 'boss mods are untouched');
});

test('SimBot.heroLane: a hero at an outer battery is in its lane, one at a hero spawn in none', () => {
  const sc = makeScene(), at = (x, y) => SimBot.heroLane({ pathing: sc.pathing, keep: sc.keep, laneGuess: new Map() }, { hero: { alive: true, x: CONFIG.px(x), y: CONFIG.px(y) } });
  CONFIG.map.towers.forEach((l, lane) => assert.equal(at(l.at(-1).x, l.at(-1).y), lane, `outer battery of lane ${lane}`));
  for (const s of CONFIG.map.heroes) assert.equal(at(s.x, s.y), null, `hero spawn at (${s.x},${s.y})`);
});

// A co-op scene with nothing on the map but the given enemies ([type, lane, x, y] in tiles) and every queue empty.
function leftoverScene(...foes) {
  const sc = makeScene('warrior');
  sc.enemies.length = 0; sc.allies.length = 0;
  for (const q of sc.waves.queues) q.items = [];
  const out = foes.map(([type, lane, x, y]) => {
    const e = sc.spawnEnemy(type, CONFIG.px(x), CONFIG.px(y), sc.waves.regMods);
    e.lane = lane;
    return e;
  });
  Combat.rebuildEnemies(); Combat.rebuildPlayers();
  return { sc, foes: out };
}

test("SimBot.coopFocus: bots go after a leftover enemy in a human's lane once the wave has spawned", () => {
  const outer = CONFIG.map.towers[2].at(-1), { sc, foes: [e] } = leftoverScene(['archer', 2, outer.x, outer.y]);
  const bot = sc.players[1].bot, human = new Set([2]);
  assert.ok(sc.pathing.flowDistAt(e.x, e.y) > CONFIG.sim.bot.helpHumanFd, 'the leftover is far from the Keep');
  assert.equal(bot.coopFocus(0, human), e);
  sc.waves.queues[1].items.push({ type: 'grunt', at: 5 });
  assert.equal(bot.coopFocus(0, human), null, "while the wave is spawning the human's lane is the human's");
});

test('SimBot: an enemy on a blocked tile (flow distance Infinity) is still a focus', () => {
  const outer = CONFIG.map.towers[0].at(-1), { sc, foes: [e] } = leftoverScene(['grunt', 0, outer.x, outer.y]);
  const bot = sc.players[1].bot;
  sc.pathing.flowDistAt = () => Infinity;
  assert.equal(bot.coopFocus(0, new Set()), e, 'own lane');
  assert.equal(bot.coopFocus(1, new Set()), e, 'another lane');
  assert.equal(bot.soloFocus(), e, 'solo');
});

test('SimBot: the melee bot a front-armored boss is facing attacks it instead of circling', () => {
  const sc = makeScene('mage'), pl = sc.players[1], h = pl.hero, bot = pl.bot, at = CONFIG.map.towers[1].at(-1);
  assert.equal(pl.heroKey, 'warrior');
  sc.enemies.length = 0; sc.allies.length = 0;
  for (const q of sc.waves.queues) q.items = [];
  const boss = sc.spawnEnemy('ravager', CONFIG.px(at.x + 8), CONFIG.px(at.y), sc.waves.curMods);
  boss.lane = 1; boss.target = h;
  h.x = boss.x - boss.radius - h.radius - 10; h.y = boss.y;
  boss.facing = Math.PI;
  Combat.rebuildEnemies(); Combat.rebuildPlayers();
  assert.ok(boss.weakSide(), 'the ravager has front armor');
  bot.think();
  assert.equal(h.order && h.order.type, 'attack');
  boss.target = sc.players[2].hero;   // busy with someone else: go round to its back
  h.order = null;
  bot.think();
  assert.equal(h.order && h.order.type, 'move');
});

test('SimBot.detour: a travelling bot walks round a boss ground hazard, and through it when there is no way round', () => {
  const outer = CONFIG.map.towers[1].at(-1), { sc, foes: [e] } = leftoverScene(['shaman', 1, outer.x, outer.y]);
  const bot = sc.players[1].bot, h = bot.hero;
  sc.pathing.circleBlocked = () => false; sc.pathing.los = () => true;   // open ground: only the hazard matters
  h.x = e.x - 700; h.y = e.y;
  const z = { bossHazard: true, x: e.x - 500, y: e.y + 5, r: 120 };
  sc.zoneEffects = [z];
  const goal = { x: e.x, y: e.y };
  let steps = 0;
  for (; steps < 200 && h.x < z.x + z.r; steps++) {
    const to = bot.detour(goal) || goal, d = Math.hypot(to.x - h.x, to.y - h.y), s = Math.min(1, 40 / d);
    h.x += (to.x - h.x) * s; h.y += (to.y - h.y) * s;
    assert.ok(!bot.inGroundHazard(h.x, h.y), `step ${steps} is in the hazard`);
  }
  assert.ok(steps < 40, `past the hazard in ${steps} steps`);
  h.x = e.x - 700; h.y = e.y;
  sc.pathing.los = () => false;
  assert.equal(bot.detour(goal), null);
  assert.equal(bot.crossing, true);
});

test('SimBot: having crossed a ground hazard does not stop the bot from dodging the next one', () => {
  const outer = CONFIG.map.towers[1].at(-1), { sc, foes: [e] } = leftoverScene(['shaman', 1, outer.x, outer.y]);
  const bot = sc.players[1].bot, h = bot.hero;
  sc.pathing.circleBlocked = () => false; sc.pathing.los = () => true;
  h.x = e.x - h.stats.acquireRange; h.y = e.y; h.jetCd = 99;   // in reach of its target, no jetpack
  sc.zoneEffects = [{ bossHazard: true, x: h.x, y: h.y, r: 120 }];
  Combat.rebuildPlayers();
  bot.crossing = true;   // left over from the last walk
  for (let i = 0; i < 6; i++) {
    bot.think();
    assert.ok(h.order && h.order === bot.dodgeTo, `think ${i} keeps walking out`);
  }
});

test('SimBot.contestSupply: a retreating bot does not keep the others from the capsule', () => {
  const sc = makeScene(), [me, a, b] = sc.players, at = { x: a.hero.x, y: a.hero.y, r: 60 };
  me.hero.alive = false;
  b.hero.x = a.hero.x + 300;
  assert.equal(b.bot.contestSupply(at), false, 'the nearer bot takes it');
  a.bot.retreating = true;
  assert.equal(b.bot.contestSupply(at), true);
});

test('WaveManager: creeps spawn at the rally point, and fall back to the inner battery site once the lane has no tower', () => {
  const sc = makeScene(), w = sc.waves, px = (p) => ({ x: CONFIG.px(p.x), y: CONFIG.px(p.y) });
  const near = (p) => { const l0 = w.laneCreeps(0); assert.ok(l0.length > 0); for (const a of l0) assert.ok(Math.hypot(a.x - p.x, a.y - p.y) < 90, `creep at (${a.x},${a.y}) is by (${p.x},${p.y})`); };
  sc.allies = [];
  w.spawnCreeps(1);
  near(px(CONFIG.map.rally[0]));
  for (const t of sc.towers) if (t.lane === 0) t.alive = false;
  assert.deepEqual({ ...w.holdPoint(0) }, px(CONFIG.map.towers[0][0]));
  sc.allies = [];
  w.spawnCreeps(2);
  near(px(CONFIG.map.towers[0][0]));
});

test('Pathing.moveUnit: a tiny push into a corner costs no more than a normal step', () => {
  // Separation pushes a wedged wide body (an elite brute, a boss) by ever smaller amounts; the sidestep scan once took one test per push length.
  const p = makeScene().pathing, r = CONFIG.bosses.warlord.radius;
  const tests = (push) => {
    let n = 0;
    p.circleBlocked = () => n++ > 0;   // the unit stands free, every way out is blocked
    p.moveUnit({ x: 100, y: 100, radius: r }, push, 0);
    return n;
  };
  const normal = tests(1);
  assert.ok(tests(1e-4) <= normal, 'the scan is bounded by the radius, not by the push');
});

test('CONFIG.useMap: the front and the missing markers follow the side the enemies come from', () => {
  const grid = Array(40).fill('.'.repeat(40)), keep = { x: 18, y: 18, w: 5, h: 5 };
  try {
    for (const [sx, sy, fx, fy] of [[38, 20, 1, 0], [2, 20, -1, 0], [20, 38, 0, 1], [20, 2, 0, -1]]) {
      const m = { id: 'front-test', name: 't', grid, keep, spawns: [{ x: sx, y: sy }, { x: sx, y: sy }, { x: sx, y: sy }], towers: [[], [], []] };
      MAPS.push(m);
      try { CONFIG.useMap(m.id); } finally { MAPS.pop(); }
      assert.deepEqual([CONFIG.front.x, CONFIG.front.y], [fx, fy]);
      for (const p of [...m.rally, ...m.heroes]) assert.ok((p.x - 20.5) * fx + (p.y - 20.5) * fy > 2.5, `(${p.x},${p.y}) is in front of the Keep`);
      assert.equal(new Set(m.heroes.map(p => p.x + ',' + p.y)).size, CONFIG.coop.maxPlayers);
    }
  } finally { CONFIG.useMap(MAPS[0].id); }
});

// ------------------------------------------------------------------ HUD clock
test('MatchStats.clock: mm:ss, with hours from an hour on', () => {
  for (const [s, out] of [[0, '00:00'], [59.99, '00:59'], [60, '01:00'], [1507.4, '25:07'], [3599.9, '59:59'], [3600, '1:00:00'], [36125, '10:02:05']]) assert.equal(MatchStats.clock(s), out);
});

test('match clock: stats.time counts simulated seconds from 0 and restarts with the scene', () => {
  const sc = makeScene();
  assert.equal(sc.stats.time, 0);
  for (let i = 0; i < 40; i++) sc.step(0.05);
  assert.equal(MatchStats.clock(sc.stats.time + 1e-6), '00:02');
  assert.equal(makeScene().stats.time, 0);
});

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
