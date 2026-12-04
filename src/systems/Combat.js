// Damage, targeting queries and shared combat helpers.

const Combat = {
  scene: null,
  init(scene) { this.scene = scene; },

  armorMul(armor) { return 20 / (20 + Math.max(-10, armor || 0)); },

  // Structure HP regeneration, the inverse of dealDamage: `pct` is the fraction of max HP restored per second.
  regen(obj, pct, dt) { if (obj.hp < obj.maxHp) obj.hp = Math.min(obj.maxHp, obj.hp + obj.maxHp * pct * dt); },

  // opts: { source, melee, crit, skill, knock: {x, y, force}, structureMul, noNumber, lifesteal, color, isAttack }
  // target hooks: absorb(dmg, opts) -> damage a shield soaks before HP, onDamaged(dmg, opts), onKill(target) for a source's kill.
  dealDamage(target, amount, opts = {}) {
    if (!target || !target.alive || target.invulnerable) return 0;
    const src = opts.source;
    if (target.neutral && !(src && src.isHero)) return 0;   // only the hero fights neutral camps
    if (target.isHero) { amount = target.kit.onIncoming(amount, opts); if (amount <= 0) return 0; }   // War Cry, Riposte
    if (target.vulnMul) amount *= target.vulnMul;   // War Banner, Hunter's Mark
    const armor = target.getArmor ? target.getArmor() : (target.armor || 0);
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
        Feel.damageNumber(target.x, headY(target) - 6, dmg, { crit: opts.crit, color: opts.color, small: !opts.source || !opts.source.isHero && !opts.skill });
      } else if (target.isHero && hpDmg > 0) {
        Feel.damageNumber(target.x, headY(target) - 6, hpDmg, { color: '#ff5c5c' });
      }
    }

    if (opts.knock && target.applyKnock) target.applyKnock(opts.knock.x, opts.knock.y, opts.knock.force);

    // lifesteal: hero basic attacks
    const ls = src && src.isHero && opts.isAttack ? src.stats.lifesteal : 0;
    if (ls > 0 && src.alive) src.heal(hpDmg * ls);
    // thorns (hero hit by melee)
    if (target.isHero && opts.melee && hpDmg > 0 && src && src.alive && target.stats.thorns > 0) {
      this.dealDamage(src, hpDmg * target.stats.thorns, { source: target, noNumber: false, color: '#7cd67c', thorns: true });
    }

    let killed = false;
    if (target.hp <= 0 && target.alive) {
      target.hp = 0;
      target.die(src);
      killed = !target.alive;
    }
    if (killed && src && src.onKill) src.onKill(target);
    // balance simulation: attribute damage and kills to their source
    if (this.scene.recorder) this.scene.recorder.onDamage(target, Math.min(hpDmg, Math.max(0, hpBefore)), opts, killed);
    return hpDmg;
  },

  // Enemies (including neutrals unless hostileOnly) within r.
  enemiesInRadius(x, y, r, hostileOnly = false) {
    const out = [];
    for (const e of this.scene.enemies) {
      if (!e.alive || (hostileOnly && e.neutral)) continue;
      const rr = r + e.radius;
      if ((e.x - x) ** 2 + (e.y - y) ** 2 <= rr * rr) out.push(e);
    }
    return out;
  },

  playerUnitsInRadius(x, y, r) {
    const out = [];
    const h = this.scene.hero;
    if (h && h.alive && !h.invulnerable) {
      const rr = r + h.radius;
      if ((h.x - x) ** 2 + (h.y - y) ** 2 <= rr * rr) out.push(h);
    }
    for (const a of this.scene.allies) {
      if (!a.alive) continue;
      const rr = r + a.radius;
      if ((a.x - x) ** 2 + (a.y - y) ** 2 <= rr * rr) out.push(a);
    }
    return out;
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

  // Nearest enemy within range. Neutrals count only if `filter` accepts them (default: hostile enemies only).
  nearestEnemy(x, y, range, filter = Combat.hostile) {
    let best = null, bestD = Infinity;
    for (const e of this.scene.enemies) {
      if (!e.alive) continue;
      const dx = e.x - x, dy = e.y - y, reach = Math.min(range, bestD) + e.radius;
      if (dx > reach || -dx > reach || dy > reach || -dy > reach) continue;   // cheap box reject before the sqrt
      if (!filter(e)) continue;
      const d = Math.sqrt(dx * dx + dy * dy) - e.radius;
      if (d <= range && d < bestD) { bestD = d; best = e; }
    }
    return best;
  },

  hostile(e) { return !e.neutral; },

  // Hostile enemies sorted by distance (for chain lightning etc.)
  enemiesByDistance(x, y, range, exclude) {
    return this.scene.enemies
      .filter(e => e.alive && !e.neutral && !(exclude && exclude.has(e)) && Math.hypot(e.x - x, e.y - y) - e.radius <= range)
      .sort((a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y));
  },

  angleDiff(a, b) {
    let d = b - a;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    return d;
  },
};
