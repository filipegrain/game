// HeroSprite is the hero's static pixel-art body in the world (single frame 0, horizontal flip).
// Maintains the full pose/timing API expected by Hero and Summon without an animation clock.

class HeroSprite {
  constructor(hero) {
    this.hero = hero;
    this.sheet = SPRITES.heroes[hero.heroKey];
    this.texture = SpriteBank.heroKey(hero.heroKey);
    const V = this.view = SpriteBank.view(hero.heroKey);
    this.img = hero.scene.add.sprite(hero.x, hero.y, this.texture, 0).setOrigin(0.5, V.originY).setScale(V.scale);
    this.flip = false;
    this.dir = 0;
    this.oneShot = null;
    this.frame = 0;
  }

  play(tag, len) {
    this.oneShot = { tag, t: 0, len: Math.max(0.05, len || 0.1) };
  }

  attack(tm, fromImpact) {
    this.oneShot = { tag: 'attack', t: fromImpact ? tm.windup : 0, len: tm.len, pre: tm.windup };
  }

  cancelAttack() {
    if (this.playing('attack') && this.oneShot.t < this.oneShot.pre) this.oneShot = null;
  }

  playing(tag) { return !!this.oneShot && this.oneShot.tag === tag; }

  cast(def) { this.play(def.anim || this.view.skillAnim); }

  hurt() { if (!this.oneShot) this.play('hit'); }

  die() {
    const V = this.view;
    this.oneShot = { tag: 'death', t: 0, len: V.corpseTime + V.fadeTime };
    this.img.setAngle(SpriteBank.deathAngle(this.flip, V.deathAngle));
  }

  reset() {
    this.oneShot = null;
    this.img.setAngle(0).setAlpha(1).setVisible(true);
  }

  update(dt) {
    const o = this.oneShot, V = this.view;
    if (!o) return;
    o.t += dt;
    if (o.tag === 'death') {
      if (o.t >= o.len) this.img.setVisible(false);
      else if (o.t > V.corpseTime) this.img.setAlpha(Math.max(0, 1 - (o.t - V.corpseTime) / V.fadeTime));
    } else if (o.t >= o.len) {
      this.oneShot = null;
    }
  }

  // Position, depth, horizontal flip and visibility; called from Hero.syncGfx every frame.
  sync() {
    const h = this.hero, V = this.view;
    this.flip = SpriteBank.flipFor(h.facing, this.flip, V.flipDeadZone);
    const k = h.airSwell;
    this.img.setPosition(h.x, h.y - h.airLift).setScale(V.scale * k).setDepth(CONFIG.depthY(h.y) + 0.0001).setFlipX(this.flip);
    const o = this.oneShot, dying = !h.alive && o && o.tag === 'death' && o.t < o.len;
    this.img.setVisible((h.alive && !(h.status.polyT > 0)) || !!dying);
  }

  // color: a flash (filled), null: none. Frozen heroes get an icy tint.
  tint(color, frozen) {
    if (color != null) this.img.setTint(color).setTintMode(Phaser.TintModes.FILL);
    else if (frozen) this.img.setTint(CONFIG.view.frozenTint).setTintMode(Phaser.TintModes.MULTIPLY);
    else if (this.hero.skinTint) this.img.setTint(this.hero.skinTint).setTintMode(Phaser.TintModes.MULTIPLY);
    else this.img.clearTint().setTintMode(Phaser.TintModes.MULTIPLY);
  }

  // A fading copy of the current sprite (dash and speed trails).
  ghost(color, alpha = 0.5, x = this.hero.x, y = this.hero.y) {
    const s = this.img, scene = this.hero.scene;
    const g = scene.add.image(x, y, this.texture, 0).setOrigin(s.originX, s.originY).setScale(s.scaleX)
      .setFlipX(this.flip).setDepth(CONFIG.depthY(y)).setAlpha(alpha).setTint(color).setTintMode(Phaser.TintModes.FILL);
    Feel.fadeAway(g);
  }

  destroy() { if (this.img) { this.img.destroy(); this.img = null; } }
}
