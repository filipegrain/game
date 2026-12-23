// Headless clients for the co-op server (Node's built-in WebSocket): play real rooms over the protocol and assert
// what players would notice. With no --url it starts its own server (server/server.mjs --setup --grace 3).
//
//   node server/test-clients.mjs [--url ws://host/ws] [--scenario main|rooms|late|six|all] [--seconds 60] [--late-wave 28]
//
//   main   3 players (two on the same hero) create / join by code / ready / start, then move, attack-move and cast
//          for --seconds; P2 builds an Arrow Tower, P1 tries to sell it, P3 builds a Gold Mine, P3 drops and rejoins
//          with its token. Asserts ~15 Hz snapshots, the gold rules (split income, a shared mine), ownership and the rejoin.
//   rooms  two rooms at once (different parties, different builds) for --seconds / 2: nothing leaks between them.
//   late   3 bot-driven heroes from --late-wave (needs a server started with --setup): bytes/s at a heavy wave.
//   six    6 seats fill the room (a 7th join is refused), then everyone starts and plays a few seconds.
// Prints bytes/s per client and the server's ms per tick (the snapshots' `pf`).
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { loadGame } from '../tools/sim/realm.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { values: a } = parseArgs({
  options: {
    url: { type: 'string' }, scenario: { type: 'string', default: 'all' }, seconds: { type: 'string', default: '60' },
    'late-wave': { type: 'string', default: '28' },
  },
});
const SECONDS = Number(a.seconds);
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let failures = 0;
const check = (ok, what) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${what}`); if (!ok) failures++; };

loadGame(REPO, ['GameScene', 'Building']);
const scout = scoutMap();

// ------------------------------------------------------------------ client
class Client {
  constructor(url, label) {
    this.label = label;
    this.ws = new WebSocket(url);
    this.waiters = [];
    this.snaps = 0; this.snapBytes = 0; this.firstSnapAt = null; this.lastSnapAt = null; this.maxGap = 0; this.maxSnap = 0;
    this.snap = null; this.hist = new Map(); this.notices = []; this.fulls = 0;
    // the world tables the deltas patch, by id: unit static / dynamic rows, projectiles, buildings, lane towers
    this.us = new Map(); this.u = new Map(); this.ps = new Map(); this.p = new Map(); this.b = new Map(); this.tw = new Map(); this.pf = []; this.peakEnemies = 0;
    this.open = new Promise((res, rej) => { this.ws.onopen = res; this.ws.onerror = () => rej(new Error(label + ': socket error')); });
    this.closed = new Promise(res => { this.ws.onclose = res; });
    this.ws.onmessage = (ev) => this.onMessage(ev.data);
  }

  onMessage(text) {
    const m = JSON.parse(text);
    if (m.t === 'snap') {
      const now = performance.now(), n = Buffer.byteLength(text);
      if (this.lastSnapAt != null) this.maxGap = Math.max(this.maxGap, now - this.lastSnapAt);
      this.firstSnapAt ??= now;
      this.lastSnapAt = now;
      this.snaps++; this.snapBytes += n; this.maxSnap = Math.max(this.maxSnap, n);
      this.snap = m;
      this.patch(m);
      m.sig = JSON.stringify([...this.u.values()].sort((x, y) => x[0] - y[0]));   // the unit table after this tick
      this.hist.set(m.tick, m);
      if (this.hist.size > 60) this.hist.delete(this.hist.keys().next().value);
      this.peakEnemies = Math.max(this.peakEnemies, m.w[2]);
      if (m.pf) this.pf.push(m.pf);
      for (const e of [...m.ev, ...m.me.ev]) if (e[0] === 'e' && e[1] === 'notice') this.notices.push(e[2]);
    }
    if (m.t === 'error') console.log(`  ${this.label} got error: ${m.msg}`);
    this.waiters = this.waiters.filter(w => !(w.pred(m) && (w.res(m), true)));
  }

  wait(pred, ms = 10000, what = 'a message') {
    return new Promise((res, rej) => {
      const w = { pred, res: (m) => { clearTimeout(timer); res(m); } };
      const timer = setTimeout(() => { this.waiters = this.waiters.filter(x => x !== w); rej(new Error(`${this.label}: timed out waiting for ${what}`)); }, ms);
      this.waiters.push(w);
    });
  }

  // A snapshot's rows replace the ones with the same id; `full` starts from empty tables; *g lists drop ids.
  patch(m) {
    if (m.full) { this.fulls++; for (const k of ['us', 'u', 'ps', 'p', 'b', 'tw']) this[k].clear(); }
    for (const k of ['us', 'u', 'ps', 'p', 'b', 'tw']) for (const row of m[k]) this[k].set(row[0], row);
    for (const id of m.ug) { this.us.delete(id); this.u.delete(id); }
    for (const id of m.pg) { this.ps.delete(id); this.p.delete(id); }
    for (const id of m.bg) this.b.delete(id);
  }
  // enemies as { id, type, x, y }
  enemies() { return [...this.us.values()].filter(s => s[1] === 0).map(s => { const d = this.u.get(s[0]); return { id: s[0], type: s[2], x: d[1], y: d[2] }; }); }

  send(m) { this.ws.send(JSON.stringify(m)); }
  cmd(c, args = {}) { this.send({ t: 'cmd', c, ...args }); }
  get me() { return this.snap && this.snap.h.find(h => h[0] === this.snap.you); }
  get rate() { return (this.snaps - 1) / ((this.lastSnapAt - this.firstSnapAt) / 1000); }
  get bytesPerSec() { return this.snapBytes / ((this.lastSnapAt - this.firstSnapAt) / 1000); }
  resetMeter() { this.snaps = 0; this.snapBytes = 0; this.firstSnapAt = null; this.lastSnapAt = null; this.maxGap = 0; this.maxSnap = 0; this.pf = []; }
  close() { this.ws.close(); return this.closed; }
}

async function connect(url, label) { const c = new Client(url, label); await c.open; return c; }

// Seats a party in a fresh room and starts it. party: [{ name, hero }]; returns the clients in seat order.
async function openRoom(url, party, setup) {
  const host = await connect(url, party[0].name);
  host.send({ t: 'create', ...party[0] });
  const joined = await host.wait(m => m.t === 'joined', 5000, 'joined');
  host.token = joined.token;
  const clients = [host];
  const ready = host.wait(m => m.t === 'lobby' && m.players.length === party.length && m.players.slice(1).every(p => p.ready), 15000, 'everyone ready');
  for (const p of party.slice(1)) {
    const c = await connect(url, p.name);
    c.send({ t: 'join', code: joined.code, ...p });
    c.token = (await c.wait(m => m.t === 'joined', 5000, 'joined')).token;
    c.send({ t: 'lobby', ready: true });
    clients.push(c);
  }
  await ready;
  const started = clients.map(c => c.wait(m => m.t === 'start', 10000, 'start'));
  host.send({ t: 'start', setup });
  const starts = await Promise.all(started);
  await Promise.all(clients.map(c => c.wait(m => m.t === 'snap', 15000, 'first snapshot')));
  return { code: joined.code, clients, starts };
}

// A player's busy hands: wander near the Keep, attack-move, and cast each skill at the nearest enemy now and then.
function play(c, stopAt) {
  const k = scout.front;
  let n = 0;
  const timer = setInterval(() => {
    if (performance.now() > stopAt || !c.snap) return;
    const me = c.me;
    if (!me) return;
    n++;
    const x = k.x + (Math.random() - 0.5) * 500, y = k.y + (Math.random() - 0.5) * 400;
    if (n % 3 === 0) c.cmd('attackMove', { x, y }); else c.cmd('move', { x, y });
    if (n % 4 === 0) {
      let best = null, bd = Infinity;
      for (const e of c.enemies()) { const d = Math.hypot(e.x - me[2], e.y - me[3]); if (d < bd) { bd = d; best = e; } }
      const key = 'QWER'[(n / 4) % 4];
      if (best) c.cmd('cast', { key, x: best.x, y: best.y, id: best.id });
      else c.cmd('cast', { key, x: me[2] + 80, y: me[3] });
      if (best && n % 8 === 0) c.cmd('attack', { id: best.id });
    }
  }, 500);
  return () => clearInterval(timer);
}

// Place `type` (P's command) and wait until a building of P's appears; returns its snapshot row.
async function build(c, type, spot) {
  const pid = c.snap.you, have = new Set(c.b.keys());
  c.cmd('place', { type, x: spot.x, y: spot.y });
  const m = await c.wait(m => m.t === 'snap' && m.b.some(b => !have.has(b[0]) && b[7] === pid), 5000, type + ' to appear');
  return m.b.find(b => !have.has(b[0]) && b[7] === pid);
}

// The latest snapshots two clients both got for the same tick (they share one game clock).
async function sameTick(c1, c2) {
  await sleep(400);
  const tick = Math.max(...[...c1.hist.keys()].filter(t => c2.hist.has(t)));
  if (!Number.isFinite(tick)) throw new Error('no common tick');
  return [c1.hist.get(tick), c2.hist.get(tick)];
}

function report(label, clients) {
  for (const c of clients) {
    const pf = c.pf.length ? c.pf : [[NaN, NaN]];
    const tick = pf.reduce((s, p) => s + p[0], 0) / pf.length, snap = pf.reduce((s, p) => s + p[1], 0) / pf.length;
    console.log(`  ${label} ${c.label.padEnd(6)} ${c.rate.toFixed(2)} snaps/s (max gap ${c.maxGap.toFixed(0)} ms) · ` +
      `${(c.bytesPerSec / 1024).toFixed(1)} KB/s (biggest ${(c.maxSnap / 1024).toFixed(1)} KB) · server ${tick.toFixed(2)} ms/tick + ${snap.toFixed(2)} ms/snapshot` +
      ` (≈ ${((tick * 30 + snap * 15) / 10).toFixed(1)}% of a core) · peak ${c.peakEnemies} enemies`);
  }
}

// ------------------------------------------------------------------ scenarios
const TEST_GOLD = Math.max(CONFIG.startGold, Building.costFor('mine', 1), Building.costFor('cannon', 1));

async function main(url) {
  console.log(`\n== main: 3 players, ${SECONDS} s`);
  const { code, clients, starts } = await openRoom(url, [{ name: 'P1', hero: 'mage' }, { name: 'P2', hero: 'mage' }, { name: 'P3', hero: 'archer' }], { gold: TEST_GOLD });
  const [p1, p2, p3] = clients;
  check(/^[A-Z2-9]{4,6}$/.test(code), `room code ${code}`);
  check(starts.map(s => s.you).join() === '0,1,2' && starts[0].players.map(p => p.hero).join() === 'mage,mage,archer', 'everyone started with their seat and hero (two mages)');
  clients.forEach(c => c.resetMeter());
  const t0 = performance.now(), stopAt = t0 + SECONDS * 1000;
  const stops = clients.map(c => play(c, stopAt));

  await sleep(3000);
  const tower = await build(p2, 'arrow', scout.spots[0]);
  check(tower[1] === 'arrow' && tower[7] === 1, `P2's place command made Arrow Tower #${tower[0]} owned by P2`);
  const [s1, s2] = await sameTick(p1, p2);
  const cost = Building.costFor('arrow', 1);
  check(s1.me.g - s2.me.g === cost, `same tick ${s1.tick}: P1 gold ${s1.me.g} − P2 gold ${s2.me.g} = the tower's ${cost}g`);

  const before = p1.notices.length;
  p1.cmd('sell', { id: tower[0] });
  await sleep(1000);
  check(p1.b.has(tower[0]), 'P1 cannot sell it: the tower still stands');
  check(p1.notices.slice(before).some(n => /só o dono/.test(n)), 'P1 was told only its owner can sell it');
  check(!p2.notices.some(n => /só o dono/.test(n)), "P2 did not get P1's private notice");
  const [s1b, s2b] = await sameTick(p1, p2);
  check(s1b.me.g - s2b.me.g === cost, 'the refused sale moved no gold');

  const mine = await build(p3, 'mine', scout.spots[1]);
  check(mine[1] === 'mine' && mine[7] === 2, `P3 built Gold Mine #${mine[0]}`);
  await sleep(8000);
  const [s1c, s3c] = await sameTick(p1, p3);
  const mineCost = Building.costFor('mine', 1), base = CONFIG.economy.passive / 3;
  check(s1c.me.g - s3c.me.g === mineCost && s3c.me.gr === s1c.me.gr && s1c.me.gr > base + 0.01,
    `P3's mine pays the team evenly: P1 ${s1c.me.g}g − P3 ${s3c.me.g}g = the mine's ${mineCost}g, both at ${s1c.me.gr} gold/s (passive share ${base.toFixed(2)})`);

  const left = Math.max(5000, stopAt - performance.now() - 15000);
  await sleep(left);
  stops[2]();
  const goldBefore = p3.snap.me.g;
  const off = p1.wait(m => m.t === 'lobby' && m.players[2] && !m.players[2].online, 5000, 'P3 offline in the lobby');
  await p3.close();
  await off;
  check(true, 'P1 sees P3 offline after P3 drops');
  await sleep(2000);
  const back = await connect(url, 'P3b');
  const replies = [back.wait(m => m.t === 'joined', 5000, 'joined'), back.wait(m => m.t === 'start', 5000, 'start'), back.wait(m => m.t === 'snap', 5000, 'snap')];
  back.send({ t: 'rejoin', code, token: p3.token });
  const [j, st, snap] = await Promise.all(replies);
  check(j.you === 2 && st.you === 2 && snap.you === 2 && snap.me.g >= goldBefore, `P3 rejoined seat 2 with its token, gold ${goldBefore} → ${snap.me.g}`);
  const bad = await connect(url, 'thief');
  bad.send({ t: 'rejoin', code, token: 'not-a-token' });
  check(/not yours/.test((await bad.wait(m => m.t === 'error', 5000, 'error')).msg), 'a wrong token is refused');
  bad.close();
  clients[2] = back;
  stops.push(play(back, stopAt));
  await sleep(1500);
  const [q1, q3] = await sameTick(p1, back);
  check(back.fulls === 1 && q1.sig === q3.sig && q1.sig.length > 2,
    `tick ${q1.tick}: P1's unit table (deltas since the start) matches the rejoined P3's (one full snapshot + deltas), ${p1.u.size} units`);

  await sleep(Math.max(0, stopAt - performance.now()));
  stops.forEach(s => s());
  for (const c of [p1, p2]) check(Math.abs(c.rate - 15) < 1.5, `${c.label} snapshots at ${c.rate.toFixed(2)} Hz over ${SECONDS} s`);
  report('main', [p1, p2]);
  await Promise.all(clients.map(c => c.close()));
}

async function rooms(url) {
  const secs = Math.max(10, SECONDS / 2);
  console.log(`\n== rooms: two rooms at once, ${secs} s`);
  const [A, B] = await Promise.all([
    openRoom(url, [{ name: 'A1', hero: 'mage' }, { name: 'A2', hero: 'mage' }, { name: 'A3', hero: 'archer' }], { gold: TEST_GOLD }),
    openRoom(url, [{ name: 'B1', hero: 'warrior' }, { name: 'B2', hero: 'archer' }], { gold: TEST_GOLD }),
  ]);
  check(A.code !== B.code, `two codes: ${A.code}, ${B.code}`);
  const all = [...A.clients, ...B.clients];
  all.forEach(c => c.resetMeter());
  const stopAt = performance.now() + secs * 1000, stops = all.map(c => play(c, stopAt));
  await sleep(2000);
  const ta = await build(A.clients[1], 'arrow', scout.spots[0]);
  const tb = await build(B.clients[0], 'cannon', scout.spots[0]);   // the same tiles: each room has its own map
  check(ta[1] === 'arrow' && tb[1] === 'cannon', 'both rooms built on the same tiles, each its own building');
  await sleep(Math.max(0, stopAt - performance.now()));
  stops.forEach(s => s());
  const a = A.clients[0].snap, b = B.clients[0].snap, ab = [...A.clients[0].b.values()], bb = [...B.clients[0].b.values()];
  const minP = CONFIG.coop.minPlayers;
  check(a.h.length === 3 && b.h.length === minP && B.starts[0].players[minP - 1].bot, `room A sees 3 heroes, room B auto-filled to ${minP} with a bot`);
  const aHumanB = ab.filter(x => x[7] < 3), bHumanB = bb.filter(x => x[7] < 2);
  check(aHumanB.some(x => x[1] === 'arrow') && aHumanB.every(x => x[1] !== 'cannon') && bHumanB.some(x => x[1] === 'cannon') && bHumanB.every(x => x[1] !== 'arrow'), "neither room sees the other's building");
  check(Math.abs(a.tick - b.tick) < 30 * 5, `both clocks ran in real time (ticks ${a.tick}, ${b.tick})`);
  for (const c of all) check(Math.abs(c.rate - 15) < 1.5, `${c.label} snapshots at ${c.rate.toFixed(2)} Hz`);
  report('rooms', [A.clients[0], B.clients[0]]);
  await Promise.all(all.map(c => c.close()));
}

async function late(url) {
  const wave = Number(a['late-wave']), secs = Math.max(20, SECONDS / 2);
  console.log(`\n== late: 3 bot-played heroes at wave ${wave}, ${secs} s`);
  const { clients } = await openRoom(url, [{ name: 'L1', hero: 'warrior' }, { name: 'L2', hero: 'mage' }, { name: 'L3', hero: 'archer' }],
    { wave, level: wave, gold: 3000, bots: true });
  await clients[0].wait(m => m.t === 'snap' && m.w[0] === wave, 10000, 'the late wave');
  clients.forEach(c => c.resetMeter());
  await sleep(secs * 1000);
  check(clients[0].snap.w[0] >= wave, `wave ${clients[0].snap.w[0]} with ${clients[0].snap.w[2]} enemies on the field`);
  report('late', clients);
  await Promise.all(clients.map(c => c.close()));
}

async function six(url) {
  console.log(`\n== six: 6 players, room full at 6`);
  const heroes = ['mage', 'mage', 'archer', 'warrior', 'archer', 'warrior'];
  const party = heroes.map((hero, i) => ({ name: 'S' + (i + 1), hero }));
  const host = await connect(url, 'S1');
  host.send({ t: 'create', ...party[0] });
  const joined = await host.wait(m => m.t === 'joined', 5000, 'joined');
  host.token = joined.token;
  const clients = [host];
  const ready = host.wait(m => m.t === 'lobby' && m.players.length === 6 && m.players.slice(1).every(p => p.ready), 15000, 'everyone ready');
  for (const p of party.slice(1)) {
    const c = await connect(url, p.name);
    c.send({ t: 'join', code: joined.code, ...p });
    c.token = (await c.wait(m => m.t === 'joined', 5000, 'joined')).token;
    c.send({ t: 'lobby', ready: true });
    clients.push(c);
  }
  await ready;
  const seventh = await connect(url, 'S7');
  seventh.send({ t: 'join', code: joined.code, name: 'S7', hero: 'mage' });
  const err = await seventh.wait(m => m.t === 'error', 5000, 'room full error');
  check(/full/.test(err.msg), `7th seat refused: ${err.msg}`);
  await seventh.close();
  const started = clients.map(c => c.wait(m => m.t === 'start', 10000, 'start'));
  host.send({ t: 'start' });
  const starts = await Promise.all(started);
  check(starts.map(s => s.you).join() === '0,1,2,3,4,5', 'all 6 seats started as players 0-5');
  await Promise.all(clients.map(c => c.wait(m => m.t === 'snap', 15000, 'first snapshot')));
  check(clients.every(c => c.snap.h.length === 6), 'every client sees 6 heroes');
  const stops = clients.map(c => play(c, performance.now() + 4000));
  await sleep(4000);
  stops.forEach(s => s());
  check(clients.every(c => c.snaps > 10), 'every client kept receiving snapshots while playing');
  report('six', clients);
  await Promise.all(clients.map(c => c.close()));
}

// ------------------------------------------------------------------ map scouting (same files as the server)
// The Keep's front and two free 2×2 spots near it, found with the game's own placement rule.
function scoutMap() {
  const sc = new GameScene();
  sc.init({ party: [{ hero: 'mage' }], server: true });
  sc.textures = { exists: () => false, remove() { } };
  Feel.enabled = false;
  sc.create();
  sc.me.economy.gold = 1e9;
  const T = CONFIG.TILE, f = sc.keep.front, spots = [];
  for (let r = 3; r < 20 && spots.length < 2; r++) for (let dy = -r; dy <= r && spots.length < 2; dy++) for (let dx = -r; dx <= r && spots.length < 2; dx++) {
    const tx = Math.floor(f.x / T) + dx, ty = Math.floor(f.y / T) + dy;
    if (spots.some(s => Math.abs(s.tx - tx) < 4 && Math.abs(s.ty - ty) < 4)) continue;
    if (sc.build.checkPlace('arrow', tx, ty, sc.me).ok) spots.push({ tx, ty, x: tx * T + 2, y: ty * T + 2 });
  }
  return { front: f, spots };
}

// ------------------------------------------------------------------ run
let server = null, url = a.url;
if (!url) {
  const port = 8090 + Math.floor(Math.random() * 100);
  server = spawn(process.execPath, [path.join(REPO, 'server/server.mjs'), '--port', String(port), '--grace', '3', '--setup'], { stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise((res) => server.stdout.on('data', (d) => { process.stdout.write('  [server] ' + d); if (/co-op server on/.test(d)) res(); }));
  url = `ws://localhost:${port}/ws`;
}
console.log(`server: ${url}`);
try {
  const want = a.scenario === 'all' ? ['main', 'rooms', 'late', 'six'] : a.scenario.split(',');
  for (const s of want) await { main, rooms, late, six }[s](url);
} catch (err) {
  failures++;
  console.log('FAIL ', err.message);
}
if (server) server.kill();
console.log(`\n${failures ? failures + ' check(s) FAILED' : 'all checks passed'}`);
process.exit(failures ? 1 : 0);
