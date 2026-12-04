// Hero select + skill picks in one screen: heroes on the left, the selected hero's nine skills on
// the right. Pick CONFIG.heroCommon.skillPicks skills (bound to SKILL_KEYS in order) and start.

const LOADOUT_KEY = 'cd_loadouts';   // localStorage: last picks per hero

// Menu grid: the hero rows on the left and the 3×3 skill cards share the card height and row pitch.
const MENU = {
  top: 128, pitch: 162, cardH: 148, rows: 3,
  heroX: 36, heroW: 304, skillX: 380, skillW: 272, skillGap: 284,
  dividerX: 358, pad: 32,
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
    this.cameras.main.setBackgroundColor('#0f1a12');
    this.input.mouse.disableContextMenu();
    this.simModal = null;
    this.simState = null;
    this.simHandled = false;
    this.simStarting = false;
    this.lastMeta = null;
    this.skillGrid = null;
    this.controlsModal = null;
    this.bindingAction = null;
    this.controlsRows = null;
    this.controlsError = '';
    this.controlsMsg = null;
    const bg = this.add.graphics();
    bg.fillStyle(0x86754f, 0.18);
    // Divider between the hero column and the skill grid, spanning the card band plus its padding.
    const gridBottom = MENU.top + (MENU.rows - 1) * MENU.pitch + MENU.cardH;
    bg.fillRect(MENU.dividerX, MENU.top - MENU.pad, 2, gridBottom - MENU.top + MENU.pad * 2);
    bg.fillRect(0, 636, 1280, 84);     // bottom button bar

    this.input.keyboard.on('keydown-ENTER', () => { if (this.simModal || this.controlsModal) return; this.startGame(); });
    this.input.keyboard.on('keydown', (e) => this.onControlsKey(e));

    // Last saved sweep (IndexedDB) + the remembered file handle: both async, the button starts disabled.
    SimStore.loadLastMeta().then((m) => { this.lastMeta = m || null; this.refreshLastSim(); }).catch(() => { });
    SimStore.initHandle();
    this.buildMenu();
  }

  update() {
    if (this.simState === 'progress') this.refreshProgress();
    if (SimSession.done && !this.simHandled && this.simState === 'progress') {
      this.simHandled = true;
      if (SimSession.error) this.showSimError(SimSession.error);
      else if (SimSession.result) window.location.href = 'sim-report.html';
      else this.closeSim();
    }
  }

  layer() { return this.add.container(0, 0); }

  btn(layer, x, y, w, h, label, fn, color = 0x1f2937, stroke = 0x4b5563, size = 15) {
    const r = this.add.rectangle(x, y, w, h, color).setOrigin(0).setStrokeStyle(2, stroke).setInteractive({ useHandCursor: true });
    const t = this.add.text(x + w / 2, y + h / 2, label, { fontFamily: FONT, fontSize: size + 'px', color: '#ffffff', fontStyle: 'bold' }).setOrigin(0.5);
    r.on('pointerover', () => r.setFillStyle(Phaser.Display.Color.ValueToColor(color).lighten(12).color));
    r.on('pointerout', () => r.setFillStyle(color));
    r.on('pointerdown', () => { Sfx.resume(); Sfx.play('click'); fn(); });
    layer.add([r, t]);
    return { r, t };
  }

  // ---------------------------------------------------------------- hero + skill select
  buildMenu() {
    const L = this.layer();
    this.heroCards = {};
    this.heroPicksText = {};
    Object.keys(CONFIG.heroes).forEach((key, i) => this.makeHeroRow(L, key, MENU.heroX, MENU.top + i * MENU.pitch));

    let best = 0;
    try { best = parseInt(localStorage.getItem(CONFIG.score.bestKey) || '0', 10) || 0; } catch (e) { /* ignore */ }
    L.add(this.add.text(1220, 42, 'BEST SCORE  ' + best, { fontFamily: FONT, fontSize: '15px', color: '#ffd23f', fontStyle: 'bold' }).setOrigin(1, 0.5));

    // Six equal buttons along the bottom.
    const bw = 150, bh = 36, gap = 10, y = 652;
    const x0 = (CONFIG.VIEW_W - (bw * 6 + gap * 5)) / 2;
    const bx = (i) => x0 + i * (bw + gap);
    this.btn(L, bx(0), y, bw, bh, 'MAP EDITOR', () => this.scene.start('MapEditorScene'), 0x1f2937, 0x4b5563, 13);
    this.btn(L, bx(1), y, bw, bh, 'CONTROLS', () => this.openControls(), 0x1f2937, 0x4b5563, 13);
    this.lastBtn = this.btn(L, bx(2), y, bw, bh, 'LAST SIM', () => this.openLastSim(), 0x141a22, 0x374151, 13);
    this.btn(L, bx(3), y, bw, bh, 'RUN SIM', () => this.openSim(), 0x3a2f0a, 0xffd23f, 13);
    this.btn(L, bx(4), y, bw, bh, 'RANDOM SKILLS', () => this.randomizeSkills(), 0x3a2f0a, 0xffd23f, 13);
    this.startBtn = this.btn(L, bx(5), y, bw, bh, 'START', () => this.startGame(), 0x7a2a2a, 0xff6060, 13);

    this.skillGrid = this.add.container(0, 0);
    L.add(this.skillGrid);
    this.buildSkills();
    this.refreshLastSim();
    this.refreshHeroes();
  }

  buildSkills() {
    if (!this.skillGrid) return;
    this.skillGrid.removeAll(true);
    this.skillCards = {};
    const hero = this.choice.hero;
    Object.keys(CONFIG.skills[hero]).forEach((id, i) => this.makeSkillCard(this.skillGrid, hero, id, MENU.skillX + (i % 3) * MENU.skillGap, MENU.top + Math.floor(i / 3) * MENU.pitch));
    this.refreshSkills();
  }

  randomizeSkills() {
    const hero = this.choice.hero, n = CONFIG.heroCommon.skillPicks;
    this.choice.skills[hero] = Phaser.Utils.Array.Shuffle(Object.keys(CONFIG.skills[hero])).slice(0, n);
    Sfx.play('click');
    this.refreshSkills();
  }

  // ---------------------------------------------------------------- last sim
  refreshLastSim() {
    if (!this.lastBtn || !this.lastBtn.t.active) return;
    const on = !!this.lastMeta;
    this.lastBtn.r.setAlpha(on ? 1 : 0.55);
    this.lastBtn.t.setAlpha(on ? 1 : 0.55);
    this.lastBtn.t.setColor(on ? '#ffffff' : '#6b7280');
    if (on) this.lastBtn.r.setInteractive({ useHandCursor: true });
    else this.lastBtn.r.disableInteractive();
  }

  openLastSim() {
    if (!this.lastMeta) { Sfx.play('error'); return; }
    window.location.href = 'sim-report.html';
  }

  // Saved-sweep timestamp, shared by the button and the picker warning.
  simWhen(meta) {
    const ms = meta && (meta.savedAt || Date.parse(meta.generated));
    return ms ? new Date(ms).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';
  }

  // ---------------------------------------------------------------- sim modal
  openSim() {
    if (this.simModal || SimSession.active) return;
    let saved = null;
    try { saved = localStorage.getItem(CONFIG.sim.presetKey); } catch (e) { /* ignore */ }
    this.simChoice = SimSession.presetKeyOf(saved);
    this.simHandled = false; this.simStarting = false;
    this.showSimPicker();
  }

  // Dim the still-visible menu and draw the card every state shares. Rebuilt on each state change.
  simShell() {
    if (this.simModal) { this.simModal.destroy(); this.simModal = null; }
    const L = this.simModal = this.layer().setDepth(1000);
    const back = this.add.rectangle(0, 0, 1280, 720, 0x000000, 0.72).setOrigin(0).setInteractive();
    back.on('pointerdown', () => { if (this.simState === 'picker' || this.simState === 'error') this.closeSim(); });
    L.add(back);
    L.add(this.add.rectangle(640, 360, 600, 460, 0x0f141c, 0.98).setStrokeStyle(2, 0xffd23f));
    return L;
  }

  showSimPicker() {
    this.simState = 'picker';
    const L = this.simShell();
    L.add(this.add.text(640, 168, 'RUN BALANCE SIM', { fontFamily: FONT, fontSize: '26px', color: '#ffd23f', fontStyle: 'bold' }).setOrigin(0.5));
    L.add(this.add.text(640, 198, 'A bot plays every hero · loadout · strategy in a fresh sweep. Results replace the last saved report.',
      { fontFamily: FONT, fontSize: '13px', color: '#9ca3af' }).setOrigin(0.5));

    this.simPresetBtns = {};
    Object.keys(CONFIG.sim.presets).forEach((key, i) => {
      const p = CONFIG.sim.presets[key], y = 232 + i * 66;
      const b = this.btn(L, 400, y, 480, 54, `${p.label.toUpperCase()}  ·  ${this.simRuns(key)} runs  ·  ${p.estimate}`, () => this.simPick(key), 0x1f2937, 0x4b5563, 15);
      this.simPresetBtns[key] = b;
    });
    this.simDetail = this.add.text(640, 430, '', { fontFamily: FONT, fontSize: '13px', color: '#cbd5e1' }).setOrigin(0.5);
    L.add(this.simDetail);
    const savedText = this.lastMeta
      ? `This replaces the saved ${this.lastSimName()} report. Cancel keeps it.`
      : 'No saved report yet — this run becomes LAST SIM.';
    L.add(this.add.text(640, 455, savedText, { fontFamily: FONT, fontSize: '12px', color: this.lastMeta ? '#fbbf24' : '#9ca3af', wordWrap: { width: 520 }, align: 'center' }).setOrigin(0.5));

    this.btn(L, 400, 500, 220, 50, 'START', () => this.simStart(), 0x7a2a2a, 0xff6060, 20);
    this.btn(L, 660, 500, 220, 50, 'CANCEL', () => this.closeSim(), 0x1f2937, 0x4b5563, 18);
    this.refreshPreset();
  }

  simRuns(key) { return SimSession.runsFor(key); }
  lastSimName() {
    const p = this.lastMeta && CONFIG.sim.presets[this.lastMeta.preset];
    const when = this.simWhen(this.lastMeta);
    return (p ? p.label : 'sim') + (when ? ' · ' + when : '');
  }

  simPick(key) {
    if (!CONFIG.sim.presets[key]) return;
    this.simChoice = key;
    try { localStorage.setItem(CONFIG.sim.presetKey, key); } catch (e) { /* ignore */ }
    this.refreshPreset();
  }

  refreshPreset() {
    if (!this.simPresetBtns) return;
    for (const key in this.simPresetBtns) {
      const b = this.simPresetBtns[key], on = key === this.simChoice;
      b.r.setStrokeStyle(3, on ? 0xffd23f : 0x4b5563);
      b.r.setFillStyle(on ? 0x2a2210 : 0x1f2937);
      b.t.setColor(on ? '#ffd23f' : '#ffffff');
    }
    const p = CONFIG.sim.presets[this.simChoice];
    this.simDetail.setText(`${p.seeds} seeds · wave ${p.waveCap} cap · ${this.simRuns(this.simChoice)} runs · ${p.estimate} on one visible tab`);
  }

  async simStart() {
    if (this.simStarting) return;
    this.simStarting = true;
    // The stored handle loads async from IndexedDB: wait for it so the picker does not re-open.
    if (!SimStore.handle) await SimStore.initHandle();
    // First run: ask for .verify/last-sim.json while the click still counts as a user gesture. Cancel = browser only.
    // Later runs reuse the handle but must re-request permission here, while the gesture is still live.
    const pickP = (window.showSaveFilePicker && !SimStore.handle) ? SimStore.pickHandle() : null;
    const permP = (!pickP && SimStore.handle && SimStore.handle.requestPermission)
      ? SimStore.handle.requestPermission({ mode: 'readwrite' }).catch(() => null) : null;
    if (pickP) await pickP;
    if (permP) await permP;
    if (!this.simStarting) return;   // the modal was cancelled while the picker or permission prompt was open
    try { localStorage.setItem(CONFIG.sim.presetKey, this.simChoice); } catch (e) { /* ignore */ }
    this.simHandled = false;
    this.showSimProgress();
    SimSession.start(this.simChoice, { keepScene: true, menuScene: this });
  }

  showSimProgress() {
    this.simState = 'progress';
    const L = this.simShell();
    L.add(this.add.text(640, 168, 'SIMULATING BALANCE SWEEP', { fontFamily: FONT, fontSize: '24px', color: '#ffd23f', fontStyle: 'bold' }).setOrigin(0.5));
    this.simRefs = {};
    this.simRefs.run = this.add.text(640, 212, '', { fontFamily: FONT, fontSize: '22px', color: '#ffffff', fontStyle: 'bold' }).setOrigin(0.5);
    this.simRefs.job = this.add.text(640, 250, '', { fontFamily: FONT, fontSize: '15px', color: '#cbd5e1' }).setOrigin(0.5);
    this.simRefs.wave = this.add.text(640, 276, '', { fontFamily: FONT, fontSize: '14px', color: '#9ca3af' }).setOrigin(0.5);
    this.simRefs.elapsed = this.add.text(470, 312, '', { fontFamily: FONT, fontSize: '13px', color: '#9ca3af' }).setOrigin(0.5);
    this.simRefs.eta = this.add.text(810, 312, '', { fontFamily: FONT, fontSize: '13px', color: '#9ca3af' }).setOrigin(0.5);
    L.add([this.simRefs.run, this.simRefs.job, this.simRefs.wave, this.simRefs.elapsed, this.simRefs.eta]);
    this.simRefs.warn = this.add.text(640, 350, 'Keep this window visible — browsers pause hidden tabs, and the sim pauses with them.',
      { fontFamily: FONT, fontSize: '12px', color: '#fbbf24', wordWrap: { width: 520 }, align: 'center' }).setOrigin(0.5);
    L.add(this.simRefs.warn);
    L.add(this.add.rectangle(390, 400, 500, 14, 0x1f2937).setOrigin(0));
    this.simBarFill = this.add.rectangle(390, 400, 1, 14, 0xffd23f).setOrigin(0);
    L.add(this.simBarFill);
    this.simRefs.pct = this.add.text(640, 426, '', { fontFamily: FONT, fontSize: '12px', color: '#9ca3af' }).setOrigin(0.5);
    L.add(this.simRefs.pct);
    this.simCancelBtn = this.btn(L, 520, 486, 240, 46, 'CANCEL', () => this.simCancel(), 0x3f1d1d, 0xff6060, 16);
    this.refreshProgress();
  }

  simCancel() {
    if (!SimSession.active) return;
    if (SimSession.cancelArmed) {
      SimSession.requestCancel();
      this.simCancelBtn.t.setText('CANCELLING…');
      this.simCancelBtn.r.disableInteractive();
    } else {
      SimSession.armCancel();
      this.simRefreshCancel();
    }
  }

  simRefreshCancel() {
    if (!this.simCancelBtn) return;
    if (SimSession.cancelArmed && !SimSession.cancelled) {
      this.simCancelBtn.t.setText('CONFIRM CANCEL');
      this.simCancelBtn.r.setStrokeStyle(2, 0xffd23f);
      return;
    }
    if (SimSession.cancelled) {
      this.simCancelBtn.t.setText('CANCELLING…');
      this.simCancelBtn.r.disableInteractive();
      return;
    }
    if (SimSession.active && SimSession.jobs.length && SimSession.runs.length >= SimSession.jobs.length) {
      this.simCancelBtn.t.setText('SAVING…');
      this.simCancelBtn.r.disableInteractive();
      return;
    }
    this.simCancelBtn.t.setText('CANCEL');
    this.simCancelBtn.r.setStrokeStyle(2, 0xff6060);
  }

  refreshProgress() {
    if (!this.simRefs) return;
    const p = SimSession.progress(), fmt = (s) => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');
    const saving = p.finished >= p.total && p.total > 0;
    this.simRefs.run.setText(saving ? 'REPORT COMPLETE' : `RUN ${Math.max(1, p.index)} / ${p.total}`);
    const j = p.job;
    this.simRefs.job.setText(saving ? 'Building the report and saving it…'
      : j ? `${CONFIG.heroes[j.hero] ? CONFIG.heroes[j.hero].name : j.hero} · ${j.loadout} · ${CONFIG.sim.strategies[j.strategy] ? CONFIG.sim.strategies[j.strategy].label : j.strategy} · seed ${j.seed}` : 'Starting…');
    this.simRefs.wave.setText(saving ? '' : `Wave ${p.wave || 1}`);
    this.simRefs.elapsed.setText('ELAPSED ' + fmt(p.elapsed));
    this.simRefs.eta.setText(saving ? '' : p.eta == null ? 'ETA estimating…' : 'ETA ' + fmt(p.eta));
    this.simRefs.pct.setText(`${p.finished} / ${p.total} runs`);
    const frac = p.total ? p.finished / p.total : 0;
    this.simBarFill.setDisplaySize(Math.max(1, 500 * frac), 14);
    this.simRefreshCancel();
  }

  showSimError(msg) {
    this.simState = 'error';
    const L = this.simShell();
    L.add(this.add.text(640, 180, 'SIMULATION FAILED', { fontFamily: FONT, fontSize: '24px', color: '#ff6060', fontStyle: 'bold' }).setOrigin(0.5));
    L.add(this.add.text(640, 260, msg, { fontFamily: FONT, fontSize: '13px', color: '#fca5a5', wordWrap: { width: 520 }, align: 'center' }).setOrigin(0.5));
    L.add(this.add.text(640, 440, 'The previous saved report was kept.', { fontFamily: FONT, fontSize: '13px', color: '#9ca3af' }).setOrigin(0.5));
    this.btn(L, 540, 490, 200, 46, 'BACK', () => this.closeSim(), 0x1f2937, 0x4b5563, 18);
  }

  closeSim() {
    if (this.simModal) { this.simModal.destroy(); this.simModal = null; }
    this.simState = null; this.simRefs = null; this.simCancelBtn = null; this.simBarFill = null;
    this.simHandled = false; this.simStarting = false;
  }

  // ---------------------------------------------------------------- controls
  openControls() {
    if (this.controlsModal) return;
    this.bindingAction = null;
    this.controlsError = '';
    const L = this.controlsModal = this.layer().setDepth(1000);
    L.add(this.add.rectangle(0, 0, 1280, 720, 0x000000, 0.72).setOrigin(0).setInteractive());
    L.add(this.add.rectangle(640, 360, 760, 560, 0x0f141c, 0.98).setStrokeStyle(2, 0xffd23f));
    L.add(this.add.text(640, 112, 'CONTROLS', { fontFamily: FONT, fontSize: '26px', color: '#ffd23f', fontStyle: 'bold' }).setOrigin(0.5));
    L.add(this.add.text(640, 146, 'Click a key to rebind it. Skill keys stay on Q / W / E.', { fontFamily: FONT, fontSize: '13px', color: '#9ca3af' }).setOrigin(0.5));
    L.add(this.add.text(300, 184, 'EDITABLE', { fontFamily: FONT, fontSize: '14px', color: '#9ca3af', fontStyle: 'bold' }));
    L.add(this.add.text(660, 184, 'FIXED', { fontFamily: FONT, fontSize: '14px', color: '#9ca3af', fontStyle: 'bold' }));

    this.controlsRows = {};
    Keybinds.actions.forEach(({ id: action, name }, i) => {
      const y = 216 + i * 40;
      L.add(this.add.text(300, y, name, { fontFamily: FONT, fontSize: '14px', color: '#e5e7eb' }).setOrigin(0, 0.5));
      const r = this.add.rectangle(480, y, 150, 30, 0x1f2937).setOrigin(0, 0.5).setStrokeStyle(2, 0x4b5563).setInteractive({ useHandCursor: true });
      const t = this.add.text(555, y, '', { fontFamily: FONT, fontSize: '13px', color: '#ffffff', fontStyle: 'bold' }).setOrigin(0.5);
      r.on('pointerover', () => { if (this.bindingAction !== action) r.setFillStyle(0x2b3546); });
      r.on('pointerout', () => r.setFillStyle(0x1f2937));
      r.on('pointerdown', () => {
        Sfx.resume(); Sfx.play('click');
        this.bindingAction = action; this.controlsError = '';
        this.refreshControls();
      });
      L.add([r, t]);
      this.controlsRows[action] = { r, t };
    });

    const fixed = [
      ['Skills', SKILL_KEYS.join(' / ')],
      ['Place building', '1 / 2 / 3 / 4'],
      ['Cancel / pause', 'Esc'],
      ['Move / attack', 'Right-click'],
      ['Inspect / select', 'Left-click'],
      ['Pan camera', 'Middle-drag / edges'],
    ];
    fixed.forEach(([label, val], i) => {
      const y = 216 + i * 40;
      L.add(this.add.text(660, y, label, { fontFamily: FONT, fontSize: '14px', color: '#e5e7eb' }).setOrigin(0, 0.5));
      L.add(this.add.text(980, y, val, { fontFamily: FONT, fontSize: '13px', color: '#9ca3af', fontStyle: 'bold' }).setOrigin(1, 0.5));
    });

    this.controlsMsg = this.add.text(640, 492, '', { fontFamily: FONT, fontSize: '13px', color: '#fca5a5' }).setOrigin(0.5);
    L.add(this.controlsMsg);
    this.btn(L, 330, 522, 190, 42, 'RESET DEFAULTS', () => this.resetControls(), 0x1f2937, 0x4b5563, 14);
    this.btn(L, 760, 522, 190, 42, 'BACK', () => this.closeControls(), 0x7a2a2a, 0xff6060, 18);
    L.add(this.add.text(640, 596, 'Esc closes this screen. Bindings are saved for this browser.',
      { fontFamily: FONT, fontSize: '12px', color: '#6b7280' }).setOrigin(0.5));
    this.refreshControls();
  }

  refreshControls() {
    if (!this.controlsRows) return;
    for (const action in this.controlsRows) {
      const row = this.controlsRows[action], active = this.bindingAction === action;
      row.t.setText(active ? 'PRESS A KEY…' : Keybinds.label(action));
      row.t.setColor(active ? '#ffd23f' : '#ffffff');
      row.r.setStrokeStyle(2, active ? 0xffd23f : 0x4b5563);
    }
    if (this.controlsMsg) this.controlsMsg.setText(this.controlsError || '');
  }

  // Keydown while the Controls screen is open: capture a rebind, or close on Esc.
  onControlsKey(e) {
    if (!this.controlsModal) return;
    if (this.bindingAction) {
      if (e.preventDefault) e.preventDefault();
      if (e.code === 'Escape') {
        this.bindingAction = null; this.controlsError = '';
        this.refreshControls();
        return;
      }
      const res = Keybinds.set(this.bindingAction, e.code);
      if (res.ok) {
        Sfx.play('click');
        this.bindingAction = null; this.controlsError = '';
      } else {
        Sfx.play('error');
        this.controlsError = res.msg;
      }
      this.refreshControls();
      return;
    }
    if (e.code === 'Escape') this.closeControls();
  }

  resetControls() {
    Keybinds.reset();
    this.bindingAction = null;
    this.controlsError = '';
    this.refreshControls();
  }

  closeControls() {
    if (this.controlsModal) { this.controlsModal.destroy(); this.controlsModal = null; }
    this.bindingAction = null;
    this.controlsRows = null;
    this.controlsMsg = null;
    this.controlsError = '';
  }

  makeHeroRow(L, key, x, y) {
    const d = CONFIG.heroes[key], W = MENU.heroW, H = MENU.cardH;
    const r = this.add.rectangle(x, y, W, H, 0x111827).setOrigin(0).setStrokeStyle(3, 0x4b5563).setInteractive({ useHandCursor: true });
    r.on('pointerdown', () => {
      if (this.choice.hero === key) return;
      Sfx.resume(); Sfx.play('click');
      this.choice.hero = key;
      this.refreshHeroes();
      this.buildSkills();
    });
    const g = this.add.graphics();
    g.fillStyle(d.color, 1); g.fillCircle(x + 48, y + 58, 30);
    g.lineStyle(3, 0xffffff, 1); g.strokeCircle(x + 48, y + 58, 30);
    g.fillStyle(0xffffff, 1); g.fillTriangle(x + 85, y + 58, x + 72, y + 51, x + 72, y + 65);
    L.add([r, g]);
    L.add(this.add.text(x + 92, y + 16, d.name, { fontFamily: FONT, fontSize: '23px', color: '#ffffff', fontStyle: 'bold' }));
    L.add(this.add.text(x + 92, y + 50, d.tagline, { fontFamily: FONT, fontSize: '12px', color: '#9ca3af', wordWrap: { width: W - 104 } }));
    L.add(this.add.text(x + 16, y + 92, d.attackDesc + '\nRange ' + d.range + '   Armor ' + d.armor, { fontFamily: FONT, fontSize: '12px', color: '#9ca3af', lineSpacing: 4, wordWrap: { width: W - 32 } }));
    const count = this.add.text(x + W - 14, y + 16, '', { fontFamily: FONT, fontSize: '13px', color: '#9ca3af', fontStyle: 'bold' }).setOrigin(1, 0);
    L.add(count);
    this.heroCards[key] = r;
    this.heroPicksText[key] = count;
  }

  refreshHeroes() {
    const n = CONFIG.heroCommon.skillPicks;
    for (const k in this.heroCards) {
      const picked = (this.choice.skills[k] || []).length;
      this.heroCards[k].setStrokeStyle(3, this.choice.hero === k ? 0xffd23f : 0x4b5563);
      this.heroPicksText[k].setText(picked + '/' + n).setColor(picked === n ? '#fde68a' : '#9ca3af');
    }
  }

  // ---------------------------------------------------------------- skill cards
  makeSkillCard(L, hero, id, x, y) {
    const def = CONFIG.skills[hero][id], W = MENU.skillW, H = MENU.cardH;
    const r = this.add.rectangle(x, y, W, H, 0x111827).setOrigin(0).setStrokeStyle(3, 0x374151).setInteractive({ useHandCursor: true });
    r.on('pointerdown', () => { Sfx.resume(); this.toggleSkill(id); });
    const g = this.add.graphics();
    g.fillStyle(0x1a2030, 1); g.fillRoundedRect(x + 14, y + 14, 46, 46, 6);
    drawSkillIcon(g, def, x + 37, y + 37, 14);
    const how = def.cast === 'aim' ? 'Aimed' : 'Instant';
    const badge = this.add.text(x + 37, y + 84, '', { fontFamily: FONT, fontSize: '19px', color: '#0f131a', fontStyle: 'bold', backgroundColor: '#ffd23f', padding: { x: 7, y: 1 } }).setOrigin(0.5);
    L.add([r, g, badge]);
    L.add(this.add.text(x + 72, y + 12, def.name, { fontFamily: FONT, fontSize: '14px', color: '#ffffff', fontStyle: 'bold' }));
    L.add(this.add.text(x + 72, y + 31, how + ' · ' + def.cd + 's', { fontFamily: FONT, fontSize: '10px', color: '#9ca3af' }));
    L.add(this.add.text(x + 72, y + 52, def.desc, { fontFamily: FONT, fontSize: '12px', color: '#d1d5db', lineSpacing: 3, wordWrap: { width: W - 86 } }));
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
