// Mage skills: Blink, Deep Freeze, Meteor, Chain Lightning, Poison Pool, Gravity Well, Flame Wall, Arcane Orb, Polymorph.

class MageKit extends HeroKit {
  constructor(hero) {
    super(hero);
    this.orbShot = null;   // Arcane Orb projectile in flight
    this.freeBlinkT = 0;   // Blink tier II: free second blink
    this.freeCast = false; // set while that free blink is being cast
    this.invulnToken = 0;  // Blink tier III: ignores stale invulnerability timers
  }

  drawEmblem(g) { g.fillStyle(0xe9d5ff, 1); g.fillCircle(0, 0, 4.5); }

  cancel() {
    super.cancel();
    this.freeBlinkT = 0;
    this.freeCast = false;
  }

  // ---------------------------------------------------------------- Blink
  blink(def, x, y) {
    const h = this.hero, c = this.clampToRange(x, y, def.range);
    const dest = this.scene.pathing.nearestWalkable(c.x, c.y, h.radius);
    const ox = h.x, oy = h.y, r = h.skillRadius(def.radius), dmg = this.dmg(def), slowT = h.skillDuration(def.slowTime);
    const nova = (nx, ny) => {
      for (const e of Combat.enemiesInRadius(nx, ny, r)) {
        this.hit(e, dmg, def, { color: '#9fe9ff' });
        if (!e.alive) continue;
        if (def.freeze) e.applyStun(h.skillDuration(def.freeze), true);   // tier II: frost step
        else e.applySlow(def.slow, slowT);
      }
      Feel.ring(nx, ny, r, 0x9fe9ff, { from: 10, duration: 320, width: 6, fill: true });
      Feel.burst(nx, ny, 0x9fe9ff, 10);
    };
    nova(ox, oy);
    h.afterimage(0xc77dff, 0.7, ox, oy);
    h.x = dest.x; h.y = dest.y; h.vx = 0; h.vy = 0;
    h.facing = Math.atan2(dest.y - oy, dest.x - ox);
    h.syncGfx();
    if (def.bothEnds) nova(h.x, h.y);   // tier III: both ends detonate
    Feel.ring(h.x, h.y, 30, 0xc77dff, { from: 4, duration: 220, width: 3 });
    if (def.invuln) {   // tier III: a moment of invulnerability
      h.invulnerable = true;
      const token = ++this.invulnToken;
      this.scene.later(def.invuln, () => { if (token === this.invulnToken) h.invulnerable = false; });
    }
    if (def.freeRecast && !this.freeCast) this.freeBlinkT = def.freeRecast;   // the free blink does not re-arm it
    Sfx.play('blink');
  }

  // ---------------------------------------------------------------- Deep Freeze
  freeze(def, x, y) {
    const h = this.hero, c = this.clampToRange(x, y, def.range);
    const r = h.skillRadius(def.radius), dmg = this.dmg(def), t = h.skillDuration(def.freeze);
    let any = false;
    const frozen = [];
    for (const e of Combat.enemiesInRadius(c.x, c.y, r)) {
      this.hit(e, dmg, def, { color: '#9fe9ff' });
      if (!e.alive) continue;
      e.applyStun(t, true);
      if (def.bonusVuln) e.applyVuln(def.bonusVuln, t);   // tier III: frozen things are brittle
      frozen.push(e);
      any = true;
      Feel.burst(e.x, e.y, 0x9fe9ff, 4);
    }
    Feel.ring(c.x, c.y, r, 0x5ee0ff, { from: 10, duration: 380, width: 7, fill: true });
    Feel.ring(c.x, c.y, r * 0.7, 0xffffff, { from: 10, duration: 300, width: 3 });
    Feel.shake(0.005, 120);
    if (any) Feel.hitstop(CONFIG.feel.hitstop.small);
    if (def.fieldTime) {   // tier II: the ground stays frozen
      const dot = this.hero.skillDamage(def.fieldDps) * 0.5;
      this.zone(c.x, c.y, r, h.skillDuration(def.fieldTime), def.fieldTick, (z) => {
        for (const e of Combat.enemiesInRadius(z.x, z.y, z.r)) {
          this.hit(e, dot, def, { color: '#9fe9ff' });
          if (e.alive) e.applySlow(def.fieldSlow, def.fieldTick + 0.2);
        }
      }, (g, z, fade) => {
        g.fillStyle(0x5ee0ff, 0.13 * fade); g.fillCircle(z.x, z.y, z.r);
        g.lineStyle(2, 0x9fe9ff, 0.5 * fade); g.strokeCircle(z.x, z.y, z.r);
        for (let i = 0; i < 7; i++) {
          const a = i / 7 * Math.PI * 2 + this.scene.stats.time * 0.4, rr = z.r * (0.3 + 0.5 * ((i * 0.37) % 1));
          g.lineStyle(1.5, 0xffffff, 0.35 * fade);
          g.lineBetween(z.x + Math.cos(a) * rr, z.y + Math.sin(a) * rr, z.x + Math.cos(a) * (rr + 10), z.y + Math.sin(a) * (rr + 10));
        }
      }, 5);
    }
    if (def.shatter && frozen.length) {   // tier III: frozen deaths shatter
      const seen = new Set(frozen);
      const sh = { g: null, update: () => {
        for (const e of seen) {
          if (e.alive) { if (!e.status.frozen) seen.delete(e); continue; }
          seen.delete(e);
          this.areaHit(e.x, e.y, h.skillRadius(def.shatterRadius), dmg * 0.5, def, { stun: h.skillDuration(def.shatterStun) });
          Feel.ring(e.x, e.y, h.skillRadius(def.shatterRadius), 0x9fe9ff, { from: 4, duration: 280, width: 5, fill: true });
          Feel.burst(e.x, e.y, 0x9fe9ff, 10);
          Sfx.play('frost');
        }
        return seen.size > 0;
      } };
      this.addEffect(sh);
    }
    Sfx.play('frost');
  }

  // ---------------------------------------------------------------- Meteor
  meteor(def, x, y) {
    const h = this.hero, c = this.clampToRange(x, y, def.range);
    const r = h.skillRadius(def.radius), dmg = this.dmg(def);
    let t = 0;
    this.addEffect({
      g: this.scene.add.graphics().setDepth(8),
      update(dt) {
        t += dt;
        const k = Math.min(1, t / def.warn), p = k * k, g = this.g;
        g.clear();
        g.fillStyle(0xff3020, 0.1 + 0.2 * p); g.fillCircle(c.x, c.y, r);
        g.lineStyle(2, 0xff5030, 0.85); g.strokeCircle(c.x, c.y, r);
        g.fillStyle(0xff5030, 0.3); g.fillCircle(c.x, c.y, r * p);
        const fy = c.y - 320 * (1 - p), fx = c.x + 150 * (1 - p);
        g.fillStyle(0xffb36b, 1); g.fillCircle(fx, fy, 16);
        g.fillStyle(0xff5030, 0.5); g.fillCircle(fx + 12, fy - 14, 10);
        return k < 1;
      },
    });
    this.scene.later(def.warn, () => {
      this.meteorImpact(def, c.x, c.y, r, 1);
      if (def.shower) {   // tier II: a shower follows the first rock
        for (let i = 1; i < def.shower; i++) {
          const a = i * 2.4, off = r * 0.9;
          this.scene.later(def.showerDelay * i, () => {
            if (!h.alive) return;
            this.meteorImpact(def, c.x + Math.cos(a) * off, c.y + Math.sin(a) * off, r * def.showerRadius, def.showerMul);
          });
        }
      }
    });
    Sfx.play('cry');
  }

  meteorImpact(def, x, y, r, mul = 1) {
    const h = this.hero, dmg = this.dmg(def) * mul;
    for (const e of Combat.enemiesInRadius(x, y, r)) this.hit(e, dmg, def, { color: '#ffb36b', knock: { x: e.x - x, y: e.y - y, force: def.knock } });
    Feel.ring(x, y, r, 0xff7a2a, { duration: 360, width: 8, fill: true });
    Feel.burst(x, y, 0xff5030, 24);
    Feel.burst(x, y, 0x5a3a2a, 12);
    Feel.shake(0.012, 220);
    Feel.hitstop(CONFIG.feel.hitstop.ult);
    Sfx.play('meteor');
    const burn = this.tickDmg(def, def.burnDps);
    this.zone(x, y, r * 0.8, h.skillDuration(def.burnTime), def.tick, (z) => {
      for (const e of Combat.enemiesInRadius(z.x, z.y, z.r)) this.hit(e, burn, def, { color: '#ff9a4a' });
    }, (g, z, fade) => {
      g.fillStyle(0x5a2a1a, 0.4 * fade); g.fillCircle(z.x, z.y, z.r);
      g.fillStyle(0xff7a2a, 0.15 * fade * (0.7 + 0.3 * Math.sin(this.scene.stats.time * 9))); g.fillCircle(z.x, z.y, z.r * 0.7);
    }, 5);
    if (def.eruptions) {   // tier III: the crater erupts again and scorches
      for (let i = 1; i <= def.eruptions; i++) {
        this.scene.later(def.eruptionDelay * i, () => {
          if (!h.alive) return;
          for (const e of Combat.enemiesInRadius(x, y, r * 0.9)) {
            this.hit(e, dmg * 0.7, def, { color: '#ffb36b', knock: { x: e.x - x, y: e.y - y, force: def.knock } });
            if (e.alive) e.applyVuln(def.scorch, h.skillDuration(def.scorchTime));
          }
          Feel.ring(x, y, r * 0.9, 0xffb347, { from: 8, duration: 320, width: 8, fill: true });
          Feel.shake(0.01, 180); Sfx.play('meteor');
        });
      }
    }
  }

  // ---------------------------------------------------------------- Chain Lightning
  lightning(def, x, y) {
    const h = this.hero, first = this.pickTarget(x, y, def.range);
    if (!first) return false;
    const hitSet = new Set([first]);
    let from = h, to = first, dmg = this.dmg(def), last = null;
    for (let i = 0; i <= def.jumps && to; i++) {
      this.bolt(from, to);
      this.hit(to, dmg, def, { color: '#bff4ff' });
      if (to.alive && def.slow) to.applySlow(def.slow, def.slowTime);   // tier II: forked storm slows
      Feel.burst(to.x, to.y, 0x7ee8ff, 5);
      dmg *= def.falloff;
      last = to;
      from = to;
      to = Combat.enemiesByDistance(from.x, from.y, def.jumpRange, hitSet)[0];
      if (to) hitSet.add(to);
    }
    if (def.cloudTime && last) this.stormCloud(def, last.x, last.y);   // tier III: the storm lingers
    Feel.shake(0.004, 90);
    Sfx.play('frost');
  }

  stormCloud(def, x, y) {
    const c = { x, y, g: this.scene.add.graphics().setDepth(7), left: def.cloudTime, tickT: 0 };
    c.update = (dt) => {
      c.left -= dt; c.tickT -= dt;
      if (c.tickT <= 0) {
        c.tickT += def.cloudEvery;
        const t = Combat.enemiesByDistance(c.x, c.y, def.cloudRange)[0];
        if (t) {
          this.bolt(c, t);
          this.hit(t, this.dmg(def) * def.cloudMul, def, { color: '#bff4ff' });
          Feel.burst(t.x, t.y, 0x7ee8ff, 4);
        }
      }
      const a = Math.max(0, Math.min(1, c.left / 0.4)), pulse = 0.7 + 0.3 * Math.sin(this.scene.stats.time * 8);
      c.g.clear();
      c.g.fillStyle(0x1a2a3a, 0.35 * a); c.g.fillCircle(c.x, c.y, 34);
      c.g.fillStyle(0x7ee8ff, 0.18 * a * pulse); c.g.fillCircle(c.x, c.y, 26);
      c.g.lineStyle(2, 0x7ee8ff, 0.6 * a); c.g.strokeCircle(c.x, c.y, 34);
      return c.left > 0;
    };
    this.addEffect(c);
  }

  bolt(a, b) {
    const g = this.scene.add.graphics().setDepth(33), ay = bodyY(a), by = bodyY(b);   // body to body
    const draw = (w, col) => {
      g.lineStyle(w, col, 1);
      g.beginPath(); g.moveTo(a.x, ay);
      for (let k = 1; k < 4; k++) {
        const t = k / 4;
        g.lineTo(a.x + (b.x - a.x) * t + (Math.random() - 0.5) * 26, ay + (by - ay) * t + (Math.random() - 0.5) * 26);
      }
      g.lineTo(b.x, by); g.strokePath();
    };
    draw(5, 0x7ee8ff); draw(2, 0xffffff);
    let t = 0.22;
    this.addEffect({ g, update: (dt) => { t -= dt; g.setAlpha(Math.max(0, t / 0.22)); return t > 0; } });
  }

  // ---------------------------------------------------------------- Poison Pool
  pool(def, x, y) {
    const h = this.hero, c = this.clampToRange(x, y, def.range), r = h.skillRadius(def.radius);
    const dmg = this.tickDmg(def);
    const hooks = {};
    if (def.creep) hooks.step = (z, dt) => {   // tier II: the plague crawls toward prey
      const t = Combat.enemiesByDistance(z.x, z.y, 420)[0];
      if (!t) return;
      const dx = t.x - z.x, dy = t.y - z.y, d = Math.hypot(dx, dy) || 1;
      const move = Math.min(d, def.creep * dt);
      this.scene.pathing.moveUnit(z, dx / d * move, dy / d * move);
    };
    if (def.erupt) hooks.onEnd = (z) => {   // tier III: the pool erupts when it expires
      this.areaHit(z.x, z.y, z.r * 1.1, this.hero.skillDamage(def.dps) * def.erupt, def,
        { slow: def.slow, slowTime: h.skillDuration(def.eruptSlowTime) });
      Feel.ring(z.x, z.y, z.r * 1.1, 0x7cd63c, { from: 8, duration: 320, width: 8, fill: true });
      Feel.burst(z.x, z.y, 0x9be86a, 18);
      Sfx.play('explode');
    };
    const z = this.zone(c.x, c.y, r, h.skillDuration(def.duration), def.tick, (z) => {
      for (const e of Combat.enemiesInRadius(z.x, z.y, z.r)) {
        this.hit(e, dmg, def, { color: '#9be86a' });
        if (!e.alive) { if (def.bloom) this.poolBloom(def, e.x, e.y, z.r); continue; }   // tier III: toxic bloom
        e.applySlow(def.slow, def.tick + (def.linger || 0.15));
      }
      const a = Math.random() * Math.PI * 2, rr = Math.sqrt(Math.random()) * z.r * 0.9;
      Feel.burst(z.x + Math.cos(a) * rr, z.y + Math.sin(a) * rr, 0x9be86a, 2);
    }, (g, z, fade) => {
      g.fillStyle(0x4f9a2a, 0.28 * fade); g.fillCircle(z.x, z.y, z.r);
      g.fillStyle(0x7cd63c, 0.18 * fade); g.fillCircle(z.x, z.y, z.r * (0.55 + 0.1 * Math.sin(this.scene.stats.time * 5)));
      g.lineStyle(2, 0x9be86a, 0.7 * fade); g.strokeCircle(z.x, z.y, z.r);
    }, 6, hooks);
    if (def.creep) z.radius = 12;
    Feel.ring(c.x, c.y, r, 0x7cd63c, { from: 10, duration: 260, width: 4 });
    Sfx.play('frost');
  }

  poolBloom(def, x, y, r) {
    const bloomDmg = this.hero.skillDamage(def.dps) * def.tick * 0.7;
    this.zone(x, y, r * (def.bloomRadius || 0.5), this.hero.skillDuration(def.bloomTime), def.tick, (z) => {
      for (const e of Combat.enemiesInRadius(z.x, z.y, z.r)) {
        this.hit(e, bloomDmg, def, { color: '#9be86a' });
        if (e.alive) e.applySlow(def.slow, def.tick + 0.1);
      }
    }, (g, z, fade) => {
      g.fillStyle(0x7cd63c, 0.3 * fade); g.fillCircle(z.x, z.y, z.r);
      g.lineStyle(2, 0x9be86a, 0.7 * fade); g.strokeCircle(z.x, z.y, z.r);
    });
    Feel.burst(x, y, 0x9be86a, 8);
  }

  // ---------------------------------------------------------------- Gravity Well
  gravity(def, x, y) {
    const h = this.hero, c = this.clampToRange(x, y, def.range), r = h.skillRadius(def.radius);
    const p = this.scene.pathing, dmg = this.dmg(def), ir = h.skillRadius(def.implodeRadius);
    let spin = 0;
    const implode = (z, mul) => {
      const before = Combat.enemiesInRadius(z.x, z.y, ir);
      for (const e of before) this.hit(e, dmg * mul, def, { color: '#d8b4fe' });
      if (def.novaRadius) {   // tier III: every kill throws a shockwave
        for (const e of before) {
          if (e.alive) continue;
          this.areaHit(e.x, e.y, h.skillRadius(def.novaRadius), dmg * 0.35, def, { stun: h.skillDuration(def.novaStun) });
          Feel.ring(e.x, e.y, h.skillRadius(def.novaRadius), 0xc77dff, { from: 4, duration: 280, width: 5, fill: true });
        }
      }
      Feel.ring(z.x, z.y, ir, 0xc77dff, { from: z.r, duration: 280, width: 7, fill: true });
      Feel.burst(z.x, z.y, 0xc77dff, 20);
      Feel.shake(0.01, 180);
      Feel.hitstop(CONFIG.feel.hitstop.charge);
      Sfx.play('explode');
    };
    this.zone(c.x, c.y, r, h.skillDuration(def.duration), 1 / 30, (z) => {
      for (const e of Combat.enemiesInRadius(z.x, z.y, z.r)) {
        const dx = z.x - e.x, dy = z.y - e.y, d = Math.hypot(dx, dy);
        if (d < 10) continue;
        const step = Math.min(d - 8, def.pull / 30 / (e.knockResist || 1));
        p.moveUnit(e, dx / d * step, dy / d * step);
        e.syncGfx();
        if (d < z.r * 0.45) {   // tier II: held at the centre, stunned and crushed
          if (def.holdStun) e.applyStun(h.skillDuration(def.holdStun));
          if (def.crushDps) this.hit(e, h.skillDamage(def.crushDps) / 30, def, { color: '#d8b4fe' });
        }
      }
    }, (g, z, fade) => {
      spin += 0.12;
      g.fillStyle(0x1a0f2e, 0.35 * fade); g.fillCircle(z.x, z.y, z.r);
      g.lineStyle(2, 0x6b4dca, 0.6 * fade); g.strokeCircle(z.x, z.y, z.r);
      for (let i = 0; i < 3; i++) {
        const a = spin + i * Math.PI * 2 / 3, rr = z.r * (0.3 + 0.6 * ((spin * 0.3 + i / 3) % 1));
        g.fillStyle(0xc77dff, 0.7 * fade); g.fillCircle(z.x + Math.cos(a) * rr, z.y + Math.sin(a) * rr, 3);
      }
      g.fillStyle(0x000000, 0.9 * fade); g.fillCircle(z.x, z.y, 14);
      g.lineStyle(3, 0xc77dff, fade); g.strokeCircle(z.x, z.y, 16);
    }, 7, { onEnd: (z) => {
      implode(z, 1);
      if (def.double) this.scene.later(0.45, () => { if (h.alive) implode(z, 0.8); });   // tier III: supernova
    } });
    Sfx.play('blink');
  }

  // ---------------------------------------------------------------- Flame Wall
  flamewall(def, x, y) {
    const h = this.hero, c = this.clampToRange(x, y, def.range), w = this.wallEnds(c, def);
    const dmg = this.tickDmg(def), dir = this.dirTo(c.x, c.y), duration = h.skillDuration(def.duration);
    const burns = this.flameBurns(def, duration);
    this.zone(c.x, c.y, 0, duration, def.tick, () => {
      for (const e of this.scene.enemies) {
        if (!e.alive || segDist(e.x, e.y, w.ax, w.ay, w.bx, w.by) > def.width / 2 + e.radius) continue;
        this.hit(e, dmg, def, { color: '#ffb36b' });
        if (!e.alive) continue;
        burns.set(e, def.burnTime);   // crossing sets them alight
        if (def.slow) e.applySlow(def.slow, 0.4);
      }
      const t = Math.random();
      Feel.burst(w.ax + (w.bx - w.ax) * t, w.ay + (w.by - w.ay) * t, 0xff7a2a, 2);
    }, (g, z, fade) => {
      const fl = 0.75 + 0.25 * Math.sin(this.scene.stats.time * 13);
      g.lineStyle(def.width + 8, 0xff3020, 0.25 * fade); g.lineBetween(w.ax, w.ay, w.bx, w.by);
      g.lineStyle(def.width * fl, 0xff7a2a, 0.6 * fade); g.lineBetween(w.ax, w.ay, w.bx, w.by);
      g.lineStyle(def.width * 0.3, 0xffd23f, 0.8 * fade); g.lineBetween(w.ax, w.ay, w.bx, w.by);
    }, 6, {
      step: (z, dt) => {   // tier II: the inferno creeps forward
        if (!def.moveSpeed) return;
        const s = def.moveSpeed * dt;
        w.ax += dir.x * s; w.ay += dir.y * s; w.bx += dir.x * s; w.by += dir.y * s;
      },
      onEnd: () => {
        const mx = (w.ax + w.bx) / 2, my = (w.ay + w.by) / 2;
        if (def.scorchTime) {   // tier III: burning ground is left behind
          const burn = this.hero.skillDamage(def.dps) * 0.5;
          this.zone(mx, my, h.skillRadius(def.length) / 2, h.skillDuration(def.scorchTime), 0.5, (b) => {
            for (const e of Combat.enemiesInRadius(b.x, b.y, b.r)) this.hit(e, burn, def, { color: '#ff9a4a' });
          }, (g, b, fade) => {
            g.fillStyle(0x5a2a1a, 0.35 * fade); g.fillCircle(b.x, b.y, b.r);
            g.fillStyle(0xff7a2a, 0.14 * fade); g.fillCircle(b.x, b.y, b.r * 0.7);
          }, 5);
        }
        if (def.novaRadius) {
          this.areaHit(mx, my, h.skillRadius(def.novaRadius), this.hero.skillDamage(def.dps) * 1.5, def,
            { knock: def.novaKnock });
          Feel.ring(mx, my, h.skillRadius(def.novaRadius), 0xff7a2a, { from: 8, duration: 340, width: 8, fill: true });
          Feel.shake(0.008, 160); Sfx.play('explode');
        }
      },
    });
    Sfx.play('explode');
  }

  // Flame Wall's burn: everything that touched the wall keeps burning for def.burnTime s after it last did.
  // Returns the map (enemy -> s left) the wall refreshes; the effect outlives the wall by one burn.
  flameBurns(def, duration) {
    const burns = new Map(), tick = this.tickDmg(def, def.burnDps);
    let left = duration + def.burnTime, tickT = def.tick;
    this.addEffect({ g: null, update: (dt) => {
      left -= dt; tickT -= dt;
      if (tickT <= 0) {
        tickT += def.tick;
        for (const [e, t] of burns) {
          if (!e.alive || t <= 0) { burns.delete(e); continue; }
          this.hit(e, tick, def, { color: '#ff9a4a', noNumber: Math.random() < 0.5 });
          burns.set(e, t - def.tick);
        }
      }
      return left > 0;
    } });
    return burns;
  }

  // ---------------------------------------------------------------- Arcane Orb
  orb(def, x, y) {
    const h = this.hero, dir = this.dirTo(x, y), dmg = this.dmg(def);
    const seek = def.seek ? Combat.enemiesByDistance(h.x, h.y, def.range * 0.6)[0] : null;
    this.orbShot = this.scene.spawnProjectile({
      x: h.x + dir.x * 16, y: h.y + dir.y * 16, dir, speed: def.speed, maxDist: def.range, hitTeam: 'enemy',
      pierce: 9999, color: 0xd8b4fe, kind: 'bolt', radius: def.width / 2,
      homing: !!def.seek, target: seek,
      onHit: (p, e) => {
        this.hit(e, dmg, def, { color: '#e9d5ff' });
        if (e.alive && def.vuln) e.applyVuln(def.vuln, def.vulnTime);   // tier II: the orb brands what it crosses
        Feel.burst(e.x, e.y, 0xd8b4fe, 3);
      },
      onExpire: (p, px, py) => {
        if (this.orbShot === p) this.orbShot = null;
        this.burstOrb(def, px, py, true);
      },
    });
    Sfx.play('blink');
  }

  burstOrb(def, x, y, allowSplit = false) {
    const h = this.hero, r = h.skillRadius(def.burstRadius), dmg = h.skillDamage(def.burstDamage);
    for (const e of Combat.enemiesInRadius(x, y, r)) this.hit(e, dmg, def, { color: '#e9d5ff', knock: { x: e.x - x, y: e.y - y, force: def.burstKnock } });
    Feel.ring(x, y, r, 0xd8b4fe, { duration: 300, width: 6, fill: true });
    Feel.burst(x, y, 0xd8b4fe, 16);
    Feel.shake(0.006, 120);
    Sfx.play('explode');
    if (allowSplit && def.split) {   // tier III: Trinity splits at the burst point
      for (let i = 0; i < def.split; i++) {
        const a = i / def.split * Math.PI * 2;
        this.scene.spawnProjectile({
          x, y, dir: { x: Math.cos(a), y: Math.sin(a) }, speed: def.speed * def.splitSpeed, maxDist: def.splitRange, hitTeam: 'enemy',
          pierce: 9999, color: 0xd8b4fe, kind: 'bolt', radius: def.width / 2,
          onHit: (p, e) => this.hit(e, dmg * def.splitMul, def, { color: '#e9d5ff' }),
          onExpire: (p, px, py) => this.burstOrb(def, px, py, false),
        });
      }
    }
  }

  recast(key, x, y) {
    const h = this.hero, id = h.skillIds[key];
    if (h.stunned || this.busy) return false;   // recasts respect the same gate as tryCast
    if (id === 'blink' && this.freeBlinkT > 0) {   // tier II: one free follow-up blink (the cooldown keeps running)
      this.freeBlinkT = 0;
      this.freeCast = true;
      h.cancelWindup();
      this.blink(h.skillDef(key), x, y);
      this.freeCast = false;
      this.scene.events.emit('skillCast', key);
      return true;
    }
    if (id !== 'orb' || !this.orbShot || !this.orbShot.alive) return false;
    const p = this.orbShot;
    this.orbShot = null;
    p.destroy();
    this.burstOrb(h.skillDef(key), p.x, p.y, true);
    return true;
  }

  // ---------------------------------------------------------------- Polymorph
  polymorph(def, x, y) {
    const h = this.hero, c = this.clampToRange(x, y, def.range), r = h.skillRadius(def.radius);
    const list = [], affected = new Set();
    for (const e of Combat.enemiesInRadius(c.x, c.y, r)) {
      const t = h.skillDuration(e.isBoss ? def.bossDuration : def.duration);
      e.applyPoly(t);
      if (def.vuln) e.applyVuln(def.vuln, t);   // tier II: helpless and brittle
      affected.add(e);
      list.push({ e, done: false });
      Feel.burst(e.x, e.y, 0xff9ad5, 6);
    }
    if (def.bomb && list.length) {   // tier III: sheep bomb
      const bombDmg = h.skillDamage(def.bombDamage);
      this.addEffect({ g: null, update: () => {
        let any = false;
        for (const it of list) {
          if (it.done) continue;
          const e = it.e;
          if (!e.alive) {   // a critter kill spreads the polymorph
            it.done = true;
            if (def.spreadRange) {
              const next = Combat.enemiesByDistance(e.x, e.y, def.spreadRange).find(n => !affected.has(n));
              if (next) {
                const t = h.skillDuration(def.duration) * 0.6;
                next.applyPoly(t);
                if (def.vuln) next.applyVuln(def.vuln, t);
                affected.add(next);
                list.push({ e: next, done: false });
                Feel.ring(next.x, next.y, next.radius + 10, 0xff9ad5, { from: 4, duration: 240, width: 3 });
              }
            }
            continue;
          }
          if (e.status.polyT > 0) { any = true; continue; }
          it.done = true;   // the spell ends: the sheep pops
          this.areaHit(e.x, e.y, h.skillRadius(def.bombRadius), bombDmg, def, { stun: h.skillDuration(def.bombStun) });
          Feel.ring(e.x, e.y, h.skillRadius(def.bombRadius), 0xff9ad5, { from: 4, duration: 300, width: 5, fill: true });
          Feel.burst(e.x, e.y, 0xff9ad5, 10);
          Sfx.play('explode');
        }
        return any;
      } });
    }
    Feel.ring(c.x, c.y, r, 0xff9ad5, { from: 10, duration: 340, width: 5, fill: true });
    Sfx.play('blink');
  }

  update(dt) {
    super.update(dt);
    if (this.freeBlinkT > 0) this.freeBlinkT -= dt;
  }
}
