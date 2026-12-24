// End-of-run statistics for the game-over screen, one per player (player.matchStats, built in browser/server runs), seen
// by that player: "hero" is its hero, its gold and deaths; teammates' heroes count as team damage (`teammates`).
// Hooks: Combat.dealDamage → onDamage, the player's Economy.add/spend → goldIn/goldOut; the rest comes
// from scene events. Everything accumulates into `this.d`, a plain JSON-safe object; finish() adds the end-of-run
// totals. Damage is HP actually removed (overkill and shields excluded), the same number SimRecorder reports.
//
// finish() → {
//   heroKey, skills: [id], time, wave, wavesCleared, level, kills, unspent, score,
//   dmg: { attack, skills: {id: dmg}, other, laneTowers, creeps, buildings: {type: dmg}, keep, teammates },   dealt to enemies
//   crits: {n, dmg}, best: {dmg, src: 'attack' | skill id | 'other'}, casts: {id: n},
//   taken: { hero, keep, towers, buildings, creeps }, takenBy: {enemy type: dmg to the hero},
//   deaths, deadTime, towersLost, towersTotal, buildingsLost,
//   goldIn: { passive, mines, bounty, wave, skip, sell }, goldOut: { build, upgrade, keep, reroll },
//   killsBy: { hero, laneTowers, creeps, buildings, keep, teammates, other },
//   bosses: [{type, wave, secs}]   secs = first damage to death, null if it was still alive,
//   waves: [{wave, secs, hero, team, gold, deaths}]   per wave started: hero/team damage dealt, gold earned,
//   items: {key: level}, ascensions: {skill id: tier},
// }

class MatchStats {
  constructor(scene, player) {
    this.scene = scene;
    this.player = player;
    this.d = {
      dmg: { attack: 0, skills: {}, other: 0, laneTowers: 0, creeps: 0, buildings: {}, keep: 0, teammates: 0 },
      crits: { n: 0, dmg: 0 }, best: { dmg: 0, src: null }, casts: {},
      taken: { hero: 0, keep: 0, towers: 0, buildings: 0, creeps: 0 }, takenBy: {},
      deaths: 0, deadTime: 0, towersLost: 0, buildingsLost: 0, towersBuilt: 0,
      goldIn: { passive: 0, mines: 0, bounty: 0, wave: 0, skip: 0, sell: 0 }, goldOut: { build: 0, upgrade: 0, keep: 0, reroll: 0 },
      killsBy: { hero: 0, laneTowers: 0, creeps: 0, buildings: 0, keep: 0, teammates: 0, other: 0 },
      bosses: [], waves: [],
    };
    this.bossT = new Map();   // boss → time of its first damage
    this.diedAt = null;
    // scene.events outlives a scene restart: unsubscribe on shutdown
    const ev = scene.events, subs = [], on = (n, f) => { ev.on(n, f); subs.push([n, f]); };
    ev.once('shutdown', () => subs.forEach(([n, f]) => ev.off(n, f)));
    const mine = (h) => h === player.hero;
    on('skillCast', (k, h) => { if (mine(h)) { const id = h.skillIds[k]; this.d.casts[id] = (this.d.casts[id] || 0) + 1; } });
    on('heroDied', (h) => { if (mine(h)) { this.d.deaths++; this.diedAt = this.now(); if (this.cur) this.cur.deaths++; } });
    on('heroRespawn', (h) => { if (mine(h)) this.closeDeath(); });
    on('towerLost', () => { this.d.towersLost++; });
    on('buildingLost', () => { this.d.buildingsLost++; });
    on('waveStart', (n) => { this.cur = { wave: n, t0: this.now(), hero: 0, team: 0, gold: 0, deaths: 0 }; this.d.waves.push(this.cur); });
  }

  now() { return this.scene.stats.time; }

  closeDeath() {
    if (this.diedAt == null) return;
    this.d.deadTime += this.now() - this.diedAt;
    this.diedAt = null;
  }

  // Which player-side bucket dealt a hit to an enemy: 'attack' | 'skill' | 'other' (the local hero), or a team source.
  static sourceOf(opts, keep, me) {
    const s = opts.source;
    if (!s) return 'other';
    if (s.isHero && s !== me) return 'teammates';
    if (s.isHero) return opts.skill ? 'skill' : opts.isAttack && !opts.thorns ? 'attack' : 'other';
    if (s === keep) return 'keep';
    if (s.isBuilding) return 'buildings';
    if (s.isTower) return 'laneTowers';
    if (s.kind) return 'creeps';
    return 'other';
  }

  // Combat.dealDamage: `dmg` is the HP removed.
  onDamage(target, dmg, opts, killed) {
    const d = this.d, sc = this.scene;
    if (target.team !== 'enemy') {
      if (target === this.player.hero) {
        d.taken.hero += dmg;
        const t = opts.source && opts.source.type || 'unknown';
        d.takenBy[t] = (d.takenBy[t] || 0) + dmg;
      } else if (target === sc.keep) d.taken.keep += dmg;
      else if (target.isTower) d.taken.towers += dmg;
      else if (target.isBuilding) d.taken.buildings += dmg;
      else if (!target.isHero) d.taken.creeps += dmg;
      return;
    }
    const me = this.player.hero, src = MatchStats.sourceOf(opts, sc.keep, me), hero = !!opts.source && opts.source === me;
    if (src === 'skill') d.dmg.skills[opts.skill] = (d.dmg.skills[opts.skill] || 0) + dmg;
    else if (src === 'buildings') d.dmg.buildings[opts.source.type] = (d.dmg.buildings[opts.source.type] || 0) + dmg;
    else d.dmg[src] += dmg;
    if (hero) {
      if (opts.crit) { d.crits.n++; d.crits.dmg += dmg; }
      if (dmg > d.best.dmg) { d.best.dmg = dmg; d.best.src = src === 'skill' ? opts.skill : src; }
    }
    if (this.cur) { if (hero) this.cur.hero += dmg; else this.cur.team += dmg; }
    if (killed) d.killsBy[hero ? 'hero' : src]++;
    if (target.isBoss) {
      if (!this.bossT.has(target)) this.bossT.set(target, { t: this.now(), wave: sc.waves.wave });
      if (killed) {
        const b = this.bossT.get(target);
        d.bosses.push({ type: target.type, wave: b.wave, secs: +(this.now() - b.t).toFixed(1) });
        this.bossT.delete(target);
      }
    }
  }

  // Economy.add (source 'tick' | 'skip' | 'bounty' | 'sell') and WaveManager.payout ('wave', 'mines').
  goldIn(source, amount) {
    const g = this.d.goldIn;
    if (source === 'tick') {   // one stream in Economy: split it by the passive share of the current rate
      const rate = this.player.economy.rate, passive = amount * Math.min(1, CONFIG.economy.passive * this.player.economy.share / rate);
      g.passive += passive; g.mines += amount - passive;
    } else if (source in g) g[source] += amount;
    else return;
    if (this.cur) this.cur.gold += amount;
  }

  // Economy.spend: kind 'build' | 'upgrade' | 'keep' | 'reroll' (item offers).
  goldOut(kind, cost) { if (kind in this.d.goldOut) this.d.goldOut[kind] += cost; }

  // The finished run (see the shape at the top). Safe to call more than once.
  finish(score) {
    const sc = this.scene, me = this.player, h = me.hero, d = this.d, r = (o) => { for (const k in o) if (typeof o[k] === 'number') o[k] = Math.round(o[k]); return o; };
    this.closeDeath();
    if (this.cur) { this.cur.secs = Math.round(this.now() - this.cur.t0); }
    const out = JSON.parse(JSON.stringify(d));
    out.waves.forEach(w => { if (w.secs == null) w.secs = 0; delete w.t0; r(w); });
    for (const [b, v] of this.bossT) if (b.alive) out.bosses.push({ type: b.type, wave: v.wave, secs: null });
    r(out.dmg); r(out.dmg.skills); r(out.dmg.buildings); r(out.taken); r(out.takenBy); r(out.goldIn); r(out.crits);
    out.deadTime = Math.round(out.deadTime); out.best.dmg = Math.round(out.best.dmg);
    return Object.assign(out, {
      heroKey: me.heroKey, skills: SKILL_KEYS.map(k => h.skillIds[k]), time: Math.round(this.now()),
      wave: sc.waves.wave, wavesCleared: sc.stats.wavesCleared, level: h.level, kills: sc.stats.kills,
      unspent: me.economy.gold, score: score || 0, towersTotal: sc.towers.length,
      items: Object.assign({}, h.itemLevels), ascensions: Object.fromEntries(SKILL_KEYS.map(k => [h.skillIds[k], h.skillTiers[k] || 0])),
      relics: me.relics ? me.relics.owned.slice() : [],
      synergies: h.synergies ? [...h.synergies] : [],
      eventsCompleted: sc.stats.eventsCompleted || 0,
      endlessWave: sc.waves.endless ? sc.stats.wavesCleared : 0,
      mapId: CONFIG.map.id,
      difficulty: CONFIG.difficultyId,
    });
  }

  // Derived totals shared by the game-over screen and the run history.
  static totals(s) {
    const sum = (o) => Object.values(o).reduce((a, b) => a + b, 0);
    const spell = sum(s.dmg.skills), hero = s.dmg.attack + spell + s.dmg.other;
    const alive = Math.max(1, s.time - s.deadTime);
    return {
      spell, hero, team: s.dmg.laneTowers + s.dmg.creeps + sum(s.dmg.buildings) + s.dmg.keep + (s.dmg.teammates || 0),
      dps: hero / alive, goldIn: sum(s.goldIn), goldOut: sum(s.goldOut),
    };
  }

  // Run history in localStorage (CONFIG.score.historyKey): newest last, capped. Returns the previous run and the
  // best earlier run with the same hero, both before this one is added (an `unranked` run, GameScene.unranked, is not).
  static record(s, unranked = false) {
    const key = CONFIG.score.historyKey, t = MatchStats.totals(s);
    let runs = [];
    try { runs = JSON.parse(localStorage.getItem(key) || '[]'); if (!Array.isArray(runs)) runs = []; } catch (e) { runs = []; }
    const prev = runs[runs.length - 1] || null;
    const best = runs.filter(x => x.hero === s.heroKey).reduce((a, x) => (!a || x.score > a.score ? x : a), null);
    if (unranked) return { prev, best };
    runs.push({ hero: s.heroKey, score: s.score, wave: s.wave, time: s.time, kills: s.kills, level: s.level,
      heroDmg: Math.round(t.hero), dps: Math.round(t.dps), gold: t.goldIn, deaths: s.deaths, at: Date.now() });
    try { localStorage.setItem(key, JSON.stringify(runs.slice(-CONFIG.score.historyMax))); } catch (e) { /* ignore */ }
    return { prev, best };
  }
}
