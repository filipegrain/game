// The rendered 2.5D top-down 8-directional pixel-art body of a creep or summon (WORLD_SPRITES.units); Kaijus have KaijuSprite.
// Uses 5 directional rows (S, SE, E, NE, N) with horizontal flip for SW/W/NW, and 4 animation columns
// (idle, walk0, walk1, attack). The balance sim never creates one (unit.body is null there).

class UnitSprite {
  // The unit's body, or null in the sim or when the sheet is missing.
  static make(unit, name) {
    const sc = unit.scene;
    if (!sc.headless && SPRITES.kaijus[name]) return sc.textures.exists(SpriteBank.kaijuKey(name)) ? new KaijuSprite(unit, name) : null;
    if (sc.headless || typeof WORLD_SPRITES === 'undefined' || !WORLD_SPRITES.units[name] || !sc.textures.exists(SpriteBank.unitKey(name))) return null;
    return new UnitSprite(unit, name);
  }

  constructor(unit, name) {
    this.unit = unit;
    this.sheet = WORLD_SPRITES.units[name];
    this.texture = SpriteBank.unitKey(name);
    const s = this.sheet;
    this.cols = s.cols || 1;
    this.rows = s.rows || 1;
    this.scale = s.scale || CONFIG.view.worldSprite.scale;
    this.height = s.height * this.scale;
    this.img = unit.scene.add.sprite(unit.x, unit.y, this.texture, 0).setOrigin(s.ox / s.frameW, s.oy / s.frameH).setScale(this.scale);
    this.flip = false;
    this.dirRow = 0;
    this.frame = 0;
    this.animT = Math.random() * 2;
    this.atkT = 0;
    this.lastX = unit.x;
    this.lastY = unit.y;
    this.moveSpeed = 0;
  }

  // Drawn k times as large (a bigger golem).
  grow(k) { this.img.setScale(this.scale * k); this.height *= k; }

  attack() { this.atkT = CONFIG.view.worldSprite.attackLen; }

  update(dt) {
    const u = this.unit;
    this.animT += dt;
    if (this.atkT > 0) this.atkT = Math.max(0, this.atkT - dt);
    SpriteBank.trackSpeed(this, u, dt);
  }

  // Position, depth, 8-way direction, animation frame and visibility; called from Unit.syncGfx.
  sync() {
    const u = this.unit, V = CONFIG.view.worldSprite;
    SpriteBank.syncFacing(this, u.facing, V.flipDeadZone);

    let col = 0;
    if (this.cols >= 4) {
      if (this.atkT > 0) col = 3;
      else if (this.moveSpeed > V.walkSpeed) {
        const hz = Math.max(V.walkHzMin, Math.min(V.walkHzMax, (this.moveSpeed / V.walkRef) * V.walkHzBase));
        col = 1 + (Math.floor(this.animT * hz) & 1);
      }
    }
    const f = this.dirRow * this.cols + col;
    if (f !== this.frame) { this.frame = f; this.img.setFrame(f); }

    this.img.setPosition(u.x, u.y).setDepth(CONFIG.depthY(u.y) + 0.0001).setFlipX(this.flip).setVisible(!(u.status.polyT > 0));
  }

  // flash: a filled colour; frozen: icy; recolor: a multiply tint
  tint(flash, frozen, recolor) {
    if (flash != null) this.img.setTint(flash).setTintMode(Phaser.TintModes.FILL);
    else if (frozen) this.img.setTint(CONFIG.view.frozenTint).setTintMode(Phaser.TintModes.MULTIPLY);
    else if (recolor != null) this.img.setTint(recolor).setTintMode(Phaser.TintModes.MULTIPLY);
    else this.img.clearTint().setTintMode(Phaser.TintModes.MULTIPLY);
  }

  // Hands the image to the scene's corpses (a Corpse, stepped by GameScene.updateCorpses).
  die() {
    if (!this.img) return;
    const V = CONFIG.view.worldSprite;
    this.img.setPosition(this.unit.x, this.unit.y);
    this.img.clearTint();
    this.img.setTint(V.corpseTint).setAngle(SpriteBank.deathAngle(this.flip, V.deathAngle));
    this.unit.scene.corpses.push(new Corpse(this.img));
    this.img = null;
  }

  destroy() { if (this.img) { this.img.destroy(); this.img = null; } }

  // A structure's still (WORLD_SPRITES.props) standing at (x, y) with `depth`, or null in the sim or without the
  // texture. `drawnHeight` is its height above the ground point in world px.
  static prop(scene, name, x, y, depth) {
    if (scene.headless || typeof WORLD_SPRITES === 'undefined') return null;
    const p = WORLD_SPRITES.props[name], key = SpriteBank.propKey(name);
    if (!p || !scene.textures.exists(key)) return null;
    const k = p.scale != null ? p.scale : 1;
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

// A dead unit's sprite: lies there (tilted & darkened by UnitSprite.die) for V.corpseTime s, then fades out over V.fadeTime.
class Corpse {
  constructor(img, V = CONFIG.view.worldSprite) { Object.assign(this, { img, V, t: 0 }); }

  // Advances it; false once it is gone (and destroyed).
  update(dt) {
    const V = this.V;
    this.t += dt;
    if (this.t > V.corpseTime) this.img.setAlpha(Math.max(0, 1 - (this.t - V.corpseTime) / V.fadeTime));
    if (this.t <= V.corpseTime + V.fadeTime) return true;
    this.img.destroy();
    return false;
  }
}
