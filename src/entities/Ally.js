// Allied lane creep: spawned at its lane's rally point when a wave starts, marches down its lane (via the lane's outer tower) toward the
// enemy spawn and fights the enemies it meets. With nothing in aggro it hunts the nearest enemy in its own lane, then
// anywhere on the map, and only walks on toward the spawn once no enemy is left. Keep levels scale its HP and damage.
// When a wave is cleared the survivors walk to a slot (`holdSlot`) around their lane's hold point, in front of its
// outermost standing tower (WaveManager.holdPoint); the next wave's creeps spawn at the rally point and join them, and
// WaveManager.updateGather releases the lane (`march`) once it has gathered. While regrouping a creep still fights
// enemies in aggro but doesn't hunt.

class Ally extends Unit {
  constructor(scene, kind, x, y, keepLevel, lane) {
    const d = CONFIG.allies[kind];
    super(scene, x, y, { radius: d.radius, hp: d.hp, armor: d.armor, team: 'player', color: d.color, shape: d.shape, sprite: 'ally_' + kind });
    this.kind = kind;
    this.isCreep = true;   // scene.creeps(): lane creeps, as opposed to hero summons in the same allies list
    this.def = d;
    this.lane = lane;
    this.applyKeepLevel(keepLevel);
    this.range = d.range;
    this.rate = d.rate;
    this.speed = d.speed;
    this.atkCd = 0;
    this.retargetT = Math.random() * 0.3;
    this.target = null;
    this.rotates = d.shape === 'diamond';
    this.viaOuter = true;   // walk to the lane's outer tower first
    this.holdSlot = null;    // { x, y } slot to walk back to and hold, or null while marching
    this.homing = false;     // walking back: pathing straight to the slot (walkBack)
  }

  // Walk back to `slot` ({ x, y }) and hold there until march().
  holdAt(slot) { this.holdSlot = slot; this.homing = false; this.target = null; this.clearNav(); }

  march() {
    this.holdSlot = null;
    this.clearNav();
    const p = this.scene.pathing, free = p.layer(this.ghost);
    let out = null;
    for (const t of this.scene.towers) if (t.alive && t.lane === this.lane && (!out || t.order > out.order)) out = t;
    if (!out) { this.viaOuter = false; return; }
    const f = free.spawnDist[this.lane];
    this.viaOuter = p.flowDistAt(this.x, this.y, f) > p.flowDistAt(out.x, out.y, f) + 1;
  }

  // Keep level → HP and damage. Gained max HP is also healed.
  applyKeepLevel(level) {
    const mul = Keep.levelDef(level).creepMul * Relics.allyMul(this.scene);
    Combat.setMaxHp(this, Math.round(this.def.hp * mul));
    this.damage = this.def.damage * mul;
  }

  // Nothing in aggro: the nearest living enemy in this creep's lane, else the nearest anywhere.
  hunt() {
    return Combat.nearestEnemyMatch(this.x, this.y, (e) => e.lane === this.lane) || Combat.nearestEnemyMatch(this.x, this.y);
  }

  update(dt) {
    if (!this.alive) return;
    this.updateStatus(dt);
    if (!this.alive) return;
    this.animate(dt);
    this.integrateKnock(dt);
    this.atkCd -= dt;
    if (this.stunned) { this.vx = 0; this.vy = 0; this.syncGfx(); return; }

    this.retargetT -= dt;
    // a lost target re-picks at once; with none, wait for the timer (same as Enemy.moveAndAttack)
    if (this.retargetT <= 0 || (this.target && !this.target.alive)) {
      this.retargetT = 0.3;
      const t = this.target;
      // keep the current target unless it got away
      if (!(t && t.alive && t.edgeDist(this.x, this.y) <= this.def.aggro * 1.5)) {
        this.target = Combat.nearestEnemy(this.x, this.y, this.def.aggro) || (this.holdSlot ? null : this.hunt());
      }
    }

    const sp = this.speed * this.speedMul, t = this.target;
    if (t && t.alive) {
      const d = t.edgeDist(this.x, this.y) - this.radius;
      if (d <= this.range) {
        this.vx = 0; this.vy = 0;
        this.facing = Math.atan2(t.y - this.y, t.x - this.x);
        if (this.atkCd <= 0) this.attack(t);
      } else this.navigateTo(t.x, t.y, sp, dt, 1500);
    } else if (this.holdSlot) {
      this.walkBack(sp, dt);
    } else {
      this.push(sp, dt);
    }
    this.syncGfx();
  }

  // Walk down the lane toward the enemy spawn; stand there once arrived.
  push(sp, dt) {
    const p = this.scene.pathing, field = p.layer(this.ghost).spawnDist[this.lane];
    const next = p.flowDistAt(this.x, this.y, field) > 3 ? p.laneNext(this, field) : null;
    if (!next) { this.vx = 0; this.vy = 0; return; }
    this.steerToTile(next, sp, dt);
  }

  // Steer toward the centre of flow-field tile `next` ({ tx, ty }).
  steerToTile(next, sp, dt) {
    const T = CONFIG.TILE, dx = next.tx * T + T / 2 - this.x, dy = next.ty * T + T / 2 - this.y;
    const d = Math.hypot(dx, dy) || 1;
    this.steer(dx / d, dy / d, sp, dt, 1500);
  }

  // To the hold slot: in along the Keep's flow field while clearly farther from the Keep than the slot (a creep that
  // hunted far out), then a path straight to it (out from the Keep, or across from another lane). Once pathing it
  // keeps pathing (`homing`), since the path may lead away from the Keep first.
  walkBack(sp, dt) {
    const r = this.holdSlot, A = CONFIG.allies, p = this.scene.pathing;
    if (!this.homing) this.homing = Math.hypot(r.x - this.x, r.y - this.y) < A.regroupNear || p.keepDistAt(this.x, this.y, this.ghost) <= p.keepDistAt(r.x, r.y, this.ghost) + A.regroupFlowSlack;
    const next = this.homing ? null : p.flowNext(this.x, this.y, p.layer(this.ghost).dist);
    if (next) this.steerToTile(next, sp, dt);
    else this.navigateTo(r.x, r.y, sp, dt, 1500, A.regroupArrive);
  }

  // What the body is doing (KaijuSprite): winding up a hit, or nothing special.
  pose() {
    const t = this.target;
    return this.strikePose(this.rate * this.atkSpeedMul, () => t && t.alive && t.edgeDist(this.x, this.y) - this.radius <= this.range);
  }

  attack(t) {
    this.atkCd = 1 / (this.rate * this.atkSpeedMul);
    this.playAttack();
    if (this.def.ranged) {
      this.scene.spawnProjectile({
        x: this.x, y: this.y, target: t, speed: this.def.projSpeed, kind: 'arrow',
        onHit: (p, tgt) => { if (tgt) Combat.dealDamage(tgt, this.damage, { source: this }); },
      });
    } else {
      Combat.dealDamage(t, this.damage, { source: this, melee: true });
    }
  }

  die() {
    if (!this.alive) return;
    this.alive = false;
    Feel.burst(this.x, this.y, this.color, 8);
    this.leaveCorpse();
    this.destroy();
  }
}
