// Enemy unit: flow-field toward the Keep, aggro on the hero, creeps and lane towers; attacks buildings that are
// in the way. With `camp` set it is a neutral camp monster instead: idle until the hero hits it, then fights the
// hero until leashed back to the camp. Bosses are the `Boss` subclass (Boss.js) and pass their def explicitly.

class Enemy extends Unit {
  constructor(scene, type, x, y, mods, camp = null, def = null) {
    const d = def || (camp ? CONFIG.neutrals[type] : CONFIG.enemies[type]);
    super(scene, x, y, {
      radius: d.radius, hp: Math.round(d.hp * mods.hp), armor: d.armor, team: 'enemy',
      color: d.color, shape: d.shape,
    });
    this.type = type;
    this.def = d;
    this.dmgMul = mods.dmg;
    this.damage = d.damage * mods.dmg;
    this.speed = d.speed * mods.speed;
    this.range = d.range;
    this.rate = d.rate;
    this.gold = Math.round(d.gold * mods.gold);
    this.xp = Math.round(d.xp * mods.xp);
    this.atkCd = Math.random() * 0.5;
    this.retargetT = 0;
    this.target = null;
    this.rotates = d.shape === 'triangle' || d.shape === 'diamond';
    this.isBoss = !!d.boss;
    this.knockResist = this.isBoss ? 6 : type === 'brute' ? 2 : 1;
    this.specialT = (d.healEvery || 0) * (0.5 + Math.random() * 0.5);
    this.healT = 0;          // shaman heals do not stack: one heal per enemy per healEvery
    if (this.isBoss) this.stunResist = 0.5;
    this.progT = 1.5; this.lastFd = Infinity;
    this.neutral = !!camp;
    if (camp) { this.camp = camp; this.home = { x, y }; this.provoked = false; }
  }

  applyStun(t, freeze) { super.applyStun(this.isBoss ? t * 0.4 : t, freeze); }

  validTarget(t) {
    if (!t || !t.alive) return false;
    if (t.invulnerable) return false;
    return true;
  }

  // Nearest of: hero, creeps and lane towers within aggro; buildings next to us; the Keep in range.
  // Structure breakers (Sapper, Siegebreaker) skip units and go for any tower or building within their breaker range.
  pickTarget() {
    const s = this.status, sc = this.scene;
    if (s.tauntT > 0 && s.tauntBy && s.tauntBy.alive) return s.tauntBy;
    const d = this.def;
    let best = null, bestD = Infinity;
    const consider = (t, maxD) => {
      if (!t.alive || t.invulnerable) return;
      const dd = t.edgeDist(this.x, this.y);
      if (dd <= maxD && dd < bestD) { bestD = dd; best = t; }
    };
    const near = this.range + this.radius + 16;
    if (d.structureBreaker) {
      for (const t of sc.towers) consider(t, d.structureBreaker);
      for (const b of sc.buildings) consider(b, d.structureBreaker);
    } else {
      consider(sc.hero, d.aggro);
      for (const a of sc.allies) consider(a, d.aggro);
      for (const t of sc.towers) consider(t, d.aggro);
      for (const b of sc.buildings) consider(b, near);
    }
    if (best) return best;
    const atKeep = sc.keep.alive && sc.keep.edgeDist(this.x, this.y) - this.radius <= this.range + 6;
    if (atKeep) {
      if (!sc.keep.invulnerable) return sc.keep;
      // Shielded Keep: once we are at its gate, march on the surviving lane towers regardless of distance; if none
      // stand, break the nearest player building. This only triggers at the Keep, so lane routing is untouched.
      for (const t of sc.towers) consider(t, Infinity);
      if (best) return best;
      for (const b of sc.buildings) consider(b, Infinity);
      if (best) return best;
    }
    // walled in: no flow progress lately → break the nearest building
    if (this.stuck) for (const b of sc.buildings) consider(b, 160);
    return best;
  }

  // Flow progress check: an enemy that made no progress toward the Keep for a while counts as stuck.
  trackProgress(dt) {
    this.progT -= dt;
    if (this.progT > 0) return;
    this.progT = 1.5;
    const p = this.scene.pathing;
    const fd = p.flowDistAt(this.x, this.y, this.viaBridge ? p.bridgeDist[this.lane] : p.dist);
    this.stuck = !this.target && fd >= this.lastFd - 0.5;
    this.lastFd = fd;
  }

  update(dt) {
    if (!this.alive) return;
    this.updateStatus(dt);
    if (!this.alive) return;
    if (this.healT > 0) this.healT -= dt;
    this.integrateKnock(dt);
    this.atkCd -= dt;

    if (this.stunned) { this.vx = 0; this.vy = 0; this.syncGfx(); return; }
    if (this.status.polyT > 0) { this.wander(dt); this.syncGfx(); return; }
    if (this.neutral) { this.updateNeutral(dt); this.syncGfx(); return; }
    this.updateSpecial(dt);
    this.trackProgress(dt);
    this.moveAndAttack(dt);
    this.syncGfx();
  }

  // Retarget, then chase / navigate / flow toward it and attack in range. Ranged bosses with `keepRange` back away
  // from units that get too close while still shooting.
  moveAndAttack(dt) {
    const sp = this.speed * this.speedMul, d = this.def;
    this.retargetT -= dt;
    if (this.retargetT <= 0 || !this.validTarget(this.target)) {
      this.retargetT = 0.25 + Math.random() * 0.1;
      this.target = this.pickTarget();
    }

    const t = this.target;
    if (!t) { this.followFlow(sp, dt); return; }
    const dist = t.edgeDist(this.x, this.y) - this.radius;
    if (d.keepRange && !t.isStructure && dist < d.keepRange) {
      // kite: back off from the unit, still firing when the cooldown is up
      const dx = this.x - t.x, dy = this.y - t.y, l = Math.hypot(dx, dy) || 1;
      this.steer(dx / l, dy / l, sp * d.kiteMul, dt, 1500);
      this.facing = Math.atan2(t.y - this.y, t.x - this.x);
      if (this.atkCd <= 0) this.attack(t);
    } else if (dist <= this.range) {
      this.vx = 0; this.vy = 0;
      this.facing = Math.atan2(t.y - this.y, t.x - this.x);
      if (this.atkCd <= 0) this.attack(t);
    } else if (t === this.scene.keep) {
      this.followFlow(sp, dt);
    } else if (t.isStructure) {
      this.navigateTo(t.x, t.y, sp, dt, 1500);
    } else {
      // chase a unit
      const p = this.scene.pathing;
      if (p.los(this.x, this.y, t.x, t.y, this.radius)) this.moveToward(t.x, t.y, sp, dt, 1500);
      else this.navigateTo(t.x, t.y, sp, dt, 1500);
    }
  }

  // Polymorphed: a harmless critter hopping around (no attacks; a boss's casts are cleared by the Boss subclass).
  wander(dt) {
    this.wanderT = (this.wanderT || 0) - dt;
    if (this.wanderT <= 0) { this.wanderT = 0.4 + Math.random() * 0.4; this.wanderA = Math.random() * Math.PI * 2; }
    this.steer(Math.cos(this.wanderA), Math.sin(this.wanderA), CONFIG.skills.mage.polymorph.critterSpeed, dt, 1500);
  }

  // Neutral: idle at the camp; once provoked, fight the hero until leashed, then walk home healing.
  updateNeutral(dt) {
    const h = this.scene.hero, sp = this.speed * this.speedMul;
    const fromHome = Math.hypot(this.x - this.home.x, this.y - this.home.y);
    if (this.provoked && (!h.alive || h.invulnerable || fromHome > CONFIG.neutrals.leash)) this.provoked = false;
    if (this.provoked) {
      const dist = h.edgeDist(this.x, this.y) - this.radius;
      if (dist <= this.range) {
        this.vx = 0; this.vy = 0;
        this.facing = Math.atan2(h.y - this.y, h.x - this.x);
        if (this.atkCd <= 0) this.attack(h);
      } else this.navigateTo(h.x, h.y, sp, dt, 1500);
      return;
    }
    if (fromHome > 8) { this.navigateTo(this.home.x, this.home.y, sp * 1.3, dt, 1500); this.heal(this.maxHp * 0.25 * dt); }
    else { this.vx = 0; this.vy = 0; this.heal(this.maxHp * 0.1 * dt); }
  }

  followFlow(sp, dt) {
    const p = this.scene.pathing;
    const next = this.lane != null ? p.laneNext(this, p.dist) : p.flowNext(this.x, this.y);
    if (!next) { this.vx = 0; this.vy = 0; return; }
    const T = CONFIG.TILE;
    const tx = next.tx * T + T / 2, ty = next.ty * T + T / 2;
    // aim at the next tile but keep some of our lateral offset so groups don't single-file
    const dx = tx - this.x, dy = ty - this.y;
    const d = Math.hypot(dx, dy) || 1;
    this.steer(dx / d, dy / d, sp, dt, 1500);
  }

  attack(t) {
    this.atkCd = 1 / this.rate;
    const d = this.def;
    const structMul = d.structureMul || 1;
    this.facing = Math.atan2(t.y - this.y, t.x - this.x);
    if (d.ranged) {
      this.scene.spawnProjectile({
        x: this.x, y: this.y, target: t, speed: d.projSpeed,
        color: d.projColor || (this.type === 'shaman' ? 0xc77dff : 0xff8080),
        kind: d.projKind || (this.type === 'shaman' ? 'ball' : 'arrow'), radius: 4,
        onHit: (pr, tgt) => { if (tgt) Combat.dealDamage(tgt, this.damage, { source: this, structureMul: structMul }); },
      });
    } else {
      Combat.dealDamage(t, this.damage, { source: this, melee: true, structureMul: structMul });
      // lunge
      if (this.gfx) {
        const ox = Math.cos(this.facing) * 5, oy = Math.sin(this.facing) * 5;
        this.gfx.x += ox; this.gfx.y += oy;
      }
      if (t.isHero) Sfx.play('hit');
    }
  }

  updateSpecial(dt) {
    const d = this.def;
    if (this.type === 'shaman') {
      this.specialT -= dt;
      if (this.specialT <= 0) {
        this.specialT = d.healEvery;
        let any = false;
        for (const e of Combat.enemiesInRadius(this.x, this.y, d.healRadius, true)) {
          if (e === this || e.healT > 0) continue;   // stacked shamans heal at one shaman's rate, not N×
          any = true;
          e.healT = d.healEvery;
          e.heal(this.maxHp * d.healPct);   // share of the shaman's own HP: not the target's, so bosses can't be kept immortal
          e.status.hasteMul = d.hasteMul; e.status.hasteT = d.hasteTime;
        }
        if (any) Feel.ring(this.x, this.y, d.healRadius, 0x9b4dca, { duration: 450, width: 3 });
      }
    }
  }

  onDamaged(dmg, opts) {
    super.onDamaged(dmg, opts);
    if (this.neutral && opts.source && opts.source.isHero) for (const m of this.camp.units) m.provoked = true;
    if (opts.source && opts.source.isHero) Sfx.play('enemyHit');
  }

  die(killer) {
    if (!this.alive) return;
    this.alive = false;
    const sc = this.scene;
    sc.onEnemyKilled(this, killer);
    Feel.burst(this.x, this.y, this.color, this.isBoss ? 40 : 10);
    if (this.isBoss) { Feel.shake(0.01, 300); Feel.hitstop(0.08); }
    Sfx.play('death');
    this.destroy();
  }
}
