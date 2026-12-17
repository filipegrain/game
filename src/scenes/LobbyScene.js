// The lobby every game starts from (MenuScene's PLAY), solo or not. Left: your hero and its skills (the menu's picks).
// Right, on top: the local party, you plus up to CONFIG.coop.maxPlayers - 1 bots, each with its hero and skills (HERO &
// SKILLS opens MenuScene in bot mode) and its playstyle (a CONFIG.sim.strategies key, driving a SimBot); the bots are saved in
// localStorage under PARTY_KEY. START plays it in this browser through LoadingScene with data.party: alone it is single
// player, with a bot it is co-op and plays by the online rules (GameScene.coop: nothing pauses, no wave skips, gold
// split 1/N, co-op scaling). Below: online co-op, which connects to the co-op server that served this page
// (NetClient), then CREATE ROOM or JOIN a room by its 4-letter code with the name typed in here. In the room: the
// seats (name, hero, ready, online), a hero change (skills: this browser's saved picks for that hero, set on the
// menu), READY, and START for the host once the others are ready. The room's `start` goes through LoadingScene to
// GameScene with data.online. A drop reconnects with the seat saved in sessionStorage; REJOIN takes back a seat saved
// before a reload.
// MAP (left of START, both bottom right): the map the game is played on, a MAPS id saved in localStorage under MAP_KEY. In a room the host
// picks it for everyone (sent with { t: 'lobby', map }); the others see the host's pick.
// DIFFICULTY (left of MAP): a CONFIG.difficulty key, cycled by a click and saved under DIFF_KEY; in a room the host's
// pick (sent with { t: 'lobby', difficulty }).
//
// data: { hero } (the menu's pick; its skills are the saved picks), botResult (MenuScene bot mode's DONE: { index,
// hero, skills } for that bot), error (why the last online game ended).

const LOBBY = { left: 60, right: 520, top: 110, width: 700, actionW: 240, mapW: 260, actionGap: 12, actionH: 48, actionY: 640, rowH: 44, rowGap: 4, fieldH: 44, nameMax: 16, codeLen: 4, codeChars: /^[A-HJKMNP-Z2-9]$/ };
const NAME_KEY = 'cd_name';
const PARTY_KEY = 'cd_party';   // localStorage: the local game's bots, [{ hero, skills, strategy }]
const MAP_KEY = 'cd_map';       // localStorage: the picked map's MAPS id
const DIFF_KEY = 'cd_difficulty';   // localStorage: the picked CONFIG.difficulty key
const MUTATORS_KEY = 'cd_mutators'; // localStorage: active mutator ids

// A lobby seat's dot: the seat's colour ring with the hero's colour inside.
function seatDot(g, x, y, seat, heroColor) {
  g.fillStyle(CONFIG.playerColor(seat), 1); g.fillCircle(x, y, 12);
  g.fillStyle(heroColor, 1); g.fillCircle(x, y, 7);
}

class LobbyScene extends Phaser.Scene {
  constructor() { super('LobbyScene'); }

  init(data) {
    this.hero = data.hero || 'warrior';
    this.status = data.error || '';
    this.statusBad = !!data.error;
    let name = '';
    try { name = localStorage.getItem(NAME_KEY) || ''; } catch (e) { /* ignore */ }
    this.name = name;
    this.code = '';
    this.bots = LobbyScene.loadBots();
    this.styleOpen = null;   // the bot whose STYLE select is open
    this.mapOpen = false;    // the MAP select is open
    this.mutOpen = false;    // the MUTATORS popover is open
    this.local = { map: LobbyScene.loadMap(), difficulty: LobbyScene.loadDifficulty(), mutators: LobbyScene.loadMutators() };   // the local game's match
    const r = data.botResult, edited = r && this.bots[r.index];
    if (edited) { edited.hero = r.hero; edited.skills = Hero.loadout(r.hero, r.skills); LobbyScene.saveBots(this.bots); }
    this.focus = name ? 'code' : 'name';   // the text field keys type into
    this.room = null;     // the last { t: 'lobby' } message while seated
    this.lostT = null;    // s since the connection dropped while seated
    this.retryT = 0;
  }

  create() {
    Resolution.fit(this);   // the VIEW_W × VIEW_H layout fills the canvas at the chosen resolution
    SpriteBank.install(this);
    this.cameras.main.setBackgroundColor('#0b1622');
    this.input.mouse.disableContextMenu();
    this.net = new NetClient();
    this.layer = null;
    this.input.keyboard.on('keydown', (e) => this.onKey(e));
    this.render();
    addFullscreenButtonWide(this, 8, 28);   // always-visible fullscreen toggle (above the rebuilt layer)
  }

  // The local game's bots (PARTY_KEY), cleaned up: known heroes, full loadouts, known playstyles.
  static loadBots() {
    let saved = [];
    try { saved = JSON.parse(localStorage.getItem(PARTY_KEY) || '[]'); } catch (e) { /* ignore */ }
    if (!Array.isArray(saved)) return [];
    return saved.filter(b => b && CONFIG.heroes[b.hero]).slice(0, CONFIG.coop.maxPlayers - 1).map(b => ({
      hero: b.hero, skills: Hero.loadout(b.hero, b.skills),
      strategy: CONFIG.sim.strategies[b.strategy] ? b.strategy : CONFIG.coop.botStrategy,
    }));
  }
  // A bot's name by its index in the party's bots (player 1 is you).
  static botName(i) { return 'Bot ' + (i + 2); }
  // A bot's default skills for a hero: its first balance-sim loadout (unknown heroes get Hero.loadout's defaults).
  static botSkills(hero) { return Object.values(CONFIG.sim.loadouts[hero] || {})[0]; }
  static saveBots(bots) { try { localStorage.setItem(PARTY_KEY, JSON.stringify(bots)); } catch (e) { /* ignore */ } }
  // The saved map pick (MAP_KEY) if MAPS still has it, else the first map.
  static loadMap() {
    let id = null;
    try { id = localStorage.getItem(MAP_KEY); } catch (e) { /* ignore */ }
    return CONFIG.mapById(id).id;
  }
  // The saved difficulty pick (DIFF_KEY) if CONFIG.difficulty still has it, else the default.
  static loadDifficulty() {
    let id = null;
    try { id = localStorage.getItem(DIFF_KEY); } catch (e) { /* ignore */ }
    return CONFIG.isDifficulty(id) ? id : CONFIG.defaultDifficulty;
  }
  static loadMutators() {
    let list = [];
    try { list = JSON.parse(localStorage.getItem(MUTATORS_KEY) || '[]'); } catch (e) { /* ignore */ }
    return Array.isArray(list) ? list.filter(id => Object.prototype.hasOwnProperty.call(CONFIG.mutators, id)) : [];
  }
  static saveMutators(list) { try { localStorage.setItem(MUTATORS_KEY, JSON.stringify(list)); } catch (e) { /* ignore */ } }

  // The { map, difficulty } on show: the room's (the host's pick) while seated, else the local game's.
  get match() { return this.room ? this.room.match : this.local; }

  say(msg, bad = false) { this.status = msg; this.statusBad = bad; this.render(); }

  // ---------------------------------------------------------------- actions
  hello(t, extra = {}) {
    if (!NetClient.available()) { this.say('O modo online exige abrir a página pelo servidor co-op (node server/server.mjs)', true); return; }
    this.saveName();
    this.net.connect({ t, name: this.name || 'Jogador', hero: this.hero, skills: Hero.loadout(this.hero), ...extra });
    this.say('Conectando…');
  }

  saveName() { try { localStorage.setItem(NAME_KEY, this.name); } catch (e) { /* ignore */ } }

  // ---------------------------------------------------------------- local party
  // A new bot: a hero nobody in the party plays yet (else the first), its first sim loadout, the default playstyle.
  addBot() {
    if (this.bots.length >= CONFIG.coop.maxPlayers - 1) return;
    const used = [this.hero, ...this.bots.map(b => b.hero)], heroes = Object.keys(CONFIG.heroes);
    const hero = heroes.find(h => !used.includes(h)) || heroes[0];
    this.bots.push({ hero, skills: Hero.loadout(hero, LobbyScene.botSkills(hero)), strategy: CONFIG.coop.botStrategy });
    LobbyScene.saveBots(this.bots);
    this.render();
  }

  removeBot(i) { this.bots.splice(i, 1); LobbyScene.saveBots(this.bots); this.render(); }

  // The STYLE select: open (or close) bot i's list of playstyles, then setStyle picks one of them.
  openStyle(i) { this.styleOpen = this.styleOpen === i ? null : i; this.render(); }
  closeStyle() { this.styleOpen = null; this.render(); }
  setStyle(i, key) {
    if (!CONFIG.sim.strategies[key] || !this.bots[i]) return;
    this.bots[i].strategy = key;
    this.styleOpen = null;
    LobbyScene.saveBots(this.bots);
    this.render();
  }

  // The MAP select: open (or close) the list, then setMap picks one (in a room, only the host's pick counts).
  openMap() { this.mapOpen = !this.mapOpen; this.mutOpen = false; this.render(); }
  setMap(id) {
    this.mapOpen = false;
    if (!CONFIG.isMap(id)) return;
    if (this.room) this.net.send({ t: 'lobby', map: id });
    else { this.local.map = id; try { localStorage.setItem(MAP_KEY, id); } catch (e) { /* ignore */ } }
    this.render();
  }

  openMutators() { this.mutOpen = !this.mutOpen; this.mapOpen = false; this.render(); }
  toggleMutator(id) {
    const cur = (this.match.mutators || []).slice();
    const idx = cur.indexOf(id);
    if (idx >= 0) cur.splice(idx, 1); else cur.push(id);
    if (this.room) this.net.send({ t: 'lobby', mutators: cur });
    else { this.local.mutators = cur; LobbyScene.saveMutators(cur); }
    this.render();
  }

  startDaily() {
    if (this.room || typeof Meta === 'undefined') return;
    this.startLocal(Meta.dailyMatch());
  }

  // DIFFICULTY: the next CONFIG.difficulty level (in a room, only the host's pick counts).
  cycleDifficulty() {
    const ids = Object.keys(CONFIG.difficulty), id = ids[(ids.indexOf(this.match.difficulty) + 1) % ids.length];
    if (this.room) this.net.send({ t: 'lobby', difficulty: id });
    else { this.local.difficulty = id; try { localStorage.setItem(DIFF_KEY, id); } catch (e) { /* ignore */ } }
    this.render();
  }

  // The menu's hero and skill grid in bot mode; DONE saves the bot and comes back here.
  editBot(i) {
    this.saveName();
    const b = this.bots[i];
    this.scene.start('MenuScene', { hero: b.hero, bot: { index: i, name: LobbyScene.botName(i), hero: b.hero, skills: b.skills, back: this.hero } });
  }

  // START: this browser plays the party, you first, then the bots (co-op rules once there is one).
  startLocal(match = { ...this.local }) {
    Sfx.resume();
    this.saveName();
    this.net.close();
    const party = [{ name: this.name || undefined, hero: this.hero, skills: Hero.loadout(this.hero) },
      ...this.bots.map((b, i) => ({ name: LobbyScene.botName(i), hero: b.hero, skills: b.skills, bot: true, strategy: b.strategy }))];
    Sfx.play('wave');
    this.scene.start('LoadingScene', { party, match });
  }

  createRoom() { this.hello('create'); }
  join() {
    if (this.code.length !== LOBBY.codeLen) { this.say('Digite o código da sala com ' + LOBBY.codeLen + ' letras', true); return; }
    this.hello('join', { code: this.code });
  }
  rejoin() {
    if (!NetClient.available() || !this.net.rejoin()) { this.say('Nenhuma partida para reconectar', true); return; }
    this.say('Reconectando…');
  }

  // LEAVE ROOM: give up the seat and come back to the lobby's home.
  leaveRoom() {
    this.net.leave();
    this.room = null; this.lostT = null;
    this.say('');
  }

  // BACK / Esc: to the menu with this hero.
  back() {
    this.net.close();
    this.saveName();
    this.scene.start('MenuScene', { hero: this.hero });
  }

  pickHero(hero) {
    if (hero === this.hero) return;
    this.hero = hero;
    if (this.room) this.net.send({ t: 'lobby', hero, skills: Hero.loadout(hero) });
    this.render();
  }

  // ---------------------------------------------------------------- messages
  update(time, delta) {
    const dt = Math.min(delta / 1000, 0.05);
    this.net.update(dt);
    while (this.net.inbox.length) {
      const m = this.net.inbox.shift();
      if (m.t === 'start') {   // the snapshots after it stay in the inbox for NetWorld
        this.scene.start('LoadingScene', { online: { net: this.net, you: m.you, players: m.players, match: m.match } });
        return;
      }
      this.onMessage(m);
    }
    if (this.lostT != null) {   // seated and dropped: take the seat back
      this.lostT += dt;
      if (this.lostT > CONFIG.net.rejoinFor) { this.lostT = null; this.room = null; NetClient.clearSeat(); this.say('Conexão perdida com a sala', true); }
      else if (this.net.state === 'closed' && (this.retryT -= dt) <= 0) { this.retryT = CONFIG.net.rejoinEvery; this.net.rejoin(); }
    }
  }

  onMessage(m) {
    if (m.t === 'lobby') {
      this.room = m;
      if (this.lostT != null) { this.lostT = null; this.status = 'Reconectado'; this.statusBad = false; }
      else if (this.status === 'Conectando…' || this.status === 'Reconectando…') this.status = '';
      const mine = m.players[m.you];
      if (mine) this.hero = mine.hero;
      this.render();
    } else if (m.t === 'error') {
      if (!this.room || /seat|room|started|full/i.test(m.msg)) {   // not seated: this attempt is over
        if (/seat|room with/i.test(m.msg)) NetClient.clearSeat();
        this.net.close();
        this.room = null; this.lostT = null;
      }
      this.say(m.msg, true);
    } else if (m.t === 'closed') {
      if (this.room) { this.lostT = 0; this.retryT = CONFIG.net.rejoinEvery; this.say('Conexão perdida — reconectando…', true); }
      else this.say('Não foi possível conectar ao servidor', true);
    }
  }

  // ---------------------------------------------------------------- keyboard
  onKey(e) {
    Sfx.resume();
    if (this.mapOpen) { if (e.key === 'Escape' || e.key === 'Enter') this.openMap(); return; }
    if (this.mutOpen) { if (e.key === 'Escape' || e.key === 'Enter') this.openMutators(); return; }
    if (this.room) return;
    if (this.styleOpen != null) { if (e.key === 'Escape' || e.key === 'Enter') this.closeStyle(); return; }
    if (e.key === 'Enter') { if (this.focus === 'code' && this.code) this.join(); else this.startLocal(); return; }
    if (e.key === 'Escape') { this.back(); return; }
    if (e.key === 'Tab') { this.focus = this.focus === 'name' ? 'code' : 'name'; this.render(); return; }
    if (e.key === 'Backspace') {
      if (this.focus === 'name') this.name = this.name.slice(0, -1); else this.code = this.code.slice(0, -1);
      this.render();
      return;
    }
    if (e.key.length !== 1) return;
    if (this.focus === 'name') {
      if (/[\p{L}\p{N} _.-]/u.test(e.key) && this.name.length < LOBBY.nameMax) this.name += e.key;
    } else {
      const c = e.key.toUpperCase();
      if (LOBBY.codeChars.test(c) && this.code.length < LOBBY.codeLen) this.code += c;
    }
    this.render();
  }

  // ---------------------------------------------------------------- screen
  // Rebuilt on every change (a handful of objects).
  render() {
    if (this.layer) this.layer.destroy(true);
    const L = this.layer = this.add.container(0, 0), W = CONFIG.VIEW_W;
    this.startBtn = null;   // the local START button (renderHome)
    const text = (x, y, s, size, color = '#ffffff', bold = true) => {
      const t = this.add.text(x, y, s, { fontFamily: FONT, fontSize: size + 'px', color, fontStyle: bold ? 'bold' : '' });
      L.add(t);
      return t;
    };
    const g = this.add.graphics();
    L.add(g);
    g.fillStyle(0x102033, 0.85); g.fillRect(0, 636, W, 84);
    g.lineStyle(2, 0x1e3a5f, 1); g.lineBetween(0, 636, W, 636);
    text(W / 2, 46, this.room ? 'SALA ONLINE' : 'JOGAR', 30, '#38bdf8').setOrigin(0.5);
    this.renderHero(L, g, text);
    if (this.room) this.renderRoom(L, g, text);
    else this.renderHome(L, g, text);
    if (this.status) text(W / 2, 610, this.status, 14, this.statusBad ? '#ff7a7a' : '#9ca3af').setOrigin(0.5);
    menuButton(this, L, LOBBY.left, 652, 150, 36, this.room ? 'SAIR DA SALA' : 'VOLTAR', () => (this.room ? this.leaveRoom() : this.back()), 0x102033, 0x1e3a5f, 13);
    const mutEditable = !this.room || this.room.you === this.room.host;
    const mutList = this.match.mutators || [];
    const threat = CONFIG.threatLevel(mutList);
    const mb = menuButton(this, L, LOBBY.left, 584, 174, 36, `AMEAÇA: ${threat}  (${mutList.length})`, () => this.openMutators(), 0x2a1420, threat > 0 ? 0xf97316 : 0x4b5563, 12);
    if (!mutEditable) mb.r.disableInteractive();
    if (!this.room && typeof Meta !== 'undefined') {
      const dm = Meta.dailyMatch(), db = Meta.dailyBestScore();
      const dName = CONFIG.mapById(dm.map).name.split(' ')[0];
      menuButton(this, L, LOBBY.left + 184, 584, 228, 36, `DESAFIO DIÁRIO · ${dName}` + (db ? ` (${db})` : ''), () => this.startDaily(), 0x162a3d, 0xffd23f, 11);
    }
    if (!this.room && this.styleOpen != null && this.bots[this.styleOpen]) this.renderStyleSelect(L, text);
    if (this.mapOpen) this.renderMapSelect(L, text);
    if (this.mutOpen) this.renderMutatorsSelect(L, text);
  }

  renderMutatorsSelect(L, text) {
    const keys = Object.keys(CONFIG.mutators), cur = this.match.mutators || [];
    const w = 480, rh = 54, x = LOBBY.left, y = 576 - keys.length * rh - 44;
    const blocker = this.add.rectangle(0, 0, CONFIG.VIEW_W, CONFIG.VIEW_H, 0x000000, 0.35).setOrigin(0).setInteractive();
    blocker.on('pointerdown', () => this.openMutators());
    const back = this.add.rectangle(x, y, w, keys.length * rh + 40, 0x0b1220).setOrigin(0).setStrokeStyle(2, 0xf97316).setInteractive();
    L.add([blocker, back]);
    const threat = CONFIG.threatLevel(cur);
    text(x + 14, y + 12, `PROTOCOLOS DE AMEAÇA  ·  NÍVEL ${threat}  (+${Math.round(threat * CONFIG.score.threatBonusPerLevel * 100)}% PONTOS)`, 11, '#f97316');
    keys.forEach((id, i) => {
      const mu = CONFIG.mutators[id], on = cur.includes(id), ry = y + 34 + i * rh;
      const r = this.add.rectangle(x + 6, ry, w - 12, rh - 4, on ? 0x3b1a14 : 0x111827).setOrigin(0).setInteractive({ useHandCursor: true });
      r.on('pointerover', () => r.setFillStyle(on ? 0x4a221a : 0x1f2937));
      r.on('pointerout', () => r.setFillStyle(on ? 0x3b1a14 : 0x111827));
      r.on('pointerdown', () => { Sfx.resume(); Sfx.play('click'); this.toggleMutator(id); });
      L.add(r);
      text(x + 16, ry + 8, (on ? '[✓] ' : '[ ] ') + mu.name, 13, on ? '#ffd23f' : '#ffffff');
      text(x + w - 18, ry + 9, '+' + mu.pts + ' AMEAÇA', 11, '#f97316').setOrigin(1, 0);
      text(x + 16, ry + 28, mu.desc, 11, '#9ca3af', false).setWordWrapWidth(w - 32);
    });
  }

  // The bottom-right action row: the main button (START, or READY for a room's guest) in the corner, the MAP button
  // on its left and the DIFFICULTY button left of that. → the main button.
  actionRow(L, text, label, fn, fill, stroke, mapEditable) {
    const A = LOBBY, x = A.right + A.width - A.actionW;
    const b = menuButton(this, L, x, A.actionY, A.actionW, A.actionH, label, fn, fill, stroke, 18);
    const mapRight = x - A.actionGap;
    this.mapButton(L, text, mapRight, A.actionY, A.actionH, mapEditable);
    const dx = A.right, dw = mapRight - A.mapW - A.actionGap - dx, d = CONFIG.difficulty[this.match.difficulty] || CONFIG.diff;
    const db = menuButton(this, L, dx, A.actionY, dw, A.actionH, d.name.toUpperCase() + (mapEditable ? '  ⟳' : ''), () => this.cycleDifficulty(), 0x3a1a2a, 0xff7ab0, 14);
    if (!mapEditable) db.r.disableInteractive();
    text(dx, A.actionY - 22, 'DIFICULDADE · ' + d.desc, 11, '#9ca3af', false);
    return b;
  }

  // The MAP button (right-aligned at `right`, row y): the open select opens above it. Read-only for a room's guests.
  mapButton(L, text, right, y, h, editable) {
    const d = CONFIG.mapById(this.match.map), w = LOBBY.mapW;
    const b = menuButton(this, L, right - w, y, w, h, 'MAPA: ' + d.name.toUpperCase() + (editable ? (this.mapOpen ? '  ▾' : '  ▴') : ''), () => this.openMap(), 0x102033, 0x38bdf8, 14);
    if (!editable) b.r.disableInteractive();
    this.mapAnchor = { right, top: y - 4 };
  }

  // The open MAP select, drawn over everything: one row per MAPS entry (a picture of its tiles, name, size and desc),
  // the current one marked. A click outside the list closes it.
  renderMapSelect(L, text) {
    const cur = this.match.map, w = 460, rh = 64, x = this.mapAnchor.right - w;
    const y = Math.max(12, this.mapAnchor.top - MAPS.length * rh - 8);
    const blocker = this.add.rectangle(0, 0, CONFIG.VIEW_W, CONFIG.VIEW_H, 0x000000, 0.25).setOrigin(0).setInteractive();
    blocker.on('pointerdown', () => this.openMap());
    const back = this.add.rectangle(x, y, w, MAPS.length * rh + 8, 0x0b1220).setOrigin(0).setStrokeStyle(2, 0x7cf29a).setInteractive();
    L.add([blocker, back]);
    MAPS.forEach((m, i) => {
      const on = m.id === cur, ry = y + 4 + i * rh;
      const r = this.add.rectangle(x + 4, ry, w - 8, rh - 2, on ? 0x1e3a2f : 0x0b1220).setOrigin(0).setInteractive({ useHandCursor: true });
      r.on('pointerover', () => r.setFillStyle(on ? 0x285040 : 0x1f2937));
      r.on('pointerout', () => r.setFillStyle(on ? 0x1e3a2f : 0x0b1220));
      r.on('pointerdown', () => { Sfx.resume(); Sfx.play('click'); this.setMap(m.id); });
      L.add(r);
      const g = this.add.graphics();
      L.add(g);
      LobbyScene.drawMapThumb(g, m, x + 10, ry + 5, 96, rh - 12);
      text(x + 118, ry + 8, (on ? '✓ ' : '') + m.name, 14, on ? '#38bdf8' : '#ffffff');
      text(x + w - 12, ry + 9, m.grid[0].length + '×' + m.grid.length + ' · ' + m.spawns.length + ' rotas', 10, '#6b7280', false).setOrigin(1, 0);
      text(x + 118, ry + 30, m.desc || '', 11, '#9ca3af', false).setWordWrapWidth(w - 130);
    });
  }

  // A small picture of map m's tiles (one rect per run of equal tiles), the Keep in gold and the spawns in red, fitted
  // into w × h at (x, y).
  static drawMapThumb(g, m, x, y, w, h) {
    const W = m.grid[0].length, H = m.grid.length, s = Math.min(w / W, h / H), ox = x + (w - W * s) / 2, oy = y + (h - H * s) / 2;
    const colors = Object.fromEntries(EDITOR_TILES.map(d => [d.ch, d.color]));   // the map editor's palette
    m.grid.forEach((row, ty) => {
      for (let tx = 0; tx < row.length;) {
        let e = tx + 1;
        while (e < row.length && row[e] === row[tx]) e++;
        g.fillStyle(colors[row[tx]] ?? 0x3f454d, 1).fillRect(ox + tx * s, oy + ty * s, (e - tx) * s + 0.5, s + 0.5);
        tx = e;
      }
    });
    const k = m.keep;
    g.fillStyle(0xffd23f, 1).fillRect(ox + k.x * s, oy + k.y * s, k.w * s, k.h * s);
    g.fillStyle(0xff5050, 1);
    for (const sp of m.spawns) g.fillCircle(ox + sp.x * s, oy + sp.y * s, 2.5);
    g.lineStyle(1, 0x374151, 1).strokeRect(ox, oy, W * s, H * s);
  }

  // The open STYLE select, drawn over everything: one row per CONFIG.sim.strategies entry (name and what it does), the
  // bot's current one marked, hanging below its STYLE button. A click outside the list closes it.
  renderStyleSelect(L, text) {
    const k = this.styleOpen, cur = this.bots[k].strategy, keys = Object.keys(CONFIG.sim.strategies);
    const w = 340, rh = 30, right = LOBBY.right + 654, x = right - w;
    const y = LOBBY.top + (k + 1) * (LOBBY.rowH + LOBBY.rowGap) + 34;
    const blocker = this.add.rectangle(0, 0, CONFIG.VIEW_W, CONFIG.VIEW_H, 0x000000, 0.25).setOrigin(0).setInteractive();
    blocker.on('pointerdown', () => this.closeStyle());
    const back = this.add.rectangle(x, y, w, keys.length * rh + 8, 0x0b1220).setOrigin(0).setStrokeStyle(2, 0xffd23f).setInteractive();
    L.add([blocker, back]);
    keys.forEach((key, i) => {
      const st = CONFIG.sim.strategies[key], on = key === cur, ry = y + 4 + i * rh;
      const r = this.add.rectangle(x + 4, ry, w - 8, rh - 2, on ? 0x3a2f0a : 0x0b1220).setOrigin(0).setInteractive({ useHandCursor: true });
      r.on('pointerover', () => r.setFillStyle(on ? 0x4a3d12 : 0x1f2937));
      r.on('pointerout', () => r.setFillStyle(on ? 0x3a2f0a : 0x0b1220));
      r.on('pointerdown', () => { Sfx.resume(); Sfx.play('click'); this.setStyle(k, key); });
      L.add(r);
      text(x + 14, ry + rh / 2 - 1, (on ? '✓ ' : '') + st.label, 13, on ? '#ffd23f' : '#ffffff').setOrigin(0, 0.5);
      text(x + 128, ry + rh / 2 - 1, st.desc || '', 11, '#9ca3af', false).setOrigin(0, 0.5);
    });
  }

  // Left: the hero tabs, the hero standing on its ring, its skills (picked on the menu).
  renderHero(L, g, text) {
    const heroes = Object.keys(CONFIG.heroes), X = LOBBY.left;
    const gap = 6, tw = Math.floor((396 - (heroes.length - 1) * gap) / heroes.length);
    text(X, LOBBY.top - 22, 'SEU MECH', 11, '#9ca3af');
    heroes.forEach((key, i) => {
      const d = CONFIG.heroes[key], on = key === this.hero;
      const label = heroes.length >= 4 ? d.name.split(' ')[0].toUpperCase() : d.name.toUpperCase();
      const b = menuButton(this, L, X + i * (tw + gap), LOBBY.top, tw, 40, label, () => this.pickHero(key), on ? 0x1e3a5f : 0x102033, on ? d.color : 0x1e3a5f, 11);
      b.r.setStrokeStyle(on ? 3 : 2, on ? d.color : 0x374151);
    });
    const ring = addHeroOnRing(this, g, this.hero, X + 196, 400, 150, SpriteBank.view(this.hero).loadingScale * 0.8);
    if (ring) L.add(ring);
    const skills = Hero.loadout(this.hero), S = CONFIG.skills[this.hero], y0 = 452;
    skills.forEach((id, i) => {
      const def = S[id], y = y0 + i * 26;
      drawSkillIcon(g, def, X + 12, y + 9, 8);
      text(X + 28, y, SKILL_KEYS[i] + '  ' + def.name, 14, def.ult ? ULT_STYLE.css : '#e5e7eb');
    });
    text(X + 28, y0 + skills.length * 26 + 4, NATIVE_NOTE, 11, NATIVE_STYLE.css);
  }

  field(L, g, text, x, y, w, label, value, key) {
    const on = this.focus === key;
    text(x, y - 20, label, 11, '#9ca3af');
    const r = this.add.rectangle(x, y, w, LOBBY.fieldH, 0x0b1119).setOrigin(0).setStrokeStyle(2, on ? 0xffd23f : 0x374151).setInteractive({ useHandCursor: true });
    r.on('pointerdown', () => { this.focus = key; this.render(); });
    L.add(r);
    text(x + 12, y + LOBBY.fieldH / 2, value + (on ? '_' : ''), 20, value ? '#ffffff' : '#6b7280').setOrigin(0, 0.5);
  }

  // The local party (you, the bots, an ADD BOT seat) and START, then online co-op below it.
  renderHome(L, g, text) {
    const X = LOBBY.right, W = LOBBY.width, max = CONFIG.coop.maxPlayers, rowY = (i) => LOBBY.top + i * (LOBBY.rowH + LOBBY.rowGap);
    text(X, LOBBY.top - 22, 'EQUIPE  ·  VOCÊ + ATÉ ' + (max - 1) + ' BOTS  ·  ESTE COMPUTADOR', 11, '#9ca3af');
    const skillLine = (hero, ids) => ids.map(id => CONFIG.skills[hero][id].name).join('  ·  ');
    for (let i = 0; i < max; i++) {
      const y = rowY(i), bot = i > 0 ? this.bots[i - 1] : null;
      if (i > 0 && !bot) {
        g.lineStyle(1, 0x1e3a5f, 1); g.strokeRect(X, y, W, LOBBY.rowH);
        if (i - 1 === this.bots.length) {
          text(X + 20, y + LOBBY.rowH / 2, 'vaga livre', 14, '#4b5563', false).setOrigin(0, 0.5);
          menuButton(this, L, X + W - 168, y + 4, 156, 36, '+ ADICIONAR BOT', () => this.addBot(), 0x24563a, 0x7cf29a, 13);
        }
        continue;
      }
      const hero = bot ? bot.hero : this.hero, d = CONFIG.heroes[hero];
      g.fillStyle(i === 0 ? 0x142840 : 0x102033, 1); g.fillRect(X, y, W, LOBBY.rowH);
      g.lineStyle(2, i === 0 ? 0x38bdf8 : 0x1e3a5f, 1); g.strokeRect(X, y, W, LOBBY.rowH);
      seatDot(g, X + 30, y + LOBBY.rowH / 2, i, d.color);
      text(X + 54, y + 5, (bot ? LobbyScene.botName(i - 1) : this.name ? this.name + ' (você)' : 'Você') + '  ·  ' + d.name, 16);
      text(X + 54, y + 25, skillLine(hero, bot ? bot.skills : Hero.loadout(hero)), 11, '#9ca3af', false);
      if (!bot) continue;
      const st = CONFIG.sim.strategies[bot.strategy], k = i - 1;
      menuButton(this, L, X + 386, y + 9, 104, 26, 'TROCAR MECH', () => this.editBot(k), 0x1e3a5f, 0x38bdf8, 10);
      menuButton(this, L, X + 498, y + 9, 156, 26, 'ESTILO: ' + st.label.toUpperCase() + (this.styleOpen === k ? '  ▴' : '  ▾'), () => this.openStyle(k), 0x3a2f0a, 0xffd23f, 10);
      menuButton(this, L, X + 662, y + 9, 28, 26, 'X', () => this.removeBot(k), 0x5a2a2a, 0xff6060, 11);
    }
    const sy = rowY(max) + 2;
    this.startBtn = this.actionRow(L, text, 'INICIAR', () => this.startLocal(), 0x7a2a2a, 0xff6060, true);
    text(X, sy + 4, this.bots.length ? 'regras co-op, igual online: sem pausa, sem pular ondas, créditos divididos'
      : 'solo: pausa e pular ondas liberados', 12, '#9ca3af', false);

    const oy = sy + 34, online = NetClient.available();
    text(X, oy, 'CO-OP ONLINE', 11, '#9ca3af');
    const fy = oy + 40;
    this.field(L, g, text, X, fy, 220, 'SEU NOME', this.name, 'name');
    this.field(L, g, text, X + 232, fy, 120, 'CÓDIGO', this.code, 'code');
    menuButton(this, L, X + 364, fy, 100, LOBBY.fieldH, 'ENTRAR', () => this.join(), 0x24563a, 0x7cf29a, 15).set(online);
    menuButton(this, L, X + 476, fy, W - 476, LOBBY.fieldH, 'CRIAR SALA', () => this.createRoom(), 0x1e3a5f, 0x38bdf8, 15).set(online);
    const seat = online && NetClient.savedSeat();
    if (seat) menuButton(this, L, X, fy + 56, 360, 36, 'RECONECTAR À SALA ' + seat.code, () => this.rejoin(), 0x3a2f0a, 0xffd23f, 14);
    text(X, fy + (seat ? 104 : 58), online ? 'CRIAR SALA e compartilhe o código, ou digite o código e clique em ENTRAR. Tab alterna campos.'
      : 'O modo online exige abrir a página pelo servidor co-op (node server/server.mjs).', 12, '#6b7280', false);
  }

  renderRoom(L, g, text) {
    const m = this.room, X = LOBBY.right, me = m.players[m.you], host = m.you === m.host;
    text(X, LOBBY.top - 22, 'CÓDIGO DA SALA', 11, '#9ca3af');
    text(X, LOBBY.top - 6, m.code, 44, '#ffd23f');
    text(X + 150, LOBBY.top + 14, 'compartilhe: até ' + (m.max - 1) + ' amigos podem entrar', 13, '#9ca3af', false);
    const seatY = (i) => LOBBY.top + 76 + i * 64;
    for (let i = 0; i < m.max; i++) {
      const p = m.players[i], y = seatY(i);
      g.fillStyle(i === m.you ? 0x142840 : 0x102033, 1); g.fillRect(X, y, 700, 56);
      g.lineStyle(2, i === m.you ? 0x38bdf8 : 0x1e3a5f, 1); g.strokeRect(X, y, 700, 56);
      if (!p) { text(X + 20, y + 28, 'vaga livre', 14, '#4b5563', false).setOrigin(0, 0.5); continue; }
      const d = CONFIG.heroes[p.hero];
      seatDot(g, X + 30, y + 28, i, d.color);
      text(X + 54, y + 10, p.name + (i === m.you ? ' (você)' : ''), 18);
      text(X + 54, y + 34, d.name, 12, '#9ca3af', false);
      const tags = [i === m.host ? ['ANFITRIÃO', '#93c5fd'] : p.ready ? ['PRONTO', '#7cf29a'] : ['NÃO PRONTO', '#9ca3af']];
      if (!p.online) tags.push(['OFFLINE', '#ef4444']);
      tags.forEach(([t, c], k) => text(X + 690 - k * 110, y + 28, t, 14, c).setOrigin(1, 0.5));
    }
    const others = m.players.filter((p, i) => i !== m.host), sy = seatY(m.max) + 10;
    if (host) {
      const ok = others.every(p => p.ready) && m.players.every(p => p.online);
      this.actionRow(L, text, 'INICIAR', () => this.net.send({ t: 'start' }), 0x7a2a2a, 0xff6060, true).set(ok);
      text(X, sy, ok ? (others.length ? 'todos estão prontos' : 'inicie solo ou aguarde seus amigos') : 'aguardando todos ficarem PRONTO', 13, '#9ca3af', false);
    } else {
      this.actionRow(L, text, me.ready ? 'NÃO PRONTO' : 'PRONTO', () => this.net.send({ t: 'lobby', ready: !me.ready }),
        me.ready ? 0x102033 : 0x24563a, me.ready ? 0x1e3a5f : 0x7cf29a, false);
      text(X, sy, 'o anfitrião escolhe o mapa e a dificuldade e inicia a partida', 13, '#9ca3af', false);
    }
  }
}
