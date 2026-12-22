// SpriteBank: every embedded sprite as a Phaser texture (static 2D pixel art with NEAREST filtering).
// Hero, Kaiju and structure textures (and the lane mechs') come from src/<name>-skin.js (rendered from the 3D models by tools/models/render-*.mjs), projectile and
// effect textures from src/sprites.js, unit textures and prop images (stamped by Terrain, no texture) from src/world-sprites.js (both from tools/pixelart/build.mjs).

const SpriteBank = {
  images: {},   // texture key -> HTMLImageElement

  // Decodes every embedded sheet; main.js boots the game when this resolves.
  preload() {
    const all = [];
    const add = (key, s) => {
      const img = new Image();
      img.src = s.src;
      this.images[key] = img;
      all.push(img.decode().catch(err => console.error('[sprites] could not decode', key, err)));
    };
    for (const k in SPRITES.heroes) add(SpriteBank.heroKey(k), SPRITES.heroes[k]);
    for (const k in SPRITES.kaijus) add(SpriteBank.kaijuKey(k), SPRITES.kaijus[k]);
    for (const k in SPRITES.structures) add(SpriteBank.structureKey(k), SPRITES.structures[k]);
    for (const k in SPRITES.projectiles) add(SpriteBank.projKey(k), SPRITES.projectiles[k]);
    for (const k in SPRITES.fx) add(SpriteBank.fxKey(k), SPRITES.fx[k]);
    for (const k in WORLD_SPRITES.units) add(SpriteBank.unitKey(k), WORLD_SPRITES.units[k]);
    for (const k in WORLD_SPRITES.props) add(SpriteBank.propKey(k), WORLD_SPRITES.props[k]);
    return Promise.all(all);
  },

  heroKey(hero) { return 'hero_' + hero; },
  kaijuKey(name) { return 'kaiju_' + name; },
  structureKey(name) { return 'structure_' + name; },
  unitKey(name) { return 'unit_' + name; },
  propKey(name) { return 'prop_' + name; },
  projKey(name) { return 'proj_' + name; },
  fxKey(name) { return 'fx_' + name; },

  // CONFIG.view.heroSprite with the hero's own overrides (heroSprite.sheets[hero]) applied.
  view(hero) { const V = CONFIG.view.heroSprite; return { ...V, ...V.sheets[hero] }; },

  // Anchors a hero sprite at the feet, where the sheet says they are.
  anchorHero(img, hero) { const s = SPRITES.heroes[hero]; return img.setOrigin(s.ox / s.frameW, s.oy / s.frameH); },

  // 8-direction compass lookup: 5 master rows (0=S, 1=SE, 2=E, 3=NE, 4=N) + flipX for SW/W/NW.
  DIR8: [
    { row: 2, flip: false }, // 0: E
    { row: 1, flip: false }, // 1: SE
    { row: 0, flip: false }, // 2: S
    { row: 1, flip: true },  // 3: SW
    { row: 2, flip: true },  // 4: W
    { row: 3, flip: true },  // 5: NW
    { row: 4, flip: false }, // 6: N
    { row: 3, flip: false }, // 7: NE
  ],
  octant(facing) { return ((Math.round(facing / (Math.PI / 4)) % 8) + 8) % 8; },
  dir8(facing) { return this.DIR8[this.octant(facing)]; },

  // Shared horizontal flip with dead-zone, facing dispatch and death tilt for UnitSprite; speed tracking for HeroSprite too.
  flipFor(facing, current, deadZone) {
    const c = Math.cos(facing);
    if (c > deadZone) return false;
    if (c < -deadZone) return true;
    return current;
  },
  syncFacing(sprite, facing, deadZone) {
    if (sprite.rows >= 5) {
      const d = this.dir8(facing);
      sprite.dirRow = d.row;
      sprite.flip = d.flip;
    } else {
      sprite.flip = this.flipFor(facing, sprite.flip, deadZone);
    }
  },
  // Cardinal + horizontal flip lookup for hero sheets (returns 'east', 'south', or 'north').
  cardinalFacing(sprite, facing, bias) {
    const cos = Math.cos(facing), sin = Math.sin(facing);
    if (Math.abs(cos) >= Math.abs(sin) * bias) {
      sprite.flip = cos < 0;
      return 'east';
    }
    sprite.flip = false;
    return sin > 0 ? 'south' : 'north';
  },
  trackSpeed(sprite, unit, dt) {
    const dx = unit.x - sprite.lastX, dy = unit.y - sprite.lastY;
    const stepSp = dt > 0.0001 ? Math.hypot(dx, dy) / dt : 0;
    sprite.moveSpeed = Math.max(Math.hypot(unit.vx || 0, unit.vy || 0), stepSp);
    sprite.lastX = unit.x;
    sprite.lastY = unit.y;
  },
  deathAngle(flip, angle) { return flip ? -angle : angle; },

  // Registers all textures with NEAREST filtering for crisp pixel art.
  install(scene) {
    const tm = scene.textures, F = Phaser.Textures.FilterMode;
    const sheet = (key, s) => {
      if (tm.exists(key) || !this.images[key] || !this.images[key].complete) return;
      tm.addSpriteSheet(key, this.images[key], { frameWidth: s.frameW, frameHeight: s.frameH });
      tm.get(key).setFilter(F.NEAREST);
    };
    for (const k in SPRITES.heroes) sheet(this.heroKey(k), SPRITES.heroes[k]);
    // Kaiju and structure frames are cut to their pixels: the trim puts each back in place on its uncut picture.
    const atlas = (key, s) => {
      const img = this.images[key], frames = {};
      if (tm.exists(key) || !img || !img.complete) return;
      for (const [name, [x, y, w, h, left, top]] of Object.entries(s.frames)) {
        frames[name] = { frame: { x, y, w, h }, trimmed: true, sourceSize: { w: s.frameW, h: s.frameH }, spriteSourceSize: { x: s.ox + left, y: s.oy + top, w, h } };
      }
      tm.addAtlasJSONHash(key, img, { frames });
      tm.get(key).setFilter(F.NEAREST);
    };
    for (const k in SPRITES.kaijus) atlas(this.kaijuKey(k), SPRITES.kaijus[k]);
    for (const k in SPRITES.structures) atlas(this.structureKey(k), SPRITES.structures[k]);
    for (const k in SPRITES.projectiles) sheet(this.projKey(k), SPRITES.projectiles[k]);
    for (const k in SPRITES.fx) sheet(this.fxKey(k), SPRITES.fx[k]);
    for (const k in WORLD_SPRITES.units) sheet(this.unitKey(k), WORLD_SPRITES.units[k]);
  },

  // Registers (once) and returns the south-facing idle Phaser animation key for `hero`, or null if unavailable.
  idleAnim(scene, hero) {
    const texKey = this.heroKey(hero), sheet = SPRITES.heroes[hero];
    if (!sheet || !scene.textures.exists(texKey)) return null;
    const animKey = texKey + '_idle';
    if (!scene.anims.exists(animKey)) {
      const start = sheet.anims.idle.south * sheet.cols;
      scene.anims.create({
        key: animKey,
        frames: scene.anims.generateFrameNumbers(texKey, { start, end: start + sheet.cols - 1 }),
        frameRate: this.view(hero).idleHz,
        repeat: -1,
      });
    }
    return animKey;
  },

  // The same for a Kaiju's resting loop (idle, or fly for one that never lands).
  kaijuIdleAnim(scene, name) {
    const key = this.kaijuKey(name), animKey = key + '_idle', clip = KaijuSprite.rest(SPRITES.kaijus[name]);
    if (!scene.anims.exists(animKey)) {
      scene.anims.create({ key: animKey, frames: this.kaijuFrames(name, clip).map(frame => ({ key, frame })), duration: KaijuSprite.view(name).len[clip] * 1000, repeat: -1 });
    }
    return animKey;
  },
  // The south-facing frame names of a Kaiju's clip.
  kaijuFrames(name, clip) { return SPRITES.kaijus[name].clips[clip].map((_, i) => `${clip}_0_${i}`); },

  // The same for a structure's idle, a turret's facing south.
  structureIdleAnim(scene, name) {
    const key = this.structureKey(name), animKey = key + '_idle';
    if (!scene.anims.exists(animKey)) {
      scene.anims.create({ key: animKey, frames: this.structureFrames(name).map(frame => ({ key, frame })), duration: StructureSprite.view(name).len.idle * 1000, repeat: -1 });
    }
    return animKey;
  },
  structureFrames(name) { const s = SPRITES.structures[name], row = StructureSprite.aims(s) ? 2 : 0; return s.clips.idle.map((_, i) => `idle_${row}_${i}`); },

  // Attack timing shared by Hero wind-up logic and simulation.
  attackTiming(hero, interval, cap) {
    const V = this.view(hero);
    const windup = Math.max(V.windupMin, Math.min(cap, interval * V.windupShare));
    const len = Math.max(V.attackMinLen, Math.min(interval * V.attackFit, windup + V.attackFollow));
    return { windup, len, lead: windup, nat: len };
  },
};
