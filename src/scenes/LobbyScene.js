// PLAY ONLINE (MenuScene): connects to the co-op server that served this page (NetClient), then CREATE ROOM or JOIN a
// room by its 4-letter code with a name typed in here. In the room: the seats (name, hero, ready, online), a hero
// change (skills: this browser's saved picks for that hero, set on the menu), READY, and START for the host once the
// others are ready. The room's `start` goes through LoadingScene to GameScene with data.online. A drop reconnects with
// the seat saved in sessionStorage; the menu offers REJOIN for a seat saved before a reload.
//
// data: { hero, skills } (the menu's picks), rejoin (take the saved seat back), error (why the last game ended).

const LOBBY = { left: 60, right: 520, top: 110, fieldH: 44, nameMax: 16, codeLen: 4, codeChars: /^[A-HJKMNP-Z2-9]$/ };
const NAME_KEY = 'cd_name';

class LobbyScene extends Phaser.Scene {
  constructor() { super('LobbyScene'); }

  init(data) {
    this.hero = data.hero || 'warrior';
    this.status = data.error || '';
    this.statusBad = !!data.error;
    this.rejoining = !!data.rejoin;
    let name = '';
    try { name = localStorage.getItem(NAME_KEY) || ''; } catch (e) { /* ignore */ }
    this.name = name;
    this.code = '';
    this.focus = name ? 'code' : 'name';   // the text field keys type into
    this.room = null;     // the last { t: 'lobby' } message while seated
    this.lostT = null;    // s since the connection dropped while seated
    this.retryT = 0;
  }

  create() {
    SpriteBank.install(this);
    this.cameras.main.setBackgroundColor('#0f1a12');
    this.input.mouse.disableContextMenu();
    this.net = new NetClient();
    this.layer = null;
    this.input.keyboard.on('keydown', (e) => this.onKey(e));
    if (this.rejoining) this.rejoin();
    this.render();
  }

  // The saved picks for a hero (the menu writes them).
  skillsFor(hero) {
    let saved = {};
    try { saved = JSON.parse(localStorage.getItem(LOADOUT_KEY) || '{}'); } catch (e) { /* ignore */ }
    return Hero.loadout(hero, Array.isArray(saved[hero]) ? saved[hero] : []);
  }

  say(msg, bad = false) { this.status = msg; this.statusBad = bad; this.render(); }

  // ---------------------------------------------------------------- actions
  hello(t, extra = {}) {
    if (!NetClient.available()) { this.say('Online play needs the page opened from the co-op server (node server/server.mjs)', true); return; }
    try { localStorage.setItem(NAME_KEY, this.name); } catch (e) { /* ignore */ }
    this.net.connect({ t, name: this.name || 'Player', hero: this.hero, skills: this.skillsFor(this.hero), ...extra });
    this.say('Connecting…');
  }

  createRoom() { this.hello('create'); }
  join() {
    if (this.code.length !== LOBBY.codeLen) { this.say('Type the ' + LOBBY.codeLen + '-letter room code', true); return; }
    this.hello('join', { code: this.code });
  }
  rejoin() {
    if (!NetClient.available() || !this.net.rejoin()) { this.say('No game to rejoin', true); return; }
    this.say('Rejoining…');
  }

  leave() {
    this.net.leave();
    this.scene.start('MenuScene', { hero: this.hero });
  }

  pickHero(hero) {
    if (hero === this.hero) return;
    this.hero = hero;
    if (this.room) this.net.send({ t: 'lobby', hero, skills: this.skillsFor(hero) });
    this.render();
  }

  // ---------------------------------------------------------------- messages
  update(time, delta) {
    const dt = Math.min(delta / 1000, 0.05);
    this.net.update(dt);
    while (this.net.inbox.length) {
      const m = this.net.inbox.shift();
      if (m.t === 'start') {   // the snapshots after it stay in the inbox for NetWorld
        this.scene.start('LoadingScene', { online: { net: this.net, you: m.you, players: m.players } });
        return;
      }
      this.onMessage(m);
    }
    if (this.lostT != null) {   // seated and dropped: take the seat back
      this.lostT += dt;
      if (this.lostT > CONFIG.net.rejoinFor) { this.lostT = null; this.room = null; NetClient.clearSeat(); this.say('Lost the connection to the room', true); }
      else if (this.net.state === 'closed' && (this.retryT -= dt) <= 0) { this.retryT = CONFIG.net.rejoinEvery; this.net.rejoin(); }
    }
  }

  onMessage(m) {
    if (m.t === 'lobby') {
      this.room = m;
      if (this.lostT != null) { this.lostT = null; this.status = 'Reconnected'; this.statusBad = false; }
      else if (this.status === 'Connecting…' || this.status === 'Rejoining…') this.status = '';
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
      if (this.room) { this.lostT = 0; this.retryT = CONFIG.net.rejoinEvery; this.say('Connection lost — reconnecting…', true); }
      else this.say('Could not reach the server', true);
    }
  }

  // ---------------------------------------------------------------- keyboard
  onKey(e) {
    Sfx.resume();
    if (this.room) return;
    if (e.key === 'Enter') { if (this.focus === 'code' && this.code) this.join(); else this.createRoom(); return; }
    if (e.key === 'Escape') { this.leave(); return; }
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
    const text = (x, y, s, size, color = '#ffffff', bold = true) => {
      const t = this.add.text(x, y, s, { fontFamily: FONT, fontSize: size + 'px', color, fontStyle: bold ? 'bold' : '' });
      L.add(t);
      return t;
    };
    const g = this.add.graphics();
    L.add(g);
    text(W / 2, 46, 'PLAY ONLINE', 30).setOrigin(0.5);
    this.renderHero(L, g, text);
    if (this.room) this.renderRoom(L, g, text);
    else this.renderHome(L, g, text);
    if (this.status) text(W / 2, 610, this.status, 14, this.statusBad ? '#ff7a7a' : '#9ca3af').setOrigin(0.5);
    menuButton(this, L, LOBBY.left, 652, 150, 36, this.room ? 'LEAVE ROOM' : 'BACK', () => this.leave(), 0x1f2937, 0x4b5563, 13);
  }

  // Left: the hero tabs, the hero standing on its ring, its skills (picked on the menu).
  renderHero(L, g, text) {
    const heroes = Object.keys(CONFIG.heroes), X = LOBBY.left, tw = 124;
    text(X, LOBBY.top - 22, 'HERO  (skills: your menu picks)', 11, '#9ca3af');
    heroes.forEach((key, i) => {
      const d = CONFIG.heroes[key], on = key === this.hero;
      const b = menuButton(this, L, X + i * (tw + 8), LOBBY.top, tw, 40, d.name.toUpperCase(), () => this.pickHero(key), on ? 0x2a3a5c : 0x111827, on ? d.color : 0x374151, 12);
      b.r.setStrokeStyle(on ? 3 : 2, on ? d.color : 0x374151);
    });
    const ring = addHeroOnRing(this, g, this.hero, X + 196, 400, 150, SpriteBank.view(this.hero).loadingScale * 0.8);
    if (ring) L.add(ring);
    const skills = this.skillsFor(this.hero), S = CONFIG.skills[this.hero];
    skills.forEach((id, i) => {
      const def = S[id], y = 470 + i * 26;
      drawSkillIcon(g, def, X + 12, y + 9, 8);
      text(X + 28, y, SKILL_KEYS[i] + '  ' + def.name, 14, def.ult ? ULT_STYLE.css : '#e5e7eb');
    });
  }

  field(L, g, text, x, y, w, label, value, key) {
    const on = this.focus === key;
    text(x, y - 20, label, 11, '#9ca3af');
    const r = this.add.rectangle(x, y, w, LOBBY.fieldH, 0x0b1119).setOrigin(0).setStrokeStyle(2, on ? 0xffd23f : 0x374151).setInteractive({ useHandCursor: true });
    r.on('pointerdown', () => { this.focus = key; this.render(); });
    L.add(r);
    text(x + 12, y + LOBBY.fieldH / 2, value + (on ? '_' : ''), 20, value ? '#ffffff' : '#6b7280').setOrigin(0, 0.5);
  }

  renderHome(L, g, text) {
    const X = LOBBY.right;
    this.field(L, g, text, X, LOBBY.top + 20, 360, 'YOUR NAME', this.name, 'name');
    menuButton(this, L, X, LOBBY.top + 84, 360, 48, 'CREATE ROOM', () => this.createRoom(), 0x7a2a2a, 0xff6060, 16);
    this.field(L, g, text, X, LOBBY.top + 186, 200, 'ROOM CODE', this.code, 'code');
    menuButton(this, L, X + 212, LOBBY.top + 186, 148, LOBBY.fieldH, 'JOIN', () => this.join(), 0x24563a, 0x7cf29a, 16);
    const seat = NetClient.savedSeat();
    if (seat) menuButton(this, L, X, LOBBY.top + 262, 360, 40, 'REJOIN ROOM ' + seat.code, () => this.rejoin(), 0x3a2f0a, 0xffd23f, 14);
    text(X, LOBBY.top + 330, 'Type your name, then CREATE ROOM and share its code,\nor type a friend\'s code and JOIN. Tab switches fields.', 13, '#9ca3af', false);
  }

  renderRoom(L, g, text) {
    const m = this.room, X = LOBBY.right, me = m.players[m.you], host = m.you === m.host;
    text(X, LOBBY.top - 22, 'ROOM CODE', 11, '#9ca3af');
    text(X, LOBBY.top - 6, m.code, 44, '#ffd23f');
    text(X + 150, LOBBY.top + 14, 'share it: up to ' + (m.max - 1) + ' friends can join', 13, '#9ca3af', false);
    for (let i = 0; i < m.max; i++) {
      const p = m.players[i], y = LOBBY.top + 76 + i * 64;
      g.fillStyle(i === m.you ? 0x1a2433 : 0x111827, 1); g.fillRect(X, y, 700, 56);
      g.lineStyle(2, i === m.you ? 0xffd23f : 0x374151, 1); g.strokeRect(X, y, 700, 56);
      if (!p) { text(X + 20, y + 28, 'open seat', 14, '#4b5563', false).setOrigin(0, 0.5); continue; }
      const d = CONFIG.heroes[p.hero];
      g.fillStyle(d.color, 1); g.fillCircle(X + 30, y + 28, 12);
      text(X + 54, y + 10, p.name + (i === m.you ? '  (you)' : ''), 18);
      text(X + 54, y + 34, d.name, 12, '#9ca3af', false);
      const tags = [i === m.host ? ['HOST', '#93c5fd'] : p.ready ? ['READY', '#7cf29a'] : ['NOT READY', '#9ca3af']];
      if (!p.online) tags.push(['OFFLINE', '#ef4444']);
      tags.forEach(([t, c], k) => text(X + 690 - k * 110, y + 28, t, 14, c).setOrigin(1, 0.5));
    }
    const others = m.players.filter((p, i) => i !== m.host);
    if (host) {
      const ok = others.every(p => p.ready) && m.players.every(p => p.online);
      const b = menuButton(this, L, X, LOBBY.top + 284, 240, 48, 'START', () => this.net.send({ t: 'start' }), 0x7a2a2a, 0xff6060, 18);
      b.set(ok);
      text(X + 256, LOBBY.top + 308, ok ? (others.length ? 'everyone is ready' : 'start alone, or wait for friends') : 'waiting for everyone to be READY', 13, '#9ca3af', false).setOrigin(0, 0.5);
    } else {
      menuButton(this, L, X, LOBBY.top + 284, 240, 48, me.ready ? 'NOT READY' : 'READY', () => this.net.send({ t: 'lobby', ready: !me.ready }),
        me.ready ? 0x1f2937 : 0x24563a, me.ready ? 0x4b5563 : 0x7cf29a, 18);
      text(X + 256, LOBBY.top + 308, 'the host starts the game', 13, '#9ca3af', false).setOrigin(0, 0.5);
    }
  }
}
