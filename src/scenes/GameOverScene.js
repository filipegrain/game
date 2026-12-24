// Run summary: score, then the MatchStats breakdown in four columns (hero damage, team and defense, economy,
// run), damage per wave and a comparison with the previous and best runs (MatchStats.record).

const GO = {
  bg: 0x0f131a, line: 0x3a4252, label: '#9ca3af', value: '#ffffff', dim: '#6b7280', gold: '#ffd23f',
  good: '#7cf29a', bad: '#ff7a7a', team: 0x8b95a5, rowH: 17,
};

const fmtN = (n) => n >= 1e6 ? (n / 1e6).toFixed(2) + 'M' : n >= 1e5 ? (n / 1e3).toFixed(1) + 'k' : Math.round(n).toLocaleString('pt-BR');
const fmtT = (s) => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');
const pct = (a, b) => b > 0 ? Math.round(a / b * 100) + '%' : '';
const hexCss = (c) => '#' + c.toString(16).padStart(6, '0');

class GameOverScene extends Phaser.Scene {
  constructor() { super('GameOverScene'); }

  init(data) { this.data_ = data; }

  create() {
    Resolution.fit(this);   // the VIEW_W × VIEW_H layout fills the canvas at the chosen resolution
    Sfx.stopAllLoops();
    Sfx.stopAmbient();
    const d = this.data_, s = d.stats, t = MatchStats.totals(s), hd = CONFIG.heroes[d.hero];
    if (d.won) Sfx.playMusic('victory', { loop: false, fade: 0.4 });
    else { Sfx.stopMusic(0.6); Sfx.play('heroDeath', { full: true }); }
    this.cameras.main.setBackgroundColor(d.won ? '#0b1622' : '#180b0e');
    this.g = this.add.graphics();
    const titleTxt = d.won ? (d.endlessWave > 30 ? 'VITÓRIA · INFINITO ONDA ' + d.endlessWave : 'VITÓRIA') : 'A BASE DE DEFESA CAIU';
    this.add.text(640, 26, (d.spectate ? 'PARTIDA DE BOTS · ' : '') + titleTxt, { fontFamily: FONT, fontSize: '32px', color: d.won ? GO.gold : '#ff5050', fontStyle: 'bold', stroke: '#000', strokeThickness: 6 }).setOrigin(0.5);

    // summary strip
    const strip = [
      [hd.name, 'Nv ' + d.level, hexCss(hd.color)],
      ['Onda', s.wave + '  (' + s.wavesCleared + ' vencidas)'],
      ['Tempo', fmtT(s.time)],
      ['Abates', fmtN(s.kills)],
    ];
    let x = 40;
    for (const [k, v, c] of strip) {
      const a = this.add.text(x, 68, k, { fontFamily: FONT, fontSize: '14px', color: c || GO.label, fontStyle: c ? 'bold' : '' }).setOrigin(0, 0.5);
      const b = this.add.text(a.x + a.width + 6, 68, v, { fontFamily: FONT, fontSize: '15px', color: GO.value, fontStyle: 'bold' }).setOrigin(0, 0.5);
      x = b.x + b.width + 22;
    }
    const score = this.add.text(980, 66, 'PONTOS ' + fmtN(d.score), { fontFamily: FONT, fontSize: '26px', color: GO.gold, fontStyle: 'bold', stroke: '#000', strokeThickness: 5 }).setOrigin(0.5);
    this.tweens.add({ targets: score, scale: { from: 0.6, to: 1 }, duration: 500, ease: 'Back.easeOut' });
    this.add.text(1110, 66, d.newBest ? 'NOVO RECORDE!' : d.spectate ? 'Não conta p/ recorde' : 'Recorde ' + fmtN(d.best), { fontFamily: FONT, fontSize: '16px', color: d.newBest ? GO.good : '#cbd5e1', fontStyle: 'bold' }).setOrigin(0, 0.5);

    const Y = 92, H = 412, W = 304;
    this.heroColumn(this.panel(16, Y, W, H, 'DANO DO MECH', hexCss(hd.color)), s, t, hd);
    this.teamColumn(this.panel(332, Y, W, H, 'EQUIPE E DEFESA', '#93c5fd'), s, t, hd);
    this.goldColumn(this.panel(648, Y, W, H, 'CRÉDITOS', GO.gold), s, t);
    this.runColumn(this.panel(964, Y, W, H, 'PARTIDA', '#c4b5fd'), s);
    this.waveChart(this.panel(16, 514, 620, 130, 'DANO POR ONDA', '#cbd5e1'), s, hd);
    this.compare(this.panel(648, 514, 620, 130, 'VS PARTIDAS ANTERIORES', '#cbd5e1'), s, t, d.unranked);

    const mk = (x, label, color, fn) => {
      const r = this.add.rectangle(x, 658, 200, 44, color).setOrigin(0).setStrokeStyle(2, 0xffffff).setInteractive({ useHandCursor: true });
      this.add.text(x + 100, 680, label, { fontFamily: FONT, fontSize: '18px', color: '#ffffff', fontStyle: 'bold' }).setOrigin(0.5);
      r.on('pointerdown', () => { Sfx.play('click'); fn(); });
    };
    // an online room is over for everyone: Retry goes back to the lobby with this hero
    const retry = () => d.online
      ? this.scene.start('LoadingScene', { target: 'LobbyScene', targetData: { hero: d.hero, skills: d.skills }, title: 'SALA DE OPERAÇÕES', status: 'RETORNANDO AO LOBBY...' })
      : this.scene.start('LoadingScene', { party: d.party, match: d.match, spectate: d.spectate });
    mk(420, d.spectate ? 'Assistir Novamente' : 'Jogar Novamente', 0x7a2a2a, retry);
    mk(660, 'Menu', 0x1f2937, () => this.scene.start('LoadingScene', { target: 'MenuScene', targetData: { hero: d.hero }, title: 'MENU PRINCIPAL', status: 'RETORNANDO AO MENU...' }));
    addFullscreenButtonTopRight(this, 8, 28);
    this.input.keyboard.on('keydown-ENTER', retry);
  }

  // ---------------------------------------------------------------- layout helpers
  // A titled box; returns a cursor for row() / head() / note().
  panel(x, y, w, h, title, color) {
    const g = this.g;
    g.fillStyle(GO.bg, 0.92); g.fillRoundedRect(x, y, w, h, 8);
    g.lineStyle(2, GO.line, 1); g.strokeRoundedRect(x, y, w, h, 8);
    this.add.text(x + 12, y + 8, title, { fontFamily: FONT, fontSize: '15px', color, fontStyle: 'bold' });
    return { x: x + 12, y: y + 32, w: w - 24, bottom: y + h - 6 };
  }

  head(p, label) {
    if (p.y + GO.rowH > p.bottom) return;
    p.y += 4;
    this.add.text(p.x, p.y, label, { fontFamily: FONT, fontSize: '12px', color: GO.dim, fontStyle: 'bold' });
    p.y += 15;
  }

  // label .... value [extra]; opts: { bar: 0..1, barColor, color, dot, bold }
  row(p, label, value, extra, opts = {}) {
    if (p.y + GO.rowH > p.bottom) return;
    const st = { fontFamily: FONT, fontSize: '13px' };
    let lx = p.x;
    if (opts.dot != null) { this.g.fillStyle(opts.dot, 1); this.g.fillCircle(p.x + 4, p.y + 8, 4); lx += 12; }
    if (opts.bar != null) {
      this.g.fillStyle(0x1f2633, 1); this.g.fillRect(p.x, p.y + 15, p.w, 2);
      this.g.fillStyle(opts.barColor != null ? opts.barColor : GO.team, 1); this.g.fillRect(p.x, p.y + 15, Math.max(1, p.w * Math.min(1, opts.bar)), 2);
    }
    this.add.text(lx, p.y, label, Object.assign({ color: opts.labelColor || GO.label }, st));
    const right = extra ? p.x + p.w - 62 : p.x + p.w;
    this.add.text(right, p.y, value, Object.assign({ color: opts.color || GO.value, fontStyle: opts.bold ? 'bold' : '' }, st)).setOrigin(1, 0);
    if (extra) this.add.text(p.x + p.w, p.y, extra, Object.assign({ color: GO.dim }, st)).setOrigin(1, 0);
    p.y += GO.rowH + (opts.bar != null ? 2 : 0);
  }

  note(p, text, color) {
    if (p.y + GO.rowH > p.bottom) return;
    const tx = this.add.text(p.x, p.y, text, { fontFamily: FONT, fontSize: '13px', color: color || GO.value, wordWrap: { width: p.w } });
    const room = p.bottom - p.y;
    if (tx.height > room) tx.setCrop(0, 0, p.w, room);
    p.y += tx.height + 2;
  }

  skillName(hero, id) { const def = CONFIG.skills[hero][id]; return def ? def.name : id; }

  // ---------------------------------------------------------------- columns
  heroColumn(p, s, t, hd) {
    const hero = s.heroKey;
    this.row(p, 'Total', fmtN(t.hero), null, { bold: true });
    this.row(p, 'DPS em combate', t.dps.toFixed(1));
    // stacked split bar: attacks | spells | items
    const parts = [[s.dmg.attack, 0xe5e7eb], [t.spell, hd.color], [s.dmg.other, 0x7cd67c]];
    let bx = p.x;
    for (const [v, c] of parts) {
      if (!(t.hero > 0) || v <= 0) continue;
      const w = p.w * v / t.hero;
      this.g.fillStyle(c, 1); this.g.fillRect(bx, p.y + 2, w, 6); bx += w;
    }
    p.y += 12;
    this.row(p, 'Ataques básicos', fmtN(s.dmg.attack), pct(s.dmg.attack, t.hero), { dot: 0xe5e7eb });
    this.row(p, 'Habilidades', fmtN(t.spell), pct(t.spell, t.hero), { dot: hd.color });
    if (s.dmg.other > 0) this.row(p, 'Módulos e espinhos', fmtN(s.dmg.other), pct(s.dmg.other, t.hero), { dot: 0x7cd67c });

    this.head(p, 'HABILIDADES  (dano · usos)');
    const ids = Object.keys(s.ascensions);
    for (const id of Object.keys(s.dmg.skills)) if (!ids.includes(id)) ids.push(id);
    const top = ids.reduce((a, id) => ((s.dmg.skills[id] || 0) > (s.dmg.skills[a] || 0) ? id : a), ids[0]);
    for (const id of ids) {
      const v = s.dmg.skills[id] || 0, def = CONFIG.skills[hero][id], casts = s.casts[id] || 0;
      const mvp = id === top && v > 0;
      this.row(p, (mvp ? '★ ' : '') + this.skillName(hero, id), fmtN(v), casts + '×',
        { bar: t.spell > 0 ? v / t.spell : 0, barColor: def ? def.color : GO.team, labelColor: mvp ? GO.gold : GO.label });
    }
    const best = ids.filter(id => s.casts[id] && s.dmg.skills[id]).sort((a, b) => s.dmg.skills[b] / s.casts[b] - s.dmg.skills[a] / s.casts[a])[0];
    if (best) this.row(p, 'Melhor por uso', fmtN(s.dmg.skills[best] / s.casts[best]), this.skillName(hero, best).split(' ')[0]);

    this.head(p, 'ACERTOS');
    this.row(p, 'Críticos', fmtN(s.crits.n), s.crits.dmg > 0 ? fmtN(s.crits.dmg) : '');
    const src = s.best.src, srcName = src === 'attack' ? 'ataque' : src === 'other' ? 'módulo' : src ? this.skillName(hero, src) : '';
    this.row(p, 'Maior acerto', fmtN(s.best.dmg), srcName.length > 7 ? srcName.slice(0, 6) + '.' : srcName);
    this.row(p, 'Abates do mech', fmtN(s.killsBy.hero), pct(s.killsBy.hero, s.kills));
  }

  teamColumn(p, s, t, hd) {
    const all = t.hero + t.team;
    this.head(p, 'DANO CAUSADO  (fração)');
    const rows = [[hd.name, t.hero, hd.color], ['Baterias Costeiras', s.dmg.laneTowers, 0x93c5fd], ['Aliados', s.dmg.creeps, 0x86efac]];
    if (s.dmg.teammates) rows.splice(1, 0, ['Colegas', s.dmg.teammates, 0x38bdf8]);
    for (const type in s.dmg.buildings) rows.push([CONFIG.buildings[type] ? CONFIG.buildings[type].name : type, s.dmg.buildings[type], CONFIG.buildings[type] && CONFIG.buildings[type].core || GO.team]);
    rows.push([CONFIG.keep.name, s.dmg.keep, 0xffe08a]);
    for (const [label, v, c] of rows) this.row(p, label, fmtN(v), pct(v, all), { bar: all > 0 ? v / all : 0, barColor: c });

    this.head(p, 'MECH');
    this.row(p, 'Dano sofrido', fmtN(s.taken.hero));
    this.row(p, 'Quedas', String(s.deaths), s.deaths ? fmtT(s.deadTime) + ' fora' : '', { color: s.deaths ? GO.bad : GO.good });
    const foe = Object.keys(s.takenBy).sort((a, b) => s.takenBy[b] - s.takenBy[a])[0];
    if (foe) this.row(p, 'Maior ameaça', this.enemyName(foe), pct(s.takenBy[foe], s.taken.hero));

    this.head(p, 'ESTRUTURAS E ALIADOS  (dano sofrido)');
    this.row(p, CONFIG.keep.name, fmtN(s.taken.keep));
    this.row(p, 'Baterias Costeiras', fmtN(s.taken.towers), s.towersLost + '/' + s.towersTotal + ' perdidas', { color: s.towersLost ? GO.bad : GO.value });
    this.row(p, 'Defesas', fmtN(s.taken.buildings), s.buildingsLost ? s.buildingsLost + ' perdidas' : '');
    this.row(p, 'Aliados', fmtN(s.taken.creeps));
  }

  enemyName(type) {
    const def = CONFIG.enemies[type] || CONFIG.bosses[type];
    return def ? def.name : type;
  }

  goldColumn(p, s, t) {
    const gi = s.goldIn, go = s.goldOut;
    this.row(p, 'Recebido', fmtN(t.goldIn) + ' CR', null, { bold: true, color: GO.gold });
    this.row(p, 'Por minuto', fmtN(t.goldIn / Math.max(1, s.time / 60)) + ' CR');
    this.head(p, 'RECEITA');
    const inRows = [['Passivo', gi.passive], ['Usinas de Energia', gi.mines], ['Recompensas', gi.bounty], ['Bônus de onda', gi.wave], ['Ondas puladas', gi.skip], ['Vendas', gi.sell]];
    for (const [label, v] of inRows) if (v > 0 || label !== 'Vendas') this.row(p, label, fmtN(v), pct(v, t.goldIn), { bar: t.goldIn > 0 ? v / t.goldIn : 0, barColor: 0xffd23f });
    this.head(p, 'GASTOS');
    this.row(p, 'Gasto', fmtN(t.goldOut) + ' CR', null, { bold: true });
    const outRows = [['Novas defesas', go.build], ['Melhorias', go.upgrade], ['Níveis da Base', go.keep], ['Sorteios de módulo', go.reroll || 0]];
    for (const [label, v] of outRows) if (v > 0 || label !== 'Sorteios de módulo') this.row(p, label, fmtN(v), pct(v, t.goldOut), { bar: t.goldOut > 0 ? v / t.goldOut : 0, barColor: 0xd8b21c });
    this.row(p, 'Sobrou no fim', fmtN(s.unspent) + ' CR', null, { color: s.unspent > 300 ? GO.bad : GO.value });
  }

  runColumn(p, s) {
    const roman = ['I', 'II', 'III'];
    this.row(p, 'Abates', fmtN(s.kills), null, { bold: true });
    this.row(p, 'Abates por minuto', (s.kills / Math.max(1, s.time / 60)).toFixed(1));
    this.head(p, 'CHEFES  (tempo p/ abater)');
    if (!s.bosses.length) this.note(p, 'Nenhum encontrado', GO.dim);
    for (const b of s.bosses.slice(0, 6)) this.row(p, this.enemyName(b.type), b.secs == null ? 'vivo' : b.secs.toFixed(0) + 's', 'O' + b.wave, { color: b.secs == null ? GO.bad : GO.value });
    if (s.bosses.length > 6) this.note(p, '+' + (s.bosses.length - 6) + ' mais', GO.dim);
    this.head(p, 'APRIMORAMENTOS');
    for (const id in s.ascensions) this.row(p, this.skillName(s.heroKey, id), 'Nível ' + roman[s.ascensions[id]], null, { color: s.ascensions[id] ? GO.gold : GO.dim });
    this.head(p, 'MÓDULOS');
    const items = Object.keys(s.items).filter(k => s.items[k] > 0).sort((a, b) => s.items[b] - s.items[a]);
    this.note(p, items.length ? items.map(k => (CONFIG.items[k] ? CONFIG.items[k].name : k) + (s.items[k] > 1 ? ' ×' + s.items[k] : '')).join(', ') : 'Nenhum', items.length ? GO.value : GO.dim);
    if (s.relics && s.relics.length) {
      this.head(p, 'PROTOCOLOS');
      this.note(p, s.relics.map(k => CONFIG.relics[k] ? CONFIG.relics[k].name : k).join(', '), '#38bdf8');
    }
    if (s.synergies && s.synergies.length) {
      this.head(p, 'SINERGIAS');
      this.note(p, s.synergies.map(k => CONFIG.synergies[k] ? CONFIG.synergies[k].name : k).join(', '), '#ffd23f');
    }
  }

  // Stacked bars: hero damage on top of the team's, one bar per wave; a red tick marks waves with a hero death.
  waveChart(p, s, hd) {
    const ws = s.waves, g = this.g, top = p.y, h = p.bottom - top - 16;
    if (!ws.length) { this.note(p, 'Nenhuma onda iniciada', GO.dim); return; }
    const max = Math.max(1, ...ws.map(w => w.hero + w.team));
    const step = p.w / ws.length, bw = Math.max(2, Math.min(22, step - 2)), every = Math.ceil(ws.length / 12);
    ws.forEach((w, i) => {
      const x = p.x + i * step + (step - bw) / 2, base = top + h;
      const th = h * w.team / max, hh = h * w.hero / max;
      g.fillStyle(GO.team, 0.8); g.fillRect(x, base - th, bw, th);
      g.fillStyle(hd.color, 1); g.fillRect(x, base - th - hh, bw, hh);
      if (w.deaths) { g.fillStyle(0xff5050, 1); g.fillRect(x, base + 2, bw, 3); }
      if (i % every === 0 || i === ws.length - 1) this.add.text(x + bw / 2, base + 4, String(w.wave), { fontFamily: FONT, fontSize: '10px', color: GO.dim }).setOrigin(0.5, 0);
    });
    const lx = p.x + p.w;
    this.add.text(lx, top - 26, 'mech', { fontFamily: FONT, fontSize: '11px', color: hexCss(hd.color) }).setOrigin(1, 0);
    this.add.text(lx - 40, top - 26, 'equipe', { fontFamily: FONT, fontSize: '11px', color: '#8b95a5' }).setOrigin(1, 0);
    this.add.text(lx - 86, top - 26, 'queda', { fontFamily: FONT, fontSize: '11px', color: '#ff5050' }).setOrigin(1, 0);
  }

  // This run against the previous run and the best earlier run with this hero (by score), in two side-by-side
  // tables; this run's value is green when it beats the previous run, red when it is worse.
  compare(p, s, t, unranked) {
    const { prev, best } = MatchStats.record(s, unranked);
    const cur = { score: s.score, wave: s.wave, heroDmg: t.hero, dps: t.dps, gold: t.goldIn, deaths: s.deaths };
    const metrics = [['Pontos', 'score', fmtN], ['Onda', 'wave', String], ['Dano mech', 'heroDmg', fmtN],
      ['DPS', 'dps', (v) => String(Math.round(v))], ['Créditos', 'gold', fmtN], ['Quedas', 'deaths', String, true]];
    const heads = ['Esta', prev && prev.hero !== s.heroKey && CONFIG.heroes[prev.hero] ? 'Ant. (' + CONFIG.heroes[prev.hero].name + ')' : 'Ant.', 'Recorde'];
    const small = { fontFamily: FONT, fontSize: '11px', color: GO.dim, fontStyle: 'bold' };
    const tw = (p.w - 24) / 2, colR = [150, 215, 280];
    for (let half = 0; half < 2; half++) {
      const x0 = p.x + half * (tw + 24);
      heads.forEach((h, j) => this.add.text(x0 + colR[j], p.y - 4, h, small).setOrigin(1, 0));
      metrics.slice(half * 3, half * 3 + 3).forEach(([label, k, f, lowerBetter], i) => {
        const y = p.y + 14 + i * 18;
        this.add.text(x0, y, label, { fontFamily: FONT, fontSize: '13px', color: GO.label });
        [cur, prev, best].forEach((r, j) => {
          const v = r ? r[k] : null;
          let color = j === 0 ? GO.value : '#cbd5e1';
          if (j === 0 && prev && prev[k] != null && v !== prev[k]) color = (v > prev[k]) !== !!lowerBetter ? GO.good : GO.bad;
          this.add.text(x0 + colR[j], y, v == null ? '-' : f(v), { fontFamily: FONT, fontSize: '13px', color, fontStyle: j === 0 ? 'bold' : '' }).setOrigin(1, 0);
        });
      });
    }
  }
}
