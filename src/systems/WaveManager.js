// Waves and their upkeep (see CONFIG.waves).
// Waves: wave 1 after firstDelay; a wave is cleared once every enemy of it has spawned and died, and the next one
// starts clearDelay s later. That interval can be skipped for gold (skipGoldMul × seconds left); the top bar's AUTO
// toggle skips every one of them (GameScene.step drives that, so WaveManager stays free of player settings).
// Waves 1-2 start with extra HP (earlyHp) fading out by wave 10.
// Clearing pays the hero the XP of every enemy in the wave, whoever killed them.
// Starting a wave also runs the upkeep: creeps spawn at each lane whose first tower stands, cleared neutral camps
// refill and wave gold (plus the Gold Mines' per-wave payout) is paid. Mines also tick gold every second in
// Economy.update, so this lump stays on top of that. Endless; enemy count and stats grow per wave.
//
// Boss waves every `bossEvery` waves: a boss spawns first in a random lane and replaces `bossReplaces` regular
// enemies each. Boss types are drawn from a bag without replacement; when it empties it is reshuffled, putting the
// previous boss wave's types last so the next wave avoids repeating them where possible.

class WaveManager {
  constructor(scene) {
    this.scene = scene;
    this.wave = 0;                               // last wave started
    this.nextIn = CONFIG.waves.firstDelay;       // s until the next wave, or null while a wave is on
    this.waveXp = 0;                             // XP of the current wave's spawned enemies, paid on clear
    this.queues = CONFIG.map.spawns.map(() => ({ items: [], t: 0 }));   // per spawn: pending { type, at }
    this.camps = CONFIG.map.camps.map(def => ({ def, units: [] }));
    this.bossBag = [];                           // undrawn boss types (fresh per run)
    this.lastBossTypes = [];                     // types of the most recently planned boss wave
    this.curMods = this.mods(1);
    this.next = this.planWave(1);
    this.refillCamps(this.curMods);
  }

  mods(n) {
    const W = CONFIG.waves, e = (n - 1) * W.scaling, E = W.earlyHp;
    const t = Math.max(0, Math.min(1, (E.fadeToWave - n) / (E.fadeToWave - E.holdWaves)));
    return {
      hp: (1 + E.mul * t) * W.enemyMul * (1 + W.hpLinear * e) * Math.pow(W.hpExp, e),
      dmg: W.enemyMul * (1 + W.dmgPerWave * e),
      speed: Math.min(W.speedCap, 1 + W.speedPerWave * e),
      gold: 1 + W.goldPerWaveScaling * (n - 1),
      xp: 1 + W.xpPerWaveScaling * (n - 1),
    };
  }

  // Bosses on this wave: 0 on regular waves, else the last bossTiers entry whose `from` wave has been reached.
  bossCount(n) {
    if (n % CONFIG.waves.bossEvery !== 0) return 0;
    let count = 0;
    for (const tier of CONFIG.waves.bossTiers) if (n >= tier.from) count = tier.count;
    return Math.min(count, CONFIG.map.spawns.length, Object.keys(CONFIG.bosses).length);
  }

  // Refill the bag: allowed types first (shuffled), then the avoided ones, so the first draws skip the previous
  // boss wave's types where possible.
  refillBossBag(exclude = []) {
    const order = Object.keys(CONFIG.bosses);
    const avoid = new Set([...exclude, ...this.lastBossTypes]);
    const pool = order.filter(t => !avoid.has(t));
    const rest = order.filter(t => avoid.has(t));
    this.bossBag = Phaser.Utils.Array.Shuffle(pool).concat(Phaser.Utils.Array.Shuffle(rest));
  }

  // Draw `count` distinct types without replacement, reshuffling as needed.
  drawBosses(count) {
    const types = [];
    for (let i = 0; i < count; i++) {
      if (!this.bossBag.length) this.refillBossBag(types);
      let idx = this.bossBag.findIndex(t => !types.includes(t));
      if (idx < 0) { this.refillBossBag(types); idx = this.bossBag.findIndex(t => !types.includes(t)); }
      types.push(this.bossBag.splice(idx, 1)[0]);
    }
    return types;
  }

  planWave(n) {
    const W = CONFIG.waves;
    const count = this.bossCount(n);
    const bossList = [];
    if (count) {
      const types = this.drawBosses(count);
      this.lastBossTypes = types.slice();
      const lanes = Phaser.Utils.Array.Shuffle(CONFIG.map.spawns.map((_, i) => i));
      for (let i = 0; i < count; i++) bossList.push({ type: types[i], lane: lanes[i] });
    }
    const regular = Math.max(0, W.baseCount + W.countPerWave * (n - 1) - count * W.bossReplaces);
    const pool = Object.keys(W.weights).filter(t => n >= W.unlocks[t]);
    const totalW = pool.reduce((s, t) => s + W.weights[t], 0);
    const list = [];
    for (let i = 0; i < regular; i++) {
      let r = Math.random() * totalW, pick = pool[0];
      for (const t of pool) { r -= W.weights[t]; if (r <= 0) { pick = t; break; } }
      list.push(pick);
    }
    return { n, list, bossList, count: regular + count, mods: this.mods(n) };
  }

  update(dt) {
    if (this.nextIn != null) {
      this.nextIn -= dt;
      if (this.nextIn <= 0) { this.nextIn = null; this.startWave(); }
    }

    this.queues.forEach((q, lane) => {
      q.t += dt;
      while (q.items.length && q.items[0].at <= q.t) {
        const it = q.items.shift();
        const sp = this.spawnPoint(lane);
        const p = this.scene.pathing.nearestWalkable(sp.x + (Math.random() - 0.5) * 60, sp.y + (Math.random() - 0.5) * 60, 14);
        const e = this.scene.spawnEnemy(it.type, p.x, p.y, this.curMods);
        e.lane = lane;
        e.viaBridge = true;
        this.waveXp += e.xp;
      }
    });

    if (this.nextIn == null && this.wave > 0 && this.hostileCount === 0) this.clearWave();
  }

  startWave() {
    const W = CONFIG.waves, sc = this.scene, plan = this.next;
    this.wave = plan.n;
    this.curMods = plan.mods;
    this.waveXp = 0;

    // enemies: round-robin over the spawns, each boss first in its own lane's queue
    const lists = this.queues.map(() => []);
    Phaser.Utils.Array.Shuffle(plan.list.slice()).forEach((t, i) => lists[i % lists.length].push(t));
    for (const b of plan.bossList) lists[b.lane].unshift(b.type);
    this.queues.forEach((q, lane) => {
      q.t = 0;
      q.items = lists[lane].map((type, i) => ({ type, at: i * W.spawnInterval }));
    });

    // creeps, camp refills and income land together with the wave's first enemies
    this.upkeep(plan.n);

    Sfx.play('wave');
    if (plan.bossList.length) Sfx.play('boss');
    sc.events.emit('waveStart', this.wave, plan);
    for (let l = 0; l < this.queues.length; l++) sc.ping(this.spawnPoint(l).x, this.spawnPoint(l).y, 0xff4040);
    for (const b of plan.bossList) sc.ping(this.spawnPoint(b.lane).x, this.spawnPoint(b.lane).y, 0xff2020);
    this.next = this.planWave(this.wave + 1);
  }

  clearWave() {
    const sc = this.scene, xp = this.waveXp;
    this.nextIn = CONFIG.waves.clearDelay;
    this.waveXp = 0;
    sc.stats.wavesCleared = this.wave;
    sc.events.emit('waveCleared', this.wave, xp);
    sc.leveling.addXp(xp);
  }

  // Start the next wave now, paying skipGoldMul × the seconds left on the interval. Returns false when no interval
  // is pending (a wave is already on) or a level-up modal owns the screen.
  skip() {
    if (this.nextIn == null || this.scene.modalOpen()) return false;
    const gold = this.skipGold();
    this.nextIn = null;
    if (gold > 0) this.scene.economy.add(gold, null, null, 'skip');
    this.startWave();
    return true;
  }

  // What skipping right now pays: the top bar's SKIP button shows this same number.
  skipGold() { return this.nextIn == null ? 0 : Math.floor(Math.max(0, this.nextIn) * CONFIG.waves.skipGoldMul); }

  // Wave upkeep: creeps, camp refills, income. Only ever runs from startWave, never on a timer.
  upkeep(wave) {
    const W = CONFIG.waves, sc = this.scene;
    this.spawnCreeps(wave);
    this.refillCamps(this.curMods);
    let mineGold = 0;
    for (const b of sc.buildings) if (b.alive && b.type === 'mine') {
      const g = b.def.income[b.level - 1];
      mineGold += g;
      Feel.floatText(b.x, b.y - 16, '+' + g + 'g', '#ffd23f', 14, 1000);
    }
    const gold = W.waveGoldBase + W.waveGoldPerWave * (wave - 1);
    sc.economy.add(gold + mineGold);
    if (sc.recorder) { sc.recorder.goldEarned('wave', gold); sc.recorder.goldEarned('mines', mineGold); }
  }

  // `count` creeps at each lane's first tower, if it still stands. The count grows every `perLaneEvery` waves, up to
  // `perLaneMax`.
  spawnCreeps(wave) {
    const sc = this.scene, A = CONFIG.allies, tier = sc.keep.tier;
    const archers = A.archersPerLane[tier - 1];
    const count = Math.min(A.perLaneMax, A.perLane + Math.floor((wave - 1) / A.perLaneEvery));
    for (const t of sc.towers) {
      if (!t.alive || t.order !== 0) continue;
      for (let i = 0; i < count; i++) {
        const a = (i / count) * Math.PI * 2;
        sc.spawnAlly(i < count - archers ? 'soldier' : 'archer', t.x + Math.cos(a) * 44, t.y + Math.sin(a) * 44, tier, t.lane);
      }
    }
  }

  // Camps with no living monster get a fresh set.
  refillCamps(mods) {
    const N = CONFIG.neutrals, T = CONFIG.TILE;
    for (const camp of this.camps) {
      if (camp.units.some(u => u.alive)) continue;
      camp.units = [];
      for (let i = 0; i < N.perCamp; i++) {
        const a = (i / N.perCamp) * Math.PI * 2;
        const p = this.scene.pathing.nearestWalkable(camp.def.x * T + Math.cos(a) * 30, camp.def.y * T + Math.sin(a) * 30, 14);
        camp.units.push(this.scene.spawnEnemy(camp.def.kind, p.x, p.y, mods, camp));
      }
    }
  }

  spawnPoint(lane) {
    const T = CONFIG.TILE, s = CONFIG.map.spawns[lane];
    return { x: s.x * T, y: s.y * T };
  }

  get hostileCount() { return this.scene.enemies.filter(e => e.alive && !e.neutral).length + this.queues.reduce((s, q) => s + q.items.length, 0); }
}
