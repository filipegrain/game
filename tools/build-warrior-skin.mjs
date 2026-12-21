// Builds the transparent animated Warrior Mech ("Cangaceiro de Ferro") skin from raw magenta-keyed spritesheets.
// Usage: node tools/build-warrior-skin.mjs <inputDir>
// Outputs:
//   - assets/warrior-skin/<name>.png (transparent 15-frame strips, 240x160 per cell)
//   - assets/warrior-skin/warrior-atlas.png (3600x1920, 15 cols x 12 rows)
//   - assets/warrior-skin/preview.png (visual inspection sample on checkerboard)
//   - src/warrior-skin.js (overrides SPRITES.heroes.warrior with the embedded atlas)

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildHeroSkin } from './skin-builder.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// Row order in the 15x12 atlas: row 0 = idle-south so frame 0 stays the front-facing idle still.
const ROWS = [
  { anim: 'idle',    dir: 'south', file: 'idle-south.png' },
  { anim: 'idle',    dir: 'east',  file: 'idle-east.png' },
  { anim: 'idle',    dir: 'north', file: 'idle-north.png' },
  { anim: 'walking', dir: 'south', file: 'walking-south.png' },
  { anim: 'walking', dir: 'east',  file: 'walking-east.png' },
  { anim: 'walking', dir: 'north', file: 'walking-north.png' },
  { anim: 'attack',  dir: 'south', file: 'attack-south.png' },
  { anim: 'attack',  dir: 'east',  file: 'attack-east.png' },
  { anim: 'attack',  dir: 'north', file: 'attack-north.png' },
  { anim: 'fly',     dir: 'south', file: 'fly-south.png' },
  { anim: 'fly',     dir: 'east',  file: 'fly-east.png' },
  { anim: 'fly',     dir: 'north', file: 'fly-north.png' },
];

buildHeroSkin({
  root: ROOT,
  heroKey: 'warrior',
  scriptName: 'build-warrior-skin.mjs',
  inputDir: process.argv[2],
  rows: ROWS,
  // Blue armor pixels
  isArmorPixel: (r, _g, b) => b > r + 20 && b > 60 && r < 140,
  defaultFootY: 308,
  // For fly-south, the mech leans forward so feet look slightly higher; keep consistent center.
  adjustFootY: (row, footY) => (row.anim === 'fly' && row.dir === 'south' ? footY + 14 : footY),
});
