// A structure's body (buildings, lane towers, the Keep): an atlas rendered from its 3D model (SPRITES.structures[name], src/<model>-skin.js, made by
// tools/models/render-defense.mjs). The base stands still; a turret aims in 8 directions (one row of frames per SpriteBank.DIR8 entry) and
// follows the last target it shot at. A shot is shown by GameScene.structureShot; numbers in CONFIG.view.structureSprite. Never created in
// the sim or a room.

class StructureSprite {
  static view(name) { const V = CONFIG.view.structureSprite, s = V.sheets[name]; return { ...V, ...s, len: { ...V.len, ...s.len } }; }
  // A turret has frames for every direction, anything else one row.
  static aims(sheet) { return !!sheet.frames.idle_7_0; }

  // The body standing at (x, y) with `depth`, or null in the sim or without the texture.
  static make(scene, name, x, y, depth) {
    if (scene.headless || !SPRITES.structures[name] || !scene.textures.exists(SpriteBank.structureKey(name))) return null;
    return new StructureSprite(scene, name, x, y, depth);
  }

  constructor(scene, name, x, y, depth) {
    Object.assign(this, { scene, x, y });
    this.sheet = SPRITES.structures[name];
    this.V = StructureSprite.view(name);
    this.turret = StructureSprite.aims(this.sheet);
    this.oct = SpriteBank.octant(CONFIG.front.angle);   // where the turret points: at first, where the Kaijus come from
    this.turnT = 0;
    this.target = null;    // the last thing shot at
    this.act = null;       // { clip, t }: the shot (or the plant's income pulse) playing out
    this.second = false;   // the next shot is the other barrel's
    this.idleT = Math.random() * this.V.len.idle;
    this.pulseT = Math.random() * (this.V.incomeEvery || 0);
    this.top = this.sheet.height * this.V.scale - this.V.drop;   // px its top is drawn above (x, y)
    this.frame = this.frameNow();
    this.img = scene.add.sprite(x, y + this.V.drop, SpriteBank.structureKey(name), this.frame)
      .setOrigin(this.sheet.ox / this.sheet.frameW, this.sheet.oy / this.sheet.frameH).setScale(this.V.scale).setDepth(depth);
  }

  octantTo(t) { return SpriteBank.octant(Math.atan2(t.y - this.y, t.x - this.x)); }

  // It fired at `target` (null: something this screen no longer shows): the turret snaps to it and the shot plays.
  shoot(target) {
    this.target = target;
    if (this.turret && target) this.oct = this.octantTo(target);
    this.act = { clip: this.second ? 'attack2' : 'attack', t: 0 };
    this.second = !this.second && !!this.sheet.clips.attack2;
  }

  update(dt) {
    const V = this.V;
    this.idleT = (this.idleT + dt) % V.len.idle;
    if (this.act && (this.act.t += dt) >= V.len[this.act.clip]) this.act = null;
    if (V.incomeEvery && (this.pulseT += dt) >= V.incomeEvery) { this.pulseT -= V.incomeEvery; this.act = { clip: 'income', t: 0 }; }
    if (this.target && !this.target.alive) this.target = null;
    if (this.turret && this.target) this.turn(dt);
    const f = this.frameNow();
    if (f !== this.frame) { this.frame = f; this.img.setFrame(f); }
  }

  // Between shots the turret follows its target, one direction every turnStep s, the short way round.
  turn(dt) {
    this.turnT = Math.max(0, this.turnT - dt);
    const off = (this.octantTo(this.target) - this.oct + 8) % 8;
    if (!off || this.turnT > 0) return;
    this.oct = (this.oct + (off <= 4 ? 1 : 7)) % 8;
    this.turnT = this.V.turnStep;
  }

  frameNow() {
    const [clip, u] = this.act ? [this.act.clip, this.act.t / this.V.len[this.act.clip]] : ['idle', this.idleT / this.V.len.idle];
    return KaijuSprite.frameAt(this.sheet, clip, this.turret ? this.oct : 0, u);
  }

  // Damage flash.
  flash(on) {
    if (on) this.img.setTint(CONFIG.view.structureFlash).setTintMode(Phaser.TintModes.ADD);
    else this.img.clearTint().setTintMode(Phaser.TintModes.MULTIPLY);
  }

  // Hands the image to the scene's corpses, where it blows up and its wreck lies for a while.
  die() {
    if (!this.img) return;
    this.flash(false);
    this.scene.corpses.push(new StructureCorpse(this));
    this.img = null;
  }

  destroy() { if (this.img) { this.img.destroy(); this.img = null; } }
}

// A destroyed structure: its death clip, then the wreck until corpseTime.
class StructureCorpse extends Corpse {
  constructor(body) {
    super(body.img, body.V);
    this.sheet = body.sheet;
    this.update(0);
  }

  update(dt) {
    this.img.setFrame(KaijuSprite.frameAt(this.sheet, 'death', 0, (this.t + dt) / this.V.len.death));
    return super.update(dt);
  }
}
