// SpriteBank: every embedded sheet as a Phaser texture. Hero sheets come from src/sprites.js (assets/sprites/*.aseprite
// via tools/ase2sprites.mjs); the world's unit sheets and structure/tree/rock stills from src/world-sprites.js
// (tools/world3d/build.mjs). main.js waits for the images before booting; the bank also gives each sheet's tag timings
// and facings.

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
    for (const k in SPRITES.projectiles) add(SpriteBank.projKey(k), SPRITES.projectiles[k]);
    for (const k in WORLD_SPRITES.units) add(SpriteBank.unitKey(k), WORLD_SPRITES.units[k]);
    for (const k in WORLD_SPRITES.props) add(SpriteBank.propKey(k), WORLD_SPRITES.props[k]);
    return Promise.all(all);
  },

  heroKey(hero) { return 'hero_' + hero; },
  unitKey(name) { return 'unit_' + name; },   // WORLD_SPRITES.units: enemies, bosses, creeps (ally_<kind>)
  propKey(name) { return 'prop_' + name; },   // WORLD_SPRITES.props: structures, trees, rocks

  // CONFIG.view.heroSprite with the hero's own overrides (heroSprite.sheets[hero]) applied.
  view(hero) { const V = CONFIG.view.heroSprite; return { ...V, ...V.sheets[hero] }; },

  // [first, last] frame of `tag`, or undefined. A directional sheet (`dirs`: tags named `<tag>_<dir>`) takes
  // facing index `dir` (0 = dirs[0]); every facing has the same frame count and timing.
  range(hero, tag, dir = 0) {
    const s = SPRITES.heroes[hero];
    return s.tags[s.dirs ? tag + '_' + s.dirs[dir] : tag];
  },

  // Facing index of a directional sheet nearest to `angle` (radians, screen y down): dirs[k] faces k·360°/n from
  // East (tools/sprite-dirs.mjs). 0 for a sheet without facings.
  facing(hero, angle) { return this.facingOf(SPRITES.heroes[hero], angle); },
  facingOf(sheet, angle) {
    const n = sheet.dirs ? sheet.dirs.length : 0;
    return n ? ((Math.round(angle / (2 * Math.PI / n)) % n) + n) % n : 0;
  },
  projKey(name) { return 'proj_' + name; },

  // Registers the sheets with a scene's texture manager (shared by all scenes): pixel-crisp (nearest filtering),
  // except hero sheets whose view sets `smooth` (linear filtering).
  install(scene) {
    const tm = scene.textures, F = Phaser.Textures.FilterMode;
    const sheet = (key, s, smooth) => {
      if (tm.exists(key) || !this.images[key] || !this.images[key].complete) return;
      tm.addSpriteSheet(key, this.images[key], { frameWidth: s.frameW, frameHeight: s.frameH });
      tm.get(key).setFilter(smooth ? F.LINEAR : F.NEAREST);
    };
    for (const k in SPRITES.heroes) sheet(this.heroKey(k), SPRITES.heroes[k], this.view(k).smooth);
    for (const k in SPRITES.projectiles) sheet(this.projKey(k), SPRITES.projectiles[k], false);
    for (const k in WORLD_SPRITES.units) sheet(this.unitKey(k), WORLD_SPRITES.units[k], true);
    for (const k in WORLD_SPRITES.props) {
      const key = this.propKey(k);
      if (tm.exists(key) || !this.images[key] || !this.images[key].complete) continue;
      tm.addImage(key, this.images[key]);
      tm.get(key).setFilter(F.LINEAR);
    }
  },

  // Phaser animations for the menu, which has no pause or sim: one per hero tag, facing the camera (south) on a
  // directional sheet, at the tag's average frame time. `loop` false plays it once (then a chained anim takes over).
  menuAnimKey(hero, tag, loop = true) { return this.heroKey(hero) + '_' + tag + (loop ? '' : '_once'); },
  menuAnim(scene, hero, tag, loop = true) {
    const key = this.menuAnimKey(hero, tag, loop);
    if (!scene.anims.exists(key)) {
      const [a, b] = this.range(hero, tag, this.facing(hero, Math.PI / 2));
      const frames = [];
      for (let i = a; i <= b; i++) frames.push({ key: this.heroKey(hero), frame: i });
      scene.anims.create({ key, frames, frameRate: frames.length / this.tagLength(hero, tag), repeat: loop ? -1 : 0 });
    }
    return key;
  },

  // Total length of a tag in seconds.
  tagLength(hero, tag) {
    const s = SPRITES.heroes[hero], [a, b] = this.range(hero, tag);
    let ms = 0;
    for (let i = a; i <= b; i++) ms += s.durations[i];
    return ms / 1000;
  },

  // A basic attack's timing, shared by Hero (when the hit lands) and HeroSprite (how the frames play), so the hit,
  // arrow or fireball comes out on the attack tag's impact frame (the hero view's `impactFrame`). The tag is
  // squeezed into attackFit of the interval; the frames before impact are squeezed further to fit `cap` s.
  // Reads only SPRITES data, so the sim (no HeroSprite) gets the same wind-up.
  attackTiming(hero, interval, cap) {
    const s = SPRITES.heroes[hero], [a] = this.range(hero, 'attack'), V = this.view(hero);
    let lead = 0;
    for (let i = a; i < a + V.impactFrame; i++) lead += s.durations[i];
    lead /= 1000;
    const nat = this.tagLength(hero, 'attack'), fit = interval * V.attackFit, k = Math.min(1, fit / nat);
    const windup = Math.min(lead * k, cap);
    return { windup, len: windup + Math.max(0.05, Math.min(nat - lead, fit - windup)), lead, nat };
  },
};
