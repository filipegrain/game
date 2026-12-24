// Mage skills: Shoulder Missile Salvo (Salva de Mísseis), Plasma Wall (DPS + slow + projectile amp + ally haste/shield),
// Poison Pool; ultimate Meteor.

class MageKit extends HeroKit {
  constructor(hero) {
    super(hero);
    this.missileT = 0;
    this.missileTick = 0;
    this.missileDef = null;
    this.missileSide = 1;
  }

  drawEmblem(g) { g.fillStyle(0xe9d5ff, 1); g.fillCircle(0, 0, 4.5); }

  skillLabel(k) {
    if (this.hero.skillIds[k] === 'missiles' && this.missileT > 0) return 'MÍSSEIS ' + Math.ceil(this.missileT);
    return '';
  }

  cancel() {
    super.cancel();
    this.missileT = 0;
    this.missileDef = null;
  }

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
      for (const u of Combat.playerUnitsInRadius(z.cx, z.cy, z.scanR, true)) {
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

  // ---------------------------------------------------------------- Salva de Mísseis (Shoulder Missile Pods)
  missiles(def) {
    const h = this.hero, t = h.skillDuration(def.duration);
    this.missileT = t;
    this.missileTick = 0;
    this.missileDef = def;
    Feel.ring(h.x, h.y, 44, Area.ally, { from: 6, duration: 260, width: 2 });
    Sfx.play('missile');
  }

  update(dt) {
    super.update(dt);
    if (this.hero.flying) return;   // no attacks in the air: the salvos resume on landing
    if (this.missileT <= 0) { this.missileDef = null; return; }
    this.missileT -= dt;
    const h = this.hero, def = this.missileDef;
    if (!h.alive || h.stunned || !def) return;
    this.missileTick -= dt;
    if (this.missileTick <= 0) {
      this.missileTick += def.interval;
      const targets = Combat.closestEnemiesCenter(h.x, h.y, def.range, def.salvo);
      if (targets.length) {
        const dmg = this.dmg(def);
        const splash = h.skillRadius(def.splash);
        for (let i = 0; i < def.salvo; i++) {
          const tgt = targets[i % targets.length];
          const s = (this.missileSide = -this.missileSide);
          const pod = CONFIG.view.missilePod;
          const lx = h.x + s * pod.side, ly = h.y, lh = pod.height + (h.airLift || 0);
          Feel.burst(lx, ly - lh, Area.ally, 3);
          this.scene.spawnProjectile({
            x: lx, y: ly, launchHeight: lh, target: tgt, speed: def.speed, kind: 'arrow', radius: 5,
            onHit: (p, e, px, py) => {
              for (const ao of Combat.enemiesInRadius(px, py, splash)) {
                this.hit(ao, dmg, def, { color: Area.tones().num });
                if (ao.alive && def.vuln) ao.applyVuln(def.vuln, h.skillDuration(def.vulnTime));
              }
              Feel.ring(px, py, splash, Area.ally, { from: 6, duration: 200, width: 2 });
              Feel.burst(px, py, Area.ally, 5);
              if (def.burnDps) {
                const burn = this.tickDmg(def, def.burnDps);
                this.zone(px, py, splash * def.burnRadiusMul, h.skillDuration(def.burnTime), def.tick, (z) => {
                  for (const be of Combat.enemiesInRadius(z.x, z.y, z.r)) z.hit(be, burn, def, { color: Area.tones().num, elem: 'burn' });
                }, 'embers');
              }
              Sfx.play('explode');
            },
          });
        }
        Sfx.play('shoot');
      }
    }
    if (this.missileT <= 0) this.missileDef = null;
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
