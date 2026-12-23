// Renders the allied defences' 3D models into the sprite atlases the game plays (atlas.mjs).
// Usage: node tools/models/render-defense.mjs [model ...]     (default: all of DEFENSES; several runs can go in parallel)
// Reads assets/models/<model>.glb (tools/models/build-<model>-model.mjs). Outputs:
//   - src/<model>-skin.js               (sets SPRITES.structures.<key>, played by src/entities/StructureSprite.js; for a lane mech
//                                        SPRITES.kaijus.<key>, played by src/entities/KaijuSprite.js)
//   - assets/models/<model>-sheet.png   (the atlas)

import { renderAtlas, loop } from './atlas.mjs';

const FRONT = [{ yaw: 0 }];
// A structure always shows its front, and only its `turret` joint aims: one view per eighth of a turn, in the order of SpriteBank.DIR8 (E, SE,
// S...). The wreck is drawn once: the first fireball hides the turret's snap to the front.
const AIMED = Array.from({ length: 8 }, (_, i) => ({ yaw: 0, turn: { joint: 'turret', deg: 90 - 45 * i } }));
const aims = clip => (clip === 'death' ? FRONT : AIMED);
const still = () => FRONT;

const shot = [0, 0.08, 0.17, 0.3, 0.47, 0.7];      // a structure's shot leaves at 0, and the rest is recoil and smoke
const death = [0, 0.03, 0.08, 0.15, 0.23, 0.31, 0.4, 0.5, 0.6, 0.72, 0.85, 1];
const walker = { idle: loop(8), walking: loop(12), attack: [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.58, 0.7, 0.85], death: [0, 0.08, 0.18, 0.28, 0.38, 0.5, 0.6, 0.72, 0.85, 1] };   // the blow lands at 0.5
// ppu: sheet px per model unit (1.5 per world px at CONFIG.view.structureSprite.scale). key: a structure's name in the game
// (its CONFIG.buildings type, 'laneTower' or 'keep'), or the lane mech's 'ally_' + CONFIG.allies kind.
const DEFENSES = {
  'torre-balistica':  { key: 'arrow', ppu: 22, views: aims, clips: { idle: loop(6), attack: shot, attack2: shot, death } },
  'bateria-misseis':  { key: 'cannon', ppu: 21, views: aims, clips: { idle: loop(6), attack: [0, 0.05, 0.1, 0.18, 0.28, 0.4, 0.55, 0.75], attack2: [0, 0.05, 0.1, 0.18, 0.28, 0.4, 0.55, 0.75], death } },
  'torre-criogenica': { key: 'frost', ppu: 24, views: still, clips: { idle: loop(12), attack: [0, 0.07, 0.15, 0.25, 0.38, 0.52, 0.68, 0.84], death } },
  'usina-energia':    { key: 'mine', ppu: 23, views: still, clips: { idle: loop(12), income: loop(12), death } },
  'bateria-costeira': { key: 'laneTower', ppu: 25, views: aims, clips: { idle: loop(6), attack: shot, attack2: shot, death } },
  'base-defesa':      { key: 'keep', ppu: 38, views: still, clips: { idle: loop(20), attack: [0, 0.08, 0.17, 0.3, 0.45, 0.62, 0.8], death: [0, 0.04, 0.09, 0.15, 0.21, 0.28, 0.35, 0.42, 0.5, 0.58, 0.67, 0.77, 0.88, 1] } },
  'mech-patrulha':    { group: 'kaijus', key: 'ally_soldier', ppu: 13, clips: walker },
  'mech-artilheiro':  { group: 'kaijus', key: 'ally_archer', ppu: 13, clips: walker },
  'mini-torreta':     { group: 'kaijus', key: 'mini_torreta', ppu: 16, clips: walker },
};

const models = process.argv.slice(2);
for (const m of models.length ? models : Object.keys(DEFENSES)) {
  if (!DEFENSES[m]) throw new Error(`no defence "${m}" (has: ${Object.keys(DEFENSES).join(', ')})`);
  await renderAtlas(m, { group: 'structures', script: 'render-defense.mjs', ...DEFENSES[m] });
}
