// HeroSprite is the hero's 2.5D top-down 8-directional pixel-art body in the world.
// Uses 5 directional rows (S, SE, E, NE, N) with horizontal flip for SW/W/NW, and 6 animation columns
// (idle0, idle1, walk0, walk1, attack, skill).

class HeroSprite {
  constructor(hero) {
    this.hero = hero;
    this.sheet = SPRITES.heroes[hero.heroKey];
    this.texture = SpriteBank.heroKey(hero.heroKey);
    const V = this.view = SpriteBank.view(hero.heroKey);
    this.cols = this.sheet.cols || 1;
    this.rows = this.sheet.rows || 1;
    this.img = hero.scene.add.sprite(hero.x, hero.y, this.texture, 0).setOrigin(0.5, V.originY).setScale(V.scale);
    this.flip = false;
    this.dirRow = 0;
    this.dir = 0;
    this.oneShot = null;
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
    this.oneShot = { tag: 'attack', t: fromImpact ? tm.windup : 0, len: tm.len, pre: tm.windup };
  }

  cancelAttack() {
    if (this.playing('attack') && this.oneShot.t < this.oneShot.pre) this.oneShot = null;
  }

  playing(tag) { return !!this.oneShot && this.oneShot.tag === tag; }

  isDying(maxT) { return this.playing('death') && this.oneShot.t < maxT; }

  oneShotCol(o) { return Math.min(this.cols - 1, Math.floor((o.t / Math.max(0.05, o.len)) * this.cols)); }

  cast(def) { this.play(def.anim || this.view.skillAnim, this.view.skillLen); }

  hurt() { if (!this.oneShot) this.play('hit'); }

  die() {
    const V = this.view;
    this.oneShot = { tag: 'death', t: 0, len: V.corpseTime + V.fadeTime };
    this.img.setAngle(SpriteBank.deathAngle(this.flip, V.deathAngle));
  }

  reset() {
    this.oneShot = null;
    this.lastX = this.hero.x;
    this.lastY = this.hero.y;
    this.moveSpeed = 0;
    this.img.setAngle(0).setAlpha(1).setVisible(true);
  }

  update(dt) {
    const h = this.hero, o = this.oneShot, V = this.view;
    if (h.alive) {
      this.animT += dt;
      SpriteBank.trackSpeed(this, h, dt);
      if (this.sheet.mode === 'multiRow' && this.moveSpeed > V.walkSpeed) {
        const hz = Math.max(V.walkHzMin, Math.min(V.walkHzMax, this.moveSpeed / V.walkHzDiv));
        this.walkPhase += dt * hz;
      }
    }
    if (!o) return;
    o.t += dt;
    if (o.tag === 'death') {
      if (o.t >= o.len) this.img.setVisible(false);
      else if (o.t > V.corpseTime) this.img.setAlpha(Math.max(0, 1 - (o.t - V.corpseTime) / V.fadeTime));
    } else if (o.t >= o.len) {
      this.oneShot = null;
    }
  }

  // Position, depth, 8-way direction, animation frame and visibility; called from Hero.syncGfx every frame.
  sync() {
    const h = this.hero, V = this.view, o = this.oneShot;
    const dead = !h.alive || (o && o.tag === 'death');
    const isSkill = o && (o.tag === 'spell' || o.tag === 'spell2' || o.tag === 'block');
    const isAttack = o && (o.tag === 'attack' || o.tag === 'attack2');
    const isMoving = this.moveSpeed > V.walkSpeed;
    let f = 0;

    if (this.sheet.mode === 'multiRow' && this.sheet.anims) {
      const dir = SpriteBank.cardinalFacing(this, h.facing, V.cardinalBias);
      const anims = this.sheet.anims;
      let anim = 'idle', col = 0;
      if (dead) {
        anim = 'idle'; col = 0;
      } else if ((h.flying || (h.kit && h.kit.busy)) && anims.fly) {
        anim = 'fly';
        col = Math.floor(this.animT * V.flyHz) % this.cols;
      } else if (isSkill && anims.special) {
        anim = 'special';
        col = this.oneShotCol(o);
      } else if ((isAttack || isSkill) && anims.attack) {
        anim = 'attack';
        col = this.oneShotCol(o);
      } else if (isMoving && anims.walking) {
        anim = 'walking';
        col = Math.floor(this.walkPhase) % this.cols;
      } else {
        anim = 'idle';
        col = Math.floor(this.animT * V.idleHz) % this.cols;
      }
      const dirRows = anims[anim] || anims.idle;
      let row = dirRows[dir];
      if (row == null) {
        if (dirRows.east != null) { row = dirRows.east; this.flip = Math.cos(h.facing) < 0; }
        else row = dirRows.south;
      }
      f = row * this.cols + col;
    } else {
      SpriteBank.syncFacing(this, h.facing, V.flipDeadZone);
      let col = 0;
      if (this.cols >= 6) {
        if (dead) col = 0;
        else if (isSkill) col = 5;
        else if (isAttack) col = 4;
        else if (isMoving) {
          const hz = Math.max(V.walkHzMin, Math.min(V.walkHzMax, this.moveSpeed / V.walkHzDiv));
          col = 2 + (Math.floor(this.animT * hz) & 1);
        } else {
          col = Math.floor(this.animT * V.idleHz) & 1;
        }
      }
      f = this.dirRow * this.cols + col;
    }

    if (f !== this.frame) { this.frame = f; this.img.setFrame(f); }

    const k = h.airSwell;
    this.img.setPosition(h.x, h.y - h.airLift).setScale(V.scale * k).setDepth(CONFIG.depthY(h.y) + 0.0001).setFlipX(this.flip);
    const dying = !h.alive && o && o.tag === 'death' && o.t < o.len;
    this.img.setVisible((h.alive && !(h.status.polyT > 0)) || !!dying);
  }

  // color: a flash (filled), null: none. Frozen heroes get an icy tint.
  tint(color, frozen) {
    if (color != null) this.img.setTint(color).setTintMode(Phaser.TintModes.FILL);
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
