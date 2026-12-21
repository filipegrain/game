// Procedural 2D/2.5D chunky retro pixel-art sprite builder for Litoral Defense.
// Zero external dependencies; emits base64 PNG data URIs into src/sprites.js and src/world-sprites.js.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PixelCanvas, OUTLINE, toDataUri, computeCellHeight, writePreviewSheet, buildSheet } from './canvas.mjs';
import { buildHeroMechs, buildAllyMechs } from './mechs.mjs';
import { buildKaijus } from './kaijus.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const PREVIEW = process.argv.includes('--preview');

// ---------------------------------------------------------------------------
// 2 Hero Projectiles (8x8 -> 16x16)
// ---------------------------------------------------------------------------
function drawProjArrow() {
  const g = new PixelCanvas(8, 8);
  g.hline(1, 5, 3, '#22d3ee');
  g.hline(1, 5, 4, '#06b6d4');
  g.px(1, 2, '#fde047'); g.px(1, 5, '#fde047');
  g.rect(5, 3, 2, 2, '#fef08a');
  g.px(6, 3, '#ffffff');
  g.outline(OUTLINE);
  const { W, H, buf } = g.upscale(2);
  return { frameW: 16, frameH: 16, frames: 1, ms: 100, src: toDataUri(W, H, buf) };
}

function drawProjFireball() {
  const g = new PixelCanvas(8, 8);
  g.ellipse(3.5, 3.5, 2.4, 2.4, '#7c3aed');
  g.ellipse(3.5, 3.5, 1.6, 1.6, '#22d3ee');
  g.rect(3, 3, 2, 2, '#ecfeff');
  g.outline(OUTLINE);
  const { W, H, buf } = g.upscale(2);
  return { frameW: 16, frameH: 16, frames: 1, ms: 100, src: toDataUri(W, H, buf) };
}

// ---------------------------------------------------------------------------
// Mech Death Explosion FX (10 frames, 48x48 -> 96x96)
// ---------------------------------------------------------------------------
function drawExplosionFrame(g, f) {
  const cx = 24, cy = 25;
  // Deterministic puffs arranged radially around center
  const puffs = [
    [0, -1, 1.0], [0.85, -0.55, 0.9], [0.95, 0.35, 0.85], [0.45, 0.9, 0.8],
    [-0.5, 0.85, 0.85], [-0.95, 0.25, 0.9], [-0.8, -0.6, 0.95], [0.2, -0.35, 0.75],
    [-0.25, 0.3, 0.75],
  ];
  const sparks = [
    [1.0, -0.7], [-0.95, -0.8], [0.8, 0.85], [-0.85, 0.75],
    [0.15, -1.1], [-0.25, 1.05], [1.15, 0.1], [-1.1, -0.15],
  ];

  if (f === 0) {
    // Reactor overload flash + starburst rays
    for (const [dx, dy] of sparks) g.line(cx, cy, cx + dx * 13, cy + dy * 13, '#67e8f9');
    g.ellipse(cx, cy, 8, 7, '#facc15');
    g.ellipse(cx, cy, 5.5, 5, '#fef9c3');
    g.ellipse(cx, cy, 3, 3, '#ffffff');
    return;
  }

  if (f === 1) {
    // Expanding plasma-fire core
    for (const [dx, dy] of sparks) g.line(cx, cy, cx + dx * 17, cy + dy * 16, '#fb923c');
    g.ellipse(cx, cy, 13, 12, '#ea580c');
    g.ellipse(cx, cy - 1, 10, 9, '#facc15');
    g.ellipse(cx, cy - 1, 6, 5.5, '#fef08a');
    g.ellipse(cx, cy - 1, 3.5, 3, '#ecfeff');
    return;
  }

  if (f <= 3) {
    // Peak chunky multi-lobe fireball
    const spread = f === 2 ? 7.5 : 10.5;
    const rad = f === 2 ? 7.5 : 8.5;
    for (const [dx, dy, s] of puffs) {
      g.ellipse(cx + dx * spread, cy + dy * spread * 0.88, rad * s, rad * s * 0.9, '#b91c1c');
    }
    for (const [dx, dy, s] of puffs) {
      g.ellipse(cx + dx * (spread * 0.75), cy + dy * (spread * 0.65) - 1, rad * s * 0.78, rad * s * 0.72, '#f97316');
    }
    g.ellipse(cx, cy - 1, f === 2 ? 10 : 8.5, f === 2 ? 9 : 7.5, '#facc15');
    if (f === 2) g.ellipse(cx, cy - 1, 5.5, 5, '#fef9c3');
    // Flying glowing shrapnel
    const sd = f === 2 ? 16 : 19;
    for (let i = 0; i < sparks.length; i++) {
      const [dx, dy] = sparks[i];
      g.rect(cx + dx * sd, cy + dy * sd * 0.9, 2, 2, i & 1 ? '#fef08a' : '#67e8f9');
    }
    return;
  }

  if (f <= 5) {
    // Fireball splitting into billowing charcoal smoke & glowing embers
    const t = f - 3; // 1 or 2
    const spread = 11.5 + t * 2.2;
    const rad = 7.8 - t * 0.7;
    const lift = t * 1.6;
    for (const [dx, dy, s] of puffs) {
      const px = cx + dx * spread, py = cy + dy * spread * 0.85 - lift;
      g.shadedEllipse(px, py, rad * s, rad * s * 0.88, '#475569', '#64748b', '#1e293b');
    }
    // Inner fire pockets shrinking
    for (let i = 0; i < 6; i++) {
      const [dx, dy, s] = puffs[i];
      const px = cx + dx * (spread * 0.68), py = cy + dy * (spread * 0.6) - lift;
      g.ellipse(px, py, (rad - t * 1.4) * s * 0.65, (rad - t * 1.4) * s * 0.6, '#ea580c');
      if (f === 4) g.ellipse(px, py - 1, 2.5 * s, 2.2 * s, '#facc15');
    }
    const sd = 20 + t * 2;
    for (let i = 0; i < sparks.length; i++) {
      const [dx, dy] = sparks[i];
      g.px(cx + dx * sd, cy + dy * sd * 0.85 - lift, i & 1 ? '#fb923c' : '#fde047');
    }
    return;
  }

  // Frames 6..9: hollowing smoke ring drifting up and dissipating
  const t = f - 5; // 1..4
  const spread = 14 + t * 1.2;
  const rad = Math.max(1.2, 6.2 - t * 1.35);
  const lift = 2.2 + t * 1.1;
  const n = f >= 8 ? 6 : puffs.length;
  for (let i = 0; i < n; i++) {
    const [dx, dy, s] = puffs[i];
    const px = cx + dx * spread, py = cy + dy * spread * 0.82 - lift;
    const r = rad * s;
    if (r >= 2.2) g.shadedEllipse(px, py, r, r * 0.88, '#475569', '#64748b', '#334155');
    else g.ellipse(px, py, r, r * 0.88, '#475569');
    if (f === 6 && (i & 1)) g.px(px, py, '#f97316');
  }
}

function drawExplosion() {
  return buildSheet({
    cols: 10, rows: 1, cellW: 48, cellH: 48, upscale: 2, ox: 48, oy: 48, outlineMaxY: 46,
    drawCell: (g, _r, col) => drawExplosionFrame(g, col),
  });
}

// ---------------------------------------------------------------------------
// World Props (half size -> upscaled 2x, scale: 1)
// ---------------------------------------------------------------------------
function makeProp(hw, hh, ox, oy, drawFn) {
  const g = new PixelCanvas(hw, hh);
  drawFn(g);
  g.outline(OUTLINE);
  const { W, H, buf } = g.upscale(2);
  return {
    w: W, h: H, ox, oy,
    height: computeCellHeight(W, H, buf, oy),
    scale: 1,
    ppu: 24,
    src: toDataUri(W, H, buf),
  };
}

function drawKeep(g) {
  // 80x80 -> 160x160, ox=80, oy=128
  const conc = '#64748b', concDk = '#334155', concHi = '#94a3b8';
  const haz = '#eab308', hazDk = '#1e293b', blue = '#0ea5e9', cyan = '#67e8f9';
  g.bevelRect(10, 44, 60, 20, concDk, conc, '#1e293b');
  g.bevelRect(12, 42, 56, 18, conc, concHi, concDk);
  // Left & right hangar wings
  g.bevelRect(14, 28, 18, 22, conc, concHi, concDk);
  g.bevelRect(48, 28, 18, 22, conc, concHi, concDk);
  g.rect(16, 26, 14, 4, concHi);
  g.rect(50, 26, 14, 4, concHi);
  // Hangar doors
  g.rect(18, 40, 10, 14, hazDk);
  g.rect(52, 40, 10, 14, hazDk);
  // Central command bunker
  g.bevelRect(28, 22, 24, 34, conc, concHi, concDk);
  // Glowing cyan geodesic reactor dome
  g.shadedEllipse(40, 21, 10, 7, blue, cyan, '#0369a1');
  g.ellipse(40, 20, 6, 4, cyan);
  g.hline(36, 44, 18, '#ecfeff');
  g.rect(38, 19, 4, 2, '#ecfeff');
  // Radar tower on right wing
  g.rect(56, 10, 4, 18, concDk);
  g.rect(52, 8, 12, 3, concHi);
  g.px(58, 6, cyan);
  // Main central bay gate + hazard stripes
  g.rect(33, 44, 14, 14, hazDk);
  g.hline(35, 44, 46, cyan);
  for (let x = 14; x < 66; x += 4) {
    g.rect(x, 59, 2, 2, haz);
    g.rect(x + 2, 59, 2, 2, hazDk);
  }
}

function drawLaneTower(g) {
  // 32x40 -> 64x80, ox=32, oy=66
  g.bevelRect(8, 22, 16, 11, '#475569', '#64748b', '#1e293b');
  g.bevelRect(10, 12, 12, 16, '#64748b', '#94a3b8', '#334155');
  g.rect(11, 13, 10, 4, '#94a3b8');
  g.bevelRect(9, 7, 14, 6, '#334155', '#475569', '#1e293b');
  g.hline(4, 9, 9, '#cbd5e1');
  g.hline(4, 9, 11, '#cbd5e1');
  g.rect(14, 4, 4, 3, '#0ea5e9');
  g.rect(15, 4, 2, 2, '#67e8f9');
  for (let x = 9; x < 23; x += 4) {
    g.rect(x, 30, 2, 2, '#eab308');
    g.rect(x + 2, 30, 2, 2, '#1e293b');
  }
}

function drawAutocannon(g) {
  // 32x32 -> 64x64, ox=32, oy=52
  g.bevelRect(9, 17, 14, 9, '#475569', '#64748b', '#1e293b');
  g.bevelRect(11, 13, 10, 6, '#cbd5e1', '#e2e8f0', '#64748b');
  g.bevelRect(10, 9, 12, 5, '#e2e8f0', '#f8fafc', '#94a3b8');
  g.hline(19, 28, 10, '#64748b');
  g.hline(19, 28, 12, '#64748b');
  g.px(28, 10, '#fef08a'); g.px(28, 12, '#fef08a');
  g.rect(13, 10, 3, 2, '#38bdf8');
}

function drawMissileBattery(g) {
  // 32x32 -> 64x64, ox=32, oy=52
  g.bevelRect(8, 17, 16, 9, '#334155', '#475569', '#1e293b');
  g.bevelRect(10, 12, 12, 7, '#475569', '#64748b', '#334155');
  g.bevelRect(8, 7, 7, 7, '#1e293b', '#334155', '#0f172a');
  g.bevelRect(17, 7, 7, 7, '#1e293b', '#334155', '#0f172a');
  g.px(10, 9, '#f97316'); g.px(12, 9, '#f97316'); g.px(10, 11, '#fb923c'); g.px(12, 11, '#fb923c');
  g.px(19, 9, '#f97316'); g.px(21, 9, '#f97316'); g.px(19, 11, '#fb923c'); g.px(21, 11, '#fb923c');
  g.hline(10, 21, 24, '#eab308');
}

function drawCryoTower(g) {
  // 32x32 -> 64x64, ox=32, oy=52
  g.bevelRect(9, 18, 14, 8, '#334155', '#475569', '#1e293b');
  g.poly([[8, 25], [11, 20], [13, 25]], '#67e8f9');
  g.poly([[19, 25], [21, 20], [24, 25]], '#67e8f9');
  g.bevelRect(11, 10, 10, 10, '#64748b', '#94a3b8', '#334155');
  g.hline(12, 19, 12, '#22d3ee');
  g.hline(12, 19, 15, '#22d3ee');
  g.poly([[12, 10], [16, 2], [20, 10]], '#06b6d4');
  g.poly([[14, 9], [16, 4], [18, 9]], '#a5f3fc');
}

function drawSolarPlant(g) {
  // 32x32 -> 64x64, ox=32, oy=52
  g.bevelRect(8, 18, 16, 8, '#475569', '#64748b', '#1e293b');
  g.bevelRect(10, 14, 12, 6, '#334155', '#475569', '#1e293b');
  g.bevelRect(5, 9, 7, 7, '#ca8a04', '#facc15', '#854d0e');
  g.rect(6, 10, 5, 5, '#facc15');
  g.bevelRect(20, 9, 7, 7, '#ca8a04', '#facc15', '#854d0e');
  g.rect(21, 10, 5, 5, '#facc15');
  g.bevelRect(13, 9, 6, 7, '#94a3b8', '#cbd5e1', '#475569');
  g.rect(15, 11, 2, 3, '#fde047');
}

function drawPalm(g, lean) {
  // 16x24 -> 32x48, ox=16, oy=44
  const tx = 8 + lean;
  for (let y = 8; y <= 21; y++) {
    const t = (y - 8) / 13;
    const x = Math.round(tx - lean * t);
    g.rect(x, y, 2, 1, y % 2 === 0 ? '#92400e' : '#78350f');
  }
  g.px(tx, 8, '#451a03'); g.px(tx + 1, 8, '#713f12');
  g.line(tx, 7, tx - 5, 5, '#16a34a'); g.line(tx - 5, 5, tx - 6, 8, '#15803d');
  g.line(tx + 1, 7, tx + 6, 5, '#16a34a'); g.line(tx + 6, 5, tx + 7, 8, '#15803d');
  g.line(tx, 6, tx - 3, 2, '#22c55e');
  g.line(tx + 1, 6, tx + 4, 2, '#22c55e');
  g.hline(tx - 2, tx + 3, 7, '#22c55e');
}

function drawBuilding(g, variant) {
  // 16x24 -> 32x48, ox=16, oy=44
  const wall = variant === 1 ? '#f5ebe0' : '#fca5a5';
  const shade = variant === 1 ? '#d5bdaf' : '#ef4444';
  const trim = variant === 1 ? '#b45309' : '#f8fafc';
  const win = variant === 1 ? '#38bdf8' : '#fde047';
  g.rect(3, 6, 10, 16, wall);
  g.rect(11, 6, 2, 16, shade);
  g.hline(3, 12, 6, trim);
  if (variant === 1) {
    g.rect(5, 3, 5, 3, '#38bdf8');
  } else {
    g.vline(8, 2, 5, '#64748b');
    g.rect(5, 4, 4, 2, '#94a3b8');
  }
  for (let y = 8; y <= 17; y += 3) {
    g.rect(5, y, 2, 2, win);
    g.rect(8, y, 2, 2, win);
  }
  g.rect(7, 19, 2, 3, '#334155');
}

function drawRocks(g, variant) {
  // 16x16 -> 32x32, ox=16, oy=28
  if (variant === 1) {
    g.ellipse(8, 10, 5, 4, '#64748b');
    g.ellipse(7, 8, 3, 2, '#94a3b8');
    g.rect(4, 11, 3, 3, '#475569');
  } else if (variant === 2) {
    g.ellipse(6, 10, 3, 3, '#64748b');
    g.ellipse(10, 10, 4, 4, '#475569');
    g.ellipse(10, 8, 2, 2, '#94a3b8');
  } else {
    g.ellipse(8, 11, 6, 3, '#475569');
    g.ellipse(8, 8, 4, 3, '#64748b');
    g.hline(6, 9, 6, '#cbd5e1');
  }
}

const PROPS = {
  keep: makeProp(80, 80, 80, 128, drawKeep),
  laneTower: makeProp(32, 40, 32, 66, drawLaneTower),
  arrow: makeProp(32, 32, 32, 52, drawAutocannon),
  cannon: makeProp(32, 32, 32, 52, drawMissileBattery),
  frost: makeProp(32, 32, 32, 52, drawCryoTower),
  mine: makeProp(32, 32, 32, 52, drawSolarPlant),
  palm1: makeProp(16, 24, 16, 44, g => drawPalm(g, 1)),
  palm2: makeProp(16, 24, 16, 44, g => drawPalm(g, -1)),
  palm3: makeProp(16, 24, 16, 44, g => drawPalm(g, 0)),
  bldg1: makeProp(16, 24, 16, 44, g => drawBuilding(g, 1)),
  bldg2: makeProp(16, 24, 16, 44, g => drawBuilding(g, 2)),
  rocks1: makeProp(16, 16, 16, 28, g => drawRocks(g, 1)),
  rocks2: makeProp(16, 16, 16, 28, g => drawRocks(g, 2)),
  rocks3: makeProp(16, 16, 16, 28, g => drawRocks(g, 3)),
};

const heroesRaw = buildHeroMechs();
const unitsRaw = { ...buildKaijus(), ...buildAllyMechs() };
const fxRaw = { explosion: drawExplosion() };

if (PREVIEW) {
  const previewPath = path.join(ROOT, '.verify/artifacts/sprite-preview.png');
  writePreviewSheet(previewPath, [
    heroesRaw.warrior, heroesRaw.mage, heroesRaw.archer,
    unitsRaw.brute, unitsRaw.necromancer, unitsRaw.stormcaller, unitsRaw.tyrant,
    fxRaw.explosion,
  ]);
  console.log('Generated preview:', previewPath);
}

function stripRaw(obj) {
  const clean = {};
  for (const k in obj) {
    const { _raw, ...rest } = obj[k];
    clean[k] = rest;
  }
  return clean;
}

const SPRITES = {
  heroes: stripRaw(heroesRaw),
  projectiles: {
    arrow: drawProjArrow(),
    fireball: drawProjFireball(),
  },
  fx: stripRaw(fxRaw),
};

const WORLD_SPRITES = {
  units: stripRaw(unitsRaw),
  props: PROPS,
};

const spritesOut = '// GENERATED by tools/pixelart/build.mjs. Do not edit; rerun the tool.\nconst SPRITES = ' + JSON.stringify(SPRITES, null, 1) + ';\n';
const worldOut = '// GENERATED by tools/pixelart/build.mjs. Do not edit; rerun the tool.\nconst WORLD_SPRITES = ' + JSON.stringify(WORLD_SPRITES) + ';\n';

fs.writeFileSync(path.join(ROOT, 'src/sprites.js'), spritesOut);
fs.writeFileSync(path.join(ROOT, 'src/world-sprites.js'), worldOut);

console.log('Generated src/sprites.js:', Buffer.byteLength(spritesOut), 'bytes');
console.log('Generated src/world-sprites.js:', Buffer.byteLength(worldOut), 'bytes');
