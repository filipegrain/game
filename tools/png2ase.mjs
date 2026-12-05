// Packs an 8-direction sprite-sheet pack (one PNG per animation: 128px cells, 15 frames a row, one row per facing)
// into a single .aseprite file that tools/ase2sprites.mjs reads. Each game tag becomes 8 Aseprite tags named
// `<tag>_<dir>` (dir in DIRS), so the file stays editable in Aseprite.
//
//   node tools/png2ase.mjs "<pack>/Spritesheets/With shadows" assets/sprites/Knight.aseprite
//
// Then rerun node tools/ase2sprites.mjs.

import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { decodePng } from './png.mjs';
import { DIRS } from './sprite-dirs.mjs';   // file order of the facings

const CELL = 128, COLS = 15;
const ROW_DIRS = ['E', 'SE', 'S', 'SW', 'W', 'NW', 'N', 'NE'];   // the pack's rows, top to bottom (the way each row faces)
// game tag -> pack file and ms per frame
const TAGS = {
  idle: { file: 'Idle', ms: 66 },
  walk: { file: 'Run', ms: 40 },
  jump: { file: 'FrontFlip', ms: 40 },
  attack: { file: 'Melee', ms: 50 },
  block: { file: 'ShieldBlockStart', ms: 40 },
  hit: { file: 'TakeDamage', ms: 30 },
  death: { file: 'Die', ms: 60 },
};

const [srcDir, outFile] = process.argv.slice(2);
if (!srcDir || !outFile) { console.error('usage: node tools/png2ase.mjs <sheet folder> <out.aseprite>'); process.exit(1); }

// frames: [{ px: RGBA CELL×CELL, ms }], tags: [[name, from, to]]
const frames = [], tags = [];
for (const [tag, t] of Object.entries(TAGS)) {
  const sheet = decodePng(path.join(srcDir, t.file + '.png'));
  if (sheet.W !== CELL * COLS || sheet.H !== CELL * ROW_DIRS.length) throw new Error(`${t.file}.png: expected ${CELL * COLS}×${CELL * ROW_DIRS.length}, got ${sheet.W}×${sheet.H}`);
  for (const dir of DIRS) {
    const row = ROW_DIRS.indexOf(dir);
    tags.push([`${tag}_${dir}`, frames.length, frames.length + COLS - 1]);
    for (let c = 0; c < COLS; c++) {
      const px = Buffer.alloc(CELL * CELL * 4);
      for (let y = 0; y < CELL; y++) {
        const s = ((row * CELL + y) * sheet.W + c * CELL) * 4;
        sheet.px.copy(px, y * CELL * 4, s, s + CELL * 4);
      }
      frames.push({ px, ms: t.ms });
    }
  }
}

// ------------------------------------------------------------------ .aseprite writer (RGBA, one layer)
const u8 = (v) => Buffer.from([v & 0xff]);
const u16 = (v) => { const b = Buffer.alloc(2); b.writeUInt16LE(v); return b; };
const i16 = (v) => { const b = Buffer.alloc(2); b.writeInt16LE(v); return b; };
const u32 = (v) => { const b = Buffer.alloc(4); b.writeUInt32LE(v); return b; };
const zeros = (n) => Buffer.alloc(n);
const str = (s) => Buffer.concat([u16(Buffer.byteLength(s)), Buffer.from(s, 'utf8')]);
const chunk = (type, data) => Buffer.concat([u32(data.length + 6), u16(type), data]);

const colorProfile = chunk(0x2007, Buffer.concat([u16(1), u16(0), u32(0), zeros(8)]));   // sRGB
const layer = chunk(0x2004, Buffer.concat([u16(3), u16(0), u16(0), u16(0), u16(0), u16(0), u8(255), zeros(3), str(path.basename(outFile, '.aseprite'))]));
const tagChunk = chunk(0x2018, Buffer.concat([u16(tags.length), zeros(8),
  ...tags.map(([name, from, to]) => Buffer.concat([u16(from), u16(to), u8(0), u16(0), zeros(6), Buffer.from([0, 0, 0]), u8(0), str(name)]))]));

// a cel trimmed to the frame's opaque bounds (null when the frame is empty)
function cel(px) {
  let x0 = CELL, y0 = CELL, x1 = -1, y1 = -1;
  for (let y = 0; y < CELL; y++) for (let x = 0; x < CELL; x++) if (px[(y * CELL + x) * 4 + 3]) {
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  if (x1 < 0) return null;
  const w = x1 - x0 + 1, h = y1 - y0 + 1, out = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++) px.copy(out, y * w * 4, ((y0 + y) * CELL + x0) * 4, ((y0 + y) * CELL + x1 + 1) * 4);
  return chunk(0x2005, Buffer.concat([u16(0), i16(x0), i16(y0), u8(255), u16(2), i16(0), zeros(5), u16(w), u16(h), zlib.deflateSync(out, { level: 9 })]));
}

const body = frames.map((f, i) => {
  const chunks = [...(i === 0 ? [colorProfile, layer, tagChunk] : []), cel(f.px)].filter(Boolean);
  const data = Buffer.concat(chunks);
  return Buffer.concat([u32(data.length + 16), u16(0xF1FA), u16(chunks.length), u16(f.ms), zeros(2), u32(chunks.length), data]);
});
const frameBytes = Buffer.concat(body);
const header = Buffer.concat([u32(128 + frameBytes.length), u16(0xA5E0), u16(frames.length), u16(CELL), u16(CELL), u16(32), u32(1),
  u16(100), u32(0), u32(0), u8(0), zeros(3), u16(0), u8(1), u8(1), i16(0), i16(0), u16(16), u16(16), zeros(84)]);
fs.writeFileSync(outFile, Buffer.concat([header, frameBytes]));
console.log(`wrote ${outFile}: ${frames.length} frames, ${tags.length} tags, ${(128 + frameBytes.length) / 1e6} MB`);
