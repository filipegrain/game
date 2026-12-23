// The Keep: lose condition. It levels up endlessly (one new level every CONFIG.keep.unlockEvery waves); every level
// powers up creeps, lane towers and the Keep itself, which shoots arrows and repairs structures from set levels.

class Keep extends Structure {
  constructor(scene) {
    super();
    this.scene = scene;
    this.id = scene.newId();   // stable for the whole run: the online protocol names things by it
    const k = CONFIG.map.keep, T = CONFIG.TILE;
    this.rx = k.x * T; this.ry = k.y * T; this.rw = k.w * T; this.rh = k.h * T;
    this.x = this.rx + this.rw / 2; this.y = this.ry + this.rh / 2;
    this.radius = this.rw / 2;
    this.height = CONFIG.view.keep;
    this.level = 1;
    this.maxHp = Keep.levelDef(1).hp; this.hp = this.maxHp;
    this.alive = true;
    this.isStructure = true;
    this.team = 'player';
    this.invulnerable = false;   // true while any lane tower stands (GameScene.refreshKeepShield)
    this.armor = 5;
    this.atkCd = 0;
    this.flashT = 0;
    const depth = CONFIG.depthY(this.ry + this.rh);
    this.gfx = scene.headless ? null : scene.add.graphics().setDepth(depth);
    this.makeBody('keep', depth, this.rh / 2);   // bars above the footprint's north edge
    this.redraw();
  }

  // Where the hero spawns and respawns / retreats: walkable ground just in front of the Keep toward the spawns.
  get front() {
    if (this._front) return this._front;
    const spawns = CONFIG.map.spawns;
    let dx = 0, dy = -1;
    if (spawns && spawns.length) {
      let sx = 0, sy = 0;
      for (const s of spawns) { sx += CONFIG.px(s.x); sy += CONFIG.px(s.y); }
      const vx = sx / spawns.length - this.x, vy = sy / spawns.length - this.y;
      const len = Math.hypot(vx, vy);
      if (len >= 1) { dx = vx / len; dy = vy / len; }
    }
    const dist = Math.max(this.rw, this.rh) / 2 + 48;
    const px = this.x + dx * dist, py = this.y + dy * dist;
    const p = this.scene && this.scene.pathing ? this.scene.pathing.nearestWalkable(px, py, 16, true) : { x: px, y: py };
    this._front = p;
    return p;
  }

  // Everything a Keep level gives (no table: levels are endless).
  static levelDef(level) {
    const K = CONFIG.keep, A = K.attack, R = K.repair, n = level - 1;
    const attack = level < A.from ? null : {
      damage: Math.round(A.damage * Math.pow(1 + (A.damageGrowth || 0), level - A.from)),
      range: Math.min(A.rangeMax, A.range + A.rangePerLevel * (level - A.from)),
      rate: Math.min(A.rateMax, A.rate + A.ratePerLevel * (level - A.from)),
      shots: 1 + Math.floor((level - A.from) / A.shotsEvery),
    };
    return {
      hp: K.hp + K.hpPerLevel * n,
      creepMul: Math.pow(1 + K.creepScaling, n),
      towerMul: Math.pow(1 + K.towerScaling, n),
      buildingMul: Math.pow(1 + (K.buildingScaling || 0), n),
      attack,
      repair: level < R.from ? 0 : R.base + R.perLevel * (level - R.from),
      cost: Math.round(K.cost.base * Math.pow(K.cost.growth, level - 2)),   // price of reaching this level
    };
  }

  get def() { return Keep.levelDef(this.level); }
  get next() { return Keep.levelDef(this.level + 1); }
  // Highest level the waves reached so far allow (missed levels pile up).
  get maxLevel() { return 1 + Math.floor(this.scene.waves.wave / CONFIG.keep.unlockEvery); }
  get canUpgrade() { return this.level < this.maxLevel; }
  // Wave that unlocks the next level.
  get unlockWave() { return this.level * CONFIG.keep.unlockEvery; }

  redraw(flash) {
    const g = this.gfx;
    if (!g) return;
    g.clear();
    const x = this.rx, y = this.ry, w = this.rw, h = this.rh, H = this.height;
    if (this.body) this.body.flash(flash);
    else this.drawShape(flash);
    if (!this.levelT) this.levelT = this.scene.add.text(0, 0, '', { fontFamily: 'Arial Black, Arial', fontSize: '16px', color: '#ffd23f', stroke: '#000', strokeThickness: 3 }).setOrigin(0.5);
    this.levelT.setText(this.level > 1 ? 'NV ' + this.level : '').setPosition(x + w / 2, this.body ? y + h + CONFIG.view.keepLevelGap : y + h / 2 - H).setDepth(CONFIG.depthY(y + h) + 0.001);
  }

  drawShape(flash) {
    const g = this.gfx, x = this.rx, y = this.ry, w = this.rw, h = this.rh, H = this.height;
    const look = Math.min(4, this.level);   // four looks; past them the banner shows the level number
    const wallC = flash ? 0xff6060 : [0x6b7280, 0x7b8494, 0x8c96a8, 0xa3aec2][look - 1];
    const ts = 18 + look * 4;   // corner towers grow with level
    // ground shadow and the south faces of the wall and the two front corner towers
    drawShadow(g, x + w / 2, y + h + 6, w + 40, 24);
    const front = shade(wallC, CONFIG.view.sideShade);
    drawFace(g, x - 6, y + h + 6, w + 12, H, front, 2, 0x1f2329);
    [x, x + w].forEach(cx => drawFace(g, cx - ts / 2, y + h + ts / 2, ts, H, front, 2, 0x1f2329));
    drawRaisedTop(g, H, () => {
      g.fillStyle(0x2a2f38, 1); g.fillRect(x - 6, y - 6, w + 12, h + 12);
      g.fillStyle(wallC, 1); g.fillRect(x, y, w, h);
      g.lineStyle(3, 0x1f2329, 1); g.strokeRect(x, y, w, h);
      // inner keep
      g.fillStyle(flash ? 0xff9090 : 0x4b5563, 1); g.fillRect(x + w * 0.25, y + h * 0.25, w * 0.5, h * 0.5);
      g.fillStyle(0x3b82f6, 1); g.fillRect(x + w * 0.42, y + h * 0.42, w * 0.16, h * 0.16);
      // corner towers
      g.fillStyle(flash ? 0xffb0b0 : 0x9ca3af, 1);
      [[x, y], [x + w, y], [x, y + h], [x + w, y + h]].forEach(([cx, cy]) => {
        g.fillRect(cx - ts / 2, cy - ts / 2, ts, ts);
        g.lineStyle(2, 0x1f2329, 1); g.strokeRect(cx - ts / 2, cy - ts / 2, ts, ts);
      });
      // level banners (up to four; the number above says the rest)
      g.fillStyle(0xffd23f, 1);
      for (let i = 0; i < look; i++) g.fillRect(x + 8 + i * 12, y + h - 14, 8, 8);
    });
  }

  edgeDist(px, py) {
    const cx = Math.max(this.rx, Math.min(px, this.rx + this.rw));
    const cy = Math.max(this.ry, Math.min(py, this.ry + this.rh));
    return Math.hypot(px - cx, py - cy);
  }

  upgrade() {
    if (!this.canUpgrade) return false;
    this.level++;
    this.maxHp = this.def.hp;
    this.hp = this.maxHp;   // a level-up repairs the Keep to full
    for (const t of this.scene.towers) if (t.alive) t.applyKeepLevel(this.level);
    for (const b of this.scene.buildings) if (b.alive && b.type !== 'mine') b.applyKeepLevel(this.level);
    for (const a of this.scene.creeps()) a.applyKeepLevel(this.level);
    this.redraw();
    Feel.ring(this.x, this.y, 260, 0xffd23f, { duration: 600 });
    Feel.burst(this.x, this.y, 0xffd23f, 30);
    Feel.floatText(this.x, this.ry - this.height - 20, 'BASE NÍVEL ' + this.level, '#ffd23f', 22, 1400);
    Sfx.play('levelup');
    return true;
  }

  onDamaged(dmg, opts) {
    this.flashT = 0.1;
    this.redraw(true);
    Sfx.play('keepHit');
    this.scene.events.emit('keepHit', opts && opts.source ? opts.source.lane : null, dmg);
  }

  update(dt) {
    if (!this.alive) return;
    if (this.body) this.body.update(dt);
    const td = this.def;
    if (this.flashT > 0) { this.flashT -= dt; if (this.flashT <= 0) this.redraw(); }
    if (td.repair) {
      for (const s of Combat.structuresInRadius(this.x, this.y, CONFIG.keep.repairRadius)) s.hp = Math.min(s.maxHp, s.hp + td.repair * dt);
    }

    // attack
    if (td.attack) {
      this.atkCd -= dt;
      if (this.atkCd <= 0) {
        const targets = Combat.closestEnemiesCenter(this.x, this.y, td.attack.range, td.attack.shots);
        if (targets.length) {
          this.atkCd = 1 / td.attack.rate;
          this.scene.structureShot(this, targets[0]);
          for (const t of targets) {
            this.scene.spawnProjectile({
              x: this.x, y: this.y - 20, launchHeight: this.muzzle, target: t, speed: 800, kind: 'bolt',
              onHit: (p, tgt) => { if (tgt) Combat.dealDamage(tgt, td.attack.damage * Structure.damageMul(this.scene), { source: this }); },
            });
          }
          Sfx.play('arrow');
        }
      }
    }
  }

  die() {
    if (!this.alive) return;
    this.alive = false;
    this.leaveCorpse();
    Feel.burst(this.x, this.y, 0x9ca3af, 60);
    Feel.burst(this.x, this.y, 0xff5030, 40);
    Feel.shake(0.02, 600);
    Sfx.play('explode');
    this.scene.gameOver();
  }
}
