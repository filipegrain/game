// Balance simulation report: aggregates SimRecorder results, raises balance flags and renders Markdown.

const SimReport = {
  mean(a) { return a.length ? a.reduce((s, x) => s + x, 0) / a.length : 0; },
  // standard error of the mean (0 below two samples)
  se(a) { if (a.length < 2) return 0; const m = this.mean(a); return Math.sqrt(a.reduce((s, x) => s + (x - m) ** 2, 0) / (a.length - 1) / a.length); },
  // the middle one or two items of `a` ordered by key(item): the items the median averages
  medianItems(a, key = (x) => x) { const s = a.slice().sort((x, y) => key(x) - key(y)), m = s.length >> 1; return s.length % 2 ? [s[m]] : s.slice(m - 1, m + 1); },
  median(a) { return this.mean(this.medianItems(a)); },
  // A stat is { mean, se }: a mean over seeds and its standard error.
  // mean of independent stats, with the standard error carried through
  meanStat(a) { return { mean: this.mean(a.map(x => x.mean)), se: Math.hypot(...a.map(x => x.se)) / (a.length || 1) }; },
  // median of stats (the mean of the middle one or two)
  medianStat(a) { return this.meanStat(this.medianItems(a, x => x.mean)); },
  // is the gap between two stats beyond `k` standard errors of the difference? (smaller gaps are seed luck)
  beyondNoise(a, b, k) { return Math.abs(a.mean - b.mean) > k * Math.hypot(a.se, b.se); },
  sumInto(dst, src) { for (const k in src) dst[k] = (dst[k] || 0) + src[k]; return dst; },
  pct(x, total) { return total > 0 ? Math.round(x / total * 1000) / 10 : 0; },
  // k: a hero key or a build 'hero/loadout'
  heroName(k) { const [h, l] = k.split('/'); return (CONFIG.heroes[h] ? CONFIG.heroes[h].name : h) + (l ? ' · ' + l : ''); },
  skillName(h, id) { return CONFIG.skills[h] && CONFIG.skills[h][id] ? CONFIG.skills[h][id].name : id; },
  isSkillDamage(k) { return k.startsWith('hero:') && !['hero:attack', 'hero:chain', 'hero:thorns'].includes(k); },
  stratName(k) { return CONFIG.sim.strategies[k] ? CONFIG.sim.strategies[k].label : k; },
  // Enemy and boss ids both appear in the damage categories; neither has to be in CONFIG.enemies.
  enemyName(type) {
    return (CONFIG.enemies[type] && CONFIG.enemies[type].name) || (CONFIG.bosses[type] && CONFIG.bosses[type].name) || type;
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
      config: { startGold: CONFIG.startGold, waves: CONFIG.waves, heroes: CONFIG.heroes, skills: CONFIG.skills, buildings: CONFIG.buildings, items: CONFIG.items, itemOrder: CONFIG.itemOrder, enemies: CONFIG.enemies, bosses: CONFIG.bosses, keep: CONFIG.keep, sim: CONFIG.sim },
      combos: list,
      towerValue: this.towerValue(runs),
      skills: this.skillTable(runs),
      flags: [],
      runs,
    };
    report.flags = this.flags(report);
    report.verdict = this.verdict(report);
    report.keyPoints = this.keyPoints(report);
    return report;
  },

  // ------------------------------------------------------------------ summary
  // Headline verdict: the first area with a flag, in what-matters-most order.
  verdict(rep) {
    const areas = ['Heroes', 'Strategies', 'Buildings', 'Enemies', 'Skills', 'Runs'];
    const rank = { high: 3, medium: 2, low: 1 };
    const counts = { high: 0, medium: 0, low: 0 };
    for (const f of rep.flags) counts[f.severity]++;
    const countsText = `${counts.high} high · ${counts.medium} medium · ${counts.low} low`;
    for (const area of areas) {
      const fs = rep.flags.filter(f => f.area === area);
      if (!fs.length) continue;
      const top = fs.reduce((a, b) => rank[b.severity] > rank[a.severity] ? b : a);
      const title = top.severity === 'high' ? `${area} need attention` : top.severity === 'medium' ? `${area}: watch these` : `${area}: minor notes only`;
      return { tone: top.severity === 'high' ? 'bad' : top.severity === 'medium' ? 'warn' : 'good', area, title, text: top.text, counts, countsText };
    }
    return { tone: 'good', area: null, title: 'No imbalance beyond noise', text: 'Every pair of classes, strategies, buildings, enemies and skills is within the noise margin of the sweep.', counts, countsText };
  },

  // Cards under the verdict: the biggest measurable facts in the report.
  keyPoints(rep) {
    const C = rep.combos, pts = [];
    if (C.length) {
      const best = C.reduce((a, b) => b.waves.mean > a.waves.mean ? b : a);
      const worst = C.reduce((a, b) => b.waves.mean < a.waves.mean ? b : a);
      pts.push({ label: 'Best combo', value: `${this.heroName(best.build)} · ${this.stratName(best.strategy)}`, detail: `${best.waves.mean} waves ±${best.waves.se.toFixed(1)} over ${best.n} runs` });
      pts.push({ label: 'Worst combo', value: `${this.heroName(worst.build)} · ${this.stratName(worst.strategy)}`, detail: `${worst.waves.mean} waves ±${worst.waves.se.toFixed(1)} over ${worst.n} runs` });
    }
    if (rep.classStat) {
      const entries = Object.entries(rep.classStat).sort((a, b) => b[1].mean - a[1].mean);
      pts.push({ label: 'Class medians', value: entries.map(([h, v]) => `${this.heroName(h)} ${(Math.round(v.mean * 10) / 10)}`).join(' · '), detail: 'median build, mean waves over active strategies' });
    }
    // idle hero vs the best active strategy, per hero
    const idleWorst = this.idleRatios(C).reduce((a, r) => !a || r.frac > a.frac ? r : a, null);
    if (idleWorst) pts.push({ label: 'Idle hero', value: `${Math.round(idleWorst.frac * 100)}% of the best active strategy`, detail: `${this.heroName(idleWorst.build)}: idle ${idleWorst.idle.waves.mean} vs ${idleWorst.best.waves.mean} waves (${this.stratName(idleWorst.best.strategy)})` });
    // weakest tower by damage per gold
    const towers = ['arrow', 'cannon', 'frost'].filter(t => rep.towerValue[t] && rep.towerValue[t].gold > 0);
    if (towers.length) {
      const weak = towers.reduce((a, b) => rep.towerValue[b].perGold < rep.towerValue[a].perGold ? b : a);
      const v = rep.towerValue[weak];
      pts.push({ label: 'Weakest tower', value: `${CONFIG.buildings[weak].name} · ${v.perGold} dmg/gold`, detail: `${Math.round(v.damage)} damage for ${v.gold} gold` });
    }
    // top Keep damage source across every run
    const kd = {};
    for (const c of C) this.sumInto(kd, c.keepDamage);
    const kdTot = Object.values(kd).reduce((a, b) => a + b, 0);
    const topKd = Object.entries(kd).sort((a, b) => b[1] - a[1])[0];
    if (topKd && kdTot > 0) pts.push({ label: 'Top Keep damage', value: `${this.enemyName(topKd[0])} · ${this.pct(topKd[1], kdTot)}%`, detail: 'share of all damage dealt to the Keep' });
    // lowest-impact skill the bot actually took
    let low = null;
    for (const h in rep.skills) for (const id in rep.skills[h].keys) {
      const s = rep.skills[h].keys[id];
      if (id === 'attack' || (CONFIG.skills[h][id] && CONFIG.skills[h][id].utility)) continue;
      if (!low || s.share < low.s.share) low = { h, id, s };
    }
    if (low) pts.push({ label: 'Lowest-impact skill', value: `${this.skillName(low.h, low.id)} · ${low.s.share}% of hero damage`, detail: `${low.s.casts} casts, ${low.s.perCast} dmg per cast` });
    return pts;
  },

  // Idle-hero share of each build's best active strategy, shared by the idle flag and the key points.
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
    for (const r of R) {
      this.sumInto(dmg, r.damage); this.sumInto(kills, r.kills_by); this.sumInto(keepDmg, r.keepDamage);
      this.sumInto(heroDmg, r.heroDamage); this.sumInto(casts, r.casts); this.sumInto(goldIn, r.goldIn); this.sumInto(goldOut, r.goldOut);
    }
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
      waves: { mean: Math.round(this.mean(waves) * 10) / 10, se: this.se(waves), min: Math.min(...waves), max: Math.max(...waves) },
      capped: R.filter(r => r.end === 'cap').length, stalled: R.filter(r => r.end === 'stalled').length,
      errors: R.filter(r => r.end === 'error').length, errorText: (R.find(r => r.error) || {}).error || '',
      time: Math.round(this.mean(R.map(r => r.time))),
      heroLevel: Math.round(this.mean(R.map(r => r.heroLevel)) * 10) / 10,
      heroDeaths: Math.round(this.mean(R.map(r => r.heroDeaths.length)) * 10) / 10,
      keepTier: Math.round(this.mean(R.map(r => r.keepTier)) * 10) / 10,
      goldEarned: Math.round(this.mean(R.map(r => r.goldEarned))),
      goldUnspent: Math.round(this.mean(R.map(r => r.goldUnspent))),
      damage: dmg, kills, keepDamage: keepDmg, heroDamage: heroDmg, casts, goldIn, goldOut, keepHpAt, firstItem,
    };
  },

  // Damage per gold for each building type and for Keep tiers (Keep arrows + allies).
  towerValue(runs) {
    const out = {};
    const add = (k, dmg, gold) => { const o = out[k] = out[k] || { damage: 0, gold: 0 }; o.damage += dmg; o.gold += gold; };
    for (const r of runs) {
      for (const t of ['arrow', 'cannon', 'frost']) if (r.goldOut[t]) add(t, r.damage['tower:' + t] || 0, r.goldOut[t]);
      if (r.goldOut.keep) add('keep tiers (Keep arrows only)', (r.damage.keep || 0), r.goldOut.keep);
    }
    for (const k in out) out[k].perGold = out[k].gold ? Math.round(out[k].damage / out[k].gold * 10) / 10 : 0;
    return out;
  },

  // Per hero class and skill id: casts, damage per cast, share of hero damage in the runs that took it (active-hero runs only).
  skillTable(runs) {
    const out = {};
    for (const r of runs) {
      if (CONFIG.sim.strategies[r.strategy] && CONFIG.sim.strategies[r.strategy].hero === 'idle') continue;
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
    const cap = rep.settings.waveCap;
    const add = (severity, area, text) => flags.push({ severity, area, text });

    // class vs class: median build of each class (build = mean waves over active strategies),
    // with the standard error carried through the same mean and median
    const buildStat = (h) => this.meanStat(active.map(s => get(h, s)).filter(Boolean).map(c => c.waves));
    const classes = [...new Set(C.map(c => c.hero))];
    const classStat = {};
    for (const k of classes) classStat[k] = this.medianStat(builds.filter(b => b.startsWith(k + '/')).map(buildStat));
    rep.classStat = classStat;
    rep.noiseSe = F.noiseSe;
    // gaps flag only beyond F.noiseSe standard errors (beyondNoise), here and for strategies below
    for (let i = 0; i < classes.length; i++) for (let j = i + 1; j < classes.length; j++) {
      const a = classes[i], b = classes[j], wa = classStat[a].mean, wb = classStat[b].mean;
      if (!wa || !wb) continue;
      const hi = wa >= wb ? a : b, ratio = Math.max(wa, wb) / Math.min(wa, wb), noise = F.noiseSe * Math.hypot(classStat[a].se, classStat[b].se);
      if (ratio >= F.heroRatio && this.beyondNoise(classStat[a], classStat[b], F.noiseSe)) add('high', 'Heroes', `${this.heroName(hi)} survives ${ratio.toFixed(2)}× longer than ${this.heroName(hi === a ? b : a)} (median build ${Math.max(wa, wb).toFixed(1)} vs ${Math.min(wa, wb).toFixed(1)} waves over active strategies, noise ±${noise.toFixed(1)}).`);
    }
    // strategy dominance / traps
    const idleRatios = this.idleRatios(C);
    for (const h of builds) {
      const cs = active.map(s => get(h, s)).filter(Boolean);
      if (cs.length < 3) continue;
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
    for (const h in rep.skills) for (const id in rep.skills[h].keys) {
      const s = rep.skills[h].keys[id];
      if (id === 'attack' || CONFIG.skills[h][id].utility) continue;
      if (s.share / 100 < F.lowSkillShare) add('low', 'Skills', `${this.heroName(h)} ${this.skillName(h, id)}: ${s.share}% of hero damage (${s.casts} casts, ${s.perCast} dmg/cast).`);
    }
    // Keep damage by enemy type
    const kd = {};
    for (const c of C) this.sumInto(kd, c.keepDamage);
    const kdTot = Object.values(kd).reduce((a, b) => a + b, 0);
    for (const t in kd) if (kdTot > 0 && kd[t] / kdTot > F.keepDamageShare) add('medium', 'Enemies', `${this.enemyName(t)} deals ${this.pct(kd[t], kdTot)}% of all Keep damage.`);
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

  // ------------------------------------------------------------------ markdown
  markdown(rep) {
    const L = [], s = rep.settings, m = rep.meta, C = rep.combos;
    const fmtT = (sec) => Math.floor(sec / 60) + ':' + String(Math.floor(sec % 60)).padStart(2, '0');
    const table = (head, rows) => { L.push('| ' + head.join(' | ') + ' |', '|' + head.map(() => '---').join('|') + '|'); rows.forEach(r => L.push('| ' + r.join(' | ') + ' |')); L.push(''); };
    const get = (h, st) => C.find(c => c.build === h && c.strategy === st);

    L.push('# Balance simulation report', '');
    L.push(`Generated ${rep.generated}. ${m.completed}/${m.planned} runs${m.cancelled ? ' (cancelled early)' : ''} in ${fmtT(m.realTime)} real time.`);
    if (m.preset && CONFIG.sim.presets[m.preset]) {
      const p = CONFIG.sim.presets[m.preset];
      L.push(`Preset: ${p.label} · ${p.seeds} seeds · wave ${p.waveCap} cap · ${m.planned} runs.`);
    }
    L.push(`Heroes: ${s.heroes.map(h => this.heroName(h)).join(', ')} · Loadouts: ${s.heroes.map(h => h + ' ' + SimRunner.loadoutsOf(s, h).join('/')).join(', ')} · Strategies: ${s.strategies.map(x => this.stratName(x)).join(', ')} · Seeds: ${s.seeds} · Wave cap: ${s.waveCap}`, '');
    L.push('Waves are waves cleared; ± is the standard error over seeds (gaps under about ' + rep.noiseSe + '× that are seed luck). "+" marks a run that hit the wave cap. A bot plays the hero (see `CONFIG.sim.bot`), so absolute numbers reflect the bot, not a skilled player. Compare rows and columns rather than reading single values.', '');

    L.push('## Flags', '');
    if (!rep.flags.length) L.push('No flags raised.');
    for (const f of rep.flags) L.push(`- **${f.severity.toUpperCase()}** [${f.area}] ${f.text}`);
    L.push('');

    if (rep.classStat) {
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
    const bossFights = {};
    for (const r of rep.runs) for (const [type, wave, secs] of (r.bossFights || [])) {
      (bossFights[wave + '|' + type] = bossFights[wave + '|' + type] || []).push(secs);
    }
    const bfRows = Object.entries(bossFights)
      .sort((a, b) => Number(a[0].split('|')[0]) - Number(b[0].split('|')[0]) || a[0].localeCompare(b[0]))
      .map(([k, times]) => {
        const [wave, type] = k.split('|');
        return [wave, this.enemyName(type), times.length, `${Math.round(this.mean(times))} (${Math.min(...times)}–${Math.max(...times)})`];
      });
    if (bfRows.length) table(['Wave', 'Boss', 'Kills', 'Mean s (min–max)'], bfRows);
    else L.push('No boss fights recorded.', '');

    L.push('## Damage share by source (% of damage dealt to enemies)', '');
    const srcCols = [['Atk', ['hero:attack', 'hero:chain', 'hero:thorns']], ['Skills', (c) => Object.keys(c.damage).filter(k => this.isSkillDamage(k))],
      ['Arrow', ['tower:arrow']], ['Cannon', ['tower:cannon']], ['Frost', ['tower:frost']], ['Keep', ['keep']], ['Allies', ['ally:soldier', 'ally:archer']]];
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
    table(['Hero', 'Strategy', 'Final tier', 'Damage taken by type'].concat(hpWaves.map(w => 'HP% w' + w)), C.map(c => {
      const tot = Object.values(c.keepDamage).reduce((a, b) => a + b, 0);
      const top = Object.entries(c.keepDamage).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, v]) => `${k} ${this.pct(v, tot)}%`).join(', ');
      return [this.heroName(c.build), this.stratName(c.strategy), c.keepTier, top || '–'].concat(hpWaves.map(w => c.keepHpAt[w] != null ? c.keepHpAt[w] : '–'));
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

    L.push('## Runs', '');
    table(['Hero', 'Strategy', 'Seed', 'Waves', 'End', 'Time', 'Level', 'Kills', 'Deaths', 'Keep tier', 'Items'], rep.runs.map(r =>
      [this.heroName(r.hero + '/' + r.loadout), this.stratName(r.strategy), r.seed, r.wavesCleared, r.end, fmtT(r.time), r.heroLevel, r.kills, r.heroDeaths.length, r.keepTier,
        Object.entries(r.items).map(([k, v]) => k + v).join(' ') || '–']));
    return L.join('\n');
  },
};
