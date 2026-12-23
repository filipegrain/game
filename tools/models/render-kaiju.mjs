// Renders the Kaijus' 3D models into the sprite atlases the game plays (src/entities/KaijuSprite.js).
// Usage: node tools/models/render-kaiju.mjs [model ...]     (default: all of KAIJUS; several runs can go in parallel)
// Reads assets/models/<model>.glb (tools/models/build-<model>-model.mjs). Outputs:
//   - src/<model>-skin.js               (sets SPRITES.kaijus.<key>: the embedded atlas and where each frame is in it)
//   - assets/models/<model>-sheet.png   (the atlas)
// Kaijus are long, winged and tailed, so their frames are cut and packed (atlas.mjs) instead of laid out in a grid of cells.

import { renderAtlas, loop, shot } from './atlas.mjs';
import { SPECIAL, DYING } from './tyrant-rig.mjs';

const seconds = (length, ts) => ts.map(t => t / length);
const death = shot(0.5, 6, 7);
// ppu: sheet px per model unit (1.5 per world px at CONFIG.view.kaijuSprite.scale). hide: joints the game draws itself (its beams follow the
// real aim). key: the name in SPRITES.kaijus, for a regular Kaiju its CONFIG.enemies type (default: the model's name). clips: { name in the game: moments } or { name: [clip in the model, moments] }; the first is the still for the wiki.
const KAIJUS = {
  warlord:      { ppu: 33, clips: { idle: loop(8), walking: loop(12), attack: shot(0.5, 6, 6), special: shot(2 / 3, 8, 6), death } },
  necromancer:  { ppu: 33, clips: { idle: loop(10), walking: loop(12), attack: shot(0.5, 6, 6), special: shot(0.66, 8, 6), death } },
  stormcaller:  { ppu: 31, clips: { fly: loop(12), attack: ['airattack', shot(0.5, 6, 6)], special: ['airspecial', shot(0.42, 5, 11)], death } },
  ravager:      { ppu: 29, clips: { idle: loop(8), walking: loop(12), attack: shot(0.5, 7, 6), special: loop(10), death } },
  siegebreaker: { ppu: 31, hide: ['blast'], clips: { idle: loop(8), walking: loop(12), attack: shot(0.5, 6, 6), special: shot(0.62, 8, 7), death } },
  // The final boss's look in the game. Moments in seconds of the clip.
  'agora-fudeo': { key: 'tyrant', ppu: 42, hide: { special: ['breath'] }, clips: { idle: loop(8), walking: loop(12), attack: shot(0.5, 8, 5),
    special: seconds(SPECIAL.length, [0, 0.35, 0.65, 0.9, 1.1, 1.25, 1.4, 1.5, 1.54, SPECIAL.breath, 1.64, 1.71, 1.79, 1.88, 1.97, 2.06, 2.2, SPECIAL.length]),
    death: seconds(DYING, [0, 0.06, 0.3, 0.57, 0.78, 0.97, 1.15, 1.3, 1.37, 1.45, 1.6, 1.8, 1.97, 2.2, 2.5, 2.7, 3, DYING]) } },
  // Regular Kaijus: every blow lands at 0.5; the death moments are the poses that read (peak, landing, lying still).
  rastejante:         { key: 'grunt', ppu: 15.5, clips: { idle: loop(8), walking: loop(12), attack: [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.58, 0.7, 0.85], death: [0, 0.08, 0.19, 0.28, 0.33, 0.39, 0.44, 0.5, 0.57, 0.69, 0.78, 1] } },
  celeris:            { key: 'runner', ppu: 15.5, clips: { idle: loop(8), walking: loop(12), attack: [0, 0.1, 0.2, 0.32, 0.42, 0.5, 0.6, 0.72, 0.86], death: [0, 0.09, 0.2, 0.3, 0.42, 0.5, 0.62, 0.76, 1] } },
  couracado:          { key: 'brute', ppu: 20, clips: { idle: loop(8), walking: loop(12), attack: [0, 0.1, 0.2, 0.3, 0.41, 0.5, 0.62, 0.74, 0.87], death: [0, 0.12, 0.24, 0.36, 0.5, 0.57, 0.7, 1] } },
  'acido-spitter':    { key: 'archer', ppu: 17, clips: { idle: loop(8), walking: loop(12), attack: [0, 0.11, 0.22, 0.34, 0.42, 0.5, 0.62, 0.74, 0.87], death: [0, 0.08, 0.2, 0.33, 0.42, 0.5, 0.57, 0.76, 1] } },
  demolidor:          { key: 'sapper', ppu: 17.5, clips: { idle: loop(8), walking: loop(12), attack: [0, 0.1, 0.2, 0.3, 0.39, 0.5, 0.6, 0.73, 0.87], death: [0, 0.12, 0.25, 0.38, 0.5, 0.62, 0.8, 1] } },
  simbionte:          { key: 'shaman', ppu: 20, clips: { idle: loop(8), walking: loop(12), attack: [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.73, 0.87], special: [0, 0.12, 0.22, 0.32, 0.41, 0.5, 0.66, 0.78, 0.9], death: [0, 0.11, 0.18, 0.33, 0.44, 0.56, 0.67, 1] } },
  'portador-dourado': { key: 'carrier', ppu: 20, clips: { idle: [0, 0.11, 0.22, 0.34, 0.46, 0.58, 0.7, 0.85], walking: loop(14), death: [0, 0.12, 0.21, 0.3, 0.4, 0.5, 0.57, 0.64, 1] } },
  tenente:            { ppu: 30, clips: { idle: loop(8), walking: loop(12), attack: [0, 0.1, 0.2, 0.29, 0.38, 0.44, 0.5, 0.58, 0.7, 0.85], death: [0, 0.075, 0.2, 0.35, 0.45, 0.525, 0.575, 0.65, 0.8, 1] } },
};

const models = process.argv.slice(2);
for (const m of models.length ? models : Object.keys(KAIJUS)) {
  if (!KAIJUS[m]) throw new Error(`no Kaiju "${m}" (has: ${Object.keys(KAIJUS).join(', ')})`);
  await renderAtlas(m, { ...KAIJUS[m], group: 'kaijus', script: 'render-kaiju.mjs' });
}
