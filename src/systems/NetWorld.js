// An online game on this screen (GameScene with data.online; GameScene.net). The room (server/room.mjs, where the
// snapshot shapes and effect codes are listed) runs the simulation; NetWorld applies its snapshots to the scene's own
// entities, built with their normal constructors and given the room's ids, and never steps them.
//
// Time: every snapshot is stamped with the room's clock (tick × CONFIG.sim.step). The world is drawn CONFIG.net.interp
// s behind the newest one: positions interpolate between the samples on either side of that time, and everything
// else a snapshot carries for the world (new and gone things, HP, status, levels, effect events, telegraphs, zones)
// is applied when the drawn time reaches its stamp, so a hit's flash, number and sound land with the drawn projectile.
// The local player's own state (`me`: gold, cooldowns, tiers, items, open choices, private events) is written into
// scene.me's real objects on the same clock, so the HUD reads it as it does in a local game.

const NET_MODS = { hp: 1, dmg: 1, speed: 1, gold: 0 };   // puppets take their numbers from the snapshots
const NET_MOTION = { update: () => false };              // a hero's kit.motion while the room says it is busy (jump tag)
const NET_HASTE = { net: { bonus: 0.01, t: Infinity } };  // an attack-speed buff the overlay rings can see

class NetWorld {
  constructor(scene, net) {
    this.sc = scene;
    this.net = net;
    this.tracks = new Map();   // room id → { kind: 'u' | 'p', st (static row), first (first dynamic row), s: samples, gone }
    this.units = new Map();    // room id → Enemy / Boss / Ally / Summon
    this.projs = new Map();    // room id → Projectile
    this.builds = new Map();   // room id → Building
    this.heroTracks = scene.players.map(() => ({ s: [] }));
    this.heroIds = new Map();  // room hero id → Hero
    this.towers = null;        // room id → Tower (matched on the first snapshot)
    this.delayed = []; this.di = 0;   // [stamp, fn], run in order once the drawn time reaches the stamp
    this.clock = null;         // room time minus local time (s), smoothed
    this.zones = []; this.casts = [];
    this.zoneG = scene.add.graphics().setDepth(6);
    this.castG = scene.add.graphics().setDepth(8);
    this.hz = 0; this.hzN = 0; this.hzT = 0;   // snapshots per second (the top bar shows it)
    this.lost = null;          // s since the connection dropped, or null
    this.retryT = 0;
    this.dirty = false;        // a puppet left: filter the scene's lists
    this.rerollCost = 0;
    scene.me.picks.rerollCost = () => this.rerollCost;   // the room's price (it counts the re-rolls)
    this.out = { x: 0, y: 0, a: 0, vx: 0, vy: 0 };
    this.framed = false;       // the camera has been put on the local hero once
  }

  now() { return performance.now() / 1000; }
  drawnTime() { return this.clock == null ? -Infinity : this.now() + this.clock - CONFIG.net.interp; }
  later(t, fn) { this.delayed.push([t, fn]); }

  // ---------------------------------------------------------------- per frame
  update(dt) {
    this.net.update(dt);
    for (const m of this.net.take()) this.onMessage(m);
    const sc = this.sc;
    if (sc.ended) return;
    this.watchConnection(dt);
    if ((this.hzT += dt) >= 1) { this.hz = this.hzN / this.hzT; this.hzN = 0; this.hzT = 0; }

    const rt = this.drawnTime();
    while (this.di < this.delayed.length && this.delayed[this.di][0] <= rt) this.delayed[this.di++][1]();
    if (this.di > 256) { this.delayed = this.delayed.slice(this.di); this.di = 0; }
    if (this.dirty) {
      this.dirty = false;
      sc.enemies = sc.enemies.filter(e => e.alive);
      sc.allies = sc.allies.filter(a => a.alive);
      sc.projectiles = sc.projectiles.filter(p => p.alive);
    }

    sc.players.forEach((p, i) => this.drawHero(p.hero, this.heroTracks[i], rt, dt));
    for (const [id, u] of this.units) this.drawUnit(u, this.tracks.get(id), rt, dt);
    for (const [id, p] of this.projs) this.drawProjectile(p, this.tracks.get(id), rt, dt);
    const flashing = (s) => { if (s.alive && s.flashT > 0 && (s.flashT -= dt) <= 0) s.redraw(); };
    for (const b of sc.buildings) flashing(b);
    for (const t of sc.towers) flashing(t);
    flashing(sc.keep);
    sc.updateCorpses(dt);
    this.drawZones();

    // between snapshots: cooldowns and the wave timer run down here
    const h = sc.me.hero;
    for (const k of SKILL_KEYS) if (h.cooldowns[k] > 0) h.cooldowns[k] = Math.max(0, h.cooldowns[k] - dt);
    if (sc.waves.nextIn != null) sc.waves.nextIn = Math.max(0, sc.waves.nextIn - dt);
    if (h.respawnT > 0) h.respawnT -= dt;
  }

  // A drop: rejoin with the saved seat every rejoinEvery s; after rejoinFor s, give up.
  watchConnection(dt) {
    if (this.lost == null) return;
    this.lost += dt;
    if (this.lost > CONFIG.net.rejoinFor) { this.fail('Could not reconnect to the game'); return; }
    if (this.net.state === 'closed' && (this.retryT -= dt) <= 0) {
      this.retryT = CONFIG.net.rejoinEvery;
      if (!this.net.rejoin()) this.fail('Lost the connection to the game');
    }
  }

  // The game is gone for this browser: say why, then the lobby screen shows it.
  fail(msg) {
    const sc = this.sc;
    if (sc.ended) return;
    sc.ended = true;
    this.net.close();
    NetClient.clearSeat();
    sc.events.emit('netFailed', msg);
    sc.time.delayedCall(2500, () => {
      sc.scene.stop('UIScene');
      sc.scene.start('LobbyScene', { hero: sc.me.heroKey, skills: sc.me.loadout, error: msg });
    });
  }

  onMessage(m) {
    switch (m.t) {
      case 'snap': this.onSnap(m); break;
      case 'end': {
        this.net.close();
        NetClient.clearSeat();
        this.sc.showResults(Object.assign(m.results[m.you], { online: true }));
        break;
      }
      case 'closed': if (this.lost == null) { this.lost = 0; this.retryT = CONFIG.net.rejoinEvery; } break;
      case 'start': if (this.lost != null) { this.lost = null; this.sc.events.emit('notice', 'Reconnected'); } break;
      case 'error': this.fail(m.msg); break;
    }
  }

  // ---------------------------------------------------------------- snapshots
  onSnap(m) {
    const sc = this.sc, T = m.tick * CONFIG.sim.step, target = T - this.now();
    if (this.clock == null || target > this.clock + 0.25 || target < this.clock - 1) this.clock = target;   // first, or behind / far ahead
    else this.clock += (target - this.clock) * 0.1;
    this.hzN++;
    if (m.full) this.resetTables(m);
    if (!this.towers) this.towers = new Map(m.tw.map(r => r[0]).sort((a, b) => a - b).map((id, i) => [id, sc.towers[i]]));

    // units: static rows (new ones spawn at T), dynamic rows, then a held sample for every unit that did not move
    const moved = new Set();
    for (const st of m.us) {
      let t = this.tracks.get(st[0]);
      if (!t) { t = { kind: 'u', st, first: null, s: [], gone: false }; this.tracks.set(st[0], t); this.later(T, () => this.spawnUnit(st[0])); }
      else { t.st = st; this.later(T, () => { const u = this.units.get(st[0]); if (u) u.maxHp = st[3]; }); }
    }
    for (const r of m.u) {
      const t = this.tracks.get(r[0]);
      if (!t) continue;
      t.first = t.first || r;
      t.s.push([T, r[1], r[2], r[3] * Math.PI / 180]);
      moved.add(r[0]);
      this.later(T, () => this.applyUnit(r));
    }
    for (const [id, t] of this.tracks) if (t.kind === 'u' && !t.gone && !moved.has(id) && t.s.length) { const l = t.s[t.s.length - 1]; t.s.push([T, l[1], l[2], l[3]]); }
    for (const r of m.h) {
      this.heroTracks[r[0]].s.push([T, r[2], r[3], r[4] * Math.PI / 180]);
      this.later(T, () => this.applyHero(r));
    }
    this.later(T, () => {   // after the heroes: a level-up's offer reads the new level
      this.applyMe(m.me);
      for (const e of m.me.ev) this.replay(e);
    });

    // projectiles
    for (const st of m.ps) if (!this.tracks.has(st[0])) { this.tracks.set(st[0], { kind: 'p', st, first: null, s: [], gone: false }); this.later(T, () => this.spawnProjectile(st[0])); }
    for (const r of m.p) {
      const t = this.tracks.get(r[0]);
      if (!t) continue;
      t.first = t.first || r;
      t.s.push([T, r[1], r[2], r[3]]);
    }

    this.later(T, () => {
      sc.stats.time = m.time;
      this.applyKeep(m.k);
      this.applyWaves(m.w);
      for (const r of m.tw) this.applyTower(r);
      for (const r of m.b) this.applyBuilding(r);
      this.casts = m.c; this.zones = m.z;
    });
    for (const e of m.ev) this.later(T, () => this.replay(e));   // before the removals: a body falls ('d') before it goes

    for (const id of m.ug) { const t = this.tracks.get(id); if (t) t.gone = true; this.later(T, () => this.removeUnit(id)); }
    for (const id of m.pg) {
      const t = this.tracks.get(id);
      if (!t) continue;
      t.gone = true;
      const s = t.s, a = s[s.length - 2], b = s[s.length - 1];   // carry it on to where it was hitting
      if (a && b && b[0] > a[0]) { const k = (T - b[0]) / (b[0] - a[0]); s.push([T, b[1] + (b[1] - a[1]) * k, b[2] + (b[2] - a[2]) * k, b[3]]); }
      this.later(T, () => this.removeProjectile(id));
    }
    for (const id of m.bg) this.later(T, () => this.removeBuilding(id));
  }

  // A full snapshot restarts the tables (a rejoin, or a dropped message): what it doesn't list is gone.
  resetTables(m) {
    const units = new Set(m.us.map(r => r[0])), projs = new Set(m.ps.map(r => r[0])), builds = new Set(m.b.map(r => r[0]));
    for (const [id, t] of this.tracks) if (!(t.kind === 'u' ? units : projs).has(id)) { t.kind === 'u' ? this.removeUnit(id) : this.removeProjectile(id); }
    for (const id of this.builds.keys()) if (!builds.has(id)) this.removeBuilding(id);
  }

  // The local player's private state, written where the HUD reads it.
  applyMe(me) {
    const p = this.sc.me, h = p.hero;
    p.economy.gold = me.g;
    h.kills = me.k;
    let restat = false;
    SKILL_KEYS.forEach((k, i) => {
      h.cooldowns[k] = me.cd[i]; h.cdMax[k] = me.cm[i] || 1;
      if (h.skillTiers[k] !== me.tr[i]) { h.skillTiers[k] = me.tr[i]; restat = true; }
    });
    if (JSON.stringify(h.itemLevels) !== JSON.stringify(me.it)) { h.itemLevels = me.it; restat = true; }
    if (restat) { const hp = h.hp, maxHp = h.maxHp; h.recalcStats(); h.hp = hp; h.maxHp = maxHp; }   // HP stays the room's
    p.picks.choices = me.ic; p.picks.pending = me.ip; this.rerollCost = me.rc;
    p.ascension.choices = me.ac; p.ascension.pending = me.ap;
  }

  // ---------------------------------------------------------------- puppets
  spawnUnit(id) {
    const t = this.tracks.get(id), sc = this.sc;
    if (!t || !t.first || this.units.has(id)) return;
    const [, side, kind, maxHp, owner, radius, look] = t.st, d = t.first, x = d[1], y = d[2];
    let u = null;
    if (side === 0) {
      if (CONFIG.bosses[kind]) u = new Boss(sc, kind, x, y, NET_MODS);
      else if (CONFIG.enemies[kind]) u = new Enemy(sc, kind, x, y, NET_MODS);
    } else if (owner) {
      const h = this.heroIds.get(owner);
      if (h) {
        const { every, ...spec } = look;   // `every` here is its attack interval, not a periodic action
        u = new Summon(sc, h.kit, Object.assign({ def: CONFIG.skills[h.heroKey][kind] || { name: 'Summon' }, x, y, radius, hp: maxHp, life: 0 }, spec, { interval: () => every || 1 }));
        u.inspectNote = null;   // its time left is the room's
      }
    } else if (CONFIG.allies[kind]) u = new Ally(sc, kind, x, y, sc.keep.level, null);
    if (!u) return;
    u.id = id; u.maxHp = maxHp; u.hp = d[4]; u.facing = d[3] * Math.PI / 180; u.atkN = d[6];
    this.setFlags(u, d[5]);
    (side === 0 ? sc.enemies : sc.allies).push(u);
    this.units.set(id, u);
  }

  applyUnit(r) {
    const u = this.units.get(r[0]);
    if (!u) return;
    if (r[4] < u.hp) u.flash();
    u.hp = r[4];
    this.setFlags(u, r[5]);
    if (r[6] !== u.atkN) {
      u.atkN = r[6];
      u.playAttack();
      if (u.sprite) u.sprite.attack(SpriteBank.attackTiming(u.heroKey, u.spec.interval(), 0), true);   // a Mirror Image
    }
  }

  removeUnit(id) {
    const u = this.units.get(id), sc = this.sc;
    this.tracks.delete(id);
    if (!u) return;
    this.units.delete(id);
    if (u.sprite) { u.sprite.destroy(); u.sprite = null; }   // a Mirror Image's HeroSprite
    u.destroy();
    this.dirty = true;
    if (sc.inspectTarget === u) { sc.inspectTarget = null; sc.events.emit('selectionChanged'); }
  }

  spawnProjectile(id) {
    const t = this.tracks.get(id), sc = this.sc;
    if (!t || !t.first || this.projs.has(id)) return;
    const [, kind, sprite, color, radius, crit] = t.st, d = t.first;
    const p = new Projectile(sc, { x: d[1], y: d[2], kind, sprite: sprite || undefined, color, radius, crit: !!crit, launchHeight: d[3] });
    p.id = id;
    sc.projectiles.push(p);
    this.projs.set(id, p);
  }

  removeProjectile(id) {
    const p = this.projs.get(id);
    this.tracks.delete(id);
    if (!p) return;
    this.projs.delete(id);
    p.destroy();
    this.dirty = true;
  }

  // [pid, heroId, x, y, facing, hp, maxHp, flags, level, alive, respawnT, atkN]
  applyHero(r) {
    const h = this.sc.players[r[0]].hero, [, id, , , , hp, maxHp, f, level, alive, respawnT, atkN] = r;
    if (h.id !== id) { h.id = id; this.heroIds.set(id, h); }
    if (level !== h.level) { const keep = h.hp; h.level = level; h.recalcStats(); h.hp = keep; }
    if (hp < h.hp && alive && h.alive) {
      h.flash();
      if (h.sprite && h.hp - hp >= maxHp * CONFIG.view.heroSprite.hitPct) h.sprite.hurt();
    }
    h.maxHp = maxHp; h.hp = hp; h.respawnT = respawnT;
    this.setFlags(h, f);
    h.shieldHp = f & 1024 ? 1 : 0;
    h.wardHp = h.wardT = f & 2048 ? 1 : 0;
    h.kit.motion = f & 4096 ? NET_MOTION : null;
    const windup = !!(f & 8192);
    if (h.sprite && windup && !h.netWindup) h.sprite.attack(h.attackTiming());   // the swing starts
    h.netWindup = windup;
    if (h.atkN === undefined) h.atkN = atkN;
    else if (atkN !== h.atkN) {   // the hit: a shot fired with no wind-up (Rapid Fire) starts on the impact frame
      h.atkN = atkN;
      if (h.sprite && !h.sprite.playing('attack')) h.sprite.attack(h.attackTiming(), true);
    }
    if (!alive && h.alive) {
      h.alive = false; h.order = null;
      if (h === this.sc.me.hero) h.aiming = null;
      h.gfx.setVisible(false);
      if (h.sprite) h.sprite.die();
    } else if (alive && !h.alive) {
      h.alive = true;
      h.gfx.setVisible(true);
      if (h.sprite) h.sprite.reset();
    }
  }

  // Status bits (server/room.mjs flags) as the status fields the overlays, tints and the inspect panel read.
  setFlags(u, f) {
    const s = u.status, look = s.frozen + '' + (s.polyT > 0);
    s.stunT = f & 1 ? 1 : 0; s.slowT = f & 2 ? 1 : 0; s.frozen = !!(f & 4); s.polyT = f & 8 ? 1 : 0;
    s.tauntT = f & 16 ? 1 : 0; s.hasteT = f & 32 ? 1 : 0; s.atkBuffs = f & 32 ? NET_HASTE : {};
    s.armorT = f & 64 ? 1 : 0; s.vulnT = f & 256 ? 1 : 0;
    u.invulnerable = !!(f & 128);
    if (f & 512 && !u.enraged) { u.enraged = true; if (u.label) u.label.setColor('#ff8a5c'); }
    if (look !== s.frozen + '' + (s.polyT > 0)) u.redraw();
  }

  // [id, hp, maxHp, level, maxLevel, shielded]
  applyKeep(k) {
    const keep = this.sc.keep;
    keep.id = k[0];
    if (k[1] < keep.hp) { keep.flashT = 0.1; keep.redraw(true); }
    keep.hp = k[1]; keep.maxHp = k[2]; keep.invulnerable = !!k[5];
    if (k[3] !== keep.level) { keep.level = k[3]; keep.redraw(); }
  }

  // [wave, next in (-1: on), enemies, enraged, next wave (0: none), its bosses, spawning lanes (bits)]
  applyWaves(w) {
    const wv = this.sc.waves;
    wv.wave = w[0];
    wv.nextIn = w[1] < 0 ? null : w[1];
    wv.next = w[4] ? { n: w[4], bossList: new Array(w[5]).fill(null) } : null;
    wv.queues.forEach((q, i) => { q.items = (w[6] >> i) & 1 ? [null] : []; });
  }

  // [id, hp (0: fallen), maxHp]
  applyTower(r) {
    const t = this.towers.get(r[0]);
    if (!t || !t.alive) return;
    t.id = r[0];
    if (r[1] <= 0) {   // its fall's effects and notice come as events
      t.alive = false;
      if (t.gfx) { t.gfx.destroy(); t.gfx = null; }
      if (t.img) { t.img.destroy(); t.img = null; }
      return;
    }
    if (r[1] < t.hp) t.onDamaged();
    t.hp = r[1]; t.maxHp = r[2];
  }

  // [id, type, tx, ty, level, hp, maxHp, owner]
  applyBuilding(r) {
    const sc = this.sc;
    let b = this.builds.get(r[0]);
    if (!b) {
      b = new Building(sc, r[1], r[2], r[3], sc.players[r[7]]);
      b.id = r[0]; b.hp = r[5];
      this.builds.set(r[0], b);
      sc.addBuilding(b);
    }
    if (r[4] !== b.level) { b.level = r[4]; b.invested = Building.costFor(b.type, b.level); b.redraw(); }
    if (r[5] < b.hp) b.onDamaged();
    b.hp = r[5]; b.maxHp = r[6];
  }

  removeBuilding(id) {
    const b = this.builds.get(id);
    if (!b) return;
    this.builds.delete(id);
    this.sc.removeBuilding(b);
  }

  // ---------------------------------------------------------------- drawing
  // Position at drawn time `rt` from a track's samples ([t, x, y, a]), into this.out; false before the first sample.
  sample(track, rt) {
    const s = track.s, o = this.out;
    if (!s.length) return false;
    while (s.length > 2 && s[1][0] <= rt) s.shift();
    const a = s[0], b = s[1];
    if (!b || rt <= a[0] || b[0] <= a[0]) { o.x = a[1]; o.y = a[2]; o.a = a[3]; o.vx = 0; o.vy = 0; return rt >= a[0]; }
    const k = Math.min(1, (rt - a[0]) / (b[0] - a[0])), span = b[0] - a[0];
    o.x = a[1] + (b[1] - a[1]) * k; o.y = a[2] + (b[2] - a[2]) * k; o.a = k < 0.5 ? a[3] : b[3];
    o.vx = k < 1 ? (b[1] - a[1]) / span : 0; o.vy = k < 1 ? (b[2] - a[2]) / span : 0;
    return true;
  }

  drawHero(h, track, rt, dt) {
    if (track.s.length) { this.sample(track, rt); const o = this.out; h.x = o.x; h.y = o.y; h.facing = o.a; h.vx = o.vx; h.vy = o.vy; }
    if (!this.framed && h === this.sc.me.hero && track.s.length) {   // a rejoin finds the hero wherever it was left
      this.framed = true;
      const v = this.sc.view();
      if (h.x < v.x || h.x > v.x + v.w || h.y < v.y || h.y > v.y + v.h) this.sc.jumpCameraTo(h.x, h.y);
    }
    if (h.sprite && !h.stunned) h.sprite.update(dt);   // dead too: its death plays out
    if (h.flashT > 0 && (h.flashT -= dt) <= 0) h.redraw();
    const o = h.order;   // the local order marker (predict) ends where the hero arrives or the target falls
    if (o && (!h.alive || (o.target ? !o.target.alive : Math.hypot(o.x - h.x, o.y - h.y) < 12))) h.order = null;
    h.syncGfx();
  }

  drawUnit(u, track, rt, dt) {
    if (!track || !u.alive) return;
    this.sample(track, rt);
    const o = this.out;
    u.x = o.x; u.y = o.y; u.facing = o.a; u.vx = o.vx; u.vy = o.vy;
    u.animate(dt);
    if (u.sprite && !u.stunned) u.sprite.update(dt);
    if (u.flashT > 0 && (u.flashT -= dt) <= 0) u.redraw();
    u.syncGfx();
  }

  drawProjectile(p, track, rt, dt) {
    if (!track || !p.gfx) return;
    const seen = this.sample(track, rt), o = this.out;
    p.x = o.x; p.y = o.y; p.height = o.a;
    if (o.vx || o.vy) p.gfx.setRotation(Math.atan2(o.vy, o.vx));
    p.gfx.setVisible(seen);
    p.animate(dt);
    p.place();
  }

  // Skill zones (`z`, in their skill's colour) and boss telegraphs (`c`).
  drawZones() {
    const g = this.zoneG, cg = this.castG;
    g.clear(); cg.clear();
    for (const [hid, x, y, r, skill] of this.zones) {
      const h = this.heroIds.get(hid), def = h && skill && CONFIG.skills[h.heroKey][skill], c = def ? def.icon[1] : h ? h.color : 0xffffff;
      g.fillStyle(c, 0.14); g.fillCircle(x, y, r);
      g.lineStyle(2, c, 0.55); g.strokeCircle(x, y, r);
    }
    for (const c of this.casts) {
      if (c[1] === 'c') drawCircleTelegraph(cg, c[2], c[3], c[4], c[5], c[6] || 0xff3030);
      else drawBeam(cg, c[2], c[3], c[4], c[5], c[6] * 2, c[8] || 0xff5030, 0.12 + 0.2 * c[7]);
    }
  }

  // ---------------------------------------------------------------- effects
  // One recorded effect (codes: server/room.mjs) through Feel, Sfx and the scene's events.
  replay(e) {
    const a = e.slice(1).map(v => (v === null ? undefined : v)), sc = this.sc;
    switch (e[0]) {
      case 'b': Feel.burst(...a); break;
      case 'n': Feel.damageNumber(...a); break;
      case 'f': Feel.floatText(...a); break;
      case 'k': Feel.shake(...a); break;
      case 'r': Feel.ring(...a); break;
      case 'l': Feel.bolt(this.point(a[0]), this.point(a[1]), a[2], a[3]); break;
      case 'a': Feel.arc(...a); break;
      case 'i': Feel.afterimage(...a); break;
      case 'x': Feel.flashRect(...a); break;
      case 'g': { const h = this.heroIds.get(a[0]); if (h && h.alive) h.afterimage(a[1], a[2], a[3], a[4]); break; }
      case 'p': sc.ping(a[0], a[1], a[2]); break;
      case 'd': { const u = this.units.get(a[0]); if (u) u.leaveCorpse(); break; }
      case 's': Sfx.play(a[0]); break;
      case 'e': this.sceneEvent(a[0], a.slice(1)); break;
      // 'h' (hitstop) is the room's own pause; the screen draws on
    }
  }

  // A unit id, or an [x, y] point, as something Feel.bolt can draw to.
  point(v) {
    if (Array.isArray(v)) return { x: v[0], y: v[1], height: 0 };
    return this.units.get(v) || this.heroIds.get(v) || { x: 0, y: 0, height: 0 };
  }

  // A scene event with its ids turned back into this screen's objects (server/room.mjs eventTable).
  sceneEvent(name, a) {
    const sc = this.sc, ev = sc.events, me = sc.me, P = (id) => sc.players[id];
    switch (name) {
      case 'waveStart': ev.emit(name, a[0], { count: a[1], bossList: a[2].map(([type, lane]) => ({ type, lane })) }); break;
      case 'levelUp': if (P(a[1])) ev.emit(name, a[0], P(a[1])); break;
      case 'heroDied': case 'heroRespawn': if (P(a[0])) ev.emit(name, P(a[0]).hero); break;
      case 'skillCast': {
        const h = P(a[1]) && P(a[1]).hero;
        if (!h) break;
        if (h.sprite) h.sprite.cast(h.skillDef(a[0]));
        ev.emit(name, a[0], h);
        break;
      }
      case 'skillReady': case 'skillDenied': ev.emit(name, a[0], me.hero); break;
      case 'skillAscended': ev.emit(name, a[0], a[1], me); break;
      case 'itemChoices': case 'ascensionChoices': ev.emit(name, a[0], me); break;
      case 'inventoryChanged': ev.emit(name, me); break;
      case 'goldChanged': ev.emit(name, a[0], a[1], me); break;
      case 'towerLost': ev.emit(name, this.towers.get(a[0])); break;
      case 'buildingLost': ev.emit(name, this.builds.get(a[0]) || null); break;
      case 'buildingsChanged': break;   // addBuilding / removeBuilding here say it
      default: ev.emit(name, ...a);     // notice, waveCleared, keepHit, keepUpgraded
    }
  }

  // The local player's order marker until the room's snapshots catch up (GameScene.act).
  predict(cmd) {
    const h = this.sc.me.hero;
    if (cmd.c === 'move' || cmd.c === 'attackMove') {
      const d = this.sc.walkTarget(cmd.x, cmd.y);
      h.order = { type: cmd.c === 'move' ? 'move' : 'amove', x: d.x, y: d.y };
    } else if (cmd.c === 'attack') {
      const t = this.units.get(cmd.id);
      h.order = t ? { type: 'attack', target: t } : null;
    } else if (cmd.c === 'stop' || cmd.c === 'cast') h.order = null;
  }

  // What the top bar shows: snapshots per second, round trip, and how long the connection has been lost.
  status() { return { hz: this.hz, rtt: this.net.rtt, lost: this.lost }; }
}
