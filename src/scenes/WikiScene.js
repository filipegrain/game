// In-game wiki: tabs of cards (picture, name, numbers, description) built from CONFIG and the sprite sheets every
// time it opens, so it follows the game's code with nothing to maintain. Opened from the menu (replaces MenuScene,
// BACK returns to it) or from the pause screen (launched over the paused game; UIScene.pauseKey forwards its keys
// here and BACK just stops this scene).

const WIKI = {
  side: 28, top: 96, bottom: 628, footerY: 652, tabY: 38, tabH: 32, tabGap: 6, colGap: 12, rowGap: 10, pad: 12,
  maxRows: 3,
};

const WIKI_ROUND = (v, d = 1) => +(+v).toFixed(d);
const WIKI_PCT = (v) => Math.round(v * 100) + '%';

class WikiScene extends Phaser.Scene {
  constructor() { super('WikiScene'); }

  init(data) {
    this.from = (data && data.from) || 'menu';
    this.tabIndex = this.tabIndex || 0;
    this.page = 0;
  }

  create() {
    Resolution.fit(this);   // the VIEW_W × VIEW_H layout fills the canvas at the chosen resolution
    SpriteBank.install(this);
    if (this.from === 'menu') Sfx.enterMenu();
    // A near-opaque backdrop in the menu's colour; from the pause screen it also hides the paused game and its HUD.
    this.add.rectangle(0, 0, CONFIG.VIEW_W, CONFIG.VIEW_H, 0x0b1622, this.from === 'pause' ? 0.97 : 1).setOrigin(0).setInteractive();
    const bg = this.add.graphics();
    bg.fillStyle(0x102033, 0.9); bg.fillRect(0, 636, CONFIG.VIEW_W, 84);
    bg.lineStyle(2, 0x1e3a5f, 1); bg.lineBetween(0, 636, CONFIG.VIEW_W, 636);
    this.add.text(WIKI.side, 22, 'WIKI', { fontFamily: FONT, fontSize: '20px', color: '#38bdf8', fontStyle: 'bold' }).setOrigin(0, 0.5);
    this.add.text(CONFIG.VIEW_W - WIKI.side, 22, '← / → ABAS  ·  RODA OU PGUP / PGDN PÁGINAS  ·  ESC VOLTAR',
      { fontFamily: FONT, fontSize: '11px', color: '#6b7280' }).setOrigin(1, 0.5);

    this.tabs = WikiScene.tabs();
    this.tabIndex = Math.min(this.tabIndex, this.tabs.length - 1);
    this.tabLayer = this.add.container(0, 0);
    this.content = this.add.container(0, 0);
    this.footer = this.add.container(0, 0);
    this.buildTabs();

    const bw = 150, bh = 36;
    menuButton(this, null, (CONFIG.VIEW_W - bw) / 2, WIKI.footerY, bw, bh, 'VOLTAR', () => this.close(), 0x7a2a2a, 0xff6060, 13);
    this.prevBtn = menuButton(this, null, (CONFIG.VIEW_W - bw) / 2 - 130, WIKI.footerY, 110, bh, '◀ ANT.', () => this.turn(-1), undefined, undefined, 13);
    this.nextBtn = menuButton(this, null, (CONFIG.VIEW_W + bw) / 2 + 20, WIKI.footerY, 110, bh, 'PRÓX. ▶', () => this.turn(1), undefined, undefined, 13);
    this.pageText = this.add.text(CONFIG.VIEW_W - WIKI.side, WIKI.footerY + bh / 2, '', { fontFamily: FONT, fontSize: '12px', color: '#9ca3af' }).setOrigin(1, 0.5);

    this.input.on('wheel', (p, objs, dx, dy) => this.turn(dy > 0 ? 1 : -1));
    // From the menu this scene owns the keyboard; from the pause screen UIScene forwards keys to key().
    if (this.from === 'menu') this.input.keyboard.on('keydown', (e) => this.key(e));
    this.show();
  }

  key(e) {
    if (e.code === 'Escape') this.close();
    else if (e.code === 'ArrowRight' || e.code === 'ArrowLeft') this.selectTab((this.tabIndex + (e.code === 'ArrowRight' ? 1 : this.tabs.length - 1)) % this.tabs.length);
    else if (e.code === 'PageDown' || e.code === 'ArrowDown') this.turn(1);
    else if (e.code === 'PageUp' || e.code === 'ArrowUp') this.turn(-1);
  }

  close() {
    Sfx.play('click');
    if (this.from === 'pause') this.scene.stop();
    else this.scene.start('MenuScene');
  }

  buildTabs() {
    const n = this.tabs.length, W = (CONFIG.VIEW_W - WIKI.side * 2 - WIKI.tabGap * (n - 1)) / n;
    const fsize = 11;
    this.tabBtns = this.tabs.map((tab, i) => {
      const x = WIKI.side + i * (W + WIKI.tabGap);
      const b = menuButton(this, this.tabLayer, x, WIKI.tabY, W, WIKI.tabH, tab.label, () => this.selectTab(i), 0x102033, 0x1e3a5f, fsize);
      if (tab.color != null) this.tabLayer.add(this.add.rectangle(x, WIKI.tabY, 5, WIKI.tabH, tab.color).setOrigin(0));
      return b;
    });
  }

  selectTab(i) {
    if (i === this.tabIndex) return;
    Sfx.play('click');
    this.tabIndex = i;
    this.page = 0;
    this.show();
  }

  turn(d) {
    const pages = this.pageCount();
    const p = Phaser.Math.Clamp(this.page + d, 0, pages - 1);
    if (p === this.page) return;
    this.page = p;
    this.show();
  }

  // Cards per page for n entries: hero cards get 2 full-height columns per page; others up to 3-4 across.
  grid(n, entries) {
    if (entries && entries[0] && entries[0].hero) return { cols: 2, rows: 1, per: 2 };
    if (entries && entries.some(e => e.pic.structure)) return { cols: 2, rows: 2, per: 4 };   // numbers, description and two specs need the room
    const cols = n <= 3 ? Math.max(1, n) : n === 4 ? 2 : n <= 9 ? 3 : 4;
    const rows = Math.min(WIKI.maxRows, Math.ceil(n / cols));
    return { cols, rows, per: cols * rows };
  }

  pageCount() { const tab = this.tabs[this.tabIndex], n = tab.entries.length; return Math.max(1, Math.ceil(n / this.grid(n, tab.entries).per)); }

  show() {
    this.tabBtns.forEach((b, i) => b.r.setStrokeStyle(2, i === this.tabIndex ? 0xffd23f : 0x4b5563));
    this.content.removeAll(true);
    const tab = this.tabs[this.tabIndex], n = tab.entries.length, { cols, rows, per } = this.grid(n, tab.entries);
    const W = (CONFIG.VIEW_W - WIKI.side * 2 - WIKI.colGap * (cols - 1)) / cols;
    const H = (WIKI.bottom - WIKI.top - WIKI.rowGap * (rows - 1)) / rows;
    this.content.add(this.add.text(WIKI.side, WIKI.top - 8, tab.caption || '', { fontFamily: FONT, fontSize: '11px', color: '#9ca3af' }).setOrigin(0, 1));
    tab.entries.slice(this.page * per, this.page * per + per).forEach((e, i) =>
      this.card(e, WIKI.side + (i % cols) * (W + WIKI.colGap), WIKI.top + Math.floor(i / cols) * (H + WIKI.rowGap), W, H));
    const pages = this.pageCount();
    this.prevBtn.set(this.page > 0);
    this.nextBtn.set(this.page < pages - 1);
    this.prevBtn.r.setVisible(pages > 1); this.prevBtn.t.setVisible(pages > 1);
    this.nextBtn.r.setVisible(pages > 1); this.nextBtn.t.setVisible(pages > 1);
    this.pageText.setText(pages > 1 ? 'PÁGINA ' + (this.page + 1) + ' / ' + pages : n + ' ITENS');
  }

  // The card's background, border and colour stripe.
  frame(e, x, y, W, H) {
    const g = this.add.graphics();
    g.fillStyle(0x102033, 0.95); g.fillRect(x, y, W, H);
    g.lineStyle(2, 0x1e3a5f, 1); g.strokeRect(x, y, W, H);
    g.fillStyle(e.color != null ? e.color : 0x38bdf8, 1); g.fillRect(x, y, 4, H);
    this.content.add(g);
    return g;
  }

  // A dark picture box, tinted with the entry's colour.
  box(g, e, bx, by, bw, bh) {
    g.fillStyle(0x0b1119, 1); g.fillRect(bx, by, bw, bh);
    if (e.color != null) { g.fillStyle(e.color, 0.08); g.fillRect(bx, by, bw, bh); }
  }

  // A card: picture box on the left, name / numbers / description / extra lines on the right. Units and structures
  // get a box the card's full height; skills and items a square one.
  card(e, x, y, W, H) {
    if (e.hero) return this.heroCard(e, x, y, W, H);
    const C = this.content, P = WIKI.pad, g = this.frame(e, x, y, W, H);
    const tall = !!(e.pic.unit || e.pic.prop);
    const bh = tall ? H - P * 2 : Math.min(H - P * 2, W * 0.34, 170);
    const bw = tall ? Math.min(bh, W * 0.4) : bh;
    const bx = x + P + 2, by = y + P;
    this.box(g, e, bx, by, bw, bh);
    this.picture(g, e, bx, by, bw, bh);

    const tx = bx + bw + P, tw = x + W - P - tx;
    let ty = y + P - 2;
    const name = this.add.text(tx, ty, e.name, { fontFamily: FONT, fontSize: tall ? '18px' : '16px', color: '#ffffff', fontStyle: 'bold', wordWrap: { width: tw } });
    C.add(name);
    ty += name.height + 2;
    if (e.sub) {
      const sub = this.add.text(tx, ty, e.sub, { fontFamily: FONT, fontSize: tall ? '11px' : '10px', color: '#fde68a', fontStyle: 'bold', wordWrap: { width: tw } });
      C.add(sub);
      ty += sub.height + 6;
    }
    // Everything below the name shares what is left of the card; the extras (tiers) are anchored to the bottom.
    const extras = e.extras || [];
    const extraH = extras.length ? Math.min(46, (H - (ty - y)) / (extras.length + 2)) : 0;
    const bottom = y + H - P - extraH * extras.length;
    if (tall && e.stats) this.splitBody(g, e, tx, ty, tw, bottom);
    else this.fitText(tx, ty, [e.stats, e.desc].filter(Boolean).join('\n\n'), { fontFamily: FONT, fontSize: '11px', color: '#b9c3d1', lineSpacing: 1, wordWrap: { width: tw } }, bottom - ty - 4);
    extras.forEach((ex, i) => {
      const ly = bottom + i * extraH;
      g.lineStyle(1, 0x263244, 1); if (i === 0) g.lineBetween(tx, ly - 3, x + W - P, ly - 3);
      const head = this.add.text(tx, ly, ex.head, { fontFamily: FONT, fontSize: '10px', color: ex.color || '#ffd23f', fontStyle: 'bold' });
      C.add(head);
      this.fitText(tx, ly + 13, ex.text, { fontFamily: FONT, fontSize: '10px', color: '#9ca3af', wordWrap: { width: tw } }, extraH - 15);
    });
  }

  // A unit or structure card's body: the numbers in larger type above a rule, the description below it.
  splitBody(g, e, tx, ty, tw, bottom) {
    const stats = this.fitText(tx, ty, e.stats, { fontFamily: FONT, fontSize: '13px', color: '#e5e7eb', lineSpacing: 3, wordWrap: { width: tw } }, (bottom - ty) * 0.5);
    ty += stats.height + 6;
    g.lineStyle(1, 0x263244, 1); g.lineBetween(tx, ty, tx + tw, ty);
    ty += 7;
    this.fitText(tx, ty, e.desc, { fontFamily: FONT, fontSize: '13px', color: '#b9c3d1', lineSpacing: 3, wordWrap: { width: tw } }, bottom - ty - 4);
  }

  // A hero card: name, the hero drawn the box's full height with its numbers, skills and items beside it, the
  // attack below, and the description at the bottom.
  heroCard(e, x, y, W, H) {
    const C = this.content, P = WIKI.pad, g = this.frame(e, x, y, W, H), h = e.hero;
    const tx = x + P + 2, tw = x + W - P - tx;
    let ty = y + P - 2;
    const name = this.add.text(tx, ty, e.name, { fontFamily: FONT, fontSize: '22px', color: '#ffffff', fontStyle: 'bold' });
    C.add(name);
    ty += name.height;
    const sub = this.add.text(tx, ty, e.sub, { fontFamily: FONT, fontSize: '11px', color: '#fde68a', fontStyle: 'bold', wordWrap: { width: tw } });
    C.add(sub);
    ty += sub.height + 8;

    // From the bottom up: the description, the attack and growth notes, then the box takes everything left.
    const desc = this.add.text(tx, 0, e.desc, { fontFamily: FONT, fontSize: '12px', color: '#d1d5db', fontStyle: 'italic', lineSpacing: 2, wordWrap: { width: tw } });
    C.add(desc);
    desc.setY(y + H - P - desc.height);
    g.lineStyle(1, 0x263244, 1); g.lineBetween(tx, desc.y - 7, tx + tw, desc.y - 7);
    const info = this.add.text(tx, 0, e.info, { fontFamily: FONT, fontSize: '11px', color: '#b9c3d1', lineSpacing: 2, wordWrap: { width: tw } });
    C.add(info);
    info.setY(desc.y - 12 - info.height);
    const by = ty, bh = info.y - 8 - by;
    this.box(g, e, tx, by, tw, bh);

    // The hero fills the box's height on the left: height fitted with the cast shadow (so it stays in the box),
    // width and centring on the body alone (alpha 200 leaves the soft shadow out).
    const artW = tw * 0.54, cx = tx + artW / 2;
    const sheet = SPRITES.heroes[h], key = SpriteBank.heroKey(h);
    if (sheet && this.textures.exists(key)) {
      const { o, scale, body } = this.fitted(key, SpriteBank.heroStill(h), cx, by + bh - 20, artW - 12, bh - 28, 40, 200);
      const footX = o.x + sheet.frameW * scale / 2, footY = by + bh - 20;
      this.shadowRing(g, footX, footY, Math.min(artW * 0.8, body.w * scale * 1.1), e.color);
    } else {
      g.save(); g.translateCanvas(cx, by + bh / 2); drawShape(g, 'circle', bh * 0.2, e.color, { line: 2, lineColor: 0xffffff, lineAlpha: 0.8 }); g.restore();
    }
    this.heroColumn(e, tx + artW + 6, by + 8, tw - artW - 14, by + bh - 6);
  }

  // The hero card's right column: the stat row groups, then the skill and item lists, a rule between each; every
  // font shrinks together until the column ends above `end`.
  heroColumn(e, sx, top, sw, end) {
    const C = this.content, blocks = [];
    const label = (x, s, px, color, bold) => this.add.text(x, 0, s, { fontFamily: FONT, fontSize: px + 'px', color, fontStyle: bold ? 'bold' : '' });
    e.rowGroups.forEach((group, i) => {
      if (i) blocks.push({ rule: true });
      group.forEach(([name, val, grow]) => blocks.push({ stat: {
        name: label(sx, name, 10, '#9ca3af'),
        value: label(sx + sw * 0.4, val, 12, '#ffffff', true),
        growth: grow ? label(sx + sw, grow, 10, '#86efac').setOrigin(1, 0) : null } }));
    });
    e.lists.forEach(li => blocks.push({ rule: true }, { list: {
      head: label(sx, li.head, 9, li.color || '#ffd23f', true),
      text: this.add.text(sx, 0, li.text, { fontFamily: FONT, fontSize: '10px', color: '#cbd5e1', lineSpacing: 1, wordWrap: { width: sw } }) } }));
    blocks.forEach(b => Object.values(b.stat || b.list || {}).forEach(t => t && C.add(t)));
    const rules = this.add.graphics();
    C.add(rules);
    const layout = (fontScale) => {
      rules.clear(); rules.lineStyle(1, 0x263244, 1);
      const size = (t, px) => t && t.setFontSize(px * fontScale + 'px');
      let y = top;
      for (const { rule, stat, list } of blocks) {
        if (rule) {
          rules.lineBetween(sx, y + 3 * fontScale, sx + sw, y + 3 * fontScale);
          y += 7 * fontScale;
        } else if (stat) {
          size(stat.name, 10); size(stat.value, 12); size(stat.growth, 10);
          stat.name.setY(y + 1.5 * fontScale); stat.value.setY(y); if (stat.growth) stat.growth.setY(y + 1.5 * fontScale);
          y += 16.5 * fontScale;
        } else {
          size(list.head, 9); size(list.text, 10);
          list.head.setY(y); list.text.setY(y + list.head.height + 1);
          y = list.text.y + list.text.height + 2;
        }
      }
      return y;
    };
    let fontScale = 1.15;
    while (layout(fontScale) > end && fontScale > 0.7) fontScale -= 0.03;
  }

  // A dark ellipse with a coloured rim under a figure's feet.
  shadowRing(g, x, y, w, color) {
    g.fillStyle(0x000000, 0.4); g.fillEllipse(x, y, w, w * 0.26);
    g.lineStyle(2, color != null ? color : 0x9ca3af, 0.8); g.strokeEllipse(x, y, w, w * 0.26);
  }

  // The bounding box (frame px) of every visible pixel of a texture's frame, so a picture can be fitted to
  // what is drawn instead of the whole cell. Cached per texture (each is always shown by the same frame).
  // alpha: the opacity a pixel needs to count (200 leaves out the soft cast shadow).
  bounds(key, frame, alpha = 40) {
    const cache = WikiScene.boundsCache || (WikiScene.boundsCache = {});
    const id = key + '@' + alpha;
    if (cache[id]) return cache[id];
    const b = { x0: Infinity, y0: Infinity, x1: -1, y1: -1 };
    const f = this.textures.getFrame(key, frame), c = document.createElement('canvas');
    c.width = f.realWidth; c.height = f.realHeight;   // a trimmed frame's pixels in their place
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(f.source.image, f.cutX, f.cutY, f.cutWidth, f.cutHeight, f.x, f.y, f.cutWidth, f.cutHeight);
    const d = ctx.getImageData(0, 0, c.width, c.height).data;
    for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) {
      if (d[(y * c.width + x) * 4 + 3] < alpha) continue;
      if (x < b.x0) b.x0 = x; if (x > b.x1) b.x1 = x; if (y < b.y0) b.y0 = y; if (y > b.y1) b.y1 = y;
    }
    if (b.x1 < 0) Object.assign(b, { x0: 0, y0: 0, x1: f.realWidth, y1: f.realHeight });
    b.w = b.x1 - b.x0 + 1; b.h = b.y1 - b.y0 + 1;
    return (cache[id] = b);
  }

  // Draws a texture's frame as a still image scaled so its visible pixels fill a w × h area whose bottom centre is
  // (cx, bottom). The height and bottom fit pixels of at least `alpha`; the width and centring those of at least
  // `bodyAlpha` (default the same), so a soft shadow can stay inside the box without pulling the figure off centre.
  // Returns the object, its scale and the body bounds.
  fitted(key, frame, cx, bottom, w, h, alpha = 40, bodyAlpha = alpha) {
    const all = this.bounds(key, frame, alpha), body = this.bounds(key, frame, bodyAlpha);
    const scale = Math.min(h / all.h, w / body.w);
    const o = this.add.image(0, 0, key, frame).setOrigin(0).setScale(scale);
    o.setPosition(cx - (body.x0 + body.w / 2) * scale, bottom - (all.y1 + 1) * scale);
    this.content.add(o);
    return { o, scale, body };
  }

  // Shrinks the font until the text fits maxH at its wrap width, so nothing spills off a card.
  fitText(x, y, text, style, maxH) {
    let size = parseFloat(style.fontSize);
    const t = this.add.text(x, y, text, style);
    this.content.add(t);
    while (t.height > maxH && size > 7) { size -= 0.5; t.setFontSize(size + 'px'); }
    return t;
  }

  // The entry's picture inside the box: a unit on a ring, a structure, or framed icons (src/icons.js).
  picture(g, e, bx, by, bw, bh) {
    const box = Math.min(bw, bh), cx = bx + bw / 2, cy = by + bh / 2, P = e.pic;
    const fallback = () => { g.save(); g.translateCanvas(cx, cy); drawShape(g, e.shape || 'circle', box * 0.22, e.color, { line: 2, lineColor: 0xffffff, lineAlpha: 0.8 }); g.restore(); };
    if (P.unit) {
      const kaiju = SPRITES.kaijus[P.unit], s = kaiju || WORLD_SPRITES.units[P.unit], key = kaiju ? SpriteBank.kaijuKey(P.unit) : SpriteBank.unitKey(P.unit);
      if (!s || !this.textures.exists(key)) { this.shadowRing(g, cx, by + bh - box * 0.16, box * 0.62, e.color); return fallback(); }
      // The unit's front-facing still, fitted with the ring at the unit's feet.
      const m = box * 0.05, up = kaiju && KaijuSprite.view(P.unit).lift ? box * 0.2 : 0;   // up: room for the ring under a flying one
      const { o, scale, body } = this.fitted(key, kaiju ? SpriteBank.kaijuStill(P.unit) : 0, cx, by + bh - m - up, bw - m * 2, bh - m * 2 - up);
      this.shadowRing(g, o.x + s.ox * scale, o.y + s.oy * scale, Math.min(bw * 0.7, body.w * scale * 0.8), e.color);
    } else if (P.structure) {
      const key = SpriteBank.structureKey(P.structure);
      if (!SPRITES.structures[P.structure] || !this.textures.exists(key)) return fallback();
      const m = box * 0.05;
      this.fitted(key, SpriteBank.structureStill(P.structure), cx, by + bh - m, bw - m * 2, bh - m * 2);
    } else if (P.icons) {   // a synergy shows its two modules side by side
      const n = P.icons.length, size = box * (n > 1 ? 0.43 : 0.8);
      P.icons.forEach((id, i) => {
        const x = cx + (i - (n - 1) / 2) * (size + 2);
        Icons.frame(g, id, x, cy, size);
        this.content.add(Icons.add(this, x, cy, id, size * 0.64));
      });
    } else fallback();
  }

  // ---------------------------------------------------------------- entries, all read from CONFIG
  static tabs() {
    const hc = CONFIG.heroCommon, W = CONFIG.waves;
    const allSkills = [];
    for (const h in CONFIG.skills) {
      const { regular, ults } = Hero.splitSkills(h);
      for (const id of [...regular, ...ults]) {
        const entry = WikiScene.skillEntry(h, id);
        entry.color = CONFIG.heroes[h].color;
        entry.sub = CONFIG.heroes[h].name + '  ·  ' + entry.sub;
        allSkills.push(entry);
      }
      allSkills.push(WikiScene.passiveEntry(h));
    }
    allSkills.push(WikiScene.nativeEntry());
    return [
      { label: 'MECHS', caption: 'Escolha seu Mech antes da partida. Os atributos sobem a cada onda vencida.',
        entries: Object.keys(CONFIG.heroes).map(k => WikiScene.heroEntry(k)) },
      { label: 'HABILIDADES', caption: `Cada Mech tem ${hc.skillPicks} habilidades (${REGULAR_KEYS.join('/')}), 1 suprema (${ULT_KEY}) e a ${CONFIG.jetpack.name} nativa (${NATIVE_KEY}). Aprimoramentos a cada ${hc.ascensionEvery} níveis.`,
        entries: allSkills },
      { label: 'MÓDULOS', color: 0xffd23f, caption: `Oferecidos ${CONFIG.itemPickCount} por nível (SORTEAR gera nova oferta). Dois módulos específicos no Nível 2+ ativam Sinergias automaticamente.`,
        entries: [...CONFIG.itemOrder.map(k => WikiScene.itemEntry(k)), ...Object.keys(CONFIG.synergies).map(k => WikiScene.synergyEntry(k))] },
      { label: 'PROTOCOLOS', color: 0x38bdf8, caption: 'Relíquias de Chefe (1 de 3 ao abater chefes).',
        entries: Object.keys(CONFIG.relics).map(k => WikiScene.relicEntry(k)) },
      { label: 'KAIJUS', caption: WikiScene.eliteCaption(),
        entries: [...Object.keys(CONFIG.enemies).map(k => WikiScene.enemyEntry(k)), ...WikiScene.eliteEntries()] },
      { label: 'CHEFES', color: 0xff5050, caption: `Um Kaiju chefe a cada ${W.bossEvery} ondas; cada chefe lidera uma avenida. A onda ${W.finalWave} traz o chefe final sozinho.`,
        entries: Object.keys(CONFIG.bosses).map(k => WikiScene.bossEntry(k)) },
      { label: 'DEFESAS', color: 0x6fb6ff, caption: 'Base de Defesa, Baterias Costeiras, tropas aliadas e torres construíveis (com especialização no Nível 3).',
        entries: [WikiScene.keepEntry(), WikiScene.towerEntry(), ...Object.keys(CONFIG.allies).filter(k => CONFIG.allies[k] && CONFIG.allies[k].name).map(k => WikiScene.allyEntry(k)), ...Object.keys(CONFIG.buildings).filter(k => CONFIG.buildings[k] && CONFIG.buildings[k].name).map(k => WikiScene.buildingEntry(k))] },
    ];
  }

  static unitStats(d) {
    const parts = [
      'Vida ' + Math.round(d.hp),
      'Dano ' + WIKI_ROUND(d.damage) + (d.rate ? ' × ' + d.rate + '/s' : ''),
      'Alcance ' + d.range + (d.ranged ? ' (à distância)' : ''),
      'Armadura ' + (d.armor || 0),
      'Veloc. ' + Math.round(d.speed),
    ];
    return parts.join('  ·  ');
  }

  static heroEntry(k) {
    // The last level a hero reaches: one level per cleared wave, the final wave included.
    const d = CONFIG.heroes[k], pl = d.perLevel, hc = CONFIG.heroCommon, top = CONFIG.waves.finalWave;
    const pct = (v) => '+' + WIKI_ROUND(v * 100) + '%';
    const first = Hero.levelStats(d, 1), last = Hero.levelStats(d, top);
    const dps = (s) => '' + Math.round(s.damage * d.attackRate * s.attackSpeed);
    // Rows are [name, value, growth per level]; each group is set off by a rule.
    const rowGroups = [[
      ['Vida', '' + first.maxHp, '+' + pl.hp],
      ['Regen', first.hpRegen + '/s', '+' + pl.hpRegen],
      ['Dano', '' + first.damage, '+' + pl.damage],
      ['Ataques', d.attackRate + '/s', pct(pl.attackSpeed)],
      ['DPS', dps(first)],
      ['Alcance', '' + d.range],
      ['Armadura', '' + first.armor],
      ['Veloc.', '' + Math.round(first.speed), pct(pl.speed)],
      ['Crítico', WIKI_PCT(hc.critChance) + ' ×' + hc.critMult],
    ], [
      ['NV ' + top + ' Vida', '' + Math.round(last.maxHp)],
      ['NV ' + top + ' DPS', dps(last)],
    ]];
    const attack = d.attack === 'cleave' ? 'cone de ' + d.cleaveArc + '°, alcance ' + d.cleaveReach + ', empurrão'
      : d.attack === 'splash' ? 'raio da explosão ' + d.splashRadius
        : d.split ? d.split + ' disparo' + (d.split > 1 ? 's extras' : ' extra') + ' com ' + WIKI_PCT(d.splitMul) + ' em até ' + d.splitRange : '';
    const { regular, ults } = Hero.splitSkills(k), names = (ids) => ids.map(id => CONFIG.skills[k][id].name).join(' · ');
    const items = CONFIG.itemOrder.filter(i => ItemPicks.heroes(i).includes(k)).map(i => CONFIG.items[i].name);
    const info = [
      d.attackDesc + (attack ? ' (' + attack + ').' : '.'),
      'Verde: ganho por nível (veloc. de movimento até +' + WIKI_PCT(hc.speedGrowthCap) + ').  Retorno: ' + hc.respawnBase + 's + ' + hc.respawnPerLevel + 's por nível, máx. ' + hc.respawnMax + 's.',
    ].join('\n');
    const pd = CONFIG.passives[k], pe = hc.passiveEvery;
    const lists = [
      { head: 'HABILIDADES  ·  ' + REGULAR_KEYS.join(' / '), text: names(regular) },
      { head: 'SUPREMA  ·  ' + ULT_KEY, text: names(ults), color: ULT_STYLE.css },
      { head: `PASSIVA  ·  NV ${pe} / ${pe * 2} / ${pe * 3}...`, text: pd.name + ' — ' + Hero.passiveSummary(k, 1), color: Hero.passiveColor(k) },
      { head: 'NATIVA  ·  ' + NATIVE_KEY, text: CONFIG.jetpack.name + ' (tecla ' + NATIVE_KEY + ', fixa e sem aprimoramentos)', color: '#' + CONFIG.jetpack.color.toString(16).padStart(6, '0') },
      { head: 'MÓDULOS  ·  ' + items.length + ' DE ' + CONFIG.itemOrder.length, text: items.join(' · '), color: '#93c5fd' },
    ];
    return { name: d.name, sub: d.tagline, color: d.color, hero: k, rowGroups, lists, info, desc: d.desc || '' };
  }

  static skillEntry(h, id) {
    const def = CONFIG.skills[h][id], hc = CONFIG.heroCommon;
    const bits = [def.cast === 'aim' ? 'Mirada' : 'Instantânea', 'Recarga ' + def.cd + 's'];
    if (def.ult) bits.unshift('SUPREMA (' + ULT_KEY + ')');
    if (def.range) bits.push('Alcance ' + def.range);
    if (def.radius) bits.push('Raio ' + def.radius);
    if (def.duration) bits.push(def.duration + 's');
    if (def.life) bits.push('dura ' + def.life + 's');
    if (def.move) bits.push('movimento');
    if (def.utility) bits.push('utilidade');
    return {
      name: def.name, color: def.color, sub: bits.join('  ·  '), desc: def.desc, pic: { icons: [id] },
      extras: (def.up || []).map((u, i) => ({
        head: 'NÍVEL ' + TIER_STYLE[i].label + '  ·  NV ' + hc.ascensionEvery * (i + 1) + '+  ·  ' + u.name,
        color: TIER_STYLE[i].color, text: u.desc,
      })),
    };
  }

  static passiveEntry(h) {
    const pd = CONFIG.passives[h], every = CONFIG.heroCommon.passiveEvery;
    const maxLv = CONFIG.waves.finalWave, midLv = every * Math.max(1, Math.floor(maxLv / every / 2));
    const midRank = Hero.passiveStats(h, midLv).rank;
    return {
      name: pd.name, color: pd.color,
      sub: CONFIG.heroes[h].name + '  ·  PASSIVA  ·  Melhora a cada ' + every + ' níveis',
      desc: pd.desc, pic: { icons: [pd.id] },
      extras: [
        { head: 'NÍVEL 1 (BASE)', color: '#9ca3af', text: Hero.passiveSummary(h, 1) },
        { head: `NÍVEL ${midLv} (NV ${midRank})`, color: '#7dd3fc', text: Hero.passiveSummary(h, midLv) },
        { head: `NÍVEL ${maxLv} (MÁX.)`, color: '#ffd23f', text: Hero.passiveSummary(h, maxLv) },
      ],
    };
  }

  static nativeEntry() {
    const J = CONFIG.jetpack;
    return {
      name: J.name, color: J.color, sub: 'NATIVA (' + NATIVE_KEY + ')  ·  Instantânea  ·  Recarga fixa ' + J.cd + 's  ·  ' + String(J.duration).replace('.', ',') + 's de voo',
      desc: J.desc, pic: { icons: ['jetpack'] }, extras: [],
    };
  }

  static itemEntry(k) {
    const it = CONFIG.items[k], caps = CONFIG.itemCaps;
    const lines = Object.keys(it.stats).map(s => {
      const v = it.stats[s];
      const fmt = STAT_FMT[s] ? STAT_FMT[s](v, it) : '+' + v + ' ' + s;
      if (!(s in caps)) return fmt;
      return fmt + '  (máx. ' + (PCT_STATS.has(s) ? WIKI_PCT(caps[s]) : caps[s]) + ')';
    });
    const who = it.heroes ? it.heroes.map(h => CONFIG.heroes[h].name).join(' · ') : 'Todos os mechs';
    return { name: it.name, color: it.color, sub: who + '  ·  Por nível do módulo', desc: lines.join('\n'), pic: { icons: [k] } };
  }

  static enemyEntry(k) {
    const d = CONFIG.enemies[k], unlock = CONFIG.waves.unlocks[k];
    const extra = [];
    if (d.structureMul) extra.push('×' + d.structureMul + ' de dano em estruturas');
    if (d.healEvery) extra.push('cura ' + WIKI_PCT(d.healPct) + ' da vida máx. em aliados a até ' + d.healRadius + ' a cada ' + d.healEvery + 's');
    return {
      name: d.name, color: d.color, shape: d.shape, sub: (unlock ? 'A partir da onda ' + unlock : '') + '  ·  Recompensa ' + WIKI_ROUND(d.gold, 2) + ' créditos',
      stats: WikiScene.unitStats(d), desc: d.desc + (extra.length ? '\n' + extra.join('; ') + '.' : ''), pic: { unit: k },
    };
  }

  static eliteCaption() {
    const E = CONFIG.elites, M = CONFIG.waves.modifiers;
    return `A partir da onda ${E.from}, alguns Kaijus surgem como elites (×${E.hp} vida, ×${E.dmg} dano, anel colorido). Da onda ${E.lieutenant.from} em diante, toda onda sem chefe traz um Tenente, e a partir da onda ${M.from}, a cada ${M.every} ondas sem chefe, surge um modificador.`;
  }

  static sentence(s) { return s[0].toUpperCase() + s.slice(1); }

  // Elite affixes, the lieutenant, the wave modifiers and the wave enrage (CONFIG.elites, CONFIG.waves).
  static eliteEntries() {
    const E = CONFIG.elites, L = E.lieutenant, M = CONFIG.waves.modifiers.types, R = CONFIG.waves.enrage;
    const affix = {
      hasted: A => `Move e ataca ${WIKI_PCT(A.speed - 1)} mais rápido.`,
      shielded: A => `Um escudo de ${WIKI_PCT(A.shield)} da vida máx. absorve dano antes da vida.`,
      vampiric: A => `Recupera ${WIKI_PCT(A.lifesteal)} do dano causado.`,
      explosive: A => `Explode ${A.delay}s após morrer: saia do anel (${A.radius} px).`,
    };
    return [
      ...Object.keys(E.types).map(k => {
        const A = E.types[k];
        return { name: A.name, color: A.color, sub: 'Afixo de elite', desc: affix[k] ? affix[k](A) : '', pic: { icons: [k] } };
      }),
      { name: L.name, color: L.color, shape: 'square', sub: 'A partir da onda ' + L.from + '  ·  ' + L.types.map(t => CONFIG.enemies[t].name).join(' ou '),
        desc: `Um mini-chefe de elite liderando uma avenida: ×${L.hp} vida, ×${L.dmg} dano, ${L.affixes} afixos, ×${L.gold} recompensa. Resiste a atordoamentos e empurrões.`, pic: { unit: L.sprite } },
      ...Object.keys(M).map(k => ({ name: M[k].name + ' (onda)', color: M[k].color, sub: 'Modificador de onda', desc: WikiScene.sentence(M[k].desc) + '.', pic: { icons: [k] } })),
      { name: R.name + ' (onda)', color: R.color, sub: 'Onda com mais de ' + R.after + 's', desc: `${WikiScene.sentence(R.desc)} (+${WIKI_PCT(R.perSec)} por segundo).`, pic: { icons: ['enrage'] } },
    ];
  }

  static bossEntry(k) {
    const d = CONFIG.bosses[k];
    return {
      name: d.name, color: d.color, shape: d.shape, sub: 'Chefe  ·  Recompensa ' + d.gold + ' créditos',
      stats: WikiScene.unitStats(d), desc: d.desc + (d.hint ? '\nDica: ' + d.hint + '.' : ''), pic: { unit: k },
    };
  }

  static allyEntry(k) {
    const d = CONFIG.allies[k], A = CONFIG.allies;
    return {
      name: d.name, color: d.color, shape: d.shape, sub: 'Unidade aliada  ·  ' + A.perLane + ' por avenida, +1 a cada ' + A.perLaneEvery + ' ondas (máx. ' + A.perLaneMax + ')',
      stats: WikiScene.unitStats(d), desc: d.desc + '\n+' + WIKI_PCT(CONFIG.keep.creepScaling) + ' vida e dano por nível da Base.', pic: { unit: 'ally_' + k },
    };
  }

  static towerEntry() {
    const t = CONFIG.tower;
    return {
      name: t.name, color: t.color, sub: 'Fixa no mapa',
      stats: 'Vida ' + t.hp + '  ·  Dano ' + t.damage + ' × ' + t.rate + '/s  ·  Alcance ' + t.range + '  ·  Armadura ' + t.armor +
        '\nRegenera ' + WIKI_PCT(t.regenPct) + ' vida máx./s  ·  +' + WIKI_PCT(CONFIG.keep.towerScaling) + ' vida e dano por nível da Base',
      desc: t.desc, pic: { structure: 'laneTower' },
    };
  }

  static keepEntry() {
    const K = CONFIG.keep;
    return {
      name: K.name, color: K.color, sub: 'Novo nível a cada ' + K.unlockEvery + ' ondas  ·  Nível 2 custa ' + K.cost.base + ' créditos (×' + K.cost.growth + ' por nível)',
      stats: 'Vida ' + K.hp + ' (+' + K.hpPerLevel + ' por nível)' +
        '\nDisparos a partir do nível ' + K.attack.from + ': ' + K.attack.damage + ' de dano (+' + WIKI_PCT(K.attack.damageGrowth) + '/nível), alcance ' + K.attack.range +
        '\nRepara a si mesma e estruturas próximas a partir do nível ' + K.repair.from + ': ' + K.repair.base + ' vida/s (+' + K.repair.perLevel + '/nível)',
      desc: K.desc, pic: { structure: 'keep' },
    };
  }

  static buildingEntry(k) {
    const b = CONFIG.buildings[k], B = CONFIG.buildings, L = B.levelMul;
    const ups = B.upgradeCostMul.map(m => Math.round(b.cost * m));
    const lines = ['Vida ' + b.hp + '  ·  Armadura ' + B.armor + '  ·  Atalho ' + b.key];
    if (b.damage) {
      lines.push('Dano ' + b.damage + ' × ' + b.rate + '/s  ·  Alcance ' + b.range + (b.aoe ? '  ·  Área ' + b.aoe : ''));
      lines.push('Por nível: dano ×' + L.damage.join(' / ×') + ', alcance +' + L.range.join(' / +') + ', vida ×' + L.hp.join(' / ×'));
    }
    if (b.income) lines.push('Por onda: ' + b.income.join(' / ') + ' créditos  ·  por segundo: ' + CONFIG.economy.mineTick.join(' / ') + ' créditos (por nível)');
    return {
      name: b.name, color: b.core != null ? b.core : b.color, sub: 'Custo ' + b.cost + ' créditos  ·  melhorias ' + ups.join(' / ') + ' créditos',
      stats: lines.join('\n'), desc: b.desc, pic: { structure: k },
      extras: b.specs ? [
        { head: 'NV 3 · A · ' + b.specs.a.name, color: '#38bdf8', text: b.specs.a.desc },
        { head: 'NV 3 · B · ' + b.specs.b.name, color: '#facc15', text: b.specs.b.desc },
      ] : [],
    };
  }

  static relicEntry(k) {
    const r = CONFIG.relics[k];
    return { name: r.name, color: r.color, sub: 'Protocolo de Chefe', desc: r.desc, pic: { icons: [k] } };
  }

  static synergyEntry(k) {
    const s = CONFIG.synergies[k], req = s.req.map(id => CONFIG.items[id].name).join(' + ');
    return { name: s.name, color: s.color, sub: 'Requer Nv 2+: ' + req, desc: s.desc, pic: { icons: s.req } };
  }
}
