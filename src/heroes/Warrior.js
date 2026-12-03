// Warrior skills: Charge, Leap Slam, Whirlwind, War Cry, Chain Hook, Fissure, Riposte, Execute, War Banner.

class WarriorKit extends HeroKit {
  constructor(hero) {
    super(hero);
    this.spinT = 0; this.spinTick = 0; this.spinDef = null;
    this.guardT = 0; this.guardDef = null;
    this.block = null;   // Riposte { t, stored, def }
  }

  get moveMul() { return this.spinT > 0 ? this.spinDef.moveMul : 1; }

  drawEmblem(g) { g.fillStyle(0xffd23f, 1); g.fillRect(-4, -4, 8, 8); }

  cancel() {
    super.cancel();
    this.spinT = 0; this.guardT = 0; this.block = null;
  }

  skillLabel(k) {
    const id = this.hero.skillIds[k];
    if (id === 'whirlwind' && this.spinT > 0) return 'SPIN ' + Math.ceil(this.spinT);
    if (id === 'warcry' && this.guardT > 0) return 'GUARD ' + Math.ceil(this.guardT);
    if (id === 'riposte' && this.block) return 'BLOCK ' + Math.round(this.block.stored);
    return '';
  }

  onIncoming(amount) {
    if (this.block) {
      this.block.stored += amount;
      if (Math.random() < 0.4) Feel.floatText(this.hero.x, headY(this.hero) - 26, 'BLOCK', '#e8d9a0', 13, 500);
      return 0;
    }
    if (this.guardT > 0) {
      amount *= 1 - this.guardDef.reduction;
      if (this.guardDef.undying) amount = Math.min(amount, Math.max(0, this.hero.hp - 1));   // tier III: never below 1 HP
      return amount;
    }
    return amount;
  }

  // ---------------------------------------------------------------- Charge
  charge(def, x, y, key) {
    const h = this.hero, dir = this.dirTo(x, y), hitSet = new Set(), dmg = this.dmg(def);
    let first = true, carry = null;
    const finish = () => {
      if (carry && carry.alive) {   // tier II: the carried enemy is slammed down
        this.hit(carry, dmg * (1 + (def.slamMul || 0)), def, { crit: true, knock: { x: dir.x, y: dir.y, force: def.knock } });
        if (carry.alive && def.slamStun) carry.applyStun(h.skillDuration(def.slamStun));
        Feel.ring(carry.x, carry.y, 70, 0xffb347, { from: 8, duration: 260, width: 5, fill: true });
        Feel.hitstop(CONFIG.feel.hitstop.charge);
        Sfx.play('thump');
      }
      if (def.shockRadius) {   // tier III: the rush ends in a shockwave
        const list = this.areaHit(h.x, h.y, h.skillRadius(def.shockRadius), dmg * def.shockMul, def,
          { stun: h.skillDuration(def.shockStun), hit: { knock: { x: 0, y: 0, force: def.shockKnock } } });
        Feel.ring(h.x, h.y, h.skillRadius(def.shockRadius), 0x9cc8ff, { from: 10, duration: 340, width: 8, fill: true });
        Feel.shake(0.008, 140);
        Sfx.play('thump');
        if (list.length) this.scene.later(0.02, () => {
          h.cooldowns[key] = Math.max(0, h.cooldowns[key] - def.cdRefund * list.length);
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
    const land = this.scene.pathing.nearestWalkable(c.x, c.y, h.radius);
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
        if (h.gfx) h.gfx.setScale(1 + 0.5 * Math.sin(Math.PI * k));
        h.syncGfx();
        if (k < 1) return false;
        shadow.destroy();
        if (h.gfx) h.gfx.setScale(1);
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
              this.hit(e, dot, def, { color: '#ffb36b' });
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
            this.areaHit(lx, ly, r, dmg, def, { stun: def.aftershockStun, hit: { knock: { x: 0, y: 0, force: def.knock } } });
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
  whirlwind(def) {
    this.spinDef = def;
    this.spinT = this.hero.skillDuration(def.duration);
    this.spinTick = 0;
    Sfx.play('swoosh');
  }

  updateSpin(dt) {
    const h = this.hero, def = this.spinDef;
    this.spinT -= dt;
    h.atkCd = Math.max(h.atkCd, 0.05);   // no basic attacks while spinning
    h.cancelWindup();
    const r = h.skillRadius(def.radius) * (1 + (def.growth || 0));
    if (this.spinT <= 0) {   // tier III: the storm tears free and roams
      this.spinT = 0;
      if (def.detach) this.tornado(def, h.x, h.y, r);
      return;
    }
    this.spinTick -= dt;
    if (this.spinTick > 0) return;
    this.spinTick += def.tick;
    const dmg = this.dmg(def);
    for (const e of Combat.enemiesInRadius(h.x, h.y, r)) {
      this.hit(e, dmg, def, { knock: { x: e.x - h.x, y: e.y - h.y, force: def.knock } });
      if (def.pull) {   // tier II: drag them into the blades
        const dx = h.x - e.x, dy = h.y - e.y, d = Math.hypot(dx, dy) || 1;
        this.scene.pathing.moveUnit(e, dx / d * Math.min(def.pull, d), dy / d * Math.min(def.pull, d));
        e.syncGfx();
      }
    }
    Feel.arc(h.x, h.y, r, this.spinT * 14, Math.PI * 1.2, 0x7ee8ff, 160);
    Feel.ring(h.x, h.y, r, 0x7ee8ff, { from: h.radius, duration: 180, width: 3 });
    Sfx.play('swoosh');
  }

  // Whirlwind tier III: a roaming tornado that chases the nearest enemy.
  tornado(def, x, y, r) {
    const h = this.hero, g = this.scene.add.graphics().setDepth(6);
    const tw = { x, y, radius: 12, g, left: def.tornadoTime, tickT: 0 };
    tw.update = (dt) => {
      tw.left -= dt;
      let best = null, bd = def.tornadoRange;
      for (const e of this.scene.enemies) {
        if (!e.alive || e.neutral) continue;
        const d = Math.hypot(e.x - tw.x, e.y - tw.y);
        if (d < bd) { bd = d; best = e; }
      }
      if (best) {
        const dx = best.x - tw.x, dy = best.y - tw.y, d = Math.hypot(dx, dy) || 1;
        const step = Math.min(d, def.tornadoSpeed * dt);
        this.scene.pathing.moveUnit(tw, dx / d * step, dy / d * step);
      }
      tw.tickT -= dt;
      if (tw.tickT <= 0) {
        tw.tickT += def.tick;
        const dmg = this.dmg(def);
        for (const e of Combat.enemiesInRadius(tw.x, tw.y, r)) {
          if (e.neutral) continue;   // it only chases real enemies, so it only hits them
          this.hit(e, dmg, def, { knock: { x: e.x - tw.x, y: e.y - tw.y, force: def.knock } });
        }
      }
      g.clear();
      const a = Math.min(1, tw.left / 0.5);
      g.fillStyle(0x7ee8ff, 0.1 * a); g.fillCircle(tw.x, tw.y, r);
      g.lineStyle(3, 0x7ee8ff, 0.7 * a); g.strokeCircle(tw.x, tw.y, r * 0.9);
      for (let i = 0; i < 5; i++) {
        const ang = tw.left * 9 + i / 5 * Math.PI * 2;
        g.lineStyle(2, 0xffffff, 0.5 * a);
        g.lineBetween(tw.x + Math.cos(ang) * r * 0.3, tw.y + Math.sin(ang) * r * 0.3, tw.x + Math.cos(ang) * r * 0.8, tw.y + Math.sin(ang) * r * 0.8);
      }
      if (Math.random() < 0.2) Feel.burst(tw.x, tw.y, 0x7ee8ff, 1);
      return tw.left > 0;
    };
    this.addEffect(tw);
    Sfx.play('swoosh');
  }

  // ---------------------------------------------------------------- War Cry
  warcry(def) {
    const h = this.hero, r = h.skillRadius(def.radius), t = h.skillDuration(def.duration);
    for (const e of Combat.enemiesInRadius(h.x, h.y, r, true)) { e.status.tauntT = t; e.status.tauntBy = h; e.target = h; }
    if (def.healFrac) {   // tier II: rally the line
      for (const u of Combat.playerUnitsInRadius(h.x, h.y, r)) {
        u.heal(u.maxHp * def.healFrac);
        if (def.rally) u.applyAtkSpeed(def.rally, t);
        if (u !== h && u.alive) Feel.ring(u.x, u.y, 24, 0x7cf29a, { from: 2, duration: 300, width: 2 });
      }
    }
    this.guardDef = def;
    this.guardT = t;
    Feel.ring(h.x, h.y, r, 0xff6040, { from: 10, duration: 450, width: 8, fill: true });
    Feel.floatText(h.x, headY(h) - 26, def.undying ? 'UNDYING!' : 'WAR CRY!', '#ff6040', 20, 900);
    Feel.shake(0.006, 160);
    Sfx.play('cry');
  }

  // ---------------------------------------------------------------- Chain Hook
  hook(def, x, y) {
    const h = this.hero, base = this.dirTo(x, y), n = def.hooks || 1, spread = def.spread || 0, dmg = this.dmg(def);
    const a0 = Math.atan2(base.y, base.x);
    for (let i = 0; i < n; i++) {
      const a = n === 1 ? a0 : a0 + (i / (n - 1) - 0.5) * spread * (n - 1);
      this.throwHook(def, { x: Math.cos(a), y: Math.sin(a) }, dmg);
    }
    Sfx.play('swoosh');
  }

  throwHook(def, dir, dmg) {
    const h = this.hero;
    const chain = { g: this.scene.add.graphics().setDepth(29), proj: null, pulled: null, t: 0, arrived: false };
    const arrive = () => {
      if (chain.arrived) return;
      chain.arrived = true;
      if (!h.alive) return;
      if (def.slamRadius) {   // tier III: the whole catch slams down
        this.areaHit(h.x, h.y, h.skillRadius(def.slamRadius), dmg * 0.6, def,
          { stun: h.skillDuration(def.slamStun), hit: { knock: { x: 0, y: 0, force: def.slamKnock } } });
        Feel.ring(h.x, h.y, h.skillRadius(def.slamRadius), 0xc0c6d0, { from: 10, duration: 320, width: 7, fill: true });
        Feel.shake(0.007, 140);
        Sfx.play('thump');
      } else if (def.collide) {   // tier II: pulled enemies collide
        this.areaHit(h.x, h.y, h.radius + def.collideRadius, h.skillDamage(def.collide), def, {});
        Feel.ring(h.x, h.y, h.radius + def.collideRadius, 0xffd23f, { from: 6, duration: 240, width: 4 });
        Sfx.play('hit');
      }
    };
    chain.proj = this.scene.spawnProjectile({
      x: h.x + dir.x * 16, y: h.y + dir.y * 16, dir, speed: def.speed, maxDist: def.range, hitTeam: 'enemy',
      color: 0xc0c6d0, kind: 'arrow', radius: def.width,
      onHit: (p, e) => {
        this.hit(e, dmg, def);
        if (!e.alive) return;
        if (e.isBoss) { e.applySlow(def.bossSlow, def.bossSlowTime); return; }
        e.applyStun(h.skillDuration(def.stun) + def.pullStun);   // + the pull itself
        chain.pulled = e;
        Feel.hitstop(CONFIG.feel.hitstop.small);
        Sfx.play('hit');
      },
    });
    chain.update = (dt) => {
      chain.g.clear();
      const end = chain.pulled || (chain.proj.alive ? chain.proj : null);
      if (!end || !end.alive || !h.alive) return false;
      chain.g.lineStyle(3, 0xc0c6d0, 0.9); chain.g.lineBetween(h.x, bodyY(h), end.x, bodyY(end));
      if (!chain.pulled) return true;
      const e = chain.pulled, dx = h.x - e.x, dy = h.y - e.y, d = Math.hypot(dx, dy), stop = h.radius + e.radius + 4;
      chain.t += dt;
      if (d <= stop || chain.t > def.pullTime) { arrive(); return false; }
      const step = Math.min(d - stop, def.pullSpeed * dt);
      this.scene.pathing.moveUnit(e, dx / d * step, dy / d * step);
      e.syncGfx();
      return true;
    };
    this.addEffect(chain);
  }

  // ---------------------------------------------------------------- Fissure
  fissure(def, x, y) {
    const h = this.hero, dir = this.dirTo(x, y), dmg = this.dmg(def), hitSet = new Set();
    const sx = h.x + dir.x * h.radius, sy = h.y + dir.y * h.radius;
    const g = this.scene.add.graphics().setDepth(5);
    let dist = 0, life = def.fade, trenched = false, erupted = false;
    const len = def.range, w = def.width;
    const burst = () => {   // tier III: the whole line erupts
      if (erupted) return; erupted = true;
      for (const e of this.scene.enemies) {
        if (!e.alive || segDist(e.x, e.y, sx, sy, sx + dir.x * len, sy + dir.y * len) > w + e.radius) continue;
        this.hit(e, dmg * def.eruptMul, def, { knock: { x: dir.x, y: dir.y, force: def.knock * def.eruptKnockMul } });
        if (e.alive && def.eruptStun) e.applyStun(h.skillDuration(def.eruptStun));
      }
      Feel.shake(0.01, 180);
      Feel.hitstop(CONFIG.feel.hitstop.charge);
      Sfx.play('thump');
    };
    this.addEffect({
      g,
      update: (dt) => {
        if (dist < len) {
          const from = dist;
          dist = Math.min(len, dist + def.speed * dt);
          const px = sx + dir.x * dist, py = sy + dir.y * dist;
          for (const e of Combat.enemiesInRadius(px, py, w)) {
            if (hitSet.has(e)) continue;
            hitSet.add(e);
            this.hit(e, dmg, def, { knock: { x: -dir.y, y: dir.x, force: def.knock } });
            if (e.alive) e.applySlow(def.slow, h.skillDuration(def.slowTime));
          }
          if (Math.floor(from / 40) !== Math.floor(dist / 40)) { Feel.burst(px, py, 0x9a6b3f, 4); Feel.shake(0.002, 40); }
          if (dist >= len) {
            if (def.trenchTime && !trenched) { trenched = true; this.fissureTrench(def, sx, sy, dir, len, dmg, g); }
            if (def.erupt) burst();
          }
        } else life -= dt;
        g.clear();
        const a = Math.max(0, Math.min(1, life));
        g.lineStyle(w * 0.6, 0x5a3a2a, 0.45 * a); g.lineBetween(sx, sy, sx + dir.x * dist, sy + dir.y * dist);
        g.lineStyle(3, 0xffb347, 0.8 * a); g.lineBetween(sx, sy, sx + dir.x * dist, sy + dir.y * dist);
        return life > 0;
      },
    });
    Sfx.play('thump');
  }

  // Fissure tier II: a ruptured trench that keeps burning.
  fissureTrench(def, sx, sy, dir, len, dmg, parentG) {
    const h = this.hero, g = this.scene.add.graphics().setDepth(4);
    const ex = sx + dir.x * len, ey = sy + dir.y * len, w = def.width;
    let left = h.skillDuration(def.trenchTime), tickT = 0;
    const tr = { g, update: (dt) => {
      left -= dt; tickT -= dt;
      if (tickT <= 0) {
        tickT += 0.5;
        for (const e of this.scene.enemies) {
          if (!e.alive || segDist(e.x, e.y, sx, sy, ex, ey) > w + e.radius) continue;
          this.hit(e, this.hero.skillDamage(def.trenchDps) * 0.5, def, { color: '#ffb36b' });
          if (e.alive) e.applySlow(def.trenchSlow, 0.6);
        }
      }
      const a = Math.max(0, Math.min(1, left / 0.4));
      g.clear();
      g.lineStyle(w * 0.5, 0x3a1f12, 0.6 * a); g.lineBetween(sx, sy, ex, ey);
      g.lineStyle(2, 0xff7a2a, 0.5 * a); g.lineBetween(sx, sy, ex, ey);
      return left > 0;
    } };
    this.addEffect(tr);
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
      this.hit(e, dmg, def, { crit: b.stored > 0, knock: { x: e.x - h.x, y: e.y - h.y, force: def.knock } });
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

  // ---------------------------------------------------------------- Execute
  execute(def, x, y, key) {
    const h = this.hero, t = this.pickTarget(x, y, def.range);
    if (!t) return false;
    let travelled = 0;
    const strike = () => {
      if (!t.alive) return;
      const missing = 1 - t.hp / t.maxHp;
      const base = this.dmg(def) * (1 + def.missingMul * missing);
      const execute = def.execHp && t.hp / t.maxHp < def.execHp;   // tier III: outright execution
      const knock = { x: t.x - h.x, y: t.y - h.y, force: def.knock };
      if (execute) this.lethal(t, def, { crit: true, knock });
      else this.hit(t, base, def, { crit: true, knock });
      if (def.cleaveRadius) {   // tier II: the strike cleaves around the target
        for (const e of Combat.enemiesInRadius(t.x, t.y, h.skillRadius(def.cleaveRadius))) {
          if (e === t) continue;
          this.hit(e, base, def, { crit: true, knock: { x: e.x - t.x, y: e.y - t.y, force: def.knock } });
          if (e.alive && def.blastStun) e.applyStun(h.skillDuration(def.blastStun));
        }
        Feel.ring(t.x, t.y, h.skillRadius(def.cleaveRadius), 0xff3030, { from: 6, duration: 260, width: 5, fill: true });
      }
      Feel.arc(h.x, h.y, h.radius + 40, h.facing, 1.8, 0xff3030, 200);
      Feel.burst(t.x, t.y, 0xd02020, 12);
      Feel.hitstop(CONFIG.feel.hitstop.charge);
      Sfx.play('hit');
      if (!t.alive) {
        h.resetCooldown(key);
        Feel.floatText(h.x, headY(h) - 26, 'EXECUTED', '#ff5050', 16, 700);
        if (def.novaRadius) {   // tier III: a blood nova and a burst of speed
          this.areaHit(t.x, t.y, h.skillRadius(def.novaRadius), base * 0.5, def,
            { slow: def.novaSlow, slowTime: h.skillDuration(def.novaSlowTime) });
          Feel.ring(t.x, t.y, h.skillRadius(def.novaRadius), 0xd02020, { from: 8, duration: 300, width: 7, fill: true });
          h.status.hasteMul = 1 + def.haste; h.status.hasteT = def.hasteTime;
        }
      }
    };
    this.motion = {
      update: (dt) => {
        if (!t.alive) return true;
        const dx = t.x - h.x, dy = t.y - h.y, d = Math.hypot(dx, dy), gap = d - t.radius - h.radius - 6;
        h.facing = Math.atan2(dy, dx);
        if (gap <= def.contactSlack) { strike(); return true; }
        const step = Math.min(gap, def.speed * dt);
        this.scene.pathing.moveUnit(h, dx / d * step, dy / d * step);
        travelled += step;
        Feel.afterimage(h.x, h.y, 'circle', h.radius, 0xd02020, 0, 0.4);
        h.syncGfx();
        if (travelled > def.range + def.overshoot) { strike(); return true; }
        return false;
      },
    };
    Sfx.play('dash');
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
        u.applyAtkSpeed(def.atkSpeed, 0.35);
        if (def.allyHeal) u.heal(u.maxHp * def.allyHeal * 0.25);   // tier II: allies mend inside
      }
      if (def.stompEvery) {   // tier III: the warband stomps
        z.stompT = (z.stompT == null ? def.stompEvery : z.stompT) - 0.25;
        if (z.stompT <= 0) {
          z.stompT = def.stompEvery;
          this.areaHit(z.x, z.y, h.skillRadius(def.stompRadius), h.skillDamage(def.stompDamage), def,
            { stun: h.skillDuration(def.stompStun), hit: { knock: { x: 0, y: 0, force: def.stompKnock } } });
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
    if (def.aura) Feel.floatText(h.x, headY(h) - 26, 'WARBAND', '#ffd23f', 14, 900);
    Feel.ring(c.x, c.y, r, 0xffd23f, { from: 10, duration: 350, width: 5 });
    Sfx.play('build');
  }

  update(dt) {
    super.update(dt);
    if (this.spinT > 0 && this.hero.alive) this.updateSpin(dt);
    if (this.guardT > 0) {
      this.guardT -= dt;
      if (this.guardT <= 0 && this.guardDef.undying && this.hero.alive) {   // tier III: the cry ends in a shockwave
        const d = this.guardDef, h = this.hero;
        this.areaHit(h.x, h.y, h.skillRadius(d.shockRadius), h.skillDamage(d.shockDamage), d,
          { stun: h.skillDuration(d.shockStun), hit: { knock: { x: 0, y: 0, force: d.shockKnock } } });
        Feel.ring(h.x, h.y, h.skillRadius(d.shockRadius), 0xff6040, { from: 10, duration: 400, width: 8, fill: true });
        Feel.shake(0.008, 160);
        Sfx.play('thump');
      }
    }
    if (this.block) { this.block.t -= dt; if (this.block.t <= 0 && this.hero.alive) this.releaseRiposte(); }
  }
}
