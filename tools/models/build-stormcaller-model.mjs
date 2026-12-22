// Builds the low-poly 3D model of the boss Stormcaller ("Pombo Raio"): a giant electric storm bird.
// Usage: node tools/models/build-stormcaller-model.mjs [--check]     (--check prints how far the moving parts sink into the body, per frame)
// Outputs:
//   - assets/models/stormcaller.glb          (glTF 2.0: rigid node rig, clips idle / walking / attack / fly / special / death)
//   - assets/models/stormcaller-viewer.html  (viewer.html with the model embedded; opens straight from disk)
//
// About 4.4 units tall, 6 long, 5.6 wide with the wings half folded. "L" is the bird's left (+X).
// Every long wing feather hangs on its own joint, so a wing folds, fans and bends like one.

import {
  add, sub, mul, dot, cross, len, norm, lerp, smooth, qmul, qinv, qrot, qaxis, qbasis, euler, nlerp, flat, track, burst, solveLimb, walkFoot, createMech, ID, SIDES,
} from './mech-kit.mjs';

// Plumage gets a little of its own light: the wings are often seen from below, on their unlit side.
const plume = (color, k = 0.3) => ({ color, emissive: [16, 8, 0].reduce((a, sh) => a | Math.round((color >> sh & 255) * k) << sh, 0) });
const MATERIALS = {
  feather:      plume(0x5648a4, 0.36),
  featherLight: plume(0x7c6ccc, 0.36),
  featherDark:  plume(0x352a66, 0.4),
  violet:       plume(0x7867c6, 0.55),
  blue:         plume(0x4676c2, 0.62),
  blueLight:    plume(0x5a96d8, 0.36),
  cyan:         plume(0x2ea4c4, 0.65),
  cyanLight:    plume(0x72d8ee, 0.45),
  bone:         plume(0xe2c08e, 0.25),
  boneLight:    plume(0xf4deb2, 0.25),
  boneDark:     plume(0x946f60, 0.25),
  belly:        plume(0xc49a76, 0.42),
  bellyLight:   plume(0xd8b48e, 0.25),
  bellyDark:    plume(0x80595c, 0.25),
  mouth:        { color: 0x35101f },
  tongue:       plume(0xc05672),
  crystal:      { color: 0x14c4ee, emissive: 0x0888b4 },
  glow:         { color: 0x18cfff, emissive: 0x10b8f4 },
  glowHot:      { color: 0xe4ffff, emissive: 0xb0f4ff },
  outline:      { color: 0x120d1c, unlit: true },
};
const mech = createMech({
  name: 'stormcaller', title: 'Pombo Raio', materials: MATERIALS, outline: 0.034,
  edges: {
    feather: ['featherLight', 'featherDark'], violet: ['violet', 'feather'], blue: ['blueLight', 'featherDark'], cyan: ['cyanLight', 'blue'],
    bone: ['boneLight', 'boneDark'], belly: ['bellyLight', 'bellyDark'],
  },
});
const { node, part, chain } = mech;

// ---------------------------------------------------------------------------
// Orientation helpers. frame(dir, up): the rotation whose -Y runs along dir with +Z as close to `up` as it can.
// ---------------------------------------------------------------------------
const X = [1, 0, 0], TAU = Math.PI * 2;
function frame(dir, up) {
  const y = norm(mul(dir, -1)), z = norm(sub(up, mul(y, dot(up, y))));
  return qbasis(cross(y, z), y, z);
}
// The kit's slab only takes Euler degrees (X, then Z, then Y).
function toEuler(q) {
  const x = qrot(q, [1, 0, 0]), y = qrot(q, [0, 1, 0]), z = qrot(q, [0, 0, 1]), D = 180 / Math.PI;
  return [Math.atan2(-z[1], y[1]) * D, Math.atan2(-x[2], x[0]) * D, Math.asin(Math.max(-1, Math.min(1, x[1]))) * D];
}
// Plate on joint n (at J in model space): outline pts [x, y] in the frame q at `root`, extruded lo..hi along its Z.
function plate(n, J, mat, root, q, pts, lo, hi, o = {}) {
  const c = [...mul(pts.reduce((a, p) => [a[0] + p[0], a[1] + p[1], 0], [0, 0, 0]), 1 / pts.length).slice(0, 2), (lo + hi) / 2];
  part(n, add(sub(sub(c, qrot(q, c)), root), J)).slab(mat, 'z', pts, lo, hi, { bev: 0.02, ...o, rot: toEuler(q) });
}
// Cone or horn segment from a to b with a ridge toward `up`.
function cone(n, J, mat, a, b, r0, r1, up = [0, 1, 0], o = {}) {
  const y = norm(sub(b, a)), x = mul(norm(sub(up, mul(y, dot(up, y)))), -1);
  part(n, J).tube(mat, mul(add(a, b), 0.5), r0, len(sub(b, a)), null, { sides: 5, r1, ...o, q: qbasis(x, y, cross(x, y)) });
}
// Half widths of a feather along its length; `mats` split it in bands from root to tip.
const WIDTHS = [[0, 0.3], [0.3, 0.45], [0.58, 0.5], [0.8, 0.37], [1, 0.03]];
const widthAt = t => { const i = Math.max(1, WIDTHS.findIndex(w => w[0] >= t)), [a, b] = [WIDTHS[i - 1], WIDTHS[i]]; return a[1] + (b[1] - a[1]) * (t - a[0]) / (b[0] - a[0]); };
const CUTS = { 2: [0, 0.6, 1], 3: [0, 0.5, 0.76, 1] };
function feather(n, J, root, q, L, W, mats, th = 0.07) {
  if (mats.length === 1) {
    plate(n, J, mats[0], root, q, [[-0.34 * W, 0], [0.34 * W, 0], [0.5 * W, -0.5 * L], [0, -L], [-0.5 * W, -0.5 * L]], -th / 2, th / 2, { bev: th * 0.35 });
    return;
  }
  const cuts = CUTS[mats.length];
  mats.forEach((mat, i) => {
    const a = Math.max(0, cuts[i] - (i ? 0.03 : 0)), b = cuts[i + 1];
    const ts = [a, ...WIDTHS.map(w => w[0]).filter(t => t > a + 0.04 && t < b - 0.04), b];
    const side = ts.map(t => [widthAt(t) * W, -t * L]);
    plate(n, J, mat, root, q, [...side, ...side.map(([x, y]) => [-x, y]).reverse()], -th / 2 - i * 0.004, th / 2 + i * 0.004, { bev: th * 0.35 });
  });
}
const quill = (n, J, root, tip, up, W, mats, th) => feather(n, J, root, frame(sub(tip, root), up), len(sub(tip, root)), W, mats, th);

const PLAIN = ['feather'], DUO = ['feather', 'violet'], LONG = ['feather', 'violet', 'cyan'], LOW = ['blue', 'blueLight', 'cyan'], INNER = ['feather', 'blue', 'cyan'], RUFF = ['blue', 'cyan'], TAILS = ['violet', 'blueLight'];

// ---------------------------------------------------------------------------
// Rig. Joint positions are in model space at rest.
// ---------------------------------------------------------------------------
const HIPS = [0, 1.9, -0.35], TORSO = [0, 2.0, 0.2], NECK = [[0, 2.5, 0.85], [0, 2.85, 1.2]], HEAD = [0, 3.2, 1.55], JAW = [0, 3.06, 1.95];
const TAIL = [[0, 1.75, -1.2], [0, 1.4, -1.7], [0, 1.15, -2.1]];
const THIGH = 1.0, SHIN = 0.64, ANKLE = 0.34;
const hip = s => [s * 0.76, 1.56, 0.08];
const CRYSTAL = [0, 3.0, -0.42], BEAK = [0, 3.0, 2.75];

node('stormcaller', null);
node('hips', 'stormcaller', HIPS);
node('torso', 'hips', sub(TORSO, HIPS));
const neck = chain('neck', 'torso', TORSO, NECK);
node('head', 'neck1', sub(HEAD, NECK[1]));
node('jaw', 'head', sub(JAW, HEAD));
const tail = chain('tail', 'hips', HIPS, TAIL);
for (const [k, s] of SIDES) {
  mech.legJoints(k, sub(hip(s), HIPS), THIGH, SHIN);
}

// ---------------------------------------------------------------------------
// Wings, described for the left side and mirrored. Bones: shoulder, elbow, wrist, tip. Two poses: REST (half folded, as in the
// picture) and OPEN (spread like an eagle on a coat of arms). A bone's or feather's frame has -Y along it and +Z on the upper side.
// ---------------------------------------------------------------------------
const BONES = [[0.74, 2.62, 0.58], [1.06, 2.9, -0.06], [1.36, 2.92, 0.74], [1.98, 2.6, 0.62]];
const ROOF = norm([0.64, 0.73, -0.12]), TRAIL = norm([0, -0.86, -0.5]), SKY = cross(X, TRAIL);     // upper side at rest; trailing edge and upper side when open
const spread = deg => add(mul(TRAIL, Math.cos(deg * Math.PI / 180)), mul(X, Math.sin(deg * Math.PI / 180)));
const boneRest = [0, 1, 2].map(i => frame(sub(BONES[i + 1], BONES[i]), ROOF));
const boneOpen = [112, 104, 82].map(a => frame(spread(a), SKY));
// [bone, how far along it, layer (up from the wing's plane), tip at rest, spread angle, width, bands]
const FEATHERS = [
  // short coverts on top
  [2, 0.95, 0.15, [2.5, 2.42, 0.2], 78, 0.4, PLAIN], [2, 0.5, 0.17, [2.2, 2.3, -0.1], 62, 0.42, PLAIN], [2, 0.0, 0.18, [1.85, 2.3, -0.42], 45, 0.44, PLAIN], [2, 0.3, 0.1, [1.98, 1.95, 0.48], 68, 0.42, PLAIN], [1, 0.95, 0.1, [1.66, 2.0, 0.78], 52, 0.42, PLAIN],
  [1, 0.55, 0.18, [1.5, 2.38, -0.72], 26, 0.44, PLAIN], [1, 0.05, 0.18, [1.2, 2.5, -1.0], 10, 0.44, PLAIN], [0, 0.45, 0.17, [0.95, 2.55, -0.9], 2, 0.42, PLAIN],
  // long flight feathers
  [2, 1.0, 0.03, [2.82, 1.55, 0.05], 74, 0.52, LONG], [2, 0.62, 0.05, [2.48, 1.6, -0.42], 58, 0.56, LONG], [2, 0.2, 0.07, [2.1, 1.72, -0.9], 43, 0.6, LONG],
  [1, 0.8, 0.08, [1.75, 1.8, -1.3], 29, 0.62, LONG], [1, 0.35, 0.08, [1.38, 1.9, -1.62], 14, 0.62, LONG], [0, 0.7, 0.07, [1.05, 2.1, -1.6], 3, 0.62, DUO],
  // lower row
  [2, 0.8, -0.1, [2.8, 0.72, -0.98], 66, 0.5, LOW], [2, 0.3, -0.09, [2.36, 0.86, -1.48], 50, 0.56, LOW], [1, 0.85, -0.08, [1.86, 1.06, -1.72], 35, 0.6, INNER],
  [1, 0.4, -0.08, [1.42, 1.2, -1.98], 20, 0.62, INNER],
].map(([bone, along, layer, tip, angle, W, mats]) => {
  const root = add(lerp(BONES[bone], BONES[bone + 1], along), mul(ROOF, layer)), back = qinv(boneRest[bone]);
  return {
    bone, W, mats, L: len(sub(tip, root)), t: qrot(back, sub(root, BONES[bone])), out: angle / 78, low: layer < 0,
    rest: qmul(back, frame(sub(tip, root), ROOF)), open: qmul(qinv(boneOpen[bone]), frame(spread(angle), SKY)),
  };
});
const flipP = (p, s) => [p[0] * s, p[1], p[2]], flipQ = (q, s) => (s > 0 ? q : [q[0], -q[1], -q[2], q[3]]);
const wingIds = (k, i) => 'wing' + k + i, plumeIds = (k, i) => 'plume' + k + i;

for (const [k, s] of SIDES) {
  for (let i = 0; i < 3; i++) {
    const L = len(sub(BONES[i + 1], BONES[i])), up = i ? len(sub(BONES[i], BONES[i - 1])) : 0;
    node(wingIds(k, i), i ? wingIds(k, i - 1) : 'torso', i ? [0, -up, 0] : sub(flipP(BONES[0], s), TORSO));
    const r = [0.2, 0.19, 0.17][i], p = part(wingIds(k, i));
    p.pipe('feather', [0, 0.1, 0.04], [0, -L * 0.55, 0.05], r, r * 1.1, { sides: 7 });
    p.pipe('featherLight', [0, -L * 0.4, 0.05], [0, -L - 0.1, 0.03], r * 1.1, r * (i === 2 ? 0.5 : 0.9), { sides: 7 });
  }
  FEATHERS.forEach((f, i) => {
    node(plumeIds(k, i), wingIds(k, f.bone), flipP(f.t, s));
    feather(plumeIds(k, i), [0, 0, 0], [0, 0, 0], ID, f.L, f.W, f.mats, 0.065);
  });
}

// ---------------------------------------------------------------------------
// Body
// ---------------------------------------------------------------------------
function buildBody() {
  const h = part('hips', HIPS), t = part('torso', TORSO);
  t.slab('feather', 'x', [[1.2, 2.4], [0.85, 2.75], [0.2, 2.9], [-0.5, 2.82], [-0.5, 1.0], [0.1, 0.78], [0.75, 0.98], [1.15, 1.4], [1.3, 1.9]], -0.72, 0.72, { bev: 0.32 });
  h.slab('featherDark', 'x', [[0.1, 2.84], [-0.5, 2.84], [-1.0, 2.55], [-1.5, 2.02], [-1.75, 1.55], [-1.4, 1.1], [-0.7, 0.8], [0.1, 0.76]], -0.6, 0.6, { bev: 0.3 });
  // belly: overlapping plates that narrow downward, each a centre piece and two cheeks
  const line = [[1.36, 2.02, 0.62], [1.42, 1.66, 0.58], [1.24, 1.3, 0.5], [0.92, 1.0, 0.42], [0.5, 0.76, 0.33], [0.04, 0.64, 0.22]];   // z, y, half width
  line.forEach(([z, y, w], i) => {
    const [z1, y1] = line[i + 1] || [-0.36, 0.62], [z0, y0] = line[i - 1] || [1.2, 2.3];
    const dir = norm([0, y1 - y0, z1 - z0]), up = norm([0, dir[2], -dir[1]]), H = 0.44, n = i < 5 ? 'torso' : 'hips', J = i < 5 ? TORSO : HIPS;
    plate(n, J, 'belly', [0, y + 0.02, z], frame(dir, up), [[-w * 0.62, 0.22], [w * 0.62, 0.22], [w * 0.55, -H * 0.3], [0, -H * 0.56], [-w * 0.55, -H * 0.3]], -0.16, 0.07 - i * 0.004, { bev: 0.05 });
    for (const s of [-1, 1]) {
      const q = frame(add(dir, [s * -0.12, 0, 0]), norm(add(up, [s * 0.75, 0, 0])));
      plate(n, J, 'belly', [s * w * 0.8, y + 0.05, z - 0.12], q, [[-0.24, 0.2], [0.24, 0.2], [0.22, -0.16], [0, -0.24], [-0.22, -0.16]], -0.12, 0.05, { bev: 0.05 });
    }
  });

  // feathers down the back, in overlapping rows on both sides of the spikes
  const back = [[0.75, 2.92, 'torso'], [0.3, 3.0, 'torso'], [-0.15, 2.98, 'torso'], [-0.55, 2.88, 'hips'], [-0.95, 2.6, 'hips'], [-1.28, 2.22, 'hips']];
  back.forEach(([z, y, n], i) => {
    const J = n === 'hips' ? HIPS : TORSO, [z1, y1] = back[i + 1] || [-1.6, 1.8], d = norm([0, y1 - y, z1 - z]), up = [0, -d[2], d[1]];
    for (const s of [-1, 1]) {
      quill(n, J, [s * 0.18, y, z + 0.1], add(add([s * 0.4, y, z + 0.1], mul(d, 0.78)), mul(up, 0.05)), add(up, [s * 0.3, 0, 0]), 0.46, i % 2 ? ['violet'] : PLAIN);
      if (i > 1) quill(n, J, [s * 0.42, y - 0.14, z + 0.08], add([s * 0.78, y - 0.24, z + 0.08], mul(d, 0.72)), add(up, [s * 0.8, 0, 0]), 0.46, i % 2 ? PLAIN : ['violet']);
    }
  });
  // flanks, seen when the wings lift
  for (const s of [-1, 1]) for (const [y, z, n, mat] of [[2.3, 0.35, 'torso', 'violet'], [2.35, -0.25, 'torso', 'feather'], [2.25, -0.85, 'hips', 'violet'], [1.75, 0.0, 'torso', 'feather'], [1.85, -0.6, 'hips', 'feather'], [1.8, 0.6, 'torso', 'violet']]) {
    quill(n, n === 'hips' ? HIPS : TORSO, [s * (n === 'hips' ? 0.6 : 0.7), y, z], [s * (n === 'hips' ? 0.68 : 0.78), y - 0.5, z - 0.6], [s, 0.25, 0], 0.5, [mat]);
  }
  // rump, over the root of the tail
  for (const s of [-1, 1]) {
    quill('hips', HIPS, [s * 0.4, 1.95, -1.15], [s * 0.72, 1.3, -1.75], [s * 0.7, 0.6, -0.5], 0.44, ['violet']);
    quill('hips', HIPS, [s * 0.5, 1.6, -0.95], [s * 0.76, 0.98, -1.5], [s, 0.3, -0.4], 0.44, PLAIN);
  }
  // tail
  const tl = (i, ...a) => quill(tail[i], TAIL[i], ...a);
  part(tail[0], TAIL[0]).pipe('featherDark', [0, 1.85, -1.05], TAIL[1], 0.42, 0.3, { sides: 7 });
  part(tail[1], TAIL[1]).pipe('featherDark', TAIL[1], TAIL[2], 0.3, 0.18, { sides: 7 });
  tl(0, [0, 2.0, -1.4], [0, 1.5, -2.16], [0, 0.8, -0.6], 0.54, DUO);
  for (const s of [-1, 1]) {
    tl(0, [s * 0.24, 1.88, -1.32], [s * 0.5, 1.26, -2.1], [s * 0.5, 0.8, -0.6], 0.5, DUO);
    tl(0, [s * 0.32, 1.52, -1.3], [s * 0.78, 0.7, -1.95], [s, 0.6, -0.4], 0.5, TAILS);
    tl(1, [s * 0.16, 1.54, -1.75], [s * 0.42, 0.92, -2.6], [s * 0.7, 0.8, -0.5], 0.5, DUO);
    tl(1, [s * 0.2, 1.24, -1.6], [s * 0.46, 0.4, -2.35], [s, 0.6, -0.5], 0.48, TAILS);
    tl(2, [s * 0.1, 1.2, -2.0], [s * 0.3, 0.9, -2.86], [s * 0.8, 1, -0.2], 0.42, TAILS);
    tl(2, [s * 0.05, 1.16, -2.35], [s * 0.1, 1.24, -3.04], [s, 0.5, 0.2], 0.34, DUO);
  }
  tl(1, [0, 1.62, -1.8], [0, 1.2, -2.66], [0, 0.8, -0.5], 0.52, DUO);
  tl(2, [0, 1.24, -2.1], [0, 1.08, -2.86], [0, 1, -0.2], 0.48, TAILS);
  tl(2, [0, 1.05, -1.95], [0, 0.26, -2.62], [0, 0.8, -0.6], 0.54, RUFF);
}

// Curved horn: thick lower half, hooked tip. base and tip in model space; `hook` pushes the middle up and forward.
function horn(n, J, base, tip, r, mats = ['bone', 'bone'], hook = 0.12) {
  const mid = add(lerp(base, tip, 0.5), [0, hook, hook * 0.7]), up = [0, 0.7, 0.7];
  cone(n, J, mats[0], base, mid, r, r * 0.68, up);
  cone(n, J, mats[1], lerp(base, mid, 0.86), tip, r * 0.72, 0.012, up);
}
function buildSpikes() {
  horn('neck1', NECK[1], [0, 3.28, 0.85], [0, 3.7, 0.36], 0.22);
  horn('torso', TORSO, [0, 2.95, 0.2], [0, 3.6, -0.22], 0.23);
  horn('hips', HIPS, [0, 2.86, -0.78], [0, 3.26, -1.3], 0.23, ['bone', 'cyan']);
  horn('hips', HIPS, [0, 2.5, -1.18], [0, 2.82, -1.76], 0.24);
  horn(tail[0], TAIL[0], [0, 2.05, -1.55], [0, 2.32, -2.08], 0.21);
  horn(tail[1], TAIL[1], [0, 1.62, -1.95], [0, 1.84, -2.34], 0.17, undefined, 0.08);
  horn(tail[2], TAIL[2], [0, 1.26, -2.28], [0, 1.42, -2.5], 0.12, undefined, 0.04);
  // the crystal: a tall blade, bright core on both faces
  node('crystal', 'torso', sub(CRYSTAL, TORSO));
  const p = part('crystal', CRYSTAL);
  p.slab('crystal', 'x', [[-0.18, 2.9], [-0.16, 3.3], [-0.36, 3.62], [-0.72, 3.62], [-0.62, 2.95]], -0.15, 0.15, { bev: 0.07, narrow: 0.4 });
  p.slab('crystal', 'x', [[-0.32, 3.52], [-0.52, 3.76], [-1.06, 3.94], [-0.86, 3.68], [-0.72, 3.5]], -0.09, 0.09, { bev: 0.045, narrow: 0.6 });
  p.slab('glowHot', 'x', [[-0.34, 3.08], [-0.38, 3.36], [-0.62, 3.6], [-0.5, 3.3]], -0.15, 0.15, { ...flat, narrow: 0.3 });
}

function buildHead() {
  const N0 = ['neck0', NECK[0]], N1 = ['neck1', NECK[1]], H = ['head', HEAD], T = ['torso', TORSO];
  cone('neck0', NECK[0], 'featherDark', [0, 2.15, 0.85], [0, 2.8, 1.15], 0.66, 0.6, [0, 1, 0], { sides: 9 });
  cone('neck1', NECK[1], 'featherDark', [0, 2.65, 1.1], [0, 3.15, 1.4], 0.6, 0.5, [0, 1, 0], { sides: 9 });
  // collar rows: feathers around the neck, a = angle from the front
  const row = (at, c, r, out, drop, angles, W, mats) => angles.forEach((a, i) => {
    const d = [Math.sin(a * Math.PI / 180), 0, Math.cos(a * Math.PI / 180)], root = add(c, [d[0] * r, 0, d[2] * r]);
    quill(...at, root, add(root, [d[0] * out, -drop, d[2] * out]), add(d, [0, 0.4, 0]), W, typeof mats === 'function' ? mats(a) : mats);
  });
  row(T, [0, 2.44, 0.98], 0.55, 0.3, 0.86, [0], 0.44, RUFF);
  row(T, [0, 2.5, 0.92], 0.56, 0.38, 0.8, [-24, 24, -49, 49], 0.42, RUFF);
  row(T, [0, 2.6, 0.88], 0.56, 0.5, 0.88, [-74, 74], 0.46, RUFF);
  row(T, [0, 2.66, 0.8], 0.54, 0.44, 0.66, [-100, 100], 0.42, DUO);
  row(N0, [0, 2.76, 1.12], 0.54, 0.34, 0.76, [-12, 12, -36, 36], 0.36, ['violet']);
  row(N0, [0, 2.86, 1.05], 0.56, 0.44, 0.74, [-60, 60, -86, 86], 0.4, ['violet']);
  row(N0, [0, 2.95, 0.98], 0.5, 0.46, 0.5, [-112, 112, -140, 140], 0.4, PLAIN);
  row(N1, [0, 3.0, 1.32], 0.52, 0.3, 0.62, [0, -24, 24], 0.32, PLAIN);
  row(N1, [0, 3.08, 1.3], 0.52, 0.38, 0.64, [-48, 48], 0.36, ['violet']);
  row(N1, [0, 3.14, 1.28], 0.52, 0.42, 0.6, [-72, 72, -96, 96], 0.36, ['violet']);
  row(N1, [0, 3.25, 1.15], 0.44, 0.44, 0.4, [-122, 122, -150, 150], 0.36, PLAIN);

  // skull, face and cheeks
  const h = part('head', HEAD), j = part('jaw', JAW);
  h.slab('feather', 'x', [[1.9, 3.62], [1.5, 3.72], [1.12, 3.56], [0.98, 3.2], [1.3, 2.98], [1.95, 3.02], [2.08, 3.3]], -0.54, 0.54, { bev: 0.2 });
  h.slab('featherDark', 'x', [[2.3, 3.5], [1.8, 3.64], [1.7, 3.05], [2.1, 3.05]], -0.4, 0.4, { bev: 0.12 });
  for (const s of [-1, 1]) {
    // eye: a glowing disc looking out and forward
    const out = norm([s * 0.64, 0.02, 0.77]), eye = [s * 0.42, 3.36, 2.0], disc = (n, mat, r, d) => cone(n, n === 'head' ? HEAD : eye, mat, add(eye, mul(out, -0.12)), add(eye, mul(out, d)), r, r * 0.92, undefined, { sides: 10, line: mat === 'mouth' });
    disc('head', 'mouth', 0.21, 0.05);
    node('eye' + (s > 0 ? 'L' : 'R'), 'head', sub(eye, HEAD));                   // the glow has its own joint: it goes out in death
    disc('eye' + (s > 0 ? 'L' : 'R'), 'glow', 0.18, 0.09); disc('eye' + (s > 0 ? 'L' : 'R'), 'glowHot', 0.1, 0.11);
    // brow: heavy plates that drop toward the beak
    plate(...H, 'featherLight', [s * 0.12, 3.47, 2.34], frame(norm([s * 0.56, 0.25, -0.56]), norm([s * 0.1, 1, 0.5])), [[-0.1, 0.06], [0.1, 0.06], [0.17, -0.36], [0.07, -0.76], [-0.07, -0.72], [-0.15, -0.36]], -0.09, 0.09, { bev: 0.05 });
    quill(...H, [s * 0.36, 3.66, 1.85], [s * 0.62, 3.5, 0.98], [s * 0.8, 1, 0], 0.4, PLAIN);
    quill(...H, [s * 0.14, 3.72, 1.95], [s * 0.26, 3.72, 1.0], [s * 0.1, 1, 0], 0.36, PLAIN);
    // cheeks
    quill(...H, [s * 0.5, 3.52, 1.85], [s * 0.84, 3.2, 1.42], [s * 0.7, 0.4, 0.6], 0.32, ['violet']);
    quill(...H, [s * 0.47, 3.28, 1.92], [s * 0.78, 2.86, 1.62], [s * 0.7, 0.2, 0.7], 0.32, PLAIN);
    quill(...H, [s * 0.5, 3.32, 1.75], [s * 0.76, 3.12, 1.08], [s, 0.2, 0.2], 0.36, DUO);
    quill(...H, [s * 0.48, 3.16, 1.8], [s * 0.72, 2.8, 1.35], [s, 0.2, 0.3], 0.36, PLAIN);
    horn(...H, [s * 0.3, 3.7, 1.95], [s * 0.36, 4.06, 1.62], 0.1, ['bone', 'bone'], 0.05);
  }
  horn(...H, [0, 3.62, 1.42], [0, 4.32, 0.76], 0.21, undefined, 0.13);
  horn(...H, [0, 3.56, 1.1], [0, 3.72, 0.86], 0.09, undefined, 0.04);

  // upper beak: ridged wedge and hooked tip
  cone(...H, 'bone', [0, 3.24, 1.98], [0, 3.3, 2.58], 0.42, 0.25);
  cone(...H, 'bone', [0, 3.3, 2.5], [0, 3.21, 2.82], 0.27, 0.17);
  cone(...H, 'bone', [0, 3.27, 2.76], [0, 2.98, 2.96], 0.18, 0.02, [0, 0.4, 1]);
  h.box('mouth', [0, 3.0, 2.28], [0.52, 0.06, 0.56], { bev: 0, line: false, top: [1, 1] });
  h.box('mouth', [0, 2.96, 1.86], [0.56, 0.4, 0.2], { bev: 0.05 });
  for (const s of [-1, 1]) h.box('mouth', [s * 0.17, 3.44, 2.5], [0.08, 0.06, 0.1], flat);
  // lower beak, open at rest; its inside is dark with a tongue
  const dir = norm([0, -0.5, 0.66]), up = norm([0, 0.66, 0.5]), tip = [0, 2.48, 2.62];
  const q = frame(dir, up);
  plate(...['jaw', JAW], 'bone', [0, 2.98, 1.92], q, [[-0.4, 0.04], [0.4, 0.04], [0.3, -0.42], [0, -0.86], [-0.3, -0.42]], -0.2, 0.04, { bev: 0.05 });
  plate(...['jaw', JAW], 'mouth', [0, 2.98, 1.92], q, [[-0.3, 0.02], [0.3, 0.02], [0.21, -0.4], [0, -0.68], [-0.21, -0.4]], 0, 0.052, flat);
  plate(...['jaw', JAW], 'tongue', [0, 2.98, 1.92], q, [[-0.12, 0], [0.12, 0], [0.14, -0.32], [0, -0.52], [-0.14, -0.32]], 0.03, 0.1, { bev: 0.03, line: false });
}

function buildLeg(k, s) {
  const th = part('thigh' + k), sh = part('shin' + k), J = [0, ANKLE, 0], o = [s * -0.17, 0, -0.1];      // the hock bends backward, which turns the thigh's own X and Z around
  th.pipe('feather', add(o, [0, 0.2, 0]), add(o, [0, -0.4, 0]), 0.4, 0.54, { sides: 8 });
  th.pipe('feather', add(o, [0, -0.38, 0]), [s * -0.04, -1.0, -0.03], 0.54, 0.26, { sides: 8 });
  // rows of feathers. [angles: 0 outward, 90 front], height, radius at root and tip
  for (const [angles, y, r0, r1, mat] of [[[-45, 5, 55, 105], -0.52, 0.56, 0.46, 'feather'], [[-70, -20, 30, 80, 130], -0.24, 0.55, 0.58, 'violet'], [[-45, 5, 55, 105], 0.06, 0.46, 0.6, 'feather']]) for (const a of angles) {
    const g = a * Math.PI / 180, d = [-s * Math.cos(g), 0, -Math.sin(g)];
    quill('thigh' + k, [0, 0, 0], add(o, [d[0] * r0, y, d[2] * r0]), add(o, [d[0] * r1, y - 0.46, d[2] * r1]), add(d, [0, 0.2, 0]), 0.36, [mat], 0.07);
  }
  // scaly shank in stacked rings
  for (let i = 0; i < 4; i++) sh.pipe('belly', [0, 0.06 - i * 0.16, 0], [0, -0.14 - i * 0.16, 0], 0.235 - i * 0.008, 0.18, { sides: 7 });
  const f = ['foot' + k, J];
  cone(...f, 'belly', [0, 0.4, 0.02], [0, 0.16, 0.1], 0.2, 0.24, [0, 0, 1], { sides: 7 });
  // toes: a scaled knuckle and a big talon. [side, forward] of the talon's tip
  for (const [x, z, r] of [[-0.42, 0.42, 0.15], [0.16, 0.74, 0.17], [0.66, 0.36, 0.15], [-0.02, -0.52, 0.13]]) {
    const L = Math.hypot(x, z), at = (d, y) => [s * x / L * d, y, z / L * d + 0.05], up = [0, 1, 0];
    cone(...f, 'belly', at(0.02, 0.2), at(L * 0.55, 0.22), r, r * 1.05, up, { sides: 6 });
    cone(...f, 'bone', at(L * 0.42, 0.25), at(L * 0.86, 0.22), r * 1.12, r * 0.85, up);
    cone(...f, 'bone', at(L * 0.8, 0.24), at(L * 1.12, 0.02), r * 0.86, 0.02, up);
  }
}

// ---------------------------------------------------------------------------
// Lightning: zigzag arcs, each on its own joint and scaled to 0 until it strikes. pts: [x, y] corners.
// ---------------------------------------------------------------------------
function zigzag(n, pts, w) {
  const p = part(n);
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], k = 1 - 0.6 * i / pts.length;
    p.beam('glowHot', a, b, w * k * 0.7, { bev: 0, line: false });
    p.beam('glow', add(a, [w * k * 0.4, -w * k * 0.4, 0]), add(b, [w * k * 0.4, -w * k * 0.4, 0]), w * k * 0.7, { bev: 0, line: false });   // blue rim
  }
}
const ARCS = 8;
function buildLightning() {
  node('bolt', 'head', sub(BEAK, HEAD));                                         // spat forward by the attack, along +Z
  zigzag('bolt', [[0, 0, 0], [0.22, 0.14, 0.4], [-0.16, -0.04, 0.72], [0.2, 0.1, 1.15], [-0.2, -0.12, 1.5], [0.1, 0.06, 1.95], [-0.04, -0.06, 2.4]], 0.24);
  zigzag('bolt', [[-0.16, -0.04, 0.72], [-0.42, 0.18, 0.95], [-0.36, 0.3, 1.25], [-0.62, 0.42, 1.5]], 0.13);
  zigzag('bolt', [[0.2, 0.1, 1.15], [0.45, -0.1, 1.35], [0.38, -0.26, 1.6], [0.6, -0.34, 1.85]], 0.13);
  node('spark', 'head', sub(BEAK, HEAD));
  const g = part('spark');
  for (let i = 0; i < 8; i++) {
    const a = i / 8 * TAU, d = [Math.cos(a), Math.sin(a), i % 2 ? 0.6 : 0.2];
    g.pipe('glow', [0, 0, 0], mul(d, i % 2 ? 0.34 : 0.55), 0.1, 0.01, { sides: 5, line: false });
  }
  g.pipe('glowHot', [0, 0, -0.1], [0, 0, 0.28], 0.19, 0.1, { sides: 8, line: false });
  for (let i = 0; i < ARCS; i++) {                                               // hang from the torso, growing outward from their joint
    node('arc' + i, 'torso', [0, 0, 0]);
    const f = i % 2 ? 1 : -1;
    zigzag('arc' + i, [[0, 0, 0], [0.18 * f, 0.36, 0.05], [-0.1 * f, 0.6, -0.05], [0.24 * f, 0.98, 0.06], [0.02 * f, 1.2, 0], [0.34 * f, 1.62, 0.04]], 0.17);
    zigzag('arc' + i, [[-0.1 * f, 0.6, -0.05], [-0.38 * f, 0.86, 0.06], [-0.34 * f, 1.12, 0]], 0.1);
  }
  node('flare', 'crystal', [0, 0.55, -0.12]);
  const c = part('flare');
  for (let i = 0; i < 10; i++) {
    const a = i / 10 * TAU, d = [i % 3 === 0 ? 0.5 : i % 3 === 1 ? -0.5 : 0, Math.cos(a), Math.sin(a)];
    c.pipe(i % 2 ? 'glow' : 'glowHot', mul(d, 0.12), mul(d, i % 2 ? 0.95 : 0.6), 0.1, 0.008, { sides: 5, line: false });
  }
}

buildBody();
buildSpikes();
buildHead();
buildLightning();
for (const [k, s] of SIDES) buildLeg(k, s);

// ---------------------------------------------------------------------------
// Posing
// ---------------------------------------------------------------------------
const stand = s => ({ p: [s * 1.14, ANKLE, s > 0 ? -0.46 : 0.86], q: euler([0, s * 12, 0]) });   // the left foot back, as in the profile
// step / lift: how far the right foot has moved forward and up from there.
const standing = (step = 0, lift = 0) => { const R = stand(-1); return { L: stand(1), R: { p: add(R.p, [0, lift, step]), q: qmul(R.q, euler([lift * 70, 0, 0])) } }; };
const turn = (x, y = 0, z = 0) => euler([x, y, z]);
const bend = deg => qaxis(X, -deg);                                              // lifts a bone or feather toward its upper side

// One wing. w: { open: 0 rest .. 1 spread, up / sweep / twist: degrees at the shoulder (tips up, tips forward, trailing edge up), elbow and
// wrist: degrees up, lag / inner: how far the outer / inner feathers bend up }
function solveWing(out, k, s, { open = 0, up = 0, sweep = 0, twist = 0, elbow = 0, wrist = 0, lag = 0, inner = 0 }) {
  const swing = qmul(qaxis([0, 0, 1], up), qmul(qaxis([0, 1, 0], -sweep), qaxis(X, twist)));
  const bones = [0, 1, 2].map(i => {
    const local = q => (i ? qmul(qinv(q[i - 1]), q[i]) : q[0]), q = nlerp(local(boneRest), local(boneOpen), open);
    return i ? qmul(q, bend([0, elbow, wrist][i])) : qmul(swing, q);
  });
  bones.forEach((q, i) => { out[wingIds(k, i)] = { q: flipQ(q, s) }; });
  FEATHERS.forEach((f, i) => {
    const q = nlerp(f.rest, f.open, open);
    out[plumeIds(k, i)] = { q: flipQ(qmul(q, bend(lag * (0.35 + 0.65 * f.out) + inner * (1 - f.out))), s) };
  });
}

// pose: { hips: offset, body / torso: rotation, neck: [q, q], head: q, jaw: degrees more open, tail: [q, q, q], feet: { L, R: { p, q } }
// in model space, wing: both or { L, R }, bolt, spark, flare, crystal: sizes, arcs: [{ s, p, q }] } - all optional but feet.
function solve(pose) {
  const out = {}, body = pose.body || ID, hipsP = add(HIPS, pose.hips || [0, 0, 0]);
  out.hips = { t: hipsP, q: body };
  out.torso = { q: pose.torso || ID };
  neck.forEach((n, i) => { out[n] = { q: pose.neck?.[i] || ID }; });
  out.head = { q: pose.head || ID };
  out.jaw = { q: turn(pose.jaw || 0) };
  tail.forEach((n, i) => { out[n] = { q: pose.tail?.[i] || ID }; });
  for (const [k, s] of SIDES) {
    const from = add(hipsP, qrot(body, sub(hip(s), HIPS)));
    const foot = pose.feet[k], way = sub(foot.p, from), over = len(way) - (THIGH + SHIN - 0.01);      // a leg at full stretch lifts its foot a little
    if (over > 0.09) console.warn(`leg ${k} ${over.toFixed(2)} short`);
    solveLimb(out, ['thigh' + k, 'shin' + k, 'foot' + k], body, from, over > 0 ? { p: sub(foot.p, mul(norm(way), over)), q: foot.q } : foot, THIGH, SHIN, qrot(body, pose.hock || [s * 0.25, 0, -1]));
    solveWing(out, k, s, pose.wing?.[k] || pose.wing || {});
  }
  const facing = [body, out.torso.q, ...neck.map(n => out[n].q), out.head.q].reduce(qmul);
  out.bolt = { q: qmul(qinv(facing), pose.boltQ || ID), s: pose.bolt || 0 };
  for (const [k] of SIDES) out['eye' + k] = { s: pose.eyes ?? 1 };
  out.spark = { s: pose.spark || 0 };
  out.flare = { s: pose.flare || 0 };
  for (let i = 0; i < ARCS; i++) { const a = pose.arcs?.[i]; out['arc' + i] = { t: a?.p || [0, 0, 0], q: a?.q || ID, s: a?.s || 0 }; }
  return out;
}

// Numbers keyed over a clip: keys([[t, { a, b }], ...]) gives t => ({ a, b }); values missing from a key count as 0.
function keys(list) {
  const names = [...new Set(list.flatMap(([, v]) => Object.keys(v)))];
  const tables = names.map(n => [n, list.map(([t, v, ease]) => [t, v[n] || 0, ease])]);
  return t => Object.fromEntries(tables.map(([n, table]) => [n, track(t, table)]));
}
const noise = (i, j) => { const v = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return v - Math.floor(v); };

// Wing beat at phase a (0: wings at the top, about to push down). The outer bones and the feathers follow late.
function beat(a, power = 1) {
  const p = a + 0.35 * Math.sin(a);                                             // the push down is quicker than the way back up
  return {
    open: 0.9 + 0.1 * Math.sin(p - 0.3), up: 5 + 49 * power * Math.cos(p), sweep: 2 - 14 * power * Math.cos(p), twist: 6 - 10 * power * Math.sin(p),
    elbow: 4 + 20 * power * Math.sin(p - 0.25), wrist: 2 + 26 * power * Math.sin(p - 0.7), lag: 15 * power * Math.sin(p - 1.1),
    inner: 34 * Math.max(0, -Math.cos(p - 0.1)),                                // keeps the feathers next to the body off the legs
  };
}
const LIFT = 1.25;

const STRIKE = keys([
  [0, {}],
  [0.2, { y: -0.08, z: -0.15, body: -8, neck: -14, head: 3, jaw: -20, tail: 14, open: 0.3, up: 16, sweep: -8, lag: -6, step: -0.2, lift: 0.3 }],
  [0.36, { step: -0.34, lift: 0.16, y: -0.12, z: -0.3, body: -15, neck: -26, head: 6, jaw: -34, tail: 27, open: 0.5, up: 30, sweep: -14, lag: 12, wrist: 10 }],
  [0.42, { step: -0.34, lift: 0.18, y: -0.12, z: -0.32, body: -16, neck: -28, head: 6, jaw: -30, tail: 29, open: 0.55, up: 34, sweep: -16, lag: 14, wrist: 12 }],
  [0.5, { step: 0.1, y: -0.12, z: 0.3, body: 9, neck: 14, head: -6, jaw: 14, tail: -10, open: 0.5, up: 6, sweep: -22, lag: -14, wrist: -8 }, 'fall'],
  [0.7, { step: 0.1, y: -0.12, z: 0.26, body: 7, neck: 11, head: -4, jaw: 12, tail: -4, open: 0.42, up: 10, sweep: -18, lag: 4 }],
  [0.85, { step: 0.05, lift: 0.12, y: -0.06, z: 0.12, body: 3, neck: 4, head: -2, jaw: 2, open: 0.2, up: 5, sweep: -8, lag: 5, tail: -2 }],
  [1, {}],
]);
const STORM = keys([
  [0, {}],
  [0.13, { y: -0.16, body: 6, neck: 8, head: 5, jaw: -20, tail: 4, step: -0.2, lift: 0.2 }],
  [0.26, { step: -0.4, y: -0.3, body: 13, neck: 16, head: 10, jaw: -32, tail: 8, open: 0.1, up: -4, sweep: 6, lag: -6 }],
  [0.4, { step: -0.4, y: 0.1, z: -0.1, body: -17, neck: -12, head: -24, jaw: 14, tail: 27, open: 1, up: 34, sweep: -10, elbow: 10, wrist: -8, lag: -12 }, 'fall'],
  [0.5, { step: -0.4, y: 0.06, z: -0.1, body: -15, neck: -11, head: -22, jaw: 12, tail: 24, open: 1, up: 26, sweep: -8, elbow: 8, wrist: 8, lag: 6 }],
  [0.78, { step: -0.4, y: 0.08, z: -0.1, body: -17, neck: -13, head: -24, jaw: 14, tail: 27, open: 1, up: 32, sweep: -10, elbow: 10, wrist: 8, lag: 4 }],
  [0.9, { step: -0.2, lift: 0.14, y: -0.02, z: -0.04, body: -5, neck: -4, head: -6, jaw: 4, tail: 8, open: 0.4, up: 14, lag: 10, wrist: 6 }],
  [1, {}],
]);
// Where the arcs burst from (relative to the torso) and which way they run.
const BURSTS = [[1, 0.35, 0.3], [-1, 0.35, 0.3], [0.7, 0.9, -0.2], [-0.7, 0.9, -0.2], [0.9, -0.15, 0.7], [-0.9, -0.15, 0.7], [0.35, 1, -0.7], [-0.35, 0.8, 0.9]].map(norm);
const arcs = (frameNo, power) => BURSTS.map((d, i) => {
  const step = Math.floor(frameNo / 2 + i * 0.5), on = noise(i, step) > 0.27;
  return { p: add([0, 0.75, 0.2], mul(d, 1.0)), q: qmul(frame(mul(d, -1), [0, 0, 1]), qaxis([0, 1, 0], 360 * noise(step, i))), s: power * (on ? 1 + 0.5 * noise(step, i + 9) : 0) };
});

const FALL = keys([
  [0, {}],
  [0.09, { step: -0.3, lift: 0.15, y: -0.08, z: -0.16, body: -14, neck: -24, head: -12, jaw: 14, open: 0.7, up: 32, lag: 10, wrist: 8, tail: 26 }],
  [0.24, { step: -0.3, y: -0.2, z: 0.02, body: 6, neck: 12, head: 6, jaw: 4, open: 0.45, up: 6, lag: -8, tail: 6 }],
  [0.4, { y: -0.5, z: 0.12, body: 4, neck: -6, head: -10, jaw: 14, open: 0.8, up: 24, lag: 14, wrist: 10, tail: 2 }],
  [0.62, { y: -0.478, z: 0.3, body: 17, roll: 6, neck: 58, look: 4, tilt: 12, head: -36, jaw: -4, tail: -14, open: 1, up: -40 }, 'fall'],
  [0.7, { y: -0.41, z: 0.3, body: 15, roll: 5, neck: 50, look: 5, tilt: 16, head: -38, jaw: 0, tail: -9, open: 1, up: -40 }],
  [0.78, { y: -0.478, z: 0.3, body: 17, roll: 6, neck: 70, look: 6, tilt: 20, head: -45, jaw: -18, tail: -14, open: 1, up: -40 }, 'fall'],
  [1, { y: -0.478, z: 0.3, body: 17, roll: 6, neck: 70, look: 6, tilt: 20, head: -45, jaw: -18, tail: -14, open: 1, up: -40 }],
]);
// The wings lying splayed on the ground, and how far they have got there.
const SPLAYED = {
  L: { open: 1, up: -80, sweep: -1.9, twist: 59.2, elbow: 12.6, wrist: 43, lag: 31.2, inner: 25.3 },
  R: { open: 0.8, up: -77.5, sweep: 1.2, twist: 96.3, elbow: 33.7, wrist: 46.9, lag: 47.4, inner: -7.1 },
};
const SPLAY = [[0, 0], [0.4, 0], [0.62, 1, 'fall'], [0.7, 0.9], [0.78, 1, 'fall'], [1, 1]];
const blend = (a, b, k) => Object.fromEntries([...new Set([...Object.keys(a), ...Object.keys(b)])].map(n => [n, (a[n] || 0) + ((b[n] || 0) - (a[n] || 0)) * k]));

// Turns the numbers of a key table into a pose.
const posed = v => ({
  hips: [0, v.y || 0, v.z || 0], body: turn(v.body || 0, 0, v.roll || 0), neck: [turn((v.neck || 0) * 0.55, v.look || 0), turn((v.neck || 0) * 0.45, v.look || 0)], head: turn(v.head || 0, v.look || 0, v.tilt || 0), jaw: v.jaw,
  tail: [turn((v.tail || 0) * 0.5), turn((v.tail || 0) * 0.7), turn((v.tail || 0) * 0.9)], wing: v, feet: standing(v.step, v.lift),
});

// A standing pose lifted into the air: open: the least the wings are spread.
function airborne(pose, t, open) {
  const hips = add(pose.hips, [0, LIFT + 0.1 * Math.sin(t * TAU), 0]), body = pose.body;
  const hang = s => ({ p: add(add(HIPS, hips), qrot(body, sub([s * 0.8, 0.72, -0.3], HIPS))), q: qmul(body, turn(58, s * 8)) });
  return { ...pose, hips, wing: { ...pose.wing, open: Math.max(open, pose.wing.open || 0), up: (pose.wing.up || 0) + 8 }, feet: { L: hang(1), R: hang(-1) } };
}

// Looping clips end on their first pose.
const CLIPS = {
  idle: { time: 2, frames: 24, pose: t => {
    const b = Math.sin(t * TAU), late = Math.sin(t * TAU - 0.9) + Math.sin(0.9), dip = 1 - Math.cos(t * TAU);
    return {
      hips: [0, -0.025 * dip, 0], torso: turn(-1.2 * b), neck: [turn(2 * b, 3 * b), turn(-1.5 * b, 4 * b)], head: turn(-1.5 * b, 5 * b), jaw: -4 * dip,
      tail: [turn(1.5 * b, 3 * b), turn(2 * late, 4 * b), turn(3 * late, 5 * late)], wing: { open: 0.02 * dip, up: 2.2 * dip, lag: 2.5 * late }, feet: standing(),
    };
  } },
  walking: { time: 1.1, frames: 28, pose: t => {
    const a = t * TAU, side = Math.sin(a), stride = Math.cos(a), bounce = Math.cos(a * 2), nod = Math.sin(a * 2 + 0.5);
    const foot = (s, ph) => walkFoot({ p: [0, ANKLE, 0.12], q: euler([0, s * 10, 0]) }, ph, { x: s * 0.92, step: 0.52, lift: 0.42, pitch: 26 });
    const wing = s => ({ open: 0.05, up: 5 - 4 * bounce + s * 3 * side, sweep: s * 5 * stride, lag: 4 - 6 * Math.cos(a * 2 - 0.9), wrist: 3 - 3 * Math.cos(a * 2 - 0.5) });
    return {
      hips: [0.09 * side, -0.1 - 0.06 * bounce, 0], body: turn(3 + 1.5 * nod, 5 * stride, -3.5 * side), torso: turn(0, -3 * stride, 1.5 * side),
      neck: [turn(12 * nod, -3 * stride), turn(7 * nod)], head: turn(-20 * nod, 0, 2 * side), jaw: -8 + 5 * nod,          // the head stays level while the neck pumps
      tail: [turn(3 * nod, 5 * side), turn(4 * Math.sin(a * 2 - 0.4), 7 * Math.sin(a - 0.6)), turn(5 * Math.sin(a * 2 - 1.1), 9 * Math.sin(a - 1.2))],
      wing: { L: wing(1), R: wing(-1) }, feet: { L: foot(1, t), R: foot(-1, t + 0.5) },
    };
  } },
  // Rears back with the beak shut, then snaps forward and spits a bolt; hits at 50%.
  attack: { time: 0.9, frames: 28, pose: t => {
    const v = STRIKE(t), f = Math.round(t * 28), k = f < 14 ? 0 : [1, 1.12, 0.96, 1.08, 0.9, 0.5][f - 14] || 0;
    return { ...posed(v), bolt: k, boltQ: turn(5, 0, 70 * (f - 14)), spark: k ? 0.8 + 0.5 * noise(f, 3) : 0.35 * smooth((t - 0.2) / 0.2) * (t < 0.5 ? 1 : 0), flare: k * 0.5 };
  } },
  // The same two moves as the game shows them, in the air like `fly`: legs tucked up, wings open.
  airattack: { time: 0.9, frames: 28, pose: t => airborne(CLIPS.attack.pose(t), t, 0.86) },
  airspecial: { time: 1.5, frames: 44, pose: t => airborne(CLIPS.special.pose(t), t, 0.8) },
  // Airborne: hangs in the air on heavy wing beats, legs tucked up.
  fly: { time: 0.9, frames: 28, pose: t => {
    const a = t * TAU, p = a + 0.35 * Math.sin(a), hips = [0, LIFT - 0.17 * Math.cos(p - 0.5), 0.05 * Math.sin(p)], pitch = -9 - 4 * Math.sin(p - 0.2), body = turn(pitch);
    const hang = s => ({ p: add(add(HIPS, hips), qrot(body, sub([s * 0.8, 0.72 + 0.05 * Math.cos(p - 1.4), -0.3], HIPS))), q: qmul(body, turn(58 + 9 * Math.sin(p - 1.2), s * 8)) });
    return {
      hips, body, torso: turn(-3 * Math.sin(p - 0.4)), neck: [turn(5 + 3 * Math.sin(p)), turn(4 + 3 * Math.sin(p - 0.3))], head: turn(2 - 3 * Math.sin(p - 0.5)), jaw: -10 + 5 * Math.sin(a - 1),
      tail: [turn(4 + 5 * Math.sin(p - 0.6)), turn(3 + 7 * Math.sin(p - 1.2)), turn(4 + 9 * Math.sin(p - 1.8))], wing: beat(a), feet: { L: hang(1), R: hang(-1) },
    };
  } },
  // Crouches, then throws the wings open and screeches at the sky while lightning bursts around it.
  special: { time: 1.5, frames: 44, pose: t => {
    const v = STORM(t), f = Math.round(t * 44), power = track(t, [[0, 0], [0.38, 0], [0.42, 1], [0.76, 1], [0.86, 0], [1, 0]]), shake = power * (f % 2 ? 1 : -1);
    const pose = posed({ ...v, head: v.head + shake * 1.2, lag: (v.lag || 0) + shake * 1.5 });
    return { ...pose, arcs: arcs(f, power), flare: power * (1 + 0.35 * noise(f, 1)) + 0.4 * smooth((t - 0.1) / 0.2) * (t < 0.38 ? 1 : 0) };
  } },
  // Hit, staggers, beats its wings once in vain and crashes on its belly, wings splayed.
  death: { time: 2, frames: 40, pose: t => {
    const v = FALL(t), pose = posed(v), feet = {};
    for (const [k, s] of SIDES) {
      const up = pose.feet[k], side = track(t, [[0, 0], [0.4, 0], [0.62, 1], [1, 1]]);
      const p = lerp(up.p, [s * 1.2, 0.19, -1.05], side);
      p[0] += s * 0.35 * Math.sin(side * Math.PI); p[1] += 0.75 * Math.sin(side * Math.PI);                                    // the toes swing under the ankle
      feet[k] = { p, q: qmul(euler([0, s * (12 + 10 * side), 0]), euler([168 * side, 0, 0])) };
    }
    const down = track(t, SPLAY), wing = { L: blend(v, SPLAYED.L, down), R: blend(v, SPLAYED.R, down) };
    return { ...pose, feet, wing, eyes: track(t, [[0, 1], [0.66, 1], [0.8, 0.02], [1, 0.02]]), flare: 0.8 * burst(t, 0.05, 11) + 0.6 * burst(t, 0.4, 9), spark: 0 };
  } },
};

mech.write({ clips: CLIPS, solve });
if (process.argv.includes('--check')) {
  const wing = k => [wingIds(k, 1), wingIds(k, 2), ...FEATHERS.flatMap((f, i) => (f.bone ? [plumeIds(k, i)] : []))];
  const legs = ['thighL', 'thighR', 'shinL', 'shinR', 'footL', 'footR'];
  const collar = (j, c) => j === 'torso' && c[1] > 0.1 && Math.abs(c[0]) > 0.35;   // loose neck feathers at the shoulders
  mech.report({ clips: CLIPS, solve, groups: {
    wingL: [wing('L'), ['hips', 'torso', ...tail, ...legs], { skip: collar }], wingR: [wing('R'), ['hips', 'torso', ...tail, ...legs], { skip: collar }],
    wings: [wing('L'), wing('R')], legL: [['shinL', 'footL'], ['hips', 'torso', ...tail, 'thighR', 'shinR', 'footR']], legR: [['shinR', 'footR'], ['hips', 'torso', ...tail, 'thighL']],
    head: [['head', 'jaw'], ['hips', 'torso', 'wingL2', 'wingR2']], tail: [[tail[1], tail[2]], ['shinL', 'shinR', 'footL', 'footR']],
  } });
}
