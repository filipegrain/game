// A player's hero (Player.hero): MOBA-style movement, auto-attacks, skills, items, levels. Its events carry the hero
// (or its Player), so the HUD reacts only to the local player's.

const SKILL_KEYS = ['Q', 'W', 'E', 'R'];   // Q/W/E: the regular picks (CONFIG.heroCommon.skillPicks) in order; R: the ultimate
const REGULAR_KEYS = SKILL_KEYS.slice(0, -1);
const ULT_KEY = SKILL_KEYS[SKILL_KEYS.length - 1];
// How an ultimate stands out wherever skills are listed (menu, loading screen, HUD): accent text/badges/picked rim,
// the HUD tile's fill and rim, and an unpicked menu card's rim.
const ULT_STYLE = { accent: 0xffb347, css: '#ffb347', tile: 0x4a2a1c, rim: 0xff8c2a, idleRim: 0x6b3a14 };
// Every mech's native skill (CONFIG.jetpack): fixed key, not part of SKILL_KEYS (never picked or ascended).
const NATIVE_KEY = CONFIG.jetpack.key;
const NATIVE_NOTE = NATIVE_KEY + ' · ' + CONFIG.jetpack.name + ' (nativa)';
const NATIVE_STYLE = { tile: 0x123a46, rim: CONFIG.jetpack.color, css: '#7dd3fc' };   // the native slot's HUD colours, wherever it is listed
const HUD_KEYS = [...SKILL_KEYS, NATIVE_KEY];   // every skill slot the HUD draws, in order (the native jetpack last)
const HERO_KITS = { warrior: () => WarriorKit, mage: () => MageKit, archer: () => ArcherKit };   // kits load after Hero

class Hero extends Unit {
  // The valid ids of a list (default: the hero's whole skill table, in table order) split into regular skills and
  // ultimates.
  static splitSkills(heroKey, ids = Object.keys(CONFIG.skills[heroKey])) {
    const S = CONFIG.skills[heroKey], ok = ids.filter(id => S[id]);
    return { regular: ok.filter(id => !S[id].ult), ults: ok.filter(id => S[id].ult) };
  }

  // A full loadout in SKILL_KEYS order from any list of skill ids: the valid regular picks, then the ultimate. Missing
  // slots take the hero's first unpicked skills, so an old three-skill save gets the default ultimate.
  static loadout(heroKey, ids = []) {
    const picked = Hero.splitSkills(heroKey, ids), all = Hero.splitSkills(heroKey);
    const reg = [...new Set([...picked.regular, ...all.regular])];
    return [...reg.slice(0, CONFIG.heroCommon.skillPicks), picked.ults[0] || all.ults[0]];
  }

  // loadout: skill ids from CONFIG.skills[heroKey], bound to SKILL_KEYS in order (see Hero.loadout)
  constructor(scene, heroKey, loadout, x, y) {
    const d = CONFIG.heroes[heroKey];
    super(scene, x, y, { radius: d.radius, hp: d.hp, armor: d.armor, team: 'player', color: d.color, shape: 'circle' });
    this.isHero = true;
    this.heroKey = heroKey;
    this.def = d;
    this.rotates = true;   // the shape fallback turns; the sprite hero turns by flipping (HeroSprite.sync)
    this.level = 1;
    this.skillIds = {};      // key -> skill id
    this.skillDefs = {};     // key -> base def from CONFIG.skills[heroKey][id]
    this.skillTiers = {};    // key -> ascension tier (0 base, 1, 2)
    this.cooldowns = {};
    this.cdMax = {};
    // Native jetpack (CONFIG.jetpack): its own fixed cooldown, flight time and heading
    this.jetCd = 0; this.jetT = 0; this.jetA = Math.PI; this.jetTrailT = 0;
    SKILL_KEYS.forEach((k, i) => {
      this.skillIds[k] = loadout[i];
      this.skillDefs[k] = CONFIG.skills[heroKey][loadout[i]];
      this.skillTiers[k] = 0;
      this.cooldowns[k] = 0; this.cdMax[k] = 1;
    });
    this.itemLevels = {};    // key -> level (owned items)
    this.synergies = new Set();
    this.tempoT = 0;
    this.aegisMoveT = 0;
    this.salvoT = 0;
    this.cryoShatterCd = 0;
    this.shieldHp = 0;       // Aegis Core shield
    this.shieldCd = 0;       // s until the next shield
    this.wardHp = 0;         // Runic Ward shield (a separate pool: it is spent before the Aegis shield)
    this.wardT = 0;          // s left on the Runic Ward shield
    this.spellbladeT = 0;    // s left to spend the Spellblade bonus
    this.attackCount = 0;    // basic attacks (Mage Termo-Crio passive)
    this.kills = 0;          // hero kills
    this.order = null;
    this.path = null; this.pathIdx = 0;
    this.stuckT = 0;
    this.windupT = 0; this.windupTarget = null; this.windupLen = 0;
    this.atkCd = 0;
    this.autoTarget = null;
    this.lastAttackTarget = null;
    this.needReplan = false;
    this.buffered = null;
    this.aiming = null;      // skill key waiting for a left-click (the local player's input, GameScene.pressSkill)
    this.respawnT = 0;
    this.spot = { x, y };   // respawn point in px (Player sets its player's spawn point, CONFIG.map.heroes)
    this.trailT = 0;
    this.baseHealing = false;   // recovering HP faster beside the Base (drawn by GameScene.drawBaseHeal; online: a status bit)
    this.invulnerable = false;
    this.recalcStats();
    this.hp = this.maxHp;
    this.kit = new (HERO_KITS[heroKey]())(this);
    this.airLift = 0; this.airSwell = 1;   // Leap Slam's arc (setAir)
    // the animated body; never in the balance sim (nothing is drawn there, and frames must not affect the run)
    this.sprite = scene.headless || !scene.textures.exists(SpriteBank.heroKey(heroKey)) ? null : new HeroSprite(this);
    this.redraw();
  }

  // A sprite hero stands taller than the shape body: marks and numbers sit above its head.
  get height() { return this.sprite ? this.sprite.view.height : super.height; }

  redraw(color) {
    const g = this.gfx;
    if (!g || this.scene.headless) return;
    g.clear();
    const c = color != null ? color : this.color;
    const r = this.radius;
    if (this.sprite) {   // sprite hero: a ground shadow and a hero-colour ring at the feet; flashes tint the sprite
      if (!Feel.enabled) return;
      const V = this.sprite.view, w = r * V.ground, sq = CONFIG.view.squash;
      drawShadow(g, 0, 0, w * 2.3, w * 2.3 * sq);
      g.lineStyle(2, this.color, V.ringAlpha); g.strokeEllipse(0, 0, w * 2.1, w * 2.1 * sq);
      this.sprite.tint(color, this.status.frozen);
      return;
    }
    drawBody(g, 'circle', r, c, this.faceAngle(), (g) => {
      g.fillStyle(c, 1); g.fillCircle(0, 0, r);
      g.lineStyle(2.5, 0xffffff, 0.95); g.strokeCircle(0, 0, r);
      g.fillStyle(0xffffff, 1);
      g.fillTriangle(r + 7, 0, r - 2, -6, r - 2, 6);
      if (this.kit) this.kit.drawEmblem(g);   // the first redraw (from Unit) comes before the kit exists
    });
  }

  // ------------------------------------------------------------ stats
  // A hero def's stats at a level before items (attackSpeed is a multiplier of def.attackRate). The wiki reads it too.
  static levelStats(d, level) {
    const pl = d.perLevel, lv = level - 1;
    return {
      maxHp: d.hp + pl.hp * lv, damage: d.damage + pl.damage * lv, armor: d.armor,
      speed: d.speed * (1 + Math.min(CONFIG.heroCommon.speedGrowthCap, pl.speed * lv)),
      attackSpeed: 1 + pl.attackSpeed * lv, hpRegen: d.hpRegen + pl.hpRegen * lv,
    };
  }

  // Seconds dead before respawning at a level on a wave: the level part is capped, the late-wave part is not.
  static respawnTime(level, wave) {
    const hc = CONFIG.heroCommon, mul = CONFIG.diff.respawnMul ?? 1;
    return (Math.min(hc.respawnBase + hc.respawnPerLevel * level, hc.respawnMax) + hc.respawnPerWave * Math.max(0, wave - hc.respawnWaveFrom)) * mul;
  }

  // Scaled stats for a mech's unique passive at a given level (rank improves automatically every passiveEvery levels).
  static passiveStats(heroKey, level = 1) {
    const def = CONFIG.passives[heroKey];
    const rank = 1 + Math.floor(level / CONFIG.heroCommon.passiveEvery), up = rank - 1;
    return Object.assign({ def, rank }, Hero.PASSIVES[heroKey].stats(def, up));
  }

  static passiveSummary(heroKey, level = 1) {
    return Hero.PASSIVES[heroKey].summary(Hero.passiveStats(heroKey, level));
  }

  static passiveColor(heroKey) {
    return '#' + CONFIG.passives[heroKey].color.toString(16).padStart(6, '0');
  }

  passiveStats() { return Hero.passiveStats(this.heroKey, this.level); }

  hasSynergy(id) { return this.synergies && this.synergies.has(id); }
  hasRelic(id) { return !!(this.player && this.player.relics && this.player.relics.has(id)); }

  recalcStats() {
    const d = this.def;
    const s = {
      ...Hero.levelStats(d, this.level),
      cdr: 0, lifesteal: 0, skillLifesteal: 0, thorns: 0, skillDamage: 0,
      critChance: 0, critDamage: 0, shield: 0, ward: 0, killHeal: 0, spellblade: 0, itemDamage: 0, attackCdr: 0,
      acquireRange: d.acquireRange,
    };
    for (const key in this.itemLevels) {
      if (!CONFIG.items[key]) continue;
      const st = CONFIG.items[key].stats, n = this.itemLevels[key];
      for (const k in st) {
        if (k === 'hp') s.maxHp += st[k] * n;
        else if (k === 'attackSpeed') s.attackSpeed += st[k] * n;
        else s[k] = (s[k] || 0) + st[k] * n;
      }
    }
    for (const k in CONFIG.itemCaps) s[k] = Math.min(CONFIG.itemCaps[k], s[k]);
    s.damage += s.itemDamage;   // Iron Sword: attack damage with its own cap
    Relics.applyStats(this, s);
    Synergies.sync(this);
    const oldMax = this.maxHp;
    const oldShieldMax = this.stats && this.stats.shield ? Math.round(oldMax * this.stats.shield) : 0;
    this.stats = s;
    this.maxHp = Math.round(s.maxHp);
    this.armor = s.armor;
    if (this.maxHp > oldMax) this.hp += this.maxHp - oldMax;
    this.hp = Math.min(this.hp, this.maxHp);
    if (s.shield > 0) {
      const newShieldMax = Math.round(this.maxHp * s.shield);
      if (this.shieldHp > 0) this.shieldHp = Math.min(newShieldMax, this.shieldHp + Math.max(0, newShieldMax - oldShieldMax));
    } else this.shieldHp = 0;
  }

  itemStatSum(stat) {
    let sum = 0;
    for (const ik in this.itemLevels) {
      const it = CONFIG.items[ik];
      if (it && it.stats[stat]) sum += it.stats[stat] * this.itemLevels[ik];
    }
    return sum;
  }

  get moveSpeed() {
    return this.stats.speed * this.speedMul * this.kit.moveMul * Synergies.moveMul(this);
  }

  // ------------------------------------------------------------ skill scaling by level
  skillDamage(base) {
    return base * (1 + CONFIG.heroCommon.skillScaling.damage * (this.level - 1)) * (1 + this.stats.skillDamage) * Relics.heroDamageMul(this);
  }
  skillRadius(base) { return base * (1 + CONFIG.heroCommon.skillScaling.radius * (this.level - 1)); }
  skillDuration(base) { return base * (1 + CONFIG.heroCommon.skillScaling.duration * (this.level - 1)); }
  levelCdr() { const sc = CONFIG.heroCommon.skillScaling; return Math.min(sc.cdrCap, sc.cdr * (this.level - 1)); }
  skillCooldown(key) {
    const cdr = 1 - (1 - this.levelCdr()) * (1 - this.stats.cdr);
    return this.skillDef(key).cd * (1 - Math.min(CONFIG.heroCommon.totalCdrCap, cdr));
  }

  // The skill's def with its ascension tiers merged in (base -> up[0] -> up[1] -> … up to ascensionMax).
  // Always a fresh object, so callers may tweak it without touching CONFIG. The display name stays the base
  // name; the current upgrade name is exposed as tierName.
  skillDef(key) {
    const base = this.skillDefs[key], tiers = base.up || [];
    const n = Math.min(this.skillTiers[key] || 0, CONFIG.heroCommon.ascensionMax, tiers.length);
    const def = Object.assign({}, base);
    for (let i = 0; i < n; i++) Object.assign(def, tiers[i]);
    def.tier = n;
    def.name = base.name;
    if (n) def.tierName = tiers[n - 1].name;
    return def;
  }

  // One HUD slot's state for any key in HUD_KEYS. The native jetpack has no picked def, tiers or learned cooldown,
  // so its slot reads CONFIG.jetpack and jetCd; a picked skill reads its merged def (skillDef) and cooldown.
  skillSlot(key, out) {
    if (key === NATIVE_KEY) {
      if (out && out.native) { out.cd = this.jetCd; return out; }
      return { native: true, def: CONFIG.jetpack, tier: 0, cd: this.jetCd, cdMax: CONFIG.jetpack.cd };
    }
    const tier = this.skillTiers[key] || 0;
    if (out && !out.native && out.tier === tier) {
      out.cd = this.cooldowns[key] || 0;
      out.cdMax = this.cdMax[key] || 1;
      return out;
    }
    return { native: false, def: this.skillDef(key), tier, cd: this.cooldowns[key] || 0, cdMax: this.cdMax[key] || 1 };
  }

  // Online client (NetWorld): the room's level, skill tiers (by SKILL_KEYS order) and item levels for this hero. Stats
  // are recomputed for what the HUD reads (damage, ranges, cooldowns); HP stays the room's.
  syncBuild(level, tiers, items, relics) {
    let changed = level !== this.level;
    this.level = level;
    if (tiers) SKILL_KEYS.forEach((k, i) => { if (this.skillTiers[k] !== tiers[i]) { this.skillTiers[k] = tiers[i]; changed = true; } });
    if (items && JSON.stringify(items) !== JSON.stringify(this.itemLevels)) { this.itemLevels = items; changed = true; }
    if (relics && this.player && this.player.relics && JSON.stringify(relics) !== JSON.stringify(this.player.relics.owned)) {
      this.player.relics.owned = relics; changed = true;
    }
    if (!changed) return;
    const hp = this.hp, maxHp = this.maxHp;
    this.recalcStats();
    this.hp = hp; this.maxHp = maxHp;
  }

  // Cooldown over: clears it and tells the HUD the skill is ready (kills and refunds reset skills early).
  resetCooldown(key) {
    this.cooldowns[key] = 0;
    this.scene.events.emit('skillReady', key, this);
  }

  get flying() { return this.jetT > 0; }

  // Flight speed: speedMul × this mech's normal move speed (speed items, synergies and slow count through moveSpeed, as on foot).
  get jetSpeed() { return this.moveSpeed * CONFIG.jetpack.speedMul; }

  // ------------------------------------------------------------ orders
  planPath(x, y, keepStuck = false) {
    const p = this.scene.pathing;
    const dest = p.nearestWalkable(x, y, this.radius, this.ghost);
    if (p.los(this.x, this.y, dest.x, dest.y, this.radius, this.ghost)) this.path = [dest];
    else this.path = p.findPath(this.x, this.y, dest.x, dest.y, this.radius, this.ghost) || [dest];
    this.pathIdx = 0;
    if (!keepStuck) this.stuckT = 0;
    return dest;
  }

  cancelWindup() {
    if (this.windupT > 0 && this.sprite) this.sprite.cancelAttack();
    this.windupT = 0; this.windupTarget = null;
  }

  // A move order clicked mid-flight: the destination is snapped now, the path is planned when it lands (land()).
  queueAirOrder(type, x, y) {
    const dest = this.scene.pathing.nearestWalkable(x, y, this.radius, this.ghost);
    this.order = { type, x: dest.x, y: dest.y };
    this.path = null;
    return dest;
  }

  commandMove(x, y) {
    if (!this.alive) return null;
    this.cancelWindup();
    this.autoTarget = null;
    this.lastAttackTarget = null;
    if (this.flying) return this.queueAirOrder('move', x, y);
    const dest = this.planPath(x, y);
    this.order = { type: 'move', x: dest.x, y: dest.y };
    return dest;
  }

  commandAttack(target) {
    if (!this.alive) return;
    if (this.windupTarget && this.windupTarget !== target) this.cancelWindup();
    this.order = { type: 'attack', target };
    this.path = null;
  }

  // Priority attack target matching `ok(enemy)`, or null (used by escort summons).
  focusTarget(ok) {
    const orderTarget = this.order && this.order.type === 'attack' ? this.order.target : null;
    return [this.windupTarget, orderTarget, this.lastAttackTarget, this.autoTarget].find(ok) || null;
  }

  commandAttackMove(x, y) {
    if (!this.alive) return null;
    this.cancelWindup();
    this.autoTarget = null;
    this.lastAttackTarget = null;
    if (this.flying) return this.queueAirOrder('amove', x, y);
    const dest = this.planPath(x, y);
    this.order = { type: 'amove', x: dest.x, y: dest.y };
    return dest;
  }

  commandStop() {
    this.cancelWindup();
    this.order = null;
    this.path = null;
    this.autoTarget = null;
    this.lastAttackTarget = null;
    this.vx = 0; this.vy = 0;
  }

  // ------------------------------------------------------------ native skill: jetpack (CONFIG.jetpack)
  // Fixed-key flight: ignores terrain, flies straight forward in the direction the mech is facing. It is not a kit cast,
  // so items, relics, synergies and ascension never apply to it; while airborne the mech is
  // invulnerable, does not attack, and `flying` blocks other skills (casts buffer).
  commandJetpack() {
    const ui = this.scene.events;
    if (!this.alive) return false;
    if (this.jetCd > 0) { ui.emit('skillDenied', NATIVE_KEY, this); return false; }
    if (this.jetT > 0) return false;                      // airborne: cannot cancel or restart it
    if (this.kit.motion || this.stunned) { ui.emit('skillDenied', NATIVE_KEY, this); return false; }   // not during Charge/Leap or a stun
    const J = CONFIG.jetpack;
    this.cancelWindup();
    this.order = null; this.path = null; this.autoTarget = null;
    this.vx = 0; this.vy = 0; this.kvx = 0; this.kvy = 0;
    this.jetT = J.duration; this.jetCd = J.cd;
    this.invulnerable = true;   // until land()
    this.jetA = this.facing;
    this.facing = this.jetA;
    this.jetTrailT = 0;
    this.setAir(J.lift, 1);
    Sfx.play('jetpackStart');
    Sfx.startLoop('jet_' + this.id, 'jetpackLoop', { vol: CONFIG.audio.jetpackLoopVol, localOnly: true });
    this.syncGfx();
    return true;
  }

  updateJetpack(dt) {
    const J = CONFIG.jetpack, r = this.radius, spd = this.jetSpeed;
    this.jetT -= dt;
    const ux = Math.cos(this.jetA), uy = Math.sin(this.jetA), step = spd * dt;
    if (step > 0) {
      this.x = Phaser.Math.Clamp(this.x + ux * step, r, CONFIG.WORLD_W - r);
      this.y = Phaser.Math.Clamp(this.y + uy * step, r, CONFIG.WORLD_H - r);
      this.facing = this.jetA;
      this.vx = ux * spd; this.vy = uy * spd;
    } else { this.vx = 0; this.vy = 0; }
    this.jetTrailT -= dt;
    if (this.jetTrailT <= 0) {
      this.jetTrailT = J.trail;
      this.afterimage(Area.ally, J.trailAlpha, this.x, this.y - this.airLift);
    }
    if (this.jetT <= 0) { this.jetT = 0; this.land(); }
  }

  land() {
    const J = CONFIG.jetpack, dest = this.scene.pathing.nearestWalkable(this.x, this.y, this.radius, this.ghost);
    this.x = dest.x; this.y = dest.y;
    this.invulnerable = false;
    this.vx = 0; this.vy = 0; this.kvx = 0; this.kvy = 0;
    this.setAir();
    const o = this.order;   // a move queued mid-flight starts from the landing tile
    if (o && (o.type === 'move' || o.type === 'amove')) {
      const d = this.planPath(o.x, o.y);
      o.x = d.x; o.y = d.y;
    }
    Feel.ring(this.x, this.y, J.landRing, Area.ally, { from: 6, duration: 260, width: 3 });
    Feel.burst(this.x, this.y, Area.ally, 8);
    Sfx.stopLoop('jet_' + this.id);
    Sfx.play('jetpackLand');
    this.syncGfx();
  }

  // ------------------------------------------------------------ skills
  // Run down a buffered cast press. It expires after skillBufferTime s even while the hero cannot cast (in flight
  // or stunned), so a stale press never fires seconds later; mid-motion it is preserved (update returns on busy).
  tickBuffered(dt) {
    if (!this.buffered) return;
    this.buffered.t -= dt;
    if (this.buffered.t <= 0) this.buffered = null;
  }

  // The cast itself (GameScene.pressSkill turns key presses into it, through the `cast` command). A stunned, flying
  // or busy hero buffers it for skillBufferTime s.
  tryCast(key, x, y, fromBuffer = false) { return Feel.as(this.id, () => this.castNow(key, x, y, fromBuffer)); }

  castNow(key, x, y, fromBuffer) {
    if (!this.alive) return false;
    const def = this.skillDef(key);
    const ui = this.scene.events;
    if (this.cooldowns[key] > 0) { if (!fromBuffer) ui.emit('skillDenied', key, this); return false; }
    if (this.stunned || this.flying || this.kit.busy) {
      if (!fromBuffer) this.buffered = { key, x, y, t: CONFIG.heroCommon.skillBufferTime };
      return false;
    }
    this.cancelWindup();
    if (this.kit.cast(key, x, y) === false) {   // e.g. no target near the cursor: no cooldown
      if (!fromBuffer) ui.emit('skillDenied', key, this);
      return false;
    }
    const cd = this.skillCooldown(key);
    this.cooldowns[key] = cd; this.cdMax[key] = cd;
    Relics.onCast(this);
    Synergies.onCast(this, def);
    if (this.stats.spellblade > 0) this.spellbladeT = CONFIG.items.spellblade.effect.window;
    if (this.stats.ward > 0) this.raiseWard();
    if (this.sprite) this.sprite.cast(def);
    ui.emit('skillCast', key, this);
    return true;
  }

  shieldRechargeTime() {
    return Math.max(CONFIG.items.aegis.effect.minRecharge, CONFIG.items.aegis.effect.recharge - Synergies.shieldRechargeCut(this));
  }

  updateShield(dt) {
    if (this.stats.shield <= 0) { this.shieldHp = 0; return; }
    if (this.shieldHp > 0) return;
    this.shieldCd -= dt;
    if (this.shieldCd > 0) return;
    this.shieldHp = Math.round(this.maxHp * this.stats.shield);
    this.shieldCd = this.shieldRechargeTime();
    Feel.ring(this.x, this.y, 46, Area.ally, { from: 6, duration: 300, width: 3 });
  }

  // Runic Ward: a successful skill cast sets the ward shield to its full size for effect.time s (no stacking).
  raiseWard() {
    this.wardHp = Math.round(this.maxHp * this.stats.ward);
    this.wardT = CONFIG.items.ward.effect.time * Synergies.wardTimeMul(this);
    Synergies.onRaiseWard(this);
    Feel.ring(this.x, this.y, 42, Area.ally, { from: 6, duration: 260, width: 3 });
  }

  updateWard(dt) {
    if (this.wardT <= 0) return;
    this.wardT -= dt;
    if (this.wardT <= 0) { this.wardT = 0; this.wardHp = 0; }
  }

  // Combat.dealDamage calls this before HP is touched; returns the damage the shields soaked. Temporary ally shields
  // go first, then the short-lived Runic Ward, then the Aegis shield.
  absorb(dmg, opts = {}) {
    let absorbed = super.absorb(dmg, opts);
    if (this.wardHp > 0 && dmg > absorbed) {
      const a = Math.min(this.wardHp, dmg - absorbed);
      this.wardHp -= a; absorbed += a;
      if (this.wardHp <= 0) { this.wardHp = 0; this.wardT = 0; }
    }
    if (this.shieldHp > 0 && dmg > absorbed) {
      const a = Math.min(this.shieldHp, dmg - absorbed);
      this.shieldHp -= a; absorbed += a;
      if (this.shieldHp <= 0) {
        this.shieldHp = 0;
        this.shieldCd = this.shieldRechargeTime();
        Feel.floatText(this.x, headY(this) - 26, 'ESCUDO QUEBRADO', '#93c5fd', 12, 700);
      }
    }
    if (absorbed > 0 && !opts.noNumber) Feel.damageNumber(this.x, headY(this) - 6, absorbed, { by: this.id, on: this.id, color: '#93c5fd' });
    return absorbed;
  }

  // Combat.dealDamage calls this when this hero's hit killed something.
  onKill(target) {
    if (target.isStructure) return;
    const healFrac = this.stats.killHeal + Relics.killHealFrac(this);
    if (healFrac <= 0) return;
    this.heal(this.maxHp * healFrac);
    Feel.ring(this.x, this.y, 36, 0xef4444, { from: 4, duration: 260, width: 2 });
  }

  // A fading body copy for dash and speed trails: the current sprite frame, or the circle without sprites.
  afterimage(color = this.color, alpha = 0.5, x = this.x, y = this.y) {
    if (!Feel.enabled) return;
    if (this !== this.scene.me.hero) alpha *= CONFIG.feel.allyFx;
    if (this.sprite) this.sprite.ghost(color, alpha, x, y);
    else Feel.afterimage(x, y, 'circle', this.radius, color, 0, alpha);
  }

  // Mid-air pose: `lift` px off the ground (sprite) and the body swelled by `swell`; setAir() lands.
  setAir(lift = 0, swell = 1) {
    this.airLift = lift; this.airSwell = swell;
    if (this.gfx) this.gfx.setScale(swell);
  }

  syncGfx() {
    super.syncGfx();
    if (this.sprite) this.sprite.sync();
  }

  // Face `t` for a single instant attack without disturbing the hero's movement facing.
  snapAttack(t) {
    const f = this.facing;
    this.facing = Math.atan2(t.y - this.y, t.x - this.x);
    this.performAttack(t);
    this.facing = f;
  }

  // ------------------------------------------------------------ update
  tickCooldowns(dt) {
    for (const k in this.cooldowns) {
      if (this.cooldowns[k] > 0) {
        this.cooldowns[k] -= dt;
        if (this.cooldowns[k] <= 0) this.resetCooldown(k);
      }
    }
    if (this.jetCd > 0) {
      this.jetCd -= dt;
      if (this.jetCd <= 0) { this.jetCd = 0; this.scene.events.emit('skillReady', NATIVE_KEY, this); }
    }
  }

  update(dt) {
    this.tickCooldowns(dt);
    if (!this.alive) {
      this.baseHealing = false;
      if (this.sprite) { this.sprite.update(dt); this.sprite.sync(); }
      this.respawnT -= dt;
      this.kit.update(dt);   // lingering effects (zones, traps) keep ticking
      if (this.respawnT <= 0) this.respawn();
      return;
    }
    this.updateStatus(dt);
    if (!this.alive) return;
    if (this.sprite && !this.stunned) this.sprite.update(dt);   // stun and freeze hold the pose

    const s = this.stats;
    this.baseHealing = this.hp < this.maxHp && this.restingAtBase();
    this.hp = Math.min(this.maxHp, this.hp + this.regenRate * dt);
    if (this.spellbladeT > 0) this.spellbladeT -= dt;
    if (this.tempoT > 0) this.tempoT -= dt;
    if (this.aegisMoveT > 0) this.aegisMoveT -= dt;
    Relics.updateHero(this, dt);
    this.updateShield(dt);
    this.updateWard(dt);

    this.kit.update(dt);
    if (this.jetT > 0) {
      this.tickBuffered(dt);
      this.atkCd -= dt;
      this.updateJetpack(dt);
      this.syncGfx();
      return;
    }
    if (this.kit.busy) { this.syncGfx(); return; }
    this.integrateKnock(dt);

    this.tickBuffered(dt);
    if (this.buffered && !this.stunned) {
      const b = this.buffered;
      if (this.tryCast(b.key, b.x, b.y, true) || this.cooldowns[b.key] > 0) this.buffered = null;
    }

    if (this.stunned) { this.vx = 0; this.vy = 0; this.syncGfx(); return; }

    this.atkCd -= dt;
    if (this.windupT > 0) {
      const t = this.windupTarget;
      if (!t || !t.alive) { this.cancelWindup(); }
      else {
        this.facing = Math.atan2(t.y - this.y, t.x - this.x);
        this.windupT -= dt;
        if (this.windupT <= 0) this.performAttack(t, this.windupLen);
        this.syncGfx();
        return;
      }
    }

    const o = this.order;
    if (o && o.type === 'move') {
      if (this.followPath(dt)) this.order = null;
      if (this.kit.moveShoot && this.atkCd <= 0) {   // Rapid Fire: shoot on the move
        const t = Combat.nearestEnemy(this.x, this.y, this.def.range + this.radius);
        if (t) this.snapAttack(t);
      }
    } else if (o && o.type === 'attack') {
      if (!o.target.alive || o.target.invulnerable) this.order = null;
      else this.engage(o.target, dt);
    } else if (o && o.type === 'amove') {
      const t = this.acquire();
      if (t) this.engage(t, dt);
      else {
        if (this.needReplan) { this.planPath(o.x, o.y); this.needReplan = false; }
        if (this.followPath(dt)) this.order = null;
      }
    } else {
      const t = this.acquire();
      if (t) this.engage(t, dt);
      else { this.vx = 0; this.vy = 0; }
    }

    // movement trail when fast
    const sp = Math.hypot(this.vx, this.vy);
    if (sp > this.def.speed * 1.15) {
      this.trailT -= dt;
      if (this.trailT <= 0) { this.trailT = 0.045; this.afterimage(this.color, 0.3); }
    }
    this.syncGfx();
  }

  // Beside the Base with no enemy near: HP regenerates faster (CONFIG.keep.heal).
  restingAtBase() {
    const H = CONFIG.keep.heal, k = this.scene.keep;
    return k.alive && k.edgeDist(this.x, this.y) <= H.radius && !Combat.nearestEnemy(this.x, this.y, H.foeRange);
  }

  // HP per second right now.
  get regenRate() { return this.stats.hpRegen * (this.baseHealing ? CONFIG.keep.heal.mul : 1); }

  acquire() {
    const range = this.stats.acquireRange;
    const t = this.autoTarget;
    if (t && t.alive && t.edgeDist(this.x, this.y) <= range + 120) return t;
    this.autoTarget = Combat.nearestEnemy(this.x, this.y, range);
    return this.autoTarget;
  }

  engage(t, dt) {
    this.needReplan = true;
    const d = t.edgeDist(this.x, this.y) - this.radius;
    if (d <= this.def.range) {
      this.vx = 0; this.vy = 0;
      this.facing = Math.atan2(t.y - this.y, t.x - this.x);
      if (this.atkCd <= 0 && this.windupT <= 0) {
        const tm = this.attackTiming();
        this.windupT = this.windupLen = tm.windup;
        this.windupTarget = t;
        if (this.sprite) this.sprite.attack(tm);
      }
    } else {
      this.navigateTo(t.x, t.y, this.moveSpeed, dt, this.def.accel, 0);
    }
  }

  // Follows this.path. Returns true on arrival.
  followPath(dt) {
    if (!this.path || this.pathIdx >= this.path.length) { this.path = null; this.vx = 0; this.vy = 0; return true; }
    const wp = this.path[this.pathIdx];
    const dx = wp.x - this.x, dy = wp.y - this.y;
    const d = Math.hypot(dx, dy);
    const speed = this.moveSpeed;
    const step = speed * dt;
    if (d <= step || d < 1.5) {
      this.scene.pathing.moveUnit(this, dx, dy);
      if (d > 0.5) this.facing = Math.atan2(dy, dx);
      this.pathIdx++;
      if (this.pathIdx >= this.path.length) { this.path = null; this.vx = 0; this.vy = 0; return true; }
      return false;
    }
    const ox = this.x, oy = this.y;
    this.steer(dx / d, dy / d, speed, dt, this.def.accel);
    const moved = Math.hypot(this.x - ox, this.y - oy);
    if (moved < step * 0.25) {
      this.stuckT += dt;
      if (this.stuckT > 0.25) {
        const last = this.path[this.path.length - 1];
        this.planPath(last.x, last.y, true);
        if (this.stuckT > 1.2) { this.path = null; this.vx = 0; this.vy = 0; return true; }
      }
    } else this.stuckT = 0;
    return false;
  }

  // When the hit lands inside the attack animation (its impact frame), capped at `windup` s.
  attackTiming() { return SpriteBank.attackTiming(this.heroKey, this.attackInterval(), this.def.windup / this.stats.attackSpeed); }

  attackInterval() { return 1 / (this.def.attackRate * this.stats.attackSpeed * this.atkSpeedMul); }

  // Crit chance and damage multiplier. Base and item crit stats count for basic attacks and skills alike.
  critStats(attack) {
    const hc = CONFIG.heroCommon;
    return {
      chance: Math.min(1, hc.critChance + this.stats.critChance),
      mult: hc.critMult + this.stats.critDamage + (attack ? 0 : Synergies.skillCritBonus(this)),
    };
  }
  // One crit roll: the damage multiplier, 1 when it doesn't crit.
  rollCrit(attack) { const c = this.critStats(attack); return Math.random() < c.chance ? c.mult : 1; }
  // What crits add on average: damage over time deals this every tick instead of rolling.
  critAvg() { const c = this.critStats(false); return 1 + c.chance * (c.mult - 1); }

  // `windup`: s the wind-up already ran (0 for shots fired on the move), taken off the cooldown so one attack lands
  // every attack interval.
  performAttack(t, windup = 0) {
    this.atkCd = this.attackInterval() - windup;
    this.windupT = 0; this.windupTarget = null;
    this.lastAttackTarget = t;
    if (this.sprite) this.sprite.impact(this.attackTiming());
    const d = this.def;
    const critMul = this.rollCrit(true), crit = critMul > 1;
    const empowered = this.spellbladeT > 0 && this.stats.spellblade > 0;
    if (empowered) { this.spellbladeT = 0; Feel.ring(this.x, this.y, 55, Area.ally, { from: 8, duration: 260, width: 3 }); }
    const linkMul = Relics.heroDamageMul(this);
    const dmg = this.stats.damage * critMul * (empowered ? 1 + this.stats.spellblade : 1) * linkMul * this.kit.basicDmgMul;
    const struck = (e) => e.alive;
    const hit = (tgt, knock) => {
      Combat.dealDamage(tgt, dmg, { source: this, crit, isAttack: true, knock, elem: d.attack === 'cleave' ? 'impact' : undefined });
      this.kit.onBasicHit(tgt);
      if (crit) Feel.burst(tgt.x, tgt.y, 0xffd23f, 6);
    };
    const shoot = (target, onHit) => this.scene.fireLaser(this, d, target, d.beam * (crit ? CONFIG.feel.laser.crit : 1), onHit);
    if (d.attack === 'cleave') {
      // every enemy in the cleaveArc cone toward the target
      const reach = this.radius + d.cleaveReach, arc = d.cleaveArc * Math.PI / 180, struckAt = [];
      for (const e of Combat.enemiesInRadius(this.x, this.y, reach)) {
        if (e !== t && (!struck(e) || Math.abs(Combat.angleDiff(this.facing, Math.atan2(e.y - this.y, e.x - this.x))) > arc / 2)) continue;
        struckAt.push([e.x, bodyY(e)]);
        hit(e, { x: e.x - this.x, y: e.y - this.y, force: d.cleaveKnock });
      }
      Feel.slash(this, reach + 8, arc, crit, struckAt);
      Sfx.play('slash');
      const stop = CONFIG.feel.hitstop;
      if (this === this.scene.me.hero) Feel.hitstop(crit ? stop.cleaveCrit : stop.cleave);
      else if (crit) Feel.hitstop(stop.small);
    } else if (d.attack === 'splash') {
      shoot(t, (p, tgt, px, py) => {
        for (const e of Combat.enemiesInRadius(px, py, d.splashRadius)) if (e === tgt || struck(e)) hit(e);
        Feel.ring(px, py, d.splashRadius, Area.ally, { from: 6, duration: 200, width: 2 });
        Feel.burst(px, py, Area.ally, 5);
        Sfx.play('explode');
      });
      Sfx.play('shoot');
    } else {
      shoot(t, (p, tgt) => { if (tgt) { hit(tgt); Hero.PASSIVES[this.heroKey].onHit?.(this, tgt, dmg); } });
      if (d.split) {   // split shot: a weaker laser at each of the nearest other enemies around the target
        for (const e of Combat.closestEnemiesCenter(t.x, t.y, d.splitRange, d.split, new Set([t]))) {
          shoot(e, (p, tgt) => { if (tgt) { Combat.dealDamage(tgt, dmg * d.splitMul, { source: this, crit, isAttack: true }); this.kit.onBasicHit(tgt); } });
        }
      }
      Sfx.play('arrow');
    }
    this.attackCount++;
    this.kit.onAttack(t, dmg, crit);
    Synergies.onAttack(this, crit);
    if (this.stats.attackCdr > 0) {   // Swift Gloves: every basic attack winds the regular skills' cooldowns forward
      for (const k of REGULAR_KEYS) if (this.cooldowns[k] > 0) this.cooldowns[k] = Math.max(1e-3, this.cooldowns[k] - this.stats.attackCdr);
    }
    Hero.PASSIVES[this.heroKey].onAttack?.(this, t);
  }

  kineticWave(p) {
    const waveDmg = p.dmgMul * this.stats.damage * Relics.heroDamageMul(this);
    for (const e of Combat.enemiesInRadius(this.x, this.y, p.radius)) {
      Combat.dealDamage(e, waveDmg, {
        source: this, isAttack: true, color: Area.tones().num, elem: 'impact',
        knock: { x: e.x - this.x, y: e.y - this.y, force: p.knock },
      });
    }
    Feel.blast(this.x, this.y, p.radius, Area.ally, 300);
    Sfx.play('thump');
  }

  frostfireNova(x, y) {
    const p = this.passiveStats();
    const novaDmg = p.dmgMul * this.stats.damage * Relics.heroDamageMul(this);
    for (const e of Combat.enemiesInRadius(x, y, p.radius)) {
      Combat.dealDamage(e, novaDmg, { source: this, isAttack: true, color: Area.tones().num });
      if (e.alive) e.applySlow(p.slow, p.slowTime);
    }
    Feel.blast(x, y, p.radius, Area.ally, 300);
    Sfx.play('explode');
  }

  chainFrom(first, dmg) {
    const p = this.passiveStats();
    const hitSet = new Set(first.id ? [first] : []);
    let from = first;
    for (let i = 0; i < p.chains; i++) {
      const next = Combat.closestEnemyCenter(from.x, from.y, p.chainRange, hitSet);
      if (!next) break;
      hitSet.add(next);
      Feel.bolt(from.id ? from : { x: from.x, y: from.y, height: 0 }, next, Area.ally);
      Combat.dealDamage(next, dmg * p.chainMul, { source: this, color: Area.tones().num, elem: 'shock' });
      from = next;
    }
    if (hitSet.size > (first.id ? 1 : 0)) Sfx.play('tesla');
  }

  // ------------------------------------------------------------ life
  onDamaged(dmg, opts) {
    super.onDamaged(dmg, opts);
    if (dmg > this.maxHp * 0.08) Feel.shake(0.003, 80);
    if (this.sprite && this.alive && dmg >= this.maxHp * CONFIG.view.heroSprite.hitPct) this.sprite.hurt();
  }

  die() {
    this.shieldHp = 0; this.shieldCd = this.shieldRechargeTime();   // the shield recharges after respawn
    this.wardHp = 0; this.wardT = 0;
    this.spellbladeT = 0; this.attackCount = 0;
    this.alive = false;
    this.kit.cancel();
    this.jetT = 0; this.setAir();
    Sfx.stopLoop('jet_' + this.id);
    this.order = null; this.path = null; this.cancelWindup(); this.buffered = null; this.aiming = null;
    this.lastAttackTarget = null;
    this.respawnT = Hero.respawnTime(this.level, this.scene.waves.wave);
    if (this.gfx) this.gfx.setVisible(false);
    if (this.sprite) { this.sprite.die(); this.sprite.sync(); }
    Feel.mechExplosion(this.x, this.y, this.color);
    Sfx.play('heroDeath');
    this.scene.events.emit('heroDied', this);   // the HUD says who fell (UIScene)
  }

  respawn() {
    this.x = this.spot.x; this.y = this.spot.y;
    this.alive = true;
    this.hp = this.maxHp;
    this.clearStatus();
    this.tempoT = 0; this.aegisMoveT = 0;
    this.kvx = 0; this.kvy = 0;
    this.jetT = 0; this.setAir();
    if (this.gfx) this.gfx.setVisible(true);
    if (this.sprite) this.sprite.reset();
    this.redraw();
    this.syncGfx();
    Feel.ring(this.x, this.y, 80, 0xffffff, { duration: 400 });
    this.scene.events.emit('heroRespawn', this);
  }
}

Hero.PASSIVES = {
  warrior: {
    stats(def, up) {
      return {
        chance: Math.min(def.maxChance, +(def.chance + def.chancePerRank * up).toFixed(4)),
        dmgMul: Math.min(def.maxDmgMul, +(def.dmgMul + def.dmgMulPerRank * up).toFixed(4)),
        radius: Math.min(def.maxRadius, def.radius + def.radiusPerRank * up),
        knock: def.knock,
      };
    },
    summary: (p) => `${Math.round(p.chance * 100)}% de chance · ${+p.dmgMul.toFixed(2)}× dano em área · raio ${p.radius}px`,
    onAttack(h) {
      const p = h.passiveStats();
      if (Math.random() < p.chance) h.kineticWave(p);
    },
  },
  mage: {
    stats(def, up) {
      return {
        every: def.every,
        dmgMul: Math.min(def.maxDmgMul, +(def.dmgMul + def.dmgMulPerRank * up).toFixed(4)),
        radius: Math.min(def.maxRadius, def.radius + def.radiusPerRank * up),
        slow: def.slow, slowTime: def.slowTime,
      };
    },
    summary: (p) => `a cada ${p.every} ataques · ${+p.dmgMul.toFixed(2)}× dano em área · raio ${p.radius}px · ${Math.round((1 - p.slow) * 100)}% lentidão (${p.slowTime}s)`,
    onAttack(h, t) {
      if (h.attackCount % CONFIG.passives.mage.every === 0) h.frostfireNova(t.x, t.y);
    },
  },
  archer: {
    stats(def, up) {
      return {
        chains: Math.min(def.maxChains, def.chains + def.chainsPerRank * up),
        chainMul: Math.min(def.maxChainMul, +(def.chainMul + def.chainMulPerRank * up).toFixed(4)),
        chainRange: def.chainRange,
      };
    },
    summary: (p) => `${p.chains} raio${p.chains > 1 ? 's' : ''} em cadeia · ${Math.round(p.chainMul * 100)}% de dano`,
    onHit(h, tgt, dmg) { h.chainFrom(tgt, dmg); },
  },
};
