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
          z.hit(e, dot, def, { color: Area.tones().num, elem: 'burn' });
          if (!e.alive) continue;
          if (def.root && !rootedSet.has(e)) {
            rootedSet.add(e);
            e.applyStun(h.skillDuration(def.root));
            Feel.burst(e.x, e.y, Area.ally, 5);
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
            Feel.ring(u.x, u.y, u.radius + 10, Area.ally, { from: 4, duration: 220, width: 2 });
          }
        }
      }
    }, 'wall', {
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
              this.hit(e, bDmg, def, { color: Area.tones().num, elem: 'burn' });
              if (e.alive && def.eruptStun) e.applyStun(h.skillDuration(def.eruptStun));
            }
          }
          for (let i = 0; i < 3; i++) {
            const k = i / 2;
            Feel.blast(z.x1 + (z.x2 - z.x1) * k, z.y1 + (z.y2 - z.y1) * k, 75, Area.ally, 300);
          }
          Sfx.play('explode');
        }
      },
    });
    Sfx.play('frost');
  }

  // ---------------------------------------------------------------- Meteor
  meteor(def, x, y) {
    const h = this.hero, c = this.clampToRange(x, y, def.range);
    const r = h.skillRadius(def.radius), dmg = this.dmg(def);
    Feel.meteor(c.x, c.y, r, def.warn);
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
    for (const e of Combat.enemiesInRadius(x, y, r)) this.hit(e, dmg, def, { color: Area.tones().num, knock: { x: e.x - x, y: e.y - y, force: def.knock } });
    Feel.blast(x, y, r, Area.ally, 460);
    Feel.shake(0.012, 220);
    Feel.hitstop(CONFIG.feel.hitstop.ult);
    Sfx.play('meteor');
    const burn = this.tickDmg(def, def.burnDps);
    this.zone(x, y, r * 0.8, h.skillDuration(def.burnTime), def.tick, (z) => {
      for (const e of Combat.enemiesInRadius(z.x, z.y, z.r)) z.hit(e, burn, def, { color: Area.tones().num, elem: 'burn' });
    }, 'embers');
    if (def.eruptions) {   // tier III: the crater erupts again and scorches
      for (let i = 1; i <= def.eruptions; i++) {
        this.scene.later(def.eruptionDelay * i, () => {
          if (!h.alive) return;
          for (const e of Combat.enemiesInRadius(x, y, r * 0.9)) {
            this.hit(e, dmg * 0.7, def, { color: Area.tones().num, knock: { x: e.x - x, y: e.y - y, force: def.knock } });
            if (e.alive) e.applyVuln(def.scorch, h.skillDuration(def.scorchTime));
          }
          Feel.blast(x, y, r * 0.9, Area.ally);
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
      Feel.ring(u.x, u.y, u.radius + 10, Area.ally, { from: 4, duration: 220, width: 2 });
    };
    for (let i = 0; i <= def.jumps && to; i++) {
      Feel.bolt(from, to, Area.ally);
      this.hit(to, dmg, def, { color: Area.tones().num, elem: 'shock' });
      if (to.alive && def.slow) to.applySlow(def.slow, def.slowTime);   // tier II: forked storm slows
      Feel.burst(to.x, to.y, Area.ally, 5);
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
            Feel.bolt(from, u, Area.ally);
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
    const c = { x, y, r: 34, look: 'cloud', g: this.scene.headless ? null : this.scene.add.graphics(), left: def.cloudTime, tickT: 0 };
    c.update = (dt) => {
      c.left -= dt; c.tickT -= dt;
      if (c.tickT <= 0) {
        c.tickT += def.cloudEvery;
        const targets = Combat.closestEnemiesCenter(c.x, c.y, def.cloudRange, def.cloudTargets || 1);
        for (const t of targets) {
          Feel.bolt({ x: c.x, y: c.y, height: 66 }, t, Area.ally);
          this.hit(t, this.dmg(def) * def.cloudMul, def, { color: Area.tones().num, elem: 'shock' });
          Feel.burst(t.x, t.y, Area.ally, 4);
        }
      }
      this.paint(c);
      return c.left > 0;
    };
    this.addEffect(c);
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
      Feel.blast(z.x, z.y, z.r * 1.1, Area.ally);
      Sfx.play('explode');
    };
    const z = this.zone(c.x, c.y, r, h.skillDuration(def.duration), def.tick, (z) => {
      for (const e of Combat.enemiesInRadius(z.x, z.y, z.r)) {
        z.hit(e, dmg, def, { color: Area.tones().num, elem: 'toxic' });
        if (!e.alive) { if (def.bloom) this.poolBloom(def, e.x, e.y, z.r); continue; }   // tier III: toxic bloom
        e.applySlow(def.slow, def.tick + (def.linger || 0.15));
      }
    }, 'puddle', hooks);
    if (def.creep) z.radius = 12;
    Sfx.play('frost');
  }

  poolBloom(def, x, y, r) {
    const bloomDmg = this.hero.skillDamage(def.dps) * def.tick * 0.7;
    this.zone(x, y, r * (def.bloomRadius || 0.5), this.hero.skillDuration(def.bloomTime), def.tick, (z) => {
      for (const e of Combat.enemiesInRadius(z.x, z.y, z.r)) {
        z.hit(e, bloomDmg, def, { color: Area.tones().num, elem: 'toxic' });
        if (e.alive) e.applySlow(def.slow, def.tick + 0.1);
      }
    }, 'puddle');
    Feel.burst(x, y, Area.ally, 8);
  }
}
