// Hero select + skill picks in one screen: a hero strip across the top, then the selected hero's
// nine skills below it. Pick CONFIG.heroCommon.skillPicks skills (bound to SKILL_KEYS in order) and
// start.

const LOADOUT_KEY = 'cd_loadouts';   // localStorage: last picks per hero

const CARD_BG = 0x111827, CARD_HOVER = 0x16202e;

// The two ascension tiers, in the HUD's rim colours (II gold, III purple).
const TIER_STYLE = [{ label: 'II', color: '#ffd23f' }, { label: 'III', color: '#c084fc' }];

// Menu layout: a hero strip across the top, then the 3×3 skill cards with their two ascension
// tiers. Every column shares the same width and gap so the strip lines up with the grid.
const MENU = {
  side: 28, gap: 18, colW: 396,
  heroY: 14, heroH: 90,
  captionY: 118, footerY: 670,
  gridTop: 128, cardH: 164, rowGap: 8, rows: 3,
  colX(i) { return this.side + i * (this.colW + this.gap); },
  rowY(r) { return this.gridTop + r * (this.cardH + this.rowGap); },
};

class MenuScene extends Phaser.Scene {
  constructor() { super('MenuScene'); }

  init(data) {
    let saved = {};
    try { saved = JSON.parse(localStorage.getItem(LOADOUT_KEY) || '{}'); } catch (e) { /* ignore */ }
    const valid = (h) => Array.isArray(saved[h]) && saved[h].every(id => CONFIG.skills[h][id]) ? saved[h].slice(0, CONFIG.heroCommon.skillPicks) : [];
    this.choice = { hero: (data && data.hero) || this.choice?.hero || 'warrior', skills: {} };
    for (const h in CONFIG.heroes) this.choice.skills[h] = valid(h);
  }

  create() {
    SpriteBank.install(this);   // textures are shared by every scene
    this.cameras.main.setBackgroundColor('#0f1a12');
    this.input.mouse.disableContextMenu();
    this.skillGrid = null;
    this.controlsModal = null;
    this.controls = null;
    const bg = this.add.graphics();
    bg.fillStyle(0x86754f, 0.18);
    bg.fillRect(0, 636, CONFIG.VIEW_W, 84);     // bottom button bar
    bg.fillStyle(0x0b1119, 0.45);
    bg.fillRect(MENU.side, MENU.heroY, CONFIG.VIEW_W - MENU.side * 2, MENU.heroH);   // hero strip backing
    bg.fillRect(MENU.side, MENU.gridTop, CONFIG.VIEW_W - MENU.side * 2, MENU.cardH * MENU.rows + MENU.rowGap * (MENU.rows - 1));

    this.input.keyboard.on('keydown-ENTER', () => { if (this.controlsModal) return; this.startGame(); });
    this.input.keyboard.on('keydown', (e) => this.onControlsKey(e));

    this.buildMenu();
  }

  layer() { return this.add.container(0, 0); }

  // Light a rectangle on hover, back to its base colour on leave.
  hoverFill(r, base, over) {
    r.on('pointerover', () => r.setFillStyle(over));
    r.on('pointerout', () => r.setFillStyle(base));
    return r;
  }

  btn(layer, x, y, w, h, label, fn, color = 0x1f2937, stroke = 0x4b5563, size = 15) {
    const r = this.add.rectangle(x, y, w, h, color).setOrigin(0).setStrokeStyle(2, stroke).setInteractive({ useHandCursor: true });
    const t = this.add.text(x + w / 2, y + h / 2, label, { fontFamily: FONT, fontSize: size + 'px', color: '#ffffff', fontStyle: 'bold' }).setOrigin(0.5);
    this.hoverFill(r, color, Phaser.Display.Color.ValueToColor(color).lighten(12).color);
    r.on('pointerdown', () => { Sfx.resume(); Sfx.play('click'); fn(); });
    layer.add([r, t]);
    return { r, t };
  }

  // ---------------------------------------------------------------- hero + skill select
  buildMenu() {
    const L = this.layer();
    this.heroCards = {};
    this.heroPicksText = {};
    this.heroSprites = {};
    Object.keys(CONFIG.heroes).forEach((key, i) => this.makeHeroCard(L, key, MENU.colX(i), MENU.heroY));

    // Header row between the hero strip and the skill grid: what a pick does, and how tiers arrive.
    L.add(this.add.text(MENU.colX(0), MENU.captionY,
      `PICK ${CONFIG.heroCommon.skillPicks} SKILLS  ·  BOUND TO  ${SKILL_KEYS.join(' / ')}`,
      { fontFamily: FONT, fontSize: '11px', color: '#9ca3af', fontStyle: 'bold' }).setOrigin(0, 0.5));
    L.add(this.add.text(CONFIG.VIEW_W - MENU.side, MENU.captionY,
      `APPLY A TIER AT LEVEL ${CONFIG.heroCommon.ascensionEvery} AND ${CONFIG.heroCommon.ascensionEvery * 2}  ·  TIER II GOLD  ·  TIER III PURPLE`,
      { fontFamily: FONT, fontSize: '11px', color: '#9ca3af' }).setOrigin(1, 0.5));

    let best = 0;
    try { best = parseInt(localStorage.getItem(CONFIG.score.bestKey) || '0', 10) || 0; } catch (e) { /* ignore */ }
    L.add(this.add.text(MENU.side, MENU.footerY, 'BEST SCORE  ' + best, { fontFamily: FONT, fontSize: '14px', color: '#ffd23f', fontStyle: 'bold' }).setOrigin(0, 0.5));
    L.add(this.add.text(CONFIG.VIEW_W - MENU.side, MENU.footerY, 'ENTER TO START',
      { fontFamily: FONT, fontSize: '11px', color: '#6b7280' }).setOrigin(1, 0.5));

    // Equal buttons along the bottom.
    const bw = 150, bh = 36, gap = 10, y = 652;
    const x0 = (CONFIG.VIEW_W - (bw * 4 + gap * 3)) / 2;
    const bx = (i) => x0 + i * (bw + gap);
    this.btn(L, bx(0), y, bw, bh, 'MAP EDITOR', () => this.scene.start('MapEditorScene'), 0x1f2937, 0x4b5563, 13);
    this.btn(L, bx(1), y, bw, bh, 'CONTROLS', () => this.openControls(), 0x1f2937, 0x4b5563, 13);
    this.btn(L, bx(2), y, bw, bh, 'RANDOM SKILLS', () => this.randomizeSkills(), 0x3a2f0a, 0xffd23f, 13);
    this.startBtn = this.btn(L, bx(3), y, bw, bh, 'START', () => this.startGame(), 0x7a2a2a, 0xff6060, 13);

    this.skillGrid = this.add.container(0, 0);
    L.add(this.skillGrid);
    this.buildSkills();
    this.refreshHeroes();
  }

  buildSkills() {
    if (!this.skillGrid) return;
    this.skillGrid.removeAll(true);
    this.skillCards = {};
    const hero = this.choice.hero;
    Object.keys(CONFIG.skills[hero]).forEach((id, i) => this.makeSkillCard(this.skillGrid, hero, id, MENU.colX(i % 3), MENU.rowY(Math.floor(i / 3))));
    this.refreshSkills();
  }

  randomizeSkills() {
    const hero = this.choice.hero, n = CONFIG.heroCommon.skillPicks;
    this.choice.skills[hero] = Phaser.Utils.Array.Shuffle(Object.keys(CONFIG.skills[hero])).slice(0, n);
    Sfx.play('click');
    this.refreshSkills();
  }

  // ---------------------------------------------------------------- controls
  openControls() {
    if (this.controlsModal) return;
    const L = this.controlsModal = this.layer().setDepth(1000);
    L.add(this.add.rectangle(0, 0, 1280, 720, 0x000000, 0.72).setOrigin(0).setInteractive());
    this.controls = new ControlsUI(this, L);
    this.btn(L, 330, 522, 190, 42, 'RESET DEFAULTS', () => this.controls.reset(), 0x1f2937, 0x4b5563, 14);
    this.btn(L, 760, 522, 190, 42, 'BACK', () => this.closeControls(), 0x7a2a2a, 0xff6060, 18);
  }

  // Keydown while the Controls screen is open: a rebind captures the key, otherwise Esc closes.
  onControlsKey(e) {
    if (!this.controlsModal || !this.controls) return;
    if (this.controls.key(e)) return;
    if (e.code === 'Escape') this.closeControls();
  }

  closeControls() {
    if (this.controls) { this.controls.destroy(); this.controls = null; }
    if (this.controlsModal) { this.controlsModal.destroy(); this.controlsModal = null; }
  }

  makeHeroCard(L, key, x, y) {
    const d = CONFIG.heroes[key], W = MENU.colW, H = MENU.heroH;
    const r = this.add.rectangle(x, y, W, H, CARD_BG).setOrigin(0).setStrokeStyle(3, 0x4b5563).setInteractive({ useHandCursor: true });
    this.hoverFill(r, CARD_BG, CARD_HOVER);
    r.on('pointerdown', () => {
      if (this.choice.hero === key) return;
      Sfx.resume(); Sfx.play('click');
      this.choice.hero = key;
      this.refreshHeroes();
      this.buildSkills();
    });
    const g = this.add.graphics();
    g.fillStyle(d.color, 0.16); g.fillRect(x, y, 6, H);          // colour accent on the card edge
    L.add([r, g]);
    if (this.textures.exists(SpriteBank.heroKey(key))) {   // the hero's sprite: walking when selected, idle otherwise
      const fy = y + H - 24, V = CONFIG.view.heroSprite;   // feet clear of the attack line at the card bottom
      g.fillStyle(0x000000, 0.35); g.fillEllipse(x + 44, fy, 40, 12);
      g.lineStyle(2, d.color, 0.9); g.strokeEllipse(x + 44, fy, 40, 12);
      const s = this.add.sprite(x + 44, fy, SpriteBank.heroKey(key), 0).setOrigin(0.5, V.originY).setScale(V.menuScale);
      L.add(s);
      this.heroSprites[key] = s;
    } else {
      g.fillStyle(d.color, 1); g.fillCircle(x + 44, y + H / 2, 24);
      g.lineStyle(3, 0xffffff, 1); g.strokeCircle(x + 44, y + H / 2, 24);
    }
    L.add(this.add.text(x + 82, y + 10, d.name, { fontFamily: FONT, fontSize: '21px', color: '#ffffff', fontStyle: 'bold' }));
    L.add(this.add.text(x + 82, y + 42, d.tagline, { fontFamily: FONT, fontSize: '12px', color: '#9ca3af', wordWrap: { width: W - 110 } }));
    L.add(this.add.text(x + 16, y + H - 16, d.attackDesc, { fontFamily: FONT, fontSize: '10px', color: '#77808f', wordWrap: { width: W - 32 } }));
    const count = this.add.text(x + W - 14, y + 10, '', { fontFamily: FONT, fontSize: '13px', color: '#9ca3af', fontStyle: 'bold' }).setOrigin(1, 0);
    L.add(count);
    this.heroCards[key] = r;
    this.heroPicksText[key] = count;
  }

  refreshHeroes() {
    const n = CONFIG.heroCommon.skillPicks;
    for (const k in this.heroCards) {
      const picked = (this.choice.skills[k] || []).length;
      this.heroCards[k].setStrokeStyle(3, this.choice.hero === k ? 0xffd23f : 0x4b5563);
      const s = this.heroSprites[k], tag = this.choice.hero === k ? 'walk' : 'idle';
      if (s && s.anims.getName() !== SpriteBank.menuAnimKey(k, tag)) s.play(SpriteBank.menuAnim(this, k, tag));
      this.heroPicksText[k].setText(picked + '/' + n).setColor(picked === n ? '#fde68a' : '#9ca3af');
    }
  }

  // ---------------------------------------------------------------- skill cards
  // Create a text and shrink its font until it fits maxH at the given wrap width, so no card clips.
  fitText(L, x, y, text, style, maxH) {
    let size = parseFloat(style.fontSize);
    const t = this.add.text(x, y, text, style);
    L.add(t);
    while (t.height > maxH && size > 7) {
      size -= 0.5;
      t.setFontSize(size + 'px');
    }
  }

  makeSkillCard(L, hero, id, x, y) {
    const def = CONFIG.skills[hero][id], W = MENU.colW, H = MENU.cardH;
    const r = this.add.rectangle(x, y, W, H, CARD_BG).setOrigin(0).setStrokeStyle(3, 0x374151).setInteractive({ useHandCursor: true });
    r.on('pointerdown', () => { Sfx.resume(); this.toggleSkill(id); });
    this.hoverFill(r, CARD_BG, CARD_HOVER);
    const g = this.add.graphics();
    g.fillStyle(0x1a2030, 1); g.fillRoundedRect(x + 14, y + 12, 40, 40, 6);
    drawSkillIcon(g, def, x + 34, y + 32, 13);
    const how = def.cast === 'aim' ? 'Aimed' : 'Instant';
    const badge = this.add.text(x + W - 12, y + 11, '', { fontFamily: FONT, fontSize: '17px', color: '#0f131a', fontStyle: 'bold', backgroundColor: '#ffd23f', padding: { x: 7, y: 1 } }).setOrigin(1, 0);
    L.add([r, g, badge]);
    L.add(this.add.text(x + 64, y + 9, def.name, { fontFamily: FONT, fontSize: '15px', color: '#ffffff', fontStyle: 'bold' }));
    L.add(this.add.text(x + 64, y + 30, how + ' · ' + def.cd + 's' + (def.utility ? ' · utility' : ''), { fontFamily: FONT, fontSize: '10px', color: '#9ca3af' }));

    // Base skill: a gist line or two above the tiers (the tiers are why the card grew).
    this.fitText(L, x + 14, y + 55, def.desc,
      { fontFamily: FONT, fontSize: '10px', color: '#b9c3d1', lineSpacing: 1, wordWrap: { width: W - 28 } }, 26);

    g.lineStyle(1, 0x263244, 1); g.lineBetween(x + 14, y + 84, x + W - 14, y + 84);

    // The two ascension tiers, in the HUD's colours (II gold, III purple) with their earliest level.
    TIER_STYLE.forEach((style, i) => {
      const up = def.up[i];
      if (!up) return;
      const line = y + 88 + i * 39;
      const lvl = CONFIG.heroCommon.ascensionEvery * (i + 1);
      L.add(this.add.text(x + 14, line, `TIER ${style.label}  ·  LV ${lvl}+  ·  ${up.name}`,
        { fontFamily: FONT, fontSize: '10px', color: style.color, fontStyle: 'bold' }));
      this.fitText(L, x + 14, line + 13, up.desc,
        { fontFamily: FONT, fontSize: '10px', color: '#9ca3af', lineSpacing: 0, wordWrap: { width: W - 28 } }, 24);
    });

    this.skillCards[id] = { r, badge };
  }

  toggleSkill(id) {
    const picks = this.choice.skills[this.choice.hero];
    const i = picks.indexOf(id);
    if (i >= 0) picks.splice(i, 1);
    else if (picks.length < CONFIG.heroCommon.skillPicks) picks.push(id);
    else { Sfx.play('error'); return; }
    Sfx.play('click');
    this.refreshSkills();
  }

  refreshSkills() {
    const hero = this.choice.hero, picks = this.choice.skills[hero], n = CONFIG.heroCommon.skillPicks;
    for (const id in this.skillCards) {
      const c = this.skillCards[id], i = picks.indexOf(id);
      c.r.setStrokeStyle(3, i >= 0 ? 0xffd23f : 0x374151);
      c.badge.setText(i >= 0 ? SKILL_KEYS[i] : '').setVisible(i >= 0);
    }
    const ready = picks.length === n;
    if (this.startBtn) { this.startBtn.r.setAlpha(ready ? 1 : 0.4); this.startBtn.t.setAlpha(ready ? 1 : 0.4); }
    this.refreshHeroes();
  }

  startGame() {
    const hero = this.choice.hero, skills = this.choice.skills[hero];
    Sfx.resume();
    if (skills.length !== CONFIG.heroCommon.skillPicks) { Sfx.play('error'); return; }
    try { localStorage.setItem(LOADOUT_KEY, JSON.stringify(this.choice.skills)); } catch (e) { /* ignore */ }
    Sfx.play('wave');
    this.scene.start('GameScene', { hero, skills: skills.slice() });
  }
}
