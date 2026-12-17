// Damage, targeting queries and shared combat helpers.

const Combat = {
  scene: null,
  init(scene) { this.scene = scene; },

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
      if (target.vulnMul) amount *= target.vulnMul;   // War Banner, Hunter's Mark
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
        Feel.damageNumber(target.x, headY(target) - 6, dmg, { crit: opts.crit, color, small: !opts.source || !opts.source.isHero && !opts.skill });
      } else if (target.isHero && hpDmg > 0) {
        Feel.damageNumber(target.x, headY(target) - 6, hpDmg, { color: '#ff5c5c' });
      }
    }

    if (opts.knock && target.applyKnock) target.applyKnock(opts.knock.x, opts.knock.y, opts.knock.force);

    // lifesteal: the hero's `lifesteal` stat on basic attacks, `skillLifesteal` on skill hits. Only damage the hero
    // deals to enemies heals: never thorns reflections, and never hits made by a summon (`opts.summon`), even though
    // those carry the hero as source and the skill id.
    if (src && src.isHero && src.alive && target.team === 'enemy' && !opts.thorns && !opts.summon) {
      const ls = opts.isAttack ? src.stats.lifesteal : opts.skill ? src.stats.skillLifesteal : 0;
      if (ls > 0) src.heal(hpDmg * ls);
    }
    // thorns (hero hit by melee)
    if (target.isHero && opts.melee && hpDmg > 0 && src && src.alive && target.stats.thorns > 0) {
      const tDmg = hpDmg * target.stats.thorns;
      this.dealDamage(src, tDmg, { source: target, noNumber: false, color: '#7cd67c', thorns: true });
      Synergies.onThorns(target, tDmg);
    }

    // elemental combos & tags (enemies only, non-recursive)
    if (target.team === 'enemy' && !opts.combo && !opts.thorns && hpDmg > 0) {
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
    for (const p of this.scene.players) p.matchStats.onDamage(target, Math.min(hpDmg, Math.max(0, hpBefore)), opts, killed);
    // balance simulation: attribute damage and kills to their source
    if (this.scene.recorder) this.scene.recorder.onDamage(target, Math.min(hpDmg, Math.max(0, hpBefore)), opts, killed);
    return hpDmg;
  },

  // Enemies within r.
  enemiesInRadius(x, y, r) {
    const out = [];
    for (const e of this.scene.enemies) {
      if (!e.alive) continue;
      const rr = r + e.radius;
      if ((e.x - x) ** 2 + (e.y - y) ** 2 <= rr * rr) out.push(e);
    }
    return out;
  },

  playerUnitsInRadius(x, y, r) {
    const out = [];
    for (const h of this.scene.heroes) {
      if (!h.alive || h.invulnerable) continue;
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

  // Nearest enemy within range.
  nearestEnemy(x, y, range) {
    let best = null, bestD = Infinity;
    for (const e of this.scene.enemies) {
      if (!e.alive) continue;
      const dx = e.x - x, dy = e.y - y, reach = Math.min(range, bestD) + e.radius;
      if (dx > reach || -dx > reach || dy > reach || -dy > reach) continue;   // cheap box reject before the sqrt
      const d = Math.sqrt(dx * dx + dy * dy) - e.radius;
      if (d <= range && d < bestD) { bestD = d; best = e; }
    }
    return best;
  },

  // Enemies sorted by distance (for chain lightning etc.)
  enemiesByDistance(x, y, range, exclude) {
    return this.scene.enemies
      .filter(e => e.alive && !(exclude && exclude.has(e)) && Math.hypot(e.x - x, e.y - y) - e.radius <= range)
      .sort((a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y));
  },

  angleDiff(a, b) {
    let d = b - a;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    return d;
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
        Feel.ring(target.x, target.y, def.radius, def.ringColor, { from: 8, duration: 280, width: 5, fill: true });
        Feel.floatText(target.x, headY(target) - 18, def.name + '!', def.color, 13, 750);
      }
    }
    if (opts.elem === 'burn') s.burnT = C.tagDuration;
    else if (opts.elem === 'toxic') s.toxicT = C.tagDuration;
    else if (opts.elem === 'shock') s.shockT = C.tagDuration;
  },
};
