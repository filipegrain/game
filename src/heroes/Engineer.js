// Engineer skills: Torreta Autônoma, Sobrecarga Tática, Granada EMP, Campo de Contenção, Pulso Repulsor;
// ultimates Protocolo Forja and Canhão Solar.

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

  // ---------------------------------------------------------------- Sobrecarga Tática
  overdrive(def) {
    const h = this.hero, sc = this.scene, r = h.skillRadius(def.radius), dur = h.skillDuration(def.duration);
    h.heal(h.maxHp * def.healPct);
    h.applyAtkSpeed(def.atkSpeed, dur, 'overdrive');
    if (def.armorBonus) h.applyArmor(def.armorBonus, dur);

    for (const a of sc.allies) {
      if (!a.alive || Math.hypot(a.x - h.x, a.y - h.y) > r) continue;
      a.heal(a.maxHp * def.healPct);
      a.applyAtkSpeed(def.atkSpeed, dur, 'overdrive');
    }
    const boosted = [];
    for (const b of sc.buildings) {
      if (!b.alive || b.edgeDist(h.x, h.y) > r) continue;
      b.hp = Math.min(b.maxHp, b.hp + b.maxHp * def.healPct);
      if (b.applyBoost) b.applyBoost(dur, 1 + def.buildRate);
      boosted.push(b);
      Feel.ring(b.x, b.y, 38, 0x38bdf8, { from: 6, duration: 280, width: 3 });
    }
    for (const tw of sc.towers) {
      if (!tw.alive || tw.edgeDist(h.x, h.y) > r) continue;
      tw.hp = Math.min(tw.maxHp, tw.hp + tw.maxHp * def.healPct);
    }

    if (def.arcEvery) {   // tier III: voltaic arcs from hero & boosted buildings
      let left = dur, arcT = 0.2;
      this.addEffect({
        g: null,
        update: (dt) => {
          left -= dt; arcT -= dt;
          if (arcT <= 0) {
            arcT += def.arcEvery;
            const sources = h.alive ? [h, ...boosted.filter(b => b.alive)] : boosted.filter(b => b.alive);
            for (const src of sources) {
              const tgt = Combat.nearestEnemy(src.x, src.y, def.arcRange);
              if (tgt) {
                this.hit(tgt, h.skillDamage(def.arcDamage), def, { color: '#7ee8ff', elem: 'shock' });
                Feel.bolt(src, tgt, 0x7ee8ff, 180);
              }
            }
          }
          return left > 0;
        },
      });
    }

    Feel.ring(h.x, h.y, r, 0x38bdf8, { from: 12, duration: 400, width: 6, fill: true });
    Feel.burst(h.x, h.y, 0x38bdf8, 16);
    Sfx.play('levelup');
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
      for (const src of hitList.slice(0, 6)) {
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

  // ---------------------------------------------------------------- Pulso Repulsor
  magnet(def, x, y) {
    const h = this.hero, dir = this.dirTo(x, y), a = Math.atan2(dir.y, dir.x), dmg = this.dmg(def);
    let any = false;
    for (const e of Combat.enemiesInRadius(h.x, h.y, def.range)) {
      const ea = Math.atan2(e.y - h.y, e.x - h.x);
      if (Math.abs(Combat.angleDiff(a, ea)) > def.arc / 2) continue;
      this.hit(e, dmg, def, { color: '#fbbf24', knock: { x: Math.cos(ea), y: Math.sin(ea), force: def.knock } });
      if (e.alive && def.stun) e.applyStun(h.skillDuration(def.stun));
      any = true;
    }
    if (def.mines) {   // tier III: scatter proximity mines in the cone
      const mDmg = h.skillDamage(def.mineDmg), mr = h.skillRadius(def.mineRadius);
      for (let i = 0; i < def.mines; i++) {
        const ma = a + (i - (def.mines - 1) / 2) * (def.arc * 0.36);
        const mx = h.x + Math.cos(ma) * (def.range * 0.68), my = h.y + Math.sin(ma) * (def.range * 0.68);
        const pt = this.scene.pathing.nearestWalkable(mx, my, 10, h.ghost);
        let left = def.mineLife, armed = def.mineArm;
        const g = this.scene.add.graphics().setDepth(5);
        this.addEffect({
          x: pt.x, y: pt.y, r: 12, g,
          update: (dt) => {
            left -= dt; armed -= dt;
            g.clear();
            g.fillStyle(0xfbbf24, 0.9); g.fillCircle(pt.x, pt.y, 6);
            g.lineStyle(1.5, 0xff5030, 0.7); g.strokeCircle(pt.x, pt.y, 12);
            if (armed <= 0 && Combat.nearestEnemy(pt.x, pt.y, def.mineTrigger)) {
              this.areaHit(pt.x, pt.y, mr, mDmg, def, { knock: def.mineKnock, hit: { color: '#fbbf24', elem: 'burn' } });
              Feel.ring(pt.x, pt.y, mr, 0xff9a3c, { from: 6, duration: 280, width: 5, fill: true });
              Sfx.play('explode');
              return false;
            }
            return left > 0;
          },
        });
      }
    }
    Feel.arc(h.x, h.y, def.range, a, def.arc, 0xfbbf24, 220);
    if (any) Feel.hitstop(CONFIG.feel.hitstop.small);
    Sfx.play('thump');
    if (def.recoil) this.dash({ x: -dir.x, y: -dir.y }, def.recoil, def.recoilSpeed, { color: 0xfbbf24 });
  }

  // ---------------------------------------------------------------- Protocolo Forja (Ult)
  mechbay(def) {
    const h = this.hero, sc = this.scene, bDur = h.skillDuration(def.buildDuration);
    for (const b of sc.buildings) {
      if (!b.alive) continue;
      b.hp = Math.min(b.maxHp, b.hp + b.maxHp * def.repairPct);
      if (b.applyBoost) b.applyBoost(bDur, 1 + def.buildRate, 1 + (def.buildDmg || 0));
      Feel.ring(b.x, b.y, 34, 0xfbbf24, { from: 4, duration: 280, width: 3 });
    }
    for (const tw of sc.towers) {
      if (!tw.alive) continue;
      tw.hp = Math.min(tw.maxHp, tw.hp + tw.maxHp * def.repairPct);
      Feel.ring(tw.x, tw.y, 40, 0xfbbf24, { from: 4, duration: 280, width: 3 });
    }
    if (def.teamShield) {
      for (const allyHero of sc.heroes) {
        if (!allyHero.alive) continue;
        allyHero.heal(allyHero.maxHp * def.teamShield);
        allyHero.shieldHp = Math.max(allyHero.shieldHp, Math.round(allyHero.maxHp * def.teamShield));
      }
    }
    const lvScale = 1 + CONFIG.heroCommon.skillScaling.damage * (h.level - 1);
    const n = def.count || 2;
    for (let i = 0; i < n; i++) {
      const a = i / n * Math.PI * 2;
      const pt = sc.pathing.nearestWalkable(h.x + Math.cos(a) * 48, h.y + Math.sin(a) * 48, def.size, h.ghost);
      const s = new Summon(sc, this, {
        def, x: pt.x, y: pt.y, radius: def.size,
        hp: def.hp * lvScale, armor: def.armor,
        damage: () => h.skillDamage(def.hit),
        interval: () => 1 / def.rate,
        range: def.reach, aggro: def.aggro,
        speed: def.speed, life: h.skillDuration(def.life),
        color: 0xfbbf24, shape: 'diamond', sprite: 'ally_archer', scale: 1.15,
        ranged: true, projSpeed: def.projSpeed, pierce: def.pierce || 0,
        projColor: 0xfbbf24, follow: 160,
      });
      sc.allies.push(s);
    }
    Feel.ring(h.x, h.y, 140, 0xfbbf24, { from: 12, duration: 420, width: 7, fill: true });
    Feel.shake(0.008, 160);
    Sfx.play('levelup');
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
          for (const e of Combat.enemiesInRadius(z.x, z.y, z.r * 0.7)) {
            if (e.alive && (!e.status.burnT || e.status.burnT < def.burnTime)) {
              e.status.burnT = def.burnTime;
            }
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
