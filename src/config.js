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
    zoom: 1,            // starting world px → screen px; the view shows VIEW_W/zoom × VIEW_H/zoom of the world
    minZoom: 0.6,       // mouse wheel zoom range (never wider than the whole world)
    maxZoom: 1.8,
    zoomStep: 1.15,     // zoom factor per wheel notch
    wheelNotch: 100,    // wheel deltaY that counts as one notch...
    wheelMaxNotches: 3, // ...and the most notches one wheel event applies
    zoomSmoothing: 14,  // higher = snappier wheel zoom
  },

  // Screen layout the camera shares with the HUD (UIScene derives its bars from the same numbers).
  ui: {
    topBar: 24,         // top bar height: the playfield starts below it
    panelBottom: 716,   // every bottom panel ends on this line
    heroW: 620,         // hero panel width...
    heroH: 56,          // ...and height (the playfield ends at its top edge)
    chipLift: 22,       // world px a building's upgrade chip floats above its head (headY)
    loadingTime: 1.0,   // s the loading screen's bar takes to fill before GameScene starts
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
      menuScale: 4.2,       // the selected hero filling the menu's left panel
      loadingScale: 4,      // the picked hero on the loading screen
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
  // Terrain and markers of the map being played live in src/map.js (MAPS, edited with the map editor); CONFIG.useMap
  // copies one in (the first until the lobby picks another). Buildings go on grass or dirt.
  map: {
    ...MAPS[0],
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
  // from the Keep; clearing it pays wave gold plus Gold Mine income.
  waves: {
    firstDelay: 10,
    clearDelay: 8,             // s between a cleared wave and the next one
    // Late-game ramp: past wave `from` every enemy gets 1 + hp[N - 1] × (wave - from)^pow × HP and 1 + dmg[N - 1] × the
    // same × damage (N players; WaveManager.mods `ramp` and `dmg`). Easy early, a wall late: tuned with
    // tools/sim.mjs --quick --players N so bot teams fall by wave 20 and only skilled players get further.
    ramp: { from: 5, pow: 4, hp: [0.000018, 0.0000516, 0.000042], dmg: [0.000018, 0.0000102, 0.000096] },
    // Wave modifiers: from wave `from`, every `every`th wave that brings no boss gets one of `types` (random), announced at
    // its start (WaveManager.planWave → plan.modifier). They change regular enemies only: `count` × enemies, and
    // `hp`, `gold`, `speed`, `rate` (attack speed) multipliers and flat `armor` on their mods.
    modifiers: {
      from: 6, every: 3,
      types: {
        frenzied: { name: 'Frenzied', desc: 'enemies attack and move faster', rate: 1.35, speed: 1.12 },
        armored: { name: 'Armored', desc: 'enemies wear heavy armor', armor: 6 },
        swarm: { name: 'Swarm', desc: 'twice the enemies at half the health', count: 2, hp: 0.5, gold: 0.5 },
      },
    },
    enrage: { after: 150, perSec: 0.02 },   // a wave still alive after 150 s hits harder: +2% enemy damage per s past it
    skipGoldMul: 2,            // manual skip pays this × the seconds left on the interval
    earlyHp: { mul: 0.5, holdWaves: 2, fadeToWave: 10 },   // waves 1-2 have +50% HP, fading linearly to +0% at wave 10
    baseCount: 45,             // enemies in wave 1 (all spawns together)
    countPerWave: 15,          // + this many per wave after
    enemyMul: 1.3,             // flat multiplier on enemy hp and damage
    scaling: 1.02,             // how fast waves ramp: e = (wave-1) * scaling
    hpLinear: 0.12,            // hp mul = enemyMul * (1 + hpLinear*e) * hpExp^e
    hpExp: 1.13,
    dmgPerWave: 0.12,
    speedPerWave: 0.012,
    speedCap: 1.35,
    bossEvery: 5,              // every Nth wave is a boss wave
    bossReplaces: 30,          // regular enemies removed from the wave per boss
    bossTiers: [{ from: 5, count: 1 }, { from: 25, count: 2 }],   // bosses per boss wave
    finalWave: 30,             // clearing this wave wins the run; it brings the final boss (a `final` def in CONFIG.bosses) instead of the bag's
    bossStagger: 35,           // s between the bosses of one wave (each in its own lane)
    bossHpExp: 0.7,            // boss HP uses mods.hp^this instead of mods.hp: flatter than regular enemies
    unlocks: { grunt: 1, runner: 2, brute: 3, archer: 4, sapper: 6, shaman: 8 },
    weights: { grunt: 10, runner: 5, brute: 3, archer: 4, sapper: 2, shaman: 1.5 },
    spawnInterval: 0.35,       // seconds between spawns at one spawn point
    waveGoldBase: 60,          // gold paid when a wave is cleared...
    waveGoldPerWave: 8,        // ...growing per wave
    goldPerWaveScaling: 0.05,  // enemy gold bounty grows by this per wave
  },

  // Global walking pace: every unit's `speed` below (enemies, bosses, heroes, creeps), the Nightstalker Boots
  // speed, Polymorph's critter speed and the Stone Golem's speed are written at the 1.0 pace and multiplied by this at load (see the end
  // of the file). Dashes, charges, projectiles and moving skill zones are not scaled.
  moveSpeedScale: 0.7,

  // ---------------------------------------------------------------- ENEMIES
  enemies: {
    grunt: { desc: 'Basic melee foot soldier. Comes in numbers.', name: 'Grunt', shape: 'circle', color: 0xd94040, radius: 11, hp: 35, speed: 138, damage: 3, range: 22, rate: 1.0, armor: 0, aggro: 160, gold: 2 / 3 },
    runner: { desc: 'Fast and fragile: the first to reach the lanes.', name: 'Runner', shape: 'triangle', color: 0xff5a5a, radius: 9, hp: 20, speed: 233, damage: 2, range: 20, rate: 1.4, armor: 0, aggro: 140, gold: 1 / 3 },
    brute: { desc: 'Slow, armored bruiser that hits hard.', name: 'Brute', shape: 'square', color: 0x8b1a1a, radius: 16, hp: 140, speed: 87, damage: 9, range: 24, rate: 0.7, armor: 6, aggro: 150, gold: 5 / 3 },
    archer: { desc: 'Shoots from range behind the front line.', name: 'Archer', shape: 'diamond', color: 0xe0505a, radius: 10, hp: 28, speed: 126, damage: 3, range: 220, rate: 0.8, armor: 0, aggro: 240, gold: 2 / 3, ranged: true, projSpeed: 520, keepRange: 110, kiteMul: 0.8 },   // backs away from units inside keepRange px, still shooting
    sapper: { desc: 'Ignores heroes and creeps, rushes towers and buildings and deals extra damage to them.', name: 'Sapper', shape: 'square', color: 0xe0802a, radius: 11, hp: 48, speed: 129, damage: 4, range: 24, rate: 1.0, armor: 2, aggro: 120, gold: 1, structureMul: 4, structureBreaker: 520, prefers: 'mine' },   // ignores hero/creeps, rushes structures within this range (else the Keep), a Gold Mine in range first
    shaman: {
      desc: 'Ranged caster that heals and hastes the enemies around it.', name: 'Shaman', shape: 'circle', color: 0x9b4dca, radius: 12, hp: 60, speed: 105, damage: 3, range: 180, rate: 0.7, armor: 1, aggro: 200, gold: 4 / 3, ranged: true, projSpeed: 420,
      healEvery: 2.5, healRadius: 170, healPct: 0.08, hasteMul: 1.25, hasteTime: 3,
      holdBehind: 260,   // with no target, waits while it is ahead of the nearest fighting enemy within this many px
      holdCheck: 0.4,    // s between those checks
    },
  },

  // ---------------------------------------------------------------- ELITES
  // From wave `from`, each regular enemy of a wave rolls `chance` + `perWave` × (wave - from) (at most `max`, × the
  // difficulty's `elite`) to come as an elite (Enemy.makeElite): `hp`/`dmg`/`gold` × its stats, drawn `scale` × larger
  // with a ring in its first affix's colour and the affix names above it, plus `affixes` random affixes. From wave
  // `lieutenant.from`, every wave without a boss also brings one lieutenant: a mini-boss elite of a `types` enemy with
  // its own multipliers and `affixes` affixes, leading a random lane. Rolled when the wave is planned (WaveManager).
  // `knockResist` × the enemy's knockback resistance; a lieutenant also takes `stunMul` × stun durations.
  elites: {
    from: 8, chance: 0.02, perWave: 0.004, max: 0.1, affixes: 1,
    hp: 3, dmg: 1.5, gold: 4, scale: 1.3, knockResist: 2,
    lieutenant: { from: 11, types: ['brute', 'grunt'], hp: 14, dmg: 2.5, gold: 25, scale: 1.8, affixes: 2, knockResist: 4, stunMul: 0.6 },
    types: {
      hasted: { name: 'Hasted', color: 0xffd23f, speed: 1.35, rate: 1.35 },
      shielded: { name: 'Shielded', color: 0x60a5fa, shield: 0.6 },                 // a shield of this share of max HP soaks hits first
      vampiric: { name: 'Vampiric', color: 0xb91c1c, lifesteal: 0.6 },              // heals this share of the damage it deals
      explosive: { name: 'Explosive', color: 0xff7a1a, radius: 85, delay: 0.7, damage: 30 },   // on death: a ring, then damage × its damage mul to player units inside
    },
  },

  // ---------------------------------------------------------------- DIFFICULTY
  // Picked in the lobby (saved under `cd_difficulty`; in a room the host's pick), sim --difficulty. `ramp` scales
  // CONFIG.waves.ramp's hp and dmg coefficients, `elite` the elite chance. Normal is tuned so bot teams fall by wave 20.
  difficulty: {
    normal: { name: 'Normal', desc: 'Bot teams fall before wave 20. Getting further takes skill.', ramp: 1, elite: 1 },
    hard: { name: 'Hard', desc: 'Enemies toughen faster and elites come more often.', ramp: 1.8, elite: 1.6 },
    nightmare: { name: 'Nightmare', desc: 'For the best teams only.', ramp: 3, elite: 2.5 },
  },

  // ---------------------------------------------------------------- BOSSES
  // Five boss types drawn from a bag (see WaveManager): one per boss wave until the bag is empty, then reshuffled.
  // A `final` boss never enters the bag: it comes alone on CONFIG.waves.finalWave.
  // A boss spawns first in its lane and replaces CONFIG.waves.bossReplaces regular enemies. `mechanics` lists the
  // telegraphed skills it runs (Boss.MECHANICS: slam, enrage, summon, storm, charge, mortar), each reading its own
  // fields below; `chainCount` turns its attack into a chain bolt. A `multicast` boss keeps casting during its other
  // casts and its charge. All of it runs from Boss.update(dt) (no Phaser timers or tweens), so pause, hitstop and stun
  // freeze it. With N players (GameScene.players.length) bosses get CONFIG.coop.bossHp / bossDmg (and the co-op ramp).
  // Bosses keep the normal control package: stun ×0.4, knockback ÷6, Polymorph 1s, normal slow/taunt.
  bosses: {
    warlord: {
      desc: 'Telegraphed ground slam that stuns and knocks back. Enrages at half HP: faster, harder hits, more slams.',
      name: 'Warlord', shape: 'hexagon', color: 0xc81e1e, radius: 32, hp: 2500, speed: 78, damage: 80, range: 34, rate: 0.7,
      armor: 5, aggro: 240, gold: 240, boss: true, structureMul: 1.2,
      hint: 'sidestep the slam — it enrages below 50% HP',
      mechanics: ['slam', 'enrage'],
      slamEvery: 7, slamRadius: 150, slamDamage: 180, slamWindup: 1.1, slamStun: 0.6, slamKnock: 380,
      enrageAt: 0.5, enrageSpeed: 1.25, enrageDamage: 1.2, enrageSlamEvery: 5,
    },
    necromancer: {
      desc: 'Kites at range and raises skeletons, which die with it and pay no bounty.',
      name: 'Necromancer', shape: 'circle', color: 0x7c3aed, radius: 26, hp: 1500, speed: 95, damage: 44, range: 280, rate: 0.8,
      armor: 3, aggro: 320, gold: 225, boss: true, structureMul: 1,
      hint: 'kill the skeletons or dive the caster',
      mechanics: ['summon'],
      ranged: true, projSpeed: 480, projColor: 0xb18cff, projKind: 'ball', keepRange: 220, kiteMul: 0.85,
      summonEvery: 8, summonFirst: 4, summonCount: 10, summonCap: 20, summonColor: 0xcbb6f0, summonHpMul: 0.5,
    },
    stormcaller: {
      desc: 'Kites at range; bolts chain between targets and telegraphed lightning circles slow.',
      name: 'Stormcaller', shape: 'diamond', color: 0x38bdf8, radius: 26, hp: 1200, speed: 90, damage: 48, range: 300, rate: 0.8,
      armor: 3, aggro: 320, gold: 210, boss: true, structureMul: 1,
      hint: 'keep moving — the lightning circles telegraph for 1.1s',
      mechanics: ['storm'],
      ranged: true, projSpeed: 520, projColor: 0x7ee8ff, projKind: 'bolt', keepRange: 240, kiteMul: 0.85,
      chainCount: 2, chainMul: 0.6, chainRange: 240,
      stormEvery: 9, stormRange: 1200, stormCount: 3, stormRadius: 120, stormDamage: 165, stormWindup: 1.1, stormSlow: 0.55, stormSlowTime: 2,
      stormFallbackR: 90, stormFallbackVar: 80,
    },
    ravager: {
      desc: 'Charges in a line through your buildings, knocking aside everything it hits. Left exposed after a miss.',
      name: 'Ravager', shape: 'triangle', color: 0xe0552b, radius: 28, hp: 2600, speed: 112, damage: 90, range: 32, rate: 0.8,
      armor: 4, aggro: 260, gold: 225, boss: true, structureMul: 1.2,
      hint: 'step off the charge line — punish the miss',
      mechanics: ['charge'],
      chargeEvery: 8, chargeRange: 500, chargeSpeed: 1000, chargeWindup: 0.7, chargeDamage: 165, chargeKnock: 400, chargeExposed: 1,
      chargeHeroRange: 350, chargeWidth: 46, chargeSubstep: 16, chargeHitPad: 16,
    },
    siegebreaker: {
      desc: 'Goes for towers and buildings; its mortar shells structures for a share of their max HP.',
      name: 'Siegebreaker', shape: 'square', color: 0x6b7280, radius: 32, hp: 2900, speed: 65, damage: 110, range: 34, rate: 0.6,
      armor: 7, aggro: 300, gold: 270, boss: true, structureMul: 2,
      hint: 'intercept it or taunt it off your towers',
      mechanics: ['mortar'],
      structureBreaker: 520,
      mortarEvery: 6, mortarRange: 450, mortarRadius: 140, mortarWindup: 1.2, mortarStructurePct: 0.2, mortarUnitDamage: 60,
    },
    tyrant: {
      desc: 'The final boss, alone on the last wave. Slams, chain bolts, lightning, charges, mortar shells and skeletons, several at once. Enrages at half HP.',
      name: 'Ashen Tyrant', shape: 'hexagon', color: 0x3a1010, radius: 46, hp: 5000, speed: 72, damage: 130, range: 40, rate: 0.5,
      armor: 8, aggro: 320, gold: 600, boss: true, final: true, structureMul: 1,
      hint: 'every boss at once — watch the ground and never stand still',
      mechanics: ['slam', 'enrage', 'summon', 'storm', 'charge', 'mortar'], multicast: true,
      spriteScale: 1.35,      // draws its world sheet larger than the other bosses'
      projSpeed: 600, projColor: 0xff7a3c, projKind: 'bolt', chainCount: 2, chainMul: 0.6, chainRange: 240,
      slamEvery: 9, slamRadius: 190, slamDamage: 160, slamWindup: 1.2, slamStun: 0.6, slamKnock: 420,
      enrageAt: 0.5, enrageSpeed: 1.2, enrageDamage: 1.25, enrageSlamEvery: 6,
      summonEvery: 14, summonFirst: 8, summonCount: 6, summonCap: 12, summonColor: 0x8a6a5a, summonHpMul: 0.5,
      stormEvery: 11, stormRange: 1200, stormCount: 3, stormRadius: 120, stormDamage: 120, stormWindup: 1.2, stormSlow: 0.55, stormSlowTime: 2,
      stormFallbackR: 90, stormFallbackVar: 80,
      chargeEvery: 10, chargeRange: 520, chargeSpeed: 1000, chargeWindup: 0.8, chargeDamage: 150, chargeKnock: 420, chargeExposed: 1.2,
      chargeHeroRange: 380, chargeWidth: 64, chargeSubstep: 16, chargeHitPad: 18,
      mortarEvery: 9, mortarRange: 450, mortarRadius: 150, mortarWindup: 1.3, mortarStructurePct: 0.06, mortarUnitDamage: 80,
    },
  },

  // ---------------------------------------------------------------- CO-OP
  // N players (1..maxPlayers, GameScene.players.length): N× regular enemies per wave and creeps per lane. Gold is split:
  // every player gets 1/N of each team stream (passive, bounties, wave gold, every Gold Mine, whoever built it), so the
  // team earns what one solo player would. Tables below are indexed by N - 1 (1 = solo): regular enemies (boss summons
  // too) get enemyHp × HP, bosses bossHp × HP and bossDmg × damage. The late-game ramp is CONFIG.waves.ramp.
  // spawnWindow: a co-op wave (bosses included) spawns within this many s.
  // botStrategy: a new lobby bot's playstyle and the ?players=N dev teammates' (a CONFIG.sim.strategies key).
  coop: {
    maxPlayers: 3, botStrategy: 'turtle',
    enemyHp: [1, 1.15, 1.25],
    bossHp: [1, 2, 3],
    bossDmg: [1, 1.3, 1.5],
    spawnWindow: 10,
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
      damage: 36, attackRate: 0.9, windup: 0.24, range: 34, armor: 6,
      speed: 255, accel: 9000, acquireRange: 220,
      perLevel: { hp: 85, hpRegen: 0.6, damage: 3.6, attackSpeed: 0.035, speed: 0.008 },
      attack: 'cleave', cleaveReach: 70, cleaveArc: 120, cleaveKnock: 60, attackDesc: 'Attack: cleaves every enemy in a cone in front',
      desc: 'A frontline bruiser who wades into the pack. The most HP and armor of the three let the warrior hold a lane alone while every swing cleaves the whole front rank; rushes, leaps and taunts drag enemies off the towers and onto the axe.',
    },
    mage: {
      name: 'Mage', tagline: 'Ranged · fragile · fast · exploding fireballs', color: 0xa855f7, radius: 13,
      hp: 440, hpRegen: 1.5,
      damage: 24, attackRate: 0.9, windup: 0.2, range: 230, armor: 3,
      speed: 290, accel: 9000, acquireRange: 300,
      perLevel: { hp: 52, hpRegen: 0.25, damage: 3.0, attackSpeed: 0.04, speed: 0.015 },
      attack: 'splash', splashRadius: 46, projSpeed: 820, attackDesc: 'Attack: fireball that explodes in a small area',
      desc: 'A glass cannon. Every fireball splashes and the skills cover the ground in fire, ice and lightning, but with the lowest HP of the three the mage lives by keeping range and moving before the pack arrives.',
    },
    archer: {
      name: 'Archer', tagline: 'Ranged · rapid arrows that split to a second target', color: 0x22c55e, radius: 13,
      hp: 500, hpRegen: 2.5,
      damage: 22, attackRate: 1.7, windup: 0.16, range: 260, armor: 3,
      speed: 270, accel: 9000, acquireRange: 400,
      perLevel: { hp: 62, hpRegen: 0.4, damage: 2.8, attackSpeed: 0.045, speed: 0.011 },
      attack: 'arrow', projSpeed: 1800, split: 1, splitMul: 0.6, splitRange: 260,
      attackDesc: 'Attack: very fast arrow; a second arrow hits an enemy near the target for 60%',
      desc: 'The fastest attacker by far, with the longest range. Every shot splits to a second enemy, so steady fire melts packs and bosses from afar while traps, volleys and quick feet keep the archer out of reach.',
    },
  },
  heroCommon: {
    critChance: 0.12,
    critMult: 1.8,
    speedGrowthCap: 0.3,     // move speed gained from levels stops at +30%
    respawnBase: 5,          // respawn = base + respawnPerLevel × level seconds, capped at respawnMax (Hero.respawnTime)
    respawnPerLevel: 1,
    respawnMax: 20,
    respawnPerWave: 0.75,    // ...plus this many s per wave past respawnWaveFrom (uncapped): a late death costs a lane
    respawnWaveFrom: 10,
    skillBufferTime: 0.4,    // s a skill press is remembered while the hero is busy
    skillPicks: 3,           // regular skills chosen before the run (Q/W/E in pick order), plus one ultimate on R
    // Ascensions: every N levels the hero takes one picked skill one tier up; each skill has two tiers (CONFIG.skills[hero][id].up)
    ascensionEvery: 5,
    ascensionMax: 2,
    // Skills scale with hero level (per level above 1)
    skillScaling: { damage: 0.08, radius: 0.015, duration: 0.025, cdr: 0.015, cdrCap: 0.3 },
    totalCdrCap: 0.6,        // level cdr + item cdr combined
  },

  // Active skills per hero, regular and ultimate (`ult: true`) in one table. Before the run the player takes
  // heroCommon.skillPicks regular skills (Q/W/E in pick order) and one ultimate (R, a long cooldown).
  // cast: 'aim' = key then left-click at the cursor, 'instant' = fires on key press (toward the cursor).
  // aim: indicator while aiming: 'circle' (range + radius), 'line' (range + width), 'cone' (range + arc),
  //      'target' (an enemy near the cursor within range), 'dash' (range).
  // Damage = skillDamage(damage) + adMul × attack damage. radius scales with skillScaling.radius, durations with .duration.
  // icon: [shape, colour] for the HUD and the skill card. move: a movement skill.
  // utility: deals little or no damage of its own (the sim report doesn't flag its low damage share).
  // knock values are knockback forces.
  skills: {
    warrior: {
      charge: {
        name: 'Charge', cast: 'aim', aim: 'dash', cd: 8, range: 320, speed: 1400, width: 26, minDist: 80, damage: 60, adMul: 1.2, stun: 1, knock: 260, move: true,
        icon: ['triangle', 0x9cc8ff], desc: 'Rush toward the cursor. The first enemy hit is stunned for 1s; everyone in the way is hit and shoved aside.',
        up: [{ name: 'Bulldoze', desc: 'Carries the first enemy hit and slams them when the rush ends for +100% damage and a 0.8s stun.', carry: true, slamMul: 1, slamStun: 0.8, carryStun: 0.2 },
        { name: 'Juggernaut', desc: 'The rush ends in a 150px shockwave that stuns; each enemy it hits takes 0.5s off the cooldown, up to half of it.', shockRadius: 150, shockStun: 0.6, shockKnock: 240, shockMul: 0.6, cdRefund: 0.5, refundCap: 0.5 }]
      },
      leap: {
        name: 'Leap Slam', cast: 'aim', aim: 'circle', cd: 10, range: 300, radius: 120, airTime: 0.45, damage: 80, adMul: 1.4, knock: 300, move: true,
        icon: ['hexagon', 0xffb347], desc: 'Jump to a spot. The landing hits everything around and knocks it away.',
        up: [{ name: 'Seismic Leap', desc: 'Landing cracks a crater for 3s that slows 45% and burns; the jump is 25% faster.', airTime: 0.34, craterTime: 3, craterRadius: 0.8, craterSlow: 0.55, craterDps: 45 },
        { name: 'Echo Slam', desc: 'The crater erupts again 1.2s later for full damage and a 0.6s stun; +150 range.', range: 450, aftershock: 1.2, aftershockStun: 0.6 }]
      },
      // Whirlwind (ultimate): every `tick` s for `duration` s, hits every enemy within `radius` (full circle). Basic
      // attacks keep going while it spins; `pull` (tier III) drags enemies inside toward the warrior, px/s.
      whirlwind: {
        name: 'Whirlwind', ult: true, cast: 'instant', cd: 25, radius: 120, duration: 4, tick: 0.25, adMul: 1.1, moveMul: 0.8, knock: 25,
        icon: ['circle', 0x7ee8ff], desc: 'Spin for 4s, hitting every enemy around you four times a second. Your basic attacks keep landing and you can move, a little slower.',
        up: [{ name: 'Cyclone', desc: 'The spin reaches 30% farther and lasts 6s.', radius: 145, duration: 6 },
        { name: 'Bladestorm', desc: 'The spin drags enemies inward and you move at full speed.', pull: 170, moveMul: 1 }]
      },
      // War Cry: the taunt lasts `duration`; the damage reduction and attack speed last `guardTime`.
      warcry: {
        name: 'War Cry', anim: 'block', cast: 'instant', cd: 18, radius: 230, duration: 3, guardTime: 3, reduction: 0.5, utility: true,
        icon: ['diamond', 0xff6040], desc: 'Taunt every enemy nearby for 3s and take 50% less damage meanwhile.',
        up: [{ name: 'Battle Fury', desc: 'Guard lasts 5s at 60% less damage and gives you +25% attack speed.', guardTime: 5, reduction: 0.6, atkSpeed: 0.25 },
        { name: 'Iron Will', desc: 'Guard lasts 7s at 70% less damage and gives you +50% attack speed.', guardTime: 7, reduction: 0.7, atkSpeed: 0.5 }]
      },
      riposte: {
        name: 'Riposte', anim: 'block', cast: 'instant', cd: 12, duration: 1.5, range: 190, arc: 2.1, damage: 80, adMul: 1.3, reflect: 2, knock: 220,
        icon: ['diamond', 0xe8d9a0], desc: 'Block all damage for 1.5s, then release a cone blast: base damage plus twice what you blocked.',
        up: [{ name: 'Perfect Parry', desc: 'Stores 3x the damage blocked and the blast stuns for 0.8s.', reflect: 3, blastStun: 0.8 },
        { name: 'Unbreakable Riposte', desc: 'The blast becomes a full circle, heals 40% of what you stored and half cooldown if nothing was blocked.', arc: 6.283, healStored: 0.4, cdHalf: true }]
      },
      banner: {
        name: 'War Banner', anim: 'block', cast: 'aim', aim: 'circle', cd: 18, range: 400, radius: 190, duration: 8, atkSpeed: 0.5, vuln: 0.3,
        stompEvery: 2, stompRadius: 160, stompDamage: 50, stompAdMul: 0.8, stompStun: 0, stompKnock: 120,
        icon: ['square', 0xffd23f], desc: 'Plant a banner for 8s: you and your creeps inside attack 50% faster, enemies inside take 30% more damage, and it stomps the ground around it every 2s.',
        up: [{ name: 'Standard of Conquest', desc: 'Enemies inside are slowed 35%, allies heal 2% max HP per second and +25% radius.', radius: 240, slow: 0.65, allyHeal: 0.02 },
        { name: 'Warband', desc: 'The banner marches with you as an aura, and it stomps every 1.5s, farther and harder, stunning for 0.3s.', aura: true, stompEvery: 1.5, stompRadius: 200, stompDamage: 80, stompAdMul: 1.1, stompStun: 0.3, stompKnock: 220 }]
      },
      // Last Stand (ultimate): HP cannot drop below 1 for `duration` s (Hero.onDamaged); critDamage adds to the crit
      // multiplier, atkSpeed is an attack-speed buff (+2 = triple speed).
      laststand: {
        name: 'Last Stand', ult: true, anim: 'block', cast: 'instant', cd: 60, duration: 10, critDamage: 1.5, atkSpeed: 2, utility: true,
        icon: ['hexagon', 0xdc2626], desc: 'For 10s you cannot die: HP stops at 1. Your basic attacks deal +150% crit damage and you attack 200% faster.',
        up: [{ name: 'Blood Oath', desc: 'You heal for 25% of all damage you deal while it lasts.', lifesteal: 0.25 },
        { name: 'Undying Rage', desc: 'Lasts 14s and adds +30% crit chance to your basic attacks. When it ends you heal 40% of your max HP.', duration: 14, critChance: 0.3, endHeal: 0.4 }]
      },
    },
    mage: {
      freeze: {
        name: 'Deep Freeze', anim: 'spell2', cast: 'aim', aim: 'circle', cd: 15, range: 500, radius: 130, damage: 25, freeze: 1.2,
        icon: ['hexagon', 0x5ee0ff], desc: 'Freeze enemies in an area, rooting them in place.',
        up: [{ name: 'Permafrost', desc: 'Leaves a frozen field for 2.5s that slows 60% and burns anyone entering.', fieldTime: 2.5, fieldTick: 0.5, fieldSlow: 0.4, fieldDps: 25 },
        { name: 'Absolute Zero', desc: 'Frozen enemies that die shatter, freezing and damaging those nearby; frozen enemies take 20% more damage.', shatter: true, shatterRadius: 120, shatterStun: 0.5, bonusVuln: 0.2 }]
      },
      meteor: {
        name: 'Meteor', ult: true, anim: 'spell2', cast: 'aim', aim: 'circle', cd: 32, range: 620, radius: 130, warn: 1, damage: 220, knock: 220, burnDps: 35, burnTime: 3, tick: 0.5,
        icon: ['circle', 0xff5030], desc: 'One meteor, telegraphed for 1s. Huge area damage, and the ground burns for 3s.',
        up: [{ name: 'Meteor Shower', desc: 'Three meteors land in sequence around the target.', shower: 3, showerDelay: 0.3, showerMul: 0.7, showerRadius: 0.75 },
        { name: 'Extinction', desc: 'The crater erupts twice more, scorching survivors for +25% damage taken.', eruptions: 2, eruptionDelay: 0.9, scorch: 0.25, scorchTime: 3 }]
      },
      lightning: {
        name: 'Chain Lightning', cast: 'aim', aim: 'target', cd: 6, range: 560, damage: 185, jumps: 6, jumpRange: 230, falloff: 0.9,
        icon: ['triangle', 0x7ee8ff], desc: 'A bolt that jumps between up to 7 enemies, a little weaker with each jump.',
        up: [{ name: 'Forked Storm', desc: 'Three more jumps at longer range; struck enemies are slowed.', jumps: 9, jumpRange: 320, slow: 0.7, slowTime: 1 },
        { name: 'Eye of the Storm', desc: 'A storm cloud lingers over the last target, striking nearby enemies for 3s.', cloudTime: 3, cloudRange: 220, cloudEvery: 0.4, cloudMul: 0.35 }]
      },
      pool: {
        name: 'Poison Pool', cast: 'aim', aim: 'circle', cd: 10, range: 450, radius: 100, duration: 5, dps: 20, tick: 0.5, slow: 0.7,
        icon: ['circle', 0x7cd63c], desc: 'Poison the ground for 5s: damage over time and a 30% slow.',
        up: [{ name: 'Creeping Plague', desc: 'The pool crawls toward the nearest enemy and its slow lingers after leaving.', creep: 45, linger: 2 },
        { name: 'Toxic Bloom', desc: 'Enemies that die inside burst into small pools; the pool erupts when it expires.', bloom: true, bloomRadius: 0.5, bloomTime: 2, erupt: 1.4, eruptSlowTime: 2 }]
      },
      gravity: {
        name: 'Gravity Well', anim: 'spell2', cast: 'aim', aim: 'circle', cd: 24, range: 520, radius: 170, duration: 2, pull: 230, implodeRadius: 120, damage: 90,
        icon: ['hexagon', 0x6b4dca], desc: 'A singularity pulls enemies to its centre for 2s, then implodes.',
        up: [{ name: 'Event Horizon', desc: 'Enemies at the centre are stunned and crushed while they are held.', holdStun: 0.8, crushDps: 30 },
        { name: 'Supernova', desc: 'The implosion erupts twice and every kill throws a shockwave.', double: true, novaRadius: 130, novaStun: 0.3 }]
      },
      polymorph: {
        name: 'Polymorph', cast: 'aim', aim: 'circle', cd: 16, range: 480, radius: 110, duration: 2.5, bossDuration: 1, critterSpeed: 60, vuln: 0.3, bomb: true, bombRadius: 80, bombDamage: 60, bombStun: 0,
        icon: ['circle', 0xff9ad5], desc: 'Turn enemies in an area into harmless critters for 2.5s (bosses 1s). Critters take 30% more damage and pop when it ends, hitting those around them.',
        up: [{ name: 'Mass Polymorph', desc: 'Bigger area, critters take +50% damage, bosses are polymorphed longer.', radius: 160, bossDuration: 1.5, vuln: 0.5 },
        { name: 'Sheep Bomb', desc: 'Critters explode much harder and stun when it ends, and a critter kill spreads the polymorph.', bombRadius: 120, bombDamage: 160, bombStun: 0.4, spreadRange: 220 }]
      },
      // Stone Golem (ultimate): bursts out at the target (damage + knock in `radius`), then fights as an allied unit for
      // `life` s (Summon). hp grows with hero level like skill damage (not with Sigil of Power); hits use skillDamage.
      // Without an enemy within `aggro` it hunts the nearest one anywhere; with none left it walks back to where it rose. sizeMul (tier II) scales its radius, HP and hits;
      // spriteScale draws its sheet larger than an ogre's (the sheet can't grow past the 4096 px texture). hitKnock: its
      // own hits' knockback. slamRetry (tier III): s until the slam tries again when no enemy is in slamRadius.
      golem: {
        name: 'Stone Golem', ult: true, summon: true, anim: 'spell2', cast: 'aim', aim: 'circle', cd: 45, range: 480, radius: 120, damage: 140, knock: 280,
        life: 20, hp: 900, hit: 45, hitKnock: 120, rate: 0.8, reach: 30, size: 22, armor: 8, speed: 150, aggro: 280, spriteScale: 1.35,
        icon: ['hexagon', 0x9ca3af], desc: 'A stone golem bursts from the ground at the target, hitting and knocking back everything around, then fights for you for 20s.',
        up: [{ name: 'Mountain Heart', desc: 'Its emergence taunts enemies nearby for 3s, and the golem is 50% bigger, tougher and stronger.', taunt: 3, tauntRadius: 220, sizeMul: 1.5 },
        { name: 'Earthshaker', desc: 'Every 4s the golem slams the ground, stunning enemies around it for 1s.', slamEvery: 4, slamRetry: 0.5, slamRadius: 150, slamDamage: 90, slamStun: 1, slamKnock: 160 }]
      },
    },
    archer: {
      volley: {
        name: 'Volley', cast: 'aim', aim: 'cone', cd: 5.5, range: 520, arc: 0.9, arrows: 13, speed: 1300, damage: 45, adMul: 1.0, pierce: 2,
        icon: ['triangle', 0xfacc15], desc: 'Fire a fan of 13 arrows in a cone; each passes through two enemies.',
        up: [{ name: 'Triple Volley', desc: 'Fires three volleys in quick succession, each wider.', bursts: 3, burstDelay: 0.3, burstArc: 0.22 },
        { name: 'Storm Ring', desc: 'Arrows leave in a full circle and pierce four enemies.', ring: true, arrows: 24, pierce: 4 }]
      },
      rain: {
        name: 'Arrow Rain', cast: 'aim', aim: 'circle', cd: 12, range: 560, radius: 140, duration: 3, dps: 42, tick: 0.25, slow: 0.6,
        icon: ['hexagon', 0xa3e635], desc: 'Arrows rain on an area for 3s, hitting and slowing everything inside.',
        up: [{ name: 'Twin Rain', desc: 'A second, smaller rain chases the nearest enemy.', twin: true, twinRadius: 0.6, twinChase: 420, twinSpeed: 130, twinMul: 0.7 },
        { name: 'Skyfall', desc: 'The zone grows 50% and ends with a massive volley that knocks everything back.', grow: 0.5, finale: true, finaleKnock: 260, finaleRadius: 1.15, finaleMul: 4 }]
      },
      trap: {
        name: 'Explosive Trap', cast: 'aim', aim: 'circle', cd: 6, range: 420, radius: 110, trigger: 34, arm: 0.3, life: 60, max: 3, damage: 180, root: 1.5,
        icon: ['square', 0xf97316], desc: 'Place a trap (up to 3). The first enemy to step on it sets off an explosion that roots everything nearby.',
        up: [{ name: 'Cluster Mines', desc: 'The trap scatters three bomblets that detonate 0.25s later.', cluster: 3, clusterRadius: 90, clusterDelay: 0.25, clusterOffset: 55, clusterMul: 0.45 },
        { name: 'Demolition Network', desc: 'One trap detonates every armed trap and the blasts leave scorched ground.', network: true, scorchTime: 3, scorchDps: 40 }]
      },
      mark: {
        name: "Hunter's Mark", cast: 'aim', aim: 'target', cd: 11, range: 700, duration: 10, vuln: 0.35, jumpRange: 320, utility: true,
        icon: ['diamond', 0xef4444], desc: 'Mark an enemy: it takes 35% more damage from everything. If it dies, the mark jumps to the nearest enemy.',
        up: [{ name: 'Pack Brand', desc: 'Marks the two nearest enemies too, and marked enemies are slowed.', pack: 3, slow: 0.75, packRange: 340 },
        { name: 'Death Mark', desc: 'Marked kills explode, the mark jumps to two enemies, and the kill resets Mark.', explode: true, explodeRadius: 120, explodeDamage: 90, explodeSlow: 0.7, explodeSlowTime: 1.5, jump: 2 }]
      },
      rapid: {
        name: 'Rapid Fire', ult: true, cast: 'instant', cd: 30, duration: 6, atkSpeed: 1, utility: true,
        icon: ['circle', 0xfde047], desc: '6s of double attack speed, and you can shoot while moving.',
        up: [{ name: 'Suppressive Fire', desc: 'Your arrows slow, and Rapid Fire lasts 2s longer.', duration: 8, suppress: 0.7, suppressTime: 1 },
        { name: 'Lead Storm', desc: 'Each attack fires at two more nearby enemies and you move 20% faster.', multi: 2, moveBoost: 0.2, multiRange: 340, multiSpeed: 1300, multiDist: 520, multiMul: 0.7 }]
      },
      net: {
        name: 'Net Shot', cast: 'aim', aim: 'line', cd: 9, range: 460, width: 14, speed: 1500, damage: 110, adMul: 1.2, root: 2.2, netRadius: 90, splashRoot: 0.6, vuln: 0.3, recoil: 220, recoilSpeed: 1100, move: true,
        icon: ['hexagon', 0xd6d3d1], desc: 'Fire a net that roots the first enemy hit (and those next to it), leaving them 30% more vulnerable, and throws you backward.',
        up: [{ name: 'Bola Shot', desc: 'The impact drags enemies toward the centre and roots them longer.', drag: 80, root: 2.5 },
        { name: "Weaver's Web", desc: 'Leaves a web for 4s that roots anyone entering.', webTime: 4, webRadius: 120, webRoot: 1, webSlow: 0.5 }]
      },
      // Mirror Image (ultimate): `count` illusions of the archer for `life` s (Summon with the archer's sprite). Each shoots
      // her basic attack (split arrow included) at adMul × her damage and attack speed, has her max HP and takes
      // takenMul × damage. Explode (tier III): on death or expiry, damage and a root around it.
      mirror: {
        name: 'Mirror Image', ult: true, summon: true, cast: 'instant', cd: 35, life: 12, count: 1, adMul: 0.5, takenMul: 3, spread: 60, follow: 140,
        icon: ['diamond', 0x93c5fd], desc: 'An illusion of you appears for 12s and shoots like you for 50% damage (raised by skill damage). Enemies can attack it, and it takes triple damage.',
        up: [{ name: 'Hall of Mirrors', desc: 'Two illusions appear.', count: 2 },
        { name: 'Shattering Images', desc: 'Illusions explode when they die or fade, damaging and rooting enemies nearby for 1.5s.', explode: true, explodeRadius: 140, explodeDamage: 200, explodeRoot: 1.5 }]
      },
    },
  },

  // ---------------------------------------------------------------- KEEP, TOWERS & CREEPS
  // The Keep levels up endlessly (Keep.levelDef computes each level). A new level unlocks every `unlockEvery` waves
  // reached (missed ones pile up) and costs `cost.base × cost.growth^(level-2)`. Every level adds flat creep, lane tower
  // and Keep stats; arrows start at `attack.from`, repair at `repair.from`, both growing per level.
  keep: {
    desc: 'Your castle: game over when it falls, but it is shielded while any lane tower stands. Buy levels to strengthen creeps, towers and the Keep.',
    hp: 1600, hpPerLevel: 400,
    unlockEvery: 5,                  // waves per new level: level 2 at wave 5, level 3 at wave 10, ...
    cost: { base: 400, growth: 1.4 },
    creepScaling: 0.12,              // creep hp/damage per level above 1
    towerScaling: 0.2,               // lane tower hp/damage per level above 1
    attack: {
      from: 2, damage: 60, damagePerLevel: 14, range: 1080, rangePerLevel: 30, rangeMax: 1320,
      rate: 1.0, ratePerLevel: 0.05, rateMax: 1.8, shotsEvery: 5
    },   // +1 shot every shotsEvery levels
    repair: { from: 4, base: 10, perLevel: 2 },   // HP/s to the Keep and structures within repairRadius
    repairRadius: 1200,  // a repairing Keep also repairs structures this close (px), same HP/s
  },
  tower: {               // allied lane tower (fixed on the map; destroyed for good)
    desc: 'Allied lane tower, fixed on the map and destroyed for good. While any stands, the Keep is shielded.',
    hp: 1400, armor: 6, range: 390, damage: 30, rate: 1.0, projSpeed: 750,
    regenPct: 0.02,      // allied lane towers: max HP per second, always on
  },
  allies: {              // lane creeps: spawned at the Keep when a wave starts, march down their lane toward the enemy spawn
    perLane: 4,          // creeps per lane when the first wave starts (survivors count: a wave only tops a lane up)...
    perLaneEvery: 3,     // +1 per lane every this many waves...
    perLaneMax: 12,      // ...up to this many
    archerEvery: 4,      // 1 archer per this many creeps in a lane (at least 1)
    // When a wave is cleared the survivors walk to their lane's hold point, just in front (enemy side) of the lane's
    // outermost standing tower (WaveManager.holdPoint; the rally point by the Keep once the lane has no tower left).
    // When the next wave starts its new creeps spawn at the rally point and walk out to it, and the lane marches
    // together once gathered there.
    holdAhead: 3,        // tiles in front of the outermost standing tower, down the lane toward the enemy spawn
    regroupRadius: 90,   // a lane is gathered once all its creeps are this close (px) to its hold point...
    regroupWait: 10,     // ...or this many s after the wave starts, whichever comes first
    regroupNear: 160,    // px from its hold slot where a creep leaves the Keep's flow field and walks straight to it
    regroupFlowSlack: 4, // (Ally.walkBack: it also leaves once no more than this much farther from the Keep, in flow
                         // distance, than the slot, and paths to it from there)
    slotSnap: 12,        // px radius a hold or rally slot is moved by onto walkable ground (WaveManager.holdPoint/slotAround)
    regroupArrive: 4,    // px from its hold slot that counts as arrived
    soldier: { desc: 'Melee lane creep. Spawns at the Keep each wave and marches down its lane.', name: 'Soldier', shape: 'circle', color: 0x4a8fe0, radius: 10, hp: 160, damage: 11, range: 22, rate: 1.0, armor: 3, speed: 110, aggro: 230 },
    archer: { desc: 'Ranged lane creep: one per few soldiers in a lane.', name: 'Archer', shape: 'diamond', color: 0x6fb6ff, radius: 9, hp: 90, damage: 10, range: 210, rate: 0.9, armor: 1, speed: 110, aggro: 260, ranged: true, projSpeed: 600 },
  },
  // Hero summons (Stone Golem, Mirror Image; src/entities/Summon.js). Per-summon numbers are in the skill defs.
  summon: {
    firstAttack: 0.4,    // s before a fresh summon's first attack
    retarget: 0.3,       // s between target checks
    leash: 1.5,          // keeps its target until it is farther than aggro x this
    returnDist: 30,      // px from its anchor (or follow spot) before it walks back...
    arriveDist: 20,      // ...stopping this close to it
    accel: 1500,         // px/s² steering acceleration
  },

  // ---------------------------------------------------------------- BUILDINGS
  buildings: {
    footprint: 2,   // each building occupies footprint x footprint tiles (top-left = placement tile). Buildings block movement and can be destroyed.
    regenPct: 0.02, // arrow / cannon / frost towers: max HP per second, always on (Gold Mines do not regenerate)
    arrow: {
      name: 'Arrow Tower', key: '1', cost: 100, color: 0x5a6270, core: 0xffffff, hp: 750,
      range: 345, damage: 26, rate: 1.7, projSpeed: 1000, desc: 'Fast single-target arrows.'
    },
    cannon: {
      name: 'Cannon', key: '2', cost: 190, color: 0x5a6270, core: 0xff9a3c, hp: 900,
      range: 390, damage: 48, rate: 0.45, aoe: 70, projSpeed: 480, desc: 'Slow, heavy AoE shots.'
    },
    frost: {
      name: 'Frost Tower', key: '3', cost: 125, color: 0x5a6270, core: 0x5ee0ff, hp: 750,
      range: 330, damage: 15, rate: 1.1, aoe: 55, slow: 0.6, slowTime: 2, vuln: 0.12, vulnTime: 2, projSpeed: 620,
      desc: 'Slows enemies in a small area and makes them take 12% more damage.'
    },
    mine: {
      name: 'Gold Mine', key: '4', cost: 150, color: 0xd8b21c, core: null, hp: 400,
      income: [25, 45, 70], desc: 'Gold every second and a payout each wave.'
    },
    levelMul: { damage: [1, 1.6, 2.4], range: [0, 20, 40], rate: [1, 1.1, 1.2], hp: [1, 1.5, 2.2] },
    armor: 4,
    upgradeCostMul: [0.8, 1.2],   // cost of level 2, level 3 (× base cost)
    sellRefund: 0.5,
  },

  // ---------------------------------------------------------------- ITEMS
  // Gained on level-up: pick 1 of itemPickCount random items. Picking an owned item levels it up (stats add again).
  // heroes: the heroes whose offers include the item (omitted: every hero).
  // stats: per item level, summed by Hero.recalcStats and capped by itemCaps.
  // effect: per-item behaviour settings that do not scale with item level (read by the entity that implements it).
  items: {
    sword: { name: 'Iron Sword', color: 0xc0c6d0, shape: 'triangle', heroes: ['warrior', 'archer'], stats: { itemDamage: 20 } },   // itemDamage: capped attack damage
    gloves: { name: 'Swift Gloves', color: 0xf2c14e, shape: 'circle', stats: { attackSpeed: 0.3, attackCdr: 0.05 } },   // attackCdr: s off Q/W/E cooldowns per basic attack
    stalker: { name: 'Nightstalker Boots', color: 0x38bdf8, shape: 'square', stats: { speed: 25, critChance: 0.12 } },
    edge: { name: "Executioner's Edge", color: 0xfb7185, shape: 'triangle', stats: { critDamage: 0.3 } },
    aegis: { name: 'Aegis Core', color: 0x93c5fd, shape: 'hexagon', heroes: ['warrior'], stats: { armor: 8, hp: 180, shield: 0.08, thorns: 0.2 }, effect: { recharge: 12 } },
    bloodstone: { name: 'Bloodstone', color: 0xef4444, shape: 'diamond', heroes: ['warrior'], stats: { hp: 150, hpRegen: 5, damage: 14, killHeal: 0.01 } },
    hourglass: { name: 'Hourglass', color: 0xe8d9a0, shape: 'hexagon', stats: { cdr: 0.12 } },
    fang: { name: 'Vampire Fang', color: 0xb0213a, shape: 'triangle', stats: { lifesteal: 0.2, skillLifesteal: 0.07 } },   // lifesteal: basic attacks; skillLifesteal: skill hits
    storm: { name: 'Storm Blade', color: 0x7ee8ff, shape: 'diamond', heroes: ['archer'], stats: { damage: 12, chain: 2 }, effect: { chainMul: 0.7 } },
    spellblade: { name: 'Spellblade', color: 0xc084fc, shape: 'triangle', heroes: ['warrior', 'mage'], stats: { spellblade: 1 }, effect: { window: 4 } },
    sigil: { name: 'Sigil of Power', color: 0xc77dff, shape: 'circle', stats: { skillDamage: 0.3 } },
    frostfire: { name: 'Frostfire Gauntlet', color: 0x67e8f9, shape: 'circle', heroes: ['mage', 'archer'], stats: { frostfire: 1.5 }, effect: { every: 4, radius: 140, slow: 0.6, slowTime: 2 } },   // frostfire: nova damage × attack damage
    ward: { name: 'Runic Ward', color: 0x818cf8, shape: 'square', heroes: ['mage', 'archer'], stats: { hp: 60, ward: 0.1 }, effect: { time: 3 } },   // each skill cast: a ward x max HP shield for time s
  },
  itemOrder: ['sword', 'gloves', 'hourglass', 'fang', 'aegis', 'bloodstone', 'stalker', 'edge', 'spellblade', 'sigil', 'frostfire', 'storm', 'ward'],
  itemPickCount: 4,   // offered per pick; items whose capped stats are all at itemCaps are never offered
  itemReroll: { base: 50, growth: 1.5 },   // a new offer costs base x growth^(re-rolls already bought this run) gold
  itemPickOwnedWeight: 1,   // pick weight = 1 + item level x this (owned items show up more)
  itemCaps: { cdr: 0.4, lifesteal: 0.5, skillLifesteal: 0.175, thorns: 0.8, critChance: 0.6, critDamage: 0.6, shield: 0.36, ward: 0.3, killHeal: 0.1, spellblade: 3, chain: 6, skillDamage: 1.5, itemDamage: 200, attackCdr: 0.15, frostfire: 4.5 },

  // ---------------------------------------------------------------- FEEL
  feel: {
    hitstop: { small: 0.03, charge: 0.055, ult: 0.08, boss: 0.07 },
    damageNumberPool: 70,
  },

  score: {
    perWave: 150, perKill: 3, perLevel: 75, perSecond: 0.75, bestKey: 'cd_best_hard',   // key name kept so best scores from the old Hard mode carry over
    historyKey: 'cd_runs', historyMax: 20
  },   // last runs' summaries, compared on the game-over screen

  // ---------------------------------------------------------------- ONLINE (server/, NetWorld, NetClient)
  net: {
    snapHz: 15,         // snapshots a room sends each player per second
    interp: 0.1,        // s the world is drawn behind the newest snapshot: keep it above 1 / snapHz
    clockJump: 0.25,    // s a snapshot may run ahead of the client's room clock before it jumps instead of easing...
    clockBehind: 1,     // ...or behind it
    clockEase: 0.1,     // share of the clock error corrected per snapshot
    rejoinEvery: 2,     // s between reconnect attempts after the connection drops...
    rejoinFor: 60,      // ...for at most this long (the server's --grace), then back to the menu
    failShow: 2.5,      // s a lost game's message stays on screen before the lobby
    pingEvery: 1,       // s between round-trip pings (the top bar shows the round trip and the snapshot rate)
    slowRtt: 200,       // ms: the top bar's connection text turns yellow above this round trip...
    slowHz: 10,         // ...or below this snapshot rate
  },

  // ---------------------------------------------------------------- CO-OP SERVER (server/server.mjs, server/room.mjs)
  server: {
    maxBehind: 0.25,     // s a room's clock may fall behind (a stall) before it jumps instead of fast-forwarding
    backlog: 262144,     // bytes queued to a client before its snapshots are skipped until it catches up
    pingEvery: 15,       // s between WebSocket pings to every connection...
    idleAfter: 45,       // ...and a connection silent this long is closed
    lobbyGrace: 30,      // s a lobby seat whose connection dropped is kept for a rejoin (a page reload)
  },

  // ---------------------------------------------------------------- BALANCE SIMULATION
  // Bot sweeps: node tools/sim.mjs (headless, in Node worker threads).
  // A bot plays every selected hero × loadout × strategy × seed in the real GameScene.
  sim: {
    step: 1 / 30,            // fixed sim tick (s). Kept below the game's 0.05 clamp so Charge/skillshots don't tunnel.
    defaultSeeds: 8,         // runs per hero × loadout × strategy; the report shows each mean's standard error as ±
    defaultWaveCap: 30,      // a run that clears this many waves ends as "cap"
    quick: { strategies: ['turtle'], seeds: 3 },   // tools/sim.mjs --quick: every loadout, these strategies and seeds
    baseSeed: 1000,          // seed index i uses baseSeed + i (same seeds for every combination)
    // SimRecorder behaviour numbers
    castWindow: 4,           // s after a cast whose skill hits count toward it (casts that hit 0 or 1 enemies)
    idleSpeed: 5,            // px/s under which a hero counts as standing still...
    idleHitGap: 1,           // ...and as idle once it has dealt no damage for this many s
    laneSampleEvery: 0.5,    // s between creep off-lane samples
    offLaneMargin: 1,        // px a creep must be nearer another lane than its own to count as off lane
    stallTime: 3600,         // s a wave may stay alive before the run ends as "stalled". Boss waves with the Keep
    // shield legitimately run long; from wave 25 they field two bosses, and wave 30 the final boss.

    bot: {
      thinkEvery: 0.25,      // s between movement decisions
      skillEvery: 0.1,       // s between skill checks
      skipsIntervals: true,  // bot skips every wave interval (collecting the same skip gold) so runs are not 20 s idle
      retreatHp: 0.2,        // fall back to the Keep below this HP fraction...
      homeRadius: 70,        // px from the Keep's front where a retreating hero counts as home
      resumeHp: 0.65,        // ...and return to the fight above this one,
      retreatWait: 6,        // or once it has stood this many s at the Keep...
      retreatReady: 0.35,    // ...with at least this HP fraction (waiting for resumeHp left heroes idle ~60 s per retreat)
      clusterMin: 3,         // area skills wait for this many enemies (or a boss)
      scanRange: 900,        // skill rules consider hostiles within this many px
      lineCluster: 3,        // line skills wait for this many enemies in a lane (or a boss, or the focus in range)
      chargeMinDist: 120,    // Charge at the focus enemy when it is farther than this
      retreatDashThreat: 140,  // while retreating, dash home when a threat is this close
      warcryHp: 0.6,         // War Cry with any enemy near once below this HP fraction
      standHp: 0.35,         // Last Stand with a threat within standThreat below this HP fraction, a big crowd there
      standThreat: 220,      // (clusterMin + 2), or a boss on the hero
      riposteThreat: 120, riposteMin: 2, riposteBossRange: 200,
      polyThreat: 160,       // Polymorph a pack this close to the hero
      netThreat: 160,        // Net Shot the nearest threat this close
      trapLead: 0.6,         // s of the lead enemy's movement to place a trap ahead of it
      bossFocusRange: 650,   // fight a boss that is already targeting the hero within this range...
      bossKeepFd: 45,        // ...unless a regular enemy is already this close to the Keep
      engageMargin: 100,     // px past acquire range within which the hero attack-moves (or attacks a co-op boss) instead of travelling
      telegraphDodge: 170,   // step this far from a pending boss telegraph when no clear spot is in reach
      dodgeRings: [60, 110, 170, 240],   // px rings searched for the nearest spot clear of every telegraph...
      dodgeDirs: 16,         // ...in this many directions per ring...
      dodgePad: 8,           // ...counting the hero's body plus this margin...
      dodgeHomeBias: 25,     // ...preferring, by up to this many px, spots toward the Keep
      telegraphReorder: 40,  // only re-issue the dodge move when the target point moved this far
      focusStick: 15,        // keep fighting on the current lane unless another lane's enemy is this much closer to the Keep (flow distance)
      aimError: 0.06,        // aimed skills land off the intended point by a normal error of this × the cast distance
      meleeRange: 100,       // heroes with a longer basic-attack range kite:
      kiteThreat: 110,       // ...a melee enemy targeting the hero this close (edge to edge) makes it step back...
      kiteStep: 80,          // ...this far (toward the Keep)...
      kiteMinCd: 0.3,        // ...only while the next shot is at least this many s away
      kiteOutrange: 20,      // ranged enemies targeting the hero are kited too when the hero outranges them by this many px,
      kiteRangedPad: 15,     // ...until it stands this far past their range
      // co-op lanes (SimBot.coopFocus): each bot holds a lane no human is in and all bots group on a living boss
      laneKeepRadius: 320,   // a human hero this close to the Keep (px) is in no lane
      laneSwitch: 0.75,      // a human's lane changes once another lane is this fraction of the current one's distance
      helpHumanFd: 30,       // a bot with a clear lane helps in a human's lane only against enemies this close to the Keep (flow distance)
    },

    // Skill loadouts the bot plays (every job runs once per loadout). Skill ids from CONFIG.skills[hero], Q/W/E/R in
    // order: three regular skills, then the ultimate.
    loadouts: {
      warrior: { bruiser: ['charge', 'leap', 'warcry', 'whirlwind'], leader: ['leap', 'banner', 'riposte', 'laststand'] },
      mage: { burst: ['lightning', 'polymorph', 'freeze', 'meteor'], control: ['freeze', 'gravity', 'pool', 'golem'] },
      archer: { hunter: ['mark', 'volley', 'trap', 'rapid'], siege: ['rain', 'trap', 'net', 'mirror'] },
    },

    // Item pick priority per hero (only items in that hero's pool): on level-up the bot takes the first offered item in this list (else the first offered).
    itemBuilds: {
      warrior: ['hourglass', 'sigil', 'fang', 'stalker', 'edge', 'sword', 'bloodstone', 'gloves', 'spellblade', 'aegis'],
      mage: ['hourglass', 'sigil', 'stalker', 'edge', 'ward', 'gloves', 'spellblade', 'frostfire', 'fang'],
      archer: ['hourglass', 'sigil', 'stalker', 'storm', 'edge', 'ward', 'gloves', 'frostfire', 'sword', 'fang'],
    },

    // Spending policies. The bot runs `opening` once, then repeats `loop`, saving up for each step.
    // Steps: 'keep' | 'arrow' | 'cannon' | 'frost' (upgrade an existing one of that type if possible, else build)
    //        | 'mine' (build, else upgrade). Locked / impossible steps are skipped.
    // `label` / `desc` name the strategy as a bot playstyle in the lobby.
    // `maxBuild: true` spends like the HUD's MAX toggle: a new building is placed at the highest level the gold covers.
    strategies: {
      carry: { label: 'Hero only', desc: 'fights, never builds', hero: 'active', opening: [], loop: [] },
      turtle: { label: 'Turtle', desc: 'towers and Keep levels, built at max level', hero: 'active', opening: ['arrow', 'arrow', 'keep', 'cannon'], loop: ['arrow', 'cannon', 'keep', 'frost', 'cannon', 'arrow'], maxBuild: true },
      economy: { label: 'Economy', desc: 'four Gold Mines first, then towers at max level', hero: 'active', opening: ['mine', 'mine', 'mine', 'mine'], loop: ['arrow', 'cannon', 'keep', 'frost'], maxBuild: true },
      keepRush: { label: 'Keep rush', desc: 'Keep levels first, then towers', hero: 'active', opening: ['keep', 'keep', 'keep'], loop: ['arrow', 'cannon', 'arrow', 'frost'] },
      balanced: { label: 'Balanced', desc: 'towers and Keep levels in turn', hero: 'active', opening: ['arrow', 'keep', 'arrow'], loop: ['cannon', 'keep', 'arrow', 'frost'] },
      idle: { label: 'Idle hero', desc: 'stays at the Keep and builds like Turtle', hero: 'idle', opening: ['arrow', 'arrow', 'keep', 'cannon'], loop: ['arrow', 'cannon', 'keep', 'frost', 'cannon', 'arrow'] },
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

// Apply the global walking pace (CONFIG.moveSpeedScale) to every walking speed: each unit def in the unit tables
// and each item's flat speed stat, so a new enemy, creep or speed item is covered without being listed here.
for (const def of [
  ...Object.values(CONFIG.enemies), ...Object.values(CONFIG.bosses), ...Object.values(CONFIG.heroes),
  ...Object.values(CONFIG.allies), ...Object.values(CONFIG.items).map(it => it.stats),
]) if (def && typeof def === 'object' && typeof def.speed === 'number') def.speed *= CONFIG.moveSpeedScale;
CONFIG.skills.mage.polymorph.critterSpeed *= CONFIG.moveSpeedScale;
CONFIG.skills.mage.golem.speed *= CONFIG.moveSpeedScale;

// Convenience tile → pixel helpers
CONFIG.px = (t) => t * CONFIG.TILE;
// The MAPS entry with this id (the saved pick, a room's map, sim --map), else the first map; isMap: is it a MAPS id.
CONFIG.mapById = (id) => MAPS.find(m => m.id === id) || MAPS[0];
CONFIG.isMap = (id) => MAPS.some(m => m.id === id);
// Map `id` (a MAPS id; an unknown one picks the first) becomes CONFIG.map, the one every system reads, with its sizes.
// The fields are the MAPS entry's own arrays and objects, so the map editor's edits reach MAPS too. → the id used.
// A map without grid, keep, spawns or towers throws; missing rally points and hero spawns are added beside the Keep
// (one per lane / per possible player), so no field of the previous map is left behind.
CONFIG.useMap = (id) => {
  const m = CONFIG.mapById(id), k = m.keep;
  for (const f of ['grid', 'keep', 'spawns', 'towers']) if (!m[f]) throw new Error(`map '${m.id}' has no ${f}`);
  m.desc = m.desc || '';
  m.rally = m.rally || [];
  m.heroes = m.heroes || [];
  while (m.rally.length < m.spawns.length) m.rally.push({ x: k.x - 1, y: k.y + 1 + m.rally.length });
  m.rally.length = m.spawns.length;
  while (m.heroes.length < CONFIG.coop.maxPlayers) m.heroes.push({ x: k.x + 1 + m.heroes.length * 1.5, y: k.y + k.h + 1 });
  m.heroes.length = CONFIG.coop.maxPlayers;
  Object.assign(CONFIG.map, m);
  CONFIG.MAP_W = m.grid[0].length;
  CONFIG.MAP_H = m.grid.length;
  CONFIG.WORLD_W = CONFIG.MAP_W * CONFIG.TILE;
  CONFIG.WORLD_H = CONFIG.MAP_H * CONFIG.TILE;
  return m.id;
};
CONFIG.useMap(MAPS[0].id);
// The difficulty being played (a CONFIG.difficulty key; an unknown one picks the default, the first): CONFIG.diff is
// its def, which WaveManager reads.
CONFIG.defaultDifficulty = Object.keys(CONFIG.difficulty)[0];
CONFIG.isDifficulty = (id) => Object.prototype.hasOwnProperty.call(CONFIG.difficulty, id);
CONFIG.useDifficulty = (id) => {
  CONFIG.difficultyId = CONFIG.isDifficulty(id) ? id : CONFIG.defaultDifficulty;
  CONFIG.diff = CONFIG.difficulty[CONFIG.difficultyId];
  return CONFIG.difficultyId;
};
CONFIG.useDifficulty(CONFIG.defaultDifficulty);
// A match's settings, `{ map, difficulty }` (a MAPS id, a CONFIG.difficulty key): what the lobby picks, a room plays
// and the sim runs. GameScene.init applies it; a missing field keeps the current one, so RESTART and Retry replay it.
CONFIG.useMatch = (match) => {
  if (!match) return;
  if (match.map) CONFIG.useMap(match.map);
  if (match.difficulty) CONFIG.useDifficulty(match.difficulty);
};
CONFIG.defaultMatch = () => ({ map: MAPS[0].id, difficulty: CONFIG.defaultDifficulty });
// Display depth of something standing at ground y: inside the 20..21 sort band, above ground effects (< 20) and
// below overlays (particles, rings, indicators, hp bars, numbers: 29+).
CONFIG.depthY = (y) => 20 + y / CONFIG.WORLD_H;
