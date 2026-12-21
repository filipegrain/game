// Builds the transparent animated Warrior Mech skin from raw magenta-keyed spritesheets.
// Usage: node tools/build-warrior-skin.mjs <inputDir>
// Outputs:
//   - assets/warrior-skin/<name>.png (transparent 15-frame strips, 240x160 per cell)
//   - assets/warrior-skin/warrior-atlas.png (3600x1920, 15 cols x 12 rows)
//   - assets/warrior-skin/preview.png (visual inspection sample on checkerboard)
//   - src/warrior-skin.js (overrides SPRITES.heroes.warrior with the embedded atlas)

import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const INPUT_DIR = process.argv[2];
if (!INPUT_DIR) {
  console.error('Usage: node tools/build-warrior-skin.mjs <inputDir>');
  process.exit(1);
}
const OUT_DIR = path.join(ROOT, 'assets', 'warrior-skin');
const OUT_JS = path.join(ROOT, 'src', 'warrior-skin.js');

const SRC_FW = 640;
const SRC_FH = 360;
const CELL_W = 240;
const CELL_H = 160;
const SCALE = 0.4;       // 230px source mech -> ~92px cell body (matches existing 98px warrior!)
const ANCHOR_X = 120;    // horizontal center of cell
const ANCHOR_Y = 136;    // feet row in cell (originY = 136 / 160 = 0.85)
const COLS = 15;         // 15 frames per animation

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

// ---------------------------------------------------------------------------
// Minimal zero-dependency PNG decoder & encoder (RGBA 8-bit)
// ---------------------------------------------------------------------------
function decodePng(filePath) {
  const buf = fs.readFileSync(filePath);
  let off = 8, w = 0, h = 0;
  const idats = [];
  while (off < buf.length) {
    const len = buf.readUInt32BE(off);
    const type = buf.toString('ascii', off + 4, off + 8);
    const data = buf.subarray(off + 8, off + 8 + len);
    if (type === 'IHDR') { w = data.readUInt32BE(0); h = data.readUInt32BE(4); }
    else if (type === 'IDAT') idats.push(data);
    off += 12 + len;
  }
  const raw = zlib.inflateSync(Buffer.concat(idats));
  const bpp = 4, stride = w * bpp;
  const out = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)];
    const row = y * stride, rrow = y * (stride + 1) + 1;
    for (let x = 0; x < stride; x++) {
      let v = raw[rrow + x];
      const a = x >= bpp ? out[row + x - bpp] : 0;
      const b = y > 0 ? out[row - stride + x] : 0;
      const c = (x >= bpp && y > 0) ? out[row - stride + x - bpp] : 0;
      if (f === 1) v = (v + a) & 255;
      else if (f === 2) v = (v + b) & 255;
      else if (f === 3) v = (v + ((a + b) >> 1)) & 255;
      else if (f === 4) {
        const p = a + b - c;
        const pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
        v = (v + ((pa <= pb && pa <= pc) ? a : (pb <= pc ? b : c))) & 255;
      }
      out[row + x] = v;
    }
  }
  return { w, h, data: out };
}

const CRC_TABLE = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  CRC_TABLE[n] = c >>> 0;
}
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function pngChunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length, 0);
  const t = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(Buffer.concat([t, data])), 0);
  return Buffer.concat([len, t, data, crc]);
}
function encodePng(w, h, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  const stride = w * 4;
  const raw = Buffer.alloc(h * (stride + 1));
  for (let y = 0; y < h; y++) {
    raw[y * (stride + 1)] = 0; // filter None (fast & compresses great for transparent sprites)
    raw.set(rgba.subarray(y * stride, (y + 1) * stride), y * (stride + 1) + 1);
  }
  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

// ---------------------------------------------------------------------------
// Chroma-key removal (magenta/pink screen) with smooth edge despill
// ---------------------------------------------------------------------------
function removeMagentaBg(src, w, h, frameX, bgR, bgG, bgB) {
  const out = new Uint8Array(SRC_FW * SRC_FH * 4);

  // Measure how "background pink/magenta" each pixel is.
  // The mech uses blue armor, dark outlines, metallic grey, and orange/yellow/white energy.
  // It has zero magenta/pink hues.
  for (let y = 0; y < SRC_FH; y++) {
    for (let x = 0; x < SRC_FW; x++) {
      const si = (y * w + frameX + x) * 4;
      const di = (y * SRC_FW + x) * 4;
      let r = src[si], g = src[si + 1], b = src[si + 2], a = src[si + 3];

      const dr = r - bgR, dg = g - bgG, db = b - bgB;
      const dist = Math.sqrt(dr * dr + dg * dg + db * db);

      // Magenta excess: how strongly both R and B exceed G
      const mag = Math.min(r, b) - g;
      // Exact key match or near-key pink noise
      if (dist < 42 || (mag > 62 && r > 180 && b > 135 && dist < 95)) {
        out[di] = 0; out[di + 1] = 0; out[di + 2] = 0; out[di + 3] = 0;
        continue;
      }

      // Soft anti-aliased fringe / translucent flame over pink:
      // Pixels that are a partial blend with the pink background have elevated magenta
      // and sit within transitional color distance.
      if (mag > 18 && r > g + 18 && b > g + 12 && dist < 135) {
        // Estimate foreground opacity from distance to background
        let alpha = Math.max(0, Math.min(1, (dist - 38) / 85));
        // If it's a warm flame/slash pixel (R much higher than B), keep more alpha while despilling B
        if (r > b + 35) {
          // Pure flame/spark has low B; B above ~g*0.6 comes from pink bg spill
          const spill = Math.max(0, Math.min(1, (b - Math.min(g, 80)) / Math.max(1, bgB - 40)));
          alpha = Math.max(alpha, 1 - spill * 0.85);
        }
        if (alpha < 0.08) {
          out[di] = 0; out[di + 1] = 0; out[di + 2] = 0; out[di + 3] = 0;
          continue;
        }
        // Un-premultiply background color to remove pink halo
        const inv = 1 / alpha;
        r = Math.max(0, Math.min(255, Math.round((r - (1 - alpha) * bgR) * inv)));
        g = Math.max(0, Math.min(255, Math.round((g - (1 - alpha) * bgG) * inv)));
        b = Math.max(0, Math.min(255, Math.round((b - (1 - alpha) * bgB) * inv)));
        // Final gentle despill if residual magenta remains on edge
        if (r > g && b > g) {
          const cap = Math.max(g, Math.min(r, b) * 0.65);
          if (r > b) b = Math.min(b, Math.round(cap));
          else r = Math.min(r, Math.round(cap));
        }
        out[di] = r; out[di + 1] = g; out[di + 2] = b; out[di + 3] = Math.round(alpha * a);
      } else {
        // Solid foreground pixel: check for subtle 1px magenta spill on dark/warm edges
        if (mag > 28 && r > 140 && b > 105 && b < r + 15) {
          // Despill blue/red magenta cast on warm glow edges
          const m = Math.min(r, b) - g;
          if (r > b + 20) b = Math.max(0, Math.round(b - m * 0.7));
          else { r = Math.max(0, Math.round(r - m * 0.4)); b = Math.max(0, Math.round(b - m * 0.4)); }
        }
        out[di] = r; out[di + 1] = g; out[di + 2] = b; out[di + 3] = a;
      }
    }
  }

  // Clean isolated 1-pixel alpha speckles far from opaque pixels
  const clean = new Uint8Array(out);
  for (let y = 1; y < SRC_FH - 1; y++) {
    for (let x = 1; x < SRC_FW - 1; x++) {
      const i = (y * SRC_FW + x) * 4;
      if (out[i + 3] === 0) continue;
      let nOpaque = 0;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dy === 0) continue;
          if (out[((y + dy) * SRC_FW + (x + dx)) * 4 + 3] > 30) nOpaque++;
        }
      }
      if (nOpaque <= 1 && out[i + 3] < 180) {
        clean[i] = 0; clean[i + 1] = 0; clean[i + 2] = 0; clean[i + 3] = 0;
      }
    }
  }
  return clean;
}

// Measure average blue-armor center X and foot Y across all frames of a sheet for rock-steady alignment.
function measureArmorPivot(src, w, h, nFrames) {
  let sumCx = 0, sumFootY = 0;
  for (let fi = 0; fi < nFrames; fi++) {
    let sx = 0, cnt = 0, maxY = 0;
    const fx = fi * SRC_FW;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < SRC_FW; x++) {
        const i = (y * w + fx + x) * 4;
        const r = src[i], g = src[i + 1], b = src[i + 2];
        if (b > r + 20 && b > 60 && r < 140) {
          sx += x; cnt++;
          if (y > maxY) maxY = y;
        }
      }
    }
    sumCx += cnt ? sx / cnt : SRC_FW / 2;
    sumFootY += maxY || 308;
  }
  return { cx: sumCx / nFrames, footY: sumFootY / nFrames };
}

// Area-average (box filter) resample of a transparent 640x360 frame into CELL_W x CELL_H aligned to (pivotX, pivotY).
function resampleFrame(frameRgba, pivotX, pivotY) {
  const cell = new Uint8Array(CELL_W * CELL_H * 4);
  const invScale = 1 / SCALE; // 2.5 source pixels per dest pixel
  for (let dy = 0; dy < CELL_H; dy++) {
    const sy0 = (dy - ANCHOR_Y) * invScale + pivotY;
    const sy1 = sy0 + invScale;
    const yStart = Math.max(0, Math.floor(sy0));
    const yEnd = Math.min(SRC_FH - 1, Math.ceil(sy1) - 1);
    if (yStart > yEnd) continue;

    for (let dx = 0; dx < CELL_W; dx++) {
      const sx0 = (dx - ANCHOR_X) * invScale + pivotX;
      const sx1 = sx0 + invScale;
      const xStart = Math.max(0, Math.floor(sx0));
      const xEnd = Math.min(SRC_FW - 1, Math.ceil(sx1) - 1);
      if (xStart > xEnd) continue;

      let rSum = 0, gSum = 0, bSum = 0, aSum = 0, wSum = 0;
      for (let sy = yStart; sy <= yEnd; sy++) {
        const wy = Math.min(sy + 1, sy1) - Math.max(sy, sy0);
        if (wy <= 0) continue;
        for (let sx = xStart; sx <= xEnd; sx++) {
          const wx = Math.min(sx + 1, sx1) - Math.max(sx, sx0);
          if (wx <= 0) continue;
          const wt = wx * wy;
          const si = (sy * SRC_FW + sx) * 4;
          const sa = frameRgba[si + 3] / 255;
          rSum += frameRgba[si] * sa * wt;
          gSum += frameRgba[si + 1] * sa * wt;
          bSum += frameRgba[si + 2] * sa * wt;
          aSum += sa * wt;
          wSum += wt;
        }
      }
      if (wSum > 0 && aSum > 0.001) {
        const alpha = aSum / wSum;
        if (alpha > 0.04) {
          const di = (dy * CELL_W + dx) * 4;
          cell[di]     = Math.min(255, Math.round(rSum / aSum));
          cell[di + 1] = Math.min(255, Math.round(gSum / aSum));
          cell[di + 2] = Math.min(255, Math.round(bSum / aSum));
          cell[di + 3] = Math.min(255, Math.round(alpha * 255));
        }
      }
    }
  }
  return cell;
}

function blit(dst, dstW, src, srcW, srcH, ox, oy) {
  for (let y = 0; y < srcH; y++) {
    const srcOff = y * srcW * 4;
    const dstOff = ((oy + y) * dstW + ox) * 4;
    dst.set(src.subarray(srcOff, srcOff + srcW * 4), dstOff);
  }
}

// ---------------------------------------------------------------------------
// Main build
// ---------------------------------------------------------------------------
fs.mkdirSync(OUT_DIR, { recursive: true });

const atlasW = COLS * CELL_W;
const atlasH = ROWS.length * CELL_H;
const atlas = new Uint8Array(atlasW * atlasH * 4);

// Preview image: 4 samples per row (frame 0, 5, 10, 14) on dark/mid checkerboard for visual QA
const prevCols = 4, prevW = prevCols * CELL_W, prevH = ROWS.length * CELL_H;
const preview = new Uint8Array(prevW * prevH * 4);
for (let y = 0; y < prevH; y++) {
  for (let x = 0; x < prevW; x++) {
    const c = (((x >> 4) + (y >> 4)) & 1) ? 44 : 28;
    const i = (y * prevW + x) * 4;
    preview[i] = c; preview[i + 1] = c + 4; preview[i + 2] = c + 12; preview[i + 3] = 255;
  }
}

const rowMap = {};

for (let rIdx = 0; rIdx < ROWS.length; rIdx++) {
  const row = ROWS[rIdx];
  const filePath = path.join(INPUT_DIR, row.file);
  const { w, h, data } = decodePng(filePath);
  const nFrames = Math.floor(w / SRC_FW);
  // Sample background from top-left corner of frame 0
  const bgR = data[0], bgG = data[1], bgB = data[2];
  const pivot = measureArmorPivot(data, w, h, nFrames);

  // For fly-south, the mech leans forward so feet look slightly higher; keep consistent center.
  const footY = row.anim === 'fly' && row.dir === 'south' ? pivot.footY + 14 : pivot.footY;

  const strip = new Uint8Array(COLS * CELL_W * CELL_H * 4);
  for (let c = 0; c < COLS; c++) {
    const srcIdx = Math.min(nFrames - 1, Math.round((c / (COLS - 1)) * (nFrames - 1)));
    const keyed = removeMagentaBg(data, w, h, srcIdx * SRC_FW, bgR, bgG, bgB);
    const cell = resampleFrame(keyed, pivot.cx, footY);
    blit(strip, COLS * CELL_W, cell, CELL_W, CELL_H, c * CELL_W, 0);
    blit(atlas, atlasW, cell, CELL_W, CELL_H, c * CELL_W, rIdx * CELL_H);

    // Composite into preview at 4 sample frames
    const pSlots = [0, 5, 10, 14];
    const pSlot = pSlots.indexOf(c);
    if (pSlot >= 0) {
      for (let y = 0; y < CELL_H; y++) {
        for (let x = 0; x < CELL_W; x++) {
          const si = (y * CELL_W + x) * 4;
          const a = cell[si + 3] / 255;
          if (a <= 0) continue;
          const di = ((rIdx * CELL_H + y) * prevW + (pSlot * CELL_W + x)) * 4;
          preview[di]     = Math.round(cell[si] * a + preview[di] * (1 - a));
          preview[di + 1] = Math.round(cell[si + 1] * a + preview[di + 1] * (1 - a));
          preview[di + 2] = Math.round(cell[si + 2] * a + preview[di + 2] * (1 - a));
        }
      }
    }
  }

  // Write individual transparent strip PNG
  const stripPng = encodePng(COLS * CELL_W, CELL_H, strip);
  fs.writeFileSync(path.join(OUT_DIR, row.file), stripPng);

  if (!rowMap[row.anim]) rowMap[row.anim] = {};
  rowMap[row.anim][row.dir] = rIdx;
  console.log(`Processed ${row.file.padEnd(20)} (${nFrames} -> ${COLS} frames, pivot=${pivot.cx.toFixed(0)},${footY.toFixed(0)})`);
}

const atlasPng = encodePng(atlasW, atlasH, atlas);
fs.writeFileSync(path.join(OUT_DIR, 'warrior-atlas.png'), atlasPng);
fs.writeFileSync(path.join(OUT_DIR, 'preview.png'), encodePng(prevW, prevH, preview));

const sheetObj = {
  frameW: CELL_W,
  frameH: CELL_H,
  cols: COLS,
  rows: ROWS.length,
  ox: ANCHOR_X,
  oy: ANCHOR_Y,
  height: 92,
  mode: 'multiRow',
  anims: rowMap,
  src: 'data:image/png;base64,' + atlasPng.toString('base64'),
};

const jsOut = `// GENERATED by tools/build-warrior-skin.mjs from transparent warrior spritesheets.\n`
  + `// Overrides SPRITES.heroes.warrior with the multi-frame animated skin.\n`
  + `if (typeof SPRITES !== 'undefined' && SPRITES.heroes) {\n`
  + `  SPRITES.heroes.warrior = ${JSON.stringify(sheetObj)};\n`
  + `}\n`;
fs.writeFileSync(OUT_JS, jsOut);

console.log(`\nAtlas: ${atlasW}x${atlasH} (${(atlasPng.length / 1024).toFixed(1)} KB)`);
console.log(`Wrote: ${OUT_JS} (${(jsOut.length / 1024).toFixed(1)} KB)`);
