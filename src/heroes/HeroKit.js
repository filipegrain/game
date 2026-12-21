// Shared base for the hero kits. A kit implements each of its skills as a method named after the skill id
// (CONFIG.skills[hero][id]); Hero calls kit.cast(key, x, y), which dispatches to the id bound to that key.
// A cast that returns false (e.g. no target near the cursor) costs no cooldown.
//
// Building blocks:
//   motion  - one hero movement at a time ({ update(dt) → true when done }); blocks other actions (busy)
//   effects - lingering things in the world ({ update(dt) → false when done, g? }): zones, traps, shockwaves

class HeroKit {
  constructor(hero) {
    this.hero = hero;
    this.scene = hero.scene;
    this.S = CONFIG.skills[hero.heroKey];
    this.motion = null;
    this.effects = [];
  }

  get busy() { return !!this.motion; }   // one kit motion at a time (the native jetpack flight is Hero.flying, not a kit motion)
  get moveMul() { return 1; }          // hero move speed multiplier (Whirlwind)
  get moveShoot() { return false; }    // hero may attack while walking (Rapid Fire)
  get basicDmgMul() { return 1; }      // basic attack damage multiplier (Rapid Fire)
  onBasicHit(e) {}                     // a basic attack landed (Rapid Fire's suppressing arrows)
  onAttack(t, dmg) {}                  // a basic attack fired (Rapid Fire's multishot)
  skillLabel() { return ''; }
  drawEmblem(g) {}                     // mark drawn on the hero's body

  cancel() {
    this.motion = null;
    this.hero.invulnerable = false;
    this.hero.setAir();
  }

  cast(key, x, y) {
    const h = this.hero, id = h.skillIds[key];
    const ok = this[id](h.skillDef(key), x, y, key);
    if (ok !== false) { h.order = null; h.path = null; }
    return ok;
  }

  // ---------------------------------------------------------------- helpers
  // skill damage: level-scaled base plus a share of the hero's attack damage (both raised by skillDamage)
  dmg(def) {
    const h = this.hero;
    return h.skillDamage(def.damage || 0) + (def.adMul || 0) * h.stats.damage * (1 + h.stats.skillDamage);
  }

  // damage per tick of a zone skill (def.dps every def.tick s)
  tickDmg(def, dps = def.dps) { return this.hero.skillDamage(dps) * def.tick; }

  // A skill strike rolls its own crit on every enemy it hits (Hero.rollCrit). Damage over time (opts.dot: zone ticks
  // through `z.hit`, Whirlwind's spin) never rolls: every tick deals the average crit (Hero.critAvg). A summon's hits
  // (opts.summon) never crit.
  hit(e, amount, def, opts = {}) {
    const h = this.hero, critMul = opts.summon ? 1 : opts.dot ? h.critAvg() : h.rollCrit(false);
    return Combat.dealDamage(e, amount * critMul, Object.assign({ source: this.hero, skill: def.id }, opts, { crit: !opts.dot && critMul > 1 }));
  }

  // Damages every enemy in a circle and applies common riders. `knock` is a force pushing each enemy away from the
  // centre. Returns the enemies hit.
  areaHit(x, y, r, amount, def, opts = {}) {
    const out = Combat.enemiesInRadius(x, y, r);
    for (const e of out) {
      const knock = opts.knock ? { knock: { x: e.x - x, y: e.y - y, force: opts.knock } } : {};
      this.hit(e, amount, def, Object.assign(knock, opts.hit));
      if (e.alive) {
        if (opts.stun) e.applyStun(opts.stun);
        if (opts.slow) e.applySlow(opts.slow, opts.slowTime || 1);
        if (opts.vuln) e.applyVuln(opts.vuln, opts.vulnTime || 1);
      }
    }
    return out;
  }

  clampToRange(x, y, range) {
    const h = this.hero;
    let dx = x - h.x, dy = y - h.y;
    const d = Math.hypot(dx, dy);
    if (d > range) { dx = dx / d * range; dy = dy / d * range; }
    return { x: h.x + dx, y: h.y + dy };
  }

  dirTo(x, y) {
    const h = this.hero, dx = x - h.x, dy = y - h.y, d = Math.hypot(dx, dy);
    return d < 1 ? { x: Math.cos(h.facing), y: Math.sin(h.facing), d: 0 } : { x: dx / d, y: dy / d, d };
  }

  wallSegment(c, dir, len) {
    const half = len / 2, px = -dir.y, py = dir.x;
    return { x1: c.x - px * half, y1: c.y - py * half, x2: c.x + px * half, y2: c.y + py * half };
  }

  pointToSegDist(px, py, seg) {
    const dx = seg.x2 - seg.x1, dy = seg.y2 - seg.y1, len2 = dx * dx + dy * dy;
    if (len2 < 1e-6) return Math.hypot(px - seg.x1, py - seg.y1);
    const t = Math.max(0, Math.min(1, ((px - seg.x1) * dx + (py - seg.y1) * dy) / len2));
    return Math.hypot(px - (seg.x1 + dx * t), py - (seg.y1 + dy * t));
  }

  // Enemy nearest the cursor (within 90 px of it) whose edge is within `range` of the hero.
  pickTarget(x, y, range) {
    const h = this.hero;
    let best = null, bestD = 90;
    for (const e of this.scene.enemies) {
      if (!e.alive || e.invulnerable || e.edgeDist(h.x, h.y) > range) continue;
      const d = e.pickDist(x, y);
      if (d < bestD) { bestD = d; best = e; }
    }
    return best;
  }

  // Dash in a straight line; terrain and buildings stop it. onStep runs each frame, onEnd once.
  dash(dir, dist, speed, opts = {}) {
    const h = this.hero, pathing = this.scene.pathing;
    let left = dist, trailT = 0;
    h.facing = Math.atan2(dir.y, dir.x);
    this.motion = {
      update: (dt) => {
        const step = Math.min(left, speed * dt);
        const ox = h.x, oy = h.y;
        const bumped = pathing.moveUnit(h, dir.x * step, dir.y * step);
        left -= step;
        trailT -= dt;
        if (trailT <= 0) { trailT = 0.02; h.afterimage(opts.color || h.color, 0.5); }
        const stop = opts.onStep ? opts.onStep() : false;
        if (stop || left <= 0.5 || (bumped && Math.hypot(h.x - ox, h.y - oy) < step * 0.3)) {
          h.vx = 0; h.vy = 0;
          if (opts.onEnd) opts.onEnd();
          return true;
        }
        return false;
      },
    };
  }

  addEffect(e) { this.effects.push(e); return e; }

  // Circular area that ticks every `tick` s for `duration` s. onTick(zone) does the work; draw(g, zone, fade) the
  // visuals. hooks: { step(zone, dt) runs before each tick (chasing, creeping), onEnd(zone) runs once on expiry }.
  zone(x, y, r, duration, tick, onTick, draw, depth = 6, hooks = {}) {
    const g = this.scene.headless ? null : this.scene.add.graphics().setDepth(depth);
    const z = { x, y, r, left: duration, tickT: 0, ended: false, g };
    z.hit = (e, amount, def, opts) => this.hit(e, amount, def, Object.assign({}, opts, { dot: true }));   // a tick: never rolls a crit
    z.update = (dt) => {
      if (hooks.step) hooks.step(z, dt);
      z.left -= dt;
      z.tickT -= dt;
      while (z.tickT <= 0) { z.tickT += tick; onTick(z); }   // a frame longer than `tick` (Gravity Well's 1/30 s) owes several
      if (z.g) { z.g.clear(); draw(z.g, z, Math.max(0, Math.min(1, z.left / 0.4))); }
      if (z.left > 0) return true;
      if (!z.ended) { z.ended = true; if (hooks.onEnd) hooks.onEnd(z); }
      return false;
    };
    return this.addEffect(z);
  }

  // Line-segment area that ticks every `tick` s for `duration` s (Plasma Wall, Charge's Vanguard Trail).
  // `seg` is { x1, y1, x2, y2 }; `z` carries its endpoints plus cx, cy, thick, scanR and `z.hit()`.
  segmentZone(seg, thick, duration, tick, onTick, draw, depth = 6, hooks = {}) {
    const cx = (seg.x1 + seg.x2) / 2, cy = (seg.y1 + seg.y2) / 2;
    const scanR = Math.hypot(seg.x2 - seg.x1, seg.y2 - seg.y1) / 2 + thick + 40;
    const g = this.scene.headless ? null : this.scene.add.graphics().setDepth(depth);
    const z = { x1: seg.x1, y1: seg.y1, x2: seg.x2, y2: seg.y2, cx, cy, thick, scanR, left: duration, tickT: 0, ended: false, g };
    z.hit = (e, amount, def, opts) => this.hit(e, amount, def, Object.assign({}, opts, { dot: true }));
    z.update = (dt) => {
      if (hooks.step) hooks.step(z, dt);
      z.left -= dt;
      z.tickT -= dt;
      while (z.tickT <= 0) { z.tickT += tick; onTick(z); }
      if (z.g) { z.g.clear(); draw(z.g, z, Math.max(0, Math.min(1, z.left / 0.4))); }
      if (z.left > 0) return true;
      if (!z.ended) { z.ended = true; if (hooks.onEnd) hooks.onEnd(z); }
      return false;
    };
    return this.addEffect(z);
  }

  update(dt) {
    if (this.motion && this.motion.update(dt)) this.motion = null;
    if (this.effects.length) {
      const pending = this.effects;   // effects spawned while this list runs are kept for the next frame
      this.effects = [];
      for (const e of pending) {
        if (e.update(dt)) this.effects.push(e);
        else if (e.g) e.g.destroy();
      }
    }
  }

  // ---------------------------------------------------------------- aim indicator (from def.aim)
  drawIndicator(g, key, mx, my) {
    const h = this.hero, def = h.skillDef(key), col = def.icon[1];
    if (def.aim === 'dash' || def.aim === 'circle' || def.aim === 'target' || def.aim === 'wall') {
      g.lineStyle(1.5, 0xffffff, 0.3); g.strokeCircle(h.x, h.y, def.range);
    }
    const c = this.clampToRange(mx, my, def.range), dir = this.dirTo(mx, my);
    if (def.aim === 'circle') {
      const r = h.skillRadius(def.radius) * (1 + (def.grow || 0));   // Skyfall's bigger rain
      g.fillStyle(col, 0.16); g.fillCircle(c.x, c.y, r);
      g.lineStyle(2, col, 0.85); g.strokeCircle(c.x, c.y, r);
    } else if (def.aim === 'wall') {
      const seg = this.wallSegment(c, dir, h.skillRadius(def.length));
      g.lineStyle(def.thick || 36, col, 0.22); g.lineBetween(seg.x1, seg.y1, seg.x2, seg.y2);
      g.lineStyle(3, col, 0.9); g.lineBetween(seg.x1, seg.y1, seg.x2, seg.y2);
      g.fillStyle(col, 0.9); g.fillCircle(seg.x1, seg.y1, 5); g.fillCircle(seg.x2, seg.y2, 5);
    } else if (def.aim === 'dash') {
      g.lineStyle(3, col, 0.7); g.lineBetween(h.x, h.y, c.x, c.y);
      g.strokeCircle(c.x, c.y, h.radius);
    } else if (def.aim === 'line') {
      const ex = h.x + dir.x * def.range, ey = h.y + dir.y * def.range;
      g.lineStyle(Math.max(4, def.width * 2), col, 0.18); g.lineBetween(h.x, h.y, ex, ey);
      g.lineStyle(1.5, col, 0.8); g.lineBetween(h.x, h.y, ex, ey);
    } else if (def.aim === 'cone') {
      const a = Math.atan2(dir.y, dir.x);
      g.fillStyle(col, 0.14); g.beginPath(); g.slice(h.x, h.y, def.range, a - def.arc / 2, a + def.arc / 2, false); g.fillPath();
      g.lineStyle(1.5, col, 0.7); g.beginPath(); g.slice(h.x, h.y, def.range, a - def.arc / 2, a + def.arc / 2, false); g.strokePath();
    } else if (def.aim === 'target') {
      const t = this.pickTarget(mx, my, def.range);
      if (t) { g.lineStyle(3, col, 0.95); g.strokeCircle(t.x, t.y, t.radius + 7); g.lineStyle(1, col, 0.5); g.lineBetween(h.x, h.y, t.x, t.y); }
      else { g.lineStyle(1.5, 0xef4444, 0.7); g.strokeCircle(mx, my, 14); }
    }
  }
}
