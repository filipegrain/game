// Grid buildings: towers and gold mines. They block movement; enemies attack the ones in their way. `owner` is the
// Player who placed it: a Gold Mine pays only its owner, and only the owner can sell it.

class Building extends Structure {
  constructor(scene, type, tx, ty, owner) {
    super();
    this.scene = scene;
    this.id = scene.newId();   // stable for the whole run: the online protocol names things by it
    this.owner = owner;
    this.type = type;
    this.def = CONFIG.buildings[type];
    this.tx = tx; this.ty = ty;
    const fp = CONFIG.buildings.footprint;
    this.fp = fp;
    this.x = CONFIG.px(tx + fp / 2); this.y = CONFIG.px(ty + fp / 2);
    this.radius = CONFIG.px(fp / 2);
    this.height = CONFIG.view.building;
    this.level = 1;
    this.spec = null;        // 'a' | 'b', chosen once at level 3 (upgrade, specialize)
    this.boostT = 0;
    this.boostMul = 1;
    this.dmgBoostMul = 1;
    this.shotCount = 0;
    this.invested = this.def.cost;
    this.alive = true;
    this.isStructure = true;
    this.isBuilding = true;
    this.team = 'player';
    this.cd = 0.3;
    this.armor = CONFIG.buildings.armor;
    this.maxHp = this.hp = this.def.hp;
    this.keepMul = 1;
    this.flashT = 0;
    const depth = CONFIG.depthY(this.y + this.radius), headless = scene.headless;
    this.gfx = headless ? null : scene.add.graphics().setDepth(depth + 0.0001).setPosition(this.x, this.y);
    this.makeBody(type, depth);
    if (this.type !== 'mine' && scene.keep) this.applyKeepLevel(scene.keep.level);
    this.redraw();
    if (!this.body) Feel.popScale(this.gfx, 1.25, 100);
  }

  get specDef() { return this.level >= 3 && this.spec && this.def.specs ? this.def.specs[this.spec] : null; }
  get needsSpec() { return this.level >= 3 && !this.spec && !!this.def.specs; }
  get range() {
    const sp = this.specDef;
    return (this.def.range || 0) + CONFIG.buildings.levelMul.range[this.level - 1] + (sp && sp.rangeBonus || 0);
  }
  get damage() {
    const sp = this.specDef, sc = this.scene;
    return (this.def.damage || 0) * CONFIG.buildings.levelMul.damage[this.level - 1] * this.keepMul *
      (sp && sp.dmgMul || 1) * Structure.damageMul(sc) * (this.boostT > 0 ? this.dmgBoostMul : 1);
  }
  get rate() {
    const sp = this.specDef;
    let aura = 1;
    if (this.def.range && this.scene.buildings) {
      for (const b of this.scene.buildings) {
        if (!b.alive || b === this || b.type !== 'mine' || !b.specDef || !b.specDef.auraRadius) continue;
        if (Math.hypot(b.x - this.x, b.y - this.y) <= b.specDef.auraRadius) aura = Math.max(aura, 1 + b.specDef.auraRate);
      }
    }
    return (this.def.rate || 0) * CONFIG.buildings.levelMul.rate[this.level - 1] *
      (sp && sp.rateMul || 1) * aura * (this.boostT > 0 ? this.boostMul : 1);
  }

  mineTick() {
    const sp = this.specDef;
    return CONFIG.economy.mineTick[this.level - 1] * (sp && sp.incomeMul || 1);
  }

  mineIncome() {
    const sp = this.specDef;
    return Math.round(this.def.income[this.level - 1] * (sp && sp.incomeMul || 1));
  }

  applyBoost(dur, rateMul, dmgMul = 1) {
    this.boostT = Math.max(this.boostT, dur);
    this.boostMul = Math.max(this.boostMul, rateMul);
    this.dmgBoostMul = Math.max(this.dmgBoostMul, dmgMul);
  }

  calcMaxHp() {
    const rel = typeof Relics !== 'undefined' ? Relics.structMul(this.scene) : 1;
    return Math.round(this.def.hp * CONFIG.buildings.levelMul.hp[this.level - 1] * this.keepMul * rel);
  }

  // Keep level → HP and damage for defensive buildings. Gained max HP is also healed.
  applyKeepLevel(level) {
    this.keepMul = Keep.levelDef(level).buildingMul;
    Combat.setMaxHp(this, this.calcMaxHp());
  }

  redraw(flash) {
    const g = this.gfx;
    if (!g) return;
    const d = this.def, h = CONFIG.px(this.fp / 2), H = this.height;
    g.clear();
    if (this.body) {   // the sprite, with the level pips on the ground in front
      this.body.flash(flash);
      const sp = this.specDef, pipCol = sp ? sp.color : 0xffd23f;
      if (sp) { g.lineStyle(2, pipCol, 0.75); g.strokeCircle(0, 0, h + 3); }
      for (let i = 0; i < this.level; i++) {
        const px = (i - (this.level - 1) / 2) * 10;
        g.fillStyle(0x1a1208, 0.8); g.fillRect(px - 4, h - 2, 8, 8);
        g.fillStyle(pipCol, 1); g.fillRect(px - 3, h - 1, 6, 6);
      }
      return;
    }
    const base = flash ? 0xff8080 : d.color, inset = this.type === 'mine' ? 4 : 3;
    drawShadow(g, 0, h - inset, h * 2.3, 14);
    drawFace(g, -h + inset, h - inset, h * 2 - inset * 2, H, shade(base, CONFIG.view.sideShade), 2, 0x2a2f38);
    drawRaisedTop(g, H, () => {
      if (this.type === 'mine') {
        g.fillStyle(base, 1); g.fillRect(-h + 4, -h + 4, h * 2 - 8, h * 2 - 8);
        g.lineStyle(3, 0x8a6d00, 1); g.strokeRect(-h + 4, -h + 4, h * 2 - 8, h * 2 - 8);
        g.fillStyle(0xfff3a0, 1); g.fillCircle(-8, 4, 8); g.fillCircle(8, -6, 6);
      } else {
        g.fillStyle(base, 1); g.fillRect(-h + 3, -h + 3, h * 2 - 6, h * 2 - 6);
        g.lineStyle(3, 0x2a2f38, 1); g.strokeRect(-h + 3, -h + 3, h * 2 - 6, h * 2 - 6);
        g.fillStyle(d.core, 1); g.fillCircle(0, 0, 10 + this.level * 2);
      }
      // level pips
      g.fillStyle(0xffd23f, 1);
      for (let i = 0; i < this.level; i++) g.fillRect(-h + 7 + i * 9, h - 12, 6, 6);
    });
  }

  edgeDist(x, y) {
    const s = CONFIG.px(this.fp);
    const x0 = CONFIG.px(this.tx), y0 = CONFIG.px(this.ty);
    const cx = Math.max(x0, Math.min(x, x0 + s));
    const cy = Math.max(y0, Math.min(y, y0 + s));
    return Math.hypot(x - cx, y - cy);
  }

  onDamaged() { this.flashT = 0.08; this.redraw(true); }

  update(dt) {
    if (!this.alive) return;
    if (this.body) this.body.update(dt);
    if (this.boostT > 0) { this.boostT -= dt; if (this.boostT <= 0) { this.boostMul = 1; this.dmgBoostMul = 1; } }
    if (this.type !== 'mine') Combat.regen(this, CONFIG.buildings.regenPct, dt);
    if (this.flashT > 0) { this.flashT -= dt; if (this.flashT <= 0) this.redraw(); }
    if (!this.def.range) return;
    this.cd -= dt;
    if (this.cd > 0) return;
    const target = Combat.nearestEnemy(this.x, this.y, this.range);
    if (!target) return;
    this.cd = 1 / this.rate;
    this.fire(target);
  }

  fire(target) {
    const d = this.def, sc = this.scene, sp = this.specDef;
    const dmg = this.damage;
    this.shotCount++;
    sc.structureShot(this, target);
    if (this.type === 'arrow') {
      if (sp && sp.pierce) {
        const dx = target.x - this.x, dy = target.y - this.y, l = Math.hypot(dx, dy) || 1;
        sc.spawnProjectile({
          x: this.x, y: this.y, launchHeight: this.muzzle, dir: { x: dx / l, y: dy / l }, speed: d.projSpeed * 1.2,
          maxDist: this.range + 40, hitTeam: 'enemy', kind: 'bolt', radius: 4, pierce: sp.pierce,
          onHit: (p, t) => { if (t) Combat.dealDamage(t, dmg, { source: this }); },
        });
      } else {
        sc.spawnProjectile({
          x: this.x, y: this.y, launchHeight: this.muzzle, target, speed: d.projSpeed, kind: 'bolt',
          onHit: (p, t) => {
            if (!t) return;
            const mul = sp && sp.bossMul && (t.isBoss || (t.elite && t.elite.lt)) ? sp.bossMul : 1;
            Combat.dealDamage(t, dmg * mul, { source: this });
          },
        });
      }
      Sfx.play(sp && sp.pierce ? 'railgun' : sp && sp.bossMul ? 'sniper' : 'arrow');
    } else if (this.type === 'cannon') {
      const lead = Math.hypot(target.x - this.x, target.y - this.y) / d.projSpeed;
      const tx = target.x + target.vx * lead * 0.8, ty = target.y + target.vy * lead * 0.8;
      const aoe = d.aoe + (sp && sp.aoeBonus || 0);
      sc.spawnProjectile({
        x: this.x, y: this.y, launchHeight: this.muzzle, tx, ty, hitTeam: 'enemy', speed: d.projSpeed, kind: 'ball', radius: 6,
        onHit: (p, t, x, y) => {
          for (const e of Combat.enemiesInRadius(x, y, aoe)) {
            const mul = sp && sp.shieldMul && e.shieldHp > 0 ? sp.shieldMul : 1;
            Combat.dealDamage(e, dmg * mul, {
              source: this, knock: { x: e.x - x, y: e.y - y, force: 120 },
              elem: sp && sp.stun ? 'shock' : sp && sp.burnDps ? 'burn' : undefined,
            });
            if (e.alive && sp && sp.stun) e.applyStun(sp.stun);
          }
          if (sp && sp.burnDps && sc.zoneEffects) {
            const zDmg = sp.burnDps * this.keepMul * Structure.damageMul(sc) * (this.boostT > 0 ? this.dmgBoostMul : 1) * 0.5, zr = aoe * 0.8;
            const g = sc.headless ? null : sc.add.graphics();
            const ze = {
              x, y, r: zr, look: 'embers', left: sp.burnTime, tickT: 0, g,
              update: (dt) => {
                ze.left -= dt; ze.tickT -= dt;
                while (ze.tickT <= 0) {
                  ze.tickT += 0.5;
                  for (const e of Combat.enemiesInRadius(x, y, zr)) Combat.dealDamage(e, zDmg, { source: this, elem: 'burn', color: '#ff9a3c' });
                }
                ZoneFx.paint(ze, sc.stats.time, 0);
                return ze.left > 0;
              },
            };
            sc.zoneEffects.push(ze);
          }
          Feel.blast(x, y, aoe, Area.ally, 300);
          Feel.shake(0.003, 90);
          Sfx.play(sp && sp.stun ? 'emp' : 'cannon');
        },
      });
    } else if (this.type === 'frost') {
      const aoe = d.aoe + (sp && sp.aoeBonus || 0);
      const doFreeze = sp && sp.freezeEvery && (this.shotCount % sp.freezeEvery === 0);
      sc.spawnProjectile({
        x: this.x, y: this.y, launchHeight: this.muzzle, target, speed: d.projSpeed, kind: 'ball', radius: 5,
        onHit: (p, t, x, y) => {
          for (const e of Combat.enemiesInRadius(x, y, aoe)) {
            Combat.dealDamage(e, dmg, { source: this, color: '#9fe9ff' });
            if (e.alive) {
              e.applySlow(d.slow, d.slowTime);
              e.applyVuln(sp && sp.vuln ? sp.vuln : d.vuln, d.vulnTime);
              if (doFreeze) e.applyStun(sp.freezeTime, true);
            }
          }
          Feel.ring(x, y, aoe, Area.ally, { duration: 250, width: 2 });
          if (doFreeze) Sfx.play('freeze');
        },
      });
      Sfx.play('shoot');
    }
  }

  // Level cap and prices are shared with BuildSystem.plan (the MAX toggle), so the curve lives in one place.
  static maxLevel() { return CONFIG.buildings.levelMul.hp.length; }
  static upgradePrice(type, level) {
    return Math.round(CONFIG.buildings[type].cost * CONFIG.buildings.upgradeCostMul[level - 1]);
  }
  static costFor(type, level) {
    let cost = CONFIG.buildings[type].cost;
    for (let lv = 1; lv < level; lv++) cost += Building.upgradePrice(type, lv);
    return cost;
  }

  upgradeCost() {
    if (this.level >= Building.maxLevel()) return null;
    return Building.upgradePrice(this.type, this.level);
  }
  // `spec`: the choice for level 3 of a bot or of the MAX toggle; without it, it is made afterwards (needsSpec, BuildSystem.specialize).
  upgrade(spec = null) {
    const cost = this.upgradeCost();
    this.invested += cost;
    this.level++;
    if (this.level >= 3 && !this.spec) this.spec = spec;
    this.maxHp = this.calcMaxHp();
    this.hp = this.maxHp;   // a level-up repairs the building to full
    this.redraw();
    if (!this.body) Feel.popScale(this.gfx, 1.35, 120);
    Feel.burst(this.x, this.y, 0xffd23f, 12);
    this.improvedRing();
  }
  // The pulse that marks a new level or a chosen specialization.
  improvedRing() { Feel.ring(this.x, this.y, 30, Area.ally, { from: 12, duration: 320, width: 2 }); }
  sellValue() { return Math.floor(this.invested * CONFIG.buildings.sellRefund); }

  // Online client (NetWorld): the room's level, without upgrade()'s effects (those come as the room's events).
  setLevel(level, spec = null) {
    if (level === this.level && spec === this.spec) return;
    this.level = level;
    this.spec = spec || null;
    this.invested = Building.costFor(this.type, level);
    this.redraw();
  }

  die() {
    if (!this.alive) return;
    const sc = this.scene;
    Relics.onBuildingDie(this);
    this.leaveCorpse();
    Feel.burst(this.x, this.y, 0x9ca3af, 24);
    Feel.shake(0.006, 200);
    Sfx.play('explode');
    sc.events.emit('notice', this.def.name + ' destruída');
    sc.events.emit('buildingLost', this);
    sc.removeBuilding(this);
  }
}
