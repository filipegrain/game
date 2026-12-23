// Projectiles: homing (arrows/bolts), point-target (cannon) and skillshots (fire bolt).
//
// opts: {
//   x, y, speed, color (GameScene.spawnProjectile gives it its side's), radius, kind: 'arrow' | 'ball' | 'bolt',
//   launchHeight      - drawn height at launch (a structure's top); homing/point shots descend to view.projLift
//   target            - homing target (unit or structure)
//   tx, ty            - point target (non homing)
//   dir: {x,y}, maxDist, hitTeam: 'enemy' | 'player', pierce  - skillshot
//   owner             - whose shot (Feel.owner): a teammate's or tower's is drawn fainter
//   onHit(proj, target|null, x, y)
// }

class Projectile {
  constructor(scene, o) {
    this.scene = scene;
    this.id = scene.newId();   // stable for the whole run: the online protocol names things by it
    Object.assign(this, { pierce: 0, radius: 4, kind: 'ball', color: 0xffffff, owner: null, launchHeight: CONFIG.view.projLift }, o);
    this.alive = true;
    this.traveled = 0;
    this.hitSet = new Set();
    this.amped = false;
    this.ampMul = 1;
    // hero basic attacks: a sprite from src/sprites.js (o.sprite), tinted gold on a crit; others are shapes
    const headless = scene.headless;
    this.sheet = null;
    if (headless) this.gfx = null;
    else {
      const sheet = o.sprite && Feel.enabled && typeof SPRITES !== 'undefined' && SPRITES.projectiles[o.sprite];
      if (sheet && scene.textures.exists(SpriteBank.projKey(o.sprite))) {
        this.sheet = sheet; this.animT = 0;
        this.gfx = scene.add.sprite(0, 0, SpriteBank.projKey(o.sprite), 0).setScale(CONFIG.view.projSprite.scale);
        if (o.crit) this.gfx.setTint(0xffd23f);
      } else this.gfx = scene.add.graphics();
      if (!this.sheet) this.drawShape(this.gfx);
      if (Feel.low(this.owner)) this.gfx.setAlpha(CONFIG.feel.allyShot);
      if (this.dir) this.gfx.setRotation(Math.atan2(this.dir.y, this.dir.x));
    }
    if (this.dir) { this.vx = this.dir.x * this.speed; this.vy = this.dir.y * this.speed; }
    this.lastTx = o.target ? o.target.x : o.tx;
    this.lastTy = o.target ? o.target.y : o.ty;
    this.launchDist = Math.hypot(this.lastTx - this.x, this.lastTy - this.y) || 1;   // homing/point shots: launch distance
    this.height = this.launchHeight;
    this.place();
  }

  // The non-sprite look: arrow, bolt or ball.
  drawShape(g) {
    if (this.kind === 'arrow') {
      this.drawTail(g, 34, 3);
      g.lineStyle(2, 0xffffff, 0.9); g.lineBetween(-7, 0, 5, 0);
      g.fillStyle(this.color, 1); g.fillTriangle(4, -3.5, 11, 0, 4, 3.5);
    } else if (this.kind === 'bolt') {
      this.drawTail(g, 22, this.radius);
      g.fillStyle(this.color, 0.2); g.fillCircle(0, 0, this.radius * 1.7);
      g.fillStyle(this.color, 1); g.fillCircle(0, 0, this.radius);
      g.fillStyle(0xffffff, 1); g.fillCircle(0, 0, this.radius * 0.45);
    } else {
      g.fillStyle(this.color, 1); g.fillCircle(0, 0, this.radius);
      g.lineStyle(1.5, 0x000000, 0.5); g.strokeCircle(0, 0, this.radius);
    }
  }

  // A streak tapering off behind the shot (the shape is turned to its flight).
  drawTail(g, len, half) {
    g.fillStyle(this.color, 0.25); g.fillTriangle(0, -half, -len, 0, 0, half);
    g.fillStyle(this.color, 0.4); g.fillTriangle(0, -half * 0.5, -len * 0.55, 0, 0, half * 0.5);
  }

  // Drawn `height` px above its ground point, sorted by the ground y.
  place() { if (this.gfx) this.gfx.setPosition(this.x, bodyY(this)).setDepth(CONFIG.depthY(this.y)); }

  // Sprite projectiles loop their frames (the fireball); stepped here so pause and hitstop hold them.
  animate(dt) {
    if (!this.gfx || !this.sheet || this.sheet.frames < 2) return;
    this.animT += dt;
    this.gfx.setFrame(Math.floor(this.animT * 1000 / this.sheet.ms) % this.sheet.frames);
  }

  // Check if a player-side projectile crossed any active Mage Plasma Wall between (ox, oy) and (this.x, this.y).
  checkPlasmaWalls(ox, oy) {
    if (this.amped) return;
    const walls = this.scene.plasmaWalls;
    if (!walls || !walls.length) return;
    const isPlayerShot = this.hitTeam === 'enemy' || (this.target && this.target.team === 'enemy');
    if (!isPlayerShot) return;
    const stepSeg = { x1: ox, y1: oy, x2: this.x, y2: this.y };
    for (let i = 0; i < walls.length; i++) {
      const w = walls[i];
      if (Projectile.segsCross(stepSeg, w)) {
        this.amped = true;
        this.ampMul = 1 + w.ampMul;
        this.color = CONFIG.view.area.amped;
        if (this.gfx) {
          if (this.sheet) this.gfx.setTint(CONFIG.view.area.amped);
          else { this.gfx.clear(); this.drawShape(this.gfx); }
        }
        Feel.burst(this.x, bodyY(this), CONFIG.view.area.amped, 4);
        break;
      }
    }
  }

  static segsCross(a, b) {
    const abx = a.x2 - a.x1, aby = a.y2 - a.y1, cdx = b.x2 - b.x1, cdy = b.y2 - b.y1;
    const den = abx * cdy - aby * cdx;
    if (Math.abs(den) < 1e-6) return false;
    const acx = b.x1 - a.x1, acy = b.y1 - a.y1;
    const t = (acx * cdy - acy * cdx) / den;
    const u = (acx * aby - acy * abx) / den;
    return t >= 0 && t <= 1 && u >= 0 && u <= 1;
  }

  fireHit(tgt, x, y) {
    if (!this.onHit) return;
    const prev = Combat._activeProj;
    Combat._activeProj = this.amped ? this : null;
    this.onHit(this, tgt, x, y);
    Combat._activeProj = prev;
  }

  update(dt) {
    if (!this.alive) return;
    this.animate(dt);
    if (this.dir) return this.updateSkillshot(dt);
    // homing / point target
    if (this.target && this.target.alive) { this.lastTx = this.target.x; this.lastTy = this.target.y; }
    const ox = this.x, oy = this.y;
    const dx = this.lastTx - this.x, dy = this.lastTy - this.y;
    const d = Math.hypot(dx, dy);
    const step = this.speed * dt;
    const angle = Math.atan2(dy, dx);
    if (this.gfx) this.gfx.setRotation(angle);
    const hitDist = this.target && this.target.alive && this.target.radius ? this.target.radius * 0.6 : 2;
    if (d <= step + hitDist) {
      this.x = this.lastTx; this.y = this.lastTy;
      this.checkPlasmaWalls(ox, oy);
      const tgt = this.target && this.target.alive ? this.target : null;
      this.fireHit(tgt, this.x, this.y);
      this.destroy();
      return;
    }
    this.x += dx / d * step; this.y += dy / d * step;
    this.checkPlasmaWalls(ox, oy);
    const low = CONFIG.view.projLift;
    this.height = low + (this.launchHeight - low) * Math.min(1, (d - step) / this.launchDist);
    this.place();
  }

  updateSkillshot(dt) {
    const step = this.speed * dt;
    const sub = Math.max(1, Math.ceil(step / 10));
    for (let i = 0; i < sub && this.alive; i++) {
      const ox = this.x, oy = this.y;
      this.x += this.vx * dt / sub; this.y += this.vy * dt / sub;
      this.checkPlasmaWalls(ox, oy);
      this.traveled += step / sub;
      if (this.hitTeam === 'enemy') {
        for (const e of Combat.enemiesInRadius(this.x, this.y, this.radius)) {
          if (!e.alive || this.hitSet.has(e)) continue;
          if (Math.hypot(e.x - this.x, e.y - this.y) <= e.radius + this.radius) {
            this.hitSet.add(e);
            this.fireHit(e, this.x, this.y);
            if (this.pierce <= 0) { this.destroy(); return; }
            this.pierce--;
          }
        }
      }
      if (this.traveled >= this.maxDist) {
        this.destroy();
        return;
      }
    }
    this.place();
  }

  destroy() {
    this.alive = false;
    if (this.gfx) { this.gfx.destroy(); this.gfx = null; }
  }
}
