// All tunable numbers live here.
// Array values inside skills/buildings are indexed by rank/level - 1.

const CONFIG = {
  TILE: 32,
  VIEW_W: 1280,
  VIEW_H: 720,

  camera: {             // free camera; the lock-camera key toggles locking it onto the hero
    edgeBand: 80,       // px inside the playfield rect where edge pan starts
    edgeSpeed: 1100,    // px/s at the outer edge (ramps up from 0 at the inner edge)
    smoothing: 16,      // higher = snappier camera follow
    zoom: 1,            // world px → screen px; the view shows VIEW_W/zoom × VIEW_H/zoom of the world
  },

  // Screen layout the camera shares with the HUD (UIScene derives its bars from the same numbers).
  ui: {
    topBar: 24,         // top bar height: the playfield starts below it
    panelBottom: 716,   // every bottom panel ends on this line
    heroW: 620,         // hero panel width...
    heroH: 56,          // ...and height (the playfield ends at its top edge)
    chipLift: 22,       // world px a building's upgrade chip floats above its head (headY)
  },

  // 2.5D view (rendering only): every x,y stays a ground-plane point. Things that stand on the ground draw a shadow
  // at their feet, a darker south/side face and a top face raised by their height (px), and sort by ground y
  // (CONFIG.depthY) so things further south draw in front.
  view: {
    squash: 0.8,          // unit top faces and shadows: y scale (seen at an angle)
    unitLift: 0.2,        // unit body: bottom this × radius above the feet...
    unitThick: 0.6,       // ...and this × radius thick (side face)
    facingBuckets: 24,    // rotating bodies redraw only when the facing crosses into another of these directions
    shadowAlpha: 0.3,
    sideShade: 0.6,       // side/front faces: base color × this
    towerShade: 0.8,      // lane tower front face (lighter: its top face is dark)
    tower: 44,            // lane tower
    towerFlag: 12,        // a lane tower still's bars sit this far below its top (on the roof, under the flag)
    building: 26,
    buildingBarMax: 120,  // a building still's bars sit at most this high (the cannon is short, the arrow tower tall)
    keep: 40,
    keepLevelGap: 14,     // the Keep still's "LV n" label sits this far below its footprint
    projLift: 14,         // projectiles fly this high (from a structure: start at its top, descend to this)
    // Hero sprite sheets (src/entities/HeroSprite.js): 128px, 8-direction HD sheets rendered by tools/hero3d, drawn
    // smooth (linear filtering) instead of pixel-crisp, anchored at the feet.
    heroSprite: {
      scale: 0.7,
      originY: 0.72,        // feet row of the cell (0..1 from the top): tools/hero3d/render.mjs FEET_Y / CELL = 92/128
      height: 40,           // the hero's drawn height above the feet (headY/bodyY anchors) with a sprite body
      smooth: true,         // linear texture filtering
      flipDeadZone: 0.2,    // |cos(facing)| below this keeps the current left/right flip (no flicker moving up/down)
      ringAlpha: 0.9,       // hero-colour ring at the feet
      hitPct: 0.05,         // a hit of at least this share of max HP plays the hurt animation
      corpseTime: 1.2,      // s the last death frame stays before fading out
      menuScale: 0.8,
      leapLift: 40,         // px Leap Slam lifts the sprite off the ground at the top of the arc
      walkSpeed: 5,         // px/s above which the hero plays walk instead of idle
      attackFit: 0.95,      // the attack tag fills at most this share of the attack interval
      fadeTime: 0.4,        // s the corpse takes to fade after corpseTime
      ghostTime: 0.22,      // s a dash/speed-trail afterimage takes to fade
      // Per hero (SpriteBank.view merges them over the shared values above). skillAnim: the cast tag (a skill def's
      // `anim` overrides it); impactFrame: frame inside the attack tag where the hit / shot happens.
      sheets: {
        warrior: { skillAnim: 'attack', impactFrame: 7 },
        mage: { skillAnim: 'spell', impactFrame: 6 },
        archer: { skillAnim: 'attack2', impactFrame: 7 },
      },
    },
    frozenTint: 0x9fe9ff,   // icy tint on frozen units (shape and sprite)
    structureFlash: 0x803020,   // added to a structure still when it takes damage
    // Enemies, bosses, creeps and structures (WORLD_SPRITES, tools/world3d): rendered at 36 px/m (UNIT_PPU), shown at
    // pxPerM. Trees and rocks are rendered at their own `ppu` and baked into the ground (Terrain).
    worldSprite: {
      pxPerM: 24,        // world px per metre
      scale: 24 / 36,    // pxPerM / tools/world3d UNIT_PPU
      walkSpeed: 8,      // px/s: slower than this plays idle
      walkRef: 70,       // px/s at which the walk cycle plays at its authored speed
      corpseTime: 2.5,   // s a body lies after the death tag ends
      fadeTime: 0.6,     // s to fade it out
    },
    projSprite: { scale: 2 },   // hero basic-attack projectile sprites (16px cells)
  },

  // The painted ground (src/systems/Terrain.js). It is painted at (tree stills' ppu / worldSprite.pxPerM) paint px per
  // world px, so the stills stamp on unscaled; distances below are in paint px unless noted.
  terrain: {
    chunk: 1024,          // max canvas side
    warp: 0.45,           // edges between kinds meander by up to this many tiles (keep < 0.5: the paint assumes a
                          // tile whose 3×3 is one kind is that kind everywhere)
    treeJitter: 0.3,      // a tree stands up to this many tiles off its tile centre...
    rockJitter: 0.15,     // ...a rock at a field's edge...
    innerRockJitter: 0.4, // ...and one inside a rock field
    innerRockGap: 0.4,    // share of a rock field's inner tiles left bare so it doesn't read as a grid
    bank: 10,             // water's north bank face height (in the 36 px/m units the look was tuned in)
    foam: 4,              // foam line where water meets land to the south (same units)
    shoreDark: 0.72,      // grass and dirt just south of the water: colour × this
    detailGrid: 6,        // grass tufts, flowers and pebbles: one candidate per cell of this size
  },

  // ---------------------------------------------------------------- MAP
  // Terrain and markers live in src/map.js (MAP), edited with the map editor. Buildings go on grass or dirt.
  map: {
    ...MAP,
    grassCost: 3,                   // flow-field cost of a grass tile (dirt/bridge = 1): waves keep to the lanes
    spawnClear: 4,                  // no building within this many tiles of an enemy spawn
  },

  startGold: 200,
  economy: {
    passive: 1,             // gold per second from t = 0 (Economy.update; pauses with the game)
    mineTick: [0.2, 0.5, 1],   // gold per second per Gold Mine, by mine level (stacks)
  },

  // ---------------------------------------------------------------- WAVES
  // Wave 1 comes after `firstDelay` s; each next wave `clearDelay` s after the last one is wiped out (all
  // spawned, none alive). Clearing a wave levels the hero up once. Starting a wave also tops up every lane's creeps
  // from the Keep and pays wave gold plus Gold Mine income.
  waves: {
    firstDelay: 10,
    clearDelay: 20,            // s between a cleared wave and the next one
    enrage: { after: 150, perSec: 0.02 },   // a wave still alive after 150 s hits harder: +2% enemy damage per s past it
    skipGoldMul: 2,            // manual skip pays this × the seconds left on the interval
    earlyHp: { mul: 0.5, holdWaves: 2, fadeToWave: 10 },   // waves 1-2 have +50% HP, fading linearly to +0% at wave 10
    baseCount: 45,             // enemies in wave 1 (all spawns together)
    countPerWave: 15,          // + this many per wave after
    enemyMul: 1.3,             // flat multiplier on enemy hp and damage
    scaling: 1.02,             // how fast waves ramp: e = (wave-1) * scaling
    hpLinear: 0.12,            // hp mul = enemyMul * (1 + hpLinear*e) * hpExp^e
    hpExp: 1.115,
    lateFrom: 30,              // past this wave enemy hp also grows Ã— lateHpExp per wave: the endgame steepens
    lateHpExp: 1.08,
    dmgPerWave: 0.10,
    speedPerWave: 0.012,
    speedCap: 1.35,
    bossEvery: 5,              // every Nth wave is a boss wave
    bossReplaces: 30,          // regular enemies removed from the wave per boss
    bossTiers: [{ from: 5, count: 1 }, { from: 25, count: 2 }, { from: 45, count: 3 }],   // bosses per boss wave
    bossStagger: 35,           // s between the bosses of one wave (each in its own lane)
    bossHpExp: 0.7,            // boss HP uses mods.hp^this instead of mods.hp: flatter than regular enemies
    unlocks: { grunt: 1, runner: 2, brute: 3, archer: 4, sapper: 6, shaman: 8 },
    weights: { grunt: 10, runner: 5, brute: 3, archer: 4, sapper: 2, shaman: 1.5 },
    spawnInterval: 0.35,       // seconds between spawns at one spawn point
    waveGoldBase: 60,          // gold paid when a wave starts...
    waveGoldPerWave: 8,        // ...growing per wave
    goldPerWaveScaling: 0.05,  // enemy gold bounty grows by this per wave
  },

  // Global walking pace: every unit's `speed` below (enemies, bosses, heroes, creeps), the Nightstalker Boots
  // speed and Polymorph's critter speed are written at the 1.0 pace and multiplied by this at load (see the end
  // of the file). Dashes, charges, projectiles and moving skill zones are not scaled.
  moveSpeedScale: 0.7,

  // ---------------------------------------------------------------- ENEMIES
  enemies: {
    grunt:  { name: 'Grunt',  shape: 'circle',   color: 0xd94040, radius: 11, hp: 35,   speed: 138, damage: 3,  range: 22,  rate: 1.0, armor: 0, aggro: 160, gold: 2/3 },
    runner: { name: 'Runner', shape: 'triangle', color: 0xff5a5a, radius: 9,  hp: 20,   speed: 233, damage: 2,  range: 20,  rate: 1.4, armor: 0, aggro: 140, gold: 1/3 },
    brute:  { name: 'Brute',  shape: 'square',   color: 0x8b1a1a, radius: 16, hp: 140,  speed: 87,  damage: 9,  range: 24,  rate: 0.7, armor: 6, aggro: 150, gold: 5/3 },
    archer: { name: 'Archer', shape: 'diamond',  color: 0xe0505a, radius: 10, hp: 28,   speed: 126, damage: 3,  range: 220, rate: 0.8, armor: 0, aggro: 240, gold: 2/3, ranged: true, projSpeed: 520 },
    sapper: { name: 'Sapper', shape: 'square',   color: 0xe0802a, radius: 11, hp: 48,   speed: 129, damage: 4,  range: 24,  rate: 1.0, armor: 2, aggro: 120, gold: 1,   structureMul: 4, structureBreaker: 520 },   // ignores hero/creeps, rushes structures within this range (else the Keep)
    shaman: { name: 'Shaman', shape: 'circle',   color: 0x9b4dca, radius: 12, hp: 60,   speed: 105, damage: 3,  range: 180, rate: 0.7, armor: 1, aggro: 200, gold: 4/3, ranged: true, projSpeed: 420,
              healEvery: 2.5, healRadius: 170, healPct: 0.08, hasteMul: 1.25, hasteTime: 3 },
  },

  // ---------------------------------------------------------------- BOSSES
  // Five boss types drawn from a bag (see WaveManager): one per boss wave until the bag is empty, then reshuffled.
  // A boss spawns first in its lane and replaces CONFIG.waves.bossReplaces regular enemies. All telegraphed
  // mechanics run from Boss.update(dt) (no Phaser timers or tweens), so pause, hitstop and stun freeze them.
  // Bosses keep the normal control package: stun ×0.4, knockback ÷6, Polymorph 1s, normal slow/taunt.
  bosses: {
    warlord: {
      name: 'Warlord', shape: 'hexagon', color: 0xc81e1e, radius: 32, hp: 2500, speed: 78, damage: 80, range: 34, rate: 0.7,
      armor: 5, aggro: 240, gold: 240, boss: true, structureMul: 1.2,
      hint: 'sidestep the slam — it enrages below 50% HP',
      slamEvery: 7, slamRadius: 150, slamDamage: 180, slamWindup: 1.1, slamStun: 0.6, slamKnock: 380,
      enrageAt: 0.5, enrageSpeed: 1.25, enrageDamage: 1.2, enrageSlamEvery: 5,
    },
    necromancer: {
      name: 'Necromancer', shape: 'circle', color: 0x7c3aed, radius: 26, hp: 1500, speed: 95, damage: 44, range: 280, rate: 0.8,
      armor: 3, aggro: 320, gold: 225, boss: true, structureMul: 1,
      hint: 'kill the skeletons or dive the caster',
      ranged: true, projSpeed: 480, projColor: 0xb18cff, projKind: 'ball', keepRange: 220, kiteMul: 0.85,
      summonEvery: 8, summonFirst: 4, summonCount: 2, summonCap: 6, summonColor: 0xcbb6f0, summonHpMul: 0.5,
    },
    stormcaller: {
      name: 'Stormcaller', shape: 'diamond', color: 0x38bdf8, radius: 26, hp: 1200, speed: 90, damage: 48, range: 300, rate: 0.8,
      armor: 3, aggro: 320, gold: 210, boss: true, structureMul: 1,
      hint: 'keep moving — the lightning circles telegraph for 1.1s',
      ranged: true, projSpeed: 520, projColor: 0x7ee8ff, projKind: 'bolt', keepRange: 240, kiteMul: 0.85,
      chainCount: 2, chainMul: 0.6, chainRange: 240,
      stormEvery: 9, stormRange: 1200, stormCount: 3, stormRadius: 120, stormDamage: 165, stormWindup: 1.1, stormSlow: 0.55, stormSlowTime: 2,
      stormFallbackR: 90, stormFallbackVar: 80,
    },
    ravager: {
      name: 'Ravager', shape: 'triangle', color: 0xe0552b, radius: 28, hp: 2600, speed: 112, damage: 90, range: 32, rate: 0.8,
      armor: 4, aggro: 260, gold: 225, boss: true, structureMul: 1.2,
      hint: 'step off the charge line — punish the miss',
      chargeEvery: 8, chargeRange: 500, chargeSpeed: 1000, chargeWindup: 0.7, chargeDamage: 165, chargeKnock: 400, chargeExposed: 1,
      chargeHeroRange: 350, chargeWidth: 46, chargeSubstep: 16, chargeHitPad: 16,
    },
    siegebreaker: {
      name: 'Siegebreaker', shape: 'square', color: 0x6b7280, radius: 32, hp: 2900, speed: 65, damage: 110, range: 34, rate: 0.6,
      armor: 7, aggro: 300, gold: 270, boss: true, structureMul: 2,
      hint: 'intercept it or taunt it off your towers',
      structureBreaker: 520,
      mortarEvery: 6, mortarRange: 450, mortarRadius: 140, mortarWindup: 1.2, mortarStructurePct: 0.2, mortarUnitDamage: 60,
    },
  },

  // ---------------------------------------------------------------- HEROES
  // perLevel: flat hp / hpRegen / damage per level; attackSpeed and speed are fractions of the base per level
  // (speed growth capped at heroCommon.speedGrowthCap). Armor does not grow.
  // attack: 'cleave' = every enemy in a cleaveArc-degree cone toward the target, out to cleaveReach px from the hero's edge;
  //         'splash' = a fireball that explodes in splashRadius; 'arrow' = a fast arrow, plus `split` weaker ones
  //         (splitMul × damage) at the nearest other enemies within splitRange of the target.
  // windup: the most s (÷ attack speed) from starting an attack to the hit; the hit lands on the attack animation's
  //         impact frame (view.heroSprite.sheets[hero].impactFrame), sooner when the squeezed animation gets there first.
  heroes: {
    warrior: {
      name: 'Warrior', tagline: 'Melee · tank · cleaves everything in front', color: 0x3b82f6, radius: 15,
      hp: 780, hpRegen: 5,
      damage: 30, attackRate: 0.8, windup: 0.24, range: 34, armor: 6,
      speed: 255, accel: 9000, acquireRange: 220,
      perLevel: { hp: 95, hpRegen: 0.6, damage: 3.4, attackSpeed: 0.03, speed: 0.008 },
      attack: 'cleave', cleaveReach: 60, cleaveArc: 120, cleaveKnock: 60, attackDesc: 'Attack: cleaves every enemy in a cone in front',
    },
    mage: {
      name: 'Mage', tagline: 'Ranged · fragile · fast · exploding fireballs', color: 0xa855f7, radius: 13,
      hp: 380, hpRegen: 1.5,
      damage: 24, attackRate: 0.9, windup: 0.2, range: 400, armor: 1,
      speed: 290, accel: 9000, acquireRange: 440,
      perLevel: { hp: 34, hpRegen: 0.2, damage: 2.6, attackSpeed: 0.04, speed: 0.015 },
      attack: 'splash', splashRadius: 46, projSpeed: 820, attackDesc: 'Attack: fireball that explodes in a small area',
    },
    archer: {
      name: 'Archer', tagline: 'Ranged · rapid arrows that split to a second target', color: 0x22c55e, radius: 13,
      hp: 500, hpRegen: 2.5,
      damage: 22, attackRate: 1.7, windup: 0.16, range: 520, armor: 3,
      speed: 270, accel: 9000, acquireRange: 560,
      perLevel: { hp: 50, hpRegen: 0.33, damage: 2.8, attackSpeed: 0.045, speed: 0.011 },
      attack: 'arrow', projSpeed: 1800, split: 1, splitMul: 0.6, splitRange: 260,
      attackDesc: 'Attack: very fast arrow; a second arrow hits an enemy near the target for 60%',
    },
  },
  heroCommon: {
    critChance: 0.12,
    critMult: 1.8,
    speedGrowthCap: 0.3,     // move speed gained from levels stops at +30%
    respawnBase: 5,          // respawn = base + level seconds, capped at respawnMax
    respawnMax: 20,
    skillBufferTime: 0.4,    // s a skill press is remembered while the hero is busy
    skillPicks: 3,           // skills chosen before the run, bound to SKILL_KEYS in pick order
    // Ascensions: every N levels the hero takes one picked skill one tier up; each skill has two tiers (CONFIG.skills[hero][id].up)
    ascensionEvery: 5,
    ascensionMax: 2,
    // Skills scale with hero level (per level above 1)
    skillScaling: { damage: 0.08, radius: 0.015, duration: 0.025, cdr: 0.015, cdrCap: 0.3 },
    totalCdrCap: 0.6,        // level cdr + item cdr combined
  },

  // Nine active skills per hero; the player takes heroCommon.skillPicks of them before the run (Q/W/E in pick order).
  // cast: 'aim' = key then left-click at the cursor, 'instant' = fires on key press (toward the cursor).
  // aim: indicator while aiming: 'circle' (range + radius), 'line' (range + width), 'cone' (range + arc),
  //      'wall' (range + length), 'target' (an enemy near the cursor within range), 'dash' (range).
  // Damage = skillDamage(damage) + adMul × attack damage. radius scales with skillScaling.radius, durations with .duration.
  // icon: [shape, colour] for the HUD and the skill card. move: a movement skill.
  // utility: deals little or no damage of its own (the sim report doesn't flag its low damage share).
  // knock values are knockback forces.
  skills: {
    warrior: {
      charge:    { name: 'Charge', cast: 'aim', aim: 'dash', cd: 10, range: 320, speed: 1400, width: 26, minDist: 80, damage: 30, adMul: 1, stun: 1, knock: 260, move: true,
                   icon: ['triangle', 0x9cc8ff], desc: 'Rush toward the cursor. The first enemy hit is stunned for 1s; everyone in the way is hit and shoved aside.',
                   up: [{ name: 'Bulldoze', desc: 'Carries the first enemy hit and slams them when the rush ends for +100% damage and a 0.8s stun.', carry: true, slamMul: 1, slamStun: 0.8, carryStun: 0.2 },
                        { name: 'Juggernaut', desc: 'The rush ends in a 150px shockwave that stuns; each enemy it hits takes 0.5s off the cooldown, up to half of it.', shockRadius: 150, shockStun: 0.6, shockKnock: 240, shockMul: 0.6, cdRefund: 0.5, refundCap: 0.5 }] },
      leap:      { name: 'Leap Slam', cast: 'aim', aim: 'circle', cd: 12, range: 300, radius: 110, airTime: 0.45, damage: 50, adMul: 1.2, knock: 300, move: true,
                   icon: ['hexagon', 0xffb347], desc: 'Jump to a spot. The landing hits everything around and knocks it away.',
                   up: [{ name: 'Seismic Leap', desc: 'Landing cracks a crater for 3s that slows 45% and burns; the jump is 25% faster.', airTime: 0.34, craterTime: 3, craterRadius: 0.8, craterSlow: 0.55, craterDps: 45 },
                        { name: 'Echo Slam', desc: 'The crater erupts again 1.2s later for full damage and a 0.6s stun; +150 range.', range: 450, aftershock: 1.2, aftershockStun: 0.6 }] },
      // Whirlwind: `ticks` swings `tick` s apart, each an `arc`° slice; swing i faces the cast direction + i × `step`° (clockwise).
      whirlwind: { name: 'Whirlwind', cast: 'instant', cd: 8, radius: 95, tick: 0.25, ticks: 3, arc: 120, step: 120, adMul: 3.2, moveMul: 0.75, knock: 40,
                   icon: ['circle', 0x7ee8ff], desc: 'Three 120° swings sweeping clockwise from the cursor: one full circle around you. You can move, slowly.',
                   up: [{ name: 'Reaping Cross', desc: 'Six 180° swings alternating front and back.', ticks: 6, arc: 180, step: 180, adMul: 2.2 },
                        { name: 'Bladestorm', desc: 'Nine full 360° spins.', ticks: 9, arc: 360, step: 0, adMul: 1.4 }] },
      // War Cry: the taunt lasts `duration`; the damage reduction and attack speed last `guardTime`.
      warcry:    { name: 'War Cry', anim: 'block', cast: 'instant', cd: 18, radius: 230, duration: 3, guardTime: 3, reduction: 0.5, utility: true,
                   icon: ['diamond', 0xff6040], desc: 'Taunt every enemy nearby for 3s and take 50% less damage meanwhile.',
                   up: [{ name: 'Battle Fury', desc: 'Guard lasts 5s at 60% less damage and gives you +25% attack speed.', guardTime: 5, reduction: 0.6, atkSpeed: 0.25 },
                        { name: 'Iron Will', desc: 'Guard lasts 7s at 70% less damage and gives you +50% attack speed.', guardTime: 7, reduction: 0.7, atkSpeed: 0.5 }] },
      hook:      { name: 'Chain Hook', cast: 'aim', aim: 'line', cd: 9, range: 420, width: 12, speed: 1300, damage: 50, adMul: 1, stun: 0.6, pullStun: 0.25, bossSlow: 0.5, bossSlowTime: 2,
                   pullSpeed: 1400, pullTime: 0.5, utility: true,
                   icon: ['triangle', 0xc0c6d0], desc: 'Throw a chain. The first enemy hit is dragged to you and stunned (bosses are only slowed).',
                   up: [{ name: 'Twin Hook', desc: 'Throws two chains in a fan; pulled enemies collide for impact damage.', hooks: 2, spread: 0.16, collide: 90, collideRadius: 80 },
                        { name: "Butcher's Toll", desc: 'Hooks up to three enemies; their arrival slams the ground, stunning everything nearby.', hooks: 3, spread: 0.18, slamRadius: 130, slamStun: 0.8, slamKnock: 260 }] },
      fissure:   { name: 'Fissure', cast: 'aim', aim: 'line', cd: 11, range: 460, width: 42, speed: 900, damage: 55, adMul: 0.8, slow: 0.5, slowTime: 2, knock: 60, fade: 1.2,
                   icon: ['square', 0x9a6b3f], desc: 'A shockwave runs along the ground, hitting and slowing everything it crosses.',
                   up: [{ name: 'Rending Fissure', desc: 'Leaves a ruptured trench for 3s that slows 50% and burns.', width: 55, trenchTime: 3, trenchSlow: 0.5, trenchDps: 45 },
                        { name: 'Earthshatter', desc: 'When the wave finishes, the whole length erupts again and knocks enemies up.', erupt: true, eruptStun: 0.7, eruptMul: 1.2, eruptKnockMul: 2 }] },
      riposte:   { name: 'Riposte', anim: 'block', cast: 'instant', cd: 15, duration: 1.5, range: 190, arc: 2.1, damage: 40, adMul: 1, reflect: 2, knock: 220,
                   icon: ['diamond', 0xe8d9a0], desc: 'Block all damage for 1.5s, then release a cone blast: base damage plus twice what you blocked.',
                   up: [{ name: 'Perfect Parry', desc: 'Stores 3x the damage blocked and the blast stuns for 0.8s.', reflect: 3, blastStun: 0.8 },
                        { name: 'Unbreakable Riposte', desc: 'The blast becomes a full circle, heals 40% of what you stored and half cooldown if nothing was blocked.', arc: 6.283, healStored: 0.4, cdHalf: true }] },
      execute:   { name: 'Execute', cast: 'aim', aim: 'target', cd: 8, range: 260, speed: 1500, damage: 40, adMul: 2, missingMul: 3, overshoot: 60, knock: 120,
                   contactSlack: 0.5,   // px: the dash strikes within this gap; an exact 0 can be missed by a sub-ulp gap that never closes, locking the hero mid-dash
                   icon: ['triangle', 0xd02020], desc: 'Leap at an enemy for one huge strike, up to 4x stronger at low HP. A kill resets the cooldown.',
                   up: [{ name: 'Guillotine', desc: 'The strike cleaves around the target with the missing-HP bonus; survivors are stunned 0.5s.', cleaveRadius: 70, blastStun: 0.5 },
                        { name: "Death's Verdict", desc: 'Targets below 30% HP are executed outright; a kill triggers a blood nova and a burst of speed.', execHp: 0.3, novaRadius: 130, novaSlow: 0.7, novaSlowTime: 1.5, haste: 0.3, hasteTime: 2 }] },
      banner:    { name: 'War Banner', anim: 'block', cast: 'aim', aim: 'circle', cd: 25, range: 400, radius: 190, duration: 8, atkSpeed: 0.4, vuln: 0.25, utility: true,
                   icon: ['square', 0xffd23f], desc: 'Plant a banner for 8s: you and your creeps inside attack 40% faster, enemies inside take 25% more damage.',
                   up: [{ name: 'Standard of Conquest', desc: 'Enemies inside are slowed 35%, allies heal 2% max HP per second and +25% radius.', radius: 240, slow: 0.65, allyHeal: 0.02 },
                        { name: 'Warband', desc: 'The banner marches with you as an aura and stomps the ground every 2s.', aura: true, stompEvery: 2, stompRadius: 200, stompDamage: 70, stompStun: 0.3, stompKnock: 220 }] },
    },
    mage: {
      blink:     { name: 'Blink', cast: 'aim', aim: 'dash', cd: 7, range: 300, radius: 120, damage: 100, slow: 0.5, slowTime: 2, move: true,
                   icon: ['diamond', 0xc77dff], desc: 'Teleport a short distance. The spot you left bursts in a frost nova that hits and slows.',
                   up: [{ name: 'Frost Step', desc: 'The nova freezes for 0.8s and you may Blink again for free within 2s.', freeze: 0.8, freeRecast: 2 },
                        { name: 'Riftwalk', desc: 'Both ends detonate 50% larger and you are invulnerable for 0.5s after blinking.', radius: 180, bothEnds: true, invuln: 0.5 }] },
      freeze:    { name: 'Deep Freeze', anim: 'spell2', cast: 'aim', aim: 'circle', cd: 15, range: 500, radius: 130, damage: 25, freeze: 1.2,
                   icon: ['hexagon', 0x5ee0ff], desc: 'Freeze enemies in an area, rooting them in place.',
                   up: [{ name: 'Permafrost', desc: 'Leaves a frozen field for 2.5s that slows 60% and burns anyone entering.', fieldTime: 2.5, fieldTick: 0.5, fieldSlow: 0.4, fieldDps: 25 },
                        { name: 'Absolute Zero', desc: 'Frozen enemies that die shatter, freezing and damaging those nearby; frozen enemies take 20% more damage.', shatter: true, shatterRadius: 120, shatterStun: 0.5, bonusVuln: 0.2 }] },
      meteor:    { name: 'Meteor', anim: 'spell2', cast: 'aim', aim: 'circle', cd: 16, range: 620, radius: 130, warn: 1, damage: 190, knock: 220, burnDps: 35, burnTime: 3, tick: 0.5,
                   icon: ['circle', 0xff5030], desc: 'One meteor, telegraphed for 1s. Huge area damage, and the ground burns for 3s.',
                   up: [{ name: 'Meteor Shower', desc: 'Three meteors land in sequence around the target.', shower: 3, showerDelay: 0.3, showerMul: 0.7, showerRadius: 0.75 },
                        { name: 'Extinction', desc: 'The crater erupts twice more, scorching survivors for +25% damage taken.', eruptions: 2, eruptionDelay: 0.9, scorch: 0.25, scorchTime: 3 }] },
      lightning: { name: 'Chain Lightning', cast: 'aim', aim: 'target', cd: 6, range: 560, damage: 130, jumps: 6, jumpRange: 230, falloff: 0.9,
                   icon: ['triangle', 0x7ee8ff], desc: 'A bolt that jumps between up to 7 enemies, a little weaker with each jump.',
                   up: [{ name: 'Forked Storm', desc: 'Three more jumps at longer range; struck enemies are slowed.', jumps: 9, jumpRange: 320, slow: 0.7, slowTime: 1 },
                        { name: 'Eye of the Storm', desc: 'A storm cloud lingers over the last target, striking nearby enemies for 3s.', cloudTime: 3, cloudRange: 220, cloudEvery: 0.4, cloudMul: 0.35 }] },
      pool:      { name: 'Poison Pool', cast: 'aim', aim: 'circle', cd: 10, range: 450, radius: 100, duration: 5, dps: 20, tick: 0.5, slow: 0.7,
                   icon: ['circle', 0x7cd63c], desc: 'Poison the ground for 5s: damage over time and a 30% slow.',
                   up: [{ name: 'Creeping Plague', desc: 'The pool crawls toward the nearest enemy and its slow lingers after leaving.', creep: 45, linger: 2 },
                        { name: 'Toxic Bloom', desc: 'Enemies that die inside burst into small pools; the pool erupts when it expires.', bloom: true, bloomRadius: 0.5, bloomTime: 2, erupt: 1.4, eruptSlowTime: 2 }] },
      gravity:   { name: 'Gravity Well', anim: 'spell2', cast: 'aim', aim: 'circle', cd: 24, range: 520, radius: 170, duration: 2, pull: 230, implodeRadius: 120, damage: 90,
                   icon: ['hexagon', 0x6b4dca], desc: 'A singularity pulls enemies to its centre for 2s, then implodes.',
                   up: [{ name: 'Event Horizon', desc: 'Enemies at the centre are stunned and crushed while they are held.', holdStun: 0.8, crushDps: 30 },
                        { name: 'Supernova', desc: 'The implosion erupts twice and every kill throws a shockwave.', double: true, novaRadius: 130, novaStun: 0.3 }] },
      flamewall: { name: 'Flame Wall', anim: 'spell2', cast: 'aim', aim: 'wall', cd: 14, range: 480, length: 300, width: 30, duration: 4, dps: 85, tick: 0.25, burnDps: 50, burnTime: 3,
                   icon: ['square', 0xff7a2a], desc: 'Raise a wall of fire across the cursor for 4s. Enemies crossing it catch fire and burn for 3s.',
                   up: [{ name: 'Creeping Inferno', desc: 'The wall advances slowly, slowing enemies 40% inside it.', moveSpeed: 45, slow: 0.6 },
                        { name: 'Firestorm', desc: 'It leaves burning ground behind and ends in a fire nova.', scorchTime: 3, novaRadius: 170, novaKnock: 220 }] },
      orb:       { name: 'Arcane Orb', cast: 'aim', aim: 'line', cd: 9, range: 720, width: 26, speed: 360, damage: 80, burstRadius: 120, burstDamage: 130, burstKnock: 160,
                   icon: ['circle', 0xd8b4fe], desc: 'A slow orb pierces everything in a line, then bursts. Press the key again to burst it early.',
                   up: [{ name: 'Seeking Orb', desc: 'The orb homes on the nearest enemy and marks everything it passes; +25% burst radius.', seek: true, burstRadius: 150, vuln: 0.15, vulnTime: 2 },
                        { name: 'Trinity', desc: 'It splits into three orbs at the burst point, each flying out and bursting again.', split: 3, splitSpeed: 1.6, splitRange: 190, splitMul: 0.45 }] },
      polymorph: { name: 'Polymorph', cast: 'aim', aim: 'circle', cd: 16, range: 480, radius: 110, duration: 2.5, bossDuration: 1, critterSpeed: 60, vuln: 0.3, utility: true,
                   icon: ['circle', 0xff9ad5], desc: 'Turn enemies in an area into harmless critters for 2.5s (bosses 1s). Critters take 30% more damage.',
                   up: [{ name: 'Mass Polymorph', desc: 'Bigger area, critters take +50% damage, bosses are polymorphed longer.', radius: 160, bossDuration: 1.5, vuln: 0.5 },
                        { name: 'Sheep Bomb', desc: 'Critters explode when it ends, and a critter kill spreads the polymorph.', bomb: true, bombRadius: 120, bombDamage: 160, bombStun: 0.4, spreadRange: 220 }] },
    },
    archer: {
      tumble:    { name: 'Tumble', cast: 'aim', aim: 'dash', cd: 5, range: 170, speed: 1100, critWindow: 3, critFan: 3, critFanArc: 0.5, critFanRange: 1, atkSpeed: 0.5, atkSpeedTime: 3, move: true, utility: true,
                   icon: ['triangle', 0x86efac], desc: 'Roll toward the cursor: +50% attack speed for 3s, and your next attack fires three critting arrows.',
                   up: [{ name: 'Caltrops', desc: 'Leaves a 3s spike patch that slows and bleeds; the crit window is 4s.', critWindow: 4, caltropRadius: 90, caltropTime: 3, caltropSlow: 0.5, caltropDps: 30 },
                        { name: 'Shadow Volley', desc: 'The crit becomes a wide fan of seven arrows that fly 30% farther.', critFan: 7, critFanArc: 1, critFanRange: 1.3 }] },
      volley:    { name: 'Volley', cast: 'aim', aim: 'cone', cd: 5.5, range: 520, arc: 0.9, arrows: 13, speed: 1300, damage: 60, adMul: 1.3, pierce: 2,
                   icon: ['triangle', 0xfacc15], desc: 'Fire a fan of 13 arrows in a cone; each passes through two enemies.',
                   up: [{ name: 'Triple Volley', desc: 'Fires three volleys in quick succession, each wider.', bursts: 3, burstDelay: 0.3, burstArc: 0.22 },
                        { name: 'Storm Ring', desc: 'Arrows leave in a full circle and pierce four enemies.', ring: true, arrows: 24, pierce: 4 }] },
      pierce:    { name: 'Piercing Shot', cast: 'aim', aim: 'line', cd: 9, range: 950, width: 10, speed: 2400, damage: 90, adMul: 1.5, knock: 90,
                   icon: ['diamond', 0xe5e7eb], desc: 'A long-range arrow that hits every enemy in a line.',
                   up: [{ name: 'Rail Shot', desc: 'Twice as wide, heavier knockback, and enemies hit are marked for +15% damage.', width: 20, vuln: 0.15, vulnTime: 3 },
                        { name: 'Boomerang Shot', desc: 'The arrow comes back along its path, hitting everything again for +50%.', boomerang: true, returnMul: 1.5 }] },
      rain:      { name: 'Arrow Rain', cast: 'aim', aim: 'circle', cd: 12, range: 560, radius: 140, duration: 3, dps: 55, tick: 0.25, slow: 0.6,
                   icon: ['hexagon', 0xa3e635], desc: 'Arrows rain on an area for 3s, hitting and slowing everything inside.',
                   up: [{ name: 'Twin Rain', desc: 'A second, smaller rain chases the nearest enemy.', twin: true, twinRadius: 0.6, twinChase: 420, twinSpeed: 130, twinMul: 0.7 },
                        { name: 'Skyfall', desc: 'The zone grows 50% and ends with a massive volley that knocks everything back.', grow: 0.5, finale: true, finaleKnock: 260, finaleRadius: 1.15, finaleMul: 4 }] },
      trap:      { name: 'Explosive Trap', cast: 'aim', aim: 'circle', cd: 6, range: 420, radius: 110, trigger: 34, arm: 0.3, life: 60, max: 3, damage: 180, root: 1.5,
                   icon: ['square', 0xf97316], desc: 'Place a trap (up to 3). The first enemy to step on it sets off an explosion that roots everything nearby.',
                   up: [{ name: 'Cluster Mines', desc: 'The trap scatters three bomblets that detonate 0.25s later.', cluster: 3, clusterRadius: 90, clusterDelay: 0.25, clusterOffset: 55, clusterMul: 0.45 },
                        { name: 'Demolition Network', desc: 'One trap detonates every armed trap and the blasts leave scorched ground.', network: true, scorchTime: 3, scorchDps: 40 }] },
      mark:      { name: "Hunter's Mark", cast: 'aim', aim: 'target', cd: 11, range: 700, duration: 10, vuln: 0.35, jumpRange: 320, utility: true,
                   icon: ['diamond', 0xef4444], desc: 'Mark an enemy: it takes 35% more damage from everything. If it dies, the mark jumps to the nearest enemy.',
                   up: [{ name: 'Pack Brand', desc: 'Marks the two nearest enemies too, and marked enemies are slowed.', pack: 3, slow: 0.75, packRange: 340 },
                        { name: 'Death Mark', desc: 'Marked kills explode, the mark jumps to two enemies, and the kill resets Mark.', explode: true, explodeRadius: 120, explodeDamage: 90, explodeSlow: 0.7, explodeSlowTime: 1.5, jump: 2 }] },
      rapid:     { name: 'Rapid Fire', cast: 'instant', cd: 15, duration: 5, atkSpeed: 1, utility: true,
                   icon: ['circle', 0xfde047], desc: '5s of double attack speed, and you can shoot while moving.',
                   up: [{ name: 'Suppressive Fire', desc: 'Your arrows slow, and Rapid Fire lasts 2s longer.', duration: 7, suppress: 0.7, suppressTime: 1 },
                        { name: 'Lead Storm', desc: 'Each attack fires at two more nearby enemies and you move 20% faster.', multi: 2, moveBoost: 0.2, multiRange: 340, multiSpeed: 1300, multiDist: 520, multiMul: 0.7 }] },
      net:       { name: 'Net Shot', cast: 'aim', aim: 'line', cd: 9, range: 460, width: 14, speed: 1500, damage: 110, adMul: 1.2, root: 2.2, netRadius: 90, splashRoot: 0.6, vuln: 0.3, recoil: 220, recoilSpeed: 1100, move: true,
                   icon: ['hexagon', 0xd6d3d1], desc: 'Fire a net that roots the first enemy hit (and those next to it), leaving them 30% more vulnerable, and throws you backward.',
                   up: [{ name: 'Bola Shot', desc: 'The impact drags enemies toward the centre and roots them longer.', drag: 80, root: 2.5 },
                        { name: "Weaver's Web", desc: 'Leaves a web for 4s that roots anyone entering.', webTime: 4, webRadius: 120, webRoot: 1, webSlow: 0.5 }] },
      snipe:     { name: 'Snipe', cast: 'aim', aim: 'target', cd: 16, range: 1400, channel: 0.9, damage: 260, adMul: 6, knock: 200,
                   icon: ['triangle', 0xffffff], desc: 'Aim for 0.9s, then a massive shot at one enemy from very far away.',
                   up: [{ name: 'Piercing Snipe', desc: 'The shot passes through the target and everything behind it; 0.75s aim.', channel: 0.75, pierce: true, width: 26 },
                        { name: 'Deadeye', desc: 'Executes targets below 35% HP and a kill resets Snipe.', execHp: 0.35 }] },
    },
  },

  // ---------------------------------------------------------------- KEEP, TOWERS & CREEPS
  // The Keep levels up endlessly (Keep.levelDef computes each level). A new level unlocks every `unlockEvery` waves
  // reached (missed ones pile up) and costs `cost.base × cost.growth^(level-2)`. Every level adds flat creep, lane tower
  // and Keep stats; arrows start at `attack.from`, repair at `repair.from`, both growing per level.
  keep: {
    hp: 1600, hpPerLevel: 400,
    unlockEvery: 5,                  // waves per new level: level 2 at wave 5, level 3 at wave 10, ...
    cost: { base: 400, growth: 1.4 },
    creepScaling: 0.12,              // creep hp/damage per level above 1
    towerScaling: 0.2,               // lane tower hp/damage per level above 1
    attack: { from: 2, damage: 60, damagePerLevel: 14, range: 1080, rangePerLevel: 30, rangeMax: 1320,
              rate: 1.0, ratePerLevel: 0.05, rateMax: 1.8, shotsEvery: 5 },   // +1 shot every shotsEvery levels
    repair: { from: 4, base: 10, perLevel: 2 },   // HP/s to the Keep and structures within repairRadius
    repairRadius: 1200,  // a repairing Keep also repairs structures this close (px), same HP/s
  },
  tower: {               // allied lane tower (fixed on the map; destroyed for good)
    hp: 1400, armor: 6, range: 390, damage: 30, rate: 1.0, projSpeed: 750,
    regenPct: 0.02,      // allied lane towers: max HP per second, always on
  },
  allies: {              // lane creeps: spawned at the Keep when a wave starts, march down their lane toward the enemy spawn
    perLane: 4,          // creeps per lane when the first wave starts (survivors count: a wave only tops a lane up)...
    perLaneEvery: 3,     // +1 per lane every this many waves...
    perLaneMax: 12,      // ...up to this many
    archerEvery: 4,      // 1 archer per this many creeps in a lane (at least 1)
    soldier: { name: 'Soldier', shape: 'circle',  color: 0x4a8fe0, radius: 10, hp: 160, damage: 11, range: 22,  rate: 1.0, armor: 3, speed: 110, aggro: 230 },
    archer:  { name: 'Archer',  shape: 'diamond', color: 0x6fb6ff, radius: 9,  hp: 90,  damage: 10, range: 210, rate: 0.9, armor: 1, speed: 110, aggro: 260, ranged: true, projSpeed: 600 },
  },

  // ---------------------------------------------------------------- BUILDINGS
  buildings: {
    footprint: 2,   // each building occupies footprint x footprint tiles (top-left = placement tile). Buildings block movement and can be destroyed.
    regenPct: 0.02, // arrow / cannon / frost towers: max HP per second, always on (Gold Mines do not regenerate)
    arrow:  { name: 'Arrow Tower', key: '1', cost: 100, color: 0x5a6270, core: 0xffffff, hp: 750,
              range: 345, damage: 26, rate: 1.7, projSpeed: 1000, desc: 'Fast single-target arrows.' },
    cannon: { name: 'Cannon',      key: '2', cost: 190, color: 0x5a6270, core: 0xff9a3c, hp: 900,
              range: 390, damage: 48, rate: 0.45, aoe: 70, projSpeed: 480, desc: 'Slow, heavy AoE shots.' },
    frost:  { name: 'Frost Tower', key: '3', cost: 125, color: 0x5a6270, core: 0x5ee0ff, hp: 750,
              range: 330, damage: 15, rate: 1.1, aoe: 55, slow: 0.6, slowTime: 2, vuln: 0.12, vulnTime: 2, projSpeed: 620,
              desc: 'Slows enemies in a small area and makes them take 12% more damage.' },
    mine:   { name: 'Gold Mine',   key: '4', cost: 150, color: 0xd8b21c, core: null,     hp: 400,
              income: [25, 45, 70], desc: 'Gold every second and a payout each wave.' },
    levelMul: { damage: [1, 1.6, 2.4], range: [0, 20, 40], rate: [1, 1.1, 1.2], hp: [1, 1.5, 2.2] },
    armor: 4,
    upgradeCostMul: [0.8, 1.2],   // cost of level 2, level 3 (× base cost)
    sellRefund: 0.5,
  },

  // ---------------------------------------------------------------- ITEMS
  // Gained on level-up: pick 1 of itemPickCount random items. Picking an owned item levels it up (stats add again).
  // stats: per item level, summed by Hero.recalcStats and capped by itemCaps.
  // effect: per-item behaviour settings that do not scale with item level (read by the entity that implements it).
  items: {
    sword:     { name: 'Iron Sword',         color: 0xc0c6d0, shape: 'triangle', stats: { damage: 22 } },
    gloves:    { name: 'Swift Gloves',       color: 0xf2c14e, shape: 'circle',   stats: { attackSpeed: 0.25 } },
    stalker:   { name: 'Nightstalker Boots', color: 0x38bdf8, shape: 'square',   stats: { speed: 40, critChance: 0.12, critDamage: 0.25 } },
    aegis:     { name: 'Aegis Core',         color: 0x93c5fd, shape: 'hexagon',  stats: { armor: 8, hp: 180, shield: 0.08 },   effect: { recharge: 12 } },
    bloodstone:{ name: 'Bloodstone',         color: 0xef4444, shape: 'diamond',  stats: { hp: 150, hpRegen: 5, killHeal: 0.01 } },
    hourglass: { name: 'Hourglass',          color: 0xe8d9a0, shape: 'hexagon',  stats: { cdr: 0.18 } },
    fang:      { name: 'Vampire Fang',       color: 0xb0213a, shape: 'triangle', stats: { lifesteal: 0.2 } },
    storm:     { name: 'Storm Blade',        color: 0x7ee8ff, shape: 'diamond',  stats: { damage: 12, chain: 2 },              effect: { chainMul: 0.7 } },
    thorns:    { name: 'Thorn Mail',         color: 0x4f8a3a, shape: 'hexagon',  stats: { armor: 8, thorns: 0.4 } },
    spellblade:{ name: 'Spellblade',         color: 0xc084fc, shape: 'triangle', stats: { spellblade: 1 },                     effect: { window: 4 } },
    focus:     { name: 'Arcane Focus',       color: 0xc77dff, shape: 'circle',   stats: { skillDamage: 0.3 } },
    frostfire: { name: 'Frostfire Gauntlet', color: 0x67e8f9, shape: 'circle',   stats: { frostfire: 70 },                     effect: { every: 4, radius: 140, slow: 0.6, slowTime: 2 } },
  },
  itemOrder: ['sword', 'gloves', 'stalker', 'aegis', 'bloodstone', 'hourglass', 'fang', 'storm', 'thorns', 'spellblade', 'focus', 'frostfire'],
  itemPickCount: 3,
  itemPickOwnedWeight: 1,   // pick weight = 1 + item level x this (owned items show up more)
  itemCaps: { cdr: 0.4, lifesteal: 0.5, thorns: 0.8, critChance: 0.6, shield: 0.36, killHeal: 0.1, spellblade: 3, chain: 6, skillDamage: 3 },

  // ---------------------------------------------------------------- FEEL
  feel: {
    hitstop: { small: 0.03, charge: 0.055, ult: 0.08, boss: 0.07 },
    damageNumberPool: 70,
  },

  score: { perWave: 150, perKill: 3, perLevel: 75, perSecond: 0.75, bestKey: 'cd_best_hard',   // key name kept so best scores from the old Hard mode carry over
    historyKey: 'cd_runs', historyMax: 20 },   // last runs' summaries, compared on the game-over screen

  // ---------------------------------------------------------------- BALANCE SIMULATION
  // Bot sweeps: node tools/sim.mjs (headless, in Node worker threads).
  // A bot plays every selected hero × loadout × strategy × seed in the real GameScene.
  sim: {
    step: 1 / 30,            // fixed sim tick (s). Kept below the game's 0.05 clamp so Charge/skillshots don't tunnel.
    defaultSeeds: 8,         // runs per hero × loadout × strategy; the report shows each mean's standard error as ±
    defaultWaveCap: 30,      // a run that clears this many waves ends as "cap"
    quick: { strategies: ['turtle'], seeds: 3 },   // tools/sim.mjs --quick: every loadout, these strategies and seeds
    baseSeed: 1000,          // seed index i uses baseSeed + i (same seeds for every combination)
    stallTime: 3600,         // s a wave may stay alive before the run ends as "stalled". Boss waves with the Keep
                             // shield legitimately run long; the 21+ waves field two bosses and 45+ three.

    bot: {
      thinkEvery: 0.25,      // s between movement decisions
      skillEvery: 0.1,       // s between skill checks
      skipsIntervals: true,  // bot skips every wave interval (collecting the same skip gold) so runs are not 20 s idle
      retreatHp: 0.3,        // fall back to the Keep below this HP fraction...
      resumeHp: 0.65,        // ...and return to the fight above this one
      clusterMin: 3,         // area skills wait for this many enemies (or a boss)
      scanRange: 900,        // skill rules consider hostiles within this many px
      lineMin: 2,            // line skills wait for this many enemies in a lane (or a boss, or the focus in range)
      lineCluster: 3,        // ...this many for the wide line skills (Charge, Fissure, Arcane Orb, Volley)
      chargeMinDist: 120,    // Charge at the focus enemy when it is farther than this
      retreatDashThreat: 140,  // while retreating, dash home when a threat is this close
      hookMinDist: 90,       // Chain Hook only pulls enemies farther than this
      warcryHp: 0.6,         // War Cry with any enemy near once below this HP fraction
      riposteThreat: 120, riposteMin: 2, riposteBossRange: 200,
      executeHp: 0.6,        // Execute targets below this HP fraction
      blinkThreat: 110,      // Blink away from threats this close...
      tumbleThreat: 130,     // ...Tumble away from these (and back from a focus within this Ã— attack range, for the crit)
      tumbleSpace: 0.6,
      polyThreat: 160,       // Polymorph a pack this close to the hero
      netThreat: 160,        // Net Shot the nearest threat this close
      trapLead: 0.6,         // s of the lead enemy's movement to place a trap ahead of it
      snipeMinHp: 150,       // Snipe only bosses or enemies with this much max HP
      bossFocusRange: 650,   // fight a boss that is already targeting the hero within this range...
      bossKeepFd: 45,        // ...unless a regular enemy is already this close to the Keep
      telegraphDodge: 170,   // step this far out of a pending boss telegraph
      telegraphReorder: 40,  // only re-issue the dodge move when the target point moved this far
      focusStick: 15,        // keep fighting on the current lane unless another lane's enemy is this much closer to the Keep (flow distance)
      aimError: 0.06,        // aimed skills land off the intended point by a normal error of this × the cast distance
      meleeRange: 200,       // heroes with a longer basic-attack range kite:
      kiteThreat: 110,       // ...a melee enemy targeting the hero this close (edge to edge) makes it step back...
      kiteStep: 80,          // ...this far (toward the Keep)...
      kiteMinCd: 0.3,        // ...only while the next shot is at least this many s away
    },

    // Skill loadouts the bot plays (every job runs once per loadout). Skill ids from CONFIG.skills[hero], Q/W/E in order.
    loadouts: {
      warrior: { bruiser: ['charge', 'whirlwind', 'execute'], control: ['hook', 'warcry', 'fissure'], leader: ['leap', 'banner', 'riposte'] },
      mage: { burst: ['meteor', 'lightning', 'orb'], control: ['freeze', 'gravity', 'pool'], zone: ['blink', 'flamewall', 'polymorph'] },
      archer: { hunter: ['mark', 'snipe', 'rapid'], skirmish: ['tumble', 'volley', 'net'], siege: ['pierce', 'rain', 'trap'] },
    },

    // Item pick priority per hero: on level-up the bot takes the first offered item in this list (else the first offered).
    itemBuilds: {
      warrior: ['sword', 'aegis', 'bloodstone', 'gloves', 'stalker', 'fang', 'thorns', 'storm', 'hourglass', 'spellblade', 'focus', 'frostfire'],
      mage: ['focus', 'spellblade', 'gloves', 'hourglass', 'bloodstone', 'sword', 'storm', 'fang', 'aegis', 'frostfire', 'stalker', 'thorns'],
      archer: ['storm', 'gloves', 'sword', 'frostfire', 'stalker', 'fang', 'bloodstone', 'hourglass', 'focus', 'aegis', 'spellblade', 'thorns'],
    },

    // Spending policies. The bot runs `opening` once, then repeats `loop`, saving up for each step.
    // Steps: 'keep' | 'arrow' | 'cannon' | 'frost' (upgrade an existing one of that type if possible, else build)
    //        | 'mine' (build, else upgrade). Locked / impossible steps are skipped.
    // `maxBuild: true` spends like the HUD's MAX toggle: a new building is placed at the highest level the gold covers.
    strategies: {
      carry:    { label: 'Hero only',  hero: 'active', opening: [], loop: [] },
      turtle:   { label: 'Turtle',     hero: 'active', opening: ['arrow', 'arrow', 'keep', 'cannon'], loop: ['arrow', 'cannon', 'keep', 'frost', 'cannon', 'arrow'], maxBuild: true },
      economy:  { label: 'Economy',    hero: 'active', opening: ['arrow', 'keep', 'keep', 'mine', 'mine', 'mine'], loop: ['arrow', 'mine', 'cannon', 'keep', 'frost'] },
      keepRush: { label: 'Keep rush',  hero: 'active', opening: ['keep', 'keep', 'keep'], loop: ['arrow', 'cannon', 'arrow', 'frost'] },
      balanced: { label: 'Balanced',   hero: 'active', opening: ['arrow', 'keep', 'arrow'], loop: ['cannon', 'keep', 'arrow', 'frost'] },
      idle:     { label: 'Idle hero',  hero: 'idle',   opening: ['arrow', 'arrow', 'keep', 'cannon'], loop: ['arrow', 'cannon', 'keep', 'frost', 'cannon', 'arrow'] },
    },

    // Report flags
    flags: {
      noiseSe: 2,              // hero/strategy gaps flag only beyond this many standard errors (smaller ones are seed luck)
      heroRatio: 1.1,          // one class (median loadout) survives this × longer than another
      strategyRatio: 1.5,      // best strategy vs median strategy (same hero)
      idleShare: 0.85,         // idle hero reaches this fraction of the best active strategy → hero matters little
      towerValueRatio: 2,      // tower damage-per-gold this × above/below the median tower
      lowSkillShare: 0.04,     // a skill doing less than this share of hero damage (in the runs that took it)
      keepDamageShare: 0.5,    // one enemy type dealing more than this share of Keep damage
      earlyLossWave: 5,        // any run lost before this wave
    },
  },
};

// Each skill def knows its own id (damage tags, the sim report)
for (const hero in CONFIG.skills) for (const id in CONFIG.skills[hero]) CONFIG.skills[hero][id].id = id;

// Apply the global walking pace (CONFIG.moveSpeedScale) to every walking speed
for (const def of [
  ...Object.values(CONFIG.enemies), ...Object.values(CONFIG.bosses), ...Object.values(CONFIG.heroes),
  CONFIG.allies.soldier, CONFIG.allies.archer, CONFIG.items.stalker.stats,
]) def.speed *= CONFIG.moveSpeedScale;
CONFIG.skills.mage.polymorph.critterSpeed *= CONFIG.moveSpeedScale;

// Convenience tile → pixel helpers
CONFIG.px = (t) => t * CONFIG.TILE;
CONFIG.MAP_W = CONFIG.map.grid[0].length;
CONFIG.MAP_H = CONFIG.map.grid.length;
CONFIG.WORLD_W = CONFIG.MAP_W * CONFIG.TILE;
CONFIG.WORLD_H = CONFIG.MAP_H * CONFIG.TILE;
// Display depth of something standing at ground y: inside the 20..21 sort band, above ground effects (< 20) and
// below overlays (particles, rings, indicators, hp bars, numbers: 29+).
CONFIG.depthY = (y) => 20 + y / CONFIG.WORLD_H;
