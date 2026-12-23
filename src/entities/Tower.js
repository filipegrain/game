// Allied lane tower: fixed on the map, shoots enemies, can be destroyed for good. Creeps come from the Keep, so a
// lane keeps getting them after its towers fall (WaveManager.spawnCreeps).

class Tower extends Structure {
  constructor(scene, lane, order, def) {
    super();
    this.scene = scene;
    this.id = scene.newId();   // stable for the whole run: the online protocol names things by it
    this.lane = lane;
    this.order = order;          // 0 = closest to the Keep
    this.x = CONFIG.px(def.x); this.y = CONFIG.px(def.y);
    this.radius = 26;
    this.height = CONFIG.view.tower;
    this.alive = true;
    this.isStructure = true;
    this.isTower = true;
    this.team = 'player';
    this.armor = CONFIG.tower.armor;
    this.cd = Math.random() * 0.5;
    this.flashT = 0;
    this.maxHp = this.hp = CONFIG.tower.hp;
    this.mul = 1;
    const depth = CONFIG.depthY(this.y + this.radius);
    this.gfx = scene.headless ? null : scene.add.graphics().setDepth(depth).setPosition(this.x, this.y);
    this.makeBody('laneTower', depth);
    this.applyKeepLevel(scene.keep.level);
    this.redraw();
  }

  get range() { return CONFIG.tower.range; }
  // Whether a battery at map marker `t` could shoot enemies right at the spawn marker `s` (both in tiles).
  static reachesSpawn(t, s) { return CONFIG.px(Math.hypot(t.x - s.x, t.y - s.y)) <= CONFIG.tower.range; }
  get damage() {
    const sc = this.scene, rel = typeof Relics !== 'undefined' ? Relics.structMul(sc) : 1;
    return CONFIG.tower.damage * this.mul * rel * (sc.structureDmgMul || 1);
  }

  // Keep level → stats. Gained max HP is also healed.
  applyKeepLevel(level) {
    const rel = typeof Relics !== 'undefined' ? Relics.structMul(this.scene) : 1;
    this.mul = Keep.levelDef(level).towerMul;
    Combat.setMaxHp(this, Math.round(CONFIG.tower.hp * this.mul * rel));
  }

  redraw(flash) {
    if (!this.gfx) return;
    if (this.body) { this.body.flash(flash); return; }
    const g = this.gfx, r = this.radius, H = this.height;
    g.clear();
    drawShadow(g, 0, r, r * 2.5, 16);
    drawFace(g, -r, r, r * 2, H, flash ? 0xc06060 : shade(0x4b5568, CONFIG.view.towerShade), 3, 0x11151c);
    g.fillStyle(0x11151c, 1); g.fillRect(-3, r - H + 10, 6, Math.min(16, H - 16));   // arrow slit
    drawRaisedTop(g, H, () => {
      g.fillStyle(flash ? 0xff8080 : 0x2b3140, 1); g.fillRect(-r, -r, r * 2, r * 2);
      g.lineStyle(3, 0x11151c, 1); g.strokeRect(-r, -r, r * 2, r * 2);
      g.fillStyle(flash ? 0xffb0b0 : 0x4b5568, 1); g.fillRect(-r + 6, -r + 6, r * 2 - 12, r * 2 - 12);
      g.fillStyle(0x3b82f6, 1); g.fillCircle(0, 0, 8);
    });
  }

  edgeDist(px, py) {
    const r = this.radius;
    const cx = Math.max(this.x - r, Math.min(px, this.x + r));
    const cy = Math.max(this.y - r, Math.min(py, this.y + r));
    return Math.hypot(px - cx, py - cy);
  }

  // Cursor picking, same rule as Unit.pickDist: the drawn body from the feet up to the raised top.
  pickDist(px, py) { return bodyPickDist(this, px, py); }

  onDamaged() { this.flashT = 0.08; this.redraw(true); }

  update(dt) {
    if (!this.alive) return;
    if (this.body) this.body.update(dt);
    Combat.regen(this, CONFIG.tower.regenPct * (CONFIG.diff.towerRegenMul ?? 1), dt);
    if (this.flashT > 0) { this.flashT -= dt; if (this.flashT <= 0) this.redraw(); }
    this.cd -= dt;
    if (this.cd > 0) return;
    const target = Combat.nearestEnemy(this.x, this.y, this.range);
    if (!target) return;
    this.cd = 1 / CONFIG.tower.rate;
    const dmg = this.damage;
    this.scene.structureShot(this, target);
    this.scene.spawnProjectile({   // ground origin as before (gameplay); launchHeight puts the drawn bolt at the barrels
      x: this.x, y: this.y - 10, launchHeight: this.muzzle, target, speed: CONFIG.tower.projSpeed, kind: 'bolt',
      onHit: (p, t) => { if (t) Combat.dealDamage(t, dmg, { source: this }); },
    });
    Sfx.play('arrow');
  }

  die() {
    if (!this.alive) return;
    this.alive = false;
    Feel.burst(this.x, this.y, 0x4b5568, 40);
    Feel.shake(0.01, 300);
    Sfx.play('towerLost');
    if (!this.scene.towers.some(t => t.alive)) Sfx.play('keepShieldDown');
    this.scene.events.emit('notice', 'Bateria costeira da rota ' + CONFIG.map.spawns[this.lane].name + ' destruída');
    this.scene.ping(this.x, this.y, 0xff3030);
    this.scene.events.emit('towerLost', this);
    this.leaveCorpse();
    this.destroy();
  }
}
