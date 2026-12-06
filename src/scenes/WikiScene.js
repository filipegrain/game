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

  // A card: picture box on the left, name / numbers / description / extra lines on the right.
  card(e, x, y, W, H) {
    const C = this.content, P = WIKI.pad;
    const g = this.add.graphics();
    g.fillStyle(0x111827, 0.95); g.fillRect(x, y, W, H);
    g.lineStyle(2, 0x374151, 1); g.strokeRect(x, y, W, H);
    g.fillStyle(e.color != null ? e.color : 0x4b5563, 1); g.fillRect(x, y, 4, H);
    C.add(g);
    const box = Math.min(H - P * 2, W * 0.34, 170);
    const bx = x + P, by = y + P;
    g.fillStyle(0x0b1119, 1); g.fillRect(bx, by, box, box);
    if (e.color != null) { g.fillStyle(e.color, 0.08); g.fillRect(bx, by, box, box); }
    this.picture(g, e, bx, by, box);

    const tx = bx + box + P, tw = x + W - P - tx;
    let ty = y + P - 2;
    const name = this.add.text(tx, ty, e.name, { fontFamily: FONT, fontSize: '16px', color: '#ffffff', fontStyle: 'bold', wordWrap: { width: tw } });
    C.add(name);
    ty += name.height + 2;
    if (e.sub) {
      const sub = this.add.text(tx, ty, e.sub, { fontFamily: FONT, fontSize: '10px', color: '#fde68a', fontStyle: 'bold', wordWrap: { width: tw } });
      C.add(sub);
      ty += sub.height + 4;
    }
    // Everything below the name shares what is left of the card; the extras (tiers) are anchored to the bottom.
    const extras = e.extras || [];
    const extraH = extras.length ? Math.min(46, (H - (ty - y)) / (extras.length + 2)) : 0;
    const bottom = y + H - P - extraH * extras.length;
    const body = [e.stats, e.desc].filter(Boolean).join('\n\n');
    this.fitText(tx, ty, body, { fontFamily: FONT, fontSize: '11px', color: '#b9c3d1', lineSpacing: 1, wordWrap: { width: tw } }, bottom - ty - 4);
    extras.forEach((ex, i) => {
      const ly = bottom + i * extraH;
      g.lineStyle(1, 0x263244, 1); if (i === 0) g.lineBetween(tx, ly - 3, x + W - P, ly - 3);
      const head = this.add.text(tx, ly, ex.head, { fontFamily: FONT, fontSize: '10px', color: ex.color || '#ffd23f', fontStyle: 'bold' });
      C.add(head);
      this.fitText(tx, ly + 13, ex.text, { fontFamily: FONT, fontSize: '10px', color: '#9ca3af', wordWrap: { width: tw } }, extraH - 15);
    });
  }

  // Shrinks the font until the text fits maxH at its wrap width, so nothing spills off a card.
  fitText(x, y, text, style, maxH) {
    let size = parseFloat(style.fontSize);
    const t = this.add.text(x, y, text, style);
    this.content.add(t);
    while (t.height > maxH && size > 7) { size -= 0.5; t.setFontSize(size + 'px'); }
    return t;
  }

  // The entry's picture inside the box: an animated hero or unit on a ring, a structure still, or a skill/item icon.
  picture(g, e, bx, by, box) {
    const cx = bx + box / 2, fy = by + box * 0.84, P = e.pic;
    const ring = () => {
      g.fillStyle(0x000000, 0.4); g.fillEllipse(cx, fy, box * 0.62, box * 0.16);
      g.lineStyle(2, e.color != null ? e.color : 0x9ca3af, 0.8); g.strokeEllipse(cx, fy, box * 0.62, box * 0.16);
    };
    const fallback = () => { g.save(); g.translateCanvas(cx, by + box / 2); drawShape(g, e.shape || 'circle', box * 0.22, e.color, { line: 2, lineColor: 0xffffff, lineAlpha: 0.8 }); g.restore(); };
    if (P.hero) {
      ring();
      const sheet = SPRITES.heroes[P.hero], V = SpriteBank.view(P.hero);
      if (!sheet || !this.textures.exists(SpriteBank.heroKey(P.hero))) return fallback();
      const scale = box * 0.72 / (V.height / V.scale);   // the drawn hero fills ~72% of the box height
      this.content.add(this.add.sprite(cx, fy, SpriteBank.heroKey(P.hero), 0).setOrigin(0.5, V.originY).setScale(scale)
        .play(SpriteBank.menuAnim(this, P.hero, 'idle')));
    } else if (P.unit) {
      ring();
      const s = WORLD_SPRITES.units[P.unit], key = SpriteBank.unitKey(P.unit);
      if (!s || !this.textures.exists(key)) return fallback();
      const scale = Math.min(box * 0.7 / s.height, box * 1.3 / s.frameW);
      this.content.add(this.add.sprite(cx, fy, key, 0).setOrigin(s.ox / s.frameW, s.oy / s.frameH).setScale(scale).play(this.unitAnim(P.unit)));
    } else if (P.prop) {
      const s = WORLD_SPRITES.props[P.prop], key = SpriteBank.propKey(P.prop);
      if (!s || !this.textures.exists(key)) return fallback();
      const scale = Math.min(box * 0.92 / s.w, box * 0.92 / s.h);
      this.content.add(this.add.image(cx, by + box / 2, key).setScale(scale));
    } else if (P.skill) {
      drawSkillIcon(g, P.skill, cx, by + box / 2, box * 0.26);
    } else if (P.item) {
      g.save(); g.translateCanvas(cx, by + box / 2);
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
        caption: `Pick ${hc.skillPicks} regular skills (${SKILL_KEYS.slice(0, -1).join(' / ')}) and 1 ultimate (${SKILL_KEYS[SKILL_KEYS.length - 1]}) before the run. Every ${hc.ascensionEvery} levels one picked skill ascends a tier.`,
        entries: Object.keys(CONFIG.skills[h]).sort((a, b) => !!CONFIG.skills[h][a].ult - !!CONFIG.skills[h][b].ult).map(id => WikiScene.skillEntry(h, id)) });
    }
    tabs.push({ label: 'ITEMS', caption: `Offered ${CONFIG.itemPickCount} at a time on level-ups (RE-ROLL buys a new offer). Picking an owned item levels it: its stats add again (up to the caps); a maxed item stops showing up.`,
      entries: CONFIG.itemOrder.map(k => WikiScene.itemEntry(k)) });
    tabs.push({ label: 'ENEMIES', caption: 'Regular enemies. Their HP, damage and speed grow every wave.',
      entries: Object.keys(CONFIG.enemies).map(k => WikiScene.enemyEntry(k)) });
    tabs.push({ label: 'BOSSES', caption: `A boss wave every ${W.bossEvery} waves; each boss leads its own lane.`,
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
    const d = CONFIG.heroes[k], pl = d.perLevel;
    const stats = [
      'HP ' + d.hp + ' (+' + d.hpRegen + '/s)  ·  Damage ' + d.damage + '  ·  Attacks ' + d.attackRate + '/s',
      'Range ' + d.range + '  ·  Armor ' + d.armor + '  ·  Speed ' + Math.round(d.speed),
      'Per level: +' + pl.hp + ' HP, +' + pl.hpRegen + ' HP/s, +' + pl.damage + ' damage, +' + WIKI_PCT(pl.attackSpeed) +
        ' attack speed, +' + WIKI_PCT(pl.speed) + ' speed',
    ].join('\n');
    return { name: d.name, sub: d.tagline, color: d.color, stats, desc: d.attackDesc + '.', pic: { hero: k } };
  }

  static skillEntry(h, id) {
    const def = CONFIG.skills[h][id], hc = CONFIG.heroCommon;
    const bits = [def.cast === 'aim' ? 'Aimed' : 'Instant', 'Cooldown ' + def.cd + 's'];
    if (def.ult) bits.unshift('ULTIMATE (' + SKILL_KEYS[SKILL_KEYS.length - 1] + ')');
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
