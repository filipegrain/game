// Allied lane creep: spawned at the Keep when a wave starts, marches down its lane (via the lane's bridge) toward the
// enemy spawn and fights the enemies it meets. With nothing in aggro it hunts the nearest enemy in its own lane, then
// anywhere on the map, and only walks on toward the spawn once no enemy is left. Keep levels scale its HP and damage.
// When a wave is cleared the survivors walk back to their lane's rally point by the Keep (`rally`), where the next
// wave's creeps spawn; WaveManager.updateGather releases the lane (`march`) once it has gathered. While regrouping a
// creep still fights enemies in aggro but doesn't hunt.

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
    this.viaBridge = true;   // walk to the lane's bridge first
    this.rally = null;       // { x, y } slot to walk back to and hold, or null while marching
  }

  // Walk back to `slot` ({ x, y }) and hold there until march().
  holdAt(slot) { this.rally = slot; this.target = null; this.clearNav(); }

  march() { this.rally = null; this.viaBridge = true; this.clearNav(); }

  // Keep level → HP and damage. Gained max HP is also healed.
  applyKeepLevel(level) {
    const mul = Keep.levelDef(level).creepMul;
    Combat.setMaxHp(this, Math.round(this.def.hp * mul));
    this.damage = this.def.damage * mul;
  }

  // Nothing in aggro: the nearest living enemy in this creep's lane, else the nearest anywhere.
  hunt() {
    let own = null, ownD = Infinity, any = null, anyD = Infinity;
    for (const e of this.scene.enemies) {
      if (!e.alive) continue;
      const d = (e.x - this.x) * (e.x - this.x) + (e.y - this.y) * (e.y - this.y);
      if (e.lane === this.lane && d < ownD) { ownD = d; own = e; }
      if (d < anyD) { anyD = d; any = e; }
    }
    return own || any;
  }

  update(dt) {
    if (!this.alive) return;
    this.updateStatus(dt);
    if (!this.alive) return;
    this.animate(dt);
    this.integrateKnock(dt);
    this.atkCd -= dt;
    if (this.stunned) { this.syncGfx(); return; }

    this.retargetT -= dt;
    if (this.retargetT <= 0 || !this.target || !this.target.alive) {
      this.retargetT = 0.3;
      const t = this.target;
      // keep the current target unless it got away
      if (!(t && t.alive && t.edgeDist(this.x, this.y) <= this.def.aggro * 1.5)) {
        this.target = Combat.nearestEnemy(this.x, this.y, this.def.aggro) || (this.rally ? null : this.hunt());
      }
    }

    const sp = this.speed * this.speedMul, t = this.target;
    if (t && t.alive) {
      const d = t.edgeDist(this.x, this.y) - this.radius;
      if (d <= this.range) {
        this.vx = 0; this.vy = 0;
        this.facing = Math.atan2(t.y - this.y, t.x - this.x);
        if (this.atkCd <= 0) this.attack(t);
      } else if (this.scene.pathing.los(this.x, this.y, t.x, t.y, this.radius)) this.moveToward(t.x, t.y, sp, dt, 1500);
      else this.navigateTo(t.x, t.y, sp, dt, 1500);
    } else if (this.rally) {
      this.walkBack(sp, dt);
    } else {
      this.push(sp, dt);
    }
    this.syncGfx();
  }

  // Walk down the lane toward the enemy spawn; stand there once arrived.
  push(sp, dt) {
    const p = this.scene.pathing, field = p.spawnDist[this.lane];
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

  // Back toward the Keep on its flow field while farther from it than the rally slot, then straight to the slot.
  walkBack(sp, dt) {
    const r = this.rally, A = CONFIG.allies, p = this.scene.pathing;
    const near = Math.hypot(r.x - this.x, r.y - this.y) < A.regroupNear || p.keepDistAt(this.x, this.y) <= p.keepDistAt(r.x, r.y);
    const next = near ? null : p.flowNext(this.x, this.y, p.dist);
    if (next) this.steerToTile(next, sp, dt);
    else this.navigateTo(r.x, r.y, sp, dt, 1500, A.regroupArrive);
  }

  attack(t) {
    this.atkCd = 1 / (this.rate * this.atkSpeedMul);
    this.playAttack();
    if (this.def.ranged) {
      this.scene.spawnProjectile({
        x: this.x, y: this.y, target: t, speed: this.def.projSpeed, color: 0xbfe0ff, kind: 'arrow',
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
