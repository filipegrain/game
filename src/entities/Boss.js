// Boss units: core lifecycle, weak points/armor, persistent terrain zones, shared casts, and telegraph rendering.
// Per-boss mechanic kits live in BossMechanics.js (attached to Boss.prototype and Boss.MECHANICS).
// Every cast and active beam/wave ticks in update(dt), so pause, hitstop and a stun freeze it cleanly;
// Polymorph clears active casts and interrupts channels.

// Directional ground arc wedge (used for rear weak-point zones and frontal armor indicators).
function drawArcWedge(g, x, y, a, arc, rIn, rOut, color, alpha) {
  const steps = 14, start = a - arc * 0.5, pts = [];
  for (let i = 0; i <= steps; i++) {
    const ang = start + (arc * i) / steps;
    pts.push({ x: x + Math.cos(ang) * rOut, y: y + Math.sin(ang) * rOut });
  }
  for (let i = steps; i >= 0; i--) {
    const ang = start + (arc * i) / steps;
    pts.push({ x: x + Math.cos(ang) * rIn, y: y + Math.sin(ang) * rIn });
  }
  g.fillStyle(color, alpha);
  g.fillPoints(pts, true);
  g.lineStyle(3, color, Math.min(1, alpha * 2.5));
  g.beginPath();
  g.arc(x, y, rOut, start, start + arc, false);
  g.strokePath();
}

class Boss extends Enemy {
  constructor(scene, type, x, y, mods) {
    const d = CONFIG.bosses[type], C = CONFIG.coop, i = scene.players.length - 1, worth = mods.bossWorth || 1, P = CONFIG.waves.bossPower[worth];
    // Boss HP scales flatter than regular enemy HP (CONFIG.waves.bossHpExp), so late waves stay killable.
    // N players: CONFIG.coop.bossHp / bossDmg, and the late-game HP ramp (mods.ramp) on HP.
    // A late boss stands for two or three (CONFIG.waves.bossPower).
    const bossMods = Object.assign({}, mods, {
      hp: Math.pow(mods.hp, CONFIG.waves.bossHpExp) * C.bossHp[i] * (mods.ramp || 1) * (CONFIG.waves.bossHpWaveMul[mods.wave] || 1) * P.hp,
      dmg: mods.dmg * C.bossDmg[i] * P.dmg,
      gold: mods.gold * worth,
    });
    super(scene, type, x, y, bossMods, d);

    this.casts = [];
    this.castG = null;
    this.stateG = null;
    this.charge = null;
    this.chargeChain = 0;
    this.tsunami = null;
    this.spin = null;
    this.siege = null;
    this.breath = null;
    this.enraged = false;

    // Weak point & armor feedback state
    this.exposedT = 0;
    this.exposedMul = 1;
    this.exposedDir = null;
    this.exposedArc = 0;
    this.armorFeedbackT = 0;
    this.weakFeedbackT = 0;
    this.vortexT = 0;
    this.channelingSummon = false;
    this.hadSummons = false;

    // Per-mechanic timers
    this.slamEvery = d.slamEvery || 0;
    this.slamT = d.slamEvery ? d.slamEvery * 0.65 : 0;
    this.tsunamiEvery = d.tsunamiEvery || 0;
    this.tsunamiT = d.tsunamiEvery ? d.tsunamiEvery * 0.45 : 0;
    this.summonT = d.summonFirst || 0;
    this.spinT = d.spinFirst || 0;
    this.stormT = d.stormFirst || 0;
    this.chargeT = d.chargeEvery ? d.chargeEvery * 0.55 : 0;
    this.siegeT = d.siegeEvery ? d.siegeEvery * 0.5 : 0;
    this.breathEvery = d.breathEvery || 0;
    this.breathT = d.breathEvery ? d.breathEvery * 0.4 : 0;
    this.riftEvery = d.riftEvery || 0;
    this.riftT = d.riftEvery ? d.riftEvery * 0.7 : 0;
    this.pulseT = d.pulseEvery ? d.pulseEvery * 0.35 : 0;

    if (!scene.headless) {
      this.label = scene.add.text(x, y, d.name, {
        fontFamily: 'Arial Black, Arial', fontSize: '12px', color: '#ffd0d0', stroke: '#000000', strokeThickness: 3,
      }).setOrigin(0.5, 1).setDepth(51);
      this.syncGfx();
    }
  }

  update(dt) {
    if (!this.alive) return;
    this.updateStatus(dt);
    if (!this.alive) return;
    if (this.healT > 0) this.healT -= dt;
    if (this.armorFeedbackT > 0) this.armorFeedbackT -= dt;
    if (this.weakFeedbackT > 0) this.weakFeedbackT -= dt;
    if (this.vortexT > 0) this.vortexT = Math.max(0, this.vortexT - dt);
    if (this.exposedT > 0) {
      this.exposedT -= dt;
      if (this.exposedT <= 0) { this.exposedT = 0; this.exposedMul = 1; this.exposedDir = null; this.exposedArc = 0; }
    }
    this.animate(dt);
    this.integrateKnock(dt);
    this.atkCd -= dt;

    // Already-launched wave keeps rolling even if the boss is stunned.
    if (this.tsunami) this.updateTsunami(dt);

    // Stun interrupts active channels, charges and beams (Siege pauses so rear weak point stays open).
    if (this.stunned) {
      if (this.charge) this.finishCharge(true);
      if (this.channelingSummon) {
        this.channelingSummon = false;
        this.clearCasts();
        this.triggerAbyssalBreak('RITUAL INTERROMPIDO!');
      }
      if (this.spin) { this.spin = null; }
      if (this.breath) { this.breath = null; }
      this.vx = 0; this.vy = 0;
      this.drawStateGfx();
      this.syncGfx();
      return;
    }

    if (this.polymorphed) {
      this.followFlow(this.speed * this.speedMul, dt);
      this.drawStateGfx();
      this.syncGfx();
      return;
    }

    // Active dynamic mechanics (update even while casts run)
    if (this.spin) this.updateSpin(dt);
    if (this.breath) this.updateBreath(dt);
    if (this.siege && this.siege.active) this.updateSiege(dt);

    // Check Sereia do Capiroto summon wipe break
    if (this.def.shellMinSummons && this.hadSummons && this.exposedT <= 0 && !this.channelingSummon) {
      if (this.livingSummons() === 0) {
        this.hadSummons = false;
        this.triggerAbyssalBreak('VÍNCULO QUEBRADO!');
      }
    }

    this.updateCasts(dt);
    if (!this.alive) return;

    if (this.charge) {
      this.updateCharge(dt);
      this.drawStateGfx();
      this.syncGfx();
      return;
    }

    const locked = this.casts.some(c => c.lock) || !!this.spin || !!this.breath || (this.siege && this.siege.active);
    if (locked) {
      this.vx = 0; this.vy = 0;
      this.drawCasts();
      this.drawStateGfx();
      this.syncGfx();
      return;
    }

    this.updateMechanics(dt);
    if (!this.alive) return;
    this.trackProgress(dt);
    this.moveAndAttack(dt);
    if (!this.alive) return;   // killed by thorns
    this.drawStateGfx();
    this.syncGfx();
  }

  // ---------------------------------------------------------------- weak points & defenses
  openWeakPoint(duration, mul, label, opts = {}) {
    this.exposedT = Math.max(this.exposedT, duration);
    this.exposedMul = Math.max(this.exposedMul, mul);
    this.exposedDir = opts.dir != null ? opts.dir : null;
    this.exposedArc = opts.arc || 0;
    if (opts.stun) this.status.stunT = Math.max(this.status.stunT, opts.stun);
    if (opts.slow) this.applySlow(opts.slow, duration);
    if (label) Feel.floatText(this.x, headY(this) - 24, label, '#ffe066', 14, 1100);
    Feel.ring(this.x, this.y, this.radius + 42, CONFIG.view.area.weak, { duration: 420 });
    Sfx.play('shield');
  }

  livingSummons() {
    let n = 0;
    for (const e of this.scene.enemies) if (e.alive && e.summoner === this) n++;
    return n;
  }

  hasBioArmor() {
    const d = this.def;
    return !!(d.shellMul && this.exposedT <= 0 && (this.vortexT > 0 || this.channelingSummon || this.livingSummons() >= d.shellMinSummons));
  }

  hasScales() {
    return !!(this.def.scalesMul && this.exposedT <= 0);
  }

  hasFrontArmor() {
    const d = this.def;
    if (this.siege && this.siege.active && d.siegeFrontMul) return { mul: d.siegeFrontMul, arc: d.siegeFrontArc };
    if (d.frontArmorMul && this.exposedT <= 0) return { mul: d.frontArmorMul, arc: d.frontArmorArc };
    return null;
  }

  // Side the bot should stand on to hit the weak point: { dir, arc } for an exposed weak arc, else behind the front
  // armor; null when the boss has neither (hit from any side).
  weakSide() {
    if (this.exposedDir != null) return { dir: this.exposedDir, arc: this.exposedArc || CONFIG.bossCommon.exposedArcFallback };
    const front = this.hasFrontArmor();
    if (front) return { dir: this.facing + Math.PI, arc: front.arc };
    return null;
  }

  modifyIncomingDamage(amount, opts) {
    const src = opts && opts.source;
    const srcAngle = src && src.x != null ? Math.atan2(src.y - this.y, src.x - this.x) : null;

    // 1) Weak point active
    if (this.exposedT > 0) {
      const hitWeak = this.exposedDir == null || (srcAngle != null && Math.abs(Combat.angleDiff(srcAngle, this.exposedDir)) <= this.exposedArc * 0.5);
      if (hitWeak) {
        const out = amount * this.exposedMul;
        let color = null;
        if (src && (src.isHero || opts.skill) && !opts.dot) {
          color = '#ffe066';
          if (this.weakFeedbackT <= 0) {
            this.weakFeedbackT = 1.1;
            Feel.floatText(this.x, headY(this) - 34, 'PONTO FRACO!', '#ffe066', 12, 650);
          }
        }
        if (this.siege && this.siege.active && this.exposedDir != null) {
          this.siege.rearDmg += out;
          if (this.siege.rearDmg >= this.maxHp * this.def.siegeBreakPct) this.breakSiege(src);
        }
        return color ? { amount: out, color } : out;
      }
    }

    // 2) Frontal armor
    const front = this.hasFrontArmor();
    if (front && srcAngle != null && Math.abs(Combat.angleDiff(srcAngle, this.facing)) <= front.arc * 0.5) {
      let color = null;
      if (src && src.isHero && !opts.dot) {
        color = '#94a3b8';
        if (this.armorFeedbackT <= 0) {
          this.armorFeedbackT = 1.0;
          Feel.floatText(this.x, headY(this) - 24, 'BLINDADO', '#cbd5e1', 11, 550);
          Sfx.play('click');
        }
      }
      const out = amount * front.mul;
      return color ? { amount: out, color } : out;
    }

    // 3) Bio-armor (Sereia do Capiroto) or Category V Scales (Agora F*deu)
    if (this.hasBioArmor()) {
      if (src && src.isHero && !opts.dot && this.armorFeedbackT <= 0) {
        this.armorFeedbackT = 1.2;
        Feel.floatText(this.x, headY(this) - 24, 'COURAÇA', '#c084fc', 11, 550);
      }
      return amount * this.def.shellMul;
    }
    if (this.hasScales()) {
      if (src && src.isHero && !opts.dot && this.armorFeedbackT <= 0) {
        this.armorFeedbackT = 1.3;
        Feel.floatText(this.x, headY(this) - 24, 'ESCAMAS', '#fca5a5', 11, 550);
      }
      return amount * this.def.scalesMul;
    }
    return amount;
  }

  // Active moving beams/waves shared by drawStateGfx, dangerAt and online room snapshots.
  activeBeams() {
    const out = [];
    if (this.tsunami) {
      const tw = this.tsunami;
      for (const seg of this.tsunamiSegments(tw)) {
        out.push({ x: seg.x1, y: seg.y1, a: seg.a, len: seg.len, w: tw.thick });
      }
    }
    if (this.spin) {
      const sp = this.spin;
      for (let i = 0; i < sp.count; i++) {
        const a = sp.angle + (Math.PI * 2 * i) / sp.count;
        out.push({ x: this.x, y: this.y, a, len: sp.len, w: sp.w });
      }
    }
    if (this.breath) {
      const br = this.breath;
      out.push({ x: this.x, y: this.y, a: br.angle, len: br.len, w: br.w });
    }
    if (this.siege && this.siege.active) {
      out.push({ x: this.x, y: this.y, a: this.siege.sweepAngle, len: this.def.sweepLen, w: this.def.sweepWidth });
    }
    return out;
  }

  drawStateGfx() {
    if (this.scene.headless) return;
    const front = this.hasFrontArmor();
    const bio = this.hasBioArmor();
    const scales = this.hasScales();
    const beams = this.activeBeams();
    const need = this.exposedT > 0 || front || bio || scales || beams.length > 0;
    if (!need) {
      if (this.stateG) { this.stateG.destroy(); this.stateG = null; }
      return;
    }
    if (!this.stateG) this.stateG = this.scene.add.graphics().setDepth(7);
    const g = this.stateG;
    g.clear();
    const pulse = 0.65 + 0.35 * Math.sin(this.scene.stats.time * 8);

    // Weak point highlight
    if (this.exposedT > 0) {
      if (this.exposedDir != null) {
        drawArcWedge(g, this.x, this.y, this.exposedDir, this.exposedArc, this.radius + 6, this.radius + 54, CONFIG.view.area.weak, 0.1 + 0.08 * pulse);
      } else {
        g.lineStyle(2.5, CONFIG.view.area.weak, 0.45 + 0.25 * pulse);
        g.strokeCircle(this.x, this.y, this.radius + 14 + 4 * pulse);
        g.fillStyle(CONFIG.view.area.weak, 0.06 * pulse);
        g.fillCircle(this.x, this.y, this.radius + 14);
      }
    }

    // Frontal armor arc
    if (front) {
      drawArcWedge(g, this.x, this.y, this.facing, front.arc, this.radius + 4, this.radius + 16, 0x94a3b8, 0.16);
    }
    // Bio-armor or Category V scales aura
    if (bio) {
      g.lineStyle(2, Area.enemy, 0.35);
      g.strokeCircle(this.x, this.y, this.radius + 10);
    } else if (scales) {
      g.lineStyle(2, Area.enemy, 0.2);
      g.strokeCircle(this.x, this.y, this.radius + 10);
    }

    // Active beams & waves
    for (const b of beams) Area.ray(g, true, b.x, b.y, b.a, b.len, b.w, this.scene.stats.time);
  }

  // ---------------------------------------------------------------- persistent terrain zones
  // cfg.look: how it is drawn (ZoneFx.looks).
  addZone(cfg) {
    const sc = this.scene, BC = CONFIG.bossCommon;
    if (!sc.zoneEffects) return null;
    const g = sc.headless ? null : sc.add.graphics();
    const dmgMul = this.dmgMul;
    const ze = {
      x: cfg.x, y: cfg.y, r: cfg.r, look: cfg.look, foe: true, bossHazard: true, owner: this,
      left: cfg.duration, maxLeft: cfg.duration, tickT: BC.zoneFirstTick, g,
      update: (dt) => {
        if (cfg.cancelOnBreak && (!this.alive || this.vortexT <= 0)) return false;
        ze.left -= dt;
        ze.tickT -= dt;

        // Continuous inward pull (Sereia do Capiroto Vortex)
        if (cfg.pull) {
          for (const u of Combat.playerUnitsInRadius(ze.x, ze.y, ze.r)) {
            const dx = ze.x - u.x, dy = ze.y - u.y, dist = Math.hypot(dx, dy);
            if (dist > BC.zonePullMinDist) sc.pathing.moveUnit(u, (dx / dist) * cfg.pull * dt, (dy / dist) * cfg.pull * dt, u.ghost);
          }
        }

        // Periodic damage / slow / enemy haste
        while (ze.tickT <= 0) {
          ze.tickT += BC.zoneTick;
          if (cfg.dps || cfg.slow) {
            for (const u of Combat.playerUnitsInRadius(ze.x, ze.y, ze.r)) {
              if (cfg.dps) Combat.dealDamage(u, cfg.dps * BC.zoneTick * dmgMul, { source: this, telegraph: true, dot: true, color: cfg.textColor || '#ff9a3c' });
              if (cfg.slow && u.alive) u.applySlow(cfg.slow, BC.zoneSlowTime);
            }
          }
          if (cfg.enemyHaste) {
            for (const e of Combat.enemiesInRadius(ze.x, ze.y, ze.r)) {
              if (e !== this && e.alive && e.applyHaste) e.applyHaste(cfg.enemyHaste, BC.zoneHasteTime);
            }
          }
        }

        ZoneFx.paint(ze, sc.stats.time);
        return ze.left > 0;
      },
    };
    sc.zoneEffects.push(ze);
    return ze;
  }

  // ---------------------------------------------------------------- the body's pose
  // What the body is doing, as [pose, progress 0..1], or null: 'strike' (a basic attack about to land), 'cast' or the name a cast gave
  // itself (winding up), 'channel' (beams, siege mode; the progress of the breath), 'charge'. KaijuSprite plays it; a room sends it to its players (netPose there).
  pose() {
    if (this.netPose !== undefined) return this.netPose;
    if (this.charge) return ['charge', 1];
    if (this.breath) return ['channel', 1 - Math.max(0, this.breath.t) / this.breath.dur];
    if (this.spin || (this.siege && this.siege.active)) return ['channel', 1];
    const c = this.casts.find(c => c.pose);
    if (c) return [c.pose, 1 - Math.max(0, c.t) / c.total];
    const t = this.target, lead = CONFIG.view.kaijuSprite.strikeLead;
    if (this.stunned || this.atkCd >= lead || !this.validTarget(t) || t.edgeDist(this.x, this.y) - this.radius > this.range) return null;
    return ['strike', 1 - Math.max(0, this.atkCd) / lead];
  }

  // Unlike other bodies it keeps moving through a stun (it staggers in its idle); only ice holds it still.
  animate(dt) { if (this.body && !this.status.frozen) this.body.update(dt); }

  // ---------------------------------------------------------------- shared casts
  // A cast that roots the boss (`lock`) poses its body; one that doesn't may set `pose` itself.
  addCast(total, draw, done, lock = false) {
    if (!this.castG && !this.scene.headless) this.castG = this.scene.add.graphics().setDepth(8);
    const c = { t: total, total, draw, done, lock, danger: null, pose: lock ? 'cast' : null };
    this.casts.push(c);
    return c;
  }

  updateCasts(dt) {
    if (!this.casts.length) return;
    for (const c of this.casts) c.t -= dt;
    const due = this.casts.filter(c => c.t <= 0);
    if (due.length) this.casts = this.casts.filter(c => c.t > 0);
    this.drawCasts();
    for (const c of due) c.done();
    if (!this.casts.length) this.clearCastGfx();
  }

  drawCasts() {
    if (!this.castG) return;
    const g = this.castG;
    g.clear();
    for (const c of this.casts) c.draw(g, 1 - Math.max(0, c.t) / c.total);
  }

  clearCastGfx() {
    if (this.castG) { this.castG.destroy(); this.castG = null; }
  }

  clearCasts() {
    this.casts = [];
    this.clearCastGfx();
  }

  // Does telegraph shape z cover the body disc at (x, y) padded by `pad`?
  static shapeHit(z, x, y, pad) {
    if (z.kind === 'circle') return Math.hypot(x - z.x, y - z.y) <= z.r + pad;
    if (z.kind === 'line') return segDist(x, y, z.x, z.y, z.x + Math.cos(z.a) * z.len, z.y + Math.sin(z.a) * z.len) <= z.w + pad;
    if (z.kind === 'wedge') {
      const dx = x - z.x, dy = y - z.y, dist = Math.hypot(dx, dy);
      if (dist > z.len + pad) return false;
      const ang = Math.atan2(dy, dx);
      return Math.abs(Combat.angleDiff(ang, z.a)) <= z.arc * 0.5 + Math.asin(Math.min(1, (z.w + pad) / Math.max(1, dist)));
    }
    if (z.kind === 'safeZone' && Math.hypot(x - z.x, y - z.y) <= z.r + pad) {
      return !z.safes.some(s => Math.hypot(x - s.x, y - s.y) <= Math.max(8, s.r - pad * 0.6));
    }
    return false;
  }

  // Pending telegraphs + active moving waves/beams under (x, y) for SimBot dodging.
  dangerAt(x, y, pad = 0) {
    for (const c of this.casts) {
      const shapes = c.botDanger || (c.danger ? [c.danger] : []);
      for (const z of shapes) if (Boss.shapeHit(z, x, y, pad)) return true;
    }
    return this.beamAt(x, y, pad);
  }

  // A blow the player should be warned of covers (x, y) (GameScene.threatened): the shapes as drawn, without the room bots
  // leave around them.
  threatAt(x, y, pad = 0) {
    return this.casts.some(c => (c.shown || (c.danger ? [c.danger] : [])).some(z => !z.safe && Boss.shapeHit(z, x, y, pad)))
      || this.beamAt(x, y, pad);
  }

  beamAt(x, y, pad) {
    return this.activeBeams().some(b => Boss.shapeHit({ kind: 'line', x: b.x, y: b.y, a: b.a, len: b.len, w: b.w * 0.5 }, x, y, pad));
  }

  // Shortest remaining time (s) among pending telegraphs (or 0 inside an active beam/wave) threatening (x, y); Infinity if none.
  dangerTimeAt(x, y, pad = 0) {
    if (this.beamAt(x, y, pad)) return 0;
    let best = Infinity;
    for (const c of this.casts) {
      const shapes = c.botDanger || (c.danger ? [c.danger] : []);
      for (const z of shapes) {
        if (Boss.shapeHit(z, x, y, pad) && c.t < best) { best = c.t; break; }
      }
    }
    return best;
  }

  // Warning discs for SimBot fallback retreat.
  dangerCentres() {
    const out = [];
    for (const c of this.casts) {
      const z = c.danger;
      if (!z) continue;
      if (z.kind === 'circle' || z.kind === 'safeZone') out.push({ x: z.x, y: z.y, r: z.r });
      else if (z.kind === 'line' || z.kind === 'wedge') out.push({ x: z.x + Math.cos(z.a) * z.len / 2, y: z.y + Math.sin(z.a) * z.len / 2, r: z.len / 2 });
    }
    if (this.tsunami) out.push({ x: this.tsunami.ox + Math.cos(this.tsunami.a) * this.tsunami.traveled, y: this.tsunami.oy + Math.sin(this.tsunami.a) * this.tsunami.traveled, r: this.def.tsunamiHalfWidth });
    if (this.spin) out.push({ x: this.x, y: this.y, r: this.spin.len });
    if (this.breath) out.push({ x: this.x, y: this.y, r: this.breath.len });
    if (this.siege && this.siege.active) out.push({ x: this.x, y: this.y, r: this.def.sweepLen });
    return out;
  }

  // Safe pockets from active safeZone telegraphs (helps SimBot run directly into shelter).
  safePockets() {
    const out = [];
    for (const c of this.casts) {
      if (c.danger && c.danger.kind === 'safeZone') out.push(...c.danger.safes);
    }
    return out;
  }

  // Pick 1 (solo) or 2 (co-op) walkable safe pockets inside a massive storm/pulse radius.
  pickSafePockets(r, safeR) {
    const sc = this.scene, BC = CONFIG.bossCommon, count = sc.players.length > 1 ? 2 : 1, out = [];
    const ref = this.nearestHero(r, h => h.alive) || this;   // a mech in jetpack flight needs the shelter when it lands
    const baseA = Math.atan2(ref.y - this.y, ref.x - this.x);
    for (let i = 0; i < count; i++) {
      const a = baseA + (i === 0 ? 0.55 : -0.85) + (Math.random() - 0.5) * 0.4;
      const dist = Math.min(r * BC.safePocketMaxFrac, BC.safePocketBaseDist + i * BC.safePocketStepDist);
      const p = sc.pathing.nearestWalkable(this.x + Math.cos(a) * dist, this.y + Math.sin(a) * dist, 18, true);
      out.push({ x: p.x, y: p.y, r: safeR });
    }
    return out;
  }

  // The nearest mech it can hit (`ok`: another test), so never one in jetpack flight.
  nearestHero(maxRange = Infinity, ok = h => this.validTarget(h)) {
    let best = null, bestD = maxRange;
    for (const h of this.scene.heroes) {
      if (!ok(h)) continue;
      const d = Math.hypot(h.x - this.x, h.y - this.y);
      if (d <= bestD) { bestD = d; best = h; }
    }
    return best;
  }

  // ---------------------------------------------------------------- hunting (CONFIG.bossCommon)
  // The nearest mech within huntRange comes before anything else; a taunt still overrides.
  pickTarget() {
    return this.taunter() || this.nearestHero(CONFIG.bossCommon.huntRange) || super.pickTarget();
  }

  get chaseMul() { return this.target && this.target.isHero ? CONFIG.bossCommon.huntSpeed : 1; }

  // Whom a skill is started at: the nearest mech within engageRange, else the target if it is that close; null → keep closing in.
  engaged() {
    const r = this.radius + CONFIG.bossCommon.engageRange, t = this.target;
    return this.nearestHero(r) || (this.validTarget(t) && t.edgeDist(this.x, this.y) <= r ? t : null);
  }

  // Runs down a skill's timer (`<skill>T`) → the foe to start it at once it is due, else null (with nobody near, it asks
  // again after the def's `<skill>Retry` s, or bossCommon.engageRetry). The skill then sets its timer to its own cooldown.
  skillFoe(skill, dt) {
    const key = skill + 'T';
    this[key] -= dt;
    if (this[key] > 0) return null;
    const foe = this.engaged();
    if (!foe) this[key] = this.def[skill + 'Retry'] || CONFIG.bossCommon.engageRetry;
    return foe;
  }

  // ---------------------------------------------------------------- mechanics dispatcher
  updateMechanics(dt) {
    for (const m of this.def.mechanics) this[Boss.MECHANICS[m]](dt);
  }

  // ---------------------------------------------------------------- teardown
  onPoly() { this.clearState(); }

  clearState() {
    this.clearCasts();
    if (this.stateG) { this.stateG.destroy(); this.stateG = null; }
    this.charge = null; this.tsunami = null; this.spin = null; this.siege = null; this.breath = null; this.vortexT = 0;
  }

  die(killer) {
    if (!this.alive) return;
    this.clearState();
    const summons = this.scene.enemies.filter(e => e.alive && e.summoner === this);
    super.die(killer);
    for (const s of summons) if (s.alive) s.die(this);
  }

  destroy() {
    this.clearState();
    super.destroy();
  }
}
