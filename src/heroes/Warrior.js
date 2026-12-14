// Warrior skills: Charge, Leap Slam, War Cry, Riposte, War Banner; ultimates Whirlwind and Last Stand.

class WarriorKit extends HeroKit {
  constructor(hero) {
    super(hero);
    this.spinT = 0; this.spinTick = 0; this.spinDef = null;   // Whirlwind
    this.guardT = 0; this.guardDef = null;
    this.block = null;   // Riposte { t, stored, def }
    this.stand = null;   // Last Stand { t, def }
  }

  get moveMul() { return this.spinT > 0 ? this.spinDef.moveMul : 1; }
  get bonusCritChance() { return this.stand ? this.stand.def.critChance || 0 : 0; }
  get bonusCritDamage() { return this.stand ? this.stand.def.critDamage : 0; }
  get bonusLifesteal() { return this.stand ? this.stand.def.lifesteal || 0 : 0; }
  get undying() { return !!this.stand; }

  drawEmblem(g) { g.fillStyle(0xffd23f, 1); g.fillRect(-4, -4, 8, 8); }

  cancel() {
    super.cancel();
    this.spinT = 0; this.guardT = 0; this.block = null; this.stand = null;
  }

  skillLabel(k) {
    const id = this.hero.skillIds[k];
    if (id === 'whirlwind' && this.spinT > 0) return 'GIRO ' + Math.ceil(this.spinT);
    if (id === 'laststand' && this.stand) return 'IMORTAL ' + Math.ceil(this.stand.t);
    if (id === 'warcry' && this.guardT > 0) return 'BLIND. ' + Math.ceil(this.guardT);
    if (id === 'riposte' && this.block) return 'BLOQ. ' + Math.round(this.block.stored);
    return '';
  }

  onIncoming(amount) {
    if (this.block) {
      this.block.stored += amount;
      if (Math.random() < 0.4) Feel.floatText(this.hero.x, headY(this.hero) - 26, 'BLOQUEIO', '#e8d9a0', 13, 500);
      return 0;
    }
    if (this.guardT > 0) {
      return amount * (1 - this.guardDef.reduction);
    }
    return amount;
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
    const shadow = this.scene.add.graphics().setDepth(5);
    this.motion = {
      update: (dt) => {
        t = Math.min(T, t + dt);
        const k = t / T;
        h.x = sx + (land.x - sx) * k; h.y = sy + (land.y - sy) * k;
        shadow.clear(); drawShadow(shadow, h.x, h.y + 4, 30, 14);
        const arc = Math.sin(Math.PI * k);
        h.setAir(CONFIG.view.heroSprite.leapLift * arc, 1 + 0.5 * arc);
        h.syncGfx();
        if (k < 1) return false;
        shadow.destroy();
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

  // ---------------------------------------------------------------- Last Stand
  // Hero.onDamaged keeps HP at 1 while `stand` is set (undying); crits and attack speed come through the kit getters.
  laststand(def) {
    const h = this.hero, t = h.skillDuration(def.duration);
    this.stand = { t, def };
    h.applyAtkSpeed(def.atkSpeed, t, 'laststand');
    Feel.ring(h.x, h.y, 140, 0xdc2626, { from: 10, duration: 500, width: 8, fill: true });
    Feel.burst(h.x, h.y, 0xdc2626, 24);
    Feel.floatText(h.x, headY(h) - 26, 'SOBRECARGA!', '#ff4040', 22, 1200);
    Feel.shake(0.008, 200);
    Feel.hitstop(CONFIG.feel.hitstop.charge);
    Sfx.play('cry');
    if (!this.standFx) this.standFx = this.addEffect({ g: this.scene.add.graphics(), update: (dt) => this.updateStand(dt) });
  }

  // The aura while it lasts (the effect's graphics) and the end of it.
  updateStand(dt) {
    const h = this.hero, st = this.stand, g = this.standFx.g;
    g.clear();
    if (!st || !h.alive) { this.standFx = null; return false; }
    st.t -= dt;
    if (st.t <= 0) {
      this.stand = null; this.standFx = null;
      if (st.def.endHeal) { h.heal(h.maxHp * st.def.endHeal); Feel.ring(h.x, h.y, 70, 0x4ade80, { from: 10, duration: 400, width: 5 }); }
      return false;
    }
    const time = this.scene.stats.time, pulse = 0.6 + 0.4 * Math.sin(time * 10), sq = CONFIG.view.squash;
    const r = h.radius * 2.6 + 4 * pulse, top = headY(h);
    g.setDepth(CONFIG.depthY(h.y) - 0.0001);
    g.fillStyle(0xdc2626, 0.22 * pulse); g.fillEllipse(h.x, h.y, r * 2, r * 2 * sq);
    g.lineStyle(3, 0xff4040, 0.85); g.strokeEllipse(h.x, h.y, r * 2, r * 2 * sq);
    for (let i = 0; i < 6; i++) {   // flames licking up around the body
      const a = time * 3 + i * Math.PI / 3, fx = h.x + Math.cos(a) * r * 0.8, fy = h.y + Math.sin(a) * r * 0.8 * sq;
      const fh = 14 + 10 * Math.abs(Math.sin(time * 7 + i));
      g.fillStyle(i % 2 ? 0xff7a2a : 0xdc2626, 0.75);
      g.fillTriangle(fx - 4, fy, fx + 4, fy, fx, fy - fh);
    }
    if (h.hp <= 1) { g.lineStyle(2, 0xffffff, pulse); g.strokeCircle(h.x, top - 4, 8 + 4 * pulse); }   // holding on by a thread
    return true;
  }

  // ---------------------------------------------------------------- War Cry
  // The taunt lasts `duration`; the guard (damage reduction, tier attack speed) lasts `guardTime`.
  warcry(def) {
    const h = this.hero, r = h.skillRadius(def.radius), t = h.skillDuration(def.duration), gt = h.skillDuration(def.guardTime);
    for (const e of Combat.enemiesInRadius(h.x, h.y, r)) { e.status.tauntT = t; e.status.tauntBy = h; e.target = h; }
    if (def.atkSpeed) h.applyAtkSpeed(def.atkSpeed, gt, 'warcry');
    this.guardDef = def;
    this.guardT = gt;
    Feel.ring(h.x, h.y, r, 0xff6040, { from: 10, duration: 450, width: 8, fill: true });
    Feel.floatText(h.x, headY(h) - 26, 'ALERTA!', '#ff6040', 20, 900);
    Feel.shake(0.006, 160);
    Sfx.play('cry');
  }

  // ---------------------------------------------------------------- Riposte
  riposte(def, x, y, key) {
    this.block = { t: this.hero.skillDuration(def.duration), stored: 0, def, key };
    const h = this.hero;
    Feel.ring(h.x, h.y, 40, 0xe8d9a0, { from: 10, duration: 300, width: 5 });
    Sfx.play('frost');
  }

  releaseRiposte() {
    const h = this.hero, b = this.block, def = b.def;
    this.block = null;
    const t = Combat.nearestEnemy(h.x, h.y, def.range);
    if (t) h.facing = Math.atan2(t.y - h.y, t.x - h.x);
    const dmg = this.dmg(def) + b.stored * def.reflect;
    for (const e of Combat.enemiesInRadius(h.x, h.y, def.range)) {
      if (Math.abs(Combat.angleDiff(h.facing, Math.atan2(e.y - h.y, e.x - h.x))) > def.arc / 2) continue;
      this.hit(e, dmg, def, { knock: { x: e.x - h.x, y: e.y - h.y, force: def.knock } });
      if (e.alive && def.blastStun) e.applyStun(h.skillDuration(def.blastStun));   // tier II: perfect parry stuns
    }
    if (def.healStored && b.stored > 0) h.heal(b.stored * def.healStored);   // tier III: heal from what was stored
    if (def.cdHalf && b.stored <= 0 && b.key) {   // whiffed parry: half cooldown back
      h.cooldowns[b.key] *= 0.5;
      if (h.cooldowns[b.key] <= 0) h.resetCooldown(b.key);
    }
    Feel.arc(h.x, h.y, def.range, h.facing, def.arc, 0xe8d9a0, 260);
    Feel.shake(0.006 + Math.min(0.01, b.stored / 3000), 160);
    if (b.stored > 0) Feel.hitstop(CONFIG.feel.hitstop.charge);
    Sfx.play('hit');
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
    if (this.guardT > 0) this.guardT -= dt;
    if (this.block) { this.block.t -= dt; if (this.block.t <= 0 && this.hero.alive) this.releaseRiposte(); }
  }
}
