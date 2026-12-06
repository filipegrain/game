// HeroSprite is the hero's animated body in the world (textures and tag timings come from SpriteBank): it steps its
// own frame clock from Hero.update(dt), never through Phaser animations, so pause, hitstop, stun and freeze hold the
// pose and the balance sim (which never creates one) stays deterministic. A Mirror Image (Summon) wears one too: it
// has the hero's position, facing and status fields but no kit.

class HeroSprite {
  constructor(hero) {
    this.hero = hero;
    this.sheet = SPRITES.heroes[hero.heroKey];
    this.texture = SpriteBank.heroKey(hero.heroKey);
    const V = this.view = SpriteBank.view(hero.heroKey);
    this.img = hero.scene.add.sprite(hero.x, hero.y, this.texture, 0).setOrigin(0.5, V.originY).setScale(V.scale);
    this.flip = false;
    this.dir = 0;          // facing index into sheet.dirs (directional sheets turn instead of flipping)
    this.oneShot = null;   // { tag, t, len, after }: attack, cast, hit or death, played once over `len` s
    this.loopTag = 'idle'; this.loopT = 0;
    this.frame = 0;
  }

  // Plays `tag` once over `len` s (default: the file's timing). Death holds its last frame.
  play(tag, len) {
    if (!SpriteBank.range(this.hero.heroKey, tag)) return;
    const nat = SpriteBank.tagLength(this.hero.heroKey, tag);
    this.oneShot = { tag, t: 0, len: Math.max(0.05, len || nat), nat };
    this.apply();
  }

  // A basic attack (SpriteBank.attackTiming): the impact frame shows when the wind-up ends. `fromImpact` starts on it
  // (shots fired without a wind-up, e.g. Rapid Fire while moving).
  attack(tm, fromImpact) {
    this.oneShot = { tag: 'attack', t: fromImpact ? tm.windup : 0, len: tm.len, nat: tm.nat, pre: tm.windup, lead: tm.lead };
    this.apply();
  }

  // A move order cancels the wind-up: drop the swing if it hasn't reached the impact frame yet.
  cancelAttack() { if (this.playing('attack') && this.oneShot.t < this.oneShot.pre) this.oneShot = null; }

  // True while the one-shot `tag` is playing.
  playing(tag) { return !!this.oneShot && this.oneShot.tag === tag; }

  cast(def) {
    this.play(def.anim || this.view.skillAnim);
  }

  // A heavy hit: only when the hero isn't already attacking or casting.
  hurt() {
    if (this.oneShot) return;
    this.play(SpriteBank.range(this.hero.heroKey, 'hit') ? 'hit' : 'damage');
  }

  die() { this.play('death'); }
  reset() { this.oneShot = null; this.loopTag = 'idle'; this.loopT = 0; this.img.setVisible(true).setAlpha(1); this.apply(); }

  // Advances the frame clock. Hero.update calls it only while time runs for the hero (not while stunned or frozen).
  update(dt) {
    const h = this.hero, o = this.oneShot, V = this.view;
    if (o) {
      o.t += dt;
      if (o.t >= o.len) {
        if (o.tag !== 'death') this.oneShot = null;
        else if (o.t >= o.len + V.corpseTime) this.img.setVisible(false);   // then fade out
        else this.img.setAlpha(Math.min(1, (o.len + V.corpseTime - o.t) / V.fadeTime));
      }
    }
    const moving = Math.hypot(h.vx, h.vy) > V.walkSpeed;
    const tag = h.kit && h.kit.motion ? 'jump' : moving ? 'walk' : 'idle';
    if (tag !== this.loopTag) { this.loopTag = tag; this.loopT = 0; }
    else this.loopT += dt;
    this.apply();
  }

  // Frame index inside `tag` after `t` s; `scale` stretches the file's timings (one-shots squeezed to their length).
  frameAt(tag, t, scale, loop) {
    const [a, b] = SpriteBank.range(this.hero.heroKey, tag, this.dir), d = this.sheet.durations;
    let total = 0;
    for (let i = a; i <= b; i++) total += d[i] * scale;
    let ms = t * 1000;
    ms = loop ? ms % total : Math.min(ms, total - 0.001);
    for (let i = a; i <= b; i++) { ms -= d[i] * scale; if (ms < 0) return i; }
    return b;
  }

  apply() {
    const o = this.oneShot;
    let f;
    if (o && o.pre != null) {   // attack: the lead frames over `pre` s, the rest over what is left of `len`
      const nt = o.t < o.pre ? o.t / o.pre * o.lead : o.lead + (o.t - o.pre) / Math.max(1e-3, o.len - o.pre) * (o.nat - o.lead);
      f = this.frameAt(o.tag, nt, 1, false);
    } else f = o ? this.frameAt(o.tag, o.t, o.len / o.nat, false) : this.frameAt(this.loopTag, this.loopT, 1, true);
    if (f !== this.frame) { this.frame = f; this.img.setFrame(f); }
  }

  // Position, depth and facing; called from Hero.syncGfx every frame. A directional sheet picks the nearest of its
  // facings (same frame clock, so turning mid-animation keeps the pose); others flip left/right.
  sync() {
    const h = this.hero, V = this.view, c = Math.cos(h.facing);
    if (this.sheet.dirs) {
      const d = SpriteBank.facing(h.heroKey, h.facing);
      if (d !== this.dir) { this.dir = d; this.apply(); }
    } else if (c > V.flipDeadZone) this.flip = false;
    else if (c < -V.flipDeadZone) this.flip = true;
    const k = h.airSwell;   // Leap Slam swells the body mid-air
    this.img.setPosition(h.x, h.y - h.airLift).setScale(V.scale * k).setDepth(CONFIG.depthY(h.y) + 0.0001).setFlipX(this.flip);
    const o = this.oneShot, dying = !h.alive && o && o.tag === 'death' && o.t < o.len + V.corpseTime;
    this.img.setVisible((h.alive && !(h.status.polyT > 0)) || !!dying);
  }

  // color: a flash (filled), null: none. Frozen heroes get an icy tint.
  tint(color, frozen) {
    if (color != null) this.img.setTint(color).setTintMode(Phaser.TintModes.FILL);
    else if (frozen) this.img.setTint(CONFIG.view.frozenTint).setTintMode(Phaser.TintModes.MULTIPLY);
    else this.img.clearTint().setTintMode(Phaser.TintModes.MULTIPLY);
  }

  // A fading copy of the current frame (dash and speed trails).
  ghost(color, alpha = 0.5, x = this.hero.x, y = this.hero.y) {
    const s = this.img, scene = this.hero.scene;
    const g = scene.add.image(x, y, this.texture, this.frame).setOrigin(s.originX, s.originY).setScale(s.scaleX)
      .setFlipX(this.flip).setDepth(CONFIG.depthY(y)).setAlpha(alpha).setTint(color).setTintMode(Phaser.TintModes.FILL);
    Feel.fadeAway(g);
  }

  destroy() { if (this.img) { this.img.destroy(); this.img = null; } }
}
