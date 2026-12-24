// Balance simulation: collects per-run statistics from one GameScene, for the whole team (every hero, every wallet;
// `players` in the result breaks gold, level, kills and buildings down per player).
// Damage/kills arrive through Combat.dealDamage (scene.recorder.onDamage); the rest through scene events.

class SimRecorder {
  constructor(scene) {
    this.scene = scene;
    this.damage = {};        // source category -> damage dealt to enemies
    this.kills = {};         // source category -> kills
    this.keepDamage = {};    // enemy type -> damage dealt to the Keep
    this.heroDamage = {};    // enemy type -> damage dealt to the hero
    this.allyDamageTaken = 0;
    this.structureDamage = {};   // enemy type -> damage dealt to lane towers and buildings
    this.casts = {};         // skill id -> casts
    this.heroDeaths = [];    // [wave, time, level], every hero's
    this.goldIn = { bounty: 0, wave: 0, mines: 0, tick: 0, skip: 0 };   // summed over the wallets
    this.walletIn = scene.players.map(() => ({ bounty: 0, wave: 0, mines: 0, tick: 0, skip: 0 }));   // per player id
    this.goldOut = {};       // category -> gold spent
    this.purchases = [];     // [wave, kind, key, level]
    this.waves = [];         // per survived wave: [wave, duration, keepHp%, heroLevel, goldEarned, heroDeaths, lane towers standing, damage taken by heroes, by structures] (all but duration are running totals)
    this.bossWaves = [];     // per boss wave: [wave, [types]]
    this.bossFights = [];    // per boss killed: [type, wave, seconds from first damage to death]
    this.bossBorn = new Map();
    this.keepLevels = [];     // [wave, level]
    this.waveStartT = 0;
    this.relics = {};         // relic key -> picks (all players)
    this.synergies = {};      // 'hero:synergy' -> unlocks
    this.mapEvents = { total: 0, success: 0, byType: {} };   // successes / attempts, overall and by event type
    this.towerSpecDamage = {};   // 'type:spec' -> damage dealt by level-3+ specialized buildings
    // scene.events outlives a scene restart: unsubscribe on shutdown or the next run reports into this one
    const ev = scene.events, subs = [];
    const on = (name, fn) => { ev.on(name, fn); subs.push([name, fn]); };
    ev.once('shutdown', () => subs.forEach(([n, f]) => ev.off(n, f)));
    on('skillCast', (k, h) => { const id = h.skillIds[k]; this.casts[id] = (this.casts[id] || 0) + 1; });
    on('heroDied', (h) => { this.heroDeaths.push([this.wave(), Math.round(scene.stats.time), h.level]); });
    on('waveCleared', (n) => {
      const k = scene.keep, h = scene.me.hero;
      this.waves.push([n, +(scene.stats.time - this.waveStartT).toFixed(1), Math.round(k.hp / k.maxHp * 100), h.level, this.teamEarned(), this.heroDeaths.length,
        scene.towers.filter(t => t.alive).length, SimRecorder.total(this.heroDamage), SimRecorder.total(this.structureDamage)]);
    });
    on('waveStart', (n, plan) => {
      if (plan && plan.bossList.length) this.bossWaves.push([n, plan.bossList.map(b => b.type)]);
      this.waveStartT = scene.stats.time;
    });
    on('keepUpgraded', (level) => { this.keepLevels.push([this.wave(), level]); });
    this.buildingsLost = 0;
    on('buildingLost', () => { this.buildingsLost++; });
    on('relicPicked', (key) => { this.relics[key] = (this.relics[key] || 0) + 1; });
    on('synergyUnlocked', (id, p) => { const k = (p ? p.heroKey + ':' : '') + id; this.synergies[k] = (this.synergies[k] || 0) + 1; });
    on('mapEventEnded', (type, ok) => {
      const t = type || 'unknown';
      this.mapEvents.total++;
      if (ok) this.mapEvents.success++;
      const o = this.mapEvents.byType[t] = this.mapEvents.byType[t] || { total: 0, success: 0 };
      o.total++; if (ok) o.success++;
    });
    // Behaviour (how well the AI plays, not how far it got). Shape of `behaviour` in result():
    //   castsNoHit / castsOneHit: { skill id: casts whose window hit 0 / 1 enemies } (only skills that dealt damage)
    //   idleHostile: hero-s a living hero stood still, dealing no damage, while enemies were alive; hostileTime: living
    //   hero-s while enemies were alive (both summed over heroes)
    //   telegraphDamage: damage heroes took from boss telegraphs (slam, storm, charge, mortar)
    //   retargetsPerMin: enemy target switches (one unit to another) per enemy-minute
    //   creepOffLane: share of creep samples standing nearer another lane than their own (Pathing.laneDistances;
    //   meaningless on a single-route map, where the lanes share one road)
    this.openCasts = [];     // [{ hero, id, born, until, cast, hits: Map<enemy, time> }]: opens on a cast, or on a hit with none open
    this.castHits = {};      // skill id -> { def, counts: [casts with 0 hits, casts with 1 hit] }
    this.lastHeroHit = new Map();
    this.idleHostile = 0; this.hostileTime = 0; this.telegraphDamage = 0;
    this.retargets = 0; this.enemySeconds = 0;
    this.creepSamples = 0; this.creepOff = 0; this.sampleT = 0;
    // skillCast fires after the kit ran, so an instant skill's hits arrive first and open a window themselves, which
    // this cast then claims. Otherwise the cast opens its own, taking this tick's hits from an older window of the skill.
    on('skillCast', (k, h) => {
      const id = h.skillIds[k], now = scene.stats.time, o = this.findWindow(h, id);
      if (o && !o.cast && o.born === now) { o.cast = true; return; }
      const w = this.openWindow(h, id, true);
      if (o) for (const [e, t] of o.hits) if (t === now) { o.hits.delete(e); w.hits.set(e, t); }
    });
    on('enemyRetarget', (e, old, nt) => { if (old.alive && !old.isStructure && !nt.isStructure) this.retargets++; });
  }

  // The newest open window of this hero's skill, or null.
  findWindow(hero, id) {
    for (let i = this.openCasts.length - 1; i >= 0; i--) {
      const o = this.openCasts[i];
      if (o.hero === hero && o.id === id) return o;
    }
    return null;
  }

  // A new window of this hero's skill: `cast` once a skillCast claims it (hits alone don't count as a cast).
  openWindow(hero, id, cast) {
    const now = this.scene.stats.time;
    const o = { hero, id, born: now, until: now + CONFIG.sim.castWindow, cast, hits: new Map() };
    this.openCasts.push(o);
    return o;
  }

  // SimRunner, after every step.
  tick(dt) {
    const sc = this.scene, now = sc.stats.time, S = CONFIG.sim;
    let w = 0;
    for (let i = 0; i < this.openCasts.length; i++) {
      const c = this.openCasts[i];
      if (c.until > now) { this.openCasts[w++] = c; continue; }
      const n = Math.min(c.hits.size, 2);
      if (c.cast && n < 2) {
        const o = this.castHits[c.id] = this.castHits[c.id] || { def: CONFIG.skills[c.hero.heroKey][c.id], counts: [0, 0] };
        o.counts[n]++;
      }
    }
    this.openCasts.length = w;
    let alive = 0;
    for (let i = 0; i < sc.enemies.length; i++) if (sc.enemies[i].alive) alive++;
    this.enemySeconds += alive * dt;
    if (!alive) return;
    for (const h of sc.heroes) {
      if (h.alive) this.hostileTime += dt;
      if (!h.alive || h.stunned || h.windupT > 0 || Math.hypot(h.vx, h.vy) > S.idleSpeed) continue;
      if (now - (this.lastHeroHit.get(h) || -Infinity) > S.idleHitGap) this.idleHostile += dt;
    }
    this.sampleT -= dt;
    if (this.sampleT > 0) return;
    this.sampleT = S.laneSampleEvery;
    for (const a of sc.allies) {
      if (!a.alive || !a.isCreep) continue;
      const ds = sc.pathing.laneDistances(a.x, a.y);
      this.creepSamples++;
      if (ds[a.lane] > Math.min(...ds) + S.offLaneMargin) this.creepOff++;
    }
  }

  behaviour() {
    const noHit = {}, oneHit = {};
    for (const id in this.castHits) {
      const { def, counts } = this.castHits[id];
      if (!this.damage['hero:' + id] || def.utility || def.summon) continue;   // buffs, marks and summons: not a miss
      noHit[id] = counts[0]; oneHit[id] = counts[1];
    }
    return {
      castsNoHit: noHit, castsOneHit: oneHit,
      idleHostile: Math.round(this.idleHostile), hostileTime: Math.round(this.hostileTime),
      telegraphDamage: Math.round(this.telegraphDamage),
      retargetsPerMin: this.enemySeconds ? +(this.retargets / this.enemySeconds * 60).toFixed(2) : 0,
      creepOffLane: this.creepSamples ? +(this.creepOff / this.creepSamples).toFixed(3) : 0,
    };
  }

  static total(byType) { return Math.round(Object.values(byType).reduce((s, d) => s + d, 0)); }

  wave() { return this.scene.waves ? this.scene.waves.wave : 0; }

  // Category of the player-side source of a hit on an enemy.
  category(opts) {
    const src = opts.source;
    if (!src) return 'other';
    if (src.isHero) {
      if (opts.thorns) return 'hero:thorns';
      if (opts.relic) return 'hero:relic';
      if (opts.combo) return 'hero:combo';
      if (opts.skill) return 'hero:' + opts.skill;
      if (opts.isAttack) return 'hero:attack';
      return 'hero:chain';
    }
    if (src.isBuilding) return 'tower:' + src.type;
    if (src === this.scene.keep) return 'keep';
    if (src.isTower) return 'laneTower';
    if (src.kind) return 'ally:' + src.kind;
    return 'other';
  }

  onDamage(target, dmg, opts, killed) {
    if (target.team === 'enemy') {
      const c = this.category(opts);
      if (opts.source && opts.source.isHero) {
        this.lastHeroHit.set(opts.source, this.scene.stats.time);
        if (opts.skill) (this.findWindow(opts.source, opts.skill) || this.openWindow(opts.source, opts.skill, false)).hits.set(target, this.scene.stats.time);
      }
      this.damage[c] = (this.damage[c] || 0) + dmg;
      const bsrc = opts.source;
      if (bsrc && bsrc.isBuilding && bsrc.spec) {
        const sk = bsrc.type + ':' + bsrc.spec;
        this.towerSpecDamage[sk] = (this.towerSpecDamage[sk] || 0) + dmg;
      }
      if (target.isBoss) {
        if (!this.bossBorn.has(target)) this.bossBorn.set(target, this.scene.stats.time);
        if (killed) {
          this.bossFights.push([target.type, this.wave(), +(this.scene.stats.time - this.bossBorn.get(target)).toFixed(1)]);
          this.bossBorn.delete(target);
        }
      }
      if (killed) this.kills[c] = (this.kills[c] || 0) + 1;
      return;
    }
    const type = opts.source && opts.source.type || 'unknown';
    if (target === this.scene.keep) {
      this.keepDamage[type] = (this.keepDamage[type] || 0) + dmg;
    }
    else if (target.isHero) {
      this.heroDamage[type] = (this.heroDamage[type] || 0) + dmg;
      if (opts.telegraph) this.telegraphDamage += dmg;
    }
    else if (target.isStructure) this.structureDamage[type] = (this.structureDamage[type] || 0) + dmg;
    else this.allyDamageTaken += dmg;
  }

  // Economy.add: every wallet's income, by source.
  goldEarned(cat, amount, player) {
    if (!(cat in this.goldIn)) return;
    this.goldIn[cat] += Math.round(amount);
    this.walletIn[player.id][cat] += Math.round(amount);
  }

  teamEarned() { return this.scene.players.reduce((s, p) => s + p.economy.totalEarned, 0); }

  spent(cat, amount, kind, key, level) {
    this.goldOut[cat] = (this.goldOut[cat] || 0) + amount;
    this.purchases.push([this.wave(), kind, key, level]);
  }

  result(reason) {
    const sc = this.scene, h = sc.me.hero, r = (o) => { const out = {}; for (const k in o) out[k] = Math.round(o[k]); return out; };
    const towers = {}, towerSpecs = {};
    for (const b of sc.buildings) if (b.alive) {
      towers[b.type] = (towers[b.type] || []).concat(b.level);
      if (b.spec) { const k = b.type + ':' + b.spec; towerSpecs[k] = (towerSpecs[k] || 0) + 1; }
    }
    // Plain snapshot copies (no JSON round trip: the worker's postMessage clones the result, and the run stops here).
    return {
      hero: sc.simJob.hero || sc.me.heroKey, loadout: sc.simJob.loadout, strategy: sc.simJob.strategy, seed: sc.simJob.seed,
      end: reason, wavesCleared: sc.stats.wavesCleared, reachedWave: sc.waves.wave,
      time: Math.round(sc.stats.time), kills: sc.stats.kills,
      heroLevel: h.level, keepLevel: sc.keep.level, keepHpPct: Math.round(Math.max(0, sc.keep.hp) / sc.keep.maxHp * 100),
      goldEarned: this.teamEarned(), goldUnspent: sc.players.reduce((s, p) => s + p.economy.gold, 0),
      damage: r(this.damage), kills_by: Object.assign({}, this.kills), keepDamage: r(this.keepDamage), heroDamage: r(this.heroDamage),
      allyDamageTaken: Math.round(this.allyDamageTaken), structureDamage: r(this.structureDamage),
      towersLost: sc.towers.filter(t => !t.alive).length, buildingsLost: this.buildingsLost,
      casts: Object.assign({}, this.casts), heroDeaths: this.heroDeaths.slice(),
      goldIn: Object.assign({}, this.goldIn), goldOut: Object.assign({}, this.goldOut), purchases: this.purchases.slice(),
      items: Object.assign({}, h.itemLevels), ascensions: Object.assign({}, h.skillTiers), towers, towerSpecs,
      towerSpecDamage: r(this.towerSpecDamage), relics: Object.assign({}, this.relics), synergies: Object.assign({}, this.synergies),
      mapEvents: {
        total: this.mapEvents.total, success: this.mapEvents.success,
        byType: Object.fromEntries(Object.entries(this.mapEvents.byType).map(([k, v]) => [k, Object.assign({}, v)])),
      },
      keepLevels: this.keepLevels.slice(), waves: this.waves.slice(),
      bossWaves: this.bossWaves.slice(), bossFights: this.bossFights.slice(), behaviour: this.behaviour(),
      party: sc.players.map(p => p.heroKey),
      players: sc.players.map(p => ({
        hero: p.heroKey, level: p.hero.level, kills: p.hero.kills, goldEarned: p.economy.totalEarned, goldUnspent: p.economy.gold,
        goldIn: Object.assign({}, this.walletIn[p.id]), buildings: sc.buildings.filter(b => b.owner === p).map(b => b.type),
      })),
      error: this.error || null,
    };
  }
}
