// Renders the world models into src/world-sprites.js (global WORLD_SPRITES): an 8-facing sheet per unit
// (tools/world3d/units.mjs: tags idle, walk, attack, death) and a still per structure, tree and rock
// (tools/world3d/props.mjs), as base64 PNG data URIs so the game still runs from file://. Previews go to
// .verify/world3d/.
//
//   node tools/world3d/build.mjs                 everything
//   node tools/world3d/build.mjs grunt keep      only these (the others are kept from the current file)
//   --preview                                    previews only, src/world-sprites.js untouched
//   --workers N                                  render threads (default: cores - 1; fewer use less memory)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Worker, isMainThread, parentPort } from 'node:worker_threads';
import { encodePng } from '../png.mjs';
import { DIRS } from '../sprite-dirs.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const OUT = path.join(ROOT, 'src', 'world-sprites.js'), PREVIEW = path.join(ROOT, '.verify', 'world3d');
const UNIT_PPU = 36;      // units and structures: drawn at CONFIG.view.worldSprite.scale (24 px/m in the world)
const GROUND_PPU = 30;    // trees and rocks are baked into the ground texture, painted at 1.25× the world (Terrain.SCALE)
const MAX_TEX = 4096;

if (!isMainThread) {
  const { render, scaled } = await import('./lib.mjs');
  const { UNITS, TAG_SPEC, tagPoses, buildUnit } = await import('./units.mjs');
  const { PROPS } = await import('./props.mjs');
  const poses = {};
  parentPort.on('message', (job) => {
    let out;
    if (job.kind === 'unit') {
      const key = job.name + job.tag, P = poses[key] || (poses[key] = tagPoses(UNITS[job.name], job.tag));
      out = render(buildUnit(job.name, P[job.i]), { ...UNITS[job.name].view, dir: job.dir, ppu: UNIT_PPU, ss: 2 });
    } else {
      const [build, v] = PROPS[job.name], k = v.k || 1, m = k === 1 ? build() : scaled(build(), k);
      out = render(m, { bound: v.bound * k, top: v.top * k, amb: v.amb, dir: 2, ppu: k === 1 ? UNIT_PPU : GROUND_PPU, ss: 3 });
    }
    parentPort.postMessage(out, [out.px.buffer]);
  });
} else {
  const { UNITS, TAG_SPEC } = await import('./units.mjs');
  const { PROPS } = await import('./props.mjs');
  const args = process.argv.slice(2), preview = args.includes('--preview'), wi = args.indexOf('--workers');
  const nWorkers = wi >= 0 ? +args[wi + 1] : Math.max(1, os.cpus().length - 1);
  const names = args.filter((a, i) => !a.startsWith('--') && !(wi >= 0 && i === wi + 1));
  for (const n of names) if (!UNITS[n] && !PROPS[n]) { console.error(`unknown model "${n}"`); process.exit(1); }
  const pick = (all) => Object.keys(all).filter((n) => !names.length || names.includes(n));

  const pool = Array.from({ length: nWorkers }, () => new Worker(fileURLToPath(import.meta.url)));
  for (const w of pool) w.on('error', (e) => { console.error(e); process.exit(1); });
  const queue = [], idle = [...pool];
  const pump = () => {
    while (idle.length && queue.length) {
      const w = idle.pop(), { job, res } = queue.shift();
      w.once('message', (m) => { res({ ...m, px: Buffer.from(m.px) }); idle.push(w); pump(); });
      w.postMessage(job);
    }
  };
  const render = (job) => new Promise((res) => { queue.push({ job, res }); pump(); });

  const sheet = (cells, W, H, name) => {
    const cols = Math.min(cells.length, Math.floor(MAX_TEX / W)), SW = W * cols, SH = H * Math.ceil(cells.length / cols);
    if (SH > MAX_TEX) throw new Error(`${name}: ${cells.length} frames of ${W}×${H} need ${SW}×${SH}, over ${MAX_TEX} px`);
    const img = Buffer.alloc(SW * SH * 4);
    cells.forEach((c, i) => { const x = (i % cols) * W, y0 = Math.floor(i / cols) * H; for (let y = 0; y < H; y++) c.copy(img, ((y0 + y) * SW + x) * 4, y * W * 4, (y + 1) * W * 4); });
    return encodePng(SW, SH, img);
  };
  // a preview on the ground colour: one row per facing (units) or the still
  const BG = [118, 108, 82];
  const previewPng = (rows, W, H, file) => {
    const cols = Math.max(...rows.map((r) => r.length)), PW = W * cols, PH = H * rows.length, img = Buffer.alloc(PW * PH * 4);
    for (let i = 0; i < PW * PH; i++) img.set([...BG, 255], i * 4);
    rows.forEach((r, ry) => r.forEach((c, cx) => { for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const s = (y * W + x) * 4, d = ((ry * H + y) * PW + cx * W + x) * 4, a = c[s + 3] / 255;
      for (let k = 0; k < 3; k++) img[d + k] = c[s + k] * a + img[d + k] * (1 - a);
    } }));
    fs.writeFileSync(file, encodePng(PW, PH, img));
  };
  const dataUri = (png) => 'data:image/png;base64,' + png.toString('base64');
  // px from the feet up to the highest solid pixel: where the game puts bars, marks and shots
  const heightOf = (px, w, oy) => { for (let y = 0; y < oy; y++) for (let x = 0; x < w; x++) if (px[(y * w + x) * 4 + 3] === 255) return oy - y; return 0; };
  fs.mkdirSync(PREVIEW, { recursive: true });

  const result = { units: {}, props: {} }, t0 = Date.now();
  await Promise.all([
    ...pick(UNITS).map(async (name) => {
      const jobs = [];
      for (const tag of Object.keys(TAG_SPEC)) for (let dir = 0; dir < DIRS.length; dir++) for (let i = 0; i < TAG_SPEC[tag].n; i++) jobs.push({ kind: 'unit', name, tag, dir, i });
      const cells = await Promise.all(jobs.map(render)), { w, h, ox, oy } = cells[0];
      const tags = {}, durations = [];
      jobs.forEach((j, k) => { const key = j.tag + '_' + DIRS[j.dir]; tags[key] = tags[key] ? [tags[key][0], k] : [k, k]; durations.push(TAG_SPEC[j.tag].ms); });
      previewPng(DIRS.map((_, d) => cells.filter((_, k) => jobs[k].dir === d).map((c) => c.px)), w, h, path.join(PREVIEW, name + '.png'));
      const idleS = cells[jobs.findIndex((j) => j.tag === 'idle' && DIRS[j.dir] === 'S')];
      result.units[name] = { frameW: w, frameH: h, ox, oy, height: heightOf(idleS.px, w, oy), dirs: DIRS, tags, durations, hit: TAG_SPEC.attack.hit, src: dataUri(sheet(cells.map((c) => c.px), w, h, name)) };
      console.log(`${name}: ${cells.length} frames of ${w}×${h}`);
    }),
    ...pick(PROPS).map(async (name) => {
      const c = await render({ kind: 'prop', name });
      previewPng([[c.px]], c.w, c.h, path.join(PREVIEW, name + '.png'));
      result.props[name] = { w: c.w, h: c.h, ox: c.ox, oy: c.oy, height: heightOf(c.px, c.w, c.oy), ppu: (PROPS[name][1].k || 1) === 1 ? UNIT_PPU : GROUND_PPU, src: dataUri(encodePng(c.w, c.h, c.px)) };
      console.log(`${name}: ${c.w}×${c.h}`);
    }),
  ]);
  for (const w of pool) w.terminate();
  console.log(`rendered in ${((Date.now() - t0) / 1000).toFixed(0)} s; previews in .verify/world3d/`);
  if (preview) process.exit(0);

  // a partial build keeps the current file's other entries
  let prev = { units: {}, props: {} };
  if (names.length && fs.existsSync(OUT)) prev = JSON.parse(fs.readFileSync(OUT, 'utf8').replace(/^[^{]*/, '').replace(/;\s*$/, ''));
  const all = { units: { ...prev.units, ...result.units }, props: { ...prev.props, ...result.props } };
  fs.writeFileSync(OUT, '// GENERATED by tools/world3d/build.mjs. Do not edit; rerun the tool.\nconst WORLD_SPRITES = ' + JSON.stringify(all) + ';\n');
  console.log('wrote', path.relative(ROOT, OUT), (fs.statSync(OUT).size / 1e6).toFixed(1), 'MB');
}
