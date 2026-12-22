// Renders the bosses' 3D models into the sprite atlases the game plays (src/entities/BossSprite.js).
// Usage: node tools/models/render-boss.mjs [boss ...]     (default: all six)
// Reads assets/models/<boss>.glb (tools/models/build-<boss>-model.mjs). Outputs:
//   - src/<boss>-skin.js               (sets SPRITES.bosses.<boss>: the embedded atlas and where each frame is in it)
//   - assets/models/<boss>-sheet.png   (the atlas)
//
// Bosses are long, winged and tailed, so instead of a grid of cells every frame is cut to its pixels and packed, and the
// atlas has at most 255 colours: that keeps six of them small enough to embed.

import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { inChrome } from './render.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const PITCH = 24;                                // the camera looks down, like the game's 3/4 view (and render-skin.mjs)
const YAW = [0, -38, -76, -128, 180];            // S, SE, E, NE, N as in SpriteBank.DIR8; the side view is turned a little so the face shows

// Moments (0..1) of a clip that become frames. loop: n even ones. shot: \`pre\` frames before the blow at \`hit\`, then \`post\` from it to the end.
const loop = n => Array.from({ length: n }, (_, i) => i / n);
const shot = (hit, pre, post) => [...Array.from({ length: pre }, (_, i) => hit * i / pre), ...Array.from({ length: post }, (_, i) => hit + (1 - hit) * i / (post - 1))];
const death = shot(0.5, 6, 7);
// ppu: sheet px per model unit (1.5 per world px at CONFIG.view.bossSprite.scale). hide: joints the game draws itself (its beams follow the
// real aim). clips: { name in the game: moments } or { name: [clip in the model, moments] }; the first is the still for the wiki.
const BOSSES = {
  warlord:      { ppu: 33, clips: { idle: loop(8), walking: loop(12), attack: shot(0.5, 6, 6), special: shot(2 / 3, 8, 6), death } },
  necromancer:  { ppu: 33, clips: { idle: loop(10), walking: loop(12), attack: shot(0.5, 6, 6), special: shot(0.66, 8, 6), death } },
  stormcaller:  { ppu: 31, clips: { fly: loop(12), attack: ['airattack', shot(0.5, 6, 6)], special: ['airspecial', shot(0.42, 5, 11)], death } },
  ravager:      { ppu: 29, clips: { idle: loop(8), walking: loop(12), attack: shot(0.5, 7, 6), special: loop(10), death } },
  siegebreaker: { ppu: 31, hide: ['blast'], clips: { idle: loop(8), walking: loop(12), attack: shot(0.5, 6, 6), special: shot(0.62, 8, 7), death } },
  tyrant:       { ppu: 42, hide: ['breath'], clips: { idle: loop(8), walking: loop(12), attack: shot(0.5, 8, 6), special: shot(0.5, 7, 9), death } },
};

// Draws, cuts, reduces the colours and packs. Returns { w, h, palette, pixels (base64), frames: { name: [x, y, w, h, left, top] } }, left and
// top being the cut frame's corner relative to the point between the feet.
const PAGE = `
  const m = await loadModel(data.glb, data.hide), { jobs, ppu, pitch } = data;
  const W = Math.ceil(15 * ppu), H = Math.ceil(12 * ppu), ox = W >> 1, oy = Math.round(H * 0.68), c = canvas(W, H), g = c.getContext('2d', { willReadFrequently: true });
  const cut = [], count = new Map();
  for (const j of jobs) {
    g.clearRect(0, 0, W, H);
    m.draw(g, { clip: j.clip, u: j.u, yaw: j.yaw, pitch, ppu, ox, oy, ss: 3 }, 0, 0, W, H);
    const px = g.getImageData(0, 0, W, H).data;
    let x0 = W, y0 = H, x1 = -1, y1 = -1;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (px[(y * W + x) * 4 + 3] >= 110) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    if (x0 === 0 || y0 === 0 || x1 === W - 1 || y1 === H - 1) throw new Error('drawn past the edge: ' + j.name);
    const w = x1 - x0 + 1, h = y1 - y0 + 1, rgb = new Int32Array(w * h).fill(-1);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = ((y + y0) * W + x + x0) * 4;
      if (px[i + 3] < 110) continue;
      const v = (px[i] >> 2) << 12 | (px[i + 1] >> 2) << 6 | px[i + 2] >> 2;
      rgb[y * w + x] = v; count.set(v, (count.get(v) || 0) + 1);
    }
    cut.push({ name: j.name, w, h, left: x0 - ox, top: y0 - oy, rgb });
  }
  // Median cut: split the box with the widest spread (weighted by its pixels) until there are 255.
  const box = list => { let best = [0, 0]; for (const s of [12, 6, 0]) { let lo = 63, hi = 0; for (const [v] of list) { const k = v >> s & 63; if (k < lo) lo = k; if (k > hi) hi = k; } if (hi - lo > best[0]) best = [hi - lo, s]; }
    return { list, axis: best[1], score: best[0] * Math.pow(list.reduce((a, e) => a + e[1], 0), 0.35) }; };
  let boxes = [box([...count])];
  while (boxes.length < 255) {
    boxes.sort((a, b) => b.score - a.score);
    const b = boxes[0]; if (!b.score) break;
    b.list.sort((p, q) => (p[0] >> b.axis & 63) - (q[0] >> b.axis & 63));
    const half = b.list.reduce((a, e) => a + e[1], 0) / 2; let at = 0, sum = 0;
    while (at < b.list.length - 1 && sum + b.list[at][1] <= half) sum += b.list[at++][1];
    at = Math.max(1, Math.min(b.list.length - 1, at));
    boxes.splice(0, 1, box(b.list.slice(0, at)), box(b.list.slice(at)));
  }
  const index = new Map(), palette = [0, 0, 0];
  boxes.forEach((b, i) => {
    const n = b.list.reduce((a, e) => a + e[1], 0);
    for (const s of [12, 6, 0]) palette.push(Math.round(b.list.reduce((a, [v, k]) => a + (v >> s & 63) * k, 0) / n * 255 / 63));
    for (const [v] of b.list) index.set(v, i + 1);
  });
  // Shelves, tallest first; identical frames share their place.
  const AW = 4096, frames = {}, seen = new Map(), placed = [];
  let x = 0, y = 0, row = 0;
  for (const f of [...cut].sort((a, b) => b.h - a.h)) {
    const id = f.w + 'x' + f.h + ':' + f.left + ',' + f.top + ':' + f.rgb.reduce((a, v) => (a * 31 + v) | 0, 7);
    let at = seen.get(id);
    if (!at) {
      if (x + f.w + 1 > AW) { x = 0; y += row; row = 0; }
      at = [x, y]; seen.set(id, at); placed.push([f, at]);
      x += f.w + 1; row = Math.max(row, f.h + 1);
    }
    frames[f.name] = [...at, f.w, f.h, f.left, f.top];
  }
  const AH = y + row, out = new Uint8Array(AW * AH);
  for (const [f, [fx, fy]] of placed) for (let b = 0; b < f.h; b++) for (let a = 0; a < f.w; a++) { const v = f.rgb[b * f.w + a]; if (v >= 0) out[(fy + b) * AW + fx + a] = index.get(v); }
  let bin = ''; for (let i = 0; i < out.length; i += 32768) bin += String.fromCharCode(...out.subarray(i, i + 32768));
  return JSON.stringify({ w: AW, h: AH, palette, pixels: btoa(bin), frames });`;

// 8-bit palette PNG; colour 0 is transparent.
function png({ w, h, palette, pixels }) {
  const chunk = (type, data) => { const b = Buffer.concat([Buffer.from(type, 'latin1'), data]), out = Buffer.alloc(b.length + 8); out.writeUInt32BE(data.length, 0); b.copy(out, 4); out.writeUInt32BE(zlib.crc32(b), b.length + 4); return out; };
  const head = Buffer.alloc(13), rows = Buffer.alloc((w + 1) * h);
  head.writeUInt32BE(w, 0); head.writeUInt32BE(h, 4); head.set([8, 3, 0, 0, 0], 8);
  for (let y = 0; y < h; y++) pixels.copy(rows, y * (w + 1) + 1, y * w, (y + 1) * w);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('PLTE', Buffer.from(palette)), chunk('tRNS', Buffer.from([0])), chunk('IDAT', zlib.deflateSync(rows, { level: 9, memLevel: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

async function render(boss) {
  const spec = BOSSES[boss];
  if (!spec) throw new Error(`no boss "${boss}" (has: ${Object.keys(BOSSES).join(', ')})`);
  const clips = Object.entries(spec.clips).map(([name, v]) => (typeof v[0] === 'string' ? [name, ...v] : [name, name, v]));
  const jobs = clips.flatMap(([name, clip, us]) => YAW.flatMap((yaw, d) => us.map((u, i) => ({ name: `${name}_${d}_${i}`, clip, u, yaw }))));
  const glb = fs.readFileSync(path.join(ROOT, `assets/models/${boss}.glb`)).toString('base64');
  const out = JSON.parse((await inChrome(PAGE, { glb, hide: spec.hide || [], jobs, ppu: spec.ppu, pitch: PITCH }, { timeout: 900000 })).toString());
  const file = png({ ...out, pixels: Buffer.from(out.pixels, 'base64') });
  const still = clips[0][0], tops = clips[0][2].map((_, i) => -out.frames[`${still}_0_${i}`][5]).sort((a, b) => a - b);
  // The uncut picture every frame belongs to: symmetric about the feet, so a flipped frame stays on them.
  const all = Object.values(out.frames), half = Math.max(...all.map(([, , w, , left]) => Math.max(-left, left + w))), up = Math.max(...all.map(f => -f[5])), down = Math.max(...all.map(f => f[5] + f[3]));
  const sheet = {
    frameW: half * 2, frameH: up + down, ox: half, oy: up, height: tops[tops.length >> 1],                                                        // of the still, above the feet
    clips: Object.fromEntries(clips.map(([name, , us]) => [name, us.map(u => +u.toFixed(4))])),
    frames: out.frames, src: 'data:image/png;base64,' + file.toString('base64'),
  };
  fs.writeFileSync(path.join(ROOT, `assets/models/${boss}-sheet.png`), file);
  fs.writeFileSync(path.join(ROOT, `src/${boss}-skin.js`), `// GENERATED by tools/models/render-boss.mjs from assets/models/${boss}.glb.\n`
    + `// The boss's animated atlas, as SPRITES.bosses.${boss}.\n`
    + `if (typeof SPRITES !== 'undefined' && SPRITES.bosses) {\n  SPRITES.bosses.${boss} = ${JSON.stringify(sheet)};\n}\n`);
  console.log(`${boss}: ${out.w}x${out.h}, ${jobs.length} frames, ${(file.length / 1024).toFixed(0)} KB, ${sheet.height} px tall (${clips.map(c => c[0]).join(', ')})`);
}

const bosses = process.argv.slice(2);
for (const b of bosses.length ? bosses : Object.keys(BOSSES)) await render(b);
