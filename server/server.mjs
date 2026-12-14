// Online co-op server: `node server/server.mjs [--port 8080] [--grace 60] [--setup]`.
// One port serves the game's files (index.html and src/** only) and the WebSocket at /ws, so one tunnel URL carries
// both. Lobbies live on this thread; each started room runs the game in its own worker (server/room.mjs).
//   --grace S   a running room whose players have all disconnected is kept S seconds for them to rejoin
//   --setup     lets the host's start message carry a test `setup` (late wave, levels, gold, bots); off in play
//
// Client → server (JSON text frames):
//   { t: 'create', name, hero, skills }          open a room; the creator is its host
//   { t: 'join', code, name, hero, skills }      take a seat in a lobby by its code
//   { t: 'rejoin', code, token }                 take your seat back after a disconnect (lobby or running game)
//   { t: 'lobby', name?, hero?, skills?, ready?, map?, difficulty? }   change your own seat while in the lobby (map, difficulty: host only; a MAPS id, a CONFIG.difficulty key)
//   { t: 'start', setup? }                       host only, once every other seat is ready
//   { t: 'cmd', c, ... }                         a game command (src/systems/Commands.js)
//   { t: 'ping', n }                             answered at once with { t: 'pong', n } (the client measures its round trip)
//   { t: 'leave' }                               give your seat up now (lobby: freed at once; running: as a disconnect)
// Server → client:
//   { t: 'joined', code, you, token }            you: your seat (= player id once started); keep the token to rejoin
//   { t: 'lobby', code, state, you, host, max, match: { map, difficulty }, players: [{ name, hero, skills, ready, online }] }   on every change
//   { t: 'start', you, match: { map, difficulty }, players: [{ name, hero, skills }] }   the game runs that match (CONFIG.useMatch); snapshots follow
//   { t: 'snap', you, me, tick, ... }            CONFIG.net.snapHz per second (shape: server/room.mjs `world` and `privateState`)
//   { t: 'end', you, won, results: [GameScene.endData per player] }
//   { t: 'error', msg }
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { Worker } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import vm from 'node:vm';
import { accept } from './ws.mjs';
import { loadGame } from '../tools/sim/realm.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(REPO, 'src');
const { values: opts } = parseArgs({
  options: { port: { type: 'string', default: '8080' }, grace: { type: 'string', default: '60' }, setup: { type: 'boolean' } },
});
const GRACE_MS = Number(opts.grace) * 1000;
const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';   // no 0/O, 1/I/L
const CODE_LEN = 4;

loadGame(REPO, ['Hero', 'Meta']);   // CONFIG, MAPS, Hero.loadout/randomLoadout and Meta.rng, to check/prepare lobby and start messages
const MAX_PLAYERS = CONFIG.coop.maxPlayers, S = CONFIG.server;
const BACKLOG_MAX = S.backlog;   // a client this far behind skips snapshots until it catches up
const PING_MS = S.pingEvery * 1000, IDLE_MS = S.idleAfter * 1000;
const LOBBY_GRACE_MS = S.lobbyGrace * 1000;   // a lobby seat whose connection dropped is kept this long for a rejoin

// ------------------------------------------------------------------ static files
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.css': 'text/css' };

function serveStatic(req, res) {
  const fail = (code) => { res.writeHead(code, { 'content-type': 'text/plain' }); res.end(String(code)); };
  if (req.method === 'PUT' && req.url === MAP_URL) return saveMap(req, res, fail);
  if (req.method !== 'GET' && req.method !== 'HEAD') return fail(405);
  let rel;
  try { rel = decodeURIComponent(new URL(req.url, 'http://x').pathname).slice(1) || 'index.html'; } catch { return fail(400); }
  const file = path.resolve(REPO, rel);
  if (file !== path.join(REPO, 'index.html') && !file.startsWith(SRC + path.sep)) return fail(404);
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) return fail(404);
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream', 'content-length': st.size, 'cache-control': 'no-cache' });
    if (req.method === 'HEAD') return res.end();
    fs.createReadStream(file).pipe(res);
  });
}

// ------------------------------------------------------------------ map editor save
// The map editor's Save PUTs the whole src/map.js here (MapFile.save), so a game served by this server updates its map
// file with no file picker. Only from this machine: a request that came through a tunnel or proxy (forwarding headers)
// is refused, and the custom header makes a cross-origin page's request fail its CORS preflight.
const MAP_URL = '/editor/map', MAP_FILE = path.join(SRC, 'map.js'), MAP_MAX = 2 * 1024 * 1024;
const LOOPBACK = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);

function saveMap(req, res, fail) {
  const h = req.headers;
  if (!LOOPBACK.has(req.socket.remoteAddress) || h['x-forwarded-for'] || h['cf-connecting-ip'] || h['forwarded']) return fail(403);
  if (h['x-map-editor'] !== '1') return fail(403);
  const parts = [];
  let size = 0;
  req.on('data', (c) => { size += c.length; if (size > MAP_MAX) { fail(413); req.destroy(); } else parts.push(c); });
  req.on('end', () => {
    if (size > MAP_MAX) return;
    const text = Buffer.concat(parts).toString('utf8');
    // it must be a map file: run it alone and find a non-empty MAPS array whose entries have a grid
    let ok = false;
    try {
      const maps = vm.runInNewContext(text + '\n;MAPS', {}, { timeout: 500 });
      ok = Array.isArray(maps) && maps.length > 0 && maps.every(m => m && typeof m.id === 'string' && Array.isArray(m.grid));
    } catch { ok = false; }
    if (!ok) return fail(400);
    const tmp = MAP_FILE + '.tmp';
    fs.writeFile(tmp, text, (err) => {
      if (err) return fail(500);
      fs.rename(tmp, MAP_FILE, (err2) => {
        if (err2) return fail(500);
        console.log('map editor: saved src/map.js');
        res.writeHead(200, { 'content-type': 'text/plain' });
        res.end('saved');
      });
    });
  });
}

// ------------------------------------------------------------------ rooms
// Room: { code, state: 'lobby' | 'running', match: { map, difficulty }, seats: [Seat], worker, emptyTimer }; seats[0] is the host, who picks the match.
// Seat: { name, hero, skills, ready, token, conn, dropTimer }. Once running, a seat's index is its player id.
const rooms = new Map();

function newCode() {
  for (;;) {
    let c = '';
    for (let i = 0; i < CODE_LEN; i++) c += CODE_CHARS[crypto.randomInt(CODE_CHARS.length)];
    if (!rooms.has(c)) return c;
  }
}

// What a seat is in the game: the room's party entry and every client's view of the players.
const seatEntry = (s) => ({ name: s.name, hero: s.hero, skills: s.skills });

const send = (conn, msg) => { if (conn) conn.send(typeof msg === 'string' ? msg : JSON.stringify(msg)); };

function broadcastLobby(room) {
  const players = room.seats.map(s => ({ ...seatEntry(s), ready: s.ready, online: !!s.conn }));
  room.seats.forEach((s, you) => send(s.conn, { t: 'lobby', code: room.code, state: room.state, you, host: 0, max: MAX_PLAYERS, match: room.match, players }));
}

// A seat's lobby fields from a client message, checked; unknown heroes and skills are refused or normalised.
function seatFields(m, seat = {}) {
  const out = {};
  if (m.name !== undefined) out.name = String(m.name).replace(/[^\p{L}\p{N} _.-]/gu, '').slice(0, 16) || 'Player';
  if (m.hero !== undefined) {
    if (typeof m.hero !== 'string' || !Object.hasOwn(CONFIG.heroes, m.hero)) return null;
    out.hero = m.hero;
  }
  const hero = out.hero || seat.hero;
  if (m.skills !== undefined || out.hero) {
    const ids = Array.isArray(m.skills) ? m.skills.filter(s => typeof s === 'string') : seat.skills || [];
    out.skills = Hero.loadout(hero, ids);
  }
  if (m.ready !== undefined) out.ready = !!m.ready;
  return out;
}

function seatUp(conn, room, m) {
  const f = seatFields(m);
  if (!f || !f.hero) return send(conn, { t: 'error', msg: 'Pick a hero' });
  const seat = { name: f.name || 'Player', hero: f.hero, skills: f.skills, ready: false, token: crypto.randomBytes(16).toString('base64url'), conn };
  room.seats.push(seat);
  attach(conn, room, seat);
  broadcastLobby(room);
}

function attach(conn, room, seat) {
  seat.conn = conn;
  conn.room = room; conn.seat = seat;
  send(conn, { t: 'joined', code: room.code, you: room.seats.indexOf(seat), token: seat.token });
}

function start(room, setup) {
  room.state = 'running';
  const party = room.seats.map(seatEntry);
  if (room.match.mutators && room.match.mutators.includes('chaosLoadout')) {
    const r = room.match.seed != null ? Meta.rng(room.match.seed + 77) : Math.random;
    for (const e of party) e.skills = Hero.randomLoadout(e.hero, r);
  }
  room.party = party;
  room.worker = new Worker(new URL('./room.mjs', import.meta.url), { workerData: { repo: REPO, party, match: room.match, setup } });
  room.worker.on('message', (m) => onRoomMessage(room, m));
  room.worker.on('error', (err) => { console.error(`[${room.code}] room crashed:`, err); closeRoom(room, 'The game crashed'); });
  room.seats.forEach((s, you) => send(s.conn, { t: 'start', you, match: room.match, players: party }));
  broadcastLobby(room);
  console.log(`[${room.code}] started on ${room.match.map} (${room.match.difficulty}): ${party.map(p => p.hero).join(', ')}${setup ? ' setup ' + JSON.stringify(setup) : ''}`);
}

function onRoomMessage(room, m) {
  if (m.t === 'snaps') {
    // Snapshots are deltas against what this seat was sent: after one is dropped (a slow or new connection),
    // drop the rest until the room sends that seat a full one.
    room.seats.forEach((s, pid) => {
      const ready = s.conn && s.conn.backlog < BACKLOG_MAX;
      if (ready && (m.full[pid] || !s.resync)) { s.resync = false; send(s.conn, m.msgs[pid]); return; }
      if (!s.resync || m.full[pid]) {   // this one is lost: ask for a full one
        s.resync = true;
        if (s.conn) room.worker.postMessage({ t: 'resync', pid });
      }
    });
  } else if (m.t === 'end') {
    room.seats.forEach((s, you) => send(s.conn, { t: 'end', you, won: m.won, results: m.results }));
    console.log(`[${room.code}] ended: ${m.won ? 'victory' : 'defeat'} at wave ${m.results[0].reached}`);
    closeRoom(room);
  } else if (m.t === 'error') {
    console.error(`[${room.code}] room error:`, m.msg);
    closeRoom(room, 'The game crashed');
  }
}

function closeRoom(room, why) {
  if (!rooms.has(room.code)) return;
  rooms.delete(room.code);
  clearTimeout(room.emptyTimer);
  for (const s of room.seats) clearTimeout(s.dropTimer);
  if (room.worker) room.worker.terminate();
  for (const s of room.seats) if (s.conn) { if (why) send(s.conn, { t: 'error', msg: why }); s.conn.room = null; s.conn.seat = null; }
  console.log(`[${room.code}] closed${why ? ': ' + why : ''} (${rooms.size} room(s) left)`);
}

// A connection went away (closed, or replaced by a rejoin). Lobby: the seat waits LOBBY_GRACE_MS for its token, then
// is freed. Running: the hero stays idle and the seat waits for its token; a room nobody is connected to closes after
// GRACE_MS.
function leave(conn) {
  const room = conn.room, seat = conn.seat;
  conn.room = null; conn.seat = null;
  if (!room || seat.conn !== conn) return;
  seat.conn = null;
  if (room.state === 'lobby') {
    seat.dropTimer = setTimeout(() => freeSeat(room, seat), LOBBY_GRACE_MS);
    broadcastLobby(room);
    return;
  }
  room.worker.postMessage({ t: 'online', pid: room.seats.indexOf(seat), on: false });
  broadcastLobby(room);
  if (room.seats.every(s => !s.conn)) room.emptyTimer = setTimeout(() => closeRoom(room), GRACE_MS);
}

function freeSeat(room, seat) {
  if (room.state !== 'lobby' || seat.conn || !room.seats.includes(seat)) return;
  room.seats.splice(room.seats.indexOf(seat), 1);
  room.seats.forEach(s => { s.ready = false; });
  if (!room.seats.length) closeRoom(room);
  else { room.seats.forEach((s, you) => send(s.conn, { t: 'joined', code: room.code, you, token: s.token })); broadcastLobby(room); }
}

// ------------------------------------------------------------------ messages
function onMessage(conn, text) {
  let m;
  try { m = JSON.parse(text); } catch { return send(conn, { t: 'error', msg: 'Bad message' }); }
  if (!m || typeof m !== 'object') return;
  const room = conn.room, seat = conn.seat;
  if (m.t === 'ping') return send(conn, { t: 'pong', n: m.n });
  if (m.t === 'leave') {
    if (!room) return;
    leave(conn);
    if (room.state === 'lobby') { clearTimeout(seat.dropTimer); freeSeat(room, seat); }
    return;
  }
  if (m.t === 'cmd') {
    if (room && room.state === 'running') room.worker.postMessage({ t: 'cmd', pid: room.seats.indexOf(seat), cmd: m });
    return;
  }
  if (m.t === 'create' || m.t === 'join' || m.t === 'rejoin') {
    if (room) return send(conn, { t: 'error', msg: 'Already in a room' });
    const code = typeof m.code === 'string' ? m.code.trim().toUpperCase() : '';
    if (m.t === 'create') {
      const r = { code: newCode(), state: 'lobby', match: CONFIG.defaultMatch(), seats: [], worker: null, emptyTimer: null };
      rooms.set(r.code, r);
      return seatUp(conn, r, m);
    }
    const r = rooms.get(code);
    if (!r) return send(conn, { t: 'error', msg: 'No room with that code' });
    if (m.t === 'join') {
      if (r.state !== 'lobby') return send(conn, { t: 'error', msg: 'That game has already started' });
      if (r.seats.length >= MAX_PLAYERS) return send(conn, { t: 'error', msg: 'The room is full' });
      return seatUp(conn, r, m);
    }
    const s = r.seats.find(x => typeof m.token === 'string' && x.token === m.token);
    if (!s) return send(conn, { t: 'error', msg: 'That seat is not yours' });
    if (s.conn) { const old = s.conn; old.room = null; old.seat = null; old.close(4000); }   // the newest connection wins
    clearTimeout(r.emptyTimer); clearTimeout(s.dropTimer);
    attach(conn, r, s);
    if (r.state === 'running') {
      s.resync = true;   // snapshots already on their way were made for the old connection
      send(conn, { t: 'start', you: r.seats.indexOf(s), match: r.match, players: r.party || r.seats.map(seatEntry) });
      r.worker.postMessage({ t: 'online', pid: r.seats.indexOf(s), on: true });
    }
    return broadcastLobby(r);
  }
  if (!room) return send(conn, { t: 'error', msg: 'Create or join a room first' });
  if (m.t === 'lobby') {
    if (room.state !== 'lobby') return;
    const f = seatFields(m, seat);
    if (!f) return send(conn, { t: 'error', msg: 'Unknown hero' });
    if (m.map !== undefined) {   // the host's map pick
      if (room.seats[0] !== seat) return send(conn, { t: 'error', msg: 'Only the host picks the map' });
      if (!CONFIG.isMap(m.map)) return send(conn, { t: 'error', msg: 'Unknown map' });
      room.match.map = m.map;
    }
    if (m.difficulty !== undefined) {   // the host's difficulty pick
      if (room.seats[0] !== seat) return send(conn, { t: 'error', msg: 'Only the host picks the difficulty' });
      if (!CONFIG.isDifficulty(m.difficulty)) return send(conn, { t: 'error', msg: 'Unknown difficulty' });
      room.match.difficulty = m.difficulty;
    }
    if (m.mutators !== undefined) {   // the host's mutator picks
      if (room.seats[0] !== seat) return send(conn, { t: 'error', msg: 'Only the host picks mutators' });
      if (!Array.isArray(m.mutators)) return send(conn, { t: 'error', msg: 'Bad mutators' });
      room.match.mutators = [...new Set(m.mutators.filter(id => typeof id === 'string' && Object.hasOwn(CONFIG.mutators, id)))];
    }
    Object.assign(seat, f);
    return broadcastLobby(room);
  }
  if (m.t === 'start') {
    if (room.state !== 'lobby' || room.seats[0] !== seat) return send(conn, { t: 'error', msg: 'Only the host starts the game' });
    if (room.seats.some((s, i) => i > 0 && !s.ready)) return send(conn, { t: 'error', msg: 'Not everyone is ready' });
    if (room.seats.some(s => !s.conn)) return send(conn, { t: 'error', msg: 'Waiting for a player to reconnect' });
    return start(room, opts.setup && m.setup && typeof m.setup === 'object' ? m.setup : null);
  }
  send(conn, { t: 'error', msg: 'Unknown message ' + String(m.t).slice(0, 20) });
}

// ------------------------------------------------------------------ server
const conns = new Set();
const server = http.createServer(serveStatic);
server.on('upgrade', (req, socket) => {
  if (new URL(req.url, 'http://x').pathname !== '/ws') { socket.destroy(); return; }
  const conn = accept(req, socket);
  if (!conn) return;
  conns.add(conn);
  conn.on('message', (text) => onMessage(conn, text));
  conn.on('close', () => { conns.delete(conn); leave(conn); });
});
setInterval(() => {
  const now = Date.now();
  for (const c of conns) { if (now - c.lastSeen > IDLE_MS) c.close(1001); else c.ping(); }
}, PING_MS).unref();
server.listen(Number(opts.port), () => console.log(`co-op server on http://localhost:${opts.port} (WebSocket /ws)`));
