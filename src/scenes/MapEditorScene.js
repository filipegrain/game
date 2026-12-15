// Map editor (Menu → Map Editor): paint terrain, move the Keep and spawns, add/move/remove lane towers, place each
// lane's creep rally point and each player's hero spawn point. The second toolbar row picks which of the MAPS to edit
// (◂ ▸, which makes it CONFIG.map) and adds, renames, describes or deletes maps; a new map starts as a copy of this one.
// Edits CONFIG.map in place, which shares its arrays with the MAPS entry, so a game started afterwards plays the edited
// map; Save rewrites src/map.js with every map.

// src/map.js on disk: text format plus its writers. Served by `node server/server.mjs` (on this machine), Save PUTs the
// file to the server, which rewrites src/map.js with no prompt. Otherwise (file://, another server) it uses the File
// System Access API (Chrome/Edge): the chosen file handle is kept in IndexedDB so later saves go straight to it.
// Without either (Firefox, Safari on file://) Save downloads map.js instead.
const MapFile = {
  saved: null,       // text of every map as last loaded or saved: the "unsaved changes" baseline
  savedData: null,   // ...and the same maps as data (JSON of MAPS), for Revert

  // Every map in MAPS order, as src/map.js.
  serialize(maps) {
    const pt = (o) => `{ x: ${o.x}, y: ${o.y} }`, str = (v) => "'" + String(v).replace(/\\/g, '\\\\').replace(/'/g, "\\'") + "'";
    const one = (m) => [
      '  {',
      `    id: ${str(m.id)},`,
      `    name: ${str(m.name)},`,
      `    desc: ${str(m.desc || '')},`,
      '    grid: [',
      ...m.grid.map(r => `      '${r}',`),
      '    ],',
      `    keep: { x: ${m.keep.x}, y: ${m.keep.y}, w: ${m.keep.w}, h: ${m.keep.h} },`,
      '    spawns: [                       // enemy spawns, one per lane',
      ...m.spawns.map(s => `      { name: ${str(s.name)}, x: ${s.x}, y: ${s.y} },`),
      '    ],',
      '    towers: [                       // allied lane towers, per lane ordered from the Keep outward',
      ...m.towers.map(l => `      [${l.map(pt).join(', ')}],`),
      '    ],',
      "    rally: [                        // where each lane's creeps gather before marching out, one per lane",
      ...m.rally.map(r => `      ${pt(r)},`),
      '    ],',
      '    heroes: [                       // hero spawn and respawn points, one per player (player 1 first)',
      ...m.heroes.map(h => `      ${pt(h)},`),
      '    ],',
      '  },',
    ];
    return [
      '// Maps: written by the map editor (Menu → Map Editor); hand edits are fine too. The lobby picks one before a game',
      '// (CONFIG.useMap); the first is the default. id: the stable key (saved pick, online rooms, sim --map); name and desc:',
      '// what the lobby shows.',
      "// One char per 32px tile:  '.' grass   ':' dirt   '=' bridge   '~' river   '#' rock   'T' trees",
      '// Grass, dirt and bridges are walkable. Rocks, trees and the river block everything.',
      '// Marker positions are in tiles (centres); the Keep is its top-left tile and size.',
      'const MAPS = [',
      ...maps.flatMap(one),
      '];',
      '',
    ].join('\n');
  },

  idb(mode, fn) {
    return new Promise((res, rej) => {
      const open = indexedDB.open('cd_map_editor', 1);
      open.onupgradeneeded = () => open.result.createObjectStore('kv');
      open.onerror = () => rej(open.error);
      open.onsuccess = () => {
        const req = fn(open.result.transaction('kv', mode).objectStore('kv'));
        req.onsuccess = () => res(req.result);
        req.onerror = () => rej(req.error);
      };
    });
  },

  // PUT to the game server's map endpoint (server/server.mjs saveMap). → true once src/map.js is written.
  async saveToServer(text) {
    if (!/^https?:$/.test(location.protocol)) return false;
    try {
      const r = await fetch('/editor/map', { method: 'PUT', headers: { 'content-type': 'text/javascript', 'x-map-editor': '1' }, body: text });
      return r.ok;
    } catch { return false; }
  },

  // Does a save need the file picker first (no server, no remembered file)?
  async needsPick() {
    if (!window.showSaveFilePicker) return false;
    try { return !(await this.idb('readonly', s => s.get('mapFile'))); } catch { return true; }
  },

  // File System Access writer. → name of the file written, or null when it fell back to a download.
  // `pick` asks for the file again.
  async save(text, pick) {
    if (!window.showSaveFilePicker) {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([text], { type: 'text/javascript' }));
      a.download = 'map.js';
      a.click();
      URL.revokeObjectURL(a.href);
      return null;
    }
    let h = pick ? null : await this.idb('readonly', s => s.get('mapFile'));
    if (!h) {
      h = await window.showSaveFilePicker({ suggestedName: 'map.js', types: [{ description: 'Game map (src/map.js)', accept: { 'text/javascript': ['.js'] } }] });
      await this.idb('readwrite', s => s.put(h, 'mapFile'));
    }
    if ((await h.requestPermission({ mode: 'readwrite' })) !== 'granted') throw new Error('write permission denied');
    const w = await h.createWritable();
    await w.write(text);
    await w.close();
    return h.name;
  },
};

const EDITOR_TILES = [
  { ch: '.', label: 'Praça/Areia', color: 0xd9c28c },
  { ch: ':', label: 'Avenida', color: 0x3e4652 },
  { ch: '=', label: 'Calçadão', color: 0xcfc9b8 },
  { ch: '~', label: 'Oceano', color: 0x1a6a9c },
  { ch: '#', label: 'Costão', color: 0x565c66 },
  { ch: 'T', label: 'Cidade/Coq.', color: 0x2f7d44 },
];
const EDITOR_TOOLS = { move: 'Mover', tower: 'Bateria', rally: 'Reunião', hero: 'Mech' };
const EDITOR_HELP = {
  paint: 'Arrastar esquerdo pinta · clique direito copia o bloco · [ ] tamanho do pincel',
  move: 'Arraste a Base, origem, bateria, ponto de reunião ou posição do mech',
  tower: 'Clique adiciona bateria na rota (Tab) · arraste move · clique direito remove',
  rally: 'Clique define o ponto de reunião da rota (Tab) · arraste move',
  hero: 'Clique define a posição inicial do jogador (Tab) · arraste move',
};
const LANE_COLORS = [0xffd23f, 0xff7ad9, 0x7ad7ff];
const laneColor = (i) => LANE_COLORS[i % LANE_COLORS.length];   // any lane count: the colours repeat past the third
const hexColor = (c) => '#' + c.toString(16).padStart(6, '0');  // 0xRRGGBB → '#rrggbb' for Text colours
const PLAYER_COLOR = 0x7dff9a;
const BRUSHES = [1, 2, 3, 5, 8];

class MapEditorScene extends Phaser.Scene {
  constructor() { super('MapEditorScene'); }

  create() {
    const T = CONFIG.TILE, VW = CONFIG.VIEW_W, VH = CONFIG.VIEW_H;
    CONFIG.useMap(CONFIG.map.id);   // fills in any missing rally points and hero spawns
    if (MapFile.saved == null) { MapFile.saved = MapFile.serialize(MAPS); MapFile.savedData = JSON.stringify(MAPS); }
    Object.assign(this, { tool: 'paint', tile: 1, brushIdx: 0, lane: 0, player: 0, undo: [], drag: null, pan: null, spaceHeld: false, hover: null, labels: [] });

    // world layers on the main camera, HUD on a fixed camera above it (both in canvas px: Resolution.scale per layout px)
    const S = Resolution.scale;
    this.uiCam = Resolution.fit(this, this.cameras.add(0, 0, VW * S, VH * S));
    this.tilesG = this.world(this.add.graphics());
    this.routeG = this.world(this.add.graphics());
    this.markG = this.world(this.add.graphics());
    this.cursorG = this.world(this.add.graphics());
    const cam = this.cameras.main;
    cam.setBackgroundColor('#0b0d12');
    cam.setBounds(-T * 4, -T * 4, CONFIG.WORLD_W + T * 8, CONFIG.WORLD_H + T * 8);
    cam.setZoom(S * Math.min(VW / CONFIG.WORLD_W, (VH - 116) / CONFIG.WORLD_H));
    cam.centerOn(CONFIG.WORLD_W / 2, CONFIG.WORLD_H / 2 - 26 * S / cam.zoom);

    this.buildToolbar();
    this.status = this.ui(this.add.text(8, VH - 22, '', { fontFamily: FONT, fontSize: '13px', color: '#cbd5e1' }));
    this.where = this.ui(this.add.text(VW - 8, VH - 22, '', { fontFamily: FONT, fontSize: '13px', color: '#9ca3af' }).setOrigin(1, 0));
    this.issuesText = this.ui(this.add.text(10, 88, '', { fontFamily: FONT, fontSize: '13px', color: '#ff8a8a', stroke: '#000', strokeThickness: 3, lineSpacing: 3 }));
    this.noticeText = this.ui(this.add.text(VW / 2, 92, '', { fontFamily: FONT, fontSize: '16px', color: '#ffd23f', fontStyle: 'bold', stroke: '#000', strokeThickness: 4 }).setOrigin(0.5, 0));

    this.setupInput();
    this.drawTiles();
    this.revalidate();
  }

  world(obj) { this.uiCam.ignore(obj); return obj; }
  ui(obj) { this.cameras.main.ignore(obj); return obj; }
  get brush() { return BRUSHES[this.brushIdx]; }
  get laneName() { return CONFIG.map.spawns[this.lane].name; }
  get entry() { return CONFIG.mapById(CONFIG.map.id); }   // the MAPS entry being edited

  // ---------------------------------------------------------------- maps
  // Edit another map: it becomes CONFIG.map and the editor starts over on it (undo is per visit).
  switchMap(id) {
    CONFIG.useMap(id);
    this.scene.restart();
  }

  cycleMap(step) {
    const i = MAPS.indexOf(this.entry);
    this.switchMap(MAPS[(i + step + MAPS.length) % MAPS.length].id);
  }

  // A new map: a copy of this one under a name typed in, with an id made from it (ids are the stable keys).
  newMap() {
    const name = (window.prompt('Nome do novo mapa (cópia deste)', this.entry.name + ' 2') || '').trim();
    if (!name) return;
    const base = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'mapa';
    let id = base;
    for (let n = 2; CONFIG.isMap(id); n++) id = base + '-' + n;
    MAPS.push({ ...JSON.parse(JSON.stringify(this.entry)), id, name });
    this.switchMap(id);
  }

  // Rename or describe this map (the lobby shows both); its id stays, so saved picks still find it.
  editText(field) {
    const v = window.prompt(field === 'name' ? 'Nome do mapa' : 'Descrição do mapa (exibida no saguão)', this.entry[field] || '');
    if (v == null || (field === 'name' && !v.trim())) return;
    this.entry[field] = v.trim();
    CONFIG.useMap(this.entry.id);
    this.refreshHud();
  }

  deleteMap() {
    if (MAPS.length < 2) { this.notice('O último mapa não pode ser excluído', true); return; }
    if (!window.confirm(`Excluir o mapa "${this.entry.name}"? (Salvar torna definitivo; Reverter não o recupera)`)) return;
    MAPS.splice(MAPS.indexOf(this.entry), 1);
    this.switchMap(MAPS[0].id);
  }

  // ---------------------------------------------------------------- toolbar
  buildToolbar() {
    this.ui(this.add.rectangle(0, 0, CONFIG.VIEW_W, 44, 0x102033).setOrigin(0));
    this.ui(this.add.rectangle(0, CONFIG.VIEW_H - 28, CONFIG.VIEW_W, 28, 0x102033).setOrigin(0));
    this.toolBtns = [];
    const btn = (x, w, label, fn, isOn, size = 11) => {
      const r = this.ui(this.add.rectangle(x, 7, w, 30, 0x1e3a5f).setOrigin(0).setStrokeStyle(2, 0x4b5563).setInteractive({ useHandCursor: true }));
      const t = this.ui(this.add.text(x + w / 2, 22, label, { fontFamily: FONT, fontSize: size + 'px', color: '#e5e7eb', fontStyle: 'bold' }).setOrigin(0.5));
      r.on('pointerdown', (p) => { if (p.leftButtonDown()) fn(); });
      if (isOn) this.toolBtns.push({ r, isOn });
      return t;
    };
    const tileW = [82, 72, 76, 68, 66, 82];
    let tx = 6;
    EDITOR_TILES.forEach((d, i) => {
      const w = tileW[i];
      btn(tx, w, `${i + 1} ${d.label}`, () => this.setTool('paint', i), () => this.tool === 'paint' && this.tile === i, 10);
      this.ui(this.add.rectangle(tx + 4, 30, w - 8, 4, d.color).setOrigin(0));
      tx += w + 4;
    });
    const toolW = [62, 66, 68, 60];
    tx += 2;
    Object.entries(EDITOR_TOOLS).forEach(([k, label], i) => {
      const w = toolW[i];
      btn(tx, w, `${(i + 7) % 10} ${label}`, () => this.setTool(k), () => this.tool === k, 10);
      tx += w + 4;
    });
    this.brushText = btn(752, 80, '', () => this.setBrush(this.brushIdx + 1), null, 11);
    this.laneText = btn(838, 104, '', () => this.cycleLane(), null, 11);
    btn(948, 72, 'Desfazer', () => this.undoLast(), null, 11);
    btn(1026, 72, 'Reverter', () => this.revert(), null, 11);
    btn(1104, 78, 'Salvar', () => this.save(false), null, 11);
    btn(1188, 72, 'Menu', () => this.scene.start('MenuScene'), null, 11);

    // second row: which map
    this.ui(this.add.rectangle(0, 44, CONFIG.VIEW_W, 36, 0x0b1622).setOrigin(0));
    const btn2 = (x, w, label, fn) => {
      const r = this.ui(this.add.rectangle(x, 48, w, 28, 0x102033).setOrigin(0).setStrokeStyle(2, 0x1e3a5f).setInteractive({ useHandCursor: true }));
      const t = this.ui(this.add.text(x + w / 2, 62, label, { fontFamily: FONT, fontSize: '12px', color: '#e5e7eb', fontStyle: 'bold' }).setOrigin(0.5));
      r.on('pointerdown', (p) => { if (p.leftButtonDown()) fn(); });
      return t;
    };
    btn2(8, 30, '◂', () => this.cycleMap(-1));
    this.mapText = btn2(42, 260, '', () => this.cycleMap(1)).setColor('#38bdf8');
    btn2(306, 30, '▸', () => this.cycleMap(1));
    btn2(346, 86, 'Novo mapa', () => this.newMap());
    btn2(436, 78, 'Renomear', () => this.editText('name'));
    btn2(518, 86, 'Descrição', () => this.editText('desc'));
    btn2(608, 70, 'Excluir', () => this.deleteMap());
    this.mapInfo = this.ui(this.add.text(688, 62, '', { fontFamily: FONT, fontSize: '12px', color: '#9ca3af' }).setOrigin(0, 0.5));
  }

  setTool(tool, tile) {
    this.tool = tool;
    if (tile != null) this.tile = tile;
    this.drawMarkers();
    this.refreshHud();
  }

  setBrush(i) { this.brushIdx = (i + BRUSHES.length) % BRUSHES.length; this.refreshHud(); }

  // Tab and the selector button: the player with the Hero tool, else the lane.
  cycleLane() {
    if (this.tool === 'hero') this.player = (this.player + 1) % CONFIG.map.heroes.length;
    else this.lane = (this.lane + 1) % CONFIG.map.spawns.length;
    this.drawMarkers(); this.refreshHud();
  }

  refreshHud() {
    for (const b of this.toolBtns) b.r.setStrokeStyle(2, b.isOn() ? 0xffd23f : 0x4b5563).setFillStyle(b.isOn() ? 0x374151 : 0x102033);
    this.brushText.setText(`Pincel ${this.brush}×${this.brush}`);
    if (this.tool === 'hero') this.laneText.setText(`Jog.: J${this.player + 1}`).setColor(hexColor(PLAYER_COLOR));
    else this.laneText.setText(`Rota: ${this.laneName}`).setColor(hexColor(laneColor(this.lane)));
    const dirty = MapFile.serialize(MAPS) !== MapFile.saved, m = this.entry;
    this.mapText.setText(`Mapa ${MAPS.indexOf(m) + 1}/${MAPS.length}: ${m.name}`);
    this.mapInfo.setText(`id ${m.id} · ${CONFIG.MAP_W}×${CONFIG.MAP_H} · ${m.desc || 'sem descrição'}`);
    this.status.setText((dirty ? '● não salvo · ' : '') + EDITOR_HELP[this.tool] + ' · roda zoom · meio/Espaço-arrastar ou WASD move · Ctrl+Z · Ctrl+S');
    const h = this.hover;
    this.where.setText(h && this.inMap(h.tx, h.ty) ? `bloco ${h.tx}, ${h.ty}  ${EDITOR_TILES.find(d => d.ch === CONFIG.map.grid[h.ty][h.tx])?.label || ''}` : '');
  }

  notice(msg, bad) {
    this.noticeText.setText(msg).setColor(bad ? '#ff8a8a' : '#ffd23f').setAlpha(1);
    this.tweens.killTweensOf(this.noticeText);
    this.tweens.add({ targets: this.noticeText, alpha: 0, delay: 3500, duration: 600 });
  }

  // ---------------------------------------------------------------- input
  setupInput() {
    this.input.on('pointerdown', (p) => this.onDown(p));
    this.input.on('pointermove', (p) => this.onMove(p));
    this.input.on('pointerup', (p) => this.onUp(p));
    this.input.on('wheel', (p, objs, dx, dy) => {
      const cam = this.cameras.main, before = cam.getWorldPoint(p.x, p.y);
      cam.setZoom(Phaser.Math.Clamp(cam.zoom * (dy > 0 ? 0.85 : 1 / 0.85), 0.2 * Resolution.scale, 2.5 * Resolution.scale));
      cam.preRender();
      const after = cam.getWorldPoint(p.x, p.y);
      cam.scrollX += before.x - after.x; cam.scrollY += before.y - after.y;
    });
    // DOM listener: preventDefault on Ctrl+S/Z/Tab must run synchronously, and the save picker needs the key gesture
    const onKey = (e) => {
      if (e.type === 'keyup') { if (e.code === 'Space') this.spaceHeld = false; this.keys[e.code] = false; return; }
      this.keys[e.code] = true;
      const ctrl = e.ctrlKey || e.metaKey;
      if (ctrl && e.code === 'KeyS') { e.preventDefault(); this.save(e.shiftKey); return; }
      if (ctrl && e.code === 'KeyZ') { e.preventDefault(); this.undoLast(); return; }
      if (ctrl) return;
      if (e.code === 'Space') { e.preventDefault(); this.spaceHeld = true; }
      else if (e.code === 'Tab') { e.preventDefault(); this.cycleLane(); }
      else if (e.code === 'BracketLeft') this.setBrush(this.brushIdx - 1);
      else if (e.code === 'BracketRight') this.setBrush(this.brushIdx + 1);
      else if (e.code === 'Escape') this.scene.start('MenuScene');
      else if (/^Digit[0-9]$/.test(e.code)) {
        const n = (+e.code.slice(5) + 9) % 10;
        if (n < EDITOR_TILES.length) this.setTool('paint', n);
        else if (Object.keys(EDITOR_TOOLS)[n - EDITOR_TILES.length]) this.setTool(Object.keys(EDITOR_TOOLS)[n - EDITOR_TILES.length]);
      }
    };
    this.keys = {};
    window.addEventListener('keydown', onKey);
    window.addEventListener('keyup', onKey);
    const unloadGuard = (e) => { if (MapFile.serialize(MAPS) !== MapFile.saved) { e.preventDefault(); e.returnValue = ''; } };
    window.addEventListener('beforeunload', unloadGuard);
    this.events.once('shutdown', () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keyup', onKey);
      window.removeEventListener('beforeunload', unloadGuard);
    });
  }

  isOverUI(p) { const y = Resolution.pointerY(p); return y < 80 || y > CONFIG.VIEW_H - 28; }

  pointerTile(p) {
    const w = this.cameras.main.getWorldPoint(p.x, p.y), T = CONFIG.TILE;
    return { fx: w.x / T, fy: w.y / T, tx: Math.floor(w.x / T), ty: Math.floor(w.y / T) };
  }

  inMap(tx, ty) { return tx >= 0 && ty >= 0 && tx < CONFIG.MAP_W && ty < CONFIG.MAP_H; }

  onDown(p) {
    if (this.isOverUI(p)) return;
    if (p.button === 1 || (p.button === 0 && this.spaceHeld)) {
      const cam = this.cameras.main;
      this.pan = { x: p.x, y: p.y, sx: cam.scrollX, sy: cam.scrollY };
      return;
    }
    const at = this.pointerTile(p), m = CONFIG.map;
    if (this.tool === 'paint') {
      if (p.button === 2) {
        const i = this.inMap(at.tx, at.ty) ? EDITOR_TILES.findIndex(d => d.ch === m.grid[at.ty][at.tx]) : -1;
        if (i >= 0) this.setTool('paint', i);
        return;
      }
      this.pushUndo();
      this.drag = { kind: 'paint' };
      this.paintAt(at);
      return;
    }
    const kinds = { move: ['keep', 'spawn', 'tower', 'rally', 'hero'], tower: ['tower'], rally: ['rally'], hero: ['hero'] }[this.tool];
    const hit = this.markerAt(at.fx, at.fy, kinds);
    if (p.button === 2) {
      if (hit && hit.kind === 'tower') {
        if (m.towers[hit.index].length === 1) { this.notice(`Cada rota precisa de uma bateria: ${m.spawns[hit.index].name} só tem esta`, true); return; }
        this.pushUndo();
        m.towers[hit.index].splice(m.towers[hit.index].indexOf(hit.obj), 1);
        this.revalidate();
      }
      return;
    }
    if (p.button !== 0 || !this.inMap(at.tx, at.ty)) return;
    this.pushUndo();
    if (hit) {
      if (hit.kind === 'tower' || hit.kind === 'rally') this.lane = hit.index;
      if (hit.kind === 'hero') this.player = hit.index;
      this.drag = { kind: 'marker', hit, grabX: at.fx, grabY: at.fy, moved: false };
      this.refreshHud();
      return;
    }
    const snap = (v) => Math.round(v * 2) / 2;
    if (this.tool === 'tower') m.towers[this.lane].push({ x: snap(at.fx), y: snap(at.fy) });
    else if (this.tool === 'rally') m.rally[this.lane] = { x: snap(at.fx), y: snap(at.fy) };
    else if (this.tool === 'hero') m.heroes[this.player] = { x: snap(at.fx), y: snap(at.fy) };
    else { this.undo.pop(); return; }
    this.revalidate();
  }

  onMove(p) {
    if (this.pan) {
      const cam = this.cameras.main;
      cam.scrollX = this.pan.sx - (p.x - this.pan.x) / cam.zoom;
      cam.scrollY = this.pan.sy - (p.y - this.pan.y) / cam.zoom;
      return;
    }
    const at = this.pointerTile(p);
    this.hover = at;
    if (this.drag && this.drag.kind === 'paint' && p.leftButtonDown()) this.paintAt(at);
    else if (this.drag && this.drag.kind === 'marker') this.moveMarker(this.drag.hit, at);
    this.drawCursor();
    this.refreshHud();
  }

  onUp() {
    this.pan = null;
    const d = this.drag;
    this.drag = null;
    if (d && d.kind === 'marker' && !d.moved) this.undo.pop();
    if (d) this.revalidate();
  }

  update(time, delta) {
    const cam = this.cameras.main, k = this.keys || {}, v = 900 * Resolution.scale / cam.zoom * delta / 1000;
    if (k.KeyA || k.ArrowLeft) cam.scrollX -= v;
    if (k.KeyD || k.ArrowRight) cam.scrollX += v;
    if (k.KeyW || k.ArrowUp) cam.scrollY -= v;
    if (k.KeyS || k.ArrowDown) cam.scrollY += v;
  }

  // ---------------------------------------------------------------- edits
  paintAt(at) {
    const m = CONFIG.map, n = this.brush, ch = EDITOR_TILES[this.tile].ch, x0 = at.tx - ((n - 1) >> 1), y0 = at.ty - ((n - 1) >> 1);
    let changed = false;
    for (let y = Math.max(0, y0); y < Math.min(CONFIG.MAP_H, y0 + n); y++) {
      const row = m.grid[y], a = Math.max(0, x0), b = Math.min(CONFIG.MAP_W, x0 + n);
      if (a >= b) continue;
      const next = row.slice(0, a) + ch.repeat(b - a) + row.slice(b);
      if (next !== row) { m.grid[y] = next; changed = true; }
    }
    if (changed) this.drawTiles();
  }

  markerAt(fx, fy, kinds) {
    const m = CONFIG.map, k = m.keep;
    if (kinds.includes('keep') && fx >= k.x && fx < k.x + k.w && fy >= k.y && fy < k.y + k.h) return { kind: 'keep', obj: k };
    let best = null, bestD = 1.5;
    // index: the lane (spawn, tower, rally) or the player (hero) the marker belongs to
    const consider = (kind, obj, index) => {
      const d = Math.hypot(obj.x - fx, obj.y - fy);
      if (d < bestD) { bestD = d; best = { kind, obj, index }; }
    };
    if (kinds.includes('spawn')) m.spawns.forEach((s, i) => consider('spawn', s, i));
    if (kinds.includes('tower')) m.towers.forEach((l, i) => l.forEach(t => consider('tower', t, i)));
    if (kinds.includes('rally')) m.rally.forEach((r, i) => consider('rally', r, i));
    if (kinds.includes('hero')) m.heroes.forEach((h, i) => consider('hero', h, i));
    return best;
  }

  moveMarker(hit, at) {
    const o = hit.obj, W = CONFIG.MAP_W, H = CONFIG.MAP_H;
    if (hit.kind === 'keep') {
      o.x = Phaser.Math.Clamp(Math.round(at.fx - o.w / 2), 0, W - o.w);
      o.y = Phaser.Math.Clamp(Math.round(at.fy - o.h / 2), 0, H - o.h);
    } else {
      o.x = Phaser.Math.Clamp(Math.round(at.fx * 2) / 2, 0.5, W - 0.5);
      o.y = Phaser.Math.Clamp(Math.round(at.fy * 2) / 2, 0.5, H - 0.5);
    }
    this.drag.moved = true;
    this.drawMarkers();
  }

  snapshot() {
    const m = CONFIG.map;
    return JSON.stringify({ grid: m.grid, keep: m.keep, spawns: m.spawns, towers: m.towers, rally: m.rally, heroes: m.heroes });
  }

  pushUndo() {
    this.undo.push(this.snapshot());
    if (this.undo.length > 200) this.undo.shift();
  }

  restore(data) {
    Object.assign(this.entry, data);
    CONFIG.useMap(this.entry.id);
    this.drawTiles();
    this.revalidate();
  }

  undoLast() {
    if (!this.undo.length) { this.notice('Nada para desfazer'); return; }
    this.restore(JSON.parse(this.undo.pop()));
  }

  revert() {
    const saved = JSON.parse(MapFile.savedData).find(m => m.id === CONFIG.map.id);
    if (!saved) { this.notice('Este mapa ainda não foi salvo', true); return; }
    this.pushUndo();
    this.restore(saved);
    this.notice('Revertido para o último mapa salvo');
  }

  async save(pick) {
    if (this.saving) return;
    this.saving = true;
    const text = MapFile.serialize(MAPS);
    this.notice('Salvando…');
    try {
      // the game server writes src/map.js directly; Ctrl+Shift+S (pick) always goes to the file picker
      let name = !pick && await MapFile.saveToServer(text) ? 'map.js' : undefined;
      if (name === undefined) {
        if (pick || await MapFile.needsPick()) this.notice('Escolha src/map.js na pasta do jogo');
        name = await MapFile.save(text, pick);
      }
      MapFile.saved = text;
      MapFile.savedData = JSON.stringify(MAPS);
      const warn = this.issues.length ? ` (com ${this.issues.length} problema${this.issues.length > 1 ? 's' : ''})` : '';
      if (!name) this.notice('Baixado map.js: substitua src/map.js por ele' + warn, !!warn);
      else if (name !== 'map.js') this.notice(`Salvo em ${name}, mas o jogo carrega src/map.js: Ctrl+Shift+S escolhe o arquivo novamente`, true);
      else this.notice('Salvo src/map.js' + warn, !!warn);
    } catch (e) {
      this.notice(e.name === 'AbortError' ? 'Salvamento cancelado' : 'Falha ao salvar: ' + e.message, true);
    }
    this.saving = false;
    this.refreshHud();
  }

  // ---------------------------------------------------------------- validation: the game's own Pathing on the edited map
  revalidate() {
    const m = CONFIG.map, p = new Pathing(null), at = (o) => p.idx(Math.floor(o.x), Math.floor(o.y));
    const keepDist = (o) => p.isWalkable(Math.floor(o.x), Math.floor(o.y)) ? p.dist[at(o)] : Infinity;
    // towers are ordered from the Keep outward: the first spawns creeps, the last is the lane's bridge waypoint
    const before = JSON.stringify(m.towers);
    for (const l of m.towers) l.sort((a, b) => keepDist(a) - keepDist(b));
    if (JSON.stringify(m.towers) !== before) { p.buildMap(); p.computeFlowField(); }

    const issues = [], ground = (o) => p.isWalkable(Math.floor(o.x), Math.floor(o.y));
    const place = (o, name) => {
      if (!ground(o)) issues.push(`${name} está em terreno bloqueado`);
      else if (!Number.isFinite(p.dist[at(o)])) issues.push(`${name} não tem rota até a Base`);
    };
    if (!p.keepGoals.length) issues.push('A Base não possui nenhum bloco transitável ao redor');
    m.spawns.forEach((s, i) => {
      place(s, `Origem ${s.name}`);
      m.towers[i].forEach((t, j) => place(t, `Bateria ${s.name} ${j + 1}`));
      const bridge = m.towers[i][m.towers[i].length - 1];
      if (ground(s) && ground(bridge) && !Number.isFinite(p.spawnDist[i][at(bridge)])) issues.push(`Origem ${s.name} não alcança sua bateria externa`);
      const r = m.rally[i];
      place(r, `Ponto de reunião ${s.name}`);
      if (ground(r) && !Number.isFinite(p.spawnDist[i][at(r)])) issues.push(`Aliados de ${s.name} não alcançam a origem a partir do ponto de reunião`);
    });
    m.heroes.forEach((h, i) => place(h, `Posição inicial do Jogador ${i + 1}`));
    this.issues = issues;
    this.issuesText.setText(issues.length ? ['Problemas (o jogo pode falhar):', ...issues.slice(0, 8), issues.length > 8 ? `…e mais ${issues.length - 8}` : ''].join('\n') : '');
    this.routes = m.spawns.map((s, i) => this.route(p, s, m.towers[i][m.towers[i].length - 1], i));
    this.drawMarkers();
    this.refreshHud();
  }

  // Tile path an enemy of lane i takes: down bridgeDist[i] to the lane's outer tower, then down dist to the Keep.
  route(p, spawn, bridge, i) {
    const pts = [];
    let x = Math.floor(spawn.x), y = Math.floor(spawn.y);
    for (const field of [p.bridgeDist[i], p.dist]) {
      for (let guard = 0; guard < 4000; guard++) {
        pts.push([x, y]);
        const cur = field[p.idx(x, y)];
        if (!Number.isFinite(cur) || cur === 0) break;
        let bx = -1, by = -1, bd = cur;
        for (const [dx, dy] of DIRS8) {
          const nx = x + dx, ny = y + dy;
          if (!p.isWalkable(nx, ny)) continue;
          const d = field[p.idx(nx, ny)];
          if (d < bd) { bd = d; bx = nx; by = ny; }
        }
        if (bx < 0) break;
        x = bx; y = by;
      }
    }
    return pts;
  }

  // ---------------------------------------------------------------- drawing
  drawTiles() {
    const g = this.tilesG, T = CONFIG.TILE, colors = Object.fromEntries(EDITOR_TILES.map(d => [d.ch, d.color]));
    g.clear();
    CONFIG.map.grid.forEach((row, y) => {
      for (let x = 0; x < row.length;) {   // one rect per run of equal tiles
        let e = x + 1;
        while (e < row.length && row[e] === row[x]) e++;
        g.fillStyle(colors[row[x]] ?? 0x5f6770, 1).fillRect(x * T, y * T, (e - x) * T, T);
        x = e;
      }
    });
    g.lineStyle(1, 0x000000, 0.12);
    for (let x = 0; x <= CONFIG.MAP_W; x += 4) g.lineBetween(x * T, 0, x * T, CONFIG.WORLD_H);
    for (let y = 0; y <= CONFIG.MAP_H; y += 4) g.lineBetween(0, y * T, CONFIG.WORLD_W, y * T);
  }

  drawMarkers() {
    const g = this.markG, rg = this.routeG, T = CONFIG.TILE, m = CONFIG.map, k = m.keep;
    g.clear(); rg.clear();
    this.labels.forEach(t => t.destroy());
    this.labels = [];
    const label = (x, y, s, color, size, stroke = 5) => this.labels.push(this.world(this.add.text(x, y, s, { fontFamily: FONT, fontSize: size + 'px', color, fontStyle: 'bold', stroke: '#000', strokeThickness: stroke }).setOrigin(0.5)));

    (this.routes || []).forEach((pts, i) => {
      if (pts.length < 2) return;
      rg.lineStyle(10, laneColor(i), i === this.lane ? 0.75 : 0.35).beginPath();
      pts.forEach(([x, y], j) => (j ? rg.lineTo : rg.moveTo).call(rg, x * T + T / 2, y * T + T / 2));
      rg.strokePath();
    });
    g.fillStyle(0x1f1833, 1).fillRect(k.x * T, k.y * T, k.w * T, k.h * T);
    g.lineStyle(4, 0xffd23f, 1).strokeRect(k.x * T, k.y * T, k.w * T, k.h * T);
    label((k.x + k.w / 2) * T, (k.y + k.h / 2) * T, 'BASE', '#ffd23f', 28);
    m.spawns.forEach((s, i) => {
      g.fillStyle(0x2a0a0a, 0.85).fillCircle(s.x * T, s.y * T, 40);
      g.lineStyle(5, laneColor(i), 1).strokeCircle(s.x * T, s.y * T, 40);
      label(s.x * T, s.y * T, s.name, hexColor(laneColor(i)), 20);
    });
    m.towers.forEach((l, i) => l.forEach((t, j) => {
      const a = i === this.lane ? 1 : 0.55;
      g.fillStyle(laneColor(i), a).fillCircle(t.x * T, t.y * T, 26);
      g.lineStyle(4, 0x000000, 0.8 * a).strokeCircle(t.x * T, t.y * T, 26);
      label(t.x * T, t.y * T, String(j + 1), '#000000', 22, 0);
    }));
    // rally points: a lane-coloured diamond with an R; hero spawns: a green ring with the player's number
    m.rally.forEach((r, i) => {
      const a = i === this.lane ? 1 : 0.55, x = r.x * T, y = r.y * T, s = 24;
      g.fillStyle(0x10141c, 0.85 * a).lineStyle(4, laneColor(i), a);
      g.beginPath(); g.moveTo(x, y - s); g.lineTo(x + s, y); g.lineTo(x, y + s); g.lineTo(x - s, y); g.closePath();
      g.fillPath(); g.strokePath();
      label(x, y, 'R', hexColor(laneColor(i)), 18, 0);
    });
    m.heroes.forEach((h, i) => {
      const a = this.tool !== 'hero' || i === this.player ? 1 : 0.55;
      g.fillStyle(0x0b2414, 0.85 * a).fillCircle(h.x * T, h.y * T, 22);
      g.lineStyle(4, PLAYER_COLOR, a).strokeCircle(h.x * T, h.y * T, 22);
      label(h.x * T, h.y * T, 'J' + (i + 1), hexColor(PLAYER_COLOR), 16, 3);
    });
  }

  drawCursor() {
    const g = this.cursorG, T = CONFIG.TILE, h = this.hover;
    g.clear();
    if (!h || this.tool !== 'paint' || this.pan) return;
    const n = this.brush, x0 = h.tx - ((n - 1) >> 1), y0 = h.ty - ((n - 1) >> 1);
    g.fillStyle(EDITOR_TILES[this.tile].color, 0.45).fillRect(x0 * T, y0 * T, n * T, n * T);
    g.lineStyle(3, 0xffffff, 0.9).strokeRect(x0 * T, y0 * T, n * T, n * T);
  }
}
