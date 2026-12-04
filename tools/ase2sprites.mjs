// Converts the hero .aseprite files and the projectile PNG in assets/sprites/ into src/sprites.js (global SPRITES),
// which holds each sheet as a base64 PNG data URI plus its frame size, tags and per-frame durations. Embedding keeps
// the game playable from file://, where the browser refuses to load image files.
//
//   node tools/ase2sprites.mjs
//
// Rerun it after editing any file in assets/sprites/. No dependencies: Node's zlib decodes and encodes everything.

import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(ROOT, 'assets', 'sprites');
const OUT = path.join(ROOT, 'src', 'sprites.js');

// Hero sheets: every visible layer is flattened, frames laid out in one row.
const HEROES = { warrior: 'MiniShieldMan.aseprite', mage: 'MiniArchMage.aseprite', archer: 'MiniArcher.aseprite' };
// Projectiles: cells of the 16px grid in HumansProjectiles.png, [col, row]; frames play at `ms` each.
const PROJECTILES = {
  arrow: { cells: [[0, 0]], ms: 100 },
  fireball: { cells: [[2, 2], [3, 2], [4, 2]], ms: 80 },
};
const PROJ_FILE = 'HumansProjectiles.png', PROJ_CELL = 16;

// ------------------------------------------------------------------ Aseprite
function readAse(file) {
  const b = fs.readFileSync(file);
  if (b.readUInt16LE(4) !== 0xA5E0) throw new Error(file + ': not an .aseprite file');
  const frames = b.readUInt16LE(6), W = b.readUInt16LE(8), H = b.readUInt16LE(10), depth = b.readUInt16LE(12);
  if (depth !== 32) throw new Error(file + ': only RGBA (32-bit) sprites are supported');
  const layerOpacityValid = (b.readUInt32LE(14) & 1) !== 0;
  const layers = [], tags = {}, durations = [], cels = [];   // cels[frame] = [{layer, x, y, w, h, opacity, px}]
  let off = 128;
  for (let f = 0; f < frames; f++) {
    const size = b.readUInt32LE(off);
    durations.push(b.readUInt16LE(off + 8));
    const n = b.readUInt32LE(off + 12) || b.readUInt16LE(off + 6);
    const list = [];
    let c = off + 16;
    for (let k = 0; k < n; k++) {
      const sz = b.readUInt32LE(c), type = b.readUInt16LE(c + 4), d = c + 6;
      if (type === 0x2004) {
        const nameLen = b.readUInt16LE(d + 16);
        layers.push({
          visible: (b.readUInt16LE(d) & 1) !== 0, type: b.readUInt16LE(d + 2), level: b.readUInt16LE(d + 4),
          opacity: layerOpacityValid ? b[d + 12] / 255 : 1, name: b.toString('utf8', d + 18, d + 18 + nameLen),
        });
      } else if (type === 0x2005) {
        const cel = { layer: b.readUInt16LE(d), x: b.readInt16LE(d + 2), y: b.readInt16LE(d + 4), opacity: b[d + 6] / 255 };
        const ct = b.readUInt16LE(d + 7);
        if (ct === 1) cel.link = b.readUInt16LE(d + 16);
        else if (ct === 0 || ct === 2) {
          cel.w = b.readUInt16LE(d + 16); cel.h = b.readUInt16LE(d + 18);
          const data = b.subarray(d + 20, c + sz);
          cel.px = ct === 2 ? zlib.inflateSync(data) : Buffer.from(data);
        }   // 3 = tilemap cel: not used by these sheets
        list.push(cel);
      } else if (type === 0x2018) {
        const nt = b.readUInt16LE(d);
        let p = d + 10;
        for (let j = 0; j < nt; j++) {
          const from = b.readUInt16LE(p), to = b.readUInt16LE(p + 2), sl = b.readUInt16LE(p + 17);
          tags[b.toString('utf8', p + 19, p + 19 + sl)] = [from, to];
          p += 19 + sl;
        }
      }
      c += sz;
    }
    cels.push(list);
    off += size;
  }
  // a layer inside a hidden group is hidden too
  const shown = [], parents = [];
  layers.forEach((l, i) => {
    parents.length = l.level;
    shown[i] = l.visible && parents.every(Boolean);
    parents[l.level] = shown[i];
  });
  // resolve linked cels
  cels.forEach(list => list.forEach(cel => {
    if (cel.link == null) return;
    const src = cels[cel.link].find(o => o.layer === cel.layer);
    Object.assign(cel, { w: src.w, h: src.h, px: src.px });
  }));
  // flatten every frame, bottom layer first
  const out = [];
  for (let f = 0; f < frames; f++) {
    const img = Buffer.alloc(W * H * 4);
    const list = cels[f].filter(c => c.px && shown[c.layer] && layers[c.layer].type === 0)
      .sort((a, b) => a.layer - b.layer);
    for (const cel of list) {
      const a0 = cel.opacity * layers[cel.layer].opacity;
      for (let y = 0; y < cel.h; y++) {
        const ty = cel.y + y;
        if (ty < 0 || ty >= H) continue;
        for (let x = 0; x < cel.w; x++) {
          const tx = cel.x + x;
          if (tx < 0 || tx >= W) continue;
          const s = (y * cel.w + x) * 4, t = (ty * W + tx) * 4;
          over(img, t, cel.px[s], cel.px[s + 1], cel.px[s + 2], cel.px[s + 3] / 255 * a0);
        }
      }
    }
    out.push(img);
  }
  return { W, H, frames: out, durations, tags, layers: layers.map((l, i) => l.name + (shown[i] ? '' : ' (hidden)')) };
}

// "normal" blend of one source pixel over dst[t]
function over(dst, t, r, g, b, a) {
  if (a <= 0) return;
  const da = dst[t + 3] / 255, oa = a + da * (1 - a);
  const mix = (s, d) => Math.round((s * a + d * da * (1 - a)) / oa);
  dst[t] = mix(r, dst[t]); dst[t + 1] = mix(g, dst[t + 1]); dst[t + 2] = mix(b, dst[t + 2]);
  dst[t + 3] = Math.round(oa * 255);
}

// ------------------------------------------------------------------ PNG
const CRC = new Int32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; return c; });
function crc32(buf) { let c = -1; for (const v of buf) c = CRC[(c ^ v) & 0xff] ^ (c >>> 8); return (c ^ -1) >>> 0; }
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function encodePng(W, H, rgba) {
  const raw = Buffer.alloc((W * 4 + 1) * H);
  for (let y = 0; y < H; y++) rgba.copy(raw, y * (W * 4 + 1) + 1, y * W * 4, (y + 1) * W * 4);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(W, 0); ihdr.writeUInt32BE(H, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}
// 8-bit truecolour(+alpha), grey(+alpha) or palette PNGs, non-interlaced
function decodePng(file) {
  const b = fs.readFileSync(file);
  let p = 8, W, H, bits, ct, interlace, plte = null, trns = null;
  const idat = [];
  while (p < b.length) {
    const len = b.readUInt32BE(p), type = b.toString('ascii', p + 4, p + 8), d = b.subarray(p + 8, p + 8 + len);
    if (type === 'IHDR') { W = d.readUInt32BE(0); H = d.readUInt32BE(4); bits = d[8]; ct = d[9]; interlace = d[12]; }
    else if (type === 'PLTE') plte = d;
    else if (type === 'tRNS') trns = d;
    else if (type === 'IDAT') idat.push(d);
    p += 12 + len;
  }
  if (bits !== 8 || interlace) throw new Error(file + ': only 8-bit non-interlaced PNGs are supported');
  const ch = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[ct], stride = W * ch;
  const raw = zlib.inflateSync(Buffer.concat(idat)), px = Buffer.alloc(stride * H);
  for (let y = 0; y < H; y++) {
    const f = raw[y * (stride + 1)], row = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    for (let x = 0; x < stride; x++) {
      const a = x >= ch ? px[y * stride + x - ch] : 0, up = y ? px[(y - 1) * stride + x] : 0;
      const c = x >= ch && y ? px[(y - 1) * stride + x - ch] : 0;
      let v = row[x];
      if (f === 1) v += a; else if (f === 2) v += up; else if (f === 3) v += (a + up) >> 1;
      else if (f === 4) { const pp = a + up - c, pa = Math.abs(pp - a), pb = Math.abs(pp - up), pc = Math.abs(pp - c); v += pa <= pb && pa <= pc ? a : pb <= pc ? up : c; }
      px[y * stride + x] = v & 0xff;
    }
  }
  const out = Buffer.alloc(W * H * 4);
  for (let i = 0; i < W * H; i++) {
    const s = i * ch, t = i * 4;
    if (ct === 6) px.copy(out, t, s, s + 4);
    else if (ct === 2) { px.copy(out, t, s, s + 3); out[t + 3] = 255; }
    else if (ct === 0 || ct === 4) { out[t] = out[t + 1] = out[t + 2] = px[s]; out[t + 3] = ct === 4 ? px[s + 1] : 255; }
    else { const k = px[s]; plte.copy(out, t, k * 3, k * 3 + 3); out[t + 3] = trns && k < trns.length ? trns[k] : 255; }
  }
  return { W, H, px: out };
}

// frames (W×H RGBA buffers) side by side in one row
function strip(frames, W, H) {
  const SW = W * frames.length, img = Buffer.alloc(SW * H * 4);
  frames.forEach((f, i) => { for (let y = 0; y < H; y++) f.copy(img, (y * SW + i * W) * 4, y * W * 4, (y + 1) * W * 4); });
  return encodePng(SW, H, img);
}
const dataUri = (png) => 'data:image/png;base64,' + png.toString('base64');

// ------------------------------------------------------------------ build
const SPRITES = { heroes: {}, projectiles: {} };
for (const [key, file] of Object.entries(HEROES)) {
  const a = readAse(path.join(SRC, file));
  SPRITES.heroes[key] = { frameW: a.W, frameH: a.H, frames: a.frames.length, tags: a.tags, durations: a.durations, src: dataUri(strip(a.frames, a.W, a.H)) };
  console.log(`${key}: ${file} ${a.frames.length} frames, layers ${a.layers.join(', ')}; tags ${Object.keys(a.tags).join(', ')}`);
}
const sheet = decodePng(path.join(SRC, PROJ_FILE));
for (const [key, p] of Object.entries(PROJECTILES)) {
  const frames = p.cells.map(([cx, cy]) => {
    const f = Buffer.alloc(PROJ_CELL * PROJ_CELL * 4);
    for (let y = 0; y < PROJ_CELL; y++) sheet.px.copy(f, y * PROJ_CELL * 4, ((cy * PROJ_CELL + y) * sheet.W + cx * PROJ_CELL) * 4, ((cy * PROJ_CELL + y) * sheet.W + (cx + 1) * PROJ_CELL) * 4);
    return f;
  });
  SPRITES.projectiles[key] = { frameW: PROJ_CELL, frameH: PROJ_CELL, frames: frames.length, ms: p.ms, src: dataUri(strip(frames, PROJ_CELL, PROJ_CELL)) };
  console.log(`${key}: ${PROJ_FILE} cells ${JSON.stringify(p.cells)}`);
}
fs.writeFileSync(OUT, '// GENERATED by tools/ase2sprites.mjs from assets/sprites/. Do not edit; rerun the tool.\n'
  + 'const SPRITES = ' + JSON.stringify(SPRITES, null, 1) + ';\n');
console.log('wrote', path.relative(ROOT, OUT), fs.statSync(OUT).size, 'bytes');
