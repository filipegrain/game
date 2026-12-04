// World simulation, input and camera.

class GameScene extends Phaser.Scene {
  constructor() { super('GameScene'); }

  init(data) {
    this.heroKey = data.hero || 'warrior';
    this.loadout = data.skills || Object.keys(CONFIG.skills[this.heroKey]).slice(0, CONFIG.heroCommon.skillPicks);   // skill ids, Q/W/E in order
    this.simJob = data.sim || null;     // balance simulation run (see SimRunner)
  }

  create() {
    if (this.simJob) SimRunner.beginRun(this);   // seeds Math.random before anything rolls dice
    Feel.init(this);
    Combat.init(this);
    this.hitstop = 0;
    this.paused = false;
    this.ended = false;
    this.timers = [];
    this.pings = [];
    this.enemies = [];
    this.allies = [];
    this.buildings = [];
    this.towers = [];
    this.projectiles = [];
    this.stats = { kills: 0, time: 0, wavesCleared: 0 };
    this.cursorMode = null;      // null | 'attack'
    this.camLocked = false;      // camera-lock key: follow the hero every frame (otherwise the camera is free)
    this.inspectTarget = null;   // unit shown in the selection panel (mutually exclusive with build.selected)
    this.keepExposed = false;    // the last lane tower has fallen
    this.rightHeld = false;
    this.followT = 0;
    this.pointerInside = false;
    this.seenBosses = new Set();   // boss ids already announced this run

    this.pathing = new Pathing(this);
    if (this.simJob && this.textures.exists('map')) this.add.image(0, 0, 'map').setOrigin(0).setDepth(0);
    else this.drawMap();

    this.keep = new Keep(this);
    CONFIG.map.towers.forEach((lane, li) => lane.forEach((def, i) => this.towers.push(new Tower(this, li, i, def))));
    this.refreshKeepShield();   // the Keep cannot be lost while a lane tower stands
    this.hero = new Hero(this, this.heroKey, this.loadout, this.keep.front.x, this.keep.front.y);
    this.economy = new Economy(this, CONFIG.startGold);
    this.leveling = new Leveling(this, this.hero);
    this.picks = new ItemPicks(this, this.hero);
    this.ascension = new Ascension(this, this.hero);
    this.build = new BuildSystem(this);
    this.waves = new WaveManager(this);

    this.hpG = this.add.graphics().setDepth(50);
    this.indG = this.add.graphics().setDepth(45);

    // camera
    const cam = this.cameras.main;
    cam.setBounds(0, 0, CONFIG.WORLD_W, CONFIG.WORLD_H);
    cam.setBackgroundColor('#1b2a1a');
    this.camTarget = { x: 0, y: 0 };
    this.jumpCameraTo(this.keep.x + 300, this.keep.y);
    // Respawn snaps the view back to the hero (lock state unchanged). scene.events outlives a scene restart,
    // so drop the listener on shutdown.
    this.onHeroRespawn = () => this.jumpCameraTo(this.hero.x, this.hero.y);
    this.events.on('heroRespawn', this.onHeroRespawn);
    this.events.once('shutdown', () => this.events.off('heroRespawn', this.onHeroRespawn));

    if (this.simJob) {
      // the bot drives the hero; no HUD, no player input
      this.ui = { isOverUI: () => false, toggleBuildPanel() { }, pauseKey() { } };
      this.recorder = new SimRecorder(this);
      this.bot = new SimBot(this, this.simJob.strategy);
      this.cameras.main.setVisible(false);
      return;
    }

    this.setupInput();

    this.scene.launch('UIScene', { game: this });
    this.ui = this.scene.get('UIScene');

    this.unloadGuard = (e) => { if (!this.ended) { e.preventDefault(); e.returnValue = ''; } };
    window.addEventListener('beforeunload', this.unloadGuard);
    this.events.once('shutdown', () => {
      window.removeEventListener('beforeunload', this.unloadGuard);
      this.tweens.timeScale = 1;
    });
  }

  // ---------------------------------------------------------------- map
  // Ground texture (everything at ground level, plus trees and rock cliffs as seen from above), then occluders:
  // where a tree or cliff rises over walkable ground, its tile row is redrawn into a chunk image sorted with the
  // units (CONFIG.depthY of the row bottom), so a unit north of it walks behind it.
  drawMap() {
    const T = CONFIG.TILE, W = CONFIG.MAP_W, H = CONFIG.MAP_H, V = CONFIG.view, p = this.pathing, m = CONFIG.map;
    const g = this.make.graphics({ x: 0, y: 0, add: false });
    const rnd = new Phaser.Math.RandomDataGenerator(['castle']);
    const COLORS = {
      [TILE_T.GRASS]: [0x2d7f4e, 0x2f8552, 0x2b7a4b],
      [TILE_T.DIRT]: [0x87543f, 0x8b5842, 0x84513c],
      [TILE_T.BRIDGE]: [0xb07e56],
      [TILE_T.WATER]: [0x4fa9b5, 0x52adb9],
      [TILE_T.ROCK]: [0x5f6770, 0x636b74, 0x5b636c],
      [TILE_T.TREE]: [0x2b7a4b],
      [TILE_T.KEEP]: [0x84513c],
    };
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const cs = COLORS[p.tileType(x, y)];
      g.fillStyle(cs[rnd.between(0, cs.length - 1)], 1); g.fillRect(x * T, y * T, T, T);
    }
    // ground details: water banks and ripples, bridge planks, grass tufts, tree shadows
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const t = p.tileType(x, y), cx = x * T + T / 2, cy = y * T + T / 2;
      if (t === TILE_T.WATER) {
        const n = p.tileType(x, y - 1);
        if (n !== TILE_T.WATER) {   // the land's face drops into the water: a sunken river
          g.fillStyle(n === TILE_T.BRIDGE ? 0x2a5f66 : 0x4a3424, 1); g.fillRect(x * T, y * T, T, V.waterBank);
          g.fillStyle(0x3a8b96, 1); g.fillRect(x * T, y * T + V.waterBank, T, 3);
        }
        if (rnd.frac() < 0.25) { g.lineStyle(2, 0x8ad6de, 0.6); g.lineBetween(cx - 8, cy + 4, cx + 6, cy + 4); }
      } else if (t === TILE_T.TREE) {
        drawShadow(g, cx + 3, cy + 2, 30, 14);
      } else if (t === TILE_T.BRIDGE) {
        g.lineStyle(2, 0x7d5638, 0.8);
        const vert = p.tileType(x, y - 1) === TILE_T.WATER || p.tileType(x, y + 1) === TILE_T.WATER;
        for (let i = 0; i < T; i += 8) vert ? g.lineBetween(x * T, y * T + i, x * T + T, y * T + i) : g.lineBetween(x * T + i, y * T, x * T + i, y * T + T);
      } else if (t === TILE_T.GRASS && rnd.frac() < 0.08) {
        g.fillStyle(0x3d9a60, 1); g.fillCircle(cx + rnd.between(-10, 10), cy + rnd.between(-10, 10), 3);
      }
    }
    // neutral camps
    for (const c of m.camps) {
      g.lineStyle(3, 0x9fe9ff, 0.35); g.strokeCircle(c.x * T, c.y * T, 70);
    }
    // enemy spawn portals
    for (const s of m.spawns) {
      const sx = s.x * T, sy = s.y * T;
      g.fillStyle(0x2a0a0a, 0.8); g.fillCircle(sx, sy, 40);
      g.lineStyle(4, 0xff3030, 0.8); g.strokeCircle(sx, sy, 40);
      g.lineStyle(2, 0xff8080, 0.5); g.strokeCircle(sx, sy, 28);
    }
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) this.drawRaised(g, x, y);
    g.generateTexture('map', CONFIG.WORLD_W, CONFIG.WORLD_H);
    this.add.image(0, 0, 'map').setOrigin(0).setDepth(0);
    this.gridG = this.add.graphics().setDepth(1).setVisible(false);
    if (!this.simJob) this.drawOccluders(g);   // the sim camera is invisible
    g.destroy();
  }

  // A tree (trunk, raised canopy) or rock tile (raised top face, dark south cliff face) in world coordinates.
  // Its looks come from a hash of the tile, so the ground texture and the occluders draw it identically.
  drawRaised(g, x, y) {
    const T = CONFIG.TILE, V = CONFIG.view, p = this.pathing, t = p.tileType(x, y);
    if (t !== TILE_T.TREE && t !== TILE_T.ROCK) return;
    const rand = (k) => { let h = Math.imul(x * 73856093 ^ y * 19349663 ^ k * 83492791, 0x9e3779b1); h ^= h >>> 15; return (h >>> 0) / 4294967296; };
    const x0 = x * T, y0 = y * T;
    if (t === TILE_T.ROCK) {
      const H = V.rock;
      if (p.tileType(x, y + 1) !== TILE_T.ROCK) {   // cliff face toward the viewer
        g.fillStyle(0x3b4048, 1); g.fillRect(x0, y0 + T - H, T, H);
        g.fillStyle(0x2c3036, 1); g.fillRect(x0, y0 + T - 3, T, 3);
      }
      g.fillStyle([0x6b737c, 0x6f7780, 0x676f78][Math.floor(rand(1) * 3)], 1); g.fillRect(x0, y0 - H, T, T);
      if (rand(2) < 0.35) { g.fillStyle(0x7c848e, 1); g.fillCircle(x0 + T / 2 + (rand(3) - 0.5) * 16, y0 - H + T / 2 + (rand(4) - 0.5) * 16, 5 + rand(5) * 5); }
      if (p.tileType(x, y - 1) !== TILE_T.ROCK) { g.fillStyle(0x949ca6, 1); g.fillRect(x0, y0 - H, T, 3); }   // lit rim
    } else {
      const cx = x0 + T / 2, cy = y0 + T / 2, top = cy - V.tree, R = V.canopyR, J = V.canopyJitter;
      g.fillStyle(0x5a3d26, 1); g.fillRect(cx - 3, top + 8, 6, V.tree - 8);
      g.fillStyle(0x1f5a35, 1); g.fillCircle(cx + 2, top + 4, R);
      g.fillStyle([0x8fbf3c, 0x9ccb45, 0x82b337][Math.floor(rand(1) * 3)], 1);
      g.fillCircle(cx + Math.round((rand(2) - 0.5) * 2 * J), top + Math.round((rand(3) - 0.5) * 2 * J), R - Math.floor(rand(4) * (J + 1)));
      g.fillStyle(0xb4d65a, 0.6); g.fillCircle(cx - 4, top - 4, 5);
    }
  }

  // Occluder chunks: a tree or cliff whose top rises over walkable ground marks its chunk (one tile row, CHUNK tiles
  // wide). The chunk image redraws that row and the next one (whose tops reach up into it) over the ground texture.
  drawOccluders(g) {
    const T = CONFIG.TILE, V = CONFIG.view, p = this.pathing, CHUNK = V.occluderChunk;
    // how far a top rises above its own tile: a cliff's raised face, or the highest canopy edge (drawRaised)
    const over = Math.ceil(Math.max(V.rock, V.tree + V.canopyR + V.canopyJitter - T / 2));
    const raised = (x, y) => { const t = p.tileType(x, y); return t === TILE_T.TREE || t === TILE_T.ROCK; };
    const exposed = (x, y) => raised(x, y) && (p.isGround(x, y - 1) || p.isGround(x - 1, y - 1) || p.isGround(x + 1, y - 1));
    for (let y = 0; y < CONFIG.MAP_H; y++) {
      for (let xa = 0; xa < CONFIG.MAP_W; xa += CHUNK) {
        const xb = Math.min(CONFIG.MAP_W, xa + CHUNK);
        let any = false;
        for (let x = xa; x < xb && !any; x++) any = exposed(x, y);
        if (!any) continue;
        const key = 'occ_' + xa + '_' + y, ox = xa * T, oy = y * T - over;
        g.clear();
        g.translateCanvas(-ox, -oy);
        for (const ry of [y, y + 1]) for (let x = xa - 1; x <= xb; x++) this.drawRaised(g, x, ry);
        if (this.textures.exists(key)) this.textures.remove(key);   // the map editor may have changed the map
        g.generateTexture(key, (xb - xa) * T, T + over);
        this.add.image(ox, oy, key).setOrigin(0).setDepth(CONFIG.depthY((y + 1) * T));
      }
    }
  }

  drawBuildGrid() {
    const g = this.gridG, T = CONFIG.TILE;
    g.clear();
    if (!this.build.placing) { g.setVisible(false); return; }
    g.setVisible(true);
    const cam = this.cameras.main;
    const x0 = Math.floor(cam.scrollX / T), y0 = Math.floor(cam.scrollY / T);
    const x1 = x0 + Math.ceil(CONFIG.VIEW_W / T) + 1, y1 = y0 + Math.ceil(CONFIG.VIEW_H / T) + 1;
    const type = this.build.placing;
    g.fillStyle(0x44ff66, 0.08);
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const c = this.build.check(type, x, y);
      if (c.ok || c.gold) g.fillRect(x * T + 1, y * T + 1, T - 2, T - 2);
    }
  }

  // ---------------------------------------------------------------- input
  setupInput() {
    const kb = this.input.keyboard;
    this.input.mouse.disableContextMenu();
    kb.addCapture('SPACE,TAB');

    this.input.on('gameout', () => { this.pointerInside = false; });
    this.input.on('gameover', () => { this.pointerInside = true; });

    this.input.on('pointerdown', (pointer) => {
      Sfx.resume();
      if (this.ended) return;
      this.pointerInside = true;
      if (this.ui && this.ui.isOverUI(pointer.x, pointer.y)) return;
      const wx = pointer.worldX, wy = pointer.worldY;
      if (pointer.middleButtonDown()) {
        if (this.camLocked) this.setCamLocked(false);   // manual pan wins over the lock
        this.dragPan = { x: pointer.x, y: pointer.y, sx: this.cameras.main.scrollX, sy: this.cameras.main.scrollY };
        return;
      }
      if (this.paused || this.modalOpen()) return;
      if (pointer.rightButtonDown()) {
        if (this.hero.aiming) { this.hero.aiming = null; return; }   // cancel aim only, no move order
        if (this.build.placing) { this.build.cancel(); return; }
        if (this.cursorMode) { this.setCursorMode(null); return; }
        this.rightClickAt(wx, wy);
        this.rightHeld = true;
        this.followT = 0.12;
        return;
      }
      if (pointer.leftButtonDown()) {
        if (this.hero.aiming) { this.hero.confirmAim(wx, wy); return; }
        if (this.build.placing) { this.build.tryPlaceAt(wx, wy); return; }
        if (this.cursorMode === 'attack') {
          const dest = this.hero.commandAttackMove(wx, wy);
          if (dest) Feel.clickRing(dest.x, dest.y, 0xff4040);
          this.setCursorMode(null);
          return;
        }
        this.selectAt(wx, wy);
      }
    });

    this.input.on('pointermove', (pointer) => {
      this.pointerInside = true;
      if (this.dragPan) {
        if (!pointer.middleButtonDown()) { this.dragPan = null; return; }
        this.camTarget.x = this.dragPan.sx - (pointer.x - this.dragPan.x);
        this.camTarget.y = this.dragPan.sy - (pointer.y - this.dragPan.y);
        this.clampCamTarget();
        this.cameras.main.setScroll(this.camTarget.x, this.camTarget.y);
      }
    });

    this.input.on('pointerup', (pointer) => {
      if (!pointer.rightButtonDown()) this.rightHeld = false;
      if (!pointer.middleButtonDown()) this.dragPan = null;
    });

    kb.on('keydown', (e) => this.onKeyDown(e));
  }

  pointerWorld() {
    const p = this.input.activePointer;
    const cam = this.cameras.main;
    return { x: p.x + cam.scrollX, y: p.y + cam.scrollY };
  }

  enemyAt(wx, wy) { return this.unitAt(wx, wy, true); }

  rightClickAt(wx, wy) {
    const h = this.hero;
    if (!h.alive) return;
    const e = this.enemyAt(wx, wy);
    if (e) {
      h.commandAttack(e);
      Feel.clickRing(e.x, e.y, 0xff4040);
      return;
    }
    const dest = h.commandMove(wx, wy);
    if (dest) Feel.clickRing(dest.x, dest.y, 0x44ff66);
    Sfx.play('move');
  }

  // Closest unit body under the cursor (feet to raised top). Units are not all one class (Tower is not a Unit),
  // but each has the same pickDist rule. `enemiesOnly` is the right-click attack pick.
  unitAt(wx, wy, enemiesOnly) {
    const lists = enemiesOnly ? [this.enemies] : [this.enemies, this.allies, [this.hero], this.towers];
    let best = null, bestD = Infinity;
    for (const list of lists) for (const u of list) {
      if (!u || !u.alive) continue;
      const d = u.pickDist(wx, wy);
      if (d < 10 && d < bestD) { bestD = d; best = u; }
    }
    return best;
  }

  // One panel, one selection: a structure (Building or the Keep) or a read-only unit, never both.
  setBuildSelection(obj) {
    this.build.selected = obj;
    this.inspectTarget = null;
    this.events.emit('selectionChanged');
  }

  inspectUnit(u) {
    this.build.selected = null;
    this.inspectTarget = u;
    this.events.emit('selectionChanged');
  }

  // Left-click selection: unit → grid building → Keep → clear.
  selectAt(wx, wy) {
    const u = this.unitAt(wx, wy);
    if (u) { this.inspectUnit(u); Sfx.play('click'); return; }
    const p = this.pathing;
    const b = p.buildingAt(p.tileOf(wx), p.tileOf(wy));
    if (b) { this.build.select(b); Sfx.play('click'); return; }
    if (this.keep.edgeDist(wx, wy) <= 0) { this.build.select(this.keep); Sfx.play('click'); return; }
    this.build.select(null);
  }

  setCursorMode(mode) {
    if (mode) this.hero.aiming = null;
    this.cursorMode = mode;
    this.input.setDefaultCursor(mode ? 'crosshair' : 'default');
    this.events.emit('cursorMode', mode);
  }

  onKeyDown(e) {
    Sfx.resume();
    if (this.ended) return;
    // Paused: the pause overlay owns the keyboard (rebinds, Esc/pause resumes, mute).
    if (this.paused) { if (this.ui.pauseKey) this.ui.pauseKey(e); return; }
    const code = e.code;
    const mod = e.ctrlKey || e.shiftKey;
    if (code === 'Escape') {
      if (this.hero.aiming) this.hero.aiming = null;
      else if (this.build.placing) this.build.cancel();
      else if (this.cursorMode) this.setCursorMode(null);
      else if (this.build.selected || this.inspectTarget) this.build.select(null);
      else this.togglePause();
      return;
    }
    if (mod) return;   // ignore Ctrl/Shift chords so browser shortcuts (Ctrl+P) stay out of the game
    const action = Keybinds.actionFor(code);
    if (action === 'pause') { this.togglePause(); return; }
    if (action === 'mute') { Settings.toggle('mute'); this.events.emit('settingsChanged'); return; }
    if (this.paused || this.modalOpen()) return;

    if (action === 'camLock') {
      if (!e.repeat) this.setCamLocked(!this.camLocked);
      return;
    }

    const skillKey = code.startsWith('Key') ? code.slice(3) : '';
    if (SKILL_KEYS.includes(skillKey)) {
      if (e.repeat) return;
      const w = this.pointerWorld();
      this.hero.pressSkill(skillKey, w.x, w.y);
      if (this.hero.aiming) { this.build.cancel(); if (this.cursorMode) this.setCursorMode(null); }
      return;
    }
    switch (action) {
      case 'attackMove': if (this.hero.alive) this.setCursorMode('attack'); break;
      case 'stop': this.hero.commandStop(); this.setCursorMode(null); break;
      case 'build': if (!e.repeat) this.ui.toggleBuildPanel(); break;
      case 'upgradeKeep': if (!e.repeat) this.upgradeKeep(); break;
    }
    switch (code) {
      case 'Digit1': case 'Digit2': case 'Digit3': case 'Digit4': {
        const n = code.slice(-1);
        const type = Object.keys(CONFIG.buildings).find(k => CONFIG.buildings[k].key === n);
        if (type) { this.build.startPlacing(type); this.ui.toggleBuildPanel(true); }
        break;
      }
    }
  }

  togglePause(force) {
    this.paused = force != null ? force : !this.paused;
    this.tweens.timeScale = this.paused ? 0 : 1;
    this.events.emit('pauseChanged', this.paused);
  }

  upgradeKeep() {
    const next = this.keep.nextTierDef;
    if (!next) { Sfx.play('error'); this.events.emit('notice', 'Keep is at max tier'); return; }
    if (!this.economy.spend(next.cost)) return;
    this.keep.upgrade();
    this.events.emit('keepUpgraded', this.keep.tier);
    this.events.emit('selectionChanged');
  }

  // ---------------------------------------------------------------- camera
  clampCamTarget() {
    this.camTarget.x = Phaser.Math.Clamp(this.camTarget.x, 0, CONFIG.WORLD_W - CONFIG.VIEW_W);
    this.camTarget.y = Phaser.Math.Clamp(this.camTarget.y, 0, CONFIG.WORLD_H - CONFIG.VIEW_H);
  }

  // Centre the camera target on the hero (or the Keep while the hero is dead).
  jumpToHero() {
    const h = this.hero, k = this.keep;
    const fx = h.alive ? h.x : k.x, fy = h.alive ? h.y : k.y;
    this.camTarget.x = fx - CONFIG.VIEW_W / 2;
    this.camTarget.y = fy - CONFIG.VIEW_H / 2;
    this.clampCamTarget();
  }

  jumpCameraTo(wx, wy) {
    this.camTarget.x = wx - CONFIG.VIEW_W / 2;
    this.camTarget.y = wy - CONFIG.VIEW_H / 2;
    this.clampCamTarget();
    this.cameras.main.setScroll(this.camTarget.x, this.camTarget.y);
  }

  // The visible playfield: below the top bar, above the hero panel. CONFIG.ui is the one source for both.
  playfield() {
    const U = CONFIG.ui;
    return { left: 0, right: CONFIG.VIEW_W, top: U.topBar, bottom: U.panelBottom - U.heroH };
  }

  // Camera-lock key toggles the lock. Locking snaps onto the hero; unlocking leaves the camera where it is.
  setCamLocked(locked) {
    this.camLocked = locked;
    if (locked) {
      this.jumpToHero();
      this.cameras.main.setScroll(this.camTarget.x, this.camTarget.y);
    }
    this.events.emit('notice', locked ? 'Camera locked on hero' : 'Camera free');
  }

  updateCamera(dt) {
    const C = CONFIG.camera, cam = this.cameras.main;
    if (this.camLocked) {
      this.jumpToHero();   // follow every frame (the Keep while the hero is dead)
    } else if (!this.dragPan && !this.paused && !this.modalOpen() && !this.ended) {
      // free camera: edge pan (middle-drag and the minimap also move it)
      const p = this.input.activePointer, band = C.edgeBand, pf = this.playfield();
      let mx = 0, my = 0;
      if (this.pointerInside && document.hasFocus() && !this.ui.isOverUI(p.x, p.y)) {
        // ramp 0 at the inner edge to 1 at the outer edge, then normalise the diagonal (no √2 corners)
        if (p.x < pf.left + band) mx = -Math.min(1, (pf.left + band - p.x) / band);
        else if (p.x > pf.right - band) mx = Math.min(1, (p.x - (pf.right - band)) / band);
        if (p.y < pf.top + band) my = -Math.min(1, (pf.top + band - p.y) / band);
        else if (p.y > pf.bottom - band) my = Math.min(1, (p.y - (pf.bottom - band)) / band);
        const len = Math.hypot(mx, my);
        if (len > 1) { mx /= len; my /= len; }
      }
      this.camTarget.x += mx * C.edgeSpeed * dt;
      this.camTarget.y += my * C.edgeSpeed * dt;
      this.clampCamTarget();
    }
    const k = Math.min(1, dt * C.smoothing);
    cam.setScroll(cam.scrollX + (this.camTarget.x - cam.scrollX) * k, cam.scrollY + (this.camTarget.y - cam.scrollY) * k);
  }

  // The Keep is shielded while any lane tower stands. Losing the last tower exposes it once.
  refreshKeepShield() {
    const k = this.keep;
    if (!k.alive) return;
    const shielded = this.towers.some(t => t.alive);
    k.invulnerable = shielded;
    if (!shielded && !this.keepExposed) {
      this.keepExposed = true;
      this.events.emit('notice', 'THE KEEP IS EXPOSED! Every lane tower has fallen.');
      this.ping(k.x, k.y, 0xff3030);
      Sfx.play('boss');
    }
  }

  // ---------------------------------------------------------------- spawning & bookkeeping
  spawnEnemy(type, x, y, mods, camp) {
    const e = CONFIG.bosses[type] ? new Boss(this, type, x, y, mods) : new Enemy(this, type, x, y, mods, camp);
    this.enemies.push(e);
    if (e.isBoss) {
      if (!this.seenBosses.has(type)) {
        this.seenBosses.add(type);
        this.events.emit('notice', e.def.name.toUpperCase() + ' — ' + e.def.hint);
      }
      Feel.shake(0.006, 300);
    }
    return e;
  }

  spawnAlly(kind, x, y, tier, lane) {
    const p = this.pathing.nearestWalkable(x, y, 10);
    const a = new Ally(this, kind, p.x, p.y, tier, lane);
    this.allies.push(a);
    Feel.ring(a.x, a.y, 24, 0x4a8fe0, { duration: 300, width: 2 });
    return a;
  }

  spawnProjectile(o) {
    const p = new Projectile(this, o);
    this.projectiles.push(p);
    return p;
  }

  addBuilding(b) {
    this.buildings.push(b);
    this.pathing.occupyBuilding(b);
    this.events.emit('buildingsChanged');
  }

  removeBuilding(b) {
    this.pathing.freeBuilding(b);
    b.destroy();
    this.buildings = this.buildings.filter(x => x !== b);
    if (this.build.selected === b) this.build.select(null);
    this.events.emit('buildingsChanged');
  }

  onEnemyKilled(e, killer) {
    this.stats.kills++;
    if (killer === this.hero) this.hero.kills++;
    this.economy.add(e.gold, e.x, headY(e) - 4);
    if (this.recorder) this.recorder.goldEarned('bounty', e.gold);
    if (e.neutral) this.leveling.addXp(e.xp);   // wave enemies pay their XP when the whole wave is cleared (WaveManager)
  }

  ping(x, y, color) { this.pings.push({ x, y, color, t: 2.5 }); }

  // A level-up step (an ascension, then the item pick) is open: the world is frozen until it is resolved.
  modalOpen() { return !!(this.picks.choices || this.ascension.choices); }

  later(delay, fn) { this.timers.push({ t: delay, fn }); }

  gameOver() {
    if (this.ended) return;
    this.ended = true;
    if (this.simJob) { SimRunner.endRun(this, 'keep'); return; }
    const s = this.stats, sc = CONFIG.score;
    const score = Math.round(s.wavesCleared * sc.perWave + s.kills * sc.perKill + this.hero.level * sc.perLevel + s.time * sc.perSecond);
    const key = sc.bestKey;
    let best = 0;
    try { best = parseInt(localStorage.getItem(key) || '0', 10) || 0; } catch (e) { /* ignore */ }
    const newBest = score > best;
    if (newBest) { try { localStorage.setItem(key, String(score)); } catch (e) { /* ignore */ } best = score; }
    const data = {
      hero: this.heroKey, skills: this.loadout, waves: s.wavesCleared, reached: this.waves.wave,
      time: s.time, kills: s.kills, level: this.hero.level, score, best, newBest,
    };
    this.cameras.main.flash(400, 255, 80, 60);
    this.time.delayedCall(1800, () => {
      this.scene.stop('UIScene');
      this.scene.start('GameOverScene', data);
    });
  }

  // ---------------------------------------------------------------- loop
  update(time, delta) {
    if (this.simJob) { this.simUpdate(); return; }
    const realDt = Math.min(delta / 1000, 0.05);
    this.updateCamera(realDt);
    this.pings = this.pings.filter(p => (p.t -= realDt) > 0);
    if (this.ended) { this.drawOverlays(); return; }
    if (this.paused || this.modalOpen()) { this.drawOverlays(); return; }   // level-up pick and ascension freeze too
    if (this.hitstop > 0) { this.hitstop -= realDt; this.drawOverlays(); return; }
    this.step(realDt);
    this.drawOverlays();
  }

  // Balance simulation: as many fixed steps as fit in the frame budget. Hitstop and pause don't apply.
  simUpdate() {
    const S = CONFIG.sim, t0 = performance.now();
    try {
      while (!this.ended && performance.now() - t0 < S.frameBudgetMs) {
        this.bot.update(S.step);
        this.step(S.step);
        this.recorder.update(S.step);
        if (!this.ended) SimRunner.checkRunEnd(this);
      }
    } catch (err) {
      // a game exception ends this run (reported as 'error') instead of freezing the whole simulation
      console.error('[sim] run crashed', this.simJob, err);
      this.recorder.error = String(err && err.stack || err).split('\n').slice(0, 3).join(' | ');
      if (!this.ended) SimRunner.endRun(this, 'error');
    }
  }

  // One simulation tick.
  step(dt) {
    this.stats.time += dt;
    this.economy.update(dt);   // passive + Gold Mine tick (frozen by pause/hitstop/modal like everything else)

    // timers
    if (this.timers.length) {
      const due = [];
      this.timers = this.timers.filter(t => { t.t -= dt; if (t.t <= 0) { due.push(t); return false; } return true; });
      due.forEach(t => t.fn());
    }

    // AUTO: the top bar's toggle starts each intermission immediately (same gold as pressing SKIP). Never in a sim
    // job — the bot skips on its own, so runs stay independent of the player's saved toggle.
    if (!this.simJob && Settings.data.autoSkip && this.waves.wave > 0) this.waves.skip();

    this.waves.update(dt);

    // hold right-click: keep following the cursor
    const ptr = this.input.activePointer;
    if (this.rightHeld && ptr.rightButtonDown() && this.hero.alive && !this.ui.isOverUI(ptr.x, ptr.y)) {
      this.followT -= dt;
      if (this.followT <= 0) {
        this.followT = 0.07;
        const w = this.pointerWorld();
        if (!this.hero.order || this.hero.order.type === 'move') this.hero.commandMove(w.x, w.y);
      }
    } else this.rightHeld = false;

    this.hero.update(dt);
    for (const e of this.enemies) e.update(dt);
    for (const a of this.allies) a.update(dt);
    for (const b of this.buildings) b.update(dt);
    for (const t of this.towers) t.update(dt);
    this.refreshKeepShield();
    this.keep.update(dt);
    for (const p of this.projectiles) p.update(dt);

    separateUnits(this.enemies, 90, dt);
    separateUnits(this.allies, 90, dt);

    if (this.enemies.some(e => !e.alive)) this.enemies = this.enemies.filter(e => e.alive);
    if (this.allies.some(a => !a.alive)) this.allies = this.allies.filter(a => a.alive);
    if (this.projectiles.some(p => !p.alive)) this.projectiles = this.projectiles.filter(p => p.alive);
    if (this.inspectTarget && !this.inspectTarget.alive) this.inspectTarget = null;   // GameScene owns the selection
    if (this.build.selected && !this.build.selected.alive) this.build.selected = null;
  }

  drawOverlays() {
    const g = this.hpG;
    g.clear();
    const bar = (x, y, w, h, frac, color, bg = 0x000000) => {
      g.fillStyle(bg, 0.7); g.fillRect(x - w / 2 - 1, y - 1, w + 2, h + 2);
      g.fillStyle(color, 1); g.fillRect(x - w / 2, y, w * Phaser.Math.Clamp(frac, 0, 1), h);
    };
    const cam = this.cameras.main;
    const vis = (x, y) => x > cam.scrollX - 60 && x < cam.scrollX + CONFIG.VIEW_W + 60 && y > cam.scrollY - 60 && y < cam.scrollY + CONFIG.VIEW_H + 60;
    for (const e of this.enemies) {
      if (!e.alive || !vis(e.x, e.y)) continue;
      if (e.hp < e.maxHp || e.isBoss) bar(e.x, headY(e) - 8, e.isBoss ? 84 : Math.max(20, e.radius * 2.2), e.isBoss ? 6 : 4, e.hp / e.maxHp, e.isBoss ? 0xff3030 : e.neutral ? 0x5fd3c6 : 0xe04040);
      if (e.stunned) { g.fillStyle(e.status.frozen ? 0x9fe9ff : 0xffd23f, 1); g.fillCircle(e.x - 5, headY(e) - 14, 2.5); g.fillCircle(e.x + 5, headY(e) - 14, 2.5); }
      if (e.status.tauntT > 0) { g.fillStyle(0xffb347, 1); g.fillRect(e.x - 1.5, headY(e) - 20, 3, 7); g.fillRect(e.x - 1.5, headY(e) - 11, 3, 2.5); }
    }
    for (const a of this.allies) {
      if (!a.alive || !vis(a.x, a.y)) continue;
      if (a.hp < a.maxHp) bar(a.x, headY(a) - 7, 20, 3, a.hp / a.maxHp, 0x4ade80);
      if (a.status.atkSpeedT > 0) { g.lineStyle(1.5, 0xffb347, 0.8); g.strokeCircle(a.x, a.y, a.radius + 3); }
    }
    const k = this.keep;
    bar(k.x, k.ry - k.height - 22, 140, 8, k.hp / k.maxHp, 0x4ade80);
    if (k.alive && k.invulnerable) {   // shield dome while a lane tower still stands
      const domeR = k.radius + 16;
      g.fillStyle(0x60a5fa, 0.07); g.fillCircle(k.x, k.y - k.height / 2, domeR);
      g.lineStyle(2, 0x93c5fd, 0.4); g.strokeCircle(k.x, k.y - k.height / 2, domeR);
    }
    for (const s of this.towers) if (s.alive && vis(s.x, s.y)) bar(s.x, headY(s) - 10, 56, 5, s.hp / s.maxHp, 0x4ade80);
    for (const s of this.buildings) if (s.alive && s.hp < s.maxHp && vis(s.x, s.y)) bar(s.x, headY(s) - 6, 44, 4, s.hp / s.maxHp, 0x4ade80);
    const h = this.hero;
    if (h.alive) {
      bar(h.x, headY(h) - 12, 44, 5, h.hp / h.maxHp, 0x22c55e);
      if (h.status.armorT > 0) { g.lineStyle(3, 0xffb347, 0.7); g.strokeCircle(h.x, h.y, h.radius + 5); }
      if (h.shieldHp > 0) { g.lineStyle(2, 0x93c5fd, 0.85); g.strokeCircle(h.x, h.y, h.radius + 8); }
      if (h.stunned) { g.fillStyle(0xffd23f, 1); g.fillCircle(h.x - 6, headY(h) - 20, 3); g.fillCircle(h.x + 6, headY(h) - 20, 3); }
    }

    // indicators
    const ig = this.indG;
    ig.clear();
    const w = this.pointerWorld();
    if (h.alive) {
      if (h.aiming) h.kit.drawIndicator(ig, h.aiming, w.x, w.y);
      // move destination
      if (h.order && (h.order.type === 'move' || h.order.type === 'amove')) {
        ig.lineStyle(1.5, h.order.type === 'amove' ? 0xff4040 : 0x44ff66, 0.5);
        ig.strokeCircle(h.order.x, h.order.y, 6);
      }
      if (h.order && h.order.type === 'attack' && h.order.target.alive) {
        ig.lineStyle(2, 0xff4040, 0.8); ig.strokeCircle(h.order.target.x, h.order.target.y, h.order.target.radius + 5);
      }
    }
    if (this.cursorMode === 'attack') {
      ig.lineStyle(2, 0xff4040, 0.9); ig.strokeCircle(w.x, w.y, 12);
      ig.lineBetween(w.x - 16, w.y, w.x + 16, w.y); ig.lineBetween(w.x, w.y - 16, w.x, w.y + 16);
    } else {
      const u = this.unitAt(w.x, w.y);   // hover ring on any inspectable unit
      if (u) { ig.lineStyle(2, u.team === 'enemy' ? 0xff4040 : 0xffd23f, 0.6); ig.strokeCircle(u.x, bodyY(u), u.radius + 4); }
    }
    this.build.drawGhost(ig, w.x, w.y);
    this.drawBuildGrid();
    const sel = this.build.selected;
    if (sel && sel.alive) {
      if (sel === this.keep) {
        ig.lineStyle(2, 0xffd23f, 0.9); ig.strokeRect(k.rx - 8, k.ry - 8, k.rw + 16, k.rh + 16);
        if (k.tierDef.attack) { ig.lineStyle(1.5, 0xffd23f, 0.3); ig.strokeCircle(k.x, k.y, k.tierDef.attack.range); }
      } else {
        const s = CONFIG.px(sel.fp);
        ig.lineStyle(2, 0xffd23f, 0.9); ig.strokeRect(CONFIG.px(sel.tx) - 2, CONFIG.px(sel.ty) - 2, s + 4, s + 4);
        if (sel.range) { ig.lineStyle(1.5, 0xffd23f, 0.4); ig.strokeCircle(sel.x, sel.y, sel.range); }
      }
    }
    const ins = this.inspectTarget;   // inspected unit: the same gold ring on its body
    if (ins && ins.alive) { ig.lineStyle(2, 0xffd23f, 0.9); ig.strokeCircle(ins.x, bodyY(ins), ins.radius + 6); }
  }
}
