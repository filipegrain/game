// Builds the transparent animated Mage Mech ("Chumbo Grosso") skin from raw magenta-keyed spritesheets.
// Usage: node tools/build-mage-skin.mjs <inputDir>
// Outputs:
//   - assets/mage-skin/<name>.png (transparent 15-frame strips, 240x160 per cell)
//   - assets/mage-skin/mage-atlas.png (3600x2080, 15 cols x 13 rows)
//   - assets/mage-skin/preview.png (visual inspection sample on checkerboard)
//   - src/mage-skin.js (overrides SPRITES.heroes.mage with the embedded atlas)

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildHeroSkin } from './skin-builder.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// Row order in the 15x13 atlas: row 0 = idle-south so frame 0 stays the front-facing idle still.
const ROWS = [
  { anim: 'idle',    dir: 'south', file: 'idle-south.png' },
  { anim: 'idle',    dir: 'east',  file: 'idle-east.png' },
  { anim: 'idle',    dir: 'north', file: 'idle-north.png' },
  { anim: 'walking', dir: 'south', file: 'walk-south.png' },
  { anim: 'walking', dir: 'east',  file: 'walk-east.png' },
  { anim: 'walking', dir: 'north', file: 'walk-north.png' },
  { anim: 'attack',  dir: 'south', file: 'attack-south.png' },
  { anim: 'attack',  dir: 'east',  file: 'attack-east.png' },
  { anim: 'attack',  dir: 'north', file: 'attack-north.png' },
  { anim: 'fly',     dir: 'south', file: 'fly-south.png' },
  { anim: 'fly',     dir: 'east',  file: 'fly-east.png' },
  { anim: 'fly',     dir: 'north', file: 'fly-north.png' },
  { anim: 'special', dir: 'east',  file: 'special-east.png' },
];

buildHeroSkin({
  root: ROOT,
  heroKey: 'mage',
  scriptName: 'build-mage-skin.mjs',
  inputDir: process.argv[2],
  rows: ROWS,
  // Olive-green armor pixels: G > R and G > B + 15
  isArmorPixel: (r, g, b) => g > r + 6 && g > b + 15 && g > 50 && r < 145,
  defaultFootY: 295,
});
