// Hero select + skill picks in one screen: hero tabs over a showcase of the selected hero filling the left
// side, the selected hero's skills in a grid to its right. Pick CONFIG.heroCommon.skillPicks skills (bound to SKILL_KEYS in
// order) and start, which goes through LoadingScene to GameScene.

const LOADOUT_KEY = 'cd_loadouts';   // localStorage: last picks per hero

const CARD_BG = 0x111827, CARD_HOVER = 0x16202e;

// The two ascension tiers, in the HUD's rim colours (II gold, III purple).
const TIER_STYLE = [{ label: 'II', color: '#ffd23f' }, { label: 'III', color: '#c084fc' }];

// Menu layout: a caption row on top, the hero panel on the left (a row of hero tabs, then the selected hero
// standing large below them) and the skill grid filling the rest down to the button bar. The grid is 2 columns for up to 6 skills, 3 beyond;
// card height follows the row count so any skill count fills the same area.
const MENU = {
  side: 28, gap: 18, captionY: 20, top: 38, bottom: 622, footerY: 670,
  heroW: 380, tabH: 46, tabGap: 8,
  rowGap: 8, colGap: 12,
  tabW(n) { return (this.heroW - this.tabGap * (n - 1)) / n; },
  tabX(i, n) { return this.side + i * (this.tabW(n) + this.tabGap); },
  showTop() { return this.top + this.tabH + this.tabGap; },   // the showcase spans showTop()..bottom
  gridX() { return this.side + this.heroW + this.gap; },
  cols(n) { return n > 6 ? 3 : 2; },
  rows(n) { return Math.ceil(n / this.cols(n)); },
  cardW(n) { const c = this.cols(n); return (CONFIG.VIEW_W - this.side - this.gridX() - this.colGap * (c - 1)) / c; },
  cardH(n) { const r = this.rows(n); return (this.bottom - this.top - this.rowGap * (r - 1)) / r; },
  cardX(i, n) { return this.gridX() + (i % this.cols(n)) * (this.cardW(n) + this.colGap); },
  cardY(i, n) { return this.top + Math.floor(i / this.cols(n)) * (this.cardH(n) + this.rowGap); },
};

// A hero standing on a ring in its colour (menu cards, loading screen): the shadow and ring go into `g`, the
// idle sprite (feet at x, fy) is returned, or null when the hero has no sheet.
function addHeroOnRing(scene, g, hero, x, fy, ringW, scale) {
  const color = CONFIG.heroes[hero].color, ringH = ringW / 4;
  g.fillStyle(0x000000, 0.4); g.fillEllipse(x, fy, ringW, ringH);
  g.lineStyle(Math.max(2, Math.round(ringW / 60)), color, 0.9); g.strokeEllipse(x, fy, ringW, ringH);
  if (!scene.textures.exists(SpriteBank.heroKey(hero))) return null;
  return scene.add.sprite(x, fy, SpriteBank.heroKey(hero), 0).setOrigin(0.5, SpriteBank.view(hero).originY).setScale(scale)
    .play(SpriteBank.menuAnim(scene, hero, 'idle'));
}

// A full-screen scene's text button (menu, wiki), added to `layer`: lights up on hover, clicks with a sound.
// `set(on)` greys it out; a greyed button ignores clicks.
function menuButton(scene, layer, x, y, w, h, label, fn, color = 0x1f2937, stroke = 0x4b5563, size = 15) {
  const r = scene.add.rectangle(x, y, w, h, color).setOrigin(0).setStrokeStyle(2, stroke).setInteractive({ useHandCursor: true });
  const t = scene.add.text(x + w / 2, y + h / 2, label, { fontFamily: FONT, fontSize: size + 'px', color: '#ffffff', fontStyle: 'bold' }).setOrigin(0.5);
  const over = Phaser.Display.Color.ValueToColor(color).lighten(12).color;
  r.on('pointerover', () => r.setFillStyle(over));
  r.on('pointerout', () => r.setFillStyle(color));
  r.on('pointerdown', () => { Sfx.resume(); if (r.alpha < 1) return; Sfx.play('click'); fn(); });
  if (layer) layer.add([r, t]);
  return { r, t, set(on) { r.setAlpha(on ? 1 : 0.35); t.setAlpha(on ? 1 : 0.35); } };
}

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
    bg.fillRect(MENU.gridX(), MENU.top, CONFIG.VIEW_W - MENU.side - MENU.gridX(), MENU.bottom - MENU.top);   // skill grid backing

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

  btn(layer, x, y, w, h, label, fn, color, stroke, size) { return menuButton(this, layer, x, y, w, h, label, fn, color, stroke, size); }

  // ---------------------------------------------------------------- hero + skill select
  buildMenu() {
    const L = this.layer();
    this.heroCards = {};
    this.heroPicksText = {};
    const heroes = Object.keys(CONFIG.heroes);
    heroes.forEach((key, i) => this.makeHeroTab(L, key, MENU.tabX(i, heroes.length), MENU.top, MENU.tabW(heroes.length), MENU.tabH));
    this.showcase = this.add.container(0, 0);
    L.add(this.showcase);
    this.buildShowcase(false);

    // Caption row: the hero column's title, then what a pick does and how tiers arrive above the grid.
    L.add(this.add.text(MENU.side, MENU.captionY, 'CHOOSE YOUR HERO',
      { fontFamily: FONT, fontSize: '11px', color: '#9ca3af', fontStyle: 'bold' }).setOrigin(0, 0.5));
    L.add(this.add.text(MENU.gridX(), MENU.captionY,
      `PICK ${CONFIG.heroCommon.skillPicks} SKILLS  ·  BOUND TO  ${SKILL_KEYS.join(' / ')}`,
      { fontFamily: FONT, fontSize: '11px', color: '#9ca3af', fontStyle: 'bold' }).setOrigin(0, 0.5));
    L.add(this.add.text(CONFIG.VIEW_W - MENU.side, MENU.captionY,
      `TIERS AT LEVEL ${CONFIG.heroCommon.ascensionEvery} AND ${CONFIG.heroCommon.ascensionEvery * 2}  ·  II GOLD  ·  III PURPLE`,
      { fontFamily: FONT, fontSize: '11px', color: '#9ca3af' }).setOrigin(1, 0.5));

    let best = 0;
    try { best = parseInt(localStorage.getItem(CONFIG.score.bestKey) || '0', 10) || 0; } catch (e) { /* ignore */ }
    L.add(this.add.text(MENU.side, MENU.footerY, 'BEST SCORE  ' + best, { fontFamily: FONT, fontSize: '14px', color: '#ffd23f', fontStyle: 'bold' }).setOrigin(0, 0.5));
    L.add(this.add.text(CONFIG.VIEW_W - MENU.side, MENU.footerY, 'ENTER TO START',
      { fontFamily: FONT, fontSize: '11px', color: '#6b7280' }).setOrigin(1, 0.5));

    // Equal buttons along the bottom.
    const bw = 150, bh = 36, gap = 10, y = 652, count = 5;
    const x0 = (CONFIG.VIEW_W - (bw * count + gap * (count - 1))) / 2;
    const bx = (i) => x0 + i * (bw + gap);
    this.btn(L, bx(0), y, bw, bh, 'MAP EDITOR', () => this.scene.start('MapEditorScene'), 0x1f2937, 0x4b5563, 13);
    this.btn(L, bx(1), y, bw, bh, 'CONTROLS', () => this.openControls(), 0x1f2937, 0x4b5563, 13);
    this.btn(L, bx(2), y, bw, bh, 'WIKI', () => this.scene.start('WikiScene', { from: 'menu' }), 0x1f2937, 0x4b5563, 13);
    this.btn(L, bx(3), y, bw, bh, 'RANDOM SKILLS', () => this.randomizeSkills(), 0x3a2f0a, 0xffd23f, 13);
    this.startBtn = this.btn(L, bx(4), y, bw, bh, 'START', () => this.startGame(), 0x7a2a2a, 0xff6060, 13);

    this.skillGrid = this.add.container(0, 0);
    L.add(this.skillGrid);
    this.buildSkills();
    this.refreshHeroes();
  }

  buildSkills() {
    if (!this.skillGrid) return;
    this.skillGrid.removeAll(true);
    this.skillCards = {};
    const hero = this.choice.hero, ids = Object.keys(CONFIG.skills[hero]), n = ids.length;
    ids.forEach((id, i) => this.makeSkillCard(this.skillGrid, hero, id, MENU.cardX(i, n), MENU.cardY(i, n), MENU.cardW(n), MENU.cardH(n)));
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

  // A tab per hero: colour accent, name and picks count. Selecting it swaps the showcase and the skill grid.
  makeHeroTab(L, key, x, y, W, H) {
    const d = CONFIG.heroes[key];
    const r = this.add.rectangle(x, y, W, H, CARD_BG).setOrigin(0).setStrokeStyle(3, 0x4b5563).setInteractive({ useHandCursor: true });
    this.hoverFill(r, CARD_BG, CARD_HOVER);
    r.on('pointerdown', () => {
      if (this.choice.hero === key) return;
      Sfx.resume(); Sfx.play('click');
      this.choice.hero = key;
      this.refreshHeroes();
      this.buildShowcase(true);
      this.buildSkills();
    });
    const accent = this.add.rectangle(x, y, 6, H, d.color).setOrigin(0);
    L.add([r, accent]);
    L.add(this.add.text(x + 16, y + H / 2, d.name, { fontFamily: FONT, fontSize: '16px', color: '#ffffff', fontStyle: 'bold' }).setOrigin(0, 0.5));
    const count = this.add.text(x + W - 10, y + H / 2, '', { fontFamily: FONT, fontSize: '12px', color: '#9ca3af', fontStyle: 'bold' }).setOrigin(1, 0.5);
    L.add(count);
    this.heroCards[key] = { r, accent };
    this.heroPicksText[key] = count;
  }

  // The selected hero filling the panel below the tabs: idle on a ring in its colour, name and tagline on top,
  // basic attack at the bottom. `greet` plays the attack once first (on selecting the hero), then idle.
  buildShowcase(greet) {
    const S = this.showcase, key = this.choice.hero, d = CONFIG.heroes[key], V = SpriteBank.view(key);
    S.removeAll(true);
    const x = MENU.side, y = MENU.showTop(), W = MENU.heroW, H = MENU.bottom - y;
    const g = this.add.graphics();
    g.fillStyle(0x0b1119, 0.45); g.fillRect(x, y, W, H);
    g.fillStyle(d.color, 0.1); g.fillRect(x, y, W, H);
    g.lineStyle(2, d.color, 0.6); g.strokeRect(x, y, W, H);
    S.add(g);
    // Feet placed so the cell's bottom (the baked shadow under the attack) ends on the panel floor; nudged left of
    // centre because the drawn hero and its shadow sit right of the cell centre.
    const sheet = SPRITES.heroes[key], scale = V.menuScale;
    const cx = x + W / 2 - 20, fy = y + H - (sheet ? (1 - V.originY) * sheet.frameH * scale : 80) - 4;
    const s = addHeroOnRing(this, g, key, cx, fy, 220, scale);
    if (s) {
      S.add(s);
      if (greet) s.play(SpriteBank.menuAnim(this, key, 'attack', false)).chain(SpriteBank.menuAnim(this, key, 'idle'));
    } else {
      g.fillStyle(d.color, 1); g.fillCircle(cx, fy - 90, 80);
      g.lineStyle(4, 0xffffff, 1); g.strokeCircle(cx, fy - 90, 80);
    }
    S.add(this.add.text(x + 18, y + 14, d.name.toUpperCase(), { fontFamily: FONT, fontSize: '30px', color: '#ffffff', fontStyle: 'bold' }));
    S.add(this.add.text(x + 18, y + 54, d.tagline, { fontFamily: FONT, fontSize: '13px', color: '#9ca3af', wordWrap: { width: W - 36 } }));
    S.add(this.add.text(x + 18, y + H - 12, d.attackDesc, { fontFamily: FONT, fontSize: '11px', color: '#b9c3d1', wordWrap: { width: W - 36 } }).setOrigin(0, 1));
  }

  refreshHeroes() {
    const n = CONFIG.heroCommon.skillPicks;
    for (const k in this.heroCards) {
      const picked = (this.choice.skills[k] || []).length, on = this.choice.hero === k;
      this.heroCards[k].r.setStrokeStyle(3, on ? 0xffd23f : 0x4b5563);
      this.heroCards[k].accent.setAlpha(on ? 1 : 0.35);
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

  // Icon, name and cast line on top, the base description, then the two ascension tiers anchored to the
  // card bottom so taller cards give the description the extra room.
  makeSkillCard(L, hero, id, x, y, W, H) {
    const def = CONFIG.skills[hero][id];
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

    const tierH = 42, tiersTop = y + H - tierH * 2 - 4;
    this.fitText(L, x + 14, y + 58, def.desc,
      { fontFamily: FONT, fontSize: '11px', color: '#b9c3d1', lineSpacing: 1, wordWrap: { width: W - 28 } }, tiersTop - 8 - (y + 58));

    g.lineStyle(1, 0x263244, 1); g.lineBetween(x + 14, tiersTop - 5, x + W - 14, tiersTop - 5);

    // The two ascension tiers, in the HUD's colours (II gold, III purple) with their earliest level.
    TIER_STYLE.forEach((style, i) => {
      const up = def.up[i];
      if (!up) return;
      const line = tiersTop + i * tierH;
      const lvl = CONFIG.heroCommon.ascensionEvery * (i + 1);
      L.add(this.add.text(x + 14, line, `TIER ${style.label}  ·  LV ${lvl}+  ·  ${up.name}`,
        { fontFamily: FONT, fontSize: '10px', color: style.color, fontStyle: 'bold' }));
      this.fitText(L, x + 14, line + 13, up.desc,
        { fontFamily: FONT, fontSize: '10px', color: '#9ca3af', lineSpacing: 0, wordWrap: { width: W - 28 } }, tierH - 15);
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
    this.scene.start('LoadingScene', { hero, skills: skills.slice() });
  }
}
