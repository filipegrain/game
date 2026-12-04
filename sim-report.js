// Balance simulation report page (sim-report.html): reads the last run from IndexedDB through SimStore and renders
// the whole SimReport with hand-rolled inline SVG charts. No dependencies, no build step, no CONFIG dependency:
// every name and number comes from the report's own config snapshot.

(function () {
  'use strict';

  const root = document.getElementById('report');
  const state = { rec: null, rep: null, cfg: null };

  boot();

  async function boot() {
    let rec = null;
    try { rec = await SimStore.loadLast(); } catch (e) { console.error(e); }
    if (!rec || !rec.report) { renderEmpty(); return; }
    state.rec = rec; state.rep = rec.report;
    state.cfg = rec.report.config || {};
    render();
  }

  // ------------------------------------------------------------------ helpers
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const hx = (n) => '#' + ((Number(n) >>> 0) & 0xffffff).toString(16).padStart(6, '0');
  const num = (x, d = 1) => (x == null || Number.isNaN(x) ? '–' : (Math.round(x * 10 ** d) / 10 ** d).toLocaleString('en-US'));
  const pct = (x, total) => total > 0 ? Math.round(x / total * 1000) / 10 : 0;
  const sum = (a) => a.reduce((s, x) => s + x, 0);
  const mean = (a) => a.length ? sum(a) / a.length : 0;
  const fmtT = (sec) => {
    if (sec == null) return '–';
    sec = Math.max(0, Math.round(sec));
    const h = Math.floor(sec / 3600), m = Math.floor(sec % 3600 / 60), s = sec % 60;
    return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(s).padStart(2, '0');
  };
  const heroName = (build) => {
    const parts = String(build).split('/'), h = state.cfg.heroes && state.cfg.heroes[parts[0]];
    return (h ? h.name : parts[0]) + (parts[1] ? ' · ' + parts[1] : '');
  };
  const heroOnly = (build) => {
    const h = state.cfg.heroes && state.cfg.heroes[String(build).split('/')[0]];
    return h ? h.name : String(build).split('/')[0];
  };
  const stratName = (k) => {
    const s = state.cfg.sim && state.cfg.sim.strategies && state.cfg.sim.strategies[k];
    return s ? s.label : k;
  };
  const skillName = (h, id) => {
    const s = state.cfg.skills && state.cfg.skills[h] && state.cfg.skills[h][id];
    return s ? s.name : id;
  };
  const buildingName = (k) => {
    const b = state.cfg.buildings && state.cfg.buildings[k];
    return b ? b.name : k;
  };
  const enemyName = (k) => {
    const e = (state.cfg.enemies && state.cfg.enemies[k]) || (state.cfg.bosses && state.cfg.bosses[k]);
    return e ? e.name : k;
  };
  const heroColor = (build) => {
    const h = state.cfg.heroes && state.cfg.heroes[String(build).split('/')[0]];
    return h ? hx(h.color) : '#9aa4b2';
  };
  const strategyOrder = () => Object.keys((state.cfg.sim && state.cfg.sim.strategies) || {});
  const strategyColor = (k) => {
    const colors = ['#ffd23f', '#60a5fa', '#4ade80', '#f97316', '#a78bfa', '#67e8f9', '#f472b6', '#facc15'];
    const i = strategyOrder().indexOf(k);
    return colors[(i < 0 ? 0 : i) % colors.length];
  };
  const isSkillDamage = (k) => k.startsWith('hero:') && !['hero:attack', 'hero:chain', 'hero:thorns'].includes(k);
  const sortCombos = (combos) => combos.slice().sort((a, b) => {
    const ia = heroOnly(a.build) + a.build, ib = heroOnly(b.build) + b.build;
    return ia === ib ? strategyOrder().indexOf(a.strategy) - strategyOrder().indexOf(b.strategy) : ia.localeCompare(ib);
  });

  const SOURCES = [
    { key: 'atk', label: 'Basic attacks', color: '#ffd23f', keys: ['hero:attack', 'hero:chain', 'hero:thorns'] },
    { key: 'skills', label: 'Skills', color: '#a78bfa', skills: true },
    { key: 'arrow', label: 'Arrow towers', color: '#60a5fa', keys: ['tower:arrow'] },
    { key: 'cannon', label: 'Cannon towers', color: '#f97316', keys: ['tower:cannon'] },
    { key: 'frost', label: 'Frost towers', color: '#67e8f9', keys: ['tower:frost'] },
    { key: 'keep', label: 'Keep', color: '#e5e9f0', keys: ['keep'] },
    { key: 'allies', label: 'Allies', color: '#4ade80', keys: ['ally:soldier', 'ally:archer'] },
  ];
  const ENDS = [
    { key: 'cap', label: 'Wave cap', color: '#60a5fa' },
    { key: 'keep', label: 'Keep lost', color: '#ff6060' },
    { key: 'stalled', label: 'Stalled', color: '#fbbf24' },
    { key: 'error', label: 'Game error', color: '#a78bfa' },
    { key: 'other', label: 'Other', color: '#6b7280' },
  ];

  function sourcesOf(c) {
    const d = c.damage || {};
    const out = {};
    for (const s of SOURCES) out[s.key] = s.skills ? Object.keys(d).filter(isSkillDamage).reduce((a, k) => a + (d[k] || 0), 0) : sum(s.keys.map((k) => d[k] || 0));
    return out;
  }

  function svg(w, h, inner) {
    return `<svg class="chart" viewBox="0 0 ${w} ${h}" role="img" xmlns="http://www.w3.org/2000/svg" font-family="ui-monospace, SFMono-Regular, Menlo, Consolas, monospace">${inner}</svg>`;
  }
  const axisText = (x, y, t, anchor = 'start', fill = '#9aa4b2', size = 10) =>
    `<text x="${x}" y="${y}" text-anchor="${anchor}" fill="${fill}" font-size="${size}">${esc(t)}</text>`;

  function legend(items) {
    return '<div class="legend">' + items.map((i) => `<span><i class="swatch" style="background:${i.color}"></i>${esc(i.label)}</span>`).join('') + '</div>';
  }

  function table(head, rows, cls = '') {
    const th = head.map((h, i) => `<th${typeof h === 'object' && h.num ? ' class="num"' : ''}>${esc(typeof h === 'object' ? h.label : h)}</th>`).join('');
    const body = rows.map((r) => {
      if (r.section) return `<tr class="section-row"><td colspan="${head.length}">${esc(r.section)}</td></tr>`;
      return '<tr>' + r.map((c, i) => {
        const h = head[i];
        const numeric = h && typeof h === 'object' && h.num;
        return `<td${numeric ? ' class="num"' : ''}>${c == null ? '' : c}</td>`;
      }).join('') + '</tr>';
    }).join('');
    return `<div class="table-box ${cls}"><table><thead><tr>${th}</tr></thead><tbody>${body}</tbody></table></div>`;
  }

  // ------------------------------------------------------------------ render
  function render() {
    const rep = state.rep, rec = state.rec, m = rep.meta || {}, s = rep.settings || {}, cfg = state.cfg;
    const preset = (cfg.sim && cfg.sim.presets && m.preset && cfg.sim.presets[m.preset]) || null;
    const v = rep.verdict;
    const kps = rep.keyPoints || [];
    const combos = sortCombos(rep.combos || []);
    const activeCombos = combos.filter((c) => c.strategy !== 'idle');
    const generated = rep.generated ? new Date(rep.generated).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' }) : '–';
    const totalRuns = (rep.runs || []).length;
    document.title = 'Balance Report · ' + (preset ? preset.label : 'Sim');

    const parts = [];
    parts.push(`<header class="hero">
      <div class="eyebrow">Castle Defense · balance sweep</div>
      <h1>Balance Simulation Report</h1>
      <p class="sub">${preset ? `<b>${esc(preset.label)}</b> preset · ${preset.seeds} seeds · wave ${preset.waveCap} cap. ` : ''}A bot played every hero · loadout · strategy combination in the real game, seeded and sped up. Absolute numbers describe the bot, not a skilled player: compare rows and columns.</p>
      <div class="meta-row">
        <span class="pill">${esc(generated)}</span>
        <span class="pill"><b>${m.completed != null ? m.completed : totalRuns}</b> / ${m.planned != null ? m.planned : totalRuns} runs${m.cancelled ? ' · cancelled' : ''}</span>
        <span class="pill">${fmtT(m.realTime)} real time</span>
        <span class="pill">${s.seeds != null ? s.seeds : '–'} seeds · cap ${s.waveCap != null ? s.waveCap : '–'}</span>
        <span class="pill">${m.tabs != null ? m.tabs : 1} tab${(m.tabs || 1) > 1 ? 's' : ''}</span>
        <span class="pill ${rec.savedToDisk ? 'gold' : ''}">${rec.savedToDisk ? 'Saved to .verify/last-sim.json' : 'Browser storage only · download the JSON to keep a copy'}</span>
      </div>
    </header>`);

    // verdict + key points
    parts.push(`<section>
      <div class="card verdict ${esc(v.tone)}">
        <h2>${esc(v.title)}</h2>
        <p>${esc(v.text)}</p>
        <div class="counts">${esc(v.countsText || '')}</div>
      </div>
      <div class="grid kpis" style="margin-top:14px">
        ${kps.map((k) => `<div class="kpi"><div class="label">${esc(k.label)}</div><div class="value">${esc(k.value)}</div><div class="detail">${esc(k.detail)}</div></div>`).join('')}
      </div>
    </section>`);

    // flags
    parts.push(`<section><h2>Flags</h2>${flagsHtml(rep)}</section>`);

    // classes
    if (rep.classStat) parts.push(`<section><h2>Classes · median build</h2>
      <p class="note">Mean waves over active strategies for each hero's median loadout, with the standard error carried through. Gaps under the noise margin are seed luck.</p>
      <div class="chart-box">${chartClasses(rep.classStat)}</div>
      ${table(['Class', { label: 'Waves ±SE', num: true }], Object.entries(rep.classStat).sort((a, b) => b[1].mean - a[1].mean).map(([h, x]) => [esc(heroOnly(h)), `${num(x.mean)} ±${num(x.se, 2)}`]))}
    </section>`);

    // waves
    parts.push(`<section><h2>Waves cleared</h2>
      <p class="note">Mean waves cleared over seeds. Error bars are ±1 standard error; “+” marks runs that reached the wave cap.</p>
      <div class="chart-box">${chartWaves(combos)}</div>
      ${wavesTable(combos)}
    </section>`);

    // damage source
    parts.push(`<section><h2>Damage share by source</h2>
      <p class="note">Share of all damage dealt to enemies, 100% stacked. Hero damage splits into basic attacks and skills; the rest is towers, Keep and lane allies.</p>
      <div class="chart-box">${legend(SOURCES)}${chartDamage(combos)}</div>
      ${damageTable(combos)}
    </section>`);

    // buildings
    parts.push(`<section><h2>Building value</h2>
      <p class="note">Damage per gold spent, summed over every run. Lane towers only; Keep tiers count Keep arrows alone.</p>
      <div class="chart-box">${chartBuildings(rep.towerValue || {})}</div>
      ${table(['Source', { label: 'Damage', num: true }, { label: 'Gold', num: true }, { label: 'Dmg/gold', num: true }],
        Object.entries(rep.towerValue || {}).map(([k, x]) => [esc(buildingName(k)), num(x.damage, 0), num(x.gold, 0), num(x.perGold)]))}
    </section>`);

    // skills
    parts.push(`<section><h2>Skills · active-hero runs</h2>
      <p class="note">Share of hero damage for each skill in runs that took it. Utility skills are excluded from the lowest-impact flag.</p>
      <div class="chart-box">${chartSkills(rep.skills || {})}</div>
      ${skillsTables(rep.skills || {})}
    </section>`);

    // hero
    parts.push(`<section><h2>Hero</h2>${heroTable(combos)}</section>`);

    // keep
    parts.push(`<section><h2>Keep</h2>
      <p class="note">Keep HP% after each fifth wave, mean over runs that cleared it. The Keep is shielded while any lane tower stands.</p>
      <div class="chart-box"><div class="legend">${strategyOrder().map((k) => `<span><i class="swatch" style="background:${strategyColor(k)}"></i>${esc(stratName(k))}</span>`).join('')}</div>${chartKeep(combos, s)}</div>
      ${keepTable(combos, s)}
    </section>`);

    // economy
    parts.push(`<section><h2>Economy · mean per run</h2>
      <p class="note">Five income streams (passive tick, Gold Mines, bounties, wave payout, skip) and what the bot bought with them.</p>
      <div class="chart-box">${chartEconomy(combos)}</div>
      ${economyTable(combos)}
    </section>`);

    // items
    parts.push(`<section><h2>Items · mean wave of first purchase</h2>${itemsTable(combos, cfg)}</section>`);

    // outcomes
    parts.push(`<section><h2>Outcome mix</h2>
      <p class="note">How each strategy's runs ended. A wave-cap share means the preset could not tell how deep that strategy goes: raise the cap for more.</p>
      <div class="chart-box">${legend(ENDS)}${chartOutcome(combos)}</div>
    </section>`);

    // raw runs
    parts.push(`<section><h2>Raw runs</h2>
      <details><summary>${totalRuns} runs · every recorded row</summary>${runsTable(rep.runs || [])}</details>
      <p class="note" style="margin-top:12px">Report schema v${rep.version || 1}${rep.noiseSe != null ? ` · noise margin ${rep.noiseSe}× SE` : ''}. Generated ${esc(generated)}.</p>
    </section>`);

    root.innerHTML = `<div class="wrap">${parts.join('')}</div>`;
    wireDownloads();
  }

  function renderEmpty() {
    document.title = 'Balance Report · empty';
    const actions = document.getElementById('actions');
    if (actions) actions.style.display = 'none';
    root.innerHTML = `<div class="empty"><div class="card">
      <div class="eyebrow">Castle Defense</div>
      <h1>No saved simulation</h1>
      <p class="note">Run a balance sweep from the main menu: <b>Run Sim</b>. The last completed sweep is kept here until the next one replaces it.</p>
      <p style="margin-top:22px"><a class="button" href="index.html">← Back to game</a></p>
    </div></div>`;
  }

  // ------------------------------------------------------------------ flags
  function flagsHtml(rep) {
    const groups = {};
    for (const f of rep.flags || []) (groups[f.area] = groups[f.area] || []).push(f);
    const areas = ['Heroes', 'Strategies', 'Buildings', 'Enemies', 'Skills', 'Runs'].filter((a) => groups[a]);
    if (!areas.length) return `<div class="card verdict good"><h2>No imbalance beyond noise</h2><p>No hero, strategy, building, enemy or skill crossed its reporting threshold in this sweep.</p></div>`;
    const rank = { high: 0, medium: 1, low: 2 };
    return '<div class="flags">' + areas.map((area) => {
      let list = groups[area].slice().sort((a, b) => rank[a.severity] - rank[b.severity]);
      const out = [];
      if (area === 'Runs') {
        const early = list.filter((f) => /a run fell before wave/i.test(f.text));
        list = list.filter((f) => !early.includes(f));
        if (early.length) out.push({ severity: 'high', text: `${early.length} of the tested combinations had a run fall before wave ${early.length ? (/(\d+)/.exec(early[0].text) || [])[1] || 5 : 5}.` });
      }
      out.push(...list);
      const shown = out.slice(0, 3), more = out.length - shown.length;
      return `<div class="flag-area"><h3>${esc(area)} <span class="pill">${out.length}</span></h3>
        ${shown.map((f) => `<div class="flag"><span class="sev ${esc(f.severity)}">${esc(f.severity)}</span><p>${esc(f.text)}</p></div>`).join('')}
        ${more > 0 ? `<div class="more">+ ${more} more in this area (see the Markdown download for the full list).</div>` : ''}
      </div>`;
    }).join('') + '</div>';
  }

  // ------------------------------------------------------------------ charts
  function chartClasses(cs) {
    const entries = Object.entries(cs).sort((a, b) => b[1].mean - a[1].mean);
    const W = 700, H = 260, L = 54, R = 24, T = 26, B = 40;
    const max = Math.max(1, Math.ceil(Math.max(...entries.map((e) => e[1].mean + (e[1].se || 0))) / 5) * 5);
    const plotW = W - L - R, plotH = H - T - B, bw = Math.min(96, plotW / Math.max(1, entries.length) * 0.6);
    let s = '';
    for (let v = 0; v <= max; v += 5) {
      const y = T + plotH - (v / max) * plotH;
      s += `<line x1="${L}" y1="${y}" x2="${W - R}" y2="${y}" stroke="#263044"/>` + axisText(L - 6, y + 3, v, 'end');
    }
    entries.forEach(([h, x], i) => {
      const cx = L + (i + 0.5) * plotW / entries.length, bh = (x.mean / max) * plotH, y = T + plotH - bh;
      const color = heroColor(h + '/x');
      s += `<rect x="${cx - bw / 2}" y="${y}" width="${bw}" height="${Math.max(0, bh)}" rx="4" fill="${color}" opacity="0.9"/>`;
      if (x.se) {
        const ey = T + plotH - ((x.mean + x.se) / max) * plotH, ey2 = T + plotH - (Math.max(0, x.mean - x.se) / max) * plotH;
        s += `<line x1="${cx}" y1="${ey}" x2="${cx}" y2="${ey2}" stroke="#e5e9f0" stroke-width="1.5"/><line x1="${cx - 6}" y1="${ey}" x2="${cx + 6}" y2="${ey}" stroke="#e5e9f0"/><line x1="${cx - 6}" y1="${ey2}" x2="${cx + 6}" y2="${ey2}" stroke="#e5e9f0"/>`;
      }
      s += axisText(cx, y - 8, num(x.mean), 'middle', '#e5e9f0', 11) + axisText(cx, H - 16, heroOnly(h), 'middle', '#9aa4b2', 11);
    });
    return svg(W, H, s);
  }

  function chartWaves(combos) {
    if (!combos.length) return '<p class="note">No combinations.</p>';
    const W = 980, labelW = 280, plotW = W - labelW - 70, rowH = 18, T = 28, H = T + combos.length * rowH + 18;
    const max = Math.max(1, Math.ceil(Math.max(...combos.map((c) => c.waves.mean + (c.waves.se || 0))) / 5) * 5);
    const x = (v) => labelW + (v / max) * plotW;
    let s = '';
    for (let v = 0; v <= max; v += 5) {
      s += `<line x1="${x(v)}" y1="${T - 8}" x2="${x(v)}" y2="${H - 6}" stroke="#263044"/>` + axisText(x(v), T - 12, v, 'middle');
    }
    let prevBuild = null;
    combos.forEach((c, i) => {
      const y = T + i * rowH, cy = y + rowH / 2, color = heroColor(c.build);
      if (prevBuild && prevBuild !== c.build) s += `<line x1="8" y1="${y}" x2="${W - 8}" y2="${y}" stroke="#263044" stroke-dasharray="2 4"/>`;
      if (prevBuild !== c.build) s += axisText(10, cy + 3, heroName(c.build), 'start', '#e5e9f0', 10);
      s += axisText(labelW - 8, cy + 3, stratName(c.strategy), 'end', '#9aa4b2', 10);
      s += `<rect x="${labelW}" y="${cy - 4}" width="${Math.max(1, x(c.waves.mean) - labelW)}" height="8" rx="2" fill="${color}" opacity="0.85"/>`;
      const se = c.waves.se || 0;
      if (se > 0) {
        s += `<line x1="${x(c.waves.mean - se)}" y1="${cy}" x2="${x(c.waves.mean + se)}" y2="${cy}" stroke="#e5e9f0" stroke-width="1.3"/>`;
        s += `<line x1="${x(c.waves.mean - se)}" y1="${cy - 3}" x2="${x(c.waves.mean - se)}" y2="${cy + 3}" stroke="#e5e9f0"/><line x1="${x(c.waves.mean + se)}" y1="${cy - 3}" x2="${x(c.waves.mean + se)}" y2="${cy + 3}" stroke="#e5e9f0"/>`;
      }
      const tail = `${num(c.waves.mean)}${c.capped ? ' +' + c.capped : ''}`;
      s += axisText(W - 8, cy + 3, tail, 'end', c.capped ? '#ffd23f' : '#9aa4b2', 10);
      prevBuild = c.build;
    });
    return svg(W, H, s);
  }

  function chartKeep(combos, settings) {
    const cap = settings.waveCap || 30, waves = [];
    for (let w = 5; w <= cap; w += 5) waves.push(w);
    const series = strategyOrder().map((k) => ({
      key: k,
      points: waves.map((w) => {
        const vals = combos.filter((c) => c.strategy === k && c.keepHpAt && c.keepHpAt[w] != null).map((c) => c.keepHpAt[w]);
        return vals.length ? mean(vals) : null;
      }),
    })).filter((x) => x.points.some((p) => p != null));
    const W = 900, H = 320, L = 46, R = 16, T = 20, B = 34;
    const plotW = W - L - R, plotH = H - T - B;
    const x = (i) => L + (waves.length <= 1 ? plotW / 2 : (i / (waves.length - 1)) * plotW);
    const y = (v) => T + plotH - (v / 100) * plotH;
    let s = '';
    for (let v = 0; v <= 100; v += 25) {
      s += `<line x1="${L}" y1="${y(v)}" x2="${W - R}" y2="${y(v)}" stroke="#263044"/>` + axisText(L - 6, y(v) + 3, v + '%', 'end');
    }
    waves.forEach((w, i) => s += axisText(x(i), H - 12, 'w' + w, 'middle'));
    for (const se of series) {
      let d = '', started = false;
      se.points.forEach((p, i) => {
        if (p == null) return;
        d += (started ? ' L' : 'M') + x(i) + ' ' + y(p); started = true;
      });
      s += `<path d="${d}" fill="none" stroke="${strategyColor(se.key)}" stroke-width="2.2"/>`;
      se.points.forEach((p, i) => { if (p != null) s += `<circle cx="${x(i)}" cy="${y(p)}" r="3" fill="${strategyColor(se.key)}"/>`; });
    }
    return svg(W, H, s);
  }

  function chartDamage(combos) {
    const W = 980, labelW = 250, plotW = W - labelW - 24, rowH = 16, T = 24, H = T + combos.length * rowH + 12;
    let s = '', prevBuild = null;
    combos.forEach((c, i) => {
      const y = T + i * rowH, cy = y + rowH / 2, src = sourcesOf(c), tot = sum(Object.values(src));
      if (prevBuild && prevBuild !== c.build) s += `<line x1="8" y1="${y}" x2="${W - 8}" y2="${y}" stroke="#263044" stroke-dasharray="2 4"/>`;
      if (prevBuild !== c.build) s += axisText(10, cy + 3, heroName(c.build), 'start', '#e5e9f0', 10);
      s += axisText(labelW - 8, cy + 3, stratName(c.strategy), 'end', '#9aa4b2', 10);
      let xx = labelW;
      for (const so of SOURCES) {
        const w = tot ? (src[so.key] / tot) * plotW : 0;
        if (w > 0) s += `<rect x="${xx}" y="${y + 3}" width="${w}" height="${rowH - 6}" fill="${so.color}" opacity="0.9"/>`;
        xx += w;
      }
      prevBuild = c.build;
    });
    return svg(W, H, s);
  }

  function chartBuildings(tv) {
    const keys = ['arrow', 'cannon', 'frost'].filter((k) => tv[k] && tv[k].gold > 0);
    if (!keys.length) return '<p class="note">No lane towers were bought.</p>';
    const W = 760, H = 54 + keys.length * 34, L = 160, plotW = W - L - 100;
    const max = Math.max(1, Math.ceil(Math.max(...keys.map((k) => tv[k].perGold)) * 1.15));
    let s = '';
    keys.forEach((k, i) => {
      const y = 26 + i * 34, w = (tv[k].perGold / max) * plotW, color = k === 'arrow' ? '#60a5fa' : k === 'cannon' ? '#f97316' : '#67e8f9';
      s += axisText(L - 8, y + 14, buildingName(k), 'end', '#e5e9f0', 11);
      s += `<rect x="${L}" y="${y}" width="${Math.max(1, w)}" height="22" rx="3" fill="${color}" opacity="0.85"/>`;
      s += axisText(L + w + 8, y + 15, `${num(tv[k].perGold)} dmg/gold`, 'start', '#ffd23f', 11);
    });
    s += axisText(L, H - 8, 'damage per gold spent', 'start', '#6b7280', 10);
    return svg(W, H, s);
  }

  // One list of income streams for the economy chart and its table, so a new stream is added in one place.
  const INCOME = [
    { k: 'bounty', label: 'Bounties', col: 'Bounty', color: '#ffd23f' },
    { k: 'wave', label: 'Wave start', col: 'Wave', color: '#60a5fa' },
    { k: 'mines', label: 'Gold mines', col: 'Mines', color: '#4ade80' },
    { k: 'tick', label: 'Passive tick', col: 'Tick', color: '#a78bfa' },
    { k: 'skip', label: 'Wave skips', col: 'Skip', color: '#f472b6' },
  ];

  function chartEconomy(combos) {
    const inc = {}, out = { keep: 0, arrow: 0, cannon: 0, frost: 0, mine: 0 };
    for (const it of INCOME) inc[it.k] = 0;
    for (const c of combos) for (const k in inc) inc[k] += (c.goldIn && c.goldIn[k]) || 0;
    for (const c of combos) for (const k in out) out[k] += (c.goldOut && c.goldOut[k]) || 0;
    const n = Math.max(1, combos.reduce((a, c) => a + (c.n || 1), 0));
    const incItems = INCOME;
    const outItems = [{ k: 'keep', label: 'Keep tiers', color: '#e5e9f0' }, { k: 'arrow', label: 'Arrow', color: '#60a5fa' }, { k: 'cannon', label: 'Cannon', color: '#f97316' }, { k: 'frost', label: 'Frost', color: '#67e8f9' }, { k: 'mine', label: 'Gold mines', color: '#4ade80' }];
    const incTot = sum(Object.values(inc)), outTot = sum(Object.values(out));
    const W = 900, L = 140, plotW = W - L - 140, barH = 34;
    let s = '';
    const draw = (y, items, obj, tot, title) => {
      let xx = L;
      s += axisText(L - 10, y + 22, title, 'end', '#e5e9f0', 11);
      for (const it of items) {
        const w = tot ? (obj[it.k] / tot) * plotW : 0;
        if (w > 0) s += `<rect x="${xx}" y="${y}" width="${w}" height="${barH}" fill="${it.color}" opacity="0.88"/>`;
        xx += w;
      }
      s += axisText(W - 10, y + 22, `${num(tot / n, 0)} gold/run`, 'end', '#9aa4b2', 10);
    };
    draw(12, incItems, inc, incTot, 'Income');
    draw(68, outItems, out, outTot, 'Spending');
    const leg = incItems.concat(outItems);
    leg.forEach((it, i) => {
      const cx = L + (i % 5) * 150, cy = 124 + Math.floor(i / 5) * 20;
      s += `<rect x="${cx}" y="${cy - 9}" width="10" height="10" rx="2" fill="${it.color}"/><text x="${cx + 16}" y="${cy}" fill="#9aa4b2" font-size="10">${esc(it.label)}</text>`;
    });
    return svg(W, 168, s);
  }

  function chartSkills(skills) {
    const rows = [];
    for (const h in skills) {
      const keys = Object.keys(skills[h].keys).filter((k) => k !== 'attack');
      for (const id of keys) rows.push({ h, id, s: skills[h].keys[id] });
    }
    if (!rows.length) return '<p class="note">No active-hero skill data.</p>';
    const W = 900, labelW = 250, plotW = W - labelW - 80, rowH = 22, T = 22, H = T + rows.length * rowH + 12;
    const max = Math.max(1, Math.ceil(Math.max(...rows.map((r) => r.s.share || 0)) / 5) * 5);
    const x = (v) => labelW + (v / max) * plotW;
    let s = '', prevHero = null;
    rows.forEach((r, i) => {
      const y = T + i * rowH, cy = y + rowH / 2;
      if (prevHero && prevHero !== r.h) s += `<line x1="8" y1="${y}" x2="${W - 8}" y2="${y}" stroke="#263044" stroke-dasharray="2 4"/>`;
      if (prevHero !== r.h) s += axisText(10, cy + 3, heroOnly(r.h), 'start', '#e5e9f0', 10);
      s += axisText(labelW - 8, cy + 3, skillName(r.h, r.id), 'end', '#9aa4b2', 10);
      s += `<rect x="${labelW}" y="${cy - 5}" width="${Math.max(1, x(r.s.share) - labelW)}" height="10" rx="2" fill="${heroColor(r.h + '/x')}" opacity="0.85"/>`;
      s += axisText(W - 8, cy + 3, `${num(r.s.share)}%`, 'end', '#e5e9f0', 10);
      prevHero = r.h;
    });
    return svg(W, H, s);
  }

  function chartOutcome(combos) {
    const byStrat = {};
    for (const c of combos) {
      const o = byStrat[c.strategy] = byStrat[c.strategy] || { n: 0, cap: 0, keep: 0, stalled: 0, error: 0, other: 0 };
      o.n += c.n || 1; o.cap += c.capped || 0; o.stalled += c.stalled || 0; o.error += c.errors || 0;
      o.keep += Math.max(0, (c.n || 1) - (c.capped || 0) - (c.stalled || 0) - (c.errors || 0));
    }
    const keys = strategyOrder().filter((k) => byStrat[k]);
    const W = 900, L = 150, plotW = W - L - 60, rowH = 32;
    const H = 24 + keys.length * rowH;
    let s = '';
    keys.forEach((k, i) => {
      const o = byStrat[k], y = 12 + i * rowH, tot = Object.values(o).reduce((a, b) => a + b, 0) - o.n;
      s += axisText(L - 10, y + 18, stratName(k), 'end', '#e5e9f0', 11);
      let xx = L;
      for (const e of ENDS) {
        const v = o[e.key] || 0, w = tot ? (v / tot) * plotW : 0;
        if (w > 0) s += `<rect x="${xx}" y="${y}" width="${w}" height="24" fill="${e.color}" opacity="0.9"/>`;
        xx += w;
      }
      s += axisText(W - 8, y + 16, `${num(o.n, 0)} runs`, 'end', '#6b7280', 9);
    });
    return svg(W, H, s);
  }

  // ------------------------------------------------------------------ tables
  function wavesTable(combos) {
    const rows = [];
    let prev = null;
    for (const c of combos) {
      if (c.build !== prev) { rows.push({ section: heroName(c.build) }); prev = c.build; }
      rows.push([esc(stratName(c.strategy)), `${num(c.waves.mean)} ±${num(c.waves.se, 2)} [${c.waves.min}–${c.waves.max}]${c.capped ? ' +' + c.capped : ''}`, c.n, c.capped, c.stalled, c.errors]);
    }
    return table(['Strategy', 'Waves mean ±SE [min–max]', { label: 'Runs', num: true }, { label: 'Cap', num: true }, { label: 'Stall', num: true }, { label: 'Error', num: true }], rows);
  }

  function damageTable(combos) {
    const rows = combos.map((c) => {
      const src = sourcesOf(c), tot = sum(Object.values(src));
      return [esc(heroName(c.build)), esc(stratName(c.strategy))].concat(SOURCES.map((s) => pct(src[s.key], tot) + '%'));
    });
    return table(['Hero', 'Strategy'].concat(SOURCES.map((s) => s.label)), rows);
  }

  function skillsTables(skills) {
    return Object.keys(skills).map((h) => {
      const o = skills[h], keys = ['attack'].concat(Object.keys(o.keys).filter((k) => k !== 'attack'));
      return `<h3>${esc(heroOnly(h))} <span class="pill">${num(o.heroDamage, 0)} hero damage · ${num(o.minutes, 0)} min</span></h3>` +
        table(['Skill', { label: 'Casts', num: true }, { label: 'Casts/min', num: true }, { label: 'Dmg/cast', num: true }, { label: '% hero damage', num: true }],
          keys.map((k) => {
            const x = o.keys[k];
            return k === 'attack' ? ['Basic attacks (+chain)', '–', '–', '–', x.share + '%'] : [esc(skillName(h, k)), x.casts, num(x.perMin), num(x.perCast, 0), x.share + '%'];
          }));
    }).join('');
  }

  function heroTable(combos) {
    return table(['Hero', 'Strategy', { label: 'Final level', num: true }, { label: 'Deaths/run', num: true }, 'Damage taken by type'], combos.map((c) => {
      const tot = sum(Object.values(c.heroDamage || {}));
      const top = Object.entries(c.heroDamage || {}).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, v]) => `${enemyName(k)} ${pct(v, tot)}%`).join(', ');
      return [esc(heroName(c.build)), esc(stratName(c.strategy)), c.heroLevel, c.heroDeaths, esc(top || '–')];
    }));
  }

  function keepTable(combos, settings) {
    const waves = [];
    for (let w = 5; w <= (settings.waveCap || 30); w += 5) waves.push(w);
    return table(['Hero', 'Strategy', { label: 'Final tier', num: true }, 'Top Keep damage'].concat(waves.map((w) => ({ label: 'HP% w' + w, num: true }))), combos.map((c) => {
      const tot = sum(Object.values(c.keepDamage || {}));
      const top = Object.entries(c.keepDamage || {}).sort((a, b) => b[1] - a[1]).slice(0, 2).map(([k, v]) => `${enemyName(k)} ${pct(v, tot)}%`).join(', ');
      return [esc(heroName(c.build)), esc(stratName(c.strategy)), c.keepTier, esc(top || '–')].concat(waves.map((w) => c.keepHpAt && c.keepHpAt[w] != null ? c.keepHpAt[w] : '–'));
    }));
  }

  function economyTable(combos) {
    const outCats = ['keep', 'arrow', 'cannon', 'frost', 'mine'];
    return table(['Hero', 'Strategy', { label: 'Earned', num: true }].concat(INCOME.map((it) => ({ label: it.col, num: true })), [{ label: 'Unspent', num: true }], outCats.map((k) => ({ label: 'Spent ' + k, num: true }))), combos.map((c) => {
      const per = (v) => Math.round((v || 0) / (c.n || 1));
      return [esc(heroName(c.build)), esc(stratName(c.strategy)), c.goldEarned].concat(INCOME.map((it) => per(c.goldIn && c.goldIn[it.k])), [c.goldUnspent], outCats.map((k) => per(c.goldOut && c.goldOut[k])));
    }));
  }

  function itemsTable(combos, cfg) {
    const order = (cfg.itemOrder && cfg.itemOrder.length ? cfg.itemOrder : [...new Set(combos.flatMap((c) => Object.keys(c.firstItem || {})))]);
    const items = order.filter((k) => combos.some((c) => c.firstItem && c.firstItem[k] != null));
    if (!items.length) return '<p class="note">No items were picked.</p>';
    return table(['Hero', 'Strategy'].concat(items.map((k) => cfg.items && cfg.items[k] ? cfg.items[k].name : k)), combos.filter((c) => Object.keys(c.firstItem || {}).length).map((c) =>
      [esc(heroName(c.build)), esc(stratName(c.strategy))].concat(items.map((k) => c.firstItem[k] != null ? c.firstItem[k] : '–'))));
  }

  function runsTable(runs) {
    return table(['Hero', 'Strategy', { label: 'Seed', num: true }, { label: 'Waves', num: true }, 'End', { label: 'Time', num: true }, { label: 'Level', num: true }, { label: 'Kills', num: true }, { label: 'Deaths', num: true }, { label: 'Keep tier', num: true }, 'Items'], runs.map((r) => [
      esc(heroName(r.hero + '/' + r.loadout)), esc(stratName(r.strategy)), r.seed, r.wavesCleared, esc(r.end), fmtT(r.time), r.heroLevel, r.kills, (r.heroDeaths || []).length, r.keepTier,
      esc(Object.entries(r.items || {}).map(([k, v]) => k + v).join(' ') || '–'),
    ]));
  }

  // ------------------------------------------------------------------ downloads
  function download(name, text, type) {
    const b = new Blob([text], { type });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(b); a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  function wireDownloads() {
    const rep = state.rep, rec = state.rec;
    const stem = 'balance-report-' + String(rep.generated || new Date().toISOString()).slice(0, 19).replace(/[:T]/g, '-');
    const btnJson = document.getElementById('dl-json');
    const btnMd = document.getElementById('dl-md');
    if (btnJson) btnJson.onclick = () => download(stem + '.json', JSON.stringify(rep, null, 2), 'application/json');
    if (btnMd) btnMd.onclick = () => {
      if (rec.markdown) download(stem + '.md', rec.markdown, 'text/markdown');
      else btnMd.disabled = true;
    };
  }
})();
