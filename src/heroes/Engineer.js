// Engineer skills: Torreta Autônoma, Granada EMP, Campo de Contenção; ultimate Canhão Solar.

class EngineerKit extends HeroKit {
  constructor(hero) {
    super(hero);
    this.turrets = [];
  }

  drawEmblem(g) {
    g.lineStyle(2, 0xa5f3fc, 1);
    g.strokeRect(-4, -4, 8, 8);
    g.fillStyle(0xfbbf24, 1);
    g.fillCircle(0, 0, 2.5);
  }

  skillLabel(k) {
    const id = this.hero.skillIds[k];
    if (id === 'turret') {
      const alive = this.turrets.filter(t => t.alive).length;
      return alive + ' / ' + this.hero.skillDef(k).max;
    }
    return '';
  }

  // ---------------------------------------------------------------- Torreta Autônoma
  turret(def, x, y) {
    const h = this.hero, sc = this.scene;
    const c = this.clampToRange(x, y, def.range);
    const pt = sc.pathing.nearestWalkable(c.x, c.y, 12, h.ghost);
    this.turrets = this.turrets.filter(t => t.alive);
    while (this.turrets.length >= def.max) {
      const oldest = this.turrets.shift();
      if (oldest && oldest.alive) oldest.end(false);
    }
    const lvScale = 1 + CONFIG.heroCommon.skillScaling.damage * (h.level - 1);
    const s = new Summon(sc, this, {
      def, x: pt.x, y: pt.y, radius: 13,
      hp: def.hp * lvScale, armor: def.armor,
      damage: () => h.skillDamage(def.hit),
      interval: () => 1 / def.rate,
      range: def.turretRange, aggro: def.aggro,
      speed: 0, life: h.skillDuration(def.life),
      color: 0xf59e0b, shape: 'square', sprite: 'turret', scale: 0.9,
      ranged: true, projSpeed: def.projSpeed,
      multi: def.multi || 1, splash: def.splash || 0,
      slow: def.slow || 0, slowTime: def.slowTime || 0,
      projColor: def.splash ? 0x67e8f9 : 0xfbbf24,
    });
    sc.allies.push(s);
    this.turrets.push(s);
    Feel.ring(pt.x, pt.y, 44, 0xf59e0b, { from: 6, duration: 300, width: 4, fill: true });
    Feel.burst(pt.x, pt.y, 0x22d3ee, 10);
    Sfx.play('build');
  }

  // ---------------------------------------------------------------- Granada EMP
  emp(def, x, y) {
    const h = this.hero, c = this.clampToRange(x, y, def.range), r = h.skillRadius(def.radius), dmg = this.dmg(def);
    const hitList = [];
    for (const e of Combat.enemiesInRadius(c.x, c.y, r)) {
      const mul = e.shieldHp > 0 ? def.shieldMul : 1;
      this.hit(e, dmg * mul, def, { color: '#22d3ee', elem: 'shock' });
      if (e.alive) {
        e.applyStun(h.skillDuration(def.stun));
        e.applyVuln(def.vuln, h.skillDuration(def.vulnTime));
        hitList.push(e);
      }
    }
    Feel.ring(c.x, c.y, r, 0x22d3ee, { from: 10, duration: 360, width: 7, fill: true });
    Feel.burst(c.x, c.y, 0x22d3ee, 18);
    Feel.shake(0.006, 130);
    if (hitList.length) Feel.hitstop(CONFIG.feel.hitstop.small);
    Sfx.play('lightning');

    if (def.zoneTime) {   // tier II: static field
      const dot = this.hero.skillDamage(def.zoneDps) * 0.5;
      this.zone(c.x, c.y, r * 0.85, h.skillDuration(def.zoneTime), 0.5, (z) => {
        for (const e of Combat.enemiesInRadius(z.x, z.y, z.r)) {
          z.hit(e, dot, def, { color: '#7ee8ff', elem: 'shock' });
          if (e.alive) e.applySlow(def.zoneSlow, 0.7);
        }
      }, (g, z, fade) => {
        g.fillStyle(0x22d3ee, 0.12 * fade); g.fillCircle(z.x, z.y, z.r);
        g.lineStyle(2, 0x7ee8ff, 0.5 * fade); g.strokeCircle(z.x, z.y, z.r);
      }, 5);
    }

    if (def.chainBurst && hitList.length) {   // tier III: short-circuit secondary shockwaves
      const cr = h.skillRadius(def.chainRadius), cdmg = h.skillDamage(def.chainDamage);
      for (const src of hitList.slice(0, def.chainMax)) {
        if (!src.alive) continue;
        this.areaHit(src.x, src.y, cr, cdmg, def, { hit: { color: '#7ee8ff', elem: 'shock' } });
        Feel.ring(src.x, src.y, cr, 0x7ee8ff, { from: 6, duration: 240, width: 3 });
      }
    }
  }

  // ---------------------------------------------------------------- Campo de Contenção
  barricade(def, x, y) {
    const h = this.hero, c = this.clampToRange(x, y, def.range), r = h.skillRadius(def.radius);
    const dot = this.tickDmg(def), hooks = {};
    if (def.detonate) {
      hooks.onEnd = (z) => {
        this.areaHit(z.x, z.y, z.r * 1.1, h.skillDamage(def.detonateDmg), def, {
          stun: h.skillDuration(def.detonateStun), knock: 180, hit: { color: '#ff9a3c', elem: 'burn' },
        });
        Feel.ring(z.x, z.y, z.r * 1.1, 0xff9a3c, { from: 8, duration: 320, width: 7, fill: true });
        Sfx.play('explode');
      };
    }
    this.zone(c.x, c.y, r, h.skillDuration(def.duration), def.tick, (z) => {
      for (const e of Combat.enemiesInRadius(z.x, z.y, z.r)) {
        z.hit(e, dot, def, { color: '#60a5fa' });
        if (e.alive) {
          e.applySlow(def.slow, def.tick + 0.25);
          if (def.pull) {
            const dx = z.x - e.x, dy = z.y - e.y, d = Math.hypot(dx, dy) || 1;
            if (d > 10) this.scene.pathing.moveUnit(e, dx / d * def.pull * def.tick, dy / d * def.pull * def.tick);
          }
        }
      }
      for (const u of Combat.playerUnitsInRadius(z.x, z.y, z.r)) {
        u.heal(u.maxHp * def.allyShield * def.tick * 0.25);
      }
    }, (g, z, fade) => {
      g.fillStyle(0x3b82f6, 0.14 * fade); g.fillCircle(z.x, z.y, z.r);
      g.lineStyle(2.5, 0x93c5fd, 0.7 * fade); g.strokeCircle(z.x, z.y, z.r);
      g.lineStyle(1.5, 0x60a5fa, 0.45 * fade); g.strokeCircle(z.x, z.y, z.r * 0.65);
    }, 5, hooks);
    Sfx.play('shield');
  }

  // ---------------------------------------------------------------- Canhão Solar (Ult)
  orbitalBeam(def, x, y) {
    const h = this.hero, c = this.clampToRange(x, y, def.range);
    const r = h.skillRadius(def.radius), dur = h.skillDuration(def.duration), dot = this.tickDmg(def);
    const spawnBeam = (bx, by, br, mul) => {
      const hooks = {
        step: (z, dt) => {
          const tgt = Combat.nearestEnemy(z.x, z.y, def.chaseRange);
          if (tgt) {
            const dx = tgt.x - z.x, dy = tgt.y - z.y, d = Math.hypot(dx, dy) || 1;
            const mv = Math.min(d, def.chase * dt);
            z.x += dx / d * mv; z.y += dy / d * mv;
          }
        },
        onEnd: def.finaleDmg ? (z) => {
          const fr = h.skillRadius(def.finaleRadius) * mul;
          this.areaHit(z.x, z.y, fr, h.skillDamage(def.finaleDmg) * mul, def, {
            knock: 240, hit: { color: '#ff7a1a', elem: 'burn' },
          });
          Feel.ring(z.x, z.y, fr, 0xff7a1a, { from: 10, duration: 360, width: 8, fill: true });
          Sfx.play('meteor');
        } : undefined,
      };
      this.zone(bx, by, br, dur, def.tick, (z) => {
        for (const e of Combat.enemiesInRadius(z.x, z.y, z.r)) {
          z.hit(e, dot * mul, def, { color: '#ff7a1a', elem: 'burn' });
        }
        if (def.burnDps) {
          z.burnCd = (z.burnCd || 0) - def.tick;
          if (z.burnCd <= 0) {
            z.burnCd = def.burnEvery;
            const burn = this.hero.skillDamage(def.burnDps) * def.burnTick * mul;
            this.zone(z.x, z.y, z.r * def.burnRadiusMul, h.skillDuration(def.burnTime), def.burnTick, (bz) => {
              for (const e of Combat.enemiesInRadius(bz.x, bz.y, bz.r)) {
                bz.hit(e, burn, def, { color: '#ff9a4a', elem: 'burn' });
              }
            }, (g, bz, fade) => {
              g.fillStyle(0x5a2a1a, 0.35 * fade); g.fillCircle(bz.x, bz.y, bz.r);
              g.fillStyle(0xff7a2a, 0.14 * fade); g.fillCircle(bz.x, bz.y, bz.r * 0.7);
            }, 5);
          }
        }
      }, (g, z, fade) => {
        g.fillStyle(0xff7a1a, 0.22 * fade); g.fillCircle(z.x, z.y, z.r);
        g.fillStyle(0xfef08a, 0.35 * fade); g.fillCircle(z.x, z.y, z.r * 0.45);
        g.lineStyle(3, 0xff5030, 0.85 * fade); g.strokeCircle(z.x, z.y, z.r);
        g.lineStyle(6, 0xfef08a, 0.55 * fade); g.lineBetween(z.x, z.y, z.x, z.y - 260);
      }, 8, hooks);
    };
    spawnBeam(c.x, c.y, r, 1);
    if (def.twin) spawnBeam(c.x + def.twinDx, c.y + def.twinDy, r * def.twinRadiusMul, def.twinDmgMul);
    Feel.shake(0.01, 200);
    Sfx.play('meteor');
  }
}
