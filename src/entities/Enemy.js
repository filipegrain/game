// Enemy unit: flow-field toward the Keep, aggro on the hero, creeps and lane towers; attacks buildings that are
// in the way. Bosses are the `Boss` subclass (Boss.js) and pass their def explicitly. `mods` (WaveManager) scale hp,
// dmg, speed and gold, and a wave modifier adds `rate` (attack speed) and flat `armor`. makeElite turns one into an
// elite or a lieutenant (CONFIG.elites).

class Enemy extends Unit {
  constructor(scene, type, x, y, mods, def = null) {
    const d = def || CONFIG.enemies[type];
    super(scene, x, y, {
      radius: d.radius, hp: Math.round(d.hp * mods.hp), armor: d.armor + (mods.armor || 0), team: 'enemy',
      color: d.color, shape: d.shape, sprite: type,
    });
    this.type = type;
    this.def = d;
    this.dmgMul = mods.dmg;
    this.damage = d.damage * mods.dmg;
    this.speed = d.speed * mods.speed;
    this.range = d.range;
    this.rate = d.rate * (mods.rate || 1);
    this.gold = Enemy.bounty(d, mods);   // fractional: GameScene.onEnemyKilled carries the remainder between kills
    this.atkCd = Math.random() * 0.5;
    this.retargetT = 0;
    this.target = null;
    this.rotates = d.shape === 'triangle' || d.shape === 'diamond';
    this.isBoss = !!d.boss;
    this.knockResist = this.isBoss ? 6 : type === 'brute' ? 2 : 1;
    this.specialT = (d.healEvery || 0) * (0.5 + Math.random() * 0.5);
    this.healT = 0;          // shaman heals do not stack: one heal per enemy per healEvery
    this.progT = 1.5; this.lastFd = Infinity;
    this.elite = null;       // makeElite: { affixes: [CONFIG.elites.types keys], lt: lieutenant }
    this.shieldHp = 0;       // Shielded affix
    this.lifesteal = 0;      // Vampiric affix
    this.holdT = 0;          // holdBack: s to the next check
    this.holding = false;    // holdBack: waiting behind the front line
    // Pre-declared fields so V8 keeps Enemy hidden classes monomorphic across spawns/elites/summons.
    this.lane = null;
    this.viaOuter = false;
    this.stuck = false;
    this.isSummon = false;
    this.summoner = null;
    this.label = null;
    this.marks = null;       // browser, elites: the affix (and lieutenant) icons beside the health bar
  }

  // The kill bounty of an enemy with this def, before an elite's multiplier.
  static bounty(d, mods) { return d.gold * mods.gold; }

  // The stat multipliers of a plain elite or of the lieutenant.
  static eliteMods(lt) { return lt ? CONFIG.elites.lieutenant : CONFIG.elites; }

  // Elite or lieutenant (`lt`) with these affixes: CONFIG.elites multipliers, a bigger body, a label with the affix
  // names (browser only). Online puppets get the same look from the room's static row (NetWorld).
  makeElite(affixes, lt) {
    const E = CONFIG.elites, m = Enemy.eliteMods(lt);
    this.elite = { affixes, lt: !!lt };
    Combat.setMaxHp(this, Math.round(this.maxHp * m.hp));
    this.hp = this.maxHp;
    this.damage *= m.dmg; this.dmgMul *= m.dmg; this.gold *= m.gold;
    this.radius = Math.round(this.radius * m.scale);
    this.knockResist *= m.knockResist;
    for (const a of affixes) {
      const A = E.types[a];
      if (A.speed) this.speed *= A.speed;
      if (A.rate) this.rate *= A.rate;
      if (A.shield) this.shieldHp = this.maxHp * A.shield;   // a Shielded elite
      if (A.lifesteal) this.lifesteal += A.lifesteal;
    }
    if (this.body) {   // a lieutenant has its own body, whatever type it was rolled from; an elite a bigger one
      const own = lt ? UnitSprite.make(this, m.sprite) : null;
      if (own) { this.body.destroy(); this.body = own; } else this.body.grow(m.scale);
    }
    if (this.gfx) this.redraw();
    if (!this.scene.headless) {
      const name = affixes.map(a => E.types[a].name).join(' ') + (lt ? ' Sub-Alfa' : '');
      this.label = this.scene.add.text(this.x, this.y, name, {
        fontFamily: 'Arial Black, Arial', fontSize: lt ? '12px' : '10px', color: lt ? '#ffd0d0' : '#ffe2b0', stroke: '#000000', strokeThickness: 3,
      }).setOrigin(0.5, 1).setDepth(51).setVisible(!!lt);   // a plain elite's shows under the cursor (GameScene.drawOverlays)
      this.marks = [...affixes, ...(lt ? ['lieutenant'] : [])].map(id => Icons.add(this.scene, this.x, this.y, id, CONFIG.view.icons.eliteMark).setDepth(50));
    }
  }

  // Shielded: the shield soaks hits before HP (Combat.dealDamage).
  absorb(dmg) {
    if (this.shieldHp <= 0) return 0;
    const a = Math.min(this.shieldHp, dmg);
    this.shieldHp -= a;
    if (this.shieldHp <= 0) Feel.ring(this.x, this.y, this.radius + 10, CONFIG.elites.types.shielded.color, { duration: 300, width: 3 });
    return a;
  }

  get barWidth() { return this.isBoss ? Math.max(120, Math.round(this.radius * 1.8)) : Math.max(20, this.radius * 2.2); }   // its health bar's (GameScene.drawOverlays)

  syncGfx() {
    super.syncGfx();
    if (this.label) this.label.setPosition(this.x, headY(this) - 15);
    if (this.marks) {   // affixes to the left of the bar, the lieutenant's to its right
      const size = CONFIG.view.icons.eliteMark, off = this.barWidth / 2 + size / 2 + 2, y = headY(this) - 6;
      this.marks.forEach((m, i) => m.setPosition(i < this.elite.affixes.length ? this.x - off - i * (size + 1) : this.x + off, y));
    }
  }

  destroy() {
    if (this.marks) for (const m of this.marks) m.destroy();
    this.marks = null;
    if (this.label) { this.label.destroy(); this.label = null; }
    super.destroy();
  }

  // This enemy's attack hitting `t` (through Combat.dealDamage): Vampiric heals a share of the HP it took.
  strike(t, amount, opts) {
    const hp = Combat.dealDamage(t, amount, opts);
    if (this.lifesteal > 0 && hp > 0 && this.alive) this.heal(hp * this.lifesteal);
  }

  applyStun(t, freeze) { super.applyStun(this.isBoss ? t * 0.4 : this.elite && this.elite.lt ? t * CONFIG.elites.lieutenant.stunMul : t, freeze); }

  validTarget(t) {
    if (!t || !t.alive) return false;
    if (t.invulnerable) return false;
    return true;
  }

  // Who is taunting it, if it can be hit.
  taunter() {
    const s = this.status;
    return s.tauntT > 0 && this.validTarget(s.tauntBy) ? s.tauntBy : null;
  }

  // Nearest of: heroes, creeps and lane towers within aggro; buildings next to us; the Keep in range.
  // Structure breakers (Sapper, Siegebreaker) skip units and go for any tower or building within their breaker range
  // (a boss hunts the mechs near it first: Boss.pickTarget).
  pickTarget() {
    const sc = this.scene, d = this.def, taunter = this.taunter();
    if (taunter && !d.noAttack) return taunter;   // a carrier cannot strike back: it keeps running; a taunter in jetpack flight is let go until it lands
    let best = null, bestD = Infinity;
    const consider = (t, maxD) => {
      if (!t.alive || t.invulnerable) return;
      // Hot (every enemy, every retarget): an edge is at least |dx| - radius away for every unit and square
      // structure here, so a box test (1 px slack for rounding) skips the exact distance for anything too far.
      const lim = Math.min(maxD, bestD) + t.radius + 1, dx = t.x - this.x, dy = t.y - this.y;
      if (dx > lim || -dx > lim || dy > lim || -dy > lim) return;
      const dd = t.edgeDist(this.x, this.y);
      if (dd <= maxD && (dd < bestD || (dd === bestD && best && t._pi < best._pi))) { bestD = dd; best = t; }
    };
    const near = this.range + this.radius + 16;
    if (d.noAttack) {
      if (this.stuck) for (const b of sc.buildings) consider(b, 160);
      return best;
    }
    if (d.structureBreaker) {
      if (d.prefers) {   // Sappers: a Gold Mine in range before anything else
        for (const b of sc.buildings) if (b.type === d.prefers) consider(b, d.structureBreaker);
        if (best) return best;
      }
      for (const t of sc.towers) consider(t, d.structureBreaker);
      for (const b of sc.buildings) consider(b, d.structureBreaker);
    } else {
      Combat.eachPlayerUnitNear(this.x, this.y, d.aggro, (u) => consider(u, d.aggro));
      for (const t of sc.towers) consider(t, d.aggro);
      for (const b of sc.buildings) consider(b, near);
    }
    if (best) return best;
    const atKeep = sc.keep.alive && sc.keep.edgeDist(this.x, this.y) - this.radius <= this.range + 6;
    if (atKeep) {
      if (!sc.keep.invulnerable) return sc.keep;
      // Shielded Keep: once we are at its gate, march on the surviving lane towers regardless of distance; if none
      // stand, break the nearest player building. This only triggers at the Keep, so lane routing is untouched.
      for (const t of sc.towers) consider(t, Infinity);
      if (best) return best;
      for (const b of sc.buildings) consider(b, Infinity);
      if (best) return best;
    }
    // walled in: no flow progress lately → break the nearest building
    if (this.stuck) for (const b of sc.buildings) consider(b, 160);
    return best;
  }

  // Flow progress check: an enemy that made no progress toward the Keep for a while counts as stuck.
  trackProgress(dt) {
    if (this.holding) { this.stuck = false; return; }
    this.progT -= dt;
    if (this.progT > 0) return;
    this.progT = 1.5;
    if (this._lastViaOuter !== this.viaOuter) {
      this._lastViaOuter = this.viaOuter;
      this.lastFd = Infinity;
    }
    const p = this.scene.pathing;
    const fd = p.flowDistAt(this.x, this.y, this.viaOuter ? p.outerDist[this.lane] : p.dist);
    this.stuck = !this.target && fd >= this.lastFd - 0.5;
    this.lastFd = fd;
  }

  update(dt) {
    if (!this.alive) return;
    this.updateStatus(dt);
    if (!this.alive) return;
    if (this.healT > 0) this.healT -= dt;
    this.animate(dt);
    this.integrateKnock(dt);
    this.atkCd -= dt;

    if (this.stunned) { this.vx = 0; this.vy = 0; this.syncGfx(); return; }
    if (this.polymorphed) { this.followFlow(this.speed * this.speedMul, dt); this.syncGfx(); return; }
    this.updateSpecial(dt);
    this.trackProgress(dt);
    this.moveAndAttack(dt);
    this.syncGfx();
  }

  get chaseMul() { return 1; }   // × speed toward the current target (Boss)

  // Retarget, then chase / navigate / flow toward it and attack in range. Ranged enemies with `keepRange` back away
  // from units that get too close while still shooting.
  moveAndAttack(dt) {
    const d = this.def;
    this.retargetT -= dt;
    // a lost target re-picks at once; with none, wait for the timer (a target-less pick every tick dominated the sim)
    if (this.retargetT <= 0 || (this.target && !this.validTarget(this.target))) {
      this.retargetT = 0.25 + Math.random() * 0.1;
      const old = this.target, nt = this.pickTarget();
      if (old && nt && nt !== old) this.scene.events.emit('enemyRetarget', this, old, nt);   // SimRecorder counts these
      this.target = nt;
    }

    const t = this.target, sp = this.speed * this.speedMul * this.chaseMul;
    if (!t) { if (!this.holdBack(dt)) this.followFlow(sp, dt); return; }
    const dist = t.edgeDist(this.x, this.y) - this.radius;
    if (d.keepRange && !t.isStructure && dist < d.keepRange) {
      // kite: back off from the unit (probing angled fallbacks on walls), still firing when the cooldown is up
      const dx = this.x - t.x, dy = this.y - t.y, baseA = Math.atan2(dy, dx), ksp = sp * d.kiteMul;
      const dirs = [0, Math.PI / 4, -Math.PI / 4, Math.PI / 2, -Math.PI / 2];
      for (let i = 0; i < dirs.length; i++) {
        const a = baseA + dirs[i];
        if (!this.steer(Math.cos(a), Math.sin(a), ksp, dt, 1500)) break;
      }
      this.facing = Math.atan2(t.y - this.y, t.x - this.x);
      if (this.atkCd <= 0) this.attack(t);
    } else if (dist <= this.range) {
      this.vx = 0; this.vy = 0;
      this.facing = Math.atan2(t.y - this.y, t.x - this.x);
      if (this.atkCd <= 0) this.attack(t);
    } else if (t === this.scene.keep) {
      this.followFlow(sp, dt);
    } else if (t.isStructure) {
      this.navigateTo(t.x, t.y, sp, dt, 1500);
    } else {
      // chase a unit (navigateTo already checks LOS on its repath timer and follows straight line when clear)
      this.navigateTo(t.x, t.y, sp, dt, 1500);
    }
  }

  // Shamans (`holdBehind`): with nothing to shoot, wait while ahead of the nearest fighting enemy within holdBehind px
  // (closer to the Keep by flow distance), so they come in behind the front line. → true while holding.
  holdBack(dt) {
    const d = this.def;
    if (!d.holdBehind) return false;
    this.holdT -= dt;
    if (this.holdT <= 0) {
      this.holdT = d.holdCheck;
      const p = this.scene.pathing, field = this.viaOuter ? p.outerDist[this.lane] : p.dist;
      let pack = null, best = d.holdBehind;
      Combat.eachEnemyNear(this.x, this.y, d.holdBehind, (e) => {
        if (e === this || e.def.holdBehind || e.isBoss) return;
        const dd = Math.hypot(e.x - this.x, e.y - this.y);
        if (dd < best || (pack && dd === best && e._gi < pack._gi)) { best = dd; pack = e; }
      });
      this.holding = !!pack && p.flowDistAt(this.x, this.y, field) < p.flowDistAt(pack.x, pack.y, field) - 1;
    }
    if (!this.holding) return false;
    this.vx = 0; this.vy = 0;
    return true;
  }

  followFlow(sp, dt) {
    const p = this.scene.pathing;
    const next = this.lane != null ? p.laneNext(this, p.dist) : p.flowNext(this.x, this.y);
    if (!next) { this.vx = 0; this.vy = 0; return; }
    const T = CONFIG.TILE;
    const tx = next.tx * T + T / 2, ty = next.ty * T + T / 2;
    // aim at the next tile but keep some of our lateral offset so groups don't single-file
    const dx = tx - this.x, dy = ty - this.y;
    const d = Math.hypot(dx, dy) || 1;
    this.steer(dx / d, dy / d, sp, dt, 1500);
  }

  attack(t) {
    this.atkCd = 1 / this.rate;
    const d = this.def;
    const structMul = d.structureMul || 1;
    this.facing = Math.atan2(t.y - this.y, t.x - this.x);
    this.playAttack();
    if (d.ranged) {
      this.scene.spawnProjectile({
        x: this.x, y: this.y, target: t, speed: d.projSpeed,
        kind: d.projKind || (this.type === 'shaman' ? 'ball' : 'arrow'), radius: 4,
        onHit: (pr, tgt) => { if (tgt) this.strike(tgt, this.damage, { source: this, structureMul: structMul }); },
      });
    } else {
      this.strike(t, this.damage, { source: this, melee: true, structureMul: structMul });
      // lunge (shape bodies; a sprite body plays its attack)
      if (this.gfx && !this.body) {
        const ox = Math.cos(this.facing) * 5, oy = Math.sin(this.facing) * 5;
        this.gfx.x += ox; this.gfx.y += oy;
      }
      if (t.isHero) Sfx.play('hit');
    }
  }

  // What the body is doing (KaijuSprite), as in Boss.pose: 'strike' while a basic attack winds up, 'cast' while a heal does, else null.
  // The room sends some puppets' poses (NetPose).
  pose() {
    if (this.netPose !== undefined) return this.netPose;
    const V = CONFIG.view.kaijuSprite.common, d = this.def, t = this.target;
    if (d.healEvery && this.specialT < V.healLead && this.healsNext()) return ['cast', 1 - Math.max(0, this.specialT) / V.healLead];
    return d.noAttack ? null : this.strikePose(this.rate, () => this.validTarget(t) && t.edgeDist(this.x, this.y) - this.radius <= this.range);
  }

  // Someone in reach will be due a heal when this shaman's is ready.
  healsNext() {
    let any = false;
    const r = this.def.healRadius;
    Combat.eachEnemyNear(this.x, this.y, r, (e) => {   // candidates only: the same reach test as Combat.enemiesInRadius
      if (e !== this && e.healT <= this.specialT && Math.hypot(e.x - this.x, e.y - this.y) <= r + e.radius) any = true;
    });
    return any;
  }

  updateSpecial(dt) {
    const d = this.def;
    if (this.type === 'shaman') {
      this.specialT -= dt;
      if (this.specialT <= 0) {
        this.specialT = d.healEvery;
        let any = false;
        for (const e of Combat.enemiesInRadius(this.x, this.y, d.healRadius)) {
          if (e === this || e.healT > 0) continue;   // stacked shamans heal at one shaman's rate, not N×
          any = true;
          e.healT = d.healEvery;
          e.heal(this.maxHp * d.healPct);   // share of the shaman's own HP: not the target's, so bosses can't be kept immortal
          e.applyHaste(d.hasteMul, d.hasteTime);
        }
        if (any) Feel.ring(this.x, this.y, d.healRadius, Area.enemy, { duration: 450, width: 2 });
      }
    }
  }

  onDamaged(dmg, opts) {
    super.onDamaged(dmg, opts);
    if (opts.source && opts.source.isHero) Sfx.play('enemyHit');
  }

  die(killer) {
    if (!this.alive) return;
    this.alive = false;
    const sc = this.scene;
    sc.onEnemyKilled(this, killer);
    if (this.elite && this.elite.affixes.includes('explosive')) this.explode();
    Feel.burst(this.x, this.y, this.color, this.isBoss ? 40 : 10);
    if (this.isBoss) { Feel.shake(0.01, 300); Feel.hitstop(0.08); }
    Sfx.play('death');
    this.leaveCorpse();
    this.destroy();
  }

  // Explosive: a warning ring where it died, then damage to every player unit still inside (scene.timers, so pause
  // and hitstop hold it). Tagged as a telegraph for the sim's behaviour report.
  explode() {
    const A = CONFIG.elites.types.explosive, x = this.x, y = this.y, dmg = A.damage * this.dmgMul, sc = this.scene;
    const hz = { x, y, r: A.radius };
    if (sc.hazards) sc.hazards.push(hz);
    Feel.ring(x, y, A.radius, Area.enemy, { duration: A.delay * 1000, alpha: 0.9 });
    sc.timers.push({ t: A.delay, fn: () => {
      if (sc.hazards) { const idx = sc.hazards.indexOf(hz); if (idx >= 0) sc.hazards.splice(idx, 1); }
      Feel.blast(x, y, A.radius, Area.enemy, 300);
      Feel.shake(0.004, 150);
      Sfx.play('explode');
      for (const u of Combat.playerUnitsInRadius(x, y, A.radius)) Combat.dealDamage(u, dmg, { source: this, telegraph: true });
    } });
  }
}
