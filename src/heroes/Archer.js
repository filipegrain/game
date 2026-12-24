// Archer skills: Sobrecarga Balística (Rapid Fire), Arrow Rain, Explosive Trap; ultimate Mini Torreta (Summon escort).

class ArcherKit extends HeroKit {
  constructor(hero) {
    super(hero);
    this.miniTurret = null;
    this.rapidT = 0;
    this.rapidAuraT = 0;
    this.rapidDef = null;
    this.traps = [];
  }

  drawEmblem(g) { g.lineStyle(2, 0xfef3c7, 1); g.beginPath(); g.arc(-2, 0, 7, -1.2, 1.2); g.strokePath(); g.lineBetween(-2, 0, 7, 0); }

  get hasTurret() { return !!(this.miniTurret && this.miniTurret.alive); }
  get moveShoot() { return this.rapidT > 0; }
  get moveMul() { return this.rapidT > 0 && this.rapidDef ? (this.rapidDef.moveMul ?? 1) : 1; }
  get basicDmgMul() { return this.rapidT > 0 && this.rapidDef && this.rapidDef.dmgBonus ? 1 + this.rapidDef.dmgBonus : 1; }

  onBasicHit(e) {
    if (this.rapidT > 0 && this.rapidDef && this.rapidDef.suppress && e.alive) e.applySlow(this.rapidDef.suppress, this.rapidDef.suppressTime);
  }

  onAttack(t, dmg, crit = false) {
    const d = this.rapidDef;
    if (this.rapidT <= 0 || !d || !d.multi) return;
    const h = this.hero;
    const extras = Combat.enemiesInRadius(t.x, t.y, d.multiRange).filter(e => e !== t).slice(0, d.multi);
    for (const e of extras) {
      const dir = { x: e.x - h.x, y: e.y - h.y }, l = Math.hypot(dir.x, dir.y) || 1;
      // dmg already includes basic-attack crit/Spellblade, so bypass HeroKit.hit to avoid double-crit.
      this.arrow(d, { x: dir.x / l, y: dir.y / l }, d.multiSpeed, d.multiDist, dmg * d.multiMul, {
        pierce: d.multiPierce || 0,
        onHit: (p, tgt) => { if (tgt) Combat.dealDamage(tgt, dmg * d.multiMul, { source: h, skill: d.id, crit: !!crit }); },
      });
    }
  }

  cancel() {
    super.cancel();
    this.rapidT = 0;
    this.rapidDef = null;
  }

  skillLabel(k) {
    const id = this.hero.skillIds[k];
    if (id === 'trap') return this.traps.length + ' / ' + this.S.trap.max;
    if (id === 'rapid' && this.rapidT > 0) return 'RÁPIDO ' + Math.ceil(this.rapidT);
    if (id === 'turret' && this.hasTurret) return 'TORRETA ' + Math.ceil(this.miniTurret.life);
    return '';
  }

  arrow(def, dir, speed, range, dmg, opts = {}) {
    const h = this.hero;
    return this.scene.spawnProjectile(Object.assign({
      x: h.x + dir.x * 14, y: h.y + dir.y * 14, dir, speed, maxDist: range, hitTeam: 'enemy',
      kind: 'arrow', radius: def.width ? def.width / 2 : 5,
      onHit: (p, e) => this.hit(e, dmg, def),
    }, opts));
  }

  // ---------------------------------------------------------------- Sobrecarga Balística (Q regular skill)
  rapid(def) {
    const h = this.hero, t = h.skillDuration(def.duration);
    h.applyAtkSpeed(def.atkSpeed, t, 'rapid');
    this.rapidT = t;
    this.rapidAuraT = 0;
    this.rapidDef = def;
    Feel.ring(h.x, h.y, def.auraRadius ? h.skillRadius(def.auraRadius) : 50, Area.ally, { from: 10, duration: 450 });
    Sfx.play('ready');
  }

  update(dt) {
    super.update(dt);
    if (this.rapidT > 0) {
      this.rapidT -= dt;
      const d = this.rapidDef, h = this.hero;
      if (d && d.auraRadius && h.alive) {
        this.rapidAuraT -= dt;
        if (this.rapidAuraT <= 0) {
          this.rapidAuraT += d.auraTick;
          const ar = h.skillRadius(d.auraRadius);
          for (const u of Combat.playerUnitsInRadius(h.x, h.y, ar, true)) {
            if (u === h) continue;
            if (d.allyAtkSpeed) u.applyAtkSpeed(d.allyAtkSpeed, d.auraLinger, 'rapidAura');
            if (d.allyArmor) u.applyArmor(d.allyArmor, d.auraLinger);
          }
        }
      }
    }
    if (this.rapidT <= 0) this.rapidDef = null;
  }

  // ---------------------------------------------------------------- Arrow Rain
  rain(def, x, y) {
    const h = this.hero, c = this.clampToRange(x, y, def.range), r = h.skillRadius(def.radius) * (1 + (def.grow || 0));
    const dmg = this.tickDmg(def);
    const hooks = {};
    if (def.finale) hooks.onEnd = (z) => {   // tier III: the sky falls in at the end
      const fr = z.r * def.finaleRadius;
      this.areaHit(z.x, z.y, fr, this.hero.skillDamage(def.dps) * def.finaleMul, def,
        { knock: def.finaleKnock });
      Feel.blast(z.x, z.y, fr, Area.ally, 460);
      Feel.shake(0.01, 200);
      Sfx.play('explode');
    };
    this.zone(c.x, c.y, r, h.skillDuration(def.duration), def.tick, (z) => {
      for (const e of Combat.enemiesInRadius(z.x, z.y, z.r)) {
        z.hit(e, dmg, def);
        if (e.alive) e.applySlow(def.slow, def.tick + 0.2);
      }
      Sfx.play('arrow');
    }, 'rain', hooks);
    if (def.twin) {   // tier II: a second rain chases the nearest enemy
      const tr = this.zone(c.x, c.y, r * def.twinRadius, h.skillDuration(def.duration), def.tick, (z) => {
        for (const e of Combat.enemiesInRadius(z.x, z.y, z.r)) {
          z.hit(e, dmg * def.twinMul, def);
          if (e.alive) e.applySlow(def.slow, def.tick + 0.2);
        }
      }, 'rain', { step: (z, dt) => {   // it crawls after prey
        const t = Combat.closestEnemyCenter(z.x, z.y, def.twinChase);
        if (!t) return;
        const dx = t.x - z.x, dy = t.y - z.y, d = Math.hypot(dx, dy) || 1, move = Math.min(d, def.twinSpeed * dt);
        this.scene.pathing.moveUnit(z, dx / d * move, dy / d * move);
      } });
      tr.radius = 10;
    }
    Sfx.play('swoosh');
  }

  // ---------------------------------------------------------------- Explosive Trap
  trap(def, x, y) {
    const h = this.hero, c = this.clampToRange(x, y, def.range);
    const p = this.scene.pathing.nearestWalkable(c.x, c.y, 6);
    if (this.traps.length >= def.max) this.traps[0].dead = true;
    const trap = { x: p.x, y: p.y, r: 12, look: 'mine', off: true, arm: def.arm, life: def.life, dead: false, g: this.scene.headless ? null : this.scene.add.graphics() };
    trap.update = (dt) => {
      if (trap.dead) return this.dropTrap(trap);
      trap.arm -= dt; trap.life -= dt;
      if (trap.life <= 0) return this.dropTrap(trap);
      const armed = trap.arm <= 0;
      trap.off = !armed;
      this.paint(trap);
      if (!armed) return true;
      const trig = Combat.enemiesInRadius(trap.x, trap.y, def.trigger);
      if (!trig.length) return true;
      this.detonateTrap(def, trap);
      return this.dropTrap(trap);
    };
    this.traps.push(trap);
    this.addEffect(trap);
    Sfx.play('mineArm');
  }

  detonateTrap(def, trap, allowNetwork = true) {
    const h = this.hero, r = h.skillRadius(def.radius), dmg = this.dmg(def), root = h.skillDuration(def.root);
    for (const e of Combat.enemiesInRadius(trap.x, trap.y, r)) {
      this.hit(e, dmg, def, { color: Area.tones().num });
      if (e.alive) {
        e.applyStun(root);
        if (def.markVuln) e.applyMark(def.markVuln, h.skillDuration(def.markTime || 4));
      }
    }
    Feel.blast(trap.x, trap.y, r, Area.ally);
    Feel.shake(0.008, 140);
    Sfx.play('explode');
    if (def.cluster) {   // tier II: bomblets scatter
      for (let i = 0; i < def.cluster; i++) {
        const a = i / def.cluster * Math.PI * 2;
        this.scene.later(def.clusterDelay, () => {
          const bx = trap.x + Math.cos(a) * def.clusterOffset, by = trap.y + Math.sin(a) * def.clusterOffset;
          this.areaHit(bx, by, h.skillRadius(def.clusterRadius), dmg * def.clusterMul, def, { stun: root * 0.5 });
          Feel.blast(bx, by, h.skillRadius(def.clusterRadius), Area.ally, 300);
          Sfx.play('explode');
        });
      }
    }
    if (def.network && allowNetwork) {   // tier III: one trap sets off the rest
      for (const other of this.traps) {
        if (other === trap || other.dead || other.arm > 0) continue;
        other.dead = true;
        this.detonateTrap(def, other, false);
      }
    }
    if (def.scorchTime) {   // tier III: scorched ground remains
      const burn = h.skillDamage(def.scorchDps) * 0.5;
      this.zone(trap.x, trap.y, r * 0.9, h.skillDuration(def.scorchTime), 0.5, (z) => {
        for (const e of Combat.enemiesInRadius(z.x, z.y, z.r)) z.hit(e, burn, def, { color: Area.tones().num, elem: 'burn' });
      }, 'embers');
    }
  }

  dropTrap(trap) {
    this.traps = this.traps.filter(t => t !== trap);
    return false;
  }

  // ---------------------------------------------------------------- Mini Torreta (max 1 escort tank turret)
  turret(def) {
    const h = this.hero;
    if (this.hasTurret) {
      this.miniTurret.end(false);
      this.miniTurret = null;
    }
    const a = h.facing + CONFIG.summon.escortSpawnAngle;
    const spawn = this.scene.pathing.nearestWalkable(
      h.x + Math.cos(a) * def.follow,
      h.y + Math.sin(a) * def.follow,
      def.radius,
      h.ghost
    );
    const hp = Math.round(h.skillDamage(def.hp) + h.maxHp * (def.hpHeroMul || 0));
    const s = new Summon(this.scene, this, {
      def, x: spawn.x, y: spawn.y, radius: def.radius, hp, armor: def.armor,
      color: def.color, shape: 'square', sprite: 'mini_torreta',
      escort: true, follow: def.follow, leashHero: def.leashHero,
      range: def.range, aggro: def.range, speed: h.moveSpeed * CONFIG.summon.escortSpeedMul,
      life: h.skillDuration(def.life),
      ranged: true, projSpeed: def.projSpeed,
      splash: h.skillRadius(def.splash), slow: def.slow, slowTime: def.slowTime, multi: def.multi,
      damage: () => this.dmg(def),
      interval: () => 1 / (def.rate * (1 + (h.stats.attackSpeed - 1) * def.atkSpeedShare)),
      onEnd: (u) => {
        if (this.miniTurret === u) this.miniTurret = null;
        if (def.deathBlast) {
          const br = h.skillRadius(def.deathBlast);
          this.areaHit(u.x, u.y, br, this.dmg(def) * def.deathDmgMul, def, { hit: u.hitOpts });
          Feel.blast(u.x, u.y, br, Area.ally);
          Sfx.play('explode');
        }
      },
    });
    this.scene.allies.push(s);
    this.miniTurret = s;
    Feel.ring(s.x, s.y, 44, Area.ally, { from: 6, duration: 300 });
    Feel.burst(s.x, s.y, Area.ally, 10);
    Sfx.play('build');
  }
}
