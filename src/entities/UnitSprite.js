// The rendered body of an enemy, boss or creep (WORLD_SPRITES.units, 8 facings, tags idle/walk/attack/death).
// Like HeroSprite it steps its own frame clock from the unit's update, never Phaser animations, so pause, hitstop,
// stun and freeze hold the pose. The balance sim never creates one (unit.body is null there).

class UnitSprite {
  // The unit's body, or null in the sim or when the sheet is missing.
  static make(unit, name) {
    const sc = unit.scene;
    if (sc.simJob || !WORLD_SPRITES.units[name] || !sc.textures.exists(SpriteBank.unitKey(name))) return null;
    return new UnitSprite(unit, name);
  }

  constructor(unit, name) {
    this.unit = unit;
    this.sheet = WORLD_SPRITES.units[name];
    this.texture = SpriteBank.unitKey(name);
    const s = this.sheet, V = CONFIG.view.worldSprite;
    this.scale = V.scale;
    this.height = s.height * V.scale;   // drawn height above the feet: bars and marks sit on it
    this.img = unit.scene.add.sprite(unit.x, unit.y, this.texture, 0).setOrigin(s.ox / s.frameW, s.oy / s.frameH).setScale(V.scale);
    this.dir = 2;
    this.attackT = -1;                  // s into the attack tag, -1 when not attacking
    this.walkT = Math.random();
    this.frame = -1;
  }

  // Frame `i` of `tag` (clamped to the tag) in the current facing.
  frameOf(tag, i) {
    const [a, b] = this.sheet.tags[tag + '_' + this.sheet.dirs[this.dir]];
    return Math.min(b, a + i);
  }
  msOf(tag) { return this.sheet.durations[this.sheet.tags[tag + '_' + this.sheet.dirs[0]][0]]; }

  // The game deals the hit when attack() is called; the tag's strike frame (`hit`) comes right after.
  attack() { this.attackT = 0; }

  // Advances the clock: the attack plays once, otherwise walk (at the unit's pace) or idle.
  update(dt) {
    const u = this.unit;
    if (this.attackT >= 0) {
      this.attackT += dt;
      const [a, b] = this.sheet.tags['attack_' + this.sheet.dirs[0]];
      if (this.attackT * 1000 >= (b - a + 1) * this.msOf('attack')) this.attackT = -1;
    }
    const sp = this.speed();
    if (sp > CONFIG.view.worldSprite.walkSpeed) this.walkT += dt * Math.max(0.6, sp / CONFIG.view.worldSprite.walkRef);
  }

  speed() { return Math.hypot(this.unit.vx, this.unit.vy); }

  apply() {
    let f;
    if (this.attackT >= 0) f = this.frameOf('attack', Math.floor(this.attackT * 1000 / this.msOf('attack')));
    else if (this.speed() > CONFIG.view.worldSprite.walkSpeed) {
      const [a, b] = this.sheet.tags['walk_' + this.sheet.dirs[this.dir]];
      f = a + Math.floor(this.walkT * 1000 / this.msOf('walk')) % (b - a + 1);
    } else f = this.frameOf('idle', 0);
    if (f !== this.frame) { this.frame = f; this.img.setFrame(f); }
  }

  // Position, depth, facing and visibility; called from Unit.syncGfx.
  sync() {
    const u = this.unit;
    this.dir = SpriteBank.facingOf(this.sheet, u.facing);
    this.apply();
    this.img.setPosition(u.x, u.y).setDepth(CONFIG.depthY(u.y) + 0.0001).setVisible(!(u.status.polyT > 0));
  }

  // flash: a filled colour; frozen: icy; recolor: a multiply tint (Necromancer skeletons)
  tint(flash, frozen, recolor) {
    if (flash != null) this.img.setTint(flash).setTintMode(Phaser.TintModes.FILL);
    else if (frozen) this.img.setTint(CONFIG.view.frozenTint).setTintMode(Phaser.TintModes.MULTIPLY);
    else if (recolor != null) this.img.setTint(recolor).setTintMode(Phaser.TintModes.MULTIPLY);
    else this.img.clearTint().setTintMode(Phaser.TintModes.MULTIPLY);
  }

  // Hands the image to the scene's corpses (a Corpse, stepped by GameScene.updateCorpses).
  die() {
    if (!this.img) return;
    const [a, b] = this.sheet.tags['death_' + this.sheet.dirs[this.dir]];
    this.img.clearTint();
    this.unit.scene.corpses.push(new Corpse(this.img, a, b, this.msOf('death')));
    this.img = null;
  }

  destroy() { if (this.img) { this.img.destroy(); this.img = null; } }

  // A structure's still (WORLD_SPRITES.props) standing at (x, y) with `depth`, or null in the sim or without the
  // texture. `drawnHeight` is its height above the ground point in world px.
  static prop(scene, name, x, y, depth) {
    const p = WORLD_SPRITES.props[name], key = SpriteBank.propKey(name);
    if (scene.simJob || !p || !scene.textures.exists(key)) return null;
    const k = CONFIG.view.worldSprite.scale;
    const img = scene.add.image(x, y, key).setOrigin(p.ox / p.w, p.oy / p.h).setScale(k).setDepth(depth);
    img.drawnHeight = p.height * k;
    return img;
  }

  // Damage flash on a structure still.
  static flashProp(img, flash) {
    if (flash) img.setTint(CONFIG.view.structureFlash).setTintMode(Phaser.TintModes.ADD);
    else img.clearTint().setTintMode(Phaser.TintModes.MULTIPLY);
  }
}

// A dead unit's sprite: plays frames a..b (the death tag) once at `ms` per frame, lies still for corpseTime, then fades.
class Corpse {
  constructor(img, a, b, ms) { Object.assign(this, { img, a, b, ms, t: 0 }); }

  // Advances it; false once it is gone (and destroyed).
  update(dt) {
    const V = CONFIG.view.worldSprite;
    this.t += dt;
    const after = this.t - (this.b - this.a + 1) * this.ms / 1000;
    this.img.setFrame(Math.min(this.b, this.a + Math.floor(this.t * 1000 / this.ms)));
    if (after > V.corpseTime) this.img.setAlpha(Math.max(0, 1 - (after - V.corpseTime) / V.fadeTime));
    if (after <= V.corpseTime + V.fadeTime) return true;
    this.img.destroy();
    return false;
  }
}
