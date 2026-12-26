// World simulation, input and camera.

// In-place compaction of dead entries, preserving order (no per-tick array allocation).
function compactAlive(list) {
  let w = 0;
  for (let i = 0; i < list.length; i++) { const u = list[i]; if (u.alive) list[w++] = u; }
  if (w !== list.length) list.length = w;
}

class GameScene extends Phaser.Scene {
  constructor() { super('GameScene'); }

  // data.party: [{ name, hero, skills, bot, strategy }] (Player; the lobby's local game), at most CONFIG.coop.maxPlayers; the first entry is the local player.
  // Without one, the menu's data.hero / data.skills make a party of one. data.match (online: data.online.match): the
  // { map, difficulty, mode } to play (CONFIG.useMatch); without one the current ones stay, so RESTART and Retry replay them.
  // data.server: an online room (server/room.mjs) runs it with no screen and no input; its players act through
  // the same Commands the browser input sends (act).
  // data.online: { net (NetClient), you (this browser's player id), players: [{ name, hero, skills }], match } from the
  // lobby: this browser shows an online room. It never steps the simulation: NetWorld (this.net) applies the room's
  // snapshots to the same entities, and the local player's actions go to the room as commands.
  // data.spectate: a local match whose party is bots only, to watch (advance, watch): `me` is the bot being watched, its
  // speed can change and `act` refuses the spectator's commands. RESTART and Retry pass it on.
  init(data) {
    this.simJob = data.sim || null;     // balance simulation run (see SimRunner)
    this.server = !!data.server;
    this.online = data.online || null;
    this.spectate = !!data.spectate;
    this.match = this.online ? this.online.match : data.match || CONFIG.defaultMatch();
    CONFIG.useMatch(this.match);
    const rawParty = this.online ? this.online.players : data.party || [{ hero: data.hero || 'warrior', skills: data.skills }];
    const party = this.online || this.simJob ? rawParty : Player.fillParty(rawParty);
    this.party = party.slice(0, CONFIG.coop.maxPlayers).map(e => Object.assign({}, e));
  }

  // Solo mode is removed: every run is a 3+ player co-op match (bots fill empty seats up to CONFIG.coop.minPlayers).
  get coop() { return true; }
  // Balance sim and server room: no graphics, sprites, HUD or input.
  get headless() { return !!(this.simJob || this.server); }
  // Leaves the best score and the run history alone.
  get unranked() { return this.spectate || !!CONFIG.mode.unranked; }

  create() {
    if (this.simJob) SimRunner.beginRun(this);   // seeds Math.random before anything rolls dice
    this.idSeq = 0;                // newId: every unit, structure and projectile gets the next one
    Feel.init(this);
    Combat.init(this);
    this.hitstop = 0;
    this.speed = CONFIG.spectator.speed;   // × real time; only a spectated match changes it (changeSpeed)
    this.paused = false;
    this.ended = false;
    this.victoryPending = false;
    this.structureDmgMul = 1;
    this.timers = [];
    this.zoneEffects = [];
    this.hazards = [];
    this.pings = [];
    this.enemies = [];
    this.allies = [];
    this.buildings = [];
    this.towers = [];
    this.projectiles = [];
    this.plasmaWalls = [];
    this.stats = { kills: 0, time: 0, wavesCleared: 0, eventsCompleted: 0 };
    this.resetPace();
    this.nameTags = null;        // co-op player names above the heroes (drawNameTags); the scene object outlives a restart
    this.cursorMode = null;      // null | 'attack'
    this.camLocked = true;       // start locked on the local hero; the camera-lock key toggles to free
    this.inspectTarget = null;   // unit shown in the selection panel (mutually exclusive with build.selected)
    this.keepExposed = false;    // the last lane tower has fallen
    this.rightHeld = false;
    this.followT = 0;
    this.pointerInside = false;
    this.seenBosses = new Set();   // boss ids already announced this run
    this.corpses = [];             // sprite bodies playing their death (UnitSprite.die, KaijuSprite.die, StructureSprite.die)

    this.pathing = new Pathing(this, false);
    this.drawMap();

    this.keep = new Keep(this);
    CONFIG.map.towers.forEach((lane, li) => lane.forEach((def, i) => this.towers.push(new Tower(this, li, i, def))));
    this.refreshKeepShield();   // the Keep cannot be lost while a lane tower stands
    this.players = this.party.map((entry, i) => new Player(this, i, entry));
    this.me = this.players[this.online ? this.online.you : 0];   // the local player: input, camera, HUD, build tool
    this.heroes = this.players.map(p => p.hero);      // every hero, for anything that targets or counts heroes
    this.laneGuess = new Map();                       // Player → the lane SimBot.heroLane last put its hero in
    if (!this.simJob) for (const p of this.players) p.matchStats = new MatchStats(this, p);   // each player's game-over numbers (sim uses SimRecorder)
    this.build = new BuildSystem(this);
    this.waves = new WaveManager(this);
    this.mapEvents = new MapEvents(this);

    this.shadowG = this.headless ? null : this.add.graphics().setDepth(19.8);
    this.hpG = this.add.graphics().setDepth(50);
    this.indG = this.add.graphics().setDepth(45);

    // camera
    const cam = this.cameras.main;
    cam.setBounds(0, 0, CONFIG.WORLD_W, CONFIG.WORLD_H);
    // Zoomed in (CONFIG.camera.zoom): the view shows viewW × viewH world px. camTarget is the view's top-left in the
    // world; Phaser zooms about the centre, so its scroll is that minus camOff.
    // The mouse wheel changes it (zoomTarget, eased in by updateZoom about the cursor).
    // Canvas px per layout px (Resolution); the sim and server render nothing and keep 1.
    this.renderScale = this.headless ? 1 : Resolution.scale;
    const z = this.simJob ? 1 : this.clampZoom(CONFIG.camera.zoom);
    this.applyZoom(z);
    this.zoomTarget = z;
    this.zoomAnchor = { x: CONFIG.VIEW_W / 2, y: CONFIG.VIEW_H / 2 };   // screen point kept still while zooming
    cam.setBackgroundColor('#0b1622');
    this.camTarget = { x: 0, y: 0 };
    this.snapCameraToHero();
    // Respawn snaps the view back to the local hero (lock state unchanged). scene.events outlives a scene restart,
    // so drop the listener on shutdown. A spectator's free camera stays where it is.
    this.onHeroRespawn = (h) => {
      if (h !== this.me.hero) return;
      if (this.camLocked || !this.spectate) this.jumpCameraTo(h.x, h.y);
      Sfx.play('respawn');
    };
    this.events.on('heroRespawn', this.onHeroRespawn);
    this.onWaveMusic = (wave, plan) => {
      if (this.headless) return;
      const bosses = (plan && plan.bossList) || [];
      if (bosses.some(b => CONFIG.bosses[b.type] && CONFIG.bosses[b.type].final)) {
        Sfx.play('siren');
        Sfx.playMusic('tyrant');
      } else if (bosses.length) {
        Sfx.play('siren');
        Sfx.playMusic('boss');
      } else {
        Sfx.playMusic((wave % 2 === 1) ? 'battle1' : 'battle2');
      }
    };
    this.events.on('waveStart', this.onWaveMusic);
    this.events.once('shutdown', () => {
      this.events.off('heroRespawn', this.onHeroRespawn);
      this.events.off('waveStart', this.onWaveMusic);
    });

    if (this.simJob) {
      for (const p of this.players) p.bot = new SimBot(this, p, this.simJob.strategy, this.simJob.seed + p.id * 0x10000);
    } else {
      // the lobby's local bots, server-filled bots, and ?players=N dev teammates: bot-driven heroes beside the humans
      for (const p of this.players) if (this.party[p.id].bot) p.bot = new SimBot(this, p, p.strategy || CONFIG.coop.botStrategy, p.id);
    }
    if (this.headless) {
      // no HUD, no local input. In the sim a bot drives every hero (bot i rolls its own dice from the job's seed).
      this.ui = { isOverUI: () => false, pauseKey() { } };
      this.cameras.main.setVisible(false);
      if (this.simJob) this.recorder = new SimRecorder(this);
      return;
    }

    this.setupInput();

    this.scene.launch('UIScene', { game: this });
    this.ui = this.scene.get('UIScene');
    if (this.online) this.net = new NetWorld(this, this.online.net);
    Sfx.playAmbient('ocean');
    Sfx.playMusic('battle1');

    this.unloadGuard = (e) => { if (!this.ended) { e.preventDefault(); e.returnValue = ''; } };
    window.addEventListener('beforeunload', this.unloadGuard);
    this.events.once('shutdown', () => {
      window.removeEventListener('beforeunload', this.unloadGuard);
      Sfx.stopAllLoops();
      Sfx.stopAmbient();
      this.tweens.timeScale = 1;
    });
  }

  // ---------------------------------------------------------------- map
  // The painted ground with its trees and rocks (Terrain). The sim draws nothing: its camera is invisible.
  drawMap() {
    this.gridG = this.add.graphics().setDepth(1).setVisible(false);
    if (!this.headless) Terrain.paint(this);
  }

  drawBuildGrid() {
    const g = this.gridG, T = CONFIG.TILE;
    if (!this.build.placing) {
      if (g.visible) { g.clear(); g.setVisible(false); }
      return;
    }
    const v = this.view(), gold = this.me.economy.gold, nb = this.buildings.length;
    const key = v.x + '|' + v.y + '|' + v.w + '|' + v.h + '|' + this.build.placing + '|' + gold + '|' + nb;
    if (this.gridKey === key) return;
    this.gridKey = key;
    g.clear();
    g.setVisible(true);
    const x0 = Math.floor(v.x / T), y0 = Math.floor(v.y / T);
    const x1 = x0 + Math.ceil(v.w / T) + 1, y1 = y0 + Math.ceil(v.h / T) + 1;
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
      const sp = this.screenPt(pointer);
      if (this.ui && this.ui.isOverUI(sp.x, sp.y, pointer.rightButtonDown())) return;
      const wx = pointer.worldX, wy = pointer.worldY;
      if (pointer.middleButtonDown()) {
        if (this.camLocked) this.setCamLocked(false);   // manual pan wins over the lock
        const v = this.view();
        this.dragPan = { x: sp.x, y: sp.y, sx: v.x, sy: v.y };
        return;
      }
      if (this.paused || this.modalOpen()) return;
      if (this.spectate) { if (pointer.leftButtonDown()) this.selectAt(wx, wy); return; }
      const h = this.me.hero;
      if (pointer.rightButtonDown()) { this.rightDown(wx, wy); return; }
      if (pointer.leftButtonDown()) {
        if (h.aiming) { const key = h.aiming; h.aiming = null; this.castSkill(key, wx, wy); return; }
        const type = this.build.placing;
        if (type) { this.act({ c: 'place', type, x: wx, y: wy, level: this.build.plan(type).level, auto: BuildSystem.maxBuild(this.me) }); return; }
        if (this.cursorMode === 'attack') {
          if (h.alive) {
            this.act({ c: 'attackMove', x: wx, y: wy });
            const dest = this.walkTarget(wx, wy);
            Feel.clickRing(dest.x, dest.y, 0xff4040);
          }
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
        const sp = this.screenPt(pointer);
        this.camTarget.x = this.dragPan.sx - (sp.x - this.dragPan.x) / this.zoom;
        this.camTarget.y = this.dragPan.sy - (sp.y - this.dragPan.y) / this.zoom;
        this.clampCamTarget();
        this.scrollTo(this.camTarget.x, this.camTarget.y);
      }
    });

    // mouse wheel: zoom in (up) and out (down) about the cursor
    this.input.on('wheel', (pointer, over, dx, dy) => {
      const sp = this.screenPt(pointer);
      if (this.ended || !dy || (this.ui && this.ui.isOverUI(sp.x, sp.y))) return;
      const C = CONFIG.camera, notches = Phaser.Math.Clamp(dy / C.wheelNotch, -C.wheelMaxNotches, C.wheelMaxNotches);
      this.zoomTarget = this.clampZoom(this.zoomTarget * Math.pow(C.zoomStep, -notches));
      this.zoomAnchor = sp;
    });

    this.input.on('pointerup', (pointer) => {
      if (!pointer.rightButtonDown()) this.rightHeld = false;
      if (!pointer.middleButtonDown()) this.dragPan = null;
    });

    kb.on('keydown', (e) => this.onKeyDown(e));
  }

  // The right button went down at a world point: cancels what is pending, else orders the mech (held: it follows).
  rightDown(wx, wy) {
    const h = this.me.hero;
    if (h.aiming) { h.aiming = null; return; }   // cancel aim only, no move order
    if (this.build.placing) { this.build.cancel(); return; }
    if (this.cursorMode) { this.setCursorMode(null); return; }
    this.rightClickAt(wx, wy);
    this.rightHeld = true;
    this.followT = 0.12;
  }

  // A pointer in screen (HUD layout) coordinates: Phaser's pointer.x/y are canvas px.
  screenPt(p = this.input.activePointer) { return { x: p.x / this.renderScale, y: p.y / this.renderScale }; }

  pointerWorld() {
    const p = this.screenPt(), v = this.view();
    return { x: v.x + p.x / this.zoom, y: v.y + p.y / this.zoom };
  }

  enemyAt(wx, wy) { return this.unitAt(wx, wy, true); }

  // Where a move order to (wx, wy) ends (Hero.planPath's destination): the click ring goes there.
  walkTarget(wx, wy) { return this.pathing.nearestWalkable(wx, wy, this.me.hero.radius, this.me.hero.ghost); }

  // Everything the local player does (input, HUD buttons) is a command (Commands): run here for a local game, sent
  // to the room online, where the same command runs for this player. Returns the method's result locally. A spectator
  // only decides whether a won match goes on.
  act(cmd) {
    if (this.spectate && cmd.c !== 'continueEndless') return undefined;
    if (!this.online) return Commands.run(this, this.me, cmd);
    this.online.net.send({ t: 'cmd', ...cmd });
    this.net.predict(cmd);
    return undefined;
  }

  // A skill key: an aimed skill waits for a left-click (castSkill then), an instant one fires at the cursor now.
  pressSkill(key, x, y) {
    const h = this.me.hero;
    if (!h.alive) return;
    const def = h.skillDef(key);
    if (h.aiming === key) {
      h.aiming = null;
      if (def.selfCast) {
        if (h.cooldowns[key] > 0) { this.events.emit('skillDenied', key, h); return; }
        this.castSkill(key, h.x, h.y);
      }
      return;
    }
    if (h.cooldowns[key] > 0) { this.events.emit('skillDenied', key, h); return; }
    if (def.cast === 'instant') { h.aiming = null; this.castSkill(key, x, y); return; }
    h.aiming = key;
  }

  // Native jetpack (fixed key D): starts the flight straight ahead through the `jetpack` command; aiming/placing is dropped.
  pressJetpack() {
    const h = this.me.hero;
    if (!h.alive) return;
    if (h.aiming) h.aiming = null;
    if (this.build.placing) this.build.cancel();
    if (this.cursorMode) this.setCursorMode(null);
    this.act({ c: 'jetpack' });
  }

  // A target skill names the enemy it was aimed at: online, the room's copy of it has moved on from where it is drawn.
  castSkill(key, x, y) {
    const h = this.me.hero, def = h.skillDef(key), t = def.aim === 'target' && h.kit.pickTarget(x, y, def.range);
    this.act(t ? { c: 'cast', key, x, y, id: t.id } : { c: 'cast', key, x, y });
  }

  rightClickAt(wx, wy) {
    const h = this.me.hero;
    if (!h.alive) return;
    const e = this.enemyAt(wx, wy);
    if (e) {
      this.act({ c: 'attack', id: e.id });
      Feel.clickRing(e.x, e.y, 0xff4040);
      return;
    }
    this.act({ c: 'move', x: wx, y: wy });
    const dest = this.walkTarget(wx, wy);
    Feel.clickRing(dest.x, dest.y, 0x44ff66);
    Sfx.play('move');
  }

  // Closest unit body under the cursor (feet to raised top). Units are not all one class (Tower is not a Unit),
  // but each has the same pickDist rule. `enemiesOnly` is the right-click attack pick.
  unitAt(wx, wy, enemiesOnly) {
    let best = null, bestD = Infinity;
    // eachEnemyNear visits in bucket order, so pick the nearest enemy by `_gi` (scene.enemies order on ties);
    // non-enemies follow in array order and only win when strictly closer.
    let enemy = null, enemyD = Infinity;
    Combat.eachEnemyNear(wx, wy, CONFIG.ui.pickRadius, (u) => {
      if (!u || !u.alive) return;
      const d = u.pickDist(wx, wy);
      if (d < 10 && (d < enemyD || (d === enemyD && enemy && u._gi < enemy._gi))) { enemyD = d; enemy = u; }
    });
    best = enemy; bestD = enemyD;
    if (!enemiesOnly) {
      const check = (u) => {
        if (!u || !u.alive) return;
        const d = u.pickDist(wx, wy);
        if (d < 10 && d < bestD) { bestD = d; best = u; }
      };
      for (const a of this.allies) check(a);
      for (const h of this.heroes) check(h);
      for (const t of this.towers) check(t);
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
    if (u) { this.inspectUnit(u); if (this.spectate && u.isHero) this.watch(u.player); Sfx.play('click'); return; }
    const p = this.pathing;
    const b = p.buildingAt(p.tileOf(wx), p.tileOf(wy));
    if (b) { this.build.select(b); Sfx.play('click'); return; }
    if (this.keep.edgeDist(wx, wy) <= 0) { this.build.select(this.keep); Sfx.play('click'); return; }
    this.build.select(null);
  }

  setCursorMode(mode) {
    if (mode) this.me.hero.aiming = null;
    this.cursorMode = mode;
    this.input.setDefaultCursor(mode ? 'crosshair' : 'default');
    this.events.emit('cursorMode', mode);
  }

  onKeyDown(e) {
    Sfx.resume();
    if (this.ended) return;
    // Block accidental Ctrl+R / Cmd+R reload (and its beforeunload warning) during a match; Ctrl+Shift+R still works.
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.code === 'KeyR') { e.preventDefault(); return; }
    // Paused, or the co-op menu open: the overlay owns the keyboard (rebinds, Esc/pause closes it, mute).
    if (this.paused || this.ui.menuOpen) { if (this.ui.pauseKey) this.ui.pauseKey(e); return; }
    const code = e.code;
    const mod = e.ctrlKey || e.shiftKey;
    if (code === 'Escape') {
      if (this.me.hero.aiming) this.me.hero.aiming = null;
      else if (this.build.placing) this.build.cancel();
      else if (this.cursorMode) this.setCursorMode(null);
      else if (this.build.selected || this.inspectTarget) this.build.select(null);
      else this.togglePause();
      return;
    }
    // by character, since '+' sits elsewhere (with or without Shift) on each keyboard; Ctrl +/- stays the browser's zoom
    const speed = { '+': 1, '=': 1, '-': -1, _: -1 }[e.key];
    if (this.spectate && speed && !e.ctrlKey && !e.metaKey) { this.changeSpeed(speed); return; }
    if (mod) return;   // ignore Ctrl/Shift chords so browser shortcuts (Ctrl+P) stay out of the game
    if (this.ui.offerKey(e)) return;   // the level-up cards borrow Q / W / E / R / D while they show
    const action = Keybinds.actionFor(code);
    if (action === 'pause') { this.togglePause(); return; }
    if (action === 'mute') { Settings.toggle('mute'); this.events.emit('settingsChanged'); return; }
    if (this.paused || this.modalOpen()) return;

    if (action === 'camLock') {
      if (!e.repeat) this.setCamLocked(!this.camLocked);
      return;
    }
    if (this.spectate) { if (code.startsWith('Digit')) this.watch(this.players[code.slice(5) - 1]); return; }

    const skillKey = code.startsWith('Key') ? code.slice(3) : '';
    if (skillKey === NATIVE_KEY) {
      if (e.repeat) return;
      this.pressJetpack();
      return;
    }
    if (SKILL_KEYS.includes(skillKey)) {
      if (e.repeat) return;
      const w = this.pointerWorld();
      this.pressSkill(skillKey, w.x, w.y);
      if (this.me.hero.aiming) { this.build.cancel(); if (this.cursorMode) this.setCursorMode(null); }
      return;
    }
    switch (action) {
      case 'attackMove': if (this.me.hero.alive) this.setCursorMode('attack'); break;
      case 'stop': this.act({ c: 'stop' }); this.setCursorMode(null); break;
      case 'upgradeKeep': if (!e.repeat) this.act({ c: 'keepUpgrade' }); break;
    }
    switch (code) {
      case 'Digit1': case 'Digit2': case 'Digit3': case 'Digit4': {
        const n = code.slice(-1);
        const type = Object.keys(CONFIG.buildings).find(k => CONFIG.buildings[k].key === n);
        if (type) this.build.startPlacing(type);
        break;
      }
    }
  }

  // Opens the in-game menu overlay while the match keeps running.
  togglePause(force) {
    this.ui.togglePauseMenu(force);
  }

  // The player pays; the Keep is everyone's.
  upgradeKeep(player = this.me) {
    const k = this.keep;
    if (!k.canUpgrade) { Sfx.play('error'); this.events.emit('notice', 'Próximo nível da Base libera na onda ' + k.unlockWave); return false; }
    if (!player.economy.spend(k.next.cost, 'keep')) return false;
    k.upgrade();
    this.events.emit('keepUpgraded', k.level);
    this.events.emit('selectionChanged');
    return true;
  }

  // ---------------------------------------------------------------- camera
  clampZoom(z) {
    const C = CONFIG.camera, fit = Math.max(CONFIG.VIEW_W / CONFIG.WORLD_W, CONFIG.VIEW_H / CONFIG.WORLD_H);
    return Phaser.Math.Clamp(z, Math.max(C.minZoom, fit), Math.max(C.maxZoom, fit));
  }

  // Set the camera zoom and the view size it implies (viewW × viewH world px; camOff: Phaser zooms about the centre).
  // z is world px per layout px; the camera's own zoom also carries renderScale (the canvas is VIEW_W × renderScale).
  applyZoom(z) {
    const S = this.renderScale;
    this.zoom = z; this.viewW = CONFIG.VIEW_W / z; this.viewH = CONFIG.VIEW_H / z;
    this.camOff = { x: (CONFIG.VIEW_W * S - this.viewW) / 2, y: (CONFIG.VIEW_H * S - this.viewH) / 2 };
    this.cameras.main.setZoom(z * S);
  }

  // Ease the zoom toward zoomTarget, keeping the world point under zoomAnchor (a screen point) where it is.
  updateZoom(dt) {
    if (Math.abs(this.zoomTarget - this.zoom) < 0.001) return;
    const v = this.view(), a = this.zoomAnchor, old = this.zoom;
    const k = Math.min(1, dt * CONFIG.camera.zoomSmoothing);
    const z = Math.abs(this.zoomTarget - old) < 0.002 ? this.zoomTarget : old + (this.zoomTarget - old) * k;
    const wx = v.x + a.x / old, wy = v.y + a.y / old;   // the anchored world point
    this.applyZoom(z);
    const nx = wx - a.x / z, ny = wy - a.y / z;
    this.camTarget.x += nx - v.x; this.camTarget.y += ny - v.y;
    this.clampCamTarget();
    this.scrollTo(Phaser.Math.Clamp(nx, 0, Math.max(0, CONFIG.WORLD_W - this.viewW)), Phaser.Math.Clamp(ny, 0, Math.max(0, CONFIG.WORLD_H - this.viewH)));
  }

  clampCamTarget() {
    this.camTarget.x = Phaser.Math.Clamp(this.camTarget.x, 0, CONFIG.WORLD_W - this.viewW);
    this.camTarget.y = Phaser.Math.Clamp(this.camTarget.y, 0, CONFIG.WORLD_H - this.viewH);
  }

  // The world rect on screen: top-left x, y and its size in world px.
  view() {
    const cam = this.cameras.main;
    return { x: cam.scrollX + this.camOff.x, y: cam.scrollY + this.camOff.y, w: this.viewW, h: this.viewH };
  }
  scrollTo(x, y) { this.cameras.main.setScroll(x - this.camOff.x, y - this.camOff.y); }
  // A world point in screen (HUD) coordinates.
  toScreen(wx, wy) { const v = this.view(); return { x: (wx - v.x) * this.zoom, y: (wy - v.y) * this.zoom }; }

  // Centre the camera target on the local hero (lingering briefly on death for the explosion, then the Keep).
  jumpToHero() {
    const h = this.me.hero, k = this.keep;
    const dying = !h.alive && h.sprite && h.sprite.isDying(CONFIG.camera.deathLinger);
    const fx = (h.alive || dying) ? h.x : k.x, fy = (h.alive || dying) ? h.y : k.y;
    this.camTarget.x = fx - this.viewW / 2;
    this.camTarget.y = fy - this.viewH / 2;
    this.clampCamTarget();
  }

  // jumpToHero plus an immediate scroll (initial placement and locking; updateCamera only retargets).
  snapCameraToHero() {
    this.jumpToHero();
    this.scrollTo(this.camTarget.x, this.camTarget.y);
  }

  jumpCameraTo(wx, wy) {
    this.camTarget.x = wx - this.viewW / 2;
    this.camTarget.y = wy - this.viewH / 2;
    this.clampCamTarget();
    this.scrollTo(this.camTarget.x, this.camTarget.y);
  }

  // The visible playfield: below the top bar, above the hero panel. CONFIG.ui is the one source for both.
  playfield() {
    const U = CONFIG.ui;
    return { left: 0, right: CONFIG.VIEW_W, top: U.topBar, bottom: U.panelBottom - U.heroH };
  }

  // Camera-lock key toggles the lock. Locking snaps onto the hero; unlocking leaves the camera where it is.
  setCamLocked(locked) {
    this.camLocked = locked;
    if (locked) this.snapCameraToHero();
    this.events.emit('notice', locked ? 'Câmera travada no mech' : 'Câmera livre');
  }

  updateCamera(dt) {
    const C = CONFIG.camera, cam = this.cameras.main;
    this.updateZoom(dt);
    if (this.camLocked) {
      this.jumpToHero();   // follow every frame (the Keep while the hero is dead)
    } else if (!this.dragPan && !this.paused && !this.modalOpen() && !this.ended) {
      // free camera: edge pan (middle-drag and the minimap also move it)
      const p = this.screenPt(), band = C.edgeBand, pf = this.playfield();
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
    const k = Math.min(1, dt * C.smoothing * Math.max(1, this.speed)), v = this.view();   // sped up, the hero outruns the easing
    this.scrollTo(v.x + (this.camTarget.x - v.x) * k, v.y + (this.camTarget.y - v.y) * k);
  }

  hasTeamRelic(id) {
    return !!(this.players && this.players.some(p => p.relics && p.relics.has(id)));
  }

  // The Keep is shielded while any lane tower stands. Losing the last tower exposes it once.
  refreshKeepShield() {
    const k = this.keep;
    if (!k.alive) return;
    const shielded = this.towers.some(t => t.alive);
    k.invulnerable = shielded;
    if (!shielded && !this.keepExposed) {
      this.keepExposed = true;
      this.events.emit('notice', 'A BASE ESTÁ EXPOSTA! Todas as baterias costeiras caíram.');
      this.ping(k.x, k.y, 0xff3030);
      Sfx.play('boss');
    }
  }

  // ---------------------------------------------------------------- spawning & bookkeeping
  spawnEnemy(type, x, y, mods) {
    const e = CONFIG.bosses[type] ? new Boss(this, type, x, y, mods) : new Enemy(this, type, x, y, mods);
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

  // The living lane creeps: `allies` without the hero's summons.
  creeps() { const out = []; for (const a of this.allies) if (a.alive && a.isCreep) out.push(a); return out; }
  creepCount() { let n = 0; for (const a of this.allies) if (a.alive && a.isCreep) n++; return n; }

  spawnAlly(kind, x, y, keepLevel, lane) {
    const p = this.pathing.nearestWalkable(x, y, 10);
    const a = new Ally(this, kind, p.x, p.y, keepLevel, lane);
    this.allies.push(a);
    Feel.ring(a.x, a.y, 24, 0x4a8fe0, { duration: 300, width: 2 });
    return a;
  }

  // A shot at the players' side is red; one from it wears its hero's colour, or blue.
  spawnProjectile(o) {
    const foe = o.hitTeam ? o.hitTeam === 'player' : !!o.target && o.target.team === 'player';
    const p = new Projectile(this, { ...o, color: Area.color(foe), owner: foe ? null : Feel.owner });
    this.projectiles.push(p);
    return p;
  }

  // A laser bolt from `h` (a hero, or a summon that shoots like one) at `target`, `width` px thick; `def`: the hero's def.
  fireLaser(h, def, target, width, onHit) {
    const a = Math.atan2(target.y - h.y, target.x - h.x);
    this.spawnProjectile({ x: h.x + Math.cos(a) * 14, y: h.y + Math.sin(a) * 14, target, speed: def.projSpeed, kind: 'laser', onHit });
    Feel.laser(h, target, Area.ally, width, def.projSpeed);
  }

  // A building, lane tower or the Keep fired at `target`: its body shows it (the room sends it to its players instead).
  structureShot(s, target) { if (s.body) s.body.shoot(target); }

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

  // Every wallet gets an equal share of the bounty (all of it solo, 1/N with N players), whoever made the kill.
  // Regular bounties are fractions: each wallet carries its own remainder (Economy.addShare).
  onEnemyKilled(e, killer) {
    this.stats.kills++;
    if (killer && killer.isHero) killer.kills++;
    this.payBounty(e.gold, e.x, headY(e) - 4);
    if (this.mapEvents) this.mapEvents.onEnemyKilled(e, killer);
  }

  payBounty(gold, x, y) {
    const mul = this.hasTeamRelic('kaijuHarvest') ? 1 + CONFIG.relics.kaijuHarvest.bountyMul : 1;
    for (const p of this.players) p.economy.addShare(gold * mul, x, y, 'bounty');
  }

  ping(x, y, color) { this.pings.push({ x, y, color, t: 2.5 }); }

  // Level-up choices are made while the game runs, so nothing is modal.
  modalOpen() { return false; }

  later(delay, fn) { const by = Feel.owner; this.timers.push({ t: delay, fn: () => Feel.as(by, fn) }); }

  newId() { return ++this.idSeq; }

  gameOver() { this.endGame(!!(this.waves && this.waves.endless)); }

  // The final wave is cleared (WaveManager.clearWave).
  victory() { this.endGame(true); }

  finishVictory() {
    if (!this.victoryPending) return;
    this.victoryPending = false;
    this.victory();
  }

  continueEndless() {
    if (!this.victoryPending) return;
    this.victoryPending = false;
    this.waves.endless = true;
    this.waves.nextIn = this.waves.interval;
    this.waves.next = this.waves.planWave(this.waves.after(this.waves.wave));
    for (const p of this.players) p.levelUp();
    this.events.emit('notice', 'MODO INFINITO ATIVADO! Próxima: onda ' + this.waves.next.n);
    Sfx.play('wave');
  }

  endGame(won) {
    if (this.ended) return;
    this.ended = true;
    if (this.simJob) { SimRunner.endRun(this, won ? 'won' : 'keep'); return; }
    if (this.server) { this.events.emit('gameEnded', won); return; }   // the room sends each player its endData
    this.showResults(this.endData(this.me, won));
  }

  // The game-over screen for the local player's endData (from this game, or from the online room's `end`), with the
  // best score this browser has kept.
  showResults(data) {
    this.ended = true;
    const key = CONFIG.score.bestKey, won = data.won;
    let best = 0;
    try { best = parseInt(localStorage.getItem(key) || '0', 10) || 0; } catch (e) { /* ignore */ }
    const newBest = !this.unranked && data.score > best;
    if (newBest) { try { localStorage.setItem(key, String(data.score)); } catch (e) { /* ignore */ } best = data.score; }
    Object.assign(data, { best, newBest, unranked: this.unranked, spectate: this.spectate });
    if (won) this.cameras.main.flash(400, 255, 220, 120);
    else this.cameras.main.flash(400, 255, 80, 60);
    this.time.delayedCall(1800, () => {
      this.scene.stop('UIScene');
      this.scene.start('GameOverScene', data);
    });
  }

  // What GameOverScene shows one player (best / newBest are the browser's to add from its own history).
  endData(player, won) {
    const s = this.stats, sc = CONFIG.score, h = player.hero;   // every hero levels on the same wave clears
    const score = Math.round(s.wavesCleared * sc.perWave + s.kills * sc.perKill + h.level * sc.perLevel + s.time * sc.perSecond);
    return {
      hero: player.heroKey, skills: player.loadout, party: this.players.map(p => p.entry), match: this.match,
      endlessWave: this.waves.endless ? s.wavesCleared : 0,
      won, waves: s.wavesCleared, reached: this.waves.wave,
      time: s.time, kills: s.kills, level: h.level, score, stats: player.matchStats.finish(score),
    };
  }

  // ---------------------------------------------------------------- loop
  update(time, delta) {
    const realDt = Math.min(delta / 1000, 0.05);
    this.updateCamera(realDt);
    this.pings = this.pings.filter(p => (p.t -= realDt) > 0);
    if (this.ended) { this.updateCorpses(realDt); this.drawOverlays(); return; }   // the Keep's fall plays out
    if (this.online) { this.followCursor(realDt); this.net.update(realDt); this.drawOverlays(); return; }   // the room runs the game
    if (this.paused || this.modalOpen()) { this.drawOverlays(); return; }   // level-up pick and ascension freeze too
    if (this.spectate) { this.advance(realDt); this.drawOverlays(); return; }   // no hitstop
    if (this.hitstop > 0) { this.hitstop -= realDt; this.drawOverlays(); return; }
    this.followCursor(realDt);
    this.step(realDt);
    this.drawOverlays();
  }

  // ---------------------------------------------------------------- spectator (data.spectate)
  // One frame of a spectated match: realDt × speed of game time in steps of at most maxStep, as many as the frame's budget allows.
  advance(realDt) {
    const S = CONFIG.spectator, t0 = performance.now(), dt = realDt * this.speed, n = Math.max(1, Math.ceil(dt / S.maxStep));
    for (let i = 0; i < n && !this.ended; i++) {
      this.step(dt / n);
      if (performance.now() - t0 > S.frameBudget) break;
    }
    const secs = (performance.now() - this.pace.at) / 1000;
    if (secs < S.paceEvery) return;
    const real = (this.stats.time - this.pace.time) / secs;
    this.resetPace();
    if (secs > S.paceEvery * 2) return;   // no frames were drawn (a hidden tab): that is not the machine's speed
    this.shortSpeed = real < this.speed * S.shortfall ? real : null;
  }

  // Starts a new measure of the real speed. shortSpeed: the last one, when it fell clearly short of `speed`, else null.
  resetPace() {
    this.pace = { at: performance.now(), time: this.stats.time };
    this.shortSpeed = null;
  }

  // The next (dir 1) or previous (-1) of CONFIG.spectator.speeds. The effects' tweens and particles (Feel.emitter) follow it.
  changeSpeed(dir) {
    const all = CONFIG.spectator.speeds;
    this.speed = all[Phaser.Math.Clamp(all.indexOf(this.speed) + dir, 0, all.length - 1)];
    this.tweens.timeScale = this.speed;
    this.resetPace();
  }

  // Follow another bot: it becomes `me`, so the camera, the HUD and the full-strength effects are its.
  watch(player) {
    if (!player) return;
    this.me = player;
    this.camLocked = true;
    this.snapCameraToHero();
    this.events.emit('watching', player);
  }

  // Holding right-click keeps a move order following the cursor.
  followCursor(dt) {
    const ptr = this.input.activePointer, me = this.me.hero;
    const sp = this.screenPt(ptr);
    if (this.rightHeld && ptr.rightButtonDown() && me.alive && !this.ui.isOverUI(sp.x, sp.y, true)) {
      this.followT -= dt;
      if (this.followT <= 0) {
        this.followT = 0.07;
        const w = this.pointerWorld();
        if (!me.order || me.order.type === 'move') this.act({ c: 'move', x: w.x, y: w.y });
      }
    } else this.rightHeld = false;
  }

  // Sprite bodies of dead units and structures (Corpse, KaijuCorpse and StructureCorpse).
  updateCorpses(dt) {
    if (this.corpses.length) this.corpses = this.corpses.filter(c => c.update(dt));
  }

  // One simulation tick.
  step(dt) {
    this.pathing.flush();
    Combat.rebuildEnemies(); Combat.rebuildPlayers();
    const e0 = this.enemies.length, a0 = this.allies.length;
    for (const p of this.players) if (p.bot) Feel.as(p.hero.id, () => p.bot.update(dt));   // bots decide first, like a player's input
    this.stats.time += dt;
    for (const p of this.players) p.economy.update(dt);   // passive + Gold Mine tick (frozen by pause/hitstop/modal like everything else)

    // timers
    let hadTimers = false;
    if (this.timers.length) {
      const due = [];
      this.timers = this.timers.filter(t => { t.t -= dt; if (t.t <= 0) { due.push(t); return false; } return true; });
      if (due.length) { hadTimers = true; due.forEach(t => t.fn()); }
    }

    this.waves.update(dt);
    if (hadTimers || this.enemies.length !== e0) Combat.rebuildEnemies();
    if (hadTimers || this.allies.length !== a0) Combat.rebuildPlayers();
    if (this.mapEvents) this.mapEvents.update(dt);
    if (this.zoneEffects.length) {
      const pending = this.zoneEffects;
      this.zoneEffects = [];
      for (const z of pending) {
        if (Feel.as(z.foe ? null : 0, () => z.update(dt))) this.zoneEffects.push(z);
        else if (z.g) z.g.destroy();
      }
    }

    for (const h of this.heroes) { Feel.owner = h.id; h.update(dt); }
    Feel.owner = null;
    this.updateCorpses(dt);
    for (const e of this.enemies) e.update(dt);
    Combat.rebuildEnemies();
    for (const a of this.allies) { Feel.owner = a.owner ? a.owner.hero.id : 0; a.update(dt); }   // a summon's effects are its hero's
    Feel.owner = 0;
    for (const b of this.buildings) b.update(dt);
    for (const t of this.towers) t.update(dt);
    this.refreshKeepShield();
    this.keep.update(dt);
    for (const p of this.projectiles) { Feel.owner = p.owner; p.update(dt); }
    Feel.owner = null;

    Combat.rebuildEnemies(); Combat.rebuildPlayers();
    const G = CONFIG.grid;
    separateUnits(this.enemies, Combat.egrid, G.enemySpreadStrength, G.enemySpread, dt);
    separateUnits(this.allies, Combat.ugrid, G.separateStrength, G.separateMinMul, dt, true);

    compactAlive(this.enemies);
    compactAlive(this.allies);
    compactAlive(this.projectiles);
    if (this.inspectTarget && !this.inspectTarget.alive) this.inspectTarget = null;   // GameScene owns the selection
    if (this.build.selected && !this.build.selected.alive) this.build.selected = null;
  }

  // Co-op: every hero's player name above its HP bar, in its seat colour. Browser only (drawOverlays).
  drawNameTags(vis) {
    if (!this.nameTags) {
      this.nameTags = this.players.map(p => this.add.text(0, 0, p.name, {
        fontFamily: FONT, fontSize: '11px', fontStyle: 'bold',
        color: p.colorCss, stroke: '#000000', strokeThickness: 3,
      }).setOrigin(0.5, 1).setDepth(50));
    }
    this.players.forEach((p, i) => {
      const h = p.hero, t = this.nameTags[i], show = h.alive && vis(h.x, h.y);
      t.setVisible(show);
      if (show) t.setPosition(h.x, headY(h) - 15);
    });
  }

  // Hover and selection ring: round the body, or on the ground round the shadow of a boss (its body is too big to ring).
  strokeUnitRing(g, u, pad) {
    if (!u.isBoss) { g.strokeCircle(u.x, bodyY(u), u.radius + pad); return; }
    const w = ((u.body && u.body.shadow) || u.radius * CONFIG.view.shadowMul) + pad * 2;
    g.strokeEllipse(u.x, u.y, w, w * CONFIG.view.kaijuSprite.shadowSquash);
  }

  // A blow about to land covers the local hero (boss telegraphs and beams, exploding elites).
  threatened(h) {
    if (this.net) return this.net.dangerAt(h.x, h.y, h.radius);
    return this.hazards.some(z => Math.hypot(h.x - z.x, h.y - z.y) <= z.r + h.radius) || this.enemies.some(e => e.isBoss && e.alive && e.threatAt(h.x, h.y, h.radius));
  }

  // A pulse between `dim` and 1, `rate` rad/s of match time.
  pulse(rate, dim) { return 1 - (1 - dim) / 2 * (1 - Math.sin(this.stats.time * rate)); }

  // A pulsing ring on the ground at hero `h`'s feet, under its body (V: CONFIG.view.threat or baseHeal).
  drawFootRing(h, V, color, alpha) {
    const g = this.shadowG, a = alpha * this.pulse(V.pulse, V.dim), w = h.radius * V.size, sq = CONFIG.view.squash;
    g.fillStyle(color, V.fill * a); g.fillEllipse(h.x, h.y, w, w * sq);
    g.lineStyle(2, color, V.line * a); g.strokeEllipse(h.x, h.y, w, w * sq);
  }

  // The faint red outline at the local hero's feet while it stands in danger, easing in and out.
  drawThreat() {
    const h = this.me.hero, V = CONFIG.view.threat, on = h.alive && !h.invulnerable && this.threatened(h);
    this.threatA = Phaser.Math.Clamp((this.threatA || 0) + (on ? 1 : -1) * this.game.loop.delta / 1000 / V.ease, 0, 1);
    if (this.threatA) this.drawFootRing(h, V, Area.enemy, this.threatA);
  }

  // Hero `h` healing at the Base: a pulsing green ring at its feet and plus signs rising over it, faint for a teammate.
  drawBaseHeal(g, h) {
    const V = CONFIG.view.baseHeal, t = this.stats.time, seen = ZoneFx.opacity(h.id);
    this.drawFootRing(h, V, V.color, seen);
    for (let i = 0; i < V.n; i++) {
      const k = (t * V.speed + i / V.n) % 1, x = h.x + (V.n > 1 ? i / (V.n - 1) * 2 - 1 : 0) * h.radius * V.spread, y = bodyY(h) - k * V.rise, s = V.arm, a = seen * Math.sin(k * Math.PI);
      g.fillStyle(0x000000, 0.5 * a); g.fillRect(x - s - 1, y - 3, s * 2 + 2, 6); g.fillRect(x - 3, y - s - 1, 6, s * 2 + 2);
      g.fillStyle(V.color, a); g.fillRect(x - s, y - 2, s * 2, 4); g.fillRect(x - 2, y - s, 4, s * 2);
    }
  }

  drawOverlays() {
    const g = this.hpG;
    g.clear();
    const sg = this.shadowG;
    if (sg) { sg.clear(); sg.fillStyle(0x000000, CONFIG.view.shadowAlpha); }
    const bar = (x, y, w, h, frac, color, bg = 0x000000) => {
      g.fillStyle(bg, 0.7); g.fillRect(x - w / 2 - 1, y - 1, w + 2, h + 2);
      g.fillStyle(color, 1); g.fillRect(x - w / 2, y, w * Phaser.Math.Clamp(frac, 0, 1), h);
    };
    const v = this.view();
    const vis = (x, y, pad = 60) => x > v.x - pad && x < v.x + v.w + pad && y > v.y - pad && y < v.y + v.h + pad;
    const sq = CONFIG.view.squash;
    for (const e of this.enemies) {
      if (!e.alive || !vis(e.x, e.y, e.isBoss ? 220 : 60)) continue;
      if (sg && e.body && !(e.status.polyT > 0)) {
        const w = e.body.shadow || e.radius * CONFIG.view.shadowMul;
        sg.fillEllipse(e.x, e.y, w, w * (e.body.shadow ? CONFIG.view.kaijuSprite.shadowSquash : sq));
      }
      if (e.elite) {   // elite ring in its first affix's colour; a lieutenant's is double
        const c = CONFIG.elites.types[e.elite.affixes[0]].color;
        if (!e.elite.lt && e.label) e.label.setVisible(e === this.hovered || e === this.inspectTarget);
        g.lineStyle(2, c, 0.55); g.strokeEllipse(e.x, e.y, (e.radius + 5) * 2, (e.radius + 5) * 1.2);
        if (e.elite.lt) g.strokeEllipse(e.x, e.y, (e.radius + 10) * 2, (e.radius + 10) * 1.2);
        if (e.shieldHp > 0) { g.lineStyle(2, CONFIG.elites.types.shielded.color, 0.45); g.strokeCircle(e.x, bodyY(e), e.radius + 3); }
      }
      if (e.hp < e.maxHp || e.isBoss || e.elite) bar(e.x, headY(e) - 8, e.barWidth, e.isBoss ? 6 : e.elite ? 4 : 2, e.hp / e.maxHp, e.isBoss ? 0xff3030 : 0xe04040);
      if (e.stunned) { g.fillStyle(e.status.frozen ? 0x9fe9ff : 0xffd23f, 1); g.fillCircle(e.x - 5, headY(e) - 14, 2.5); g.fillCircle(e.x + 5, headY(e) - 14, 2.5); }
      if (e.status.tauntT > 0) { g.fillStyle(0xffb347, 1); g.fillRect(e.x - 1.5, headY(e) - 20, 3, 7); g.fillRect(e.x - 1.5, headY(e) - 11, 3, 2.5); }
    }
    for (const a of this.allies) {
      if (!a.alive || !vis(a.x, a.y)) continue;
      if (sg && a.body && !(a.status.polyT > 0)) {
        const w = a.body.shadow || a.radius * CONFIG.view.shadowMul;
        sg.fillEllipse(a.x, a.y, w, w * (a.body.shadow ? CONFIG.view.kaijuSprite.shadowSquash : sq));
      }
      if (a.hp < a.maxHp) bar(a.x, headY(a) - 7, 20, 3, a.hp / a.maxHp, 0x4ade80);
    }
    const k = this.keep;
    bar(k.x, k.ry - k.height - 22, 140, 8, k.hp / k.maxHp, 0x4ade80);
    if (k.alive && k.invulnerable) {   // shield dome while a lane tower still stands
      const domeR = k.radius + 16;
      g.fillStyle(0x60a5fa, 0.04); g.fillCircle(k.x, k.y - k.height / 2, domeR);
      g.lineStyle(2, 0x93c5fd, 0.25); g.strokeCircle(k.x, k.y - k.height / 2, domeR);
    }
    for (const s of this.towers) if (s.alive && vis(s.x, s.y)) bar(s.x, headY(s) - 10, 56, 5, s.hp / s.maxHp, 0x4ade80);
    for (const s of this.buildings) if (s.alive && s.hp < s.maxHp && vis(s.x, s.y)) bar(s.x, headY(s) - 6, 44, 4, s.hp / s.maxHp, 0x4ade80);
    for (const h of this.heroes) {
      if (!h.alive || !vis(h.x, h.y)) continue;
      if (h.baseHealing) this.drawBaseHeal(g, h);
      bar(h.x, headY(h) - 12, 44, 5, h.hp / h.maxHp, h.player ? h.player.color : 0x38bdf8);   // seat colour
      // Protection is one bubble, thicker with a shield up; Runic Ward fades over its last second.
      const ward = h.wardHp > 0 ? Math.min(1, h.wardT) : 0, guard = h.shieldHp > 0 ? 1 : Math.max(ward, h.status.armorT > 0 ? 0.6 : 0);
      if (guard > 0) { g.lineStyle(h.shieldHp > 0 || ward ? 2.5 : 1.5, Area.tones(h.id).ally, 0.55 * guard); g.strokeEllipse(h.x, h.y, (h.radius + 9) * 2, (h.radius + 9) * 2 * sq); }
      if (h.stunned) { g.fillStyle(0xffd23f, 1); g.fillCircle(h.x - 6, headY(h) - 20, 3); g.fillCircle(h.x + 6, headY(h) - 20, 3); }
    }
    this.drawThreat();
    if (this.coop) this.drawNameTags(vis);
    if (this.mapEvents) this.mapEvents.draw();

    // indicators
    const ig = this.indG;
    ig.clear();
    const w = this.pointerWorld(), h = this.me.hero;
    if (h.alive && !this.spectate) {   // a bot's orders are not shown
      if (h.aiming) Feel.as(h.id, () => h.kit.drawIndicator(ig, h.aiming, w.x, w.y));   // in its colour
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
      const u = this.hovered = this.unitAt(w.x, w.y);   // hover ring on any inspectable unit
      if (u) { ig.lineStyle(2, u.team === 'enemy' ? 0xff4040 : 0xffd23f, 0.6); this.strokeUnitRing(ig, u, 4); }
    }
    this.build.drawGhost(ig, w.x, w.y);
    this.drawBuildGrid();
    const sel = this.build.selected;
    if (sel && sel.alive) {
      if (sel === this.keep) {
        ig.lineStyle(2, 0xffd23f, 0.9); ig.strokeRect(k.rx - 8, k.ry - 8, k.rw + 16, k.rh + 16);
        const atk = k.def.attack; if (atk) { ig.lineStyle(1.5, 0xffd23f, 0.3); ig.strokeCircle(k.x, k.y, atk.range); }
      } else {
        const s = CONFIG.px(sel.fp);
        ig.lineStyle(2, 0xffd23f, 0.9); ig.strokeRect(CONFIG.px(sel.tx) - 2, CONFIG.px(sel.ty) - 2, s + 4, s + 4);
        if (sel.range) { ig.lineStyle(1.5, 0xffd23f, 0.4); ig.strokeCircle(sel.x, sel.y, sel.range); }
      }
    }
    const ins = this.inspectTarget;   // inspected unit: the same gold ring
    if (ins && ins.alive) { ig.lineStyle(2, 0xffd23f, 0.9); this.strokeUnitRing(ig, ins, 6); }
  }
}
