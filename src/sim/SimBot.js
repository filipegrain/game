// Balance simulation bot: plays one player's hero and spends that player's gold following a strategy from
// CONFIG.sim.strategies. Every player of a sim run has one; in the browser the ?players=N dev teammates do.
// Hero: defends against the enemy closest to the Keep (flow distance), retreats at low HP, casts skills by heuristic.
// Like a player it is not pixel-perfect: aimed skills scatter around the intended point, and ranged heroes step back
// from melee enemies between shots. Its dice are its own (seeded by the caller), so the game's Math.random stream only
// moves with what the bot does, not with how it decides.
// Spending: runs the strategy's `opening` once, then repeats `loop`, saving up for each step.

class SimBot {
  constructor(scene, player, strategyKey, seed) {
    this.scene = scene;
    this.player = player;
    this.hero = player.hero;
    this.strat = CONFIG.sim.strategies[strategyKey];
    this.B = CONFIG.sim.bot;
    this.idle = this.strat.hero === 'idle';
    this.inOpening = this.strat.opening.length > 0;
    this.stepIdx = 0;
    this.thinkT = 0; this.skillT = 0; this.spendT = 0; this.buildT = 0;
    this.retreating = false;
    this.homeT = 0;          // s the retreating hero has stood at the Keep
    this.dodgeTo = null;     // the move order of the current telegraph dodge
    this.lane = null;        // co-op: the lane this bot holds (laneAssignment)
    this.focus = null;
    this.laneRR = 0;
    this.leak = CONFIG.map.spawns.map(() => 0);   // Keep damage taken per origin lane (the map's lane count)
    this.keepOwed = 0;       // 'keep' steps skipped while the next Keep level was wave-locked, bought once it unlocks
    this.itemBuild = CONFIG.sim.itemBuilds[player.heroKey];
    this.ranged = this.hero.def.range > this.B.meleeRange;
    this.rng = mulberry32((seed ^ 0x5bd1e995) >>> 0);
  }

  onKeepDamage(lane, dmg) { if (lane != null) this.leak[lane] += dmg; }

  update(dt) {
    this.spendT -= dt;
    if (this.spendT <= 0) { this.spendT = 0.5; this.spend(); }
    const h = this.hero;
    // Skip every interval after wave 1 (same gold the top bar pays) so runs are not 8 s of waiting per wave. In
    // co-op WaveManager.skip refuses, so co-op runs wait out each interval like the players do.
    if (CONFIG.sim.bot.skipsIntervals && this.scene.waves.wave >= 1) this.scene.waves.skip();
    if (!h.alive) return;
    if (!this.idle && this.inDanger(h.x, h.y)) this.dodgeTelegraph();
    this.thinkT -= dt;
    if (this.thinkT <= 0) { this.thinkT = this.B.thinkEvery; this.think(); }
    if (!this.idle) {
      this.skillT -= dt;
      if (this.skillT <= 0) { this.skillT = this.B.skillEvery; this.useSkills(); }
    }
  }

  // ================================================================ movement
  home() { return this.scene.keep.front; }

  dodgeTelegraph() {
    const h = this.hero, B = this.B, o = h.order;
    const dodging = o && o.type === 'move' && o === this.dodgeTo;
    if (dodging && !this.inDanger(o.x, o.y)) return;   // already walking to a safe spot
    const spot = this.escapeSpot();
    if (!(dodging && SimBot.dist(o, spot) < B.telegraphReorder)) { h.commandMove(spot.x, spot.y); this.dodgeTo = h.order; }
  }

  think() {
    const h = this.hero, sc = this.scene, B = this.B;
    const frac = h.hp / h.maxHp;
    const home = this.home();
    const dist = SimBot.dist;
    this.homeT = this.retreating && dist(h, home) <= B.homeRadius ? this.homeT + B.thinkEvery : 0;
    const rested = frac >= B.resumeHp || (this.homeT >= B.retreatWait && frac >= B.retreatReady);
    if (this.retreating && (rested || h.kit.undying)) this.retreating = false;   // Last Stand: fight on
    if (!this.retreating && frac < B.retreatHp && !this.idle && !h.kit.undying) this.retreating = true;

    if (this.idle) {
      if (dist(h, home) > 160 && (!h.order || h.order.type !== 'move')) h.commandMove(home.x, home.y);
      return;
    }

    // step out of a telegraphed boss slam / storm / charge / mortar or explosive hazard under the hero (retreating or not)
    if (this.inDanger(h.x, h.y)) {
      this.dodgeTelegraph();
      return;
    }
    if (this.retreating) {
      if (dist(h, home) > B.homeRadius && (!h.order || h.order.type !== 'move')) h.commandMove(home.x, home.y);
      return;
    }

    // Co-op: each bot holds its own lane, away from the human players' lanes, and every bot groups up on a living
    // boss (coopFocus). Solo: the most threatening enemy anywhere (soloFocus).
    const p = sc.pathing, coop = sc.coop;
    const lanes = coop ? SimBot.laneAssignment(sc) : null;
    this.lane = lanes ? lanes.bots.get(this.player) : null;
    const focus = coop ? this.coopFocus(this.lane, lanes.human) : this.soloFocus();
    const fd = focus ? p.flowDistAt(focus.x, focus.y) : Infinity;
    this.focus = focus;

    if (!focus) {
      // co-op: in front of the lane's outermost standing tower; solo: in front of the Keep, by the mid lane
      const post = coop ? this.waitPoint() : this.post();
      const o = h.order;
      if (dist(h, post) > 50 && !(o && o.type === 'move' && dist(o, post) < 50)) h.commandMove(post.x, post.y);
      return;
    }

    if (this.ranged && this.kite()) return;

    const t = h.autoTarget;
    // a leftover move order (a retreat or dodge) keeps the hero walking, not fighting, even with a target in range
    const engaged = h.windupT > 0 || (h.order && h.order.type === 'attack' && h.order.target.alive) ||
      (t && t.alive && t.edgeDist(h.x, h.y) <= h.stats.acquireRange && !(h.order && h.order.type === 'move'));
    // override a local fight only if the focus is much closer to the Keep, or to join the others on the boss
    const override = engaged && t && t.alive && (coop && focus.isBoss ? t !== focus : p.flowDistAt(t.x, t.y) - fd > 12);
    if (engaged && !override) return;

    const dF = dist(h, focus), o = h.order;
    const reach = h.stats.acquireRange + B.engageMargin;
    if (coop && focus.isBoss && dF <= reach) {
      if (!(o && o.type === 'attack' && o.target === focus)) h.commandAttack(focus);
      return;
    }
    if (dF > reach) {
      // travel (ignoring enemies on the way) toward the threat
      if (!(o && o.type === 'move' && dist(o, focus) < 120)) h.commandMove(focus.x, focus.y);
    } else if (!(o && o.type === 'amove' && dist(o, focus) < 120)) {
      h.commandAttackMove(focus.x, focus.y);
    }
  }

  // Solo focus: the enemy closest to the Keep along the flow field. Like a player, stay on the lane being cleared unless
  // another lane's enemy is clearly closer to the Keep (no running back and forth between lanes).
  soloFocus() {
    const sc = this.scene, p = sc.pathing, h = this.hero, B = this.B, dist = SimBot.dist;
    const lane = this.focus ? this.focus.lane : undefined;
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
    if (boss && (fd > B.bossKeepFd || (focus && focus.isSummon))) return boss;
    // A boss breaking towers or the Keep is the emergency: a player rotates to it from anywhere.
    return raider || focus;
  }

  post() { return this.scene.waves.holdPoint(Math.floor(CONFIG.map.spawns.length / 2)); }

  // ================================================================ co-op lanes
  // Co-op focus: a living boss first (every bot picks the same one, the oldest, so they fight it together), unless an
  // enemy of the bot's own lane is breaking a structure or nearing the Keep; else the enemy of its lane closest to the
  // Keep; while that lane is still spawning, nothing (hold the lane); once it is clear, the most threatening enemy of
  // another bot's lane, and of a human's lane only when it nears the Keep.
  // human: the lanes the human players are in (laneAssignment).
  coopFocus(lane, human) {
    const sc = this.scene, p = sc.pathing, B = this.B;
    let own = null, ownFd = Infinity, help = null, helpFd = Infinity, boss = null, urgent = false;
    for (const e of sc.enemies) {
      if (!e.alive) continue;
      if (e.isBoss) { boss = boss || e; continue; }
      const d = p.flowDistAt(e.x, e.y);
      if (e.lane === lane) {
        if (d < ownFd) { ownFd = d; own = e; }
        if (d <= B.bossKeepFd || (e.target && e.target.isStructure)) urgent = true;
        continue;
      }
      if (human.has(e.lane) && d > B.helpHumanFd) continue;
      if (d < helpFd) { helpFd = d; help = e; }
    }
    if (boss && !urgent) return boss;
    if (own) return own;
    const q = sc.waves.queues[lane];
    if (q && q.items.length) return null;
    return help;
  }

  // Where a co-op bot waits with nothing to fight, during a wave and between waves: its lane's hold point, in front of
  // the lane's outermost standing tower with the lane's creeps (WaveManager.holdPoint).
  waitPoint() {
    return this.lane == null ? this.hero.spot : this.scene.waves.holdPoint(this.lane);
  }

  // The lane each bot holds: the lanes no human player is in, mid first, handed out in player order (wrapping when
  // there are more bots than free lanes). human = the lanes the human players are in.
  static laneAssignment(scene) {
    const n = CONFIG.map.spawns.length, human = new Set(), bots = new Map();
    for (const pl of scene.players) if (!pl.bot) { const l = SimBot.heroLane(scene, pl); if (l != null) human.add(l); }
    const order = [...Array(n).keys()].sort((a, b) => Math.abs(a - (n - 1) / 2) - Math.abs(b - (n - 1) / 2) || a - b);
    const free = order.filter(l => !human.has(l)), pool = free.length ? free : order;
    let k = 0;
    for (const pl of scene.players) if (pl.bot) bots.set(pl, pool[k++ % pool.length]);
    return { human, bots };
  }

  // The lane a player's hero is in (laneDistances); none near the Keep. Sticky (scene.laneGuess): it switches only
  // when another lane is clearly nearer, and a dead hero keeps it.
  static heroLane(scene, pl) {
    const h = pl.hero, k = scene.keep, B = CONFIG.sim.bot, guess = scene.laneGuess;
    const cur = guess.has(pl) ? guess.get(pl) : null;
    if (!h.alive) return cur;
    if (Math.hypot(h.x - k.x, h.y - k.y) < B.laneKeepRadius) { guess.set(pl, null); return null; }
    const ds = SimBot.laneDistances(h.x, h.y), best = ds.indexOf(Math.min(...ds));
    const lane = cur == null || ds[best] < ds[cur] * B.laneSwitch ? best : cur;
    guess.set(pl, lane);
    return lane;
  }

  // Each lane's distance (px) from (x, y): to its nearest lane tower (the one by the Keep excepted) or its spawn.
  static laneDistances(x, y) {
    return CONFIG.map.spawns.map((s, l) => {
      let d = Math.hypot(x - CONFIG.px(s.x), y - CONFIG.px(s.y));
      CONFIG.map.towers[l].forEach((t, i) => { if (i > 0) d = Math.min(d, Math.hypot(x - CONFIG.px(t.x), y - CONFIG.px(t.y))); });
      return d;
    });
  }

  // Ranged heroes stutter-step: while the next shot is still recharging, back off from melee enemies that are on the
  // hero, and from ranged ones it outranges (enemy Archers) until it stands just outside their reach.
  kite() {
    const h = this.hero, B = this.B;
    if (h.windupT > 0) return false;
    const shotRecharging = h.atkCd >= Math.min(B.kiteMinCd, h.attackInterval() * B.kiteCdFrac);   // melee threats are kited between shots
    const shotReady = h.atkCd <= 0;                   // outranged ones whenever the shot isn't ready
    const threats = [];
    for (const e of this.scene.enemies) {
      if (!e.alive || e.stunned) continue;
      const gap = e.edgeDist(h.x, h.y) - h.radius;
      if (!e.def.ranged) {
        if (shotRecharging && (e.target === h || gap <= B.kiteThreat * B.kiteCloseFrac) && gap <= B.kiteThreat) threats.push(e);
        continue;
      }
      if (e.target !== h) continue;
      const outranged = e.range < h.def.range - B.kiteOutrange;
      if (!shotReady && outranged && gap <= e.range + B.kiteRangedPad) threats.push(e);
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
    const h = this.hero, B = this.B;
    if (!h.alive || h.kit.busy || h.stunned) return;
    const inDanger = this.inDanger(h.x, h.y);
    const near = this.near(B.scanRange);
    if (!near.length) return;
    const allowDanger = (id) => (id === 'laststand' && h.hp < h.maxHp * B.standHp) || (id === 'riposte' && h.hp < h.maxHp * B.riposteDangerHp);
    const allowRetreat = new Set(['charge', 'net', 'warcry', 'laststand', 'riposte']);
    for (const k of SKILL_KEYS) {
      if (!this.ready(k)) continue;
      const id = h.skillIds[k];
      if (inDanger && !allowDanger(id)) continue;
      if (this.retreating && !allowRetreat.has(id)) continue;
      const rule = SimBot.SKILL_AI[id];
      const def = h.skillDef(k), at = rule && rule.call(this, def, near);
      if (!at) continue;
      const p = at === h || def.aim === 'target' ? at : this.scatter(at);   // clicking a unit is exact; skillshots are not
      if (h.tryCast(k, p.x, p.y)) {
        // HeroKit.cast clears h.order: restore dodging or retreating so the hero never walks back into danger.
        if (inDanger) this.dodgeTelegraph();
        else if (this.retreating) {
          const home = this.home();
          if (SimBot.dist(h, home) > B.homeRadius) h.commandMove(home.x, home.y);
        }
        return;   // one cast per check
      }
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
  // Best circle of `radius` centred on an enemy within `range` of (cx, cy), optionally projecting `lead` s ahead.
  leadCluster(def, near, min = this.B.clusterMin, lead = 0) {
    min = this.mopUp(min);
    const h = this.hero, r = h.skillRadius(def.radius || 100);
    const pts = lead > 0
      ? near.map(e => ({ x: e.x + (e.vx || 0) * lead, y: e.y + (e.vy || 0) * lead, isBoss: e.isBoss }))
      : near;
    const c = this.cluster(pts, h.x, h.y, def.range, r * 0.8);
    return c.count >= min || c.boss ? c : null;
  }
  areaAt(def, near, min = this.B.clusterMin) { return this.leadCluster(def, near, min, 0); }
  lineAt(def, near, min = this.B.lineCluster) {
    min = this.mopUp(min);
    const h = this.hero, c = this.cluster(near, h.x, h.y, def.range * 0.8, 90);
    if (c.count >= min || c.boss) return c;
    const f = this.focus;
    return f && f.alive && Math.hypot(f.x - h.x, f.y - h.y) <= def.range * 0.7 ? f : null;
  }
  selfCount(r) { return this.near(r).length; }
  isSafeStep(x, y) {
    const h = this.hero, p = this.scene.pathing;
    return !p.circleBlocked(x, y, h.radius, h.ghost) && !this.inDanger(x, y) && p.los(h.x, h.y, x, y, h.radius, h.ghost);
  }
  awayFrom(list, dist) {
    const h = this.hero;
    let dx = 0, dy = 0;
    for (const e of list) { const d = Math.hypot(h.x - e.x, h.y - e.y) || 1; dx += (h.x - e.x) / d; dy += (h.y - e.y) / d; }
    const home = this.home(), hx = home.x - h.x, hy = home.y - h.y, hd = Math.hypot(hx, hy) || 1;
    dx += hx / hd; dy += hy / hd;
    const base = Math.atan2(dy, dx);
    for (const off of [0, 0.785, -0.785, 1.571, -1.571, 2.356, -2.356, Math.PI]) {
      const a = base + off, tx = h.x + Math.cos(a) * dist, ty = h.y + Math.sin(a) * dist;
      if (this.isSafeStep(tx, ty)) return { x: tx, y: ty };
    }
    return { x: h.x + Math.cos(base) * dist, y: h.y + Math.sin(base) * dist };
  }
  threatsWithin(r) { return this.near(r).filter(e => !e.def.structureBreaker || e.isBoss); }

  // Would the hero's body at (x, y) be hit by a pending boss telegraph or explosive elite hazard?
  inDanger(x, y) {
    const pad = this.hero.radius + this.B.dodgePad;
    for (const e of this.scene.enemies) {
      if (e.alive && e.isBoss && e.dangerAt(x, y, pad)) return true;
    }
    if (this.scene.hazards) {
      for (const z of this.scene.hazards) {
        if (Math.hypot(x - z.x, y - z.y) <= z.r + pad) return true;
      }
    }
    return false;
  }

  // The nearest spot in a straight walkable line clear of every pending telegraph (rings of B.dodgeRings px, slightly toward the Keep);
  // none in reach: straight away from the telegraphs.
  escapeSpot() {
    const h = this.hero, B = this.B, home = this.home();
    const ha = Math.atan2(home.y - h.y, home.x - h.x);
    let best = null, bestS = Infinity;
    for (const r of B.dodgeRings) {
      for (let i = 0; i < B.dodgeDirs; i++) {
        const a = i / B.dodgeDirs * Math.PI * 2, x = h.x + Math.cos(a) * r, y = h.y + Math.sin(a) * r;
        if (!this.isSafeStep(x, y)) continue;
        const s = r - Math.cos(a - ha) * B.dodgeHomeBias;
        if (s < bestS) { bestS = s; best = { x, y }; }
      }
      if (best) return best;
    }
    const out = [];
    for (const e of this.scene.enemies) if (e.alive && e.isBoss) out.push(...e.dangerCentres());
    if (this.scene.hazards) for (const z of this.scene.hazards) out.push(z);
    return this.awayFrom(out, B.telegraphDodge);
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
      if (this.player.economy.gold < act.cost) return;
      act.run();
      this.keepOwed--;
    }
    for (let guard = 0; guard < 20; guard++) {
      const step = this.currentStep();
      if (step === 'keep' && !k.canUpgrade) { this.keepOwed++; this.advance(); continue; }
      const act = this.resolve(step);
      if (!act) { this.advance(); continue; }           // impossible: skip
      if (this.player.economy.gold < act.cost) return;   // save up
      act.run();
      this.advance();
    }
  }

  pay(cat, cost, kind, key, level) {
    this.player.economy.spend(cost, kind);
    if (this.scene.recorder) this.scene.recorder.spent(cat, cost, kind, key, level);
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
    if (step === 'mine' && CONFIG.hasMutator && CONFIG.hasMutator('warEconomy')) return null;
    const isTower = !!CONFIG.buildings[step].range;
    const up = this.upgradable(step);
    const spec = up && up.level === 2 ? (this.rng() < 0.5 ? 'a' : 'b') : null;
    const doUpgrade = () => { this.pay(step, up.upgradeCost(), 'upgrade', step, up.level + 1); up.upgrade(spec); };
    // towers: upgrade before building new; mines: build up to 4 first, then upgrade existing ones.
    // The spot is picked only when buying (the scan is expensive); no spot left → upgrade instead, or skip.
    if (isTower && up) return { cost: up.upgradeCost(), run: doUpgrade };
    if (step === 'mine') {
      const mines = sc.buildings.filter(b => b.alive && b.type === 'mine').length;
      if (mines >= this.B.mineCap && up) return { cost: up.upgradeCost(), run: doUpgrade };
    }
    const plan = sc.build.plan(step, this.player);   // a MAX strategy pays for the highest level the gold covers
    return {
      cost: plan.cost,
      run: () => {
        const spot = this.pickSpot(step);
        if (spot) {
          this.pay(step, plan.cost, 'build', step, plan.level);
          sc.build.construct(step, spot.tx, spot.ty, this.player, plan.level, plan.level >= 3 ? (this.rng() < 0.5 ? 'a' : 'b') : null);
        }
        else if (up && this.player.economy.gold >= up.upgradeCost()) doUpgrade();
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

  // Boss relic pick: first offered relic in priority order.
  chooseRelic(choices) {
    const order = ['kaijuHarvest', 'warEng', 'cryoShatter', 'kineticBarrier', 'orbitalSalvo', 'overclock', 'vanguardLink', 'unstable'];
    return order.find(k => choices.includes(k)) || choices[0];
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
      const fd = p.dist[p.idx(x, y)], maxFd = this.B.coverMaxFd;
      if (fd <= maxFd) cov += 1 + (maxFd - fd) / maxFd;
    }
    return cov;
  }

  // Towers: buildable spots covering the lane the most Keep damage came from (near its mid/outer standing tower), else round-robin.
  // Mines: buildable spots near the Keep that cover the least lane. The route rule is checked on the winner only.
  pickSpot(type) {
    const sc = this.scene, p = sc.pathing, def = CONFIG.buildings[type], T = CONFIG.TILE;
    const isTower = !!def.range;
    const maxLeak = Math.max(...this.leak);
    const lane = maxLeak > 0 ? this.leak.indexOf(maxLeak) : (this.laneRR++ % this.leak.length);
    const laneTowers = CONFIG.map.towers[lane];
    const alive = sc.towers.filter(t => t.alive && t.lane === lane);
    const midAlive = alive.find(t => t.order === 1) || alive[alive.length - 1];
    const anchorDef = midAlive ? { x: midAlive.x / T, y: midAlive.y / T } : laneTowers[Math.min(1, laneTowers.length - 1)];
    const anchor = isTower ? { x: anchorDef.x, y: anchorDef.y } : { x: CONFIG.map.keep.x + CONFIG.map.keep.w / 2, y: CONFIG.map.keep.y + CONFIG.map.keep.h / 2 };
    const frosts = type === 'frost' ? sc.buildings.filter(b => b.alive && b.type === 'frost') : [];
    const cands = [], R = 14;
    const x0 = Math.max(0, Math.floor(anchor.x - 1 - R)), x1 = Math.min(p.W - 1, Math.ceil(anchor.x - 1 + R));
    for (let ty = Math.max(0, Math.floor(anchor.y - 1 - R)); ty <= Math.min(p.H - 1, Math.ceil(anchor.y - 1 + R)); ty++) for (let tx = x0; tx <= x1; tx++) {
      const d = Math.hypot(tx + 1 - anchor.x, ty + 1 - anchor.y);
      if (d > R) continue;
      const c = sc.build.check(type, tx, ty, this.player);
      if (!c.ok && !c.gold) continue;
      const cov = this.coverage(tx, ty, isTower ? def.range : 160);
      let penalty = 0;
      if (frosts.length) {
        const fx = CONFIG.px(tx + 1), fy = CONFIG.px(ty + 1);
        for (const f of frosts) if (Math.hypot(fx - f.x, fy - f.y) < def.range * this.B.frostSpaceMul) penalty += this.B.frostSpacePenalty;
      }
      cands.push({ tx, ty, score: isTower ? cov - d * 0.5 - penalty : -cov - d * 0.3 });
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
    if (this.retreating) return this.threatsWithin(this.B.retreatDashThreat).length && !this.inDanger(this.home().x, this.home().y) ? this.home() : null;
    const d = f && f.alive ? Math.hypot(f.x - h.x, f.y - h.y) : Infinity;
    const at = d > this.B.chargeMinDist && d <= def.range + 40 ? f : this.lineAt(def, near);
    return at && !this.inDanger(at.x, at.y) ? at : null;
  },
  leap(def, near) {
    if (this.retreating) return null;
    const at = this.areaAt(def, near);
    return at && !this.inDanger(at.x, at.y) ? at : null;
  },
  whirlwind(def) {   // a crowd around the warrior, or a boss in reach
    const h = this.hero, r = h.skillRadius(def.radius);
    return this.selfCount(r) >= this.B.clusterMin + 1 || this.near(r).some(e => e.isBoss) ? h : null;
  },
  laststand(def) {   // low and still in the fight, swarmed, or squaring up to a boss
    const B = this.B, h = this.hero, threats = this.threatsWithin(B.standThreat).length;
    return (threats && h.hp < h.maxHp * B.standHp) || threats >= B.clusterMin + 2 ||
      this.near(B.standThreat).some(e => e.isBoss && e.target === h) ? h : null;
  },
  warcry(def) {
    const h = this.hero, n = this.selfCount(h.skillRadius(def.radius));
    return n >= this.B.clusterMin + 1 || (n && h.hp < h.maxHp * this.B.warcryHp) ? h : null;
  },
  riposte() {
    const B = this.B;
    return this.threatsWithin(B.riposteThreat).length >= B.riposteMin || this.near(B.riposteBossRange).some(e => e.isBoss) ? this.hero : null;
  },
  banner(def, near) { return this.areaAt(def, near, this.B.clusterMin + 1); },
  // mage
  freeze(def, near) { return this.areaAt(def, near); },
  meteor(def, near) { return this.leadCluster(def, near, this.B.clusterMin + 1, this.B.meteorLead); },
  golem(def, near) { return this.areaAt(def, near, this.B.clusterMin + 1); },
  lightning(def, near) {
    const h = this.hero, f = this.focus;
    if (f && f.alive && f.edgeDist(h.x, h.y) <= def.range) return f;
    return near.find(e => e.edgeDist(h.x, h.y) <= def.range) || null;
  },
  pool(def, near) { return this.leadCluster(def, near, this.B.clusterMin, this.B.zoneLead); },
  gravity(def, near) { return this.leadCluster(def, near, this.B.clusterMin + 1, this.B.zoneLead); },
  polymorph(def, near) {
    const h = this.hero, boss = near.find(e => (e.isBoss || (e.elite && e.elite.lt)) && Math.hypot(e.x - h.x, e.y - h.y) <= def.range);
    if (boss) return boss;
    return this.areaAt(def, near, this.B.clusterMin + 1);
  },
  // archer
  volley(def, near) { return this.lineAt(def, near); },
  rain(def, near) { return this.leadCluster(def, near, this.B.clusterMin, this.B.zoneLead); },
  trap(def, near) {
    const h = this.hero, p = this.scene.pathing;
    let f = this.focus;
    if (!f || !f.alive || Math.hypot(f.x - h.x, f.y - h.y) > def.range) {
      f = null;
      let bestFd = Infinity;
      for (const e of near) {
        if (Math.hypot(e.x - h.x, e.y - h.y) > def.range) continue;
        const fd = p.flowDistAt(e.x, e.y);
        if (fd < bestFd) { bestFd = fd; f = e; }
      }
    }
    if (!f) return null;
    const lead = this.B.trapLead;
    return { x: f.x + (f.vx || 0) * lead, y: f.y + (f.vy || 0) * lead };   // in the path of the lead enemy
  },
  mark(def, near) {
    const h = this.hero;
    let best = null, bestScore = -Infinity;
    for (const e of near) {
      if (e.edgeDist(h.x, h.y) > def.range) continue;
      const unmarked = !(e.status && e.status.markT > 0);
      const score = (e.isBoss ? 1e6 : e.elite && e.elite.lt ? 1e5 : 0) + (unmarked ? 1e4 : 0) + e.maxHp;
      if (score > bestScore) { bestScore = score; best = e; }
    }
    return best;
  },
  rapid(def) { const h = this.hero; return this.near(h.def.range).length ? h : null; },
  mirror(def) {   // a fight worth doubling: a pack in range or a boss
    const h = this.hero, list = this.near(h.def.range);
    return list.length >= this.B.clusterMin || list.some(e => e.isBoss) ? h : null;
  },
  net(def, near) {   // the nearest threat, else a pack in front (the recoil keeps the archer at range)
    const t = this.threatsWithin(this.B.netThreat);
    return t.length ? t[0] : this.retreating ? null : this.lineAt(def, near);
  },
  // engineer
  turret(def, near) {
    const h = this.hero, f = this.focus;
    const at = (f && f.alive && Math.hypot(f.x - h.x, f.y - h.y) <= def.range) ? f : near[0];
    if (!at) return null;
    const dx = h.x - at.x, dy = h.y - at.y, l = Math.hypot(dx, dy) || 1;
    return { x: at.x + dx / l * 80, y: at.y + dy / l * 80 };
  },
  overdrive(def) {
    const h = this.hero, r = h.skillRadius(def.radius);
    const hasDamagedBuild = this.scene.buildings.some(b => b.alive && b.edgeDist(h.x, h.y) <= r && (b.hp < b.maxHp * 0.9 || this.near(def.radius + 200).length > 0));
    return hasDamagedBuild || h.hp < h.maxHp * 0.7 || this.selfCount(r) >= this.B.clusterMin ? h : null;
  },
  emp(def, near) { return this.areaAt(def, near); },
  barricade(def, near) { return this.leadCluster(def, near, this.B.clusterMin, this.B.zoneLead); },
  magnet(def, near) {
    const t = this.threatsWithin(this.B.netThreat);
    return t.length ? t[0] : this.retreating ? null : this.lineAt(def, near);
  },
  mechbay() {
    const damaged = this.scene.buildings.some(b => b.alive && b.hp < b.maxHp * 0.8) || this.scene.towers.some(t => t.alive && t.hp < t.maxHp * 0.8);
    return damaged || this.near(500).length >= this.B.clusterMin || this.near(700).some(e => e.isBoss) ? this.hero : null;
  },
  orbitalBeam(def, near) { return this.leadCluster(def, near, this.B.clusterMin, this.B.zoneLead); },
};

SimBot.dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
