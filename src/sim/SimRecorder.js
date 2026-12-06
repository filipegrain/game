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
    this.waves = [];         // per survived wave: [wave, duration, keepHp%, heroLevel, goldEarned, heroDeaths]
    this.bossWaves = [];     // per boss wave: [wave, [types]]
    this.bossFights = [];    // per boss killed: [type, wave, seconds from first damage to death]
    this.bossBorn = new Map();
    this.keepLevels = [];     // [wave, level]
    this.waveStartT = 0;
    // scene.events outlives a scene restart: unsubscribe on shutdown or the next run reports into this one
    const ev = scene.events, subs = [];
    const on = (name, fn) => { ev.on(name, fn); subs.push([name, fn]); };
    ev.once('shutdown', () => subs.forEach(([n, f]) => ev.off(n, f)));
    on('skillCast', (k, h) => { const id = h.skillIds[k]; this.casts[id] = (this.casts[id] || 0) + 1; });
    on('heroDied', (h) => { this.heroDeaths.push([this.wave(), Math.round(scene.stats.time), h.level]); });
    on('waveStart', (n, plan) => {
      const k = scene.keep, h = scene.me.hero;   // every hero levels on the same wave clears
      if (plan && plan.bossList.length) this.bossWaves.push([n, plan.bossList.map(b => b.type)]);
      if (n > 1) this.waves.push([n - 1, +(scene.stats.time - this.waveStartT).toFixed(1), Math.round(k.hp / k.maxHp * 100), h.level, this.teamEarned(), this.heroDeaths.length]);
      this.waveStartT = scene.stats.time;
    });
    on('keepUpgraded', (level) => { this.keepLevels.push([this.wave(), level]); });
    this.buildingsLost = 0;
    on('buildingLost', () => { this.buildingsLost++; });
  }

  wave() { return this.scene.waves ? this.scene.waves.wave : 0; }

  // Category of the player-side source of a hit on an enemy.
  category(opts) {
    const src = opts.source;
    if (!src) return 'other';
    if (src.isHero) {
      if (opts.thorns) return 'hero:thorns';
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
      this.damage[c] = (this.damage[c] || 0) + dmg;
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
      if (opts.source) for (const p of this.scene.players) p.bot.onKeepDamage(opts.source.lane, dmg);
    }
    else if (target.isHero) this.heroDamage[type] = (this.heroDamage[type] || 0) + dmg;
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
    const towers = {};
    for (const b of sc.buildings) if (b.alive) towers[b.type] = (towers[b.type] || []).concat(b.level);
    return JSON.parse(JSON.stringify({
      hero: sc.me.heroKey, loadout: sc.simJob.loadout, strategy: sc.simJob.strategy, seed: sc.simJob.seed,
      end: reason, wavesCleared: sc.stats.wavesCleared, reachedWave: sc.waves.wave,
      time: Math.round(sc.stats.time), kills: sc.stats.kills,
      heroLevel: h.level, keepLevel: sc.keep.level, keepHpPct: Math.round(Math.max(0, sc.keep.hp) / sc.keep.maxHp * 100),
      goldEarned: this.teamEarned(), goldUnspent: sc.players.reduce((s, p) => s + p.economy.gold, 0),
      damage: r(this.damage), kills_by: this.kills, keepDamage: r(this.keepDamage), heroDamage: r(this.heroDamage),
      allyDamageTaken: Math.round(this.allyDamageTaken), structureDamage: r(this.structureDamage),
      towersLost: sc.towers.filter(t => !t.alive).length, buildingsLost: this.buildingsLost,
      casts: this.casts, heroDeaths: this.heroDeaths,
      goldIn: this.goldIn, goldOut: this.goldOut, purchases: this.purchases,
      items: Object.assign({}, h.itemLevels), ascensions: Object.assign({}, h.skillTiers), towers, keepLevels: this.keepLevels, waves: this.waves,
      bossWaves: this.bossWaves, bossFights: this.bossFights,
      players: sc.players.map(p => ({
        hero: p.heroKey, level: p.hero.level, kills: p.hero.kills, goldEarned: p.economy.totalEarned, goldUnspent: p.economy.gold,
        goldIn: this.walletIn[p.id], buildings: sc.buildings.filter(b => b.owner === p).map(b => b.type),
      })),
      error: this.error || null,
    }));
  }
}
