// Warrior skills: Charge (AoE sweep + vanguard trail), Taunt (armor + aggro + ally cover), War Banner; ultimate Whirlwind.

class WarriorKit extends HeroKit {
  constructor(hero) {
    super(hero);
    this.spinT = 0; this.spinTick = 0; this.spinDef = null;   // Whirlwind
    this.tauntT = 0; this.tauntPulseT = 0; this.tauntDef = null;   // Taunt
  }

  get moveMul() { return this.spinT > 0 ? this.spinDef.moveMul : 1; }

  drawEmblem(g) { g.fillStyle(0xffd23f, 1); g.fillRect(-4, -4, 8, 8); }

  cancel() {
    super.cancel();
    this.spinT = 0;
    this.tauntT = 0;
  }

  skillLabel(k) {
    const id = this.hero.skillIds[k];
    if (id === 'whirlwind' && this.spinT > 0) return 'GIRO ' + Math.ceil(this.spinT);
    if (id === 'taunt' && this.tauntT > 0) return 'PROVOC ' + Math.ceil(this.tauntT);
    return '';
  }

  // ---------------------------------------------------------------- Charge (AoE sweep along path + Vanguard Trail)
  charge(def, x, y, key) {
    const h = this.hero, dir = this.dirTo(x, y), hitSet = new Set(), dmg = this.dmg(def);
    const sx = h.x, sy = h.y, sweepR = h.skillRadius(def.radius);
    let lastRingX = sx, lastRingY = sy, anyHit = false;

    const finish = () => {
      const ex = h.x, ey = h.y;
      // Vanguard Trail: allies walking along the dash path gain haste (and attack speed at tier II)
      if (def.trailTime && Math.hypot(ex - sx, ey - sy) > def.trailMinDist) {
        const seg = { x1: sx, y1: sy, x2: ex, y2: ey };
        this.segmentZone(seg, def.trailWidth, h.skillDuration(def.trailTime), def.trailTick, (z) => {
          for (const u of Combat.playerUnitsInRadius(z.cx, z.cy, z.scanR)) {
            if (this.pointToSegDist(u.x, u.y, z) <= def.trailWidth / 2 + u.radius) {
              u.applyHaste(def.trailHaste, def.trailHasteTime);
              if (def.trailAtkSpeed) u.applyAtkSpeed(def.trailAtkSpeed, def.trailHasteTime, 'chargeTrail');
            }
          }
        }, (g, z, fade) => {
          g.lineStyle(def.trailWidth, 0x38bdf8, 0.14 * fade); g.lineBetween(z.x1, z.y1, z.x2, z.y2);
          g.lineStyle(3, 0x9cc8ff, 0.55 * fade); g.lineBetween(z.x1, z.y1, z.x2, z.y2);
        }, 5);
      }
      if (def.shockRadius) {   // tier III: the rush ends in a shockwave with CD refund
        const list = this.areaHit(ex, ey, h.skillRadius(def.shockRadius), dmg * def.shockMul, def,
          { stun: h.skillDuration(def.shockStun), knock: def.shockKnock, hit: { elem: 'impact' } });
        Feel.ring(ex, ey, h.skillRadius(def.shockRadius), 0x9cc8ff, { from: 10, duration: 340, width: 8, fill: true });
        Feel.shake(0.008, 140);
        Sfx.play('thump');
        if (list.length) this.scene.later(0.02, () => {
          h.cooldowns[key] = Math.max(0, h.cooldowns[key] - Math.min(def.cdRefund * list.length, h.cdMax[key] * def.refundCap));
          if (h.cooldowns[key] <= 0) h.resetCooldown(key);
        });
      }
    };

    this.dash(dir, Math.max(def.minDist, Math.min(def.range, dir.d)), def.speed, {
      color: 0x9cc8ff,
      onStep: () => {
        if (Math.hypot(h.x - lastRingX, h.y - lastRingY) >= 58) {
          lastRingX = h.x; lastRingY = h.y;
          Feel.ring(h.x, h.y, sweepR, 0x9cc8ff, { from: h.radius, duration: 200, width: 4 });
        }
        for (const e of Combat.enemiesInRadius(h.x, h.y, sweepR)) {
          if (hitSet.has(e)) continue;
          hitSet.add(e);
          this.hit(e, dmg, def, { elem: 'impact', knock: { x: e.x - h.x + dir.x * 20, y: e.y - h.y + dir.y * 20, force: def.knock } });
          if (e.alive && def.stun) e.applyStun(h.skillDuration(def.stun));
          if (!anyHit) {
            anyHit = true;
            Feel.hitstop(CONFIG.feel.hitstop.small);
            Feel.shake(0.005, 100);
            Sfx.play('thump');
          }
        }
      },
      onEnd: finish,
    });
    Feel.ring(sx, sy, sweepR, 0x9cc8ff, { from: h.radius, duration: 220, width: 4 });
    Sfx.play('dash');
  }

  // ---------------------------------------------------------------- Taunt (Grito de Desafio)
  taunt(def) {
    const h = this.hero, r = h.skillRadius(def.radius), dur = h.skillDuration(def.duration), dmg = this.dmg(def);
    h.applyArmor(def.armor, dur);
    h.applyAtkSpeed(def.atkSpeed, dur, 'taunt');
    this.tauntT = dur;
    this.tauntDef = def;
    this.tauntPulseT = def.pulseEvery || 0;

    for (const e of Combat.enemiesInRadius(h.x, h.y, r)) {
      if (dmg > 0) this.hit(e, dmg, def, { elem: 'impact', color: '#ffb347' });
      if (!e.alive) continue;
      e.applyTaunt(h, dur);
      if (def.vuln) e.applyVuln(def.vuln, dur);
    }
    for (const u of Combat.playerUnitsInRadius(h.x, h.y, r)) {
      if (u === h) continue;
      if (def.allyArmor) u.applyArmor(def.allyArmor, dur);
      if (def.allyShield) u.applyTempShield(u.maxHp * def.allyShield, dur);
    }

    Feel.ring(h.x, h.y, r, 0xffb347, { from: 12, duration: 360, width: 7, fill: true });
    Feel.ring(h.x, h.y, r * 0.65, 0x93c5fd, { from: 10, duration: 280, width: 4 });
    Feel.floatText(h.x, headY(h) - 26, 'PROVOCAR!', '#ffb347', 14, 900);
    Feel.shake(0.007, 130);
    Sfx.play('thump');
  }

  updateTaunt(dt) {
    const h = this.hero, def = this.tauntDef;
    this.tauntT -= dt;
    if (!def || !def.pulseEvery) return;
    this.tauntPulseT -= dt;
    if (this.tauntPulseT > 0) return;
    this.tauntPulseT += def.pulseEvery;
    const r = h.skillRadius(def.pulseRadius || def.radius * 0.75);
    const dmg = this.dmg({ damage: def.pulseDamage, adMul: def.pulseAdMul });
    this.areaHit(h.x, h.y, r, dmg, def, { knock: def.pulseKnock, hit: { elem: 'impact', color: '#ffb347' } });
    if (def.pulseHeal) {
      for (const u of Combat.playerUnitsInRadius(h.x, h.y, r)) u.heal(u.maxHp * def.pulseHeal);
    }
    Feel.ring(h.x, h.y, r, 0xffb347, { from: 12, duration: 280, width: 5, fill: true });
    Sfx.play('thump');
  }

  // ---------------------------------------------------------------- Whirlwind
  // Every tick hits all enemies in the radius; basic attacks carry on meanwhile (nothing here touches the attack).
  whirlwind(def) {
    this.spinDef = def;
    this.spinT = this.hero.skillDuration(def.duration);
    this.spinTick = 0;   // the first tick lands on cast
    Sfx.play('swoosh');
  }

  updateSpin(dt) {
    const h = this.hero, def = this.spinDef, r = h.skillRadius(def.radius);
    this.spinT -= dt;
    if (def.pull) {   // tier III: the storm drags enemies in
      for (const e of Combat.enemiesInRadius(h.x, h.y, r)) {
        const dx = h.x - e.x, dy = h.y - e.y, d = Math.hypot(dx, dy), min = h.radius + e.radius;
        if (d <= min) continue;
        const step = Math.min(d - min, def.pull * dt / (e.knockResist || 1));
        this.scene.pathing.moveUnit(e, dx / d * step, dy / d * step);
        e.syncGfx();
      }
    }
    this.spinTick -= dt;
    if (this.spinTick > 0) return;
    this.spinTick += def.tick;
    const dmg = this.dmg(def);
    for (const e of Combat.enemiesInRadius(h.x, h.y, r)) {
      this.hit(e, dmg, def, { dot: true, knock: { x: e.x - h.x, y: e.y - h.y, force: def.knock } });
      if (e.alive && def.weaken) e.applyWeaken(def.weaken, def.weakenTime, h);   // enemies deal less damage to other allies
    }
    const a = this.scene.stats.time * 14;
    Feel.arc(h.x, h.y, r, a, Math.PI * 1.2, 0x7ee8ff, 200);
    Feel.ring(h.x, h.y, r, 0x7ee8ff, { from: h.radius, duration: 200, width: 3 });
    Sfx.play('swoosh');
  }

  // ---------------------------------------------------------------- War Banner
  banner(def, x, y) {
    const h = this.hero, c = this.clampToRange(x, y, def.range), r = h.skillRadius(def.radius);
    this.zone(c.x, c.y, r, h.skillDuration(def.duration), 0.25, (z) => {
      for (const e of Combat.enemiesInRadius(z.x, z.y, z.r)) {
        e.applyVuln(def.vuln, 0.35);
        if (def.slow) e.applySlow(def.slow, 0.4);   // tier II: the standard pins them
      }
      for (const u of Combat.playerUnitsInRadius(z.x, z.y, z.r)) {
        u.applyAtkSpeed(def.atkSpeed, 0.35, 'banner');
        if (def.allyHeal) u.heal(u.maxHp * def.allyHeal * 0.25);   // tier II: allies mend inside
      }
      if (def.stompEvery) {   // the banner stomps (tier III: harder, farther, stuns)
        z.stompT = (z.stompT == null ? def.stompEvery : z.stompT) - 0.25;
        if (z.stompT <= 0) {
          z.stompT = def.stompEvery;
          this.areaHit(z.x, z.y, h.skillRadius(def.stompRadius), this.dmg({ damage: def.stompDamage, adMul: def.stompAdMul }), def,
            { stun: h.skillDuration(def.stompStun), knock: def.stompKnock });
          Feel.ring(z.x, z.y, h.skillRadius(def.stompRadius), 0xffd23f, { from: 8, duration: 260, width: 6, fill: true });
          Sfx.play('thump');
        }
      }
    }, (g, z, fade) => {
      g.fillStyle(0xffd23f, 0.07 * fade); g.fillCircle(z.x, z.y, z.r);
      g.lineStyle(2, 0xffd23f, 0.5 * fade); g.strokeCircle(z.x, z.y, z.r);
      g.lineStyle(3, 0x6b4f2a, fade); g.lineBetween(z.x, z.y, z.x, z.y - 46);
      const wave = Math.sin(this.scene.stats.time * 6) * 3;
      g.fillStyle(0xd02020, fade); g.fillTriangle(z.x, z.y - 46, z.x + 26, z.y - 38 + wave, z.x, z.y - 30);
    }, 6, def.aura ? { step: (z) => { z.x = h.x; z.y = h.y; } } : undefined);   // tier III: marches with the hero
    if (def.aura) Feel.floatText(h.x, headY(h) - 26, 'COMANDO', '#ffd23f', 14, 900);
    Feel.ring(c.x, c.y, r, 0xffd23f, { from: 10, duration: 350, width: 5 });
    Sfx.play('build');
  }

  update(dt) {
    super.update(dt);
    if (this.spinT > 0 && this.hero.alive) this.updateSpin(dt);
    if (this.tauntT > 0 && this.hero.alive) this.updateTaunt(dt);
  }
}
