// Between the menu and the run: the chosen hero, its three picked skills and a tip while a progress bar
// fills. The bar takes at least LOADING_MIN_TIME s, then GameScene starts with the menu's data; its create()
// (terrain painting, flow fields) runs synchronously on the next frame with the full bar still on screen.

const LOADING_MIN_TIME = 1.0;   // s the bar takes to fill

const LOADING_TIPS = [
  'While any lane tower stands, the Keep cannot be damaged.',
  'Gold Mines pay every second and again at the start of each wave.',
  'Skip a wave timer for bonus gold, or turn on AUTO to always skip.',
  'Every few levels you ascend one of your skills to its next tier.',
  'Bosses telegraph their big hits: step out of the circle.',
  'Creeps march down every lane each wave. Fight beside them.',
];

class LoadingScene extends Phaser.Scene {
  constructor() { super('LoadingScene'); }

  init(data) {
    this.data0 = { hero: data.hero, skills: data.skills.slice() };
    this.elapsed = 0;
    this.frames = 0;
  }

  create() {
    const { hero, skills } = this.data0, d = CONFIG.heroes[hero], W = CONFIG.VIEW_W;
    this.cameras.main.setBackgroundColor('#0f1a12');
    const g = this.add.graphics();
    g.fillStyle(0x0b1119, 0.45); g.fillRect(0, 90, W, 440);   // band behind the hero and skills
    g.fillStyle(d.color, 0.5); g.fillRect(0, 90, W, 2); g.fillRect(0, 528, W, 2);

    // Hero on its ring, left of centre.
    const hx = 360, fy = 448;
    g.fillStyle(0x000000, 0.4); g.fillEllipse(hx, fy, 180, 44);
    g.lineStyle(3, d.color, 0.9); g.strokeEllipse(hx, fy, 180, 44);
    if (this.textures.exists(SpriteBank.heroKey(hero))) {
      this.add.sprite(hx, fy, SpriteBank.heroKey(hero), 0).setOrigin(0.5, SpriteBank.view(hero).originY).setScale(4)
        .play(SpriteBank.menuAnim(this, hero, 'idle'));
    }

    // Name, then the picked skills with their keys.
    const tx = 600;
    this.add.text(tx, 120, d.name.toUpperCase(), { fontFamily: FONT, fontSize: '40px', color: '#ffffff', fontStyle: 'bold' });
    this.add.text(tx, 170, d.tagline, { fontFamily: FONT, fontSize: '14px', color: '#9ca3af' });
    skills.forEach((id, i) => {
      const def = CONFIG.skills[hero][id], y = 220 + i * 92;
      g.fillStyle(0x111827, 1); g.fillRect(tx, y, 520, 80);
      g.lineStyle(2, 0x374151, 1); g.strokeRect(tx, y, 520, 80);
      g.fillStyle(0x1a2030, 1); g.fillRoundedRect(tx + 16, y + 16, 48, 48, 6);
      drawSkillIcon(g, def, tx + 40, y + 40, 16);
      this.add.text(tx + 504, y + 14, SKILL_KEYS[i], { fontFamily: FONT, fontSize: '20px', color: '#0f131a', fontStyle: 'bold', backgroundColor: '#ffd23f', padding: { x: 8, y: 2 } }).setOrigin(1, 0);
      this.add.text(tx + 80, y + 14, def.name, { fontFamily: FONT, fontSize: '18px', color: '#ffffff', fontStyle: 'bold' });
      this.add.text(tx + 80, y + 40, def.desc, { fontFamily: FONT, fontSize: '11px', color: '#b9c3d1', wordWrap: { width: 380 }, maxLines: 2 });
    });

    // Progress bar and tip below the band.
    this.bar = { x: 340, y: 576, w: 600, h: 12 };
    this.barBg = this.add.graphics();
    this.barBg.fillStyle(0x1f2937, 1); this.barBg.fillRect(this.bar.x, this.bar.y, this.bar.w, this.bar.h);
    this.barBg.lineStyle(2, 0x4b5563, 1); this.barBg.strokeRect(this.bar.x, this.bar.y, this.bar.w, this.bar.h);
    this.barFill = this.add.graphics();
    this.status = this.add.text(W / 2, 556, 'RAISING THE WALLS', { fontFamily: FONT, fontSize: '12px', color: '#9ca3af', fontStyle: 'bold' }).setOrigin(0.5);
    const tip = LOADING_TIPS[Math.floor(Math.random() * LOADING_TIPS.length)];
    this.add.text(W / 2, 622, 'TIP  ·  ' + tip, { fontFamily: FONT, fontSize: '13px', color: '#ffd23f' }).setOrigin(0.5);
  }

  update(time, delta) {
    this.frames++;
    this.elapsed += delta / 1000;
    const p = Math.min(1, this.elapsed / LOADING_MIN_TIME), b = this.bar;
    this.barFill.clear();
    this.barFill.fillStyle(0xffd23f, 1); this.barFill.fillRect(b.x + 2, b.y + 2, (b.w - 4) * p, b.h - 4);
    if (p < 1 || this.frames < 2) return;
    if (this.status.text !== 'READY') { this.status.setText('READY'); return; }   // one frame showing the full bar before the freeze
    this.scene.start('GameScene', this.data0);
  }
}
