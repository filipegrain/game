// Waves, their creep top-up and their gold payout (see CONFIG.waves).
// Waves: wave 1 after firstDelay; a wave is cleared once every enemy of it has spawned and died, and the next one
// starts clearDelay s later. In single player that interval can be skipped for gold (skipGoldMul × seconds left); the
// top bar's AUTO toggle skips every one of them (GameScene.step drives that, so WaveManager stays free of player
// settings). In co-op it can't be skipped.
// Waves 1-2 start with extra HP (earlyHp) fading out by wave 10.
// Clearing a wave levels every hero up once, whoever killed its enemies.
// Starting a wave tops up the creeps in every lane from the Keep (survivors walk back there to group up when a
// wave is cleared, and each lane marches out together); clearing it pays the wave's gold plus each Gold
// Mine's per-wave payout, split evenly between the players (see payout). Mines also tick gold every second in
// Economy.update, so this lump stays on top of that. Enemy count and stats grow per wave; clearing `finalWave` wins
// the run (GameScene.victory). With N players (scene.players.length) waves carry N× regular enemies and lanes N× creeps,
// and regular enemies get CONFIG.coop.enemyHp[N - 1] × HP on top (regMods, boss summons included; bosses keep `mods`
// and scale in Boss), both times the late-game HP ramp (mods.ramp, CONFIG.waves.ramp; its damage half is in mods.dmg).
//
// Boss waves every `bossEvery` waves: a boss spawns first in a random lane and replaces `bossReplaces` regular
// enemies each. With several bosses, each after the first spawns `bossStagger` s after the one before. In co-op a wave
// spawns entirely within CONFIG.coop.spawnWindow s: lane spacing and the boss stagger shrink to fit. Boss types are
// drawn from a bag without replacement; when it empties it is reshuffled, putting the previous boss wave's types last so the next wave avoids repeating them where possible.
// The final wave brings the `final` boss alone instead; it never enters the bag.
// Wave modifiers (CONFIG.waves.modifiers): some waves without a boss get one (plan.modifier), folded into regMods and
// the enemy count. Elites (CONFIG.elites): each regular enemy may roll elite affixes, and late waves without a boss
// bring a lieutenant leading a random lane; both are rolled in planWave, so the sim stays deterministic. The
// difficulty (CONFIG.diff) scales the late-game ramp and the elite chance.
// A `bossesOnly` mode (CONFIG.mode) plays only the boss waves: `next` is then more than one wave ahead, and between
// waves update credits the ones in between (creditWave) before the countdown runs.

class WaveManager {
  constructor(scene) {
    this.scene = scene;
    this.wave = 0;                               // last wave started, or credited (creditWave)
    this.holdCache = [];                         // per lane: { tower, pt } of holdPoint
    this.nextIn = CONFIG.mode.prep ?? CONFIG.waves.firstDelay;   // s until the next wave, or null while a wave is on
    this.waveT = 0;                              // s the current wave has been running (enrage)
    this.enraged = false;                        // the running wave is past enrage.after (online: set from the snapshot)
    this.queues = CONFIG.map.spawns.map(() => ({ items: [], t: 0 }));   // per spawn: pending { type, at }
    this.bossBag = [];                           // undrawn boss types (fresh per run)
    this.lastBossTypes = [];                     // types of the most recently planned boss wave
    this.gatherLeft = null;                      // per lane: s until it marches anyway, 0 once it has; null between waves
    this.curMods = this.mods(1);                 // the current wave's mods (bosses)
    this.regMods = this.curMods;                 // the same with co-op difficulty (regular enemies and boss summons)
    this.modifier = null;                        // the running wave's CONFIG.waves.modifiers key (the HUD shows it)
    this.endless = false;
    this.curHadBoss = false;
    this.creditT = 0;                            // s until the next skipped wave is credited (bossesOnly modes)
    this.next = this.planWave(this.after(0));
  }

  // The wave played after wave n: the next one, or the next boss wave in a `bossesOnly` mode.
  after(n) {
    do n++; while (CONFIG.mode.bossesOnly && !this.bossCount(n) && !WaveManager.bringsTyrant(n));
    return n;
  }

  // s between a cleared wave and the next one.
  get interval() { return CONFIG.mode.prep ?? CONFIG.waves.clearDelay; }

  // s from clearing wave n to the start of the next one played: the skipped waves' credits, then the interval.
  waitAfter(n) { return this.interval + (this.after(n) - n - 1) * (CONFIG.mode.creditEvery ?? 0); }

  // The countdown to the next wave is running (also before wave 1); false during a wave and once the final one is won.
  get betweenWaves() { return this.nextIn != null; }

  mods(n) {
    const W = CONFIG.waves, e = (n - 1) * W.scaling, E = W.earlyHp, R = CONFIG.waves.ramp, i = this.scene.players.length - 1;
    const late = Math.pow(Math.max(0, n - R.from), R.pow) * CONFIG.diff.ramp;
    const t = Math.max(0, Math.min(1, (E.fadeToWave - n) / (E.fadeToWave - E.holdWaves)));
    const D = CONFIG.diff;
    return {
      hp: (1 + E.mul * t) * W.enemyMul * (1 + W.hpLinear * e) * Math.pow(W.hpExp, e) * (D.hpMul ?? 1),
      dmg: W.enemyMul * (1 + W.dmgPerWave * e) * (1 + R.dmg[i] * late) * (D.dmgMul ?? 1),
      speed: Math.min(W.speedCap, 1 + W.speedPerWave * e) * (D.speedMul ?? 1),
      gold: 1 + W.goldPerWaveScaling * (n - 1),
      wave: n,
      ramp: 1 + R.hp[i] * late,   // late-game HP ramp (regMods, Boss)
    };
  }

  // Boss types the bag draws from: every boss but the final one.
  static bagTypes() { return Object.keys(CONFIG.bosses).filter(t => !CONFIG.bosses[t].final); }

  // The boss that comes alone on the final wave.
  static finalBoss() { return Object.keys(CONFIG.bosses).find(t => CONFIG.bosses[t].final); }

  // The final boss comes on wave n: the final wave and, in endless mode, every `tyrantEvery`th.
  static bringsTyrant(n) {
    const last = CONFIG.waves.finalWave;
    return n === last || (n > last && n % CONFIG.endless.tyrantEvery === 0);
  }

  // Bag bosses on this wave: 0 on regular waves and the final one, else the last bossTiers entry whose `from` wave
  // has been reached.
  bossCount(n) {
    if (n === CONFIG.waves.finalWave) return 0;
    if (n > CONFIG.waves.finalWave) {
      if (n % CONFIG.endless.bossEvery !== 0 || n % CONFIG.endless.tyrantEvery === 0) return 0;
      return Math.min(n >= CONFIG.endless.tripleBossFrom ? 3 : 2, CONFIG.map.spawns.length, WaveManager.bagTypes().length);
    }
    if (n % CONFIG.waves.bossEvery !== 0) return 0;
    let count = 0;
    for (const tier of CONFIG.waves.bossTiers) {
      const from = tier.count === 2 ? (CONFIG.diff.doubleBossFrom ?? tier.from) : tier.from;
      if (n >= from) count = tier.count;
    }
    return Math.min(count, CONFIG.map.spawns.length, WaveManager.bagTypes().length);
  }

  // Refill the bag: allowed types first (shuffled), then the avoided ones, so the first draws skip the previous
  // boss wave's types where possible.
  refillBossBag(exclude = []) {
    const order = WaveManager.bagTypes();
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
    if (WaveManager.bringsTyrant(n)) {
      bossList.push({ type: WaveManager.finalBoss(), lane: Phaser.Math.Between(0, CONFIG.map.spawns.length - 1) });
    }
    const M = W.modifiers, EL = CONFIG.elites;
    const modEvery = n > W.finalWave ? CONFIG.endless.modEvery : M.every;
    const modifier = !bossList.length && n >= M.from && n % modEvery === 0 ? WaveManager.pick(Object.keys(M.types)) : null;
    const mod = modifier ? M.types[modifier] : {};
    const countMul = CONFIG.coop.enemyCount ? CONFIG.coop.enemyCount[this.scene.players.length - 1] : this.scene.players.length;
    const regular = Math.round(Math.max(0, W.baseCount + W.countPerWave * (n - 1) - bossList.length * W.bossReplaces) * countMul * (mod.count || 1));
    const pool = Object.keys(W.weights).filter(t => n >= W.unlocks[t]);
    const totalW = pool.reduce((s, t) => s + W.weights[t], 0);
    const elFrom = EL.from, elMax = n > W.finalWave ? CONFIG.endless.maxEliteChance : EL.max;
    const eliteChance = n >= elFrom ? Math.min(elMax, EL.chance + EL.perWave * (n - elFrom)) * CONFIG.diff.elite : 0;
    const list = [];   // regular enemies: { type, elite?: [affixes] }
    for (let i = 0; i < regular; i++) {
      let r = Math.random() * totalW, pick = pool[0];
      for (const t of pool) { r -= W.weights[t]; if (r <= 0) { pick = t; break; } }
      list.push(Math.random() < eliteChance ? { type: pick, elite: this.rollAffixes(EL.affixes) } : { type: pick });
    }
    const L = EL.lieutenant, lieutenant = !bossList.length && n >= L.from
      ? { type: WaveManager.pick(L.types), lane: Phaser.Math.Between(0, CONFIG.map.spawns.length - 1), elite: this.rollAffixes(L.affixes), lt: true }
      : null;
    const mods = this.mods(n);
    const regMods = Object.assign({}, mods, {
      hp: mods.hp * W.regular.hp * CONFIG.coop.enemyHp[this.scene.players.length - 1] * mods.ramp * (mod.hp || 1),
      dmg: mods.dmg * W.regular.dmg, gold: mods.gold * W.regular.gold * (mod.gold || 1), speed: mods.speed * (mod.speed || 1), rate: mod.rate || 1, armor: mod.armor || 0,
    });
    return { n, list, bossList, lieutenant, count: regular + bossList.length + (lieutenant ? 1 : 0), mods, regMods, modifier };
  }

  static pick(list) { return list[Phaser.Math.Between(0, list.length - 1)]; }

  // `count` distinct random elite affixes (CONFIG.elites.types keys).
  rollAffixes(count) { return Phaser.Utils.Array.Shuffle(Object.keys(CONFIG.elites.types)).slice(0, count); }

  // Enemy damage multiplier: 1 until a wave has run enrage.after s, then +enrage.perSec per s (no endless stalemates).
  get enrageMul() {
    const E = CONFIG.waves.enrage;
    return this.enraged ? 1 + E.perSec * Math.max(0, this.waveT - E.after) : 1;
  }

  update(dt) {
    if (this.scene.victoryPending) return;   // the final wave is won: nothing runs (or pays again) until the players choose
    if (this.betweenWaves && this.next.n > this.wave + 1) {   // skipped waves to credit: the countdown waits
      this.creditT -= dt;
      if (this.creditT <= 0) { this.creditT = CONFIG.mode.creditEvery; this.creditWave(this.wave + 1); }
    } else if (this.betweenWaves) {
      this.nextIn -= dt;
      if (this.nextIn <= 0) { this.nextIn = null; this.startWave(); }
    } else if (this.wave > 0) {
      this.waveT += dt;
      if (!this.enraged && this.waveT > CONFIG.waves.enrage.after) {
        this.enraged = true;
        this.scene.events.emit('notice', 'A onda entrou em fúria! Os kaijus causam mais dano a cada segundo.');
        Sfx.play('boss');
      }
    }

    this.queues.forEach((q, lane) => {
      q.t += dt;
      while (q.items.length && q.items[0].at <= q.t) {
        const it = q.items.shift();
        const sp = this.spawnPoint(lane);
        const p = this.scene.pathing.nearestWalkable(sp.x + (Math.random() - 0.5) * 60, sp.y + (Math.random() - 0.5) * 60, 14);
        const e = this.scene.spawnEnemy(it.type, p.x, p.y, CONFIG.bosses[it.type] ? this.curMods : this.regMods);
        if (it.elite) e.makeElite(it.elite, it.lt);
        if (it.boss) { this.scene.ping(sp.x, sp.y, 0xff2020); Sfx.play('boss'); }   // a staggered boss arrives
        e.lane = lane;
        e.viaOuter = true;
      }
    });

    this.updateGather(dt);
    if (!this.betweenWaves && this.wave > 0 && this.hostileCount === 0) this.clearWave();
  }

  startWave() {
    const W = CONFIG.waves, sc = this.scene, plan = this.next;
    this.reach(plan.n);
    this.waveT = 0;
    this.enraged = false;
    this.curMods = plan.mods;
    this.regMods = plan.regMods;
    this.curHadBoss = plan.bossList.length > 0;
    this.modifier = plan.modifier;

    // enemies: round-robin over the spawns, each boss first in its own lane's queue
    const lists = this.queues.map(() => []);
    Phaser.Utils.Array.Shuffle(plan.list.slice()).forEach((t, i) => lists[i % lists.length].push(t));
    // co-op: the whole wave lands within coop.spawnWindow s (each lane's spacing shrinks to fit), bosses included
    const win = sc.players.length > 1 ? CONFIG.coop.spawnWindow : Infinity;
    this.queues.forEach((q, lane) => {
      const n = lists[lane].length, every = Math.min(W.spawnInterval, n > 1 ? win / (n - 1) : Infinity);
      q.t = 0;
      q.items = lists[lane].map((it, i) => ({ ...it, at: i * every }));
    });
    // each boss leads its lane; the second and third come bossStagger s apart so one hero can meet them in turn
    const stagger = W.bossStagger;   // real stagger even in co-op: bosses are not squeezed into spawnWindow
    plan.bossList.forEach((b, i) => {
      const q = this.queues[b.lane], at = i * stagger;
      q.items.splice(q.items.filter(it => it.at <= at).length, 0, { type: b.type, at, boss: i > 0 });
    });
    const lt = plan.lieutenant;   // leads its lane
    if (lt) this.queues[lt.lane].items.unshift({ type: lt.type, at: 0, elite: lt.elite, lt: true });

    // creeps land together with the wave's first enemies (the wave's gold is paid when it is cleared)
    this.spawnCreeps(plan.n);

    Sfx.play('wave');
    if (plan.bossList.length) Sfx.play('boss');
    if (plan.modifier) {
      const m = W.modifiers.types[plan.modifier];
      sc.events.emit('notice', 'ONDA ' + m.name.toUpperCase() + ': ' + m.desc);
    }
    if (lt) sc.events.emit('notice', 'UM KAIJU SUB-ALFA lidera a rota ' + (CONFIG.map.spawns[lt.lane].name || 'rota ' + (lt.lane + 1)));
    sc.events.emit('waveStart', this.wave, plan);
    if (sc.mapEvents) sc.mapEvents.onWaveStart(this.wave);
    for (let l = 0; l < this.queues.length; l++) sc.ping(this.spawnPoint(l).x, this.spawnPoint(l).y, 0xff4040);
    for (const b of plan.bossList) sc.ping(this.spawnPoint(b.lane).x, this.spawnPoint(b.lane).y, 0xff2020);
    this.next = (this.endless || this.wave < W.finalWave) ? this.planWave(this.after(this.wave)) : null;
  }

  // Moves the wave counter to wave n, announcing the Keep level it unlocks.
  reach(n) {
    const sc = this.scene, keepCap = sc.keep.maxLevel;
    this.wave = n;
    if (sc.keep.maxLevel <= keepCap) return;
    sc.events.emit('notice', 'Base nível ' + sc.keep.maxLevel + ' disponível');
    Sfx.play('levelup');
  }

  // Pays a skipped wave as if it had been fought and cleared: the gold of the seconds it would have taken, the bounties
  // of the enemies it would have brought and its map event's reward, on top of rewardWave.
  creditWave(n) {
    const sc = this.scene, plan = this.planWave(n), F = CONFIG.mode.fightSecs, before = sc.me.economy.gold;
    const bounty = (it) => Enemy.bounty(CONFIG.enemies[it.type], plan.regMods) * (it.elite ? Enemy.eliteMods(it.lt).gold : 1);
    const enemies = plan.lieutenant ? [...plan.list, plan.lieutenant] : plan.list;
    for (const p of sc.players) p.economy.update(CONFIG.waves.clearDelay + F.base + F.perWaveSq * n * n);
    sc.payBounty(enemies.reduce((s, it) => s + bounty(it), 0));
    this.rewardWave(n, () => {
      sc.events.emit('notice', 'Onda ' + n + ' pulada: +1 nível e +' + (sc.me.economy.gold - before) + ' CR');   // every wallet gets the same share
      this.reach(n);
      if (sc.mapEvents) sc.mapEvents.creditWave(n);
    });
  }

  // What the team gets for wave n, fought (clearWave) or skipped (creditWave): the payout, then `announce(paid)`, then for
  // each player a protocol after a boss (`boss`) and the level-up (`level`). A new reward for clearing a wave goes here.
  rewardWave(n, announce, { boss = false, level = true } = {}) {
    const sc = this.scene;
    sc.stats.wavesCleared = n;
    announce(this.payout(n));   // by player id: each HUD shows its own
    for (const p of sc.players) {
      Feel.as(p.hero.id, () => {
        if (boss && p.relics) p.relics.grant();
        if (level) p.levelUp();
      });
    }
  }

  clearWave() {
    const sc = this.scene, isFinal30 = this.wave === CONFIG.waves.finalWave && !this.endless;
    this.gatherLeft = null;
    this.modifier = null;
    this.enraged = false;
    this.recallLanes();   // survivors hold in front of their lane's outermost tower to meet the next wave's creeps
    if (sc.mapEvents) sc.mapEvents.onWaveCleared();
    // the final wave's level-up waits for the choice to go on (GameScene.continueEndless)
    this.rewardWave(this.wave, (paid) => sc.events.emit('waveCleared', this.wave, paid), { boss: this.curHadBoss, level: !isFinal30 });
    if (isFinal30) {
      if (sc.simJob) { sc.victory(); return; }
      sc.victoryPending = true;
      sc.events.emit('victoryChoice');
      return;
    }
    this.nextIn = this.interval;
  }

  // Start the next wave now, paying skipGoldMul × the seconds left on the interval. Returns false when no interval
  // is pending (a wave is already on), a level-up modal owns the screen, or in co-op (nobody skips for the others).
  skip() {
    const sc = this.scene;
    if (!this.betweenWaves || sc.coop || sc.modalOpen()) return false;
    const gold = this.skipGold();
    this.nextIn = null;
    for (const p of sc.players) p.economy.add(gold, null, null, 'skip');   // single player only
    this.startWave();
    return true;
  }

  // What skipping right now pays: the top bar's SKIP button shows this same number.
  skipGold() { return this.betweenWaves ? Math.floor(Math.max(0, this.nextIn) * CONFIG.waves.skipGoldMul) : 0; }

  // The reward for clearing a wave: the wave gold plus every living Gold Mine's per-wave income (whoever built it),
  // split evenly between the players (Economy.addShare: solo gets it all). Runs once per wave, from rewardWave. Returns what each player was paid, by player id.
  payout(wave) {
    const W = CONFIG.waves, sc = this.scene, n = sc.players.length;
    let mines = 0;
    for (const b of sc.buildings) if (b.alive && b.type === 'mine') {
      const g = b.mineIncome ? b.mineIncome() : b.def.income[b.level - 1];
      mines += g;
      Feel.floatText(b.x, b.y - 16, '+' + g + ' CR' + (n > 1 ? ' equipe' : ''), '#ffd23f', 14, 1000);   // shares are fractions
    }
    const gold = Math.round(W.waveGoldBase + W.waveGoldPerWave * (wave - 1));
    return sc.players.map(p => {
      const before = p.economy.gold;
      p.economy.addShare(gold, null, null, 'wave');
      p.economy.addShare(mines, null, null, 'mines');
      return p.economy.gold - before;
    });
  }

  // Tops every lane up to `count` creeps (survivors count, wherever they went), 1 archer per `archerEvery`.
  // They spawn at the lane's rally point just outside the Keep; the count grows every `perLaneEvery` waves, up to
  // `perLaneMax`, all × players. Lanes get creeps even after their towers fall. The new ones walk out to the lane's hold
  // point, where the survivors went when the last wave was cleared (recallLanes); the lane holds until everyone has
  // gathered (or `regroupWait` s pass), then marches together.
  spawnCreeps(wave) {
    const sc = this.scene, A = CONFIG.allies, level = sc.keep.level;
    const count = Math.min(A.perLaneMax, A.perLane + Math.floor((wave - 1) / A.perLaneEvery)) * sc.players.length;
    const want = { archer: Math.max(1, Math.floor(count / A.archerEvery)) };
    want.soldier = count - want.archer;
    this.gatherLeft = CONFIG.map.towers.map((_, l) => {
      const r = this.rallyPoint(l), creeps = this.laneCreeps(l);
      let i = creeps.length;
      for (const kind of ['soldier', 'archer']) {
        const have = creeps.filter(a => a.kind === kind).length;
        for (let n = have; n < want[kind]; n++, i++) {
          const s = this.slotAround(r, i);
          sc.spawnAlly(kind, s.x, s.y, level, l);
        }
      }
      this.recallLanes(l);
      return A.regroupWait;
    });
  }

  // Where lane `l`'s creeps gather: the map's `rally[l]` (map editor: Rally tool).
  rallyPoint(l) {
    const r = CONFIG.map.rally[l];
    return { x: CONFIG.px(r.x), y: CONFIG.px(r.y) };
  }

  // Where lane `l`'s creeps (and its co-op bot, SimBot.waitPoint) hold between waves and gather before marching:
  // `allies.holdAhead` tiles in front of the lane's outermost standing tower, down the lane toward its enemy spawn;
  // the rally point once the lane has no tower left. Walked on the building-free layer, as the creeps walk (ghosts).
  // Cached per lane by its outermost tower (that layer never changes), so the per-frame gather check doesn't re-walk
  // the flow field.
  holdPoint(l) {
    const sc = this.scene, p = sc.pathing, T = CONFIG.TILE, free = p.layer(true);
    let out = null;
    for (const t of sc.towers) if (t.alive && t.lane === l && (!out || t.order > out.order)) out = t;
    if (!out) return this.rallyPoint(l);
    const hit = this.holdCache[l];
    if (hit && hit.tower === out) return hit.pt;
    let pt = p.nearestWalkable(out.x, out.y, CONFIG.allies.slotSnap, true);
    for (let i = 0; i < CONFIG.allies.holdAhead; i++) {
      const n = p.flowNext(pt.x, pt.y, free.spawnDist[l]);
      if (!n) break;
      pt = { x: n.tx * T + T / 2, y: n.ty * T + T / 2 };
    }
    this.holdCache[l] = { tower: out, pt };
    return pt;
  }

  // Slot `i` of a small spiral around point `r` (a rally or hold point), so the group doesn't stack (moved onto
  // walkable terrain: creeps stand inside buildings as they walk through them).
  slotAround(r, i) {
    const a = i * 2.4;
    return this.scene.pathing.nearestWalkable(r.x + Math.cos(a) * (8 + i * 3), r.y + Math.sin(a) * (8 + i * 3), CONFIG.allies.slotSnap, true);
  }

  // Living creeps of lane `l`.
  laneCreeps(l) { return this.scene.allies.filter(a => a.alive && a.lane === l); }

  // Send every living creep of lane `l` (or of every lane) to its slot around the lane's hold point.
  recallLanes(l) {
    const lanes = l == null ? CONFIG.map.towers.map((_, i) => i) : [l];
    for (const lane of lanes) {
      const r = this.holdPoint(lane);
      this.laneCreeps(lane).forEach((a, i) => a.holdAt(this.slotAround(r, i)));
    }
  }

  // After a wave starts, each lane marches once all its creeps are near its hold point or regroupWait runs out.
  updateGather(dt) {
    if (!this.gatherLeft) return;
    const A = CONFIG.allies, allies = this.scene.allies;
    for (let l = 0; l < this.gatherLeft.length; l++) {
      const t = this.gatherLeft[l];
      if (t <= 0) continue;
      const left = t - dt;
      this.gatherLeft[l] = left;
      const r = this.holdPoint(l);
      let ready = true;
      for (let i = 0; i < allies.length; i++) {
        const a = allies[i];
        if (!a.alive || a.lane !== l) continue;
        const dx = a.x - r.x, dy = a.y - r.y;
        if (dx * dx + dy * dy > A.regroupRadius * A.regroupRadius) { ready = false; break; }
      }
      if (ready || left <= 0) {
        this.gatherLeft[l] = 0;
        for (let i = 0; i < allies.length; i++) { const a = allies[i]; if (a.alive && a.lane === l) a.march(); }
      }
    }
  }

  spawnPoint(lane) {
    const T = CONFIG.TILE, s = CONFIG.map.spawns[lane];
    return { x: s.x * T, y: s.y * T };
  }

  get hostileCount() {
    let n = 0;
    const enemies = this.scene.enemies;
    for (let i = 0; i < enemies.length; i++) if (enemies[i].alive) n++;
    for (const q of this.queues) n += q.items.length;
    return n;
  }
}
