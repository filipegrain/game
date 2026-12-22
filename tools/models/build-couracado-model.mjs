// Builds the low-poly 3D model of the Kaiju "Couraçado": a massive, low armoured turtle-dragon under a shell of boulders with glowing cracks.
// Usage: node tools/models/build-couracado-model.mjs [--check]     (--check prints how far the limbs, head, jaw and tail sink into
//                                                                    other parts, and the lowest point)
// Outputs:
//   - assets/models/couracado.glb          (glTF 2.0: rigid node rig with idle, walking, attack and death)
//   - assets/models/couracado-viewer.html  (viewer.html with the model embedded; opens straight from disk)
//
// "L" is the creature's left (+X). Proportions are measured on the reference image, whose profile stands with the right feet forward.

import {
  add, sub, mul, dot, cross, len, norm, lerp, smooth, nlerp, track, burst, qmul, qinv, qrot, qaxis, qbasis, euler, flat, createMech, solveLimb, ID, SIDES,
} from './mech-kit.mjs';

const MATERIALS = {
  stone:      { color: 0x9e6c68 },
  stoneLight: { color: 0xbf8a74 },
  stoneTop:   { color: 0xe2b594 },
  stoneDark:  { color: 0x664a58 },
  stoneDeep:  { color: 0x4a3644 },
  skin:       { color: 0x3b3f5c },
  skinLight:  { color: 0x4d5474 },
  skinDark:   { color: 0x2b2839 },
  crystal:    { color: 0x1fa9c8, emissive: 0x063448 },
  crystalLight: { color: 0x55dcf0, emissive: 0x0c4c60 },
  crystalDark:  { color: 0x176f8c, emissive: 0x031e2c },
  bone:       { color: 0xdcb07a },
  boneLight:  { color: 0xf8e0ae },
  boneDark:   { color: 0x96694c },
  mouth:      { color: 0x3a0f1e },
  tongue:     { color: 0xc03a4c },
  tongueLight:{ color: 0xe0606a },
  beak:       { color: 0xcfa07c },
  beakDark:   { color: 0x8a5f58 },
  // The crystals of the corpse, gone dark.
  dead:       { color: 0x33475a },
  deadLight:  { color: 0x4d6474 },
  deadDark:   { color: 0x243243 },
  black:      { color: 0x120f1a },
  glow:       { color: 0x20e6ea, emissive: 0x14c4cc },
  glowHot:    { color: 0xd8ffff, emissive: 0xb0f4f4 },
  outline:    { color: 0x0b0a14, unlit: true },
};
const mech = createMech({ name: 'couracado', title: 'Couraçado', materials: MATERIALS, edges: {
  stone: ['stoneLight', 'stoneDark'], stoneLight: ['stoneTop', 'stone'], stoneDark: ['stone', 'stoneDeep'], skin: ['skinLight', 'skinDark'],
  crystal: ['crystalLight', 'crystalDark'], crystalLight: ['glowHot', 'crystal'], dead: ['deadLight', 'deadDark'], deadLight: ['deadLight', 'dead'], bone: ['boneLight', 'boneDark'], tongue: ['tongueLight', 'mouth'], beak: ['stoneTop', 'beakDark'],
} });
const { node, chain, part } = mech;

// ---------------------------------------------------------------------------
// Rig. Joint positions are in model space at rest; geometry is stored relative to its joint.
// ---------------------------------------------------------------------------
const ROOT = 'couracado';
const HIPS = [0, 1.7, -1.2], CHEST = [0, 1.9, 0.3], SHELL = [0, 2.6, -0.4], NECK = [[0, 2.2, 1.2], [0, 2.35, 1.75]], HEAD = [0, 2.45, 2.2];
const JAW = [0, 2.06, 2.3], TONGUE = [0, 1.86, 2.45], ANKLE = 0.42;
// Legs: parent joint, root, bone lengths, the way the knee points and the standing ankle.
const LEGS = {
  FL: { s: 1, front: true, up: 'chest', root: [1.24, 2.05, 0.72], a: 0.95, b: 0.95, pole: [0.45, 0.1, -1], foot: [1.62, ANKLE, 1.0] },
  FR: { s: -1, front: true, up: 'chest', root: [-1.24, 2.05, 0.72], a: 0.95, b: 0.95, pole: [-0.45, 0.1, -1], foot: [-1.62, ANKLE, 1.5] },
  HL: { s: 1, up: 'hips', root: [1.14, 1.58, -1.4], a: 0.72, b: 0.72, pole: [0.45, 0, 1], foot: [1.58, ANKLE, -1.62] },
  HR: { s: -1, up: 'hips', root: [-1.14, 1.58, -1.4], a: 0.72, b: 0.72, pole: [-0.45, 0, 1], foot: [-1.58, ANKLE, -1.15] },
};
const JOINT = { hips: HIPS, chest: CHEST };
const TAIL = [[0, 1.35, -2.2], [0, 1.08, -2.68], [0, 0.98, -3.02], [0, 1.1, -3.34], [0, 1.42, -3.52]], TAIL_END = [0, 2.0, -3.5], TAIL_R = [0.64, 0.54, 0.46, 0.37, 0.29, 0.06];

node(ROOT, null);
node('hips', ROOT, HIPS);
node('chest', 'hips', sub(CHEST, HIPS));
node('shell', 'chest', sub(SHELL, CHEST));
node('cracks', 'shell');
chain('neck', 'chest', CHEST, NECK);
node('head', 'neck1', sub(HEAD, NECK[1]));
node('eyes', 'head');
node('jaw', 'head', sub(JAW, HEAD));
node('tongue', 'jaw', sub(TONGUE, JAW));
for (const [k, l] of Object.entries(LEGS)) {
  node('upper' + k, l.up, sub(l.root, JOINT[l.up]));
  node('lower' + k, 'upper' + k, [0, -l.a, 0]);
  node('foot' + k, 'lower' + k, [0, -l.b, 0]);
  node('vein' + k, 'lower' + k);
}
const tailIds = chain('tail', 'hips', HIPS, TAIL);
// The glow lines on moving parts have joints of their own, so that they can go out: GLOWS follow `cracks` in the poses.
const GLOWS = ['cracks'];
function glowOn(id, origin) { node('glow_' + id, id); GLOWS.push('glow_' + id); return part('glow_' + id, origin); }

// ---------------------------------------------------------------------------
// Shape helpers
// ---------------------------------------------------------------------------
// Tapered bevelled bar from a (w0 wide, h0 thick) to b (w1, h1); `side` is the way its width runs.
function loft(p, mat, a, b, [w0, h0], [w1, h1], { side = [1, 0, 0], bev = 0.06, ...o } = {}) {
  const y = norm(sub(b, a)), x = norm(sub(side, mul(y, dot(side, y)))), w = Math.max(w0, w1), h = Math.max(h0, h1);
  p.box(mat, mul(add(a, b), 0.5), [w, len(sub(b, a)), h], { q: qbasis(x, y, cross(x, y)), bot: [w0 / w, h0 / h], top: [w1 / w, h1 / h], bev, ...o });
}
// A row of tapering lofts through points: [[point, width, thickness], ...].
function horn(p, mat, pts, o) {
  for (let i = 1; i < pts.length; i++) loft(p, mat, pts[i - 1][0], pts[i][0], pts[i - 1].slice(1), pts[i].slice(1), o);
}
// Point and normal on a bevelled box (centre at 0) in direction d.
function surface([w, h, d], bev, dir) {
  const [a, b, c] = [w / 2, h / 2, d / 2], v = dir.map(Math.abs), r = Math.SQRT1_2, t = 1 / Math.sqrt(3);
  const planes = [[[1, 0, 0], a], [[0, 1, 0], b], [[0, 0, 1], c], [[r, r, 0], (a + b - bev) * r], [[r, 0, r], (a + c - bev) * r],
    [[0, r, r], (b + c - bev) * r], [[t, t, t], (a + b + c - 2 * bev) * t]];
  let best = Infinity, n;
  for (const [m, k] of planes) { const e = dot(m, v); if (e > 1e-6 && k / e < best) { best = k / e; n = m; } }
  return { p: mul(dir, best), n: norm(n.map((x, i) => (x * 0.6 + v[i] / len(v) * 0.4) * Math.sign(dir[i] || 1))) };
}
const polar = (az, el) => { const [a, e] = [az * Math.PI / 180, el * Math.PI / 180]; return [Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e)]; };
// A boulder lying on a surface with normal n: w wide, l long, t proud of it, turned by `turn` degrees about n.
function stone(p, mat, at, n, w, l, t = 0.13, turn = 0, o) {
  const z = norm(sub([0, 1, 0], mul(n, n[1]))), y = qrot(qaxis(n, turn), Math.abs(n[1]) > 0.97 ? [0, 0, 1] : z), x = cross(y, n);
  p.box(mat, add(at, mul(n, t / 2 - 0.07)), [w, t + 0.14, l], { q: qbasis(x, n, cross(x, n)), top: [0.7, 0.7], bev: 0, ...o });
}
// Boulders on a bevelled box: [azimuth from the front toward the outside, elevation, width, length, turn].
function cobble(p, c, size, bev, map, list) {
  list.forEach(([az, el, w, l, turn = 0], i) => {
    const { p: at, n } = surface(size, bev, map(polar(az, el)));
    stone(p, i % 3 === 1 ? 'stoneLight' : i % 3 ? 'stone' : 'stoneDark', add(map(c), at), n, w, l, 0.13, turn);
  });
}
const crackLine = (p, pts, r = 0.04) => { for (let i = 1; i < pts.length; i++) p.pipe(i % 4 === 2 ? 'glowHot' : 'glow', pts[i - 1], pts[i], r, r, { sides: 4, line: false }); };

// ---------------------------------------------------------------------------
// Shell: ridge height, half width and rim height along z; u runs from the ridge (0) to the rim (1).
// ---------------------------------------------------------------------------
const PROFILE = [[1.75, 3.2, 0.9, 2.55], [1.2, 3.62, 1.3, 2.4], [0.3, 3.94, 1.66, 2.2], [-0.5, 3.86, 1.84, 1.95], [-1.2, 3.46, 1.8, 1.72],
  [-1.9, 2.75, 1.45, 1.5], [-2.45, 2.1, 0.95, 1.3], [-2.66, 1.8, 0.66, 1.4]];
function dome(z, u, out = 0) {
  const i = Math.max(1, Math.min(PROFILE.length - 1, PROFILE.findIndex(r => r[0] <= z))), a = PROFILE[i - 1], b = PROFILE[i];
  const [, y, w, e] = lerp(a, b, (a[0] - z) / (a[0] - b[0])), k = u * Math.PI / 2;
  return [Math.sin(k) * (w + out), e + (y + out - e) * Math.cos(k), z];
}
function domeNormal(z, u) {
  const d = 0.05, n = norm(cross(sub(dome(z, u + d), dome(z, u - d)), sub(dome(z - d * 3, u), dome(z + d * 3, u))));
  return n[1] < 0 ? mul(n, -1) : n;
}
const PLATES = [];
function joint(id, at, x, y, tilt) {
  node(id, 'shell', sub(at, SHELL));
  PLATES.push({ id, z: at[2], q: qmul(qbasis(x, y, cross(x, y)), euler([-tilt, 0, 0])) });
  return part(id);
}
// A boulder on the flank: w along the shell, l down it, hinged at its upper edge. `skew` leans its lower edge toward the tail.
function boulder(id, z, u, s, w, l, { skew = 20, tilt = 8, t = 0.36, light, crack } = {}) {
  const n = domeNormal(z, u), d = 0.05, du = norm(sub(dome(z, u + d), dome(z, u - d))), k = skew * Math.PI / 180;
  const back = norm(sub([0, 0, -1], mul(n, -n[2]))), flip = v => [v[0] * s, v[1], v[2]];
  const y = mul(flip(norm(add(mul(du, Math.cos(k)), mul(back, Math.sin(k))))), -1), nn = flip(n), x = norm(cross(y, nn));
  const p = joint(id, add(flip(dome(z, u)), add(mul(y, l / 2), mul(nn, 0.08))), x, y, tilt), h = w / 2, m = light ? 'stoneLight' : 'stone', e = s;
  p.slab(m, 'z', [[-h * 0.62, 0.02], [h * 0.55, 0.06], [h, -l * 0.34], [h * 0.8, -l * 0.86], [h * 0.1, -l * 1.04], [-h * 0.78, -l * 0.88], [-h, -l * 0.4]], -t / 2, t / 2, { bev: 0.11 });
  // One lit facet and a crack in the stone.
  const f = t / 2 - 0.05;
  p.slab(light ? 'stoneTop' : 'stoneLight', 'z', [[-h * 0.45, -l * 0.16], [h * 0.42, -l * 0.12], [h * 0.62, -l * 0.36], [-h * 0.1 * e, -l * 0.52], [-h * 0.62, -l * 0.42]], f, f + 0.075, flat);
  const line = (a, b, mat = 'stoneDeep', r = 0.03) => loft(p, mat, [a[0] * h * e, a[1] * l, t / 2], [b[0] * h * e, b[1] * l, t / 2], [r, 0.05], [r, 0.05], { ...flat });
  if (light) { line([-0.1, -0.52], [0.16, -0.8]); line([-0.1, -0.52], [-0.5, -0.66]); }
  if (crack) { const p = glowOn(id), line = (a, b, mat, r) => loft(p, mat, [a[0] * h * e, a[1] * l, t / 2], [b[0] * h * e, b[1] * l, t / 2], [r, 0.05], [r, 0.05], { ...flat }); line([0.5, -0.1], [0.3, -0.42], 'glow', 0.06); line([0.3, -0.42], [0.62, -0.62], 'glowHot', 0.055); line([0.62, -0.62], [0.52, -0.86], 'glow', 0.06); }
}
// A roofed boulder on the ridge: two halves meeting in a crest, pointed forward. Hinged at its front edge.
function ridge(id, z, w, l, { tilt = 4, roof = 30, t = 0.34, lift = 0.1 } = {}) {
  const n = domeNormal(z, 0), y = norm(sub([0, 0, 1], mul(n, n[2]))), p = joint(id, add(dome(z, 0), add(mul(y, l / 2), mul(n, lift))), norm(cross(y, n)), y, tilt);
  for (const s of [-1, 1]) {
    const pts = [[-0.05, 0.1], [w * 0.62, -l * 0.12], [w, -l * 0.48], [w * 0.74, -l], [-0.05, -l * 0.84]], a = roof * Math.PI / 180;
    const cx = pts.reduce((k, q) => k + q[0], 0) / pts.length, dx = cx * (1 - Math.cos(a)), dz = -cx * Math.sin(a);
    p.slab('stoneLight', 'z', pts.map(([px, py]) => [(px - dx) * s, py]), dz - t / 2, dz + t / 2, { bev: 0.12, rot: [0, s * roof, 0] });
  }
  loft(p, 'stoneTop', [0, -0.02, t / 2 - 0.07], [0, -l * 0.74, t / 2 - 0.07], [0.12, 0.1], [0.2, 0.1], { bev: 0.03, line: false });
}
function buildShell() {
  const p = part('shell', SHELL), g = part('cracks', SHELL);
  for (let i = 1; i < PROFILE.length; i++) {                                    // the dark dome under the boulders, in bands
    const [z0, z1] = [PROFILE[i - 1][0], PROFILE[i][0]], zm = z0 + (z1 - z0) * (i < 3 ? 0.4 : 0.6);
    const half = [0, 0.25, 0.5, 0.75, 1].map(u => dome(zm, u, -0.1)), pts = [...half.map(([x, y]) => [x, y]), ...half.slice(1).reverse().map(([x, y]) => [-x, y])];
    p.slab('skinDark', 'z', pts, z1 - 0.04, z0 + 0.02, { bev: 0, line: false });
  }
  ridge('ridge0', 1.44, 0.82, 0.8, { tilt: -10, lift: 0.14, roof: 26 });
  ridge('ridge1', 0.24, 0.68, 1.4, { t: 0.42, lift: 0.18, roof: 34 });
  ridge('ridge2', -0.86, 0.86, 1.0, { lift: 0.14, roof: 28 });
  ridge('ridge3', -1.66, 1.06, 0.98, { roof: 30, lift: 0.12 });
  ridge('ridge4', -2.2, 0.92, 0.7, { roof: 36 });
  ridge('ridge5', -2.62, 0.72, 0.5, { roof: 42, t: 0.28 });
  for (const [k, s] of SIDES) {
    boulder('plateA0' + k, 1.06, 0.45, s, 1.1, 0.8, { light: true, skew: 8 });
    boulder('plateA1' + k, 0.0, 0.42, s, 1.06, 0.7, { skew: 10 });
    boulder('plateA2' + k, -0.94, 0.5, s, 0.96, 0.8, { light: true, skew: 24 });
    boulder('plateA3' + k, -1.66, 0.58, s, 0.9, 0.86, { skew: 30, light: true });
    boulder('plateB0' + k, 1.38, 0.86, s, 0.8, 0.98, { light: true, skew: 0, t: 0.32, tilt: 14 });
    boulder('plateB1' + k, 0.6, 0.86, s, 0.84, 0.76, { skew: 6, t: 0.32 });
    boulder('plateB2' + k, -0.36, 0.82, s, 1.4, 1.0, { light: true, skew: 14, t: 0.42, crack: true });
    boulder('plateB3' + k, -1.34, 0.94, s, 0.9, 0.8, { skew: 26, tilt: 12 });
    boulder('plateB4' + k, -2.0, 0.96, s, 0.72, 0.68, { skew: 34, tilt: 14, t: 0.3 });
    boulder('plateB5' + k, -2.38, 0.74, s, 0.62, 0.66, { skew: 36, tilt: 14, t: 0.26 });
    // Light leaking from the gaps between the boulders.
    const at = (z, u, h = 0.08) => { const [x, y] = dome(z, u, h); return [x * s, y, z]; };
    crackLine(g, [at(1.0, 0.72), at(0.72, 0.64), at(0.5, 0.7), at(0.2, 0.62), at(-0.1, 0.66), at(-0.36, 0.6), at(-0.6, 0.67), at(-0.86, 0.68), at(-1.0, 0.78), at(-1.24, 0.76), at(-1.42, 0.84), at(-1.7, 0.84)], 0.06);
    crackLine(g, [at(-0.42, 0.2, 0.1), at(-0.5, 0.32, 0.1), at(-0.4, 0.44, 0.1), at(-0.48, 0.6, 0.1)], 0.05);
    crackLine(g, [at(-1.0, 0.78), at(-0.92, 0.88, 0.1), at(-1.0, 0.94, 0.1), at(-0.94, 1, 0.1)], 0.055);
    crackLine(g, [at(-1.3, 0.3, 0.1), at(-1.42, 0.42, 0.1), at(-1.32, 0.56, 0.1), at(-1.4, 0.72, 0.1)], 0.05);
    crackLine(g, [at(0.52, 0.25, 0.1), at(0.6, 0.38, 0.1), at(0.5, 0.48, 0.1), at(0.56, 0.64, 0.1)], 0.05);
    crackLine(g, [at(-1.98, 0.5, 0.12), at(-2.08, 0.64, 0.12), at(-2.0, 0.78, 0.12), at(-2.1, 0.9, 0.12)], 0.055);
  }
}

// Crystals are drawn twice, on two joints: `crest_` lit and `dead_` dark, shown (by scale) one at a time.
const DEAD = { crystal: 'dead', crystalLight: 'deadLight', crystalDark: 'deadDark' }, CRESTS = [];
function crest(id, origin) {
  node('crest_' + id, id); node('dead_' + id, id); CRESTS.push(id);
  const lit = part('crest_' + id, origin), dead = part('dead_' + id, origin);
  return { box: (m, ...a) => { lit.box(m, ...a); dead.box(DEAD[m], ...a); } };
}

// ---------------------------------------------------------------------------
// Body, neck, head and tail
// ---------------------------------------------------------------------------
function buildBody() {
  const h = part('hips', HIPS), c = part('chest', CHEST), n0 = part('neck0', NECK[0]), n1 = part('neck1', NECK[1]), g = glowOn('neck0', NECK[0]), c0 = crest('neck0', NECK[0]), c1 = crest('neck1', NECK[1]);
  loft(c, 'skin', [0, 1.95, 1.25], [0, 1.75, -0.6], [1.7, 1.65], [2.2, 1.9], { bev: 0.34 });
  loft(h, 'skin', [0, 1.75, -0.4], [0, 1.45, -2.3], [2.2, 1.85], [1.3, 1.1], { bev: 0.32 });
  loft(n0, 'skin', [0, 2.1, 0.85], [0, 2.3, 1.72], [1.8, 1.55], [1.5, 1.32], { bev: 0.32 });
  loft(n1, 'skin', [0, 2.28, 1.6], [0, 2.42, 2.2], [1.46, 1.28], [1.26, 1.1], { bev: 0.28 });
  // Hidden inside the part in front or behind: they fill the bends when the neck stretches.
  loft(n0, 'skinDark', [0, 2.0, 0.45], [0, 2.12, 0.95], [1.5, 1.35], [1.6, 1.4], { bev: 0.3, line: false });
  loft(n1, 'skinDark', [0, 2.2, 1.25], [0, 2.3, 1.7], [1.36, 1.18], [1.36, 1.18], { bev: 0.28, line: false });
  loft(n1, 'skinDark', [0, 2.44, 2.1], [0, 2.52, 2.45], [1.14, 0.74], [1.08, 0.66], { bev: 0.2, line: false });
  // Belly folds.
  for (const [y, z, w, r] of [[1.32, 1.12, 1.3, 42], [1.02, 0.78, 1.4, 58]]) c.box('skinLight', [0, y, z], [w, 0.4, 0.2], { rot: [r, 0, 0], bev: 0.07 });
  for (const [z, w] of [[0.3, 1.5], [-0.25, 1.56]]) c.box('skinLight', [0, 0.93, z], [w, 0.24, 0.5], { bev: 0.07 });
  for (const [z, w] of [[-0.8, 1.5], [-1.35, 1.3]]) h.box('skinLight', [0, z < -1 ? 1.0 : 0.95, z], [w, 0.24, 0.5], { bev: 0.07 });
  // The crystal scales run on down the nape, fading into stone on the sides of the neck.
  for (const s of [-1, 1]) {
    for (const [p, y, z, x, m] of [[c0, 2.86, 1.42, 0.5, 'crystalDark'], [c1, 2.86, 1.9, 0.44, 'crystal']]) stone(p, m, [s * x, y, z], norm([s * 0.6, 0.8, 0.1]), 0.36, 0.46, 0.12, s * 10);
    for (const [p, y, z, x, m] of [[n0, 2.42, 1.4, 0.8, 'stoneDark'], [n0, 1.98, 1.42, 0.79, 'stoneDark'], [n1, 2.5, 1.86, 0.68, 'stone'], [n1, 2.08, 1.88, 0.66, 'stoneDark']]) stone(p, m, [s * x, y, z], norm([s, 0.15, 0.15]), 0.34, 0.36, 0.1, s * 12);
    crackLine(g, [[s * 0.72, 2.7, 1.6], [s * 0.77, 2.5, 1.66], [s * 0.77, 2.34, 1.58], [s * 0.77, 2.16, 1.66], [s * 0.76, 2.0, 1.6]], 0.035);
  }
  stone(c0, 'crystalDark', [0, 2.98, 1.42], norm([0, 1, -0.1]), 0.5, 0.5, 0.14);
  stone(c1, 'crystal', [0, 3.0, 1.88], norm([0, 1, -0.1]), 0.48, 0.5, 0.16);
}

function buildHead() {
  const h = part('head', HEAD), e = part('eyes', HEAD), j = part('jaw', JAW), t = part('tongue', TONGUE), c = crest('head', HEAD);
  loft(h, 'stone', [0, 2.62, 2.02], [0, 2.56, 2.84], [1.32, 0.96], [1.06, 0.72], { bev: 0.2 });          // skull
  loft(h, 'stone', [0, 2.55, 2.7], [0, 2.42, 3.32], [1.02, 0.62], [0.66, 0.5], { bev: 0.14 });           // muzzle
  // Beak: a hooked tan bill in front of the muzzle.
  loft(h, 'beak', [0, 2.46, 3.16], [0, 2.36, 3.54], [0.64, 0.5], [0.4, 0.36], { bev: 0.12 });
  loft(h, 'beak', [0, 2.42, 3.47], [0, 1.98, 3.62], [0.38, 0.3], [0.08, 0.08], { bev: 0.03 });
  for (const s of [-1, 1]) {
    h.box('black', [s * 0.235, 2.42, 3.42], [0.06, 0.09, 0.13], { ...flat, rot: [16, s * 16, 0] });            // nostrils
    // Lip, from the beak back to the cheek.
    horn(h, 'beak', [[[s * 0.22, 2.22, 3.5], 0.18, 0.16], [[s * 0.38, 2.24, 3.08], 0.18, 0.18], [[s * 0.52, 2.2, 2.6], 0.2, 0.22]], { bev: 0.04 });
    // Brow over a slanted, glowing eye in a dark socket.
    h.box('black', [s * 0.43, 2.56, 2.95], [0.28, 0.32, 0.46], { bev: 0.06, rot: [0, s * 14, 0] });
    e.box('glow', [s * 0.47, 2.52, 3.03], [0.26, 0.24, 0.36], { bev: 0.07, line: false, rot: [12, s * 22, s * 24] });
    e.box('glowHot', [s * 0.52, 2.52, 3.12], [0.17, 0.1, 0.22], { bev: 0.03, line: false, rot: [12, s * 22, s * 24] });
    loft(c, 'crystal', [s * 0.17, 2.56, 3.36], [s * 0.66, 2.92, 2.74], [0.2, 0.16], [0.4, 0.2], { side: [1, 0, 0.4 * s], bev: 0.05 });
    loft(h, 'stoneLight', [s * 0.6, 2.4, 2.98], [s * 0.7, 2.5, 2.46], [0.16, 0.16], [0.2, 0.26], { bev: 0.05 });
    // Cheek scales.
    for (const [x, y, z, w, l, m, r] of [[0.66, 2.62, 2.42, 0.4, 0.42, 'stoneLight', 14], [0.7, 2.2, 2.42, 0.34, 0.4, 'stoneLight', -8], [0.68, 2.44, 2.1, 0.36, 0.44, 'stone', 6], [0.62, 2.86, 2.16, 0.34, 0.38, 'crystalDark', 8]]) stone(m === 'crystalDark' ? c : h, m, [s * x, y, z], norm([s, 0.1, 0.12]), w, l, 0.13, s * r);
    // Crown: rows of crystal shards swept back, the last ones standing up.
    const shard = (x, y, z, l, w, up, m) => loft(c, m, [s * x, y, z], [s * x * 1.12, y + l * up, z - l], [w, 0.2], [w * 0.4, 0.08], { bev: 0.04 });
    shard(0.22, 2.76, 3.16, 0.52, 0.34, 0.42, 'crystalLight');
    shard(0.34, 2.94, 2.84, 0.54, 0.4, 0.26, 'crystal');
    shard(0.34, 3.0, 2.4, 0.52, 0.38, 0.28, 'crystalLight');
    shard(0.58, 2.88, 2.62, 0.52, 0.28, 0.22, 'crystalDark');
    // Upper teeth.
    for (const [x, y, z, l, r] of [[0.27, 2.18, 3.3, 0.17, 0.065], [0.36, 2.18, 3.04, 0.2, 0.07], [0.44, 2.15, 2.76, 0.16, 0.065]]) h.pipe('boneLight', [s * x, y + 0.03, z], [s * x * 0.94, y - l, z + 0.03], r, 0.012, { sides: 5 });
    // Lower jaw: a stone cheek tapering to a bony chin, with teeth.
    loft(j, 'stone', [s * 0.56, 2.08, 2.24], [s * 0.48, 1.7, 2.62], [0.26, 0.52], [0.24, 0.5], { bev: 0.09 });
    loft(j, 'stoneLight', [s * 0.49, 1.72, 2.54], [s * 0.16, 1.37, 3.12], [0.24, 0.46], [0.22, 0.28], { bev: 0.06 });
    for (const [x, y, z, l, r] of [[0.15, 1.5, 3.08, 0.2, 0.07], [0.29, 1.63, 2.9, 0.19, 0.07], [0.41, 1.79, 2.66, 0.17, 0.065]]) j.pipe('boneLight', [s * x, y - 0.03, z], [s * x * 0.96, y + l, z + 0.05], r, 0.012, { sides: 5 });
  }
  loft(c, 'crystalLight', [0, 2.62, 3.46], [0, 2.98, 2.92], [0.14, 0.12], [0.34, 0.16], { bev: 0.04 });    // the middle row, up to the crest
  loft(c, 'crystal', [0, 2.88, 3.04], [0, 3.2, 2.56], [0.32, 0.22], [0.14, 0.1], { bev: 0.05 });
  loft(c, 'crystalLight', [0, 2.96, 2.72], [0, 3.34, 2.16], [0.38, 0.28], [0.1, 0.08], { bev: 0.05 });
  loft(c, 'crystal', [0, 2.98, 2.34], [0, 3.24, 1.86], [0.4, 0.26], [0.1, 0.08], { bev: 0.05 });
  h.box('mouth', [0, 2.2, 2.86], [0.72, 0.1, 0.9], { bev: 0.02, line: false });
  h.box('mouth', [0, 2.06, 2.3], [0.92, 0.5, 0.24], { bev: 0.04, line: false });
  loft(j, 'stoneDark', [0, 1.74, 2.26], [0, 1.34, 3.0], [0.96, 0.18], [0.4, 0.16], { bev: 0.05 });
  loft(j, 'mouth', [0, 1.86, 2.3], [0, 1.46, 3.02], [0.86, 0.1], [0.3, 0.08], { bev: 0.02, line: false });
  loft(j, 'beak', [0, 1.4, 2.94], [0, 1.4, 3.24], [0.42, 0.26], [0.2, 0.2], { bev: 0.06 });                 // chin
  loft(t, 'tongue', [0, 1.9, 2.36], [0, 1.76, 2.74], [0.5, 0.16], [0.44, 0.16], { bev: 0.05, line: false });
  loft(t, 'tongue', [0, 1.77, 2.7], [0, 1.6, 3.02], [0.42, 0.15], [0.18, 0.1], { bev: 0.04, line: false });
}

function buildTail() {
  const pts = [...TAIL, TAIL_END];
  tailIds.forEach((id, i) => {
    const p = part(id, TAIL[i]), a = pts[i], b = pts[i + 1], d = norm(sub(b, a)), side = [1, 0, 0], up = norm(cross(side, d)), [r0, r1] = [TAIL_R[i], TAIL_R[i + 1]];
    const at = (k, x, r) => add(add(lerp(a, b, k), mul(up, r)), [x, 0, 0]);
    const last = i === TAIL.length - 1;
    loft(p, last ? 'stoneLight' : 'skin', at(i ? -0.05 : -0.3, 0, 0), b, [r0 * 1.7, r0 * 1.5], [r1 * 1.7, r1 * 1.5], { side, bev: r1 * 0.5 });
    if (last) return;
    loft(p, i % 2 ? 'stone' : 'stoneLight', at(-0.02, 0, r0 * 0.78), at(1, 0, r1 * 0.78 + 0.08), [r0 * 1.0, 0.16], [r1 * 1.25, 0.2], { side, bev: 0.05 });   // back
    for (const s of [-1, 1]) loft(p, i % 2 ? 'stoneDark' : 'stone', at(0.02, s * r0 * 0.8, r0 * 0.18), at(0.98, s * (r1 * 0.8 + 0.04), r1 * 0.18), [r0 * 0.9, 0.16], [r1 * 1.0, 0.18], { side: up, bev: 0.05 });
    if (i > 2) return;
    const g = glowOn(id, TAIL[i]);
    for (const s of [-1, 1]) crackLine(g, [at(0.1, s * r0 * 0.68, r0 * 0.72), at(0.9, s * r1 * 0.76, r1 * 0.72)], 0.045);
  });
}

// ---------------------------------------------------------------------------
// Legs. A front leg's elbow points back, so its joints face backwards: `m` turns natural coordinates (x outward, z forward) into theirs.
// ---------------------------------------------------------------------------
function buildLeg(k, { s, front }) {
  const m = front ? ([x, y, z]) => [-s * x, y, -z] : ([x, y, z]) => [s * x, y, z];
  const u = part('upper' + k), l = part('lower' + k), f = part('foot' + k, [0, ANKLE, 0]), v = part('vein' + k);
  const vein = (c, size, bev, pts) => crackLine(v, pts.map(([az, el]) => { const { p, n } = surface(size, bev, m(polar(az, el))); return add(add(m(c), p), mul(n, 0.03)); }), 0.042);
  if (front) {
    const S = [0.96, 1.16, 1.06], F = [0.88, 1.12, 0.92], cS = [0.04, -0.34, 0], cF = [0.02, -0.4, 0];
    u.box('skin', m(cS), S, { bev: 0.28 });
    cobble(u, cS, S, 0.28, m, [[62, 34, 0.72, 0.42, 8], [4, 34, 0.56, 0.4, -6], [122, 30, 0.54, 0.44, 4], [20, -10, 0.46, 0.5, 14], [72, -10, 0.56, 0.52, -10], [130, -14, 0.46, 0.48, 8], [48, -46, 0.42, 0.34, 20], [100, -46, 0.42, 0.34, -12]]);
    l.box('skin', m(cF), F, { bev: 0.26 });
    cobble(l, cF, F, 0.26, m, [[36, 22, 0.5, 0.56, 10], [-22, 14, 0.36, 0.46, -8], [92, 16, 0.52, 0.5, -6], [146, 10, 0.44, 0.5, 6], [8, -34, 0.44, 0.34, 6], [62, -36, 0.48, 0.34, -8], [116, -36, 0.46, 0.32, 8]]);
    vein(cF, F, 0.26, [[-8, 44], [2, 18], [6, -6], [34, -14], [62, -6], [64, 18], [70, 40]]);
    vein(cF, F, 0.26, [[62, -6], [92, -16], [120, -10], [122, 14]]);
  } else {
    const S = [0.92, 1.02, 1.12], F = [0.84, 0.86, 0.88], cS = [0.06, -0.3, 0.02], cF = [0.02, -0.34, -0.02];
    u.box('skin', m(cS), S, { bev: 0.28 });
    cobble(u, cS, S, 0.28, m, [[86, 26, 0.6, 0.46, 6], [26, 22, 0.5, 0.44, -10], [142, 22, 0.5, 0.46, 8], [58, -20, 0.48, 0.46, 12], [110, -18, 0.5, 0.46, -8], [8, -22, 0.44, 0.4, 6], [158, -22, 0.4, 0.42, 0]]);
    l.box('skin', m(cF), F, { bev: 0.24 });
    cobble(l, cF, F, 0.24, m, [[30, 2, 0.46, 0.44, 8], [84, 4, 0.48, 0.48, -8], [136, 2, 0.46, 0.44, 8], [184, 0, 0.4, 0.42, 0]]);
    vein(cF, F, 0.24, [[52, 40], [58, 16], [56, -10], [62, -34]]);
    vein(cF, F, 0.24, [[112, 36], [108, 8], [114, -22]]);
  }
  // Foot, drawn facing +Z in model orientation.
  const w = front ? 1.12 : 1.0, d = front ? 1 : 0.92;
  loft(f, 'stoneDark', [0, 0.27, -0.44 * d], [0, 0.24, 0.42 * d], [w * 0.7, 0.52], [w, 0.4], { bev: 0.16 });
  loft(f, 'stone', [0, 0.52, -0.2], [0, 0.4, 0.36 * d], [w * 0.7, 0.36], [w * 0.8, 0.28], { bev: 0.1 });
  for (const i of [-1, 0, 1]) stone(f, i ? 'stone' : 'stoneLight', [i * w * 0.31, 0.34, i ? -0.34 : -0.42 * d], norm([i * 0.6, 0.25, -1]), 0.36, 0.34, 0.1, i * 8);
  [-1, 0, 1].forEach(i => {
    const x = i * w * 0.34, z = (i ? 0.36 : 0.46) * d, r = 0.185 * (i ? 1 : 1.08);
    f.box('stone', [x, 0.42, z - 0.04], [w * 0.33, 0.3, 0.36], { bev: 0.09, rot: [18, i * 10, 0] });
    f.pipe('bone', [x, 0.33, z], [x * 1.08, 0.31, z + 0.2], r * 0.95, r, { sides: 6 });
    f.pipe('bone', [x * 1.08, 0.33, z + 0.14], [x * 1.14, 0.055, z + 0.46], r, 0.055, { sides: 6 });
  });
}

buildBody();
buildShell();
buildHead();
buildTail();
for (const [k, l] of Object.entries(LEGS)) buildLeg(k, l);

// ---------------------------------------------------------------------------
// Posing
// ---------------------------------------------------------------------------
const TAU = Math.PI * 2, wave = (t, d = 0) => Math.sin((t - d) * TAU);
const restFoot = k => ({ p: LEGS[k].foot, q: euler([0, LEGS[k].s * 9, 0]) });
const standing = () => Object.fromEntries(Object.keys(LEGS).map(k => [k, restFoot(k)]));
const rise = (foot, up, dz = 0, pitch = 0) => ({ p: add(foot.p, [0, up, dz]), q: qmul(foot.q, euler([pitch, 0, 0])) });
const TAIL_SEG = TAIL.map((p, i) => { const v = sub(TAIL[i + 1] || TAIL_END, p); return { l: len(v), d: norm(v) }; });
const arc = (a, b) => { const c = cross(a, b), w = 1 + dot(a, b), l = Math.hypot(...c, w); return [...mul(c, 1 / l), w / l]; };

// pose (all optional but feet): body: offset, lean: rotation of the trunk about the hips; shell: { t: offset, q };
// bristle: degrees every boulder stands out, or a function of its place along the shell (0 at the front, 1 at the back);
// prop: { boulder: degrees it alone is pushed up }; neck, head: [pitch, yaw, roll] added at each joint; reach: how far the neck
// stretches, droop: how far it sinks at the shoulders; skull: { q: the head's rotation in model space, k: how much it replaces `head` };
// jaw: degrees it closes from the gape at rest; tongue: pitch, loll: how far it hangs out; tail(i): [pitch, yaw] of the way segment i
// points, limp: how far the tail has fallen to TAIL_LIMP; eyes, cracks, veins: sizes of the glows;
// dark: 1 brings up the dark crystals inside the lit ones, 2 also puts out the lit ones; feet: { p, q } of each ankle;
// pole: { leg: way its knee points }.
const pulled = {};
const TAIL_LIMP = [6, 16, 30, 46, 62];                                         // heading of each segment of the dead tail
function solve(pose) {
  const out = {}, bodyP = add(HIPS, pose.body || [0, 0, 0]), lean = pose.lean || ID, bristle = pose.bristle || 0;
  out.hips = { t: bodyP, q: lean };
  out.shell = { t: add(sub(SHELL, CHEST), pose.shell?.t || [0, 0, 0]), q: pose.shell?.q || ID };
  PLATES.forEach(({ id, z, q }, i) => {
    const a = (typeof bristle === 'function' ? bristle((1.8 - z) / 4.4) : bristle) * (0.8 + 0.4 * ((i * 7) % 5) / 4) + (pose.prop?.[id] || 0);
    out[id] = { q: qmul(q, euler([id.startsWith('ridge') ? -a * 0.7 : -a, 0, 0])) };
  });
  const neck = pose.neck || [0, 0, 0], reach = pose.reach || 0;
  out.neck0 = { t: add(sub(NECK[0], CHEST), [0, -(pose.droop || 0), reach * 0.35]), q: euler(neck) };
  out.neck1 = { t: add(sub(NECK[1], NECK[0]), [0, 0, reach * 0.35]), q: euler(neck) };
  out.head = { t: add(sub(HEAD, NECK[1]), [0, 0, reach * 0.3]), q: euler(pose.head || [0, 0, 0]) };
  if (pose.skull) {                                                             // blend to a head lying in the world, whatever the neck does
    const up = qmul(lean, qmul(out.neck0.q, out.neck1.q));
    out.head.q = nlerp(out.head.q, qmul(qinv(up), pose.skull.q), pose.skull.k);
  }
  out.jaw = { q: euler([-(pose.jaw || 0), 0, 0]) };
  out.tongue = { t: add(sub(TONGUE, JAW), mul([-0.06, 0.08, 0.3], pose.loll || 0)), q: euler([pose.tongue || 0, 22 * (pose.loll || 0), 0]) };
  out.eyes = { s: pose.eyes ?? 1 };
  for (const id of CRESTS) { out['crest_' + id] = { s: pose.dark > 1 ? 0 : 1 }; out['dead_' + id] = { s: pose.dark ? 0.995 : 0 }; }
  for (const id of GLOWS) out[id] = { s: pose.cracks ?? 1 };
  for (const [k, l] of Object.entries(LEGS)) {
    const from = add(bodyP, qrot(lean, sub(l.root, HIPS)));
    let foot = pose.feet[k];
    const far = len(sub(foot.p, from)), max = (l.a + l.b) * 0.992;
    if (far > max) { pulled[k] = Math.max(pulled[k] || 0, far - max); foot = { ...foot, p: add(from, mul(sub(foot.p, from), max / far)) }; }   // the foot is dragged along
    solveLimb(out, ['upper' + k, 'lower' + k, 'foot' + k], lean, from, foot, l.a, l.b, pose.pole?.[k] || l.pole);
    out['vein' + k] = { s: pose.veins ?? 1 };
  }
  // Tail: every segment has a direction of its own and never goes through the ground.
  let at = add(bodyP, qrot(lean, sub(TAIL[0], HIPS))), up = lean;
  TAIL_SEG.forEach(({ l, d }, i) => {
    const [pitch, yaw] = pose.tail ? pose.tail(i) : [0, 0], h = TAIL_LIMP[i] * Math.PI / 180;
    let v = qrot(euler([0, yaw, 0]), qrot(qmul(lean, euler([pitch, 0, 0])), d));
    if (pose.limp) v = norm(lerp(v, [Math.sin(h), -0.5, -Math.cos(h)], pose.limp));
    const low = TAIL_R[i + 1] * 0.78 + 0.05, y = Math.max(-0.98, (low - at[1]) / l);
    if (v[1] < y) { const f = Math.sqrt(1 - y * y) / Math.hypot(v[0], v[2]); v = [v[0] * f, y, v[2] * f]; }
    const q = pose.tail || pose.limp || lean !== ID ? arc(d, v) : ID;
    out[tailIds[i]] = { q: qmul(qinv(up), q) };
    up = q;
    at = add(at, mul(v, l));
  });
  return out;
}

// One foot of the walk at phase ph: on the ground, sliding back at walking speed, for DUTY of the cycle, then swinging forward.
const DUTY = 0.7, STEP = 0.45, MID = { front: 1.25, hind: -1.385 };
function stride(k, ph, lift) {
  const { foot, front } = LEGS[k], q = restFoot(k).q, mid = front ? MID.front : MID.hind;
  ph = ((ph % 1) + 1) % 1;
  if (ph < DUTY) return { p: [foot[0], ANKLE, mid + STEP - 2 * STEP * ph / DUTY], q };
  const u = (ph - DUTY) / (1 - DUTY), up = Math.sin(u * Math.PI);
  return { p: [foot[0] * (1 + 0.05 * up), ANKLE + (lift + 0.2 * (1 - u)) * up, mid - STEP + 2 * STEP * smooth(u)], q: qmul(q, euler([(1 - u) * up * 34 - u * up * 18, 0, 0])) };
}

// The corpse: where each limp leg ends up, { ankle x and z, foot: [pitch, yaw, roll], knee: the way it points }. footHeight gives the
// ankle's height that puts the lowest of the foot's corners (FOOT) on the ground; `sink` takes off what the bevels leave under it.
const LIMP = {
  FL: { at: [2.75, 0.95], foot: [0, 62, -62], knee: [0.3, 0.5, -1], sink: 0.02 },
  FR: { at: [-2.55, 1.75], foot: [0, -40, 70], knee: [-0.5, 0.5, -1], sink: 0.02 },
  HL: { at: [2.25, -1.8], foot: [0, 112, -60], knee: [0.3, -0.6, 1], sink: 0.02 },
  HR: { at: [-2.1, -1.2], foot: [0, -90, 60], knee: [-0.3, -0.6, 1], sink: 0.02 },
};
const FOOT = [true, false].map(front => {
  const w = front ? 1.12 : 1, d = front ? 1 : 0.92, pts = [];
  for (const s of [-1, 1]) {
    for (const y of [0.1, 0.44]) pts.push([s * w * 0.35, y, -0.44 * d], [s * w * 0.5, y, 0.4 * d]);
    pts.push([s * w * 0.28, 0.01, -0.44 * d], [s * w * 0.4, 0.04, 0.42 * d], [s * w * 0.3, 0.68, -0.2], [s * w * 0.49, 0.5, 0.36 * d], [s * w * 0.45, 0.4, -0.42]);
    for (const i of [0, 1]) { const x = i * w * 0.34, z = (i ? 0.36 : 0.46) * d; pts.push([s * x * 1.14, 0, z + 0.46], [s * (x * 1.08 + 0.18), 0.33, z + 0.16], [s * x * 1.08, 0.5, z + 0.16]); }
  }
  return pts.map(([x, y, z]) => [x, y - ANKLE, z]);
});
const footHeight = (k, q) => -Math.min(...FOOT[LEGS[k].front ? 0 : 1].map(v => qrot(q, v)[1]));
const DOWN = -0.78;                                                              // how far the trunk sinks until the belly lies on the ground
const PROPPED = { plateB3L: 45, plateB3R: 28, plateB4L: 22, plateB4R: 14 };                                                             // boulders the limp shoulders and thighs push up, in degrees

const CLIPS = {
  // A deep breath: the trunk sinks and swells while the boulders lift one row after another, from the neck to the tail.
  idle: { time: 2, frames: 32, pose: t => {
    const b = 0.5 - 0.5 * Math.cos(t * TAU), ripple = u => { const k = (t - 0.4 * u) / 0.6; return k > 0 && k < 1 ? 28 * Math.sin(k * Math.PI) ** 2 : 0; };
    return {
      body: [0, -0.14 * b, 0], shell: { t: [0, 0.2 * b, 0], q: euler([-1.5 * b, 0, 0]) }, bristle: ripple,
      neck: [6 * b, 3 * wave(t), 0], head: [-3 * b, 3 * wave(t), 0], jaw: 13 * b, tongue: 5 * wave(t),
      tail: i => [0, (4 + i * 5) * wave(t) * (1 - 0.1 * i)], cracks: 1 + 0.045 * wave(t), eyes: 1 + 0.04 * b, veins: 1 + 0.03 * b, feet: standing(),
    };
  } },
  // A slow four-beat gait: hind left, front left, hind right, front right. The trunk drops and rolls onto each front foot as it lands.
  walking: { time: 1.5, frames: 36, pose: t => {
    const nod = Math.sin(t * TAU * 2), late = d => Math.sin((t - d) * TAU * 2);
    return {
      body: [0.14 * wave(t, 0.1), -0.13 + 0.06 * nod, 0], lean: euler([1.8 * Math.cos(t * TAU * 2), 3.5 * wave(t, 0.32), -4 * wave(t, 0.1)]),
      shell: { t: [0.05 * wave(t, 0.2), 0.05 + 0.03 * late(0.08), 0], q: euler([0, 0, -4 * wave(t, 0.18)]) }, bristle: u => 5 + 5 * late(0.1 + 0.15 * u),
      droop: 0.05, prop: { plateB3L: 9, plateB3R: 9, plateB4L: 6, plateB4R: 6 },
      neck: [3 + 3 * nod, 4 * wave(t, 0.55), 0], head: [-3 - 4 * late(0.08), 4 * wave(t, 0.62), 3 * wave(t, 0.1)], jaw: 8 + 6 * late(0.12), tongue: 5 * nod,
      tail: i => [3 * late(0.1 + i * 0.05), (6 + i * 5) * wave(t, 0.3 + i * 0.07)], cracks: 1 + 0.02 * late(0.1),
      feet: { HL: stride('HL', t + 0.95, 0.26), FL: stride('FL', t + 0.7, 0.36), HR: stride('HR', t + 0.45, 0.26), FR: stride('FR', t + 0.2, 0.36) },
    };
  } },
  // Sinks onto its haunches with the head drawn in under the shell and the right front leg raised, then throws its whole weight forward:
  // the head rams out, the jaws snap shut and the foot stamps down at 0.5.
  attack: { time: 1, frames: 30, pose: t => {
    const k = (...keys) => track(t, keys), hit = burst(t, 0.5, 9);
    const wind = k([0, 0], [0.32, 1], [0.41, 1.06], [0.5, 0, 'fall'], [1, 0]), blow = k([0, 0], [0.41, 0], [0.5, 1, 'fall'], [0.64, 0.92], [0.95, 0], [1, 0]);
    const paw = k([0, 0], [0.32, 1], [0.42, 1.08], [0.5, 0, 'fall'], [1, 0]);
    return {
      body: [0.14 * wind, -0.27 * wind - 0.2 * blow, -0.26 * wind + 0.4 * blow], lean: euler([-14 * wind + 6 * blow, -6 * wind + 4 * blow, -4 * wind + 2 * blow]),
      shell: { t: [0, 0.22 * wind - 0.1 * hit, -0.12 * wind + 0.12 * blow], q: euler([2.5 * wind + 3 * hit, 0, 0]) }, bristle: 10 * wind + 26 * blow + 8 * hit,
      neck: [6 * wind + 6 * blow, 0, 0], reach: -0.32 * wind + 0.6 * blow, droop: 0.2 * wind,
      head: [-1 * wind - 4 * blow, 0, 6 * wind - 4 * blow], jaw: k([0, 0], [0.3, 0], [0.44, 0], [0.5, 22, 'fall'], [0.64, 21], [0.85, 3], [1, 0]), tongue: k([0, 0], [0.4, -4], [0.5, 6], [1, 0]),
      tail: i => [-4 * wind + 8 * blow, (5 + i * 6) * track(Math.max(0, t - i * 0.012), [[0, 0], [0.34, 0.9], [0.56, -0.9], [0.8, 0.25], [1 - i * 0.012, 0]])],
      cracks: 1 + 0.03 * wind + 0.05 * blow + 0.03 * hit, eyes: 1 + 0.03 * wind + 0.05 * blow, veins: 1 + 0.06 * blow,
      feet: { ...standing(), FR: rise(restFoot('FR'), 1.45 * paw + k([0, 0], [0.7, 0], [0.82, 0.14], [0.95, 0], [1, 0]), k([0, 0], [0.32, 0.15], [0.42, 0.4], [0.5, 0.35, 'fall'], [0.7, 0.35], [0.95, 0], [1, 0]), k([0, 0], [0.16, 30], [0.32, -14], [0.44, -22], [0.5, 0], [1, 0])) },
    };
  } },
  // Reels back, then the legs fold one after another (hind right, front left, hind left, front right) until the shell crashes to the
  // ground at 0.5; it bounces once, the boulders jolt and settle, and the head drops flat as the light dies.
  death: { time: 1.8, frames: 44, pose: t => {
    const k = (...keys) => track(t, keys), land = burst(t, 0.5, 8);
    const slack = k([0, 0], [0.5, 0], [0.7, 1, 'fall'], [1, 1]), die = t < 0.5 ? 1 : k([0, 1], [0.5, 1], [0.56, 0.45], [0.61, 0.95], [0.7, 0.3], [0.75, 0.7], [0.86, 0], [1, 0]);
    const slump = k([0, 0], [0.42, 0], [0.5, 1, 'fall'], [0.57, 0.6], [0.65, 1, 'fall'], [1, 1]);
    const leg = (key, at) => {
      const { foot, pole } = LEGS[key], end = LIMP[key], out = k([0, 0], [at, 0], [at + 0.1, 0.35, 'fall'], [0.52, 1], [1, 1]), flop = k([0, 0], [at + 0.06, 0], [0.6, 1], [1, 1]);
      const q = nlerp(restFoot(key).q, euler(end.foot), flop), x = lerp([foot[0], foot[2]], end.at, out);
      return { foot: { p: [x[0], footHeight(key, q) - end.sink * flop + 0.07 * Math.sin(flop * Math.PI), x[1]], q }, pole: lerp(pole, end.knee, out) };
    };
    const legs = { HR: leg('HR', 0.12), FL: leg('FL', 0.2), HL: leg('HL', 0.3), FR: leg('FR', 0.36) };
    return {
      body: [k([0, 0], [0.24, -0.08], [0.36, 0.08], [0.5, 0], [1, 0]), k([0, 0], [0.05, -0.12], [0.14, -0.16], [0.24, -0.36, 'fall'], [0.36, -0.42], [0.4, -0.42], [0.5, DOWN, 'fall'], [0.57, DOWN + 0.1], [0.65, DOWN, 'fall'], [1, DOWN]), k([0, 0], [0.08, -0.06], [0.24, 0], [0.5, 0.08], [1, 0.08])],
      lean: euler([k([0, 0], [0.08, -5], [0.14, -4], [0.24, -8, 'fall'], [0.34, 6], [0.42, 3], [0.5, 0, 'fall'], [1, 0]), 0, k([0, 0], [0.12, 0], [0.24, 10, 'fall'], [0.36, -9], [0.5, 3, 'fall'], [0.57, -1], [0.65, 0, 'fall'], [1, 0])]),
      shell: { t: [0, 0.03 * slump, 0], q: euler([6.5 * slump, 0, 0]) },
      bristle: u => 14 * burst(t, 5 / 44, 9) + 34 * burst(t, 0.5, 9 + 3 * u) + 4 * slump, prop: Object.fromEntries(Object.entries(PROPPED).map(([id, a]) => [id, a * k([0, 0], [0.12, 0], [0.24, 1], [1, 1])])),
      neck: [k([0, 0], [0.08, -5], [0.24, 2], [0.36, 6], [0.5, -4], [0.7, 12.5, 'fall'], [0.76, 10], [0.82, 12.5, 'fall'], [1, 12.5]), k([0, 0], [0.24, 5], [0.36, -5], [0.7, 5], [1, 5]), 0],
      reach: k([0, 0], [0.36, 0], [0.5, 0.2], [0.7, 0.5], [1, 0.5]), droop: 0.31 * slack,
      head: [k([0, 0], [0.08, -2], [0.24, 6], [0.5, -10], [1, -10]), 0, k([0, 0], [0.24, 8], [0.36, -8], [1, 0])],
      skull: { k: slack, q: euler([2, 12, 9]) },
      jaw: k([0, 0], [0.08, -10], [0.3, 6], [0.5, -8], [0.7, 20, 'fall'], [1, 20]), tongue: 4 * slack, loll: slack,
      tail: i => [k([0, 0], [0.1, 10], [0.3, 0], [0.5, 12], [0.7, 0], [1, 0]), (3 + i * 4) * k([0, 0], [0.12, 1], [0.34, -1], [0.55, 0.6], [0.8, 0], [1, 0])], limp: slack,
      eyes: die, dark: t < 0.77 ? 0 : t < 0.79 ? 1 : 2, cracks: die > 0.05 ? 0.96 + 0.05 * die + 0.04 * land : 0, veins: die > 0.05 ? 1 : 0,
      feet: Object.fromEntries(Object.entries(legs).map(([key, l]) => [key, l.foot])), pole: Object.fromEntries(Object.entries(legs).map(([key, l]) => [key, l.pole])),
    };
  } },
};

mech.write({ clips: CLIPS, solve });
if (process.argv.includes('--check')) {
  for (const [clip, { frames, pose }] of Object.entries(CLIPS)) {
    for (const k in pulled) delete pulled[k];
    for (let i = 0; i <= frames; i++) solve(pose(i / frames));
    console.log(clip.padEnd(8), 'feet out of reach by', pulled);
  }
  const plates = PLATES.map(p => p.id), legs = (...keys) => keys.flatMap(k => ['lower' + k, 'foot' + k]), uppers = Object.keys(LEGS).map(k => 'upper' + k);
  // The thighs and shoulders are left out against the trunk and the shell: they are attached there and the rim rests on them.
  mech.report({ clips: CLIPS, solve, groups: {
    front: [legs('FL', 'FR'), ['hips', 'chest', 'neck0', 'neck1', 'head', 'jaw']],
    hind: [legs('HL', 'HR'), ['hips', 'chest', 'tail0', 'tail1']],
    legs: [legs('FL', 'FR'), ['upperHL', 'upperHR', ...legs('HL', 'HR')]],
    shell: [legs(...Object.keys(LEGS)), ['shell', ...plates]],
    head: [['head', 'jaw'], ['shell', ...plates, 'chest', ...uppers]],
    jaw: [['jaw', 'tongue'], ['neck0', 'neck1', 'head'], { skip: (n, c) => n === 'head' && c[2] < 0.3 }],   // not the skull, where it hinges
    tail: [tailIds.slice(1), ['hips', 'shell', ...plates, ...uppers, ...legs('HL', 'HR')]],
  } });
}
