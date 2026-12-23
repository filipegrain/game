// HeroSprite is the hero's 2.5D body in the world. Its sheet is rendered from the hero's 3D model
// (tools/models/render-skin.mjs): one row per animation and direction (south, east, north; west is east flipped).

class HeroSprite {
  constructor(hero) {
    this.hero = hero;
    this.sheet = SPRITES.heroes[hero.heroKey];
    this.texture = SpriteBank.heroKey(hero.heroKey);
    const V = this.view = SpriteBank.view(hero.heroKey);
    this.cols = this.sheet.cols;
    this.img = SpriteBank.anchorHero(hero.scene.add.sprite(hero.x, hero.y, this.texture, 0), hero.heroKey).setScale(V.scale);
    this.flip = false;
    this.oneShot = null;
    this.backhand = true;   // the last swing was the sheet's `attack2` (a sheet with one alternates them)
    this.frame = 0;
    this.animT = 0;
    this.walkPhase = 0;
    this.lastX = hero.x;
    this.lastY = hero.y;
    this.moveSpeed = 0;
  }

  play(tag, len) {
    this.oneShot = { tag, t: 0, len: Math.max(0.05, len || 0.1) };
  }

  attack(tm, fromImpact) {
    this.backhand = !this.backhand;
    this.oneShot = { tag: 'attack', t: fromImpact ? tm.windup : 0, len: tm.len, pre: tm.windup };
  }

  // The blow lands now: the swing under way jumps to its impact frame, or one starts there (a shot with no wind-up).
  impact(tm) {
    const o = this.oneShot;
    if (!this.playing('attack') || !o.pre) this.attack(tm, true);   // (a skill's pose has no wind-up)
    else if (o.t < o.pre) o.t = o.pre;
  }

  // Which way the last swing went over the ground, seen from above: -1 counter-clockwise on screen (the forehand), 1 clockwise.
  swingDir() { return (this.backhand && this.sheet.anims.attack2 ? 1 : -1) * (this.flip ? -1 : 1); }

  // Where its gun's mouth is on screen right now (view.muzzle).
  muzzle() {
    const V = this.view, h = this.hero, [x, y] = V.muzzle[SpriteBank.cardinalFacing(this, h.facing, V.cardinalBias)];
    return { x: h.x + (this.flip ? -x : x) * V.scale, y: h.y - h.airLift + y * V.scale };
  }

  cancelAttack() {
    if (this.playing('attack') && this.oneShot.t < this.oneShot.pre) this.oneShot = null;
  }

  playing(tag) { return !!this.oneShot && this.oneShot.tag === tag; }

  isDying(maxT) { return this.playing('death') && this.oneShot.t < maxT; }

  oneShotCol(o) {
    const hit = this.view.hitFrame, spread = (t, len, n) => Math.min(n - 1, Math.floor(t / len * n));
    if (!hit || !o.pre) return spread(o.t, Math.max(0.05, o.len), this.cols);
    return o.t < o.pre ? spread(o.t, o.pre, hit) : hit + spread(o.t - o.pre, Math.max(0.05, o.len - o.pre), this.cols - hit);
  }

  cast(def) { this.play(def.anim || this.view.skillAnim, this.view.skillLen); }

  hurt() { if (!this.oneShot) this.play('hit'); }

  die() {
    const V = this.view;
    this.oneShot = { tag: 'death', t: 0, len: V.corpseTime + V.fadeTime };
    this.tint(null);   // the killing blow's flash would stay: a dead hero is not redrawn
  }

  reset() {
    this.oneShot = null;
    this.lastX = this.hero.x;
    this.lastY = this.hero.y;
    this.moveSpeed = 0;
    this.img.setAlpha(1).setVisible(true);
  }

  update(dt) {
    const h = this.hero, o = this.oneShot, V = this.view;
    if (h.alive) {
      this.animT += dt;
      SpriteBank.trackSpeed(this, h, dt);
      if (this.moveSpeed > V.walkSpeed) {
        const hz = Math.max(V.walkHzMin, Math.min(V.walkHzMax, this.moveSpeed / V.walkHzDiv));
        this.walkPhase += dt * hz;
      }
    }
    if (!o) return;
    o.t += dt;
    if (o.pre && (h.windupT > 0 || h.netWindup)) o.t = Math.min(o.t, o.pre - 1e-3);   // the blow waits for the hit (impact)
    if (o.tag === 'death') {
      if (o.t >= o.len) this.img.setVisible(false);
      else if (o.t > V.corpseTime) this.img.setAlpha(Math.max(0, 1 - (o.t - V.corpseTime) / V.fadeTime));
    } else if (o.t >= o.len || (o.pre && o.t >= o.pre + V.attackHold && this.moveSpeed > V.walkSpeed)) {
      this.oneShot = null;
    }
  }

  // Position, depth, direction, animation frame and visibility; called from Hero.syncGfx every frame.
  sync() {
    const h = this.hero, V = this.view, o = this.oneShot;
    const dead = !h.alive || (o && o.tag === 'death');
    const isSkill = o && (o.tag === 'spell' || o.tag === 'spell2' || o.tag === 'block');
    const isAttack = o && (o.tag === 'attack' || o.tag === 'attack2');
    const isMoving = this.moveSpeed > V.walkSpeed;
    const dir = SpriteBank.cardinalFacing(this, h.facing, V.cardinalBias), anims = this.sheet.anims;
    let anim = 'idle', col = Math.floor(this.animT * V.idleHz) % this.cols;
    if (dead) {
      if (o) { anim = 'death'; col = Math.min(this.cols - 1, Math.floor(o.t / V.deathLen * this.cols)); }
    } else if (h.flying || (h.kit && h.kit.busy)) {
      anim = 'fly';
      col = Math.floor(this.animT * V.flyHz) % this.cols;
    } else if (isSkill || isAttack) {
      anim = isSkill && anims.special ? 'special' : this.backhand && o.pre && anims.attack2 ? 'attack2' : 'attack';   // the warrior has no special
      col = this.oneShotCol(o);
    } else if (isMoving) {
      anim = 'walking';
      col = Math.floor(this.walkPhase) % this.cols;
    }
    const f = anims[anim][dir] * this.cols + col;

    if (f !== this.frame) { this.frame = f; this.img.setFrame(f); }

    const k = h.airSwell;
    this.img.setPosition(h.x, h.y - h.airLift).setScale(V.scale * k).setDepth(CONFIG.depthY(h.y) + 0.0001).setFlipX(this.flip);
    const dying = !h.alive && o && o.tag === 'death' && o.t < o.len;
    this.img.setVisible((h.alive && !(h.status.polyT > 0)) || !!dying);
  }

  // color: a flash (filled), null: none. Frozen heroes get an icy tint.
  tint(color, frozen) {
    if (color != null) this.img.setTint(CONFIG.view.heroSprite.flash).setTintMode(Phaser.TintModes.ADD);
    else if (frozen) this.img.setTint(CONFIG.view.frozenTint).setTintMode(Phaser.TintModes.MULTIPLY);
    else this.img.clearTint().setTintMode(Phaser.TintModes.MULTIPLY);
  }

  // A fading copy of the current sprite frame (dash and speed trails).
  ghost(color, alpha = 0.5, x = this.hero.x, y = this.hero.y) {
    const s = this.img, scene = this.hero.scene;
    const g = scene.add.image(x, y, this.texture, this.frame).setOrigin(s.originX, s.originY).setScale(s.scaleX)
      .setFlipX(this.flip).setDepth(CONFIG.depthY(y)).setAlpha(alpha).setTint(color).setTintMode(Phaser.TintModes.FILL);
    Feel.fadeAway(g);
  }

  destroy() { if (this.img) { this.img.destroy(); this.img = null; } }
}
