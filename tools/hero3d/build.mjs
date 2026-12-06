// Renders the 3D hero models (tools/hero3d/<hero>.mjs) into 8-direction sprite sheets: every tag × facing ×
// frame, written as assets/sprites/<Hero>.aseprite with tags `<tag>_<dir>` (8 facings per tag), plus preview
// sheets in .verify/hero3d/ (one per tag: a row per facing). Then run node tools/ase2sprites.mjs.
//
//   node tools/hero3d/build.mjs                    all heroes, all tags
//   node tools/hero3d/build.mjs archer --tags walk,attack --preview    previews only, no .aseprite
//   --tags walk,attack   --dirs S,E   limit tags / facings (preview only: a sheet always gets every tag and facing)
//   --scale 3   render at 3× resolution (preview only)   --workers N

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Worker, isMainThread, parentPort } from 'node:worker_threads';
import { renderCell, CELL } from './render.mjs';
import { DIRS } from '../sprite-dirs.mjs';
import { encodePng } from '../png.mjs';
import { writeAse } from '../ase-write.mjs';
import archer from './archer.mjs';
import mage from './mage.mjs';
import barbarian from './barbarian.mjs';

const MODELS = { barbarian, mage, archer };
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

// poses and springs of one tag: t runs [0, 1) on loops (frame n wraps to 0) and [0, 1] on one-shots
function tagFrames(model, tagName) {
  const tag = model.TAGS[tagName], n = tag.n;
  const poses = Array.from({ length: n }, (_, i) => tag.pose(tag.loop ? i / n : i / (n - 1)));
  const sec = model.secondary(poses, tag.ms / 1000, tag.loop);
  return { poses, sec };
}

if (!isMainThread) {
  const cache = {};
  parentPort.on('message', ({ hero, tag, i, dir, scale }) => {
    const model = MODELS[hero], key = hero + tag;
    const { poses, sec } = cache[key] || (cache[key] = tagFrames(model, tag));
    const px = renderCell(model.build(poses[i], sec[i]), dir, scale);
    parentPort.postMessage({ px }, [px.buffer]);
  });
} else {
  const args = process.argv.slice(2), opt = (k) => { const i = args.indexOf('--' + k); return i >= 0 ? args[i + 1] : null; };
  const VALUED = ['--tags', '--dirs', '--workers', '--scale'];
  const heroes = args.filter((a, i) => !a.startsWith('--') && !VALUED.includes(args[i - 1]));
  const preview = args.includes('--preview'), scale = +(opt('scale') || 1);
  const fail = (msg) => { console.error(msg); process.exit(1); };
  if (!preview) for (const k of ['tags', 'dirs', 'scale']) if (opt(k)) fail(`--${k} only works with --preview (a sheet needs every tag and facing at 1×)`);
  for (const h of heroes) if (!MODELS[h]) fail(`unknown hero "${h}" (expected ${Object.keys(MODELS).join(', ')})`);
  const dirs = (opt('dirs') ? opt('dirs').split(',') : DIRS).map((d) => DIRS.indexOf(d));
  const nWorkers = +(opt('workers') || Math.max(1, os.cpus().length - 1));
  const pool = Array.from({ length: nWorkers }, () => new Worker(fileURLToPath(import.meta.url)));
  // a model that throws in a worker would otherwise leave its job pending forever
  for (const w of pool) w.on('error', (e) => { console.error(e); process.exit(1); });
  const queue = [], results = new Map();
  const render = (job) => new Promise((res) => queue.push({ job, res }));
  let idle = [...pool];
  const pump = () => {
    while (idle.length && queue.length) {
      const w = idle.pop(), { job, res } = queue.shift();
      w.once('message', ({ px }) => { res(Buffer.from(px)); idle.push(w); pump(); });
      w.postMessage(job);
    }
  };

  for (const hero of heroes.length ? heroes : Object.keys(MODELS)) {
    const model = MODELS[hero], tags = opt('tags') ? opt('tags').split(',') : Object.keys(model.TAGS);
    const t0 = Date.now(), jobs = [];
    for (const tag of tags) for (const dir of (preview ? dirs : DIRS.map((_, k) => k)))
      for (let i = 0; i < model.TAGS[tag].n; i++) jobs.push({ hero, tag, i, dir, scale: preview ? scale : 1 });
    const done = jobs.map((j) => render(j));
    pump();
    const px = await Promise.all(done);
    jobs.forEach((j, k) => results.set(`${hero}/${j.tag}/${j.dir}/${j.i}`, px[k]));
    console.log(`${hero}: rendered ${jobs.length} frames in ${((Date.now() - t0) / 1000).toFixed(1)} s`);

    // preview sheets: one per tag, a row per facing, on a ground colour
    const S = CELL * (preview ? scale : 1), BG = [118, 108, 82], outDir = path.join(ROOT, '.verify', 'hero3d');
    fs.mkdirSync(outDir, { recursive: true });
    for (const tag of tags) {
      const n = model.TAGS[tag].n, rows = preview ? dirs : DIRS.map((_, k) => k), W = S * n, Hh = S * rows.length, img = Buffer.alloc(W * Hh * 4);
      rows.forEach((dir, r) => { for (let i = 0; i < n; i++) {
        const src = results.get(`${hero}/${tag}/${dir}/${i}`);
        for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
          const s = (y * S + x) * 4, d = ((r * S + y) * W + i * S + x) * 4, a = src[s + 3] / 255;
          for (let c = 0; c < 3; c++) img[d + c] = src[s + c] * a + BG[c] * (1 - a);
          img[d + 3] = 255;
        }
      } });
      fs.writeFileSync(path.join(outDir, `${hero}-${tag}.png`), encodePng(W, Hh, img));
    }
    if (preview) continue;
    // the .aseprite: tag-major, then facing in DIRS order
    const frames = [], aseTags = [];
    for (const tag of tags) for (let dir = 0; dir < DIRS.length; dir++) {
      const n = model.TAGS[tag].n;
      aseTags.push([`${tag}_${DIRS[dir]}`, frames.length, frames.length + n - 1]);
      for (let i = 0; i < n; i++) frames.push({ px: results.get(`${hero}/${tag}/${dir}/${i}`), ms: model.TAGS[tag].ms });
    }
    writeAse(path.join(ROOT, 'assets', 'sprites', model.file), CELL, frames, aseTags);
  }
  for (const w of pool) w.terminate();
}
