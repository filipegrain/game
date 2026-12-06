// One running online room in its own worker thread (server/server.mjs starts it). It loads the game the way the
// balance sim does (tools/sim/realm.mjs: no screen, no textures), steps GameScene in real time at CONFIG.sim.step,
// applies the players' commands between ticks and posts one snapshot per player SNAP_HZ times a second.
//
// workerData: { repo, party: [{ hero, skills }], setup?: { wave, level, gold, bots } }   (setup: tests only)
// in:  { t: 'cmd', pid, cmd } | { t: 'online', pid, on } | { t: 'resync', pid } (it missed a snapshot: send a full one)
// out: { t: 'snaps', msgs: [JSON text per pid], full: [bool per pid] } | { t: 'end', won, results: [GameScene.endData per pid] }
//      | { t: 'error', msg }
//
// Effects: Feel and Sfx calls, minimap pings, corpses and the scene events in EVENTS are recorded as compact arrays
// and sent with the next snapshot (`ev` for everyone, `me.ev` for one player), so a client can replay them:
//   ['b', x, y, color, count]                      Feel.burst
//   ['n', x, y, amount, opts]                      Feel.damageNumber (opts: { crit, small, color })
//   ['f', x, y, text, color, size, ms]             Feel.floatText
//   ['k', intensity, ms] / ['h', s]                Feel.shake / Feel.hitstop (the server itself never stops)
//   ['r', x, y, radius, color, opts]               Feel.ring
//   ['l', a, b, color, ms]                         Feel.bolt (a, b: unit ids, or [x, y])
//   ['a', x, y, radius, angle, arcRad, color, ms]  Feel.arc
//   ['i', x, y, shape, r, color, rot, alpha]       Feel.afterimage
//   ['x', x, y, w, h, color, ms]                   Feel.flashRect
//   ['g', heroId, color, alpha, x, y]              Hero.afterimage (a sprite-frame ghost)
//   ['p', x, y, color]                             GameScene.ping (minimap)
//   ['d', unitId]                                  a unit's body falls (play its death where it was last seen)
//   ['s', name]                                    Sfx.play (once per snapshot per name)
//   ['e', name, ...args]                           a scene event (EVENTS)
// While a command runs, its sounds and notices go to the acting player only (errors, purchases).
import { parentPort, workerData } from 'node:worker_threads';
import { loadGame } from '../tools/sim/realm.mjs';

loadGame(workerData.repo, ['GameScene', 'Feel', 'Sfx', 'Hero', 'Unit', 'Building', 'SimBot', 'SKILL_KEYS']);

const SNAP_HZ = 15;
const STEP = CONFIG.sim.step, STEP_MS = STEP * 1000, SNAP_EVERY = Math.max(1, Math.round(1 / (SNAP_HZ * STEP)));
const MAX_BEHIND_MS = 250;   // further behind than this (a stall), the clock jumps instead of fast-forwarding

// ------------------------------------------------------------------ effects
const fx = { all: [], to: workerData.party.map(() => []), actor: null };
const r1 = (v) => Math.round(v * 10) / 10, r2 = (v) => Math.round(v * 100) / 100;
// Args to JSON: units and structures become their id, other points [x, y], big numbers (positions, amounts,
// colours) whole and small ones (angles, alphas) 2 decimals; options lose their false and empty fields.
function ser(v) {
  if (typeof v === 'number') return Math.abs(v) >= 100 ? Math.round(v) : r2(v);
  if (v == null || typeof v !== 'object') return v;
  if (Array.isArray(v)) return v.map(ser);
  if (typeof v.id === 'number') return v.id;
  if (typeof v.x === 'number' && typeof v.y === 'number') return [Math.round(v.x), Math.round(v.y)];
  const o = {};
  for (const k in v) if (v[k] != null && v[k] !== false && typeof v[k] !== 'function') o[k] = ser(v[k]);
  return o;
}
const rec = (code, args) => { fx.all.push([code, ...args.map(ser)]); };
// A sound plays once per snapshot however often it was triggered (a client replays a snapshot's events at once).
const heard = new Set();
function sound(name) {
  const to = fx.actor ? fx.actor.id : 'all';
  if (heard.has(to + name)) return;
  heard.add(to + name);
  (fx.actor ? fx.to[fx.actor.id] : fx.all).push(['s', name]);
}

const FEEL = { burst: 'b', damageNumber: 'n', floatText: 'f', shake: 'k', hitstop: 'h', ring: 'r', bolt: 'l', arc: 'a', afterimage: 'i', flashRect: 'x' };
for (const [name, code] of Object.entries(FEEL)) Feel[name] = (...a) => rec(code, a);
Feel.popScale = Feel.fadeAway = () => { };
Feel.enabled = false;   // nothing is drawn here (drawBody and the sprite paths stay off, as in the sim)
Sfx.play = sound;
Hero.prototype.afterimage = function (color = this.color, alpha = 0.5, x = this.x, y = this.y) { rec('g', [this.id, color, alpha, x, y]); };
// Attack swings: a counter per unit in the snapshot, so a client starts the attack tag when it changes.
Unit.prototype.playAttack = function () { this.atkN = ((this.atkN || 0) + 1) & 255; };
Unit.prototype.leaveCorpse = function () { rec('d', [this.id]); };
const performAttack = Hero.prototype.performAttack;
Hero.prototype.performAttack = function (...a) { this.atkN = ((this.atkN || 0) + 1) & 255; return performAttack.apply(this, a); };

// The scene events clients hear: name → (...args) → { to?: Player (private), a: [args] }, or null to drop it.
// Local-UI events (selection, build mode, cursor, pause, settings) are not here and never leave the server.
function eventTable(sc) {
  const owner = new Map(sc.players.map(p => [p.hero, p]));
  return {
    notice: (msg) => ({ to: fx.actor, a: [msg] }),
    waveStart: (n, plan) => ({ a: [n, plan.bossList.map(b => b.type)] }),
    waveCleared: (n) => ({ a: [n] }),
    levelUp: (level, p) => ({ a: [level, p.id] }),
    heroDied: (h) => ({ a: [owner.get(h).id] }),
    heroRespawn: (h) => ({ a: [owner.get(h).id] }),
    towerLost: (t) => ({ a: [t.id] }),
    buildingLost: (b) => ({ a: [b.id] }),
    buildingsChanged: () => ({ a: [] }),
    keepHit: () => ({ a: [] }),
    keepUpgraded: (level) => ({ a: [level] }),
    skillCast: (key, h) => ({ a: [key, owner.get(h).id] }),
    skillReady: (key, h) => ({ to: owner.get(h), a: [key] }),
    skillDenied: (key, h) => ({ to: owner.get(h), a: [key] }),
    skillAscended: (key, tier, p) => ({ to: p, a: [key, tier] }),
    itemChoices: (choices, p) => ({ to: p, a: [choices] }),
    ascensionChoices: (choices, p) => ({ to: p, a: [choices] }),
    inventoryChanged: (p) => ({ to: p, a: [] }),
    goldChanged: (amount, source, p) => (source === 'tick' ? null : { to: p, a: [amount, source] }),
  };
}

function hookEvents(sc) {
  const table = eventTable(sc), emit = sc.events.emit;
  sc.events.emit = function (name, ...args) {
    const f = table[name], out = f && f(...args);
    if (out) (out.to ? fx.to[out.to.id] : fx.all).push(['e', name, ...out.a.map(ser)]);
    return emit.call(this, name, ...args);
  };
  sc.ping = (x, y, color) => rec('p', [x, y, color]);   // GameScene.update ages pings; the server never calls it
}

// ------------------------------------------------------------------ commands
// Every message a player sends in a running game: its fields, checked here at the boundary, and the Player-taking
// game method it calls (the same ones the browser input calls). Ids are Unit / structure ids from the snapshots.
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const isInt = (v) => Number.isInteger(v);
const isKey = (v) => SKILL_KEYS.includes(v);
const isType = (v) => typeof v === 'string' && Object.hasOwn(CONFIG.buildings, v) && CONFIG.buildings[v].key != null;
const isLevel = (v) => isInt(v) && v >= 1 && v <= Building.maxLevel();
const opt = (ok) => (v) => v === undefined || ok(v);
const byId = (list, id) => list.find(o => o.alive && o.id === id) || null;

const COMMANDS = {
  move: { args: { x: isNum, y: isNum }, run: (sc, p, m) => p.hero.commandMove(m.x, m.y) },
  attack: { args: { id: isInt }, run: (sc, p, m) => { const e = byId(sc.enemies, m.id); if (e) p.hero.commandAttack(e); } },
  attackMove: { args: { x: isNum, y: isNum }, run: (sc, p, m) => p.hero.commandAttackMove(m.x, m.y) },
  stop: { args: {}, run: (sc, p) => p.hero.commandStop() },
  // the client aims; this is the confirm (or an instant skill's press). `id`: the enemy a target skill was aimed at.
  cast: {
    args: { key: isKey, x: isNum, y: isNum, id: opt(isInt) },
    run: (sc, p, m) => { const t = m.id != null && byId(sc.enemies, m.id); p.hero.tryCast(m.key, t ? t.x : m.x, t ? t.y : m.y); },
  },
  // x, y: the world point clicked (the footprint's top-left tile), level: the MAX level (default 1)
  place: {
    args: { type: isType, x: isNum, y: isNum, level: opt(isLevel) },
    run: (sc, p, m) => sc.build.place(m.type, sc.pathing.tileOf(m.x), sc.pathing.tileOf(m.y), p, m.level),
  },
  upgrade: { args: { id: isInt }, run: (sc, p, m) => sc.build.upgradeBuilding(m.id === sc.keep.id ? sc.keep : byId(sc.buildings, m.id), p) },
  sell: { args: { id: isInt }, run: (sc, p, m) => sc.build.sellBuilding(byId(sc.buildings, m.id), p) },
  keepUpgrade: { args: {}, run: (sc, p) => sc.upgradeKeep(p) },
  pickItem: { args: { i: isInt }, run: (sc, p, m) => p.picks.choices && p.picks.pick(p.picks.choices[m.i]) },
  reroll: { args: {}, run: (sc, p) => p.picks.reroll() },
  ascend: { args: { key: isKey }, run: (sc, p, m) => p.ascension.pick(m.key) },
};

// The acting player is scene.me while its command runs, so the game's own "local player" feedback (Not enough
// gold, purchase sounds) reaches that player.
function apply(sc, pid, m) {
  const p = sc.players[pid], c = m && typeof m.c === 'string' && Object.hasOwn(COMMANDS, m.c) && COMMANDS[m.c];
  if (!p || !c) return;
  for (const k in c.args) if (!c.args[k](m[k])) return;
  sc.me = p; fx.actor = p;
  try { c.run(sc, p, m); } catch (err) { console.error(`[room] command ${m.c} failed:`, err); }
  finally { sc.me = sc.players[0]; fx.actor = null; }
}

// ------------------------------------------------------------------ snapshots
const deg = (a) => ((Math.round(a * 180 / Math.PI) % 360) + 360) % 360;
function flags(u) {
  const s = u.status;
  return (s.stunT > 0 ? 1 : 0) | (s.slowT > 0 ? 2 : 0) | (s.frozen ? 4 : 0) | (s.polyT > 0 ? 8 : 0) | (s.tauntT > 0 ? 16 : 0)
    | (s.hasteT > 0 || u.atkSpeedMul > 1 ? 32 : 0) | (s.armorT > 0 ? 64 : 0) | (u.invulnerable ? 128 : 0)
    | (s.vulnT > 0 || s.markT > 0 ? 256 : 0) | (u.enraged ? 512 : 0);
}
const heroFlags = (h) => flags(h) | (h.shieldHp > 0 ? 1024 : 0) | (h.wardHp > 0 ? 2048 : 0) | (h.kit.busy ? 4096 : 0) | (h.windupT > 0 ? 8192 : 0);
// Rows by id, each kept as its JSON text. Units and projectiles split into a static row (what it is) and a dynamic
// row (where it is, how it is), so a moving enemy resends only the second.
const unitStatic = (u, side, kind) => [u.id, side, kind, Math.round(u.maxHp), u.owner ? u.owner.hero.id : 0];   // owner: a summon's hero
const unitDynamic = (u) => [u.id, Math.round(u.x), Math.round(u.y), deg(u.facing), Math.ceil(u.hp), flags(u), u.atkN || 0];
const rows = (list, row) => list.map(o => [o.id, JSON.stringify(row(o))]);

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
const freshBase = () => Object.fromEntries([['full', true], ...CHANNELS.map(c => [c, new Baseline()])]);
const bases = workerData.party.map(freshBase);

// Everything every player sees: the clock, wave, Keep, heroes, telegraphs and zones in full (small), and the row
// lists the per-client deltas are taken from.
function world(sc, perf) {
  const w = sc.waves, k = sc.keep, units = [...sc.enemies, ...sc.allies], s = {
    tick: sc.tick, time: r1(sc.stats.time),
    w: [w.wave, w.nextIn == null ? -1 : r1(w.nextIn), sc.enemies.length, w.enrageMul > 1 ? 1 : 0],
    k: [k.id, Math.ceil(k.hp), Math.round(k.maxHp), k.level, k.maxLevel, k.invulnerable ? 1 : 0],
    h: sc.players.map(p => {
      const h = p.hero;
      return [p.id, h.id, Math.round(h.x), Math.round(h.y), deg(h.facing), Math.ceil(h.hp), Math.round(h.maxHp), heroFlags(h),
        h.level, h.alive ? 1 : 0, r1(h.respawnT), h.atkN || 0];
    }),
    c: [], z: [], ev: fx.all,
  };
  for (const e of sc.enemies) if (e.casts) for (const c of e.casts) {
    const d = c.danger;
    if (!d) continue;
    const prog = r2(1 - Math.max(0, c.t) / c.total);
    s.c.push(d.kind === 'circle' ? [e.id, 'c', Math.round(d.x), Math.round(d.y), Math.round(d.r), prog]
      : [e.id, 'l', Math.round(d.x), Math.round(d.y), r2(d.a), Math.round(d.len), Math.round(d.w), prog]);
  }
  for (const h of sc.heroes) for (const z of h.kit.effects) if (isNum(z.x) && isNum(z.y) && isNum(z.r)) s.z.push([h.id, Math.round(z.x), Math.round(z.y), Math.round(z.r)]);
  if (perf) s.pf = perf;
  const lists = {
    us: [...rows(sc.enemies, e => unitStatic(e, 0, e.type)), ...rows(sc.allies, a => unitStatic(a, 1, a.isCreep ? a.kind : a.spec.sprite || a.spec.heroSprite || 'summon'))],
    u: rows(units, unitDynamic),
    ps: rows(sc.projectiles, p => [p.id, p.sprite || p.kind, p.color]),
    p: rows(sc.projectiles, p => [p.id, Math.round(p.x), Math.round(p.y), Math.round(p.height)]),
    b: rows(sc.buildings, b => [b.id, b.type, b.tx, b.ty, b.level, Math.ceil(b.hp), Math.round(b.maxHp), b.owner.id]),
    tw: rows(sc.towers, t => [t.id, t.alive ? Math.ceil(t.hp) : 0, Math.round(t.maxHp)]),
  };
  return { body: JSON.stringify(s).slice(1, -1), lists };
}

// What only this player sees: its wallet, cooldowns, skill tiers, items and open choices.
function own(p) {
  const h = p.hero;
  return {
    g: p.economy.gold, gr: r1(p.economy.rate), k: h.kills,
    cd: SKILL_KEYS.map(k => r1(h.cooldowns[k])), cm: SKILL_KEYS.map(k => r1(h.cdMax[k])), tr: SKILL_KEYS.map(k => h.skillTiers[k]),
    it: h.itemLevels, ic: p.picks.choices, ip: p.picks.pending, rc: p.picks.rerollCost(), ac: p.ascension.choices,
    ev: fx.to[p.id],
  };
}

// One message per player: `full` (its tables start empty), the world, its own state, and per channel the rows that
// changed for it plus the ids gone (`ug` units, `pg` projectiles, `bg` buildings).
function snapshot(sc, perf) {
  const { body, lists } = world(sc, perf), full = bases.map(b => b.full);
  const msgs = sc.players.map(p => {
    const base = bases[p.id], d = {};
    base.full = false;
    for (const c of CHANNELS) d[c] = base[c].diff(lists[c]);
    return `{"t":"snap","you":${p.id},"full":${full[p.id]},"me":${JSON.stringify(own(p))},${body}` +
      CHANNELS.map(c => `,"${c}":${d[c].out}`).join('') +
      `,"ug":${JSON.stringify(d.u.gone)},"pg":${JSON.stringify(d.p.gone)},"bg":${JSON.stringify(d.b.gone)}}`;
  });
  fx.all = []; fx.to = fx.to.map(() => []); heard.clear();
  parentPort.postMessage({ t: 'snaps', msgs, full });
}

// ------------------------------------------------------------------ the room
const sc = new GameScene();
sc.init({ party: workerData.party, server: true });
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
  else if (m.t === 'resync') bases[m.pid] = freshBase();
  else if (m.t === 'online') {
    const p = sc.players[m.pid];
    if (m.on) bases[m.pid] = freshBase();   // a new connection: send it everything
    else p.hero.commandStop();              // left: the hero stays where it is, idle
    rec('e', ['notice', `Player ${m.pid + 1} (${p.hero.def.name}) ${m.on ? 'is back' : 'disconnected'}`]);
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
    perf.last = [r2(perf.tickMs / perf.n), r2(perf.snapMs / perf.snaps)];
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
