// Mage skills: Chain Lightning (with ally relay & buff), Plasma Wall (DPS + slow + projectile amp + ally haste/shield),
// Poison Pool; ultimate Meteor.

class MageKit extends HeroKit {
  drawEmblem(g) { g.fillStyle(0xe9d5ff, 1); g.fillCircle(0, 0, 4.5); }

  // ---------------------------------------------------------------- Plasma Wall (Parede de Plasma)
  wall(def, x, y) {
    const h = this.hero, c = this.clampToRange(x, y, def.range), dir = this.dirTo(c.x, c.y);
    const seg = this.wallSegment(c, dir, h.skillRadius(def.length)), thick = def.thick;
    const dot = this.tickDmg(def), dur = h.skillDuration(def.duration);

    const wallRef = Object.assign({ ampMul: def.ampMul, owner: h, def }, seg);
    this.scene.plasmaWalls.push(wallRef);
    const shieldCds = new Map(), rootedSet = new Set();

    this.segmentZone(seg, thick, dur, def.tick, (z) => {
      for (const e of Combat.enemiesInRadius(z.cx, z.cy, z.scanR)) {
        if (this.pointToSegDist(e.x, e.y, z) <= thick / 2 + e.radius) {
          z.hit(e, dot, def, { color: '#e879f9', elem: 'burn' });
          if (!e.alive) continue;
          if (def.root && !rootedSet.has(e)) {
            rootedSet.add(e);
            e.applyStun(h.skillDuration(def.root));
            Feel.burst(e.x, e.y, 0xe879f9, 5);
          }
          e.applySlow(def.slow, def.tick + def.slowLinger);
          if (def.vuln) e.applyVuln(def.vuln, def.tick + def.slowLinger);
        }
      }
      for (const u of Combat.playerUnitsInRadius(z.cx, z.cy, z.scanR)) {
        if (this.pointToSegDist(u.x, u.y, z) <= thick / 2 + u.radius) {
          if (def.allyHaste) u.applyHaste(def.allyHaste, def.allyHasteTime);
          if (def.allyShield && !shieldCds.has(u)) {
            u.applyTempShield(u.maxHp * def.allyShield, def.allyShieldTime);
            shieldCds.set(u, def.allyShieldCd);
            Feel.ring(u.x, u.y, u.radius + 10, 0xe879f9, { from: 4, duration: 220, width: 2 });
          }
        }
      }
    }, (g, z, fade) => {
      const pulse = 0.75 + 0.25 * Math.sin(this.scene.stats.time * 10);
      g.lineStyle(thick, 0xa855f7, 0.22 * fade * pulse); g.lineBetween(z.x1, z.y1, z.x2, z.y2);
      g.lineStyle(12, 0xe879f9, 0.55 * fade * pulse); g.lineBetween(z.x1, z.y1, z.x2, z.y2);
      g.lineStyle(3, 0xffffff, 0.85 * fade); g.lineBetween(z.x1, z.y1, z.x2, z.y2);
      g.fillStyle(0xe879f9, 0.9 * fade); g.fillCircle(z.x1, z.y1, 6); g.fillCircle(z.x2, z.y2, 6);
    }, 7, {
      step: (z, dt) => {
        for (const [u, cd] of shieldCds) {
          if (cd - dt <= 0) shieldCds.delete(u); else shieldCds.set(u, cd - dt);
        }
      },
      onEnd: (z) => {
        const idx = this.scene.plasmaWalls.indexOf(wallRef);
        if (idx >= 0) this.scene.plasmaWalls.splice(idx, 1);
        if (def.eruptMul) {   // tier III: wall detonates along its length on expiry
          const bDmg = h.skillDamage(def.dps) * def.eruptMul;
          for (const e of Combat.enemiesInRadius(z.cx, z.cy, z.scanR + def.eruptPad)) {
            if (this.pointToSegDist(e.x, e.y, z) <= thick + def.eruptPad + e.radius) {
              this.hit(e, bDmg, def, { color: '#e879f9', elem: 'burn' });
              if (e.alive && def.eruptStun) e.applyStun(h.skillDuration(def.eruptStun));
            }
          }
          for (let i = 0; i < 3; i++) {
            const k = i / 2;
            Feel.ring(z.x1 + (z.x2 - z.x1) * k, z.y1 + (z.y2 - z.y1) * k, 75, 0xe879f9, { from: 8, duration: 280, width: 6, fill: true });
          }
          Sfx.play('explode');
        }
      },
    });
    Feel.ring(c.x, c.y, 45, 0xe879f9, { from: 8, duration: 280, width: 4 });
    Sfx.play('frost');
  }

  // ---------------------------------------------------------------- Meteor
  meteor(def, x, y) {
    const h = this.hero, c = this.clampToRange(x, y, def.range);
    const r = h.skillRadius(def.radius), dmg = this.dmg(def);
    if (!this.scene.headless) {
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
    }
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
      for (const e of Combat.enemiesInRadius(z.x, z.y, z.r)) z.hit(e, burn, def, { color: '#ff9a4a', elem: 'burn' });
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

  // ---------------------------------------------------------------- Chain Lightning (with Ally Relay & Energize)
  lightning(def, x, y) {
    const h = this.hero, first = this.pickTarget(x, y, def.range);
    if (!first) return false;
    const hitSet = new Set([first]), allySeen = new Set([h]);
    let from = h, to = first, dmg = this.dmg(def), last = null, relays = 0;
    const buffAlly = (u) => {
      if (!u.alive || allySeen.has(u)) return;
      allySeen.add(u);
      if (def.allyAtkSpeed) u.applyAtkSpeed(def.allyAtkSpeed, def.allyBuffTime || 2.5, 'tesla');
      Feel.ring(u.x, u.y, u.radius + 10, 0x7ee8ff, { from: 4, duration: 220, width: 2 });
    };
    for (let i = 0; i <= def.jumps && to; i++) {
      this.bolt(from, to);
      this.hit(to, dmg, def, { color: '#bff4ff', elem: 'shock' });
      if (to.alive && def.slow) to.applySlow(def.slow, def.slowTime);   // tier II: forked storm slows
      Feel.burst(to.x, to.y, 0x7ee8ff, 5);
      // Energize nearby allies fighting around the struck enemy
      if (def.allyAtkSpeed) {
        for (const u of Combat.playerUnitsInRadius(to.x, to.y, def.allyBuffRadius)) buffAlly(u);
      }
      dmg *= def.falloff;
      last = to;
      from = to;
      to = Combat.closestEnemyCenter(from.x, from.y, def.jumpRange, hitSet);
      // Ally relay: if no enemy is directly in jumpRange, bounce through an ally to reach farther enemies
      if (!to && relays < (def.allyRelays || 3)) {
        for (const u of Combat.playerUnitsInRadius(from.x, from.y, def.jumpRange)) {
          if (allySeen.has(u)) continue;
          const bridged = Combat.closestEnemyCenter(u.x, u.y, def.jumpRange, hitSet);
          if (bridged) {
            this.bolt(from, u);
            buffAlly(u);
            from = u;
            to = bridged;
            relays++;
            break;
          }
        }
      }
      if (to) hitSet.add(to);
    }
    if (def.cloudTime && last) this.stormCloud(def, last.x, last.y);   // tier III: the storm lingers
    Feel.shake(0.004, 90);
    Sfx.play('frost');
  }

  stormCloud(def, x, y) {
    const c = { x, y, g: this.scene.headless ? null : this.scene.add.graphics().setDepth(7), left: def.cloudTime, tickT: 0 };
    c.update = (dt) => {
      c.left -= dt; c.tickT -= dt;
      if (c.tickT <= 0) {
        c.tickT += def.cloudEvery;
        const targets = Combat.closestEnemiesCenter(c.x, c.y, def.cloudRange, def.cloudTargets || 1);
        for (const t of targets) {
          this.bolt(c, t);
          this.hit(t, this.dmg(def) * def.cloudMul, def, { color: '#bff4ff', elem: 'shock' });
          Feel.burst(t.x, t.y, 0x7ee8ff, 4);
        }
      }
      if (c.g) {
        const a = Math.max(0, Math.min(1, c.left / 0.4)), pulse = 0.7 + 0.3 * Math.sin(this.scene.stats.time * 8);
        c.g.clear();
        c.g.fillStyle(0x1a2a3a, 0.35 * a); c.g.fillCircle(c.x, c.y, 34);
        c.g.fillStyle(0x7ee8ff, 0.18 * a * pulse); c.g.fillCircle(c.x, c.y, 26);
        c.g.lineStyle(2, 0x7ee8ff, 0.6 * a); c.g.strokeCircle(c.x, c.y, 34);
      }
      return c.left > 0;
    };
    this.addEffect(c);
  }

  bolt(a, b) {
    if (this.scene.headless) return;
    const g = this.scene.add.graphics().setDepth(33), ay = bodyY(a), by = bodyY(b);   // body to body
    const draw = (w, col) => {
      g.lineStyle(w, col, 1);
      g.beginPath(); g.moveTo(a.x, ay);
      for (let k = 1; k < 4; k++) {
        const t = k / 4;
        const jx = Math.sin((a.x + b.x) * 0.1 + k * 7.13) * 13, jy = Math.cos((ay + by) * 0.1 + k * 5.71) * 13;
        g.lineTo(a.x + (b.x - a.x) * t + jx, ay + (by - ay) * t + jy);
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
      const t = Combat.closestEnemyCenter(z.x, z.y, 420);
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
        z.hit(e, dmg, def, { color: '#9be86a', elem: 'toxic' });
        if (!e.alive) { if (def.bloom) this.poolBloom(def, e.x, e.y, z.r); continue; }   // tier III: toxic bloom
        e.applySlow(def.slow, def.tick + (def.linger || 0.15));
      }
      if (Feel.enabled) {
        const a = Math.random() * Math.PI * 2, rr = Math.sqrt(Math.random()) * z.r * 0.9;
        Feel.burst(z.x + Math.cos(a) * rr, z.y + Math.sin(a) * rr, 0x9be86a, 2);
      }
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
        z.hit(e, bloomDmg, def, { color: '#9be86a', elem: 'toxic' });
        if (e.alive) e.applySlow(def.slow, def.tick + 0.1);
      }
    }, (g, z, fade) => {
      g.fillStyle(0x7cd63c, 0.3 * fade); g.fillCircle(z.x, z.y, z.r);
      g.lineStyle(2, 0x9be86a, 0.7 * fade); g.strokeCircle(z.x, z.y, z.r);
    });
    Feel.burst(x, y, 0x9be86a, 8);
  }
}
