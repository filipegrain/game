// One running online room in its own worker thread (server/server.mjs starts it). It loads the game the way the
// balance sim does (tools/sim/realm.mjs: no screen, no textures), steps GameScene in real time at CONFIG.sim.step,
// applies the players' commands between ticks and posts one snapshot per player CONFIG.net.snapHz times a second.
//
// workerData: { repo, party: [{ name, hero, skills }], match: { map, difficulty, mode } (CONFIG.useMatch), setup?: { wave, level, gold, bots } }   (setup: tests only)
// in:  { t: 'cmd', pid, cmd } | { t: 'online', pid, on } | { t: 'resync', pid } (it missed a snapshot: send a full one)
// out: { t: 'snaps', msgs: [JSON text per pid], full: [bool per pid] } | { t: 'end', won, results: [GameScene.endData per pid] }
//      | { t: 'error', msg }
//
// Effects: Feel and Sfx calls, minimap pings, corpses and the scene events in NetEvents (src/systems/NetProtocol.js)
// are recorded as compact arrays
// and sent with the next snapshot (`ev` for everyone, `me.ev` for one player), so a client can replay them:
//   ['b', x, y, color, count]                      Feel.burst
//   ['n', x, y, amount, opts]                      Feel.damageNumber (opts: { by, on, crit, color }; only in its player's own events)
//   ['f', x, y, text, color, size, ms]             Feel.floatText
//   ['k', intensity, ms] / ['h', s]                Feel.shake / Feel.hitstop (the server itself never stops)
//   ['r', x, y, radius, color, opts]               Feel.ring
//   ['l', a, b, color, ms]                         Feel.bolt (a, b: unit ids, or [x, y, height])
//   ['z', shooterId, targetId, color, width, speed] Feel.laser
//   ['a', x, y, radius, angle, arcRad, color, ms]  Feel.arc
//   ['o', x, y, radius, color, ms]                 Feel.blast
//   ['m', x, y, radius, s]                         Feel.meteor
//   ['v', heroId, radius, s, color]                Feel.whirl
//   ['w', heroId, radius, arcRad, crit, [[x, y]]]  Feel.slash (the bodies struck)
//   ['i', x, y, shape, r, color, rot, alpha]       Feel.afterimage
//   ['x', x, y, w, h, color, ms]                   Feel.flashRect
//   ['q', owner]                                   Feel.owner of the effects after it (null at the start of each list)
//   ['g', heroId, color, alpha, x, y]              Hero.afterimage (a sprite-frame ghost)
//   ['p', x, y, color]                             GameScene.ping (minimap)
//   ['d', id]                                      a unit's or building's body falls (play its death where it was last seen)
//   ['t', id, targetId]                            a building, lane tower or the Keep fires (its body's shot)
//   ['s', name]                                    Sfx.play (once per snapshot per name)
//   ['e', name, ...args]                           a scene event (NetEvents)
// While a command runs, its notices and its PRIVATE_SOUNDS (errors, purchases) go to the acting player only; the
// rest (a skill's sounds and effects) reach everyone.
import { parentPort, workerData } from 'node:worker_threads';
import { loadGame } from '../tools/sim/realm.mjs';

loadGame(workerData.repo, ['GameScene', 'Feel', 'Sfx', 'Hero', 'Unit', 'Building', 'SimBot', 'SKILL_KEYS', 'Commands', 'NetFlags', 'NetPose', 'NetEvents']);
const PRIVATE_SOUNDS = new Set(['error', 'buy', 'build', 'gold', 'click', 'ready']);

const STEP = CONFIG.sim.step, STEP_MS = STEP * 1000, SNAP_EVERY = Math.max(1, Math.round(1 / (CONFIG.net.snapHz * STEP)));
const MAX_BEHIND_MS = CONFIG.server.maxBehind * 1000;   // further behind (a stall), the clock jumps instead of fast-forwarding

// ------------------------------------------------------------------ effects
const fx = { all: [], to: workerData.party.map(() => []), actor: null, owner: null };
const round1 = (v) => Math.round(v * 10) / 10, round2 = (v) => Math.round(v * 100) / 100;
const ceil1 = (v) => v > 0 ? Math.ceil(v * 10) / 10 : 0;
// Args to JSON: units and structures become their id, other points [x, y], big numbers (positions, amounts,
// colours) whole and small ones (angles, alphas) 2 decimals; options lose their false and empty fields.
function wire(v) {
  if (typeof v === 'number') return Math.abs(v) >= 100 ? Math.round(v) : round2(v);
  if (v == null || typeof v !== 'object') return v;
  if (Array.isArray(v)) return v.map(wire);
  if (typeof v.id === 'number') return v.id;
  if (typeof v.x === 'number' && typeof v.y === 'number') return [Math.round(v.x), Math.round(v.y), Math.round(v.height || 0)];
  const o = {};
  for (const k in v) if (v[k] != null && v[k] !== false && typeof v[k] !== 'function') o[k] = wire(v[k]);
  return o;
}
// ['q', owner] goes ahead of the effects whose owner (Feel.owner) differs from the last one sent in this snapshot.
const record = (code, args) => {
  if (Feel.owner !== fx.owner) { fx.owner = Feel.owner; fx.all.push(['q', Feel.owner]); }
  fx.all.push([code, ...args.map(wire)]);
};
// A sound plays once per snapshot however often it was triggered (a client replays a snapshot's events at once).
const heard = new Set();
function sound(name) {
  const actor = PRIVATE_SOUNDS.has(name) ? fx.actor : null, to = actor ? actor.id : 'all';
  if (heard.has(to + name)) return;
  heard.add(to + name);
  (actor ? fx.to[actor.id] : fx.all).push(['s', name]);
}

const FEEL = { burst: 'b', damageNumber: 'n', floatText: 'f', shake: 'k', slash: 'w', hitstop: 'h', ring: 'r', bolt: 'l', laser: 'z', arc: 'a', blast: 'o', meteor: 'm', whirl: 'v', afterimage: 'i', flashRect: 'x' };
for (const [name, code] of Object.entries(FEEL)) Feel[name] = (...a) => record(code, a);
Feel.shake = (k, ms) => { record(FEEL.shake, []); fx.all[fx.all.length - 1].push(Math.round(k * 1e4) / 1e4, ms); };   // shares of the view's width: wire() would round 0.004 to 0
// A damage number goes only to the player whose hero dealt or took it (opts.by).
Feel.damageNumber = (...a) => { const p = sc.players.find(p => p.hero.id === a[3].by); if (p) fx.to[p.id].push([FEEL.damageNumber, ...a.map(wire)]); };
Feel.popScale = Feel.fadeAway = () => { };
Feel.enabled = false;   // nothing is drawn here (drawBody and the sprite paths stay off, as in the sim)
Sfx.play = sound;
Hero.prototype.afterimage = function (color = this.color, alpha = 0.5, x = this.x, y = this.y) { record('g', [this.id, color, alpha, x, y]); };
// Attack swings: a counter per unit in the snapshot, so a client starts the attack tag when it changes.
Unit.prototype.playAttack = function () { this.atkN = ((this.atkN || 0) + 1) & 255; };
Unit.prototype.leaveCorpse = Building.prototype.leaveCorpse = function () { record('d', [this.id]); };
const performAttack = Hero.prototype.performAttack;
Hero.prototype.performAttack = function (...a) { this.atkN = ((this.atkN || 0) + 1) & 255; return performAttack.apply(this, a); };

// Scene events go out as NetEvents (src/systems/NetProtocol.js) says: to everyone, to one player, or not at all.
function hookEvents(sc) {
  const emit = sc.events.emit;
  sc.events.emit = function (name, ...args) {
    const e = NetEvents[name], out = e && e.send({ sc, actor: fx.actor }, ...args);
    if (out) (out.to ? fx.to[out.to.id] : fx.all).push(['e', name, ...out.a.map(wire)]);
    return emit.call(this, name, ...args);
  };
  sc.structureShot = (s, target) => record('t', [s, target]);
  sc.ping = (x, y, color) => record('p', [x, y, color]);   // GameScene.update ages pings; the server never calls it
}

// ------------------------------------------------------------------ commands
// `{ t: 'cmd', c, ... }` from a player runs through the shared Commands table (src/systems/Commands.js: field
// checks, then the Player-taking game methods the browser's own input calls). The acting player is scene.me while
// its command runs, so the game's "local player" feedback (Not enough gold, purchase sounds) reaches that player.
function apply(sc, pid, m) {
  const p = sc.players[pid];
  if (!p) return;
  sc.me = p; fx.actor = p;
  try { Commands.run(sc, p, m); } catch (err) { console.error(`[room] command ${m && m.c} failed:`, err); }
  finally { sc.me = sc.players[0]; fx.actor = null; }
}

// ------------------------------------------------------------------ snapshots
const deg = (a) => ((Math.round(a * 180 / Math.PI) % 360) + 360) % 360;
// Rows by id, each kept as its JSON text. Units and projectiles split into a static row (what it is) and a dynamic
// row (where it is, how it is), so a moving enemy resends only the second.
// Static: [id, side (0 enemy, 1 player), kind, maxHp, owner, radius, look, rate (attacks per s: an enemy's with the wave modifier, a creep's with its attack-speed buffs; a summon's 0)]. A creep's kind is its CONFIG.allies key, an
// enemy's its type (`look`: its elite affixes and lieutenant flag, `{ elite, lt }`, else 0); a summon's (owner: its hero's id) is its skill id and `look` the spec fields it is drawn from and
// the inspect panel shows (`damage` per hit and `every`, s between attacks, are live: a change re-sends the row).
const SUMMON_LOOK = ['sprite', 'heroSprite', 'scale', 'tint', 'color', 'shape', 'range', 'speed', 'armor'];
const summonLook = (u) => ({ ...Object.fromEntries(SUMMON_LOOK.filter(k => u.spec[k] != null).map(k => [k, u.spec[k]])), damage: Math.round(u.damage), every: u.spec.interval() });
const attackRate = (u) => (u.isCreep ? u.rate * u.atkSpeedMul : u.rate);
const unitStatic = (u, side, kind) => [u.id, side, kind, Math.round(u.maxHp), u.owner ? u.owner.hero.id : 0, Math.round(u.radius),
  u.owner ? summonLook(u) : u.elite ? { elite: u.elite.affixes, lt: u.elite.lt ? 1 : 0 } : 0, u.owner ? 0 : round2(attackRate(u))];
const unitDynamic = (u) => [u.id, Math.round(u.x), Math.round(u.y), deg(u.facing), Math.ceil(u.hp), NetFlags.of(u), u.atkN || 0];
const rows = (list, row) => list.map(o => [o.id, JSON.stringify(row(o))]);
// Static unit rows only change on max HP / radius / elite / attack rate changes; keep their JSON text on the unit.
const unitStaticJson = (u, side, kind) => {
  if (u.owner) return JSON.stringify(unitStatic(u, side, kind));
  const hp = Math.round(u.maxHp), radius = Math.round(u.radius), elite = u.elite, rate = attackRate(u);
  if (u._sJson !== undefined && u._sSide === side && u._sKind === kind && u._sHp === hp && u._sR === radius && u._sElite === elite && u._sRate === rate) return u._sJson;
  u._sSide = side; u._sKind = kind; u._sHp = hp; u._sR = radius; u._sElite = elite; u._sRate = rate;
  return (u._sJson = JSON.stringify(unitStatic(u, side, kind)));
};

// Per-client delta: a row goes out only when it differs from the last one this client was sent; ids it had that
// are gone are listed once. A client that may have missed a message starts again from a full set (resync).
class Baseline {
  constructor() { this.rows = new Map(); }
  diff(list) {
    const out = [], seen = new Set();
    for (const [id, json] of list) {
      seen.add(id);
      if (this.rows.get(id) !== json) { this.rows.set(id, json); out.push(json); }
    }
    const gone = [];
    for (const id of this.rows.keys()) if (!seen.has(id)) { this.rows.delete(id); gone.push(id); }
    return { out: '[' + out.join(',') + ']', gone };
  }
}
const CHANNELS = ['us', 'u', 'ps', 'p', 'b', 'tw'];

// Everything every player sees: the clock, wave, Keep, heroes, telegraphs and zones in full (small), and the row
// lists the per-client deltas are taken from.
function world(sc, perf) {
  const w = sc.waves, k = sc.keep, units = [...sc.enemies, ...sc.allies], s = {
    tick: sc.tick, time: round1(sc.stats.time),
    // wave, s to the next (-1: one is on), enemies alive, enraged, next wave's number (0: none) and boss count,
    // lanes still spawning (bit per spawn), its modifier (0: none)
    w: [w.wave, w.nextIn == null ? -1 : round1(w.nextIn), sc.enemies.length, w.enraged ? 1 : 0, w.next ? w.next.n : 0,
      w.next ? w.next.bossList.length : 0, w.queues.reduce((m, q, i) => m | (q.items.length ? 1 << i : 0), 0), w.modifier || 0],
    k: [k.id, Math.ceil(k.hp), Math.round(k.maxHp), k.level, k.maxLevel, k.invulnerable ? 1 : 0],
    h: sc.players.map(p => {
      const h = p.hero;
      return [p.id, h.id, Math.round(h.x), Math.round(h.y), deg(h.facing), Math.ceil(h.hp), Math.round(h.maxHp), NetFlags.ofHero(h),
        h.level, h.alive ? 1 : 0, round1(h.respawnT), h.atkN || 0];
    }),
    c: [], z: [], po: [], ev: fx.all,
    evObj: sc.mapEvents ? sc.mapEvents.serialize() : null,
    end: [w.endless ? 1 : 0, sc.victoryPending ? 1 : 0],
  };
  for (const e of sc.enemies) {
    const pose = NetPose.sent(e) ? e.pose() : null;
    if (pose) s.po.push([e.id, pose[0], round2(pose[1])]);   // what the body of a boss or shaman is doing (pose())
    // Telegraph rows [id, kind, x, y, ...]: 'c' circle, 's' circle with safe pockets, 'l' lane, 'g' a tide's safe gap, 'b' a
    // burning beam (the last three: angle, length, half-width), 'w' the arc a breath will sweep (angle, length, half-width,
    // progress, arc, inner radius). A tide, spinning beams and a breath have several (`shown`), the rest one.
    if (e.casts) for (const c of e.casts) for (const d of c.shown || [c.danger]) {
      if (!d) continue;
      const prog = round2(1 - Math.max(0, c.t) / c.total);
      if (d.kind === 'circle') {
        s.c.push([e.id, 'c', Math.round(d.x), Math.round(d.y), Math.round(d.r), prog]);
      } else if (d.kind === 'safeZone') {
        const flat = [];
        for (const sf of d.safes) flat.push(Math.round(sf.x), Math.round(sf.y), Math.round(sf.r));
        s.c.push([e.id, 's', Math.round(d.x), Math.round(d.y), Math.round(d.r), prog, flat]);
      } else if (d.kind === 'wedge') {
        s.c.push([e.id, 'w', Math.round(d.x), Math.round(d.y), round2(d.a), Math.round(d.len), Math.round(d.w), prog, round2(d.arc), Math.round(d.rIn)]);
      } else {
        s.c.push([e.id, d.safe ? 'g' : 'l', Math.round(d.x), Math.round(d.y), round2(d.a), Math.round(d.len), Math.round(d.w), prog]);
      }
    }
    if (e.activeBeams) {
      for (const b of e.activeBeams()) {
        s.c.push([e.id, 'b', Math.round(b.x), Math.round(b.y), round2(b.a), Math.round(b.len), Math.round(b.w * 0.5)]);
      }
    }
  }
  for (const z of sc.hazards) s.c.push([0, 'h', Math.round(z.x), Math.round(z.y), z.r]);
  const zones = [...sc.heroes.map(h => [h.id, h.kit.effects]), [0, sc.zoneEffects]];
  for (const [owner, list] of zones) for (const z of list) {   // [look, owner (-1: an enemy's), ...]
    if (!z.look) continue;
    s.z.push(z.thick ? [z.look, owner, Math.round(z.x1), Math.round(z.y1), Math.round(z.x2), Math.round(z.y2), z.thick]
      : [z.look, z.foe ? -1 : owner, Math.round(z.x), Math.round(z.y), Math.round(z.r), z.off ? 1 : 0]);
  }
  if (perf) s.pf = perf;
  const shots = sc.projectiles.filter(p => p.kind !== 'laser');   // a laser is the 'z' effect
  const lists = {
    us: [...sc.enemies.map(e => [e.id, unitStaticJson(e, 0, e.type)]), ...sc.allies.map(a => [a.id, unitStaticJson(a, 1, a.isCreep ? a.kind : a.def.id)])],
    u: rows(units, unitDynamic),
    ps: rows(shots, p => [p.id, p.kind, p.color, p.radius, p.owner]),
    p: rows(shots, p => [p.id, Math.round(p.x), Math.round(p.y), Math.round(p.height)]),
    b: rows(sc.buildings, b => [b.id, b.type, b.tx, b.ty, b.level, Math.ceil(b.hp), Math.round(b.maxHp), b.owner.id, b.spec || 0]),
    tw: rows(sc.towers, t => [t.id, t.alive ? Math.ceil(t.hp) : 0, Math.round(t.maxHp)]),
  };
  return { body: JSON.stringify(s).slice(1, -1), lists };
}

// What only this player sees: its wallet, cooldowns, skill tiers, items, open choices and re-rolls bought.
function privateState(p) {
  const h = p.hero;
  return {
    g: p.economy.gold, gr: round1(p.economy.rate), k: h.kills,
    cd: SKILL_KEYS.map(k => ceil1(h.cooldowns[k])), cm: SKILL_KEYS.map(k => round1(h.cdMax[k])), tr: SKILL_KEYS.map(k => h.skillTiers[k]),
    jc: ceil1(h.jetCd),
    sl: SKILL_KEYS.map(k => h.kit.skillLabel(k)),
    it: h.itemLevels, ic: p.picks.choices, ip: p.picks.pending, rr: p.picks.rerolls, fr: p.picks.freeRerolls || 0,
    ac: p.ascension.choices, ap: p.ascension.pending,
    rl: p.relics ? p.relics.owned : [], rlc: p.relics ? p.relics.choices : null, rlp: p.relics ? p.relics.pending : 0,
    ev: fx.to[p.id],
  };
}

// Shared room baseline for all synced clients (avoids N identical Set/Map diffs per snapshot);
// clients waiting for a `full` snapshot get the full row list once and join the shared baseline next tick.
const sharedBase = Object.fromEntries(CHANNELS.map(c => [c, new Baseline()]));
const needsFull = workerData.party.map(() => true);

// One message per player: `full` (its tables start empty), the world, its own state, and per channel the rows that
// changed for it plus the ids gone (`ug` units, `pg` projectiles, `bg` buildings).
function snapshot(sc, perf) {
  const { body, lists } = world(sc, perf), full = needsFull.slice();
  const anySynced = full.some(f => !f), anyFull = full.some(f => f);
  let sharedDiff = null, fullTail = null;
  if (anySynced) {
    sharedDiff = {};
    for (const c of CHANNELS) sharedDiff[c] = sharedBase[c].diff(lists[c]);
  } else {
    // Keep shared baseline current even when every client needs a full snapshot this tick.
    for (const c of CHANNELS) sharedBase[c].diff(lists[c]);
  }
  if (anyFull) {
    fullTail = CHANNELS.map(c => `,"${c}":[${lists[c].map(r => r[1]).join(',')}]`).join('') + ',"ug":[],"pg":[],"bg":[]';
  }
  const syncedTail = sharedDiff
    ? CHANNELS.map(c => `,"${c}":${sharedDiff[c].out}`).join('') +
      `,"ug":${JSON.stringify(sharedDiff.u.gone)},"pg":${JSON.stringify(sharedDiff.p.gone)},"bg":${JSON.stringify(sharedDiff.b.gone)}`
    : '';
  const msgs = sc.players.map(p => {
    const isFull = full[p.id];
    needsFull[p.id] = false;
    return `{"t":"snap","you":${p.id},"full":${isFull},"me":${JSON.stringify(privateState(p))},${body}` + (isFull ? fullTail : syncedTail) + '}';
  });
  fx.all = []; fx.owner = null; fx.to = fx.to.map(() => []); heard.clear();
  parentPort.postMessage({ t: 'snaps', msgs, full });
}

// ------------------------------------------------------------------ the room
const sc = new GameScene();
sc.init({ party: workerData.party, server: true, match: workerData.match });
sc.textures = { exists: () => false, remove() { } };   // no textures on a server: no hero or unit sprites
sc.create();
sc.tick = 0;
hookEvents(sc);
applySetup(sc, workerData.setup);
let won = null;
sc.events.on('gameEnded', (w) => { won = w; });

// Test hook (server --setup): jump to a late wave with levelled heroes, extra gold or bots playing them.
function applySetup(sc, s) {
  if (!s) return;
  if (s.wave > 1) {
    const w = sc.waves;
    w.wave = s.wave - 1; sc.stats.wavesCleared = w.wave;
    w.next = w.planWave(s.wave); w.nextIn = 1;
  }
  for (const p of sc.players) {
    const h = p.hero;
    if (s.level > 1) { h.level = s.level; h.recalcStats(); h.hp = h.maxHp; }
    if (s.gold) p.economy.gold += s.gold;
    if (s.bots) p.bot = new SimBot(sc, p, CONFIG.coop.botStrategy, p.id);
  }
}

const queue = [];
parentPort.on('message', (m) => {
  if (m.t === 'cmd') queue.push(m);
  else if (m.t === 'resync') needsFull[m.pid] = true;
  else if (m.t === 'online') {
    const p = sc.players[m.pid];
    if (m.on) needsFull[m.pid] = true;      // a new connection: send it everything
    else p.hero.commandStop();              // left: the hero stays where it is, idle
    const who = workerData.party[m.pid].name || 'Player ' + (m.pid + 1);
    record('e', ['notice', `${who} (${p.hero.def.name}) ${m.on ? 'is back' : 'disconnected'}`]);
  }
});

const perf = { tickMs: 0, snapMs: 0, n: 0, snaps: 0, last: null };
function tick() {
  const t0 = performance.now();
  for (const m of queue) apply(sc, m.pid, m.cmd);
  queue.length = 0;
  sc.step(STEP);
  sc.tick++;
  const t1 = performance.now();
  perf.tickMs += t1 - t0; perf.n++;
  if (won != null) {
    snapshot(sc, null);
    parentPort.postMessage({ t: 'end', won, results: sc.players.map(p => sc.endData(p, won)) });
    return;
  }
  if (sc.tick % SNAP_EVERY) return;
  if (perf.n >= 30) {   // once a second: mean ms per game tick and per snapshot (all players)
    perf.last = [round2(perf.tickMs / perf.n), round2(perf.snapMs / perf.snaps)];
    perf.tickMs = 0; perf.snapMs = 0; perf.n = 0; perf.snaps = 0;
    snapshot(sc, perf.last);
  } else snapshot(sc, null);
  perf.snapMs += performance.now() - t1; perf.snaps++;
}

// Fixed steps on a wall clock: each wake runs every tick that is due, then sleeps until the next one.
let next = performance.now();
function loop() {
  try {
    if (performance.now() - next > MAX_BEHIND_MS) next = performance.now();
    while (won == null && performance.now() >= next) { tick(); next += STEP_MS; }
  } catch (err) {
    parentPort.postMessage({ t: 'error', msg: String(err && err.stack || err) });
    return;
  }
  if (won == null) setTimeout(loop, Math.max(0, next - performance.now()));
}
loop();
