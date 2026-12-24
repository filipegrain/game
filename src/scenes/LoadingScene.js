// Between the menu and the run: the chosen hero, its picked skills and ultimate, the match (map, difficulty, mode) and a tip
// while a progress bar fills. The bar takes CONFIG.ui.loadingTime s, then GameScene starts with the menu's data; its create()
// (terrain painting, flow fields) runs synchronously on the next frame with the full bar still on screen.
// Other transitions (back to the menu or the lobby, into the map editor) pass `target` (+ `targetData`, `title`, `status`):
// a plain panel with a short bar (CONFIG.ui.transitionTime) that then starts the target scene.

const LOADING_TIPS = [
  'Enquanto alguma Bateria Costeira estiver de pé, a Base de Defesa fica protegida.',
  'Usinas de Energia geram créditos por segundo e um bônus a cada onda.',
  'A cada poucos níveis, aprimore uma habilidade escolhida para o próximo nível de poder.',
  'Kaijus chefes telegrafam seus golpes pesados: saia da área marcada.',
  'Tropas aliadas marcham pelas avenidas a cada onda. Lute ao lado delas.',
  'Cada partida conta com no mínimo 3 Mechs: bots completam a equipe automaticamente.',
];

class LoadingScene extends Phaser.Scene {
  constructor() { super('LoadingScene'); }

  // data: the lobby's local { party, match } (you first, then the bots; match: { map, difficulty, mode }), { hero, skills } for a party of
  // one, or { online } from the lobby (GameScene.init); `spectate` with a party of bots only: a match to watch; shown for this browser's player. A party of one gets the ?players=N dev teammates.
  // Or { target, targetData, title, status, duration }: a transition to another scene (no match).
  init(data) {
    this.target = (data && data.target) || 'GameScene';
    this.targetData = (data && data.targetData) || {};
    this.elapsed = 0;
    this.frames = 0;
    if (this.target !== 'GameScene') {
      this.title = data.title || 'CARREGANDO';
      this.statusLabel = data.status || 'PREPARANDO...';
      this.duration = data.duration ?? CONFIG.ui.transitionTime;
      return;
    }
    const rawParty = data.party || (data.online ? null : [{ hero: data.hero, skills: Hero.loadout(data.hero, data.skills) }]);
    const me = data.online ? data.online.players[data.online.you] : rawParty[0];
    const targetN = Math.max(CONFIG.coop.minPlayers, Math.min(CONFIG.coop.maxPlayers, Number(new URLSearchParams(location.search).get('players')) || CONFIG.coop.minPlayers));
    const party = data.online ? null : Player.fillParty(rawParty, Math.max(rawParty.length, targetN));
    this.startData = data.online ? { online: data.online } : { party, match: data.match, spectate: !!data.spectate };
    this.match = data.online ? data.online.match : (data.match || {});
    this.kind = data.online ? 'ONLINE' : data.spectate ? 'PARTIDA DE BOTS' : 'LOCAL';
    this.shown = me;
    this.duration = CONFIG.ui.loadingTime;
  }

  create() {
    Resolution.fit(this);   // the VIEW_W × VIEW_H layout fills the canvas at the chosen resolution
    this.cameras.main.setBackgroundColor('#0b1622');
    if (this.target === 'GameScene') this.createMatch(); else this.createTransition();
    const tip = LOADING_TIPS[Math.floor(Math.random() * LOADING_TIPS.length)];
    this.add.text(CONFIG.VIEW_W / 2, 622, 'DICA  ·  ' + tip, { fontFamily: FONT, fontSize: '13px', color: '#ffd23f', align: 'center', wordWrap: { width: CONFIG.VIEW_W - 160 } }).setOrigin(0.5);
  }

  // The progress bar and its status line, shared by both layouts.
  makeBar(statusY, barY, label) {
    const W = CONFIG.VIEW_W;
    this.bar = { x: 340, y: barY, w: 600, h: 12 };
    this.barBg = this.add.graphics();
    this.barBg.fillStyle(0x1f2937, 1); this.barBg.fillRect(this.bar.x, this.bar.y, this.bar.w, this.bar.h);
    this.barBg.lineStyle(2, 0x4b5563, 1); this.barBg.strokeRect(this.bar.x, this.bar.y, this.bar.w, this.bar.h);
    this.barFill = this.add.graphics();
    this.status = this.add.text(W / 2, statusY, label, { fontFamily: FONT, fontSize: '12px', color: '#9ca3af', fontStyle: 'bold', align: 'center' }).setOrigin(0.5);
  }

  // The match: hero, kit and what is played.
  createMatch() {
    const hero = this.shown.hero, skills = Hero.loadout(hero, this.shown.skills), d = CONFIG.heroes[hero], W = CONFIG.VIEW_W;
    const g = this.add.graphics();
    g.fillStyle(0x102033, 0.75); g.fillRect(0, 90, W, 440);   // band behind the hero and skills
    g.fillStyle(0x38bdf8, 0.55); g.fillRect(0, 90, W, 2); g.fillRect(0, 528, W, 2);

    // What is played: map, difficulty and mode of this match (the current picks for what the lobby left out).
    const m = this.match, map = CONFIG.mapById(m.map || CONFIG.map.id), diff = CONFIG.difficulty[m.difficulty || CONFIG.difficultyId] || CONFIG.diff;
    const mode = CONFIG.modes[m.mode] || CONFIG.mode;
    const info = [map.name, diff.name, mode.name, this.kind].filter(Boolean).join('  ·  ');
    this.add.text(W / 2, 40, 'LITORAL DEFENSE', { fontFamily: FONT, fontSize: '16px', color: '#38bdf8', fontStyle: 'bold', align: 'center' }).setOrigin(0.5);
    this.add.text(W / 2, 64, info.toUpperCase(), { fontFamily: FONT, fontSize: '13px', color: '#93c5fd', fontStyle: 'bold', align: 'center' }).setOrigin(0.5);

    // Hero on its ring, left of centre.
    const hx = 360, fy = 448;
    addHeroOnRing(this, g, hero, hx, fy, 180, SpriteBank.view(hero).loadingScale);

    // Name, then the picked skills with their keys.
    const tx = 600;
    this.add.text(tx, 120, d.name.toUpperCase(), { fontFamily: FONT, fontSize: '40px', color: '#ffffff', fontStyle: 'bold' });
    this.add.text(tx, 170, d.tagline, { fontFamily: FONT, fontSize: '14px', color: '#9ca3af' });
    this.add.text(tx + 520, 172, NATIVE_NOTE, { fontFamily: FONT, fontSize: '12px', color: NATIVE_STYLE.css, fontStyle: 'bold' }).setOrigin(1, 0);
    skills.forEach((id, i) => {
      const def = CONFIG.skills[hero][id], y = 206 + i * 78;
      g.fillStyle(0x111827, 1); g.fillRect(tx, y, 520, 70);
      g.lineStyle(2, def.ult ? ULT_STYLE.accent : 0x374151, 1); g.strokeRect(tx, y, 520, 70);
      g.fillStyle(0x1a2030, 1); g.fillRoundedRect(tx + 13, y + 11, 48, 48, 6);
      Icons.add(this, tx + 37, y + 35, id, 38);
      this.add.text(tx + 504, y + 10, SKILL_KEYS[i], { fontFamily: FONT, fontSize: '20px', color: '#0f131a', fontStyle: 'bold', backgroundColor: def.ult ? ULT_STYLE.css : '#ffd23f', padding: { x: 8, y: 2 } }).setOrigin(1, 0);
      this.add.text(tx + 76, y + 9, def.name + (def.ult ? '  ·  SUPREMA' : ''), { fontFamily: FONT, fontSize: '18px', color: def.ult ? ULT_STYLE.css : '#ffffff', fontStyle: 'bold' });
      this.add.text(tx + 76, y + 34, def.desc, { fontFamily: FONT, fontSize: '11px', color: '#b9c3d1', wordWrap: { width: 380 }, maxLines: 2 });
    });

    // Progress bar below the band.
    this.makeBar(556, 576, 'PREPARANDO TERRENO E ROTAS');
  }

  // Any other transition: a centred panel with the title and what is being prepared.
  createTransition() {
    const W = CONFIG.VIEW_W, g = this.add.graphics();
    g.fillStyle(0x102033, 0.75); g.fillRect(0, 230, W, 200);
    g.fillStyle(0x38bdf8, 0.55); g.fillRect(0, 230, W, 2); g.fillRect(0, 428, W, 2);
    this.add.text(W / 2, 268, 'LITORAL DEFENSE', { fontFamily: FONT, fontSize: '16px', color: '#38bdf8', fontStyle: 'bold', align: 'center' }).setOrigin(0.5);
    this.add.text(W / 2, 318, this.title, { fontFamily: FONT, fontSize: '40px', color: '#ffffff', fontStyle: 'bold', align: 'center' }).setOrigin(0.5);
    this.makeBar(366, 386, this.statusLabel);
  }

  update(time, delta) {
    this.frames++;
    this.elapsed += Math.min(delta, 50) / 1000;   // a heavy frame must not skip the screen
    const p = Math.min(1, this.elapsed / this.duration), b = this.bar;
    this.barFill.clear();
    this.barFill.fillStyle(0xffd23f, 1); this.barFill.fillRect(b.x + 2, b.y + 2, (b.w - 4) * p, b.h - 4);
    if (this.target === 'GameScene' && p >= 0.5 && p < 1) this.status.setText('ATIVANDO DEFESAS COSTEIRAS');
    if (p < 1 || this.frames < 2) return;
    if (this.status.text !== 'PRONTO') { this.status.setText('PRONTO'); return; }   // one frame showing the full bar before the freeze
    this.scene.start(this.target, this.target === 'GameScene' ? this.startData : this.targetData);
  }
}
