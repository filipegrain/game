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
    SpriteBank.install(this);
    // A near-opaque backdrop in the menu's colour; from the pause screen it also hides the paused game and its HUD.
    this.add.rectangle(0, 0, CONFIG.VIEW_W, CONFIG.VIEW_H, 0x0f1a12, this.from === 'pause' ? 0.97 : 1).setOrigin(0).setInteractive();
    const bg = this.add.graphics();
    bg.fillStyle(0x86754f, 0.18); bg.fillRect(0, 636, CONFIG.VIEW_W, 84);
    this.add.text(WIKI.side, 22, 'WIKI', { fontFamily: FONT, fontSize: '20px', color: '#ffd23f', fontStyle: 'bold' }).setOrigin(0, 0.5);
    this.add.text(CONFIG.VIEW_W - WIKI.side, 22, '← / → TABS  ·  WHEEL OR PGUP / PGDN PAGES  ·  ESC BACK',
      { fontFamily: FONT, fontSize: '11px', color: '#6b7280' }).setOrigin(1, 0.5);

    this.tabs = WikiScene.tabs();
    this.tabIndex = Math.min(this.tabIndex, this.tabs.length - 1);
    this.tabLayer = this.add.container(0, 0);
    this.content = this.add.container(0, 0);
    this.footer = this.add.container(0, 0);
    this.buildTabs();

    const bw = 150, bh = 36;
    menuButton(this, null, (CONFIG.VIEW_W - bw) / 2, WIKI.footerY, bw, bh, 'BACK', () => this.close(), 0x7a2a2a, 0xff6060, 13);
    this.prevBtn = menuButton(this, null, (CONFIG.VIEW_W - bw) / 2 - 130, WIKI.footerY, 110, bh, '◀ PREV', () => this.turn(-1), undefined, undefined, 13);
    this.nextBtn = menuButton(this, null, (CONFIG.VIEW_W + bw) / 2 + 20, WIKI.footerY, 110, bh, 'NEXT ▶', () => this.turn(1), undefined, undefined, 13);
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
    this.tabBtns = this.tabs.map((tab, i) => {
      const x = WIKI.side + i * (W + WIKI.tabGap);
      const b = menuButton(this, this.tabLayer, x, WIKI.tabY, W, WIKI.tabH, tab.label, () => this.selectTab(i), 0x111827, 0x4b5563, 12);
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

  // Cards per page for n entries: up to 3 across for a handful, 4 across for many; at most WIKI.maxRows rows.
  grid(n) {
    const cols = n <= 3 ? Math.max(1, n) : n === 4 ? 2 : n <= 9 ? 3 : 4;
    const rows = Math.min(WIKI.maxRows, Math.ceil(n / cols));
    return { cols, rows, per: cols * rows };
  }

  pageCount() { const n = this.tabs[this.tabIndex].entries.length; return Math.max(1, Math.ceil(n / this.grid(n).per)); }

  show() {
    this.tabBtns.forEach((b, i) => b.r.setStrokeStyle(2, i === this.tabIndex ? 0xffd23f : 0x4b5563));
    this.content.removeAll(true);
    const tab = this.tabs[this.tabIndex], n = tab.entries.length, { cols, rows, per } = this.grid(n);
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
    this.pageText.setText(pages > 1 ? 'PAGE ' + (this.page + 1) + ' / ' + pages : n + ' ENTRIES');
  }

  // The card's background, border and colour stripe.
  frame(e, x, y, W, H) {
    const g = this.add.graphics();
    g.fillStyle(0x111827, 0.95); g.fillRect(x, y, W, H);
    g.lineStyle(2, 0x374151, 1); g.strokeRect(x, y, W, H);
    g.fillStyle(e.color != null ? e.color : 0x4b5563, 1); g.fillRect(x, y, 4, H);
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
      const anim = SpriteBank.menuAnim(this, h, 'idle');
      const { o, scale, body } = this.fitted(key, anim, this.animFrames(anim), cx, by + bh - 6, artW - 12, bh - 14, 40, 200);
      const footX = o.x + sheet.frameW * scale / 2, footY = o.y + sheet.frameH * SpriteBank.view(h).originY * scale;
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

  // The bounding box (frame px) of every visible pixel over a texture's frames, so a picture can be fitted to
  // what is drawn instead of the whole cell. Cached per id.
  // alpha: the opacity a pixel needs to count (200 leaves out the soft cast shadow).
  bounds(id, key, frames, alpha = 40) {
    const cache = WikiScene.boundsCache || (WikiScene.boundsCache = {});
    id += '@' + alpha;
    if (cache[id]) return cache[id];
    const tex = this.textures.get(key), b = { x0: Infinity, y0: Infinity, x1: -1, y1: -1 };
    for (const name of frames) {
      const f = tex.get(name), c = document.createElement('canvas');
      c.width = f.cutWidth; c.height = f.cutHeight;
      const ctx = c.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(f.source.image, f.cutX, f.cutY, f.cutWidth, f.cutHeight, 0, 0, f.cutWidth, f.cutHeight);
      const d = ctx.getImageData(0, 0, c.width, c.height).data;
      for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) {
        if (d[(y * c.width + x) * 4 + 3] < alpha) continue;
        if (x < b.x0) b.x0 = x; if (x > b.x1) b.x1 = x; if (y < b.y0) b.y0 = y; if (y > b.y1) b.y1 = y;
      }
    }
    if (b.x1 < 0) { const f = tex.get(frames[0]); Object.assign(b, { x0: 0, y0: 0, x1: f.cutWidth, y1: f.cutHeight }); }
    b.w = b.x1 - b.x0 + 1; b.h = b.y1 - b.y0 + 1;
    return (cache[id] = b);
  }

  // Draws an animation (or a still: anim null) scaled so its visible pixels fill a w × h area whose bottom centre is
  // (cx, bottom). The height and bottom fit pixels of at least `alpha`; the width and centring those of at least
  // `bodyAlpha` (default the same), so a soft shadow can stay inside the box without pulling the figure off centre.
  // Returns the object, its scale and the body bounds.
  fitted(key, anim, frames, cx, bottom, w, h, alpha = 40, bodyAlpha = alpha) {
    const id = anim || key, all = this.bounds(id, key, frames, alpha), body = this.bounds(id, key, frames, bodyAlpha);
    const scale = Math.min(h / all.h, w / body.w);
    const o = (anim ? this.add.sprite(0, 0, key, frames[0]).play(anim) : this.add.image(0, 0, key)).setOrigin(0).setScale(scale);
    o.setPosition(cx - (body.x0 + body.w / 2) * scale, bottom - (all.y1 + 1) * scale);
    this.content.add(o);
    return { o, scale, body };
  }

  animFrames(anim) { return this.anims.get(anim).frames.map(f => f.frame.name); }

  // Shrinks the font until the text fits maxH at its wrap width, so nothing spills off a card.
  fitText(x, y, text, style, maxH) {
    let size = parseFloat(style.fontSize);
    const t = this.add.text(x, y, text, style);
    this.content.add(t);
    while (t.height > maxH && size > 7) { size -= 0.5; t.setFontSize(size + 'px'); }
    return t;
  }

  // The entry's picture inside the box: an animated unit on a ring, a structure still, or a skill/item icon.
  picture(g, e, bx, by, bw, bh) {
    const box = Math.min(bw, bh), cx = bx + bw / 2, cy = by + bh / 2, P = e.pic;
    const fallback = () => { g.save(); g.translateCanvas(cx, cy); drawShape(g, e.shape || 'circle', box * 0.22, e.color, { line: 2, lineColor: 0xffffff, lineAlpha: 0.8 }); g.restore(); };
    if (P.unit) {
      const s = WORLD_SPRITES.units[P.unit], key = SpriteBank.unitKey(P.unit);
      if (!s || !this.textures.exists(key)) { this.shadowRing(g, cx, by + bh - box * 0.16, box * 0.62, e.color); return fallback(); }
      // Fitted to what the walk cycle draws, with the ring at the unit's feet.
      const anim = this.unitAnim(P.unit), m = box * 0.05;
      const { o, scale, body } = this.fitted(key, anim, this.animFrames(anim), cx, by + bh - m, bw - m * 2, bh - m * 2);
      this.shadowRing(g, o.x + s.ox * scale, o.y + s.oy * scale, Math.min(bw * 0.7, body.w * scale * 0.8), e.color);
    } else if (P.prop) {
      const key = SpriteBank.propKey(P.prop);
      if (!WORLD_SPRITES.props[P.prop] || !this.textures.exists(key)) return fallback();
      const m = box * 0.05;
      this.fitted(key, null, ['__BASE'], cx, by + bh - m, bw - m * 2, bh - m * 2);
    } else if (P.skill) {
      drawSkillIcon(g, P.skill, cx, cy, box * 0.26);
    } else if (P.item) {
      g.save(); g.translateCanvas(cx, cy);
      g.fillStyle(0x000000, 0.3); g.fillCircle(3, 3, box * 0.3);
      drawShape(g, P.item.shape, box * 0.26, P.item.color, { line: 2, lineColor: 0xffffff, lineAlpha: 0.7 });
      g.restore();
    } else fallback();
  }

  // A unit sheet's south-facing walk cycle as a Phaser animation (the wiki, like the menu, has no pause or sim).
  unitAnim(name) {
    const key = 'wiki_' + name + '_walk';
    if (!this.anims.exists(key)) {
      const s = WORLD_SPRITES.units[name], [a, b] = s.tags['walk_S'] || s.tags['idle_S'];
      const frames = [];
      for (let i = a; i <= b; i++) frames.push({ key: SpriteBank.unitKey(name), frame: i });
      this.anims.create({ key, frames, frameRate: 1000 / (s.durations[a] || 100), repeat: -1 });
    }
    return key;
  }

  // ---------------------------------------------------------------- entries, all read from CONFIG
  static tabs() {
    const hc = CONFIG.heroCommon, W = CONFIG.waves;
    const tabs = [];
    tabs.push({ label: 'HEROES', caption: 'Pick one before the run. Stats grow every level; the hero levels up each time a wave is cleared.',
      entries: Object.keys(CONFIG.heroes).map(k => WikiScene.heroEntry(k)) });
    for (const h in CONFIG.skills) {
      tabs.push({ label: CONFIG.heroes[h].name.toUpperCase() + ' SKILLS', color: CONFIG.heroes[h].color,
        caption: `Pick ${hc.skillPicks} regular skills (${REGULAR_KEYS.join(' / ')}) and 1 ultimate (${ULT_KEY}) before the run. Every ${hc.ascensionEvery} levels one picked skill ascends a tier.`,
        entries: (({ regular, ults }) => [...regular, ...ults])(Hero.splitSkills(h)).map(id => WikiScene.skillEntry(h, id)) });
    }
    tabs.push({ label: 'ITEMS', caption: `Offered ${CONFIG.itemPickCount} at a time on level-ups (RE-ROLL buys a new offer). Picking an owned item levels it: its stats add again (up to the caps); a maxed item stops showing up.`,
      entries: CONFIG.itemOrder.map(k => WikiScene.itemEntry(k)) });
    tabs.push({ label: 'ENEMIES', caption: 'Regular enemies. Their HP, damage and speed grow every wave.',
      entries: Object.keys(CONFIG.enemies).map(k => WikiScene.enemyEntry(k)) });
    tabs.push({ label: 'ELITES', caption: WikiScene.eliteCaption(), entries: WikiScene.eliteEntries() });
    tabs.push({ label: 'BOSSES', caption: `A boss wave every ${W.bossEvery} waves; each boss leads its own lane. Wave ${W.finalWave}, the last, brings the final boss alone.`,
      entries: Object.keys(CONFIG.bosses).map(k => WikiScene.bossEntry(k)) });
    tabs.push({ label: 'ALLIES', caption: 'Your side of the lanes: the Keep, the lane towers and the creeps that march with every wave.',
      entries: [WikiScene.keepEntry(), WikiScene.towerEntry(), ...Object.keys(CONFIG.allies).filter(k => CONFIG.allies[k] && CONFIG.allies[k].name).map(k => WikiScene.allyEntry(k))] });
    tabs.push({ label: 'BUILDINGS', caption: 'Bought with gold and placed on grass or dirt. Each upgrades twice.',
      entries: Object.keys(CONFIG.buildings).filter(k => CONFIG.buildings[k] && CONFIG.buildings[k].name).map(k => WikiScene.buildingEntry(k)) });
    return tabs;
  }

  static unitStats(d) {
    const parts = [
      'HP ' + Math.round(d.hp),
      'Damage ' + WIKI_ROUND(d.damage) + (d.rate ? ' × ' + d.rate + '/s' : ''),
      'Range ' + d.range + (d.ranged ? ' (ranged)' : ''),
      'Armor ' + (d.armor || 0),
      'Speed ' + Math.round(d.speed),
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
      ['HP', '' + first.maxHp, '+' + pl.hp],
      ['Regen', first.hpRegen + '/s', '+' + pl.hpRegen],
      ['Damage', '' + first.damage, '+' + pl.damage],
      ['Attacks', d.attackRate + '/s', pct(pl.attackSpeed)],
      ['DPS', dps(first)],
      ['Range', '' + d.range],
      ['Armor', '' + first.armor],
      ['Speed', '' + Math.round(first.speed), pct(pl.speed)],
      ['Crit', WIKI_PCT(hc.critChance) + ' ×' + hc.critMult],
    ], [
      ['LV ' + top + ' HP', '' + Math.round(last.maxHp)],
      ['LV ' + top + ' DPS', dps(last)],
    ]];
    const attack = d.attack === 'cleave' ? d.cleaveArc + '° cone, reach ' + d.cleaveReach + ', knockback'
      : d.attack === 'splash' ? 'explosion radius ' + d.splashRadius
        : d.split ? d.split + ' split arrow' + (d.split > 1 ? 's' : '') + ' at ' + WIKI_PCT(d.splitMul) + ' within ' + d.splitRange : '';
    const { regular, ults } = Hero.splitSkills(k), names = (ids) => ids.map(id => CONFIG.skills[k][id].name).join(' · ');
    const items = CONFIG.itemOrder.filter(i => ItemPicks.heroes(i).includes(k)).map(i => CONFIG.items[i].name);
    const info = [
      d.attackDesc + (attack ? ' (' + attack + ').' : '.'),
      'Green: growth per level (move speed up to +' + WIKI_PCT(hc.speedGrowthCap) + ').  Respawn: ' + hc.respawnBase + 's + ' + hc.respawnPerLevel + 's per level, up to ' + hc.respawnMax + 's.',
    ].join('\n');
    const lists = [
      { head: 'SKILLS  ·  PICK ' + hc.skillPicks, text: names(regular) },
      { head: 'ULTIMATES  ·  PICK 1', text: names(ults), color: ULT_STYLE.css },
      { head: 'ITEMS  ·  ' + items.length + ' OF ' + CONFIG.itemOrder.length, text: items.join(' · '), color: '#93c5fd' },
    ];
    return { name: d.name, sub: d.tagline, color: d.color, hero: k, rowGroups, lists, info, desc: d.desc || '' };
  }

  static skillEntry(h, id) {
    const def = CONFIG.skills[h][id], hc = CONFIG.heroCommon;
    const bits = [def.cast === 'aim' ? 'Aimed' : 'Instant', 'Cooldown ' + def.cd + 's'];
    if (def.ult) bits.unshift('ULTIMATE (' + ULT_KEY + ')');
    if (def.range) bits.push('Range ' + def.range);
    if (def.radius) bits.push('Radius ' + def.radius);
    if (def.duration) bits.push(def.duration + 's');
    if (def.life) bits.push('lasts ' + def.life + 's');
    if (def.move) bits.push('movement');
    if (def.utility) bits.push('utility');
    return {
      name: def.name, color: def.icon[1], sub: bits.join('  ·  '), desc: def.desc, pic: { skill: def },
      extras: (def.up || []).map((u, i) => ({
        head: 'TIER ' + TIER_STYLE[i].label + '  ·  LV ' + hc.ascensionEvery * (i + 1) + '+  ·  ' + u.name,
        color: TIER_STYLE[i].color, text: u.desc,
      })),
    };
  }

  static itemEntry(k) {
    const it = CONFIG.items[k], caps = CONFIG.itemCaps;
    const lines = Object.keys(it.stats).map(s => {
      const v = it.stats[s];
      const fmt = STAT_FMT[s] ? STAT_FMT[s](v, it) : '+' + v + ' ' + s;
      if (!(s in caps)) return fmt;
      return fmt + '  (max ' + (PCT_STATS.has(s) ? WIKI_PCT(caps[s]) : caps[s]) + ')';
    });
    const who = it.heroes ? it.heroes.map(h => CONFIG.heroes[h].name).join(' · ') : 'All heroes';
    return { name: it.name, color: it.color, sub: who + '  ·  Per item level', desc: lines.join('\n'), pic: { item: it } };
  }

  static enemyEntry(k) {
    const d = CONFIG.enemies[k], unlock = CONFIG.waves.unlocks[k];
    const extra = [];
    if (d.structureMul) extra.push('×' + d.structureMul + ' damage to structures');
    if (d.healEvery) extra.push('heals ' + WIKI_PCT(d.healPct) + ' of its max HP to enemies within ' + d.healRadius + ' every ' + d.healEvery + 's');
    return {
      name: d.name, color: d.color, shape: d.shape, sub: (unlock ? 'From wave ' + unlock : '') + '  ·  Bounty ' + WIKI_ROUND(d.gold, 2) + ' gold',
      stats: WikiScene.unitStats(d), desc: d.desc + (extra.length ? '\n' + extra.join('; ') + '.' : ''), pic: { unit: k },
    };
  }

  static eliteCaption() {
    const E = CONFIG.elites, M = CONFIG.waves.modifiers;
    return `From wave ${E.from} some enemies come as elites (×${E.hp} HP, ×${E.dmg} damage, a coloured ring). From wave ${E.lieutenant.from} every wave without a boss brings a lieutenant, and from wave ${M.from}, every ${M.every} waves, a wave without a boss gets a modifier.`;
  }

  // Elite affixes, the lieutenant and the wave modifiers (CONFIG.elites, CONFIG.waves.modifiers).
  static eliteEntries() {
    const E = CONFIG.elites, L = E.lieutenant, M = CONFIG.waves.modifiers.types;
    const affix = {
      hasted: A => `Moves and attacks ${WIKI_PCT(A.speed - 1)} faster.`,
      shielded: A => `A shield of ${WIKI_PCT(A.shield)} of its max HP soaks hits before its HP.`,
      vampiric: A => `Heals ${WIKI_PCT(A.lifesteal)} of the damage it deals.`,
      explosive: A => `Explodes ${A.delay}s after it dies: get out of the ring (${A.radius} px).`,
    };
    return [
      ...Object.keys(E.types).map(k => {
        const A = E.types[k];
        return { name: A.name, color: A.color, sub: 'Elite affix', desc: affix[k] ? affix[k](A) : '', pic: { item: { shape: 'hexagon', color: A.color } } };
      }),
      { name: 'Lieutenant', color: 0xff4040, shape: 'square', sub: 'From wave ' + L.from + '  ·  ' + L.types.map(t => CONFIG.enemies[t].name).join(' or '),
        desc: `A mini-boss elite leading one lane: ×${L.hp} HP, ×${L.dmg} damage, ${L.affixes} affixes, ×${L.gold} bounty. Shrugs off stuns and knockback.`, pic: { unit: L.types[0] } },
      ...Object.keys(M).map(k => ({ name: M[k].name + ' wave', color: 0xff7ab0, sub: 'Wave modifier', desc: M[k].desc[0].toUpperCase() + M[k].desc.slice(1) + '.', pic: { item: { shape: 'diamond', color: 0xff7ab0 } } })),
    ];
  }

  static bossEntry(k) {
    const d = CONFIG.bosses[k];
    return {
      name: d.name, color: d.color, shape: d.shape, sub: 'Boss  ·  Bounty ' + d.gold + ' gold',
      stats: WikiScene.unitStats(d), desc: d.desc + (d.hint ? '\nTip: ' + d.hint + '.' : ''), pic: { unit: k },
    };
  }

  static allyEntry(k) {
    const d = CONFIG.allies[k], A = CONFIG.allies;
    return {
      name: d.name, color: d.color, shape: d.shape, sub: 'Lane creep  ·  ' + A.perLane + ' per lane, +1 every ' + A.perLaneEvery + ' waves (max ' + A.perLaneMax + ')',
      stats: WikiScene.unitStats(d), desc: d.desc + '\n+' + WIKI_PCT(CONFIG.keep.creepScaling) + ' HP and damage per Keep level.', pic: { unit: 'ally_' + k },
    };
  }

  static towerEntry() {
    const t = CONFIG.tower;
    return {
      name: 'Lane Tower', color: 0x6fb6ff, sub: 'Fixed on the map',
      stats: 'HP ' + t.hp + '  ·  Damage ' + t.damage + ' × ' + t.rate + '/s  ·  Range ' + t.range + '  ·  Armor ' + t.armor +
        '\nRegenerates ' + WIKI_PCT(t.regenPct) + ' max HP/s  ·  +' + WIKI_PCT(CONFIG.keep.towerScaling) + ' HP and damage per Keep level',
      desc: t.desc, pic: { prop: 'laneTower' },
    };
  }

  static keepEntry() {
    const K = CONFIG.keep;
    return {
      name: 'Keep', color: 0xffd23f, sub: 'A new level every ' + K.unlockEvery + ' waves  ·  Level 2 costs ' + K.cost.base + ' gold (×' + K.cost.growth + ' per level)',
      stats: 'HP ' + K.hp + ' (+' + K.hpPerLevel + ' per level)' +
        '\nArrows from level ' + K.attack.from + ': ' + K.attack.damage + ' damage (+' + K.attack.damagePerLevel + '/level), range ' + K.attack.range +
        '\nRepairs itself and nearby structures from level ' + K.repair.from + ': ' + K.repair.base + ' HP/s (+' + K.repair.perLevel + '/level)',
      desc: K.desc, pic: { prop: 'keep' },
    };
  }

  static buildingEntry(k) {
    const b = CONFIG.buildings[k], B = CONFIG.buildings, L = B.levelMul;
    const ups = B.upgradeCostMul.map(m => Math.round(b.cost * m));
    const lines = ['HP ' + b.hp + '  ·  Armor ' + B.armor + '  ·  Hotkey ' + b.key];
    if (b.damage) {
      lines.push('Damage ' + b.damage + ' × ' + b.rate + '/s  ·  Range ' + b.range + (b.aoe ? '  ·  Area ' + b.aoe : ''));
      lines.push('Per level: damage ×' + L.damage.join(' / ×') + ', range +' + L.range.join(' / +') + ', HP ×' + L.hp.join(' / ×'));
    }
    if (b.income) lines.push('Per wave: ' + b.income.join(' / ') + ' gold  ·  per second: ' + CONFIG.economy.mineTick.join(' / ') + ' gold (by level)');
    return {
      name: b.name, color: b.core != null ? b.core : b.color, sub: 'Cost ' + b.cost + ' gold  ·  upgrades ' + ups.join(' / ') + ' gold',
      stats: lines.join('\n'), desc: b.desc, pic: { prop: k },
    };
  }
}
