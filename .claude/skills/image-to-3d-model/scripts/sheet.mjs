// Measures a reference image and compares it with a model. Run from the repo root.
//   node sheet.mjs measure <image> <out.png> [--units 4.6] [--ground Y --ppu N --cx a,b,...]
//   node sheet.mjs compare <id> <image> <out.png> --ground Y --ppu N --cx a,b,... --views front,right,back,left [--clip idle --t 0]
//   node sheet.mjs shots <id> <out.png> "clip=walking&t=0.2&yaw=40&pitch=10" ... [--size 420x460] [--ppu 80]
// --wide: model units shown across each view in measure and compare (default 4.4; pass 7 to 9 for long tails and wings).
// --ground: image row of the soles. --ppu: image px per model unit. --cx: image column of each view's body axis.
// --views: where the character looks in each view (front, back, right or left of the image), or a camera yaw in degrees.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const { inChrome } = await import(pathToFileURL(path.resolve('tools/models/render.mjs')));
const args = process.argv.slice(2), opt = {}, pos = [];
for (let i = 0; i < args.length; i++) args[i].startsWith('--') ? (opt[args[i].slice(2)] = args[++i]) : pos.push(args[i]);
const nums = v => v?.split(',').map(Number);
const image = file => `data:image/${/\.jpe?g$/i.test(file) ? 'jpeg' : path.extname(file).slice(1).toLowerCase()};base64,${fs.readFileSync(file).toString('base64')}`;
const model = id => fs.readFileSync(`assets/models/${id}.glb`).toString('base64');
const save = (file, png) => { fs.mkdirSync(path.dirname(path.resolve(file)), { recursive: true }); fs.writeFileSync(file, png); console.log('wrote', file); };

// Page helper: half-unit grid over a tile whose model origin is at (ox, oy); labels are model coordinates.
const GRID = `const grid = (ctx, x, y, w, h, ox, oy, ppu) => {
  ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip(); ctx.font = '11px sans-serif'; ctx.lineWidth = 1;
  const line = (a, b, c, d, whole, zero) => { ctx.strokeStyle = zero ? '#f0f' : whole ? '#0ffa' : '#0ff4'; ctx.beginPath(); ctx.moveTo(a, b); ctx.lineTo(c, d); ctx.stroke(); };
  const label = (t, a, b) => { ctx.fillStyle = '#000b'; ctx.fillRect(a, b - 10, ctx.measureText(t).width + 4, 13); ctx.fillStyle = '#fff'; ctx.fillText(t, a + 2, b); };
  for (let k = -20; k <= 20; k++) {
    const u = k / 2, gx = x + ox + u * ppu, gy = y + oy - u * ppu;
    line(gx, y, gx, y + h, k % 2 === 0, k === 0); line(x, gy, x + w, gy, k % 2 === 0, k === 0);
    if (k % 2 === 0) { label(String(u), gx + 1, y + h - 4); label(String(u), x + 1, gy - 2); }
  }
  ctx.restore();
};`;

async function detect(file) {
  return JSON.parse(await inChrome(`
    const img = await loadImage(data.src), c = canvas(img.naturalWidth, img.naturalHeight), g = c.getContext('2d');
    g.drawImage(img, 0, 0);
    const { width: W, height: H } = c, px = g.getImageData(0, 0, W, H).data;
    // Background: the most common colour along the border.
    const count = new Map(), key = i => (px[i] >> 4) << 8 | (px[i + 1] >> 4) << 4 | px[i + 2] >> 4;
    const border = [];
    for (let x = 0; x < W; x++) border.push(x * 4, ((H - 1) * W + x) * 4);
    for (let y = 0; y < H; y++) border.push(y * W * 4, (y * W + W - 1) * 4);
    for (const i of border) { const k = key(i), e = count.get(k) || [0, i]; e[0]++; count.set(k, e); }
    const b = [...count.values()].sort((a, b) => b[0] - a[0])[0][1], bg = [px[b], px[b + 1], px[b + 2]];
    const on = (x, y) => { const i = (y * W + x) * 4; return px[i + 3] > 60 && Math.hypot(px[i] - bg[0], px[i + 1] - bg[1], px[i + 2] - bg[2]) > 48; };
    const cols = Array.from({ length: W }, (_, x) => { let n = 0; for (let y = 0; y < H; y++) n += on(x, y); return n > H * 0.006; });
    const runs = [], gap = W * 0.012;
    for (let x = 0; x < W; x++) if (cols[x]) { const r = runs.at(-1); if (r && x - r[1] <= gap) r[1] = x; else runs.push([x, x]); }
    const views = runs.filter(r => r[1] - r[0] > W * 0.04).map(([x0, x1]) => {
      let y0 = H, y1 = 0;
      for (let y = 0; y < H; y++) { let n = 0; for (let x = x0; x <= x1; x++) n += on(x, y); if (n > 2) { y0 = Math.min(y0, y); y1 = y; } }
      let sum = 0, n = 0;                                 // body axis: centre of the top fifth, mostly the head
      for (let y = y0; y < y0 + (y1 - y0) * 0.2; y++) for (let x = x0; x <= x1; x++) if (on(x, y)) { sum += x; n++; }
      return { x0, x1, top: y0, bottom: y1, axis: Math.round(sum / n) };
    });
    const tones = new Map();
    for (let y = 0; y < H; y += 2) for (let x = 0; x < W; x += 2) if (on(x, y)) { const i = (y * W + x) * 4, k = (px[i] >> 5) << 6 | (px[i + 1] >> 5) << 3 | px[i + 2] >> 5, e = tones.get(k) || [0, 0, 0, 0]; e[0]++; for (let j = 0; j < 3; j++) e[j + 1] += px[i + j]; tones.set(k, e); }
    const total = [...tones.values()].reduce((s, e) => s + e[0], 0);
    const colors = [...tones.values()].sort((a, b) => b[0] - a[0]).slice(0, 14).map(e => '#' + e.slice(1).map(v => Math.round(v / e[0]).toString(16).padStart(2, '0')).join('') + ' ' + (e[0] / total * 100).toFixed(0) + '%');
    return JSON.stringify({ W, H, views, colors });`, { src: image(file) }));
}

const [mode, ...rest] = pos;
if (mode === 'measure') {
  const [file, out] = rest, found = await detect(file);
  console.log(`${found.W}x${found.H}, ${found.views.length} view(s)`);
  for (const v of found.views) console.log(' ', JSON.stringify(v));
  console.log('colours:', found.colors.join(', '));
  if (!found.views.length && !opt.cx) throw new Error('no view stands out from the background: pass --ground, --ppu and --cx yourself');
  const ground = +(opt.ground ?? Math.max(...found.views.map(v => v.bottom)));
  const ppu = +(opt.ppu ?? ((ground - Math.min(...found.views.map(v => v.top))) / +(opt.units ?? 4.6)).toFixed(1));
  const cx = nums(opt.cx) ?? found.views.map(v => v.axis);
  console.log(`use: --ground ${ground} --ppu ${ppu} --cx ${cx.join(',')}`);
  save(out, await inChrome(`${GRID}
    const { cx, ground, ppu, wide } = data, img = await loadImage(data.src), P = 130, w = wide * P, h = 5.8 * P, k = P / ppu, n = Math.min(2, cx.length);
    const c = canvas(w * n, h * Math.ceil(cx.length / n)), g = c.getContext('2d');
    cx.forEach((x, i) => {
      const X = i % n * w, Y = Math.floor(i / n) * h, ox = w / 2, oy = 5.4 * P;
      g.save(); g.beginPath(); g.rect(X, Y, w, h); g.clip(); g.drawImage(img, X + ox - x * k, Y + oy - ground * k, img.naturalWidth * k, img.naturalHeight * k); g.restore();
      grid(g, X, Y, w, h, ox, oy, P);
    });
    return c;`, { src: image(file), cx, ground, ppu, wide: +(opt.wide || 4.4) }));
} else if (mode === 'compare') {
  const [id, file, out] = rest, cx = nums(opt.cx), YAW = { front: 0, back: 180, right: -90, left: 90 };
  if (!cx || !opt.ground || !opt.ppu || !opt.views) throw new Error('compare needs --ground, --ppu, --cx and --views (measure prints the first three)');
  const yaws = opt.views.split(',').map(v => YAW[v] ?? +v);
  if (yaws.length !== cx.length || yaws.some(Number.isNaN)) throw new Error('--views needs one name or yaw per --cx');
  save(out, await inChrome(`${GRID}
    const { cx, ground, ppu, yaws, view, wide } = data, img = await loadImage(data.src), m = await loadModel(data.glb);
    const P = Math.min(90, 1900 / cx.length / wide), w = Math.round(wide * P), h = Math.round(5.6 * P), k = P / ppu, ox = w / 2, oy = Math.round(5.2 * P);
    const c = canvas(w * cx.length, h * 3), g = c.getContext('2d');
    g.fillStyle = '#777'; g.fillRect(0, 0, c.width, c.height);
    cx.forEach((x, i) => {
      const X = i * w, ref = Y => { g.save(); g.beginPath(); g.rect(X, Y, w, h); g.clip(); g.drawImage(img, X + ox - x * k, Y + oy - ground * k, img.naturalWidth * k, img.naturalHeight * k); g.restore(); };
      const mine = (Y, a = 1) => { g.globalAlpha = a; m.draw(g, { ...view, yaw: yaws[i], ppu: P, ox, oy }, X, Y, w, h); g.globalAlpha = 1; };
      ref(0); mine(h); ref(2 * h); mine(2 * h, 0.5);
      for (const Y of [0, h, 2 * h]) grid(g, X, Y, w, h, ox, oy, P);
    });
    return c;`, { src: image(file), glb: model(id), cx, ground: +opt.ground, ppu: +opt.ppu, yaws, wide: +(opt.wide || 4.4), view: { clip: opt.clip || 'idle', t: +(opt.t || 0) } }));
} else if (mode === 'shots') {
  const [id, out, ...shots] = rest, [w, h] = (opt.size || '420x460').split('x').map(Number);
  const views = shots.map(s => Object.fromEntries([...new URLSearchParams(s)].map(([k, v]) => [k, k === 'clip' ? v : +v])));
  save(out, await inChrome(`
    const m = await loadModel(data.glb), { views, w, h } = data, n = Math.min(4, views.length), c = canvas(w * n, h * Math.ceil(views.length / n)), g = c.getContext('2d');
    g.fillStyle = '#6b7280'; g.fillRect(0, 0, c.width, c.height); g.font = '13px sans-serif';
    views.forEach((v, i) => {
      const x = i % n * w, y = Math.floor(i / n) * h;
      m.draw(g, { ppu: data.ppu, oy: h * 0.88, ...v }, x, y, w, h);
      g.fillStyle = '#fff'; g.fillText(data.labels[i], x + 6, y + 16);
    });
    return c;`, { glb: model(id), views, labels: shots, w, h, ppu: +(opt.ppu || 80) }));
} else { console.error('usage: sheet.mjs measure | compare | shots (see the top of this file)'); process.exit(1); }
