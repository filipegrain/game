// The body of a Kaiju (enemies and bosses) or a lane mech (Ally): an atlas rendered from its 3D model (SPRITES.kaijus[name], src/<name>-skin.js, made by tools/models/render-kaiju.mjs, or render-defense.mjs for the mechs) in
// 5 directions (SpriteBank.DIR8). Same interface as UnitSprite, whose place it takes in Unit.body. It plays what the unit's pose() (Boss,
// Enemy, Ally) says it is doing, so wind-ups fill with their telegraph; numbers in CONFIG.view.kaijuSprite. Never created in the sim or a room.

class KaijuSprite {
  static view(name) { const V = CONFIG.view.kaijuSprite; return { ...V, ...(CONFIG.bosses[name] ? null : V.common), ...V.sheets[name] }; }
  static rest(sheet) { return sheet.clips.idle ? 'idle' : 'fly'; }

  constructor(unit, name) {
    this.unit = unit;
    this.name = name;
    this.sheet = SPRITES.kaijus[name];
    this.V = KaijuSprite.view(name);
    this.rows = 5;
    this.scale = this.V.scale;
    this.height = this.sheet.height * this.scale - unit.radius * 0.6;   // headY adds the radius back: bars sit just above the body
    this.shadow = this.V.shadow;
    this.rest = KaijuSprite.rest(this.sheet);
    this.flip = false;
    this.dirRow = 0;
    this.animT = Math.random() * 2;
    this.walkT = 0;
    this.lastX = unit.x; this.lastY = unit.y;
    this.moveSpeed = 0;
    this.pose = null;      // the name of the pose being held, how long (s) and how far (0..1)
    this.poseT = 0;
    this.poseK = 0;
    this.struck = false;   // the blow of a 'strike' landed
    this.act = null;       // { clip, u, special }: the follow-through playing out (special: of a cast, not of a basic attack)
    this.clip = this.rest;
    this.frame = `${this.rest}_0_0`;
    this.img = unit.scene.add.sprite(unit.x, unit.y, SpriteBank.kaijuKey(name), this.frame)
      .setOrigin(this.sheet.ox / this.sheet.frameW, this.sheet.oy / this.sheet.frameH).setScale(this.scale);
  }

  // An elite's bigger body.
  grow(k) { this.img.setScale(this.scale * k); this.height *= k; this.shadow *= k; }

  poseDef(name) { return name === 'strike' ? this.V.strike : this.V.poses[name]; }

  // The hit of a basic attack: its wind-up was the 'strike' pose; a target that walked into a ready attack gets the blow alone.
  attack() {
    const { strike, restrikeFrom } = this.V;
    this.struck = true;
    if (!this.pose && !this.finishing() && !(this.act && this.act.clip === strike.clip && this.act.u < restrikeFrom)) this.act = { clip: strike.clip, u: strike.to };
  }

  // A special's blow is still playing out: basic attacks wait for it, so its impact is always seen.
  finishing() { return !!this.act && this.act.special && this.act.u < this.V.finishTo; }

  update(dt) {
    const V = this.V, u = this.unit, p = u.pose();
    this.animT += dt;
    // Backing off from a unit while facing it: the steps play backwards.
    const back = u.def.keepRange && (u.x - this.lastX) * Math.cos(u.facing) + (u.y - this.lastY) * Math.sin(u.facing) < 0 ? -1 : 1;
    SpriteBank.trackSpeed(this, u, dt);
    if (this.moveSpeed > V.walkSpeed && V.stride) this.walkT = (this.walkT + 1 + back * dt * Math.max(V.walkHzMin, Math.min(V.walkHzMax, this.moveSpeed / V.stride))) % 1;
    let name = p && this.poseDef(p[0]) ? p[0] : null;
    if (this.pose && name !== this.pose && (!name || name === 'strike')) this.release();
    if (name === 'strike' && this.finishing()) name = null;
    if (name !== this.pose) {
      this.act = null;
      this.pose = name;
      this.poseT = 0;
      this.struck = false;
    }
    if (name) { this.poseT += dt; this.poseK = p[1]; } else if (this.act) {
      this.act.u += dt / V.len[this.act.clip];
      if (this.act.u >= 1) this.act = null;
    }
  }

  // The pose is over: play the rest of its clip, unless it was called off early.
  release() {
    const d = this.poseDef(this.pose);
    this.act = d.loop || !(this.struck || this.poseK >= this.V.followFrom) ? null : { clip: d.clip, u: d.hold || d.to, special: this.pose !== 'strike' };
    this.pose = null;
    this.struck = false;
  }

  // [clip, moment 0..1] to show now.
  moment() {
    const V = this.V;
    if (this.pose) {
      const d = this.poseDef(this.pose);
      if (d.loop) return [d.clip, (this.poseT * d.loop) % 1];
      if (!d.hold) { const from = d.from || 0; return [d.clip, from + (d.to - from) * Math.min(0.999, this.poseK)]; }
      if (this.poseT < d.intro) return [d.clip, d.to * this.poseT / d.intro];
      return [d.clip, d.to + (d.hold - d.to) * (0.5 - 0.5 * Math.cos((this.poseT - d.intro) * d.hz * Math.PI * 2))];
    }
    if (this.act) return [this.act.clip, this.act.u];
    if (this.moveSpeed > V.walkSpeed && this.sheet.clips.walking) return ['walking', this.walkT];
    return [this.rest, (this.animT / V.len[this.rest]) % 1];
  }

  // The last frame of the clip at or before moment u.
  static frameAt(sheet, clip, row, u) {
    const us = sheet.clips[clip];
    let i = us.length - 1;
    while (i > 0 && us[i] > u + 1e-3) i--;
    return `${clip}_${row}_${i}`;
  }

  // Position, depth, direction, frame and visibility; called from Unit.syncGfx.
  sync() {
    const u = this.unit;
    SpriteBank.syncFacing(this, u.facing, 0);
    const [clip, at] = this.moment(), f = KaijuSprite.frameAt(this.sheet, clip, this.dirRow, at);
    if (f !== this.frame) { this.frame = f; this.img.setFrame(f); }
    this.img.setPosition(u.x, u.y).setDepth(CONFIG.depthY(u.y) + 0.0001).setFlipX(this.flip).setVisible(!(u.status.polyT > 0));
  }

  // A hit brightens the body instead of filling it white: Kaijus are hit all the time and would never be seen.
  tint(flash, frozen, recolor) {
    if (flash != null) this.img.setTint(this.V.flash).setTintMode(Phaser.TintModes.ADD);
    else UnitSprite.prototype.tint.call(this, null, frozen, recolor);
  }

  // Hands the image to the scene's corpses, where it plays its death.
  die() {
    if (!this.img) return;
    this.img.clearTint().setTintMode(Phaser.TintModes.MULTIPLY).setVisible(true);
    this.unit.scene.corpses.push(new KaijuCorpse(this));
    this.img = null;
  }

  destroy() { if (this.img) { this.img.destroy(); this.img = null; } }
}

// A dying Kaiju: plays its death where it stood (falling to the ground first if it flew), lies there, then fades out.
class KaijuCorpse extends Corpse {
  constructor(body) {
    super(body.img, body.V);
    Object.assign(this, { sheet: body.sheet, row: body.dirRow, y: body.unit.y });
    this.update(0);
  }

  update(dt) {
    const V = this.V, fall = Math.min(1, this.t / V.dropTime);
    this.img.setFrame(KaijuSprite.frameAt(this.sheet, 'death', this.row, (this.t + dt) / V.deathLen)).setY(this.y - (V.lift || 0) * (1 - fall * fall));
    return super.update(dt);
  }
}
