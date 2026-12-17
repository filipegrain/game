// Boss Relics (Protocolos de Chefe): offered once per boss wave cleared (1 of CONFIG.relicPickCount random
// unowned relics). Per player (Player.relics). Priority in the same pause: Ascension -> Relics -> ItemPicks.

class Relics {
  constructor(scene, player) {
    this.scene = scene;
    this.player = player;
    this.hero = player.hero;
    this.owned = [];     // relic keys
    this.pending = 0;
    this.choices = null; // relic keys on offer, or null
  }

  has(key) { return this.owned.includes(key); }

  pool() {
    return Object.keys(CONFIG.relics).filter(k => !this.owned.includes(k));
  }

  grant() {
    if (!this.pool().length) return;
    this.pending++;
    if (!this.choices) this.offer();
  }

  offer() {
    if (this.player.ascension && this.player.ascension.choices) return;   // ascension comes first
    const pool = this.pool();
    if (!pool.length) { this.pending = 0; return; }
    const out = Phaser.Utils.Array.Shuffle(pool.slice()).slice(0, CONFIG.relicPickCount);
    this.choices = out;
    if (this.player.bot) { this.pick(this.player.bot.chooseRelic(out)); return; }
    Sfx.play('ready');
    this.scene.events.emit('relicChoices', out, this.player);
  }

  pick(key) {
    if (!this.choices || !this.choices.includes(key)) return false;
    const h = this.hero, def = CONFIG.relics[key];
    if (!this.owned.includes(key)) this.owned.push(key);
    h.recalcStats();
    if (key === 'warEng' || key === 'vanguardLink') {
      for (const b of this.scene.buildings) if (b.alive && b.applyKeepLevel) b.applyKeepLevel(this.scene.keep.level);
      for (const tw of this.scene.towers) if (tw.alive && tw.applyKeepLevel) tw.applyKeepLevel(this.scene.keep.level);
      for (const a of this.scene.allies) if (a.alive && a.isCreep && a.applyKeepLevel) a.applyKeepLevel(this.scene.keep.level);
    }
    if (this.player.isLocal) Sfx.play('buy');
    if (h.alive) {
      Feel.ring(h.x, h.y, 110, def.color, { from: 10, duration: 500, width: 5, fill: true });
      Feel.burst(h.x, h.y, def.color, 18);
      Feel.floatText(h.x, headY(h) - 24, def.name.toUpperCase(), '#38bdf8', 15, 1200);
    }
    this.choices = null;
    this.pending--;
    this.scene.events.emit('relicPicked', key, this.player);
    if (this.pending > 0) this.offer();
    else if (this.player.picks && this.player.picks.pending > 0 && !this.player.picks.choices) {
      this.player.picks.offer();
    }
    return true;
  }

  static structMul(scene) {
    return scene && scene.hasTeamRelic && scene.hasTeamRelic('warEng') ? 1 + CONFIG.relics.warEng.structMul : 1;
  }

  static allyMul(scene) {
    return scene && scene.hasTeamRelic && scene.hasTeamRelic('vanguardLink') ? 1 + CONFIG.relics.vanguardLink.allyMul : 1;
  }

  static nearAllies(hero, r) {
    for (const a of hero.scene.allies) if (a.alive && Math.hypot(a.x - hero.x, a.y - hero.y) <= r) return true;
    for (const h of hero.scene.heroes) if (h !== hero && h.alive && Math.hypot(h.x - hero.x, h.y - hero.y) <= r) return true;
    return false;
  }

  static applyStats(hero, s) {
    if (hero.hasRelic('unstable')) {
      s.cdr += CONFIG.relics.unstable.cdr;
      s.skillDamage += CONFIG.relics.unstable.skillDmg;
    }
    if (hero.hasRelic('kineticBarrier')) {
      s.armor += CONFIG.relics.kineticBarrier.armor;
      s.attackCdr += CONFIG.relics.kineticBarrier.attackCdr;
    }
  }

  static heroDamageMul(hero) {
    return hero.hasRelic('vanguardLink') && Relics.nearAllies(hero, CONFIG.relics.vanguardLink.auraRange)
      ? 1 + CONFIG.relics.vanguardLink.heroDmg : 1;
  }

  static onCast(hero) {
    if (hero.hasRelic('unstable')) {
      hero.hp = Math.max(1, Math.round(hero.hp * (1 - CONFIG.relics.unstable.hpCost)));
    }
    if (hero.hasRelic('overclock')) {
      const oc = CONFIG.relics.overclock;
      for (const b of hero.scene.buildings) {
        if (b.alive && b.applyBoost && b.edgeDist(hero.x, hero.y) <= oc.radius) {
          b.applyBoost(oc.duration, 1 + oc.rateMul);
          Feel.ring(b.x, b.y, 34, oc.color, { from: 4, duration: 240, width: 2 });
        }
      }
    }
  }

  static updateHero(hero, dt) {
    if (hero.cryoShatterCd > 0) hero.cryoShatterCd = Math.max(0, hero.cryoShatterCd - dt);
    if (!hero.hasRelic('orbitalSalvo')) return;
    const os = CONFIG.relics.orbitalSalvo;
    hero.salvoT -= dt;
    if (hero.salvoT > 0) return;
    hero.salvoT = os.every;
    let best = null;
    for (const e of hero.scene.enemies) {
      if (e.alive && Math.hypot(e.x - hero.x, e.y - hero.y) <= os.range && (!best || e.hp > best.hp)) best = e;
    }
    if (!best) return;
    const dmg = hero.skillDamage(os.dmgBase) + os.adMul * hero.stats.damage;
    for (const e of Combat.enemiesInRadius(best.x, best.y, os.radius)) {
      Combat.dealDamage(e, dmg, { source: hero, relic: true, elem: 'burn', color: '#ff5030' });
    }
    Feel.ring(best.x, best.y, os.radius, os.color, { from: 10, duration: 360, width: 6, fill: true });
    Feel.burst(best.x, best.y, os.color, 16);
    Sfx.play('meteor');
  }

  static killHealFrac(hero) {
    return hero.hasRelic('kaijuHarvest') ? CONFIG.relics.kaijuHarvest.killHeal : 0;
  }

  static damageMul(src, target) {
    if (src && src.isHero && target.team === 'enemy' && src.hasRelic && src.hasRelic('cryoShatter') && (target.status.slowT > 0 || target.status.frozen)) {
      return 1 + CONFIG.relics.cryoShatter.slowVuln;
    }
    return 1;
  }

  static onEnemyKill(src, target, opts) {
    if (!src || !src.isHero || !src.hasRelic || !src.hasRelic('cryoShatter')) return;
    if (target.team !== 'enemy' || opts.combo || !(target.status.slowT > 0 || target.status.frozen)) return;
    const R = CONFIG.relics.cryoShatter;
    if (R.shatterCd && src.cryoShatterCd > 0) return;
    if (R.shatterCd) src.cryoShatterCd = R.shatterCd;
    const sDmg = Math.min(R.shatterCapBase + src.level * R.shatterCapPerLevel, Math.round(target.maxHp * R.shatterMul));
    for (const e of Combat.enemiesInRadius(target.x, target.y, R.shatterRadius)) {
      if (e !== target) Combat.dealDamage(e, sDmg, { source: src, combo: true, relic: true, color: '#67e8f9' });
    }
    Feel.ring(target.x, target.y, R.shatterRadius, 0x67e8f9, { from: 6, duration: 240, width: 4 });
  }

  static onBuildingDie(b) {
    const sc = b.scene;
    if (!sc.hasTeamRelic || !sc.hasTeamRelic('warEng')) return;
    const W = CONFIG.relics.warEng;
    for (const e of Combat.enemiesInRadius(b.x, b.y, W.explodeRadius)) {
      Combat.dealDamage(e, W.explodeDmg * b.keepMul, { source: b, elem: 'burn', knock: { x: e.x - b.x, y: e.y - b.y, force: 180 } });
    }
    Feel.ring(b.x, b.y, W.explodeRadius, W.color, { from: 10, duration: 320, width: 5, fill: true });
    if (b.owner && b.owner.economy) b.owner.economy.add(Math.round(b.invested * W.refund), b.x, b.y - 10, 'sell');
  }
}

const Synergies = {
  sync(hero) {
    const prevSyn = hero.synergies || new Set();
    const nextSyn = new Set();
    for (const id in CONFIG.synergies) {
      if (CONFIG.synergies[id].req.every(k => (hero.itemLevels[k] || 0) >= 2)) nextSyn.add(id);
    }
    hero.synergies = nextSyn;
    for (const id of nextSyn) {
      if (prevSyn.has(id)) continue;
      const syn = CONFIG.synergies[id];
      if (hero.alive && !hero.scene.simJob && !hero.scene.online) {
        Feel.ring(hero.x, hero.y, 100, syn.color, { from: 8, duration: 480, width: 5, fill: true });
        Feel.floatText(hero.x, headY(hero) - 28, 'SINERGIA: ' + syn.name.toUpperCase(), '#ffd23f', 15, 1300);
        if (hero.player && hero.player.isLocal) Sfx.play('levelup');
      }
      if (hero.player) hero.scene.events.emit('synergyUnlocked', id, hero.player);
    }
  },

  moveMul(hero) {
    return (hero.tempoT > 0 ? 1 + CONFIG.synergies.lethalTempo.speedMul : 1) *
      (hero.aegisMoveT > 0 ? 1 + CONFIG.synergies.aegisWard.speedMul : 1);
  },

  skillCritBonus(hero) {
    return hero.hasSynergy('plasmaNova') ? CONFIG.synergies.plasmaNova.critDmg : 0;
  },

  shieldRechargeCut(hero) {
    return hero.hasSynergy('vampHull') ? CONFIG.synergies.vampHull.rechargeCut : 0;
  },

  wardTimeMul(hero) {
    return hero.hasSynergy('aegisWard') ? CONFIG.synergies.aegisWard.wardTimeMul : 1;
  },

  onCast(hero, def) {
    if (!hero.hasSynergy('plasmaNova')) return;
    const pn = CONFIG.synergies.plasmaNova, nDmg = hero.skillDamage(pn.novaBase) * pn.novaDmg;
    for (const e of Combat.enemiesInRadius(hero.x, hero.y, pn.novaRadius)) {
      Combat.dealDamage(e, nDmg, { source: hero, skill: def.id, elem: 'burn', color: '#f59e0b' });
    }
    Feel.ring(hero.x, hero.y, pn.novaRadius, pn.color, { from: 8, duration: 260, width: 4 });
  },

  onRaiseWard(hero) {
    if (hero.hasSynergy('aegisWard')) hero.aegisMoveT = CONFIG.synergies.aegisWard.duration;
  },

  onAttack(hero, crit) {
    if (crit && hero.hasSynergy('lethalTempo')) {
      const lt = CONFIG.synergies.lethalTempo;
      hero.applyAtkSpeed(lt.atkSpeed, lt.duration, 'lethalTempo');
      hero.tempoT = lt.duration;
    }
    if (hero.hasSynergy('hyperPulse')) {
      const hp = CONFIG.synergies.hyperPulse;
      if (hero.spellbladeT > 0) hero.spellbladeT += hp.extend;
      if (hero.cooldowns[ULT_KEY] > 0) hero.cooldowns[ULT_KEY] = Math.max(1e-3, hero.cooldowns[ULT_KEY] - hp.ultCdr);
    }
  },

  onFrostfireNova(hero, x, y, novaDmg) {
    if (hero.hasSynergy('arcticStorm')) {
      hero.chainFrom({ x, y, alive: true }, novaDmg, CONFIG.synergies.arcticStorm.chain);
    }
  },

  onChainHit(hero, enemy) {
    if (hero.hasSynergy('arcticStorm') && enemy.alive) {
      enemy.applySlow(CONFIG.synergies.arcticStorm.slow, CONFIG.synergies.arcticStorm.slowTime);
    }
  },

  onThorns(hero, tDmg) {
    if (hero.hasSynergy && hero.hasSynergy('vampHull')) hero.heal(tDmg * CONFIG.synergies.vampHull.thornsHeal);
  },
};
