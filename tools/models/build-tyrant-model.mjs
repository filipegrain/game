// Builds the low-poly 3D model of Agora F*deu, the final boss (id tyrant): a horned dragon-like Kaiju with a black hole in its chest.
// Usage: node tools/models/build-tyrant-model.mjs [--check]     (--check prints how far limbs, tail and jaw sink into the body,
//                                                                and the lowest point, per frame)
// Outputs:
//   - assets/models/tyrant.glb          (glTF 2.0: rigid node rig, clips idle / walking / attack / special / death)
//   - assets/models/tyrant-viewer.html  (viewer.html with the model embedded; opens straight from disk)
//
// "L" is the character's left (+X). Proportions are measured on the reference image; the head is thrust forward less than in
// its profile, so that the core stays visible under the jaw from the game's camera.

import {
  add, sub, mul, dot, cross, len, norm, lerp, smooth, qmul, qinv, qrot, qbasis, euler, nlerp, flat, track, burst, createMech, ID, SIDES,
  solveLimb, addExplosion,
} from './mech-kit.mjs';

// Colours sampled from the reference. `edges` gives a material a lighter top and a darker underside on its bevels.
const MATERIALS = {
  scale:      { color: 0x5246b2 },
  scaleLight: { color: 0x7468d8 },
  scaleDark:  { color: 0x362888 },
  hide:       { color: 0x40349a },
  flesh:      { color: 0x6a2896 },
  fleshLight: { color: 0x8a30ae },
  fleshDark:  { color: 0x35125a },
  tendril:    { color: 0xa62cc4 },
  bone:       { color: 0xd8a088 },
  boneLight:  { color: 0xf0c4a4 },
  boneDark:   { color: 0x9a6080 },
  tooth:      { color: 0xf8e6c4 },
  maw:        { color: 0x1c0a24 },
  tongue:     { color: 0xc04878 },
  glow:       { color: 0xff36ee, emissive: 0xc818c0 },
  glowHot:    { color: 0xffd8ff, emissive: 0xffa0ff },
  void:       { color: 0x090414, unlit: true },
  outline:    { color: 0x0e0820, unlit: true },
};

const mech = createMech({
  name: 'tyrant', title: 'Agora F*deu', materials: MATERIALS, outline: 0.034,
  edges: { scale: ['scaleLight', 'scaleDark'], hide: ['scale', 'scaleDark'], bone: ['boneLight', 'boneDark'], flesh: ['fleshLight', 'fleshDark'] },
});
const { node, part, chain } = mech;

// ---------------------------------------------------------------------------
// Rig. Joint positions are in model space at rest; body geometry is drawn in model space, limbs hang down their joints' own -Y.
// ---------------------------------------------------------------------------
const HIPS = [0, 1.8, -0.6], TORSO = [0, 1.95, -0.4], NECK0 = [0, 3.0, 0.7], NECK1 = [0, 3.22, 0.98], HEAD = [0, 3.4, 1.22], JAW = [0, 3.36, 1.42];
const CORE = [0, 2.13, 1.17];
const UPPER = 1.12, FORE = 1.32, THIGH = 1.0, SHIN = 0.95, ANKLE = 0.42;
const shoulder = s => [s * 1.18, 2.78, 0.25], hip = s => [s * 0.68, 1.72, -0.55], bladeAt = s => [s * 1.16, 3.2, 0.32];
const TAIL = [[0, 1.85, -1.15], [0, 1.6, -1.62], [0, 1.26, -2.08], [0.02, 0.9, -2.5], [0.1, 0.58, -2.88], [0.26, 0.34, -3.18]], TAIL_END = [0.52, 0.16, -3.36], TAIL_R = [0.62, 0.57, 0.48, 0.38, 0.28, 0.18, 0.05];
// Point at u (0..1) of a smooth curve through pts.
function along(pts, u) {
  const f = u * (pts.length - 1), i = Math.min(pts.length - 2, Math.floor(f)), k = f - i, at = j => pts[Math.max(0, Math.min(pts.length - 1, j))];
  const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
  return b.map((_, n) => b[n] + 0.5 * k * (c[n] - a[n] + k * (2 * a[n] - 5 * b[n] + 4 * c[n] - d[n] + k * (3 * (b[n] - c[n]) + d[n] - a[n]))));
}
// Tentacles of the back: name, joint they grow from, joints, tip, radius.
const strand = (id, from, n, r, pts) => [id, from, Array.from({ length: n }, (_, i) => along(pts, i / n)), pts.at(-1), r];
const TENTACLES = SIDES.flatMap(([k, s]) => [
  strand('back' + k, 'torso', 8, 0.15, [[s * 0.36, 3.2, -0.85], [s * 0.54, 3.3, -1.5], [s * 0.8, 3.5, -2.05], [s * 1.08, 3.95, -2.4], [s * 1.42, 4.15, -2.8], [s * 1.72, 3.8, -3.1]]),
  strand('low' + k, 'hips', 7, 0.13, [[s * 0.45, 2.35, -1.2], [s * 0.7, 2.4, -1.8], [s * 1.0, 2.58, -2.3], [s * 1.26, 2.98, -2.62], [s * 1.56, 3.06, -3.0], [s * 1.82, 2.72, -3.24]]),
]);
TENTACLES.push(
  strand('tipL', 'tail2', 5, 0.095, [[0.18, 1.3, -2.2], [0.3, 1.5, -2.62], [0.46, 1.84, -2.9], [0.66, 1.9, -3.22], [0.84, 1.62, -3.4]]),
  strand('tipR', 'tail3', 4, 0.075, [[-0.12, 0.96, -2.65], [-0.28, 1.1, -3.02], [-0.46, 1.34, -3.24], [-0.62, 1.2, -3.5]]));
const TENDRILS = SIDES.flatMap(([k, s]) => [
  strand('beard' + k, 'neck1', 6, 0.1, [[s * 0.38, 3.1, 1.16], [s * 0.52, 2.8, 1.42], [s * 0.56, 2.4, 1.42], [s * 0.58, 2.0, 1.5], [s * 0.54, 1.72, 1.86]]),
  strand('wisp' + k, 'neck1', 4, 0.075, [[s * 0.3, 3.0, 1.34], [s * 0.42, 2.7, 1.62], [s * 0.47, 2.36, 1.64], [s * 0.46, 2.12, 1.84]]),
]);

node('tyrant', null);
node('hips', 'tyrant', HIPS);
node('torso', 'hips', sub(TORSO, HIPS));
node('neck0', 'torso', sub(NECK0, TORSO));
node('neck1', 'neck0', sub(NECK1, NECK0));
node('head', 'neck1', sub(HEAD, NECK1));
node('jaw', 'head', sub(JAW, HEAD));
const tail = chain('tail', 'hips', HIPS, TAIL);
const ORIGIN = { hips: HIPS, torso: TORSO, neck1: NECK1, tail2: TAIL[2], tail3: TAIL[3] };
const strands = Object.fromEntries([...TENTACLES, ...TENDRILS].map(([id, from, pts]) => [id, chain(id, from, ORIGIN[from], pts)]));
for (const [k, s] of SIDES) {
  mech.armJoints(k, sub(shoulder(s), TORSO), UPPER, FORE);
  node('blade' + k, 'torso', sub(bladeAt(s), TORSO));
  mech.legJoints(k, sub(hip(s), HIPS), THIGH, SHIN);
}
// Effects, scaled from 0 (see solve): the core's light, overcharged cracks that rise out of the hide, the ball of energy in the
// mouth, the breath, and the explosions of the death.
node('core', 'torso', sub(CORE, TORSO));
node('charge', 'torso', [0, 0.55, 0.35]);
const CHARGE = add(TORSO, [0, 0.55, 0.35]);
const MOUTH = [0, 3.22, 2.0];
const EYES = [0, 3.74, 1.7];
node('eyes', 'head', sub(EYES, HEAD));
node('ball', 'head', sub(MOUTH, HEAD));
node('breath', 'head', sub(MOUTH, HEAD));
const BLASTS = [[0.55, 2.7, 1.0], [-0.7, 3.1, 0.2], [0, 2.13, 1.2]];
BLASTS.forEach((p, i) => node('boom' + i, 'torso', sub(p, TORSO)));

// ---------------------------------------------------------------------------
// Organic shapes on top of the kit's convex solids
// ---------------------------------------------------------------------------
const DEG = 180 / Math.PI;
// Euler angles (the kit's X, Z, Y order) of a basis; slabs only take angles.
const angles = (x, y, z) => [Math.atan2(-z[1], y[1]) * DEG, Math.atan2(-x[2], x[0]) * DEG, Math.asin(Math.max(-1, Math.min(1, x[1]))) * DEG];
// Convex outline pts ([across, along] from `at`) lying along `dir`, facing `normal`, `thick` deep, cut like a gem.
function plate(p, mat, pts, at, dir, normal, thick, o = {}) {
  const y = norm(dir), x = norm(cross(y, normal)), z = cross(x, y);
  const m = mul(pts.reduce((a, q) => [a[0] + q[0], a[1] + q[1]], [0, 0]).concat(0), 1 / pts.length);
  const c = add(at, add(mul(x, m[0]), mul(y, m[1])));
  p.slab(mat, 'z', pts.map(q => [c[0] + q[0] - m[0], c[1] + q[1] - m[1]]), c[2] - thick / 2, c[2] + thick / 2, { bev: thick * 0.5, ...o, rot: angles(x, y, z) });
}
// One scale of the hide: base at `at`, pointed tip along dir.
const leaf = (p, mat, at, dir, normal, l, w, thick = 0.16, o) => plate(p, mat,
  [[-0.3 * w, 0], [0.3 * w, 0], [0.5 * w, 0.36 * l], [0.34 * w, 0.72 * l], [0.05 * w, l], [-0.05 * w, l], [-0.34 * w, 0.72 * l], [-0.5 * w, 0.36 * l]], at, dir, normal, thick, o);
const oval = (rx, ry, n = 10) => Array.from({ length: n }, (_, i) => { const a = (i + 0.5) / n * Math.PI * 2; return [Math.cos(a) * rx, Math.sin(a) * ry]; });
// Muscle: an oval lying along `dir`, facing `normal`.
const muscle = (p, mat, c, dir, normal, w, l, thick, o) => plate(p, mat, oval(w / 2, l / 2, o?.n), c, dir, normal, thick, { bev: thick * 0.36, ...o });
// Curved horn or claw through pts, w wide (along `side`) and d deep at each of them.
function horn(p, mat, pts, w, d, side, o = {}) {
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], y = norm(sub(b, a)), z = norm(cross(side, y)), x = cross(y, z), last = i === pts.length - 1;
    const bev = Math.min(w[i - 1], d[i - 1]) * 0.47, L = len(sub(b, a)), more = i > 1 ? bev : 0, after = last ? 0 : bev;
    const at = (v, q) => v[i - 1] + (v[i] - v[i - 1]) * q / L, size = q => [at(w, q), at(d, q)], [w0, d0] = size(-more), [w1, d1] = size(L + after);
    p.box(mat, add(a, mul(y, (L + after - more) / 2)), [w0, L + more + after, d0], { bev, top: [w1 / w0, d1 / d0], ...o, q: qbasis(x, y, z) });
  }
}
// Round claw through pts with radii r, darker on its inner side (`inner`: the way it hooks).
function claw(p, pts, r, inner) {
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], y = norm(sub(b, a)), side = norm(sub(inner, mul(y, dot(inner, y)))), last = i === pts.length - 1, b2 = last ? b : add(b, mul(y, r[i] * 0.3));
    p.pipe('bone', a, b2, r[i - 1], r[i], { sides: 6 });
    p.pipe('boneDark', add(a, mul(side, r[i - 1] * 0.3)), add(b2, mul(side, r[i] * 0.3 + (last ? 0.004 : 0))), r[i - 1] * 0.82, r[i] * 0.82, { sides: 5, line: false });
  }
}
// Glowing crack through pts, lying on a surface facing `normal`.
function crack(p, pts, normal, w = 0.05, mat = 'glow') {
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], y = norm(sub(b, a)), z = norm(sub(normal, mul(y, dot(normal, y)))), x = cross(y, z), k = 1 - 0.55 * (i - 1) / Math.max(1, pts.length - 1);
    p.box(mat, mul(add(a, b), 0.5), [w * k, len(sub(b, a)) + w * 0.5, 0.05], { bev: 0, line: false, top: [0.6, 1], q: qbasis(x, y, z) });
  }
}
const S = (s, v) => [v[0] * s, v[1], v[2]];

// The back, from the neck to the root of the tail: rings [z, y of the centre, half width, half height].
const BACK = [[1.0, 3.02, 0.5, 0.52], [0.55, 2.94, 0.82, 0.76], [0, 2.8, 1.02, 0.92], [-0.55, 2.5, 0.98, 0.92], [-1.05, 2.12, 0.8, 0.78], [-1.45, 1.75, 0.6, 0.6]];
// Point and normal of the back at u (0..5 along BACK), a degrees round from the spine.
function onBack(u, a, s, out = 0) {
  const i = Math.min(BACK.length - 2, Math.floor(u)), [z, y, w, h] = lerp(BACK[i], BACK[i + 1], u - i);
  const j = Math.max(0, i - (u - i < 0.5 && i ? 1 : 0)), t = norm([0, BACK[j + 1][1] - BACK[j][1], BACK[j + 1][0] - BACK[j][0]]);
  const up = cross([1, 0, 0], t), rad = a / DEG, n = norm(add([Math.sin(rad) / w * s, 0, 0], mul(up, Math.cos(rad) / h)));
  const at = add([0, y, z], add([Math.sin(rad) * (w + out) * s, 0, 0], mul(up, Math.cos(rad) * (h + out))));
  return { at, n, t, round: norm(sub([s * Math.cos(rad), 0, 0], mul(up, Math.sin(rad)))) };
}

// ---------------------------------------------------------------------------
// Geometry
// ---------------------------------------------------------------------------
function buildBody() {
  const t = part('torso', TORSO), h = part('hips', HIPS);
  // Dark flesh of the trunk under the plates.
  t.slab('flesh', 'x', [[-0.95, 1.75], [-1.2, 2.3], [-0.95, 2.95], [-0.35, 3.4], [0.3, 3.55], [0.85, 3.35], [1.08, 2.85], [1.08, 2.15], [0.75, 1.65], [0.1, 1.42], [-0.6, 1.45]], -0.9, 0.9, { bev: 0.4 });
  h.slab('flesh', 'x', [[-1.35, 1.6], [-1.3, 2.05], [-0.85, 2.3], [-0.2, 2.05], [0.05, 1.55], [-0.25, 1.15], [-0.9, 1.1]], -0.66, 0.66, { bev: 0.28 });
  // Hanging belly plates between the legs.
  [[0.72, 1.62, 0.42, 0.46], [0.42, 1.32, 0.38, 0.46], [0.08, 1.12, 0.32, 0.5]].forEach(([z, y, w, l], i) =>
    leaf(i ? h : t, 'flesh', [0, y + 0.2, z], [0, -1, 0.1], [0, 0.1, 1], l + 0.12, w * 1.9, 0.2));
  // Plates under the spikes.
  for (const [u, l, w] of [[4.15, 0.7, 0.62], [3.35, 0.8, 0.7], [2.5, 0.8, 0.7]]) {
    const { at, n, t: back } = onBack(u, 0, 1, 0.01);
    leaf(u > 3 ? h : t, 'scale', at, add(back, mul(n, 0.12)), n, l, w, 0.18);
  }
  // Layered plates of the back, pointing backward and outward, the rear rows first.
  for (const s of [-1, 1]) {
    for (const [u, a, l, w, spread] of [
      [4.1, 22, 0.62, 0.42, 0.3], [4.0, 58, 0.58, 0.42, 0.45],
      [3.3, 22, 0.72, 0.5, 0.35], [3.15, 56, 0.72, 0.5, 0.5], [3.1, 90, 0.6, 0.42, 0.4],
      [2.45, 22, 0.8, 0.56, 0.4], [2.35, 54, 0.8, 0.56, 0.6], [2.3, 88, 0.66, 0.46, 0.4],
      [1.6, 24, 0.82, 0.58, 0.5], [1.5, 54, 0.84, 0.58, 0.9],
      [0.85, 26, 0.76, 0.54, 0.6], [0.8, 58, 0.7, 0.52, 1.0],
    ]) {
      const { at, n, t: along, round } = onBack(u, a, s, 0.02), low = u > 3.6, p = low ? h : t;
      const dir = norm(add(along, mul(round, spread)));
      leaf(p, 'scale', at, add(dir, mul(n, 0.16)), n, l, w, 0.2);
      if (a < 60) {
        const at2 = add(at, add(mul(n, 0.135), mul(dir, l * 0.3))), side = mul(cross(n, dir), 0.06);
        crack(p, [at2, add(at2, add(mul(dir, l * 0.2), add(side, mul(n, 0.02)))), add(at2, add(mul(dir, l * 0.44), mul(n, 0.012)))], n, 0.055);
      }
    }
    horn(t, 'bone', [[0.7, 3.46, 0.46], [0.94, 3.72, 0.32], [1.16, 3.94, 0.06]].map(v => S(s, v)), [0.28, 0.24, 0.02], [0.28, 0.24, 0.02], [0, 0, 1]);
    // Shoulder plates seen from the front, over the root of the arm.
    for (const [at, dir, n, l, w] of [
      [[0.5, 3.42, 0.62], [1, 0.12, -0.1], [0.1, 0.6, 0.8], 0.78, 0.44],
      [[0.72, 3.16, 0.74], [1, 0, -0.35], [0.25, 0.45, 0.85], 0.78, 0.46],
      [[0.6, 2.92, 0.92], [1, -0.16, -0.3], [0.2, 0.25, 0.95], 0.72, 0.46],
      [[0.98, 2.62, 0.78], [-0.42, -0.85, 0.12], [0.35, 0, 0.95], 0.7, 0.46],
      [[0.74, 2.78, 0.98], [-0.32, -0.9, 0.05], [0.25, 0.1, 0.95], 0.62, 0.4],
      [[0.92, 2.2, 0.8], [-0.75, -0.7, 0.16], [0.4, -0.2, 0.9], 0.68, 0.4],
    ]) leaf(t, 'scale', S(s, at), S(s, dir), S(s, n), l, w, 0.2);
    muscle(t, 'scale', [s * 1.24, 2.98, 0.4], [0, -0.32, 1], [s * 0.75, 0.66, 0.1], 0.72, 1.16, 0.3, { n: 12 });
    crack(t, [[0.8, 3.2, 0.93], [0.98, 3.22, 0.87], [1.14, 3.16, 0.79]].map(v => S(s, v)), S(s, [0.2, 0.4, 0.9]), 0.06);
    crack(t, [[0.82, 2.9, 1.045], [1.02, 2.87, 0.985]].map(v => S(s, v)), S(s, [0.2, 0.25, 0.95]), 0.055);
    // Ribs of flesh and their cracks along the flank.
    crack(t, [[0.915, 2.55, -0.1], [0.915, 2.25, -0.3], [0.915, 2.12, -0.16], [0.915, 1.85, -0.3]].map(v => S(s, v)), [s, 0, 0], 0.09);
    crack(t, [[0.915, 2.25, -0.3], [0.915, 2.3, -0.55]].map(v => S(s, v)), [s, 0, 0], 0.07);
  }
}

// The black hole: a dark disc in a bright ring with rays. The ring and rays sit on `core`, so they can flare and go out.
function buildCore() {
  const t = part('torso', TORSO), c = part('core', CORE), z = CORE[2];
  const ring = (r0, r1, zz, n, turn = 0) => Array.from({ length: n }, (_, i) => { const a = (i + turn) / n * Math.PI * 2; return [[Math.cos(a) * r0, Math.sin(a) * r0], [Math.cos(a) * r1, Math.sin(a) * r1], zz]; });
  t.tube('fleshDark', [0, CORE[1], z - 0.06], 0.44, 0.2, 'z', { sides: 12 });
  c.tube('glow', [0, CORE[1], z + 0.02], 0.39, 0.12, 'z', { sides: 16, line: false });
  c.tube('glowHot', [0, CORE[1], z + 0.05], 0.31, 0.1, 'z', { sides: 16, line: false });
  c.tube('void', [0, CORE[1], z + 0.055], 0.27, 0.12, 'z', { sides: 16, line: false });
  t.tube('void', [0, CORE[1], z], 0.34, 0.1, 'z', { sides: 12, line: false });      // the burnt-out hole it leaves
  for (const [[x0, y0], [x1, y1]] of ring(0.36, 0.66, 0, 12)) {
    const long = Math.abs(x0) < 0.01 || Math.abs(y0) < 0.01 ? 1.12 : 0.88;
    c.pipe('glow', [x0, CORE[1] + y0, z + 0.02], [x1 * long, CORE[1] + y1 * long, z + 0.03], 0.075, 0.008, { sides: 5, line: false });
  }
}

function buildHead() {
  const n0 = part('neck0', NECK0), n1 = part('neck1', NECK1), d = part('head', HEAD), j = part('jaw', JAW), e = part('eyes', EYES);
  n0.pipe('flesh', [0, 2.9, 0.55], [0, 3.22, 1.08], 0.5, 0.42, { sides: 8 });
  n1.pipe('flesh', [0, 3.14, 0.92], [0, 3.42, 1.3], 0.42, 0.34, { sides: 8 });
  // Skull: cranium, long muzzle, bone nose.
  d.slab('scale', 'x', [[1.0, 3.46], [0.98, 3.74], [1.2, 3.96], [1.6, 4.0], [1.92, 3.86], [1.98, 3.54], [1.7, 3.42]], -0.4, 0.4, { bev: 0.15 });
  d.slab('scale', 'x', [[1.7, 3.5], [1.74, 3.9], [2.1, 3.9], [2.5, 3.84], [2.66, 3.7], [2.64, 3.5]], -0.27, 0.27, { bev: 0.1, narrow: 0.35 });
  d.slab('bone', 'x', [[2.48, 3.48], [2.48, 3.78], [2.6, 3.8], [2.74, 3.7], [2.78, 3.5]], -0.21, 0.21, { bev: 0.07, narrow: 0.45 });
  d.slab('bone', 'x', [[1.5, 3.42], [1.5, 3.54], [2.5, 3.57], [2.5, 3.47]], -0.29, 0.29, { bev: 0.03 });          // upper lip
  for (const s of [-1, 1]) {
    d.box('maw', [s * 0.085, 3.735, 2.7], [0.07, 0.05, 0.1], { ...flat, rot: [35, s * 20, s * 30] });
    // Glowing eye under an angry brow.
    d.box('maw', [s * 0.33, 3.74, 1.89], [0.19, 0.12, 0.2], { ...flat, rot: [0, s * 36, s * 26] });
    e.box('glow', [s * 0.33, 3.74, 1.9], [0.22, 0.14, 0.23], { bev: 0.04, line: false, rot: [0, s * 36, s * 26] });
    e.box('glowHot', [s * 0.365, 3.745, 1.985], [0.08, 0.06, 0.08], { ...flat, rot: [0, s * 36, s * 26] });
    leaf(d, 'scale', [s * 0.04, 3.8, 2.14], [s * 0.66, 0.42, -0.72], [s * 0.2, 1, 0.5], 0.78, 0.3, 0.13);
    // Cheek and the plates that fan out behind the jaw.
    leaf(d, 'scale', [s * 0.3, 3.56, 1.86], [s * 0.42, -0.08, -0.9], [s, 0.2, 0.3], 0.76, 0.34, 0.14);
    leaf(d, 'scale', [s * 0.32, 3.76, 1.42], [s * 0.75, 0.34, -0.7], [s * 0.4, 0.6, 0.6], 0.54, 0.36, 0.14);
    leaf(d, 'scale', [s * 0.34, 3.5, 1.4], [s * 0.85, -0.02, -0.6], [s * 0.4, 0.3, 0.8], 0.6, 0.34, 0.14);
    leaf(n1, 'scale', [s * 0.3, 3.46, 1.02], [s * 0.8, 0.12, -0.7], [s * 0.4, 0.7, 0.4], 0.68, 0.42, 0.16);
    leaf(n0, 'scale', [s * 0.36, 3.2, 0.92], [s * 0.85, -0.1, -0.5], [s * 0.4, 0.4, 0.8], 0.6, 0.4, 0.16);
    crack(n1, [[0.5, 3.6, 0.9], [0.66, 3.62, 0.76], [0.76, 3.6, 0.64]].map(v => S(s, v)), S(s, [0.4, 0.7, 0.4]), 0.05);
    // Fangs: long canines, shorter teeth behind.
    for (const [x, z, l, r] of [[0.06, 2.72, 0.1, 0.035], [0.17, 2.62, 0.25, 0.06], [0.23, 2.36, 0.13, 0.05], [0.25, 2.14, 0.19, 0.054], [0.26, 1.92, 0.12, 0.046]]) {
      d.pipe('tooth', [s * x, 3.48, z], [s * x * 0.94, 3.46 - l, z + 0.03], r, 0.006, { sides: 5 });
    }
    // Crown: small horns beside the tall one.
    horn(d, 'bone', [[0.24, 3.9, 1.44], [0.36, 4.1, 1.3], [0.44, 4.3, 1.08]].map(v => S(s, v)), [0.2, 0.15, 0.02], [0.2, 0.15, 0.02], [0, 0, 1]);
    horn(n1, 'bone', [[0.46, 3.58, 0.92], [0.66, 3.84, 0.8], [0.84, 4.1, 0.6]].map(v => S(s, v)), [0.26, 0.2, 0.02], [0.26, 0.2, 0.02], [0, 0, 1]);
    // Lower jaw: thick at the hinge, one ramus each side converging on the chin.
    j.slab('bone', 'x', [[1.34, 3.46], [1.56, 3.44], [1.72, 3.14], [1.7, 2.96], [1.5, 2.9], [1.3, 3.12]], s * 0.24, s * 0.4, { bev: 0.06 });
    j.beam('bone', [s * 0.31, 3.03, 1.56], [s * 0.18, 2.86, 2.1], 0.19, { bev: 0.05 });
    for (const [x, y, z, l, r] of [[0.11, 2.95, 2.13, 0.16, 0.048], [0.22, 2.99, 1.96, 0.12, 0.042], [0.27, 3.06, 1.76, 0.11, 0.04]]) {
      j.pipe('tooth', [s * x, y, z], [s * x, y + l, z + 0.03], r, 0.006, { sides: 5 });
    }
  }
  j.slab('bone', 'z', [[-0.2, 2.98], [0.2, 2.98], [0.22, 2.88], [0.09, 2.7], [-0.09, 2.7], [-0.22, 2.88]], 1.98, 2.24, { bev: 0.06 });
  j.slab('maw', 'x', [[1.4, 3.2], [1.6, 3.06], [2.06, 2.93], [2.0, 2.8], [1.6, 2.88], [1.36, 3.05]], -0.19, 0.19, flat);
  j.slab('tongue', 'x', [[1.5, 3.14], [1.7, 3.14], [2.02, 3.02], [2.0, 2.94], [1.56, 3.02]], -0.13, 0.13, { bev: 0.03, line: false });
  // Back of the throat and roof of the mouth, on the head so that the open mouth is dark.
  d.box('maw', [0, 3.24, 1.42], [0.5, 0.44, 0.12], flat);
  d.box('maw', [0, 3.42, 1.96], [0.44, 0.06, 1.1], flat);
  // Forehead horn and the tall central one.
  horn(d, 'bone', [[0, 3.9, 1.92], [0, 4.05, 1.82], [0, 4.22, 1.62]], [0.22, 0.18, 0.02], [0.24, 0.17, 0.02], [1, 0, 0]);
  horn(d, 'bone', [[0, 3.88, 1.4], [0, 4.28, 1.22], [0, 4.72, 0.78]], [0.3, 0.38, 0.02], [0.5, 0.36, 0.02], [1, 0, 0]);
}

// Row of bone spikes down the spine, each a leaf from behind and a hooked fin from the side: joint, base, tip, width, depth.
function buildSpine() {
  for (const [id, o, base, up, tip, w, d] of [
    ['torso', TORSO, [0, 3.55, 0.1], [0, 4.14, -0.3], [0, 4.62, -1.1], 0.5, 1.05],
    ['torso', TORSO, [0, 3.2, -0.65], [0, 3.76, -1.08], [0, 4.06, -1.82], 0.5, 0.86],
    ['hips', HIPS, [0, 2.6, -1.1], [0, 3.06, -1.52], [0, 3.26, -2.14], 0.46, 0.72],
    ['tail0', TAIL[0], [0, 2.28, -1.56], [0, 2.64, -1.92], [0, 2.8, -2.46], 0.42, 0.6],
    ['tail1', TAIL[1], [0, 1.92, -2.0], [0, 2.24, -2.3], [0, 2.34, -2.76], 0.36, 0.5],
    ['tail2', TAIL[2], [0, 1.52, -2.42], [0, 1.78, -2.68], [0, 1.86, -3.08], 0.3, 0.4],
    ['tail3', TAIL[3], [0.05, 1.08, -2.8], [0.06, 1.28, -2.98], [0.07, 1.32, -3.3], 0.24, 0.3],
    ['tail4', TAIL[4], [0.16, 0.74, -3.08], [0.18, 0.86, -3.24], [0.2, 0.88, -3.48], 0.18, 0.22],
  ]) horn(part(id, o), 'bone', [base, up, tip], [w * 0.74, w * 1.04, 0.02], [d, d * 0.55, 0.02], [1, 0, 0]);
}

function buildTail() {
  TAIL.forEach((a, i) => {
    const p = part(tail[i], a), b = TAIL[i + 1] || TAIL_END, y = norm(sub(b, a)), up = norm(cross([1, 0, 0], y)), r = TAIL_R[i];
    p.pipe(i > 3 ? 'hide' : 'flesh', sub(a, mul(y, r * 0.15)), add(b, mul(y, i < 5 ? 0.04 : 0)), r, TAIL_R[i + 1], { sides: 8 });
    if (i > 4) return;
    leaf(p, 'scale', add(a, mul(up, r * 0.93)), add(y, mul(up, 0.1)), up, 0.6 - i * 0.045, r * 1.15, 0.14);
    for (const s of [-1, 1]) for (const g of [30, 78]) {
      const rad = g / DEG, n = norm(add([s * Math.sin(rad), 0, 0], mul(up, Math.cos(rad)))), round = cross(y, n);
      const at = add(a, add(mul(n, r * 0.96), mul(y, g > 50 ? -0.04 : 0.06)));
      const dir = add(add(y, mul(n, 0.14)), [s * 0.2, 0, 0]);
      leaf(p, 'scale', at, dir, n, 0.64 - i * 0.045, r * 1.12, 0.15);
      if (g < 50 && i < 4) crack(p, [add(at, add(mul(n, 0.11), mul(y, 0.16))), add(at, add(mul(n, 0.15), add(mul(y, 0.4), mul(round, s * 0.05))))], n, 0.05);
    }
  });
}

function buildStrands() {
  for (const [id, , pts, end, r] of [...TENTACLES, ...TENDRILS]) pts.forEach((a, i) => {
    const n = pts.length, b = pts[i + 1] || end, k = j => r * (1 - 0.85 * (j / n) ** 1.3);
    part(strands[id][i], a).pipe('tendril', a, add(b, mul(norm(sub(b, a)), i < n - 1 ? 0.02 : 0)), k(i), k(i + 1), { sides: 5 });
  });
}

// Scythe blade rising from the shoulder: drawn in the front plane, tilted back a little by its joint's part.
function buildBlade(k, s) {
  const p = part('blade' + k, bladeAt(s)), out = (pts, z0, z1, mat = 'scale', o) => p.slab(mat, 'z', pts.map(([x, y]) => [s * x, y]), z0 * 0.75 + 0.3, z1 * 0.75 + 0.3, o && { bev: mat === 'bone' ? (z1 - z0) * 0.375 : o.bev * 0.75 });
  out([[1.0, 3.0], [1.05, 3.42], [1.5, 3.52], [1.95, 3.5], [2.0, 3.05], [1.45, 2.92]], -0.15, 0.25, 'scale', { bev: 0.12 });
  out([[1.42, 3.4], [1.58, 3.86], [2.05, 3.56], [2.3, 3.3], [1.9, 3.1]], -0.13, 0.23, 'scale', { bev: 0.12 });
  out([[1.86, 3.1], [2.02, 3.56], [2.38, 3.36], [2.62, 3.0], [2.34, 2.72], [2.1, 2.86]], -0.12, 0.22, 'scale', { bev: 0.12 });
  out([[2.24, 2.92], [2.56, 3.12], [2.72, 2.8], [2.84, 2.2], [2.78, 2.18], [2.5, 2.56]], -0.09, 0.19, 'scale', { bev: 0.1 });
  // Bone crescent along the top.
  out([[1.62, 3.88], [2.02, 4.1], [2.26, 3.82], [2.46, 3.44], [2.34, 3.42]], -0.08, 0.18, 'bone', { bev: 0.08 });
  out([[1.62, 3.84], [1.66, 4.06], [1.44, 4.32], [1.52, 4.34], [1.86, 4.22], [2.08, 4.04], [1.96, 3.8]].slice(0, 7).filter((_, i) => i !== 1), -0.07, 0.17, 'bone', { bev: 0.07 });
  for (const [z, n] of [[0.5, 1], [0.175, -1]]) {
    const on = pts => pts.map(([x, y, d = 0]) => [s * x, y, z - n * d]);
    crack(p, on([[1.2, 3.22], [1.6, 3.24], [2.0, 3.12, 0.02], [2.22, 2.9, 0.03], [2.28, 2.62, 0.07]]), [0, 0, n], 0.1);
    crack(p, on([[1.66, 3.24], [1.74, 3.46, 0.02]]), [0, 0, n], 0.075);
    crack(p, on([[2.02, 3.12, 0.02], [2.16, 3.4, 0.03]]), [0, 0, n], 0.075);
  }
}

// Arms: local +Z is the side the elbow points to, and -s * X is outward.
function buildArm(k, s) {
  const u = part('upperArm' + k), f = part('foreArm' + k), h = part('hand' + k), o = -s;
  muscle(u, 'scale', [o * 0.04, 0.02, 0], [0, 1, 0], [1, 0, 0], 0.84, 0.84, 0.72);
  muscle(u, 'scale', [0, -0.52, 0.02], [0, 1, 0], [1, 0, 0], 0.7, 0.92, 0.6);
  leaf(u, 'scale', [o * 0.24, 0.3, 0], [o * 0.18, -1, 0], [o, 0.2, 0], 0.74, 0.7, 0.2);
  crack(u, [[o * 0.33, -0.42, -0.16], [o * 0.335, -0.56, 0], [o * 0.33, -0.6, 0.16]], [o, 0, 0], 0.06);
  // Forearm: heavier than the upper arm, plated outside, bone spikes behind the elbow.
  muscle(f, 'scale', [0, -0.08, 0.02], [0, 1, 0], [1, 0, 0], 0.74, 0.76, 0.66);
  muscle(f, 'scale', [0, -0.5, -0.02], [0, 1, 0], [1, 0, 0], 0.82, 1.06, 0.7);
  muscle(f, 'scale', [0, -1.02, 0], [0, 1, 0], [1, 0, 0], 0.6, 0.72, 0.54);
  leaf(f, 'scale', [o * 0.24, -0.98, 0.16], [o * 0.2, 1, 0.12], [o, 0, 0.4], 0.72, 0.46, 0.16);
  leaf(f, 'scale', [o * 0.05, -1.06, 0.26], [0, 1, 0.24], [0, 0, 1], 0.66, 0.44, 0.16);
  horn(f, 'bone', [[o * 0.3, -0.34, 0.16], [o * 0.46, 0, 0.34], [o * 0.5, 0.34, 0.42]], [0.28, 0.24, 0.02], [0.28, 0.22, 0.02], [0, 0, 1]);
  horn(f, 'bone', [[o * 0.02, -0.36, 0.3], [o * 0.04, -0.06, 0.52], [o * 0.05, 0.26, 0.68]], [0.28, 0.24, 0.02], [0.26, 0.2, 0.02], [1, 0, 0]);
  crack(f, [[o * 0.3, -0.72, -0.24], [o * 0.355, -0.6, -0.08], [o * 0.34, -0.46, 0.06]], [o, 0, 0], 0.07);
  crack(f, [[0.12, -0.8, -0.34], [0, -0.66, -0.42], [-0.1, -0.5, -0.45]], [0, 0, -1], 0.07);
  // Hand, in its own axes: knuckles forward (+Z), claws hooking down. Three fingers and an inner thumb.
  muscle(h, 'scale', [0, 0, 0.12], [0, 0, 1], [0, 1, 0], 0.74, 0.66, 0.42);
  for (const x of [-0.25, 0.02, 0.29]) {
    const X = s * x, sp = s * (x * 0.5), z = x === 0.02 ? 0.08 : 0;
    muscle(h, 'scale', [X, 0.02, 0.44 + z], [sp, 0, 1], [0, 1, 0], 0.33, 0.44, 0.36, { n: 8 });
    claw(h, [[X * 1.1, 0.04, 0.56 + z], [X * 1.25 + sp * 0.2, -0.08, 0.9 + z], [X * 1.3 + sp * 0.3, -0.4, 1.12 + z], [X * 1.24 + sp * 0.2, -0.76, 1.06 + z]], [0.15, 0.18, 0.135, 0.012], [0, -0.6, -1]);
  }
  muscle(h, 'scale', [-s * 0.42, 0.04, -0.04], [-s * 0.6, -0.3, 0.3], [0, 1, 0.6], 0.3, 0.4, 0.3, { n: 8 });
  claw(h, [[-s * 0.46, 0.02, 0.0], [-s * 0.6, -0.14, 0.08], [-s * 0.58, -0.42, 0.14]], [0.1, 0.1, 0.012], [s, -0.3, 0]);
}

function buildLeg(k, s) {
  const th = part('thigh' + k), sh = part('shin' + k), fo = part('foot' + k, [0, ANKLE, 0]);
  muscle(th, 'scale', [s * 0.04, -0.4, -0.04], [0, 1, 0], [1, 0, 0], 1.12, 1.36, 0.8, { n: 12 });
  muscle(th, 'scale', [s * 0.1, -0.82, 0.1], [0, 1, 0], [1, 0, 0], 0.68, 0.7, 0.66);
  leaf(th, 'scale', [s * 0.4, 0.05, -0.1], [s * 0.1, -1, 0.1], [s, 0.1, 0.2], 0.84, 0.66, 0.16);
  muscle(sh, 'scale', [0, -0.36, -0.08], [0, 1, 0], [1, 0, 0], 0.74, 0.94, 0.72);
  muscle(sh, 'scale', [0, -0.78, 0], [0, 1, 0], [1, 0, 0], 0.66, 0.66, 0.68);
  // Foot: rounded instep over three bone toes and a heel.
  fo.slab('scale', 'x', [[-0.36, 0], [-0.4, 0.2], [-0.26, 0.46], [0.08, 0.5], [0.3, 0.34], [0.36, 0]], -0.4, 0.4, { bev: 0.12 });
  for (const x of [-0.31, 0, 0.31]) {
    const X = s * x * 1.08, z = 0.08 - Math.abs(x) * 0.36 + (x > 0 ? -0.05 : 0);
    muscle(fo, 'scale', [X, 0.27, 0.24 + z], [x * s * 0.4, 0, 1], [0, 1, 0], 0.4, 0.42, 0.42, { n: 8 });
    claw(fo, [[X, 0.2, 0.26 + z], [X * 1.1, 0.185, 0.5 + z], [X * 1.14, 0.06, 0.72 + z]], [0.18, 0.175, 0.05], [0, -1, -0.3]);
  }
}

// ---------------------------------------------------------------------------
// Effects
// ---------------------------------------------------------------------------
const bare = { sides: 8, line: false };
function buildEffects() {
  const c = part('charge', CHARGE), b = part('ball', MOUTH), r = part('breath');
  for (const s of [-1, 1]) {
    for (const pts of [
      [[0.36, 2.42, 1.3], [0.56, 2.66, 1.24], [0.62, 2.88, 1.16], [0.8, 3.1, 1.02]], [[0.4, 2.1, 1.28], [0.66, 2.02, 1.16], [0.84, 2.1, 0.98]],
      [[0.2, 1.86, 1.24], [0.3, 1.66, 1.08], [0.22, 1.5, 0.96]],
    ]) crack(c, pts.map(v => S(s, v)), S(s, [0.3, 0, 1]), 0.1, 'glowHot');
    crack(c, [[0.98, 2.75, 0.1], [0.98, 2.4, -0.15], [0.98, 2.2, -0.45], [0.98, 1.85, -0.3]].map(v => S(s, v)), [s, 0, 0], 0.13, 'glowHot');
  }
  // Energy gathering in the mouth: hot ball with magenta spikes.
  b.tube('glowHot', MOUTH, 0.2, 0.3, 'z', { r1: 0.1, ...bare });
  b.tube('glowHot', [0, MOUTH[1], MOUTH[2] - 0.12], 0.1, 0.2, 'z', { r1: 0.2, ...bare });
  for (let i = 0; i < 8; i++) {
    const a = i / 8 * Math.PI * 2, d = [Math.cos(a), Math.sin(a), 0.35 * (i % 2 ? 1 : -1)];
    b.pipe('glow', add(MOUTH, mul(d, 0.14)), add(MOUTH, mul(d, 0.42)), 0.07, 0.005, { sides: 5, line: false });
  }
  // Breath along +Z: hot core, darker strands twisting round it, a burst at the far end.
  const L = 2.5;
  r.pipe('glowHot', [0, 0, 0], [0, 0, L * 0.45], 0.12, 0.23, bare);
  r.pipe('glowHot', [0, 0, L * 0.45], [0, 0, L], 0.23, 0.16, bare);
  for (let j = 0; j < 4; j++) for (let i = 0; i < 6; i++) {
    const at = q => { const a = j / 4 * Math.PI * 2 + q * 0.62, rr = 0.13 + 0.12 * Math.sin(Math.min(1, q / 3) * Math.PI / 2); return [Math.cos(a) * rr, Math.sin(a) * rr, q / 6 * L]; };
    r.pipe('glow', at(i), at(i + 1), 0.05 + 0.012 * i, 0.062 + 0.012 * i, { sides: 5, line: false });
  }
  for (let i = 0; i < 8; i++) {
    const a = i / 8 * Math.PI * 2, far = i % 2 ? 0.56 : 0.8;
    r.pipe('glow', [0, 0, L - 0.12], [Math.cos(a) * far, Math.sin(a) * far, L + (i % 2 ? 0.38 : -0.04)], 0.16, 0.006, { sides: 5, line: false });
  }
  r.pipe('glow', [0, 0, L - 0.1], [0, 0, L + 0.55], 0.22, 0.01, bare);
  BLASTS.forEach((_, i) => addExplosion(part('boom' + i), i === 2 ? 2.4 : 1.6));
}

buildBody();
buildCore();
buildHead();
buildSpine();
buildTail();
buildStrands();
for (const [k, s] of SIDES) { buildBlade(k, s); buildArm(k, s); buildLeg(k, s); }
buildEffects();

// ---------------------------------------------------------------------------
// Posing
// ---------------------------------------------------------------------------
const TAU = Math.PI * 2, wave = (t, cycles, lag = 0) => Math.sin(TAU * (cycles * t - lag));
const REST_HAND = s => [s * 2.2, 1.18, 1.3], REST_GRIP = [6, 8, 0];                 // place and turn (y and z mirrored) of a hand at rest
const restElbow = s => [s * 0.75, 0.1, -1];                                         // the way an elbow points, relative to the torso
const restFoot = s => ({ p: [s * 1.12, ANKLE, s > 0 ? -0.72 : -0.22], q: euler([0, s * 14, 0]) });
const standing = () => ({ L: restFoot(1), R: restFoot(-1) });
const HAND_TIPS = [[0.38, -0.76, 1.1], [-0.38, -0.76, 1.1], [0, -0.76, 1.16], [0.4, -0.3, 0.9], [-0.4, -0.3, 0.9], [0.6, -0.42, 0.14], [-0.6, -0.42, 0.14], [0.36, -0.2, 0], [-0.36, -0.2, 0], [0.36, 0.2, 0.3], [-0.36, 0.2, 0.3], [0.56, -0.3, 1.14], [-0.56, -0.3, 1.14]];
const FOOT_TIPS = [-1, 1].flatMap(x => [[x * 0.38, -ANKLE, 0.76], [x * 0.38, -ANKLE, -0.36], [x * 0.3, 0.08, -0.26], [x * 0.38, 0, 0.7], [x * 0.38, 0.06, 0.4]]);
const ROAR = [-7, 10];                                                              // head thrown back and jaw dropped in every pose
const BLADE_SWEEP = 18;                                                             // degrees the scythe blades are swept back

// Shortest rotation from direction a to b.
function between(a, b) {
  const c = cross(a, b), w = 1 + dot(a, b), l = Math.hypot(...c, w);
  return l < 1e-6 ? ID : [...mul(c, 1 / l), w / l];
}
// Poses a chain in model space: joints ids at rest points pts (then `end`), hanging from a joint now at up { p, q } that rests at
// `origin`. turn(i): model-space Euler degrees added to segment i. `follow`: 1 carried stiffly by the parent, 0 keeping its rest
// direction. droop: 0..1 toward hanging limp. floor(i): lowest height of the far end of segment i.
function poseChain(out, ids, pts, end, origin, up, { turn = () => [0, 0, 0], follow = 1, droop = 0, floor }) {
  let p = add(up.p, qrot(up.q, sub(pts[0], origin))), parent = up.q;
  const base = nlerp(ID, up.q, follow);
  ids.forEach((id, i) => {
    const rest = sub(pts[i + 1] || end, pts[i]), l = len(rest), own = qmul(euler(turn(i)), base);
    let d = norm(qrot(own, rest));
    if (droop) d = norm(lerp(d, norm([d[0] * 2.4, -0.7, d[2]]), droop));
    const low = floor(i);
    if (p[1] + d[1] * l < low) {                                   // slides along the ground instead of sinking in
      const y = Math.max(-0.98, Math.min(0.98, (low - p[1]) / l)), flatLen = Math.hypot(d[0], d[2]) || 1, k = Math.sqrt(1 - y * y) / flatLen;
      d = [d[0] * k, y, d[2] * k];
    }
    const q = qmul(between(norm(qrot(own, rest)), d), own);
    out[id] = { q: qmul(qinv(parent), q) };
    p = add(p, mul(d, l));
    parent = q;
  });
}

// pose, everything optional but feet: hips: offset; pelvis, lean: model-space rotations of hips and torso (Euler degrees, like all
// angles here); neck, head: turns of each neck joint and the head on it; jaw: degrees it opens beyond the reference's roar;
// hands: { L, R: [place in the unturned torso, turn] } or, with world: true, in model space; elbow: { L, R };
// flare: [up, forward] degrees of the shoulder blades, or { L, R } of them; tail(i): turn of a tail joint;
// swirl: { t, amp, droop } of tentacles and tendrils; core, eyes, charge, ball, breath, booms: sizes of the lights; beam: pitch of the breath.
function solve(pose) {
  const { hips = [0, 0, 0], pelvis = [0, 0, 0], lean = [0, 0, 0], neck = [0, 0, 0], head = [0, 0, 0], jaw = 0, flare = [0, 0], swirl = {} } = pose, out = {};
  const H = { p: add(HIPS, hips), q: euler(pelvis) }, T = { p: add(H.p, qrot(H.q, sub(TORSO, HIPS))), q: euler(lean) };
  const bend = euler(neck);
  out.hips = { t: H.p, q: H.q };
  out.torso = { q: qmul(qinv(H.q), T.q) };
  out.neck0 = { q: bend };
  out.neck1 = { q: bend };
  out.head = { q: euler([head[0] + ROAR[0], head[1], head[2]]) };
  out.jaw = { q: euler([jaw + ROAR[1], 0, 0]) };
  for (const [k, s] of SIDES) {
    const [place, turn] = pose.hands?.[k] || [REST_HAND(s), REST_GRIP], q = euler([turn[0], s * turn[1], s * turn[2]]), back = qinv(T.q);
    const at = pose.world ? place : add(T.p, qrot(T.q, sub(place, TORSO)));
    const turned = pose.world ? q : qmul(T.q, q);
    const lift = Math.max(0, 0.05 - Math.min(...HAND_TIPS.map(v => at[1] + qrot(turned, v)[1])));      // claws stay above the ground
    const hand = { p: qrot(back, sub(add(at, [0, lift, 0]), T.p)), q: qmul(back, turned) };
    solveLimb(out, ['upperArm' + k, 'foreArm' + k, 'hand' + k], ID, sub(shoulder(s), TORSO), hand, UPPER, FORE, pose.elbow?.[k] || restElbow(s));
    const foot = pose.feet[k], step = Math.max(0, -Math.min(...FOOT_TIPS.map(v => foot.p[1] + qrot(foot.q, v)[1])));
    solveLimb(out, ['thigh' + k, 'shin' + k, 'foot' + k], H.q, add(H.p, qrot(H.q, sub(hip(s), HIPS))), { p: add(foot.p, [0, step, 0]), q: foot.q }, THIGH, SHIN, pose.knee?.(s) || [s * 0.3, 0, 1]);
    const [rise, fore] = flare[k] || flare;
    out['blade' + k] = { q: euler([0, s * (BLADE_SWEEP - fore), s * rise]) };
  }
  poseChain(out, tail, TAIL, TAIL_END, HIPS, H, { turn: pose.tail, follow: 0.35, floor: i => TAIL_R[i + 1] + 0.09 });
  const n0 = { p: add(T.p, qrot(T.q, sub(NECK0, TORSO))), q: qmul(T.q, bend) }, n1 = { p: add(n0.p, qrot(n0.q, sub(NECK1, NECK0))), q: qmul(n0.q, bend) };
  const { t = 0, amp = 9, droop = 0, cycles = 1 } = swirl, W = mech.world(out), up = { hips: H, torso: T, neck1: n1, tail2: W.tail2, tail3: W.tail3 };
  [...TENTACLES, ...TENDRILS].forEach(([id, from, pts, end, r], j) => {
    const hair = j >= TENTACLES.length, a = amp * (hair ? 0.7 : 1), lag = j * 0.29;
    poseChain(out, strands[id], pts, end, ORIGIN[from], up[from], {
      turn: i => { const k = a * (0.35 + 0.32 * i); return [k * wave(t, cycles, lag + i * 0.13), k * 0.8 * wave(t, cycles, lag + 0.3 + i * 0.15), 0]; },
      follow: hair ? 0.35 : 0.8, droop: hair ? Math.max(droop, 0) : droop, floor: () => r + 0.02,
    });
  });
  out.core = { s: pose.core ?? 1 };
  out.eyes = { s: pose.eyes ?? 1 };
  for (const id of ['charge', 'ball']) out[id] = { s: pose[id] || 0 };
  out.breath = { s: pose.breath || 0, q: euler([(pose.beam || 0) - ROAR[0], 0, 0]) };
  BLASTS.forEach((_, i) => { out['boom' + i] = { s: pose.booms?.[i] || 0 }; });
  return out;
}

// Tables of keys [t, value, ease?] for both hands: [t, place, turn] with the right hand's x given as for the left (mirrored).
const handAt = (t, s, keys) => [S(s, track(t, keys.map(k => [k[0], k[1], k[3]]))), track(t, keys.map(k => [k[0], k[2], k[3]]))];
const REST = [REST_HAND(1), REST_GRIP];

// Attack: right claw across, then the left one crashes down across the other way with the whole body behind it.
const SWIPE_R = [[0, ...REST], [0.2, [2.55, 2.75, 0.1], [-50, 20, -70]], [0.27, [2.35, 2.45, 1.5], [-10, 0, -80]], [0.35, [0.55, 2.0, 2.15], [10, -50, -85]],
  [0.46, [1.9, 1.7, 0.9], [10, 10, -30]], [0.62, [2.3, 1.6, 0.3], [20, 20, 0]], [1, ...REST]];
const SWIPE_L = [[0, ...REST], [0.2, [2.1, 1.5, 1.2], [0, 10, 0]], [0.38, [2.35, 3.45, 0.0], [-75, 10, -30]], [0.44, [2.2, 3.1, 1.5], [-40, 0, -40]], [0.5, [1.1, 1.6, 2.25], [25, -30, -60], 'fall'],
  [0.6, [0.6, 1.35, 2.0], [40, -55, -70]], [0.72, [0.9, 1.35, 1.9], [35, -40, -50]], [1, ...REST]];

// Special: rears back while the core and the cracks charge, then lunges into the breath.
const FIRE = 0.5, CEASE = 0.84;

const CLIPS = {
  idle: { time: 2, frames: 24, pose: t => {
    const b = wave(t, 1), c = 1 - Math.cos(t * TAU);
    return {
      hips: [0, -0.025 * c, 0], lean: [1.6 * b, 0, 0], neck: [-1.2 * b, 1.5 * b, 0], head: [-1.5 * b, 2.5 * b, 0], jaw: -4 * c,
      hands: { L: [add(REST_HAND(1), [0, 0.05 * b, 0]), REST_GRIP], R: [add(REST_HAND(-1), [0, 0.05 * b, 0]), REST_GRIP] },
      flare: [2.5 * b, 0], tail: i => [0, 1.4 * (i + 1) * wave(t, 1, i * 0.09), 0], feet: standing(), swirl: { t }, core: 1 + 0.05 * wave(t, 2),
    };
  } },
  // Earth-shaking steps: the body drops onto each foot and rolls over it, arms against the legs, tail against the hips.
  walking: { time: 1.4, frames: 28, pose: t => {
    const sway = wave(t, 1), stride = Math.cos(t * TAU), drop = Math.cos(2 * TAU * (t - 0.06));         // drop: +1 just after a foot lands
    const foot = (s, ph) => {
      ph %= 1;
      const swing = ph >= 0.5, k = swing ? (ph - 0.5) * 2 : ph * 2, up = swing ? Math.sin(Math.PI * k ** 1.25) : 0;
      return { p: [s * (1.02 + 0.08 * up), ANKLE + 0.42 * up, -0.5 + (swing ? -0.5 + smooth(k) : 0.5 - k)], q: euler([swing ? 26 * Math.sin(TAU * k) * (1 - k) : 0, s * 10, 0]) };
    };
    const hand = (s, v) => [[s * (2.24 + 0.06 * v), 1.3 + 0.12 * v, 1.15 + 0.5 * v], [6 - 10 * v, 8, 0]];
    return {
      hips: [0.13 * sway, -0.12 - 0.07 * drop, 0.03 * drop], pelvis: [0, -7 * stride, -3.5 * sway], lean: [5 + 2.5 * drop, 9 * stride, -4 * sway],
      neck: [-1.5 - drop, -3 * stride, 1.4 * sway], head: [-2 - 2 * drop, -3 * stride, 1.4 * sway], jaw: -6 + 5 * drop,
      hands: { L: hand(1, -stride), R: hand(-1, stride) }, flare: [9 - 4 * drop, 0],
      feet: { L: foot(1, t), R: foot(-1, t + 0.5) }, tail: i => [0, (4 + 2.2 * i) * -Math.cos(TAU * (t - 0.08 - i * 0.07)), 0], swirl: { t, amp: 11 },
      core: 1 + 0.06 * wave(t, 2),
    };
  } },
  attack: { time: 1, frames: 30, pose: t => {
    const yaw = track(t, [[0, 0], [0.2, -34], [0.35, 30], [0.4, 34], [0.5, -20, 'fall'], [0.6, -34], [0.72, -30], [1, 0]]);
    const pitch = track(t, [[0, 0], [0.2, -8], [0.33, 8], [0.4, -10], [0.5, 17, 'fall'], [0.62, 20], [1, 0]]);
    const push = track(t, [[0, 0], [0.2, -0.22], [0.35, 0.12], [0.4, -0.08], [0.5, 0.3, 'fall'], [0.66, 0.3], [1, 0]]);
    const sink = track(t, [[0, 0], [0.2, 0.06], [0.35, 0.12], [0.4, 0.04], [0.5, 0.16, 'fall'], [0.66, 0.15], [1, 0]]), hit = burst(t, 0.5, 14) * Math.sin(t * 90);
    return {
      hips: [0.05 * hit, -sink, push], pelvis: [pitch * 0.25, yaw * 0.35, 0], lean: [pitch, yaw, track(t, [[0, 0], [0.2, -5], [0.4, 6], [0.5, -4], [0.66, -5], [1, 0]])],
      neck: [-pitch * 0.25, -yaw * 0.22, 0], head: [-pitch * 0.3 + 3 * hit, -yaw * 0.3, 0], jaw: track(t, [[0, 0], [0.2, -22], [0.33, 8], [0.4, -14], [0.5, 14], [0.7, 8], [1, 0]]),
      hands: { R: handAt(t, -1, SWIPE_R), L: handAt(t, 1, SWIPE_L) },
      elbow: { R: lerp(restElbow(-1), [-1, 0.25, -0.5], smooth(t / 0.15) * (1 - smooth((t - 0.6) / 0.3))), L: lerp(restElbow(1), [1, 0.25, -0.5], smooth(t / 0.3) * (1 - smooth((t - 0.72) / 0.25))) },
      flare: {                                                             // each blade swings up out of its arm's way and snaps down with the claw
        R: track(t, [[0, [0, 0]], [0.16, [50, -30]], [0.27, [44, 0]], [0.35, [10, 24]], [0.46, [30, 0]], [0.7, [16, 0]], [1, [0, 0]]]),
        L: track(t, [[0, [0, 0]], [0.2, [10, 0]], [0.36, [58, -34]], [0.44, [50, 0]], [0.5, [6, 26], 'fall'], [0.72, [6, 14]], [1, [0, 0]]]),
      },
      tail: i => [0, -(0.16 + 0.05 * i) * track(Math.max(0, t - i * 0.02), [[0, 0], [0.2, -34], [0.37, 34], [0.55, -40], [0.75, -20], [1 - i * 0.02, 0], [1.01, 0]]), 0],
      feet: standing(), knee: s => [s * 0.65, 0, 1], swirl: { t, amp: 9 + 9 * Math.sin(Math.PI * t) }, core: 1 + 0.25 * burst(t, 0.5, 9),
    };
  } },
  special: { time: 1.6, frames: 48, pose: t => {
    const back = track(t, [[0, 0], [0.4, 1], [0.44, 1.06], [FIRE, 0, 'fall'], [1, 0]]), out = track(t, [[0, 0], [0.44, 0], [FIRE + 0.02, 1, 'fall'], [CEASE, 0.92], [1, 0]]);
    const on = t >= FIRE - 1e-6 && t <= CEASE + 0.04 ? track(t, [[FIRE, 0.25], [FIRE + 0.05, 1], [CEASE, 1], [CEASE + 0.04, 0]]) : 0, shake = on * Math.sin(t * 48 * Math.PI * 0.62);
    const charge = track(t, [[0, 0], [0.12, 0.9], [0.4, 1], [CEASE, 1], [0.92, 0.9], [1, 0]]), full = track(t, [[0, 0], [0.42, 1], [CEASE, 1], [0.95, 0], [1, 0]]);
    const hand = s => [S(s, lerp(lerp(REST_HAND(1), [2.75, 2.25, -0.35], Math.min(1, back)), [2.45, 1.35, 1.0], out)), lerp(lerp(REST_GRIP, [-35, 40, 20], Math.min(1, back)), [15, 25, 0], out)];
    return {
      hips: [0.012 * shake, -0.12 * back - 0.2 * out, -0.24 * back + 0.22 * out - 0.035 * on + 0.02 * shake], pelvis: [-5 * back + 3 * out, 0, 0],
      lean: [-19 * back + 9 * out + 1.3 * shake, 0, 0], neck: [-7 * back + 1.5 * out, 0, 0], head: [-6 * back - 9 * out + 1.6 * shake, 0, 0],
      jaw: track(t, [[0, 0], [0.22, -20], [0.42, -12], [FIRE, 25, 'fall'], [CEASE, 23], [0.92, -16], [1, 0]]) + 1.5 * shake,
      hands: { L: hand(1), R: hand(-1) }, elbow: { L: lerp(restElbow(1), [0.8, -0.2, -0.8], full), R: lerp(restElbow(-1), [-0.8, -0.2, -0.8], full) },
      flare: [26 * back + 14 * out + 2 * shake, 14 * full], feet: standing(),
      tail: i => [(1.5 + 2 * i) * back, 2.5 * i * wave(t, 2, i * 0.1) * Math.sin(Math.PI * t), 0], swirl: { t, amp: 9 + 12 * full, cycles: 2 },
      core: 1 + 0.32 * full + 0.07 * full * Math.sin(t * 48 * 1.9), charge: charge * (1 + 0.012 * Math.sin(t * 48 * 1.7)),
      ball: track(t, [[0, 0], [0.2, 0], [0.42, 0.95], [FIRE, 1.25], [CEASE, 0.9], [CEASE + 0.04, 0], [1, 0]]) * (1 + 0.12 * Math.sin(t * 48 * 2.3)),
      breath: on * (1 + 0.05 * Math.sin(t * 48 * 2.1)), beam: 1,
    };
  } },
  // The core bursts, it falls on its knees, then on its face; the tail comes down last.
  death: { time: 2.4, frames: 48, pose: t => {
    const KNEES = 0.44, TIP = 0.54, DOWN = 0.7;
    const hips = track(t, [[0, [0, 0, 0]], [0.07, [0, -0.06, -0.18]], [0.24, [0, -0.2, -0.1]], [KNEES, [0, -0.62, 0.1], 'fall'], [TIP, [0, -0.6, 0.12]], [DOWN, [0, -0.5, 0.3], 'fall'], [0.76, [0, -0.45, 0.3]], [0.83, [0, -0.5, 0.3], 'fall'], [1, [0, -0.5, 0.3]]]);
    const pitch = track(t, [[0, 0], [0.07, -14], [0.17, -6], [0.24, -16], [KNEES, 12, 'fall'], [TIP, 8], [DOWN, 46, 'fall'], [0.76, 42], [0.83, 46, 'fall'], [1, 46]]);
    const nod = track(t, [[0, 0], [0.07, -12], [0.24, -14], [KNEES, 12], [TIP, 0], [DOWN, -3, 'fall'], [0.76, -8], [0.83, -3, 'fall'], [1, -3]]);
    const shake = Math.sin(t * 100) * track(t, [[0, 1], [0.3, 1], [KNEES, 0], [1, 0]]), limp = track(t, [[0, 0], [0.3, 0], [0.75, 1], [1, 1]]);
    const foot = s => {
      const up = restFoot(s), k = track(t, [[0, 0], [0.26, 0], [KNEES, 1], [1, 1]]), late = track(t, [[0, 0], [TIP, 0], [DOWN, 1], [1, 1]]);
      const p = lerp(up.p, [s * 1.12, 0.3, -1.5], k);
      p[1] += 0.34 * Math.sin(Math.PI * k);
      return { p: add(p, [s * 0.1 * late, 0, 0.1 * late]), q: euler([165 * k, s * 14, 0]) };
    };
    const hand = s => [track(t, [[0, S(s, [2.2, 1.2, 1.3])], [0.07, S(s, [2.6, 2.0, 0.6])], [0.24, S(s, [2.45, 2.1, 0.9])], [KNEES, S(s, [2.2, 0.85, 0.9]), 'fall'], [TIP, S(s, [2.3, 1.0, 1.4])], [DOWN, S(s, [2.35, 0.46, 2.1]), 'fall'], [1, S(s, [2.35, 0.46, 2.1])]]),
      track(t, [[0, REST_GRIP], [0.07, [-30, 20, 10]], [0.24, [-20, 20, 10]], [KNEES, [20, 8, -30]], [DOWN, [0, 10, -90]], [1, [0, 10, -90]]])];
    return {
      hips, pelvis: [pitch * 0.55, 0, 0], lean: [pitch + shake, 2 * shake, 0], neck: [nod * 0.8, 0, 0], head: [nod + 2 * shake, track(t, [[0, 0], [TIP, 0], [DOWN, 10], [1, 10]]), 0],   // rolls aside a little
      jaw: track(t, [[0, 0], [0.07, 14], [0.3, 10], [KNEES, -8], [TIP, 6], [DOWN, -31, 'fall'], [0.83, -33], [1, -33]]),
      world: true, hands: { L: hand(1), R: hand(-1) }, elbow: { L: lerp(restElbow(1), [1, 0.1, -0.3], limp), R: lerp(restElbow(-1), [-1, 0.1, -0.3], limp) },
      feet: { L: foot(1), R: foot(-1) }, knee: s => [s * 0.3, 0, 1],
      flare: track(t, [[0, [0, 0]], [0.07, [20, 0]], [0.24, [18, 0]], [KNEES, [26, -20]], [TIP, [30, -20]], [DOWN, [44, -20]], [0.8, [34, -20], 'fall'], [1, [34, -20]]]),
      tail: i => [track(Math.max(0, t - i * 0.015), [[0, 0], [0.24, 0], [TIP, -4], [DOWN, 14 + 5 * i], [0.88, -10, 'fall'], [0.92, -4], [0.95, -10, 'fall'], [1, -10]]), 3 * i * (1 - limp) * wave(t, 2, i * 0.1) + 5 * limp, 0],
      swirl: { t: t * (1 - limp * 0.5), amp: 16 * (1 - limp), droop: limp, cycles: 2 },
      eyes: track(t, [[0, 1], [0.72, 1], [0.76, 0], [0.79, 0.95], [0.86, 0], [1, 0]]),
      core: track(t, [[0, 1], [0.05, 1.5], [0.12, 1.1], [0.22, 1.7], [0.3, 1.9], [0.34, 0], [1, 0]]), charge: track(t, [[0, 0], [0.05, 1], [0.3, 1.02], [0.38, 0], [1, 0]]),
      booms: [burst(t, 2 / 48, 13) + 0.8 * burst(t, 32 / 48, 13), burst(t, 8 / 48, 13), 1.3 * burst(t, 15 / 48, 9)],
    };
  } },
};

mech.write({ clips: CLIPS, solve });
if (process.argv.includes('--check')) {
  const trunk = ['torso', 'hips', 'neck0', 'neck1', 'head', 'jaw'], legs = SIDES.flatMap(([k]) => ['thigh' + k, 'shin' + k, 'foot' + k]);
  const skip = (joint, c) => joint === 'torso' && Math.abs(c[0]) > 0.6;                  // what the arms are attached to
  const ends = Object.values(strands).slice(0, 4).flatMap(ids => ids.slice(3));
  mech.report({ clips: CLIPS, solve, groups: {
    ...Object.fromEntries(SIDES.map(([k]) => ['arm' + k, [['foreArm' + k, 'hand' + k], [...trunk, ...legs], { skip }]])),
    ...Object.fromEntries(SIDES.map(([k]) => ['blade' + k, [['blade' + k], ['head', 'neck1', 'foreArm' + k, 'hand' + k]]])),
    legs: [['thighL', 'shinL', 'footL'], ['thighR', 'shinR', 'footR']],
    feet: [['footL', 'footR', 'shinL', 'shinR'], ['torso', 'hips']],
    tail: [tail.slice(1), legs],
    jaw: [['jaw'], ['torso']],
    tentacle: [ends, ['torso', 'hips', 'bladeL', 'bladeR', ...tail]],
  } });
}
