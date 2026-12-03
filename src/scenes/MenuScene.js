// Hero select, then the skill card: pick CONFIG.heroCommon.skillPicks of the hero's nine skills (Q/W/E in pick order).

const LOADOUT_KEY = 'cd_loadouts';   // localStorage: last picks per hero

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
    const bg = this.add.graphics();
    bg.fillStyle(0x86754f, 0.25);
    bg.fillRect(0, 150, 1280, 40); bg.fillRect(0, 360, 1280, 50); bg.fillRect(0, 560, 1280, 40);
    bg.fillRect(560, 150, 30, 450);
    this.add.text(640, 48, 'CASTLE DEFENSE', { fontFamily: FONT, fontSize: '48px', color: '#ffd23f', fontStyle: 'bold', stroke: '#000', strokeThickness: 8 }).setOrigin(0.5);

    this.input.keyboard.on('keydown-ENTER', () => { if (this.simModal) return; this.skillLayer ? this.startGame() : this.showSkills(); });
    this.input.keyboard.on('keydown-ESC', () => { if (this.simModal) return; if (this.skillLayer) this.showHeroes(); });

    // Last saved sweep (IndexedDB) + the remembered file handle: both async, the button starts disabled.
    SimStore.loadLastMeta().then((m) => { this.lastMeta = m || null; this.refreshLastSim(); }).catch(() => { });
    SimStore.initHandle();
    this.showHeroes();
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

  // ---------------------------------------------------------------- hero select
  showHeroes() {
    if (this.skillLayer) { this.skillLayer.destroy(); this.skillLayer = null; }
    const L = this.heroLayer = this.layer();
    L.add(this.add.text(640, 92, 'Hold the Keep. Three lanes. Endless waves.', { fontFamily: FONT, fontSize: '17px', color: '#cbd5e1' }).setOrigin(0.5));
    L.add(this.add.text(640, 150, 'CHOOSE YOUR HERO', { fontFamily: FONT, fontSize: '16px', color: '#9ca3af', fontStyle: 'bold' }).setOrigin(0.5));
    this.heroCards = {};
    Object.keys(CONFIG.heroes).forEach((key, i) => this.makeHeroCard(L, key, 170 + i * 320, 180));

    let best = 0;
    try { best = parseInt(localStorage.getItem(CONFIG.score.bestKey) || '0', 10) || 0; } catch (e) { /* ignore */ }
    L.add(this.add.text(640, 520, 'BEST SCORE  ' + best, { fontFamily: FONT, fontSize: '18px', color: '#ffd23f', fontStyle: 'bold' }).setOrigin(0.5));
    this.btn(L, 330, 577, 170, 40, 'Map Editor', () => this.scene.start('MapEditorScene'));
    this.btn(L, 540, 570, 200, 54, 'SKILLS ▸', () => this.showSkills(), 0x7a2a2a, 0xff6060, 24);
    this.btn(L, 780, 570, 170, 54, 'RUN SIM', () => this.openSim(), 0x3a2f0a, 0xffd23f, 17);
    this.lastBtn = this.btn(L, 360, 617, 560, 30, 'NO SAVED SIM YET', () => this.openLastSim(), 0x141a22, 0x374151, 13);
    this.refreshLastSim();
    L.add(this.add.text(640, 668, 'Right-click move · QWE skills · V build · U upgrade Keep · Space locks camera · left-click inspect · P pause · M sound',
      { fontFamily: FONT, fontSize: '13px', color: '#6b7280' }).setOrigin(0.5));
    L.add(this.add.text(640, 692, 'Pick 3 of 9 skills before the run. Clear a wave for its XP; level-ups grow your stats and offer items.',
      { fontFamily: FONT, fontSize: '13px', color: '#6b7280' }).setOrigin(0.5));
    this.refreshHeroes();
  }

  // ---------------------------------------------------------------- last sim
  refreshLastSim() {
    if (!this.lastBtn || !this.lastBtn.t.active) return;
    const t = this.lastBtn.t, r = this.lastBtn.r;
    if (this.lastMeta) {
      const p = CONFIG.sim.presets[this.lastMeta.preset];
      t.setText('VIEW LAST SIM · ' + (p ? p.label : 'Sim') + ' · ' + this.simWhen(this.lastMeta)).setColor('#cbd5e1');
      r.setAlpha(1); t.setAlpha(1); r.setInteractive({ useHandCursor: true });
    } else {
      t.setText('NO SAVED SIM YET').setColor('#6b7280');
      r.setAlpha(0.55); t.setAlpha(0.55); r.disableInteractive();
    }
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
      : 'No saved report yet — this run becomes View Last Sim.';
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

  makeHeroCard(L, key, x, y) {
    const d = CONFIG.heroes[key], W = 300, H = 300;
    const r = this.add.rectangle(x, y, W, H, 0x111827).setOrigin(0).setStrokeStyle(3, 0x4b5563).setInteractive({ useHandCursor: true });
    r.on('pointerdown', () => { Sfx.resume(); Sfx.play('click'); this.choice.hero = key; this.refreshHeroes(); });
    const g = this.add.graphics();
    g.fillStyle(d.color, 1); g.fillCircle(x + 50, y + 50, 26);
    g.lineStyle(3, 0xffffff, 1); g.strokeCircle(x + 50, y + 50, 26);
    g.fillStyle(0xffffff, 1); g.fillTriangle(x + 84, y + 50, x + 72, y + 42, x + 72, y + 58);
    L.add([r, g]);
    L.add(this.add.text(x + 96, y + 26, d.name, { fontFamily: FONT, fontSize: '26px', color: '#ffffff', fontStyle: 'bold' }));
    L.add(this.add.text(x + 96, y + 58, d.tagline, { fontFamily: FONT, fontSize: '12px', color: '#9ca3af', wordWrap: { width: W - 106 } }));
    // stat bars, relative to the best hero in each column (level 1 value + growth)
    const rows = [
      ['Health', h => h.hp + h.perLevel.hp * 10],
      ['Regen', h => h.hpRegen + h.perLevel.hpRegen * 10],
      ['Attack speed', h => h.attackRate * (1 + h.perLevel.attackSpeed * 10)],
      ['Move speed', h => h.speed * (1 + Math.min(CONFIG.heroCommon.speedGrowthCap, h.perLevel.speed * 10))],
      ['Damage', h => h.damage + h.perLevel.damage * 10],
    ];
    const all = Object.values(CONFIG.heroes);
    rows.forEach(([label, f], i) => {
      const yy = y + 104 + i * 26, frac = f(d) / Math.max(...all.map(f));
      L.add(this.add.text(x + 16, yy, label, { fontFamily: FONT, fontSize: '12px', color: '#cbd5e1' }));
      g.fillStyle(0x1f2937, 1); g.fillRect(x + 120, yy + 3, 160, 10);
      g.fillStyle(d.color, 1); g.fillRect(x + 120, yy + 3, 160 * frac, 10);
    });
    L.add(this.add.text(x + 16, y + 240, d.attackDesc + '\nRange ' + d.range + '   Armor ' + d.armor, { fontFamily: FONT, fontSize: '12px', color: '#9ca3af', lineSpacing: 4, wordWrap: { width: W - 30 } }));
    this.heroCards[key] = r;
  }

  refreshHeroes() {
    for (const k in this.heroCards) this.heroCards[k].setStrokeStyle(3, this.choice.hero === k ? 0xffd23f : 0x4b5563);
  }

  // ---------------------------------------------------------------- skill card
  showSkills() {
    if (this.heroLayer) { this.heroLayer.destroy(); this.heroLayer = null; }
    if (this.skillLayer) this.skillLayer.destroy();
    const L = this.skillLayer = this.layer(), hero = this.choice.hero, d = CONFIG.heroes[hero];
    const n = CONFIG.heroCommon.skillPicks;
    L.add(this.add.text(640, 92, d.name.toUpperCase() + ' — PICK ' + n + ' SKILLS', { fontFamily: FONT, fontSize: '22px', color: '#ffffff', fontStyle: 'bold' }).setOrigin(0.5));
    L.add(this.add.text(640, 118, 'Your picks go to ' + SKILL_KEYS.slice(0, n).join(' / ') + ' in the order you choose them. Click a picked skill to drop it.',
      { fontFamily: FONT, fontSize: '13px', color: '#9ca3af' }).setOrigin(0.5));
    this.skillCards = {};
    Object.keys(CONFIG.skills[hero]).forEach((id, i) => this.makeSkillCard(L, hero, id, 40 + (i % 3) * 405, 140 + Math.floor(i / 3) * 136));
    this.btn(L, 330, 577, 170, 40, '◂ Heroes', () => this.showHeroes());
    this.startBtn = this.btn(L, 540, 570, 200, 54, 'START', () => this.startGame(), 0x7a2a2a, 0xff6060, 26);
    this.pickText = this.add.text(640, 646, '', { fontFamily: FONT, fontSize: '14px', color: '#fde68a', fontStyle: 'bold' }).setOrigin(0.5);
    L.add(this.pickText);
    this.refreshSkills();
  }

  makeSkillCard(L, hero, id, x, y) {
    const def = CONFIG.skills[hero][id], W = 395, H = 126;
    const r = this.add.rectangle(x, y, W, H, 0x111827).setOrigin(0).setStrokeStyle(3, 0x374151).setInteractive({ useHandCursor: true });
    r.on('pointerdown', () => { Sfx.resume(); this.toggleSkill(id); });
    const g = this.add.graphics();
    g.fillStyle(0x1a2030, 1); g.fillRoundedRect(x + 12, y + 12, 48, 48, 6);
    drawSkillIcon(g, def, x + 36, y + 36, 14);
    const how = def.cast === 'aim' ? 'Aimed' : 'Instant';
    const badge = this.add.text(x + 36, y + 84, '', { fontFamily: FONT, fontSize: '22px', color: '#0f131a', fontStyle: 'bold', backgroundColor: '#ffd23f', padding: { x: 7, y: 1 } }).setOrigin(0.5);
    L.add([r, g, badge]);
    L.add(this.add.text(x + 74, y + 12, def.name, { fontFamily: FONT, fontSize: '17px', color: '#ffffff', fontStyle: 'bold' }));
    L.add(this.add.text(x + W - 12, y + 15, how + ' · ' + def.cd + 's', { fontFamily: FONT, fontSize: '12px', color: '#9ca3af' }).setOrigin(1, 0));
    L.add(this.add.text(x + 74, y + 38, def.desc, { fontFamily: FONT, fontSize: '13px', color: '#d1d5db', lineSpacing: 3, wordWrap: { width: W - 88 } }));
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
    this.startBtn.r.setAlpha(ready ? 1 : 0.4); this.startBtn.t.setAlpha(ready ? 1 : 0.4);
    this.pickText.setText(ready ? picks.map((id, i) => SKILL_KEYS[i] + ' ' + CONFIG.skills[hero][id].name).join('   ·   ') : 'Pick ' + (n - picks.length) + ' more');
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
