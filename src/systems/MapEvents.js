// Dynamic in-run secondary map events (Cápsula de Suprimentos, Portador Dourado, Bateria Sob Cerco).
// Triggered periodically on waves >= CONFIG.events.from; adds optional risk/reward objectives on the map.

class MapEvents {
  constructor(scene) {
    this.scene = scene;
    this.active = null;      // { type, x, y, r, prog, left, maxLeft, unit, tower }
    this.netState = null;    // online client mirror from snapshots
    this.g = scene.headless ? null : scene.add.graphics().setDepth(7);
  }

  current() { return this.scene.online ? this.netState : this.active; }

  // Wave n brings an event.
  static due(n) { return n >= CONFIG.events.from && n % CONFIG.events.every === 0 && n !== CONFIG.waves.finalWave; }

  // A random event type that can happen now.
  pickType() {
    const kinds = ['supply', 'carrier'];
    if (this.scene.towers.some(t => t.alive)) kinds.push('battery');
    return kinds[Phaser.Math.Between(0, kinds.length - 1)];
  }

  // A skipped wave (WaveManager.creditWave): pays the reward of its event, if it had one. Nobody played it, so it is
  // neither a completed event nor an attempt in the stats.
  creditWave(n) { if (MapEvents.due(n)) this.scene.events.emit('notice', this.reward(this.pickType())); }

  onWaveStart(n) {
    if (this.active || !MapEvents.due(n)) return;
    this.scene.later(CONFIG.events.delay, () => {
      if (!this.scene.ended && !this.active && !this.scene.waves.betweenWaves) this.spawn();
    });
  }

  spawn() {
    const sc = this.scene, E = CONFIG.events, type = this.pickType();

    if (type === 'supply') {
      const lane = Phaser.Math.Between(0, CONFIG.map.spawns.length - 1);
      const tw = sc.towers.filter(t => t.alive && t.lane === lane).pop() || sc.towers.find(t => t.alive);
      const def = E.supply, F = CONFIG.front, from = tw || sc.keep;
      const ahead = (tw ? def.towerAhead : def.keepAhead) + (Math.random() - 0.5) * def.scatterAhead, across = (Math.random() - 0.5) * def.scatterAcross;
      const pt = sc.pathing.nearestWalkable(from.x + F.x * ahead - F.y * across, from.y + F.y * ahead + F.x * across, 18, true);
      this.active = { type: 'supply', x: pt.x, y: pt.y, r: def.radius, prog: 0, left: def.duration, maxLeft: def.duration };
      sc.ping(pt.x, pt.y, def.color);
      sc.events.emit('notice', 'EVENTO: ' + def.name + ' — ' + def.desc);
    } else if (type === 'carrier') {
      const lane = Phaser.Math.Between(0, CONFIG.map.spawns.length - 1);
      const sp = sc.waves.spawnPoint(lane);
      const pt = sc.pathing.nearestWalkable(sp.x, sp.y, 14);
      const C = E.carrier;
      const baseMods = sc.waves.regMods || sc.waves.curMods;
      const mods = Object.assign({}, baseMods, { hp: baseMods.hp * C.hpMul, gold: baseMods.gold });
      const u = sc.spawnEnemy('carrier', pt.x, pt.y, mods);
      u.lane = lane;
      u.viaOuter = true;
      this.active = { type: 'carrier', x: u.x, y: u.y, r: 28, prog: 0, left: C.duration, maxLeft: C.duration, unit: u };
      sc.ping(u.x, u.y, C.color);
      sc.events.emit('notice', 'EVENTO: ' + C.name + ' — ' + C.desc);
    } else if (type === 'battery') {
      const alive = sc.towers.filter(t => t.alive);
      if (!alive.length) return;
      const tw = alive[Phaser.Math.Between(0, alive.length - 1)];
      this.active = { type: 'battery', x: tw.x, y: tw.y, r: 52, prog: 0, left: 999, maxLeft: 999, tower: tw };
      sc.ping(tw.x, tw.y, E.battery.color);
      sc.events.emit('notice', 'EVENTO: ' + E.battery.name + ' — ' + E.battery.desc);
    }
    Sfx.play('eventStart');
    sc.events.emit('mapEventChanged', this.serialize());
  }

  update(dt) {
    const a = this.active, sc = this.scene;
    if (!a) return;
    if (a.type === 'supply') {
      a.left -= dt;
      const def = CONFIG.events.supply;
      const inside = sc.heroes.some(h => h.alive && Math.hypot(h.x - a.x, h.y - a.y) <= a.r);
      if (inside) a.prog = Math.min(1, a.prog + dt / def.holdTime);
      if (a.prog >= 1) {
        this.complete('supply', a.x, a.y);
        return;
      }
      if (a.left <= 0) this.fail('Cápsula de Suprimentos perdida!');
    } else if (a.type === 'carrier') {
      const u = a.unit;
      if (!u || !u.alive) return;
      a.left -= dt;
      a.x = u.x; a.y = u.y;
      if (a.left <= 0 || sc.keep.edgeDist(u.x, u.y) <= CONFIG.events.carrier.escapeDist) {
        u.alive = false;
        u.destroy();
        this.fail('Portador Dourado escapou!');
      }
    } else if (a.type === 'battery') {
      const tw = a.tower;
      if (!tw || !tw.alive) { this.fail('Bateria sob cerco caiu!'); return; }
      tw.hp = Math.min(tw.maxHp, tw.hp + tw.maxHp * CONFIG.events.battery.regenBonus * dt);
    }
  }

  onEnemyKilled(e) {
    const a = this.active;
    if (a && a.type === 'carrier' && a.unit === e) this.complete('carrier', e.x, e.y);
  }

  onWaveCleared() {
    const a = this.active;
    if (!a) return;
    if (a.type === 'battery' && a.tower && a.tower.alive) this.complete('battery');
    else if (a.type === 'supply') {
      this.fail('Cápsula de Suprimentos encerrada.');
    }
  }

  // Pays an event's reward to the team and returns its message. (x, y): where the gold pops up, none for a skipped wave.
  reward(type, x, y) {
    const sc = this.scene, def = CONFIG.events[type];
    if (type === 'supply') {
      for (const p of sc.players) { p.economy.addShare(def.gold, x, y - 20, 'wave'); p.picks.grant(); }
      return 'Cápsula resgatada! +' + def.gold + ' CR e 1 Módulo extra para escolher no fim da onda!';
    }
    if (type === 'carrier') {
      for (const p of sc.players) {
        p.economy.addShare(def.gold, x, y - 20, 'bounty');
        p.picks.freeRerolls = (p.picks.freeRerolls || 0) + def.freeRerolls;
      }
      return `Portador Dourado abatido! +${def.freeRerolls} Sorteios Grátis e +${def.gold} CR!`;
    }
    sc.structureDmgMul = (sc.structureDmgMul || 1) + def.rewardMul;
    for (const t of sc.towers) if (t.alive) t.hp = t.maxHp;
    for (const b of sc.buildings) if (b.alive) b.hp = b.maxHp;
    return `Bateria protegida! Estruturas +${Math.round(def.rewardMul * 100)}% dano permanente e reparadas!`;
  }

  complete(type, x, y) {
    const sc = this.scene, a = this.active;
    this.active = null;
    sc.stats.eventsCompleted = (sc.stats.eventsCompleted || 0) + 1;
    const msg = this.reward(type, x, y);
    if (a) {
      Feel.blast(a.x, a.y, a.r + 30, Area.ally);
    }
    Sfx.play('levelup');
    sc.events.emit('notice', msg);
    sc.events.emit('mapEventChanged', null);
    sc.events.emit('mapEventEnded', type, true);
  }

  fail(msg) {
    const type = this.active && this.active.type;
    this.active = null;
    Sfx.play('eventFail');
    this.scene.events.emit('notice', msg);
    this.scene.events.emit('mapEventChanged', null);
    this.scene.events.emit('mapEventEnded', type, false);
  }

  serialize() {
    const a = this.active;
    if (!a) return null;
    return [a.type, Math.round(a.x), Math.round(a.y), Math.round(a.r), Math.round(a.prog * 100), Math.max(0, Math.round(a.left))];
  }

  applyNet(arr) {
    if (!arr) { this.netState = null; return; }
    this.netState = { type: arr[0], x: arr[1], y: arr[2], r: arr[3], prog: arr[4] / 100, left: arr[5] };
  }

  draw() {
    const g = this.g;
    if (!g) return;
    g.clear();
    const a = this.current();
    if (!a) return;
    const def = CONFIG.events[a.type], col = def ? def.color : 0x38bdf8;
    const pulse = 0.65 + 0.35 * Math.sin(this.scene.stats.time * 5);
    if (a.type === 'supply') {
      Area.circle(g, false, a.x, a.y, a.r, { prog: pulse });
      if (a.prog > 0) {
        g.lineStyle(4, 0xffd23f, 0.85);
        g.beginPath();
        g.arc(a.x, a.y, a.r - 6, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * a.prog, false);
        g.strokePath();
      }
      g.fillStyle(0xffffff, 0.9); g.fillRect(a.x - 8, a.y - 8, 16, 16);
    } else if (a.type === 'battery') {
      g.lineStyle(2, col, 0.6 * pulse); g.strokeCircle(a.x, a.y, a.r);
    } else if (a.type === 'carrier') {
      g.lineStyle(2.5, col, 0.9 * pulse); g.strokeCircle(a.x, a.y, 24);
    }
  }
}
