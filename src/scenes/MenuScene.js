// Hero select + skill picks in one screen: hero tabs over a showcase of the selected hero filling the left
// side, the selected hero's skills in a grid to its right: the regular skills, then an Ultimate section. Pick
// CONFIG.heroCommon.skillPicks regular skills (Q/W/E in order) and one ultimate (R), then PLAY opens LobbyScene (solo,
// local bots or online). In bot mode (data.bot, from the lobby's HERO & SKILLS) the same screen picks a lobby bot's hero
// and skills: DONE saves them to the lobby's bots and goes back, nothing touches the player's own saved picks.

const LOADOUT_KEY = 'cd_loadouts';   // localStorage: last picks per hero, [regular ids..., ultimate id]

const CARD_BG = 0x111827, CARD_HOVER = 0x16202e;

// The two ascension tiers, in the HUD's rim colours (II gold, III purple).
const TIER_STYLE = [{ label: 'II', color: '#ffd23f' }, { label: 'III', color: '#c084fc' }];

// Menu layout: a caption row on top, the hero panel on the left (a row of hero tabs, then the selected hero
// standing large below them) and the skill grid filling the rest down to the button bar. The grid holds rows of up to
// `cols` cards, the regular skills first, then an Ultimate header and the ultimates; the cards of a row share its
// width and every row is as tall, so any skill count fills the same area.
const MENU = {
  side: 28, gap: 18, captionY: 39, top: 52, bottom: 622, footerY: 670,
  heroW: 380, tabH: 46, tabGap: 8,
  rowGap: 8, colGap: 12, cols: 3, ultHead: 22,
  tabW(n) { return (this.heroW - this.tabGap * (n - 1)) / n; },
  tabX(i, n) { return this.side + i * (this.tabW(n) + this.tabGap); },
  showTop() { return this.top + this.tabH + this.tabGap; },   // the showcase spans showTop()..bottom
  gridX() { return this.side + this.heroW + this.gap; },
  gridW() { return CONFIG.VIEW_W - this.side - this.gridX(); },
  // Card rects for a hero: { cards: [{ id, x, y, w, h }], ultY } (ultY: the Ultimate header's top).
  layout(hero) {
    const { regular, ults } = Hero.splitSkills(hero), chunk = (a) => a.length ? [a.slice(0, this.cols), ...chunk(a.slice(this.cols))] : [];
    const reg = chunk(regular), ult = chunk(ults), n = reg.length + ult.length;
    const h = (this.bottom - this.top - this.ultHead - this.rowGap * (n - 1)) / n, cards = [];
    let y = this.top, ultY = 0;
    [...reg, null, ...ult].forEach(row => {
      if (!row) { ultY = y; y += this.ultHead; return; }
      const w = (this.gridW() - this.colGap * (row.length - 1)) / row.length;
      row.forEach((id, i) => cards.push({ id, x: this.gridX() + i * (w + this.colGap), y, w, h }));
      y += h + this.rowGap;
    });
    return { cards, ultY };
  },
};

// A hero standing on a ring in its colour (menu cards, loading screen): the shadow and ring go into `g`, the
// idle sprite (feet at x, fy) is returned, or null when the hero has no sheet.
function addHeroOnRing(scene, g, hero, x, fy, ringW, scale) {
  const color = CONFIG.heroes[hero].color, ringH = ringW / 4;
  g.fillStyle(0x000000, 0.4); g.fillEllipse(x, fy, ringW, ringH);
  g.lineStyle(Math.max(2, Math.round(ringW / 60)), color, 0.9); g.strokeEllipse(x, fy, ringW, ringH);
  if (!scene.textures.exists(SpriteBank.heroKey(hero))) return null;
  return scene.add.image(x, fy, SpriteBank.heroKey(hero), 0).setOrigin(0.5, SpriteBank.view(hero).originY).setScale(scale);
}

// A full-screen scene's text button (menu, wiki), added to `layer`: lights up on hover, clicks with a sound.
// `set(on)` greys it out; a greyed button ignores clicks.
function menuButton(scene, layer, x, y, w, h, label, fn, color = 0x102033, stroke = 0x1e3a5f, size = 15) {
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
    // skills: regular picks in Q/W/E order; ult: the R pick (a save from before ultimates gets the first one)
    this.choice = { hero: (data && data.hero) || this.choice?.hero || 'warrior', skills: {}, ult: {} };
    // bot mode: { index (in the lobby's bots), name (LobbyScene.botName), hero, skills, back (the lobby's own hero) }
    this.botEdit = (data && data.bot) || null;
    const pick = (h, ids) => {
      const picked = Hero.splitSkills(h, Array.isArray(ids) ? ids : []);
      this.choice.skills[h] = picked.regular.slice(0, CONFIG.heroCommon.skillPicks);
      this.choice.ult[h] = picked.ults[0] || Hero.splitSkills(h).ults[0];
    };
    for (const h in CONFIG.heroes) pick(h, this.botEdit ? LobbyScene.botSkills(h) : saved[h]);
    if (this.botEdit) { this.choice.hero = this.botEdit.hero; pick(this.botEdit.hero, this.botEdit.skills); }
  }

  create() {
    SpriteBank.install(this);   // textures are shared by every scene
    this.cameras.main.setBackgroundColor('#0b1622');
    this.input.mouse.disableContextMenu();
    this.skillGrid = null;
    this.controlsModal = null;
    this.controls = null;
    this.medalsModal = null;
    const bg = this.add.graphics();
    bg.fillStyle(0x102033, 0.9);
    bg.fillRect(0, 0, CONFIG.VIEW_W, 28);       // top header bar
    bg.lineStyle(2, 0x1e3a5f, 1);
    bg.lineBetween(0, 28, CONFIG.VIEW_W, 28);
    bg.fillStyle(0x102033, 0.9);
    bg.fillRect(0, 636, CONFIG.VIEW_W, 84);     // bottom button bar
    bg.lineStyle(2, 0x1e3a5f, 1);
    bg.lineBetween(0, 636, CONFIG.VIEW_W, 636);
    bg.fillStyle(0x102033, 0.45);
    bg.fillRect(MENU.gridX(), MENU.top, CONFIG.VIEW_W - MENU.side - MENU.gridX(), MENU.bottom - MENU.top);   // skill grid backing

    this.input.keyboard.on('keydown-ENTER', () => { if (this.controlsModal || this.medalsModal) return; this.confirm(); });
    this.input.keyboard.on('keydown-ESC', () => {
      if (this.medalsModal) { this.closeMedals(); return; }
      if (!this.controlsModal && this.botEdit) this.backToLobby();
    });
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
    this.buildShowcase();

    // Title badge in header bar
    L.add(this.add.text(MENU.side, 14, 'LITORAL DEFENSE',
      { fontFamily: FONT, fontSize: '16px', color: '#38bdf8', fontStyle: 'bold' }).setOrigin(0, 0.5));
    L.add(this.add.text(MENU.side + 168, 14, 'MECHS VS KAIJUS  ·  COSTA BRASILEIRA',
      { fontFamily: FONT, fontSize: '10px', color: '#93c5fd', fontStyle: 'bold' }).setOrigin(0, 0.5));

    // Caption row: the hero column's title, then what a pick does and how tiers arrive above the grid.
    L.add(this.add.text(MENU.side, MENU.captionY, this.botEdit ? this.botEdit.name.toUpperCase() + ': ESCOLHA O MECH' : 'ESCOLHA SEU MECH',
      { fontFamily: FONT, fontSize: '11px', color: '#9ca3af', fontStyle: 'bold' }).setOrigin(0, 0.5));
    L.add(this.add.text(MENU.gridX(), MENU.captionY,
      `ESCOLHA ${CONFIG.heroCommon.skillPicks} HABILIDADES (${REGULAR_KEYS.join(' / ')})  +  1 SUPREMA (${ULT_KEY})`,
      { fontFamily: FONT, fontSize: '11px', color: '#9ca3af', fontStyle: 'bold' }).setOrigin(0, 0.5));
    L.add(this.add.text(CONFIG.VIEW_W - MENU.side, MENU.captionY,
      `MELHORIAS NO NV ${CONFIG.heroCommon.ascensionEvery} E ${CONFIG.heroCommon.ascensionEvery * 2}  ·  II OURO  ·  III ROXO`,
      { fontFamily: FONT, fontSize: '11px', color: '#9ca3af' }).setOrigin(1, 0.5));

    let best = 0;
    try { best = parseInt(localStorage.getItem(CONFIG.score.bestKey) || '0', 10) || 0; } catch (e) { /* ignore */ }
    L.add(this.add.text(MENU.side, MENU.footerY, 'RECORDE  ' + best, { fontFamily: FONT, fontSize: '14px', color: '#ffd23f', fontStyle: 'bold' }).setOrigin(0, 0.5));
    L.add(this.add.text(CONFIG.VIEW_W - MENU.side, MENU.footerY, this.botEdit ? 'ENTER: CONCLUIR  ·  ESC: CANCELAR' : 'ENTER PARA JOGAR',
      { fontFamily: FONT, fontSize: '11px', color: '#6b7280' }).setOrigin(1, 0.5));

    // Equal buttons along the bottom. PLAY opens the lobby (solo, local bots, online); bot mode has CANCEL / DONE.
    const bw = this.botEdit ? 140 : 122, bh = 36, gap = this.botEdit ? 10 : 8, y = 652, count = this.botEdit ? 3 : 6;
    const x0 = (CONFIG.VIEW_W - (bw * count + gap * (count - 1))) / 2;
    const bx = (i) => x0 + i * (bw + gap);
    if (this.botEdit) {
      this.btn(L, bx(0), y, bw, bh, 'CANCELAR', () => this.backToLobby(), 0x102033, 0x1e3a5f, 13);
      this.btn(L, bx(1), y, bw, bh, 'ALEATÓRIO', () => this.randomizeSkills(), 0x3a2f0a, 0xffd23f, 13);
      this.confirmBtn = this.btn(L, bx(2), y, bw, bh, 'CONCLUIR', () => this.confirm(), 0x24563a, 0x7cf29a, 13);
    } else {
      const unlockedN = typeof Meta !== 'undefined' ? Meta.load().unlocked.length : 0;
      this.btn(L, bx(0), y, bw, bh, 'EDITOR DE MAPA', () => this.scene.start('MapEditorScene'), 0x102033, 0x1e3a5f, 11);
      this.btn(L, bx(1), y, bw, bh, 'CONTROLES', () => this.openControls(), 0x102033, 0x1e3a5f, 12);
      this.btn(L, bx(2), y, bw, bh, `MEDALHAS (${unlockedN}/${CONFIG.achievements.length})`, () => this.openMedals(), 0x102033, 0x38bdf8, 11);
      this.btn(L, bx(3), y, bw, bh, 'WIKI', () => this.scene.start('WikiScene', { from: 'menu' }), 0x102033, 0x1e3a5f, 12);
      this.btn(L, bx(4), y, bw, bh, 'ALEATÓRIO', () => this.randomizeSkills(), 0x3a2f0a, 0xffd23f, 12);
      this.confirmBtn = this.btn(L, bx(5), y, bw, bh, 'JOGAR', () => this.confirm(), 0x7a2a2a, 0xff6060, 13);
    }

    this.skillGrid = this.add.container(0, 0);
    L.add(this.skillGrid);
    this.buildSkills();
    this.refreshHeroes();
  }

  buildSkills() {
    if (!this.skillGrid) return;
    this.skillGrid.removeAll(true);
    this.skillCards = {};
    const hero = this.choice.hero, { cards, ultY } = MENU.layout(hero);
    cards.forEach(c => this.makeSkillCard(this.skillGrid, hero, c.id, c.x, c.y, c.w, c.h));
    this.skillGrid.add(this.add.text(MENU.gridX() + 2, ultY + MENU.ultHead / 2 - 1,
      'SUPREMA  ·  ESCOLHA 1  ·  TECLA ' + ULT_KEY + '  ·  RECARGA LONGA',
      { fontFamily: FONT, fontSize: '11px', color: ULT_STYLE.css, fontStyle: 'bold' }).setOrigin(0, 0.5));
    this.refreshSkills();
  }

  randomizeSkills() {
    const hero = this.choice.hero, { regular, ults } = Hero.splitSkills(hero);
    this.choice.skills[hero] = Phaser.Utils.Array.Shuffle(regular).slice(0, CONFIG.heroCommon.skillPicks);
    this.choice.ult[hero] = Phaser.Utils.Array.Shuffle(ults)[0];
    Sfx.play('click');
    this.refreshSkills();
  }

  // ---------------------------------------------------------------- controls
  openControls() {
    if (this.controlsModal) return;
    const L = this.controlsModal = this.layer().setDepth(1000);
    L.add(this.add.rectangle(0, 0, 1280, 720, 0x000000, 0.72).setOrigin(0).setInteractive());
    this.controls = new ControlsUI(this, L);
    this.btn(L, 330, 522, 190, 42, 'RESTAURAR PADRÃO', () => this.controls.reset(), 0x102033, 0x1e3a5f, 14);
    this.btn(L, 760, 522, 190, 42, 'VOLTAR', () => this.closeControls(), 0x7a2a2a, 0xff6060, 18);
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

  openMedals() {
    if (this.medalsModal) return;
    const L = this.medalsModal = this.layer().setDepth(1000);
    L.add(this.add.rectangle(0, 0, 1280, 720, 0x000000, 0.78).setOrigin(0).setInteractive());
    const X = 120, Y = 56, W = 1040, H = 608;
    const bg = this.add.graphics();
    bg.fillStyle(0x0f172a, 0.98); bg.fillRoundedRect(X, Y, W, H, 10);
    bg.lineStyle(2, 0x38bdf8, 0.9); bg.strokeRoundedRect(X, Y, W, H, 10);
    L.add(bg);
    const m = Meta.load();
    L.add(this.add.text(X + 24, Y + 18, `MEDALHAS E CONQUISTAS  (${m.unlocked.length}/${CONFIG.achievements.length})`,
      { fontFamily: FONT, fontSize: '20px', color: '#38bdf8', fontStyle: 'bold' }));
    const totalWins = Object.values(m.winsByHero).reduce((a, b) => a + b, 0);
    L.add(this.add.text(X + W - 24, Y + 22,
      `Vitórias: ${totalWins}  ·  Infinito Máx.: Onda ${m.maxEndlessWave || '-'}  ·  Ameaça Máx.: ${m.maxThreatWon || 0}  ·  Abates: ${m.totalKills}`,
      { fontFamily: FONT, fontSize: '12px', color: '#cbd5e1' }).setOrigin(1, 0));

    const cw = 486, ch = 82, gapX = 20, gapY = 10;
    CONFIG.achievements.forEach((a, i) => {
      const on = m.unlocked.includes(a.id);
      const cx = X + 24 + (i % 2) * (cw + gapX), cy = Y + 64 + Math.floor(i / 2) * (ch + gapY);
      const r = this.add.rectangle(cx, cy, cw, ch, on ? 0x162a3d : 0x111827).setOrigin(0).setStrokeStyle(2, on ? 0xffd23f : 0x374151);
      L.add(r);
      L.add(this.add.text(cx + 14, cy + 12, (on ? '★ ' : '○ ') + a.name,
        { fontFamily: FONT, fontSize: '15px', color: on ? '#ffd23f' : '#9ca3af', fontStyle: 'bold' }));
      L.add(this.add.text(cx + cw - 14, cy + 14, on ? 'DESBLOQUEADA' : 'BLOQUEADA',
        { fontFamily: FONT, fontSize: '10px', color: on ? '#7cf29a' : '#6b7280', fontStyle: 'bold' }).setOrigin(1, 0));
      L.add(this.add.text(cx + 14, cy + 36, a.desc,
        { fontFamily: FONT, fontSize: '12px', color: on ? '#e5e7eb' : '#6b7280' }));
      if (a.reward) {
        L.add(this.add.text(cx + 14, cy + 56, 'Recompensa: ' + a.reward,
          { fontFamily: FONT, fontSize: '11px', color: on ? '#38bdf8' : '#64748b', fontStyle: 'bold' }));
      }
    });
    this.btn(L, 545, Y + H - 54, 190, 38, 'VOLTAR', () => this.closeMedals(), 0x7a2a2a, 0xff6060, 15);
  }

  closeMedals() {
    if (this.medalsModal) { this.medalsModal.destroy(); this.medalsModal = null; }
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
      this.buildShowcase();
      this.buildSkills();
    });
    const accent = this.add.rectangle(x, y, 6, H, d.color).setOrigin(0);
    L.add([r, accent]);
    const short = Object.keys(CONFIG.heroes).length >= 4 ? d.name.split(' ')[0] : d.name;
    L.add(this.add.text(x + 10, y + H / 2, short, { fontFamily: FONT, fontSize: '11px', color: '#ffffff', fontStyle: 'bold' }).setOrigin(0, 0.5));
    const count = this.add.text(x + W - 6, y + H / 2, '', { fontFamily: FONT, fontSize: '10px', color: '#9ca3af', fontStyle: 'bold' }).setOrigin(1, 0.5);
    L.add(count);
    this.heroCards[key] = { r, accent };
    this.heroPicksText[key] = count;
  }

  // The selected hero filling the panel below the tabs: standing on a ring in its colour, name and tagline on top,
  // basic attack at the bottom.
  buildShowcase() {
    const S = this.showcase, key = this.choice.hero, d = CONFIG.heroes[key], V = SpriteBank.view(key);
    S.removeAll(true);
    const x = MENU.side, y = MENU.showTop(), W = MENU.heroW, H = MENU.bottom - y;
    const g = this.add.graphics();
    g.fillStyle(0x102033, 0.55); g.fillRect(x, y, W, H);
    g.fillStyle(d.color, 0.1); g.fillRect(x, y, W, H);
    g.lineStyle(2, d.color, 0.6); g.strokeRect(x, y, W, H);
    S.add(g);
    const cx = x + W / 2, fy = y + H - 64;
    const skId = typeof Meta !== 'undefined' ? Meta.skinFor(key) : 'default';
    const sk = CONFIG.skins[skId] || CONFIG.skins.default;
    const s = addHeroOnRing(this, g, key, cx, fy, 200, V.menuScale);
    if (s) {
      if (sk.tint) s.setTint(sk.tint).setTintMode(Phaser.TintModes.MULTIPLY);
      S.add(s);
    } else {
      g.fillStyle(sk.tint || d.color, 1); g.fillCircle(cx, fy - 90, 80);
      g.lineStyle(4, 0xffffff, 1); g.strokeCircle(cx, fy - 90, 80);
    }
    S.add(this.add.text(x + 18, y + 14, d.name.toUpperCase(), { fontFamily: FONT, fontSize: '28px', color: '#ffffff', fontStyle: 'bold' }));
    if (!this.botEdit && typeof Meta !== 'undefined') {
      const unlocked = Meta.unlockedSkins();
      this.btn(S, x + W - 134, y + 14, 120, 26, 'SKIN: ' + sk.name.toUpperCase(), () => {
        if (unlocked.length <= 1) { Sfx.play('error'); return; }
        Meta.cycleSkin(key);
        this.buildShowcase();
      }, 0x102033, sk.ring || 0x38bdf8, 9).set(unlocked.length > 1);
    }
    S.add(this.add.text(x + 18, y + 54, d.tagline, { fontFamily: FONT, fontSize: '13px', color: '#9ca3af', wordWrap: { width: W - 36 } }));
    S.add(this.add.text(x + 18, y + H - 12, d.attackDesc, { fontFamily: FONT, fontSize: '11px', color: '#b9c3d1', wordWrap: { width: W - 36 } }).setOrigin(0, 1));
  }

  refreshHeroes() {
    const n = CONFIG.heroCommon.skillPicks + 1;
    for (const k in this.heroCards) {
      const picked = (this.choice.skills[k] || []).length + (this.choice.ult[k] ? 1 : 0), on = this.choice.hero === k;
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
    const r = this.add.rectangle(x, y, W, H, CARD_BG).setOrigin(0).setStrokeStyle(3, def.ult ? ULT_STYLE.idleRim : 0x374151).setInteractive({ useHandCursor: true });
    r.on('pointerdown', () => { Sfx.resume(); this.toggleSkill(id); });
    this.hoverFill(r, CARD_BG, CARD_HOVER);
    const g = this.add.graphics();
    g.fillStyle(0x1a2030, 1); g.fillRoundedRect(x + 14, y + 12, 40, 40, 6);
    drawSkillIcon(g, def, x + 34, y + 32, 13);
    const how = def.cast === 'aim' ? 'Mirada' : 'Instantânea';
    const badge = this.add.text(x + W - 12, y + 11, '', { fontFamily: FONT, fontSize: '17px', color: '#0f131a', fontStyle: 'bold', backgroundColor: def.ult ? ULT_STYLE.css : '#ffd23f', padding: { x: 7, y: 1 } }).setOrigin(1, 0);
    L.add([r, g, badge]);
    L.add(this.add.text(x + 62, y + 9, def.name, { fontFamily: FONT, fontSize: '13px', color: '#ffffff', fontStyle: 'bold', wordWrap: { width: W - 108 } }));
    L.add(this.add.text(x + 64, y + 30, (def.ult ? 'SUPREMA · ' : '') + how + ' · ' + def.cd + 's' + (def.utility ? ' · utilidade' : ''), { fontFamily: FONT, fontSize: '10px', color: def.ult ? ULT_STYLE.css : '#9ca3af' }));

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
      L.add(this.add.text(x + 14, line, `NÍVEL ${style.label}  ·  NV ${lvl}+  ·  ${up.name}`,
        { fontFamily: FONT, fontSize: '10px', color: style.color, fontStyle: 'bold' }));
      this.fitText(L, x + 14, line + 13, up.desc,
        { fontFamily: FONT, fontSize: '10px', color: '#9ca3af', lineSpacing: 0, wordWrap: { width: W - 28 } }, tierH - 15);
    });

    this.skillCards[id] = { r, badge, ult: !!def.ult };
  }

  // A regular skill toggles in or out of the Q/W/E picks; an ultimate is the one R pick (clicking it again clears it).
  toggleSkill(id) {
    const hero = this.choice.hero, picks = this.choice.skills[hero];
    if (CONFIG.skills[hero][id].ult) {
      this.choice.ult[hero] = this.choice.ult[hero] === id ? null : id;
      Sfx.play('click');
      this.refreshSkills();
      return;
    }
    const i = picks.indexOf(id);
    if (i >= 0) picks.splice(i, 1);
    else if (picks.length < CONFIG.heroCommon.skillPicks) picks.push(id);
    else { Sfx.play('error'); return; }
    Sfx.play('click');
    this.refreshSkills();
  }

  refreshSkills() {
    const hero = this.choice.hero, picks = this.choice.skills[hero], ult = this.choice.ult[hero], n = CONFIG.heroCommon.skillPicks;
    for (const id in this.skillCards) {
      const c = this.skillCards[id], key = c.ult ? (id === ult ? ULT_KEY : null) : REGULAR_KEYS[picks.indexOf(id)];
      c.r.setStrokeStyle(3, key ? (c.ult ? ULT_STYLE.accent : 0xffd23f) : c.ult ? ULT_STYLE.idleRim : 0x374151);
      c.badge.setText(key || '').setVisible(!!key);
    }
    const ready = picks.length === n && !!ult;
    if (this.confirmBtn) { this.confirmBtn.r.setAlpha(ready ? 1 : 0.4); this.confirmBtn.t.setAlpha(ready ? 1 : 0.4); }
    this.refreshHeroes();
  }

  saveLoadouts() {
    const save = {};
    for (const h in this.choice.skills) save[h] = this.choice.skills[h].concat(this.choice.ult[h] || []);
    try { localStorage.setItem(LOADOUT_KEY, JSON.stringify(save)); } catch (e) { /* ignore */ }
    return save;
  }

  // The bottom-right button (confirmBtn) and Enter. PLAY: save the picks and open the lobby with this hero (it reads its
  // skills from the save). Bot mode, DONE: hand the picks back to the lobby, which saves them to that bot.
  confirm() {
    const hero = this.choice.hero, skills = this.choice.skills[hero], ult = this.choice.ult[hero];
    Sfx.resume();
    if (skills.length !== CONFIG.heroCommon.skillPicks || !ult) { Sfx.play('error'); return; }
    if (this.botEdit) { this.backToLobby({ index: this.botEdit.index, hero, skills: skills.concat(ult) }); return; }
    this.saveLoadouts();
    this.scene.start('LobbyScene', { hero });
  }

  // Bot mode's way out: DONE with the edited bot, CANCEL or Esc without one. The lobby comes back with its own hero.
  backToLobby(botResult = null) {
    const back = this.botEdit.back;
    this.botEdit = null;
    this.scene.start('LobbyScene', { hero: back, botResult });
  }
}
