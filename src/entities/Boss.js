// Boss units: each def in CONFIG.bosses lists its telegraphed `mechanics`, run through Boss.MECHANICS. Every cast
// ticks in update(dt), so pause, hitstop and a stun freeze it exactly like the rest of the simulation; Polymorph
// clears casts and a charge. Bosses die into the normal Enemy death path, and take their summons and telegraph
// graphics with them.

// A rotated filled beam (charge telegraph) from (x, y) along `a` for `len` px.
function drawBeam(g, x, y, a, len, width, color, alpha) {
  const c = Math.cos(a), s = Math.sin(a), w = width / 2;
  const ex = x + c * len, ey = y + s * len;
  g.fillStyle(color, alpha);
  g.fillPoints([
    { x: x - s * w, y: y + c * w }, { x: ex - s * w, y: ey + c * w },
    { x: ex + s * w, y: ey - c * w }, { x: x + s * w, y: y - c * w },
  ], true);
  g.lineStyle(3, color, Math.min(1, alpha * 2.4));
  g.lineBetween(x - s * w, y + c * w, ex - s * w, ey + c * w);
  g.lineBetween(x + s * w, y - c * w, ex + s * w, ey - c * w);
}

// A filled area telegraph: disc, ring and a growing inner disc.
function drawCircleTelegraph(g, x, y, r, prog, color) {
  g.fillStyle(color, 0.10 + 0.18 * prog);
  g.fillCircle(x, y, r);
  g.lineStyle(3, color, 0.9);
  g.strokeCircle(x, y, r);
  g.fillStyle(color, 0.30 * prog);
  g.fillCircle(x, y, r * prog);
}

class Boss extends Enemy {
  constructor(scene, type, x, y, mods) {
    const d = CONFIG.bosses[type], C = CONFIG.coop, i = scene.players.length - 1;
    // Boss HP scales flatter than regular enemy HP (CONFIG.waves.bossHpExp), so late waves stay killable.
    // N players: CONFIG.coop.bossHp / bossDmg, and the co-op wave ramp (mods.coop, 1 solo) on HP.
    const bossMods = Object.assign({}, mods, { hp: Math.pow(mods.hp, CONFIG.waves.bossHpExp) * C.bossHp[i] * (mods.coop || 1), dmg: mods.dmg * C.bossDmg[i] });
    super(scene, type, x, y, bossMods, d);
    if (this.body && d.spriteScale) { this.body.img.setScale(this.body.scale * d.spriteScale); this.body.height *= d.spriteScale; }
    this.casts = [];
    this.castG = null;
    this.charge = null;
    this.enraged = false;
    this.slamEvery = d.slamEvery;
    this.slamT = d.slamEvery ? d.slamEvery * 0.6 : 0;
    this.summonT = d.summonFirst || 0;
    this.stormT = d.stormEvery ? d.stormEvery * 0.7 : 0;
    this.chargeT = d.chargeEvery ? d.chargeEvery * 0.6 : 0;
    this.mortarT = d.mortarEvery ? d.mortarEvery * 0.7 : 0;
    if (!scene.simJob) {
      this.label = scene.add.text(x, y, d.name, {
        fontFamily: 'Arial Black, Arial', fontSize: '12px', color: '#ffd0d0', stroke: '#000000', strokeThickness: 3,
      }).setOrigin(0.5, 1).setDepth(51);
      this.syncGfx();
    }
  }

  // World-space name above the HP bar (GameScene draws the bar).
  syncGfx() {
    super.syncGfx();
    if (this.label) this.label.setPosition(this.x, headY(this) - 15);
  }

  update(dt) {
    if (!this.alive) return;
    this.updateStatus(dt);
    if (!this.alive) return;
    if (this.healT > 0) this.healT -= dt;
    this.animate(dt);
    this.integrateKnock(dt);
    this.atkCd -= dt;

    if (this.stunned) {
      if (this.charge) this.finishCharge();
      this.vx = 0; this.vy = 0; this.syncGfx(); return;
    }
    if (this.status.polyT > 0) {
      this.clearCasts(); this.charge = null;
      this.wander(dt); this.syncGfx(); return;
    }
    // A multicast boss keeps its casts and mechanics running through a charge and through locked windups.
    const multi = this.def.multicast;
    if (this.charge && !multi) { this.updateCharge(dt); this.syncGfx(); return; }

    this.updateCasts(dt);
    if (!this.alive) return;
    if (multi) { this.updateMechanics(dt); if (!this.alive) return; }
    if (this.charge) { this.updateCharge(dt); this.syncGfx(); return; }
    if (this.casts.some(c => c.lock)) { this.vx = 0; this.vy = 0; this.syncGfx(); return; }

    if (!multi) { this.updateMechanics(dt); if (!this.alive) return; }
    this.trackProgress(dt);
    this.moveAndAttack(dt);
    this.syncGfx();
  }

  // ---------------------------------------------------------------- shared casts
  // draw(g, progress) runs every frame; done() resolves once. `lock` stops the boss from moving during the windup.
  addCast(total, draw, done, lock = false) {
    if (!this.castG) this.castG = this.scene.add.graphics().setDepth(8);
    const c = { t: total, total, draw, done, lock, danger: null };
    this.playAttack();
    this.casts.push(c);
    return c;
  }

  updateCasts(dt) {
    if (!this.casts.length) return;
    for (const c of this.casts) c.t -= dt;
    const due = this.casts.filter(c => c.t <= 0);
    if (due.length) this.casts = this.casts.filter(c => c.t > 0);
    this.drawCasts();
    for (const c of due) c.done();
    if (!this.casts.length) this.clearCastGfx();
  }

  drawCasts() {
    if (!this.castG) return;
    const g = this.castG;
    g.clear();
    for (const c of this.casts) c.draw(g, 1 - Math.max(0, c.t) / c.total);
  }

  clearCastGfx() {
    if (this.castG) { this.castG.destroy(); this.castG = null; }
  }

  clearCasts() {
    this.casts = [];
    this.clearCastGfx();
  }

  // Pending telegraphs under a point: the sim bot steps out of these. A cast's `danger` is its area ({ kind: 'circle',
  // x, y, r } or { kind: 'line', x, y, a, len, w: half width }) and the colour it is drawn in (online clients draw it).
  dangerAt(x, y, pad = 0) {
    for (const c of this.casts) {
      const z = c.danger;
      if (!z) continue;
      if (z.kind === 'circle') {
        if (Math.hypot(x - z.x, y - z.y) <= z.r + pad) return true;
      } else if (z.kind === 'line') {
        if (segDist(x, y, z.x, z.y, z.x + Math.cos(z.a) * z.len, z.y + Math.sin(z.a) * z.len) <= z.w + pad) return true;
      }
    }
    return false;
  }

  // Warning discs for the sim bot: a circle is itself, a line is its midpoint. Shared with DangerAt geometry.
  dangerCentres() {
    const out = [];
    for (const c of this.casts) {
      const z = c.danger;
      if (!z) continue;
      if (z.kind === 'circle') out.push({ x: z.x, y: z.y, r: z.r });
      else out.push({ x: z.x + Math.cos(z.a) * z.len / 2, y: z.y + Math.sin(z.a) * z.len / 2, r: z.len / 2 });
    }
    return out;
  }

  // ---------------------------------------------------------------- mechanics
  updateMechanics(dt) {
    for (const m of this.def.mechanics) this[Boss.MECHANICS[m]](dt);
  }

  // Enrage: once at ≤ enrageAt of max HP (+speed, +damage, faster slams).
  tickEnrage() {
    if (!this.enraged && this.hp <= this.maxHp * this.def.enrageAt) this.enrage();
  }

  // Slam: a telegraphed circle around the boss that stuns and knocks back; waits for a target in reach.
  tickSlam(dt) {
    const d = this.def;
    this.slamT -= dt;
    if (this.slamT > 0) return;
    const targets = Combat.playerUnitsInRadius(this.x, this.y, d.slamRadius * 0.9);
    const structNear = Combat.structuresInRadius(this.x, this.y, d.slamRadius * 0.6).length > 0;
    if (!targets.length && !structNear) { this.slamT = 0.5; return; }
    this.slamT = this.slamEvery;
    this.castSlam();
  }

  enrage() {
    const d = this.def;
    this.enraged = true;
    this.speed *= d.enrageSpeed;
    this.damage *= d.enrageDamage;
    this.slamEvery = d.enrageSlamEvery;
    this.slamT = Math.min(this.slamT, d.enrageSlamEvery);
    if (this.label) this.label.setColor('#ff8a5c');
    Feel.ring(this.x, this.y, d.slamRadius, 0xff2020, { duration: 500, width: 6, fill: true });
    Feel.shake(0.008, 300);
    Sfx.play('boss');
  }

  castSlam() {
    const d = this.def, cx = this.x, cy = this.y;
    Sfx.play('boss');
    const c = this.addCast(d.slamWindup, (g, prog) => {
      drawCircleTelegraph(g, cx, cy, d.slamRadius, prog, 0xff3030);
    }, () => {
      for (const u of Combat.playerUnitsInRadius(cx, cy, d.slamRadius)) {
        Combat.dealDamage(u, d.slamDamage * this.dmgMul, { source: this, telegraph: true, knock: { x: u.x - cx, y: u.y - cy, force: d.slamKnock } });
        if (u.alive) u.applyStun(d.slamStun);
      }
      for (const s of Combat.structuresInRadius(cx, cy, d.slamRadius)) {
        Combat.dealDamage(s, d.slamDamage * this.dmgMul, { source: this, structureMul: d.structureMul });
      }
      Feel.ring(cx, cy, d.slamRadius, 0xff5030, { duration: 400, width: 6, fill: true });
      Feel.burst(cx, cy, this.color, 24);
      Feel.shake(0.012, 260);
      Feel.hitstop(CONFIG.feel.hitstop.boss);
      Sfx.play('thump');
    }, true);
    c.danger = { kind: 'circle', x: cx, y: cy, r: d.slamRadius, color: 0xff3030 };
  }

  // Summon: summonCount skeletons every summonEvery s (first at summonFirst, at most summonCap alive). They pay no
  // bounty, killed or not, and die with the boss.
  tickSummon(dt) {
    this.summonT -= dt;
    if (this.summonT > 0) return;
    this.summonT = this.def.summonEvery;
    this.summonSkeletons();
  }

  summonSkeletons() {
    const d = this.def, sc = this.scene;
    let alive = 0;
    for (const e of sc.enemies) if (e.alive && e.summoner === this) alive++;
    const room = Math.max(0, d.summonCap - alive);
    if (!room) return;
    const n = Math.min(d.summonCount, room);
    for (let i = 0; i < n; i++) {
      const kind = i % 2 ? 'runner' : 'grunt';
      const a = Math.random() * Math.PI * 2, dist = 40 + Math.random() * 24;
      const p = sc.pathing.nearestWalkable(this.x + Math.cos(a) * dist, this.y + Math.sin(a) * dist, 12);
      // regular enemy types: the wave's regular mods (co-op HP included), at summonHpMul of their HP
      const mods = Object.assign({}, sc.waves.regMods, { hp: sc.waves.regMods.hp * d.summonHpMul, gold: 0 });
      const s = sc.spawnEnemy(kind, p.x, p.y, mods);
      s.color = d.summonColor; s.redraw();
      s.isSummon = true; s.summoner = this;
      s.lane = this.lane; s.viaBridge = this.viaBridge;
    }
    Feel.ring(this.x, this.y, 60, 0xb18cff, { duration: 350, width: 3 });
    Sfx.play('cry');
  }

  // Storm: stormCount telegraphed lightning circles on player units every stormEvery s.
  tickStorm(dt) {
    const d = this.def;
    this.stormT -= dt;
    if (this.stormT > 0) return;
    if (!Combat.playerUnitsInRadius(this.x, this.y, d.stormRange).length) { this.stormT = 1; return; }
    this.stormT = d.stormEvery;
    this.castStorm();
  }

  stormPoints(d) {
    const sc = this.scene, pts = [];
    for (const h of sc.heroes) if (h.alive && pts.length < d.stormCount) pts.push({ x: h.x, y: h.y });
    for (const a of sc.allies) if (a.alive && pts.length < d.stormCount) pts.push({ x: a.x, y: a.y });
    const base = pts[0] || { x: this.x, y: this.y };
    for (let i = 0; pts.length < d.stormCount && i < 12; i++) {
      const a = Math.random() * Math.PI * 2, r = d.stormFallbackR + Math.random() * d.stormFallbackVar;
      pts.push({ x: base.x + Math.cos(a) * r, y: base.y + Math.sin(a) * r });
    }
    return pts.slice(0, d.stormCount);
  }

  castStorm() {
    const d = this.def;
    for (const p of this.stormPoints(d)) {
      const c = this.addCast(d.stormWindup, (g, prog) => {
        drawCircleTelegraph(g, p.x, p.y, d.stormRadius, prog, 0x7ee8ff);
      }, () => {
        for (const u of Combat.playerUnitsInRadius(p.x, p.y, d.stormRadius)) {
          Combat.dealDamage(u, d.stormDamage * this.dmgMul, { source: this, telegraph: true, color: '#7ee8ff' });
          if (u.alive) u.applySlow(d.stormSlow, d.stormSlowTime);
        }
        Feel.ring(p.x, p.y, d.stormRadius, 0x7ee8ff, { duration: 350, width: 5, fill: true });
        Feel.burst(p.x, p.y, 0x7ee8ff, 10);
        Sfx.play('frost');
      });
      c.danger = { kind: 'circle', x: p.x, y: p.y, r: d.stormRadius, color: 0x7ee8ff };
    }
    Sfx.play('boss');
  }

  // Chain bolt: the main target plus `chainCount` jumps between player units at `chainMul` damage.
  attack(t) {
    const d = this.def;
    if (!d.chainCount) return super.attack(t);
    this.playAttack();
    const structMul = d.structureMul || 1;
    this.atkCd = 1 / this.rate;
    this.facing = Math.atan2(t.y - this.y, t.x - this.x);
    this.scene.spawnProjectile({
      x: this.x, y: this.y, target: t, speed: d.projSpeed, color: d.projColor, kind: d.projKind || 'bolt', radius: 5,
      onHit: (pr, tgt) => {
        if (!tgt) return;
        Combat.dealDamage(tgt, this.damage, { source: this, structureMul: structMul });
        let from = tgt;
        const hit = new Set([tgt]);
        for (let i = 0; i < d.chainCount; i++) {
          // Jumps only between player units: enemies are the boss's own team.
          const next = Combat.playerUnitsInRadius(from.x, from.y, d.chainRange)
            .filter(u => !hit.has(u))
            .sort((a, b) => Math.hypot(a.x - from.x, a.y - from.y) - Math.hypot(b.x - from.x, b.y - from.y))[0];
          if (!next) break;
          hit.add(next);
          Combat.dealDamage(next, this.damage * d.chainMul, { source: this });
          Feel.bolt(from, next, d.projColor);
          from = next;
        }
      },
    });
  }

  // Charge: a telegraphed line charge every chargeEvery s. Smashes through buildings (damaging each once), stops at
  // the first lane tower or the Keep, cannot cross blocking terrain; a charge that hits nothing leaves it exposed. Never starts while another is winding up or running.
  tickCharge(dt) {
    const d = this.def;
    if (this.charge || this.casts.some(c => c.charge)) return;
    this.chargeT -= dt;
    if (this.chargeT > 0) return;
    let aim = null, best = d.chargeHeroRange;   // the nearest hero in charge range, else the current target
    for (const h of this.scene.heroes) {
      const dist = Math.hypot(h.x - this.x, h.y - this.y);
      if (h.alive && dist <= best) { best = dist; aim = h; }
    }
    if (!aim && this.validTarget(this.target)) aim = this.target;
    if (!aim) { this.chargeT = 0.5; return; }
    this.chargeT = d.chargeEvery;
    this.startCharge(aim);
  }

  startCharge(aim) {
    const d = this.def;
    const a = Math.atan2(aim.y - this.y, aim.x - this.x);
    const ox = this.x, oy = this.y;
    const c = this.addCast(d.chargeWindup, (g, prog) => {
      drawBeam(g, ox, oy, a, d.chargeRange, d.chargeWidth, 0xff5030, 0.12 + 0.20 * prog);
    }, () => {
      this.charge = { dx: Math.cos(a), dy: Math.sin(a), traveled: 0, hit: new Set(), hitAny: false };
      Sfx.play('dash');
    }, true);
    c.charge = true;
    c.danger = { kind: 'line', x: ox, y: oy, a, len: d.chargeRange, w: d.chargeWidth / 2, color: 0xff5030 };
  }

  updateCharge(dt) {
    const d = this.def, c = this.charge;
    if (!c) return;
    this.facing = Math.atan2(c.dy, c.dx);
    const step = d.chargeSpeed * dt, sub = Math.max(1, Math.ceil(step / d.chargeSubstep));
    for (let i = 0; i < sub && this.charge; i++) {
      const px = this.x, py = this.y;
      // the charge runs through buildings (ghost); terrain still stops it
      const bumped = this.scene.pathing.moveUnit(this, c.dx * step / sub, c.dy * step / sub, true);
      c.traveled += Math.hypot(this.x - px, this.y - py);
      for (const u of Combat.playerUnitsInRadius(this.x, this.y, this.radius + d.chargeHitPad)) {
        if (c.hit.has(u)) continue;
        c.hit.add(u); c.hitAny = true;
        Combat.dealDamage(u, d.chargeDamage * this.dmgMul, {
          source: this, telegraph: true, knock: { x: u.x - this.x, y: u.y - this.y, force: d.chargeKnock },
        });
        Sfx.play('hit');
      }
      const s = this.structureAt(c.hit);
      if (s) {
        c.hit.add(s); c.hitAny = true;   // a structure is a hit, not a miss: no EXPOSED
        Combat.dealDamage(s, d.chargeDamage * this.dmgMul, { source: this, structureMul: d.structureMul });
        Feel.burst(this.x, this.y, 0xffa060, 14);
        if (!s.isBuilding) { this.finishCharge(); return; }   // smashes through buildings, stops at towers and the Keep
      }
      if (bumped || c.traveled >= d.chargeRange) { this.finishCharge(); return; }
    }
    Feel.burst(this.x, this.y, this.color, 1);
  }

  structureAt(skip) {
    const sc = this.scene, r = this.radius + 6;
    const near = s => s.alive && !skip.has(s) && s.edgeDist(this.x, this.y) <= r;
    return sc.towers.find(near) || sc.buildings.find(near) || (near(sc.keep) ? sc.keep : null);
  }

  finishCharge() {
    const c = this.charge;
    this.charge = null;
    this.vx = 0; this.vy = 0;
    // a charge that ends inside a building's footprint steps out to the nearest open ground
    // (a tile's worth of radius: Pathing.moveUnit's stuck rule walks the big body the rest of the way out)
    const s = this.scene.pathing.nearestWalkable(this.x, this.y, CONFIG.TILE / 2 - 2, this.ghost);
    this.x = s.x; this.y = s.y;
    if (c && !c.hitAny) {
      this.status.stunT = Math.max(this.status.stunT, this.def.chargeExposed);
      Feel.floatText(this.x, headY(this) - 20, 'EXPOSED', '#ffb347', 13, 900);
    }
  }

  // Mortar: a shell every mortarEvery s at the nearest structure within mortarRange (never the shielded Keep).
  tickMortar(dt) {
    this.mortarT -= dt;
    if (this.mortarT > 0) return;
    const target = this.mortarTarget();
    if (!target) { this.mortarT = 0.5; return; }
    this.mortarT = this.def.mortarEvery;
    this.castMortar(target.x, target.y);
  }

  mortarTarget() {
    const sc = this.scene, range = this.def.mortarRange;
    let best = null, bestD = Infinity;
    const consider = (s) => {
      if (!s.alive || s.invulnerable) return;
      const d = s.edgeDist(this.x, this.y);
      if (d <= range && d < bestD) { bestD = d; best = s; }
    };
    for (const s of sc.towers) consider(s);
    for (const s of sc.buildings) consider(s);
    consider(sc.keep);
    return best;
  }

  castMortar(tx, ty) {
    const d = this.def;
    Sfx.play('cannon');
    const c = this.addCast(d.mortarWindup, (g, prog) => {
      drawCircleTelegraph(g, tx, ty, d.mortarRadius, prog, 0xffa64d);
    }, () => {
      for (const s of Combat.structuresInRadius(tx, ty, d.mortarRadius)) {
        Combat.dealDamage(s, s.maxHp * d.mortarStructurePct, { source: this });   // a share of max HP: no wave scaling
      }
      for (const u of Combat.playerUnitsInRadius(tx, ty, d.mortarRadius)) {
        Combat.dealDamage(u, d.mortarUnitDamage * this.dmgMul, { source: this, telegraph: true, color: '#ffb347' });
      }
      Feel.ring(tx, ty, d.mortarRadius, 0xff9a3c, { duration: 400, width: 6, fill: true });
      Feel.burst(tx, ty, 0xff9a3c, 18);
      Feel.shake(0.01, 220);
      Sfx.play('explode');
    });
    c.danger = { kind: 'circle', x: tx, y: ty, r: d.mortarRadius, color: 0xffa64d };
  }

  // ---------------------------------------------------------------- death
  die(killer) {
    if (!this.alive) return;
    this.clearCasts();
    this.charge = null;
    const summons = this.scene.enemies.filter(e => e.alive && e.summoner === this);
    super.die(killer);
    for (const s of summons) if (s.alive) s.die(this);   // the summons fall with it
  }

  destroy() {
    this.clearCasts();
    this.charge = null;
    if (this.label) { this.label.destroy(); this.label = null; }
    super.destroy();
  }
}

// Mechanic name (CONFIG.bosses[type].mechanics) → the Boss method that ticks it.
Boss.MECHANICS = {
  slam: 'tickSlam', enrage: 'tickEnrage', summon: 'tickSummon', storm: 'tickStorm', charge: 'tickCharge', mortar: 'tickMortar',
};
