// Warrior skills: Charge, Leap Slam, War Banner; ultimate Whirlwind.

class WarriorKit extends HeroKit {
  constructor(hero) {
    super(hero);
    this.spinT = 0; this.spinTick = 0; this.spinDef = null;   // Whirlwind
  }

  get moveMul() { return this.spinT > 0 ? this.spinDef.moveMul : 1; }

  drawEmblem(g) { g.fillStyle(0xffd23f, 1); g.fillRect(-4, -4, 8, 8); }

  cancel() {
    super.cancel();
    this.spinT = 0;
  }

  skillLabel(k) {
    const id = this.hero.skillIds[k];
    if (id === 'whirlwind' && this.spinT > 0) return 'GIRO ' + Math.ceil(this.spinT);
    return '';
  }

  // ---------------------------------------------------------------- Charge
  charge(def, x, y, key) {
    const h = this.hero, dir = this.dirTo(x, y), hitSet = new Set(), dmg = this.dmg(def);
    let first = true, carry = null;
    const finish = () => {
      if (carry && carry.alive) {   // tier II: the carried enemy is slammed down
        this.hit(carry, dmg * (1 + (def.slamMul || 0)), def, { knock: { x: dir.x, y: dir.y, force: def.knock } });
        if (carry.alive && def.slamStun) carry.applyStun(h.skillDuration(def.slamStun));
        Feel.ring(carry.x, carry.y, 70, 0xffb347, { from: 8, duration: 260, width: 5, fill: true });
        Feel.hitstop(CONFIG.feel.hitstop.charge);
        Sfx.play('thump');
      }
      if (def.shockRadius) {   // tier III: the rush ends in a shockwave
        const list = this.areaHit(h.x, h.y, h.skillRadius(def.shockRadius), dmg * def.shockMul, def,
          { stun: h.skillDuration(def.shockStun), knock: def.shockKnock });
        Feel.ring(h.x, h.y, h.skillRadius(def.shockRadius), 0x9cc8ff, { from: 10, duration: 340, width: 8, fill: true });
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
        for (const e of Combat.enemiesInRadius(h.x, h.y, h.radius + def.width)) {
          if (hitSet.has(e)) continue;
          hitSet.add(e);
          const side = (e.x - h.x) * dir.y - (e.y - h.y) * dir.x > 0 ? 1 : -1;
          this.hit(e, dmg, def, { knock: { x: dir.y * side + dir.x * 0.3, y: -dir.x * side + dir.y * 0.3, force: def.knock } });
          if (first && e.alive) {
            first = false;
            if (def.carry) { carry = e; e.applyStun(def.carryStun); }   // dragged along, slammed at the end
            else {
              e.applyStun(h.skillDuration(def.stun));
              Feel.hitstop(CONFIG.feel.hitstop.charge);
              Feel.shake(0.006, 120);
              Sfx.play('thump');
            }
          }
        }
        if (carry && carry.alive) {   // keep the carried enemy at the front of the charge (never inside terrain)
          const r = h.radius + carry.radius + 2;
          const p = this.scene.pathing.nearestWalkable(h.x + dir.x * r, h.y + dir.y * r, carry.radius);
          carry.x = p.x; carry.y = p.y;
          carry.syncGfx();
        }
      },
      onEnd: finish,
    });
    Sfx.play('dash');
  }

  // ---------------------------------------------------------------- Leap Slam
  leap(def, x, y) {
    const h = this.hero, c = this.clampToRange(x, y, def.range);
    const land = this.scene.pathing.nearestWalkable(c.x, c.y, h.radius, h.ghost);
    const sx = h.x, sy = h.y, T = def.airTime;
    let t = 0;
    h.invulnerable = true;
    h.facing = Math.atan2(land.y - sy, land.x - sx);
    const shadow = this.scene.headless ? null : this.scene.add.graphics().setDepth(5);
    this.motion = {
      update: (dt) => {
        t = Math.min(T, t + dt);
        const k = t / T;
        h.x = sx + (land.x - sx) * k; h.y = sy + (land.y - sy) * k;
        if (shadow) { shadow.clear(); drawShadow(shadow, h.x, h.y + 4, 30, 14); }
        const arc = Math.sin(Math.PI * k);
        h.setAir(CONFIG.view.heroSprite.leapLift * arc, 1 + 0.5 * arc);
        h.syncGfx();
        if (k < 1) return false;
        if (shadow) shadow.destroy();
        h.setAir();
        h.invulnerable = false;
        const r = h.skillRadius(def.radius), dmg = this.dmg(def);
        for (const e of Combat.enemiesInRadius(h.x, h.y, r)) this.hit(e, dmg, def, { knock: { x: e.x - h.x, y: e.y - h.y, force: def.knock } });
        Feel.ring(h.x, h.y, r, 0xffb347, { from: 10, duration: 320, width: 8, fill: true });
        Feel.burst(h.x, h.y, 0x9a6b3f, 18);
        Feel.shake(0.01, 180);
        Feel.hitstop(CONFIG.feel.hitstop.charge);
        Sfx.play('thump');
        const lx = h.x, ly = h.y;
        if (def.craterTime) {   // tier II: a burning crater remains
          const cr = h.skillRadius(def.radius) * (def.craterRadius || 1), dot = this.hero.skillDamage(def.craterDps) * 0.5;
          this.zone(lx, ly, cr, h.skillDuration(def.craterTime), 0.5, (z) => {
            for (const e of Combat.enemiesInRadius(z.x, z.y, z.r)) {
              z.hit(e, dot, def, { color: '#ffb36b', elem: 'burn' });
              if (e.alive) e.applySlow(def.craterSlow, 0.7);
            }
          }, (g, z, fade) => {
            g.fillStyle(0x5a2a1a, 0.35 * fade); g.fillCircle(z.x, z.y, z.r);
            g.lineStyle(3, 0xff7a2a, 0.55 * fade); g.strokeCircle(z.x, z.y, z.r);
            g.lineStyle(1.5, 0xffb347, 0.7 * fade);
            for (let i = 0; i < 6; i++) {
              const a = i / 6 * Math.PI * 2 + 0.4;
              g.lineBetween(z.x, z.y, z.x + Math.cos(a) * z.r, z.y + Math.sin(a) * z.r);
            }
          }, 5);
        }
        if (def.aftershock) {   // tier III: the crater erupts again
          this.scene.later(def.aftershock, () => {
            if (!h.alive) return;
            this.areaHit(lx, ly, r, dmg, def, { stun: def.aftershockStun, knock: def.knock });
            Feel.ring(lx, ly, r, 0xffb347, { from: r * 0.4, duration: 360, width: 9, fill: true });
            Feel.shake(0.01, 160); Sfx.play('thump');
          });
        }
        return true;
      },
    };
    Sfx.play('swoosh');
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
    for (const e of Combat.enemiesInRadius(h.x, h.y, r)) this.hit(e, dmg, def, { dot: true, knock: { x: e.x - h.x, y: e.y - h.y, force: def.knock } });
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
  }
}
