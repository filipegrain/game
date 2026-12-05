// Balance simulation bot: plays the hero and spends gold following a strategy from CONFIG.sim.strategies.
// Hero: defends against the enemy closest to the Keep (flow distance), retreats at low HP, casts skills by heuristic.
// Like a player it is not pixel-perfect: aimed skills scatter around the intended point, and ranged heroes step back
// from melee enemies between shots. Its dice are its own (seeded from the job), so the game's Math.random stream only
// moves with what the bot does, not with how it decides.
// Spending: runs the strategy's `opening` once, then repeats `loop`, saving up for each step.

class SimBot {
  constructor(scene, strategyKey) {
    this.scene = scene;
    this.hero = scene.hero;
    this.strat = CONFIG.sim.strategies[strategyKey];
    this.B = CONFIG.sim.bot;
    this.idle = this.strat.hero === 'idle';
    this.inOpening = this.strat.opening.length > 0;
    this.stepIdx = 0;
    this.thinkT = 0; this.skillT = 0; this.spendT = 0; this.buildT = 0;
    this.retreating = false;
    this.focus = null;
    this.laneRR = 0;
    this.leak = [0, 0, 0];   // Keep damage taken per origin lane
    this.keepOwed = 0;       // 'keep' steps skipped while the next Keep level was wave-locked, bought once it unlocks
    this.itemBuild = CONFIG.sim.itemBuilds[scene.heroKey];
    this.ranged = this.hero.def.range > this.B.meleeRange;
    this.rng = mulberry32((scene.simJob.seed ^ 0x5bd1e995) >>> 0);
  }

  onKeepDamage(lane, dmg) { if (lane != null) this.leak[lane] += dmg; }

  update(dt) {
    this.spendT -= dt;
    if (this.spendT <= 0) { this.spendT = 0.5; this.spend(); }
    const h = this.hero;
    // Skip every interval after wave 1 (same gold the top bar pays) so runs are not 20 s of waiting per wave.
    if (CONFIG.sim.bot.skipsIntervals && this.scene.waves.wave >= 1) this.scene.waves.skip();
    if (!h.alive) return;
    this.thinkT -= dt;
    if (this.thinkT <= 0) { this.thinkT = this.B.thinkEvery; this.think(); }
    if (!this.idle) {
      this.skillT -= dt;
      if (this.skillT <= 0) { this.skillT = this.B.skillEvery; this.useSkills(); }
    }
  }

  // ================================================================ movement
  home() { return this.scene.keep.front; }

  think() {
    const h = this.hero, sc = this.scene, B = this.B;
    const frac = h.hp / h.maxHp;
    if (this.retreating && frac >= B.resumeHp) this.retreating = false;
    if (!this.retreating && frac < B.retreatHp && !this.idle) this.retreating = true;
    const home = this.home();
    const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

    if (this.idle) {
      if (dist(h, home) > 160 && (!h.order || h.order.type !== 'move')) h.commandMove(home.x, home.y);
      return;
    }
    if (this.retreating) {
      if (dist(h, home) > 70 && (!h.order || h.order.type !== 'move')) h.commandMove(home.x, home.y);
      return;
    }

    // step out of a telegraphed boss slam / storm / charge / mortar under the hero
    if (this.inBossTelegraph()) {
      const spot = this.awayFrom(this.telegraphWarnings(), this.B.telegraphDodge);
      if (!(h.order && h.order.type === 'move' && dist(h.order, spot) < this.B.telegraphReorder)) h.commandMove(spot.x, spot.y);
      return;
    }

    // most threatening enemy: closest to the Keep along the flow field. Like a player, stay on the lane being cleared
    // unless another lane's enemy is clearly closer to the Keep (no running back and forth between lanes).
    const p = sc.pathing, lane = this.focus ? this.focus.lane : undefined;
    let focus = null, fd = Infinity, own = null, ownFd = Infinity;
    for (const e of sc.enemies) {
      if (!e.alive) continue;
      const d = p.flowDistAt(e.x, e.y);
      if (d < fd) { fd = d; focus = e; }
      if (e.lane === lane && d < ownFd) { ownFd = d; own = e; }
    }
    if (own && fd > ownFd - B.focusStick) { focus = own; fd = ownFd; }
    // A boss already fighting the hero outranks regular enemies, so kiting bosses are not left alive off the lane.
    // A Sapper on a tower keeps priority unless the boss is on the hero and nothing regular is at the Keep.
    let boss = null, bossD = Infinity, raider = null, raiderD = Infinity;
    for (const e of sc.enemies) {
      if (!e.alive || !e.isBoss) continue;
      const d = dist(h, e);
      if (e.target === h && d <= B.bossFocusRange && d < bossD) { bossD = d; boss = e; }
      if (e.target && e.target.isStructure && d < raiderD) { raiderD = d; raider = e; }
    }
    if (boss && fd > B.bossKeepFd) { focus = boss; fd = p.flowDistAt(boss.x, boss.y); }
    // A boss breaking towers or the Keep is the emergency: a player rotates to it from anywhere.
    else if (raider) { focus = raider; fd = p.flowDistAt(raider.x, raider.y); }
    this.focus = focus;

    if (!focus) {
      // wait in front of the Keep, by the mid lane
      const post = this.post();
      const o = h.order;
      if (dist(h, post) > 50 && !(o && o.type === 'move' && dist(o, post) < 50)) h.commandMove(post.x, post.y);
      return;
    }

    if (this.ranged && this.kite()) return;

    const t = h.autoTarget;
    // a leftover move order (a retreat or dodge) keeps the hero walking, not fighting, even with a target in range
    const engaged = h.windupT > 0 || (h.order && h.order.type === 'attack' && h.order.target.alive) ||
      (t && t.alive && t.edgeDist(h.x, h.y) <= h.stats.acquireRange && !(h.order && h.order.type === 'move'));
    // override a local fight only if the focus is much closer to the Keep
    const override = engaged && t && t.alive && p.flowDistAt(t.x, t.y) - fd > 12;
    if (engaged && !override) return;

    const dF = dist(h, focus), o = h.order;
    if (dF > h.stats.acquireRange + 100) {
      // travel (ignoring enemies on the way) toward the threat
      if (!(o && o.type === 'move' && dist(o, focus) < 120)) h.commandMove(focus.x, focus.y);
    } else if (!(o && o.type === 'amove' && dist(o, focus) < 120)) {
      h.commandAttackMove(focus.x, focus.y);
    }
  }

  post() { const k = this.scene.keep; return { x: k.rx + k.rw + 200, y: k.y + 110 }; }

  // Ranged heroes stutter-step: while the next shot is still recharging, back off from melee enemies that are on the hero.
  kite() {
    const h = this.hero, B = this.B;
    if (h.windupT > 0 || h.atkCd < B.kiteMinCd) return false;
    const threats = [];
    for (const e of this.scene.enemies) {
      if (e.alive && !e.def.ranged && e.target === h && !e.stunned && e.edgeDist(h.x, h.y) - h.radius <= B.kiteThreat) threats.push(e);
    }
    if (!threats.length) return false;
    const spot = this.awayFrom(threats, B.kiteStep);
    h.commandMove(spot.x, spot.y);
    return true;
  }

  // ================================================================ skills
  near(range) {
    const h = this.hero, out = [];
    for (const e of this.scene.enemies) if (e.alive && Math.hypot(e.x - h.x, e.y - h.y) <= range) out.push(e);
    return out;
  }

  // Best circle of `radius` centred on an enemy within `range` of (cx, cy).
  cluster(list, cx, cy, range, radius) {
    let best = { count: 0, boss: false, x: 0, y: 0 };
    const r2 = radius * radius;
    for (const c of list) {
      if (Math.hypot(c.x - cx, c.y - cy) > range) continue;
      let n = 0, boss = false, sx = 0, sy = 0;
      for (const e of list) {
        if ((e.x - c.x) ** 2 + (e.y - c.y) ** 2 <= r2) { n++; sx += e.x; sy += e.y; if (e.isBoss) boss = true; }
      }
      if (n > best.count || (boss && !best.boss)) best = { count: n, boss, x: sx / n, y: sy / n };
    }
    return best;
  }

  ready(k) { return this.hero.cooldowns[k] <= 0; }

  useSkills() {
    const h = this.hero;
    if (!h.alive || h.kit.busy || h.stunned) return;
    const near = this.near(this.B.scanRange);
    if (!near.length) return;
    for (const k of SKILL_KEYS) {
      if (!this.ready(k)) continue;
      const id = h.skillIds[k], rule = SimBot.SKILL_AI[id];
      const def = h.skillDef(k), at = rule && rule.call(this, def, near);
      if (!at) continue;
      const p = at === h || def.aim === 'target' ? at : this.scatter(at);   // clicking a unit is exact; skillshots are not
      if (h.tryCast(k, p.x, p.y)) return;   // one cast per check
    }
  }

  // A player's aim: the intended point plus a normal error that grows with the cast distance.
  scatter(at) {
    const h = this.hero, sd = this.B.aimError * Math.hypot(at.x - h.x, at.y - h.y);
    const r = sd * Math.sqrt(-2 * Math.log(1 - this.rng())), a = this.rng() * Math.PI * 2;
    return { x: at.x + Math.cos(a) * r, y: at.y + Math.sin(a) * r };
  }

  // ---- rule helpers (return a cast point or null)
  // The last few enemies of a wave are worth an area skill too (else a pair of healing Shamans can outlast the hero).
  mopUp(min) { return Math.max(1, Math.min(min, this.scene.waves.hostileCount)); }
  areaAt(def, near, min = this.B.clusterMin) {
    min = this.mopUp(min);
    const h = this.hero, r = h.skillRadius(def.radius || 100);
    const c = this.cluster(near, h.x, h.y, def.range, r * 0.8);
    return c.count >= min || c.boss ? c : null;
  }
  lineAt(def, near, min = this.B.lineMin) {
    min = this.mopUp(min);
    const h = this.hero, c = this.cluster(near, h.x, h.y, def.range * 0.8, 90);
    if (c.count >= min || c.boss) return c;
    const f = this.focus;
    return f && f.alive && Math.hypot(f.x - h.x, f.y - h.y) <= def.range * 0.7 ? f : null;
  }
  selfCount(r) { return this.near(r).length; }
  awayFrom(list, dist) {
    const h = this.hero;
    let dx = 0, dy = 0;
    for (const e of list) { const d = Math.hypot(h.x - e.x, h.y - e.y) || 1; dx += (h.x - e.x) / d; dy += (h.y - e.y) / d; }
    const home = this.home(), hx = home.x - h.x, hy = home.y - h.y, hd = Math.hypot(hx, hy) || 1;
    dx += hx / hd; dy += hy / hd;
    const d = Math.hypot(dx, dy) || 1;
    return { x: h.x + dx / d * dist, y: h.y + dy / d * dist };
  }
  threatsWithin(r) { return this.near(r).filter(e => !e.def.structureBreaker || e.isBoss); }
  bigTarget(near, range) {
    const h = this.hero;
    let best = null;
    for (const e of near) if (e.edgeDist(h.x, h.y) <= range && (!best || e.maxHp > best.maxHp)) best = e;
    return best;
  }

  // Is the hero standing in a pending boss telegraph? (Boss.dangerAt covers circles and charge lines.)
  inBossTelegraph() {
    const h = this.hero;
    for (const e of this.scene.enemies) {
      if (e.alive && e.isBoss && e.dangerAt && e.dangerAt(h.x, h.y)) return true;
    }
    return false;
  }

  // Points to step away from: the pending telegraph centres (Boss.dangerCentres knows the geometry).
  telegraphWarnings() {
    const out = [];
    for (const e of this.scene.enemies) {
      if (e.alive && e.dangerCentres) out.push(...e.dangerCentres());
    }
    return out;
  }

  // ================================================================ spending
  currentStep() {
    const list = this.inOpening ? this.strat.opening : this.strat.loop;
    return list[this.stepIdx % list.length];
  }

  advance() {
    this.stepIdx++;
    if (this.inOpening && this.stepIdx >= this.strat.opening.length) { this.inOpening = false; this.stepIdx = 0; }
  }

  spend() {
    if (!this.strat.loop.length && !this.inOpening) return;
    // A 'keep' step hit while the next Keep level is wave-locked is owed: bought first once it unlocks.
    const k = this.scene.keep;
    if (this.keepOwed && k.canUpgrade) {
      const act = this.resolve('keep');
      if (this.scene.economy.gold < act.cost) return;
      act.run();
      this.keepOwed--;
    }
    for (let guard = 0; guard < 20; guard++) {
      const step = this.currentStep();
      if (step === 'keep' && !k.canUpgrade) { this.keepOwed++; this.advance(); continue; }
      const act = this.resolve(step);
      if (!act) { this.advance(); continue; }           // impossible: skip
      if (this.scene.economy.gold < act.cost) return;   // save up
      act.run();
      this.advance();
    }
  }

  pay(cat, cost, kind, key, level) {
    this.scene.economy.gold -= cost;
    this.scene.events.emit('goldChanged', -cost);
    this.scene.recorder.spent(cat, cost, kind, key, level);
  }

  resolve(step) {
    const sc = this.scene;
    if (step === 'keep') {
      const k = sc.keep;
      if (!k.canUpgrade) return null;
      const cost = k.next.cost;
      return { cost, run: () => { this.pay('keep', cost, 'keep', 'level', k.level + 1); k.upgrade(); sc.events.emit('keepUpgraded', k.level); } };
    }
    if (!CONFIG.buildings[step]) return null;
    const isTower = !!CONFIG.buildings[step].range;
    const up = this.upgradable(step);
    const doUpgrade = () => { this.pay(step, up.upgradeCost(), 'upgrade', step, up.level + 1); up.upgrade(); };
    // towers: upgrade before building new; mines: build new before upgrading.
    // The spot is picked only when buying (the scan is expensive); no spot left → upgrade instead, or skip.
    if (isTower && up) return { cost: up.upgradeCost(), run: doUpgrade };
    const plan = sc.build.plan(step);   // a MAX strategy pays for the highest level the gold covers
    return {
      cost: plan.cost,
      run: () => {
        const spot = this.pickSpot(step);
        if (spot) {
          this.pay(step, plan.cost, 'build', step, plan.level);
          const b = new Building(sc, step, spot.tx, spot.ty);
          for (let lv = 1; lv < plan.level; lv++) b.upgrade();
          sc.addBuilding(b);
        }
        else if (up && sc.economy.gold >= up.upgradeCost()) doUpgrade();
      },
    };
  }

  upgradable(type) {
    let best = null;
    for (const b of this.scene.buildings) {
      if (!b.alive || b.type !== type || b.upgradeCost() == null) continue;
      if (!best || b.level < best.level) best = b;
    }
    return best;
  }

  // Level-up item pick: first offered item in the hero's priority list, else the first offered.
  chooseItem(choices) {
    return this.itemBuild.find(k => choices.includes(k)) || choices[0];
  }

  // Ascension pick: balance the picked skills, spending on the lowest tier first.
  chooseAscension(choices) {
    let best = choices[0];
    for (const k of choices) if ((this.hero.skillTiers[k] || 0) < (this.hero.skillTiers[best] || 0)) best = k;
    return best;
  }

  // ================================================================ tower placement
  // Coverage of lane (dirt/bridge) tiles within `range` px of a footprint at (tx, ty), weighted toward the Keep.
  coverage(tx, ty, range) {
    const p = this.scene.pathing, T = CONFIG.TILE, rt = Math.ceil(range / T), fp = CONFIG.buildings.footprint;
    const cx = CONFIG.px(tx + fp / 2), cy = CONFIG.px(ty + fp / 2);
    let cov = 0;
    for (let y = ty - rt; y <= ty + rt; y++) for (let x = tx - rt; x <= tx + rt; x++) {
      if (!p.isPath(x, y)) continue;
      if (Math.hypot(x * T + T / 2 - cx, y * T + T / 2 - cy) > range) continue;
      const fd = p.dist[p.idx(x, y)];
      if (fd <= 45) cov += 1 + (45 - fd) / 45;
    }
    return cov;
  }

  // Towers: buildable spots covering the lane the most Keep damage came from (near its first tower), else round-robin.
  // Mines: buildable spots near the Keep that cover the least lane. The route rule is checked on the winner only.
  pickSpot(type) {
    const sc = this.scene, p = sc.pathing, def = CONFIG.buildings[type], T = CONFIG.TILE;
    const isTower = !!def.range;
    const maxLeak = Math.max(...this.leak);
    const lane = maxLeak > 0 ? this.leak.indexOf(maxLeak) : (this.laneRR++ % 3);
    const anchorDef = CONFIG.map.towers[lane][0];
    const anchor = isTower ? { x: anchorDef.x, y: anchorDef.y } : { x: CONFIG.map.keep.x + 2.5, y: CONFIG.map.keep.y + 2.5 };
    const cands = [], R = 14;
    const x0 = Math.max(0, Math.floor(anchor.x - 1 - R)), x1 = Math.min(p.W - 1, Math.ceil(anchor.x - 1 + R));
    for (let ty = Math.max(0, Math.floor(anchor.y - 1 - R)); ty <= Math.min(p.H - 1, Math.ceil(anchor.y - 1 + R)); ty++) for (let tx = x0; tx <= x1; tx++) {
      const d = Math.hypot(tx + 1 - anchor.x, ty + 1 - anchor.y);
      if (d > R) continue;
      const c = sc.build.check(type, tx, ty);
      if (!c.ok && !c.gold) continue;
      const cov = this.coverage(tx, ty, isTower ? def.range : 160);
      cands.push({ tx, ty, score: isTower ? cov - d * 0.5 : -cov - d * 0.3 });
    }
    cands.sort((a, b) => b.score - a.score);
    return cands.find(s => !p.wouldDisconnect(s.tx, s.ty, CONFIG.buildings.footprint)) || null;
  }
}

// Per-skill bot rules: this = the SimBot, (def, near hostiles within B.scanRange) → cast point or null. Thresholds in CONFIG.sim.bot.
SimBot.SKILL_AI = {
  // warrior
  charge(def, near) {
    const h = this.hero, f = this.focus;
    if (this.retreating) return this.threatsWithin(this.B.retreatDashThreat).length ? this.home() : null;
    const d = f && f.alive ? Math.hypot(f.x - h.x, f.y - h.y) : Infinity;
    if (d > this.B.chargeMinDist && d <= def.range + 40) return f;
    return this.lineAt(def, near, this.B.lineCluster);
  },
  leap(def, near) { return this.retreating ? null : this.areaAt(def, near); },
  whirlwind(def) {   // aimed at the focus so the first swing (and tier II's front/back) faces the fight
    if (this.selfCount(this.hero.skillRadius(def.radius)) < this.B.clusterMin) return null;
    const f = this.focus;
    if (f && f.alive) return f;
    const h = this.hero, r = h.skillRadius(def.radius);
    let best = null, bd = r;
    for (const e of this.scene.enemies) { const d = Math.hypot(e.x - h.x, e.y - h.y); if (e.alive && d < bd) { bd = d; best = e; } }
    return best || h;
  },
  warcry(def) {
    const h = this.hero, n = this.selfCount(h.skillRadius(def.radius));
    return n >= this.B.clusterMin + 1 || (n && h.hp < h.maxHp * this.B.warcryHp) ? h : null;
  },
  hook(def, near) {
    const h = this.hero, f = this.focus;
    return !this.retreating && f && f.alive && Math.hypot(f.x - h.x, f.y - h.y) <= def.range * 0.9 && Math.hypot(f.x - h.x, f.y - h.y) > this.B.hookMinDist ? f : null;
  },
  fissure(def, near) { return this.lineAt(def, near, this.B.lineCluster); },
  riposte() {
    const B = this.B;
    return this.threatsWithin(B.riposteThreat).length >= B.riposteMin || this.near(B.riposteBossRange).some(e => e.isBoss) ? this.hero : null;
  },
  execute(def, near) {
    const h = this.hero;
    let best = null;
    for (const e of near) {
      if (e.edgeDist(h.x, h.y) > def.range) continue;
      const v = (1 - e.hp / e.maxHp) * e.maxHp;
      if (e.hp / e.maxHp < this.B.executeHp && (!best || v > best.v)) best = { x: e.x, y: e.y, v };
    }
    return best;
  },
  banner(def, near) { return this.areaAt(def, near, this.B.clusterMin + 1); },
  // mage
  blink(def, near) {
    const t = this.threatsWithin(this.B.blinkThreat);
    return t.length ? this.awayFrom(t, def.range) : null;
  },
  freeze(def, near) { return this.areaAt(def, near); },
  meteor(def, near) { return this.areaAt(def, near, this.B.clusterMin + 1); },
  lightning(def, near) {
    const h = this.hero, f = this.focus;
    if (f && f.alive && f.edgeDist(h.x, h.y) <= def.range) return f;
    return near.find(e => e.edgeDist(h.x, h.y) <= def.range) || null;
  },
  pool(def, near) { return this.areaAt(def, near); },
  gravity(def, near) { return this.areaAt(def, near, this.B.clusterMin + 1); },
  flamewall(def, near) { return this.areaAt({ range: def.range, radius: def.length / 2 }, near); },
  orb(def, near) { return this.lineAt(def, near, this.B.lineCluster); },
  polymorph(def, near) {
    const h = this.hero, boss = near.find(e => e.isBoss && Math.hypot(e.x - h.x, e.y - h.y) <= def.range);
    if (boss) return boss;
    const t = this.threatsWithin(this.B.polyThreat);
    return t.length >= this.B.clusterMin ? this.cluster(t, h.x, h.y, def.range, h.skillRadius(def.radius)) : null;
  },
  // archer
  tumble(def, near) {   // away from threats; otherwise, like a player, roll back from the fight to arm the crit
    const h = this.hero, t = this.threatsWithin(this.B.tumbleThreat);
    if (t.length) return this.awayFrom(t, def.range);
    if (this.retreating || h.kit.critT > 0) return null;
    const f = this.focus;
    return f && f.alive && f.edgeDist(h.x, h.y) <= h.def.range * this.B.tumbleSpace ? this.awayFrom([f], def.range) : null;
  },
  volley(def, near) { return this.lineAt(def, near, this.B.lineCluster); },
  pierce(def, near) { return this.lineAt(def, near); },
  rain(def, near) { return this.areaAt(def, near); },
  trap(def, near) {
    const h = this.hero, f = this.focus;
    if (!f || !f.alive || Math.hypot(f.x - h.x, f.y - h.y) > def.range) return null;
    const lead = this.B.trapLead;
    return { x: f.x + (f.vx || 0) * lead, y: f.y + (f.vy || 0) * lead };   // in the path of the lead enemy
  },
  mark(def, near) { return this.bigTarget(near, def.range); },
  rapid(def) { const h = this.hero; return this.near(h.def.range).length ? h : null; },
  net(def, near) {   // the nearest threat, else a pack in front (the recoil keeps the archer at range)
    const t = this.threatsWithin(this.B.netThreat);
    return t.length ? t[0] : this.retreating ? null : this.lineAt(def, near, this.B.lineCluster);
  },
  snipe(def, near) {
    const t = this.bigTarget(near, def.range);
    return t && (t.isBoss || t.maxHp >= this.B.snipeMinHp) ? t : null;
  },
};
