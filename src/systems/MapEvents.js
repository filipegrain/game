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

  onWaveStart(n) {
    const E = CONFIG.events;
    if (this.active || n < E.from || n % E.every !== 0 || n === CONFIG.waves.finalWave) return;
    this.scene.later(E.delay, () => {
      if (!this.scene.ended && !this.active && this.scene.waves.nextIn == null) this.spawn();
    });
  }

  spawn() {
    const sc = this.scene, E = CONFIG.events;
    const kinds = ['supply', 'carrier'];
    if (sc.towers.some(t => t.alive)) kinds.push('battery');
    const type = kinds[Phaser.Math.Between(0, kinds.length - 1)];

    if (type === 'supply') {
      const lane = Phaser.Math.Between(0, CONFIG.map.spawns.length - 1);
      const tw = sc.towers.filter(t => t.alive && t.lane === lane).pop() || sc.towers.find(t => t.alive);
      const base = tw ? { x: tw.x, y: tw.y - 90 } : { x: sc.keep.x, y: sc.keep.y - 220 };
      const pt = sc.pathing.nearestWalkable(base.x + (Math.random() - 0.5) * 140, base.y + (Math.random() - 0.5) * 80, 18, true);
      const def = E.supply;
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
      u.viaBridge = true;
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
    Sfx.play('ready');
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
        this.complete('Cápsula resgatada! +' + def.gold + ' CR e 1 Módulo extra!', def.color, () => {
          for (const p of sc.players) {
            p.economy.addShare(def.gold, a.x, a.y - 20, 'wave');
            p.picks.grant();
          }
        });
        return;
      }
      if (a.left <= 0) this.fail('Cápsula de Suprimentos perdida!');
    } else if (a.type === 'carrier') {
      const u = a.unit;
      if (!u || !u.alive) return;
      a.x = u.x; a.y = u.y;
      if (sc.keep.edgeDist(u.x, u.y) <= CONFIG.events.carrier.escapeDist) {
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
    const a = this.active, sc = this.scene;
    if (!a || a.type !== 'carrier' || a.unit !== e) return;
    const C = CONFIG.events.carrier;
    this.complete(`Portador Dourado abatido! +${C.freeRerolls} Sorteios Grátis e +${C.gold} CR!`, C.color, () => {
      for (const p of sc.players) {
        p.economy.addShare(C.gold, e.x, e.y - 20, 'bounty');
        p.picks.freeRerolls = (p.picks.freeRerolls || 0) + C.freeRerolls;
      }
    });
  }

  onWaveCleared() {
    const a = this.active, sc = this.scene;
    if (!a) return;
    if (a.type === 'battery' && a.tower && a.tower.alive) {
      const B = CONFIG.events.battery;
      this.complete('Bateria protegida! Estruturas +15% dano permanente e reparadas!', B.color, () => {
        sc.structureDmgMul = (sc.structureDmgMul || 1) + B.rewardMul;
        for (const t of sc.towers) if (t.alive) t.hp = t.maxHp;
        for (const b of sc.buildings) if (b.alive) b.hp = b.maxHp;
      });
    } else if (a.type === 'supply') {
      this.fail('Cápsula de Suprimentos encerrada.');
    }
  }

  complete(msg, color, fn) {
    const sc = this.scene, a = this.active, type = a && a.type;
    this.active = null;
    sc.stats.eventsCompleted = (sc.stats.eventsCompleted || 0) + 1;
    fn();
    if (a) {
      Feel.ring(a.x, a.y, a.r + 30, color, { from: 10, duration: 420, width: 6, fill: true });
      Feel.burst(a.x, a.y, color, 22);
    }
    Sfx.play('levelup');
    sc.events.emit('notice', msg);
    sc.events.emit('mapEventChanged', null);
    sc.events.emit('mapEventEnded', type, true);
  }

  fail(msg) {
    const type = this.active && this.active.type;
    this.active = null;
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
      g.fillStyle(col, 0.14 * pulse); g.fillCircle(a.x, a.y, a.r);
      g.lineStyle(3, col, 0.85 * pulse); g.strokeCircle(a.x, a.y, a.r);
      if (a.prog > 0) {
        g.lineStyle(5, 0xffd23f, 0.95);
        g.beginPath();
        g.arc(a.x, a.y, a.r - 6, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * a.prog, false);
        g.strokePath();
      }
      g.fillStyle(0xffffff, 0.9); g.fillRect(a.x - 8, a.y - 8, 16, 16);
    } else if (a.type === 'battery') {
      g.lineStyle(3, col, 0.9 * pulse); g.strokeCircle(a.x, a.y, a.r);
      g.lineStyle(1.5, 0xffffff, 0.5); g.strokeCircle(a.x, a.y, a.r + 6);
    } else if (a.type === 'carrier') {
      g.lineStyle(2.5, col, 0.9 * pulse); g.strokeCircle(a.x, a.y, 24);
    }
  }
}
