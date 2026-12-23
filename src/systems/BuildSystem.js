// Grid placement, selection, upgrade / sell. `placing`, `selected` and the ghost are the local player's build tool;
// place / upgradeBuilding / sellBuilding take the acting Player (it pays, owns what it places, and only an owner
// sells); the browser input and the online server both reach them through Commands. Bots build through their own
// SimBot.resolve with the same plan().

class BuildSystem {
  constructor(scene) {
    this.scene = scene;
    this.placing = null;     // building type being placed
    this.selected = null;    // Building or Keep
  }

  get keep() { return this.scene.keep; }

  // MAX build: pay for the highest level the player's gold covers. A bot follows its strategy's flag (so sims never
  // read the saved toggle, same as AUTO), a human the HUD's MAX toggle.
  static maxBuild(player) { return player.bot ? !!player.bot.strat.maxBuild : !!Settings.data.maxBuild; }

  // What placing this type would cost the player right now: the level MAX buys (level 1 when it is off).
  plan(type, player = this.scene.me) {
    const base = Building.costFor(type, 1), gold = player.economy.gold;
    if (!BuildSystem.maxBuild(player)) return { level: 1, cost: base };
    let best = { level: 1, cost: base };
    for (let lv = 2; lv <= Building.maxLevel(); lv++) {
      const cost = Building.costFor(type, lv);
      if (cost > gold) break;
      best = { level: lv, cost };
    }
    return best;
  }

  // Placement rules that don't depend on the route (cheap: the ghost and build grid call this every frame).
  // `cost`: what the player would pay (default: the plan's).
  check(type, tx, ty, player = this.scene.me, cost = this.plan(type, player).cost) {
    const p = this.scene.pathing, m = CONFIG.map, k = m.keep, T = CONFIG.TILE, fp = CONFIG.buildings.footprint;
    if (!p.inBounds(tx, ty) || !p.inBounds(tx + fp - 1, ty + fp - 1)) return BuildSystem.RES.oob;
    let terrain = false;
    for (let y = ty; y < ty + fp; y++) {
      for (let x = tx; x < tx + fp; x++) {
        if (p.buildingAt(x, y) || p.tileType(x, y) === TILE_T.KEEP) return BuildSystem.RES.occupied;
        if (!p.isBuildable(x, y)) terrain = true;
      }
    }
    if (terrain) return BuildSystem.RES.terrain;
    if (tx + fp - 1 >= k.x - 1 && tx <= k.x + k.w && ty + fp - 1 >= k.y - 1 && ty <= k.y + k.h) return BuildSystem.RES.nearKeep;
    const cx = tx + fp / 2, cy = ty + fp / 2;
    const towers = this.scene.towers;
    for (let i = 0; i < towers.length; i++) {
      const t = towers[i];
      if (t.alive && Math.abs(t.x / T - cx) < fp && Math.abs(t.y / T - cy) < fp) return BuildSystem.RES.occupied;
    }
    const spawns = m.spawns, clear2 = m.spawnClear * m.spawnClear;
    for (let i = 0; i < spawns.length; i++) {
      const s = spawns[i], dx = s.x - cx, dy = s.y - cy;
      if (dx * dx + dy * dy < clear2) return BuildSystem.RES.spawn;
    }
    if (!player.economy.canAfford(cost)) return BuildSystem.RES.gold;
    return BuildSystem.RES.ok;
  }

  // check + the route rule: enemies must still reach the Keep from every spawn.
  checkPlace(type, tx, ty, player, cost) {
    const c = this.check(type, tx, ty, player, cost);
    if (!c.ok) return c;
    if (this.scene.pathing.wouldDisconnect(tx, ty, CONFIG.buildings.footprint)) return BuildSystem.RES.disconnect;
    return c;
  }

  startPlacing(type) {
    this.placing = type;
    this.scene.setBuildSelection(null);
    this.scene.me.hero.aiming = null;
    this.scene.events.emit('buildModeChanged');
  }

  cancel() {
    const had = !!this.placing;
    this.placing = null;
    if (had) this.scene.events.emit('buildModeChanged');
    return had;
  }

  // The player buys a `type` building with its top-left footprint tile at (tx, ty), at `level` (default: what
  // plan() buys); `auto`: with MAX on, a level-3 one is specialized too. Returns the Building, or null with a notice.
  place(type, tx, ty, player, level = this.plan(type, player).level, auto = false) {
    const cost = Building.costFor(type, level);
    const c = this.checkPlace(type, tx, ty, player, cost);
    if (!c.ok) {
      Sfx.play('error'); this.scene.events.emit('notice', c.reason);
      return null;
    }
    if (!player.economy.spend(cost, 'build')) return null;
    const b = this.construct(type, tx, ty, player, level, auto ? this.autoSpec(type) : null);
    Sfx.play('build');
    Feel.burst(b.x, b.y, 0xbbbbbb, 8);
    return b;
  }

  // A paid-for building joins the world: `owner`'s, already at `level` (levelled before it joins the grid). place()
  // and the sim bot's own purchases (SimBot.resolve) both end here.
  construct(type, tx, ty, owner, level = 1, spec = null) {
    const b = new Building(this.scene, type, tx, ty, owner);
    for (let lv = 1; lv < level; lv++) b.upgrade(lv + 1 >= 3 ? spec : null);
    this.scene.addBuilding(b);
    if (type !== 'mine' && owner && owner.matchStats) owner.matchStats.d.towersBuilt = (owner.matchStats.d.towersBuilt || 0) + 1;
    return b;
  }

  // The specialization MAX picks: the one fewer standing buildings of this type have ('a' on a tie), so the defence mixes both.
  autoSpec(type) {
    const n = { a: 0, b: 0 };
    for (const b of this.scene.buildings) if (b.alive && b.type === type && b.spec) n[b.spec]++;
    return n.b < n.a ? 'b' : 'a';
  }

  select(obj) {
    this.scene.setBuildSelection(obj);
  }

  // Upgrade one building (or the Keep): the `upgrade` command (selection panel, upgrade chips). Notices on refusal.
  // Any player's building: the player pays, the owner keeps it. `auto`: with MAX on, level 3 comes specialized.
  upgradeBuilding(b, player, auto = false) {
    if (!b || !b.alive) return false;
    if (b === this.keep) return this.scene.upgradeKeep(player);
    const cost = b.upgradeCost();
    if (cost == null) { Sfx.play('error'); this.scene.events.emit('notice', 'Nível máximo'); return false; }
    if (!player.economy.spend(cost, 'upgrade')) return false;
    b.upgrade(auto ? this.autoSpec(b.type) : null);
    Sfx.play('build');
    this.scene.events.emit('selectionChanged');
    return true;
  }

  // The free, permanent choice a level-3 building waits for: the `specialize` command. Any player may make it
  // for any building and nobody pays, so it takes no player.
  specialize(b, spec) {
    if (!b || !b.alive || !b.needsSpec) return false;
    b.spec = spec;
    b.redraw();
    Sfx.play('spec');
    b.improvedRing();
    this.scene.events.emit('selectionChanged');
    return true;
  }

  // Only the owner sells (for half of what was invested).
  sellBuilding(b, player) {
    if (!b || !b.alive || b === this.keep) return false;
    if (b.owner !== player) { Sfx.play('error'); this.scene.events.emit('notice', 'Construção de aliado: só o dono pode vender'); return false; }
    player.economy.add(b.sellValue(), b.x, b.y - 10, 'sell');
    Sfx.play('gold');
    this.scene.removeBuilding(b);
    return true;
  }

  drawGhost(g, wx, wy) {
    if (!this.placing) return;
    const p = this.scene.pathing, def = CONFIG.buildings[this.placing];
    const fp = CONFIG.buildings.footprint, s = CONFIG.px(fp);
    const tx = p.tileOf(wx), ty = p.tileOf(wy);
    const c = this.check(this.placing, tx, ty);
    const col = c.ok ? 0x44ff66 : 0xff4444;
    const x0 = CONFIG.px(tx), y0 = CONFIG.px(ty);
    g.fillStyle(col, 0.35); g.fillRect(x0, y0, s, s);
    g.lineStyle(2, col, 0.9); g.strokeRect(x0, y0, s, s);
    g.lineStyle(1, col, 0.35);
    for (let i = 1; i < fp; i++) {
      const d = CONFIG.px(i);
      g.lineBetween(x0 + d, y0, x0 + d, y0 + s);
      g.lineBetween(x0, y0 + d, x0 + s, y0 + d);
    }
    if (def.range) {
      g.lineStyle(1.5, col, 0.5);
      const lvl = this.plan(this.placing).level;
      const bonus = (CONFIG.buildings.levelMul && CONFIG.buildings.levelMul.range && CONFIG.buildings.levelMul.range[lvl - 1]) || 0;
      g.strokeCircle(x0 + s / 2, y0 + s / 2, def.range + bonus);
    }
    this.ghostReason = c.ok ? null : c.reason;
  }
}

// Shared check() results (callers only read them).
BuildSystem.RES = {
  ok: { ok: true },
  oob: { ok: false, reason: 'Fora do mapa' },
  occupied: { ok: false, reason: 'Espaço ocupado' },
  terrain: { ok: false, reason: 'Construa na areia ou na avenida' },
  nearKeep: { ok: false, reason: 'Muito perto da Base' },
  spawn: { ok: false, reason: 'Muito perto da fenda kaiju' },
  gold: { ok: false, reason: 'Créditos insuficientes', gold: true },
  disconnect: { ok: false, reason: 'Bloquearia todas as rotas até a Base' },
};
