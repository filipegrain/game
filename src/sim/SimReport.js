// Balance simulation report: aggregates SimRecorder results, raises balance flags and renders Markdown.

const SimReport = {
  mean(a) { return a.length ? a.reduce((s, x) => s + x, 0) / a.length : 0; },
  // standard error of the mean (0 below two samples)
  se(a) { if (a.length < 2) return 0; const m = this.mean(a); return Math.sqrt(a.reduce((s, x) => s + (x - m) ** 2, 0) / (a.length - 1) / a.length); },
  // the middle one or two items of `a` ordered by key(item): the items the median averages
  medianItems(a, key = (x) => x) { const s = a.slice().sort((x, y) => key(x) - key(y)), m = s.length >> 1; return s.length % 2 ? [s[m]] : s.slice(m - 1, m + 1); },
  median(a) { return this.mean(this.medianItems(a)); },
  // A stat is { mean, se, bySeed? }: a mean over seeds, its standard error, and optionally the per-seed values.
  // mean of stats, with the standard error carried through (paired by seed when every stat has bySeed)
  meanStat(a) {
    if (!a.length) return { mean: 0, se: 0 };
    let bySeed = null;
    if (a.every(s => s.bySeed)) {
      const keys = Object.keys(a[0].bySeed);
      if (keys.length && a.every(s => keys.every(k => k in s.bySeed))) {
        bySeed = {};
        for (const k of keys) bySeed[k] = this.mean(a.map(s => s.bySeed[k]));
      }
    }
    const mean = this.mean(a.map(x => x.mean));
    if (bySeed) return { mean, se: this.se(Object.values(bySeed)), bySeed };
    return { mean, se: Math.hypot(...a.map(x => x.se)) / a.length };
  },
  // median of stats (the mean of the middle one or two)
  medianStat(a) { return this.meanStat(this.medianItems(a, x => x.mean)); },
  // Per-seed paired differences a - b over shared seeds, or null when fewer than two seeds overlap.
  pairedDiffs(a, b) {
    if (!a.bySeed || !b.bySeed) return null;
    const keys = Object.keys(a.bySeed).filter(k => k in b.bySeed);
    return keys.length >= 2 ? keys.map(k => a.bySeed[k] - b.bySeed[k]) : null;
  },
  // Standard error of the paired difference a - b over their shared seeds (falls back to independent SEs).
  differenceSe(a, b) {
    const diffs = this.pairedDiffs(a, b);
    return diffs ? this.se(diffs) : Math.hypot(a.se, b.se);
  },
  // is the gap between two stats beyond `k` standard errors of the difference? (smaller gaps are seed luck)
  beyondNoise(a, b, k) {
    const diffs = this.pairedDiffs(a, b);
    if (diffs) {
      const dse = this.se(diffs);
      return dse > 0 ? Math.abs(this.mean(diffs)) > k * dse : Math.abs(this.mean(diffs)) > 0;
    }
    return Math.abs(a.mean - b.mean) > k * Math.hypot(a.se, b.se);
  },
  sumInto(dst, src) { for (const k in src) dst[k] = (dst[k] || 0) + src[k]; return dst; },
  pct(x, total) { return total > 0 ? Math.round(x / total * 1000) / 10 : 0; },
  // k: a hero key or a build 'hero/loadout' ('mixed/warrior+mage+archer' for a mixed party)
  heroName(k) {
    const [h, l] = k.split('/');
    if (h === 'mixed') return 'Party · ' + (l || '').split('+').map(x => CONFIG.heroes[x] ? CONFIG.heroes[x].name : x).join(' + ');
    return (CONFIG.heroes[h] ? CONFIG.heroes[h].name : h) + (l ? ' · ' + l : '');
  },
  skillName(h, id) { return CONFIG.skills[h] && CONFIG.skills[h][id] ? CONFIG.skills[h][id].name : id; },
  isSkillDamage(k) { return k.startsWith('hero:') && !['hero:attack', 'hero:chain', 'hero:thorns', 'hero:combo', 'hero:relic'].includes(k); },
  stratName(k) { return CONFIG.sim.strategies[k] ? CONFIG.sim.strategies[k].label : k; },
  // Enemy and boss ids both appear in the damage categories; neither has to be in CONFIG.enemies.
  enemyName(type) {
    return (CONFIG.enemies[type] && CONFIG.enemies[type].name) || (CONFIG.bosses[type] && CONFIG.bosses[type].name) || type;
  },

  // The CONFIG.modes key a report's settings played (reports older than the modes: the default).
  modeOf(settings) { return (settings.match && settings.match.mode) || CONFIG.defaultMatch().mode; },

  // Its name, '' for the default mode.
  modeLabel(settings) {
    const id = this.modeOf(settings);
    return id === CONFIG.defaultMatch().mode ? '' : (CONFIG.modes[id] || { name: id }).name;
  },

  // A scenario's heading: '3 Mechs · normal', plus the mode when it is not the default.
  scenarioName(sc, settings) {
    return [sc.players + ' Mechs', sc.difficulty, this.modeLabel(settings)].filter(Boolean).join(' · ');
  },

  // ------------------------------------------------------------------ aggregate
  build(runs, settings, meta) {
    const combos = {};
    for (const r of runs) {
      const build = r.hero + '/' + r.loadout, key = build + '|' + r.strategy;   // build = 'hero/loadout'
      (combos[key] = combos[key] || { build, hero: r.hero, strategy: r.strategy, runs: [] }).runs.push(r);
    }
    const list = Object.values(combos).map(c => this.aggregate(c, settings));
    const report = {
      version: 1,
      generated: new Date().toISOString(),
      settings, meta: Object.assign({ completed: runs.length }, meta),
      config: { startGold: CONFIG.startGold, waves: CONFIG.waves, heroes: CONFIG.heroes, skills: CONFIG.skills, buildings: CONFIG.buildings, items: CONFIG.items, keep: CONFIG.keep, sim: CONFIG.sim },
      combos: list,
      towerValue: this.towerValue(runs),
      skills: this.skillTable(runs),
      flags: [],
      runs,
    };
    report.flags = this.flags(report);
    return report;
  },

  // Group boss fight durations by (wave, type), sorted by wave then type.
  groupBossFights(runs) {
    const map = new Map();
    for (const r of runs) {
      for (const [type, wave, secs] of (r.bossFights || [])) {
        const key = `${wave}|${type}`;
        let entry = map.get(key);
        if (!entry) map.set(key, entry = { wave, type, times: [] });
        entry.times.push(secs);
      }
    }
    return [...map.values()].sort((a, b) => a.wave - b.wave || a.type.localeCompare(b.type));
  },

  // ------------------------------------------------------------------ summary
  // Idle-hero share of each build's best active strategy, used by the idle flag.
  idleRatios(C) {
    const out = [];
    for (const b of [...new Set(C.map(c => c.build))]) {
      const idle = C.find(c => c.build === b && c.strategy === 'idle');
      const best = C.filter(c => c.build === b && c.strategy !== 'idle').reduce((a, c) => !a || c.waves.mean > a.waves.mean ? c : a, null);
      if (idle && best && best.waves.mean > 0) out.push({ build: b, idle, best, frac: idle.waves.mean / best.waves.mean });
    }
    return out;
  },

  aggregate(c, settings) {
    const R = c.runs, waves = R.map(r => r.wavesCleared);
    const dmg = {}, kills = {}, keepDmg = {}, heroDmg = {}, casts = {}, goldIn = {}, goldOut = {};
    const relics = {}, synergies = {}, towerSpecDamage = {}, towerSpecs = {};
    const mapEvents = { total: 0, success: 0, byType: {} };
    for (const r of R) {
      this.sumInto(dmg, r.damage); this.sumInto(kills, r.kills_by); this.sumInto(keepDmg, r.keepDamage);
      this.sumInto(heroDmg, r.heroDamage); this.sumInto(casts, r.casts); this.sumInto(goldIn, r.goldIn); this.sumInto(goldOut, r.goldOut);
      this.sumInto(relics, r.relics || {}); this.sumInto(synergies, r.synergies || {}); this.sumInto(towerSpecDamage, r.towerSpecDamage || {});
      this.sumInto(towerSpecs, r.towerSpecs || {});
      if (r.mapEvents) {
        mapEvents.total += r.mapEvents.total || 0; mapEvents.success += r.mapEvents.success || 0;
        for (const [t, v] of Object.entries(r.mapEvents.byType || {})) {
          const o = mapEvents.byType[t] = mapEvents.byType[t] || { total: 0, success: 0 };
          o.total += v.total || 0; o.success += v.success || 0;
        }
      }
    }
    const bySeed = {};
    for (const r of R) bySeed[r.seed] = r.wavesCleared;
    // Keep HP % after selected waves (mean over runs that cleared that wave)
    const keepHpAt = {};
    for (let w = 5; w <= settings.waveCap; w += 5) {
      const v = R.map(r => (r.waves.find(x => x[0] === w) || [])[2]).filter(x => x != null);
      if (v.length) keepHpAt[w] = Math.round(this.mean(v));
    }
    // first purchase wave per item
    const firstItem = {};
    for (const r of R) {
      const seen = {};
      for (const [w, kind, key] of r.purchases) if (kind === 'item' && !seen[key]) { seen[key] = 1; (firstItem[key] = firstItem[key] || []).push(w); }
    }
    for (const k in firstItem) firstItem[k] = Math.round(this.mean(firstItem[k]) * 10) / 10;
    return {
      build: c.build, hero: c.hero, strategy: c.strategy, n: R.length,
      waves: { mean: Math.round(this.mean(waves) * 10) / 10, se: this.se(waves), min: Math.min(...waves), max: Math.max(...waves), bySeed },
      capped: R.filter(r => r.end === 'cap' || r.end === 'won').length, stalled: R.filter(r => r.end === 'stalled').length,
      errors: R.filter(r => r.end === 'error').length, errorText: (R.find(r => r.error) || {}).error || '',
      time: Math.round(this.mean(R.map(r => r.time))),
      heroLevel: Math.round(this.mean(R.map(r => r.heroLevel)) * 10) / 10,
      heroDeaths: Math.round(this.mean(R.map(r => r.heroDeaths.length)) * 10) / 10,
      keepLevel: Math.round(this.mean(R.map(r => r.keepLevel)) * 10) / 10,
      goldEarned: Math.round(this.mean(R.map(r => r.goldEarned))),
      goldUnspent: Math.round(this.mean(R.map(r => r.goldUnspent))),
      damage: dmg, kills, keepDamage: keepDmg, heroDamage: heroDmg, casts, goldIn, goldOut, keepHpAt, firstItem,
      relics, synergies, mapEvents, towerSpecDamage, towerSpecs,
      behaviour: this.behaviour(R),
    };
  },

  // Mean of each run's SimRecorder behaviour; wasted = share of damaging-skill casts that hit no enemy.
  behaviour(R) {
    const B = R.map(r => r.behaviour).filter(Boolean);
    if (!B.length) return null;
    const m = (f) => Math.round(this.mean(B.map(f)) * 1000) / 1000;
    const sum = (o) => Object.values(o).reduce((a, b) => a + b, 0);
    let none = 0, all = 0;
    R.forEach((r) => {
      const b = r.behaviour;
      if (!b) return;
      none += sum(b.castsNoHit);
      for (const id in b.castsNoHit) all += r.casts[id] || 0;
    });
    return {
      wastedCasts: all ? Math.round(none / all * 1000) / 1000 : 0,
      idleShare: m(b => b.hostileTime ? b.idleHostile / b.hostileTime : 0),
      telegraphDamage: Math.round(m(b => b.telegraphDamage)),
      retargetsPerMin: m(b => b.retargetsPerMin),
      creepOffLane: m(b => b.creepOffLane),
    };
  },

  // Damage per gold for each building type and for Keep levels (Keep arrows + allies).
  towerValue(runs) {
    const out = {};
    const add = (k, dmg, gold) => { const o = out[k] = out[k] || { damage: 0, gold: 0 }; o.damage += dmg; o.gold += gold; };
    for (const r of runs) {
      for (const t of ['arrow', 'cannon', 'frost']) if (r.goldOut[t]) add(t, r.damage['tower:' + t] || 0, r.goldOut[t]);
      if (r.goldOut.keep) add('keep levels (Keep arrows only)', (r.damage.keep || 0), r.goldOut.keep);
    }
    for (const k in out) out[k].perGold = out[k].gold ? Math.round(out[k].damage / out[k].gold * 10) / 10 : 0;
    return out;
  },

  // Per hero class and skill id: casts, damage per cast, share of hero damage in the runs that took it (active-hero runs only).
  skillTable(runs) {
    const out = {};
    for (const r of runs) {
      if (CONFIG.sim.strategies[r.strategy] && CONFIG.sim.strategies[r.strategy].hero === 'idle') continue;
      if (!CONFIG.sim.loadouts[r.hero]) continue;   // mixed parties: skill attribution is per-seat, not one hero
      const o = out[r.hero] = out[r.hero] || { minutes: 0, heroDamage: 0, keys: {} };
      let heroDmg = 0;
      for (const k in r.damage) if (k.startsWith('hero:')) heroDmg += r.damage[k];
      o.minutes += r.time / 60;
      o.heroDamage += heroDmg;
      for (const id of CONFIG.sim.loadouts[r.hero][r.loadout]) {
        const s = o.keys[id] = o.keys[id] || { casts: 0, damage: 0, minutes: 0, ofHero: 0 };
        s.casts += r.casts[id] || 0;
        s.damage += r.damage['hero:' + id] || 0;
        s.minutes += r.time / 60;
        s.ofHero += heroDmg;
      }
      const a = o.keys.attack = o.keys.attack || { casts: 0, damage: 0 };
      a.damage += (r.damage['hero:attack'] || 0) + (r.damage['hero:chain'] || 0);
    }
    for (const h in out) {
      const o = out[h];
      for (const k in o.keys) {
        const s = o.keys[k];
        s.perCast = s.casts ? Math.round(s.damage / s.casts) : 0;
        s.perMin = (s.minutes || o.minutes) ? Math.round(s.casts / (s.minutes || o.minutes) * 10) / 10 : 0;
        s.share = this.pct(s.damage, s.ofHero || o.heroDamage);
      }
    }
    return out;
  },

  // ------------------------------------------------------------------ flags
  flags(rep) {
    const F = CONFIG.sim.flags, flags = [], C = rep.combos;
    const get = (h, s) => C.find(c => c.build === h && c.strategy === s);
    const builds = [...new Set(C.map(c => c.build))];
    const strats = [...new Set(C.map(c => c.strategy))];
    const active = strats.filter(s => CONFIG.sim.strategies[s].hero !== 'idle');
    // active strategies that also build: the pool for class / trap / dominance stats (Só Mech is only a baseline)
    const builders = active.filter(s => CONFIG.sim.strategies[s].opening.length || CONFIG.sim.strategies[s].loop.length);
    const cap = rep.settings.waveCap;
    const add = (severity, area, text) => flags.push({ severity, area, text });

    // class vs class: median build of each class (build = mean waves over active strategies),
    // with the standard error carried through the same mean and median
    const buildStat = (h) => this.meanStat(builders.map(s => get(h, s)).filter(Boolean).map(c => c.waves));
    const classes = [...new Set(C.map(c => c.hero))].filter(h => CONFIG.heroes[h]);
    const classStat = {};
    for (const k of classes) classStat[k] = this.medianStat(builds.filter(b => b.startsWith(k + '/')).map(buildStat));
    rep.classStat = classStat;
    rep.noiseSe = F.noiseSe;
    // gaps flag only beyond F.noiseSe standard errors (beyondNoise), here and for strategies below
    for (let i = 0; i < classes.length; i++) for (let j = i + 1; j < classes.length; j++) {
      const a = classes[i], b = classes[j], wa = classStat[a].mean, wb = classStat[b].mean;
      if (!wa || !wb) continue;
      const hi = wa >= wb ? a : b, ratio = Math.max(wa, wb) / Math.min(wa, wb), noise = F.noiseSe * this.differenceSe(classStat[a], classStat[b]);
      if (ratio >= F.heroRatio && this.beyondNoise(classStat[a], classStat[b], F.noiseSe)) add('high', 'Heroes', `${this.heroName(hi)} survives ${ratio.toFixed(2)}× longer than ${this.heroName(hi === a ? b : a)} (median build ${Math.max(wa, wb).toFixed(1)} vs ${Math.min(wa, wb).toFixed(1)} waves over active strategies, noise ±${noise.toFixed(1)}).`);
    }
    // strategy dominance / traps
    const idleRatios = this.idleRatios(C);
    for (const h of builds) {
      const cs = builders.map(s => get(h, s)).filter(Boolean);
      if (cs.length < 2) continue;
      const medStat = this.medianStat(cs.map(c => c.waves)), med = medStat.mean;
      const best = cs.reduce((a, b) => b.waves.mean > a.waves.mean ? b : a), worst = cs.reduce((a, b) => b.waves.mean < a.waves.mean ? b : a);
      if (med > 0 && best.waves.mean / med >= F.strategyRatio && this.beyondNoise(best.waves, medStat, F.noiseSe)) add('medium', 'Strategies', `${this.heroName(h)}: ${this.stratName(best.strategy)} dominates (${best.waves.mean} waves vs median ${med}).`);
      if (worst.waves.mean > 0 && med / worst.waves.mean >= F.strategyRatio && this.beyondNoise(worst.waves, medStat, F.noiseSe)) add('medium', 'Strategies', `${this.heroName(h)}: ${this.stratName(worst.strategy)} is a trap (${worst.waves.mean} waves vs median ${med}).`);
      const idle = idleRatios.find(x => x.build === h);
      if (idle && idle.frac >= F.idleShare) add('high', 'Heroes', `${this.heroName(h)}: an idle hero reaches ${idle.idle.waves.mean} waves, ${Math.round(idle.frac * 100)}% of the best active strategy (${idle.best.waves.mean}). The hero matters little.`);
    }
    // tower value
    const tv = rep.towerValue, towers = ['arrow', 'cannon', 'frost'].filter(t => tv[t] && tv[t].gold > 0);
    if (towers.length >= 2) {
      const med = this.median(towers.map(t => tv[t].perGold));
      for (const t of towers) {
        const r = tv[t].perGold / (med || 1);
        if (r >= F.towerValueRatio) add('medium', 'Buildings', `${CONFIG.buildings[t].name} is strong: ${tv[t].perGold} damage per gold vs median ${med}.`);
        else if (r <= 1 / F.towerValueRatio) add('medium', 'Buildings', `${CONFIG.buildings[t].name} is weak: ${tv[t].perGold} damage per gold vs median ${med}.`);
      }
    }
    // skills
    for (const h in rep.skills) if (CONFIG.skills[h]) for (const id in rep.skills[h].keys) {
      const s = rep.skills[h].keys[id];
      if (id === 'attack' || CONFIG.skills[h][id].utility) continue;
      if (s.share / 100 < F.lowSkillShare) add('low', 'Skills', `${this.heroName(h)} ${this.skillName(h, id)}: ${s.share}% of hero damage (${s.casts} casts, ${s.perCast} dmg/cast).`);
    }
    // Keep damage by enemy type
    const kd = {};
    for (const c of C) this.sumInto(kd, c.keepDamage);
    const kdTot = Object.values(kd).reduce((a, b) => a + b, 0);
    for (const t in kd) if (kdTot > 0 && kd[t] / kdTot > F.keepDamageShare) add('medium', 'Enemies', `${this.enemyName(t)} deals ${this.pct(kd[t], kdTot)}% of all Keep damage.`);
    // win rate of the building strategies vs the difficulty's target range (set for the default mode only)
    const diffId = rep.settings.match && rep.settings.match.difficulty, range = this.modeOf(rep.settings) === CONFIG.defaultMatch().mode && F.winRange[diffId];
    if (range) {
      const runs = rep.runs.filter(r => builders.includes(r.strategy));
      if (runs.length) {
        const rate = runs.filter(r => r.end === 'won' || r.end === 'cap').length / runs.length;
        if (rate < range[0] || rate > range[1]) add('medium', 'Difficulty', `Win rate on ${diffId} is ${Math.round(rate * 100)}% over ${runs.length} building runs (target ${Math.round(range[0] * 100)}-${Math.round(range[1] * 100)}%).`);
      }
    }
    // boss fights: median per wave and boss type must reach F.bossFightMin s
    for (const { wave, type, times } of this.groupBossFights(rep.runs)) {
      const med = this.median(times);
      if (times.length >= F.bossFightMinKills && med < F.bossFightMin) add('medium', 'Bosses', `Wave ${wave} ${this.enemyName(type)}: median fight ${Math.round(med)} s over ${times.length} kills (min ${F.bossFightMin} s).`);
    }
    // early losses, caps, stalls
    for (const c of C) {
      const name = `${this.heroName(c.build)} · ${this.stratName(c.strategy)}`;
      if (c.waves.min < F.earlyLossWave) add('high', 'Runs', `${name}: a run fell before wave ${F.earlyLossWave} (min ${c.waves.min}).`);
      if (c.capped === c.n) add('low', 'Runs', `${name}: every run reached the wave cap (${cap}). Raise the cap to tell it apart.`);
      if (c.errors) add('high', 'Runs', `${name}: ${c.errors} run(s) crashed with a game exception: ${c.errorText}`);
    }
    const order = { high: 0, medium: 1, low: 2 };
    return flags.sort((a, b) => order[a.severity] - order[b.severity]);
  },

  // ------------------------------------------------------------------ summary
  // One line per build × strategy, for the terminal: waves cleared, how runs ended, what hit the Keep, who dealt damage.
  behaviourLine(b) {
    if (!b) return '';
    const pc = (x) => Math.round(x * 100) + '%';
    return `ai: wasted ${pc(b.wastedCasts)} idle ${pc(b.idleShare)} telegraph ${b.telegraphDamage} retarget ${b.retargetsPerMin}/min offlane ${pc(b.creepOffLane)}`;
  },

  summary(rep) {
    const pad = (x, n) => String(x).padEnd(n);
    const share = (o, n) => {
      const tot = Object.values(o).reduce((a, b) => a + b, 0);
      return Object.entries(o).sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, v]) => `${k} ${Math.round(v / tot * 100)}%`).join(', ') || '–';
    };
    const sources = (dmg) => {
      const g = {};
      for (const k in dmg) {
        const grp = k.startsWith('hero:') ? 'hero' : k.startsWith('tower:') ? 'towers' : k === 'laneTower' ? 'lane towers' : k === 'keep' ? 'Keep' : k.startsWith('ally:') ? 'creeps' : 'other';
        g[grp] = (g[grp] || 0) + dmg[k];
      }
      const skills = {};
      for (const k in dmg) if (k.startsWith('hero:')) skills[k.slice(5)] = dmg[k];
      return share(g, 4) + ` (hero: ${share(skills, 3)})`;
    };
    const ends = (c) => {
      const n = {};
      for (const r of rep.runs) if (r.hero + '/' + r.loadout === c.build && r.strategy === c.strategy) n[r.end] = (n[r.end] || 0) + 1;
      return Object.entries(n).map(([k, v]) => (k === 'keep' ? 'Keep lost' : k) + ' ' + v).join(', ');
    };
    const diffLabel = rep.settings.match && rep.settings.match.difficulty ? `, ${rep.settings.match.difficulty}` : '', modeLabel = this.modeLabel(rep.settings);
    const L = [`Waves cleared (cap ${rep.settings.waveCap}, ${rep.settings.players || CONFIG.coop.minPlayers} player(s)${diffLabel}${modeLabel && ', ' + modeLabel}): mean [min-max] · run ends · hero deaths per run · AI behaviour (wasted skill casts, idle hero, boss telegraph damage taken, enemy retargets, creeps off lane) · Keep damage by enemy · damage dealt by source`];
    for (const c of rep.combos) {
      const w = c.waves;
      L.push(`${pad(this.heroName(c.build), 18)} ${pad(this.stratName(c.strategy), 10)} ${pad(`${w.mean} [${w.min}-${w.max}]`, 13)} ${pad(ends(c), 20)} `
        + `${pad('deaths ' + c.heroDeaths, 11)} ${pad(this.behaviourLine(c.behaviour), 60)} Keep hit by ${pad(share(Object.fromEntries(Object.entries(c.keepDamage).map(([k, v]) => [this.enemyName(k), v])), 2), 26)} ${sources(c.damage)}`);
      if (c.errors) L.push(`  ${c.errors} run(s) crashed: ${c.errorText}`);
    }
    return L.join('\n');
  },

  // ------------------------------------------------------------------ compare
  // Text comparing `current` ([{ sc, rep }]) against the scenarios of a previous report JSON (`prev`); `label` names it.
  compare(prev, current, label) {
    const oldScenarios = prev.scenarios || [];
    const oldScenario = (sc, mode) => oldScenarios.find(o => {
      const s = o.settings || {};
      const diff = (s.match && s.match.difficulty) || s.difficulty || CONFIG.defaultMatch().difficulty;
      return (s.players || 1) === sc.players && diff === sc.difficulty && this.modeOf(s) === mode;
    });
    const dps = (c) => { const dmg = Object.values(c.damage || {}).reduce((s, v) => s + v, 0); return c.time ? dmg / c.time : 0; };
    const signed = (v, d = 1) => (v >= 0 ? '+' : '') + v.toFixed(d);
    const L = [`=== Compare vs ${label} ===`];
    for (const { sc, rep } of current) {
      const old = oldScenario(sc, this.modeOf(rep.settings));
      L.push('', `[${this.scenarioName(sc, rep.settings).toUpperCase()}]${old ? '' : ' (no matching scenario in previous report)'}`);
      if (!old) continue;
      const oldMap = new Map((old.combos || []).map(c => [c.build + '|' + c.strategy, c]));
      const newMap = new Map(rep.combos.map(c => [c.build + '|' + c.strategy, c]));
      for (const k of new Set([...oldMap.keys(), ...newMap.keys()])) {
        const before = oldMap.get(k), after = newMap.get(k), ref = after || before;
        const name = `${this.heroName(ref.build)} · ${this.stratName(ref.strategy)}`;
        if (!before) { L.push(`  + ${name}: new (waves ${after.waves.mean})`); continue; }
        if (!after) { L.push(`  - ${name}: removed (was waves ${before.waves.mean})`); continue; }
        const dB = dps(before), dA = dps(after), pct = dB ? (dA - dB) / dB * 100 : 0;
        L.push(`  ${name}: waves ${before.waves.mean} -> ${after.waves.mean} (${signed(after.waves.mean - before.waves.mean)}), `
          + `deaths ${before.heroDeaths} -> ${after.heroDeaths} (${signed(after.heroDeaths - before.heroDeaths)}), `
          + `DPS ${Math.round(dB)} -> ${Math.round(dA)} (${signed(pct)}%)`);
      }
      const flagKey = (f) => `${f.severity}|${f.area}|${f.text}`;
      const oldFlags = new Set((old.flags || []).map(flagKey)), newFlags = new Set((rep.flags || []).map(flagKey));
      for (const f of rep.flags || []) if (!oldFlags.has(flagKey(f))) L.push(`  flag + [${f.severity}] ${f.text}`);
      for (const f of old.flags || []) if (!newFlags.has(flagKey(f))) L.push(`  flag - [${f.severity}] ${f.text}`);
    }
    return L.join('\n');
  },

  // ------------------------------------------------------------------ markdown
  markdown(rep) {
    const L = [], s = rep.settings, m = rep.meta, C = rep.combos;
    const fmtT = (sec) => Math.floor(sec / 60) + ':' + String(Math.floor(sec % 60)).padStart(2, '0');
    const table = (head, rows) => { L.push('| ' + head.join(' | ') + ' |', '|' + head.map(() => '---').join('|') + '|'); rows.forEach(r => L.push('| ' + r.join(' | ') + ' |')); L.push(''); };
    const get = (h, st) => C.find(c => c.build === h && c.strategy === st);

    L.push('# Balance simulation report', '');
    L.push(`Generated ${rep.generated}. ${m.completed}/${m.planned} runs in ${fmtT(m.realTime)} real time.`, '');
    L.push('```', this.summary(rep), '```');
    const scope = s.party
      ? `Party: ${s.party.map(p => this.heroName(p.hero) + ' ' + p.loadout).join(' + ')}`
      : `Heroes: ${s.heroes.map(h => this.heroName(h)).join(', ')} · Loadouts: ${s.heroes.map(h => h + ' ' + SimRunner.loadoutsOf(s, h).join('/')).join(', ')}`;
    L.push(`${scope} · Strategies: ${s.strategies.map(x => this.stratName(x)).join(', ')} · Seeds: ${s.seeds} · Wave cap: ${s.waveCap} · Players: ${s.players || 1}`, '');
    L.push('Waves are waves cleared; ± is the standard error over seeds (gaps under about ' + rep.noiseSe + '× that are seed luck). "+" marks a run that hit the wave cap or won the final wave. A bot plays the hero (see `CONFIG.sim.bot`), so absolute numbers reflect the bot, not a skilled player. Compare rows and columns rather than reading single values.', '');

    L.push('## Flags', '');
    if (!rep.flags.length) L.push('No flags raised.');
    for (const f of rep.flags) L.push(`- **${f.severity.toUpperCase()}** [${f.area}] ${f.text}`);
    L.push('');

    if (rep.classStat && Object.keys(rep.classStat).length) {
      L.push('## Classes (median build, mean waves over active strategies)', '');
      table(['Class', 'Waves'], Object.entries(rep.classStat).map(([k, v]) => [this.heroName(k), `${Math.round(v.mean * 10) / 10} ±${v.se.toFixed(1)}`]));
    }

    L.push('## Waves cleared (mean ±SE [min–max])', '');
    const rows = [], builds = [...new Set(C.map(c => c.build))];
    for (const h of builds) for (const st of s.strategies) {
      const c = get(h, st);
      rows.push([this.heroName(h), this.stratName(st), c ? `${c.waves.mean} ±${c.waves.se.toFixed(1)} [${c.waves.min}–${c.waves.max}]${c.capped ? ' +' + c.capped : ''}` : '–']);
    }
    table(['Hero', 'Strategy', 'Waves'], rows);

    L.push('## Boss waves (types seen across runs)', '');
    const bossWaves = {};
    for (const r of rep.runs) for (const [wave, types] of (r.bossWaves || [])) {
      const row = bossWaves[wave] = bossWaves[wave] || {};
      for (const t of types) row[t] = (row[t] || 0) + 1;
    }
    const bwRows = Object.entries(bossWaves)
      .sort((a, b) => Number(a[0]) - Number(b[0]))
      .map(([wave, m]) => {
        const parts = Object.entries(m).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([t, n]) => this.enemyName(t) + ' ×' + n);
        return [wave, parts.join(', ')];
      });
    if (bwRows.length) table(['Wave', 'Bosses (appearances)'], bwRows);
    else L.push('No boss waves recorded.', '');

    L.push('## Boss fights (seconds from first damage to death)', '');
    const bfRows = this.groupBossFights(rep.runs).map(({ wave, type, times }) => [
      wave,
      this.enemyName(type),
      times.length,
      `${Math.round(this.median(times))} / ${Math.round(this.mean(times))} (${Math.min(...times)}–${Math.max(...times)})`,
      Math.round(times.filter(s => s < CONFIG.sim.flags.bossFightMin).length / times.length * 100) + '%',
    ]);
    if (bfRows.length) table(['Wave', 'Boss', 'Kills', 'Median / mean s (min–max)', '< ' + CONFIG.sim.flags.bossFightMin + ' s'], bfRows);
    else L.push('No boss fights recorded.', '');

    L.push('## Damage share by source (% of damage dealt to enemies)', '');
    const srcCols = [['Atk', ['hero:attack', 'hero:chain']], ['Skills', (c) => Object.keys(c.damage).filter(k => this.isSkillDamage(k))],
      ['Procs', ['hero:combo', 'hero:relic', 'hero:thorns']], ['Arrow', ['tower:arrow']], ['Cannon', ['tower:cannon']], ['Frost', ['tower:frost']], ['Keep', ['keep']], ['Allies', ['ally:soldier', 'ally:archer']]];
    table(['Hero', 'Strategy'].concat(srcCols.map(x => x[0])), C.map(c => {
      const tot = Object.values(c.damage).reduce((a, b) => a + b, 0);
      return [this.heroName(c.build), this.stratName(c.strategy)].concat(srcCols.map(([, ks]) => this.pct((typeof ks === 'function' ? ks(c) : ks).reduce((a, k) => a + (c.damage[k] || 0), 0), tot)));
    }));

    L.push('## Building value (damage per gold spent, all runs)', '');
    table(['Source', 'Damage', 'Gold', 'Dmg/gold'], Object.entries(rep.towerValue).map(([k, v]) => [CONFIG.buildings[k] ? CONFIG.buildings[k].name : k, Math.round(v.damage), v.gold, v.perGold]));

    L.push('## Skills (active-hero runs)', '');
    for (const h in rep.skills) {
      const o = rep.skills[h];
      L.push(`**${this.heroName(h)}**: ${Math.round(o.heroDamage)} hero damage over ${Math.round(o.minutes)} min`, '');
      table(['Skill', 'Casts', 'Casts/min', 'Dmg/cast', '% hero dmg (runs that took it)'], ['attack'].concat(Object.keys(o.keys).filter(k => k !== 'attack')).map(k => {
        const x = o.keys[k];
        return [k === 'attack' ? 'Basic attacks (+chain)' : this.skillName(h, k), k === 'attack' ? '–' : x.casts, k === 'attack' ? '–' : x.perMin, k === 'attack' ? '–' : x.perCast, x.share];
      }));
    }

    L.push('## Hero', '');
    table(['Hero', 'Strategy', 'Final level', 'Deaths/run', 'Damage taken by type'], C.map(c => {
      const tot = Object.values(c.heroDamage).reduce((a, b) => a + b, 0);
      const top = Object.entries(c.heroDamage).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, v]) => `${k} ${this.pct(v, tot)}%`).join(', ');
      return [this.heroName(c.build), this.stratName(c.strategy), c.heroLevel, c.heroDeaths, top || '–'];
    }));

    L.push('## Keep', '');
    const hpWaves = []; for (let w = 5; w <= s.waveCap; w += 5) hpWaves.push(w);
    table(['Hero', 'Strategy', 'Final Keep level', 'Damage taken by type'].concat(hpWaves.map(w => 'HP% w' + w)), C.map(c => {
      const tot = Object.values(c.keepDamage).reduce((a, b) => a + b, 0);
      const top = Object.entries(c.keepDamage).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, v]) => `${k} ${this.pct(v, tot)}%`).join(', ');
      return [this.heroName(c.build), this.stratName(c.strategy), c.keepLevel, top || '–'].concat(hpWaves.map(w => c.keepHpAt[w] != null ? c.keepHpAt[w] : '–'));
    }));

    L.push('## Economy (mean per run)', '');
    const outCats = ['keep', 'arrow', 'cannon', 'frost', 'mine'];
    const inCats = [['bounty', 'Bounty'], ['wave', 'Wave start'], ['mines', 'Mines'], ['tick', 'Tick'], ['skip', 'Skip']];
    table(['Hero', 'Strategy', 'Earned'].concat(inCats.map(([, label]) => label), ['Unspent'], outCats.map(k => 'Spent ' + k)), C.map(c => {
      const per = (v) => Math.round((v || 0) / c.n);
      return [this.heroName(c.build), this.stratName(c.strategy), c.goldEarned].concat(inCats.map(([k]) => per(c.goldIn[k])), [c.goldUnspent], outCats.map(k => per(c.goldOut[k])));
    }));

    L.push('## Items: mean wave of first purchase', '');
    const items = CONFIG.itemOrder.filter(k => C.some(c => c.firstItem[k] != null));
    if (items.length) table(['Hero', 'Strategy'].concat(items.map(k => CONFIG.items[k].name)), C.filter(c => Object.keys(c.firstItem).length).map(c =>
      [this.heroName(c.build), this.stratName(c.strategy)].concat(items.map(k => c.firstItem[k] != null ? c.firstItem[k] : '–'))));

    L.push('## Relics, synergies, map events and tower specs (runs pooled per combo)', '');
    const fmtCounts = (o, nameFn) => Object.entries(o || {}).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${nameFn(k)} ×${n}`).join(', ') || '–';
    const relicName = (k) => CONFIG.relics[k] ? CONFIG.relics[k].name : k;
    const synName = (k) => { const [h, id] = k.includes(':') ? k.split(':') : ['', k]; return (h ? (CONFIG.heroes[h] ? CONFIG.heroes[h].name + ' ' : h + ' ') : '') + (CONFIG.synergies[id] ? CONFIG.synergies[id].name : id); };
    const specName = (k) => { const [t, s] = k.split(':'); return (CONFIG.buildings[t] ? CONFIG.buildings[t].name : t) + ' ' + (CONFIG.buildings[t] && CONFIG.buildings[t].specs[s] ? CONFIG.buildings[t].specs[s].name : s.toUpperCase()); };
    table(['Hero', 'Strategy', 'Relics picked', 'Synergies unlocked', 'Map events', 'Tower specs (damage / built at end)'], C.map(c => {
      const me = c.mapEvents || { total: 0, success: 0, byType: {} };
      const byType = Object.entries(me.byType || {}).map(([t, v]) => `${t} ${v.success}/${v.total}`).join(', ');
      const rate = me.total ? `${Math.round(me.success / me.total * 100)}% (${me.success}/${me.total}${byType ? ': ' + byType : ''})` : '–';
      const specs = Object.keys(c.towerSpecDamage || {}).concat(Object.keys(c.towerSpecs || {})).filter((k, i, arr) => arr.indexOf(k) === i);
      const specText = specs.length ? specs.sort().map(k => `${specName(k)} ${Math.round((c.towerSpecDamage || {})[k] || 0)}${(c.towerSpecs || {})[k] ? ' ×' + c.towerSpecs[k] : ''}`).join(', ') : '–';
      return [this.heroName(c.build), this.stratName(c.strategy), fmtCounts(c.relics, relicName), fmtCounts(c.synergies, synName), rate, specText];
    }));

    L.push('## Runs', '');
    table(['Hero', 'Strategy', 'Seed', 'Waves', 'End', 'Time', 'Level', 'Kills', 'Deaths', 'Keep level', 'Items'], rep.runs.map(r =>
      [this.heroName(r.hero + '/' + r.loadout), this.stratName(r.strategy), r.seed, r.wavesCleared, r.end, fmtT(r.time), r.heroLevel, r.kills, r.heroDeaths.length, r.keepLevel,
        Object.entries(r.items).map(([k, v]) => k + v).join(' ') || '–']));
    return L.join('\n');
  },
};
