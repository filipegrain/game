// What a Building, a lane Tower and the Keep share: the sprite body (StructureSprite; null in the sim and rooms, or without its texture),
// the height its shots are drawn from, and how the body leaves the screen.

class Structure {
  static damageMul(scene) {
    return (typeof Relics !== 'undefined' ? Relics.structMul(scene) : 1) * (scene.structureDmgMul || 1);
  }

  // The body `name` (a key of CONFIG.view.structureSprite.sheets) with `depth`; bars sit `sink` px below its top (default: barSink of the radius).
  makeBody(name, depth, sink = this.radius * CONFIG.view.structureSprite.barSink) {
    this.muzzle = CONFIG.view.structureSprite.sheets[name].muzzle;   // rooms send it with each shot, so it is set without a body too
    this.body = this.scene.headless ? null : StructureSprite.make(this.scene, name, this.x, this.y, depth);
    if (this.body) this.height = this.body.top - sink;
  }

  // Its body blows up and leaves a wreck (scene.corpses).
  leaveCorpse() { if (this.body) { this.body.die(); this.body = null; } }

  destroy() {
    this.alive = false;
    if (this.gfx) { this.gfx.destroy(); this.gfx = null; }
    if (this.body) { this.body.destroy(); this.body = null; }
  }
}
