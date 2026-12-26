// All tunable numbers live here.
// Array values inside skills/buildings are indexed by rank/level - 1.

const CONFIG = {
  TILE: 32,
  VIEW_W: 1280,
  VIEW_H: 720,
  RENDER_W: 1920,
  RENDER_H: 1080,

  camera: {             // starts locked onto the local hero; the lock-camera key toggles between locked and free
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
    deathLinger: 1.5,   // s the locked camera lingers on a dying hero (heroSprite.deathLen and a beat) before jumping to the Keep
  },

  // Screen layout the camera shares with the HUD (UIScene derives its bars from the same numbers).
  ui: {
    topBar: 24,         // top bar height: the playfield starts below it
    panelBottom: 716,   // every bottom panel ends on this line
    heroW: 408,         // hero panel width...
    heroH: 56,          // ...and height (the playfield ends at its top edge)
    buildRow: { size: 54, gap: 4, left: 8 },   // build buttons right of the hero panel: square side, px between them, px from the panel
    tipW: 420,          // px a tooltip's text wraps at (under half the screen, so it always fits on one side of the cursor)
    chipLift: 22,       // world px a building's upgrade chip floats above its head (headY)
    loadingTime: 1.0,   // s the loading screen's bar takes to fill before GameScene starts
    transitionTime: 0.35, // s the loading screen takes for the other transitions (to the menu, lobby or map editor)
    clock: { gap: 6, size: 13 },   // match clock in the top bar: px between it and the Base's bar on its right, and font px
    // Dead teammates under the top bar's left end, one row each: name and seconds until they return (at least `textGap`
    // px apart), on a `fill` box with a border in the seat's colour.
    fallen: { x: 8, y: 30, w: 208, rowH: 22, gap: 3, size: 12, pad: 10, textGap: 10, fill: 0x0f131a, alpha: 0.88, radius: 5, border: 1.5, borderAlpha: 0.9 },
    minimapSize: 204,      // px of the minimap's longer side
    minimapInterval: 0.07, // s between minimap Graphics redraws (~14 Hz)
    pickGuard: 0.35,    // s the level-up cards ignore keys and clicks after they appear or one is used; same for a tower's A / B after an upgrade click
    pickRadius: 200,    // world px search radius around cursor when picking an enemy
    // The always-visible icon-only DOM fullscreen toggle (addFullscreenButton in Resolution.js; menu, lobby, HUD, game over).
    fullscreen: {
      w: 36, depth: 900, right: 28,   // compact button pinned top-right: width, depth, right margin (y/h stay per screen)
      bg: 0x0f172a, bgHover: 0x1e3a5f, stroke: 0x38bdf8, alpha: 0.9,
    },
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
    shadowMul: 2.1,       // ground shadow radius multiplier for standard units
    sideShade: 0.6,       // side/front faces: base color × this
    towerShade: 0.8,      // lane tower front face (lighter: its top face is dark)
    tower: 44,            // lane tower
    building: 26,
    keep: 40,
    keepLevelGap: 14,     // the Keep's "LV n" label sits this far below its footprint
    // Areas on the ground (src/systems/AreaFx.js): red hurts the players; their side's are blue, or the colour of the hero
    // who made them (`heroes`). Nearly transparent; the edge of a pending blow firms up as it gets near.
    area: {
      ally: 0x3b9dff, enemy: 0xff3b30,
      fill: 0.05, fillGrow: 0.05,     // fill alpha, and what a pending blow adds by the time it lands
      edge: 0.3, edgeGrow: 0.45,      // edge alpha, the same way
      line: 2,                        // px, edge width
      allyMid: 0x9fd4ff, allyCore: 0xbfe3ff, enemyCore: 0xffb0a0,   // lighter shades inside an effect of each side
      num: '#9fd4ff',                 // the damage numbers of a blue hero's skills
      // Heroes with an effect colour of their own (Area.tones; one missing here is blue).
      heroes: {
        mage: { ally: 0xa855f7, allyMid: 0xd8b4fe, allyCore: 0xeedcff, num: '#d8b4fe' },
        archer: { ally: 0x2fd65f, allyMid: 0x9cf5b0, allyCore: 0xd0ffdb, num: '#86efac' },
      },
      casing: 0x1e293b,               // dark metal of what the players' side drops on the field (mines, emitters, slugs)
      weak: 0xffe066,                 // a boss's open weak point: neither side's blow, a chance to hit
      fadeTime: 0.5,                  // s a lingering zone takes to fade at its end
      safeFill: 0.12, safeEdge: 0.85, // the pockets that shelter from a boss's blow
      rayGlow: 0.16, rayBody: 0.5, rayCore: 0.85, rayStep: 26,   // a burning beam's layers (alpha) and px between its wobbles
      sweepR: 0.45, sweepFill: 0.04, sweepGrow: 0.05,   // the arc a beam is about to sweep: share of its length shaded, alpha as fill
      depth: 6,
    },
    // Lingering zones by look (ZoneFx.looks). Particles: one per `per` px of radius, `min` to `max`, `rate` cycles per s.
    zones: {
      embers: { per: 8, min: 6, max: 18, rate: 1.5, height: 16, half: 4, core: 0.5, alpha: 0.6, coreAlpha: 0.75, lean: 3, sway: 7 },
      puddle: { points: 28, wobble: 0.05, fillMul: 2, per: 11, min: 5, max: 12, rate: 0.9, size: 2, grow: 4, rise: 5, pop: 0.85, popMul: 1.4, line: 1.5, alpha: 0.7, popAlpha: 0.5 },
      vortex: { arms: 4, steps: 12, spin: 2.4, wind: 2.6, line: 2.5, alpha: 0.4 },
      // land: share of the cycle a shell falls; from: px it comes from; tail and tip: its streaks (px)
      rain: { per: 8, min: 8, max: 24, rate: 2.2, land: 0.6, from: [46, 190], tail: [10, 41], tip: [3, 12], tailAlpha: 0.35, tipAlpha: 0.9, splash: 8, splashGrow: 22, splashAlpha: 0.6 },
      wall: { height: 34, step: 14, wave: 4, waveSpeed: 9, fillMul: 2, alpha: 0.26, topAlpha: 0.75, baseAlpha: 0.8, sparkRate: 1.8, spark: 9, sparkAlpha: 0.55 },
      trail: { gap: 34, speed: 90, width: 0.32, line: 3, alpha: 0.45 },
      banner: { height: 62, wave: 3, waveSpeed: 6 },
      mine: { blink: 8, glow: 0.25 },
      cloud: { height: 74, bob: 3, flashSpeed: 23, flashAt: 0.75, alpha: 0.8, dark: 0x36234f, lit: 0x8259b5, glow: 0.35, flashGlow: 0.7 },
    },
    threat: { size: 3.4, fill: 0.12, line: 0.45, pulse: 7, dim: 0.6, ease: 0.15 },   // the local hero in danger: ring width × radius, alphas, pulse (rad/s, and the share of the alphas at its faintest), s to fade
    // a mech healing at the Base: green ring at its feet (as in threat) and `n` plus signs of half-size `arm` px
    // climbing `rise` px, `speed` climbs per second, spread over `spread` × its radius; `bar`: the HUD's HP bar outline
    baseHeal: { color: 0x4ade80, size: 5.5, fill: 0.2, line: 0.9, pulse: 4, dim: 0.5, n: 4, arm: 8, rise: 70, speed: 0.6, spread: 2.2, bar: { color: 0xbbf7d0, dim: 0.3 } },
    projLift: 14,         // projectiles fly this high (from a structure: start at its top, descend to this)
    missilePod: { side: 16, height: 58 }, // mage shoulder missile pod lateral offset and launch height (px)
    // Hero sprites (src/entities/HeroSprite.js): sheets rendered from the 3D models by tools/models/render-skin.mjs, drawn
    // with NEAREST filtering and anchored at the feet (the sheet's ox, oy).
    heroSprite: {
      scale: 2 / 3,         // one sheet pixel per screen pixel at the default zoom and resolution (1.5 px per world px)
      height: 56,           // the hero's drawn height above the feet (headY/bodyY anchors) with a sprite body
      ground: 1,            // × the size of the shadow and ring at the feet
      smooth: false,        // pixel-crisp texture filtering
      deathLen: 1.2,        // s the death animation takes; its last frame then stays until corpseTime
      flash: 0x4a2020,      // added to the hero's body when it is hit
      ringAlpha: 0.9,       // hero-colour ring at the feet
      hitPct: 0.05,         // a hit of at least this share of max HP plays the hurt animation
      corpseTime: 2.6,      // s after dying before the body fades out
      menuScale: 10 / 3,    // the selected hero filling the menu's left panel (the mage's shoulder pods end just below the tagline)
      loadingScale: 2.2,    // the picked hero on the loading screen
      leapLift: 40,         // px Leap Slam lifts the sprite off the ground at the top of the arc
      walkSpeed: 5,         // px/s above which the hero plays walk instead of idle
      walkHzMin: 24,        // minimum walk cycle rate (Hz)
      walkHzMax: 52,        // maximum walk cycle rate (Hz)
      walkHzDiv: 7,         // speed divisor (px/s) for walk cycle rate
      idleHz: 7.5,          // idle breathing cycle rate (Hz)
      flyHz: 18,            // flight animation cycle rate (Hz)
      cardinalBias: 0.85,   // |cos(facing)| >= |sin(facing)| * this selects east/west
      skillLen: 0.28,       // skill pose duration on cast (s)
      windupMin: 0.05,      // minimum attack wind-up (s)
      windupShare: 0.45,    // share of the attack interval spent in wind-up (capped by hero.windup)
      attackMinLen: 0.1,    // minimum attack pose duration (s)
      attackFollow: 0.1,    // follow-through after wind-up (s)
      attackHold: 0.1,      // s of a longer follow-through that play before walking may cut it short
      attackFit: 0.95,      // the attack pose fills at most this share of the attack interval
      fadeTime: 0.4,        // s the corpse takes to fade after corpseTime
      ghostTime: 0.22,      // s a dash/speed-trail afterimage takes to fade
      // Per hero (SpriteBank.view merges them over the shared values above). The mechs' sizes are drawn into
      // their sheets (SIZE in tools/models/render-skin.mjs); `height` and `ground` follow them. skillAnim: the cast tag (a skill def's
      // `anim` overrides it). hitFrame: the sheet frame of the attack where the blow lands, shown the moment damage is dealt
      // (without it the frames are spread evenly over the attack). muzzle: where the gun's mouth is as it fires, in sheet pixels
      // from the feet, per drawn direction (west is east flipped): its lasers start there (HeroSprite.muzzle).
      sheets: {
        warrior: { skillAnim: 'attack', hitFrame: 7, attackFollow: 0.26 },
        mage: { skillAnim: 'spell', height: 68, ground: 1.4, muzzle: { south: [-20, -33], east: [60, -45], north: [21, -83] } },
        archer: { skillAnim: 'spell', ground: 1.15, muzzle: { south: [-14, -39], east: [32, -45], north: [13, -72] } },
      },
    },
    // Icons (src/icons.js): the frame of each category, drawn on the level-up cards and in the wiki, and the size of
    // the marks beside an elite's health bar (world px).
    icons: {
      eliteMark: 14,
      frames: {
        skill: { shape: 'round', fill: 0x2a3a5c, rim: 0x5b7bb5 },
        ult: { shape: 'round', fill: 0x4a2a1c, rim: 0xff8c2a },
        module: { shape: 'hexagon', fill: 0x1f2a3b, rim: 0x64748b },
        protocol: { shape: 'circle', fill: 0x0f3247, rim: 0x38bdf8 },
        wave: { shape: 'octagon', fill: 0x3a1218, rim: 0xb91c1c },
      },
    },
    frozenTint: 0x9fe9ff,   // icy tint on frozen units (shape and sprite)
    structureFlash: 0x40180c,   // added to a structure's body when it takes damage
    // The golem (WORLD_SPRITES.units, tools/pixelart/build.mjs): static 2D pixel art with
    // NEAREST filtering. Palms, buildings and rocks are baked into the ground by Terrain.
    worldSprite: {
      pxPerM: 24,        // world px per metre
      scale: 0.45,       // static 128x128 pixel art scale
      flipDeadZone: 0.15, // |cos(facing)| below this keeps the current left/right flip
      deathAngle: 75,    // degrees the static sprite tilts on death
      corpseTint: 0x666666, // multiply tint applied to dead unit corpses
      walkSpeed: 8,      // px/s: slower than this plays idle
      walkRef: 70,       // px/s at which the walk cycle plays at its authored speed
      walkHzMin: 6,      // minimum walk cycle rate (Hz)
      walkHzMax: 18,     // maximum walk cycle rate (Hz)
      walkHzBase: 8.4,   // walk cycle rate at walkRef (Hz)
      attackLen: 0.24,   // attack pose duration (s)
      corpseTime: 1.5,   // s a body lies after death before fading out
      fadeTime: 0.5,     // s to fade it out
    },
    // Kaijus (src/entities/KaijuSprite.js): atlases rendered from the 3D models by tools/models/render-kaiju.mjs. The body follows
    // pose() (Boss, Enemy, Ally), so a cast's wind-up fills its telegraph and the blow lands with the damage. The values up here are the
    // bosses'; `common` replaces some for every other body, and `sheets` for one. The lane mechs (render-defense.mjs) play the same way.
    kaijuSprite: {
      scale: 4 / 3,        // bosses drawn at 2× the base 2/3 sheet-to-screen scale (common keeps 2/3 for regular units)
      strike: { clip: 'attack', to: 0.5 },   // the pose of a basic attack, as in `poses` below: it lands at `to`
      restrikeFrom: 0.65,  // a hit restarts the attack clip only once the last one played to here (share of the clip)
      strikeLead: 0.45,    // s before a basic attack lands that its wind-up starts
      followFrom: 0.8,     // a wind-up that ends (not by its hit) before this share is dropped; later, it follows through
      finishTo: 0.9,       // a special's follow-through plays to here (share of the clip) before a basic attack may start
      shadowSquash: 0.55,  // height of the ground shadow, × its width
      flash: 0x242424,     // added to the body when it is hit
      walkSpeed: 8,        // px/s: slower than this plays idle
      walkHzMin: 1.1,      // walk cycles per second, slowest...
      walkHzMax: 3.8,      // ...and fastest
      len: { idle: 2, fly: 0.9, attack: 0.9, special: 1.5 },   // s each clip takes at its own pace
      deathLen: 1.7,       // s the death animation takes; its last frame then lies there until corpseTime
      corpseTime: 4.5,     // s after dying before the body fades out
      fadeTime: 0.8,       // s to fade it out
      dropTime: 0.35,      // s an airborne boss takes to hit the ground as it dies
      common: {
        scale: 2 / 3,      // regular Kaijus, lieutenants and lane mechs stay at 1× (one sheet pixel per screen pixel)
        strikeLead: 0.4,   // s of wind-up before a basic attack...
        strikeShare: 0.45, // ...but at most this share of the attack interval
        healLead: 0.5,     // s of wind-up before a shaman's heal (its 'cast' pose)
        strikeLate: 0.15,  // s an online puppet holds a wind-up whose hit has not arrived
        flash: 0x2a2a2a,
        walkHzMax: 4.6,
        len: { idle: 2, attack: 0.9, special: 1.2 },
        deathLen: 1.2, corpseTime: 1.8, fadeTime: 0.5,
      },
      // Per Kaiju (bosses by their id, regular ones by their CONFIG.enemies type, 'tenente' for every lieutenant, lane mechs by 'ally_' + their CONFIG.allies kind). stride: px walked per walk cycle. shadow: ground shadow width (px). lift: px above the ground of an airborne one.
      // poses: what pose() (Boss, Enemy, Ally) names -> { clip, to } (plays up to `to` as the wind-up fills, the rest after the blow),
      // { clip, from, to } (from there to `to` as the pose fills),
      // { clip, to, hold, hz, intro } (gets to `to` in `intro` s, then goes back and forth between `to` and `hold`, hz times a second) or { clip, loop } (cycles per second).
      sheets: {
        warlord: { stride: 48, shadow: 236, poses: { cast: { clip: 'special', to: 2 / 3 } } },
        necromancer: { stride: 70, shadow: 192, poses: { cast: { clip: 'special', to: 0.66 } } },
        stormcaller: { shadow: 156, lift: 48, poses: { cast: { clip: 'special', to: 0.42 }, channel: { clip: 'special', to: 0.42, hold: 0.76, hz: 1.4, intro: 0 } } },
        ravager: { stride: 62, shadow: 224, poses: { ready: { clip: 'attack', to: 0.32 }, charge: { clip: 'special', loop: 2 } } },
        siegebreaker: { stride: 46, shadow: 256, poses: { channel: { clip: 'special', to: 0.62, hold: 0.76, hz: 1.1, intro: 0.5 } } },
        // 0.6563: the moment the breath leaves the mouth, SPECIAL.breath / SPECIAL.length in tools/models/tyrant-rig.mjs (len.special is its length): change them together.
        tyrant: { stride: 60, shadow: 300, len: { idle: 2, attack: 0.9, special: 2.4 }, deathLen: 3.2, corpseTime: 6,
          poses: { cast: { clip: 'special', to: 0.6563 }, channel: { clip: 'special', from: 0.6563, to: 0.86 }, rift: { clip: 'attack', to: 0.5 } } },
        grunt: { stride: 10.5, shadow: 44, len: { idle: 2, attack: 0.8 } },
        runner: { stride: 45.5, shadow: 42, len: { idle: 2, attack: 0.6 } },
        brute: { stride: 8.5, shadow: 60, walkHzMax: 3, len: { idle: 2, attack: 1 } },
        archer: { stride: 12.5, shadow: 44 },
        sapper: { stride: 11, shadow: 48 },
        shaman: { stride: 25, shadow: 40, poses: { cast: { clip: 'special', to: 0.5 } } },
        carrier: { stride: 45, shadow: 40 },
        tenente: { stride: 24, shadow: 62, flash: 0x242424, deathLen: 1.6, corpseTime: 2.6 },
        ally_soldier: { stride: 17, shadow: 34, len: { idle: 2, attack: 0.8 } },
        ally_archer: { stride: 17, shadow: 34, len: { idle: 2, attack: 0.8 } },
        mini_torreta: { stride: 18, shadow: 36, len: { idle: 2, attack: 0.8 } },
      },
    },
    // Structures (src/entities/StructureSprite.js): atlases rendered from the 3D models by tools/models/render-defense.mjs.
    structureSprite: {
      scale: 2 / 3,        // one sheet pixel per screen pixel at the default zoom and resolution (as heroSprite)
      barSink: 0.6,        // bars sit (1 - this) × its radius above a structure's top
      turnStep: 0.07,      // s a turret takes per eighth of a turn while it follows its target (a shot snaps to it)
      corpseTime: 5,       // s after it falls before its wreck fades out
      fadeTime: 1,         // s to fade it out
      // Per structure (a CONFIG.buildings type, 'laneTower', 'keep'). drop: px the model stands below the centre of its footprint, so its
      // front reaches the footprint's. muzzle: px above the point its shots start from that they are drawn at. len: s each clip takes.
      // incomeEvery: s between a power plant's income pulses (a look only: it pays every tick).
      len: { idle: 2.4, death: 1.6 },
      sheets: {
        arrow: { drop: 14, muzzle: 31, len: { attack: 0.35, attack2: 0.35 } },
        cannon: { drop: 14, muzzle: 32, len: { attack: 1.1, attack2: 1.1 } },
        frost: { drop: 14, muzzle: 49, len: { attack: 0.6 } },
        mine: { drop: 14, incomeEvery: 4, len: { income: 1 } },
        laneTower: { drop: 8, muzzle: 37, corpseTime: 12, len: { attack: 0.55, attack2: 0.55 } },
        keep: { drop: 45, muzzle: 33, len: { idle: 4, attack: 0.6, death: 1.7 } },   // its fall ends before the game-over screen comes
      },
    },
  },

  // The painted ground (src/systems/Terrain.js): 1:1 world pixels rendered in 2×2 pixel-art texel blocks, baked
  // once per game into NEAREST-filtered canvas chunks.
  terrain: {
    occluderSheet: 2048,  // side of the sheets the strips drawn over units are packed into
    chunk: 1024,          // max canvas side
    treeJitter: 0.3,      // a palm/tree stands up to this many tiles off its tile centre...
    bldgJitter: 0.08,     // ...an urban building...
    rockJitter: 0.15,     // ...a rock at a field's edge...
    innerRockJitter: 0.4, // ...and one inside a rock field
    innerRockGap: 0.4,    // share of a rock field's inner tiles left bare so it doesn't read as a grid
    shallowRadius: 2,     // water tiles within this many tiles of land render as shallow water
    beachDepth: 6,        // tiles inland from ocean water that become the beach (umbrellas; palms there stand on sand)
    coastalTreeRadius: 4, // trees within this many tiles of water render as coastal palms
    inlandBldgChance: 0.70, // share of the city's tree tiles away from water rendered as buildings
    cityMinTiles: 60,     // tree fields at least this big (tiles) are the city; smaller ones are palm groves
    edgeWarp: 2.5,        // how far (texels) noise bends the edges between sand, water, rock and greenery
    shelfWarp: 13,        // the same for the edge between shallow and deep water
    foamWidth: 0.22,      // solid surf along the shore, as a lead over the other material (1 = 8 texels)...
    foamFringe: 0.4,      // ...and how far its broken outer fringe reaches
    wetWidth: 0.3,        // wet sand along the water, measured like foamWidth...
    dampWidth: 0.6,       // ...the damp sand behind it...
    dampFringe: 0.2,      // ...and how far its broken edge reaches past that
    curbWidth: 0.13,      // light kerb along the avenues, measured the same way...
    curbShadowWidth: 0.27, // ...and where the darker line inside it ends
    greenRim: 0.2,        // dark rim of the greenery where it meets sand
    duneContrast: 5.2,    // how strongly the dunes swing between the sand tones
    duneW: 70,            // width of a dune (texels)...
    duneH: 46,            // ...and its height
    rippleFrom: 0.56,     // wind ripples show where their noise (0..1) is above this: higher = fewer
    rippleGap: 7,         // texels from one ripple to the next
    decoChance: 0.07,     // chance of a small detail (dune grass, pebbles, starfish, driftwood) on an open sand tile
    umbrellaChance: 0.09, // chance of a beach umbrella on open beach sand
    umbrellaSpawnClear: 4.5, // min distance (tiles) from enemy spawns for beach umbrellas
    portalRadius: 38,     // Kaiju ocean breach radius (world px)
    portalAspect: 0.72,   // vertical squash of the Kaiju breach ellipse
  },

  // Flat colour of each map tile character (TILE_CHARS), for the minimap and the map editor.
  tileColors: { '.': 0xd9c28c, ':': 0x3e4652, '~': 0x1a6a9c, '#': 0x565c66, 'T': 0x2f7d44 },

  // ---------------------------------------------------------------- MAP
  // Terrain and markers of the map being played live in src/map.js (MAPS, edited with the map editor); CONFIG.useMap
  // copies one in (the first until the lobby picks another). Buildings go on sand or road.
  map: {
    ...MAPS[0],
    sandCost: 3,                    // flow-field cost of a sand tile (road = 1): waves keep to the lanes
    spawnClear: 4,                  // no building within this many tiles of an enemy spawn
    maxCollisionRadius: 30,         // caps terrain collision radius so a boss fits through a gap 2 tiles wide (full radius stays for combat hitboxes)
  },

  startGold: 200,
  economy: {
    passive: 1,             // gold per second from t = 0 (Economy.update; pauses with the game)
    mineTick: [0.12, 0.26, 0.48],   // gold per second per Gold Mine, by mine level (stacks)
  },

  // ---------------------------------------------------------------- WAVES
  // Wave 1 comes after `firstDelay` s; each next wave `clearDelay` s after the last one is wiped out (all
  // spawned, none alive). Clearing a wave levels the hero up once. Starting a wave also tops up every lane's creeps
  // from the Keep; clearing it pays wave gold plus Gold Mine income.
  waves: {
    firstDelay: 30,
    clearDelay: 10,             // s between a cleared wave and the next one
    // Late-game ramp: past wave `from` every enemy gets 1 + hp[N - 1] × (wave - from)^pow × HP and 1 + dmg[N - 1] × the
    // same × damage (N players; WaveManager.mods `ramp` and `dmg`).
    ramp: { from: 6, pow: 1.8, hp: [0.022, 0.029, 0.037, 0.041, 0.045, 0.049], dmg: [0.012, 0.015, 0.018, 0.0195, 0.021, 0.0225] },
    // Wave modifiers: from wave `from`, every `every`th wave that brings no boss gets one of `types` (random), announced at
    // its start (WaveManager.planWave → plan.modifier). They change regular enemies only: `count` × enemies, and
    // `hp`, `gold`, `speed`, `rate` (attack speed) multipliers and flat `armor` on their mods.
    modifiers: {
      from: 4, every: 2,
      types: {
        frenzied: { name: 'Frenesi', color: 0xff5a3c, desc: 'kaijus atacam e se movem mais rápido', rate: 1.35, speed: 1.12 },
        armored: { name: 'Carapaça', color: 0xc08a5a, desc: 'kaijus com blindagem reforçada', armor: 6 },
        swarm: { name: 'Enxame', color: 0xb06bff, desc: 'o dobro de kaijus com metade da vida', count: 2, hp: 0.5, gold: 0.5 },
      },
    },
    enrage: { name: 'Fúria', desc: 'kaijus causam mais dano a cada segundo', color: 0xef2d2d, after: 150, perSec: 0.02 },   // a wave still alive after 150 s hits harder: +2% enemy damage per s past it
    skipGoldMul: 2,            // manual skip pays this × the seconds left on the interval
    // Extra HP and damage of regular enemies (boss summons included, bosses not) by wave, on top of the growth below:
    // straight lines between these points, the last one held after it (WaveManager.pressure). It makes every wave
    // press the lanes. HP adds the most on waves 5-10, while heroes and towers are still ahead of the growth, and fades after;
    // damage keeps rising, so late waves are short but hit hard.
    pressure: [
      { wave: 1, hp: 4.55, dmg: 2.95 }, { wave: 5, hp: 6.65, dmg: 4.2 }, { wave: 10, hp: 5.95, dmg: 4.5 },
      { wave: 15, hp: 4.75, dmg: 5.2 }, { wave: 20, hp: 3.7, dmg: 6 }, { wave: 25, hp: 2.85, dmg: 8 }, { wave: 30, hp: 2.25, dmg: 9 },
    ],
    baseCount: 10,             // enemies in wave 1 (all spawns together)
    countPerWave: 2.75,        // + this many per wave after
    // Few but strong: multipliers on every regular enemy's stats and bounty (WaveManager.planWave's regMods; not on bosses).
    regular: { hp: 1.9, dmg: 1.75, gold: 4 },
    enemyMul: 1.15,            // flat multiplier on enemy hp and damage
    scaling: 1.0,              // how fast waves ramp: e = (wave-1) * scaling
    hpLinear: 0.18,            // hp mul = enemyMul * (1 + hpLinear*e) * hpExp^e
    hpExp: 1.10,
    dmgPerWave: 0.12,
    speedPerWave: 0.012,
    speedCap: 1.35,
    bossEvery: 5,              // every Nth wave is a boss wave
    bossReplaces: 6,           // regular enemies removed from the wave × the boss's worth
    // A boss wave brings one boss. `worth`: how many ordinary bosses it stands for (WaveManager.bossWorth); bossPower: what
    // that multiplies its HP and damage by (its bounty: × the worth).
    bossTiers: [{ from: 5, worth: 1 }, { from: 25, worth: 2 }],
    bossPower: { 1: { hp: 1, dmg: 1 }, 2: { hp: 1.6, dmg: 1.2 }, 3: { hp: 2.2, dmg: 1.4 } },
    finalWave: 30,             // clearing this wave wins the run; it brings the final boss (a `final` def in CONFIG.bosses) instead of the bag's
    bossHpExp: 0.72,           // boss HP uses mods.hp^this instead of mods.hp: flatter than regular enemies
    bossHpWaveMul: { 5: 3.57, 10: 2.9, 15: 1.6, 20: 1.1 },   // multiplies boss HP on these boss waves (others 1): keeps early boss fights >= 20 s (median)
    unlocks: { grunt: 1, runner: 2, brute: 3, archer: 4, sapper: 6, shaman: 8 },
    weights: { grunt: 10, runner: 5, brute: 3, archer: 4, sapper: 2, shaman: 1.5 },
    spawnInterval: 0.55,       // seconds between spawns at one spawn point
    waveGoldBase: 75,          // gold paid when a wave is cleared...
    waveGoldPerWave: 12,       // ...growing per wave
    goldPerWaveScaling: 0.05,  // enemy gold bounty grows by this per wave
  },

  // Global walking pace: every unit's `speed` below (enemies, bosses, heroes, creeps) and the Nightstalker Boots
  // speed are written at the 1.0 pace and multiplied by this at load (see the end of the file). Dashes, charges,
  // projectiles and moving skill zones are not scaled.
  moveSpeedScale: 0.7,

  // ---------------------------------------------------------------- ENEMIES
  enemies: {
    grunt: { desc: 'Kaiju Categoria I de ataque corpo a corpo. Avança em bando.', name: 'Rastejante', shape: 'circle', color: 0xd94040, radius: 11, hp: 35, speed: 138, damage: 3, range: 22, rate: 1.0, armor: 0, aggro: 160, gold: 2 / 3 },
    runner: { desc: 'Kaiju veloz e frágil, o primeiro a alcançar a avenida.', name: 'Celeris', shape: 'triangle', color: 0xff5a5a, radius: 9, hp: 20, speed: 233, damage: 2, range: 20, rate: 1.4, armor: 0, aggro: 140, gold: 1 / 3 },
    brute: { desc: 'Kaiju blindado lento de alto impacto.', name: 'Couraçado', shape: 'square', color: 0x8b1a1a, radius: 16, hp: 105, speed: 87, damage: 6, range: 24, rate: 0.7, armor: 4, aggro: 150, gold: 5 / 3 },
    archer: { desc: 'Kaiju que cospe ácido à distância atrás da linha de frente.', name: 'Ácido-Spitter', shape: 'diamond', color: 0xe0505a, radius: 10, hp: 28, speed: 126, damage: 3, range: 220, rate: 0.8, armor: 0, aggro: 240, gold: 2 / 3, ranged: true, projSpeed: 520, keepRange: 110, kiteMul: 0.8 },   // backs away from units inside keepRange px, still shooting
    sapper: { desc: 'Ignora mechs e avança contra torres e usinas, causando dano extra a estruturas.', name: 'Demolidor', shape: 'square', color: 0xe0802a, radius: 11, hp: 48, speed: 129, damage: 4, range: 24, rate: 1.0, armor: 2, aggro: 120, gold: 1, structureMul: 4, structureBreaker: 520, prefers: 'mine' },   // ignores hero/creeps, rushes structures within this range (else the Keep), a Gold Mine in range first
    shaman: {
      desc: 'Kaiju bioenergético que regenera e acelera aliados próximos.', name: 'Simbionte', shape: 'circle', color: 0x9b4dca, radius: 12, hp: 60, speed: 105, damage: 3, range: 180, rate: 0.7, armor: 1, aggro: 200, gold: 4 / 3, ranged: true, projSpeed: 420,
      healEvery: 2.5, healRadius: 170, healPct: 0.08, hasteMul: 1.25, hasteTime: 3,
      holdBehind: 260,   // with no target, waits while it is ahead of the nearest fighting enemy within this many px
      holdCheck: 0.4,    // s between those checks
    },
    carrier: {
      desc: 'Kaiju bio-mineral veloz que foge pela rota carregando módulos raros.',
      name: 'Portador Dourado', shape: 'diamond', color: 0xfacc15, radius: 13, hp: 280, speed: 175, damage: 1, range: 20, rate: 0.5, armor: 2, aggro: 60, gold: 60, noAttack: true,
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
    from: 5, chance: 0.03, perWave: 0.005, max: 0.14, affixes: 1,
    hp: 2.4, dmg: 1.3, gold: 4, scale: 1.3, knockResist: 2,
    lieutenant: { name: 'Sub-Alfa (Tenente)', desc: 'um mini-chefe lidera uma das rotas', color: 0xff5050, from: 8, types: ['brute', 'grunt'], sprite: 'tenente', hp: 3.0, dmg: 1.2, gold: 6.5, scale: 1.8, affixes: 2, knockResist: 4, stunMul: 0.6 },
    types: {
      hasted: { name: 'Acelerado', color: 0xffd23f, speed: 1.35, rate: 1.35 },
      shielded: { name: 'Blindado', color: 0x60a5fa, shield: 0.6 },                 // a shield of this share of max HP soaks hits first
      vampiric: { name: 'Parasita', color: 0xb91c1c, lifesteal: 0.6 },              // heals this share of the damage it deals
      explosive: { name: 'Volátil', color: 0xff7a1a, radius: 85, delay: 0.7, damage: 22 },   // on death: a ring, then damage × its damage mul to player units inside
    },
  },

  // ---------------------------------------------------------------- DIFFICULTY
  // Picked in the lobby (saved under `cd_difficulty`; in a room the host's pick), sim --difficulty. `ramp` scales
  // CONFIG.waves.ramp's hp and dmg coefficients, `elite` the elite chance, `hpMul` / `dmgMul` / `speedMul` scale enemy
  // stats, `goldMul` scales team gold income, `respawnMul` scales hero respawn timers, `towerRegenMul` scales coastal
  // battery regen, and optional `strongBossFrom` overrides the wave from which a boss is worth two.
  difficulty: {
    normal: {
      name: 'Normal',
      desc: 'Desafio equilibrado até a onda 30. Bons builds e posicionamento vencem o Agora F*deu.',
      ramp: 1.12, elite: 1.60, hpMul: 1.26, dmgMul: 1.5,
      speedMul: 1.0, goldMul: 0.95, respawnMul: 1.0, towerRegenMul: 1.0,
    },
    hard: {
      name: 'Difícil',
      desc: 'Kaijus mais rápidos, resistentes e letais, economia apertada e chefes duplos mais cedo. Exige domínio para vencer.',
      ramp: 1.19, elite: 1.7, hpMul: 1.33, dmgMul: 1.6,
      speedMul: 1.05, goldMul: 0.92, respawnMul: 1.25, towerRegenMul: 0.5, strongBossFrom: 20,
    },
  },

  // ---------------------------------------------------------------- GAME MODES
  // Picked in the lobby (saved under `cd_mode`; in a room the host's pick), sim --mode. `bossesOnly` plays only the boss
  // waves: before each one WaveManager.creditWave pays the waves in between as if they had been cleared, one every
  // `creditEvery` s, then the wave comes `prep` s later (instead of waves.firstDelay / clearDelay). `fightSecs` is how long
  // a skipped wave n would have been fought (base + perWaveSq × n², fitted to the sim's medians), for the gold that ticks
  // by the second. `unranked` runs leave the best score and the run history alone.
  modes: {
    normal: { name: 'Normal' },
    bossFight: {
      name: 'Só Chefes', desc: 'Só as ondas de chefe. As ondas puladas pagam níveis, módulos e créditos como se vencidas.',
      bossesOnly: true, unranked: true, prep: 40, creditEvery: 1, fightSecs: { base: 20, perWaveSq: 0.055 },
    },
  },

  // ---------------------------------------------------------------- BOSSES
  // Five boss types drawn from a bag (see WaveManager): one per boss wave until the bag is empty, then reshuffled.
  // A `final` boss never enters the bag: it comes alone on CONFIG.waves.finalWave.
  // A boss spawns first in its lane and replaces CONFIG.waves.bossReplaces regular enemies. `mechanics` lists the
  // telegraphed skills it runs (Boss.MECHANICS: slam, enrage, summon, storm, charge, mortar), each reading its own
  // fields below; `chainCount` makes its blow leap on to units near the target. Every boss fights up close: it hunts the
  // nearest mech (bossCommon), attacks in melee, never backs off, and starts its skills only near a foe. A `multicast`
  // boss keeps casting during its other casts and its charge. All of it runs from Boss.update(dt) (no Phaser timers or tweens), so pause, hitstop and stun
  // freeze it. With N players (GameScene.players.length) bosses get CONFIG.coop.bossHp / bossDmg (and the co-op ramp).
  // Bosses keep the normal control package: stun ×0.4, knockback ÷6, Polymorph 1s, normal slow/taunt.
  // Shared boss terrain-zone & safe-pocket tunables (src/entities/Boss.js, BossMechanics.js).
  bossCommon: {
    huntRange: 480,    // px between centres: a mech this close is hunted before creeps, towers and buildings
    huntSpeed: 1.6,    // × speed while closing in on a mech
    engageRange: 260,  // px from the boss's edge: its skills start only with a mech or its target this close (Tubatouro's charge, which closes the gap, has its own range)
    engageRetry: 0.5,  // s until a skill that is due but found nobody near asks again (a boss's `<skill>Retry` overrides it)
    zoneFirstTick: 0.15, zoneTick: 0.45, zoneSlowTime: 0.7, zoneHasteTime: 0.8, zonePullMinDist: 18,
    safePocketBaseDist: 175, safePocketStepDist: 35, safePocketMaxFrac: 0.58,
    exposedArcFallback: 2.0,  // weak-point arc used when an exposed point names a direction without an arc
  },
  bosses: {
    warlord: {
      desc: 'Colosso sísmico capaz de varrer a avenida inteira com ondas de maremoto e rasgar o solo com fissuras.',
      name: 'Enchente', shape: 'hexagon', color: 0xc81e1e, radius: 64, hp: 2700, speed: 78, damage: 68, range: 34, rate: 0.7,
      armor: 5, aggro: 240, gold: 240, boss: true, structureMul: 1.2,
      hint: 'procure a brecha na maré e observe o brilho dorsal após o impacto',
      mechanics: ['slam', 'tsunami', 'enrage'],
      slamEvery: 8.5, slamRadius: 290, slamDamage: 120, slamWindup: 1.15, slamStun: 0.55, slamKnock: 340,
      tsunamiEvery: 10, tsunamiRetry: 0.6, tsunamiWindup: 1.15, tsunamiRange: 1120, tsunamiSpeed: 460,
      tsunamiHalfWidth: 460, tsunamiGap: 112, tsunamiThick: 88,
      tsunamiDamage: 140, tsunamiStun: 0.55, tsunamiKnock: 380, tsunamiExpose: 3.2, tsunamiExposeMul: 1.75,
      fissureFirst: 300, fissureStep: 340, fissureRadius: 136, fissureTime: 4.5, fissureDps: 26, fissureSlow: 0.65,
      enrageAt: 0.5, enrageSpeed: 1.22, enrageDamage: 1.18, enrageSlamEvery: 6.5, enrageTsunamiEvery: 8,
    },
    necromancer: {
      desc: 'Invocador abissal que abre vórtices gravitacionais e espalha marés corrosivas para fortalecer suas crias.',
      name: 'Sereia do Capiroto', shape: 'circle', color: 0x7c3aed, radius: 52, hp: 2750, speed: 95, damage: 62, range: 34, rate: 0.8,
      armor: 3, aggro: 320, gold: 225, boss: true, structureMul: 1,
      hint: 'sua couraça pulsa em sintonia com o enxame e o vórtice',
      mechanics: ['vortexSummon'],
      summonEvery: 10.5, summonFirst: 4, summonWindup: 1.25, summonRadius: 220, summonCount: 4, summonCap: 7, summonColor: 0xcbb6f0, summonHpMul: 0.45,
      vortexRadius: 460, vortexTime: 5.5, vortexPull: 78, vortexDps: 18,
      puddleCount: 3, puddleRadius: 164, puddleDistMin: 160, puddleDistSpan: 180, puddleTime: 5.5, puddleDps: 24, puddleSlow: 0.68, puddleEnemyHaste: 1.35,
      shellMul: 0.6, shellMinSummons: 2, breakExpose: 4.0, breakExposeMul: 1.75, breakSlow: 0.6,
    },
    stormcaller: {
      desc: 'Kaiju bioelétrico aéreo que varre a arena com feixes giratórios e tempestades atmosféricas.',
      name: 'Pombo Raio', shape: 'diamond', color: 0x38bdf8, radius: 52, hp: 2600, speed: 90, damage: 62, range: 34, rate: 0.8,
      armor: 4, aggro: 320, gold: 210, boss: true, structureMul: 1,
      hint: 'acompanhe o ritmo da descarga — toda sobrecarga exige pouso',
      mechanics: ['spinBeams', 'safeStorm'],
      chainCount: 2, chainMul: 0.55, chainRange: 160,
      spinEvery: 10.5, spinRetry: 0.8, spinFirst: 2.5, spinWindup: 1.0, spinDuration: 3.4, spinCount: 2, spinLen: 640, spinWidth: 48, spinSpeed: 1.0,
      spinTick: 0.25, spinDps: 95, spinSlow: 0.65, spinSlowTime: 1.2,
      spinZoneFirst: 0.8, spinZoneEvery: 0.95, spinZoneRadius: 112, spinZoneTime: 3.5, spinZoneDps: 22,
      stormEvery: 14, stormRetry: 1.0, stormFirst: 4.5, stormRadius: 720, stormWindup: 2.1, stormDamage: 165, stormSlow: 0.55, stormSlowTime: 2,
      stormSafeRadius: 82,
      overloadTime: 3.5, overloadMul: 1.8, overloadSlow: 0.25,
    },
    ravager: {
      desc: 'Predador de couraça frontal reforçada que rasga a avenida em investidas encadeadas.',
      name: 'Tubatouro', shape: 'triangle', color: 0xe0552b, radius: 56, hp: 2650, speed: 112, damage: 76, range: 32, rate: 0.8,
      armor: 4, aggro: 260, gold: 225, boss: true, structureMul: 1.2,
      hint: 'sua frente absorve golpes — use o ímpeto dele contra ele mesmo',
      mechanics: ['chainCharge'],
      frontArmorMul: 0.55, frontArmorArc: 2.2,
      chargeEvery: 8.5, chargeCount: 2, chargeRange: 980, chargeSpeed: 980, chargeWindup: 0.8, chargeReaimWindup: 0.55,
      chargeDamage: 130, chargeKnock: 360, chargeExposed: 2.8, chargeExposeMul: 1.85,
      chargeHeroRange: 760, chargeWidth: 184, chargeSubstep: 16, chargeHitPad: 36,
      trailStep: 190, trailRadius: 88, trailTime: 4.5, trailDps: 26, trailSlow: 0.68,
    },
    siegebreaker: {
      desc: 'Fortaleza ambulante que se finca no solo para cobrir a rota com crateras incandescentes e feixes frontais.',
      name: 'Sinistro', shape: 'square', color: 0x6b7280, radius: 64, hp: 2650, speed: 65, damage: 90, range: 34, rate: 0.6,
      armor: 7, aggro: 300, gold: 270, boss: true, structureMul: 1.65,
      hint: 'quando as patas cravam no chão, o calor precisa escapar por algum lado',
      mechanics: ['siegeMode'],
      structureBreaker: 520,
      siegeEvery: 9.5, siegeRange: 330, siegeDuration: 5.0, siegeFrontMul: 0.35, siegeFrontArc: 2.8,
      siegeRearArc: 2.25, siegeRearMul: 2.0, siegeBreakPct: 0.08, siegeBreakStun: 1.8, siegeBreakBurstPct: 0.06, siegeBreakMul: 1.5,
      mortarCount: 3, mortarInterval: 1.35, mortarSpread: 90, mortarRadius: 240, mortarWindup: 1.15, mortarStructurePct: 0.08, mortarUnitDamage: 56,
      craterRadius: 176, craterTime: 6.0, craterDps: 30, craterSlow: 0.72,
      sweepLen: 430, sweepWidth: 64, sweepArc: 1.4, sweepSpeed: 1.6, sweepTick: 0.28, sweepDps: 75, sweepKnock: 240,
    },
    tyrant: {
      desc: 'O Kaiju Categoria V final. Varre o litoral com Sopro Atômico, rompe o solo em fissuras tectônicas e libera o Pulso de Extinção.',
      name: 'Agora F*deu', shape: 'hexagon', color: 0x3a1010, radius: 92, hp: 3300, speed: 72, damage: 125, range: 44, rate: 0.5,
      armor: 5, aggro: 340, gold: 600, boss: true, final: true, structureMul: 1,
      hint: 'suas escamas resistem a tudo — vigie o instante em que o reator ventila calor',
      mechanics: ['atomicBreath', 'tectonicRift', 'extinctionPulse', 'enrage'],
      scalesMul: 0.84,
      breathEvery: 11, breathRetry: 0.6, breathWindup: 1.2, breathDuration: 2.8, breathLen: 1440, breathWidth: 114, breathArc: 2.45,
      breathTick: 0.2, breathDps: 135, breathStructMul: 0.6,
      breathTrailFirst: 0.45, breathTrailEvery: 0.55, breathTrailRadius: 156, breathTrailTime: 5.0, breathTrailDps: 32,
      riftEvery: 10, riftWindup: 1.35, riftStagger: 0.22, riftSpread: 240,
      riftCount: 3, enrageRiftCount: 4, riftLen: 1560, riftWidth: 132,
      riftDamage: 135, riftStun: 0.5, riftZoneRadius: 156, riftZoneTime: 4.5, riftZoneDps: 26,
      pulseEvery: 15, pulseRadius: 1560, pulseWindup: 2.5, pulseDamage: 220, pulseKnock: 420, pulseSafeRadius: 88,
      ventTime: 4.0, ventMul: 1.85,
      enrageAt: 0.5, enrageSpeed: 1.22, enrageDamage: 1.2, enrageBreathEvery: 8.5, enrageRiftEvery: 7.5,
    },
  },

  // ---------------------------------------------------------------- CO-OP
  // N players (1..maxPlayers, GameScene.players.length): enemyCount[N-1]× regular enemies per wave and N× creeps per lane.
  // Gold is scaled by goldScale[N-1]/N per wallet (so 2-6p have enough gold to build defenses together).
  // playerColors[N-1] is each seat's identity colour (name tags, HP bars, edge arrows, minimap, lobby seats).
  // Tables below are indexed by N - 1 (1 = solo): regular enemies (boss summons too) get enemyHp × HP, bosses
  // bossHp × HP and bossDmg × damage. The late-game ramp is CONFIG.waves.ramp.
  // spawnWindow: regular enemies of a co-op wave spawn within this many s.
  // botStrategy: a new lobby bot's playstyle and the ?players=N dev teammates' (a CONFIG.sim.strategies key).
  coop: {
    minPlayers: 3, maxPlayers: 6, botStrategy: 'economy',
    enemyCount: [1, 1.9, 2.8, 3.7, 4.6, 5.5],
    enemyHp: [1, 1.15, 1.25, 1.35, 1.45, 1.55],
    bossHp: [1, 1.65, 2.3, 2.95, 3.6, 4.25],
    bossDmg: [1, 1.15, 1.25, 1.35, 1.45, 1.55],
    goldScale: [1, 1.25, 1.48, 1.72, 1.94, 2.14],
    playerColors: [0xffd23f, 0x38bdf8, 0x7cf29a, 0xff7ad9, 0xff9f43, 0xb18cff],
    spawnWindow: 10,
  },

  // ---------------------------------------------------------------- SPECTATOR
  // A bots-only match started from the lobby (GameScene.spectate, GameScene.advance). maxStep: the longest simulation step (s; the
  // balance sim's tick, so the bots play as they do there); a faster speed takes more steps per frame, never longer ones.
  // frameBudget: ms of steps per frame before the rest is dropped, so a slow machine plays slower instead of freezing. Every
  // paceEvery s the real speed is measured, and the HUD shows it when it falls below shortfall × the chosen one.
  spectator: { speeds: [0.5, 1, 2, 4, 8], speed: 1, maxStep: 1 / 30, frameBudget: 24, paceEvery: 1, shortfall: 0.85 },

  // ---------------------------------------------------------------- HEROES
  // perLevel: flat hp / hpRegen / damage per level; attackSpeed and speed are fractions of the base per level
  // (speed growth capped at heroCommon.speedGrowthCap). Armor does not grow.
  // attack: 'cleave' = every enemy in a cleaveArc-degree cone toward the target, out to cleaveReach px from the hero's edge;
  //         'splash' = a laser bolt that explodes in splashRadius where it hits; 'laser' = a thin one, plus `split` weaker
  //         ones (splitMul × damage) at the nearest other enemies within splitRange of the target. beam: the bolt's
  //         width (px), projSpeed: its px/s (GameScene.fireLaser).
  // windup: the most s (÷ attack speed) from starting an attack to the hit; SpriteBank.attackTiming shortens it for fast
  //         attacks (view.heroSprite.windupShare).
  heroes: {
    warrior: {
      name: 'Cangaceiro de Ferro', tagline: 'Corpo a corpo · tanque · corta tudo à frente', color: 0x3b82f6, radius: 15,
      hp: 1000, hpRegen: 6,
      damage: 42, attackRate: 0.9, windup: 0.24, range: 34, armor: 10,
      speed: 255, accel: 9000, acquireRange: 220,
      perLevel: { hp: 115, hpRegen: 0.8, damage: 6.1, attackSpeed: 0.035, speed: 0.008 },
      attack: 'cleave', cleaveReach: 82, cleaveArc: 120, cleaveKnock: 60, attackDesc: 'Ataque: Lâmina de Plasma atinge todos os kaijus em cone à frente',
      desc: 'Jaeger de combate corpo a corpo com Lâmina de Plasma e blindagem pesada. A maior vida e armadura permitem segurar a linha de frente com provocações, propulsões em área, o sinalizador tático e o ciclone de plasma.',
    },
    mage: {
      name: 'Chumbo Grosso', tagline: 'Artilharia · frágil · ágil · laser explosivo', color: 0xa855f7, radius: 13,
      hp: 720, hpRegen: 4.2,
      damage: 30, attackRate: 1.05, windup: 0.2, range: 255, armor: 5,
      speed: 290, accel: 9000, acquireRange: 300,
      perLevel: { hp: 92, hpRegen: 0.55, damage: 5.0, attackSpeed: 0.04, speed: 0.015 },
      attack: 'splash', splashRadius: 68, beam: 5, projSpeed: 820, attackDesc: 'Ataque: tiro de laser que explode em pequena área',
      desc: 'Jaeger de artilharia de plasma, tiros de laser explosivos, paredes de plasma e salvas de mísseis. Com a menor vida do trio, controla zonas e amplifica o poder de fogo do time mantendo distância.',
    },
    archer: {
      name: 'Onça Atômica', tagline: 'Longo alcance · canhão duplo · disparos divididos', color: 0x22c55e, radius: 13,
      hp: 660, hpRegen: 4.5,
      damage: 26, attackRate: 1.7, windup: 0.16, range: 280, armor: 5,
      speed: 270, accel: 9000, acquireRange: 400,
      perLevel: { hp: 86, hpRegen: 0.65, damage: 4.8, attackSpeed: 0.045, speed: 0.011 },
      attack: 'laser', beam: 1.8, projSpeed: 1300, split: 2, splitMul: 0.75, splitRange: 260,
      attackDesc: 'Ataque: tiro de laser fino e veloz; dois tiros extras acertam kaijus próximos com 75% do dano',
      desc: 'Jaeger tático de longo alcance com canhão laser duplo e poder de fogo pesado. O disparo mais rápido e de maior alcance derrete enxames e chefes de longe enquanto sobrecarga balística, chuvas de fragmentação, minas e sua mini torreta varrem as rotas.',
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
    ascensionEvery: 4,
    ascensionMax: 2,
    passiveEvery: 4,         // hero passives improve automatically every N levels (Lv 4, 8, 12, ...)
    // Skills scale with hero level (per level above 1)
    skillScaling: { damage: 0.065, radius: 0.015, duration: 0.018, cdr: 0.015, cdrCap: 0.3 },
    totalCdrCap: 0.50,        // level cdr + item cdr combined
    vulnCap: 0.55,           // max combined vulnerability + mark bonus on a single enemy (+55%)
  },

  // Native skill of every mech: fixed key, always available, not picked and with no ascension tiers. The mech flies
  // the way it faces at speedMul × its normal move speed for `duration` s, ignoring terrain (clamped to the map
  // edge; lands on pathing.nearestWalkable if it ends over a blocked tile). In the air it is invulnerable and cannot attack
  // (skills striking from the mech itself pause: the kits' update).
  // Fixed cooldown and duration; it is not a skill cast, so no cast effects apply to it.
  jetpack: {
    name: 'Mochila a Jato',
    key: 'D',
    desc: 'Decola e voa para frente na direção em que o mech está olhando a 2,1× a velocidade normal por 0,8s, ignorando terreno e construções. Durante o voo fica imune a dano e controle, mas não pode atacar: Ciclone de Plasma, pulsos do Grito de Desafio, golpes do Sinalizador que acompanha o mech e Salva de Mísseis pausam até o pouso. Uma habilidade pressionada nos últimos 0,4s do voo dispara no pouso. Recarga fixa de 10s e sem aprimoramentos.',
    cd: 10, duration: 0.8, speedMul: 2.1, lift: 28,
    trail: 0.045, trailAlpha: 0.45, color: 0x38bdf8, landRing: 30,
  },

  // Unique passive ability per mech (active from level 1; improves automatically every heroCommon.passiveEvery levels).
  passives: {
    warrior: {
      id: 'kineticWave', name: 'Onda Cinética',
      chance: 0.22, chancePerRank: 0.04, maxChance: 0.46,
      dmgMul: 1.35, dmgMulPerRank: 0.30, maxDmgMul: 3.15,
      radius: 130, radiusPerRank: 10, maxRadius: 190, knock: 110,
      desc: 'Cada ataque básico tem chance de liberar uma onda de choque ao redor do mech, causando dano em área e empurrando todos os kaijus próximos. Melhora automaticamente a cada 4 níveis.',
    },
    mage: {
      id: 'frostfire', name: 'Módulo Termo-Crio',
      every: 4, dmgMul: 1.2, dmgMulPerRank: 0.55, maxDmgMul: 4.5,
      radius: 130, radiusPerRank: 10, maxRadius: 190, slow: 0.6, slowTime: 2,
      desc: 'A cada 4 ataques básicos, dispara uma explosão termo-crio no alvo que causa dano em área e desacelera os kaijus atingidos. Melhora automaticamente a cada 4 níveis.',
    },
    archer: {
      id: 'tesla', name: 'Bobina Tesla',
      chains: 1, chainsPerRank: 1, maxChains: 6,
      chainMul: 0.50, chainMulPerRank: 0.05, maxChainMul: 0.80, chainRange: 200,
      desc: 'Seus ataques básicos encadeiam raios elétricos para kaijus próximos causando dano elétrico. Melhora automaticamente a cada 4 níveis.',
    },
  },

  // Active skills per hero, regular and ultimate (`ult: true`) in one table. Before the run the player takes
  // heroCommon.skillPicks regular skills (Q/W/E in pick order) and one ultimate (R, a long cooldown).
  // cast: 'aim' = key then left-click at the cursor, 'instant' = fires on key press (toward the cursor).
  // aim: indicator while aiming: 'circle' (range + radius), 'line' (range + width), 'cone' (range + arc),
  //      'target' (an enemy near the cursor within range), 'dash' (range).
  // Damage = skillDamage(damage) + adMul × attack damage. radius scales with skillScaling.radius, durations with .duration.
  // color (filled in below, a passive's too): its hero's effect colour, for its icon (Icons.draw[id] in src/icons.js). move: a movement skill.
  // utility: deals little or no damage of its own (the sim report doesn't flag its low damage share).
  // knock values are knockback forces.
  skills: {
    warrior: {
      charge: {
        name: 'Propulsão Bruta', cast: 'aim', aim: 'dash', cd: 24, range: 320, speed: 1200, radius: 105, minDist: 80, damage: 285, adMul: 3.4, stun: 1.1, knock: 220, move: true,
        trailTime: 5, trailWidth: 75, trailHaste: 1.3, trailHasteTime: 1.5, trailMinDist: 20, trailTick: 0.25,
        desc: 'Avança na direção do cursor atacando em área todos os kaijus ao redor durante o trajeto. Deixa um rastro de vanguarda por 5s que acelera aliados em +30%.',
        up: [{ name: 'Aríete de Vanguarda', desc: 'Aumenta o raio do ataque em área durante o avanço para 135px, +25% de dano e o rastro também concede +20% de velocidade de ataque a aliados.', radius: 135, damage: 330, adMul: 4.2, trailAtkSpeed: 0.2 },
        { name: 'Onda de Impacto', desc: 'A propulsão termina com uma onda de choque de 185px que atordoa; cada kaiju atingido reduz 1,5s da recarga, até metade dela.', shockRadius: 185, shockStun: 1.1, shockKnock: 260, shockMul: 0.9, cdRefund: 1.5, refundCap: 0.5 }]
      },
      taunt: {
        name: 'Grito de Desafio', anim: 'block', cast: 'instant', cd: 39, radius: 220, duration: 5.5, armor: 18, atkSpeed: 0.4, vuln: 0.25, allyArmor: 12, allyShield: 0.18, damage: 140, adMul: 1.6, utility: true,
        desc: 'Provoca kaijus próximos a atacarem você por 5,5s (+25% de vulnerabilidade). Ganha +18 de armadura e +40% de velocidade de ataque; aliados próximos ganham +12 de armadura e escudo de 18% da vida.',
        up: [{ name: 'Blindagem de Esquadrão', desc: 'Raio 300px, duração 7s, +26 de armadura, +32% vulnerabilidade nos inimigos; aliados ganham +18 de armadura e escudo de 25%.', radius: 300, duration: 7, armor: 26, vuln: 0.32, allyArmor: 18, allyShield: 0.25 },
        { name: 'Retaliação Sísmica', desc: 'Enquanto ativo, pulsa a cada 1,2s causando dano de impacto em área e curando aliados próximos em 2,5% da vida máxima.', pulseEvery: 1.2, pulseRadius: 210, pulseDamage: 150, pulseAdMul: 2.0, pulseKnock: 120, pulseHeal: 0.025 }]
      },
      banner: {
        name: 'Sinalizador Tático', anim: 'block', cast: 'aim', aim: 'circle', selfCast: true, cd: 54, range: 400, radius: 190, duration: 12, atkSpeed: 0.5, vuln: 0.38,
        stompEvery: 2, stompRadius: 160, stompDamage: 195, stompAdMul: 2.0, stompStun: 0, stompKnock: 120,
        desc: 'Planta um sinalizador por 12s: você e os mechs aliados dentro atacam 50% mais rápido, kaijus recebem 38% mais dano e o pulso sísmico acerta o chão a cada 2s. (Pressione E duas vezes para plantar nos seus pés.)',
        up: [{ name: 'Campo de Batalha', desc: 'Kaijus dentro ficam 35% mais lentos, aliados curam 3% da vida máxima por segundo e +25% de raio.', radius: 240, slow: 0.65, allyHeal: 0.03 },
        { name: 'Protocolo Comando', desc: 'O sinalizador acompanha você como aura e pulsa a cada 1,5s, mais forte e mais longe, atordoando por 0,5s.', aura: true, stompEvery: 1.5, stompRadius: 200, stompDamage: 265, stompAdMul: 2.8, stompStun: 0.5, stompKnock: 220 }]
      },
      // Whirlwind (ultimate): every `tick` s for `duration` s, hits every enemy within `radius` (full circle). Basic
      // attacks keep going while it spins; `pull` (tier III) drags enemies inside toward the warrior, px/s.
      whirlwind: {
        name: 'Ciclone de Plasma', ult: true, cast: 'instant', cd: 75, radius: 145, duration: 5.5, tick: 0.25, damage: 86, adMul: 2.4, moveMul: 0.8, knock: 25, weaken: 0.3, weakenTime: 0.8,
        desc: 'Gira por 5,5s, atingindo kaijus ao redor quatro vezes por segundo e reduzindo em 30% o dano que eles causam a outros aliados. Seus ataques básicos continuam.',
        up: [{ name: 'Turbina Extrema', desc: 'O giro alcança mais longe (175px) e dura 8s.', radius: 175, duration: 8 },
        { name: 'Vórtice de Aço', desc: 'O ciclone puxa os kaijus para dentro e você se move em velocidade máxima.', pull: 170, moveMul: 1 }]
      },
    },
    mage: {
      missiles: {
        name: 'Salva de Mísseis', cast: 'instant', cd: 28.5, duration: 6, interval: 0.45,
        salvo: 2, range: 540, speed: 780, damage: 145, adMul: 1.2, splash: 80, tick: 0.5, burnRadiusMul: 0.75,
        desc: 'Ativa os lançadores nos ombros por 6s, disparando continuamente pares de mísseis teleguiados em kaijus próximos com explosão em área.',
        up: [
          { name: 'Lançadores Sobrecarregados', desc: 'Dispara 3 mísseis por salva, mais rápido (a cada 0,32s), com maior alcance (640px) e mais dano.', salvo: 3, interval: 0.32, range: 640, damage: 195, adMul: 1.65 },
          { name: 'Ogivas Incendiárias', desc: 'Dura 8,5s, explosões maiores (115px) que queimam o alvo e aplicam +25% de vulnerabilidade por 3s.', duration: 8.5, splash: 115, burnDps: 120, burnTime: 3.5, vuln: 0.25, vulnTime: 3 },
        ],
      },
      wall: {
        name: 'Parede de Plasma', anim: 'spell2', cast: 'aim', aim: 'wall', cd: 28.5, range: 500, length: 220, thick: 36, duration: 7.5, dps: 275, tick: 0.4, slow: 0.45, slowLinger: 0.35, root: 0.85, ampMul: 0.25, allyHaste: 1.3, allyHasteTime: 2, allyShield: 0.24, allyShieldTime: 2.5, allyShieldCd: 2.0,
        desc: 'Ergue uma parede de plasma por 7,5s: kaijus sofrem breve enraizamento (0,85s) ao primeiro contato, dano por segundo e 55% de lentidão. Projéteis aliados que a cruzam ganham +25% de dano e queimadura; aliados ganham velocidade e escudo.',
        up: [{ name: 'Barreira Hipercarregada', desc: 'Parede maior (300px), dura 10s, enraíza por 1,1s, desacelera em 65% e amplifica projéteis aliados em +40%.', length: 300, duration: 10, root: 1.1, slow: 0.35, ampMul: 0.40 },
        { name: 'Ruptura de Plasma', desc: 'Kaijus na parede recebem +20% de vulnerabilidade; ao expirar, a parede explode causando dano em área e 0,8s de atordoamento.', vuln: 0.2, eruptMul: 3.2, eruptStun: 0.8, eruptPad: 50 }]
      },
      pool: {
        name: 'Vazamento Tóxico', cast: 'aim', aim: 'circle', cd: 25.5, range: 450, radius: 155, duration: 7, dps: 190, tick: 0.5, slow: 0.6,
        desc: 'Contamina o solo por 7s: dano contínuo e desaceleração de 40%.',
        up: [{ name: 'Mancha Corrosiva', desc: 'A poça desliza em direção ao kaiju mais próximo e a lentidão persiste após sair.', creep: 45, linger: 2 },
        { name: 'Ruptura Química', desc: 'Kaijus abatidos dentro da área geram poças menores; a poça explode ao expirar.', bloom: true, bloomRadius: 0.5, bloomTime: 2, erupt: 2.2, eruptSlowTime: 2 }]
      },
      meteor: {
        name: 'Bombardeio Orbital', ult: true, anim: 'spell2', cast: 'aim', aim: 'circle', cd: 57, range: 620, radius: 185, warn: 0.55, damage: 1380, adMul: 4.4, knock: 220, burnDps: 200, burnTime: 4.5, tick: 0.5,
        desc: 'Um projétil orbital telegrafado por 0,55s. Dano em área massivo e o solo arde em plasma por 4,5s.',
        up: [{ name: 'Chuva Orbital', desc: 'Três bombardeios caem em sequência ao redor do alvo.', shower: 3, showerDelay: 0.3, showerMul: 0.7, showerRadius: 0.75 },
        { name: 'Extinção', desc: 'A cratera entra em erupção mais duas vezes, marcando sobreviventes para receber +35% de dano.', eruptions: 2, eruptionDelay: 0.9, scorch: 0.35, scorchTime: 4.5 }]
      },
    },
    archer: {
      rapid: {
        name: 'Sobrecarga Balística', cast: 'instant', cd: 33, duration: 7.5, atkSpeed: 1.1, dmgBonus: 0.60, moveMul: 0.75,
        auraRadius: 220, auraTick: 0.35, auraLinger: 0.5, allyAtkSpeed: 0.22, utility: true,
        desc: 'Aumenta em 110% a cadência e em 60% o dano por 7,5s, permitindo atirar em movimento com 25% menos velocidade. Aliados próximos ganham +22% de velocidade de ataque.',
        up: [
          { name: 'Fogo Supressor', desc: 'Cadência sobe para +125%, dura 9,5s, disparos desaceleram kaijus e o alcance da aura aliada aumenta para 270px.', duration: 9.5, atkSpeed: 1.25, suppress: 0.75, suppressTime: 1, auraRadius: 270 },
          { name: 'Tempestade de Chumbo', desc: 'Cada ataque dispara projéteis perfurantes em mais três kaijus próximos (100% do dano); a aura concede +35% vel. de ataque e +4 armadura.', multi: 3, allyAtkSpeed: 0.35, allyArmor: 4, multiRange: 320, multiSpeed: 1300, multiDist: 480, multiMul: 1.0, multiPierce: 2 },
        ],
      },
      rain: {
        name: 'Chuva de Fragmentação', cast: 'aim', aim: 'circle', cd: 31.5, range: 560, radius: 170, duration: 4.5, dps: 135, tick: 0.25, slow: 0.5,
        desc: 'Satura uma área com projéteis de fragmentação por 4,5s, ferindo e desacelerando tudo dentro.',
        up: [{ name: 'Bombardeio Duplo', desc: 'Uma segunda barragem menor persegue o kaiju mais próximo.', twin: true, twinRadius: 0.6, twinChase: 420, twinSpeed: 130, twinMul: 0.7 },
        { name: 'Chuva de Aço', desc: 'A zona cresce 50% e termina com uma salva massiva que empurra todos os kaijus.', grow: 0.5, finale: true, finaleKnock: 260, finaleRadius: 1.15, finaleMul: 5.5 }]
      },
      trap: {
        name: 'Mina Terrestre', cast: 'aim', aim: 'circle', cd: 15, range: 420, radius: 140, trigger: 34, arm: 0.3, life: 60, max: 3, damage: 420, root: 2.2, markVuln: 0.30, markTime: 5.5,
        desc: 'Instala uma mina (até 3). Ao detonar, prende kaijus próximos e aplica Marca de Alvo (+30% de dano recebido de qualquer aliado por 5,5s).',
        up: [{ name: 'Submunições', desc: 'A mina espalha três cargas secundárias que detonam 0,25s depois.', cluster: 3, clusterRadius: 90, clusterDelay: 0.25, clusterOffset: 55, clusterMul: 0.6 },
        { name: 'Rede de Demolição', desc: 'Uma mina detona todas as minas armadas e as explosões deixam o solo incendiado.', network: true, scorchTime: 4.5, scorchDps: 110 }]
      },
      turret: {
        name: 'Mini Torreta', ult: true, summon: true, cast: 'instant', cd: 78,
        life: 20, hp: 1400, hpHeroMul: 1.2, armor: 14, radius: 14, follow: 54, leashHero: 360,
        range: 340, rate: 2.6, damage: 180, adMul: 2.0, atkSpeedShare: 0.5, projSpeed: 1050, splash: 65, multi: 2,
        desc: 'Invoca uma mini torreta onça-tanque por 20s que acompanha você e dispara rajadas duplas explosivas no mesmo alvo dos seus disparos. Se o Mech cair, ela segue lutando sozinha. Pode ser destruída por inimigos; apenas uma pode existir por vez.',
        up: [
          { name: 'Blindagem Pesada', desc: 'Mini Torreta ganha mais vida, armadura, dura 25s, causa mais dano e suas explosões maiores (90px) desaceleram kaijus.', hp: 1950, hpHeroMul: 1.5, armor: 22, life: 25, damage: 245, adMul: 2.6, splash: 90, slow: 0.7, slowTime: 1.8 },
          { name: 'Sobrecarga Felina', desc: 'Ataca até 3 alvos simultâneos com cadência de 3,4/s, dano amplificado e explode ao expirar ou ser destruída causando dano massivo em área.', multi: 3, rate: 3.4, damage: 315, adMul: 3.4, deathBlast: 210, deathDmgMul: 5.5 },
        ],
      },
    },
  },

  // ---------------------------------------------------------------- KEEP, TOWERS & CREEPS
  // The Keep levels up endlessly (Keep.levelDef computes each level). A new level unlocks every `unlockEvery` waves
  // reached (missed ones pile up) and costs `cost.base × cost.growth^(level-2)`. Every level adds flat creep, lane tower
  // and Keep stats; arrows start at `attack.from`, repair at `repair.from`, both growing per level.
  keep: {
    name: 'Base de Defesa', color: 0xffd23f,
    desc: 'Base de Defesa costeira: derrota se cair, mas fica protegida enquanto houver baterias costeiras de pé. Compre níveis para fortalecer mechs, baterias, torres construídas e a Base.',
    hp: 1600, hpPerLevel: 400,
    unlockEvery: 5,                  // waves per new level: level 2 at wave 5, level 3 at wave 10, ...
    cost: { base: 1400, growth: 1.55 },
    creepScaling: 0.42,              // creep hp/damage multiplier per level above 1 (geometric)
    towerScaling: 0.42,              // lane tower hp/damage multiplier per level above 1 (geometric)
    buildingScaling: 0.36,           // built tower hp/damage multiplier per level above 1 (geometric)
    attack: {
      from: 2, damage: 160, damageGrowth: 0.42, range: 1080, rangePerLevel: 30, rangeMax: 1320,
      rate: 1.35, ratePerLevel: 0.05, rateMax: 1.8, shotsEvery: 2
    },   // +1 shot every shotsEvery levels
    repair: { from: 4, base: 10, perLevel: 2 },   // HP/s to the Keep and structures within repairRadius
    // a mech this close (px) to the walls, with no enemy within foeRange px of it, regenerates HP `mul` times as fast
    heal: { mul: 2, radius: 160, foeRange: 500 },
    repairRadius: 1200,  // a repairing Keep also repairs structures this close (px), same HP/s
  },
  tower: {               // allied lane tower (fixed on the map; destroyed for good)
    name: 'Bateria Costeira', color: 0x6fb6ff,
    desc: 'Bateria Costeira fixa na rota, destruída em definitivo se cair. Enquanto alguma estiver de pé, a Base fica protegida.',
    hp: 1600, armor: 6, range: 390, damage: 160, rate: 1.2, projSpeed: 750,
    regenPct: 0.01,      // allied lane towers: max HP per second, always on (scaled by CONFIG.diff.towerRegenMul)
  },
  allies: {              // lane creeps: spawned at their lane's rally point when a wave starts, march down their lane toward the enemy spawn
    perLane: 2,          // creeps per lane when the first wave starts (survivors count: a wave only tops a lane up)...
    perLaneEvery: 6,     // +1 per lane every this many waves...
    perLaneMax: 6,       // ...up to this many
    archerEvery: 4,      // 1 archer per this many creeps in a lane (at least 1)
    // When a wave is cleared the survivors walk to their lane's hold point, just in front (enemy side) of the lane's
    // outermost standing tower (WaveManager.holdPoint; its innermost tower's site once the lane has no tower left).
    // When the next wave starts its new creeps spawn at the rally point (at the hold point in a lane with no tower) and go to it, and the lane marches
    // together once gathered there.
    holdAhead: 3,        // tiles in front of the outermost standing tower, down the lane toward the enemy spawn
    regroupRadius: 90,   // a lane is gathered once all its creeps are this close (px) to its hold point...
    regroupWait: 10,     // ...or this many s after the wave starts, whichever comes first
    regroupNear: 160,    // px from its hold slot where a creep leaves the Keep's flow field and walks straight to it
    regroupFlowSlack: 4, // (Ally.walkBack: it also leaves once no more than this much farther from the Keep, in flow
    // distance, than the slot, and paths to it from there)
    slotSnap: 12,        // px radius a hold or rally slot is moved by onto walkable ground (WaveManager.holdPoint/slotAround)
    regroupArrive: 4,    // px from its hold slot that counts as arrived
    soldier: { desc: 'Mech leve corpo a corpo. Chega à frente da rota a cada onda e a patrulha.', name: 'Mech de Patrulha', shape: 'circle', color: 0x4a8fe0, radius: 10, hp: 640, damage: 64, range: 22, rate: 1.0, armor: 6, speed: 110, aggro: 230 },
    archer: { desc: 'Mech artilheiro à distância: um para cada grupo de Mechs de Patrulha na rota.', name: 'Mech Artilheiro', shape: 'diamond', color: 0x6fb6ff, radius: 9, hp: 380, damage: 60, range: 210, rate: 0.9, armor: 2, speed: 110, aggro: 260, ranged: true, projSpeed: 600 },
  },
  // Hero summons (Stone Golem, Mirror Image; src/entities/Summon.js). Per-summon numbers are in the skill defs.
  summon: {
    firstAttack: 0.4,    // s before a fresh summon's first attack
    retarget: 0.3,       // s between target checks
    leash: 1.5,          // keeps its target until it is farther than aggro x this
    returnDist: 30,      // px from its anchor (or follow spot) before it walks back...
    arriveDist: 20,      // ...stopping this close to it
    accel: 1500,         // px/s² steering acceleration
    escortSpeedMul: 1.15, // escort summon follow speed multiplier of hero moveSpeed
    escortRangePad: 60,   // px beyond range still accepted for escort target focus and attack pose
    escortLeash: 360,     // default max distance (px) from hero before escort snaps back
    escortSnapScatter: 40, // px random scatter width when snapping beside the hero
    escortSpawnAngle: 1.2, // radians offset from hero facing when spawning an escort
  },

  // ---------------------------------------------------------------- BUILDINGS
  buildings: {
    footprint: 2,   // each building occupies footprint x footprint tiles (top-left = placement tile). Buildings block movement and can be destroyed.
    regenPct: 0.02, // arrow / cannon / frost towers: max HP per second, always on (Gold Mines do not regenerate)
    arrow: {
      name: 'Torre Balística', key: '1', cost: 400, color: 0x5a6270, core: 0xffffff, hp: 1500,
      range: 410, damage: 280, rate: 1.75, projSpeed: 1000, desc: 'Disparos rápidos em alvo único.',
      specs: {
        a: { name: 'Canhão Railgun', desc: 'Disparos atravessam até 3 kaijus em linha e ganham +40 de alcance.', pierce: 3, rangeBonus: 40, dmgMul: 0.9, color: 0x38bdf8 },
        b: { name: 'Sniper Anti-Titã', desc: 'Cadência reduzida, mas +110% de dano e +40% extra contra chefes e Sub-Alfas.', dmgMul: 2.1, rateMul: 0.62, bossMul: 1.4, rangeBonus: 80, color: 0xfacc15 },
      },
    },
    cannon: {
      name: 'Bateria de Mísseis', key: '2', cost: 800, color: 0x5a6270, core: 0xff9a3c, hp: 1800,
      range: 390, damage: 340, rate: 0.48, aoe: 84, projSpeed: 480, desc: 'Disparos lentos com alto dano em área.',
      specs: {
        a: { name: 'Mísseis Napalm', desc: 'Deixam o solo em chamas por 3s aplicando Queimadura contínua nos kaijus.', burnDps: 150, burnTime: 3, aoeBonus: 18, color: 0xff5030 },
        b: { name: 'Morteiro EMP', desc: 'Explosões atordoam por 0,45s e causam dano triplo em escudos.', stun: 0.45, shieldMul: 3, aoeBonus: 12, color: 0x22d3ee },
      },
    },
    frost: {
      name: 'Torre Criogênica', key: '3', cost: 500, color: 0x5a6270, core: 0x5ee0ff, hp: 1500,
      range: 340, damage: 185, rate: 1.15, aoe: 60, slow: 0.6, slowTime: 2, vuln: 0.2, vulnTime: 2, projSpeed: 620,
      desc: 'Desacelera kaijus em pequena área e faz com que recebam 20% mais dano.',
      specs: {
        a: { name: 'Zero Nitrogênio', desc: 'A cada 3 disparos congela os kaijus atingidos por 0,9s e amplia a área.', freezeEvery: 3, freezeTime: 0.9, aoeBonus: 24, color: 0xa5f3fc },
        b: { name: 'Ruptura Tática', desc: 'Aumenta a vulnerabilidade para 35% e acelera a torre em +25%.', vuln: 0.35, rateMul: 1.25, color: 0xc084fc },
      },
    },
    mine: {
      name: 'Usina de Energia', key: '4', cost: 800, color: 0xd8b21c, core: null, hp: 800,
      income: [16, 28, 44], desc: 'Gera créditos por segundo e paga um bônus a cada onda.',
      specs: {
        a: { name: 'Subestação Tática', desc: 'Acelera em +28% a cadência de todas as torres próximas dentro de 260px.', auraRadius: 260, auraRate: 0.28, color: 0x38bdf8 },
        b: { name: 'Refinaria Costeira', desc: 'Aumenta em +30% a geração de créditos por segundo e por onda.', incomeMul: 1.3, color: 0xfacc15 },
      },
    },
    levelMul: { damage: [1, 1.8, 3.0], range: [0, 20, 40], rate: [1, 1.1, 1.2], hp: [1, 1.5, 2.2] },
    armor: 8,
    upgradeCostMul: [0.8, 1.2],   // cost of level 2, level 3 (× base cost)
    sellRefund: 0.5,
  },

  // ---------------------------------------------------------------- ITEMS
  // Gained on level-up: pick 1 of itemPickCount random items. Picking an owned item levels it up (stats add again).
  // heroes: the heroes whose offers include the item (omitted: every hero).
  // stats: per item level, summed by Hero.recalcStats and capped by itemCaps.
  // effect: per-item behaviour settings that do not scale with item level (read by the entity that implements it).
  items: {
    sword: { name: 'Lâmina de Titânio', color: 0xc0c6d0, heroes: ['warrior', 'archer'], stats: { itemDamage: 18 } },   // itemDamage: capped attack damage
    gloves: { name: 'Servomotores Rápidos', color: 0xf2c14e, stats: { attackSpeed: 0.3, attackCdr: 0.05 } },   // attackCdr: s off Q/W/E cooldowns per basic attack
    stalker: { name: 'Propulsores Costeiros', color: 0x38bdf8, stats: { speed: 25, critChance: 0.12 } },
    edge: { name: 'Mira Crítica', color: 0xfb7185, stats: { critDamage: 0.3 } },
    aegis: { name: 'Escudo Égide', color: 0x93c5fd, heroes: ['warrior'], stats: { armor: 10, hp: 180, shield: 0.09, thorns: 0.2 }, effect: { recharge: 12, minRecharge: 2 } },
    bloodstone: { name: 'Nanorrobôs de Reparo', color: 0xef4444, heroes: ['warrior'], stats: { hp: 150, hpRegen: 7, damage: 14, killHeal: 0.016 } },
    hourglass: { name: 'Resfriador de Núcleo', color: 0xe8d9a0, stats: { cdr: 0.09 } },
    fang: { name: 'Sifão Bioenergético', color: 0xb0213a, stats: { lifesteal: 0.07, skillLifesteal: 0.02 } },   // lifesteal: basic attacks; skillLifesteal: skill hits
    spellblade: { name: 'Capacitor de Pulso', color: 0xc084fc, heroes: ['warrior', 'mage'], stats: { spellblade: 1 }, effect: { window: 4 } },
    sigil: { name: 'Amplificador de Plasma', color: 0xc77dff, stats: { skillDamage: 0.24 } },
    ward: { name: 'Barreira de Pulso', color: 0x818cf8, heroes: ['mage', 'archer'], stats: { hp: 60, ward: 0.08 }, effect: { time: 3 } },   // each skill cast: a ward x max HP shield for time s
  },
  itemOrder: ['sword', 'gloves', 'hourglass', 'fang', 'aegis', 'bloodstone', 'stalker', 'edge', 'spellblade', 'sigil', 'ward'],
  itemPickCount: 4,   // offered per pick; items whose capped stats are all at itemCaps are never offered
  itemReroll: { base: 50, growth: 1.5 },   // a new offer costs base x growth^(re-rolls already bought this run) gold
  itemPickOwnedWeight: 1,   // pick weight = 1 + item level x this (owned items show up more)
  itemCaps: {
    cdr: 0.45, lifesteal: 0.28, skillLifesteal: 0.08, thorns: 1.2,
    critChance: 0.72, critDamage: 1.2, shield: 0.45, ward: 0.32,
    killHeal: 0.14, spellblade: 5, skillDamage: 1.68, itemDamage: 270, attackCdr: 0.25,
  },

  // ---------------------------------------------------------------- BOSS RELICS
  // Offered once per boss wave cleared (1 of relicPickCount random unowned relics).
  relicPickCount: 3,
  relics: {
    overclock: { name: 'Sobrecarga de Proximidade', color: 0x38bdf8, desc: 'Usar uma habilidade acelera todas as torres em 320px em +45% de cadência por 3s.', radius: 320, rateMul: 0.45, duration: 3 },
    unstable: { name: 'Reator Instável', color: 0xf97316, desc: '+15% de redução de recarga e +20% de dano de habilidades, mas cada conjuração consome 6% da vida atual.', cdr: 0.15, skillDmg: 0.2, hpCost: 0.06 },
    cryoShatter: { name: 'Estilhaço Criogênico', color: 0x67e8f9, desc: 'Kaijus desacelerados ou congelados sofrem +15% de dano e explodem ao morrer causando dano em área.', slowVuln: 0.15, shatterRadius: 75, shatterMul: 0.14, shatterCapBase: 65, shatterCapPerLevel: 8, shatterCd: 0.35 },
    warEng: { name: 'Engenharia de Guerra', color: 0xfacc15, desc: 'Estruturas têm +20% de vida e dano. Torres destruídas explodem em área e devolvem 45% do custo.', structMul: 0.2, explodeRadius: 150, explodeDmg: 360, refund: 0.45 },
    kaijuHarvest: { name: 'Colheita Abissal', color: 0x4ade80, desc: '+15% de créditos por abates e eliminações restauram 1,2% da vida máxima do Mech.', bountyMul: 0.15, killHeal: 0.012 },
    kineticBarrier: { name: 'Blindagem Cinética', color: 0x93c5fd, desc: 'Ganha +12 de armadura e todo ataque básico reduz a recarga das habilidades em 0,08s extra.', armor: 12, attackCdr: 0.08 },
    orbitalSalvo: { name: 'Salva Orbital', color: 0xef4444, desc: 'A cada 10s um raio orbital cai sobre o kaiju mais forte próximo causando dano massivo em área.', every: 10, range: 650, radius: 130, dmgBase: 110, adMul: 1.1 },
    vanguardLink: { name: 'Elo de Vanguarda', color: 0xc084fc, desc: 'Mechs de patrulha aliados recebem +50% de vida e dano, e você recebe +15% de dano perto de aliados.', allyMul: 0.5, auraRange: 260, heroDmg: 0.15 },
  },

  // ---------------------------------------------------------------- MODULE SYNERGIES
  // Automatically unlocked when both required modules reach Lv 2+.
  synergies: {
    vampHull: { name: 'Casco Vampírico', req: ['aegis', 'fang'], color: 0xf43f5e, desc: 'O dano de espinhos do Égide também cura o Mech em 50% e o escudo recarrega 4s mais rápido.', thornsHeal: 0.5, rechargeCut: 4 },
    hyperPulse: { name: 'Pulso Hiperativo', req: ['spellblade', 'gloves'], color: 0xc084fc, desc: 'Ataques básicos estendem o Capacitor de Pulso e reduzem a recarga do R em 0,05s.', extend: 0.5, ultCdr: 0.05 },
    plasmaNova: { name: 'Fusão de Plasma', req: ['sigil', 'hourglass'], color: 0xf59e0b, desc: 'Habilidades causam +25% de dano crítico adicional e disparam uma onda de choque ao redor.', critDmg: 0.25, novaRadius: 110, novaDmg: 0.4, novaBase: 110 },
    lethalTempo: { name: 'Cadência Letal', req: ['sword', 'edge'], color: 0xfb7185, desc: 'Acertos críticos aumentam a velocidade de movimento em +20% e ataque em +25% por 2s.', speedMul: 0.2, atkSpeed: 0.25, duration: 2 },
    aegisWard: { name: 'Muralha Energética', req: ['ward', 'stalker'], color: 0x818cf8, desc: 'Conjurar habilidades concede +20% de velocidade por 2s e dobra a duração da Barreira de Pulso.', speedMul: 0.2, duration: 2, wardTimeMul: 2 },
  },

  // ---------------------------------------------------------------- ELEMENTAL COMBOS
  combos: {
    cooldown: 3.0,
    tagDuration: 4,
    impactKnockMin: 100,
    shatter: { name: 'ESTILHAÇAR', color: '#9fe9ff', radius: 95, mul: 0.45, bonusFlat: 35 },
    overload: { name: 'SOBRECARGA', color: '#7ee8ff', radius: 120, mul: 0.40, bonusFlat: 35, stun: 0.35 },
    combustion: { name: 'COMBUSTÃO', color: '#ff9a3c', radius: 115, mul: 0.55, bonusFlat: 45 },
  },

  // ---------------------------------------------------------------- DYNAMIC MAP EVENTS
  events: {
    from: 4, every: 4, delay: 5,
    supply: { name: 'Cápsula de Suprimentos', color: 0x38bdf8, radius: 110, holdTime: 6, duration: 35, gold: 90,
      towerAhead: 90, keepAhead: 220,          // px it lands in front (enemy side, CONFIG.front) of the lane's outermost standing battery, or of the Keep without one
      scatterAhead: 80, scatterAcross: 140,    // px the spot varies in all along and across that direction
      desc: 'Permaneça dentro da zona na praia para resgatar créditos e 1 Módulo.' },
    carrier: { name: 'Portador Dourado', color: 0xfacc15, hpMul: 0.8, duration: 60, escapeDist: 52, gold: 130, freeRerolls: 2, desc: 'Abata o Kaiju Dourado antes que escape para ganhar créditos e 2 Sorteios!' },
    battery: { name: 'Bateria Sob Cerco', color: 0x4ade80, regenBonus: 0.03, rewardMul: 0.15, desc: 'Proteja a Bateria Costeira marcada até o fim da onda para fortalecer as estruturas.' },
  },

  // ---------------------------------------------------------------- ENDLESS
  endless: { bossEvery: 5, tyrantEvery: 10, strongestBossFrom: 45, modEvery: 2, maxEliteChance: 0.28, bestWaveKey: 'cd_best_endless_wave' },

  // Spatial hash grid used by Combat queries and unit separation; navigation repath thresholds.
  grid: {
    cell: 96,                // px per grid cell
    repathMinDist: 40,       // navigateTo replans once the target moved more than max(this, targetDist × repathFrac) px
    repathFrac: 0.22,
    separateStrength: 90,    // push-apart speed factor (px/s at full overlap)
    separateMinMul: 0.85,    // units start pushing apart inside this fraction of their combined radii
    enemySpread: 1.4,        // the same for enemies: their bodies are drawn far wider than their radius, so they keep more room
    enemySpreadStrength: 150,
    separateHeroPush: 0.2,   // heroes are pushed this fraction as hard as other units
    separateMaxOverlaps: 8,  // cap on pair pushes counted per unit in one separateUnits call
  },

  // ---------------------------------------------------------------- FEEL
  feel: {
    hitstop: { small: 0.03, charge: 0.055, ult: 0.08, boss: 0.07, cleave: 0.03, cleaveCrit: 0.055 },   // cleave: the local warrior's hits
    // Camera shake (Feel.shake): callers pass a share of the view's width (0.003 a hit taken … 0.02 the Keep falling) and ms.
    shake: {
      mul: 0.4,         // × the asked intensity...
      max: 0.005,       // ...never above this (6.4 px of the 1280 px view), fading to nothing over the shake
      time: 0.7,        // × the asked duration
      rest: 0.35,       // s of calm after a shake before the next one...
      override: 1.5,    // ...unless it is this many times stronger than the last
    },
    // The warrior's cleave (Feel.slash). Layers: color, outer and inner edge across the crescent (0..1), alpha.
    slash: {
      time: 0.2,        // s on screen
      start: 0.55,      // share of the cone already crossed when the blow lands (the blade is in front by then)
      sweep: 0.2,       // share of the time the crescent takes to cross the rest
      width: 0.46,      // crescent thickness, share of the reach
      depth: 34, segments: 14,        // draw depth; steps along the crescent's curve
      taper: 0.8,       // how the crescent thickens from its tail (exponent)
      tip: 3, tipMin: 0.06,           // how fast it narrows at the head, and the share of the thickness left there
      thin: 0.5,        // share of the thickness lost over its time
      tailEase: 0.7,    // how the tail catches up with the head (exponent; below 1 starts fast)
      layers: [[0x1d5fd0, 0, 1, 0.3], [0x3b9dff, 0.05, 0.7, 0.45], [0x9fd4ff, 0.1, 0.45, 0.7], [0xffffff, 0.16, 0.3, 0.9]],
      critLayers: [[0x1d5fd0, 0, 1, 0.45], [0x3b9dff, 0.05, 0.8, 0.6], [0xbfe3ff, 0.08, 0.6, 0.85], [0xffffff, 0.12, 0.42, 1]],
      marks: 6,         // most struck bodies that get a cut mark and sparks
      markLen: 26, markWidth: 5,   // px, half the mark's length and thickness
      markCrit: 1.35,   // × the mark's length on a crit
      markGrow: 5,      // a mark opens from half to full length in 1/markGrow of the time
      markFade: 1.5,    // how a mark thins out (exponent)
      markTilt: 0.5, markSpread: 0.25,   // rad a mark leans off the radial cut, and the difference between neighbours
      markCore: 0.5,    // white heart of a mark, × its thickness
      sparks: 5, sparkColor: 0x9fd4ff,
    },
    crescent: { steps: 14, taper: 0.7 },   // Feel.crescent: steps along its curve, how it thins at the ends (exponent)
    // Lightning (Feel.bolt): px between kinks, px a kink strays, the fork's reach, layers [px, alpha] (the last is white).
    bolt: { ms: 200, step: 28, jag: 22, forkX: 60, forkY: [14, 22], layers: [[7, 0.25], [3, 0.85], [1.5, 1]] },
    // A hero's laser bolt (Feel.laser): px long, × its width on a crit, layers [× the width, alpha, px longer] (the last is
    // white), and the flash at the gun and at the hit (radius = px + × the width; it swells to × grow as it fades).
    laser: { len: 24, crit: 1.5, layers: [[3.6, 0.28, 10], [1.8, 0.95, 4], [0.8, 1, 0]], flash: { px: 3, mul: 1.1, alpha: 0.5, core: 0.5, grow: 1.6, ms: 110 } },
    // The dash's shock front (Feel.arc): start radius, then thickness and alpha of the front and of its white core.
    arc: { ms: 220, from: 0.7, thick: 0.22, alpha: 0.45, core: 0.07, coreAlpha: 0.8 },
    // Ciclone de Plasma (Feel.whirl): rad/s, s to fade in and out, blade layers [colour (null: the side's), radius, rad long,
    // thickness, alpha] (shares of the reach), and the inner blades turning the other way.
    whirl: {
      spin: 13, fadeIn: 0.12, fadeOut: 0.25, blades: 3,
      layers: [[null, 1, 1.5, 0.24, 0.2], [0x9fd4ff, 0.97, 0.95, 0.1, 0.4], [0xffffff, 0.95, 0.5, 0.05, 0.9]],
      inner: { spin: 1.3, r: 0.55, len: 0.9, thick: 0.08, alpha: 0.3 },
    },
    // An impact (Feel.blast): white flash, shards and chunks of ground.
    blast: {
      ms: 380, flash: { time: 0.35, alpha: 0.55, r: 0.4, max: 60 },
      shards: { n: 8, from: 0.75, len: 0.3, half: 4, alpha: 0.7 },
      chunks: { per: 6, min: 10, max: 36, size: 3, hop: 4, alpha: 0.75 },
      edge: 0.4,
    },
    // Bombardeio Orbital's falling slug (Feel.meteor): px it comes from, tail length and its layers [tone (a key of
    // Area.tones; null: white), half-width, share of the length, alpha], glow and rock radius, tumble (rad), shadow size (px).
    meteor: {
      from: [170, 460], tail: 130, layers: [['ally', 24, 1, 0.3], ['allyMid', 16, 0.75, 0.5], [null, 8, 0.5, 0.8]],
      flicker: 0.1, glow: 28, glowAlpha: 0.35, rock: 17, tumble: 5, core: 7, shadow: [90, 54], shadowAlpha: 0.3,
    },
    allyFx: 0.35,       // × the opacity of every effect that is neither the local hero's nor an enemy's (Feel.seen); no shake or hitstop
    allyShot: 0.5,      // the same for their shots
    burst: 0.5,         // × the particles every burst asks for
    ring: { alpha: 0.5, width: 3 },     // most a ring may show
    textRepeat: 0.7, textNear: 140,     // the same floating text within this many s and px shows once
    damageNumberPool: 70,
    numberMerge: 0.35,  // s the hits of one hero on one target add up in one damage number...
    numberNear: 44,     // ...and on other targets within this many px of it
  },

  // ---------------------------------------------------------------- AUDIO (src/systems/Audio.js, Feel.js)
  audio: {
    base: 'assets/audio/',
    allyVol: 0.42,           // volume multiplier for non-local player-team effects
    maxGlobalVoices: 24,     // max concurrent decoded SFX voices
    defaultMaxVoices: 4,     // fallback per-sound voice cap
    defaultVol: 0.7,         // fallback per-sound volume multiplier
    defaultLoopVol: 0.4,     // fallback per-loop volume multiplier
    jetpackLoopVol: 0.85,    // local jetpack flight loop volume
    crossfadeSec: 1.0,       // s crossfade between music tracks
    stopFadeSec: 0.8,        // s fade out when stopping music / ambient
    ambientFadeSec: 1.2,     // s fade in when starting ambient
    loopFadeInSec: 0.12,     // s fade in when starting a loop
    loopFadeOutSec: 0.18,    // s fade out when stopping a single loop
    allLoopsFadeOutSec: 0.15, // s fade out when stopping all loops
    volSteps: [0, 0.25, 0.5, 0.75, 1],
    defaults: { sfxVol: 0.8, musicVol: 0.45, ambientVol: 0.35 },
    sfx: {
      // UI
      click: { files: ['sfx/click.ogg'], minGap: 30, pitchVar: 0, maxVoices: 4, vol: 0.75 },
      error: { files: ['sfx/error.ogg'], minGap: 60, pitchVar: 0, maxVoices: 2, vol: 0.8 },
      move: { files: ['sfx/move.ogg'], minGap: 40, pitchVar: 0.04, maxVoices: 3, vol: 0.55 },
      ready: { files: ['sfx/ready.ogg'], minGap: 80, pitchVar: 0, maxVoices: 2, vol: 0.65 },
      buy: { files: ['sfx/buy.ogg'], minGap: 40, pitchVar: 0, maxVoices: 3, vol: 0.7 },
      gold: { files: ['sfx/gold.ogg'], minGap: 70, pitchVar: 0.05, maxVoices: 3, vol: 0.48 },
      levelup: { files: ['sfx/levelup.ogg'], minGap: 150, pitchVar: 0, maxVoices: 2, vol: 0.85 },
      respawn: { files: ['sfx/respawn.ogg'], minGap: 200, pitchVar: 0, maxVoices: 2, vol: 0.8, synth: 'levelup' },
      build: { files: ['sfx/build.ogg'], minGap: 60, pitchVar: 0.05, maxVoices: 3, vol: 0.75 },
      spec: { files: ['sfx/spec.ogg'], minGap: 80, pitchVar: 0, maxVoices: 2, vol: 0.8, synth: 'build' },
      mineArm: { files: ['sfx/mine_arm.ogg'], minGap: 60, pitchVar: 0.05, maxVoices: 3, vol: 0.65, synth: 'build' },

      // Weapons & Shots
      shoot: { files: ['sfx/laser_1.ogg', 'sfx/laser_2.ogg'], minGap: 60, pitchVar: 0.1, maxVoices: 6, vol: 0.45 },
      arrow: { files: ['sfx/plasma_shot.ogg'], minGap: 70, pitchVar: 0.1, maxVoices: 6, vol: 0.38 },
      railgun: { files: ['sfx/railgun.ogg'], minGap: 80, pitchVar: 0.06, maxVoices: 4, vol: 0.6 },
      sniper: { files: ['sfx/sniper.ogg'], minGap: 90, pitchVar: 0.05, maxVoices: 4, vol: 0.68 },
      cannon: { files: ['sfx/cannon.ogg'], minGap: 90, pitchVar: 0.08, maxVoices: 4, vol: 0.72 },
      missile: { files: ['sfx/missile.ogg'], minGap: 75, pitchVar: 0.08, maxVoices: 5, vol: 0.52, synth: 'cannon' },
      slash: { files: ['sfx/slash_1.ogg', 'sfx/slash_2.ogg'], minGap: 65, pitchVar: 0.09, maxVoices: 5, vol: 0.68 },
      swoosh: { files: ['sfx/swoosh.ogg'], minGap: 70, pitchVar: 0.08, maxVoices: 4, vol: 0.55 },

      // Hits & Explosions
      hit: { files: ['sfx/hit_1.ogg', 'sfx/hit_2.ogg'], minGap: 45, pitchVar: 0.1, maxVoices: 6, vol: 0.58 },
      enemyHit: { files: ['sfx/enemy_hit_1.ogg', 'sfx/enemy_hit_2.ogg'], minGap: 70, pitchVar: 0.12, maxVoices: 5, vol: 0.42 },
      crit: { files: ['sfx/crit.ogg'], minGap: 75, pitchVar: 0.06, maxVoices: 3, vol: 0.65 },
      thump: { files: ['sfx/thump.ogg'], minGap: 65, pitchVar: 0.08, maxVoices: 4, vol: 0.85 },
      explode: { files: ['sfx/explode_1.ogg', 'sfx/explode_2.ogg'], minGap: 70, pitchVar: 0.1, maxVoices: 5, vol: 0.75 },
      meteor: { files: ['sfx/meteor.ogg'], minGap: 80, pitchVar: 0.06, maxVoices: 4, vol: 0.9 },
      extinction: { files: ['sfx/extinction.ogg'], minGap: 200, pitchVar: 0.03, maxVoices: 2, vol: 1.0, rate: 0.78, synth: 'meteor' },

      // Elements & Shields
      frost: { files: ['sfx/frost.ogg'], minGap: 80, pitchVar: 0.08, maxVoices: 4, vol: 0.55 },
      freeze: { files: ['sfx/freeze.ogg'], minGap: 90, pitchVar: 0.07, maxVoices: 3, vol: 0.68, synth: 'frost' },
      lightning: { files: ['sfx/lightning.ogg'], minGap: 70, pitchVar: 0.12, maxVoices: 4, vol: 0.6 },
      tesla: { files: ['sfx/tesla.ogg'], minGap: 75, pitchVar: 0.12, maxVoices: 4, vol: 0.48, synth: 'lightning' },
      emp: { files: ['sfx/emp.ogg'], minGap: 100, pitchVar: 0.06, maxVoices: 3, vol: 0.7, synth: 'lightning' },
      shield: { files: ['sfx/shield.ogg'], minGap: 100, pitchVar: 0.04, maxVoices: 3, vol: 0.65 },
      shieldBreak: { files: ['sfx/shield_break.ogg'], minGap: 120, pitchVar: 0.05, maxVoices: 3, vol: 0.78 },
      blink: { files: ['sfx/blink.ogg'], minGap: 60, pitchVar: 0.06, maxVoices: 3, vol: 0.65 },

      // Jetpack & Movement
      dash: { files: ['sfx/dash.ogg'], minGap: 80, pitchVar: 0.08, maxVoices: 3, vol: 0.65 },
      jetpackStart: { files: ['sfx/jetpack_start.ogg'], minGap: 120, pitchVar: 0.05, maxVoices: 2, vol: 0.7, synth: 'dash' },
      jetpackLoop: { files: ['sfx/jetpack_loop.ogg'], minGap: 0, pitchVar: 0, maxVoices: 2, vol: 0.4 },
      jetpackLand: { files: ['sfx/jetpack_land.ogg'], minGap: 120, pitchVar: 0.06, maxVoices: 2, vol: 0.78, synth: 'thump' },

      // Alerts, Deaths, Kaijus & Combos
      wave: { files: ['sfx/wave_horn.ogg'], minGap: 400, pitchVar: 0, maxVoices: 2, vol: 0.8 },
      siren: { files: ['sfx/siren.ogg'], minGap: 800, pitchVar: 0, maxVoices: 1, vol: 0.55 },
      keepHit: { files: ['sfx/keep_hit.ogg'], minGap: 250, pitchVar: 0.04, maxVoices: 2, vol: 0.85 },
      towerLost: { files: ['sfx/tower_lost.ogg'], minGap: 250, pitchVar: 0.03, maxVoices: 2, vol: 0.9, synth: 'keepHit' },
      keepShieldDown: { files: ['sfx/keep_shield_down.ogg'], minGap: 400, pitchVar: 0, maxVoices: 1, vol: 0.9, synth: 'keepHit' },
      heroDeath: { files: ['sfx/hero_death.ogg'], minGap: 250, pitchVar: 0.04, maxVoices: 2, vol: 0.95 },
      death: { files: ['sfx/kaiju_death.mp3'], minGap: 90, pitchVar: 0.14, maxVoices: 4, vol: 0.4 },
      boss: { files: ['sfx/roar_boss.wav'], minGap: 350, pitchVar: 0.06, maxVoices: 2, vol: 0.75 },
      roarBoss: { files: ['sfx/roar_boss.wav'], minGap: 400, pitchVar: 0.06, maxVoices: 2, vol: 0.82, synth: 'boss' },
      roarTyrant: { files: ['sfx/roar_boss.wav'], minGap: 500, pitchVar: 0.03, maxVoices: 2, vol: 0.95, rate: 0.65 },
      cry: { files: ['sfx/kaiju_death.mp3'], minGap: 180, pitchVar: 0.1, maxVoices: 2, vol: 0.65, rate: 0.82 },
      taunt: { files: ['sfx/taunt.ogg'], minGap: 180, pitchVar: 0.03, maxVoices: 2, vol: 0.78, synth: 'cry' },
      tsunami: { files: ['sfx/tsunami.ogg'], minGap: 250, pitchVar: 0.05, maxVoices: 2, vol: 0.85, rate: 0.8, synth: 'boss' },
      atomicBreath: { files: ['sfx/atomic_breath.ogg'], minGap: 300, pitchVar: 0.03, maxVoices: 2, vol: 0.85, synth: 'boss' },
      vent: { files: ['sfx/vent.ogg'], minGap: 250, pitchVar: 0.05, maxVoices: 2, vol: 0.65 },
      eventStart: { files: ['sfx/event_start.ogg'], minGap: 200, pitchVar: 0, maxVoices: 2, vol: 0.72, synth: 'ready' },
      eventFail: { files: ['sfx/event_fail.ogg'], minGap: 200, pitchVar: 0, maxVoices: 2, vol: 0.72, synth: 'error' },
      comboShatter: { files: ['sfx/combo_shatter.ogg'], minGap: 120, pitchVar: 0.08, maxVoices: 3, vol: 0.78, synth: 'frost' },
      comboOverload: { files: ['sfx/combo_overload.ogg'], minGap: 120, pitchVar: 0.08, maxVoices: 3, vol: 0.78, synth: 'lightning' },
      comboCombustion: { files: ['sfx/combo_combustion.ogg'], minGap: 120, pitchVar: 0.08, maxVoices: 3, vol: 0.82, synth: 'explode' },
    },
    music: {
      menu: 'music/menu.mp3',
      battle1: 'music/battle1.ogg',
      battle2: 'music/battle2.ogg',
      boss: 'music/boss.ogg',
      tyrant: 'music/tyrant.ogg',
      victory: 'music/victory.ogg',
    },
    ambient: {
      ocean: 'ambient/ocean.flac',
    },
  },

  score: {
    perWave: 150, perKill: 6, perLevel: 75, perSecond: 0.75, bestKey: 'cd_best_hard',   // key name kept so best scores from the old Hard mode carry over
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
      skipsIntervals: true,  // bot skips every wave interval (collecting the same skip gold) so runs are not 10 s idle
      retreatHp: 0.32,        // fall back to the Keep below this HP fraction...
      homeRadius: 70,        // px from the Keep's front where a retreating hero counts as home
      resumeHp: 0.65,        // ...and return to the fight above this one,
      retreatWait: 6,        // or once it has stood this many s at the Keep...
      retreatReady: 0.35,    // ...with at least this HP fraction (waiting for resumeHp left heroes idle ~60 s per retreat)
      clusterMin: 3,         // area skills wait for this many enemies (or a boss)
      scanRange: 900,        // skill rules consider hostiles within this many px
      lineCluster: 3,        // line skills wait for this many enemies in a lane (or a boss, or the focus in range)
      chargeMinDist: 120,    // Charge at the focus enemy when it is farther than this
      retreatDashThreat: 140,  // while retreating, dash home when a threat is this close
      trapLead: 0.6,         // s of the lead enemy's movement to place a trap ahead of it
      turretRangePad: 160,   // px beyond hero basic-attack range to deploy Mini Torreta
      meteorLead: 0.35,      // s ahead to project targets for Meteor
      zoneLead: 0.25,        // s ahead to project targets for Pool / Gravity / Rain
      bossFocusRange: 650,   // fight a boss that is already targeting the hero within this range...
      bossKeepFd: 18,        // ...unless a regular enemy is already this close to the Keep
      engageMargin: 100,     // px past acquire range within which the hero attack-moves (or attacks a co-op boss) instead of travelling
      telegraphDodge: 170,   // step this far from a pending boss telegraph when no clear spot is in reach
      dodgeRings: [60, 110, 170, 240],   // px rings searched for the nearest spot clear of every telegraph...
      dodgeDirs: 16,         // ...in this many directions per ring...
      dodgePad: 8,           // ...counting the hero's body plus this margin...
      dodgeHomeBias: 25,     // ...preferring, by up to this many px, spots toward the Keep
      safePocketRange: 380,  // prefer running into a safeZone telegraph's safe pocket when within this many px
      telegraphReorder: 40,  // only re-issue the dodge move when the target point moved this far
      detourLook: 320,       // px ahead a travelling bot looks for boss ground hazards to walk round...
      detourStep: 90,        // ...in steps of this many px...
      detourTurn: 0.15,      // ...this many radians wide of the hazard's edge
      hazardFallbackTime: 0.65,  // s assumed left when an explosive elite hazard threatens the hero
      bigHitHpDrop: 0.22,    // react to threats immediately after losing this HP fraction in one think interval
      focusStick: 15,        // keep fighting on the current lane unless another lane's enemy is this much closer to the Keep (flow distance)
      aimError: 0.06,        // aimed skills land off the intended point by a normal error of this × the cast distance
      meleeRange: 100,       // heroes with a longer basic-attack range kite:
      kiteThreat: 110,       // ...a melee enemy targeting the hero this close (edge to edge) makes it step back...
      kiteCloseFrac: 0.65,   // ...or any melee enemy within this fraction of kiteThreat even if targeting someone else...
      kiteStep: 80,          // ...this far (toward the Keep)...
      kiteMinCd: 0.3,        // ...only while the next shot is at least this many s away...
      kiteCdFrac: 0.4,       // ...or at least this fraction of attackInterval() (whichever is smaller)
      kiteOutrange: 20,      // ranged enemies targeting the hero are kited too when the hero outranges them by this many px,
      kiteRangedPad: 15,     // ...until it stands this far past their range
      // native jetpack (escape only: retreat, telegraph dodge, kiting away from melee; never used offensively)
      jetRetreatDist: 220,   // retreating: fly toward the Keep when farther than this from its front
      jetDodgeDist: 130,     // in a telegraph: fly to the escape spot when it is farther than this to walk
      jetMinWalkSpeed: 40,   // minimum move speed assumed when timing a walk out of a telegraph...
      jetTooSlowFrac: 0.85,  // ...flying when the walk takes more than this fraction of the telegraph's remaining time
      jetKiteGap: 35,        // ranged: fly away when a kited melee threat is closer than this (edge to edge)...
      jetKiteDist: 300,      // ...toward a spot this far away
      // melee weaving: a melee hero below meleeWeaveHp backs off between skill windows while the boss is not exposed
      meleeWeaveHp: 0.65,
      meleeWeaveSkillCd: 1.0,   // s: all skills count as down while their cooldowns exceed this
      meleeWeaveRange: 95,      // px past the boss body within which the hero backs off
      meleeWeaveBack: 150,      // px step away from the boss
      meleeWeaveJetHp: 0.42,    // below this HP fraction the step-back uses the jetpack
      // flanking behind a boss's rear weak point / front-armor back
      flankRangePad: 140,       // px past acquire range within which the bot repositions behind the boss
      flankArcFrac: 0.48,       // rear arc fraction (× the boss's weak arc) considered off the weak side
      flankRangedRangeMul: 0.85,  // ranged: stand at min(attack range × this, boss radius + flankRangedPad)
      flankRangedPad: 170,
      flankMeleePad: 16,        // melee: stand at max(boss radius + hero radius + this, flankMeleeMinDist)
      flankMeleeMinDist: 48,
      flankSafeMinDist: 28,     // px: skip the flank spot when it is already this close
      flankOrderTol: 32,        // px: re-issue the flank move only when the spot moved this far
      // skills: channel interrupts, cast ordering and ascension priorities
      channelInterruptOrder: ['wall', 'charge', 'trap'],  // priority when interrupting a summon channel
      channelInterruptPad: 40,  // px beyond the skill's range still accepted for the interrupt
      castPriority: { banner: 1, taunt: 1, wall: 2, pool: 2, rain: 2, rapid: 2, turret: 2, charge: 3, trap: 3, missiles: 3, meteor: 4, whirlwind: 4 },
      castPriorityDefault: 5,   // skills missing from castPriority
      coreSkills: {             // ascension picks: rush these to max tier before levelling the rest evenly
        warrior: ['whirlwind', 'banner'], mage: ['meteor', 'wall'], archer: ['rain', 'trap'],
      },
      // spending & tower placement
      mineCap: 2,            // mines to build before upgrading existing ones
      coverMaxFd: 60,        // max Keep flow-distance for lane tiles counted in tower coverage
      mineCoverRange: 160,   // coverage range used to score mine spots (towers use their own range)
      frostSpaceMul: 1.1,    // spacing threshold (× frost range) below which frost towers penalise overlap...
      frostSpacePenalty: 18, // ...by this score per overlapping frost tower
      placeRadius: 14,       // tiles around the anchor searched for a build spot
      towerDistWeight: 0.5,  // score penalty per tile from the anchor (towers)...
      mineDistWeight: 0.3,   // ...and for mines
      towerFallenWeight: 1.5, // lane reinforcement score: weight per fallen coastal battery...
      towerHpWeight: 2.0,    // ...per missing HP fraction of the weakest standing battery...
      towerLeakMax: 3,       // ...plus up to this bonus for Keep damage taken in the lane, scaled by leak / towerLeakDiv
      towerLeakDiv: 250,
      towerScoreEps: 0.05,   // only switch the chosen lane when its score beats the tie-break score by this much
      // co-op lanes (SimBot.coopFocus): each bot holds a lane no human is in and all bots group on a living boss
      laneKeepRadius: 800,   // a human hero this close to the Keep (px) is in no lane: covers the hero spawns and the junction where the lanes merge (the inner and middle batteries), not the lanes' outer batteries
      laneSwitch: 0.75,      // a human's lane is set or changes once a lane is within this fraction of the runner-up's or current one's distance
      helpHumanFd: 20,       // a bot with a clear lane helps in a human's lane only against enemies this close to the Keep (flow distance)
      laneOwnThreatPad: 26,  // flow-distance beyond the lane's nearest standing battery that counts as threatening it
      laneNoTowerThreatPad: 14,  // fallback threat margin past bossKeepFd when the lane has no standing battery
      laneBossUrgentNear: 18, // boss within bossKeepFd + this is urgent even without a structure target
      laneLtLead: 12,        // flow-distance lead given to lieutenants in own-lane priority
      laneBreakerLead: 10,   // flow-distance lead given to structure breakers in help priority
      // map events: the nearest hero walks into a supply capsule while farther than max(supplyStopMin, radius × supplyStopFrac)...
      supplyStopMin: 12,     // ...re-issuing the move order unless its target is within supplyMoveTol px of the capsule
      supplyStopFrac: 0.45,
      supplyMoveTol: 12,
    },

    // Skill loadouts the bot plays (every job runs once per loadout). Skill ids from CONFIG.skills[hero], Q/W/E/R in
    // order: three regular skills, then the ultimate.
    loadouts: {
      warrior: { default: ['charge', 'taunt', 'banner', 'whirlwind'] },
      mage: { default: ['missiles', 'wall', 'pool', 'meteor'] },
      archer: { default: ['rapid', 'rain', 'trap', 'turret'] },
    },

    // Item pick priority per hero (only items in that hero's pool): on level-up the bot takes the first offered item in this list (else the first offered).
    itemBuilds: {
      warrior: ['hourglass', 'sigil', 'fang', 'aegis', 'stalker', 'edge', 'sword', 'bloodstone', 'gloves', 'spellblade'],
      mage: ['hourglass', 'sigil', 'ward', 'fang', 'stalker', 'edge', 'gloves', 'spellblade'],
      archer: ['hourglass', 'sigil', 'fang', 'stalker', 'edge', 'ward', 'gloves', 'sword'],
    },

    // Boss relic priority per hero (first offered relic in the list, else the first offered).
    relicBuilds: {
      warrior: ['kaijuHarvest', 'warEng', 'cryoShatter', 'kineticBarrier', 'orbitalSalvo', 'overclock', 'vanguardLink', 'unstable'],
      mage: ['cryoShatter', 'overclock', 'unstable', 'orbitalSalvo', 'kaijuHarvest', 'kineticBarrier', 'warEng', 'vanguardLink'],
      archer: ['orbitalSalvo', 'overclock', 'kaijuHarvest', 'kineticBarrier', 'cryoShatter', 'warEng', 'vanguardLink', 'unstable'],
    },

    // Spending policies. The bot runs `opening` once, then repeats `loop`, saving up for each step.
    // Steps: 'keep' | 'arrow' | 'cannon' | 'frost' (upgrade an existing one of that type if possible, else build)
    //        | 'mine' (build, else upgrade). Locked / impossible steps are skipped.
    // `label` / `desc` name the strategy as a bot playstyle in the lobby.
    // `maxBuild: true` spends like the HUD's MAX toggle: a new building is placed at the highest level the gold covers.
    // `spec`: level-3 specialization the bot picks ('a' or 'b', default 'a'), so seeds don't coin-flip it.
    strategies: {
      carry: { label: 'Só Mech', desc: 'só combate, nunca constrói', hero: 'active', opening: [], loop: [] },
      turtle: { label: 'Retranca', desc: 'torres e níveis da Base no nível máximo', hero: 'active', spec: 'b', opening: ['arrow', 'arrow', 'keep', 'cannon'], loop: ['arrow', 'cannon', 'keep', 'frost', 'cannon', 'arrow'], maxBuild: true },
      economy: { label: 'Economia', desc: 'duas Usinas de Energia primeiro, depois torres no máximo', hero: 'active', spec: 'b', opening: ['mine', 'mine'], loop: ['arrow', 'cannon', 'keep', 'frost', 'mine'], maxBuild: true },
      keepRush: { label: 'Foco na Base', desc: 'níveis da Base primeiro, depois torres', sweep: false, hero: 'active', spec: 'a', opening: ['keep', 'keep', 'keep'], loop: ['arrow', 'cannon', 'arrow', 'frost'] },
      balanced: { label: 'Equilibrado', desc: 'torres e níveis da Base alternados', sweep: false, hero: 'active', spec: 'b', opening: ['arrow', 'keep', 'arrow'], loop: ['cannon', 'keep', 'arrow', 'frost'] },
      idle: { label: 'Mech Parado', desc: 'fica na Base e constrói como Retranca', simOnly: true, hero: 'idle', spec: 'b', opening: ['arrow', 'arrow', 'keep', 'cannon'], loop: ['arrow', 'cannon', 'keep', 'frost', 'cannon', 'arrow'] },
    },

    // Scenarios swept by tools/sim.mjs (each entry runs hero × loadout × strategy × seeds).
    scenarios: [
      { players: 3, difficulty: 'normal' },
      { players: 3, difficulty: 'hard' },
      { players: 4, difficulty: 'normal' },
      { players: 4, difficulty: 'hard' },
    ],
    // Only run when asked for with --players 5 / 6 (kept out of the default sweep).
    extraScenarios: [
      { players: 5, difficulty: 'normal' },
      { players: 5, difficulty: 'hard' },
      { players: 6, difficulty: 'normal' },
      { players: 6, difficulty: 'hard' },
    ],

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
      bossFightMin: 20,        // median boss fight (first damage to death, s) shorter than this per wave and boss -> flag
      bossFightMinKills: 3,    // minimum kills of a wave/boss pair before bossFightMin flags it
      winRange: { normal: [0.75, 0.85], hard: [0.2, 0.5] },   // share of won runs (sweep strategies that build) outside this -> flag
    },
  },
};

// Each skill def knows its own id (damage tags, the sim report)
for (const hero in CONFIG.skills) {
  const color = (CONFIG.view.area.heroes[hero] || CONFIG.view.area).ally;
  CONFIG.passives[hero].color = color;
  for (const id in CONFIG.skills[hero]) Object.assign(CONFIG.skills[hero][id], { id, color });
}

// Apply the global walking pace (CONFIG.moveSpeedScale) to every walking speed: each unit def in the unit tables
// and each item's flat speed stat, so a new enemy, creep or speed item is covered without being listed here.
for (const def of [
  ...Object.values(CONFIG.enemies), ...Object.values(CONFIG.bosses), ...Object.values(CONFIG.heroes),
  ...Object.values(CONFIG.allies), ...Object.values(CONFIG.items).map(it => it.stats),
]) if (def && typeof def === 'object' && typeof def.speed === 'number') def.speed *= CONFIG.moveSpeedScale;

// Convenience tile → pixel helpers
CONFIG.px = (t) => t * CONFIG.TILE;
// Seat `id`'s identity colour (0xffd23f for player 1, ...): name tags, HP bars, edge arrows, minimap, lobby seats.
CONFIG.playerColor = (id) => CONFIG.coop.playerColors[((id % CONFIG.coop.playerColors.length) + CONFIG.coop.playerColors.length) % CONFIG.coop.playerColors.length];
// The MAPS entry with this id (the saved pick, a room's map, sim --map), else the first map; isMap: is it a MAPS id.
CONFIG.mapById = (id) => MAPS.find(m => m.id === id) || MAPS[0];
CONFIG.isMap = (id) => MAPS.some(m => m.id === id);
// Map `id` (a MAPS id; an unknown one picks the first) becomes CONFIG.map, the one every system reads, with its sizes.
// The fields are the MAPS entry's own arrays and objects, so the map editor's edits reach MAPS too. → the id used.
// CONFIG.front is the side the enemies come from: the axis direction { x, y, angle } from the Keep to the spawns' middle.
// A map without grid, keep, spawns or towers throws; missing rally points are added in front of the Keep and missing
// hero spawns in an arc there skipping blocked tiles (one per lane / per possible player), so no field of the
// previous map is left behind.
CONFIG.useMap = (id) => {
  const m = CONFIG.mapById(id), k = m.keep;
  for (const f of ['grid', 'keep', 'spawns', 'towers']) if (!m[f]) throw new Error(`map '${m.id}' has no ${f}`);
  const cx = k.x + k.w / 2, cy = k.y + k.h / 2, mid = (f) => m.spawns.reduce((s, p) => s + p[f], 0) / m.spawns.length;
  const sx = mid('x') - cx, sy = mid('y') - cy, wide = Math.abs(sx) >= Math.abs(sy);
  const fx = wide ? (sx < 0 ? -1 : 1) : 0, fy = wide ? 0 : (sy < 0 ? -1 : 1);
  CONFIG.front = { x: fx, y: fy, angle: Math.atan2(fy, fx) };
  // The tile point `ahead` tiles in front of the Keep's edge and `across` tiles sideways from its centre.
  const inFront = (ahead, across) => {
    const d = (wide ? k.w : k.h) / 2 + ahead;
    return { x: cx + fx * d - fy * across, y: cy + fy * d + fx * across };
  };
  m.desc = m.desc || '';
  m.rally = m.rally || [];
  m.heroes = m.heroes || [];
  while (m.rally.length < m.spawns.length) m.rally.push(inFront(1, 1 + m.rally.length - (wide ? k.h : k.w) / 2));
  m.rally.length = m.spawns.length;
  const heroSpots = [];
  for (let ahead = 1; ahead <= 6 && heroSpots.length < CONFIG.coop.maxPlayers; ahead++)
    for (let across = -(CONFIG.coop.maxPlayers - 1); across < CONFIG.coop.maxPlayers && heroSpots.length < CONFIG.coop.maxPlayers; across += 2) {
      const { x, y } = inFront(ahead, across), row = m.grid[Math.floor(y)];
      if (row && '.:='.includes(row[Math.floor(x)])) heroSpots.push({ x, y });
    }
  while (m.heroes.length < CONFIG.coop.maxPlayers) m.heroes.push(heroSpots[m.heroes.length] || inFront(1, 0));
  m.heroes.length = CONFIG.coop.maxPlayers;
  Object.assign(CONFIG.map, m);
  CONFIG.MAP_W = m.grid[0].length;
  CONFIG.MAP_H = m.grid.length;
  CONFIG.WORLD_W = CONFIG.MAP_W * CONFIG.TILE;
  CONFIG.WORLD_H = CONFIG.MAP_H * CONFIG.TILE;
  return m.id;
};
// A match's settings, `{ map, difficulty, mode }`: what the lobby picks, a room plays and the sim runs. One entry each:
// `ids` lists the valid picks (the first is the default), `use` makes one the current pick, `saveKey` is where the
// lobby saves it in localStorage. A new setting needs only an entry here and its button in LobbyScene.actionRow.
CONFIG.matchSettings = {
  map: { ids: () => MAPS.map(m => m.id), use: (id) => CONFIG.useMap(id) },
  // CONFIG.diff is the difficulty's def, which WaveManager reads.
  difficulty: { ids: () => Object.keys(CONFIG.difficulty), use: (id) => { CONFIG.difficultyId = id; CONFIG.diff = CONFIG.difficulty[id]; }, saveKey: 'cd_difficulty' },
  // CONFIG.mode is the game mode's def.
  mode: { ids: () => Object.keys(CONFIG.modes), use: (id) => { CONFIG.mode = CONFIG.modes[id]; }, saveKey: 'cd_mode' },
};
CONFIG.isMatchPick = (field, id) => CONFIG.matchSettings[field].ids().includes(id);
CONFIG.defaultMatch = () => Object.fromEntries(Object.entries(CONFIG.matchSettings).map(([field, s]) => [field, s.ids()[0]]));
// GameScene.init applies the match; a missing field keeps the current pick, so RESTART and Retry replay it, and an
// unknown one picks the default.
CONFIG.useMatch = (match) => {
  if (!match) return;
  const first = CONFIG.defaultMatch();
  for (const field in first) if (match[field]) CONFIG.matchSettings[field].use(CONFIG.isMatchPick(field, match[field]) ? match[field] : first[field]);
};
CONFIG.useMatch(CONFIG.defaultMatch());
// Display depth of something standing at ground y: inside the 20..21 sort band, above ground effects (< 20) and
// below overlays (particles, rings, indicators, hp bars, numbers: 29+).
CONFIG.depthY = (y) => 20 + y / CONFIG.WORLD_H;
