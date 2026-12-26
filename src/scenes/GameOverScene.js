// Run summary, kept short on purpose: the score, five big numbers (each with the previous run's below it,
// MatchStats.record) and two damage lists, by the mech's skills and by the team.

const GO = {
  bg: 0x0f131a, line: 0x3a4252, track: 0x1f2633, label: '#9ca3af', value: '#ffffff', dim: '#6b7280', gold: '#ffd23f',
  good: '#7cf29a', bad: '#ff7a7a', team: 0x8b95a5, x: 120, w: 1040, gap: 16, rowH: 44,
};

const fmtDec = (n) => n.toLocaleString('pt-BR', { maximumFractionDigits: 1 });
const fmtN = (n) => n >= 1e6 ? fmtDec(n / 1e6) + 'M' : n >= 1e5 ? fmtDec(n / 1e3) + 'k' : Math.round(n).toLocaleString('pt-BR');
const fmtT = (s) => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');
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
    this.label(640, 44, (d.spectate ? 'PARTIDA DE BOTS · ' : '') + titleTxt, 38, d.won ? GO.gold : '#ff5050', { stroke: '#000', strokeThickness: 6 }).setOrigin(0.5);
    this.label(640, 84, hd.name + ' · Nível ' + d.level, 17, hexCss(hd.color)).setOrigin(0.5);
    const score = this.label(640, 124, fmtN(d.score) + ' PONTOS', 32, GO.gold, { stroke: '#000', strokeThickness: 5 }).setOrigin(0.5);
    this.tweens.add({ targets: score, scale: { from: 0.6, to: 1 }, duration: 500, ease: 'Back.easeOut' });
    const prev = MatchStats.record(s, d.unranked), prevHero = prev && prev.hero !== s.heroKey && CONFIG.heroes[prev.hero];
    this.label(640, 156, (d.newBest ? 'NOVO RECORDE!' : d.spectate ? 'Não conta para o recorde' : 'Recorde: ' + fmtN(d.best))
      + (prevHero ? '  ·  Partida anterior com ' + prevHero.name : ''), 15, d.newBest ? GO.good : '#cbd5e1').setOrigin(0.5);

    this.tiles(s, t, prev);
    const W = (GO.w - GO.gap) / 2, Y = 284, H = 340;
    this.damageList(GO.x, Y, W, H, 'DANO DO MECH', this.mechRows(s, hd));
    this.damageList(GO.x + W + GO.gap, Y, W, H, 'DANO DA EQUIPE', this.sourceRows(s, t, hd));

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

  label(x, y, text, size, color, style = {}) {
    return this.add.text(x, y, text, Object.assign({ fontFamily: FONT, fontSize: size + 'px', color, fontStyle: 'bold' }, style));
  }

  box(x, y, w, h) {
    this.g.fillStyle(GO.bg, 0.92); this.g.fillRoundedRect(x, y, w, h, 8);
    this.g.lineStyle(2, GO.line, 1); this.g.strokeRoundedRect(x, y, w, h, 8);
  }

  // The run in five numbers; the previous run's stands below each, green when this run did better, red when worse.
  // `better`: 1 when higher is better, -1 when lower is, 0 for neither (a short run is a fast win or an early defeat).
  tiles(s, t, prev) {
    const list = [['ONDA', 'wave', s.wave, String, 1], ['TEMPO', 'time', s.time, fmtT, 0], ['ABATES', 'kills', s.kills, fmtN, 1],
      ['DANO DO MECH', 'heroDmg', Math.round(t.hero), fmtN, 1], ['QUEDAS', 'deaths', s.deaths, String, -1]];
    const w = (GO.w - GO.gap * (list.length - 1)) / list.length, y = 178, h = 92;
    list.forEach(([name, key, v, fmt, better], i) => {
      const x = GO.x + i * (w + GO.gap), cx = x + w / 2, old = prev ? prev[key] : null;
      this.box(x, y, w, h);
      this.label(cx, y + 17, name, 12, GO.label).setOrigin(0.5);
      this.label(cx, y + 45, fmt(v), 28, GO.value).setOrigin(0.5);
      if (old == null) return;
      const color = v === old || !better ? GO.dim : (v - old) * better > 0 ? GO.good : GO.bad;
      this.label(cx, y + 75, 'anterior: ' + fmt(old), 12, color, { fontStyle: '' }).setOrigin(0.5);
    });
  }

  // Rows are { name, dmg, color, icon? }: largest first, each with its share of the list's total as a bar.
  damageList(x, y, w, h, title, rows) {
    this.box(x, y, w, h);
    this.label(x + 18, y + 14, title, 16, '#cbd5e1');
    const total = rows.reduce((a, r) => a + r.dmg, 0), left = x + 18, right = x + w - 18;
    rows.sort((a, b) => b.dmg - a.dmg).forEach((r, i) => {
      const ry = y + 50 + i * GO.rowH, tx = left + 40, share = total > 0 ? r.dmg / total : 0;
      if (r.icon) Icons.add(this, left + 14, ry + 16, r.icon, 28);
      else { this.g.fillStyle(r.color, 1); this.g.fillCircle(left + 14, ry + 16, 7); }
      this.label(tx, ry, r.name, 15, '#e5e7eb', { fontStyle: '' });
      this.label(right - 56, ry, fmtN(r.dmg), 15, GO.value).setOrigin(1, 0);
      this.label(right, ry, Math.round(share * 100) + '%', 15, GO.label, { fontStyle: '' }).setOrigin(1, 0);
      this.g.fillStyle(GO.track, 1); this.g.fillRect(tx, ry + 24, right - tx, 5);
      this.g.fillStyle(r.color, 1); this.g.fillRect(tx, ry + 24, (right - tx) * share, 5);
    });
  }

  mechRows(s, hd) {
    const rows = s.skills.map(id => ({ name: CONFIG.skills[s.heroKey][id].name, dmg: s.dmg.skills[id] || 0, color: hd.color, icon: id }));
    rows.push({ name: 'Ataques básicos', dmg: s.dmg.attack, color: 0xe5e7eb });
    // the rest: item procs, thorns and any skill id outside the kit (the jetpack, a passive)
    const extra = Object.keys(s.dmg.skills).reduce((a, id) => a + (s.skills.includes(id) ? 0 : s.dmg.skills[id]), s.dmg.other);
    if (extra > 0) rows.push({ name: 'Módulos e outros', dmg: extra, color: GO.team });
    return rows;
  }

  // The whole side's damage by who dealt it, this player's mech included.
  sourceRows(s, t, hd) {
    const built = Object.values(s.dmg.buildings).reduce((a, b) => a + b, 0);
    const rows = [
      { name: hd.name + (this.data_.spectate ? '' : ' (você)'), dmg: t.hero, color: hd.color },
      { name: 'Defesas construídas', dmg: built, color: 0xffa94d },
      { name: 'Baterias Costeiras e Base', dmg: s.dmg.laneTowers + s.dmg.keep, color: 0x93c5fd },
      { name: 'Tropas aliadas', dmg: s.dmg.creeps, color: 0x86efac },
    ];
    if (s.dmg.teammates > 0) rows.push({ name: 'Outros mechs', dmg: s.dmg.teammates, color: 0x38bdf8 });
    return rows;
  }
}
