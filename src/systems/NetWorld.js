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
    this.delayed = []; this.nextDelayed = 0;   // [stamp, fn], run in order once the drawn time reaches the stamp
    this.clock = null;         // room time minus local time (s), smoothed
    this.zones = []; this.casts = [];
    this.zoneG = scene.add.graphics().setDepth(CONFIG.view.area.depth);
    this.standG = scene.add.graphics().setDepth(21);   // zones that rise off the ground
    this.castG = scene.add.graphics().setDepth(8);
    this.hz = 0; this.hzN = 0; this.hzT = 0;   // snapshots per second (the top bar shows it)
    this.lost = null;          // s since the connection dropped, or null
    this.retryT = 0;
    this.dirty = false;        // a puppet left: filter the scene's lists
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
    const due = this.delayed;
    while (this.nextDelayed < due.length && due[this.nextDelayed][0] <= rt) due[this.nextDelayed++][1]();
    if (this.nextDelayed > 256) { this.delayed = due.slice(this.nextDelayed); this.nextDelayed = 0; }   // drop the run ones now and then
    if (this.dirty) {
      this.dirty = false;
      sc.enemies = sc.enemies.filter(e => e.alive);
      sc.allies = sc.allies.filter(a => a.alive);
      sc.projectiles = sc.projectiles.filter(p => p.alive);
    }

    sc.players.forEach((p, i) => this.drawHero(p.hero, this.heroTracks[i], rt, dt));
    for (const [id, u] of this.units) this.drawUnit(u, this.tracks.get(id), rt, dt);
    for (const [id, p] of this.projs) this.drawProjectile(p, this.tracks.get(id), rt, dt);
    Combat.rebuildEnemies(); Combat.rebuildPlayers();   // the client never steps: keep picking queries current
    const animate = (s) => {
      if (s.alive && s.flashT > 0 && (s.flashT -= dt) <= 0) s.redraw();
      if (s.body) s.body.update(dt);
    };
    for (const b of sc.buildings) animate(b);
    for (const t of sc.towers) animate(t);
    animate(sc.keep);
    sc.updateCorpses(dt);
    this.drawZones();

    // between snapshots: cooldowns and the wave timer run down here
    const h = sc.me.hero;
    for (const k of SKILL_KEYS) if (h.cooldowns[k] > 0) h.cooldowns[k] = Math.max(0, h.cooldowns[k] - dt);
    if (h.jetCd > 0) h.jetCd = Math.max(0, h.jetCd - dt);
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
    sc.time.delayedCall(CONFIG.net.failShow * 1000, () => {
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
        if (!m.won || this.sc.waves.endless) this.sc.keep.leaveCorpse();   // it fell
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
    const sc = this.sc, N = CONFIG.net, T = m.tick * CONFIG.sim.step, target = T - this.now();
    if (this.clock == null || target > this.clock + N.clockJump || target < this.clock - N.clockBehind) this.clock = target;   // first, or far off
    else this.clock += (target - this.clock) * N.clockEase;
    this.hzN++;
    if (m.full && this.delayed) this.delayed = this.delayed.filter(d => d.t >= T);
    if (!this.towers) this.towers = new Map(m.tw.map(r => r[0]).sort((a, b) => a - b).map((id, i) => [id, sc.towers[i]]));

    // Batch all snapshot mutations into one delayed callback at T (avoids thousands of closures/s on heavy waves).
    const spawnUnits = [], updateUnits = [], applyUnits = [], spawnProjs = [];
    const moved = new Set();
    for (const st of m.us) {
      let t = this.tracks.get(st[0]);
      if (!t) { t = { kind: 'u', st, first: null, s: [], gone: false }; this.tracks.set(st[0], t); spawnUnits.push(st[0]); }
      else { t.st = st; updateUnits.push(st); }
    }
    for (const r of m.u) {
      const t = this.tracks.get(r[0]);
      if (!t) continue;
      t.first = t.first || r;
      t.s.push([T, r[1], r[2], r[3] * Math.PI / 180]);
      moved.add(r[0]);
      applyUnits.push(r);
    }
    for (const [id, t] of this.tracks) if (t.kind === 'u' && !t.gone && !moved.has(id) && t.s.length) { const l = t.s[t.s.length - 1]; t.s.push([T, l[1], l[2], l[3]]); }
    for (const r of m.h) {
      this.heroTracks[r[0]].s.push([T, r[2], r[3], r[4] * Math.PI / 180]);
    }
    for (const st of m.ps) if (!this.tracks.has(st[0])) { this.tracks.set(st[0], { kind: 'p', st, first: null, s: [], gone: false }); spawnProjs.push(st[0]); }
    for (const r of m.p) {
      const t = this.tracks.get(r[0]);
      if (!t) continue;
      t.first = t.first || r;
      t.s.push([T, r[1], r[2], r[3]]);
    }
    for (const id of m.ug) { const t = this.tracks.get(id); if (t) t.gone = true; }
    for (const id of m.pg) {
      const t = this.tracks.get(id);
      if (!t) continue;
      t.gone = true;
      const s = t.s, a = s[s.length - 2], b = s[s.length - 1];   // carry it on to where it was hitting
      if (a && b && b[0] > a[0]) { const k = (T - b[0]) / (b[0] - a[0]); s.push([T, b[1] + (b[1] - a[1]) * k, b[2] + (b[2] - a[2]) * k, b[3]]); }
    }
    this.later(T, () => {
      if (m.full) this.resetTables(m);
      for (let i = 0; i < spawnUnits.length; i++) this.spawnUnit(spawnUnits[i]);
      for (let i = 0; i < updateUnits.length; i++) {
        const st = updateUnits[i], u = this.units.get(st[0]);
        if (u) { u.maxHp = st[3]; if (u.isCreep) u.rate = st[7]; if (st[6]) { u.netDamage = st[6].damage; u.netEvery = st[6].every; } }
      }
      for (let i = 0; i < applyUnits.length; i++) this.applyUnit(applyUnits[i]);
      for (let i = 0; i < m.h.length; i++) this.applyHero(m.h[i]);
      this.applyMe(m.me);
      for (let i = 0; i < m.me.ev.length; i++) this.replay(m.me.ev[i]);
      for (let i = 0; i < spawnProjs.length; i++) this.spawnProjectile(spawnProjs[i]);
      sc.stats.time = m.time;
      this.applyKeep(m.k);
      this.applyWaves(m.w);
      if (sc.mapEvents && m.evObj !== undefined) sc.mapEvents.applyNet(m.evObj);
      if (m.end) { sc.waves.endless = !!m.end[0]; sc.victoryPending = !!m.end[1]; }
      for (let i = 0; i < m.tw.length; i++) this.applyTower(m.tw[i], m.full);
      for (let i = 0; i < m.b.length; i++) this.applyBuilding(m.b[i]);
      for (const u of sc.enemies) if (u.netPose) u.netPose = null;
      for (const [id, name, k] of m.po || []) { const u = this.units.get(id); if (u) u.netPose = [name, k]; }
      this.casts = m.c; this.zones = m.z;
      for (let i = 0; i < m.ev.length; i++) this.replay(m.ev[i]);   // before removals: body falls ('d') before removal
      Feel.owner = null;
      for (let i = 0; i < m.ug.length; i++) this.removeUnit(m.ug[i]);
      for (let i = 0; i < m.pg.length; i++) this.removeProjectile(m.pg[i]);
      for (let i = 0; i < m.bg.length; i++) this.removeBuilding(m.bg[i]);
    });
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
    SKILL_KEYS.forEach((k, i) => { h.cooldowns[k] = me.cd[i]; h.cdMax[k] = me.cm[i] || 1; });
    if (me.jc != null) h.jetCd = me.jc;
    h.netSkillLabels = me.sl || null;
    h.syncBuild(h.level, me.tr, me.it, me.rl);
    p.picks.choices = me.ic; p.picks.pending = me.ip; p.picks.rerolls = me.rr; p.picks.freeRerolls = me.fr || 0;
    p.ascension.choices = me.ac; p.ascension.pending = me.ap;
    if (p.relics) { p.relics.choices = me.rlc || null; p.relics.pending = me.rlp || 0; }
  }

  // ---------------------------------------------------------------- puppets
  spawnUnit(id) {
    const t = this.tracks.get(id), sc = this.sc;
    if (!t || !t.first || this.units.has(id)) return;
    const [, side, kind, maxHp, owner, radius, look, rate] = t.st, d = t.first, x = d[1], y = d[2];
    let u = null;
    if (side === 0) {
      if (CONFIG.bosses[kind]) { u = new Boss(sc, kind, x, y, NET_MODS); }
      else if (CONFIG.enemies[kind]) {
        u = new Enemy(sc, kind, x, y, NET_MODS);
        if (look && look.elite) u.makeElite(look.elite, !!look.lt);   // the look; HP and radius are the room's below
        u.rate = rate;   // with the wave's modifier: Unit.strikePose times wind-ups by it
      }
      if (u && NetPose.sent(u)) u.netPose = null;   // the room says what its body does
    } else if (owner) {
      const h = this.heroIds.get(owner);
      if (h) {
        const { every, ...spec } = look;   // `every` here is its attack interval, not a periodic action
        u = new Summon(sc, h.kit, Object.assign({ def: CONFIG.skills[h.heroKey][kind] || { name: 'Summon' }, x, y, radius, hp: maxHp, life: 0 }, spec, { interval: () => u.netEvery || 1, damage: () => u.netDamage }));
        u.netDamage = spec.damage; u.netEvery = every;   // the room's live values, updated with the static row
        u.inspectNote = null;   // its time left is the room's
      }
    } else if (CONFIG.allies[kind]) { u = new Ally(sc, kind, x, y, sc.keep.level, null); u.rate = rate; }   // rate: with its attack-speed buffs, updated with the static row
    if (!u) return;
    u.atkCd = -1;   // no hit seen yet
    u.id = id; u.maxHp = maxHp; u.hp = d[4]; u.radius = radius; u.facing = d[3] * Math.PI / 180; u.atkN = d[6];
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
      if (u.rate) u.atkCd = 1 / u.rate;   // Unit.strikePose winds the next one up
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
    const [, kind, color, radius, owner] = t.st, d = t.first;
    const p = new Projectile(sc, { x: d[1], y: d[2], kind, color, radius, owner, launchHeight: d[3] });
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
    if (this.heroIds.get(id) !== h) { h.id = id; this.heroIds.set(id, h); }
    h.syncBuild(level);
    if (hp < h.hp && alive && h.alive) {
      h.flash();
      if (h.sprite && h.hp - hp >= maxHp * CONFIG.view.heroSprite.hitPct) h.sprite.hurt();
    }
    h.maxHp = maxHp; h.hp = hp; h.respawnT = respawnT;
    this.setFlags(h, f);
    const F = NetFlags;
    h.shieldHp = f & F.SHIELD ? 1 : 0;
    h.wardHp = h.wardT = f & F.WARD ? 1 : 0;
    h.baseHealing = !!(f & F.BASE_HEAL);
    h.kit.motion = f & F.BUSY ? NET_MOTION : null;
    const jet = !!(f & F.JET);
    h.jetT = jet ? 1 : 0;   // the client's "airborne" flag (the room runs the flight)
    if (jet !== h.netJet) {
      h.netJet = jet;
      h.setAir(jet ? CONFIG.jetpack.lift : 0, 1);
      if (h === this.sc.me.hero) {
        if (jet) Sfx.startLoop('jet_' + h.id, 'jetpackLoop', { vol: CONFIG.audio.jetpackLoopVol });
        else Sfx.stopLoop('jet_' + h.id);
      }
    }
    const windup = !!(f & F.WINDUP);
    if (h.sprite && windup && !h.netWindup) h.sprite.attack(h.attackTiming());   // the swing starts
    h.netWindup = windup;
    if (h.atkN === undefined) h.atkN = atkN;
    else if (atkN !== h.atkN) {   // the hit: a shot fired with no wind-up (Rapid Fire) starts on the impact frame
      h.atkN = atkN;
      if (h.sprite) h.sprite.impact(h.attackTiming());
    }
    if (!alive && h.alive) {
      h.alive = false; h.order = null;
      if (h === this.sc.me.hero) { h.aiming = null; Sfx.stopLoop('jet_' + h.id); }
      h.gfx.setVisible(false);
      if (h.sprite) h.sprite.die();
      Feel.mechExplosion(h.x, h.y, h.color, { hitstop: false });
      Sfx.play('heroDeath');
    } else if (alive && !h.alive) {
      h.alive = true;
      h.gfx.setVisible(true);
      if (h.sprite) h.sprite.reset();
    }
  }

  // Status bits (NetFlags) as the status fields the overlays, tints and the inspect panel read.
  setFlags(u, f) {
    const s = u.status, F = NetFlags, bodyKey = () => s.frozen + '' + (s.polyT > 0), before = bodyKey();   // frozen/polymorph change the body
    s.stunT = f & F.STUN ? 1 : 0; s.slowT = f & F.SLOW ? 1 : 0; s.frozen = !!(f & F.FROZEN); s.polyT = f & F.POLY ? 1 : 0;
    s.tauntT = f & F.TAUNT ? 1 : 0; s.hasteT = f & F.HASTE ? 1 : 0; s.atkBuffs = f & F.HASTE ? NET_HASTE : {};
    s.armorT = f & F.ARMOR ? 1 : 0; s.vulnT = f & F.VULNERABLE ? 1 : 0;
    u.invulnerable = !!(f & F.INVULNERABLE);
    if (u.elite) u.shieldHp = f & F.SHIELD ? 1 : 0;   // a Shielded elite's ring
    if (f & F.ENRAGED && !u.enraged) { u.enraged = true; if (u.label) u.label.setColor('#ff8a5c'); }
    if (before !== bodyKey()) u.redraw();
  }

  // [id, hp, maxHp, level, maxLevel, shielded]
  applyKeep(k) {
    const keep = this.sc.keep;
    keep.id = k[0];
    if (k[1] < keep.hp) { keep.flashT = 0.1; keep.redraw(true); }
    keep.hp = k[1]; keep.maxHp = k[2]; keep.invulnerable = !!k[5];
    if (k[3] !== keep.level) { keep.level = k[3]; keep.redraw(); }
  }

  // [wave, next in (-1: on), enemies, enraged, next wave (0: none), its bosses, spawning lanes (bits), modifier (0: none)]
  applyWaves(w) {
    const wv = this.sc.waves;
    wv.wave = w[0];
    wv.nextIn = w[1] < 0 ? null : w[1];
    wv.enraged = !!w[3];
    wv.modifier = w[7] || null;
    wv.next = w[4] ? { n: w[4], bossList: new Array(w[5]).fill(null) } : null;
    wv.queues.forEach((q, i) => { q.items = (w[6] >> i) & 1 ? [null] : []; });
  }

  // [id, hp (0: fallen), maxHp]; full: from a full snapshot (a join or rejoin), where a fallen one fell long ago
  applyTower(r, full) {
    const t = this.towers.get(r[0]);
    if (!t || !t.alive) return;
    t.id = r[0];
    if (r[1] <= 0) {   // its fall's effects and notice come as events
      if (!full) t.leaveCorpse();
      t.destroy();
      return;
    }
    if (r[1] < t.hp) t.onDamaged();
    t.hp = r[1]; t.maxHp = r[2];
  }

  // [id, type, tx, ty, level, hp, maxHp, owner, spec]
  applyBuilding(r) {
    const sc = this.sc;
    let b = this.builds.get(r[0]);
    if (!b) {
      b = new Building(sc, r[1], r[2], r[3], sc.players[r[7]]);
      b.id = r[0]; b.hp = r[5];
      this.builds.set(r[0], b);
      sc.addBuilding(b);
    }
    const changed = b.level !== r[4] || (b.spec || null) !== (r[8] || null);
    b.setLevel(r[4], r[8] || null);
    if (changed && sc.build.selected === b) sc.events.emit('selectionChanged');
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
    if (h.sprite && (!h.alive || !h.stunned)) h.sprite.update(dt);   // a dead hero keeps its stun flag, but its death plays out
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
    if (u.atkCd > -1) u.atkCd -= dt;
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
    p.place();
  }

  // Skill and boss zones (`z`, by look), then boss telegraphs and burning beams (`c`).
  drawZones() {
    const g = this.zoneG, sg = this.standG, cg = this.castG, t = this.sc.stats.time;
    g.clear(); sg.clear(); cg.clear();
    for (const [look, owner, a, b, c, d, thick] of this.zones) {
      const foe = owner < 0;
      const z = thick ? { look, foe, x1: a, y1: b, x2: c, y2: d, thick } : { look, foe, x: a, y: b, r: c, off: d };
      ZoneFx.draw(ZoneFx.looks[look].stand ? sg : g, z, t, foe ? 1 : ZoneFx.opacity(owner), foe ? null : owner);
    }
    for (const [, kind, x, y, ...v] of this.casts) {
      if (kind === 'c') Area.circle(cg, true, x, y, v[0], { prog: v[1] });
      else if (kind === 's') Area.safeZones(cg, x, y, v[0], v[1], this.safesOf(v[2]));
      else if (kind === 'h') continue;   // an elite about to blow up: its ring came as an effect
      else if (kind === 'b') Area.ray(cg, true, x, y, v[0], v[1], v[2] * 2, t);
      else if (kind === 'w') Area.sweep(cg, true, x, y, v[0], v[4], v[5], v[1], v[3]);
      else Area.beam(cg, kind !== 'g', x, y, v[0], v[1], v[2] * 2, { prog: v[3] });
    }
  }

  // A pending blow or a burning beam covers (x, y) (GameScene.threatened).
  dangerAt(x, y, pad) {
    return this.casts.some(([, kind, zx, zy, ...v]) => {
      if (kind === 'c' || kind === 'h') return Boss.shapeHit({ kind: 'circle', x: zx, y: zy, r: v[0] }, x, y, pad);
      if (kind === 'g') return false;   // the tide's safe gap
      if (kind === 'w') return Boss.shapeHit({ kind: 'wedge', x: zx, y: zy, a: v[0], len: v[1], w: v[2], arc: v[4] }, x, y, pad);
      if (kind === 'l' || kind === 'b') return Boss.shapeHit({ kind: 'line', x: zx, y: zy, a: v[0], len: v[1], w: v[2] }, x, y, pad);
      return Boss.shapeHit({ kind: 'safeZone', x: zx, y: zy, r: v[0], safes: this.safesOf(v[2]) }, x, y, pad);
    });
  }

  safesOf(flat) {
    const safes = [];
    for (let i = 0; i + 2 < flat.length; i += 3) safes.push({ x: flat[i], y: flat[i + 1], r: flat[i + 2] });
    return safes;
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
      case 'z': Feel.laser(this.heroIds.get(a[0]) || this.units.get(a[0]), this.units.get(a[1]), a[2], a[3], a[4]); break;
      case 'a': Feel.arc(...a); break;
      case 'o': Feel.blast(...a); break;
      case 'm': Feel.meteor(...a); break;
      case 'v': Feel.whirl(this.heroIds.get(a[0]), a[1], a[2], a[3]); break;
      case 'w': Feel.slash(this.heroIds.get(a[0]), a[1], a[2], a[3], a[4]); break;
      case 'i': Feel.afterimage(...a); break;
      case 'x': Feel.flashRect(...a); break;
      case 'g': { const h = this.heroIds.get(a[0]); if (h && h.alive) h.afterimage(a[1], a[2], a[3], a[4]); break; }
      case 'p': sc.ping(a[0], a[1], a[2]); break;
      case 'd': { const u = this.units.get(a[0]) || this.builds.get(a[0]); if (u) u.leaveCorpse(); break; }
      case 't': {
        const s = this.builds.get(a[0]) || this.towers.get(a[0]) || (a[0] === sc.keep.id ? sc.keep : null);
        if (s) sc.structureShot(s, this.units.get(a[1]) || null);
        break;
      }
      case 'q': Feel.owner = a[0] == null ? null : a[0]; break;
      case 's': Sfx.play(a[0]); break;
      case 'e': this.sceneEvent(a[0], a.slice(1)); break;
      // 'h' (hitstop) is the room's own pause; the screen draws on
    }
  }

  // A unit id, or an [x, y] point, as something Feel.bolt can draw to.
  point(v) {
    if (Array.isArray(v)) return { x: v[0], y: v[1], height: v[2] || 0 };
    return this.units.get(v) || this.heroIds.get(v) || { x: 0, y: 0, height: 0 };
  }

  // A scene event with its ids turned back into this screen's objects (NetEvents' recv).
  sceneEvent(name, a) {
    const e = NetEvents[name], args = e && e.recv ? e.recv(this, a) : a;
    if (args) this.sc.events.emit(name, ...args);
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
    else if (cmd.c === 'jetpack') {
      if (!h.alive || h.jetCd > 0 || h.jetT > 0 || h.kit.motion || h.stunned) return;
      h.jetCd = CONFIG.jetpack.cd; h.jetT = 1; h.order = null; h.path = null;
      if (!h.netJet) {
        h.netJet = true;
        h.setAir(CONFIG.jetpack.lift, 1);
        Sfx.startLoop('jet_' + h.id, 'jetpackLoop', { vol: CONFIG.audio.jetpackLoopVol });
      }
    }
  }

  // What the top bar shows: snapshots per second, round trip, and how long the connection has been lost.
  status() { return { hz: this.hz, rtt: this.net.rtt, lost: this.lost }; }
}
