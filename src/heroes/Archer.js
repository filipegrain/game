// Archer skills: Tumble, Volley, Piercing Shot, Arrow Rain, Explosive Trap, Hunter's Mark, Rapid Fire, Net Shot, Snipe.

class ArcherKit extends HeroKit {
  constructor(hero) {
    super(hero);
    this.critT = 0;      // Tumble: next attack crits while > 0
    this.critFan = null; // Tumble tier III: { arrows, arc, rangeMul } that crit becomes
    this.rapidT = 0;     // Rapid Fire
    this.rapidDef = null;
    this.traps = [];
    this.marked = null;    // Hunter's Mark { e, t, def }
  }

  drawEmblem(g) { g.lineStyle(2, 0xfef3c7, 1); g.beginPath(); g.arc(-2, 0, 7, -1.2, 1.2); g.strokePath(); g.lineBetween(-2, 0, 7, 0); }

  get moveShoot() { return this.rapidT > 0; }
  get moveMul() { return this.rapidT > 0 && this.rapidDef && this.rapidDef.moveBoost ? 1 + this.rapidDef.moveBoost : 1; }

  // The next attack is a guaranteed crit; with Tumble tier III it is a fan of arrows instead of one shot.
  guaranteedCrit() {
    if (this.critT <= 0) return null;
    this.critT = 0;
    return this.critFan || { arrows: 1, arc: 0, rangeMul: 1 };
  }

  onBasicHit(e) {
    if (this.rapidT > 0 && this.rapidDef.suppress && e.alive) e.applySlow(this.rapidDef.suppress, this.rapidDef.suppressTime);
  }

  onAttack(t, dmg) {
    const d = this.rapidDef;
    if (this.rapidT <= 0 || !d || !d.multi) return;
    const h = this.hero;
    const extras = Combat.enemiesInRadius(t.x, t.y, d.multiRange).filter(e => e !== t).slice(0, d.multi);
    for (const e of extras) {
      const dir = { x: e.x - h.x, y: e.y - h.y }, l = Math.hypot(dir.x, dir.y) || 1;
      this.arrow(d, { x: dir.x / l, y: dir.y / l }, d.multiSpeed, d.multiDist, dmg * d.multiMul, { color: 0xfde047 });
    }
  }

  cancel() {
    super.cancel();
    this.rapidT = 0;
    this.rapidDef = null;
  }

  skillLabel(k) {
    const id = this.hero.skillIds[k];
    if (id === 'trap') return this.traps.length + ' / ' + this.S.trap.max;
    if (id === 'tumble' && this.critT > 0) return 'CRIT READY';
    if (id === 'rapid' && this.rapidT > 0) return 'RAPID ' + Math.ceil(this.rapidT);
    return '';
  }

  arrow(def, dir, speed, range, dmg, opts = {}) {
    const h = this.hero;
    return this.scene.spawnProjectile(Object.assign({
      x: h.x + dir.x * 14, y: h.y + dir.y * 14, dir, speed, maxDist: range, hitTeam: 'enemy',
      color: opts.color || 0xfacc15, kind: 'arrow', radius: def.width ? def.width / 2 : 5,
      onHit: (p, e) => this.hit(e, dmg, def),
    }, opts));
  }

  // ---------------------------------------------------------------- Tumble
  tumble(def, x, y) {
    const dir = this.dirTo(x, y), h = this.hero;
    this.dash(dir, def.range, def.speed, { color: 0x86efac, onEnd: () => {
      this.critT = def.critWindow;   // armed together with the fan: update() drops the fan while critT is 0
      this.critFan = def.critFan ? { arrows: def.critFan, arc: def.critFanArc, rangeMul: def.critFanRange } : null;
      h.applyAtkSpeed(def.atkSpeed, h.skillDuration(def.atkSpeedTime), 'tumble');
      if (def.caltropTime) this.caltrops(def, h.x, h.y);   // tier II: spikes at the landing spot
    } });
    Sfx.play('dash');
  }

  caltrops(def, x, y) {
    const h = this.hero, r = h.skillRadius(def.caltropRadius), dot = h.skillDamage(def.caltropDps) * 0.5;
    this.zone(x, y, r, h.skillDuration(def.caltropTime), 0.5, (z) => {
      for (const e of Combat.enemiesInRadius(z.x, z.y, z.r)) {
        this.hit(e, dot, def, { color: '#86efac' });
        if (e.alive) e.applySlow(def.caltropSlow, 0.7);
      }
    }, (g, z, fade) => {
      g.fillStyle(0x14532d, 0.3 * fade); g.fillCircle(z.x, z.y, z.r);
      g.lineStyle(2, 0x86efac, 0.6 * fade); g.strokeCircle(z.x, z.y, z.r);
      for (let i = 0; i < 8; i++) {
        const a = i / 8 * Math.PI * 2 + 0.3, rr = z.r * 0.7;
        g.lineStyle(2, 0xd1fae5, 0.7 * fade);
        g.lineBetween(z.x + Math.cos(a) * rr, z.y + Math.sin(a) * rr, z.x + Math.cos(a) * (rr + 8), z.y + Math.sin(a) * (rr + 8));
      }
    }, 5);
  }

  // ---------------------------------------------------------------- Volley
  volley(def, x, y) {
    const h = this.hero, d = this.dirTo(x, y), base = Math.atan2(d.y, d.x), dmg = this.dmg(def);
    const fan = (arc, count) => {
      for (let i = 0; i < count; i++) {
        const a = count === 1 ? base : base + (i / (count - 1) - 0.5) * arc;
        this.arrow(def, { x: Math.cos(a), y: Math.sin(a) }, def.speed, def.range, dmg, { pierce: def.pierce });
      }
    };
    if (def.ring) {   // tier III: a full ring of piercing arrows
      for (let i = 0; i < def.arrows; i++) {
        const a = base + i / def.arrows * Math.PI * 2;
        this.arrow(def, { x: Math.cos(a), y: Math.sin(a) }, def.speed, def.range, dmg, { pierce: def.pierce });
      }
    } else {
      fan(def.arc, def.arrows);
      if (def.bursts) {   // tier II: three volleys in quick succession
        for (let b = 1; b < def.bursts; b++) {
          this.scene.later(def.burstDelay * b, () => {
            if (!h.alive) return;
            fan(def.arc * (1 + def.burstArc * b), def.arrows);
            Sfx.play('arrow');
          });
        }
      }
    }
    h.facing = base;
    Sfx.play('arrow'); Sfx.play('swoosh');
  }

  // ---------------------------------------------------------------- Piercing Shot
  pierce(def, x, y) {
    const h = this.hero, dir = this.dirTo(x, y), dmg = this.dmg(def);
    const hitOne = (p, e) => {
      this.hit(e, dmg, def, { knock: { x: dir.x, y: dir.y, force: def.knock } });
      if (e.alive && def.vuln) e.applyVuln(def.vuln, def.vulnTime);   // tier II: rail shot marks
      Feel.burst(e.x, e.y, 0xffffff, 4);
    };
    let returned = false;
    const opts = { pierce: 9999, color: 0xffffff, onHit: hitOne };
    if (def.boomerang) opts.onExpire = (p, px, py) => {   // tier III: it comes back
      if (returned) return;
      returned = true;
      this.arrow(def, { x: -dir.x, y: -dir.y }, def.speed, def.range, dmg * def.returnMul,
        { x: px, y: py, pierce: 9999, color: 0xfff3c7, onHit: (pp, e) => { this.hit(e, dmg * def.returnMul, def, {}); Feel.burst(e.x, e.y, 0xfff3c7, 4); } });
      Sfx.play('shoot');
    };
    this.arrow(def, dir, def.speed, def.range, dmg, opts);
    h.facing = Math.atan2(dir.y, dir.x);
    Feel.shake(0.004, 80);
    Sfx.play('shoot');
  }

  // ---------------------------------------------------------------- Arrow Rain
  rain(def, x, y) {
    const h = this.hero, c = this.clampToRange(x, y, def.range), r = h.skillRadius(def.radius) * (1 + (def.grow || 0));
    const dmg = this.tickDmg(def);
    const hooks = {};
    if (def.finale) hooks.onEnd = (z) => {   // tier III: the sky falls in at the end
      const fr = z.r * def.finaleRadius;
      this.areaHit(z.x, z.y, fr, this.hero.skillDamage(def.dps) * def.finaleMul, def,
        { knock: def.finaleKnock });
      Feel.ring(z.x, z.y, fr, 0xfacc15, { from: 8, duration: 360, width: 9, fill: true });
      Feel.shake(0.01, 200);
      Sfx.play('explode');
    };
    this.zone(c.x, c.y, r, h.skillDuration(def.duration), def.tick, (z) => {
      for (const e of Combat.enemiesInRadius(z.x, z.y, z.r)) {
        this.hit(e, dmg, def);
        if (e.alive) e.applySlow(def.slow, def.tick + 0.2);
      }
      Sfx.play('arrow');
    }, (g, z, fade) => {
      g.fillStyle(0xa3e635, 0.1 * fade); g.fillCircle(z.x, z.y, z.r);
      g.lineStyle(2, 0xa3e635, 0.5 * fade); g.strokeCircle(z.x, z.y, z.r);
      g.lineStyle(2, 0xfacc15, 0.9 * fade);
      for (let i = 0; i < 9; i++) {
        const a = Math.random() * Math.PI * 2, rr = Math.sqrt(Math.random()) * z.r;
        const ax = z.x + Math.cos(a) * rr, ay = z.y + Math.sin(a) * rr;
        g.lineBetween(ax - 4, ay - 14, ax, ay);
      }
    }, 7, hooks);
    if (def.twin) {   // tier II: a second rain chases the nearest enemy
      const tr = this.zone(c.x, c.y, r * def.twinRadius, h.skillDuration(def.duration), def.tick, (z) => {
        for (const e of Combat.enemiesInRadius(z.x, z.y, z.r)) {
          this.hit(e, dmg * def.twinMul, def);
          if (e.alive) e.applySlow(def.slow, def.tick + 0.2);
        }
      }, (g, z, fade) => {
        g.fillStyle(0xa3e635, 0.08 * fade); g.fillCircle(z.x, z.y, z.r);
        g.lineStyle(2, 0xa3e635, 0.45 * fade); g.strokeCircle(z.x, z.y, z.r);
      }, 7, { step: (z, dt) => {   // it crawls after prey
        const t = Combat.enemiesByDistance(z.x, z.y, def.twinChase)[0];
        if (!t) return;
        const dx = t.x - z.x, dy = t.y - z.y, d = Math.hypot(dx, dy) || 1, move = Math.min(d, def.twinSpeed * dt);
        this.scene.pathing.moveUnit(z, dx / d * move, dy / d * move);
      } });
      tr.radius = 10;
    }
    Sfx.play('swoosh');
  }

  // ---------------------------------------------------------------- Explosive Trap
  trap(def, x, y) {
    const h = this.hero, c = this.clampToRange(x, y, def.range);
    const p = this.scene.pathing.nearestWalkable(c.x, c.y, 6);
    if (this.traps.length >= def.max) this.traps[0].dead = true;
    const trap = { x: p.x, y: p.y, arm: def.arm, life: def.life, dead: false, g: this.scene.add.graphics().setDepth(6) };
    trap.update = (dt) => {
      if (trap.dead) return this.dropTrap(trap);
      trap.arm -= dt; trap.life -= dt;
      if (trap.life <= 0) return this.dropTrap(trap);
      const g = trap.g, armed = trap.arm <= 0;
      g.clear();
      g.fillStyle(0x3f2a1a, 1); g.fillCircle(trap.x, trap.y, 10);
      g.lineStyle(2, 0xf97316, armed ? 0.6 + 0.4 * Math.sin(this.scene.stats.time * 8) : 0.3); g.strokeCircle(trap.x, trap.y, 10);
      g.fillStyle(armed ? 0xf97316 : 0x6b7280, 1); g.fillCircle(trap.x, trap.y, 3);
      if (!armed) return true;
      const trig = Combat.enemiesInRadius(trap.x, trap.y, def.trigger);
      if (!trig.length) return true;
      this.detonateTrap(def, trap);
      return this.dropTrap(trap);
    };
    this.traps.push(trap);
    this.addEffect(trap);
    Sfx.play('build');
  }

  detonateTrap(def, trap, allowNetwork = true) {
    const h = this.hero, r = h.skillRadius(def.radius), dmg = this.dmg(def), root = h.skillDuration(def.root);
    for (const e of Combat.enemiesInRadius(trap.x, trap.y, r)) {
      this.hit(e, dmg, def, { color: '#fdba74' });
      if (e.alive) e.applyStun(root);
    }
    Feel.ring(trap.x, trap.y, r, 0xf97316, { duration: 320, width: 7, fill: true });
    Feel.burst(trap.x, trap.y, 0xf97316, 18);
    Feel.shake(0.008, 140);
    Sfx.play('explode');
    if (def.cluster) {   // tier II: bomblets scatter
      for (let i = 0; i < def.cluster; i++) {
        const a = i / def.cluster * Math.PI * 2;
        this.scene.later(def.clusterDelay, () => {
          const bx = trap.x + Math.cos(a) * def.clusterOffset, by = trap.y + Math.sin(a) * def.clusterOffset;
          this.areaHit(bx, by, h.skillRadius(def.clusterRadius), dmg * def.clusterMul, def, { stun: root * 0.5 });
          Feel.ring(bx, by, h.skillRadius(def.clusterRadius), 0xf97316, { from: 4, duration: 260, width: 5, fill: true });
          Feel.burst(bx, by, 0xf97316, 8);
          Sfx.play('explode');
        });
      }
    }
    if (def.network && allowNetwork) {   // tier III: one trap sets off the rest
      for (const other of this.traps) {
        if (other === trap || other.dead || other.arm > 0) continue;
        other.dead = true;
        this.detonateTrap(def, other, false);
      }
    }
    if (def.scorchTime) {   // tier III: scorched ground remains
      const burn = h.skillDamage(def.scorchDps) * 0.5;
      this.zone(trap.x, trap.y, r * 0.9, h.skillDuration(def.scorchTime), 0.5, (z) => {
        for (const e of Combat.enemiesInRadius(z.x, z.y, z.r)) this.hit(e, burn, def, { color: '#fdba74' });
      }, (g, z, fade) => {
        g.fillStyle(0x5a2a1a, 0.4 * fade); g.fillCircle(z.x, z.y, z.r);
        g.fillStyle(0xff7a2a, 0.15 * fade); g.fillCircle(z.x, z.y, z.r * 0.7);
      }, 5);
    }
  }

  dropTrap(trap) {
    this.traps = this.traps.filter(t => t !== trap);
    return false;
  }

  // ---------------------------------------------------------------- Hunter's Mark
  mark(def, x, y) {
    const h = this.hero, t = this.pickTarget(x, y, def.range);
    if (!t) return false;
    if (this.marked && this.marked.e.alive) this.marked.e.applyMark(0, 0);
    const duration = h.skillDuration(def.duration);
    const targets = [t];
    if (def.pack) {   // tier II: the pack is branded too
      for (const e of Combat.enemiesByDistance(t.x, t.y, def.packRange)) {
        if (targets.length >= def.pack) break;
        if (!targets.includes(e)) targets.push(e);
      }
    }
    for (const e of targets) {
      e.applyMark(def.vuln, duration);
      if (def.slow) e.applySlow(def.slow, duration);
      this.markRing(e);
    }
    this.marked = { e: t, t: duration, def };
    if (!this.markFx) {
      this.markFx = this.addEffect({ g: this.scene.add.graphics().setDepth(34), update: (dt) => this.updateMark(dt) });
    }
    Sfx.play('ready');
  }

  markRing(e) { Feel.ring(e.x, e.y, e.radius + 16, 0xef4444, { from: 60, duration: 300, width: 3 }); }

  updateMark(dt) {
    const m = this.marked, g = this.markFx.g;
    g.clear();
    if (!m) return this.endMark();
    m.t -= dt;
    if (m.t <= 0) { this.marked = null; return this.endMark(); }
    if (!m.e.alive) {
      const def = m.def, dead = m.e;
      if (def.explode) {   // tier III: the marked kill explodes
        this.areaHit(dead.x, dead.y, this.hero.skillRadius(def.explodeRadius), this.hero.skillDamage(def.explodeDamage), def,
          { slow: def.explodeSlow, slowTime: def.explodeSlowTime });
        Feel.ring(dead.x, dead.y, this.hero.skillRadius(def.explodeRadius), 0xef4444, { from: 4, duration: 300, width: 5, fill: true });
        Feel.burst(dead.x, dead.y, 0xef4444, 12);
      }
      const n = def.jump || 1;
      const nexts = Combat.enemiesByDistance(dead.x, dead.y, def.jumpRange).slice(0, n);
      if (!nexts.length) { this.marked = null; return this.endMark(); }
      for (const e of nexts) {
        e.applyMark(def.vuln, m.t);
        if (def.slow) e.applySlow(def.slow, m.t);
        this.markRing(e);
      }
      if (def.explode) {   // tier III: a kill resets Mark
        const key = SKILL_KEYS.find(k => this.hero.skillIds[k] === 'mark');
        if (key) this.hero.resetCooldown(key);
      }
      m.e = nexts[0];
    }
    const e = m.e, y = headY(e) - 22, s = 6 + Math.sin(this.scene.stats.time * 8);
    g.lineStyle(2, 0xef4444, 0.9); g.strokeCircle(e.x, e.y, e.radius + 6);
    g.fillStyle(0xef4444, 1); g.fillTriangle(e.x - s, y - s, e.x + s, y - s, e.x, y + 2);
    return true;
  }

  endMark() { this.markFx = null; return false; }

  // ---------------------------------------------------------------- Rapid Fire
  rapid(def) {
    const h = this.hero, t = h.skillDuration(def.duration);
    h.applyAtkSpeed(def.atkSpeed, t, 'rapid');
    this.rapidT = t;
    this.rapidDef = def;
    Feel.ring(h.x, h.y, 50, 0xfde047, { from: 10, duration: 300, width: 4 });
    Sfx.play('ready');
  }

  // ---------------------------------------------------------------- Net Shot
  net(def, x, y) {
    const h = this.hero, dir = this.dirTo(x, y), dmg = this.dmg(def), root = h.skillDuration(def.root);
    this.arrow(def, dir, def.speed, def.range, dmg, {
      color: 0xd6d3d1, kind: 'ball',
      onHit: (p, e, px, py) => {
        for (const n of Combat.enemiesInRadius(px, py, def.netRadius)) {
          this.hit(n, dmg, def);
          if (!n.alive) continue;
          if (def.drag) {   // tier II: bola drags the catch inward
            const dx = px - n.x, dy = py - n.y, d = Math.hypot(dx, dy) || 1;
            const step = Math.min(def.drag, d);
            this.scene.pathing.moveUnit(n, dx / d * step, dy / d * step);
            n.syncGfx();
          }
          n.applyStun(n === e ? root : root * def.splashRoot);
          n.applyVuln(def.vuln, root);   // tangled: easy to hit
        }
        Feel.ring(px, py, def.netRadius, 0xd6d3d1, { from: 10, duration: 260, width: 3 });
        if (def.webTime) this.web(def, px, py);   // tier III: the net stays as a web
        Sfx.play('hit');
      },
    });
    this.dash({ x: -dir.x, y: -dir.y }, def.recoil, def.recoilSpeed, { color: 0xd6d3d1 });
    h.facing = Math.atan2(dir.y, dir.x);
    Sfx.play('shoot');
  }

  web(def, x, y) {
    const h = this.hero, r = h.skillRadius(def.webRadius);
    this.zone(x, y, r, h.skillDuration(def.webTime), 0.25, (z) => {
      for (const e of Combat.enemiesInRadius(z.x, z.y, z.r)) {
        e.applyStun(h.skillDuration(def.webRoot));
        e.applySlow(def.webSlow, 0.4);
      }
    }, (g, z, fade) => {
      g.lineStyle(1.5, 0xd6d3d1, 0.5 * fade); g.strokeCircle(z.x, z.y, z.r);
      for (let i = 0; i < 8; i++) {
        const a = i / 8 * Math.PI * 2;
        g.lineBetween(z.x, z.y, z.x + Math.cos(a) * z.r, z.y + Math.sin(a) * z.r);
        g.lineBetween(z.x + Math.cos(a) * z.r, z.y + Math.sin(a) * z.r, z.x + Math.cos(a + 0.8) * z.r, z.y + Math.sin(a + 0.8) * z.r);
      }
    }, 5);
  }

  // ---------------------------------------------------------------- Snipe
  snipe(def, x, y, key) {
    const h = this.hero, t = this.pickTarget(x, y, def.range);
    if (!t) return false;
    let left = def.channel;
    const g = this.scene.add.graphics().setDepth(34);
    this.channel = {
      g,
      update: (dt) => {
        g.clear();
        if (!t.alive || h.stunned) { g.destroy(); return true; }
        left -= dt;
        h.facing = Math.atan2(t.y - h.y, t.x - h.x);
        h.syncGfx();
        const k = 1 - left / def.channel;
        g.lineStyle(1 + 2 * k, 0xff3030, 0.3 + 0.6 * k); g.lineBetween(h.x, bodyY(h), t.x, bodyY(t));
        g.lineStyle(2, 0xff3030, 0.9); g.strokeCircle(t.x, t.y, t.radius + 22 * (1 - k) + 4);
        if (left > 0) return false;
        g.destroy();
        const dmg = this.dmg(def);
        const execute = def.execHp && t.hp / t.maxHp < def.execHp;   // tier III: deadeye
        const knock = { x: Math.cos(h.facing), y: Math.sin(h.facing), force: def.knock };
        const crit = { crit: true, knock };
        if (def.pierce) {   // tier II: through the target and everything behind it
          const ex = h.x + Math.cos(h.facing) * def.range, ey = h.y + Math.sin(h.facing) * def.range;
          for (const e of this.scene.enemies) {
            if (!e.alive || segDist(e.x, e.y, h.x, h.y, ex, ey) > def.width / 2 + e.radius) continue;
            if (execute && e === t) this.lethal(e, def, crit);
            else this.hit(e, dmg, def, crit);
            Feel.burst(e.x, e.y, 0xffffff, 8);
          }
        } else if (execute) {
          this.lethal(t, def, crit);
        } else {
          this.hit(t, dmg, def, { crit: true, knock: { x: t.x - h.x, y: t.y - h.y, force: def.knock } });
        }
        if (!t.alive && def.execHp) {   // deadeye kill resets Snipe
          h.resetCooldown(key);
          Feel.floatText(h.x, headY(h) - 26, 'DEADEYE', '#ffffff', 16, 800);
        }
        const tr = this.scene.add.graphics().setDepth(34);
        tr.lineStyle(4, 0xffffff, 1); tr.lineBetween(h.x, bodyY(h), t.x, bodyY(t));
        let f = 0.25;
        this.addEffect({ g: tr, update: (d) => { f -= d; tr.setAlpha(Math.max(0, f / 0.25)); return f > 0; } });
        Feel.burst(t.x, t.y, 0xffffff, 14);
        Feel.shake(0.01, 160);
        Feel.hitstop(CONFIG.feel.hitstop.ult);
        Sfx.play('cannon');
        return true;
      },
    };
    h.vx = 0; h.vy = 0;
    Sfx.play('ready');
  }

  update(dt) {
    super.update(dt);
    if (this.critT > 0) this.critT -= dt;
    if (this.critT <= 0) this.critFan = null;
    if (this.rapidT > 0) this.rapidT -= dt;
    if (this.rapidT <= 0) this.rapidDef = null;
  }
}
