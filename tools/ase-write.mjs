// Writes an RGBA .aseprite file with one layer, shared by the sprite tools (hero3d/build.mjs).
//   cell: frame size in px, frames: [{ px: RGBA cell×cell Buffer, ms }], tags: [[name, from, to]]
// Each cel is trimmed to the frame's opaque bounds; tools/ase2sprites.mjs reads the result.

import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const u8 = (v) => Buffer.from([v & 0xff]);
const u16 = (v) => { const b = Buffer.alloc(2); b.writeUInt16LE(v); return b; };
const i16 = (v) => { const b = Buffer.alloc(2); b.writeInt16LE(v); return b; };
const u32 = (v) => { const b = Buffer.alloc(4); b.writeUInt32LE(v); return b; };
const zeros = (n) => Buffer.alloc(n);
const str = (s) => Buffer.concat([u16(Buffer.byteLength(s)), Buffer.from(s, 'utf8')]);
const chunk = (type, data) => Buffer.concat([u32(data.length + 6), u16(type), data]);

export function writeAse(outFile, cell, frames, tags) {
  const colorProfile = chunk(0x2007, Buffer.concat([u16(1), u16(0), u32(0), zeros(8)]));   // sRGB
  const layer = chunk(0x2004, Buffer.concat([u16(3), u16(0), u16(0), u16(0), u16(0), u16(0), u8(255), zeros(3), str(path.basename(outFile, '.aseprite'))]));
  const tagChunk = chunk(0x2018, Buffer.concat([u16(tags.length), zeros(8),
    ...tags.map(([name, from, to]) => Buffer.concat([u16(from), u16(to), u8(0), u16(0), zeros(6), Buffer.from([0, 0, 0]), u8(0), str(name)]))]));

  // a cel trimmed to the frame's opaque bounds (null when the frame is empty)
  const cel = (px) => {
    let x0 = cell, y0 = cell, x1 = -1, y1 = -1;
    for (let y = 0; y < cell; y++) for (let x = 0; x < cell; x++) if (px[(y * cell + x) * 4 + 3]) {
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
    }
    if (x1 < 0) return null;
    const w = x1 - x0 + 1, h = y1 - y0 + 1, out = Buffer.alloc(w * h * 4);
    for (let y = 0; y < h; y++) px.copy(out, y * w * 4, ((y0 + y) * cell + x0) * 4, ((y0 + y) * cell + x1 + 1) * 4);
    return chunk(0x2005, Buffer.concat([u16(0), i16(x0), i16(y0), u8(255), u16(2), i16(0), zeros(5), u16(w), u16(h), zlib.deflateSync(out, { level: 9 })]));
  };

  const body = frames.map((f, i) => {
    const chunks = [...(i === 0 ? [colorProfile, layer, tagChunk] : []), cel(f.px)].filter(Boolean);
    const data = Buffer.concat(chunks);
    return Buffer.concat([u32(data.length + 16), u16(0xF1FA), u16(chunks.length), u16(f.ms), zeros(2), u32(chunks.length), data]);
  });
  const frameBytes = Buffer.concat(body);
  const header = Buffer.concat([u32(128 + frameBytes.length), u16(0xA5E0), u16(frames.length), u16(cell), u16(cell), u16(32), u32(1),
    u16(100), u32(0), u32(0), u8(0), zeros(3), u16(0), u8(1), u8(1), i16(0), i16(0), u16(16), u16(16), zeros(84)]);
  fs.writeFileSync(outFile, Buffer.concat([header, frameBytes]));
  console.log(`wrote ${outFile}: ${frames.length} frames, ${tags.length} tags, ${(128 + frameBytes.length) / 1e6} MB`);
}
