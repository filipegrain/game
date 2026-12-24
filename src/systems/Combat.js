// Damage, targeting queries and shared combat helpers.

const Combat = {
  scene: null,
  init(scene) {
    this.scene = scene;
    const cell = CONFIG.grid.cell, cols = Math.max(1, Math.ceil(CONFIG.WORLD_W / cell)), rows = Math.max(1, Math.ceil(CONFIG.WORLD_H / cell));
    const makeGrid = (key) => ({
      cell, cols, rows, key, buckets: Array.from({ length: cols * rows }, () => []),
      used: new Int32Array(cols * rows), usedLen: 0, maxR: 0, count: 0,
    });
    this.egrid = makeGrid('_gi');   // enemies, rebuilt by rebuildEnemies
    this.ugrid = makeGrid('_pi');   // player units (heroes then allies), rebuilt by rebuildPlayers
  },

  // Spatial index maintenance. `_gi` / `_pi` keep the original array order for deterministic tie-breaking.
  rebuildEnemies() { this.buildGrid(this.egrid, this.scene.enemies); },
  rebuildPlayers() {
    const sc = this.scene;
    this.buildGrid(this.ugrid, sc.heroes, sc.allies);
  },
  buildGrid(g, ...lists) {
    const buckets = g.buckets, used = g.used, cols = g.cols, rows = g.rows, inv = 1 / g.cell, key = g.key;
    for (let i = 0; i < g.usedLen; i++) buckets[used[i]].length = 0;
    g.usedLen = 0;
    g.maxR = 0;
    let k = 0, aliveCount = 0;
    for (let l = 0; l < lists.length; l++) {
      const list = lists[l];
      for (let i = 0; i < list.length; i++) {
        const u = list[i];
        u[key] = k++;
        if (!u.alive) continue;
        aliveCount++;
        let cx = (u.x * inv) | 0, cy = (u.y * inv) | 0;
        if (cx < 0) cx = 0; else if (cx >= cols) cx = cols - 1;
        if (cy < 0) cy = 0; else if (cy >= rows) cy = rows - 1;
        const ci = cy * cols + cx, b = buckets[ci];
        if (b.length === 0) used[g.usedLen++] = ci;
        b.push(u);
        if (u.radius > g.maxR) g.maxR = u.radius;
      }
    }
    g.count = aliveCount;
  },
  // Visit every index of grid cells covering the box [x-reach, x+reach] × [y-reach, y+reach].
  eachCell(g, x, y, reach, fn) {
    const C = g.cell, cols = g.cols, rows = g.rows;
    const x0 = Math.max(0, Math.floor((x - reach) / C)), x1 = Math.min(cols - 1, Math.floor((x + reach) / C));
    const y0 = Math.max(0, Math.floor((y - reach) / C)), y1 = Math.min(rows - 1, Math.floor((y + reach) / C));
    for (let cy = y0; cy <= y1; cy++) {
      const row = cy * cols;
      for (let cx = x0; cx <= x1; cx++) fn(row + cx);
    }
  },
  // Visit every candidate enemy for a query around (x, y) whose edge may be within `reach` (Infinity = all alive):
  // the grid cells in the box, or the whole scene.enemies list when the box holds at least as many cells as enemies.
  // Callers still test the exact distance and sort as needed.
  eachEnemyCandidate(x, y, reach, fn) {
    const g = this.egrid;
    if (g.count === 0) return;
    const enemies = this.scene.enemies;
    if (isFinite(reach)) {
      const C = g.cell, cols = g.cols, rows = g.rows;
      const x0 = Math.max(0, Math.floor((x - reach) / C)), x1 = Math.min(cols - 1, Math.floor((x + reach) / C));
      const y0 = Math.max(0, Math.floor((y - reach) / C)), y1 = Math.min(rows - 1, Math.floor((y + reach) / C));
      if ((x1 - x0 + 1) * (y1 - y0 + 1) < enemies.length) {
        const buckets = g.buckets;
        for (let cy = y0; cy <= y1; cy++) {
          const row = cy * cols;
          for (let cx = x0; cx <= x1; cx++) {
            const b = buckets[row + cx];
            for (let i = 0; i < b.length; i++) { const e = b[i]; if (e.alive) fn(e); }
          }
        }
        return;
      }
    }
    for (let i = 0; i < enemies.length; i++) { const e = enemies[i]; if (e.alive) fn(e); }
  },

  armorMul(armor) { return 20 / (20 + Math.max(-10, armor || 0)); },

  // Set a new max HP and heal (or drop) the difference, so a stat rescale never changes missing HP.
  setMaxHp(obj, maxHp) { obj.hp += maxHp - obj.maxHp; obj.maxHp = maxHp; },

  // Structure HP regeneration, the inverse of dealDamage: `pct` is the fraction of max HP restored per second.
  regen(obj, pct, dt) { if (obj.hp < obj.maxHp) obj.hp = Math.min(obj.maxHp, obj.hp + obj.maxHp * pct * dt); },

  // opts: { source, melee, crit, skill, summon, knock: {x, y, force}, structureMul, noNumber, lifesteal, color, isAttack, thorns, trueDamage }
  // target hooks: absorb(dmg, opts) -> damage a shield soaks before HP, onDamaged(dmg, opts), onKill(target) for a source's kill.
  dealDamage(target, amount, opts = {}) {
    if (!target || !target.alive || target.invulnerable) return 0;
    const src = opts.source;
    let color = opts.color;
    if (!opts.trueDamage) {
      if (this._activeProj && target.team === 'enemy' && !opts.combo && !opts.thorns) {
        amount *= this._activeProj.ampMul;
        if (!opts.elem) opts = Object.assign({}, opts, { elem: 'burn' });
      }
      if (src && src.status && src.status.weakenT > 0 && target !== src.status.weakenSource) {
        amount *= (1 - src.status.weakenMul);
      }
      if (target.vulnMul) amount *= target.vulnMul;   // War Banner, Hunter's Mark, Taunt, Trap
      if (target.modifyIncomingDamage) {
        const mod = target.modifyIncomingDamage(amount, opts);
        if (mod != null) {
          if (typeof mod === 'object') { amount = mod.amount; if (mod.color) color = mod.color; }
          else amount = mod;
        }
      }
      amount *= Relics.damageMul(src, target);
      if (src && src.team === 'enemy' && this.scene.waves) amount *= this.scene.waves.enrageMul;   // a wave that drags on
    }
    const armor = opts.trueDamage ? 0 : (target.getArmor ? target.getArmor() : (target.armor || 0));
    let dmg = amount * this.armorMul(armor);
    if (target.isStructure && opts.structureMul) dmg *= opts.structureMul;
    dmg = Math.max(1, Math.round(dmg));
    const absorbed = target.absorb ? target.absorb(dmg, opts) : 0;   // shields (Aegis Core) soak before HP
    const hpDmg = dmg - absorbed;
    const hpBefore = target.hp;
    target.hp -= hpDmg;
    if (target.onDamaged) target.onDamaged(dmg, opts);

    // damage numbers
    if (!opts.noNumber) {
      if (target.team === 'enemy') {
        if (src && src.isHero) {
          Feel.damageNumber(target.x, headY(target) - 6, dmg, { by: src.id, on: target.id, crit: opts.crit, color });
        }
      } else if (target.isHero && hpDmg > 0) {
        Feel.damageNumber(target.x, headY(target) - 6, hpDmg, { by: target.id, on: target.id, color: '#ff5c5c' });
      }
    }

    if (opts.knock && target.applyKnock) target.applyKnock(opts.knock.x, opts.knock.y, opts.knock.force);

    // lifesteal: the hero's `lifesteal` stat on basic attacks, `skillLifesteal` on skill hits. Only damage the hero
    // deals to enemies heals: never thorns reflections, and never hits made by a summon (`opts.summon`), even though
    // those carry the hero as source and the skill id.
    if (src && src.isHero && src.alive && target.team === 'enemy' && !opts.thorns && !opts.summon) {
      const ls = opts.isAttack ? src.stats.lifesteal : opts.skill ? src.stats.skillLifesteal : 0;
      const dealt = Math.min(hpDmg, Math.max(0, hpBefore));
      if (ls > 0 && dealt > 0) src.heal(dealt * ls);
    }
    // thorns (hero hit by melee)
    if (target.isHero && opts.melee && hpDmg > 0 && src && src.alive && target.stats.thorns > 0) {
      const tDmg = hpDmg * target.stats.thorns;
      this.dealDamage(src, tDmg, { source: target, noNumber: false, color: '#7cd67c', thorns: true });
      Synergies.onThorns(target, tDmg);
    }

    // elemental combos & tags (enemies only, non-recursive)
    if (target.team === 'enemy' && !opts.combo && !opts.thorns && hpDmg > 0) {
      target._lastHitBy = src || target._lastHitBy;
      this.handleCombos(target, opts, dmg);
    }

    let killed = false;
    if (target.hp <= 0 && target.alive) {
      target.hp = 0;
      target.die(src);
      killed = !target.alive;
    }
    if (killed) Relics.onEnemyKill(src, target, opts);
    if (killed && src && src.onKill) src.onKill(target);
    for (const p of this.scene.players) if (p.matchStats) p.matchStats.onDamage(target, Math.min(hpDmg, Math.max(0, hpBefore)), opts, killed);
    // balance simulation: attribute damage and kills to their source
    if (this.scene.recorder) this.scene.recorder.onDamage(target, Math.min(hpDmg, Math.max(0, hpBefore)), opts, killed);
    return hpDmg;
  },

  // Enemies whose edge is within r, in scene.enemies order.
  enemiesInRadius(x, y, r) {
    const out = [];
    if (!isFinite(r)) {
      for (const e of this.scene.enemies) if (e.alive) out.push(e);
      return out;
    }
    this.eachEnemyCandidate(x, y, r + this.egrid.maxR, (e) => {
      const rr = r + e.radius, dx = e.x - x, dy = e.y - y;
      if (dx * dx + dy * dy <= rr * rr) out.push(e);
    });
    if (out.length > 1) out.sort((a, b) => a._gi - b._gi);
    return out;
  },

  // Enemies whose centre is within r of (x, y), in scene.enemies order.
  enemiesWithin(x, y, r) {
    const out = [], r2 = r * r;
    this.eachEnemyCandidate(x, y, r, (e) => {
      const dx = e.x - x, dy = e.y - y;
      if (dx * dx + dy * dy <= r2) out.push(e);
    });
    if (out.length > 1) out.sort((a, b) => a._gi - b._gi);
    return out;
  },

  // Player units (heroes then allies) whose edge is within r. Invulnerable ones (a hero in jetpack flight) are left out
  // unless `immune` is set: allied heals and buffs pass it, enemy effects don't.
  playerUnitsInRadius(x, y, r, immune = false) {
    const g = this.ugrid;
    if (g.count === 0) return [];
    const out = [], buckets = g.buckets;
    this.eachCell(g, x, y, r + g.maxR, (ci) => {
      const b = buckets[ci];
      for (let i = 0; i < b.length; i++) {
        const u = b[i];
        if (!u.alive || (u.invulnerable && !immune)) continue;
        const rr = r + u.radius, dx = u.x - x, dy = u.y - y;
        if (dx * dx + dy * dy <= rr * rr) out.push(u);
      }
    });
    if (out.length > 1) out.sort((a, b) => a._pi - b._pi);
    return out;
  },

  // Visit alive units in grid `g` whose edge could be within `range` of (x, y), in bucket order (not sorted).
  // Callers that need deterministic ties must compare `_gi`/`_pi` themselves instead of sorting the neighborhood.
  eachNear(g, x, y, range, fn) {
    if (g.count === 0) return;
    const buckets = g.buckets;
    this.eachCell(g, x, y, range + g.maxR, (ci) => {
      const b = buckets[ci];
      for (let i = 0; i < b.length; i++) if (b[i].alive) fn(b[i]);
    });
  },

  // Visit player units whose centre could be within `range` of (x, y) (bucket order; tie-break by `_pi`).
  eachPlayerUnitNear(x, y, range, fn) { this.eachNear(this.ugrid, x, y, range, fn); },

  // Visit enemies whose centre could be within `reach` of (x, y) (bucket order; tie-break by `_gi`).
  eachEnemyNear(x, y, reach, fn) { this.eachNear(this.egrid, x, y, reach, fn); },

  // Nearest alive enemy; ties keep scene.enemies order. pred (optional) filters candidates.
  nearestEnemyMatch(x, y, pred) {
    if (this.egrid.count === 0) return null;
    const enemies = this.scene.enemies;
    let best = null, bestD2 = Infinity;
    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      if (!e.alive || (pred && !pred(e))) continue;
      const dx = e.x - x, dy = e.y - y, d2 = dx * dx + dy * dy;
      if (d2 < bestD2) { bestD2 = d2; best = e; }
    }
    return best;
  },

  // Player structures (Keep, lane towers, buildings) whose edge is within r. A shielded Keep is skipped so a
  // boss slam does not count it as a nearby structure (its damage would be 0 anyway).
  structuresInRadius(x, y, r) {
    const sc = this.scene, out = [];
    if (sc.keep.alive && !sc.keep.invulnerable && sc.keep.edgeDist(x, y) <= r) out.push(sc.keep);
    for (const s of sc.towers) if (s.alive && s.edgeDist(x, y) <= r) out.push(s);
    for (const s of sc.buildings) if (s.alive && s.edgeDist(x, y) <= r) out.push(s);
    return out;
  },

  // Nearest enemy within range.
  nearestEnemy(x, y, range) {
    let best = null, bestD = Infinity;
    const reach = isFinite(range) ? range + this.egrid.maxR : Infinity;
    this.eachEnemyCandidate(x, y, reach, (e) => {
      const dx = e.x - x, dy = e.y - y, lim = Math.min(range, bestD) + e.radius;
      if (dx > lim || -dx > lim || dy > lim || -dy > lim) return;
      const d = Math.sqrt(dx * dx + dy * dy) - e.radius;
      if (d <= range && (d < bestD || (d === bestD && best && e._gi < best._gi))) { bestD = d; best = e; }
    });
    return best;
  },

  // Single closest enemy by centre distance within `range` (zero allocation, no sort, exact `_gi` tie-break).
  closestEnemyCenter(x, y, range, exclude) {
    let best = null, bestD2 = Infinity;
    const finite = isFinite(range), reach = finite ? range + this.egrid.maxR : Infinity;
    this.eachEnemyCandidate(x, y, reach, (e) => {
      if (exclude && exclude.has(e)) return;
      const dx = e.x - x, dy = e.y - y, d2 = dx * dx + dy * dy;
      if (finite) {
        const rr = range + e.radius;
        if (d2 > rr * rr) return;
      }
      if (d2 < bestD2 || (d2 === bestD2 && best && e._gi < best._gi)) { bestD2 = d2; best = e; }
    });
    return best;
  },

  // Up to `k` closest enemies by centre distance within `range` (avoids sorting large packs when k is small).
  closestEnemiesCenter(x, y, range, k, exclude) {
    if (k <= 0) return [];
    if (k === 1) { const one = this.closestEnemyCenter(x, y, range, exclude); return one ? [one] : []; }
    const out = [], ds = [];
    const finite = isFinite(range), reach = finite ? range + this.egrid.maxR : Infinity;
    this.eachEnemyCandidate(x, y, reach, (e) => {
      if (exclude && exclude.has(e)) return;
      const dx = e.x - x, dy = e.y - y, d2 = dx * dx + dy * dy;
      if (finite) {
        const rr = range + e.radius;
        if (d2 > rr * rr) return;
      }
      let pos = out.length;
      if (pos === k) {
        const lastD = ds[k - 1];
        if (d2 > lastD || (d2 === lastD && e._gi >= out[k - 1]._gi)) return;
        pos = k - 1;
      } else {
        out.push(e); ds.push(d2);
      }
      while (pos > 0 && (d2 < ds[pos - 1] || (d2 === ds[pos - 1] && e._gi < out[pos - 1]._gi))) {
        out[pos] = out[pos - 1]; ds[pos] = ds[pos - 1];
        pos--;
      }
      out[pos] = e; ds[pos] = d2;
    });
    return out;
  },

  // Enemies sorted by distance (for chain lightning etc.), in scene.enemies order on ties.
  enemiesByDistance(x, y, range, exclude) {
    const out = [], finite = isFinite(range);
    const reach = finite ? range + this.egrid.maxR : Infinity;
    this.eachEnemyCandidate(x, y, reach, (e) => {
      if (exclude && exclude.has(e)) return;
      const dx = e.x - x, dy = e.y - y, rr = range + e.radius;
      if (!finite || dx * dx + dy * dy <= rr * rr) out.push(e);
    });
    if (out.length > 1) {
      out.sort((a, b) => {
        const da = (a.x - x) * (a.x - x) + (a.y - y) * (a.y - y);
        const db = (b.x - x) * (b.x - x) + (b.y - y) * (b.y - y);
        return da - db || a._gi - b._gi;
      });
    }
    return out;
  },

  angleDiff(a, b) {
    let d = b - a;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    return d;
  },

  onStatusApplied(unit, kind) {
    if (unit.team === 'enemy' && unit.status.shockT > 0 && unit.status.comboCd <= 0) {
      this.handleCombos(unit, { [kind]: true, source: unit._lastHitBy || null }, 0);
    }
  },

  handleCombos(target, opts, dmg) {
    const s = target.status, C = CONFIG.combos;
    const isImpact = opts.elem === 'impact' || (opts.knock && opts.knock.force >= C.impactKnockMin);
    if (s.comboCd <= 0) {
      let triggered = null, def = null;
      if (isImpact && (s.frozen || s.slowT > 0)) { triggered = 'shatter'; def = C.shatter; }
      else if ((opts.elem === 'shock' && (s.vulnT > 0 || s.markT > 0)) || ((opts.vuln || opts.mark) && s.shockT > 0)) { triggered = 'overload'; def = C.overload; }
      else if ((opts.elem === 'burn' && s.toxicT > 0) || (opts.elem === 'toxic' && s.burnT > 0)) { triggered = 'combustion'; def = C.combustion; }
      if (triggered) {
        s.comboCd = C.cooldown;
        const cDmg = Math.round(dmg * def.mul + def.bonusFlat);
        for (const e of this.enemiesInRadius(target.x, target.y, def.radius)) {
          e.status.comboCd = C.cooldown;
          this.dealDamage(e, cDmg, { source: opts.source, combo: true, color: def.color });
          if (e.alive && def.stun) e.applyStun(def.stun);
        }
        Feel.ring(target.x, target.y, def.radius, Area.ally, { from: 8, duration: 280 });
        Feel.floatText(target.x, headY(target) - 18, def.name + '!', def.color, 13, 750);
        Sfx.play(triggered === 'shatter' ? 'comboShatter' : triggered === 'overload' ? 'comboOverload' : 'comboCombustion');
      }
    }
    if (opts.elem === 'burn') s.burnT = C.tagDuration;
    else if (opts.elem === 'toxic') s.toxicT = C.tagDuration;
    else if (opts.elem === 'shock') s.shockT = C.tagDuration;
  },
};
