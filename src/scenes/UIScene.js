// HUD overlay: top bar, hero panel, minimap, build row, level-up choices, tooltips, notices. It shows the local
// player (gs.me): its gold, hero and level-up choices; per-player events carry their Player or hero and the HUD
// ignores the other players'. Nothing pauses: the pause button and key open the overlay as a MENU over the running game,
// and the level-up picks show between waves, never during one, as a row of big cards mid-screen (OFFERS), answered with
// Q / W / E / R, and D re-rolls.
// Spectating (gs.spectate): it shows the bot being watched (the 'watching' event swaps it), a speed control joins the top bar,
// and nothing that would give an order is there (build row, chips, upgrade / sell, level-up cards).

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
const TOGGLE_OFF = 0x2a3140, TOGGLE_ON = 0x24563a;   // fill of the top bar's MAX toggle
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
const TIER_ROMAN = ['I', 'II', 'III', 'IV'];   // ascension tiers by level
const PANEL_BOTTOM = CONFIG.ui.panelBottom;    // every bottom panel ends on this line
const HERO_PANEL = {                            // bottom bar, from CONFIG.ui (the camera shares these edges); its x is UIScene.heroX
  y: PANEL_BOTTOM - CONFIG.ui.heroH,
  w: CONFIG.ui.heroW,
  h: CONFIG.ui.heroH,
};
const BUILD_ROW = {                             // right of the hero panel: square buttons for MAX, each tower type and BASE
  ...CONFIG.ui.buildRow,
  width: (BUILD_TYPES.length + 2) * (CONFIG.ui.buildRow.size + CONFIG.ui.buildRow.gap) - CONFIG.ui.buildRow.gap,
};
const HERO_BARS = { inset: 10, w: 190 };   // the hero panel's HP and ascension-progress bars, left of the skills
const SKILL_ICON = 23;   // px of a skill's icon on its tile
const TOP_BAR = CONFIG.ui.topBar;
const KEEP_BAR = { x: 490, w: 200 };   // Keep HP/status bar in the top bar (moved left to make room for sound controls)
// Level-up choices: a row of cards in the middle of the playfield. While they show, PICK_KEYS take the cards in order
// (a skill upgrade answers to the skill's own key) and REROLL_KEY buys a new item offer, instead of casting or flying.
const PICK = { cy: (TOP_BAR + HERO_PANEL.y) / 2, head: 40, w: 230, h: 268, rerollH: 40, gap: 10, pad: 12 };
const PICK_KEYS = SKILL_KEYS;
const REROLL_KEY = NATIVE_KEY;
// Screen y of the wave banner, its subtitle and the death message: normally, and above / below the cards while they show.
const MESSAGE_Y = { normal: { banner: 170, sub: 203, death: 300 }, cards: { banner: 104, sub: 129, death: 580 } };
// Every kind of choice, first come first shown. queue: who holds { choices, pending }; card: what a choice's card says.
const OFFERS = [
  {
    id: 'ascension', color: 0xc084fc, queue: me => me.ascension,
    title: ui => 'NÍVEL ' + ui.hero.level + ' — aprimore uma habilidade',
    keyFor: choice => choice,
    pick: (ui, choice) => ui.gs.act({ c: 'ascend', key: choice }),
    card: (ui, choice) => {
      const asc = ui.me.ascension, base = ui.hero.skillDefs[choice], up = asc.next(choice), tier = asc.tier(choice);
      return {
        name: base.name, tag: 'Nível ' + TIER_ROMAN[tier] + ' → ' + TIER_ROMAN[tier + 1], sub: up.name, body: up.desc,
        tip: base.name + '  →  ' + up.name + '\n' + up.desc + '\n' + (tier === 0 ? 'Habilidade base' : 'Atual: ' + base.up[tier - 1].name),
        icon: base.id,
      };
    },
  },
  {
    id: 'relic', color: 0x38bdf8, queue: me => me.relics,
    title: () => 'PROTOCOLO DE CHEFE — escolha um',
    keyFor: (choice, i) => PICK_KEYS[i],
    pick: (ui, choice) => ui.gs.act({ c: 'pickRelic', i: ui.me.relics.choices.indexOf(choice) }),
    card: (ui, choice) => {
      const def = CONFIG.relics[choice];
      return {
        name: def.name, tag: '', sub: '', body: def.desc, tip: def.name + '\n' + def.desc,
        icon: choice,
      };
    },
  },
  {
    id: 'item', color: 0xffd23f, reroll: true, queue: me => me.picks,
    title: ui => 'NÍVEL ' + (ui.hero.level - ui.me.picks.pending + 1) + ' — escolha um módulo',
    keyFor: (choice, i) => PICK_KEYS[i],
    pick: (ui, choice) => ui.gs.act({ c: 'pickItem', i: ui.me.picks.choices.indexOf(choice) }),
    card: (ui, choice) => {
      const picks = ui.me.picks, it = CONFIG.items[choice], lv = picks.level(choice), syn = picks.synergyHint(choice);
      return {
        name: it.name, tag: lv ? 'Nv ' + lv + ' → ' + (lv + 1) : 'NOVO',
        sub: syn ? (syn.ready ? '✦ ATIVA: ' : '✦ Sinergia: ') + syn.name : '', body: ui.statLines(choice, lv + 1).join('\n'),
        tip: it.name + (lv ? '  Nv ' + lv + ' → ' + (lv + 1) : '  NOVO') + '\n' + ui.statLines(choice, lv + 1).join('\n') +
          (lv ? '\nAtual:\n' + ui.statLines(choice, lv).join('\n') : ''),
        icon: choice,
      };
    },
  },
];

class UIScene extends Phaser.Scene {
  constructor() { super('UIScene'); }

  init(data) { this.gs = data.game; }

  create() {
    Resolution.fit(this);   // the VIEW_W × VIEW_H layout fills the canvas at the chosen resolution
    this.me = this.gs.me;
    this.hero = this.me.hero;
    this.regions = [];
    this.listeners = [];
    this.vignette = 0;
    this.lastKeepPing = 0;
    this.cache = {};
    this.chips = new Map();
    this.menuOpen = false;   // co-op only: the pause overlay open as a menu while the game runs
    this.input.mouse.disableContextMenu();
    // the hero panel is centred together with the build row, or alone for a spectator, who has no row
    this.heroX = (CONFIG.VIEW_W - HERO_PANEL.w - (this.gs.spectate ? 0 : BUILD_ROW.left + BUILD_ROW.width)) / 2;

    this.createTopBar();
    this.createBottomPanel();
    this.createMinimap();
    this.createBuildRow();
    this.createSelectionPanel();
    this.createOffer();
    this.createVictoryModal();
    this.createOverlays();
    this.createTooltip();

    const on = (name, fn) => { this.gs.events.on(name, fn, this); this.listeners.push([name, fn]); };
    on('notice', (msg) => this.notice(msg));
    on('waveStart', (n, plan) => {
      // cards left unpicked: said under the banner, since the notice line may hold the wave's own announcement
      const kept = this.shown ? '\nEscolha guardada: os cards voltam quando a onda acabar' : '';
      if (plan.bossList.length) {
        const [b] = plan.bossList, lane = CONFIG.map.spawns[b.lane].name || '?';
        this.banner('ONDA ' + n, (CONFIG.bosses[b.type].name + ' (' + lane + ')').toUpperCase() + kept, '#ff5050', 2400);
      } else {
        const mod = plan.modifier && CONFIG.waves.modifiers.types[plan.modifier];
        this.banner('ONDA ' + n, plan.count + ' Kaijus em todas as avenidas' + (mod ? '  ·  ' + mod.name : '') + kept, '#ffffff', kept ? 2400 : 1600,
          [plan.modifier, plan.lieutenant && 'lieutenant'].filter(Boolean));
      }
    });
    on('waveCleared', (n, paid) => n >= CONFIG.waves.finalWave
      ? this.banner('VITÓRIA', 'a onda final foi vencida', '#ffd23f')
      : this.banner('ONDA ' + n + ' VENCIDA', '+1 NÍVEL   ·   +' + paid[this.me.id] + ' CR   ·   próxima onda em ' + this.gs.waves.waitAfter(n) + 's', '#7cf29a'));
    on('levelUp', (lv, p) => {
      if (p !== this.me) return;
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
      // a teammate's countdown stays on screen in its own row (updateFallen)
      this.notice(h === this.hero ? 'Mech abatido! Retorno em ' + Math.ceil(h.respawnT) + 's' : p.name + ' (' + h.def.name + ') abatido!');
    });
    on('netFailed', (msg) => this.setText(this.netLost, 'netLost', msg.toUpperCase()));
    on('pauseChanged', (p) => this.pauseLayer.setVisible(p));
    on('selectionChanged', () => this.refreshSelection());
    on('victoryChoice', () => this.refreshVictoryModal());
    on('cursorMode', () => { });
    on('keepUpgraded', () => this.refreshBuildButtons());
    on('settingsChanged', () => this.refreshToggles());
    on('watching', (p) => this.showPlayer(p));
    this.events.once('shutdown', () => {
      if (this.menuOpen) this.togglePauseMenu(false);   // a co-op run that ends with the menu open
      for (const [n, f] of this.listeners) this.gs.events.off(n, f, this);
      this.listeners = [];
    });

    this.time.delayedCall(400, () => this.notice(this.gs.spectate ? 'Partida de bots: clique em um mech ou aperte 1–' + this.gs.players.length + ' para acompanhá-lo\n− e + mudam a velocidade' : 'Habilidades: ' + SKILL_KEYS.map(k => k + ' ' + this.hero.skillDefs[k].name).join(' · ') +
      ' · ' + NATIVE_NOTE +
      '\nHabilidades miradas: aperte a tecla e clique com o esquerdo (direito / Esc cancela). Vença uma onda para subir de nível.', 5000));
  }

  // Spectating: the HUD moves to another bot. Everything drawn per frame reads this.me / this.hero; only the icons are set once.
  showPlayer(p) {
    this.me = p;
    this.hero = p.hero;
    this.hudSlotCache = null;
    for (const k of SKILL_KEYS) Icons.set(this.skillUI[k].icon, this.hero.skillDefs[k].id, SKILL_ICON);
  }

  // ------------------------------------------------------------------ helpers
  region(x, y, w, h, visibleFn) { const r = { x, y, w, h, visible: visibleFn || (() => true) }; this.regions.push(r); return r; }

  // `order`: a right-click, which goes through the level-up cards so the mech can still be moved under them.
  isOverUI(x, y, order = false) {
    if (order && this.shown && this.inRect(x, y, this.offerRegion)) return false;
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
      for (const { bg: b } of c.parts) {
        if (b.visible && this.inRect(x, y, { x: b.x - b.width / 2, y: b.y - b.height / 2, w: b.width, h: b.height })) return true;
      }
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
    // what makes the current wave special, after "Limpe a onda!" (updateWaveFx)
    this.waveFx = [0, 1, 2].map(i => {
      const img = this.add.image(352 + i * 24, mid, '__DEFAULT').setDepth(UI_DEPTH.content).setVisible(false).setData('id', '');
      const z = this.add.zone(img.x - 12, 0, 24, H).setOrigin(0).setInteractive().setDepth(UI_DEPTH.content);
      z.on('pointerover', () => { if (img.visible) this.showTip(() => this.waveFxTip(img.getData('id'))); });
      z.on('pointerout', () => this.hideTip());
      return img;
    });
    const clock = CONFIG.ui.clock;
    this.clockText = this.text(KEEP_BAR.x - clock.gap, mid, '', clock.size, '#e5e7eb', { fontStyle: 'bold' }).setOrigin(1, 0.5);
    this.clockText.setInteractive().on('pointerover', () => this.showTip('Tempo de partida')).on('pointerout', () => this.hideTip());
    this.keepBarG = this.add.graphics().setDepth(UI_DEPTH.content);
    this.keepHpText = this.text(KEEP_BAR.x + KEEP_BAR.w / 2, mid, '', 9, '#ffffff', { fontStyle: 'bold' }).setOrigin(0.5);
    const pauseTip = () => 'Menu, a partida continua (' + Keybinds.label('pause') + ' / Esc)';
    // right end: sound controls, MENU, fullscreen
    this.audioBtns = {};
    const topAudio = { mute: [864, 64], sfxVol: [932, 66], musicVol: [1002, 82], ambientVol: [1088, 92] };
    for (const def of this.audioButtons()) {
      const [x, w] = topAudio[def.key];
      const b = this.button(x, 2, w, 20, '', def.onClick, { size: 9, color: TOGGLE_OFF, tip: def.tip });
      (this.audioBtns[def.key] ||= []).push(b);
    }
    this.pauseBtn = this.button(1184, 2, 52, 20, 'MENU', () => this.togglePauseMenu(), { size: 10, tip: pauseTip });
    addFullscreenButton(this, { x: 1240, y: 2, w: 34, h: 20, depth: UI_DEPTH.window + 40 });   // always visible, even above the pause overlay
    if (this.gs.spectate) this.createSpeedControl();
    if (this.gs.online) this.netText = this.text(702, mid, '', 10, '#9ca3af', { fontStyle: 'bold' }).setOrigin(0, 0.5);
  }

  // Spectating: − speed + between the Base's bar and the sound controls.
  createSpeedControl() {
    const X = 702, w = 24, wide = 154, tip = () => 'Velocidade da partida (teclas − e +): ' + CONFIG.spectator.speeds.map(this.speedLabel).join('  ');
    this.speedDown = this.button(X, 2, w, 20, '−', () => this.gs.changeSpeed(-1), { size: 14, tip });
    this.speedUp = this.button(X + wide - w, 2, w, 20, '+', () => this.gs.changeSpeed(1), { size: 14, tip });
    this.speedText = this.text(X + wide / 2, TOP_BAR / 2, '', 12, '#ffd23f', { fontStyle: 'bold' }).setOrigin(0.5);
  }

  speedLabel(v) { return String(+v.toFixed(1)).replace('.', ',') + '×'; }

  // The chosen speed, then the real one while the machine cannot keep up with it.
  updateSpeed() {
    const { speed, shortSpeed } = this.gs, all = CONFIG.spectator.speeds;
    this.setText(this.speedText, 'speed', this.speedLabel(speed) + (shortSpeed == null ? '' : '  (real ' + this.speedLabel(shortSpeed) + ')'));
    this.speedDown.txt.setAlpha(speed === all[0] ? 0.35 : 1);
    this.speedUp.txt.setAlpha(speed === all[all.length - 1] ? 0.35 : 1);
  }

  // The current wave's modifier, a living lieutenant and the enrage, as icons in the top bar.
  updateWaveFx() {
    const wv = this.gs.waves, ids = [];
    if (wv.modifier) ids.push(wv.modifier);
    if (this.gs.enemies.some(e => e.alive && e.elite && e.elite.lt)) ids.push('lieutenant');
    if (wv.enraged) ids.push('enrage');
    this.waveFx.forEach((img, i) => {
      const id = ids[i] || '';
      if (img.getData('id') === id) return;
      img.setData('id', id).setVisible(!!id);
      if (id) Icons.set(img, id, 20);
    });
  }

  waveFxTip(id) {
    if (!id) return '';
    const W = CONFIG.waves, def = { ...W.modifiers.types, enrage: W.enrage, lieutenant: CONFIG.elites.lieutenant }[id];
    return def.name + ': ' + def.desc;
  }

  // Online: the snapshot rate and round trip in the top bar; a lost connection across the middle of the screen.
  updateNet() {
    const st = this.gs.net.status();
    this.setText(this.netText, 'net', st.lost != null ? 'OFFLINE' : st.hz.toFixed(0) + '/s · ' + (st.rtt == null ? '…' : Math.round(st.rtt) + ' ms'));
    this.netText.setColor(st.lost != null ? '#ef4444' : st.rtt > CONFIG.net.slowRtt || st.hz < CONFIG.net.slowHz ? '#eab308' : '#9ca3af');
    if (!this.gs.ended) this.setText(this.netLost, 'netLost', st.lost != null ? 'CONEXÃO PERDIDA\nreconectando… ' + Math.floor(st.lost) + 's' : '');
  }

  cycleVol(k) {
    const steps = CONFIG.audio.volSteps;
    const cur = Settings.volume(k);
    const idx = steps.findIndex(v => v > cur + 0.01);
    Settings.set(k, idx === -1 ? steps[0] : steps[idx]);
    this.refreshToggles();
  }

  // Shared definition for the audio toggle/volume buttons shown in both the top bar and the match menu.
  audioButtons() {
    const pct = (k) => Math.round(Settings.volume(k) * 100) + '%';
    return [
      { key: 'mute', label: () => Settings.data.mute ? 'SOM: OFF' : 'SOM: ON', onClick: () => { Settings.toggle('mute'); this.refreshToggles(); }, tip: () => 'Som ligado/desligado (' + Keybinds.label('mute') + ')' },
      { key: 'sfxVol', label: () => 'SFX: ' + pct('sfxVol'), onClick: () => this.cycleVol('sfxVol'), tip: () => 'Volume dos efeitos sonoros (clicar alterna 0%–100%)' },
      { key: 'musicVol', label: () => 'MÚSICA: ' + pct('musicVol'), onClick: () => this.cycleVol('musicVol'), tip: () => 'Volume da música (clicar alterna 0%–100%)' },
      { key: 'ambientVol', label: () => 'AMBIENTE: ' + pct('ambientVol'), onClick: () => this.cycleVol('ambientVol'), tip: () => 'Volume do som ambiente do oceano (clicar alterna 0%–100%)' },
    ];
  }

  // Sound, volume levels and screen-shake (kept in sync between the top bar and the menu overlay).
  refreshToggles() {
    for (const def of this.audioButtons()) {
      const label = def.label();
      for (const b of this.audioBtns[def.key] || []) b.txt.setText(label);
    }
    if (this.shakeBtn) this.shakeBtn.txt.setText(Settings.data.shake ? 'TREMOR: ON' : 'TREMOR: OFF');
  }

  // ------------------------------------------------------------------ bottom panel (408×56): HP and ascension bars, then the skills
  createBottomPanel() {
    const X = this.heroX, { y: Y, w: W, h: H } = HERO_PANEL;
    this.panelBg(X, Y, W, H);
    this.region(X, Y, W, H);
    this.barsG = this.add.graphics().setDepth(UI_DEPTH.content);   // both bars: HERO_BARS
    const BX = X + HERO_BARS.inset, BW = HERO_BARS.w;
    this.hpText = this.text(BX + BW / 2, Y + 15, '', 10, '#ffffff', { fontStyle: 'bold' }).setOrigin(0.5).setDepth(UI_DEPTH.content + 2);
    this.ascText = this.text(BX + BW / 2, Y + 41, '', 9, '#d8b4fe').setOrigin(0.5);
    const pZone = this.add.zone(BX, Y + 4, BW, H - 8).setOrigin(0).setInteractive().setDepth(UI_DEPTH.content + 1);   // the bars tell the passive
    pZone.on('pointerover', () => this.showTip(() => this.passiveTip()));
    pZone.on('pointerout', () => this.hideTip());
    const ultIdx = SKILL_KEYS.indexOf(ULT_KEY);
    const tile = (k) => { const i = HUD_KEYS.indexOf(k); return { x: X + 208 + i * 38 + (i >= ultIdx ? 4 : 0), y: Y + 9, S: 36 }; };
    // a 36px tile per skill key (38px pitch); the ultimate (R) and everything after it sit a little apart, and the
    // native jetpack (D) has its own slot at the end (Hero.skillSlot resolves def/name for every key in HUD_KEYS)
    const tiles = this.add.graphics().setDepth(UI_DEPTH.content);
    const icons = {};
    HUD_KEYS.forEach(k => {
      const { def, native } = this.hero.skillSlot(k), { x, y, S } = tile(k);
      tiles.fillStyle(native ? NATIVE_STYLE.tile : def.ult ? ULT_STYLE.tile : 0x2a3a5c, 1).fillRoundedRect(x, y, S, S, 5);
      icons[k] = Icons.add(this, x + S / 2, y + 14, native ? 'jetpack' : def.id, SKILL_ICON).setDepth(UI_DEPTH.content);
    });
    this.skillG = this.add.graphics().setDepth(UI_DEPTH.content);   // over the icons: cooldown sweep, rims, pips
    this.skillPulse = {};
    this.skillDenied = {};
    this.skillUI = {};
    HUD_KEYS.forEach((k) => {
      const slot = this.hero.skillSlot(k), def = slot.def;
      const { x: sx, y: sy, S } = tile(k);
      this.skillPulse[k] = 0; this.skillDenied[k] = 0;
      const zone = this.add.zone(sx, sy, S, S).setOrigin(0).setInteractive().setDepth(UI_DEPTH.content);
      zone.on('pointerover', () => this.showTip(() => this.skillTip(k)));
      zone.on('pointerout', () => this.hideTip());
      const keyT = this.text(sx + 2, sy + 1, k, 9, slot.native ? NATIVE_STYLE.css : def.ult ? ULT_STYLE.css : '#ffffff', { fontStyle: 'bold' }).setDepth(UI_DEPTH.content + 3);
      const nameT = this.text(sx + S / 2, sy + 28, def.name.split(' ')[0], 7, '#e5e7eb').setOrigin(0.5).setDepth(UI_DEPTH.content + 3);
      const cdT = this.text(sx + S / 2, sy + 17, '', 14, '#ffffff', { fontStyle: 'bold', stroke: '#000', strokeThickness: 3 }).setOrigin(0.5).setDepth(UI_DEPTH.content + 4);
      const autoT = this.text(sx + S / 2, sy + 36, '', 7, '#7cf29a', { fontStyle: 'bold' }).setOrigin(0.5, 0).setDepth(UI_DEPTH.content + 3);
      this.skillUI[k] = { sx, sy, S, icon: icons[k], keyT, nameT, cdT, autoT };
    });
  }

  skillTip(k) {
    const slot = this.hero.skillSlot(k);
    if (slot.native) {
      const J = slot.def;
      return J.name + '  [' + NATIVE_KEY + ']  ·  NATIVA' +
        '\nAperte ' + NATIVE_KEY + ': voa para frente na direção que o mech está olhando a ' + J.speedMul + '× a velocidade normal por ' + String(J.duration).replace('.', ',') + 's, ignorando o terreno.' +
        '\nNo ar fica imune a dano e controle, mas não pode atacar.\nHabilidades pressionadas nos últimos ' + String(CONFIG.heroCommon.skillBufferTime).replace('.', ',') + 's do voo disparam no pouso.' +
        '\nAo pousar, ordens guardadas executam. Recarga fixa de ' + J.cd + 's.' +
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

  // ------------------------------------------------------------------ minimap
  createMinimap() {
    const s = CONFIG.ui.minimapSize / Math.max(CONFIG.WORLD_W, CONFIG.WORLD_H);   // the map's longer side fills the size
    const X = 8, W = Math.round(CONFIG.WORLD_W * s), H = Math.round(CONFIG.WORLD_H * s), Y = PANEL_BOTTOM - H - 4;
    this.mm = { X, Y, W, H, s };
    this.region(X - 4, Y - 4, W + 8, H + 8);
    const bg = this.add.graphics().setDepth(UI_DEPTH.panel);
    bg.fillStyle(0x0f131a, 0.95); bg.fillRect(X - 4, Y - 4, W + 8, H + 8);
    bg.fillStyle(CONFIG.tileColors['.'], 1); bg.fillRect(X, Y, W, H);
    const p = this.gs.pathing, T = CONFIG.TILE;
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
        if (this.hero.alive && !this.gs.spectate && !this.gs.paused && !this.gs.modalOpen()) {   // orders wait like the world's; panning doesn't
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

  // ------------------------------------------------------------------ build row
  // One row at the bottom, right of the hero panel, always visible (but to a spectator): MAX toggle, a button per tower type, then BASE.
  createBuildRow() {
    if (this.gs.spectate) return;
    const { size: S, gap, left, width: W } = BUILD_ROW;
    const X = this.heroX + HERO_PANEL.w + left, Y = HERO_PANEL.y + (HERO_PANEL.h - S) / 2;
    const keepX = X + W - S;
    this.region(X - 4, Y - 4, W + 8, S + 8);
    this.maxBtn = this.button(X, Y, S, S, '', () => {
      Settings.toggle('maxBuild');   // persists; BuildSystem reads it
      this.refreshBuildButtons();
    }, { size: 9, color: TOGGLE_OFF, tip: () => 'Construção MÁX: paga pelo maior nível que seus créditos cobrirem\ne escolhe sozinha a especialização (A ou B) no nível 3' });
    this.createBuildButtons(X + S + gap, Y);
    this.keepBtn = this.button(keepX, Y, S, S, 'BASE', () => this.gs.act({ c: 'keepUpgrade' }), { size: 9, color: 0x4a3a10, hover: 0x6a5418, stroke: 0xffd23f, tip: () => this.keepTip() });
    this.keepBtn.txt.setPosition(keepX + S / 2, Y + 20);
    this.keepCostT = this.text(keepX + S / 2, Y + 38, '', 8, '#ffd23f', { fontStyle: 'bold', stroke: '#000', strokeThickness: 2 }).setOrigin(0.5);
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

  createBuildButtons(X, Y) {
    const { size: S, gap } = BUILD_ROW;
    this.buildBtns = {};
    BUILD_TYPES.forEach((type, i) => {
      const def = CONFIG.buildings[type];
      const x = X + i * (S + gap), y = Y;
      const b = this.button(x, y, S, S, '', () => {
        if (this.gs.build.placing === type) this.gs.build.cancel(); else this.gs.build.startPlacing(type);
      }, {
        clickDisabled: true, tip: () => {
          return def.name + ' — ' + this.buildCostLabel(type) + '  [' + def.key + ']\n' +
            def.desc;
        }
      });
      b.icon = Icons.add(this, x + S / 2, y + 23, type, 28).setDepth(UI_DEPTH.content + 2);
      b.costT = this.text(x + S / 2, y + S - 3, def.cost + ' CR', 9, '#ffd23f', { fontStyle: 'bold' }).setOrigin(0.5, 1).setDepth(UI_DEPTH.content + 3);
      b.keyT = this.text(x + 3, y + 2, def.key, 10, '#e5e7eb', { fontStyle: 'bold' }).setDepth(UI_DEPTH.content + 3);
      b.x = x; b.y = y; b.S = S;
      this.buildBtns[type] = b;
    });
    this.refreshBuildButtons();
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

  refreshBuildButtons() {
    if (this.gs.spectate) return;
    const on = !!BuildSystem.maxBuild(this.me);
    this.maxBtn.txt.setText(on ? 'MÁX\nON' : 'MÁX\nOFF');
    this.maxBtn.setColor(on ? TOGGLE_ON : TOGGLE_OFF);
    this.maxBtn.bg.setStrokeStyle(2, on ? 0x7cf29a : 0x4b5563);
    BUILD_TYPES.forEach((type) => {
      const b = this.buildBtns[type];
      this.refreshBuildCard(type);
      const selected = this.gs.build.placing === type;
      b.bg.setStrokeStyle(2, selected ? 0x44ff66 : 0x4b5563);
    });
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
      if (s) this.upgradeStructure(s);
    }, { size: 10, color: 0x24563a, hover: 0x2f7049, tip: () => this.selUpTip() });
    this.selSpecA = this.button(X + 8, Y + 47, 66, 22, 'A', () => {
      const s = this.gs.build.selected;
      if (s) this.chooseSpec(s, 'a');
    }, { size: 9, color: 0x164e63, hover: 0x0e7490, stroke: 0x38bdf8, tip: () => this.selSpecTip('a') });
    this.selSpecB = this.button(X + 77, Y + 47, 66, 22, 'B', () => {
      const s = this.gs.build.selected;
      if (s) this.chooseSpec(s, 'b');
    }, { size: 9, color: 0x4c1d95, hover: 0x6d28d9, stroke: 0xfacc15, tip: () => this.selSpecTip('b') });
    this.selSell = this.button(X + 112, Y + 47, 98, 22, 'Vender', () => {
      const s = this.gs.build.selected;   // online the building goes when the room's snapshot says so (NetWorld)
      if (s && this.gs.act({ c: 'sell', id: s.id })) this.gs.build.select(null);
    }, { size: 10, color: 0x5a2a2a, hover: 0x7a3a3a, tip: () => 'Vender por 50% do total investido' });
    this.refreshSelection();
  }

  selSpecTip(which) {
    const s = this.gs.build.selected;
    return s ? this.specTip(s, which) : '';
  }

  // What a specialization ('a' | 'b') does, while the building still has the choice open.
  specTip(b, which) {
    if (!b.alive || !b.needsSpec) return '';
    const sp = b.def.specs[which];
    return which.toUpperCase() + ' · ' + sp.name + '\n' + sp.desc;
  }

  upgradeStructure(s) {
    this.upgradedAt = this.time.now;
    this.gs.act({ c: 'upgrade', id: s.id, auto: BuildSystem.maxBuild(this.me) });
  }

  // The specialization buttons take the place of the upgrade button at level 3, so the last click of a quick series of
  // upgrades must not make the permanent choice.
  chooseSpec(b, spec) {
    if (this.time.now - (this.upgradedAt || 0) < CONFIG.ui.pickGuard * 1000) return;
    this.gs.act({ c: 'specialize', id: b.id, spec });
  }

  // What the next level gives: the selection panel and the floating upgrade chips both read this.
  upgradeTip(s) {
    if (s === this.gs.keep) return this.keepTip();
    const cost = s.upgradeCost();
    if (cost == null) return 'Nível máximo';
    const gain = s.type === 'mine'
      ? '+' + (s.def.income[s.level] - s.def.income[s.level - 1]) + ' CR por onda, +' +
      (CONFIG.economy.mineTick[s.level] - CONFIG.economy.mineTick[s.level - 1]).toFixed(1) + ' CR/s' +
      (this.gs.coop ? ', dividido pela equipe' : '')
      : '+dano, +alcance, +cadência, repara toda a vida';
    return 'Evoluir ' + s.def.name + ' para nível ' + (s.level + 1) + ' — ' + cost + ' CR\n' + gain +
      (s.level === 2 && s.def.specs ? (BuildSystem.maxBuild(this.me) ? '\nEspecialização automática (MÁX): ' + s.def.specs[this.gs.build.autoSpec(s.type)].name
        : '\nDepois escolha: ' + s.def.specs.a.name + ' ou ' + s.def.specs.b.name) : '');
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
    const branch = struct && !isKeep && s.needsSpec;
    const buttons = struct && !this.gs.spectate;
    this.selUp.setVisible(buttons && !branch);
    this.selSpecA.setVisible(buttons && branch);
    this.selSpecB.setVisible(buttons && branch);
    const canSell = buttons && !isKeep && s.owner === this.me;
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

  setSelUpColor(canAfford) {
    const col = canAfford ? 0x24563a : 0x2a3140;
    if (this._selUpColor !== col) { this._selUpColor = col; this.selUp.bg.setFillStyle(col); }
  }

  updateStructure(s) {
    if (s === this.gs.keep) {
      const d = s.def, n = s.next;
      this.setText(this.selTitle, 'selT', CONFIG.keep.name + ' — Nível ' + s.level);
      this.setText(this.selInfo, 'selI', 'Vida ' + Math.ceil(s.hp) + ' / ' + s.maxHp + '   Unidades ' + this.gs.creepCount() +
        '\nUnidades +' + Math.round((d.creepMul - 1) * 100) + '%  Baterias +' + Math.round((d.towerMul - 1) * 100) + '%' + (d.attack ? '  Disparos ' + d.attack.damage : ''));
      this.setText(this.selUp.txt, 'selU', s.canUpgrade ? 'Evoluir ' + n.cost + ' CR' : 'Onda ' + s.unlockWave);
      this.setSelUpColor(s.canUpgrade && this.me.economy.canAfford(n.cost));
      return;
    }
    const d = s.def, sp = s.specDef;
    this.setText(this.selTitle, 'selT', (sp ? sp.name : d.name) + '  Nv ' + s.level + (this.gs.coop ? '  ·  ' + (s.owner === this.me && !this.gs.spectate ? 'sua' : s.owner.name) : ''));
    let info = '';
    if (d.range) info += 'Dano ' + Math.round(s.damage) + '  Alcance ' + s.range + '  Cadência ' + s.rate.toFixed(1) + '/s';
    if (s.type === 'mine') {
      const inc = s.mineIncome ? s.mineIncome() : d.income[s.level - 1];
      const tick = s.mineTick ? s.mineTick() : CONFIG.economy.mineTick[s.level - 1];
      info += '+' + inc + ' CR por onda\nGera +' + tick.toFixed(1) + ' CR/s' + (this.gs.coop ? '  (equipe, dividido)' : '');
    } else info += '\nVida ' + Math.ceil(s.hp) + ' / ' + s.maxHp + '  (+' + Math.round(s.maxHp * CONFIG.buildings.regenPct) + '/s)';
    this.setText(this.selInfo, 'selI', info);
    const uc = s.upgradeCost();
    if (s.needsSpec) {
      this.setText(this.selSpecA.txt, 'selA', d.specs.a.name.split(' ')[0]);
      this.setText(this.selSpecB.txt, 'selB', d.specs.b.name.split(' ')[0]);
      this.setText(this.selSell.txt, 'selS', 'Vend +' + s.sellValue());
    } else {
      this.setText(this.selUp.txt, 'selU', uc == null ? 'Máx.' : 'Evoluir ' + uc + ' CR');
      this.setSelUpColor(uc != null && this.me.economy.canAfford(uc));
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

  // ------------------------------------------------------------------ level-up choices (OFFERS)
  // One row of cards for skill upgrades, boss relics and level-up items, on screen while a choice is open and no wave
  // is running: what is left unpicked when a wave starts waits for its end. updateOffer fills it whenever what is on
  // offer changes.
  createOffer() {
    const slots = Math.max(SKILL_KEYS.length, CONFIG.relicPickCount, CONFIG.itemPickCount);
    this.shown = null;     // the OFFERS entry on screen
    this.offerSig = '';
    this.offerOpenAt = 0;  // cards and re-roll are ignored until this time (CONFIG.ui.pickGuard)
    this.offerRegion = this.region(0, 0, 0, 0, () => !!this.shown);
    this.offerC = this.add.container(0, 0).setDepth(UI_DEPTH.window).setVisible(false);   // placed by showOffer
    this.offerBg = this.add.graphics();
    this.offerTitle = this.offerText(PICK.pad + 2, 10, 19, '#ffffff', { fontStyle: 'bold' });
    this.offerMore = this.offerText(0, 14, 13, '#9ca3af').setOrigin(1, 0);
    this.offerC.add([this.offerBg, this.offerTitle, this.offerMore]);
    this.offerCards = Array.from({ length: slots }, () => this.createOfferCard());
    this.createReroll();
  }

  offerText(x, y, size, color, opts = {}) {
    return this.add.text(x, y, '', Object.assign({ fontFamily: FONT, fontSize: size + 'px', color }, opts));
  }

  // A shortcut badge, its top-left corner at (x, y).
  keyBadge(x, y, size, label = '') {
    return this.add.text(x, y, label, { fontFamily: FONT, fontSize: size + 'px', color: '#0f131a', fontStyle: 'bold', backgroundColor: '#ffd23f', padding: { x: 8, y: 2 } });
  }

  createOfferCard() {
    const { w, h, head } = PICK, c = this.add.container(0, head), bold = { fontStyle: 'bold' };
    const r = this.add.rectangle(0, 0, w, h, 0x1a2030).setOrigin(0).setStrokeStyle(2, 0x3a4252).setInteractive({ useHandCursor: true });
    const card = {
      c, r, choice: null, key: '', tip: '', g: this.add.graphics(), icon: this.add.image(w / 2, 43, '__DEFAULT'), badge: this.keyBadge(8, 8, 22),
      name: this.offerText(w / 2, 78, 16, '#ffffff', { ...bold, align: 'center', wordWrap: { width: w - 12 }, maxLines: 2 }).setOrigin(0.5, 0),
      tag: this.offerText(w / 2, 100, 14, '#7cf29a', bold).setOrigin(0.5, 0),
      sub: this.offerText(w / 2, 122, 13, '#ffffff', bold).setOrigin(0.5, 0),
      body: this.offerText(12, 148, 14, '#e5e7eb', { wordWrap: { width: w - 24 }, lineSpacing: 2, maxLines: 6 }),
    };
    this.onOfferClick(r, () => this.takeCard(card));
    r.on('pointerover', () => { r.setStrokeStyle(2, this.shown.color); this.showTip(() => card.tip); });
    r.on('pointerout', () => { r.setStrokeStyle(2, 0x3a4252); this.hideTip(); });
    c.add([r, card.g, card.icon, card.badge, card.name, card.tag, card.sub, card.body]);
    this.offerC.add(c);
    return card;
  }

  // Right-clicks pass through to GameScene when isOverUI(x, y, true) returns false for the offer region.
  onOfferClick(r, fn) {
    r.on('pointerdown', (p) => {
      if (p.leftButtonDown()) { Sfx.resume(); fn(); }
    });
  }

  // The re-roll bar under the cards, centred on its container.
  createReroll() {
    const { head, h, gap, rerollH } = PICK, w = 300, c = this.add.container(0, head + h + gap);
    const r = this.add.rectangle(-w / 2, 0, w, rerollH, 0x2a3140).setOrigin(0).setStrokeStyle(2, 0xffd23f).setInteractive({ useHandCursor: true });
    this.onOfferClick(r, () => this.rerollOffer());
    r.on('pointerover', () => { if (this.rerollOk) r.setFillStyle(0x3a4560); });
    r.on('pointerout', () => r.setFillStyle(0x2a3140));
    const t = this.offerText(-w / 2 + 54, rerollH / 2, 16, '#ffd23f', { fontStyle: 'bold' }).setOrigin(0, 0.5).setText('SORTEAR');
    const cost = this.offerText(w / 2 - 14, rerollH / 2, 16, '#ffffff', { fontStyle: 'bold' }).setOrigin(1, 0.5);
    c.add([r, this.keyBadge(-w / 2 + 8, 6, 20, REROLL_KEY), t, cost]);
    this.offerC.add(c);
    this.reroll = { c, r, t, cost };
    this.rerollOk = null;
  }

  takeCard(card) {
    if (this.time.now < this.offerOpenAt) return;
    this.holdOffer();
    this.shown.pick(this, card.choice);
  }

  rerollOffer() {
    if (this.time.now < this.offerOpenAt) return;
    this.holdOffer();
    this.gs.act({ c: 'reroll' });
  }

  // A choice is permanent, and the cards come up mid-screen while the game runs: a key or click made as they appear,
  // or twice in a row, must not take one unseen.
  holdOffer() { this.offerOpenAt = this.time.now + CONFIG.ui.pickGuard * 1000; }

  // A key press while cards show (GameScene.onKeyDown): true when it belongs to a card or the re-roll, so it does
  // nothing else. Keys no card uses keep their normal action.
  offerKey(e) {
    if (!this.shown) return false;
    const key = e.code.startsWith('Key') ? e.code.slice(3) : '';
    const card = this.offerCards.find(c => c.choice && c.key === key), reroll = this.shown.reroll && key === REROLL_KEY;
    if (!card && !reroll) return false;
    if (e.repeat) return true;
    if (card) this.takeCard(card); else this.rerollOffer();
    return true;
  }

  updateOffer() {
    if (this.gs.spectate) return;   // the bots pick their own
    const def = (this.gs.waves.betweenWaves && OFFERS.find(o => { const q = o.queue(this.me); return q && q.choices; })) || null;
    const q = def && def.queue(this.me);
    // the level and the waiting count change with every pick, so an equal offer right after one still refreshes
    const sig = def ? [def.id, this.hero.level, q.pending, ...q.choices].join() : '';
    if (sig !== this.offerSig) { this.offerSig = sig; this.showOffer(def, q); }
    if (def && def.reroll) this.updateReroll();
  }

  showOffer(def, q) {
    this.shown = def;
    this.hideTip();
    this.offerC.setVisible(!!def);
    this.placeMessages();
    if (!def) return;
    this.holdOffer();
    const { cy, head, w, h, rerollH, gap, pad } = PICK, n = q.choices.length, css = hexCss(def.color);
    const W = pad * 2 + n * w + (n - 1) * gap, H = head + h + pad + (def.reroll ? gap + rerollH : 0);
    const X = Math.round((CONFIG.VIEW_W - W) / 2), Y = Math.round(cy - H / 2);
    this.offerC.setPosition(X, Y);
    Object.assign(this.offerRegion, { x: X, y: Y, w: W, h: H });
    this.offerBg.clear();
    this.offerBg.fillStyle(0x0f131a, 0.88).fillRoundedRect(0, 0, W, H, 10);
    this.offerBg.lineStyle(2, def.color, 0.85).strokeRoundedRect(0, 0, W, H, 10);
    this.offerTitle.setText(def.title(this)).setColor(css);
    this.offerMore.setX(W - pad - 2).setText(q.pending > 1 ? 'mais ' + (q.pending - 1) + ' depois' : '');
    this.offerCards.forEach((card, i) => {
      const choice = card.choice = q.choices[i] || null;
      card.c.setVisible(!!choice);
      if (!choice) return;
      const { name, tag, sub, body, tip, icon } = def.card(this, choice);
      card.key = def.keyFor(choice, i);
      card.tip = tip;
      card.c.setX(pad + i * (w + gap));
      card.r.setStrokeStyle(2, 0x3a4252);
      card.badge.setText(card.key);
      card.name.setText(name);
      card.tag.setText(tag);
      card.sub.setText(sub).setColor(css);
      card.body.setText(body).setY(sub ? 148 : 128);
      card.g.clear();
      Icons.frame(card.g, icon, w / 2, 43, 58);
      Icons.set(card.icon, icon, 38);
    });
    this.reroll.c.setVisible(!!def.reroll).setX(W / 2);
  }

  updateReroll() {
    const picks = this.me.picks, free = picks.freeRerolls > 0, cost = picks.rerollCost(), ok = free || this.me.economy.gold >= cost, b = this.reroll;
    this.setText(b.cost, 'rerollCost', free ? 'GRÁTIS (' + picks.freeRerolls + ')' : cost + ' CR');
    if (ok === this.rerollOk && free === this.rerollFree) return;
    this.rerollOk = ok; this.rerollFree = free;
    b.r.setStrokeStyle(2, free ? 0x7cf29a : ok ? 0xffd23f : 0x3a4252).setAlpha(ok ? 1 : 0.5);
    b.t.setColor(free ? '#7cf29a' : ok ? '#ffd23f' : '#6b7280');
    b.cost.setColor(free ? '#7cf29a' : ok ? '#ffffff' : '#ef4444');
  }

  // The wave banner and the death message make room for the cards: above and below them while they show.
  placeMessages() {
    const y = this.shown ? MESSAGE_Y.cards : MESSAGE_Y.normal;
    for (const o of [this.bannerText, ...this.bannerIcons]) o.setY(y.banner);
    this.bannerSub.setY(y.sub);
    this.deathText.setY(y.death);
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
    this.noticeLines = [];   // this frame's notices
    this.noticeText = this.text(640, 64, '', 16, '#ffffff', { fontStyle: 'bold', stroke: '#000', strokeThickness: 4, align: 'center' }).setOrigin(0.5).setDepth(UI_DEPTH.window + 5).setAlpha(0);
    this.eventBg = this.add.graphics().setDepth(UI_DEPTH.content).setVisible(false);
    this.eventText = this.text(640, TOP_BAR + 18, '', 11, '#facc15', { fontStyle: 'bold', stroke: '#000', strokeThickness: 3 }).setOrigin(0.5).setDepth(UI_DEPTH.content + 1).setVisible(false);
    this.bannerText = this.text(640, MESSAGE_Y.normal.banner, '', 44, '#ffffff', { fontStyle: 'bold', stroke: '#000', strokeThickness: 6 }).setOrigin(0.5).setDepth(UI_DEPTH.window + 5).setAlpha(0);
    this.bannerSub = this.text(640, MESSAGE_Y.normal.sub, '', 18, '#e5e7eb', { stroke: '#000', strokeThickness: 4, align: 'center' }).setOrigin(0.5, 0).setDepth(UI_DEPTH.window + 5).setAlpha(0);
    this.bannerIcons = [0, 1].map(() => this.add.image(0, 0, '__DEFAULT').setDepth(UI_DEPTH.window + 5).setAlpha(0));   // left of the title
    this.hintText = this.text(640, 620, '', 14, '#ffffff', { stroke: '#000', strokeThickness: 4, align: 'center' }).setOrigin(0.5).setDepth(UI_DEPTH.window);
    this.deathText = this.text(640, MESSAGE_Y.normal.death, '', 30, '#ff6b6b', { fontStyle: 'bold', stroke: '#000', strokeThickness: 6, align: 'center' }).setOrigin(0.5).setDepth(UI_DEPTH.window);
    this.netLost = this.text(640, 380, '', 26, '#ff6b6b', { fontStyle: 'bold', stroke: '#000', strokeThickness: 6, align: 'center' }).setOrigin(0.5).setDepth(UI_DEPTH.window + 6);
    this.edgeG = this.add.graphics().setDepth(UI_DEPTH.panel - 1);
    this.edgeLabels = [0, 1, 2, 3].map(() => this.text(0, 0, '', 12, '#ff8a8a', { fontStyle: 'bold', stroke: '#000', strokeThickness: 3 }).setOrigin(0.5).setDepth(UI_DEPTH.panel - 1));
    this.mateLabels = this.gs.players.map(p => this.text(0, 0, p.name, 11, p.colorCss, { fontStyle: 'bold', stroke: '#000', strokeThickness: 3 }).setOrigin(0.5).setDepth(UI_DEPTH.panel - 1).setVisible(false));
    this.vigG = this.add.graphics().setDepth(UI_DEPTH.panel - 2);
    this.createFallen();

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
      ...(!this.gs.online ? [{ label: 'REINICIAR', fn: () => leave('LoadingScene', { party: this.gs.players.map(p => p.entry), match: this.gs.match, spectate: this.gs.spectate }), opts: { size: 12, depth, tip: () => 'Recomeçar esta partida com os mesmos mechs e bots' } }] : []),
      { label: 'WIKI', fn: () => this.openWiki(), opts: { size: 12, depth, tip: () => 'Mechs, habilidades, módulos, Kaijus, chefes e defesas' } },
      { label: 'SAIR', fn: () => leave('LoadingScene', { target: 'MenuScene', title: 'MENU PRINCIPAL', status: 'ENCERRANDO PARTIDA...' }), opts: { size: 12, depth, color: 0x5a2a2a, hover: 0x7a3a3a, stroke: 0xff6060 } },
    ];
    const aw = 148, ah = 36, agap = 12, ax0 = 640 - (aw * actions.length + agap * (actions.length - 1)) / 2;
    actions.forEach((a, i) => {
      const b = this.button(ax0 + i * (aw + agap), 514, aw, ah, a.label, a.fn, a.opts);
      this.pauseLayer.add([b.bg, b.txt]);
    });

    // Row 2: Quick settings strip & Row 3: Audio volume controls (SFX, Music, Ambient)
    const sw = 148, sh = 28, sgap = 12, sx0 = 640 - (sw * 3 + sgap * 2) / 2, sy = 560, vy = 594;
    const menuAudio = { mute: [sx0, sy], sfxVol: [sx0, vy], musicVol: [sx0 + (sw + sgap), vy], ambientVol: [sx0 + (sw + sgap) * 2, vy] };
    for (const def of this.audioButtons()) {
      const [x, y] = menuAudio[def.key];
      const b = this.button(x, y, sw, sh, '', def.onClick, { size: 10, depth, tip: def.tip });
      (this.audioBtns[def.key] ||= []).push(b);
      this.pauseLayer.add([b.bg, b.txt]);
    }
    this.shakeBtn = this.button(sx0 + (sw + sgap), sy, sw, sh, '', () => { Settings.toggle('shake'); this.refreshToggles(); }, { size: 10, depth, tip: () => 'Tremor de tela ligado/desligado' });
    const keys = this.button(sx0 + (sw + sgap) * 2, sy, sw, sh, 'CONTROLES PADRÃO', () => this.controlsUI.reset(), { size: 10, depth, tip: () => 'Restaurar controles padrão' });
    this.pauseLayer.add([this.shakeBtn.bg, this.shakeBtn.txt, keys.bg, keys.txt]);
    this.region(0, 0, 1280, 720, () => this.overlayOpen());
    this.refreshToggles();
  }

  overlayOpen() { return this.menuOpen; }

  // One row per dead teammate, from their death to their return. Drawing only: clicks go through it to the world.
  createFallen() {
    const F = CONFIG.ui.fallen;
    this.fallenG = this.add.graphics().setDepth(UI_DEPTH.panel);
    this.fallenBottom = 0;       // screen y where the rows end, 0 without any
    this.fallenRows = this.gs.players.map(p => {
      const row = {
        name: this.text(F.x + F.pad, 0, '', F.size, p.colorCss, { fontStyle: 'bold' }).setOrigin(0, 0.5).setVisible(false),
        time: this.text(F.x + F.w - F.pad, 0, 'volta em 000s', F.size, '#ffffff', { fontStyle: 'bold' }).setOrigin(1, 0.5).setVisible(false),
      };
      this.fitLine(row.name, p.name, F.w - F.pad * 2 - F.textGap - row.time.width);
      return row;
    });
  }

  // Sets one line of text, cut with an ellipsis where it would pass maxW px.
  fitLine(obj, str, maxW) {
    obj.setText(str);
    for (let n = str.length - 1; n > 0 && obj.width > maxW; n--) obj.setText(str.slice(0, n).trimEnd() + '…');
  }

  updateFallen() {
    const F = CONFIG.ui.fallen, gs = this.gs;
    const dead = gs.ended ? [] : gs.players.filter(p => p !== this.me && !p.hero.alive);
    for (const p of dead) this.setText(this.fallenRows[p.id].time, 'fallen' + p.id, 'volta em ' + Math.max(0, Math.ceil(p.hero.respawnT)) + 's');
    const ids = dead.map(p => p.id).join();
    if (this.cache.fallen === ids) return;
    this.cache.fallen = ids;
    const g = this.fallenG.clear();
    for (const r of this.fallenRows) { r.name.setVisible(false); r.time.setVisible(false); }
    dead.forEach((p, i) => {
      const y = F.y + i * (F.rowH + F.gap), r = this.fallenRows[p.id];
      g.fillStyle(F.fill, F.alpha); g.fillRoundedRect(F.x, y, F.w, F.rowH, F.radius);
      g.lineStyle(F.border, p.color, F.borderAlpha); g.strokeRoundedRect(F.x, y, F.w, F.rowH, F.radius);
      r.name.setY(y + F.rowH / 2).setVisible(true);
      r.time.setY(y + F.rowH / 2).setVisible(true);
    });
    this.fallenBottom = dead.length ? F.y + dead.length * (F.rowH + F.gap) : 0;
  }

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

  // One message at a time, but those of the same frame (a skipped wave's credits, its event, the passive) stack as lines.
  notice(msg, dur = 2200) {
    if (!this.noticeLines.includes(msg)) this.noticeLines.push(msg);
    this.noticeText.setText(this.noticeLines.join('\n')).setAlpha(1);
    this.tweens.killTweensOf(this.noticeText);
    this.tweens.add({ targets: this.noticeText, alpha: 0, delay: dur, duration: 500 });
  }

  banner(title, sub, color = '#ffffff', dur = 1600, icons = []) {
    this.bannerText.setText(title).setColor(color).setAlpha(1).setScale(1.4);
    this.bannerSub.setText(sub || '').setAlpha(1);
    this.tweens.killTweensOf([this.bannerText, this.bannerSub, ...this.bannerIcons]);
    this.bannerIcons.forEach((img, i) => {
      img.setAlpha(icons[i] ? 1 : 0);
      if (icons[i]) Icons.set(img, icons[i], 46).setPosition(640 - this.bannerText.width / 2 - 36 - i * 54, this.bannerText.y);
    });
    this.tweens.add({ targets: this.bannerText, scale: 1, duration: 250, ease: 'Back.easeOut' });
    this.tweens.add({ targets: [this.bannerText, this.bannerSub, ...this.bannerIcons.slice(0, icons.length)], alpha: 0, delay: dur, duration: 500 });
  }

  createTooltip() {
    this.tipBg = this.add.graphics().setDepth(UI_DEPTH.tooltip).setVisible(false);
    this.tipText = this.add.text(0, 0, '', { fontFamily: FONT, fontSize: '12px', color: '#ffffff', lineSpacing: 3, wordWrap: { width: CONFIG.ui.tipW } }).setDepth(UI_DEPTH.tooltip + 1).setVisible(false);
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

  // Up and right of the cursor; left of it or below it where that side has no room. Always whole on screen.
  positionTip() {
    const p = this.input.activePointer, px = Resolution.pointerX(p), py = Resolution.pointerY(p);
    const w = this.tipText.width + 16, h = this.tipText.height + 12;
    let x = px + 16, y = py - h - 10;
    if (x + w > 1276) x = px - w - 10;
    if (y < TOP_BAR + 4) y = py + 20;
    x = Math.max(4, x);
    if (y + h > PANEL_BOTTOM) y = PANEL_BOTTOM - h;
    this.tipBg.clear();
    this.tipBg.fillStyle(0x0b0e14, 0.95); this.tipBg.fillRoundedRect(x, y, w, h, 6);
    this.tipBg.lineStyle(1.5, 0x6b7280, 1); this.tipBg.strokeRoundedRect(x, y, w, h, 6);
    this.tipText.setPosition(x + 8, y + 6);
  }

  // ------------------------------------------------------------------ per-frame
  update(time, delta) {
    this.noticeLines = [];   // the next frame's notices replace these
    const dt = Math.min(delta / 1000, 0.05);
    const gs = this.gs, h = this.hero, wv = gs.waves;
    if (!gs.sys.isActive() && !gs.ended) return;
    // A world tooltip left open under the pause overlay would sit above its dim (tooltip depth > pause layer).
    const covered = this.overlayOpen();
    if (covered !== this.cache.paused) { this.cache.paused = covered; if (covered) this.hideTip(); }

    // top bar
    this.setText(this.clockText, 'clock', MatchStats.clock(gs.stats.time));   // online: the room's time (NetWorld)
    this.setText(this.goldText, 'gold', String(this.me.economy.gold));
    this.updateOffer();
    this.refreshVictoryModal();
    const rate = this.me.economy.rate;
    this.setText(this.rateText, 'rate', '+' + (Number.isInteger(rate) ? rate : rate.toFixed(1)) + '/s');
    this.setText(this.waveText, 'wave', 'Onda ' + wv.wave + (wv.endless ? ' ∞' : ''));
    const finalNext = wv.next && wv.next.n === CONFIG.waves.finalWave;
    this.setText(this.nextText, 'next', wv.betweenWaves
      ? (finalNext ? 'Onda final' : 'Onda ' + wv.next.n) + ' em ' + Math.max(0, Math.ceil(wv.nextIn)) + 's'
        + (finalNext ? '  CHEFE FINAL' : wv.next.bossList.length ? '  CHEFE' : '')
      : 'Limpe a onda!');
    this.updateWaveFx();
    const ev = gs.mapEvents && gs.mapEvents.current();
    this.eventBg.setVisible(!!ev); this.eventText.setVisible(!!ev);
    if (ev) {
      const def = CONFIG.events[ev.type];
      const detail = ev.type === 'supply' ? ` (${Math.round(ev.prog * 100)}% · ${Math.max(0, Math.ceil(ev.left))}s)` : ev.type === 'carrier' ? ' — Abata antes que fuja!' : ' — Proteja nesta onda!';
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
    kb.fillStyle(0x000000, 0.6); kb.fillRect(KEEP_BAR.x, 6, KEEP_BAR.w, 12);
    if (k.invulnerable) {
      kb.fillStyle(0x3b82f6, 0.7); kb.fillRect(KEEP_BAR.x, 6, KEEP_BAR.w, 12);
    } else {
      const kf = Math.max(0, k.hp / k.maxHp);
      kb.fillStyle(kf > 0.5 ? 0x22c55e : kf > 0.25 ? 0xeab308 : 0xef4444, 1); kb.fillRect(KEEP_BAR.x, 6, KEEP_BAR.w * kf, 12);
    }
    kb.lineStyle(1, 0x6b7280, 1); kb.strokeRect(KEEP_BAR.x, 6, KEEP_BAR.w, 12);
    this.setText(this.keepHpText, 'khp', k.invulnerable
      ? 'PROTEGIDA · ' + towersAlive + '/' + gs.towers.length + ' baterias'
      : Math.ceil(k.hp) + ' / ' + k.maxHp + ' · Nv ' + k.level);
    if (gs.spectate) this.updateSpeed(); else this.updateBuildRow();

    if (gs.online) this.updateNet();
    this.drawHeroPanel(dt);
    this.drawMinimap(dt);
    this.updateSelection();
    this.syncUpgradeChips();

    // hints
    let hint = '';
    if (gs.build.placing) {
      const d = CONFIG.buildings[gs.build.placing];
      hint = 'Posicionando ' + d.name + ' (' + this.buildCostLabel(gs.build.placing) + ') — clique esquerdo posiciona. Direito / Esc cancela.';
      if (gs.build.ghostReason) hint += '\n' + gs.build.ghostReason;
    } else if (gs.spectate) hint = 'ASSISTINDO  ' + this.me.name + ' · ' + h.def.name;
    else if (gs.cursorMode === 'attack') hint = 'ATAQUE-MOVER: clique esquerdo no destino (direito / Esc cancela)';
    else if (h.aiming) hint = h.skillDefs[h.aiming].name.toUpperCase() + ': clique esquerdo para usar (direito / Esc cancela)';
    this.setText(this.hintText, 'hint', hint);

    // death
    if (!h.alive && !gs.ended) this.setText(this.deathText, 'death', 'MECH ABATIDO\nRetorno em ' + Math.ceil(h.respawnT) + 's');
    else this.setText(this.deathText, 'death', '');
    this.updateFallen();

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

  // The row's prices and states: the next Base level, each building with this gold and the MAX toggle.
  updateBuildRow() {
    const gs = this.gs, k = gs.keep, n = k.next, open = k.canUpgrade;
    this.setText(this.keepBtn.txt, 'keepbtn', 'BASE\nNv ' + k.level);
    this.setText(this.keepCostT, 'keepcost', open ? n.cost + ' CR' : 'ONDA ' + k.unlockWave);
    this.keepCostT.setColor(open ? (this.me.economy.canAfford(n.cost) ? '#ffd23f' : '#ef4444') : '#9ca3af');
    if (this.keepOpen !== open) {   // greyed while the next level is wave-locked
      this.keepOpen = open;
      this.keepBtn.setColor(open ? 0x4a3a10 : 0x2a3140);
      this.keepBtn.bg.setStrokeStyle(2, open ? 0xffd23f : 0x4b5563);
    }
    if (this.cache.buildGoldVal !== this.me.economy.gold || this.cache.buildMax !== BuildSystem.maxBuild(this.me)) {
      this.cache.buildGoldVal = this.me.economy.gold;
      this.cache.buildMax = BuildSystem.maxBuild(this.me);
      BUILD_TYPES.forEach(t => this.refreshBuildCard(t));
    }
    if (this.cache.placing !== gs.build.placing) { this.cache.placing = gs.build.placing; this.refreshBuildButtons(); }
  }

  // ------------------------------------------------------------------ upgrade chips
  // Small buttons above each buildable structure's HP bar, used without selecting it first: the next level, then at
  // level 3 the two specializations (A | B, hover for what each does) until one is chosen. Hidden when there is nothing
  // to buy or choose, while the world is frozen, or when they would sit over another HUD region.
  chipFor(b) {
    let chip = this.chips.get(b);
    if (chip) return chip;
    const up = this.chipPart(74, 18, 0xffd23f, () => this.chipTip(b), () => this.upgradeStructure(b));
    const [a, z] = ['a', 'b'].map(k => {
      const stroke = b.def.specs && b.def.specs[k] ? b.def.specs[k].color : 0xffd23f;
      const part = this.chipPart(30, 22, stroke, () => this.specTip(b, k), () => this.chooseSpec(b, k));
      part.txt.setText(k.toUpperCase()).setFontSize(14).setColor('#ffffff');
      return part;
    });
    chip = { up, specs: [a, z], parts: [up, a, z] };
    this.chips.set(b, chip);
    return chip;
  }

  chipPart(w, h, stroke, tip, onClick) {
    const bg = this.add.rectangle(0, 0, w, h, 0x0b0e14, 0.92).setStrokeStyle(2, stroke)
      .setDepth(UI_DEPTH.content).setInteractive({ useHandCursor: true });
    const txt = this.add.text(0, 0, '', { fontFamily: FONT, fontSize: '10px', color: '#ffd23f', fontStyle: 'bold' })
      .setOrigin(0.5).setDepth(UI_DEPTH.content + 1);
    bg.on('pointerover', () => { bg.setFillStyle(0x3b4557, 0.95); this.showTip(tip); });
    bg.on('pointerout', () => { bg.setFillStyle(0x0b0e14, 0.92); this.hideTip(); });
    bg.on('pointerdown', (p) => {
      if (!p.leftButtonDown()) return;
      Sfx.resume(); Sfx.play('click');
      onClick();
      this.syncUpgradeChips();
    });
    return { bg, txt, place(x, y, vis) { bg.setPosition(x, y).setVisible(vis); txt.setPosition(x, y).setVisible(vis); } };
  }

  chipTip(b) { return b.upgradeCost() == null ? '' : this.upgradeTip(b); }

  syncUpgradeChips() {
    const gs = this.gs;
    if (gs.spectate) return;
    const world = !this.overlayOpen() && !gs.modalOpen() && !gs.ended && !gs.build.placing && !this.hero.aiming;
    const seen = this.chipSeen || (this.chipSeen = new Set());
    seen.clear();
    for (const b of gs.buildings) {
      if (!b.alive) continue;
      seen.add(b);
      const chip = this.chipFor(b);
      const cost = b.upgradeCost();
      const { x: sx, y: sy } = gs.toScreen(b.x, headY(b) - CONFIG.ui.chipLift);
      const vis = world && sx > 30 && sx < 1250 && sy > TOP_BAR + 10 && sy < HERO_PANEL.y - 10 && !this.overStaticUI(sx, sy);
      chip.up.place(sx, sy, vis && cost != null);
      chip.specs.forEach((part, i) => part.place(sx + (i ? 18 : -18), sy, vis && b.needsSpec));
      if (!vis || cost == null) continue;
      const poor = !this.me.economy.canAfford(cost), { bg, txt } = chip.up;
      // The label is cached on the chip itself: its Text is new per building, so the scene-wide text cache would
      // reuse a stale value when a building is sold and another is raised on the same tile.
      const label = 'NV+ ' + cost + ' CR';
      if (chip.label !== label) { chip.label = label; txt.setText(label); }
      bg.setStrokeStyle(2, poor ? 0xef4444 : 0xffd23f);
      txt.setColor(poor ? '#ef4444' : '#ffd23f');
    }
    for (const [b, chip] of this.chips) {
      if (seen.has(b)) continue;
      for (const { bg, txt } of chip.parts) { bg.destroy(); txt.destroy(); }
      this.chips.delete(b);
    }
  }

  drawHeroPanel(dt) {
    const h = this.hero, Y = HERO_PANEL.y;
    const g = this.barsG;
    g.clear();
    const bx = this.heroX + HERO_BARS.inset, bw = HERO_BARS.w;
    g.fillStyle(0x000000, 0.6); g.fillRect(bx, Y + 8, bw, 14);
    const heal = h.alive && h.baseHealing;   // recovering faster at the Base: a pulsing outline and the rate beside the HP
    g.fillStyle(0x22c55e, 1); g.fillRect(bx, Y + 8, bw * Math.max(0, h.hp / h.maxHp), 14);
    if (heal) { const V = CONFIG.view.baseHeal; g.lineStyle(2, V.bar.color, this.gs.pulse(V.pulse, V.bar.dim)); g.strokeRect(bx, Y + 8, bw, 14); }
    const asc = this.me.ascension, maxed = SKILL_KEYS.every(k => asc.tier(k) >= CONFIG.heroCommon.ascensionMax);
    const every = CONFIG.heroCommon.ascensionEvery, into = maxed ? every : h.level % every;   // levels since the last ascension
    g.fillStyle(0x000000, 0.6); g.fillRect(bx, Y + 26, bw, 8);
    g.fillStyle(0xa855f7, 1); g.fillRect(bx, Y + 26, bw * into / every, 8);
    this.setText(this.hpText, 'hp', Math.ceil(h.hp) + ' / ' + h.maxHp + (heal ? '  +' + Math.round(h.regenRate) + '/s BASE' : ''));
    this.setText(this.ascText, 'asc', maxed ? 'Habilidades no máximo' : 'Aprimoramento no Nv ' + (h.level - into + every));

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
      this.setText(u.autoT, 'auto' + k, native ? (h.flying ? 'VOO' : '') : (h.netSkillLabels ? (h.netSkillLabels[SKILL_KEYS.indexOf(k)] || '') : h.kit.skillLabel(k)));
      u.autoT.setColor('#fde68a');
      this.setText(u.nameT, 'nm' + k, native ? def.name.split(' ')[0] : (tier >= CONFIG.heroCommon.ascensionMax ? def.tierName : def.name).split(' ')[0]);
    }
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
    return CONFIG.map.spawns.map((s, i) => i).filter(i => (wv.betweenWaves && wv.nextIn < 8) || wv.queues[i].items.length > 0);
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

  // Moves an edge arrow along its edge until it clears the dead teammates' rows and the ones already placed, and records it.
  spreadEdge(edge, placed) {
    const F = CONFIG.ui.fallen, m = EDGE_MARK.boss.r + 4;
    if (edge.y < this.fallenBottom + m && edge.x < F.x + F.w + m) {
      if (edge.side) edge.y = this.fallenBottom + m; else edge.x = F.x + F.w + m;
    }
    while (placed.some(q => Math.hypot(q.x - edge.x, q.y - edge.y) < EDGE.spread)) {
      if (edge.side) edge.y += EDGE.spread; else edge.x += EDGE.spread * 1.7;
    }
    placed.push(edge);
  }

  // Where the line from the playfield centre to screen point (sx, sy) leaves the EDGE rect, with the angle `a` toward
  // the point; null when the point is inside it (on screen).
  edgePoint(sx, sy) {
    const minX = EDGE.x, maxX = CONFIG.VIEW_W - EDGE.x, minY = TOP_BAR + EDGE.top, maxY = HERO_PANEL.y - EDGE.bottom;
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
