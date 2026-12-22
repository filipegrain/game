// Per-boss mechanic kits attached to Boss.prototype (loaded right after Boss.js).
// Each def in CONFIG.bosses lists its `mechanics`, dispatched via Boss.MECHANICS.

Object.assign(Boss.prototype, {
  // ================================================================ 1. ENCHENTE (Warlord)
  tickEnrage() {
    if (!this.enraged && this.hp <= this.maxHp * this.def.enrageAt) this.enrage();
  },

  enrage() {
    const d = this.def;
    this.enraged = true;
    this.speed *= d.enrageSpeed;
    this.damage *= d.enrageDamage;
    if (d.enrageSlamEvery) { this.slamEvery = d.enrageSlamEvery; this.slamT = Math.min(this.slamT, d.enrageSlamEvery); }
    if (d.enrageTsunamiEvery) { this.tsunamiEvery = d.enrageTsunamiEvery; this.tsunamiT = Math.min(this.tsunamiT, d.enrageTsunamiEvery); }
    if (d.enrageBreathEvery) { this.breathEvery = d.enrageBreathEvery; this.breathT = Math.min(this.breathT, d.enrageBreathEvery); }
    if (d.enrageRiftEvery) { this.riftEvery = d.enrageRiftEvery; this.riftT = Math.min(this.riftT, d.enrageRiftEvery); }
    if (this.label) this.label.setColor('#ff8a5c');
    Feel.ring(this.x, this.y, (d.slamRadius || 180), 0xff2020, { duration: 500, width: 6, fill: true });
    Feel.floatText(this.x, headY(this) - 26, 'FÚRIA!', '#ff5c5c', 15, 1100);
    Feel.shake(0.009, 320);
    Sfx.play('boss');
  },

  tickSlam(dt) {
    const d = this.def;
    this.slamT -= dt;
    if (this.slamT > 0) return;
    const targets = Combat.playerUnitsInRadius(this.x, this.y, d.slamRadius * 0.9);
    const structNear = Combat.structuresInRadius(this.x, this.y, d.slamRadius * 0.6).length > 0;
    if (!targets.length && !structNear) { this.slamT = 0.5; return; }
    this.slamT = this.slamEvery;
    this.castSlam();
  },

  castSlam() {
    const d = this.def, cx = this.x, cy = this.y;
    Sfx.play('boss');
    const c = this.addCast(d.slamWindup, (g, prog) => {
      drawCircleTelegraph(g, cx, cy, d.slamRadius, prog, 0xff3030);
    }, () => {
      for (const u of Combat.playerUnitsInRadius(cx, cy, d.slamRadius)) {
        Combat.dealDamage(u, d.slamDamage * this.dmgMul, { source: this, telegraph: true, knock: { x: u.x - cx, y: u.y - cy, force: d.slamKnock } });
        if (u.alive) u.applyStun(d.slamStun);
      }
      for (const s of Combat.structuresInRadius(cx, cy, d.slamRadius)) {
        Combat.dealDamage(s, d.slamDamage * this.dmgMul, { source: this, structureMul: d.structureMul });
      }
      Feel.ring(cx, cy, d.slamRadius, 0xff5030, { duration: 400, width: 6, fill: true });
      Feel.burst(cx, cy, this.color, 24);
      Feel.shake(0.012, 260);
      Feel.hitstop(CONFIG.feel.hitstop.boss);
      Sfx.play('thump');
    }, true);
    c.danger = { kind: 'circle', x: cx, y: cy, r: d.slamRadius, color: 0xff3030 };
  },

  // Tsunami: wide sweeping lane wave with 1 clear safe gap; enraged fires 2 alternating waves; opens NÚCLEO ABERTO after.
  tickTsunami(dt) {
    if (this.tsunami || this.casts.some(c => c.tsunami)) return;
    this.tsunamiT -= dt;
    if (this.tsunamiT > 0) return;
    const aim = this.nearestHero(this.def.tsunamiAcquireRange) || (this.validTarget(this.target) ? this.target : null);
    if (!aim) { this.tsunamiT = 0.6; return; }
    this.tsunamiT = this.tsunamiEvery;
    const a = Math.atan2(aim.y - this.y, aim.x - this.x);
    const gapSide = Math.random() < 0.5 ? -1 : 1;
    this.startTsunami(a, gapSide, this.enraged ? 1 : 0);
  },

  startTsunami(a, gapSide, wavesLeft) {
    const d = this.def, ox = this.x, oy = this.y;
    const perpX = -Math.sin(a), perpY = Math.cos(a);
    const halfW = d.tsunamiHalfWidth, gapW = d.tsunamiGap;
    const gapCenter = gapSide * (halfW * 0.42);
    const leftStart = -halfW, leftEnd = gapCenter - gapW * 0.5;
    const rightStart = gapCenter + gapW * 0.5, rightEnd = halfW;
    this.facing = a;
    Sfx.play('boss');

    const c = this.addCast(d.tsunamiWindup, (g, prog) => {
      // Draw the two water-wall corridors and highlight the safe gap in green
      const drawLane = (s0, s1) => {
        if (s1 - s0 < 12) return;
        const mid = (s0 + s1) * 0.5, w = s1 - s0;
        drawBeam(g, ox + perpX * mid, oy + perpY * mid, a, d.tsunamiRange, w, 0x38bdf8, 0.12 + 0.18 * prog);
      };
      drawLane(leftStart, leftEnd);
      drawLane(rightStart, rightEnd);
      drawBeam(g, ox + perpX * gapCenter, oy + perpY * gapCenter, a, d.tsunamiRange, gapW * 0.85, 0x22c55e, 0.14 + 0.1 * prog);
    }, () => {
      this.tsunami = {
        ox, oy, a, perpX, perpY, traveled: 0, range: d.tsunamiRange, speed: d.tsunamiSpeed,
        thick: d.tsunamiThick, leftStart, leftEnd, rightStart, rightEnd, hit: new Set(),
        fissureNext: d.fissureFirst, gapSide, wavesLeft,
      };
      Feel.shake(0.01, 240);
      Sfx.play('wave');
    }, true);
    c.tsunami = true;
    // Wire protocol keeps one line; botDanger covers BOTH water walls so bots dodge into the green safe gap.
    const bigMid = gapSide > 0 ? (leftStart + leftEnd) * 0.5 : (rightStart + rightEnd) * 0.5;
    const bigW = gapSide > 0 ? (leftEnd - leftStart) * 0.5 : (rightEnd - rightStart) * 0.5;
    c.danger = { kind: 'line', x: ox + perpX * bigMid, y: oy + perpY * bigMid, a, len: d.tsunamiRange, w: bigW, color: 0x38bdf8 };
    c.botDanger = [];
    if (leftEnd - leftStart >= 12) {
      const mid = (leftStart + leftEnd) * 0.5;
      c.botDanger.push({ kind: 'line', x: ox + perpX * mid, y: oy + perpY * mid, a, len: d.tsunamiRange, w: (leftEnd - leftStart) * 0.5 });
    }
    if (rightEnd - rightStart >= 12) {
      const mid = (rightStart + rightEnd) * 0.5;
      c.botDanger.push({ kind: 'line', x: ox + perpX * mid, y: oy + perpY * mid, a, len: d.tsunamiRange, w: (rightEnd - rightStart) * 0.5 });
    }
  },

  tsunamiSegments(tw) {
    const cx = tw.ox + Math.cos(tw.a) * tw.traveled, cy = tw.oy + Math.sin(tw.a) * tw.traveled;
    const segs = [], perpA = tw.a + Math.PI * 0.5;
    const push = (s0, s1) => {
      if (s1 - s0 < 12) return;
      segs.push({
        x1: cx + tw.perpX * s0, y1: cy + tw.perpY * s0,
        x2: cx + tw.perpX * s1, y2: cy + tw.perpY * s1,
        a: perpA, len: s1 - s0,
      });
    };
    push(tw.leftStart, tw.leftEnd);
    push(tw.rightStart, tw.rightEnd);
    return segs;
  },

  updateTsunami(dt) {
    const d = this.def, tw = this.tsunami;
    tw.traveled += tw.speed * dt;
    const segs = this.tsunamiSegments(tw);
    const pad = tw.thick * 0.5;
    for (const u of Combat.playerUnitsInRadius(tw.ox + Math.cos(tw.a) * tw.traveled, tw.oy + Math.sin(tw.a) * tw.traveled, d.tsunamiHalfWidth + 60)) {
      if (tw.hit.has(u)) continue;
      if (segs.some(s => segDist(u.x, u.y, s.x1, s.y1, s.x2, s.y2) <= pad + u.radius)) {
        tw.hit.add(u);
        Combat.dealDamage(u, d.tsunamiDamage * this.dmgMul, {
          source: this, telegraph: true, color: '#38bdf8',
          knock: { x: Math.cos(tw.a), y: Math.sin(tw.a), force: d.tsunamiKnock },
        });
        if (u.alive) u.applyStun(d.tsunamiStun);
      }
    }
    if (tw.traveled >= tw.fissureNext) {
      tw.fissureNext += d.fissureStep;
      const seg = segs[Math.floor(Math.random() * segs.length)];
      if (seg) {
        const mx = (seg.x1 + seg.x2) * 0.5, my = (seg.y1 + seg.y2) * 0.5;
        this.addZone({ x: mx, y: my, r: d.fissureRadius, color: 0x0ea5e9, textColor: '#7ee8ff', duration: d.fissureTime, dps: d.fissureDps, slow: d.fissureSlow });
      }
    }
    if (tw.traveled >= tw.range) {
      this.tsunami = null;
      if (tw.wavesLeft > 0 && this.alive) {
        this.startTsunami(tw.a, -tw.gapSide, tw.wavesLeft - 1);
      } else if (this.alive) {
        this.openWeakPoint(d.tsunamiExpose, d.tsunamiExposeMul, 'NÚCLEO ABERTO!');
      }
    }
  },

  // ================================================================ 2. SEREIA DO CAPIROTO (Necromancer)
  tickVortexSummon(dt) {
    if (this.channelingSummon) return;
    this.summonT -= dt;
    if (this.summonT > 0) return;
    this.summonT = this.def.summonEvery;
    const d = this.def, cx = this.x, cy = this.y;
    this.channelingSummon = true;
    Sfx.play('cry');
    const c = this.addCast(d.summonWindup, (g, prog) => {
      drawCircleTelegraph(g, cx, cy, d.summonRadius, prog, 0xa855f7);
    }, () => {
      this.channelingSummon = false;
      this.spawnAbyssalWave();
    }, true);
    c.danger = { kind: 'circle', x: cx, y: cy, r: d.summonRadius, color: 0xa855f7 };
  },

  spawnAbyssalWave() {
    const d = this.def, sc = this.scene;
    const alive = this.livingSummons();
    const n = Math.min(d.summonCount, Math.max(0, d.summonCap - alive));
    for (let i = 0; i < n; i++) {
      const kind = i % 2 ? 'runner' : 'grunt';
      const a = Math.random() * Math.PI * 2, dist = 42 + Math.random() * 28;
      const p = sc.pathing.nearestWalkable(this.x + Math.cos(a) * dist, this.y + Math.sin(a) * dist, 12);
      const mods = Object.assign({}, sc.waves.regMods, { hp: sc.waves.regMods.hp * d.summonHpMul, gold: 0 });
      const s = sc.spawnEnemy(kind, p.x, p.y, mods);
      s.color = d.summonColor; s.redraw();
      s.isSummon = true; s.summoner = this;
      s.lane = this.lane; s.viaBridge = this.viaBridge;
    }
    if (n > 0 || alive > 0) this.hadSummons = true;

    // Pulling Abyssal Vortex centered near nearest hero (or boss)
    const ref = this.nearestHero(d.vortexAcquireRange) || this;
    this.vortexT = d.vortexTime;
    this.addZone({
      x: ref.x, y: ref.y, r: d.vortexRadius, color: 0x7c3aed, textColor: '#c084fc', alpha: 0.16,
      duration: d.vortexTime, pull: d.vortexPull, dps: d.vortexDps, cancelOnBreak: true,
    });

    // Corrosive puddles that slow/damage players and haste abyssal minions
    for (let i = 0; i < d.puddleCount; i++) {
      const a = (Math.PI * 2 * i) / d.puddleCount + Math.random() * 0.7;
      const dist = 80 + Math.random() * 90;
      const p = sc.pathing.nearestWalkable(ref.x + Math.cos(a) * dist, ref.y + Math.sin(a) * dist, 14, true);
      this.addZone({
        x: p.x, y: p.y, r: d.puddleRadius, color: 0x9333ea, textColor: '#d8b4fe',
        duration: d.puddleTime, dps: d.puddleDps, slow: d.puddleSlow, enemyHaste: d.puddleEnemyHaste,
      });
    }
    Feel.ring(this.x, this.y, 90, 0xb18cff, { duration: 400, width: 4 });
    Sfx.play('boss');
  },

  triggerAbyssalBreak(label) {
    const d = this.def;
    this.vortexT = 0;
    this.openWeakPoint(d.breakExpose, d.breakExposeMul, label, { slow: d.breakSlow });
  },

  // ================================================================ 3. POMBO RAIO (Stormcaller)
  tickSpinBeams(dt) {
    if (this.spin || this.casts.some(c => c.storm || c.spin)) return;
    this.spinT -= dt;
    if (this.spinT > 0) return;
    if (!Combat.playerUnitsInRadius(this.x, this.y, this.def.spinLen + 120).length) { this.spinT = 0.8; return; }
    this.spinT = this.def.spinEvery;
    const d = this.def, baseA = Math.random() * Math.PI * 2, dir = Math.random() < 0.5 ? 1 : -1;
    Sfx.play('lightning');
    const c = this.addCast(d.spinWindup, (g, prog) => {
      for (let i = 0; i < d.spinCount; i++) {
        const a = baseA + (Math.PI * 2 * i) / d.spinCount;
        drawBeam(g, this.x, this.y, a, d.spinLen, d.spinWidth, 0x7ee8ff, 0.14 + 0.22 * prog);
      }
    }, () => {
      this.spin = {
        t: d.spinDuration, angle: baseA, dir, count: d.spinCount, len: d.spinLen, w: d.spinWidth,
        speed: d.spinSpeed, tickT: 0.1, zoneT: d.spinZoneFirst,
      };
      Sfx.play('boss');
    }, true);
    c.spin = true;
    c.danger = { kind: 'line', x: this.x, y: this.y, a: baseA, len: d.spinLen, w: d.spinWidth * 0.5, color: 0x7ee8ff };
    c.botDanger = [];
    for (let i = 0; i < d.spinCount; i++) {
      c.botDanger.push({ kind: 'line', x: this.x, y: this.y, a: baseA + (Math.PI * 2 * i) / d.spinCount, len: d.spinLen, w: d.spinWidth * 0.5 + 12 });
    }
  },

  updateSpin(dt) {
    const d = this.def, sp = this.spin;
    sp.t -= dt;
    sp.angle += sp.speed * sp.dir * dt;
    sp.tickT -= dt;
    sp.zoneT -= dt;
    if (sp.tickT <= 0) {
      sp.tickT += d.spinTick;
      for (const u of Combat.playerUnitsInRadius(this.x, this.y, sp.len + 24)) {
        for (let i = 0; i < sp.count; i++) {
          const a = sp.angle + (Math.PI * 2 * i) / sp.count;
          if (segDist(u.x, u.y, this.x, this.y, this.x + Math.cos(a) * sp.len, this.y + Math.sin(a) * sp.len) <= sp.w * 0.5 + u.radius) {
            Combat.dealDamage(u, d.spinDps * d.spinTick * this.dmgMul, { source: this, telegraph: true, dot: true, color: '#7ee8ff' });
            if (u.alive) u.applySlow(d.spinSlow, d.spinSlowTime);
            break;
          }
        }
      }
    }
    if (sp.zoneT <= 0) {
      sp.zoneT += d.spinZoneEvery;
      const a = sp.angle, dist = sp.len * (0.45 + Math.random() * 0.45);
      this.addZone({
        x: this.x + Math.cos(a) * dist, y: this.y + Math.sin(a) * dist,
        r: d.spinZoneRadius, color: 0x38bdf8, textColor: '#7ee8ff', duration: d.spinZoneTime, dps: d.spinZoneDps, slow: d.spinSlow,
      });
    }
    if (sp.t <= 0) {
      this.spin = null;
      this.openWeakPoint(d.overloadTime, d.overloadMul, 'SOBRECARREGADA!', { slow: d.overloadSlow });
    }
  },

  tickSafeStorm(dt) {
    if (this.spin || this.casts.some(c => c.storm || c.spin)) return;
    this.stormT -= dt;
    if (this.stormT > 0) return;
    if (!Combat.playerUnitsInRadius(this.x, this.y, this.def.stormRadius + 80).length) { this.stormT = 1.0; return; }
    this.stormT = this.def.stormEvery;
    const d = this.def, cx = this.x, cy = this.y;
    const safes = this.pickSafePockets(d.stormRadius, d.stormSafeRadius);
    Sfx.play('boss');
    const c = this.addCast(d.stormWindup, (g, prog) => {
      drawSafeZoneTelegraph(g, cx, cy, d.stormRadius, prog, 0x38bdf8, safes);
    }, () => {
      for (const u of Combat.playerUnitsInRadius(cx, cy, d.stormRadius)) {
        if (safes.some(s => Math.hypot(u.x - s.x, u.y - s.y) <= s.r)) continue;
        Combat.dealDamage(u, d.stormDamage * this.dmgMul, { source: this, telegraph: true, color: '#7ee8ff' });
        if (u.alive) u.applySlow(d.stormSlow, d.stormSlowTime);
      }
      Feel.ring(cx, cy, d.stormRadius, 0x7ee8ff, { duration: 420, width: 6, fill: true });
      Feel.shake(0.011, 260);
      Sfx.play('lightning');
      this.openWeakPoint(d.overloadTime, d.overloadMul, 'SOBRECARREGADA!', { slow: d.overloadSlow });
    }, true);
    c.storm = true;
    c.danger = { kind: 'safeZone', x: cx, y: cy, r: d.stormRadius, safes, color: 0x38bdf8 };
  },

  // Chain bolt basic attack (Pombo Raio)
  attack(t) {
    const d = this.def;
    if (!d.chainCount) return Enemy.prototype.attack.call(this, t);
    this.playAttack();
    const structMul = d.structureMul || 1;
    this.atkCd = 1 / this.rate;
    this.facing = Math.atan2(t.y - this.y, t.x - this.x);
    this.scene.spawnProjectile({
      x: this.x, y: this.y, target: t, speed: d.projSpeed, color: d.projColor, kind: d.projKind || 'bolt', radius: 5,
      onHit: (pr, tgt) => {
        if (!tgt) return;
        Combat.dealDamage(tgt, this.damage, { source: this, structureMul: structMul });
        let from = tgt;
        const hit = new Set([tgt]);
        for (let i = 0; i < d.chainCount; i++) {
          const next = Combat.playerUnitsInRadius(from.x, from.y, d.chainRange)
            .filter(u => !hit.has(u))
            .sort((a, b) => Math.hypot(a.x - from.x, a.y - from.y) - Math.hypot(b.x - from.x, b.y - from.y))[0];
          if (!next) break;
          hit.add(next);
          Combat.dealDamage(next, this.damage * d.chainMul, { source: this });
          Feel.bolt(from, next, d.projColor);
          from = next;
        }
      },
    });
  },

  // ================================================================ 4. TUBATOURO (Ravager)
  tickChainCharge(dt) {
    const d = this.def;
    if (this.charge || this.casts.some(c => c.charge)) return;
    this.chargeT -= dt;
    if (this.chargeT > 0) return;
    const aim = this.nearestHero(d.chargeHeroRange) || (this.validTarget(this.target) ? this.target : null);
    if (!aim) { this.chargeT = 0.5; return; }
    this.chargeT = d.chargeEvery;
    this.chargeChain = (d.chargeCount || 2) - 1;
    this.startCharge(aim, d.chargeWindup);
  },

  startCharge(aim, windup) {
    const d = this.def;
    const a = Math.atan2(aim.y - this.y, aim.x - this.x);
    const ox = this.x, oy = this.y;
    this.facing = a;
    const c = this.addCast(windup, (g, prog) => {
      drawBeam(g, ox, oy, a, d.chargeRange, d.chargeWidth, 0xff5030, 0.14 + 0.22 * prog);
    }, () => {
      this.charge = { dx: Math.cos(a), dy: Math.sin(a), traveled: 0, trailNext: d.trailStep, hit: new Set(), hitAny: false };
      Sfx.play('dash');
    }, true);
    c.charge = true;
    c.pose = 'ready';
    // Match actual charge collision radius (this.radius + d.chargeHitPad) so bots clear the real hitbox.
    c.danger = { kind: 'line', x: ox, y: oy, a, len: d.chargeRange, w: this.radius + d.chargeHitPad, color: 0xff5030 };
  },

  updateCharge(dt) {
    const d = this.def, c = this.charge;
    if (!c) return;
    this.facing = Math.atan2(c.dy, c.dx);
    const step = d.chargeSpeed * dt, sub = Math.max(1, Math.ceil(step / d.chargeSubstep));
    for (let i = 0; i < sub && this.charge; i++) {
      const px = this.x, py = this.y;
      const bumped = this.scene.pathing.moveUnit(this, c.dx * step / sub, c.dy * step / sub, true);
      c.traveled += Math.hypot(this.x - px, this.y - py);
      if (d.trailStep && c.traveled >= c.trailNext) {
        c.trailNext += d.trailStep;
        this.addZone({
          x: this.x, y: this.y, r: d.trailRadius, color: 0xea580c, textColor: '#fb923c',
          duration: d.trailTime, dps: d.trailDps, slow: d.trailSlow,
        });
      }
      for (const u of Combat.playerUnitsInRadius(this.x, this.y, this.radius + d.chargeHitPad)) {
        if (c.hit.has(u)) continue;
        c.hit.add(u); c.hitAny = true;
        Combat.dealDamage(u, d.chargeDamage * this.dmgMul, {
          source: this, telegraph: true, knock: { x: u.x - this.x, y: u.y - this.y, force: d.chargeKnock },
        });
        Sfx.play('hit');
      }
      const s = this.structureAt(c.hit);
      if (s) {
        c.hit.add(s); c.hitAny = true;
        Combat.dealDamage(s, d.chargeDamage * this.dmgMul, { source: this, structureMul: d.structureMul });
        Feel.burst(this.x, this.y, 0xffa060, 14);
        if (!s.isBuilding) { this.finishCharge(false); return; }
      }
      if (bumped || c.traveled >= d.chargeRange) { this.finishCharge(false); return; }
    }
    Feel.burst(this.x, this.y, this.color, 1);
  },

  structureAt(skip) {
    const sc = this.scene, r = this.radius + 6;
    const near = s => s.alive && !skip.has(s) && s.edgeDist(this.x, this.y) <= r;
    return sc.towers.find(near) || sc.buildings.find(near) || (near(sc.keep) ? sc.keep : null);
  },

  finishCharge(fromStun = false) {
    const c = this.charge, d = this.def;
    this.charge = null;
    this.vx = 0; this.vy = 0;
    const s = this.scene.pathing.nearestWalkable(this.x, this.y, CONFIG.TILE / 2 - 2, this.ghost);
    this.x = s.x; this.y = s.y;
    if (fromStun) { this.chargeChain = 0; return; }

    if (c && !c.hitAny) {
      this.chargeChain = 0;
      this.openWeakPoint(d.chargeExposed, d.chargeExposeMul, 'EXPOSTO!', { stun: d.chargeExposed });
      Feel.shake(0.01, 220);
      Sfx.play('thump');
      return;
    }
    // Hit something: follow up with a zig-zag second charge!
    if (this.chargeChain > 0 && this.alive) {
      this.chargeChain--;
      const aim = this.nearestHero(d.chargeHeroRange + 120) || (this.validTarget(this.target) ? this.target : null);
      if (aim) this.startCharge(aim, d.chargeReaimWindup);
    }
  },

  // ================================================================ 5. SINISTRO (Siegebreaker)
  tickSiegeMode(dt) {
    if (this.siege && this.siege.active) return;
    this.siegeT -= dt;
    if (this.siegeT > 0) return;
    const target = this.siegeTarget();
    if (!target) { this.siegeT = 0.6; return; }
    this.siegeT = this.def.siegeEvery;
    const d = this.def;
    this.facing = Math.atan2(target.y - this.y, target.x - this.x);
    this.siege = {
      active: true, t: d.siegeDuration, mortarT: 0.25, mortarsLeft: d.mortarCount,
      rearDmg: 0, sweepPhase: 0, sweepAngle: this.facing, sweepTick: d.sweepTick,
    };
    // Open directional rear weak point during Siege Mode
    this.exposedT = d.siegeDuration;
    this.exposedMul = d.siegeRearMul;
    this.exposedDir = this.facing + Math.PI;
    this.exposedArc = d.siegeRearArc;
    Feel.ring(this.x, this.y, this.radius + 36, 0xffa64d, { duration: 350, width: 4 });
    Feel.floatText(this.x, headY(this) - 24, 'MODO CERCO', '#ffb347', 13, 900);
    Sfx.play('boss');
  },

  siegeTarget() {
    const sc = this.scene, range = this.def.siegeRange;
    let best = null, bestD = Infinity;
    const consider = (s) => {
      if (!s.alive || s.invulnerable) return;
      const dist = s.edgeDist ? s.edgeDist(this.x, this.y) : Math.hypot(s.x - this.x, s.y - this.y);
      if (dist <= range && dist < bestD) { bestD = dist; best = s; }
    };
    for (const s of sc.towers) consider(s);
    for (const s of sc.buildings) consider(s);
    consider(sc.keep);
    if (!best) best = this.nearestHero(range);
    return best;
  },

  updateSiege(dt) {
    const d = this.def, sg = this.siege;
    sg.t -= dt;
    sg.mortarT -= dt;
    sg.sweepPhase += dt * d.sweepSpeed;
    sg.sweepAngle = this.facing + Math.sin(sg.sweepPhase) * (d.sweepArc * 0.5);
    sg.sweepTick -= dt;

    // Frontal sweeping plasma beam pushes back frontal attackers
    if (sg.sweepTick <= 0) {
      sg.sweepTick += d.sweepTick;
      for (const u of Combat.playerUnitsInRadius(this.x, this.y, d.sweepLen + 20)) {
        if (segDist(u.x, u.y, this.x, this.y, this.x + Math.cos(sg.sweepAngle) * d.sweepLen, this.y + Math.sin(sg.sweepAngle) * d.sweepLen) <= d.sweepWidth * 0.5 + u.radius) {
          Combat.dealDamage(u, d.sweepDps * d.sweepTick * this.dmgMul, {
            source: this, telegraph: true, dot: true, color: '#7ee8ff',
            knock: { x: Math.cos(sg.sweepAngle), y: Math.sin(sg.sweepAngle), force: d.sweepKnock },
          });
        }
      }
    }

    // Sequential mortar carpet creating burning craters
    if (sg.mortarT <= 0 && sg.mortarsLeft > 0) {
      sg.mortarT = d.mortarInterval;
      sg.mortarsLeft--;
      const target = this.siegeTarget() || this.nearestHero(d.siegeRange + 150);
      if (target) {
        const spread = (d.mortarCount - 1 - sg.mortarsLeft) * d.mortarSpread;
        const tx = target.x + (Math.random() - 0.5) * spread;
        const ty = target.y + (Math.random() - 0.5) * spread;
        this.castCraterMortar(tx, ty);
      }
    }

    if (sg.t <= 0) this.endSiege(false);
  },

  castCraterMortar(tx, ty) {
    const d = this.def;
    Sfx.play('cannon');
    const c = this.addCast(d.mortarWindup, (g, prog) => {
      drawCircleTelegraph(g, tx, ty, d.mortarRadius, prog, 0xffa64d);
    }, () => {
      for (const s of Combat.structuresInRadius(tx, ty, d.mortarRadius)) {
        Combat.dealDamage(s, s.maxHp * d.mortarStructurePct, { source: this });
      }
      for (const u of Combat.playerUnitsInRadius(tx, ty, d.mortarRadius)) {
        Combat.dealDamage(u, d.mortarUnitDamage * this.dmgMul, { source: this, telegraph: true, color: '#ffb347' });
      }
      this.addZone({
        x: tx, y: ty, r: d.craterRadius, color: 0xf97316, textColor: '#ffb347',
        duration: d.craterTime, dps: d.craterDps, slow: d.craterSlow,
      });
      Feel.ring(tx, ty, d.mortarRadius, 0xff9a3c, { duration: 400, width: 6, fill: true });
      Feel.burst(tx, ty, 0xff9a3c, 16);
      Feel.shake(0.009, 200);
      Sfx.play('explode');
    });
    c.danger = { kind: 'circle', x: tx, y: ty, r: d.mortarRadius, color: 0xffa64d };
  },

  breakSiege(src) {
    const d = this.def;
    this.endSiege(true);
    const burst = Math.min(Math.max(0, this.hp - 1), Math.round(this.maxHp * d.siegeBreakBurstPct));
    if (burst > 0) {
      Combat.dealDamage(this, burst, { source: src, color: '#ffe066', trueDamage: true, combo: true });
    }
    this.openWeakPoint(d.siegeBreakStun, d.siegeBreakMul, 'REATOR ROMPIDO!', { stun: d.siegeBreakStun });
    Feel.burst(this.x, this.y, 0xffe066, 26);
    Feel.shake(0.012, 260);
    Sfx.play('explode');
  },

  endSiege(broken) {
    this.siege = null;
    if (!broken) { this.exposedT = 0; this.exposedDir = null; this.exposedArc = 0; this.exposedMul = 1; }
  },

  // ================================================================ 6. AGORA F*DEU (Tyrant — 100% Exclusive Kit)
  tickAtomicBreath(dt) {
    if (this.breath || this.casts.some(c => c.tyrantMajor)) return;
    this.breathT -= dt;
    if (this.breathT > 0) return;
    const aim = this.nearestHero(this.def.breathLen + 140) || (this.validTarget(this.target) ? this.target : null);
    if (!aim) { this.breathT = 0.6; return; }
    this.breathT = this.breathEvery;
    const d = this.def, centerA = Math.atan2(aim.y - this.y, aim.x - this.x);
    const sweepDir = Math.random() < 0.5 ? 1 : -1;
    const startA = centerA - sweepDir * d.breathArc * 0.5;
    this.facing = startA;
    Sfx.play('boss');

    const c = this.addCast(d.breathWindup, (g, prog) => {
      drawBeam(g, this.x, this.y, startA, d.breathLen, d.breathWidth, 0xd946ef, 0.16 + 0.25 * prog);
      drawArcWedge(g, this.x, this.y, centerA, d.breathArc, this.radius + 10, d.breathLen * 0.45, 0xd946ef, 0.08 + 0.08 * prog);
    }, () => {
      this.breath = {
        t: d.breathDuration, dur: d.breathDuration, startA, arc: d.breathArc, dir: sweepDir,
        angle: startA, len: d.breathLen, w: d.breathWidth, tickT: 0.1, trailT: d.breathTrailFirst,
      };
      Feel.shake(0.01, 300);
      Sfx.play('meteor');
    }, true);
    c.tyrantMajor = true;
    c.danger = { kind: 'line', x: this.x, y: this.y, a: startA, len: d.breathLen, w: d.breathWidth * 0.5, color: 0xd946ef };
    c.botDanger = [{ kind: 'wedge', x: this.x, y: this.y, a: centerA, arc: d.breathArc * 0.85, len: d.breathLen, w: d.breathWidth * 0.5 }];
  },

  updateBreath(dt) {
    const d = this.def, br = this.breath;
    br.t -= dt;
    const prog = Math.min(1, 1 - Math.max(0, br.t) / br.dur);
    br.angle = br.startA + br.dir * br.arc * prog;
    this.facing = br.angle;
    br.tickT -= dt;
    br.trailT -= dt;
    if (br.tickT <= 0) {
      br.tickT += d.breathTick;
      for (const u of Combat.playerUnitsInRadius(this.x, this.y, br.len + 24)) {
        if (segDist(u.x, u.y, this.x, this.y, this.x + Math.cos(br.angle) * br.len, this.y + Math.sin(br.angle) * br.len) <= br.w * 0.5 + u.radius) {
          Combat.dealDamage(u, d.breathDps * d.breathTick * this.dmgMul, { source: this, telegraph: true, dot: true, color: '#f0abfc' });
        }
      }
      for (const s of Combat.structuresInRadius(this.x, this.y, br.len)) {
        if (segDist(s.x, s.y, this.x, this.y, this.x + Math.cos(br.angle) * br.len, this.y + Math.sin(br.angle) * br.len) <= br.w * 0.5 + 16) {
          Combat.dealDamage(s, d.breathDps * d.breathTick * d.breathStructMul * this.dmgMul, { source: this, structureMul: d.structureMul });
        }
      }
    }
    if (br.trailT <= 0) {
      br.trailT += d.breathTrailEvery;
      const dist = br.len * (0.35 + Math.random() * 0.55);
      this.addZone({
        x: this.x + Math.cos(br.angle) * dist, y: this.y + Math.sin(br.angle) * dist,
        r: d.breathTrailRadius, color: 0xc026d3, textColor: '#f0abfc', duration: d.breathTrailTime, dps: d.breathTrailDps,
      });
    }
    if (br.t <= 0) {
      this.breath = null;
      this.openWeakPoint(d.ventTime, d.ventMul, 'NÚCLEO EXPOSTO!');
    }
  },

  tickTectonicRift(dt) {
    if (this.breath || this.casts.some(c => c.tyrantMajor)) return;
    this.riftT -= dt;
    if (this.riftT > 0) return;
    const d = this.def;
    const aim = this.nearestHero(d.riftAcquireRange) || this;
    this.riftT = this.riftEvery;
    const count = this.enraged ? d.enrageRiftCount : d.riftCount;
    const baseA = Math.atan2(aim.y - this.y, aim.x - this.x);
    Sfx.play('boss');

    for (let i = 0; i < count; i++) {
      const a = baseA + (Math.PI * i) / count + (Math.random() - 0.5) * 0.25;
      const cx = aim.x + (Math.random() - 0.5) * d.riftSpread, cy = aim.y + (Math.random() - 0.5) * d.riftSpread;
      const ox = cx - Math.cos(a) * d.riftLen * 0.5, oy = cy - Math.sin(a) * d.riftLen * 0.5;
      const windup = d.riftWindup + i * d.riftStagger;
      const c = this.addCast(windup, (g, prog) => {
        drawBeam(g, ox, oy, a, d.riftLen, d.riftWidth, 0xef4444, 0.12 + 0.24 * prog);
      }, () => {
        const ex = ox + Math.cos(a) * d.riftLen, ey = oy + Math.sin(a) * d.riftLen;
        for (const u of Combat.playerUnitsInRadius(cx, cy, d.riftLen * 0.55)) {
          if (segDist(u.x, u.y, ox, oy, ex, ey) <= d.riftWidth * 0.5 + u.radius) {
            Combat.dealDamage(u, d.riftDamage * this.dmgMul, { source: this, telegraph: true, color: '#ef4444' });
            if (u.alive) u.applyStun(d.riftStun);
          }
        }
        // Leave 2 burning tectonic fissure zones along the line
        for (const frac of [0.3, 0.7]) {
          this.addZone({
            x: ox + Math.cos(a) * d.riftLen * frac, y: oy + Math.sin(a) * d.riftLen * frac,
            r: d.riftZoneRadius, color: 0xdc2626, textColor: '#f87171', duration: d.riftZoneTime, dps: d.riftZoneDps,
          });
        }
        Feel.shake(0.01, 200);
        Sfx.play('thump');
      });
      if (i === 0) c.pose = 'rift';
      c.danger = { kind: 'line', x: ox, y: oy, a, len: d.riftLen, w: d.riftWidth * 0.5, color: 0xef4444 };
    }
  },

  tickExtinctionPulse(dt) {
    if (!this.enraged || this.breath || this.casts.some(c => c.tyrantMajor)) return;
    this.pulseT -= dt;
    if (this.pulseT > 0) return;
    this.pulseT = this.def.pulseEvery;
    const d = this.def, cx = this.x, cy = this.y;
    const safes = this.pickSafePockets(d.pulseRadius, d.pulseSafeRadius);
    Feel.floatText(this.x, headY(this) - 28, 'PULSO DE EXTINÇÃO!', '#ff3b3b', 15, 1300);
    Sfx.play('boss');

    const c = this.addCast(d.pulseWindup, (g, prog) => {
      drawSafeZoneTelegraph(g, cx, cy, d.pulseRadius, prog, 0xef4444, safes);
    }, () => {
      for (const u of Combat.playerUnitsInRadius(cx, cy, d.pulseRadius)) {
        if (safes.some(s => Math.hypot(u.x - s.x, u.y - s.y) <= s.r)) continue;
        Combat.dealDamage(u, d.pulseDamage * this.dmgMul, {
          source: this, telegraph: true, color: '#ff3b3b',
          knock: { x: u.x - cx, y: u.y - cy, force: d.pulseKnock },
        });
      }
      Feel.ring(cx, cy, d.pulseRadius, 0xff3030, { duration: 500, width: 8, fill: true });
      Feel.shake(0.016, 380);
      Feel.hitstop(CONFIG.feel.hitstop.boss);
      Sfx.play('meteor');
      this.openWeakPoint(d.ventTime, d.ventMul, 'NÚCLEO EXPOSTO!');
    }, true);
    c.tyrantMajor = true;
    c.danger = { kind: 'safeZone', x: cx, y: cy, r: d.pulseRadius, safes, color: 0xef4444 };
  },
});

// Mechanic name (CONFIG.bosses[type].mechanics) → the Boss method that ticks it.
Boss.MECHANICS = {
  slam: 'tickSlam',
  tsunami: 'tickTsunami',
  enrage: 'tickEnrage',
  vortexSummon: 'tickVortexSummon',
  spinBeams: 'tickSpinBeams',
  safeStorm: 'tickSafeStorm',
  chainCharge: 'tickChainCharge',
  siegeMode: 'tickSiegeMode',
  atomicBreath: 'tickAtomicBreath',
  tectonicRift: 'tickTectonicRift',
  extinctionPulse: 'tickExtinctionPulse',
};
