// A hero's summoned fighter (Stone Golem, Mirror Image). It lives in scene.allies, so enemies target it, Combat and
// the HUD see it, but it is not a creep (scene.creeps() leaves it out): it has no lane, so WaveManager never tops it
// up, recalls it or marches it, and Keep levels don't rescale it. It fights the nearest enemy within `aggro`, else
// hunts the nearest one anywhere on the map (like a creep), and only with no enemy left walks back to its anchor (the
// spot it rose on, or `follow` px beside the hero).
// An `escort` (Mini Torreta) stays beside its hero and shoots from there; while the hero is dead it fights on alone like
// a lane creep: it hunts its lane's nearest enemy first, and with none left waits at that lane's hold point.
// It fades after `life` s. Its hits go through the owner's kit (HeroKit.hit), so the hero is the source and the skill
// id tags them: the sim and the match stats credit the skill. They are marked `summon`, so they never heal the hero
// (Combat.dealDamage's lifesteal); hooks that hit through the kit for it (onEvery, onEnd) pass `hitOpts` too.
// Shared timings are in CONFIG.summon.
//
// spec: { def (the merged skill def), x, y, radius, hp, armor, damage() (read on every hit),
//         interval() (s between attacks), range, aggro,
//         speed, life, color, shape, knock, sprite (WORLD_SPRITES unit) drawn at `scale`, heroSprite (hero key: a translucent
//         HeroSprite), tint, arrows (shoots the hero's laser attack), escort (+ leashHero px), takenMul (damage taken ×), follow (px),
//         every + onEvery(summon) (a periodic action), onEnd(summon) (on death or expiry) }

class Summon extends Unit {
  constructor(scene, kit, spec) {
    super(scene, spec.x, spec.y, {
      radius: spec.radius, hp: Math.round(spec.hp), armor: spec.armor || 0, team: 'player',
      color: spec.color, shape: spec.shape || 'circle', sprite: spec.sprite,
    });
    this.owner = kit;
    this.spec = spec;
    this.def = spec.def;
    this.range = spec.range;
    this.speed = spec.speed;
    this.life = spec.life;
    this.takenMul = spec.takenMul || 1;
    this.anchor = { x: spec.x, y: spec.y };
    this.atkCd = CONFIG.summon.firstAttack;
    this.everyT = spec.every || 0;
    this.retargetT = 0;
    this.target = null;
    this.soloLane = null;   // the lane an escort fights in while its hero is dead
    this.rotates = true;
    this.airLift = 0; this.airSwell = 1;   // HeroSprite reads these (a summon never leaps)
    if (this.body && spec.scale) this.body.grow(spec.scale);   // a bigger golem
    if (spec.heroSprite && !scene.headless && scene.textures.exists(SpriteBank.heroKey(spec.heroSprite))) {
      this.heroKey = spec.heroSprite;
      this.sprite = new HeroSprite(this);
      this.sprite.img.setAlpha(0.6);
    }
    this.redraw();
  }

  get rate() { return this.atkSpeedMul / this.spec.interval(); }
  get damage() { return this.spec.damage(); }
  get height() { return this.sprite ? this.sprite.view.height : super.height; }
  get vulnMul() { return super.vulnMul * this.takenMul; }
  // Damage options for every hit made on this summon's behalf: no lifesteal for the hero.
  get hitOpts() { return { summon: true }; }
  // An extra line for the inspect panel.
  inspectNote() { return 'Desativa em ' + Math.ceil(this.life) + 's'; }

  // Beside its living hero (an escort whose hero is dead fights on its own).
  get escorting() { return !!this.spec.escort && this.owner.hero.alive; }

  inAttackRange(e) {
    const pad = this.escorting ? CONFIG.summon.escortRangePad : 0;
    return !!(e && e.alive && !e.invulnerable && e.edgeDist(this.x, this.y) - this.radius <= this.range + pad);
  }

  // Attack wind-up / follow-through for KaijuSprite-backed summons (e.g. mini_torreta).
  pose() {
    const t = this.target;
    return this.strikePose(this.rate, () => this.inAttackRange(t));
  }

  redraw(color) {
    if (!this.spec) return;   // Unit's constructor draws before the spec is set
    if (this.sprite) {
      if (color != null || this.status.frozen) this.sprite.tint(color, this.status.frozen);
      else this.sprite.img.setTint(this.spec.tint).setTintMode(Phaser.TintModes.MULTIPLY);
      if (this.gfx) this.gfx.clear();
      const w = this.radius * 2.3 * this.sprite.view.ground;
      if (this.gfx && Feel.enabled) drawShadow(this.gfx, 0, 0, w, w * CONFIG.view.squash);
      return;
    }
    super.redraw(color);
  }

  syncGfx() {
    super.syncGfx();
    if (this.sprite) this.sprite.sync();
  }

  update(dt) {
    if (!this.alive) return;
    this.updateStatus(dt);
    if (!this.alive) return;
    this.life -= dt;
    if (this.life <= 0) { this.end(false); return; }
    this.animate(dt);
    if (this.sprite && !this.stunned) this.sprite.update(dt);
    this.integrateKnock(dt);
    this.atkCd -= dt;
    if (this.stunned) { this.vx = 0; this.vy = 0; this.syncGfx(); return; }
    if (this.spec.every) {
      this.everyT -= dt;
      if (this.everyT <= 0) { this.everyT += this.spec.every; this.spec.onEvery(this); }
    }

    const C = CONFIG.summon;
    if (this.escorting) {
      this.soloLane = null;
      this.updateEscort(dt);
      this.syncGfx();
      return;
    }
    if (this.spec.escort && this.soloLane == null) this.goSolo();

    this.retargetT -= dt;
    if (this.retargetT <= 0 || !this.target || !this.target.alive) {
      this.retargetT = C.retarget;
      const t = this.target;
      // nearest in aggro, else hunt: a lone escort in its lane first, then the nearest anywhere (like the lane creeps)
      if (!(t && t.alive && !t.invulnerable && t.edgeDist(this.x, this.y) <= this.spec.aggro * C.leash)) {
        this.target = Combat.nearestEnemyMatch(this.x, this.y, e => !e.invulnerable && e.edgeDist(this.x, this.y) <= this.spec.aggro)
          || (this.soloLane != null && Combat.nearestEnemyMatch(this.x, this.y, e => !e.invulnerable && e.lane === this.soloLane))
          || Combat.nearestEnemyMatch(this.x, this.y, e => !e.invulnerable);
      }
    }
    const sp = this.speed * this.speedMul, t = this.target;
    if (t && t.alive) {
      if (t.edgeDist(this.x, this.y) - this.radius <= this.range) {
        this.vx = 0; this.vy = 0;
        this.facing = Math.atan2(t.y - this.y, t.x - this.x);
        if (this.atkCd <= 0) this.attack(t);
      } else if (sp > 0) this.navigateTo(t.x, t.y, sp, dt, C.accel);
      else { this.vx = 0; this.vy = 0; }
    } else if (sp > 0) {
      const h = this.owner.hero, a = this.spec.follow && h.alive ? this.followSpot(h)
        : this.soloLane != null ? this.scene.waves.holdPoint(this.soloLane) : this.anchor;
      if (Math.hypot(a.x - this.x, a.y - this.y) > C.returnDist) this.navigateTo(a.x, a.y, sp, dt, C.accel, C.arriveDist);
      else { this.vx = 0; this.vy = 0; }
    } else {
      this.vx = 0; this.vy = 0;
    }
    this.syncGfx();
  }

  // The hero fell: fight on alone in the nearest lane.
  goSolo() {
    const ds = this.scene.pathing.laneDistances(this.x, this.y);
    this.soloLane = ds.indexOf(Math.min(...ds));
    this.target = null;
    this.clearNav();
  }

  updateEscort(dt) {
    const C = CONFIG.summon, h = this.owner.hero;
    const followSpd = Math.max(this.speed * this.speedMul, h.moveSpeed * C.escortSpeedMul);
    const hd = Math.hypot(h.x - this.x, h.y - this.y);
    if (hd > (this.spec.leashHero || C.escortLeash)) {
      const snap = this.scene.pathing.nearestWalkable(
        h.x + (Math.random() - 0.5) * C.escortSnapScatter,
        h.y + (Math.random() - 0.5) * C.escortSnapScatter,
        this.radius,
        this.ghost
      );
      this.x = snap.x; this.y = snap.y;
      this.vx = 0; this.vy = 0; this.clearNav();
      Feel.ring(this.x, this.y, 26, Area.ally, { from: 4, duration: 220, width: 2 });
    } else {
      const spot = this.followSpot(h);
      if (Math.hypot(spot.x - this.x, spot.y - this.y) > C.arriveDist) {
        this.navigateTo(spot.x, spot.y, followSpd, dt, C.accel, C.arriveDist);
      } else { this.vx = 0; this.vy = 0; }
    }

    const okTarget = (e) => this.inAttackRange(e);
    this.target = h.focusTarget(okTarget) || Combat.nearestEnemyMatch(this.x, this.y, okTarget);
    if (this.target && okTarget(this.target)) {
      this.facing = Math.atan2(this.target.y - this.y, this.target.x - this.x);
      if (this.atkCd <= 0) this.attack(this.target);
    }
  }

  // Beside the hero, on this summon's side of it.
  followSpot(h) {
    const dx = this.x - h.x, dy = this.y - h.y, d = Math.hypot(dx, dy) || 1, f = Math.min(d, this.spec.follow);
    return { x: h.x + dx / d * f, y: h.y + dy / d * f };
  }

  attack(t) {
    const s = this.spec, def = this.def, kit = this.owner;
    this.atkCd = s.interval() / this.atkSpeedMul;
    this.playAttack();
    if (s.ranged) {
      const targets = [t];
      if (s.multi && s.multi > 1) {
        for (const e of Combat.closestEnemiesCenter(this.x, this.y, this.range, s.multi - 1, new Set([t]))) targets.push(e);
      }
      for (const tgt of targets) {
        const dx = tgt.x - this.x, dy = tgt.y - this.y, l = Math.hypot(dx, dy) || 1;
        const projOpts = s.pierce ? {
          x: this.x + dx / l * 12, y: this.y + dy / l * 12, dir: { x: dx / l, y: dy / l }, speed: s.projSpeed || 900,
          maxDist: this.range + 40, hitTeam: 'enemy', kind: 'bolt', radius: 4, pierce: s.pierce,
          onHit: (p, e) => { if (e) kit.hit(e, this.damage, def, this.hitOpts); },
        } : {
          x: this.x + dx / l * 12, y: this.y + dy / l * 12, target: tgt, speed: s.projSpeed || 900,
          kind: 'bolt', radius: 4,
          onHit: (p, e, px, py) => {
            if (s.splash) {
              for (const ao of Combat.enemiesInRadius(px, py, s.splash)) {
                kit.hit(ao, this.damage, def, this.hitOpts);
                if (ao.alive && s.slow) ao.applySlow(s.slow, s.slowTime || 1.5);
              }
              Feel.ring(px, py, s.splash, Area.ally, { from: 4, duration: 180, width: 2 });
            } else if (e) {
              kit.hit(e, this.damage, def, this.hitOpts);
              if (e.alive && s.slow) e.applySlow(s.slow, s.slowTime || 1.5);
            }
          },
        };
        this.scene.spawnProjectile(projOpts);
      }
      Sfx.play('arrow');
      return;
    }
    if (!s.arrows) {
      kit.hit(t, this.damage, def, { ...this.hitOpts, knock: { x: t.x - this.x, y: t.y - this.y, force: s.knock || 0 } });
      Sfx.play('thump');
      return;
    }
    // the hero's laser attack: the shot plus `split` weaker ones at enemies near the target
    if (this.sprite) this.sprite.attack(SpriteBank.attackTiming(this.heroKey, this.atkCd, 0), true);
    const d = kit.hero.def, shoot = (tgt, dmg) => {
      this.scene.fireLaser(this, d, tgt, d.beam, (p, e) => { if (e) kit.hit(e, dmg, def, this.hitOpts); });
    };
    shoot(t, this.damage);
    if (d.split) for (const e of Combat.closestEnemiesCenter(t.x, t.y, d.splitRange, d.split, new Set([t]))) shoot(e, this.damage * d.splitMul);
    Sfx.play('arrow');
  }

  die() { this.end(true); }

  // Death or expiry: the onEnd hook, then gone (a world-sprite body leaves its corpse when killed).
  end(killed) {
    if (!this.alive) return;
    this.alive = false;
    if (this.spec.onEnd) this.spec.onEnd(this);
    Feel.burst(this.x, this.y, this.color, killed ? 14 : 8);
    if (killed) this.leaveCorpse();
    if (this.sprite) { this.sprite.destroy(); this.sprite = null; }
    this.destroy();
  }
}
