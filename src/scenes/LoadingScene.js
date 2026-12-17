// Between the menu and the run: the chosen hero, its picked skills and ultimate and a tip while a progress bar
// fills. The bar takes CONFIG.ui.loadingTime s, then GameScene starts with the menu's data; its create()
// (terrain painting, flow fields) runs synchronously on the next frame with the full bar still on screen.

const LOADING_TIPS = [
  'Enquanto alguma Bateria Costeira estiver de pé, a Base de Defesa fica protegida.',
  'Usinas de Energia geram créditos por segundo e um bônus a cada onda.',
  'Pule o intervalo entre ondas para ganhar créditos extras, ou ative AUTO para pular sempre.',
  'A cada poucos níveis, aprimore uma habilidade escolhida para o próximo nível de poder.',
  'Kaijus chefes telegrafam seus golpes pesados: saia da área marcada.',
  'Tropas aliadas marcham pelas avenidas a cada onda. Lute ao lado delas.',
];

class LoadingScene extends Phaser.Scene {
  constructor() { super('LoadingScene'); }

  // data: the lobby's local { party, match } (you first, then the bots; match: { map, difficulty }), { hero, skills } for a party of
  // one, or { online } from the lobby (GameScene.init); shown for this browser's player. A party of one gets the ?players=N dev teammates.
  init(data) {
    const party = data.party || (data.online ? null : [{ hero: data.hero, skills: Hero.loadout(data.hero, data.skills) }]);
    const me = data.online ? data.online.players[data.online.you] : party[0];
    this.startData = data.online ? { online: data.online } : { party: party.length > 1 ? party : [me, ...LoadingScene.devTeammates(me)], match: data.match };
    this.shown = me;
    this.elapsed = 0;
    this.frames = 0;
  }

  create() {
    Resolution.fit(this);   // the VIEW_W × VIEW_H layout fills the canvas at the chosen resolution
    const hero = this.shown.hero, skills = Hero.loadout(hero, this.shown.skills), d = CONFIG.heroes[hero], W = CONFIG.VIEW_W;
    this.cameras.main.setBackgroundColor('#0b1622');
    const g = this.add.graphics();
    g.fillStyle(0x102033, 0.75); g.fillRect(0, 90, W, 440);   // band behind the hero and skills
    g.fillStyle(0x38bdf8, 0.55); g.fillRect(0, 90, W, 2); g.fillRect(0, 528, W, 2);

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
      drawSkillIcon(g, def, tx + 37, y + 35, 16);
      this.add.text(tx + 504, y + 10, SKILL_KEYS[i], { fontFamily: FONT, fontSize: '20px', color: '#0f131a', fontStyle: 'bold', backgroundColor: def.ult ? ULT_STYLE.css : '#ffd23f', padding: { x: 8, y: 2 } }).setOrigin(1, 0);
      this.add.text(tx + 76, y + 9, def.name + (def.ult ? '  ·  SUPREMA' : ''), { fontFamily: FONT, fontSize: '18px', color: def.ult ? ULT_STYLE.css : '#ffffff', fontStyle: 'bold' });
      this.add.text(tx + 76, y + 34, def.desc, { fontFamily: FONT, fontSize: '11px', color: '#b9c3d1', wordWrap: { width: 380 }, maxLines: 2 });
    });

    // Progress bar and tip below the band.
    this.bar = { x: 340, y: 576, w: 600, h: 12 };
    this.barBg = this.add.graphics();
    this.barBg.fillStyle(0x1f2937, 1); this.barBg.fillRect(this.bar.x, this.bar.y, this.bar.w, this.bar.h);
    this.barBg.lineStyle(2, 0x4b5563, 1); this.barBg.strokeRect(this.bar.x, this.bar.y, this.bar.w, this.bar.h);
    this.barFill = this.add.graphics();
    this.status = this.add.text(W / 2, 556, 'ATIVANDO DEFESAS COSTEIRAS', { fontFamily: FONT, fontSize: '12px', color: '#9ca3af', fontStyle: 'bold' }).setOrigin(0.5);
    const tip = LOADING_TIPS[Math.floor(Math.random() * LOADING_TIPS.length)];
    this.add.text(W / 2, 622, 'DICA  ·  ' + tip, { fontFamily: FONT, fontSize: '13px', color: '#ffd23f' }).setOrigin(0.5);
  }

  // Dev: index.html?players=N (up to CONFIG.coop.maxPlayers) adds N-1 bot teammates with the same hero and skills.
  static devTeammates(me) {
    const n = Math.min(CONFIG.coop.maxPlayers, Number(new URLSearchParams(location.search).get('players')) || 1);
    return Array.from({ length: n - 1 }, () => ({ ...me, bot: true }));
  }

  update(time, delta) {
    this.frames++;
    this.elapsed += delta / 1000;
    const p = Math.min(1, this.elapsed / CONFIG.ui.loadingTime), b = this.bar;
    this.barFill.clear();
    this.barFill.fillStyle(0xffd23f, 1); this.barFill.fillRect(b.x + 2, b.y + 2, (b.w - 4) * p, b.h - 4);
    if (p < 1 || this.frames < 2) return;
    if (this.status.text !== 'PRONTO') { this.status.setText('PRONTO'); return; }   // one frame showing the full bar before the freeze
    this.scene.start('GameScene', this.startData);
  }
}
