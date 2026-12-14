// Base class for moving units (hero, allies, enemies).

class Unit {
  constructor(scene, x, y, o) {
    this.scene = scene;
    this.id = scene.newId();   // stable for the whole run: the online protocol names things by it
    this.x = x; this.y = y;
    this.vx = 0; this.vy = 0;
    this.kvx = 0; this.kvy = 0;
    this.radius = o.radius;
    this.maxHp = o.hp; this.hp = o.hp;
    this.armor = o.armor || 0;
    this.team = o.team;
    this.ghost = o.team === 'player';   // heroes, creeps and summons walk through buildings (Pathing)
    this.color = o.color;
    this.baseColor = o.color;   // `color` may be changed (Necromancer skeletons); a sprite body tints by the difference
    this.shape = o.shape || 'circle';
    this.alive = true;
    this.facing = Math.PI;
    this.status = {
      slowMul: 1, slowT: 0, stunT: 0, tauntT: 0, tauntBy: null,
      hasteMul: 1, hasteT: 0,
      atkBuffs: {}, armorBonus: 0, armorT: 0, frozen: false,
      vuln: 0, vulnT: 0, markVuln: 0, markT: 0, polyT: 0,   // extra damage taken (War Banner, Hunter's Mark); Polymorph
      burnT: 0, toxicT: 0, shockT: 0, comboCd: 0,          // elemental combo tags
    };
    this.flashT = 0;
    this.gfx = scene.add.graphics();
    this.nav = { goal: null, path: null, idx: 0, repath: 0 };
    this.body = o.sprite ? UnitSprite.make(this, o.sprite) : null;   // WORLD_SPRITES.units[o.sprite]; null in the sim
    this.redraw();
    this.syncGfx();
  }

  // Height of the body above the feet (hp bars, damage numbers and picking sit on it): the sprite body's drawn height,
  // else the shape body's top face.
  get height() { return this.body ? this.body.height : bodyHeight(this.radius); }

  // Facing as one of CONFIG.view.facingBuckets directions (0 for bodies that don't turn).
  faceIndex() {
    const n = CONFIG.view.facingBuckets;
    return this.rotates ? ((Math.round(this.facing / (2 * Math.PI) * n) % n) + n) % n : 0;
  }
  // Angle the body is drawn at; remembers its bucket so syncGfx redraws only when it changes.
  faceAngle() {
    this.faceIdx = this.faceIndex();
    return this.faceIdx * 2 * Math.PI / CONFIG.view.facingBuckets;
  }

  // Cursor picking: distance from (x, y) to the drawn body (anywhere from the feet up to the raised top), minus the radius.
  pickDist(x, y) { return bodyPickDist(this, x, y); }

  redraw(color) {
    const g = this.gfx;
    if (!g) return;
    g.clear();
    const rot = this.faceAngle();
    if (this.status.polyT > 0 && color == null) {   // Polymorph: bio-esfera inibida
      drawBody(g, 'circle', 9, 0x06b6d4, 0, (g) => {
        g.fillStyle(0x2e1065, 0.9); g.fillCircle(0, 0, 9);
        g.lineStyle(2, 0x38bdf8, 0.95); g.strokeCircle(0, 0, 9);
        g.fillStyle(0x7ee8ff, 0.95); g.fillCircle(0, 0, 4);
        g.fillStyle(0xc084fc, 0.8); g.fillCircle(-3, -3, 1.8); g.fillCircle(3, 3, 1.5);
      });
      return;
    }
    if (this.body) {
      if (Feel.enabled) {
        const mul = this.isBoss ? CONFIG.view.bossShadowMul : CONFIG.view.shadowMul;
        drawShadow(g, 0, 0, this.radius * mul, this.radius * mul * CONFIG.view.squash);
      }
      this.body.tint(color, this.status.frozen, this.color !== this.baseColor ? this.color : null);
      return;
    }
    const c = color != null ? color : (this.status.frozen ? CONFIG.view.frozenTint : this.color);
    drawBody(g, this.shape, this.radius, c, rot, (g) => drawShape(g, this.shape, this.radius, c, { line: 2, lineColor: 0x000000, lineAlpha: 0.5 }));
  }

  flash() {
    this.flashT = 0.07;
    this.redraw(0xffffff);
  }

  onDamaged() { this.flash(); }

  getArmor() { return this.armor + (this.status.armorT > 0 ? this.status.armorBonus : 0); }

  heal(amount) {
    if (!this.alive) return;
    this.hp = Math.min(this.maxHp, this.hp + amount);
  }

  applySlow(mul, t) {
    const s = this.status;
    if (s.slowT <= 0 || mul <= s.slowMul) { s.slowMul = mul; s.slowT = Math.max(s.slowT, t); }
    else s.slowT = Math.max(s.slowT, t * 0.5);
  }
  applyStun(t, freeze = false) {
    this.status.stunT = Math.max(this.status.stunT, t);
    if (freeze) { this.status.frozen = true; this.redraw(); }
  }
  applyKnock(dx, dy, force) {
    const l = Math.hypot(dx, dy) || 1;
    const resist = this.knockResist || 1;
    this.kvx += dx / l * force / resist;
    this.kvy += dy / l * force / resist;
  }
  // One attack-speed buff per source (War Banner, War Cry, Rapid Fire): the strongest active one applies, and the
  // others are still there when it ends.
  applyAtkSpeed(bonus, t, source) {
    const b = this.status.atkBuffs[source];
    if (!b || bonus >= b.bonus) this.status.atkBuffs[source] = { bonus, t: Math.max(t, b ? b.t : 0) };
    else b.t = Math.max(b.t, t);
  }
  applyArmor(bonus, t) { const s = this.status; s.armorBonus = Math.max(s.armorT > 0 ? s.armorBonus : 0, bonus); s.armorT = Math.max(s.armorT, t); }
  applyVuln(v, t) { const s = this.status; s.vuln = Math.max(s.vulnT > 0 ? s.vuln : 0, v); s.vulnT = Math.max(s.vulnT, t); }
  applyMark(v, t) { this.status.markVuln = v; this.status.markT = t; }
  applyPoly(t) { const s = this.status, was = s.polyT > 0; s.polyT = Math.max(s.polyT, t); if (!was) this.redraw(); }
  // damage taken multiplier from vulnerability effects
  get vulnMul() { const s = this.status; return 1 + (s.vulnT > 0 ? s.vuln : 0) + (s.markT > 0 ? s.markVuln : 0); }

  get stunned() { return this.status.stunT > 0; }
  get speedMul() { return (this.status.slowT > 0 ? this.status.slowMul : 1) * (this.status.hasteT > 0 ? this.status.hasteMul : 1); }
  get atkSpeedMul() {
    let best = 0;
    for (const k in this.status.atkBuffs) best = Math.max(best, this.status.atkBuffs[k].bonus);
    return 1 + best;
  }

  updateStatus(dt) {
    const s = this.status;
    if (this.flashT > 0) { this.flashT -= dt; if (this.flashT <= 0) this.redraw(); }
    if (s.slowT > 0) s.slowT -= dt;
    if (s.hasteT > 0) s.hasteT -= dt;
    for (const k in s.atkBuffs) if ((s.atkBuffs[k].t -= dt) <= 0) delete s.atkBuffs[k];
    if (s.armorT > 0) s.armorT -= dt;
    if (s.vulnT > 0) s.vulnT -= dt;
    if (s.markT > 0) s.markT -= dt;
    if (s.burnT > 0) s.burnT -= dt;
    if (s.toxicT > 0) s.toxicT -= dt;
    if (s.shockT > 0) s.shockT -= dt;
    if (s.comboCd > 0) s.comboCd -= dt;
    if (s.polyT > 0) { s.polyT -= dt; if (s.polyT <= 0) this.redraw(); }
    if (s.stunT > 0) {
      s.stunT -= dt;
      if (s.stunT <= 0 && s.frozen) { s.frozen = false; this.redraw(); }
    }
    if (s.tauntT > 0) { s.tauntT -= dt; if (s.tauntT <= 0) s.tauntBy = null; }
  }

  // knockback velocity decays quickly
  integrateKnock(dt) {
    if (Math.abs(this.kvx) + Math.abs(this.kvy) < 2) { this.kvx = 0; this.kvy = 0; return; }
    this.scene.pathing.moveUnit(this, this.kvx * dt, this.kvy * dt);
    const k = Math.exp(-9 * dt);
    this.kvx *= k; this.kvy *= k;
  }

  // Steer toward a direction with acceleration (instant turning).
  steer(dirx, diry, speed, dt, accel = 2000) {
    const cur = Math.hypot(this.vx, this.vy);
    const sp = Math.min(speed, cur + accel * dt);
    this.vx = dirx * sp; this.vy = diry * sp;
    if (sp > 1) this.facing = Math.atan2(diry, dirx);
    return this.scene.pathing.moveUnit(this, this.vx * dt, this.vy * dt);
  }

  moveToward(tx, ty, speed, dt, accel) {
    const dx = tx - this.x, dy = ty - this.y;
    const d = Math.hypot(dx, dy);
    if (d < 0.5) { this.vx = 0; this.vy = 0; return true; }
    const step = speed * dt;
    if (d <= step) {
      this.scene.pathing.moveUnit(this, dx, dy);
      this.facing = Math.atan2(dy, dx);
      return true;
    }
    this.steer(dx / d, dy / d, speed, dt, accel);
    return false;
  }

  // Path-aware navigation (A* when no line of sight). Returns true on arrival.
  navigateTo(tx, ty, speed, dt, accel, arriveDist = 6) {
    const n = this.nav;
    n.repath -= dt;
    const goalMoved = !n.goal || Math.hypot(n.goal.x - tx, n.goal.y - ty) > 40;
    if (goalMoved || n.repath <= 0 || !n.path) {
      n.goal = { x: tx, y: ty };
      n.repath = 0.7 + Math.random() * 0.3;
      const p = this.scene.pathing;
      if (p.los(this.x, this.y, tx, ty, this.radius, this.ghost)) n.path = [{ x: tx, y: ty }];
      else n.path = p.findPath(this.x, this.y, tx, ty, this.radius, this.ghost) || [{ x: tx, y: ty }];
      n.idx = 0;
    } else if (n.path.length) {
      n.path[n.path.length - 1] = { x: tx, y: ty };
    }
    if (Math.hypot(tx - this.x, ty - this.y) <= arriveDist) { this.vx = 0; this.vy = 0; return true; }
    let wp = n.path[n.idx];
    while (wp && n.idx < n.path.length - 1 && Math.hypot(wp.x - this.x, wp.y - this.y) < 10) { n.idx++; wp = n.path[n.idx]; }
    if (!wp) return true;
    this.moveToward(wp.x, wp.y, speed, dt, accel);
    return false;
  }

  clearNav() { this.nav.goal = null; this.nav.path = null; }

  edgeDist(x, y) { const dx = this.x - x, dy = this.y - y; return Math.sqrt(dx * dx + dy * dy) - this.radius; }

  syncGfx() {
    if (!this.gfx) return;   // destroyed mid-update (e.g. killed by thorns while attacking)
    this.gfx.setPosition(this.x, this.y).setDepth(CONFIG.depthY(this.y));
    if (this.body) this.body.sync();
    if (this.rotates && this.faceIdx !== this.faceIndex()) this.redraw(this.flashT > 0 ? 0xffffff : null);
  }

  destroy() {
    this.alive = false;
    if (this.gfx) { this.gfx.destroy(); this.gfx = null; }
    if (this.body) { this.body.destroy(); this.body = null; }
  }

  // Sprite body: advance its clock (stun and freeze hold the pose), play the attack, leave the corpse on death
  // (it plays its death tag in scene.corpses).
  animate(dt) { if (this.body && !this.stunned) this.body.update(dt); }
  playAttack() { if (this.body) this.body.attack(); }
  leaveCorpse() { if (this.body) this.body.die(); }
}

// Light push-apart between units of the same team (units never block each other).
// Sort-and-sweep on x: a pair is checked only while their x gap can still overlap.
function separateUnits(list, strength = 60, dt = 0.016) {
  const sorted = list.filter(u => u.alive).sort((a, b) => a.x - b.x), n = sorted.length;
  let maxR = 0;
  for (const u of sorted) if (u.radius > maxR) maxR = u.radius;
  for (let i = 0; i < n; i++) {
    const a = sorted[i], reach = (a.radius + maxR) * 0.85;
    for (let j = i + 1; j < n; j++) {
      const b = sorted[j];
      if (b.x - a.x >= reach) break;
      const dx = b.x - a.x, dy = b.y - a.y;
      const min = (a.radius + b.radius) * 0.85;
      const d2 = dx * dx + dy * dy;
      if (d2 >= min * min || d2 < 0.0001) continue;
      const d = Math.sqrt(d2);
      const push = (min - d) / min * strength * dt;
      const nx = dx / d, ny = dy / d;
      const pa = a.isHero ? 0.2 : 1, pb = b.isHero ? 0.2 : 1;
      a.scene.pathing.moveUnit(a, -nx * push * pa, -ny * push * pa);
      b.scene.pathing.moveUnit(b, nx * push * pb, ny * push * pb);
    }
  }
}
