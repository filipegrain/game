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
    this.detourSide = 0;     // ±1: the side it is walking round a boss ground hazard on
    this.crossing = false;   // walking through a ground hazard there is no way round
    this.lane = null;        // co-op: the lane this bot holds (laneAssignment)
    this.focus = null;
    this.laneRR = player.id % Math.max(1, CONFIG.map.spawns.length);
    this.leak = CONFIG.map.spawns.map(() => 0);   // Keep damage taken per origin lane (the map's lane count)
    this.keepOwed = 0;       // 'keep' steps skipped while the next Keep level was wave-locked, bought once it unlocks
    this.itemBuild = CONFIG.sim.itemBuilds[player.heroKey];
    this.relicBuild = CONFIG.sim.relicBuilds[player.heroKey] || [];
    this.ranged = this.hero.def.range > this.B.meleeRange;
    this.rng = mulberry32((seed ^ 0x5bd1e995) >>> 0);
    this._lastHpFrac = 1;
    const onKeepHit = (lane, dmg) => this.onKeepDamage(lane, dmg);
    scene.events.on('keepHit', onKeepHit);
    scene.events.once('shutdown', () => scene.events.off('keepHit', onKeepHit));
  }

  onKeepDamage(lane, dmg) { if (lane != null) this.leak[lane] += dmg; }

  update(dt) {
    this.spendT -= dt;
    if (this.spendT <= 0) { this.spendT = 0.5; this.spend(); }
    const h = this.hero;
    // Skip every interval after wave 1 (same gold the top bar pays) so runs are not `clearDelay` s of waiting per wave. In
    // co-op WaveManager.skip refuses, so co-op runs wait out each interval like the players do.
    if (CONFIG.sim.bot.skipsIntervals && this.scene.waves.wave >= 1) this.scene.waves.skip();
    if (!h.alive) { this._lastHpFrac = 1; return; }
    const hpFrac = h.hp / h.maxHp;
    const bigHit = !this.idle && (this._lastHpFrac - hpFrac >= this.B.bigHitHpDrop || (hpFrac < this.B.retreatHp && !this.retreating));
    this._lastHpFrac = hpFrac;
    if (!this.idle && this.inBurstDanger(h.x, h.y)) this.dodgeTelegraph();
    this.thinkT -= dt;
    if (this.thinkT <= 0 || bigHit) { this.thinkT = this.B.thinkEvery; this.think(); }
    if (!this.idle) {
      this.skillT -= dt;
      if (this.skillT <= 0) { this.skillT = this.B.skillEvery; this.useSkills(); }
    }
  }

  // ================================================================ movement
  home() { return this.scene.keep.front; }

  // The native jetpack is escape-only for bots: ready, grounded, not stunned or mid kit motion.
  canJetpack() { const h = this.hero; return h.alive && h.jetT <= 0 && h.jetCd <= 0 && !h.kit.motion && !h.stunned; }
  jetToward(x, y) {
    const h = this.hero;
    h.facing = Math.atan2(y - h.y, x - h.x);
    return h.commandJetpack();
  }

  dodgeTelegraph() {
    const h = this.hero, B = this.B, o = h.order;
    if (h.flying) return;
    const dodging = o && o.type === 'move' && o === this.dodgeTo;
    if (dodging && !this.inDanger(o.x, o.y)) return;   // already walking to a safe spot
    const spot = this.escapeSpot(), d = SimBot.dist(h, spot);
    const tLeft = this.minTelegraphTime(h.x, h.y);
    const walkTime = d / Math.max(B.jetMinWalkSpeed, h.moveSpeed);
    const tooSlow = walkTime > tLeft * B.jetTooSlowFrac;
    if (this.canJetpack() && (d > B.jetDodgeDist || tooSlow)) { this.jetToward(spot.x, spot.y); this.dodgeTo = null; return; }
    if (!(dodging && SimBot.dist(o, spot) < B.telegraphReorder)) { h.commandMove(spot.x, spot.y); this.dodgeTo = h.order; }
  }

  think() {
    const h = this.hero, sc = this.scene, B = this.B;
    const frac = h.hp / h.maxHp;
    const home = this.home();
    const dist = SimBot.dist;
    // Only the walk `detour` chose may cross a hazard, never a dodge; detour sets the flag again while that walk goes on.
    const crossing = this.crossing && h.order && h.order.type === 'move' && h.order !== this.dodgeTo;
    this.crossing = false;
    this.homeT = this.retreating && dist(h, home) <= B.homeRadius ? this.homeT + B.thinkEvery : 0;
    const rested = frac >= B.resumeHp || (this.homeT >= B.retreatWait && frac >= B.retreatReady);
    if (this.retreating && rested) this.retreating = false;
    if (!this.retreating && frac < B.retreatHp && !this.idle) this.retreating = true;

    if (this.idle) {
      if (dist(h, home) > 160 && (!h.order || h.order.type !== 'move')) h.commandMove(home.x, home.y);
      return;
    }

    // step out of an impending boss telegraph / explosive hazard (burst danger) immediately
    if (this.inBurstDanger(h.x, h.y)) {
      this.dodgeTelegraph();
      return;
    }
    if (this.retreating) {
      const d = dist(h, home);
      if (!h.flying && d > B.homeRadius) {
        if (this.canJetpack() && d > B.jetRetreatDist) this.jetToward(home.x, home.y);
        else if (!h.order || h.order.type !== 'move') h.commandMove(home.x, home.y);
      }
      return;
    }
    // persistent ground hazard (vortex/puddle/crater): step clear when not mid-windup, unless crossing it is the only way
    if (!crossing && h.windupT <= 0 && this.inGroundHazard(h.x, h.y)) {
      this.dodgeTelegraph();
      return;
    }

    // Map events: the nearest living hero contests a supply capsule; a Golden Carrier is every bot's focus.
    const ev = this.mapEvent();
    if (ev && ev.type === 'supply' && this.contestSupply(ev)) return;
    const carrier = ev && ev.type === 'carrier' && ev.unit && ev.unit.alive ? ev.unit : null;

    // Co-op: each bot holds its own lane, away from the human players' lanes, and every bot groups up on a living
    // boss (coopFocus). Solo: the most threatening enemy anywhere (soloFocus).
    const p = sc.pathing, coop = sc.coop;
    const lanes = coop ? SimBot.laneAssignment(sc) : null;
    this.lane = lanes ? lanes.bots.get(this.player) : null;
    const focus = carrier || (coop ? this.coopFocus(this.lane, lanes.human) : this.soloFocus());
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

    // Sereia do Capiroto: if its bio-armor is active because of living summons, kill its summons first to trigger VÍNCULO QUEBRADO.
    let effectiveFocus = focus;
    if (focus.isBoss && focus.hasBioArmor && focus.hasBioArmor()) {
      let bestSum = null, bestSD = Infinity;
      for (const e of sc.enemies) {
        if (!e.alive || e.summoner !== focus) continue;
        const sd = dist(h, e);
        if (sd < bestSD) { bestSD = sd; bestSum = e; }
      }
      if (bestSum) effectiveFocus = bestSum;
    }

    // Melee cooldown weaving: avoid facetanking lethal bosses between skill windows while HP < meleeWeaveHp and boss isn't exposed.
    if (!this.ranged && effectiveFocus.isBoss && !(effectiveFocus.exposedT > 0) && frac < B.meleeWeaveHp && !(h.kit.spinT > 0)) {
      const dBoss = effectiveFocus.edgeDist(h.x, h.y) - h.radius;
      const skillsDown = SKILL_KEYS.every(k => h.cooldowns[k] > B.meleeWeaveSkillCd);
      if (skillsDown && dBoss <= effectiveFocus.radius + B.meleeWeaveRange) {
        const back = this.awayFrom([effectiveFocus], B.meleeWeaveBack);
        if (this.canJetpack() && frac < B.meleeWeaveJetHp) this.jetToward(back.x, back.y);
        else h.commandMove(back.x, back.y);
        return;
      }
    }

    // Flanking behind Sinistro (rear weak point) or Tubatouro (frontal armor).
    // Front armor turns with the boss to face its target, so the hero it is fighting can't get behind it: that one just attacks.
    const facesMe = effectiveFocus.isBoss && effectiveFocus.exposedDir == null && effectiveFocus.target === h && !effectiveFocus.stunned;
    const weak = effectiveFocus.isBoss && !facesMe ? effectiveFocus.weakSide() : null;
    if (weak) {
      const dBoss = dist(h, effectiveFocus);
      if (dBoss <= h.stats.acquireRange + B.engageMargin + B.flankRangePad) {
        const rearA = weak.dir;
        const srcA = Math.atan2(h.y - effectiveFocus.y, h.x - effectiveFocus.x);
        if (Math.abs(Combat.angleDiff(srcA, rearA)) > weak.arc * B.flankArcFrac) {
          const standDist = this.ranged
            ? Math.min(h.def.range * B.flankRangedRangeMul, effectiveFocus.radius + B.flankRangedPad)
            : Math.max(effectiveFocus.radius + h.radius + B.flankMeleePad, B.flankMeleeMinDist);
          const fx = effectiveFocus.x + Math.cos(rearA) * standDist;
          const fy = effectiveFocus.y + Math.sin(rearA) * standDist;
          const safe = sc.pathing.nearestWalkable(fx, fy, h.radius, h.ghost);
          if (!this.inBurstDanger(safe.x, safe.y) && dist(h, safe) > B.flankSafeMinDist) {
            const o = h.order;
            if (!(o && o.type === 'move' && dist(o, safe) < B.flankOrderTol)) h.commandMove(safe.x, safe.y);
            return;
          }
        }
      }
    }

    const t = h.autoTarget;
    // a leftover move order (a retreat or dodge) keeps the hero walking, not fighting, even with a target in range
    const engaged = h.windupT > 0 || (h.order && h.order.type === 'attack' && h.order.target.alive) ||
      (t && t.alive && t.edgeDist(h.x, h.y) <= h.stats.acquireRange && !(h.order && h.order.type === 'move'));
    // override a local fight only if the focus is much closer to the Keep, or to join the others on the boss
    const override = engaged && t && t.alive && (effectiveFocus !== focus ? t !== effectiveFocus : (coop && focus.isBoss ? t !== focus : p.flowDistAt(t.x, t.y) - fd > 12));
    if (engaged && !override) return;

    const dF = dist(h, effectiveFocus), o = h.order;
    const reach = h.stats.acquireRange + B.engageMargin;
    if ((coop && effectiveFocus.isBoss || effectiveFocus !== focus) && dF <= reach) {
      if (!(o && o.type === 'attack' && o.target === effectiveFocus)) h.commandAttack(effectiveFocus);
      return;
    }
    if (dF > reach) {
      // travel (ignoring enemies on the way) toward the threat, round the ground hazards in between
      const via = this.detour(effectiveFocus);
      if (via) h.commandMove(via.x, via.y);
      else if (!(o && o.type === 'move' && dist(o, effectiveFocus) < 120)) h.commandMove(effectiveFocus.x, effectiveFocus.y);
    } else if (!(o && o.type === 'amove' && dist(o, effectiveFocus) < 120)) {
      h.commandAttackMove(effectiveFocus.x, effectiveFocus.y);
    }
  }

  // The next step round a boss ground hazard lying ahead on the way to `to`, or null to walk straight: nothing is in the
  // way, or neither side is open (`crossing`: walk through it, instead of stepping in and back out for ever).
  detour(to) {
    const h = this.hero, B = this.B, pad = h.radius + B.dodgePad;
    const dT = SimBot.dist(h, to), aT = Math.atan2(to.y - h.y, to.x - h.x), ahead = Math.min(dT, B.detourLook);
    let zone = null, zd = Infinity;
    for (const z of this.scene.zoneEffects || []) {
      if (!z.bossHazard) continue;
      const dx = z.x - h.x, dy = z.y - h.y, along = dx * Math.cos(aT) + dy * Math.sin(aT);
      const off = Math.hypot(dx - Math.cos(aT) * Phaser.Math.Clamp(along, 0, ahead), dy - Math.sin(aT) * Phaser.Math.Clamp(along, 0, ahead));
      if (along > 0 && off <= z.r + pad && along < zd) { zd = along; zone = z; }
    }
    if (!zone) { this.detourSide = 0; return null; }
    const d = SimBot.dist(h, zone) || 1, aZ = Math.atan2(zone.y - h.y, zone.x - h.x);
    const turn = Math.asin(Math.min(1, (zone.r + pad) / d)) + B.detourTurn;   // just past the tangent
    const first = this.detourSide || (Combat.angleDiff(aT, aZ) >= 0 ? -1 : 1);   // the shorter way round
    for (const side of [first, -first]) {
      const a = aZ + side * turn, x = h.x + Math.cos(a) * B.detourStep, y = h.y + Math.sin(a) * B.detourStep;
      if (!this.isSafeStep(x, y)) continue;
      this.detourSide = side;
      return { x, y };
    }
    this.crossing = true;
    return null;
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
      if (!focus || d < fd) { fd = d; focus = e; }   // an enemy on a blocked tile has distance Infinity and still counts
      if (e.lane === lane && (!own || d < ownFd)) { ownFd = d; own = e; }
    }
    if (own && fd > ownFd - B.focusStick) { focus = own; fd = ownFd; }
    // A boss already fighting the hero outranks regular enemies, so one that chased a hero off the lane is not left alive.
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

  // The active map event (MapEvents), or null.
  mapEvent() {
    const me = this.scene.mapEvents;
    return me && me.current ? me.current() : null;
  }

  // The nearest living hero to a supply capsule walks in and holds the zone; other heroes fight as usual. A retreating
  // bot is not coming, so it doesn't count.
  contestSupply(a) {
    const h = this.hero;
    let best = h, bd = Math.hypot(h.x - a.x, h.y - a.y);
    for (const o of this.scene.heroes) {
      if (!o.alive || o === h || (o.player.bot && o.player.bot.retreating)) continue;
      const d = Math.hypot(o.x - a.x, o.y - a.y);
      if (d < bd) { bd = d; best = o; }
    }
    if (best !== h) return false;
    const B = CONFIG.sim.bot;
    if (bd > Math.max(B.supplyStopMin, a.r * B.supplyStopFrac)) {
      const o = h.order;
      if (!(o && o.type === 'move' && Math.hypot(o.x - a.x, o.y - a.y) < B.supplyMoveTol)) h.commandMove(a.x, a.y);
    }
    return true;
  }

  // ================================================================ co-op lanes
  // Co-op focus: a living boss first (every bot picks the same one, the oldest, so they fight it together), unless an
  // enemy of the bot's own lane is breaking a structure or nearing the Keep; else the enemy of its lane closest to the
  // Keep; while that lane is still spawning, nothing (hold the lane); once it is clear, the most threatening enemy of
  // another lane. A human's lane counts only when that enemy nears the Keep, until the whole wave has spawned: then the
  // bots go after whatever is left, wherever it is.
  // human: the lanes the human players are in (laneAssignment).
  // Co-op focus (Lane Guardian rule):
  // - Hold this bot's assigned lane while it has enemies threatening its coastal battery (unless the wave is the final
  //   boss alone or the boss is already nearing the Keep / attacking a structure).
  // - Once the lane is clear or safe far out, group on the oldest living boss; else help another bot's lane.
  coopFocus(lane, human) {
    const sc = this.scene, p = sc.pathing, B = this.B;
    let own = null, ownFd = Infinity, help = null, helpFd = Infinity, boss = null, bossUrgent = false, ownUrgent = false;
    let laneTowerFd = Infinity;
    const spawning = sc.waves.queues.some(q => q.items.length);
    for (const tw of sc.towers) {
      if (tw.alive && tw.lane === lane) laneTowerFd = Math.min(laneTowerFd, p.flowDistAt(tw.x, tw.y));
    }
    const ownThreatCut = Number.isFinite(laneTowerFd) ? laneTowerFd + B.laneOwnThreatPad : B.bossKeepFd + B.laneNoTowerThreatPad;
    for (const e of sc.enemies) {
      if (!e.alive) continue;
      const d = p.flowDistAt(e.x, e.y);
      if (e.isBoss) {
        const u = !!(e.def.final || (e.target && e.target.isStructure) || d <= B.bossKeepFd + B.laneBossUrgentNear);
        if (!boss || (u && !bossUrgent) || (u === bossUrgent && d < p.flowDistAt(boss.x, boss.y))) {
          boss = e;
          bossUrgent = u;
        }
        continue;
      }
      if (e.lane === lane) {
        // Prioritize sappers/lieutenants threatening this lane's structures
        const effD = (e.def.structureBreaker || (e.elite && e.elite.lt)) ? d - B.laneLtLead : d;
        if (!own || effD < ownFd) { ownFd = effD; own = e; }
        if (d <= ownThreatCut || (e.target && e.target.isStructure) || e.def.structureBreaker) ownUrgent = true;
        continue;
      }
      if (spawning && human.has(e.lane) && d > B.helpHumanFd) continue;
      const effD = e.def.structureBreaker ? d - B.laneBreakerLead : d;
      if (!help || effD < helpFd) { helpFd = effD; help = e; }
    }
    if (boss && (bossUrgent || !ownUrgent)) return boss;
    if (own) return own;
    const q = sc.waves.queues[lane];
    if (q && q.items.length) return null;
    if (boss) return boss;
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
    // All-bot runs (the balance sim): no human can move between lanes, so the assignment never changes.
    if (!scene.players.some(p => !p.bot)) {
      return scene.players._allBotLanes || (scene.players._allBotLanes = SimBot.computeLaneAssignment(scene));
    }
    return SimBot.computeLaneAssignment(scene);
  }
  static computeLaneAssignment(scene) {
    const n = CONFIG.map.spawns.length, human = new Set(), bots = new Map();
    for (const pl of scene.players) if (!pl.bot) { const l = SimBot.heroLane(scene, pl); if (l != null) human.add(l); }
    const order = [...Array(n).keys()].sort((a, b) => Math.abs(a - (n - 1) / 2) - Math.abs(b - (n - 1) / 2) || a - b);
    const free = order.filter(l => !human.has(l)), pool = free.length ? free : order;
    let k = 0;
    for (const pl of scene.players) if (pl.bot) bots.set(pl, pool[k++ % pool.length]);
    return { human, bots };
  }

  // The lane a player's hero is in (Pathing.laneDistances); none near the Keep or until one lane is clearly the nearest.
  // Sticky (scene.laneGuess): it switches only when another lane is clearly nearer, and a dead hero keeps it.
  static heroLane(scene, pl) {
    const h = pl.hero, k = scene.keep, B = CONFIG.sim.bot, guess = scene.laneGuess;
    const cur = guess.has(pl) ? guess.get(pl) : null;
    if (!h.alive) return cur;
    if (Math.hypot(h.x - k.x, h.y - k.y) < B.laneKeepRadius) { guess.set(pl, null); return null; }
    const ds = scene.pathing.laneDistances(h.x, h.y), best = ds.indexOf(Math.min(...ds));
    const rival = cur == null ? Math.min(...ds.filter((d, l) => l !== best)) : ds[cur];
    const lane = ds[best] < rival * B.laneSwitch ? best : cur;
    guess.set(pl, lane);
    return lane;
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
    if (this.canJetpack() && threats.some(e => !e.def.ranged && e.edgeDist(h.x, h.y) - h.radius <= B.jetKiteGap)) {
      const far = this.awayFrom(threats, B.jetKiteDist);   // a melee threat is too close to walk away from
      this.jetToward(far.x, far.y);
      return true;
    }
    const spot = this.awayFrom(threats, B.kiteStep);
    h.commandMove(spot.x, spot.y);
    return true;
  }

  // ================================================================ skills
  near(range) {
    const h = this.hero;
    return Combat.enemiesWithin(h.x, h.y, range);
  }

  // Best circle of `radius` centred on an enemy within `range` of (cx, cy).
  // Pre-filters by squared distance so dense waves outside cast range never enter the inner loop.
  cluster(list, cx, cy, range, radius) {
    let best = { count: 0, boss: false, x: 0, y: 0 };
    const r2 = radius * radius, rng2 = range * range, outer2 = (range + radius) * (range + radius);
    const pts = [];
    for (let i = 0; i < list.length; i++) {
      const e = list[i], dx = e.x - cx, dy = e.y - cy, d2 = dx * dx + dy * dy;
      if (d2 <= outer2) pts.push({ x: e.x, y: e.y, isBoss: e.isBoss, ok: d2 <= rng2 });
    }
    for (let i = 0; i < pts.length; i++) {
      const c = pts[i];
      if (!c.ok) continue;
      let n = 0, boss = false, sx = 0, sy = 0;
      for (let j = 0; j < pts.length; j++) {
        const e = pts[j], dx = e.x - c.x, dy = e.y - c.y;
        if (dx * dx + dy * dy <= r2) { n++; sx += e.x; sy += e.y; if (e.isBoss) boss = true; }
      }
      if (n > best.count || (boss && !best.boss)) best = { count: n, boss, x: sx / n, y: sy / n };
    }
    return best;
  }

  ready(k) { return this.hero.cooldowns[k] <= 0; }

  useSkills() {
    const h = this.hero, B = this.B;
    if (!h.alive || h.flying || h.kit.busy || h.stunned) return;
    const burstDanger = this.inBurstDanger(h.x, h.y);
    const near = this.near(B.scanRange);
    if (!near.length && !burstDanger) return;

    const trySkill = (k, targetPt) => {
      if (!targetPt) return false;
      const def = h.skillDef(k);
      const p = targetPt === h || def.aim === 'target' ? targetPt : this.scatter(targetPt);
      if (h.tryCast(k, p.x, p.y)) {
        if (this.retreating || burstDanger) {
          const dest = burstDanger ? this.escapeSpot() : this.home();
          if (SimBot.dist(h, dest) > B.homeRadius * 0.6) h.commandMove(dest.x, dest.y);
        }
        return true;
      }
      return false;
    };

    // Priority 0: while dodging an impending burst telegraph, allow escape movement skills (charge) to a safe spot.
    if (burstDanger) {
      const safe = this.escapeSpot();
      if (!this.inBurstDanger(safe.x, safe.y)) {
        for (const k of SKILL_KEYS) {
          if (!this.ready(k)) continue;
          const id = h.skillIds[k];
          if (id === 'charge' && trySkill(k, safe)) return;
        }
      }
      return;   // otherwise let the hero finish walking out of burst danger (persistent ground zones DO NOT block skills)
    }

    // Priority 1: interrupt Sereia do Capiroto's summon channel with any ready stun/freeze skill in range.
    const channelBoss = near.find(e => e.isBoss && e.channelingSummon);
    if (channelBoss && !this.retreating) {
      for (const id of B.channelInterruptOrder) {
        const k = SKILL_KEYS.find(sk => h.skillIds[sk] === id && this.ready(sk));
        if (!k) continue;
        const def = h.skillDef(k);
        if (SimBot.dist(h, channelBoss) <= def.range + B.channelInterruptPad && trySkill(k, channelBoss)) return;
      }
    }

    // Priority 2: cast ready skills in combo/amplifier order (setup/vuln/slow before impact/burst).
    const priority = B.castPriority;
    const ordered = SKILL_KEYS.slice().sort((a, b) => (priority[h.skillIds[a]] || B.castPriorityDefault) - (priority[h.skillIds[b]] || B.castPriorityDefault));
    for (const k of ordered) {
      if (!this.ready(k)) continue;
      const id = h.skillIds[k];
      if (this.retreating && id !== 'charge') continue;
      const rule = SimBot.SKILL_AI[id];
      const def = h.skillDef(k);
      const at = rule && rule.call(this, def, near);
      if (!at) continue;
      // Don't charge directly into an impending burst telegraph.
      if (id === 'charge' && this.inBurstDanger(at.x, at.y)) continue;
      if (trySkill(k, at)) return;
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

  // Impending burst danger (boss telegraphs + explosive elite hazards) that demands immediate evasion.
  inBurstDanger(x, y) {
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

  // Persistent ground hazards (vortex/puddles/craters): avoid standing in them, but never block skills.
  inGroundHazard(x, y) {
    const pad = this.hero.radius + this.B.dodgePad;
    if (this.scene.zoneEffects) {
      for (const z of this.scene.zoneEffects) {
        if (z.bossHazard && Math.hypot(x - z.x, y - z.y) <= z.r + pad * 0.5) return true;
      }
    }
    return false;
  }

  // Shortest remaining time (s) until any impending burst telegraph hits (x, y); Infinity if none.
  minTelegraphTime(x, y) {
    const pad = this.hero.radius + this.B.dodgePad;
    let best = Infinity;
    for (const e of this.scene.enemies) {
      if (e.alive && e.isBoss && e.dangerTimeAt) {
        const t = e.dangerTimeAt(x, y, pad);
        if (t < best) best = t;
      }
    }
    if (this.scene.hazards) {
      for (const z of this.scene.hazards) {
        if (Math.hypot(x - z.x, y - z.y) <= z.r + pad) best = Math.min(best, this.B.hazardFallbackTime);
      }
    }
    return best;
  }

  // Would the hero's body at (x, y) be hit by a pending boss telegraph, explosive hazard, or boss ground zone?
  inDanger(x, y) {
    return this.inBurstDanger(x, y) || this.inGroundHazard(x, y);
  }

  // The nearest spot in a straight walkable line clear of every pending telegraph (rings of B.dodgeRings px, slightly toward the Keep);
  // if a safeZone storm/pulse is active, prioritize running into its nearest safe pocket; none in reach: straight away.
  escapeSpot() {
    const h = this.hero, B = this.B, home = this.home();
    // Prefer an active safe pocket if one is nearby
    let bestPocket = null, bestPD = Infinity;
    for (const e of this.scene.enemies) {
      if (!e.alive || !e.isBoss || !e.safePockets) continue;
      for (const p of e.safePockets()) {
        const d = Math.hypot(p.x - h.x, p.y - h.y);
        if (d < bestPD && !this.scene.pathing.circleBlocked(p.x, p.y, h.radius, h.ghost)) { bestPD = d; bestPocket = p; }
      }
    }
    if (bestPocket && bestPD <= B.safePocketRange) return { x: bestPocket.x, y: bestPocket.y };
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
    const sc = this.scene, specChoice = this.strat.spec === 'b' ? 'b' : 'a';
    for (const b of sc.buildings) if (b.alive && b.needsSpec) sc.build.specialize(b, specChoice);
    // A 'keep' step hit while the next Keep level is wave-locked is owed: bought first once it unlocks.
    const k = sc.keep;
    if (this.keepOwed && k.canUpgrade) {
      const act = this.resolve('keep');
      if (this.player.economy.gold < act.cost) return;
      act.run();
      this.keepOwed--;
    }
    for (let guard = 0; guard < 20; guard++) {
      const step = this.currentStep();
      if (step === 'keep' && !k.canUpgrade) { this.keepOwed = Math.min(this.keepOwed + 1, 1); this.advance(); continue; }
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
    const isTower = !!CONFIG.buildings[step].range;
    const up = this.upgradable(step);
    const specChoice = this.strat.spec === 'b' ? 'b' : 'a';   // strategy picks the level-3 specialization (no per-seed coin flip)
    const spec = up && up.level === 2 ? specChoice : null;
    const doUpgrade = () => { this.pay(step, up.upgradeCost(), 'upgrade', step, up.level + 1); up.upgrade(spec); };
    // towers: upgrade before building new; mines: build up to 4 first, then upgrade existing ones.
    // The spot is picked only when buying (the scan is expensive); no spot left → upgrade instead, or skip.
    if (isTower && up) return { cost: up.upgradeCost(), run: doUpgrade };
    if (step === 'mine') {
      const mines = sc.buildings.filter(b => b.alive && b.type === 'mine').length;
      if (mines >= this.B.mineCap) return up ? { cost: up.upgradeCost(), run: doUpgrade } : null;
    }
    const plan = sc.build.plan(step, this.player);   // a MAX strategy pays for the highest level the gold covers
    return {
      cost: plan.cost,
      run: () => {
        const spot = this.pickSpot(step);
        if (spot) {
          this.pay(step, plan.cost, 'build', step, plan.level);
          sc.build.construct(step, spot.tx, spot.ty, this.player, plan.level, plan.level >= 3 ? specChoice : null);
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

  // Level-up item pick: use free rerolls from Golden Carrier if no strong pick or synergy completion is offered;
  // otherwise prioritize completing a Synergy (both req items >= 2), then the hero's priority list.
  chooseItem(choices) {
    const picks = this.player.picks;
    const completesSynergy = (k) => !!(picks && picks.synergyHint(k)?.ready);
    const synPick = choices.find(completesSynergy);
    if (synPick) return synPick;
    if (picks && picks.freeRerolls > 0) {
      const top3 = this.itemBuild.slice(0, 3);
      if (!choices.some(k => top3.includes(k))) {
        picks.reroll();
        if (picks.choices && picks.choices.length) choices = picks.choices;
      }
    }
    const synPick2 = choices.find(completesSynergy);
    if (synPick2) return synPick2;
    return this.itemBuild.find(k => choices.includes(k)) || choices[0];
  }

  // Boss relic pick: first offered relic in this hero's priority list, else the first offered.
  chooseRelic(choices) {
    return this.relicBuild.find(k => choices.includes(k)) || choices[0];
  }

  // Ascension pick: rush Tier III on the hero's core skills first (power spike), then balance the rest.
  chooseAscension(choices) {
    const core = this.B.coreSkills[this.player.heroKey] || [];
    for (const id of core) {
      const k = choices.find(ck => this.hero.skillIds[ck] === id);
      if (k && (this.hero.skillTiers[k] || 0) < CONFIG.heroCommon.ascensionMax) return k;
    }
    let best = choices[0];
    for (const k of choices) if ((this.hero.skillTiers[k] || 0) < (this.hero.skillTiers[best] || 0)) best = k;
    return best;
  }

  // ================================================================ tower placement
  // Coverage of lane (road) tiles within `range` px of a footprint at (tx, ty), weighted toward the Keep.
  // Cached per `range` on `scene.pathing` (rebuilt with each match) because base terrain and Keep distance never change during a match.
  coverage(tx, ty, range) {
    const sc = this.scene, p = this.scene.pathing, W = p.W, H = p.H;
    const caches = p._covCache || (p._covCache = new Map());
    let grid = caches.get(range);
    if (!grid) { grid = new Float32Array(W * H).fill(-1); caches.set(range, grid); }
    const idx = ty * W + tx;
    if (grid[idx] >= 0) return grid[idx];
    const T = CONFIG.TILE, rt = Math.ceil(range / T), fp = CONFIG.buildings.footprint;
    const maxFd = this.B.coverMaxFd, r2 = range * range;
    const cx = CONFIG.px(tx + fp / 2), cy = CONFIG.px(ty + fp / 2);
    const baseDist = p.freeDist;
    let cov = 0;
    for (let y = ty - rt; y <= ty + rt; y++) {
      for (let x = tx - rt; x <= tx + rt; x++) {
        if (!p.isPath(x, y)) continue;
        const dx = x * T + T / 2 - cx, dy = y * T + T / 2 - cy;
        if (dx * dx + dy * dy > r2) continue;
        const fd = baseDist[y * W + x];
        if (fd <= maxFd) cov += 1 + (maxFd - fd) / maxFd;
      }
    }
    grid[idx] = cov;
    return cov;
  }

  // Towers: reinforce the most vulnerable lane (fallen coastal batteries, damaged front battery, fewest built towers),
  // breaking ties round-robin from the bot's seat. Works in sim, lobby bots, and online server alike (no SimRecorder dependency).
  // Mines: buildable spots near the Keep that cover the least lane. The route rule is checked on the winner only.
  pickSpot(type) {
    const sc = this.scene, p = sc.pathing, def = CONFIG.buildings[type], T = CONFIG.TILE;
    const isTower = !!def.range;
    let lane = this.laneRR++ % this.leak.length;
    if (isTower) {
      const nLanes = this.leak.length;
      const startL = lane;
      let bestScore = -Infinity;
      for (let off = 0; off < nLanes; off++) {
        const l = (startL + off) % nLanes;
        const maxTw = CONFIG.map.towers[l].length;
        const aliveTw = sc.towers.filter(t => t.alive && t.lane === l);
        const fallen = maxTw - aliveTw.length;
        const minHpFrac = aliveTw.length ? Math.min(...aliveTw.map(t => t.hp / t.maxHp)) : 0;
        const leakBonus = this.leak[l] > 0 ? Math.min(this.B.towerLeakMax, this.leak[l] / this.B.towerLeakDiv) : 0;
        const score = fallen * this.B.towerFallenWeight + (1 - minHpFrac) * this.B.towerHpWeight + leakBonus;
        if (score > bestScore + this.B.towerScoreEps) { bestScore = score; lane = l; }
      }
    }
    const laneTowers = CONFIG.map.towers[lane];
    const alive = sc.towers.filter(t => t.alive && t.lane === lane);
    const midAlive = alive.find(t => t.order === 1) || alive[alive.length - 1];
    const anchorDef = midAlive ? { x: midAlive.x / T, y: midAlive.y / T } : laneTowers[Math.min(1, laneTowers.length - 1)];
    const anchor = isTower ? { x: anchorDef.x, y: anchorDef.y } : { x: CONFIG.map.keep.x + CONFIG.map.keep.w / 2, y: CONFIG.map.keep.y + CONFIG.map.keep.h / 2 };
    const frosts = type === 'frost' ? sc.buildings.filter(b => b.alive && b.type === 'frost') : [];
    const cands = [], R = this.B.placeRadius, planCost = sc.build.plan(type, this.player).cost;
    const x0 = Math.max(0, Math.floor(anchor.x - 1 - R)), x1 = Math.min(p.W - 1, Math.ceil(anchor.x - 1 + R));
    for (let ty = Math.max(0, Math.floor(anchor.y - 1 - R)); ty <= Math.min(p.H - 1, Math.ceil(anchor.y - 1 + R)); ty++) for (let tx = x0; tx <= x1; tx++) {
      const d = Math.hypot(tx + 1 - anchor.x, ty + 1 - anchor.y);
      if (d > R) continue;
      const c = sc.build.check(type, tx, ty, this.player, planCost);
      if (!c.ok && !c.gold) continue;
      const cov = this.coverage(tx, ty, isTower ? def.range : this.B.mineCoverRange);
      let penalty = 0;
      if (frosts.length) {
        const fx = CONFIG.px(tx + 1), fy = CONFIG.px(ty + 1);
        for (const f of frosts) if (Math.hypot(fx - f.x, fy - f.y) < def.range * this.B.frostSpaceMul) penalty += this.B.frostSpacePenalty;
      }
      cands.push({ tx, ty, score: isTower ? cov - d * this.B.towerDistWeight - penalty : -cov - d * this.B.mineDistWeight });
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
  taunt(def) {
    if (this.retreating) return null;
    const h = this.hero, r = h.skillRadius(def.radius);
    return this.selfCount(r) >= Math.min(2, this.mopUp(2)) || this.near(r).some(e => e.isBoss || (e.elite && e.elite.lt)) ? h : null;
  },
  whirlwind(def) {   // a crowd around the warrior, or a boss in reach
    const h = this.hero, r = h.skillRadius(def.radius);
    return this.selfCount(r) >= this.B.clusterMin + 1 || this.near(r).some(e => e.isBoss) ? h : null;
  },
  banner(def, near) {
    if (def.aura) return this.selfCount(this.hero.skillRadius(def.radius)) >= this.B.clusterMin + 1 ? this.hero : null;
    return this.areaAt(def, near, this.B.clusterMin + 1);
  },
  // mage
  wall(def, near) {
    return this.leadCluster({ range: def.range, radius: def.length * 0.45 }, near, this.B.clusterMin, this.B.zoneLead);
  },
  meteor(def, near) { return this.leadCluster(def, near, this.B.clusterMin + 1, this.B.meteorLead); },
  missiles(def, near) {
    const h = this.hero;
    return near.some(e => e.edgeDist(h.x, h.y) <= def.range) ? h : null;
  },
  pool(def, near) { return this.leadCluster(def, near, this.B.clusterMin, this.B.zoneLead); },
  // archer
  rapid(def) { const h = this.hero; return this.near(h.def.range).length ? h : null; },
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
    const pt = { x: f.x + (f.vx || 0) * lead, y: f.y + (f.vy || 0) * lead };
    const traps = h.kit && h.kit.traps;
    if (traps && traps.length >= def.max) {
      const armedNear = traps.some(tr => (!tr.armT || tr.armT <= 0) && Math.hypot(tr.x - pt.x, tr.y - pt.y) <= (def.trigger || 40) * 2);
      if (armedNear) return null;
    }
    return pt;   // in the path of the lead enemy
  },
  turret(def) {
    const h = this.hero;
    if (h.kit.hasTurret) return null;
    return this.near(h.def.range + this.B.turretRangePad).length > 0 ? h : null;
  },
};

SimBot.dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
