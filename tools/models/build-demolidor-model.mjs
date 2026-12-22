// Builds the low-poly 3D model of the Kaiju "Demolidor": a heavy quadruped with boulder forearms cracked by lava and a crystal spine.
// Usage: node tools/models/build-demolidor-model.mjs [--check]     (--check prints how far the limbs, jaw and tail sink into other
//                                                                   parts, and the lowest point)
// Outputs:
//   - assets/models/demolidor.glb          (glTF 2.0: rigid node rig, clips idle / walking / attack / death)
//   - assets/models/demolidor-viewer.html  (viewer.html with the model embedded; opens straight from disk)
//
// "L" is the creature's left (+X). Proportions are measured on the reference image, whose profile shows that side.

import {
  add, sub, mul, dot, cross, len, norm, lerp, smooth, qmul, qinv, qrot, qbasis, euler, nlerp, flat, track, burst, createMech, solveLimb, ID, SIDES,
} from './mech-kit.mjs';

const MATERIALS = {
  hide:         { color: 0x744a7a },
  hideLight:    { color: 0x9a6ea0 },
  hideDark:     { color: 0x4e3656 },
  hideDeep:     { color: 0x33243a },
  stone:        { color: 0xa87460 },
  stoneAlt:     { color: 0xb9866c },
  stoneLight:   { color: 0xdcae92 },
  stoneDark:    { color: 0x704c4a },
  crystal:      { color: 0xfa6f06, emissive: 0x4a1600 },
  crystalLight: { color: 0xfdae0c, emissive: 0x5a3000 },
  crystalEdge:  { color: 0xffe07a, emissive: 0x6a4a10 },
  crystalDark:  { color: 0xb23013, emissive: 0x2c0800 },
  bone:         { color: 0xd39c60 },
  boneLight:    { color: 0xf6cf94 },
  boneDark:     { color: 0x8d5c3a },
  mouth:        { color: 0x35101c },
  flesh:        { color: 0x96293a },
  tongue:       { color: 0xd04a58 },
  black:        { color: 0x140c16 },
  lava:         { color: 0xff7a10, emissive: 0xd84a00 },
  lavaHot:      { color: 0xffd23c, emissive: 0xf0a010 },
  eye:          { color: 0xffb014, emissive: 0xe07c00 },
  eyeHot:       { color: 0xfff6b0, emissive: 0xf0dc70 },
  outline:      { color: 0x0f0a14, unlit: true },
};
const mech = createMech({ name: 'demolidor', title: 'Demolidor', materials: MATERIALS, edges: {
  hide: ['hideLight', 'hideDark'], hideDark: ['hide', 'hideDeep'], stone: ['stoneLight', 'stoneDark'], stoneAlt: ['stoneLight', 'stoneDark'],
  crystal: ['crystalLight', 'crystalDark'], crystalLight: ['crystalEdge', 'crystal'], bone: ['boneLight', 'boneDark'], tongue: ['tongue', 'flesh'],
} });
const { node, chain, part } = mech;

// ---------------------------------------------------------------------------
// Rig. Joint positions are in model space at rest; geometry is stored relative to its joint.
// ---------------------------------------------------------------------------
const ROOT = 'demolidor';
const HIPS = [0, 1.85, -1.2], CHEST = [0, 2.2, -0.1], NECK = [[0, 2.4, 1.05], [0, 2.55, 1.5]], HEAD = [0, 2.6, 1.9], JAW = [0, 2.2, 2.08], TONGUE = [0, 1.98, 2.3];
const ANKLE = 0.36;
// Legs: root joint and the joint it hangs from, bone lengths, the way the knee points and the standing ankle.
const LEGS = {
  FL: { s: 1, front: true, up: 'chest', root: [1.22, 2.4, 0.5], a: 1.0, b: 1.34, pole: [0.35, 0.1, -1], foot: [1.68, ANKLE, 1.05] },
  FR: { s: -1, front: true, up: 'chest', root: [-1.22, 2.4, 0.5], a: 1.0, b: 1.34, pole: [-0.35, 0.1, -1], foot: [-1.68, ANKLE, 1.3] },
  HL: { s: 1, up: 'hips', root: [0.86, 1.62, -1.25], a: 0.86, b: 0.86, pole: [0.45, 0, 1], foot: [1.3, ANKLE, -1.95] },
  HR: { s: -1, up: 'hips', root: [-0.86, 1.62, -1.25], a: 0.86, b: 0.86, pole: [-0.45, 0, 1], foot: [-1.3, ANKLE, -1.6] },
};
const JOINT = { hips: HIPS, chest: CHEST };
const TAIL = [[0, 1.62, -1.75], [0, 1.3, -2.15], [0, 1.1, -2.55], [0, 1.1, -2.93], [0, 1.32, -3.2]], TAIL_END = [0, 1.62, -3.32], TAIL_R = [0.56, 0.47, 0.4, 0.33, 0.27, 0.16];
// Spine crystals: joint, front and back end of the ridge [y, z], half width.
const SPINE = [
  { id: 'spine0', up: 'chest', from: [3.5, 0.95], to: [3.84, -0.5], w: 0.66 },
  { id: 'spine1', up: 'chest', from: [3.56, -0.02], to: [3.36, -1.25], w: 0.8 },
  { id: 'spine2', up: 'hips', from: [3.24, -0.76], to: [2.76, -1.86], w: 0.7 },
  { id: 'spine3', up: 'hips', from: [2.74, -1.4], to: [2.2, -2.26], w: 0.5 },
];

node(ROOT, null);
node('hips', ROOT, HIPS);
node('chest', 'hips', sub(CHEST, HIPS));
chain('neck', 'chest', CHEST, NECK);
node('head', 'neck1', sub(HEAD, NECK[1]));
node('eyes', 'head');
node('jaw', 'head', sub(JAW, HEAD));
node('tongue', 'jaw', sub(TONGUE, JAW));
const CREST = [0, 3.05, 1.6];
node('crest', 'neck1', sub(CREST, NECK[1]));
for (const c of SPINE) node(c.id, c.up, sub([0, ...c.from], JOINT[c.up]));
const SHARDS = s => [s * 1.25, 2.85, 0.5];
const PLATE = s => [s * 0.85, 2.95, 0.66];
for (const [k, s] of SIDES) {
  node('plate' + k, 'chest', sub(PLATE(s), CHEST));
  node('shards' + k, 'plate' + k, sub(SHARDS(s), PLATE(s)));
}
for (const [k, l] of Object.entries(LEGS)) {
  node('upper' + k, l.up, sub(l.root, JOINT[l.up]));
  node('lower' + k, 'upper' + k, [0, -l.a, 0]);
  node('foot' + k, 'lower' + k, [0, -l.b, 0]);
  node('crack' + k, (l.front ? 'lower' : 'upper') + k);
  if (l.front) node('flare' + k, 'lower' + k);                                    // the cracks at full heat; hidden at rest
}
const tailIds = chain('tail', 'hips', HIPS, TAIL);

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
// Euler angles (degrees) of the rotation with these axes, for `slab`, which takes no quaternion.
const angles = (x, y, z) => [Math.atan2(-z[1], y[1]), Math.atan2(-x[2], x[0]), Math.asin(x[1])].map(v => v * 180 / Math.PI);
// Convex outline [[u, v], ...] on the plane through o with axes x and y, `t` thick along their normal.
function plank(p, mat, o, x, y, pts, t, opt) {
  const z = cross(x, y), m = pts.reduce((a, q) => [a[0] + q[0] / pts.length, a[1] + q[1] / pts.length], [0, 0]);
  const c = add(o, add(add(mul(x, m[0]), mul(y, m[1])), mul(z, t / 2)));
  p.slab(mat, 'z', pts.map(q => [q[0] - m[0] + c[0], q[1] - m[1] + c[1]]), c[2] - t / 2, c[2] + t / 2, { rot: angles(x, y, z), ...opt });
}
const rnd = i => { const v = Math.sin(i * 127.1 + 11.7) * 43758.5453; return v - Math.floor(v); };
// One chipped boulder lying on a surface: centre, outward normal, width (horizontal), height, thickness.
let stones = 0;
function stone(p, at, n, w, h, t, { spin = 0, mat, line } = {}) {
  const i = ++stones, z = norm(n), x0 = norm(cross(Math.abs(z[1]) > 0.97 ? [0, 0, 1] : [0, 1, 0], z)), y0 = cross(z, x0), k = spin * Math.PI / 180;
  const x = add(mul(x0, Math.cos(k)), mul(y0, Math.sin(k))), y = cross(z, x);
  const pts = Array.from({ length: 6 }, (_, j) => {
    const a = (j + 0.5 + (rnd(i * 9 + j) - 0.5) * 0.45) / 6 * Math.PI * 2, r = 1 + rnd(i * 5 + j * 3) * 0.12;
    return [Math.cos(a) * r * w / 2, Math.sin(a) * r * h / 2];
  });
  plank(p, mat || (i % 3 ? 'stone' : 'stoneAlt'), add(at, mul(z, -t * 0.55)), x, y, pts, t, { bev: Math.min(w, h) * 0.17, line });
}
// A crystal shard: a six-sided prism of radius r that swells from its base and comes to a bright point.
function shard(p, a, b, r, k = 0.55) {
  const m = add(a, mul(sub(b, a), k));
  p.pipe('crystal', a, m, r * 0.8, r, { sides: 6 });
  p.pipe('crystalLight', m, b, r, r * 0.08, { sides: 6 });
}
const polar = (az, el) => { const [a, e] = [az * Math.PI / 180, el * Math.PI / 180]; return [Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e)]; };
// Point and normal of an ellipsoid (centre c, radii r) in direction d.
function onEgg(c, r, d) {
  const k = 1 / Math.hypot(...d.map((v, i) => v / r[i]));
  return { p: add(c, mul(d, k)), n: norm(d.map((v, i) => v / r[i] ** 2)) };
}

// ---------------------------------------------------------------------------
// Trunk
// ---------------------------------------------------------------------------
function buildTrunk() {
  const h = part('hips', HIPS), c = part('chest', CHEST), n0 = part('neck0', NECK[0]), n1 = part('neck1', NECK[1]);
  loft(c, 'hideDark', [0, 2.2, 1.35], [0, 2.3, 0.2], [1.15, 1.35], [1.95, 1.85], { bev: 0.3 });
  loft(c, 'hideDark', [0, 2.3, 0.25], [0, 2.2, -0.75], [2.05, 1.85], [1.95, 1.65], { bev: 0.3 });
  loft(h, 'hideDark', [0, 2.15, -0.6], [0, 1.72, -1.95], [1.9, 1.5], [1.1, 1.0], { bev: 0.26 });
  loft(n0, 'hide', [0, 2.3, 0.85], [0, 2.48, 1.5], [1.5, 1.45], [1.25, 1.2], { bev: 0.26 });
  loft(n1, 'hide', [0, 2.48, 1.4], [0, 2.62, 1.95], [1.25, 1.2], [1.1, 0.9], { bev: 0.22 });
  // Ridges of hide under the throat and down the chest.
  for (const [p, y, z, w, tilt] of [[n1, 1.96, 1.62, 0.8, 58], [n0, 1.72, 1.36, 1.0, 40], [c, 1.46, 1.2, 0.96, 25], [c, 1.24, 0.92, 0.78, 55], [c, 1.14, 0.5, 0.66, 82]]) {
    p.box('hide', [0, y, z], [w, 0.34, 0.24], { rot: [tilt, 0, 0], bev: 0.09, bot: [0.8, 1] });
  }
  for (const [k, s] of SIDES) {
    // Neck and flank muscles.
    loft(n0, 'hide', [s * 0.62, 2.75, 1.0], [s * 0.56, 2.1, 1.5], [0.4, 0.44], [0.26, 0.3], { side: [0, 0, 1], bev: 0.12 });
    for (const [z, y, l] of [[-0.35, 1.95, 1.0], [-0.72, 1.92, 0.86]]) loft(c, 'hide', [s * 0.98, y + l / 2, z], [s * 0.82, y - l / 2, z + 0.08], [0.34, 0.24], [0.26, 0.2], { side: [0, 0, 1], bev: 0.08 });
    // Stone plates: over the shoulder, then down the back and flank, each row lapping the next.
    stone(c, [s * 0.92, 3.08, 0.75], [s * 0.6, 0.8, 0.14], 1.25, 0.95, 0.36);
    stone(part('plate' + k, PLATE(s)), [s * 1.4, 2.74, 0.66], [s * 0.86, 0.5, 0.18], 1.4, 0.92, 0.42, { spin: s * 6 });
    stone(c, [s * 1.2, 2.72, -0.3], [s * 0.82, 0.55, -0.12], 1.15, 0.8, 0.34, { spin: s * 14 });
    stone(c, [s * 0.84, 2.98, -0.3], [s * 0.6, 0.78, -0.1], 1.0, 0.7, 0.3);
    stone(h, [s * 1.0, 2.3, -0.98], [s * 0.85, 0.48, -0.2], 0.86, 0.68, 0.3, { spin: s * 24 });
    stone(h, [s * 0.8, 2.58, -0.98], [s * 0.65, 0.72, -0.2], 0.8, 0.62, 0.28);
    stone(h, [s * 0.76, 2.02, -1.56], [s * 0.74, 0.58, -0.35], 0.8, 0.62, 0.28, { spin: s * 26 });
    // Shoulder crystals, leaning in and back.
    const o = SHARDS(s), p = part('shards' + k, o);
    shard(p, [s * 1.46, 2.7, 0.62], [s * 1.0, 3.88, 0.05], 0.33);
    shard(p, [s * 1.14, 2.78, 0.88], [s * 0.74, 3.62, 0.46], 0.26);
    shard(p, [s * 1.5, 2.72, 0.14], [s * 1.34, 3.4, -0.4], 0.22);
  }
}

// ---------------------------------------------------------------------------
// Crystals down the spine: a roof of two leaves with a bright ridge, lifted at the back.
// ---------------------------------------------------------------------------
function buildSpine() {
  for (const { id, from, to, w } of SPINE) {
    const a = [0, ...from], b = [0, ...to], p = part(id, a), d = sub(b, a), l = len(d), y = norm(d), up = norm(cross(y, [1, 0, 0])), u = up[1] < 0 ? mul(up, -1) : up;
    for (const s of [-1, 1]) {
      const x = norm(add([s, 0, 0], mul(u, -0.55))), n = cross(x, y), t = 0.24;
      const o = n[1] > 0 ? add(a, mul(n, -t)) : a;                              // the outer face runs through the ridge
      const leaf = k => [[0, 0], [w * 0.75, l * 0.06], [w * 1.2, l * 0.5], [w * 1.05, l * 0.76], [0, l]].map(([i, j]) => [i * k, j * k + l * (1 - k) * 0.45]);
      plank(p, 'crystal', o, x, y, leaf(1), t, { bev: 0.07 });
      // A darker facet on the lower half of each leaf.
      const out = n[1] > 0 ? n : mul(n, -1), f = add(a, mul(out, n[1] > 0 ? 0.004 : 0.024));
      plank(p, 'crystalDark', f, x, y, [[w * 0.5, l * 0.72], [w * 0.98, l * 0.5], [w * 0.92, l * 0.7], [w * 0.16, l * 0.86]], 0.02, flat);
      plank(p, 'crystalLight', f, x, y, [[w * 0.1, l * 0.14], [w * 0.6, l * 0.14], [w * 0.52, l * 0.34], [w * 0.1, l * 0.44]], 0.02, flat);
    }
    loft(p, 'crystalLight', add(a, mul(u, 0.02)), add(b, mul(u, 0.02)), [0.12, 0.1], [0.05, 0.06], { bev: 0, line: false });
    loft(p, 'crystalDark', add(add(a, mul(u, -0.32)), mul(y, l * 0.1)), add(add(a, mul(u, -0.26)), mul(y, l * 0.7)), [w * 1.1, 0.3], [w * 0.8, 0.2], { bev: 0.04 });
  }
}

// ---------------------------------------------------------------------------
// Head and crest
// ---------------------------------------------------------------------------
function buildHead() {
  const c = part('crest', CREST), h = part('head', HEAD), e = part('eyes', HEAD), j = part('jaw', JAW), t = part('tongue', TONGUE);
  // The crest: a thick swept blade, a bright bevel along its top and a shaded rear.
  const blade = [[2.42, 3.0], [1.95, 3.98], [0.5, 4.42], [0.92, 3.86], [1.08, 3.2], [1.3, 3.0]];
  c.slab('crystal', 'x', blade, -0.56, 0.56, { bev: 0.12, narrow: 0.84 });
  for (const s of [-1, 1]) {
    loft(c, 'crystalDark', [s * 0.3, 3.16, 1.24], [s * 0.1, 4.08, 0.86], [0.3, 0.3], [0.1, 0.12], { side: [0, 0, 1], bev: 0.04, line: false });
    loft(c, 'crystalLight', [s * 0.32, 3.1, 2.05], [s * 0.14, 3.9, 1.72], [0.34, 0.3], [0.12, 0.14], { side: [0, 0, 1], bev: 0.07, line: false });
    shard(c, [s * 0.38, 2.98, 1.6], [s * 0.4, 3.74, 0.98], 0.21);
  }
  loft(c, 'crystalLight', [0, 3.1, 2.38], [0, 3.99, 1.95], [0.34, 0.08], [0.2, 0.08], { bev: 0.02, line: false });
  loft(c, 'crystalLight', [0, 3.99, 1.96], [0, 4.41, 0.55], [0.22, 0.08], [0.05, 0.05], { bev: 0.02, line: false });

  loft(h, 'hide', [0, 2.72, 1.65], [0, 2.7, 2.6], [1.16, 0.8], [0.92, 0.6], { bev: 0.18 });             // skull
  loft(h, 'hide', [0, 2.64, 2.45], [0, 2.52, 3.16], [0.84, 0.52], [0.56, 0.4], { bev: 0.12 });          // snout
  loft(h, 'hide', [0, 2.55, 3.06], [0, 2.36, 3.36], [0.56, 0.38], [0.34, 0.24], { bev: 0.08 });         // the hooked nose
  // Forehead crystal.
  h.slab('crystal', 'x', [[3.14, 2.66], [2.98, 3.02], [2.5, 3.4], [2.52, 3.08], [2.34, 2.92], [2.5, 2.72]], -0.25, 0.25, { bev: 0.07, narrow: 0.75 });
  loft(h, 'crystalLight', [0, 2.7, 3.13], [0, 3.02, 2.99], [0.07, 0.05], [0.1, 0.05], { bev: 0, line: false });
  loft(h, 'crystalLight', [0, 3.02, 2.99], [0, 3.39, 2.52], [0.1, 0.05], [0.04, 0.04], { bev: 0, line: false });
  for (const s of [-1, 1]) {
    // Brow running back into a swept horn of hide.
    horn(h, 'hide', [[[s * 0.16, 2.62, 3.02], 0.22, 0.16], [[s * 0.46, 2.84, 2.62], 0.36, 0.22], [[s * 0.62, 3.02, 2.1], 0.36, 0.34], [[s * 0.74, 3.32, 1.42], 0.1, 0.1]], { bev: 0.06 });
    h.box('black', [s * 0.42, 2.6, 2.6], [0.32, 0.28, 0.42], { bev: 0.08 });
    e.box('eye', [s * 0.47, 2.6, 2.7], [0.27, 0.2, 0.3], { bev: 0.07, line: false, rot: [0, 0, s * 26] });
    e.box('eyeHot', [s * 0.47, 2.6, 2.83], [0.1, 0.09, 0.06], { bev: 0.02, line: false });
    e.box('eyeHot', [s * 0.595, 2.6, 2.7], [0.05, 0.08, 0.09], { bev: 0.01, line: false });
    h.box('black', [s * 0.17, 2.55, 3.265], [0.11, 0.07, 0.05], { ...flat, rot: [-30, 0, s * 28] });      // nostrils
    // Upper lip, sagging toward the cheek, and the cheek itself.
    horn(h, 'hide', [[[s * 0.2, 2.34, 3.26], 0.14, 0.16], [[s * 0.33, 2.38, 2.9], 0.18, 0.2], [[s * 0.46, 2.36, 2.5], 0.2, 0.24], [[s * 0.55, 2.24, 2.12], 0.22, 0.34]], { bev: 0.05 });
    loft(h, 'hide', [s * 0.54, 2.62, 2.05], [s * 0.52, 2.12, 2.02], [0.56, 0.24], [0.4, 0.24], { side: [0, 0, 1], bev: 0.09 });
    for (const [x, y, z, l, r] of [[0.09, 2.27, 3.29, 0.15, 0.065], [0.24, 2.31, 3.12, 0.23, 0.075], [0.33, 2.31, 2.86, 0.15, 0.065], [0.41, 2.28, 2.6, 0.19, 0.07], [0.47, 2.24, 2.36, 0.13, 0.06]]) {
      h.pipe('bone', [s * x, y + 0.05, z], [s * x * 0.94, y - l, z], r, 0.012, { sides: 4 });
    }
    // Lower jaw: two sides meeting at the chin, flesh between the jaws, lower teeth.
    horn(j, 'hide', [[[s * 0.5, 2.18, 2.06], 0.22, 0.4], [[s * 0.44, 1.84, 2.4], 0.2, 0.34], [[s * 0.13, 1.52, 2.82], 0.2, 0.24]], { bev: 0.07 });
    j.box('flesh', [s * 0.43, 2.13, 2.26], [0.08, 0.46, 0.22], { bev: 0.02, rot: [-34, 0, 0], line: false });
    for (const [x, y, z, l, r] of [[0.08, 1.6, 2.86, 0.22, 0.06], [0.22, 1.68, 2.76, 0.25, 0.07], [0.33, 1.8, 2.6, 0.2, 0.065], [0.42, 1.94, 2.44, 0.2, 0.065]]) {
      j.pipe('bone', [s * x, y - 0.03, z], [s * x * 0.98, y + l, z + 0.08], r, 0.012, { sides: 4 });
    }
  }
  h.box('mouth', [0, 2.36, 2.6], [0.66, 0.1, 1.0], { bev: 0.02, line: false, rot: [4, 0, 0] });
  h.box('mouth', [0, 2.2, 2.0], [0.86, 0.56, 0.2], { bev: 0.04, line: false });
  loft(j, 'hideDark', [0, 1.92, 2.04], [0, 1.46, 2.74], [0.86, 0.16], [0.3, 0.14], { bev: 0.04 });
  loft(j, 'flesh', [0, 2.0, 2.1], [0, 1.56, 2.78], [0.78, 0.08], [0.24, 0.06], { bev: 0.02, line: false });
  loft(j, 'hide', [0, 1.54, 2.68], [0, 1.47, 2.9], [0.34, 0.2], [0.24, 0.14], { bev: 0.05 });            // chin
  loft(t, 'tongue', [0, 2.06, 2.2], [0, 1.84, 2.56], [0.36, 0.14], [0.34, 0.13], { bev: 0.04, line: false });
  loft(t, 'tongue', [0, 1.85, 2.53], [0, 1.74, 2.78], [0.34, 0.13], [0.16, 0.08], { bev: 0.03, line: false });
}

function buildTail() {
  const pts = [...TAIL, TAIL_END];
  tailIds.forEach((id, i) => {
    const p = part(id, TAIL[i]), a = pts[i], b = pts[i + 1], d = norm(sub(b, a)), up = norm(cross([1, 0, 0], d)), r0 = TAIL_R[i], r1 = TAIL_R[i + 1];
    const top = (k, r, x = 0) => add(add(a, mul(sub(b, a), k)), add(mul(up, r), [x, 0, 0]));
    loft(p, i % 2 ? 'hideDark' : 'hide', add(a, mul(d, i ? -0.05 : -0.2)), b, [r0 * 1.7, r0 * 1.6], [r1 * 1.7, r1 * 1.6], { bev: r1 * 0.45 });
    // Stone plates over the back and sides, lapping toward the tip.
    if (i < 4) for (const s of [-1, 1]) stone(p, top(0.55, r0 * 0.55, s * r0 * 0.68), add(mul(up, 0.75), [s, 0, 0]), r0 * 1.35, r0 * 1.15, 0.2);
    if (i > 0 && i < 4) shard(p, top(0.3, r0 * 0.62), top(1.0, r0 + 0.2), r0 * 0.3, 0.4);
  });
  // The tail ends in a tall crystal pointing up.
  const p = part(tailIds[4], TAIL[4]);
  shard(p, [0, 1.36, -3.12], [0, 2.2, -3.46], 0.24, 0.45);
  for (const s of [-1, 1]) shard(p, [s * 0.16, 1.32, -3.08], [s * 0.3, 1.82, -3.12], 0.13, 0.45);
  stone(p, [0, 1.36, -3.42], [0, -0.1, -1], 0.42, 0.5, 0.2);
}

// ---------------------------------------------------------------------------
// Legs. A front leg's elbow points back, so its joints face backwards: `m` turns natural coordinates (x outward, z forward) into theirs.
// ---------------------------------------------------------------------------
function buildLeg(k, { s, front, a, b }) {
  const m = front ? ([x, y, z]) => [-s * x, y, -z] : ([x, y, z]) => [s * x, y, z];
  const u = part('upper' + k), l = part('lower' + k), f = part('foot' + k, [0, ANKLE, 0]), g = part('crack' + k);
  // Glowing cracks: polylines of [azimuth from the front toward the outside, elevation] on an egg.
  const crack = (c, r, lift, w, lines) => lines.forEach(line => {
    const at = line.map(([az, el]) => { const { p, n } = onEgg(c, r, polar(az, el)); return m(add(p, mul(n, lift))); });
    for (let i = 1; i < at.length; i++) {
      g.pipe('lava', at[i - 1], at[i], w, w, { sides: 5, line: false });
      const n = norm(sub(mul(add(at[i - 1], at[i]), 0.5), m(c)));
      if (front) part('flare' + k).pipe('lavaHot', at[i - 1], at[i], w * 1.4, w * 1.4, { sides: 5, line: false });
      if (i < 4) g.pipe('lavaHot', add(at[i - 1], mul(n, w * 0.6)), add(at[i], mul(n, w * 0.6)), w * 0.6, w * 0.6, { sides: 4, line: false });
    }
  });
  if (front) {
    loft(u, 'hide', m([0, 0.12, 0]), m([0.04, -a * 1.05, 0.04]), [0.92, 1.0], [0.86, 0.92], { bev: 0.26 });
    u.box('hide', m([0.42, -0.42, 0.1]), [0.3, 0.74, 0.62], { bev: 0.13 });
    // The forearm: courses of boulders over a dark core, with lava in the joints between them.
    const c = [0.02, -0.5, 0.04], r = [0.78, 0.86, 0.84];
    l.box('hideDeep', m(c), mul(r, 1.62), { bev: 0.36 });
    const course = (el, w, h, azs) => azs.forEach(az => { const { p, n } = onEgg(c, r, polar(az, el)); stone(l, m(p), m(n), w, h, 0.34, { spin: (rnd(az + el) - 0.5) * 16 }); });
    course(38, 0.72, 0.62, [0, 60, 120, 180, 240, 300]);
    course(-4, 0.8, 0.62, [30, 90, 150, 210, 270, 330]);
    course(-44, 0.66, 0.58, [0, 60, 120, 180, 240, 300]);
    crack(c, r, 0.115, 0.068, [
      [[30, 62], [31, 40], [30, 19], [58, 13], [60, -8], [62, -24], [88, -30], [92, -52]],
      [[30, 19], [2, 13], [0, -8], [-4, -24]],
      [[58, 13], [90, 20], [91, 40], [96, 58]],
      [[62, -24], [32, -30], [30, -52]],
      [[90, 20], [120, 13], [121, -10]],
    ]);
  } else {
    loft(u, 'hide', m([0.02, 0.22, -0.02]), m([0.06, -a * 0.98, 0]), [0.8, 1.1], [0.74, 0.8], { bev: 0.26 });
    u.box('hide', m([0.36, -0.34, 0.06]), [0.34, 0.8, 0.74], { bev: 0.15 });
    crack([0.36, -0.34, 0.06], [0.17, 0.4, 0.37], 0, 0.035, [[[64, 34], [80, 12], [86, -10], [100, -30]]]);
    loft(l, 'hide', m([0, 0.08, 0.02]), m([0, -b * 0.62, -0.02]), [0.7, 0.74], [0.54, 0.52], { bev: 0.18 });
    loft(l, 'hide', m([0, -b * 0.5, -0.02]), m([0, -b * 1.02, 0]), [0.52, 0.5], [0.56, 0.56], { bev: 0.16 });
  }
  // Foot, drawn facing +Z in model orientation.
  const w = front ? 1.46 : 1.0, d = front ? 1 : 0.86, claws = front ? [-1.5, -0.5, 0.5, 1.5] : [-1, 0, 1], step = w / claws.length;
  loft(f, front ? 'hideDark' : 'hide', [0, 0.3, -0.46 * d], [0, 0.25, 0.62 * d], [w * 0.64, 0.56], [w, 0.4], { bev: 0.13 });
  claws.forEach((i, n) => {
    const x = i * step, in_ = Math.abs(i) < 1, z = (in_ ? 0.66 : 0.5) * d, big = front ? 1 : 0.84, out = x * 1.1;
    if (front) stone(f, [x, 0.46, z - 0.06], [0, 0.7, 0.8], step * 1.02, 0.4, 0.24, { line: in_ || undefined });
    else f.box('hide', [x, 0.36, z - 0.04], [step * 0.9, 0.34, 0.4], { bev: 0.11, rot: [16, 0, 0] });
    f.pipe('bone', [x, 0.33, z], [out, 0.31, z + 0.24 * big], 0.17 * big, 0.185 * big, { sides: 6 });
    f.pipe('bone', [out, 0.32, z + 0.19 * big], [out * 1.03, 0.05, z + 0.52 * big], 0.18 * big, 0.05, { sides: 6 });
  });
}

buildTrunk();
buildSpine();
buildHead();
buildTail();
for (const [k, l] of Object.entries(LEGS)) buildLeg(k, l);

// ---------------------------------------------------------------------------
// Posing
// ---------------------------------------------------------------------------
const TAU = Math.PI * 2, wave = (t, d = 0) => Math.sin((t - d) * TAU);
const restFoot = k => ({ p: LEGS[k].foot, q: euler([0, LEGS[k].s * (LEGS[k].front ? 5 : 12), 0]) });
const standing = () => Object.fromEntries(Object.keys(LEGS).map(k => [k, restFoot(k)]));
const TAIL_SEG = TAIL.map((p, i) => { const v = sub(TAIL[i + 1] || TAIL_END, p); return { l: len(v), d: norm(v) }; });
const arc = (a, b) => { const c = cross(a, b), w = 1 + dot(a, b), l = Math.hypot(...c, w); return [...mul(c, 1 / l), w / l]; };

// pose (all optional but feet): hips: offset, lean: their rotation; chest: its rotation; neck, head: [pitch, yaw, roll] added at each
// joint; skull: { q: the head's rotation in model space, k: how much it replaces `head` }; jaw: degrees it closes from the rest gape;
// tongue: pitch; tail(i): [pitch, yaw] of the way segment i points; limp: how much the tail sags; eyes, cracks, flare: sizes;
// feet: { p, q } of each ankle in model space; pole: { leg: way its knee points, relative to the joint it hangs from }.
const pulled = {};
function solve(pose) {
  const hips = { p: add(HIPS, pose.hips || [0, 0, 0]), q: pose.lean || ID }, chestQ = pose.chest || ID;
  const chest = { p: add(hips.p, qrot(hips.q, sub(CHEST, HIPS))), q: qmul(hips.q, chestQ) }, neck = euler(pose.neck || [0, 0, 0]);
  const out = { hips: { t: hips.p, q: hips.q }, chest: { q: chestQ }, neck0: { q: neck }, neck1: { q: neck }, head: { q: euler(pose.head || [0, 0, 0]) } };
  if (pose.skull) out.head.q = nlerp(out.head.q, qmul(qinv(qmul(chest.q, qmul(neck, neck))), pose.skull.q), pose.skull.k);
  out.jaw = { q: euler([9 - (pose.jaw || 0), 0, 0]) };
  out.tongue = { q: euler([pose.tongue || 0, 0, 0]) };
  out.eyes = { s: pose.eyes ?? 1 };
  for (const [k, l] of Object.entries(LEGS)) {
    const up = l.front ? chest : hips, from = add(up.p, qrot(up.q, sub(l.root, JOINT[l.up])));
    let foot = pose.feet[k];
    const far = len(sub(foot.p, from)), max = (l.a + l.b) * 0.995;
    if (far > max) { pulled[k] = Math.max(pulled[k] || 0, far - max); foot = { ...foot, p: add(from, mul(sub(foot.p, from), max / far)) }; }   // the foot is dragged along
    solveLimb(out, ['upper' + k, 'lower' + k, 'foot' + k], up.q, from, foot, l.a, l.b, qrot(up.q, pose.pole?.[k] || l.pole));
    if (l.front) {                                                              // the shoulder plate rides up over a forearm that folds into it
      const u = qmul(up.q, out['upper' + k].q), low = qmul(u, out['lower' + k].q), s = l.s;
      const rock = add(from, add(qrot(u, [0, -l.a, 0]), qrot(low, [-s * 0.02, -0.5, -0.04]))), gap = len(sub(rock, add(chest.p, qrot(chest.q, [s * 1.4, 0.5, 0.7]))));
      out['plate' + (s > 0 ? 'L' : 'R')] = { q: euler([0, 0, s * 40 * smooth((1.62 - gap) / 0.5)]) };
    }
    out['crack' + k] = { s: pose.cracks ?? 1 };
    if (l.front) out['flare' + k] = { s: pose.flare || 0 };
  }
  // Tail: every segment has a direction of its own and never goes through the ground.
  let at = add(hips.p, qrot(hips.q, sub(TAIL[0], HIPS))), up = hips.q;
  TAIL_SEG.forEach(({ l, d }, i) => {
    const [pitch, yaw] = pose.tail ? pose.tail(i) : [0, 0], rest = qrot(hips.q, d);
    let v = qrot(euler([0, yaw, 0]), qrot(qmul(hips.q, euler([pitch, 0, 0])), d));
    v = norm([v[0], v[1] - 0.9 * (pose.limp || 0), v[2]]);
    const y = Math.max(-0.98, (TAIL_R[i + 1] * 0.85 + 0.05 - at[1]) / l);
    if (v[1] < y) { const f = Math.sqrt(1 - y * y) / Math.hypot(v[0], v[2]); v = [v[0] * f, y, v[2] * f]; }
    const q = qmul(arc(rest, v), hips.q);
    out[tailIds[i]] = { q: qmul(qinv(up), q) };
    up = q;
    at = add(at, mul(v, l));
  });
  return out;
}

// One foot of the trot at phase ph: on the ground, sliding back at walking speed, for DUTY of the cycle, then swinging forward.
const DUTY = 0.56, STEP = 0.52, MID = { front: 1.14, hind: -1.84 };
function stride(k, ph, lift) {
  const { p: [x, , ], q } = restFoot(k), mid = LEGS[k].front ? MID.front : MID.hind, wide = LEGS[k].front ? 1.12 : 1;
  ph = ((ph % 1) + 1) % 1;
  if (ph < DUTY) return { p: [x * wide, ANKLE, mid + STEP - 2 * STEP * ph / DUTY], q };
  const u = (ph - DUTY) / (1 - DUTY), up = Math.sin(u * Math.PI);
  return { p: [x * (wide + 0.1 * up), ANKLE + (lift + 0.1 * (1 - u)) * up, mid - STEP + 2 * STEP * smooth(u)], q: qmul(q, euler([(1 - u) * up * 36 - u * up * 24, 0, 0])) };
}

// The corpse: where each limp leg ends up: ankle, foot [pitch, yaw, roll] and the way its knee points.
const LIMP = {
  FL: { p: [2.4, 0.46, 1.45], foot: [6, 44, 0], pole: [1, 0.5, -1] },
  FR: { p: [-2.4, 0.46, 2.2], foot: [6, -36, 0], pole: [0, 1, -0.3] },
  HL: { p: [1.95, ANKLE, -1.75], foot: [0, 62, 0], pole: [1, 0.2, 1] },
  HR: { p: [-1.95, ANKLE, -1.95], foot: [0, -70, 0], pole: [-1, 0.2, 1] },
};

const CLIPS = {
  // Heavy breathing between planted forearms, the head swaying low, the lava pulsing once per breath.
  idle: { time: 2.2, frames: 36, pose: t => {
    const out = (1 - Math.cos(t * TAU)) / 2, late = (1 - Math.cos((t - 0.08) * TAU)) / 2 - (1 - Math.cos(0.08 * TAU)) / 2 * (1 - out);
    return {
      hips: [0.07 * wave(t), -0.16 * out, 0], lean: euler([2 * out, 0, 1.5 * wave(t)]), chest: euler([4 * out, 0, -3 * wave(t)]),
      neck: [3 * late, 5 * wave(t), 0], head: [2 * out, 9 * wave(t), 4 * wave(t)], jaw: 16 * out, tongue: -5 * out,
      tail: i => [-3 * out, (3 + i * 4) * (wave(t, i * 0.05) + Math.sin(i * 0.05 * TAU) * Math.cos(t * TAU))], flare: 0.93 * smooth(out * 1.6) * (0.9 + 0.1 * out), feet: standing(),
      pole: { FL: [0.35 + 0.4 * out, 0.1, -1], FR: [-0.35 - 0.4 * out, 0.1, -1] },
    };
  } },
  // A driving trot on diagonal pairs, each forearm landing just before the hind foot across from it.
  walking: { time: 1.1, frames: 28, pose: t => {
    const beat = d => Math.cos((t - d) * TAU * 2);                               // 1 at each landing pair's lowest moment + d
    return {
      hips: [0.09 * wave(t, 0.02), -0.1 - 0.08 * beat(0.13), 0.04 * beat(0)], lean: euler([2 + 2.5 * beat(0.02), 5 * wave(t, 0.25), 4.5 * wave(t, 0.52)]),
      chest: euler([3 + 3.5 * beat(0.12), -8 * wave(t, 0.25), -10 * wave(t, 0.5)]),
      neck: [-1 - 3 * beat(0.2), 3 * wave(t, 0.3), 0], head: [-2 - 4 * beat(0.26), 2 * wave(t, 0.35), 4 * wave(t, 0.52)], jaw: 12 + 9 * beat(0.2), tongue: 6 * beat(0.3),
      tail: i => [4 * beat(0.2 + i * 0.05), (7 + i * 4.5) * wave(t, 0.35 + i * 0.07)],
      flare: 0.92 + 0.03 * beat(0.06),
      feet: { FL: stride('FL', t, 0.44), HR: stride('HR', t - 0.06, 0.38), FR: stride('FR', t + 0.5, 0.44), HL: stride('HL', t + 0.44, 0.38) },
      pole: { FL: [0.7, 0.1, -1], FR: [-0.7, 0.1, -1] },
    };
  } },
  // Rears up with both boulder forearms high, slams them down in front, stays on them a moment, then steps back to its stance.
  attack: { time: 0.9, frames: 36, pose: t => {
    const k = (...keys) => track(t, keys), hit = burst(t, 0.5, 6);
    const up = k([0, 0], [0.31, 1], [0.39, 1.06], [0.5, 0, 'fall'], [1, 0]), down = k([0, 0], [0.39, 0], [0.5, 1, 'fall'], [0.56, 0.86], [0.66, 0.95], [0.94, 0], [1, 0]);
    const paw = (key, from, to) => {
      const { p, q } = restFoot(key), s = LEGS[key].s, high = [s * 2.2, 4.3, 1.5], low = [s * 1.6, ANKLE, 2.05];
      if (t >= 0.5) { const u = smooth((t - from) / (to - from)), h = Math.sin(u * Math.PI); return { p: add(lerp(low, p, u), [s * 0.08 * h, 0.36 * h, 0]), q: qmul(q, euler([12 * h, 0, 0])) }; }
      return { p: k([0, p], [0.05, p], [0.31, high], [0.39, add(high, [0, 0.12, -0.1])], [0.5, low, 'fall']), q: qmul(q, euler([k([0, 0], [0.07, 0], [0.15, 22], [0.31, -60], [0.39, -70], [0.5, 0, 'fall'], [1, 0]), 0, 0])) };
    };
    return {
      hips: add(mul([0, -0.12, -0.3], up), mul([0, -0.1, 0.2], down)), lean: euler([-29 * up + 6 * down, 0, 0]), chest: euler([-20 * up + 9 * down, 0, 0]),
      neck: [-1 * up - 3 * down, 0, 0], head: [k([0, 0], [0.31, 6], [0.39, 2], [0.5, 6, 'fall'], [0.7, 0], [1, 0]), 0, 0],
      jaw: k([0, 0], [0.12, 14], [0.33, -8], [0.42, -8], [0.52, 30, 'fall'], [0.64, 28], [0.82, 4], [1, 0]), tongue: -8 * up,
      tail: i => [16 * up - 10 * down, (4 + i * 5) * track(Math.max(0, t - i * 0.012), [[0, 0], [0.32, 0.8], [0.56, -0.8], [0.8, 0.25], [1 - i * 0.012, 0]])],
      flare: Math.max(k([0, 0], [0.14, 0.9], [0.39, 1], [0.5, 1], [0.72, 0.93], [0.92, 0.86], [1, 0]), 1.06 * hit),
      feet: { ...standing(), FL: paw('FL', 0.66, 0.83), FR: paw('FR', 0.77, 0.94) },
      pole: Object.fromEntries(['FL', 'FR'].map(key => [key, lerp(lerp(LEGS[key].pole, [LEGS[key].s * 0.7, -1, -0.6], Math.min(1, up)), [LEGS[key].s, 0.6, -1], down)])),
    };
  } },
  // Jolts back, the forearms slide out from under it and the chest crashes down, the hindquarters follow and it slumps onto its right side.
  death: { time: 1.8, frames: 44, pose: t => {
    const k = (...keys) => track(t, keys), fore = k([0, 0], [0.14, 0], [0.5, 1, 'fall'], [1, 1]), hind = k([0, 0], [0.34, 0], [0.6, 1, 'fall'], [1, 1]);
    const slack = k([0, 0], [0.42, 0], [0.64, 1, 'fall'], [1, 1]), die = k([0, 1], [0.5, 1], [0.56, 0.6], [0.6, 0.95], [0.7, 0.4], [0.75, 0.8], [0.86, 0], [1, 0]);
    const splay = (key, u) => {
      const { p, q } = restFoot(key), e = LIMP[key];
      const at = lerp(p, e.p, u); at[1] += 0.04 * Math.sin(u * Math.PI);
      return { p: at, q: nlerp(q, euler(e.foot), u) };
    };
    return {
      hips: [k([0, 0], [0.5, 0], [0.64, -0.1], [1, -0.1]), k([0, 0], [0.09, -0.08], [0.2, -0.04], [0.5, -0.62, 'fall'], [0.62, -1.02, 'fall'], [0.68, -0.96], [0.75, -1.02, 'fall'], [1, -1.02]), k([0, 0], [0.09, -0.12], [0.5, 0.08], [1, 0.08])],
      lean: euler([k([0, 0], [0.09, -4], [0.2, -2], [0.5, 11, 'fall'], [0.62, 0, 'fall'], [1, 0]), 0, k([0, 0], [0.3, -4], [0.5, 3], [0.66, 9, 'fall'], [0.72, 7], [0.8, 9], [1, 9])]),
      chest: euler([k([0, 0], [0.09, -5], [0.22, 2], [0.5, 1, 'fall'], [1, 0]), 0, k([0, 0], [0.5, 0], [0.66, 4, 'fall'], [1, 4])]),
      neck: [k([0, 0], [0.09, -4], [0.24, 2], [0.48, -4], [0.64, 17, 'fall'], [0.7, 13], [0.78, 17, 'fall'], [1, 17]), k([0, 0], [0.5, 0], [0.7, -5], [1, -5]), 0],
      head: [k([0, 0], [0.09, -8], [0.24, 6], [0.48, -8], [1, -8]), 0, 0], skull: { k: slack, q: qmul(euler([0, -14, 0]), euler([12, 0, 36])) },
      jaw: k([0, 0], [0.09, -8], [0.3, 8], [0.5, 0], [0.64, 26, 'fall'], [1, 26]), tongue: 6 * slack,
      tail: i => [k([0, 0], [0.1, -8], [0.3, 4], [0.5, -10], [0.66, 0, 'fall'], [1, 0]), (3 + i * 4) * k([0, 0], [0.12, 1], [0.36, -1], [0.62, 1.4], [1, 1.4])],
      limp: slack, eyes: die, cracks: die > 0.05 ? 0.86 + 0.14 * die : 0, flare: t < 0.5 ? 0 : burst(t, 0.5, 5),
      feet: { FL: splay('FL', fore), FR: splay('FR', fore), HL: splay('HL', hind), HR: splay('HR', hind) },
      pole: Object.fromEntries(Object.keys(LEGS).map(key => [key, lerp(LEGS[key].pole, LIMP[key].pole, LEGS[key].front ? fore : hind)])),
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
  const fore = ['FL', 'FR'].flatMap(k => ['lower' + k, 'foot' + k]), hind = ['HL', 'HR'].flatMap(k => ['lower' + k, 'foot' + k]);
  const crystals = [...SPINE.map(c => c.id), 'crest', 'plateL', 'plateR', 'shardsL', 'shardsR'], trunk = ['hips', 'chest', 'neck0', 'neck1', ...crystals];
  mech.report({ clips: CLIPS, solve, groups: {
    fore: [fore, [...trunk, 'head', 'jaw']],
    hind: [hind, [...trunk, ...tailIds]],
    legs: [fore, ['upperHL', 'upperHR', ...hind]],
    arms: [['upperFL', 'upperFR'], ['neck1', 'head', 'jaw', 'crest', 'upperHL', 'upperHR']],
    tail: [tailIds.slice(1), [...trunk, 'upperHL', 'upperHR', ...hind]],
    head: [['head', 'jaw', 'tongue'], ['chest', 'neck0', 'plateL', 'plateR', 'shardsL', 'shardsR', 'upperFL', 'upperFR']],
    crest: [['crest'], ['chest', 'spine0', 'plateL', 'plateR', 'shardsL', 'shardsR']],
    jaw: [['jaw'], ['neck0', 'neck1', 'head'], { skip: (n, c) => n === 'head' && c[2] < 0.45 }],   // not the cheeks, where it hinges
  } });
}
