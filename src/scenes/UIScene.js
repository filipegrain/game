// HUD overlay: top bar, hero panel, minimap, build panel, level-up item picks, tooltips, notices. It shows the local
// player (gs.me): its gold, hero and level-up choices; per-player events carry their Player or hero and the HUD
// ignores the other players'. In co-op nothing pauses and nobody skips: SKIP and AUTO are hidden, the pause button and
// key open the same overlay as a MENU over the running game, and the level-up picks wait behind an icon at the left side (DOCK_CHIP, DOCK).

const FONT = 'Arial, Helvetica, sans-serif';
// Off-screen arrows (bosses, teammates): inset of the arrow line from the playfield edges, and the gap between arrows.
const EDGE = { x: 30, top: 22, bottom: 24, spread: 36 };
// Edge marker looks: disc radius r, arrow colour (a mate's is its seat colour, passed per marker), unit-colour
// dot radius dr, label set back from the edge by (lx, ly).
const EDGE_MARK = {
  boss: { r: 18, color: 0xff3030, dr: 5, lx: 38, ly: 26 },
  mate: { r: 16, dr: 4, lx: 34, ly: 24 },
  event: { r: 16, color: 0xfacc15, dr: 4, lx: 36, ly: 24 },
};
const UI_DEPTH = { panel: 10, content: 20, window: 50, tooltip: 100 };
const BUILD_TYPES = ['arrow', 'cannon', 'frost', 'mine'];
const AUTO_OFF = 0x2a3140, AUTO_ON = 0x24563a;   // top-bar AUTO toggle fill
const PCT = (v) => Math.round(v * 100) + '%';
const STAT_FMT = {
  damage: v => '+' + +v.toFixed(2) + ' de dano', hp: v => '+' + v + ' de vida', armor: v => '+' + v + ' de armadura', speed: v => '+' + v + ' de velocidade',
  hpRegen: v => '+' + v + ' vida/s', attackSpeed: v => '+' + PCT(v) + ' velocidade de ataque', cdr: v => '-' + PCT(v) + ' recarga',
  lifesteal: v => PCT(v) + ' roubo de vida em ataques', skillLifesteal: v => PCT(v) + ' roubo de vida em habilidades', thorns: v => 'reflete ' + PCT(v) + ' do dano corpo a corpo',
  critChance: v => '+' + PCT(v) + ' chance crítica em ataques e habilidades', critDamage: v => '+' + PCT(v) + ' dano crítico em ataques e habilidades',
  shield: (v, it) => 'escudo de ' + PCT(v) + ' da vida máx., recarrega ' + it.effect.recharge + 's após quebrar',
  ward: (v, it) => 'ao usar habilidade: escudo de ' + PCT(v) + ' da vida máx. por ' + it.effect.time + 's',
  killHeal: v => 'cura ' + PCT(v) + ' da vida máx. ao abater',
  spellblade: (v, it) => '+' + PCT(v) + ' de dano no próximo ataque em até ' + it.effect.window + 's após habilidade',
  skillDamage: v => '+' + PCT(v) + ' dano de habilidades',
  itemDamage: v => '+' + v + ' de dano', attackCdr: v => 'cada ataque: -' + +v.toFixed(2) + 's na recarga de Q/W/E',
};
// The STAT_FMT stats written as a percentage of a fraction (their caps in CONFIG.itemCaps are fractions too).
const PCT_STATS = new Set(['attackSpeed', 'cdr', 'lifesteal', 'skillLifesteal', 'thorns', 'critChance', 'critDamage', 'shield', 'ward', 'killHeal', 'spellblade', 'skillDamage']);
const ITEM_GRID = 16;   // owned-item icons shown in the item pick panel (2 rows of 8)
const HERO_ITEM_SLOTS = 8;   // owned-item icons in the hero panel (one row)
const TIER_ROMAN = ['I', 'II', 'III', 'IV'];   // ascension tiers by level
const PANEL_BOTTOM = CONFIG.ui.panelBottom;    // every bottom panel ends on this line
const HERO_PANEL = {                            // bottom bar, from CONFIG.ui (the camera shares these edges)
  x: (CONFIG.VIEW_W - CONFIG.ui.heroW) / 2,
  y: PANEL_BOTTOM - CONFIG.ui.heroH,
  w: CONFIG.ui.heroW,
  h: CONFIG.ui.heroH,
};
const TOP_BAR = CONFIG.ui.topBar;
const DOCK_CHIP = { x: 8, y: TOP_BAR + 40, s: 40 };   // co-op level-up picks: a small icon at the left edge that opens the DOCK column under it
const DOCK = { x: 8, y: DOCK_CHIP.y + DOCK_CHIP.s + 6, w: 268, row: 54, gap: 4 };

class UIScene extends Phaser.Scene {
  constructor() { super('UIScene'); }

  init(data) { this.gs = data.game; }

  create() {
    Resolution.fit(this);   // the VIEW_W × VIEW_H layout fills the canvas at the chosen resolution
    this.me = this.gs.me;
    this.hero = this.me.hero;
    this.regions = [];
    this.listeners = [];
    this.buildOpen = false;
    this.vignette = 0;
    this.lastKeepPing = 0;
    this.cache = {};
    this.chips = new Map();
    this.dockOpen = false;   // co-op only: the level-up picks are expanded from their icon
    this.menuOpen = false;   // co-op only: the pause overlay open as a menu while the game runs
    this.input.mouse.disableContextMenu();

    this.createTopBar();
    this.createBottomPanel();
    this.createMinimap();
    this.createRightColumn();
    this.createBuildPanel();
    this.createSelectionPanel();
    this.createPicks();
    this.createAscension();
    this.createRelics();
    if (this.gs.coop) this.createDockChip();
    this.createVictoryModal();
    this.createOverlays();
    this.createTooltip();

    const on = (name, fn) => { this.gs.events.on(name, fn, this); this.listeners.push([name, fn]); };
    on('notice', (msg) => this.notice(msg));
    on('waveStart', (n, plan) => {
      if (plan.bossList.length) {
        const lanes = plan.bossList.map(b => (CONFIG.bosses[b.type].name + ' (' + (CONFIG.map.spawns[b.lane].name || '?') + ')').toUpperCase());
        this.banner('ONDA ' + n, lanes.join(' + '), '#ff5050', 2400);
      } else {
        this.banner('ONDA ' + n, plan.count + ' Kaijus em todas as avenidas', '#ffffff');
      }
    });
    on('waveCleared', (n, paid) => n >= CONFIG.waves.finalWave
      ? this.banner('VITÓRIA', 'a onda final foi vencida', '#ffd23f')
      : this.banner('ONDA ' + n + ' VENCIDA', '+1 NÍVEL   ·   +' + paid[this.me.id] + ' CR   ·   próxima onda em ' + CONFIG.waves.clearDelay + 's', '#7cf29a'));
    on('levelUp', (lv, p) => {
      if (p !== this.me) return;
      Feel.popScale(this.portraitLevel, 1.6, 150);
      if (lv % CONFIG.heroCommon.passiveEvery === 0) {
        const ps = p.hero.passiveStats();
        this.notice(`PASSIVA APRIMORADA: ${ps.def.name} Nv ${ps.rank}!`);
      }
    });
    on('goldChanged', (amt, source, p) => { if (p === this.me && amt > 0 && source !== 'tick') Feel.popScale(this.goldText, 1.25, 80); });
    on('keepHit', () => {
      this.vignette = Math.min(0.55, this.vignette + 0.25);
      if (this.time.now - this.lastKeepPing > 2500) { this.lastKeepPing = this.time.now; this.gs.ping(this.gs.keep.x, this.gs.keep.y, 0xff3030); }
    });
    on('skillReady', (k, h) => { if (h === this.hero) { this.skillPulse[k] = 0.35; Sfx.play('ready'); } });
    on('skillDenied', (k, h) => { if (h === this.hero) { this.skillDenied[k] = 0.25; Sfx.play('error'); } });
    on('heroDied', (h) => {
      const p = this.gs.players.find(x => x.hero === h);
      this.notice((h === this.hero ? 'Mech' : p.name + ' (' + h.def.name + ')') + ' abatido! Retorno em ' + Math.ceil(h.respawnT) + 's');
    });
    on('netFailed', (msg) => this.setText(this.netLost, 'netLost', msg.toUpperCase()));
    on('pauseChanged', (p) => this.pauseLayer.setVisible(p));
    on('selectionChanged', () => this.refreshSelection());
    on('itemChoices', (c, p) => { if (p === this.me) this.refreshPicks(); });
    on('ascensionChoices', (c, p) => { if (p === this.me) { this.refreshAscension(); this.refreshRelics(); this.refreshPicks(); } });
    on('skillAscended', (k, t, p) => { if (p === this.me) { this.refreshAscension(); this.refreshRelics(); this.refreshPicks(); } });
    on('relicChoices', (c, p) => { if (p === this.me) { this.refreshRelics(); this.refreshPicks(); } });
    on('relicPicked', (k, p) => { if (p === this.me) { this.refreshRelics(); this.refreshPicks(); } });
    on('victoryChoice', () => this.refreshVictoryModal());
    on('inventoryChanged', (p) => { if (p === this.me) this.refreshPicks(); });
    on('cursorMode', () => { });
    on('keepUpgraded', () => this.refreshBuildPanel());
    on('settingsChanged', () => this.refreshToggles());
    this.events.once('shutdown', () => {
      if (this.menuOpen) this.togglePauseMenu(false);   // a co-op run that ends with the menu open
      for (const [n, f] of this.listeners) this.gs.events.off(n, f, this);
      this.listeners = [];
    });

    this.time.delayedCall(400, () => this.notice('Habilidades: ' + SKILL_KEYS.map(k => k + ' ' + this.hero.skillDefs[k].name).join(' · ') +
      ' · ' + NATIVE_NOTE +
      '\nHabilidades miradas: aperte a tecla e clique com o esquerdo (direito / Esc cancela). Vença uma onda para subir de nível.', 5000));
  }

  // ------------------------------------------------------------------ helpers
  region(x, y, w, h, visibleFn) { const r = { x, y, w, h, visible: visibleFn || (() => true) }; this.regions.push(r); return r; }

  isOverUI(x, y) {
    return this.overStaticUI(x, y) || this.overChip(x, y);
  }

  inRect(x, y, r) { return x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h; }

  overStaticUI(x, y) {
    for (const r of this.regions) if (r.visible() && this.inRect(x, y, r)) return true;
    return false;
  }

  // Upgrade chips move with the camera: their bounds are checked separately from the fixed HUD regions.
  overChip(x, y) {
    if (!this.chips) return false;
    for (const c of this.chips.values()) {
      const b = c.bg;
      if (b.visible && this.inRect(x, y, { x: b.x - b.width / 2, y: b.y - b.height / 2, w: b.width, h: b.height })) return true;
    }
    return false;
  }

  text(x, y, str, size = 14, color = '#ffffff', opts = {}) {
    return this.add.text(x, y, str, Object.assign({ fontFamily: FONT, fontSize: size + 'px', color }, opts)).setDepth(UI_DEPTH.content);
  }

  setText(obj, key, val) {
    if (this.cache[key] === val) return;
    this.cache[key] = val;
    obj.setText(val);
  }

  button(x, y, w, h, label, onClick, opts = {}) {
    const color = opts.color || 0x2a3140;
    const bg = this.add.rectangle(x, y, w, h, color, opts.alpha || 1).setOrigin(0).setStrokeStyle(2, opts.stroke || 0x4b5563)
      .setInteractive({ useHandCursor: true }).setDepth(opts.depth || UI_DEPTH.content);
    const txt = this.add.text(x + w / 2, y + h / 2, label, { fontFamily: FONT, fontSize: (opts.size || 13) + 'px', color: '#ffffff', align: 'center' })
      .setOrigin(0.5).setDepth((opts.depth || UI_DEPTH.content) + 1);
    const btn = { bg, txt, color, enabled: true };
    bg.on('pointerdown', (p) => {
      if (!p.leftButtonDown()) return;
      Sfx.resume();
      if (!btn.enabled && !opts.clickDisabled) { Sfx.play('error'); return; }
      Sfx.play('click');
      onClick(p);
    });
    bg.on('pointerover', () => { bg.setFillStyle(opts.hover || 0x3b4557, opts.alpha || 1); if (opts.tip) this.showTip(opts.tip); });
    bg.on('pointerout', () => { bg.setFillStyle(btn.color, opts.alpha || 1); this.hideTip(); });
    btn.setVisible = (v) => { bg.setVisible(v); txt.setVisible(v); return btn; };
    btn.setColor = (c) => { btn.color = c; bg.setFillStyle(c, opts.alpha || 1); };
    return btn;
  }

  panelBg(x, y, w, h, alpha = 0.88) {
    const g = this.add.graphics().setDepth(UI_DEPTH.panel);
    g.fillStyle(0x0f131a, alpha); g.fillRoundedRect(x, y, w, h, 8);
    g.lineStyle(2, 0x3a4252, 1); g.strokeRoundedRect(x, y, w, h, 8);
    return g;
  }

  // ------------------------------------------------------------------ top bar (24px, CONFIG.ui.topBar)
  createTopBar() {
    const H = TOP_BAR, mid = H / 2;
    const g = this.add.graphics().setDepth(UI_DEPTH.panel);
    g.fillStyle(0x0f131a, 0.9); g.fillRect(0, 0, 1280, H);
    g.lineStyle(2, 0x3a4252, 1); g.lineBetween(0, H, 1280, H);
    g.fillStyle(0xffd23f, 1); g.fillCircle(16, mid, 6); g.lineStyle(2, 0xb8920a, 1); g.strokeCircle(16, mid, 6);
    this.region(0, 0, 1280, H + 2);
    this.goldText = this.text(28, mid, '0', 15, '#ffd23f', { fontStyle: 'bold' }).setOrigin(0, 0.5);
    this.rateText = this.text(108, mid, '', 11, '#9be76a', { fontStyle: 'bold' }).setOrigin(0, 0.5);
    this.waveText = this.text(180, mid, 'Onda 0', 13, '#ffffff', { fontStyle: 'bold' }).setOrigin(0, 0.5);
    this.nextText = this.text(258, mid, '', 11, '#ff8a8a').setOrigin(0, 0.5);
    this.keepBarG = this.add.graphics().setDepth(UI_DEPTH.content);
    this.keepHpText = this.text(820, mid, '', 9, '#ffffff', { fontStyle: 'bold' }).setOrigin(0.5);
    const pauseTip = () => 'Menu, a partida continua (' + Keybinds.label('pause') + ' / Esc)';
    this.pauseBtn = this.button(1222, 2, 52, 20, 'MENU', () => this.togglePauseMenu(), { size: 10, tip: pauseTip });
    if (this.gs.online) this.netText = this.text(940, mid, '', 10, '#9ca3af', { fontStyle: 'bold' }).setOrigin(0, 0.5);
  }

  // Online: the snapshot rate and round trip in the top bar; a lost connection across the middle of the screen.
  updateNet() {
    const st = this.gs.net.status();
    this.setText(this.netText, 'net', st.lost != null ? 'OFFLINE' : st.hz.toFixed(0) + '/s · ' + (st.rtt == null ? '…' : Math.round(st.rtt) + ' ms'));
    this.netText.setColor(st.lost != null ? '#ef4444' : st.rtt > CONFIG.net.slowRtt || st.hz < CONFIG.net.slowHz ? '#eab308' : '#9ca3af');
    if (!this.gs.ended) this.setText(this.netLost, 'netLost', st.lost != null ? 'CONEXÃO PERDIDA\nreconectando… ' + Math.floor(st.lost) + 's' : '');
  }

  // Sound and screen-shake live in the menu overlay.
  refreshToggles() {
    if (!this.muteBtn) return;
    this.muteBtn.txt.setText(Settings.data.mute ? 'SOM: OFF' : 'SOM: ON');
    this.shakeBtn.txt.setText(Settings.data.shake ? 'TREMOR: ON' : 'TREMOR: OFF');
  }

  // ------------------------------------------------------------------ bottom panel (620×56)
  createBottomPanel() {
    const { x: X, y: Y, w: W, h: H } = HERO_PANEL;
    this.panelBg(X, Y, W, H);
    this.region(X, Y, W, H);
    // portrait 40×40 with the level on it
    const pg = this.add.graphics().setDepth(UI_DEPTH.content);
    pg.fillStyle(0x1a2030, 1); pg.fillRoundedRect(X + 8, Y + 8, 40, 40, 5);
    pg.lineStyle(2, 0x4b5563, 1); pg.strokeRoundedRect(X + 8, Y + 8, 40, 40, 5);
    const hd = CONFIG.heroes[this.hero.heroKey];
    pg.fillStyle(hd.color, 1); pg.fillCircle(X + 28, Y + 27, 11);
    pg.lineStyle(2, 0xffffff, 1); pg.strokeCircle(X + 28, Y + 27, 11);
    pg.fillStyle(0xffffff, 1); pg.fillTriangle(X + 42, Y + 27, X + 37, Y + 23, X + 37, Y + 31);
    this.portraitLevel = this.text(X + 28, Y + 41, 'Nv 1', 9, '#ffd23f', { fontStyle: 'bold', stroke: '#000', strokeThickness: 3 }).setOrigin(0.5);
    this.passiveBadge = this.text(X + 10, Y + 9, 'P1', 8, Hero.passiveColor(this.hero.heroKey), { fontStyle: 'bold', stroke: '#000', strokeThickness: 3 }).setDepth(UI_DEPTH.content + 2);
    const pZone = this.add.zone(X + 8, Y + 8, 40, 40).setOrigin(0).setInteractive().setDepth(UI_DEPTH.content + 1);
    pZone.on('pointerover', () => this.showTip(() => this.passiveTip()));
    pZone.on('pointerout', () => this.hideTip());
    // HP and ascension-progress bars (192px)
    this.barsG = this.add.graphics().setDepth(UI_DEPTH.content);
    this.hpText = this.text(X + 152, Y + 15, '', 10, '#ffffff', { fontStyle: 'bold' }).setOrigin(0.5).setDepth(UI_DEPTH.content + 2);
    this.ascText = this.text(X + 152, Y + 30, '', 8, '#d8b4fe').setOrigin(0.5);
    // a 36px tile per skill key (38px pitch); the ultimate (R) and everything after it sit a little apart, and the
    // native jetpack (D) has its own slot at the end (Hero.skillSlot resolves def/name for every key in HUD_KEYS)
    this.skillG = this.add.graphics().setDepth(UI_DEPTH.content);
    this.skillPulse = {};
    this.skillDenied = {};
    this.skillUI = {};
    const ultIdx = SKILL_KEYS.indexOf(ULT_KEY);
    HUD_KEYS.forEach((k, i) => {
      const slot = this.hero.skillSlot(k), def = slot.def;
      const sx = X + 254 + i * 38 + (i >= ultIdx ? 4 : 0), sy = Y + 9, S = 36;
      this.skillPulse[k] = 0; this.skillDenied[k] = 0;
      const zone = this.add.zone(sx, sy, S, S).setOrigin(0).setInteractive().setDepth(UI_DEPTH.content);
      zone.on('pointerover', () => this.showTip(() => this.skillTip(k)));
      zone.on('pointerout', () => this.hideTip());
      const keyT = this.text(sx + 2, sy + 1, k, 9, slot.native ? NATIVE_STYLE.css : def.ult ? ULT_STYLE.css : '#ffffff', { fontStyle: 'bold' }).setDepth(UI_DEPTH.content + 3);
      const nameT = this.text(sx + S / 2, sy + 28, def.name.split(' ')[0], 7, '#e5e7eb').setOrigin(0.5).setDepth(UI_DEPTH.content + 3);
      const cdT = this.text(sx + S / 2, sy + 17, '', 14, '#ffffff', { fontStyle: 'bold', stroke: '#000', strokeThickness: 3 }).setOrigin(0.5).setDepth(UI_DEPTH.content + 4);
      const autoT = this.text(sx + S / 2, sy + 36, '', 7, '#7cf29a', { fontStyle: 'bold' }).setOrigin(0.5, 0).setDepth(UI_DEPTH.content + 3);
      this.skillUI[k] = { sx, sy, S, keyT, nameT, cdT, autoT };
    });
    // owned items: 8 slots in one row (18px pitch, 18px icons), starting just past the last skill tile
    this.itemG = this.add.graphics().setDepth(UI_DEPTH.content);
    this.itemSlots = [];
    const lastTile = this.skillUI[NATIVE_KEY], itemsX = lastTile.sx + lastTile.S + 8;
    for (let i = 0; i < HERO_ITEM_SLOTS; i++) {
      const ix = itemsX + i * 18, iy = Y + 19;
      this.ownedItemZone(ix, iy, 18, 18, i).setDepth(UI_DEPTH.content);
      const lvT = this.text(ix + 9, iy + 9, '', 7, '#ffd23f', { fontStyle: 'bold', stroke: '#000', strokeThickness: 2 }).setOrigin(0.5);
      this.itemSlots.push({ x: ix, y: iy, lvT });
    }
  }

  ownedItems() { return CONFIG.itemOrder.filter(k => this.hero.itemLevels[k]); }

  // hover zone over the i-th owned item icon (HUD row and pick panel)
  ownedItemZone(x, y, w, h, i) {
    const z = this.add.zone(x, y, w, h).setOrigin(0).setInteractive();
    z.on('pointerover', () => { const key = this.ownedItems()[i]; if (key) this.showTip(() => this.itemTip(key)); });
    z.on('pointerout', () => this.hideTip());
    return z;
  }

  skillTip(k) {
    const slot = this.hero.skillSlot(k);
    if (slot.native) {
      const J = slot.def;
      return J.name + '  [' + NATIVE_KEY + ']  ·  NATIVA' +
        '\nAperte ' + NATIVE_KEY + ': voa até o cursor a ' + J.speedMul + '× a velocidade normal por ' + J.duration + 's, ignorando o terreno.' +
        '\nPerto do cursor (' + J.hover + 'px) fica suspenso. Não ataca nem usa habilidades no ar.' +
        '\nAo pousar, ordens guardadas executam; habilidades só disparam se pressionadas nos últimos ' +
        CONFIG.heroCommon.skillBufferTime + 's do voo. Recarga fixa de ' + J.cd + 's.' +
        '\nSem aprimoramentos nem efeitos de conjuração de itens/protocolos.';
    }
    const h = this.hero, base = h.skillDefs[k], def = h.skillDef(k), tier = h.skillTiers[k] || 0;
    const hc = CONFIG.heroCommon, max = hc.ascensionMax;
    const how = (def.ult ? 'SUPREMA · ' : '') + { aim: 'Aperte ' + k + ', depois clique com o esquerdo', instant: 'Aperte ' + k + ' para ativar' }[def.cast];
    const sc = hc.skillScaling, lv = h.level - 1;
    const asc = tier
      ? '\nAprimorada ' + TIER_ROMAN[tier] + ' — ' + def.tierName + '\n' + def.desc
      : '\nAprimora nos níveis ' + Array.from({ length: max }, (_, i) => hc.ascensionEvery * (i + 1)).join(', ') +
      ' (' + max + ' níveis por habilidade)';
    return (tier >= max ? def.tierName : base.name) + '  [' + k + ']\n' + base.desc + asc + '\n' + how +
      '\nRecarga ' + h.skillCooldown(k).toFixed(1) + 's' +
      (lv > 0 ? '\nBônus de nível: +' + Math.round(sc.damage * lv * 100) + '% poder, +' + Math.round(sc.radius * lv * 100) + '% área, +' + Math.round(sc.duration * lv * 100) + '% duração' : '');
  }

  statLines(key, lv) {
    const it = CONFIG.items[key], st = it.stats;
    return Object.keys(st).map(k => {
      const v = Math.min(st[k] * lv, k in CONFIG.itemCaps ? CONFIG.itemCaps[k] : Infinity);   // show what the cap actually allows
      return STAT_FMT[k] ? STAT_FMT[k](v, it) : '+' + v + ' ' + k;
    });
  }

  passiveTip() {
    const h = this.hero, p = h.passiveStats(), every = CONFIG.heroCommon.passiveEvery;
    const nextLv = Math.floor(h.level / every + 1) * every;
    return `${p.def.name}  ·  PASSIVA (Nv ${p.rank})\n${Hero.passiveSummary(h.heroKey, h.level)}\n${p.def.desc}\nPróxima melhoria automática: Nv ${nextLv}`;
  }

  itemTip(key) {
    const it = CONFIG.items[key], lv = this.me.picks.level(key);
    return it.name + '  Nv ' + lv + '\n' + this.statLines(key, lv).join('\n');
  }

  // ------------------------------------------------------------------ minimap
  createMinimap() {
    const X = 8, W = 204, H = Math.round(W * CONFIG.MAP_H / CONFIG.MAP_W), Y = PANEL_BOTTOM - H - 4;
    this.mm = { X, Y, W, H, s: W / CONFIG.WORLD_W };
    this.region(X - 4, Y - 4, W + 8, H + 8);
    const bg = this.add.graphics().setDepth(UI_DEPTH.panel);
    bg.fillStyle(0x0f131a, 0.95); bg.fillRect(X - 4, Y - 4, W + 8, H + 8);
    bg.fillStyle(CONFIG.tileColors['.'], 1); bg.fillRect(X, Y, W, H);
    const p = this.gs.pathing, s = this.mm.s, T = CONFIG.TILE;
    const MM = { [TILE_T.KEEP]: 0x60a5fa };
    for (const ch in TILE_CHARS) MM[TILE_CHARS[ch]] = CONFIG.tileColors[ch];
    for (let y = 0; y < CONFIG.MAP_H; y++) for (let x = 0; x < CONFIG.MAP_W; x++) {
      const t = p.tileType(x, y);
      if (t === TILE_T.SAND) continue;
      bg.fillStyle(MM[t], 1);
      bg.fillRect(X + x * T * s, Y + y * T * s, T * s + 0.5, T * s + 0.5);
    }
    bg.lineStyle(2, 0x3a4252, 1); bg.strokeRect(X - 4, Y - 4, W + 8, H + 8);
    this.mmG = this.add.graphics().setDepth(UI_DEPTH.content);
    const zone = this.add.zone(X, Y, W, H).setOrigin(0).setInteractive().setDepth(UI_DEPTH.content);
    const toWorld = (p) => ({ x: (Resolution.pointerX(p) - X) / s, y: (Resolution.pointerY(p) - Y) / s });
    zone.on('pointerdown', (ptr) => {
      Sfx.resume();
      const w = toWorld(ptr);
      if (ptr.rightButtonDown()) {
        if (this.hero.alive && !this.gs.paused && !this.gs.modalOpen()) {   // orders wait like the world's; panning doesn't
          this.gs.act({ c: 'move', x: w.x, y: w.y });
          const dest = this.gs.walkTarget(w.x, w.y);
          Feel.clickRing(dest.x, dest.y, 0x44ff66);
          this.gs.ping(dest.x, dest.y, 0x44ff66);
        }
      } else if (ptr.leftButtonDown()) {
        if (this.gs.camLocked) this.gs.setCamLocked(false);   // manual pan wins over the lock
        this.mmDrag = true; this.gs.jumpCameraTo(w.x, w.y);
      }
    });
    zone.on('pointermove', (ptr) => { if (this.mmDrag && ptr.leftButtonDown()) { const w = toWorld(ptr); this.gs.jumpCameraTo(w.x, w.y); } });
    this.input.on('pointerup', () => { this.mmDrag = false; });
  }

  drawMinimap(dt) {
    this.mmT = (this.mmT || 0) - dt;
    if (this.mmT > 0) return;
    this.mmT = CONFIG.ui.minimapInterval;   // ~14 Hz: a single Graphics rebuild with thousands of rects is not a per-frame job
    const g = this.mmG, { X, Y, W, H, s } = this.mm, gs = this.gs;
    g.clear();
    for (const b of gs.buildings) {
      g.fillStyle(b.type === 'mine' ? 0xffd23f : 0xffffff, 1);
      const bs = Math.max(2, CONFIG.px(b.fp) * s);
      g.fillRect(X + b.tx * CONFIG.TILE * s - 0.5, Y + b.ty * CONFIG.TILE * s - 0.5, bs, bs);
    }
    for (const t of gs.towers) if (t.alive) { g.fillStyle(0x1e3a8a, 1); g.fillRect(X + t.x * s - 3, Y + t.y * s - 3, 6, 6); g.lineStyle(1, 0x93c5fd, 1); g.strokeRect(X + t.x * s - 3, Y + t.y * s - 3, 6, 6); }
    g.fillStyle(0x60a5fa, 1);
    for (const a of gs.allies) g.fillRect(X + a.x * s - 1, Y + a.y * s - 1, 2.5, 2.5);
    g.fillStyle(0xff5050, 1);
    for (const e of gs.enemies) if (!e.isBoss) g.fillRect(X + e.x * s - 1.5, Y + e.y * s - 1.5, 3, 3);
    g.fillStyle(0xff0000, 1);
    for (const e of gs.enemies) if (e.isBoss) g.fillRect(X + e.x * s - 3, Y + e.y * s - 3, 6, 6);
    for (const h of gs.heroes) {   // the local hero white-rimmed and on top, teammates rimmed in their seat colour
      if (!h.alive || h === this.hero) continue;
      g.fillStyle(h.player ? h.player.color : 0x38bdf8, 1); g.fillCircle(X + h.x * s, Y + h.y * s, 3.2); g.fillStyle(h.color, 1); g.fillCircle(X + h.x * s, Y + h.y * s, 2);
    }
    const h = this.hero;
    if (h.alive) { g.fillStyle(0xffffff, 1); g.fillCircle(X + h.x * s, Y + h.y * s, 3.5); g.fillStyle(h.color, 1); g.fillCircle(X + h.x * s, Y + h.y * s, 2.2); }
    // next/active lanes
    const blink = (Math.sin(this.time.now / 180) + 1) / 2;
    for (const l of this.activeSpawns()) {
      const sp = gs.waves.spawnPoint(l);
      g.lineStyle(2, 0xff3030, 0.4 + blink * 0.6); g.strokeCircle(X + sp.x * s, Y + sp.y * s, 5);
    }
    for (const p of gs.pings) {
      const prog = 1 - (p.t % 1);
      g.lineStyle(2, p.color, 1 - prog); g.strokeCircle(X + p.x * s, Y + p.y * s, 3 + prog * 10);
    }
    const ev = gs.mapEvents && gs.mapEvents.current();
    if (ev) {
      g.lineStyle(2, 0xfacc15, 0.9); g.strokeCircle(X + ev.x * s, Y + ev.y * s, 4 + blink * 3);
      g.fillStyle(0xfacc15, 1); g.fillCircle(X + ev.x * s, Y + ev.y * s, 2.5);
    }
    const v = gs.view();
    g.lineStyle(1.5, 0xffffff, 0.9);
    g.strokeRect(X + v.x * s, Y + v.y * s, v.w * s, v.h * s);
  }

  // ------------------------------------------------------------------ right column + build panel
  // Two 54×54 icon buttons top-right; the build popover is a 2×2 grid of 44px cards to their left, same corner.
  createRightColumn() {
    const X = 1218, W = 54, Y = TOP_BAR + 8;
    const FS_H = 36, FS_Y = Y + 56 + W + 4;   // the fullscreen button below BASE; its bottom ends the right-column region
    this.region(X - 2, TOP_BAR + 4, W + 4, FS_Y + FS_H - TOP_BAR - 4);
    const buildKey = Keybinds.label('build');
    this.colBtns = {
      build: this.button(X, Y, W, W, buildKey.length <= 5 ? 'CONSTR.\n' + buildKey : 'CONSTR.', () => this.toggleBuildPanel(), { size: 8, tip: () => 'Painel de construção (' + buildKey + ')\nTeclas 1-4 posicionam defesas' }),
      keep: this.button(X, Y + 56, W, W, 'BASE', () => this.gs.act({ c: 'keepUpgrade' }), { size: 9, color: 0x4a3a10, hover: 0x6a5418, stroke: 0xffd23f, tip: () => this.keepTip() }),
    };
    this.colBtns.keep.txt.setPosition(X + W / 2, Y + 76);
    this.keepCostT = this.text(X + W / 2, Y + 94, '', 8, '#ffd23f', { fontStyle: 'bold', stroke: '#000', strokeThickness: 2 }).setOrigin(0.5);
    addFullscreenButton(this, { x: X, y: FS_Y, w: W, h: FS_H, depth: UI_DEPTH.window + 40 });   // always visible, even above the pause overlay
  }

  keepTip() {
    const k = this.gs.keep, cur = k.def, n = k.next, K = CONFIG.keep;
    const lines = ['Unidades aliadas +' + Math.round(K.creepScaling * 100) + '% e Baterias Costeiras +' + Math.round(K.towerScaling * 100) + '% de vida e dano',
    'Base +' + (n.hp - cur.hp) + ' vida máx. (reparada por completo)'];
    if (n.attack) lines.push(cur.attack ? 'Disparos da Base ' + cur.attack.damage + ' → ' + n.attack.damage + (n.attack.shots > cur.attack.shots ? ', ' + n.attack.shots + ' disparos' : '')
      : 'Base passa a disparar (' + n.attack.damage + ' de dano)');
    if (n.repair) lines.push(cur.repair ? 'Reparo ' + cur.repair + ' → ' + n.repair + ' vida/s' : 'Repara estruturas próximas em ' + n.repair + ' vida/s');
    const head = 'Evoluir Base para nível ' + (k.level + 1) + ' (' + Keybinds.label('upgradeKeep') + ') — ' + n.cost + ' CR';
    return (k.canUpgrade ? head : head + '\nLibera na onda ' + k.unlockWave) + '\n' + lines.join('\n');
  }

  createBuildPanel() {
    const X = 1118, Y = TOP_BAR + 8, S = 44, GAP = 4;
    this.buildRegion = this.region(X - 4, Y - 4, S * 2 + GAP + 8, S * 2 + GAP + 32, () => this.buildOpen);
    this.buildBtns = {};
    this.buildIconG = this.add.graphics().setDepth(UI_DEPTH.content + 2);
    BUILD_TYPES.forEach((type, i) => {
      const def = CONFIG.buildings[type];
      const x = X + (i % 2) * (S + GAP), y = Y + Math.floor(i / 2) * (S + GAP);
      const b = this.button(x, y, S, S, '', () => {
        if (this.gs.build.placing === type) this.gs.build.cancel(); else this.gs.build.startPlacing(type);
      }, {
        clickDisabled: true, tip: () => {
          return def.name + ' — ' + this.buildCostLabel(type) + '  [' + def.key + ']\n' +
            def.desc;
        }
      });
      b.costT = this.text(x + S / 2, y + S - 3, def.cost + ' CR', 8, '#ffd23f', { fontStyle: 'bold' }).setOrigin(0.5, 1).setDepth(UI_DEPTH.content + 3);
      b.keyT = this.text(x + 3, y + 2, def.key, 8, '#9ca3af', { fontStyle: 'bold' }).setDepth(UI_DEPTH.content + 3);
      b.x = x; b.y = y; b.S = S;
      this.buildBtns[type] = b;
    });
    this.maxBtn = this.button(X, Y + S * 2 + GAP + 4, S * 2 + GAP, 20, 'MÁX: OFF', () => {
      Settings.toggle('maxBuild');   // persists like AUTO; BuildSystem reads it
      this.refreshBuildPanel();
    }, { size: 9, color: AUTO_OFF, tip: () => 'Construção MÁX: paga pelo maior nível que seus créditos cobrirem' });
    this.refreshBuildPanel();
  }

  // A card's price line: base cost, or the MAX plan's level and total.
  buildCostLabel(type) {
    const p = this.gs.build.plan(type);
    return (BuildSystem.maxBuild(this.me) ? 'N' + p.level + ' ' : '') + p.cost + ' CR';
  }

  // One build card's price and tint: the panel refresh and the per-frame gold / MAX poll both use this.
  refreshBuildCard(type) {
    const t = this.buildBtns[type], plan = this.gs.build.plan(type);
    t.costT.setText(this.buildCostLabel(type));
    t.costT.setColor(this.me.economy.canAfford(plan.cost) ? '#ffd23f' : '#ef4444');
  }

  refreshBuildPanel() {
    const g = this.buildIconG;
    g.clear();
    const on = !!BuildSystem.maxBuild(this.me);
    this.maxBtn.setVisible(this.buildOpen);
    this.maxBtn.txt.setText(on ? 'MÁX: ON' : 'MÁX: OFF');
    this.maxBtn.setColor(on ? AUTO_ON : AUTO_OFF);
    this.maxBtn.bg.setStrokeStyle(2, on ? 0x7cf29a : 0x4b5563);
    BUILD_TYPES.forEach((type) => {
      const b = this.buildBtns[type], def = CONFIG.buildings[type];
      const vis = this.buildOpen;
      b.setVisible(vis); b.costT.setVisible(vis); b.keyT.setVisible(vis);
      this.refreshBuildCard(type);
      const selected = this.gs.build.placing === type;
      b.bg.setStrokeStyle(2, selected ? 0x44ff66 : 0x4b5563);
      if (!vis) return;
      const cx = b.x + b.S / 2, cy = b.y + 18;
      if (type === 'mine') { g.fillStyle(def.color, 1); g.fillRect(cx - 9, cy - 9, 18, 18); }
      else { g.fillStyle(def.color, 1); g.fillRect(cx - 10, cy - 10, 20, 20); g.fillStyle(def.core, 1); g.fillCircle(cx, cy, 5); }
    });
  }

  toggleBuildPanel(force) {
    this.buildOpen = force != null ? force : !this.buildOpen;
    if (!this.buildOpen) this.gs.build.cancel();
    this.refreshBuildPanel();
  }

  // ------------------------------------------------------------------ selection panel
  createSelectionPanel() {
    const X = 1056, W = 218, H = 74, Y = PANEL_BOTTOM - H;
    this.selVisible = false;
    this.region(X, Y, W, H, () => this.selVisible);
    this.selBg = this.panelBg(X, Y, W, H).setVisible(false);
    this.selTitle = this.text(X + 10, Y + 5, '', 13, '#ffd23f', { fontStyle: 'bold' }).setVisible(false);
    this.selInfo = this.text(X + 10, Y + 21, '', 9, '#cbd5e1', { lineSpacing: 1 }).setVisible(false);
    this.selUp = this.button(X + 8, Y + 47, 98, 22, 'Evoluir', () => {
      const s = this.gs.build.selected;
      if (s) this.gs.act({ c: 'upgrade', id: s.id });
    }, { size: 10, color: 0x24563a, hover: 0x2f7049, tip: () => this.selUpTip() });
    this.selSpecA = this.button(X + 8, Y + 47, 66, 22, 'A', () => {
      const s = this.gs.build.selected;
      if (s) this.gs.act({ c: 'upgrade', id: s.id, spec: 'a' });
    }, { size: 9, color: 0x164e63, hover: 0x0e7490, stroke: 0x38bdf8, tip: () => this.selSpecTip('a') });
    this.selSpecB = this.button(X + 77, Y + 47, 66, 22, 'B', () => {
      const s = this.gs.build.selected;
      if (s) this.gs.act({ c: 'upgrade', id: s.id, spec: 'b' });
    }, { size: 9, color: 0x4c1d95, hover: 0x6d28d9, stroke: 0xfacc15, tip: () => this.selSpecTip('b') });
    this.selSell = this.button(X + 112, Y + 47, 98, 22, 'Vender', () => {
      const s = this.gs.build.selected;   // online the building goes when the room's snapshot says so (NetWorld)
      if (s && this.gs.act({ c: 'sell', id: s.id })) this.gs.build.select(null);
    }, { size: 10, color: 0x5a2a2a, hover: 0x7a3a3a, tip: () => 'Vender por 50% do total investido' });
    this.refreshSelection();
  }

  selSpecTip(which) {
    const s = this.gs.build.selected;
    if (!s || !s.def || !s.def.specs) return '';
    const sp = s.def.specs[which], cost = s.upgradeCost();
    return sp.name + ' — ' + cost + ' CR\n' + sp.desc;
  }

  // What the next level gives: the selection panel and the floating upgrade chips both read this.
  upgradeTip(s) {
    if (s === this.gs.keep) return this.keepTip();
    const cost = s.upgradeCost();
    if (cost == null) return 'Nível máximo';
    if (s.level === 2 && s.def.specs) {
      return 'Nível 3 (' + cost + ' CR) — Escolha uma especialização:\n• ' + s.def.specs.a.name + '\n• ' + s.def.specs.b.name;
    }
    const gain = s.type === 'mine'
      ? '+' + (s.def.income[s.level] - s.def.income[s.level - 1]) + ' CR por onda, +' +
      (CONFIG.economy.mineTick[s.level] - CONFIG.economy.mineTick[s.level - 1]).toFixed(1) + ' CR/s' +
      (this.gs.coop ? ', dividido pela equipe' : '')
      : '+dano, +alcance, +cadência, repara toda a vida';
    return 'Evoluir ' + s.def.name + ' para nível ' + (s.level + 1) + ' — ' + cost + ' CR\n' + gain;
  }

  selUpTip() {
    const s = this.gs.build.selected;
    return s ? this.upgradeTip(s) : '';
  }

  // The panel shows one thing: a selected building/Keep (with buttons) or an inspected unit (read-only).
  refreshSelection() {
    const s = this.gs.build.selected, u = this.gs.inspectTarget;
    const unit = !!(u && u.alive), struct = !!(s && s.alive);
    this.selVisible = unit || struct;
    [this.selBg, this.selTitle, this.selInfo].forEach(o => o.setVisible(this.selVisible));
    const isKeep = s === this.gs.keep;
    const branch = struct && !isKeep && s.level === 2 && !!(s.def && s.def.specs);
    this.selUp.setVisible(struct && !branch);
    this.selSpecA.setVisible(branch);
    this.selSpecB.setVisible(branch);
    const canSell = struct && !isKeep && s.owner === this.me;
    this.selSell.setVisible(canSell);
    const sx = branch ? 1056 + 146 : 1056 + 112, sw = branch ? 64 : 98;
    this.selSell.bg.setPosition(sx, PANEL_BOTTOM - 27).setSize(sw, 22);
    this.selSell.txt.setPosition(sx + sw / 2, PANEL_BOTTOM - 16);
  }

  updateSelection() {
    const s = this.gs.build.selected, u = this.gs.inspectTarget;
    if (s && s.alive) { this.updateStructure(s); return; }
    if (u && u.alive) { this.updateUnit(u); return; }
    if (this.selVisible) this.refreshSelection();
  }

  updateStructure(s) {
    if (s === this.gs.keep) {
      const d = s.def, n = s.next;
      this.setText(this.selTitle, 'selT', CONFIG.keep.name + ' — Nível ' + s.level);
      this.setText(this.selInfo, 'selI', 'Vida ' + Math.ceil(s.hp) + ' / ' + s.maxHp + '   Unidades ' + this.gs.creepCount() +
        '\nUnidades +' + Math.round((d.creepMul - 1) * 100) + '%  Baterias +' + Math.round((d.towerMul - 1) * 100) + '%' + (d.attack ? '  Disparos ' + d.attack.damage : ''));
      this.setText(this.selUp.txt, 'selU', s.canUpgrade ? 'Evoluir ' + n.cost + ' CR' : 'Onda ' + s.unlockWave);
      this.selUp.bg.setFillStyle(s.canUpgrade && this.me.economy.canAfford(n.cost) ? 0x24563a : 0x2a3140);
      return;
    }
    const d = s.def, sp = s.specDef;
    this.setText(this.selTitle, 'selT', (sp ? sp.name : d.name) + '  Nv ' + s.level + (this.gs.coop ? '  ·  ' + (s.owner === this.me ? 'sua' : s.owner.name) : ''));
    let info = '';
    if (d.range) info += 'Dano ' + Math.round(s.damage) + '  Alcance ' + s.range + '  Cadência ' + s.rate.toFixed(1) + '/s';
    if (s.type === 'mine') {
      const inc = s.mineIncome ? s.mineIncome() : d.income[s.level - 1];
      const tick = s.mineTick ? s.mineTick() : CONFIG.economy.mineTick[s.level - 1];
      info += '+' + inc + ' CR por onda\nGera +' + tick.toFixed(1) + ' CR/s' + (this.gs.coop ? '  (equipe, dividido)' : '');
    } else info += '\nVida ' + Math.ceil(s.hp) + ' / ' + s.maxHp + '  (+' + Math.round(s.maxHp * CONFIG.buildings.regenPct) + '/s)';
    this.setText(this.selInfo, 'selI', info);
    const uc = s.upgradeCost();
    if (s.level === 2 && d.specs) {
      this.setText(this.selSpecA.txt, 'selA', d.specs.a.name.split(' ')[0]);
      this.setText(this.selSpecB.txt, 'selB', d.specs.b.name.split(' ')[0]);
      this.setText(this.selSell.txt, 'selS', 'Vend +' + s.sellValue());
    } else {
      this.setText(this.selUp.txt, 'selU', uc == null ? 'Máx.' : 'Evoluir ' + uc + ' CR');
      this.setText(this.selSell.txt, 'selS', 'Vender +' + s.sellValue());
    }
  }

  // Read-only inspect of a unit (hero, enemy, ally, lane tower): live HP, stats, bounty, status tags.
  updateUnit(u) {
    const lane = u.lane != null && CONFIG.map.spawns[u.lane] ? ' — ' + CONFIG.map.spawns[u.lane].name : '';
    let title, lines;
    if (u.isHero) {
      title = CONFIG.heroes[u.heroKey].name + '  Nv ' + u.level;
      lines = [
        'Vida ' + Math.ceil(u.hp) + ' / ' + u.maxHp + '   Armadura ' + Math.round(u.getArmor()),
        'Dano ' + Math.round(u.stats.damage) + '   Alcance ' + u.def.range + '   Cadência ' + (u.def.attackRate * u.stats.attackSpeed).toFixed(2) + '/s',
        'Veloc. ' + Math.round(u.moveSpeed) + (u.stats.cdr ? '   Recarga -' + Math.round(u.stats.cdr * 100) + '%' : ''),
      ];
    } else if (u.isTower) {
      title = CONFIG.tower.name + lane;
      lines = [
        'Vida ' + Math.ceil(u.hp) + ' / ' + u.maxHp + '  (+' + Math.round(u.maxHp * CONFIG.tower.regenPct) + '/s)   Armadura ' + u.armor,
        'Dano ' + Math.round(u.damage) + '   Alcance ' + u.range + '   Cadência ' + CONFIG.tower.rate.toFixed(2) + '/s',
        this.gs.towers.filter(t => t.alive).length > 1 ? 'Protege a Base junto às outras baterias' : 'Se cair, a Base fica exposta',
      ];
    } else if (u.team === 'enemy') {
      title = u.def.name + lane;
      lines = [
        'Vida ' + Math.ceil(u.hp) + ' / ' + u.maxHp + '   Armadura ' + u.armor,
        'Dano ' + Math.round(u.damage) + '   Alcance ' + u.range + '   Cadência ' + u.rate.toFixed(2) + '/s',
        'Créditos ' + +u.gold.toFixed(1) + '   Veloc. ' + Math.round(u.speed),
      ];
    } else {   // allied creep or summon
      title = u.def.name + lane;
      lines = [
        'Vida ' + Math.ceil(u.hp) + ' / ' + u.maxHp + '   Armadura ' + u.armor,
        'Dano ' + Math.round(u.damage) + '   Alcance ' + u.range + '   Cadência ' + u.rate.toFixed(2) + '/s',
        'Veloc. ' + Math.round(u.speed) + (u.inspectNote ? '   ' + u.inspectNote() : ''),
      ];
    }
    const tags = this.statusTags(u);
    if (tags) lines[lines.length - 1] += '   ' + tags;
    this.setText(this.selTitle, 'selT', title);
    this.setText(this.selInfo, 'selI', lines.join('\n'));
  }

  statusTags(u) {
    const s = u.status;
    if (!s) return '';
    const t = [];
    if (s.slowT > 0) t.push('Lento');
    if (s.stunT > 0) t.push(s.frozen ? 'Congelado' : 'Atordoado');
    if (s.tauntT > 0) t.push('Provocado');
    if (s.polyT > 0) t.push('Transformado');
    if (s.vulnT > 0 || s.markT > 0) t.push('Vulnerável');
    if (s.hasteT > 0) t.push('Acelerado');
    return t.join(' ');
  }

  // ------------------------------------------------------------------ level-up item picks
  // Shown while GameScene offers choices (in single player the game is paused until one is picked). No close button.
  // Cards are laid out for CONFIG.itemPickCount; RE-ROLL beside the owned grid buys a fresh offer (ItemPicks.reroll).
  // Both layouts build the same card fields, so refreshPicks fills either.
  createPicks() {
    if (this.gs.coop) { this.createDockedPicks(); return; }
    const n = CONFIG.itemPickCount, cw = 188, gap = 9, W = Math.max(620, 36 + n * cw + (n - 1) * gap), H = 470;
    const X = Math.round((CONFIG.VIEW_W - W) / 2), Y = 70;
    this.region(X, Y, W, H, () => !!this.me.picks.choices);
    const c = this.add.container(0, 0).setDepth(UI_DEPTH.window);
    this.picksC = c;
    const bg = this.add.graphics();
    bg.fillStyle(0x0f131a, 0.96); bg.fillRoundedRect(X, Y, W, H, 10);
    bg.lineStyle(2, 0xffd23f, 0.8); bg.strokeRoundedRect(X, Y, W, H, 10);
    c.add(bg);
    this.picksTitle = this.add.text(X + 20, Y + 14, '', { fontFamily: FONT, fontSize: '22px', color: '#ffd23f', fontStyle: 'bold' });
    c.add(this.picksTitle);
    this.picksMore = this.add.text(X + W - 20, Y + 20, '', { fontFamily: FONT, fontSize: '14px', color: '#9ca3af' }).setOrigin(1, 0);
    c.add(this.picksMore);
    this.pickIconG = this.add.graphics();
    this.pickCards = [];
    const cardsX = X + (W - (n * cw + (n - 1) * gap)) / 2;
    for (let i = 0; i < n; i++) {
      const cx = cardsX + i * (cw + gap), cy = Y + 56, ch = 290;
      const r = this.add.rectangle(cx, cy, cw, ch, 0x1a2030).setOrigin(0).setStrokeStyle(2, 0x3a4252).setInteractive({ useHandCursor: true });
      const card = { r, key: null, sep: '\n', icon: { x: cx + cw / 2, y: cy + 40, r: 22 } };
      r.on('pointerdown', (p) => { if (p.leftButtonDown() && card.key) { Sfx.resume(); this.hideTip(); this.pickItem(card.key); } });
      r.on('pointerover', () => r.setStrokeStyle(2, 0xffd23f));
      r.on('pointerout', () => r.setStrokeStyle(2, 0x3a4252));
      card.name = this.add.text(cx + cw / 2, cy + 76, '', { fontFamily: FONT, fontSize: '16px', color: '#ffffff', fontStyle: 'bold', align: 'center', wordWrap: { width: cw - 16 } }).setOrigin(0.5, 0);
      card.lv = this.add.text(cx + cw / 2, cy + 102, '', { fontFamily: FONT, fontSize: '14px', color: '#7cf29a', fontStyle: 'bold' }).setOrigin(0.5, 0);
      card.stats = this.add.text(cx + 12, cy + 132, '', { fontFamily: FONT, fontSize: '13px', color: '#e5e7eb', lineSpacing: 4, wordWrap: { width: cw - 24 } });
      card.now = this.add.text(cx + 12, cy + 220, '', { fontFamily: FONT, fontSize: '11px', color: '#9ca3af', lineSpacing: 2, wordWrap: { width: cw - 24 } });
      card.syn = this.add.text(cx + cw / 2, cy + ch - 8, '', { fontFamily: FONT, fontSize: '10px', color: '#38bdf8', fontStyle: 'bold' }).setOrigin(0.5, 1);
      c.add([r, card.name, card.lv, card.stats, card.now, card.syn]);
      this.pickCards.push(card);
    }
    c.add(this.pickIconG);
    c.add(this.add.text(X + 20, Y + 360, 'ATIVOS — escolher um módulo repetido sobe o nível. Módulos de nível maior aparecem mais.', { fontFamily: FONT, fontSize: '12px', color: '#9ca3af' }));
    this.pickInv = [];
    for (let i = 0; i < ITEM_GRID; i++) {
      const sx = X + 20 + (i % 8) * 72, sy = Y + 382 + Math.floor(i / 8) * 42;
      const z = this.ownedItemZone(sx, sy, 68, 38, i);
      const lvT = this.add.text(sx + 40, sy + 19, '', { fontFamily: FONT, fontSize: '12px', color: '#ffd23f', fontStyle: 'bold' }).setOrigin(0, 0.5);
      c.add([z, lvT]);
      this.pickInv.push({ x: sx, y: sy, lvT });
    }
    // RE-ROLL: right of the owned grid; dim when the gold doesn't cover it (refreshed every frame in updatePicks)
    const rx = X + W - 196, ry = Y + 382, rw = 176, rh = 80;
    const rr = this.add.rectangle(rx, ry, rw, rh, 0x2a3140).setOrigin(0).setStrokeStyle(2, 0xffd23f).setInteractive({ useHandCursor: true });
    rr.on('pointerdown', (p) => { if (p.leftButtonDown()) { Sfx.resume(); this.hideTip(); this.gs.act({ c: 'reroll' }); } });
    rr.on('pointerover', () => { if (this.rerollOk) rr.setFillStyle(0x3a4560); });
    rr.on('pointerout', () => rr.setFillStyle(0x2a3140));
    const rt = this.add.text(rx + rw / 2, ry + 22, 'SORTEAR', { fontFamily: FONT, fontSize: '17px', color: '#ffd23f', fontStyle: 'bold' }).setOrigin(0.5);
    const rc = this.add.text(rx + rw / 2, ry + 52, '', { fontFamily: FONT, fontSize: '15px', color: '#ffffff', fontStyle: 'bold' }).setOrigin(0.5);
    c.add([rr, rt, rc]);
    this.reroll = { r: rr, t: rt, cost: rc };
    this.rerollOk = null;
    c.setVisible(false);
  }

  // Co-op: a compact column at the left edge while the game runs on: one row per item (icon, name, level, next-level
  // stats; hover for what it gives now), RE-ROLL under them. The hero panel already shows what is owned.
  createDockedPicks() {
    const d = this.createDock(CONFIG.itemPickCount, 32, 0xffd23f, () => this.picksShown(), (key) => this.pickItem(key), (key) => this.pickTip(key));
    const { c, X, W, H } = d, Y = DOCK.y;
    this.picksC = c; this.picksTitle = d.title; this.picksMore = d.more; this.pickIconG = d.iconG;
    this.pickInv = [];
    this.pickCards = d.cards.map(({ card, cx, cy, cw }) => {
      Object.assign(card, { sep: '  ·  ', icon: { x: cx + 22, y: cy + DOCK.row / 2, r: 13 } });
      card.name = this.add.text(cx + 44, cy + 6, '', { fontFamily: FONT, fontSize: '13px', color: '#ffffff', fontStyle: 'bold' });
      card.lv = this.add.text(cx + cw - 8, cy + 7, '', { fontFamily: FONT, fontSize: '11px', color: '#7cf29a', fontStyle: 'bold' }).setOrigin(1, 0);
      card.stats = this.add.text(cx + 44, cy + 24, '', { fontFamily: FONT, fontSize: '10px', color: '#e5e7eb', wordWrap: { width: cw - 52 }, maxLines: 2 });
      c.add([card.name, card.lv, card.stats]);
      return card;
    });
    c.add(this.pickIconG);
    const ry = Y + H - 30, rr = this.add.rectangle(X + 6, ry, W - 12, 24, 0x2a3140).setOrigin(0).setStrokeStyle(2, 0xffd23f).setInteractive({ useHandCursor: true });
    rr.on('pointerdown', (p) => { if (p.leftButtonDown()) { Sfx.resume(); this.hideTip(); this.gs.act({ c: 'reroll' }); } });
    rr.on('pointerover', () => { if (this.rerollOk) rr.setFillStyle(0x3a4560); });
    rr.on('pointerout', () => rr.setFillStyle(0x2a3140));
    const rt = this.add.text(X + 16, ry + 12, 'SORTEAR', { fontFamily: FONT, fontSize: '12px', color: '#ffd23f', fontStyle: 'bold' }).setOrigin(0, 0.5);
    const rc = this.add.text(X + W - 16, ry + 12, '', { fontFamily: FONT, fontSize: '12px', color: '#ffffff', fontStyle: 'bold' }).setOrigin(1, 0.5);
    c.add([rr, rt, rc]);
    this.reroll = { r: rr, t: rt, cost: rc };
    this.rerollOk = null;
  }

  // Co-op: the icon that stands for the open offers, so they never cover the fight unasked. It shows how many picks
  // wait, a click expands or collapses the column, and the column closes by itself after the last pick.
  createDockChip() {
    const { x, y, s } = DOCK_CHIP;
    this.region(x, y, s, s, () => this.dockCount() > 0);
    const c = this.dockChip = this.add.container(0, 0).setDepth(UI_DEPTH.window).setVisible(false);
    const r = this.dockChipR = this.add.rectangle(x, y, s, s, 0x0f131a, 0.85).setOrigin(0).setStrokeStyle(2, 0xffd23f).setInteractive({ useHandCursor: true });
    r.on('pointerdown', (p) => { if (p.leftButtonDown()) { Sfx.resume(); this.setDockOpen(!this.dockOpen); } });
    r.on('pointerover', () => this.showTip(() => (this.dockOpen ? 'Recolher aprimoramentos' : 'Abrir aprimoramentos') + '\nEscolhas pendentes: ' + this.dockCount()));
    r.on('pointerout', () => this.hideTip());
    const g = this.add.graphics(), cx = x + s / 2, cy = y + s / 2;
    g.fillStyle(0xffd23f, 1);   // an up arrow: two chevrons
    for (const dy of [-8, 2]) g.fillPoints([[0, 0], [10, 9], [10, 13], [0, 4], [-10, 13], [-10, 9]].map(([a, b]) => ({ x: cx + a, y: cy + dy + b - 3 })), true);
    this.dockChipN = this.add.text(x + s, y, '', { fontFamily: FONT, fontSize: '11px', color: '#0f131a', backgroundColor: '#ffd23f', fontStyle: 'bold', padding: { x: 4, y: 1 } }).setOrigin(0.7, 0.3);
    c.add([r, g, this.dockChipN]);
  }

  // Picks waiting for the local player: level-up items, skill upgrades and boss relics.
  dockCount() {
    const { picks, ascension: asc, relics: rel } = this.me;
    return [picks, asc, rel].reduce((n, q) => n + (q && q.choices ? Math.max(1, q.pending) : 0), 0);
  }

  // Offers show at once in single player (a paused modal); in co-op only while the column is expanded.
  dockReady() { return !this.gs.coop || this.dockOpen; }

  setDockOpen(open) {
    this.dockOpen = open;
    this.refreshAscension(); this.refreshRelics(); this.refreshPicks();
  }

  updateDockChip(time) {
    const n = this.dockCount();
    if (!n && this.dockOpen) this.setDockOpen(false);
    this.dockChip.setVisible(n > 0);
    if (!n) return;
    this.setText(this.dockChipN, 'dockN', String(n));
    this.dockChip.setAlpha(this.dockOpen ? 1 : 0.8 + 0.2 * Math.sin(time / 300));
  }

  // The co-op docked column both level-up steps use (DOCK): `n` clickable rows plus `extra` px under them, framed in
  // `color`, with a title and a "more after this" line; it owns its screen area while open() holds. A row's click
  // calls onPick(key) and its hover shows tip(key); the caller fills each row's `card` (the refresh sets its `key`).
  // Hidden until an offer opens.
  createDock(n, extra, color, open, onPick, tip) {
    const { x: X, y: Y, w: W, row, gap } = DOCK, H = 30 + n * (row + gap) + extra, css = '#' + color.toString(16).padStart(6, '0');
    this.region(X, Y, W, H, open);
    const c = this.add.container(0, 0).setDepth(UI_DEPTH.window).setVisible(false);
    const bg = this.add.graphics();
    bg.fillStyle(0x0f131a, 0.92); bg.fillRoundedRect(X, Y, W, H, 8);
    bg.lineStyle(2, color, 0.85); bg.strokeRoundedRect(X, Y, W, H, 8);
    const title = this.add.text(X + 10, Y + 8, '', { fontFamily: FONT, fontSize: '13px', color: css, fontStyle: 'bold' });
    const more = this.add.text(X + W - 10, Y + 10, '', { fontFamily: FONT, fontSize: '10px', color: '#9ca3af' }).setOrigin(1, 0);
    c.add([bg, title, more]);
    const cards = [];
    for (let i = 0; i < n; i++) {
      const cx = X + 6, cy = Y + 30 + i * (row + gap), cw = W - 12;
      const r = this.add.rectangle(cx, cy, cw, row, 0x1a2030).setOrigin(0).setStrokeStyle(2, 0x3a4252).setInteractive({ useHandCursor: true });
      const card = { r, key: null };
      r.on('pointerdown', (p) => { if (p.leftButtonDown() && card.key) { Sfx.resume(); this.hideTip(); onPick(card.key); } });
      r.on('pointerover', () => { if (!card.key) return; r.setStrokeStyle(2, color); this.showTip(() => card.key && tip(card.key)); });
      r.on('pointerout', () => { r.setStrokeStyle(2, 0x3a4252); this.hideTip(); });
      c.add(r);
      cards.push({ card, cx, cy, cw });
    }
    return { c, X, W, H, title, more, cards, iconG: this.add.graphics() };
  }

  // A pick card: the item by its place in the offer.
  pickItem(key) { this.gs.act({ c: 'pickItem', i: this.me.picks.choices.indexOf(key) }); }

  // A docked pick row's tooltip: the next level's stats and, for an owned item, what it gives now.
  pickTip(key) {
    const lv = this.me.picks.level(key);
    return CONFIG.items[key].name + (lv ? '  Nv ' + lv + ' → ' + (lv + 1) : '  NOVO') + '\n' + this.statLines(key, lv + 1).join('\n') +
      (lv ? '\nAtual:\n' + this.statLines(key, lv).join('\n') : '');
  }

  // The title and RE-ROLL button follow the level-ups and gold while the offer is open (co-op: more level-ups can
  // come in meanwhile).
  updatePicks() {
    const picks = this.me.picks;
    if (!picks.choices) return;
    this.setText(this.picksTitle, 'picksTitle', (this.gs.coop ? 'NÍVEL ' : 'SUBIU DE NÍVEL ') + (this.hero.level - picks.pending + 1) + ' — ' + (this.gs.coop ? 'escolha um módulo' : 'ESCOLHA UM MÓDULO'));
    this.setText(this.picksMore, 'picksMore', picks.pending > 1 ? 'mais ' + (picks.pending - 1) + ' depois' : '');
    const free = picks.freeRerolls > 0, cost = picks.rerollCost(), ok = free || this.me.economy.gold >= cost, b = this.reroll;
    this.setText(b.cost, 'rerollCost', free ? 'GRÁTIS (' + picks.freeRerolls + ')' : cost + ' CR');
    if (ok === this.rerollOk && free === this.rerollFree) return;
    this.rerollOk = ok; this.rerollFree = free;
    b.r.setStrokeStyle(2, free ? 0x7cf29a : ok ? 0xffd23f : 0x3a4252).setAlpha(ok ? 1 : 0.5);
    b.t.setColor(free ? '#7cf29a' : ok ? '#ffd23f' : '#6b7280');
    b.cost.setColor(free ? '#7cf29a' : ok ? '#ffffff' : '#ef4444');
  }

  // The item offer is on screen. In co-op an offer can still be open when an ascension or relic comes (nothing pauses):
  // ascension/relics take the docked spot, and the items come back once picked.
  picksShown() { return !!this.me.picks.choices && this.dockReady() && !(this.gs.coop && (this.me.ascension.choices || (this.me.relics && this.me.relics.choices))); }

  refreshPicks() {
    const picks = this.me.picks, choices = picks.choices;
    this.picksC.setVisible(this.picksShown());
    if (!this.picksShown()) { this.hideTip(); return; }
    const g = this.pickIconG;
    g.clear();
    this.pickCards.forEach((card, i) => {
      const key = choices[i];
      card.key = key || null;
      [card.r, card.name, card.lv, card.stats, card.now, card.syn].forEach(o => o && o.setVisible(!!key));
      if (!key) return;
      const it = CONFIG.items[key], lv = picks.level(key);
      card.name.setText(it.name);
      card.lv.setText(lv ? 'Nv ' + lv + '  →  ' + (lv + 1) : 'NOVO');
      card.stats.setText(this.statLines(key, lv + 1).join(card.sep));
      if (card.now) card.now.setText(lv ? 'Atual:\n' + this.statLines(key, lv).join('\n') : '');
      if (card.syn) {
        const sh = picks.synergyHint(key);
        card.syn.setText(sh ? (sh.ready ? '✦ ATIVA: ' : '✦ Sinergia: ') + sh.name : '').setColor(sh && sh.ready ? '#ffd23f' : '#38bdf8');
      }
      this.drawItemIcon(g, card.icon.x, card.icon.y, it, card.icon.r);
    });
    const owned = this.ownedItems();
    this.pickInv.forEach((slot, i) => {
      const k = owned[i];
      if (k) this.drawItemIcon(g, slot.x + 18, slot.y + 19, CONFIG.items[k], 13);
      slot.lvT.setText(k ? 'Nv ' + picks.level(k) : '');
    });
  }

  drawItemIcon(g, x, y, it, r) {
    g.fillStyle(0x000000, 0.3); g.fillCircle(x + 2, y + 2, r + 3);
    const pts = shapePoints(it.shape, r);
    g.fillStyle(it.color, 1);
    if (pts) g.fillPoints(pts.map(p => ({ x: p.x + x, y: p.y + y })), true);
    else g.fillCircle(x, y, r);
    g.lineStyle(1.5, 0xffffff, 0.6);
    if (pts) g.strokePoints(pts.map(p => ({ x: p.x + x, y: p.y + y })), true); else g.strokeCircle(x, y, r);
  }

  // ------------------------------------------------------------------ ascension picks
  // A full-screen step inside the same level-up pause, shown before the item pick. No close button. In co-op it docks
  // at the left edge like the item picks (createDockedAscension); both layouts build the same card fields.
  createAscension() {
    if (this.gs.coop) { this.createDockedAscension(); return; }
    const n = SKILL_KEYS.length, W = 18 * 2 + n * 200 + (n - 1) * 8, X = (CONFIG.VIEW_W - W) / 2, Y = 70, H = 460;
    this.region(X, Y, W, H, () => !!this.me.ascension.choices);
    const c = this.add.container(0, 0).setDepth(UI_DEPTH.window);
    this.ascC = c;
    const bg = this.add.graphics();
    bg.fillStyle(0x0f131a, 0.97); bg.fillRoundedRect(X, Y, W, H, 10);
    bg.lineStyle(2, 0xc084fc, 0.85); bg.strokeRoundedRect(X, Y, W, H, 10);
    c.add(bg);
    const title = this.add.text(X + 20, Y + 14, '', { fontFamily: FONT, fontSize: '22px', color: '#c084fc', fontStyle: 'bold' });
    c.add(title);
    this.ascTitle = title;
    const sub = this.add.text(X + 20, Y + 44, 'Escolha uma habilidade para aprimorar — cada uma tem dois níveis.', { fontFamily: FONT, fontSize: '13px', color: '#9ca3af' });
    c.add(sub);
    this.ascMore = this.add.text(X + W - 20, Y + 20, '', { fontFamily: FONT, fontSize: '14px', color: '#9ca3af' }).setOrigin(1, 0);
    c.add(this.ascMore);
    this.ascIconG = this.add.graphics();
    this.ascCards = [];
    for (let i = 0; i < n; i++) {
      const cx = X + 18 + i * 208, cy = Y + 80, cw = 200, ch = 340;
      const r = this.add.rectangle(cx, cy, cw, ch, 0x1a2030).setOrigin(0).setStrokeStyle(2, 0x3a4252).setInteractive({ useHandCursor: true });
      const card = { r, key: null, icon: { x: cx + cw / 2, y: cy + 36, r: 17 } };
      r.on('pointerdown', (p) => { if (p.leftButtonDown() && card.key) { Sfx.resume(); this.hideTip(); this.gs.act({ c: 'ascend', key: card.key }); } });
      r.on('pointerover', () => { if (card.key) r.setStrokeStyle(2, 0xc084fc); });
      r.on('pointerout', () => r.setStrokeStyle(2, 0x3a4252));
      card.keyT = this.add.text(cx + 10, cy + 9, '', { fontFamily: FONT, fontSize: '11px', color: '#ffffff', fontStyle: 'bold' });
      card.name = this.add.text(cx + cw / 2, cy + 66, '', { fontFamily: FONT, fontSize: '17px', color: '#ffffff', fontStyle: 'bold', align: 'center', wordWrap: { width: cw - 16 } }).setOrigin(0.5, 0);
      card.tier = this.add.text(cx + cw / 2, cy + 92, '', { fontFamily: FONT, fontSize: '12px', color: '#ffd23f', fontStyle: 'bold' }).setOrigin(0.5, 0);
      card.up = this.add.text(cx + cw / 2, cy + 112, '', { fontFamily: FONT, fontSize: '15px', color: '#c084fc', fontStyle: 'bold', align: 'center', wordWrap: { width: cw - 20 } }).setOrigin(0.5, 0);
      card.desc = this.add.text(cx + 12, cy + 146, '', { fontFamily: FONT, fontSize: '12px', color: '#e5e7eb', lineSpacing: 4, wordWrap: { width: cw - 24 } });
      card.now = this.add.text(cx + 12, cy + ch - 22, '', { fontFamily: FONT, fontSize: '11px', color: '#9ca3af' });
      c.add([r, card.keyT, card.name, card.tier, card.up, card.desc, card.now]);
      this.ascCards.push(card);
    }
    c.add(this.ascIconG);
    c.setVisible(false);
  }

  // Co-op: one row per skill (key, icon, name, tier step, upgrade name; hover for its description).
  createDockedAscension() {
    const d = this.createDock(SKILL_KEYS.length, 2, 0xc084fc, () => this.ascShown(), (key) => this.gs.act({ c: 'ascend', key }), (key) => this.ascTip(key));
    const c = d.c;
    this.ascC = c; this.ascTitle = d.title; this.ascMore = d.more; this.ascIconG = d.iconG;
    this.ascCards = d.cards.map(({ card, cx, cy, cw }) => {
      card.icon = { x: cx + 32, y: cy + DOCK.row / 2, r: 12 };
      card.keyT = this.add.text(cx + 8, cy + 6, '', { fontFamily: FONT, fontSize: '12px', color: '#ffffff', fontStyle: 'bold' });
      card.name = this.add.text(cx + 52, cy + 6, '', { fontFamily: FONT, fontSize: '13px', color: '#ffffff', fontStyle: 'bold' });
      card.tier = this.add.text(cx + cw - 8, cy + 7, '', { fontFamily: FONT, fontSize: '11px', color: '#ffd23f', fontStyle: 'bold' }).setOrigin(1, 0);
      card.up = this.add.text(cx + 52, cy + 28, '', { fontFamily: FONT, fontSize: '12px', color: '#c084fc', fontStyle: 'bold' });
      c.add([card.keyT, card.name, card.tier, card.up]);
      return card;
    });
    c.add(this.ascIconG);
  }

  // A docked ascension row's tooltip: the upgrade's description and the skill's current tier.
  ascTip(key) {
    const asc = this.me.ascension, base = this.hero.skillDefs[key], up = asc.next(key), tier = asc.tier(key);
    return base.name + '  →  ' + up.name + '\n' + up.desc + '\n' + (tier === 0 ? 'Habilidade base' : 'Atual: ' + base.up[tier - 1].name);
  }

  ascShown() { return !!this.me.ascension.choices && this.dockReady(); }

  refreshAscension() {
    const asc = this.me.ascension, choices = asc.choices;
    this.ascC.setVisible(this.ascShown());
    if (!this.ascShown()) { this.hideTip(); return; }
    this.ascTitle.setText('NÍVEL ' + this.hero.level + ' — ' + (this.gs.coop ? 'aprimorar habilidade' : 'APRIMORAMENTO'));
    this.ascMore.setText(asc.pending > 1 ? 'mais ' + (asc.pending - 1) + ' depois' : '');
    const g = this.ascIconG;
    g.clear();
    this.ascCards.forEach((card, i) => {
      const key = choices[i];
      card.key = key || null;
      [card.r, card.keyT, card.name, card.tier, card.up, card.desc, card.now].forEach(o => o && o.setVisible(!!key));
      if (!key) return;
      const base = this.hero.skillDefs[key], up = asc.next(key), tier = asc.tier(key), dock = !card.desc;
      card.keyT.setText(dock ? key : key + (base.ult ? ' SUPREMA' : '') + '  ·  MELHORIA ' + (tier + 1) + ' DE ' + CONFIG.heroCommon.ascensionMax);
      if (dock) card.keyT.setColor(base.ult ? ULT_STYLE.css : '#ffffff');
      card.name.setText(base.name);
      card.tier.setText(dock ? TIER_ROMAN[tier] + ' → ' + TIER_ROMAN[tier + 1] : 'NÍVEL ' + TIER_ROMAN[tier] + '  →  NÍVEL ' + TIER_ROMAN[tier + 1]);
      card.up.setText(up.name);
      if (card.desc) card.desc.setText(up.desc);
      if (card.now) card.now.setText(tier === 0 ? 'Habilidade base' : 'Atual: ' + base.up[tier - 1].name);
      drawSkillIcon(g, base, card.icon.x, card.icon.y, card.icon.r);
    });
  }

  // ------------------------------------------------------------------ boss relics
  relicsShown() { return !!(this.me.relics && this.me.relics.choices) && this.dockReady() && !(this.gs.coop && this.me.ascension.choices); }

  createRelics() {
    if (this.gs.coop) {
      const d = this.createDock(CONFIG.relicPickCount, 2, 0x38bdf8, () => this.relicsShown(),
        (key) => this.gs.act({ c: 'pickRelic', i: this.me.relics.choices.indexOf(key) }),
        (key) => CONFIG.relics[key].name + '\n' + CONFIG.relics[key].desc);
      this.relicC = d.c; this.relicTitle = d.title; this.relicMore = d.more; this.relicIconG = d.iconG;
      this.relicCards = d.cards.map(({ card, cx, cy, cw }) => {
        card.icon = { x: cx + 22, y: cy + DOCK.row / 2, r: 12 };
        card.name = this.add.text(cx + 44, cy + 6, '', { fontFamily: FONT, fontSize: '12px', color: '#38bdf8', fontStyle: 'bold' });
        card.desc = this.add.text(cx + 44, cy + 24, '', { fontFamily: FONT, fontSize: '10px', color: '#e5e7eb', wordWrap: { width: cw - 52 }, maxLines: 2 });
        d.c.add([card.name, card.desc]);
        return card;
      });
      d.c.add(this.relicIconG);
      return;
    }
    const n = CONFIG.relicPickCount, cw = 212, gap = 12, W = 36 + n * cw + (n - 1) * gap, H = 350;
    const X = Math.round((CONFIG.VIEW_W - W) / 2), Y = 110;
    this.region(X, Y, W, H, () => this.relicsShown());
    const c = this.add.container(0, 0).setDepth(UI_DEPTH.window).setVisible(false);
    this.relicC = c;
    const bg = this.add.graphics();
    bg.fillStyle(0x0f131a, 0.97); bg.fillRoundedRect(X, Y, W, H, 10);
    bg.lineStyle(2, 0x38bdf8, 0.9); bg.strokeRoundedRect(X, Y, W, H, 10);
    c.add(bg);
    this.relicTitle = this.add.text(X + 20, Y + 16, 'PROTOCOLO DE CHEFE', { fontFamily: FONT, fontSize: '21px', color: '#38bdf8', fontStyle: 'bold' });
    this.relicMore = this.add.text(X + W - 20, Y + 20, '', { fontFamily: FONT, fontSize: '13px', color: '#9ca3af' }).setOrigin(1, 0);
    c.add([this.relicTitle, this.relicMore]);
    c.add(this.add.text(X + 20, Y + 44, 'Escolha 1 protocolo permanente para esta partida.', { fontFamily: FONT, fontSize: '12px', color: '#9ca3af' }));
    this.relicIconG = this.add.graphics();
    this.relicCards = [];
    for (let i = 0; i < n; i++) {
      const cx = X + 18 + i * (cw + gap), cy = Y + 72, ch = 256;
      const r = this.add.rectangle(cx, cy, cw, ch, 0x162234).setOrigin(0).setStrokeStyle(2, 0x3a4252).setInteractive({ useHandCursor: true });
      const card = { r, key: null, icon: { x: cx + cw / 2, y: cy + 40, r: 20 } };
      r.on('pointerdown', (p) => { if (p.leftButtonDown() && card.key) { Sfx.resume(); this.hideTip(); this.gs.act({ c: 'pickRelic', i: this.me.relics.choices.indexOf(card.key) }); } });
      r.on('pointerover', () => r.setStrokeStyle(2, 0x38bdf8));
      r.on('pointerout', () => r.setStrokeStyle(2, 0x3a4252));
      card.name = this.add.text(cx + cw / 2, cy + 74, '', { fontFamily: FONT, fontSize: '16px', color: '#ffffff', fontStyle: 'bold', align: 'center', wordWrap: { width: cw - 20 } }).setOrigin(0.5, 0);
      card.desc = this.add.text(cx + 14, cy + 128, '', { fontFamily: FONT, fontSize: '13px', color: '#cbd5e1', lineSpacing: 4, wordWrap: { width: cw - 28 } });
      c.add([r, card.name, card.desc]);
      this.relicCards.push(card);
    }
    c.add(this.relicIconG);
  }

  refreshRelics() {
    const rel = this.me.relics, choices = rel && rel.choices;
    this.relicC.setVisible(this.relicsShown());
    if (!this.relicsShown()) { this.hideTip(); return; }
    this.relicTitle.setText(this.gs.coop ? 'PROTOCOLO DE CHEFE' : 'PROTOCOLO DE CHEFE — ESCOLHA UM');
    this.relicMore.setText(rel.pending > 1 ? 'mais ' + (rel.pending - 1) + ' depois' : '');
    const g = this.relicIconG;
    g.clear();
    this.relicCards.forEach((card, i) => {
      const key = choices[i];
      card.key = key || null;
      [card.r, card.name, card.desc].forEach(o => o && o.setVisible(!!key));
      if (!key) return;
      const def = CONFIG.relics[key];
      card.name.setText(def.name);
      card.desc.setText(def.desc);
      g.fillStyle(def.color, 1); g.fillCircle(card.icon.x, card.icon.y, card.icon.r);
      g.lineStyle(2, 0xffffff, 0.8); g.strokeCircle(card.icon.x, card.icon.y, card.icon.r);
    });
  }

  // ------------------------------------------------------------------ victory -> endless choice modal
  createVictoryModal() {
    const W = 540, H = 230, X = (CONFIG.VIEW_W - W) / 2, Y = 190;
    this.region(X, Y, W, H, () => !!this.gs.victoryPending);
    const c = this.vicC = this.add.container(0, 0).setDepth(UI_DEPTH.window + 10).setVisible(false);
    const bg = this.add.graphics();
    bg.fillStyle(0x0f172a, 0.97); bg.fillRoundedRect(X, Y, W, H, 10);
    bg.lineStyle(2, 0xffd23f, 0.95); bg.strokeRoundedRect(X, Y, W, H, 10);
    c.add(bg);
    c.add(this.add.text(X + W / 2, Y + 32, 'AGORA F*DEU DERROTADO!', { fontFamily: FONT, fontSize: '24px', color: '#ffd23f', fontStyle: 'bold' }).setOrigin(0.5));
    c.add(this.add.text(X + W / 2, Y + 84, 'A costa foi defendida na onda 30!\nVocê pode encerrar com vitória ou continuar no Modo Infinito (ondas 31+).',
      { fontFamily: FONT, fontSize: '13px', color: '#e5e7eb', align: 'center', wordWrap: { width: W - 48 }, lineSpacing: 4 }).setOrigin(0.5));
    const endB = this.button(X + 34, Y + 152, 224, 46, 'ENCERRAR VITÓRIA', () => this.gs.act({ c: 'continueEndless', go: false }),
      { size: 14, color: 0x24563a, hover: 0x2f7049, stroke: 0x7cf29a, depth: UI_DEPTH.window + 11 });
    const infB = this.button(X + W - 258, Y + 152, 224, 46, 'MODO INFINITO (31+)', () => this.gs.act({ c: 'continueEndless', go: true }),
      { size: 14, color: 0x4c1d95, hover: 0x6d28d9, stroke: 0xc084fc, depth: UI_DEPTH.window + 11 });
    c.add([endB.bg, endB.txt, infB.bg, infB.txt]);
  }

  refreshVictoryModal() {
    if (this.vicC) this.vicC.setVisible(!!this.gs.victoryPending);
  }

  // ------------------------------------------------------------------ overlays
  createOverlays() {
    this.noticeText = this.text(640, 64, '', 16, '#ffffff', { fontStyle: 'bold', stroke: '#000', strokeThickness: 4, align: 'center' }).setOrigin(0.5).setDepth(UI_DEPTH.window + 5).setAlpha(0);
    this.eventBg = this.add.graphics().setDepth(UI_DEPTH.content).setVisible(false);
    this.eventText = this.text(640, TOP_BAR + 18, '', 11, '#facc15', { fontStyle: 'bold', stroke: '#000', strokeThickness: 3 }).setOrigin(0.5).setDepth(UI_DEPTH.content + 1).setVisible(false);
    this.bannerText = this.text(640, 170, '', 44, '#ffffff', { fontStyle: 'bold', stroke: '#000', strokeThickness: 6 }).setOrigin(0.5).setDepth(UI_DEPTH.window + 5).setAlpha(0);
    this.bannerSub = this.text(640, 214, '', 18, '#e5e7eb', { stroke: '#000', strokeThickness: 4 }).setOrigin(0.5).setDepth(UI_DEPTH.window + 5).setAlpha(0);
    this.hintText = this.text(640, 620, '', 14, '#ffffff', { stroke: '#000', strokeThickness: 4, align: 'center' }).setOrigin(0.5).setDepth(UI_DEPTH.window);
    this.deathText = this.text(640, 300, '', 30, '#ff6b6b', { fontStyle: 'bold', stroke: '#000', strokeThickness: 6, align: 'center' }).setOrigin(0.5).setDepth(UI_DEPTH.window);
    this.netLost = this.text(640, 380, '', 26, '#ff6b6b', { fontStyle: 'bold', stroke: '#000', strokeThickness: 6, align: 'center' }).setOrigin(0.5).setDepth(UI_DEPTH.window + 6);
    this.edgeG = this.add.graphics().setDepth(UI_DEPTH.panel - 1);
    this.edgeLabels = [0, 1, 2, 3].map(() => this.text(0, 0, '', 12, '#ff8a8a', { fontStyle: 'bold', stroke: '#000', strokeThickness: 3 }).setOrigin(0.5).setDepth(UI_DEPTH.panel - 1));
    this.mateLabels = this.gs.players.map(p => this.text(0, 0, p.name, 11, p.colorCss, { fontStyle: 'bold', stroke: '#000', strokeThickness: 3 }).setOrigin(0.5).setDepth(UI_DEPTH.panel - 1).setVisible(false));
    this.vigG = this.add.graphics().setDepth(UI_DEPTH.panel - 2);

    this.pauseLayer = this.add.container(0, 0).setDepth(UI_DEPTH.window + 20).setVisible(false);
    const dim = this.add.rectangle(0, 0, 1280, 720, 0x000000, 0.65).setOrigin(0).setInteractive();
    this.pauseLayer.add(dim);
    // In-game menu overlay over the running match: controls editor + two clean rows of actions and settings.
    this.controlsUI = new ControlsUI(this, this.pauseLayer, {
      title: 'MENU — a partida continua em tempo real',
      footer: 'Esc cancela uma tecla pendente ou fecha o menu. Atalhos salvos neste navegador.',
    });
    const depth = UI_DEPTH.window + 21;
    const leave = (scene, data) => {
      if (this.gs.online && !this.gs.ended) this.gs.online.net.leave();   // the hero stands idle; the others play on
      this.gs.ended = true;
      this.togglePauseMenu(false);
      this.scene.stop('GameScene');
      this.scene.start(scene, data);
    };

    // Row 1: Primary actions (centered, generous sizing)
    const actions = [
      { label: 'FECHAR', fn: () => this.togglePauseMenu(false), opts: { size: 12, depth, color: 0x24563a, hover: 0x2e6f4b, stroke: 0x7cf29a } },
      ...(!this.gs.online ? [{ label: 'REINICIAR', fn: () => leave('LoadingScene', { party: this.gs.players.map(p => p.entry), match: this.gs.match }), opts: { size: 12, depth, tip: () => 'Recomeçar esta partida com os mesmos mechs e bots' } }] : []),
      { label: 'WIKI', fn: () => this.openWiki(), opts: { size: 12, depth, tip: () => 'Mechs, habilidades, módulos, Kaijus, chefes e defesas' } },
      { label: 'SAIR', fn: () => leave('MenuScene'), opts: { size: 12, depth, color: 0x5a2a2a, hover: 0x7a3a3a, stroke: 0xff6060 } },
    ];
    const aw = 148, ah = 36, agap = 12, ax0 = 640 - (aw * actions.length + agap * (actions.length - 1)) / 2;
    actions.forEach((a, i) => {
      const b = this.button(ax0 + i * (aw + agap), 514, aw, ah, a.label, a.fn, a.opts);
      this.pauseLayer.add([b.bg, b.txt]);
    });

    // Row 2: Quick settings strip
    const sw = 148, sh = 28, sgap = 12, sx0 = 640 - (sw * 3 + sgap * 2) / 2, sy = 560;
    this.muteBtn = this.button(sx0, sy, sw, sh, '', () => { Settings.toggle('mute'); this.refreshToggles(); }, { size: 10, depth, tip: () => 'Som ligado/desligado (' + Keybinds.label('mute') + ')' });
    this.shakeBtn = this.button(sx0 + (sw + sgap), sy, sw, sh, '', () => { Settings.toggle('shake'); this.refreshToggles(); }, { size: 10, depth, tip: () => 'Tremor de tela ligado/desligado' });
    const keys = this.button(sx0 + (sw + sgap) * 2, sy, sw, sh, 'CONTROLES PADRÃO', () => this.controlsUI.reset(), { size: 10, depth, tip: () => 'Restaurar controles padrão' });
    this.pauseLayer.add([this.muteBtn.bg, this.muteBtn.txt, this.shakeBtn.bg, this.shakeBtn.txt, keys.bg, keys.txt]);
    this.region(0, 0, 1280, 720, () => this.overlayOpen());
    this.refreshToggles();
  }

  overlayOpen() { return this.menuOpen; }

  // Opens or closes the in-game menu overlay while the match keeps running.
  togglePauseMenu(force) {
    this.menuOpen = force != null ? force : !this.menuOpen;
    if (!this.menuOpen) this.controlsUI.cancel();
    this.hideTip();
    this.pauseLayer.setVisible(this.menuOpen);
  }

  // The pause screen owns every key while it is open (GameScene.onKeyDown forwards here while paused or while the
  // co-op menu is open): a pending bind captures first, then Esc / the pause key closes it and the mute key toggles sound. The rest
  // is swallowed on purpose, so nothing reaches the game.
  pauseKey(e) {
    if (!this.overlayOpen()) return;
    if (this.wikiOpen()) { this.scene.get('WikiScene').key(e); return; }   // the wiki over the pause screen takes every key
    if (this.controlsUI && this.controlsUI.key(e)) return;
    const action = Keybinds.actionFor(e.code);
    if (e.code === 'Escape' || action === 'pause') this.togglePauseMenu(false);
    else if (action === 'mute') { Settings.toggle('mute'); this.refreshToggles(); }
  }

  // The wiki opens over the paused game (the running one in co-op) and closes back to the pause screen.
  openWiki() {
    this.hideTip();
    this.scene.launch('WikiScene', { from: 'pause' });
    this.scene.bringToTop('WikiScene');
  }

  wikiOpen() { return this.scene.isActive('WikiScene'); }

  notice(msg, dur = 2200) {
    this.noticeText.setText(msg).setAlpha(1);
    this.tweens.killTweensOf(this.noticeText);
    this.tweens.add({ targets: this.noticeText, alpha: 0, delay: dur, duration: 500 });
  }

  banner(title, sub, color = '#ffffff', dur = 1600) {
    this.bannerText.setText(title).setColor(color).setAlpha(1).setScale(1.4);
    this.bannerSub.setText(sub || '').setAlpha(1);
    this.tweens.killTweensOf([this.bannerText, this.bannerSub]);
    this.tweens.add({ targets: this.bannerText, scale: 1, duration: 250, ease: 'Back.easeOut' });
    this.tweens.add({ targets: [this.bannerText, this.bannerSub], alpha: 0, delay: dur, duration: 500 });
  }

  createTooltip() {
    this.tipBg = this.add.graphics().setDepth(UI_DEPTH.tooltip).setVisible(false);
    this.tipText = this.add.text(0, 0, '', { fontFamily: FONT, fontSize: '12px', color: '#ffffff', lineSpacing: 3 }).setDepth(UI_DEPTH.tooltip + 1).setVisible(false);
  }

  // `src` is the tip text or a function returning it; a function is re-read every frame while the tip shows, so the
  // text follows the game (a Keep or building upgrade bought while hovering, a cooldown, gold).
  showTip(src) {
    this.tipSrc = typeof src === 'function' ? src : () => src;
    const str = this.tipSrc();
    if (!str) return;
    this.tipText.setText(str).setVisible(true);
    this.tipBg.setVisible(true);
    this.tipShown = true;
    this.positionTip();
  }

  hideTip() { this.tipShown = false; this.tipText.setVisible(false); this.tipBg.setVisible(false); }

  positionTip() {
    const p = this.input.activePointer, px = Resolution.pointerX(p), py = Resolution.pointerY(p);
    const w = this.tipText.width + 16, h = this.tipText.height + 12;
    let x = px + 16, y = py - h - 10;
    if (x + w > 1276) x = px - w - 10;
    if (y < TOP_BAR + 4) y = py + 20;
    if (y + h > PANEL_BOTTOM) y = PANEL_BOTTOM - h;
    this.tipBg.clear();
    this.tipBg.fillStyle(0x0b0e14, 0.95); this.tipBg.fillRoundedRect(x, y, w, h, 6);
    this.tipBg.lineStyle(1.5, 0x6b7280, 1); this.tipBg.strokeRoundedRect(x, y, w, h, 6);
    this.tipText.setPosition(x + 8, y + 6);
  }

  // ------------------------------------------------------------------ per-frame
  update(time, delta) {
    const dt = Math.min(delta / 1000, 0.05);
    const gs = this.gs, h = this.hero, wv = gs.waves;
    if (!gs.sys.isActive() && !gs.ended) return;
    // A world tooltip left open under the pause overlay would sit above its dim (tooltip depth > pause layer).
    const covered = this.overlayOpen();
    if (covered !== this.cache.paused) { this.cache.paused = covered; if (covered) this.hideTip(); }

    // top bar
    this.setText(this.goldText, 'gold', String(this.me.economy.gold));
    this.updatePicks();
    if (this.dockChip) this.updateDockChip(time);
    this.refreshVictoryModal();
    const rate = this.me.economy.rate;
    this.setText(this.rateText, 'rate', '+' + (Number.isInteger(rate) ? rate : rate.toFixed(1)) + '/s');
    this.setText(this.waveText, 'wave', 'Onda ' + wv.wave + (wv.endless ? ' ∞' : ''));
    const finalNext = wv.next && wv.next.n === CONFIG.waves.finalWave;
    this.setText(this.nextText, 'next', wv.nextIn != null
      ? (finalNext ? 'Onda final' : 'Onda ' + wv.next.n) + ' em ' + Math.max(0, Math.ceil(wv.nextIn)) + 's'
        + (finalNext ? '  CHEFE FINAL' : wv.next.bossList.length ? '  CHEFE' + (wv.next.bossList.length > 1 ? ' ×' + wv.next.bossList.length : '') : '')
      : 'Limpe a onda!');
    const ev = gs.mapEvents && gs.mapEvents.current();
    this.eventBg.setVisible(!!ev); this.eventText.setVisible(!!ev);
    if (ev) {
      const def = CONFIG.events[ev.type];
      const detail = ev.type === 'supply' ? ` (${Math.round(ev.prog * 100)}% · ${ev.left}s)` : ev.type === 'carrier' ? ' — Abata antes que fuja!' : ' — Proteja nesta onda!';
      const msg = 'EVENTO: ' + def.name + detail;
      this.setText(this.eventText, 'evtxt', msg);
      const w = Math.max(240, this.eventText.width + 24);
      this.eventBg.clear();
      this.eventBg.fillStyle(0x0f172a, 0.9).fillRoundedRect(640 - w / 2, TOP_BAR + 6, w, 24, 6);
      this.eventBg.lineStyle(1.5, def.color, 0.9).strokeRoundedRect(640 - w / 2, TOP_BAR + 6, w, 24, 6);
    }
    const k = gs.keep, towersAlive = gs.towers.filter(t => t.alive).length;
    const kb = this.keepBarG;
    kb.clear();
    kb.fillStyle(0x000000, 0.6); kb.fillRect(720, 6, 200, 12);
    if (k.invulnerable) {
      kb.fillStyle(0x3b82f6, 0.7); kb.fillRect(720, 6, 200, 12);
    } else {
      const kf = Math.max(0, k.hp / k.maxHp);
      kb.fillStyle(kf > 0.5 ? 0x22c55e : kf > 0.25 ? 0xeab308 : 0xef4444, 1); kb.fillRect(720, 6, 200 * kf, 12);
    }
    kb.lineStyle(1, 0x6b7280, 1); kb.strokeRect(720, 6, 200, 12);
    this.setText(this.keepHpText, 'khp', k.invulnerable
      ? 'PROTEGIDA · ' + towersAlive + '/' + gs.towers.length + ' baterias'
      : Math.ceil(k.hp) + ' / ' + k.maxHp + ' · Nv ' + k.level);
    const n = k.next, open = k.canUpgrade;
    this.setText(this.colBtns.keep.txt, 'keepbtn', 'BASE\nNv ' + k.level);
    this.setText(this.keepCostT, 'keepcost', open ? n.cost + ' CR' : 'ONDA ' + k.unlockWave);
    this.keepCostT.setColor(open ? (this.me.economy.canAfford(n.cost) ? '#ffd23f' : '#ef4444') : '#9ca3af');
    if (this.keepOpen !== open) {   // greyed while the next level is wave-locked
      this.keepOpen = open;
      this.colBtns.keep.setColor(open ? 0x4a3a10 : 0x2a3140);
      this.colBtns.keep.bg.setStrokeStyle(2, open ? 0xffd23f : 0x4b5563);
    }
    this.colBtns.build.bg.setStrokeStyle(2, this.buildOpen ? 0x44ff66 : 0x4b5563);

    if (gs.online) this.updateNet();
    this.drawHeroPanel(dt);
    this.drawMinimap(dt);
    this.updateSelection();
    this.syncUpgradeChips();
    if (this.buildOpen && (this.cache.buildGoldVal !== this.me.economy.gold || this.cache.buildMax !== BuildSystem.maxBuild(this.me))) {
      this.cache.buildGoldVal = this.me.economy.gold;
      this.cache.buildMax = BuildSystem.maxBuild(this.me);
      BUILD_TYPES.forEach(t => this.refreshBuildCard(t));
    }
    if (this.cache.placing !== gs.build.placing) { this.cache.placing = gs.build.placing; this.refreshBuildPanel(); }

    // hints
    let hint = '';
    if (gs.build.placing) {
      const d = CONFIG.buildings[gs.build.placing];
      hint = 'Posicionando ' + d.name + ' (' + this.buildCostLabel(gs.build.placing) + ') — clique esquerdo posiciona. Direito / Esc cancela.';
      if (gs.build.ghostReason) hint += '\n' + gs.build.ghostReason;
    } else if (gs.cursorMode === 'attack') hint = 'ATAQUE-MOVER: clique esquerdo no destino (direito / Esc cancela)';
    else if (h.aiming) hint = h.skillDefs[h.aiming].name.toUpperCase() + ': clique esquerdo para usar (direito / Esc cancela)';
    this.setText(this.hintText, 'hint', hint);

    // death
    if (!h.alive && !gs.ended) this.setText(this.deathText, 'death', 'MECH ABATIDO\nRetorno em ' + Math.ceil(h.respawnT) + 's');
    else this.setText(this.deathText, 'death', '');

    this.drawEdgeIndicators();
    // keep hit vignette
    this.vignette = Math.max(0, this.vignette - dt * 0.8);
    const vg = this.vigG;
    if (this.vignette > 0.01) {
      vg.clear();
      for (let i = 0; i < 6; i++) {
        const a = this.vignette * (1 - i / 6) * 0.5, t = 6 + i * 6;
        vg.fillStyle(0xff0000, a);
        vg.fillRect(0, 0, 1280, t); vg.fillRect(0, 720 - t, 1280, t);
        vg.fillRect(0, 0, t, 720); vg.fillRect(1280 - t, 0, t, 720);
      }
      this.vigDrawn = true;
    } else if (this.vigDrawn) { vg.clear(); this.vigDrawn = false; }
    if (this.tipShown) {
      const str = this.tipSrc();
      if (!str) this.hideTip();
      else { if (str !== this.tipText.text) this.tipText.setText(str); this.positionTip(); }
    }
  }

  // ------------------------------------------------------------------ upgrade chips
  // A small button above each buildable structure's HP bar: upgrade without selecting it first. Hidden at max
  // level, while the world is frozen, or when it would sit over another HUD region.
  chipFor(b) {
    let chip = this.chips.get(b);
    if (chip) return chip;
    const bg = this.add.rectangle(0, 0, 74, 18, 0x0b0e14, 0.92).setStrokeStyle(2, 0xffd23f)
      .setDepth(UI_DEPTH.content).setInteractive({ useHandCursor: true });
    const txt = this.add.text(0, 0, '', { fontFamily: FONT, fontSize: '10px', color: '#ffd23f', fontStyle: 'bold' })
      .setOrigin(0.5).setDepth(UI_DEPTH.content + 1);
    bg.on('pointerover', () => this.showTip(() => this.chipTip(b)));
    bg.on('pointerout', () => this.hideTip());
    bg.on('pointerdown', (p) => {
      if (!p.leftButtonDown()) return;
      Sfx.resume(); Sfx.play('click');
      if (b.level === 2 && b.def.specs) this.gs.build.select(b);
      else this.gs.act({ c: 'upgrade', id: b.id });
      this.syncUpgradeChips();
    });
    chip = { bg, txt };
    this.chips.set(b, chip);
    return chip;
  }

  chipTip(b) { return b.upgradeCost() == null ? '' : this.upgradeTip(b); }

  syncUpgradeChips() {
    const gs = this.gs;
    const world = !this.overlayOpen() && !gs.modalOpen() && !gs.ended && !gs.build.placing && !this.hero.aiming;
    const seen = this.chipSeen || (this.chipSeen = new Set());
    seen.clear();
    for (const b of gs.buildings) {
      if (!b.alive) continue;
      seen.add(b);
      const chip = this.chipFor(b);
      const cost = world ? b.upgradeCost() : null;
      if (cost == null) { chip.bg.setVisible(false); chip.txt.setVisible(false); continue; }
      const { x: sx, y: sy } = gs.toScreen(b.x, headY(b) - CONFIG.ui.chipLift);
      const vis = sx > 30 && sx < 1250 && sy > TOP_BAR + 10 && sy < HERO_PANEL.y - 10 && !this.overStaticUI(sx, sy);
      chip.bg.setVisible(vis); chip.txt.setVisible(vis);
      if (!vis) continue;
      const poor = !this.me.economy.canAfford(cost);
      // The label is cached on the chip itself: its Text is new per building, so the scene-wide text cache would
      // reuse a stale value when a building is sold and another is raised on the same tile.
      const label = b.level === 2 && b.def.specs ? 'ESCOLHA ' + cost : 'NV+ ' + cost + ' CR';
      if (chip.label !== label) { chip.label = label; chip.txt.setText(label); }
      chip.bg.setPosition(sx, sy).setStrokeStyle(2, poor ? 0xef4444 : 0xffd23f);
      chip.txt.setPosition(sx, sy).setColor(poor ? '#ef4444' : '#ffd23f');
    }
    for (const [b, chip] of this.chips) {
      if (seen.has(b)) continue;
      chip.bg.destroy(); chip.txt.destroy();
      this.chips.delete(b);
    }
  }

  drawHeroPanel(dt) {
    const h = this.hero, X = HERO_PANEL.x, Y = HERO_PANEL.y;
    const g = this.barsG;
    g.clear();
    const bx = X + 56, bw = 192;
    g.fillStyle(0x000000, 0.6); g.fillRect(bx, Y + 8, bw, 13);
    g.fillStyle(0x22c55e, 1); g.fillRect(bx, Y + 8, bw * Math.max(0, h.hp / h.maxHp), 13);
    const asc = this.me.ascension, maxed = SKILL_KEYS.every(k => asc.tier(k) >= CONFIG.heroCommon.ascensionMax);
    const every = CONFIG.heroCommon.ascensionEvery, into = maxed ? every : h.level % every;   // levels since the last ascension
    g.fillStyle(0x000000, 0.6); g.fillRect(bx, Y + 25, bw, 8);
    g.fillStyle(0xa855f7, 1); g.fillRect(bx, Y + 25, bw * into / every, 8);
    this.setText(this.hpText, 'hp', Math.ceil(h.hp) + ' / ' + h.maxHp);
    this.setText(this.ascText, 'asc', maxed ? 'Habilidades no máximo' : 'Aprimoramento no Nv ' + (h.level - into + every));
    this.setText(this.portraitLevel, 'lvl', 'Nv ' + h.level);
    this.setText(this.passiveBadge, 'passRank', 'P' + h.passiveStats().rank);

    // skills: the Graphics is redrawn only while something animates (cooldown, pulse, denied, aiming or tier)
    const sg = this.skillG;
    const slotCache = this.hudSlotCache || (this.hudSlotCache = {}), slots = this.hudSlots || (this.hudSlots = []);
    let sig = 0;
    for (let i = 0; i < HUD_KEYS.length; i++) {
      const k = HUD_KEYS[i];
      const slot = (slotCache[k] = h.skillSlot(k, slotCache[k]));
      slots[i] = slot;
      this.skillPulse[k] = Math.max(0, this.skillPulse[k] - dt);
      this.skillDenied[k] = Math.max(0, this.skillDenied[k] - dt);
      sig = (Math.imul(sig, 31) + slot.tier * 13 + (slot.def.ult ? 7 : 0) + (h.aiming === k ? 3 : 0)
        + Math.round(slot.cd * 20) + Math.round(this.skillPulse[k] * 100) + Math.round(this.skillDenied[k] * 100)) | 0;
    }
    if (sig !== this.skillSig) {
      this.skillSig = sig;
      sg.clear();
      for (let i = 0; i < HUD_KEYS.length; i++) {
        const k = HUD_KEYS[i], slot = slots[i], u = this.skillUI[k];
        const native = slot.native, def = slot.def, tier = slot.tier;
        const cd = slot.cd, cdMax = slot.cdMax;
        const x = u.sx, y = u.sy, S = u.S;
        sg.fillStyle(native ? NATIVE_STYLE.tile : def.ult ? ULT_STYLE.tile : 0x2a3a5c, 1); sg.fillRoundedRect(x, y, S, S, 5);
        drawSkillIcon(sg, def, x + S / 2, y + S / 2 - 5, 9);
        if (cd > 0) this.sweep(sg, x, y, S, cd / cdMax);
        if (!native && h.aiming === k) { sg.lineStyle(3, 0xffffff, 1); sg.strokeRoundedRect(x - 1, y - 1, S + 2, S + 2, 5); }
        const pulse = this.skillPulse[k];
        const rim = native ? NATIVE_STYLE.rim : tier > 1 ? 0xc084fc : tier ? 0xffd23f : def.ult ? ULT_STYLE.rim : 0x5b7bb5;
        sg.lineStyle(2, this.skillDenied[k] > 0 ? 0xef4444 : pulse > 0 ? 0xffffff : rim, 1);
        sg.strokeRoundedRect(x, y, S, S, 5);
        if (pulse > 0) { sg.lineStyle(4, 0xffffff, pulse / 0.35); sg.strokeRoundedRect(x - 4 * (1 - pulse / 0.35), y - 4 * (1 - pulse / 0.35), S + 8 * (1 - pulse / 0.35), S + 8 * (1 - pulse / 0.35), 7); }
        if (!native) for (let j = 0; j < CONFIG.heroCommon.ascensionMax; j++) {   // ascension pips (never on the native slot)
          sg.fillStyle(j < tier ? (j === 0 ? 0xffd23f : 0xc084fc) : 0x1a2030, 1);
          sg.fillCircle(x + S - 5, y + 5 + j * 6, 2.2);
        }
      }
    }
    for (let i = 0; i < HUD_KEYS.length; i++) {
      const k = HUD_KEYS[i], slot = slots[i], u = this.skillUI[k];
      const native = slot.native, def = slot.def, tier = slot.tier, cd = slot.cd;
      this.setText(u.cdT, 'cd' + k, cd > 0 ? (cd < 1 ? cd.toFixed(1) : String(Math.ceil(cd))) : '');
      this.setText(u.autoT, 'auto' + k, native ? (h.flying ? 'VOO' : '') : h.kit.skillLabel(k));
      u.autoT.setColor('#fde68a');
      this.setText(u.nameT, 'nm' + k, native ? def.name.split(' ')[0] : (tier >= CONFIG.heroCommon.ascensionMax ? def.tierName : def.name).split(' ')[0]);
    }

    // items (one row of 8, 18px slots): redraw only when the owned list or a level changes
    const owned = this.ownedItems();
    let itemKey = '';
    for (const k of owned) itemKey += k + this.me.picks.level(k) + ',';
    if (itemKey !== this.cache.itemKey) {
      this.cache.itemKey = itemKey;
      const ig = this.itemG;
      ig.clear();
      this.itemSlots.forEach((sl, i) => {
        const key = owned[i];
        if (key) this.drawItemIcon(ig, sl.x + 9, sl.y + 9, CONFIG.items[key], 7);
        else { ig.fillStyle(0x161a22, 1); ig.fillRect(sl.x + 1, sl.y + 1, 16, 16); }
      });
    }
    this.itemSlots.forEach((sl, i) => {
      const key = owned[i];
      this.setText(sl.lvT, 'ilv' + i, key ? String(this.me.picks.level(key)) : '');
    });
  }

  // cooldown sweep clipped to a square
  sweep(g, x, y, S, frac) {
    const cx = x + S / 2, cy = y + S / 2, half = S / 2;
    const start = -Math.PI / 2, end = start + Math.PI * 2 * frac;
    const pts = [{ x: cx, y: cy }];
    const steps = Math.max(2, Math.ceil(frac * 40));
    for (let i = 0; i <= steps; i++) {
      const a = start + (end - start) * (i / steps);
      const c = Math.cos(a), s = Math.sin(a);
      const t = half / Math.max(Math.abs(c), Math.abs(s));
      pts.push({ x: cx + c * t, y: cy + s * t });
    }
    // sweep shows the remaining part: draw from end around to start
    g.fillStyle(0x000000, 0.65);
    g.fillPoints(pts, true);
  }



  // Spawns to flag: all of them just before a wave, then each while it is still spawning.
  activeSpawns() {
    const wv = this.gs.waves;
    return CONFIG.map.spawns.map((s, i) => i).filter(i => (wv.nextIn != null && wv.nextIn < 8) || wv.queues[i].items.length > 0);
  }

  // Off-screen arrows: a red one with the name toward every living boss (on screen its own name label shows), then
  // the teammates'.
  drawEdgeIndicators() {
    const g = this.edgeG, gs = this.gs, placed = [];
    g.clear();
    this.edgeLabels.forEach(t => t.setVisible(false));
    const blink = 0.55 + 0.45 * Math.sin(this.time.now / 160);
    let n = 0;
    for (const e of gs.enemies) {
      if (!e.alive || !e.isBoss || n >= this.edgeLabels.length) continue;
      const { x: sx, y: sy } = gs.toScreen(e.x, headY(e));
      const edge = this.edgePoint(sx, sy);
      if (!edge) continue;
      this.drawEdgeMarker(g, edge, placed, EDGE_MARK.boss, blink, e.color, this.edgeLabels[n++].setText(e.def.name || 'CHEFE'));
    }
    const ev = gs.mapEvents && gs.mapEvents.current();
    if (ev && n < this.edgeLabels.length) {
      const { x: sx, y: sy } = gs.toScreen(ev.x, ev.y);
      const edge = this.edgePoint(sx, sy);
      if (edge) this.drawEdgeMarker(g, edge, placed, EDGE_MARK.event, blink, 0xfacc15, this.edgeLabels[n++].setText('EVENTO'));
    }
    this.drawTeammateArrows(g, placed);
  }

  // One edge marker in an EDGE_MARK `look`: spread clear of the `placed` ones, a dark disc, the arrow at `alpha`, a
  // `dot` of the unit's colour and its `label` set back from the edge.
  drawEdgeMarker(g, edge, placed, look, alpha, dot, label, color = look.color) {
    const { r, dr, lx, ly } = look;
    this.spreadEdge(edge, placed);
    g.fillStyle(0x000000, 0.6); g.fillCircle(edge.x, edge.y, r);
    this.drawEdgeArrow(g, edge, r - 3, color, alpha);
    g.fillStyle(dot, 1); g.fillCircle(edge.x, edge.y, dr);
    label.setPosition(edge.x - Math.cos(edge.a) * lx, edge.y - Math.sin(edge.a) * ly).setVisible(true);
  }

  // Moves an edge arrow along its edge until it clears the ones already placed, and records it.
  spreadEdge(edge, placed) {
    while (placed.some(q => Math.hypot(q.x - edge.x, q.y - edge.y) < EDGE.spread)) {
      if (edge.side) edge.y += EDGE.spread; else edge.x += EDGE.spread * 1.7;
    }
    placed.push(edge);
  }

  // Where the line from the playfield centre to screen point (sx, sy) leaves the EDGE rect, with the angle `a` toward
  // the point; null when the point is inside it (on screen).
  edgePoint(sx, sy) {
    const minX = EDGE.x, maxX = 1280 - EDGE.x, minY = TOP_BAR + EDGE.top, maxY = HERO_PANEL.y - EDGE.bottom;
    if (sx >= minX && sx <= maxX && sy >= minY && sy <= maxY) return null;
    const cx = 640, cy = (TOP_BAR + HERO_PANEL.y) / 2, dx = sx - cx, dy = sy - cy;
    const t = Math.min((dx > 0 ? (maxX - cx) / dx : dx < 0 ? (minX - cx) / dx : Infinity), (dy > 0 ? (maxY - cy) / dy : dy < 0 ? (minY - cy) / dy : Infinity));
    const x = cx + dx * t, y = cy + dy * t;
    return { x, y, a: Math.atan2(dy, dx), side: x <= minX + 1 || x >= maxX - 1 };
  }

  // A triangle of radius r at `edge` pointing along edge.a.
  drawEdgeArrow(g, edge, r, color, alpha) {
    const pt = ang => ({ x: edge.x + Math.cos(ang) * r, y: edge.y + Math.sin(ang) * r });
    const tip = pt(edge.a), l1 = pt(edge.a + 2.5), l2 = pt(edge.a - 2.5);
    g.fillStyle(color, alpha); g.fillTriangle(tip.x, tip.y, l1.x, l1.y, l2.x, l2.y);
  }

  // Co-op: a seat-coloured arrow with the name at the playfield edge toward every living teammate off screen (on screen, its
  // name tag shows instead, GameScene.drawNameTags). Arrows that would overlap are spread along their edge.
  drawTeammateArrows(g, placed = []) {
    const gs = this.gs;
    this.mateLabels.forEach(t => t.setVisible(false));
    if (!gs.coop) return;
    gs.players.forEach((p, i) => {
      const h = p.hero;
      if (p === this.me || !h.alive) return;
      const { x: sx, y: sy } = gs.toScreen(h.x, headY(h));
      const edge = this.edgePoint(sx, sy);
      if (!edge) return;
      this.drawEdgeMarker(g, edge, placed, EDGE_MARK.mate, 1, h.color, this.mateLabels[i], p.color);
    });
  }
}

// Skill icon from its config: [shape, colour] with a white rim (HUD and the skill card).
function drawSkillIcon(g, def, x, y, r) {
  g.save();
  g.translateCanvas(x, y);
  drawShape(g, def.icon[0], r, def.icon[1], { line: 2, lineColor: 0xffffff, lineAlpha: 0.9 });
  g.restore();
}
