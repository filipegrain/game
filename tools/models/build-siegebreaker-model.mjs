// Builds the low-poly 3D model of the Siegebreaker boss "Sinistro": a walking fortress, half crocodile, half armoured turtle.
// Usage: node tools/models/build-siegebreaker-model.mjs [--check]     (--check prints how far the limbs, tail and head sink into
//                                                                      the body, and the lowest point, per frame)
// Outputs:
//   - assets/models/siegebreaker.glb          (glTF 2.0: rigid node rig, clips idle / walking / attack / special / death)
//   - assets/models/siegebreaker-viewer.html  (viewer.html with the model embedded; opens straight from disk)
//
// "L" is the creature's left (+X). Proportions are measured on the reference image, whose profile stands with the right feet forward.

import {
  add, sub, mul, dot, cross, len, norm, lerp, smooth, qmul, qinv, qrot, qaxis, qbasis, euler, qlook, flat, track, burst,
  nlerp, addFlash, createMech, solveLimb, ID, SIDES,
} from './mech-kit.mjs';

const MATERIALS = {
  hide:       { color: 0x285f88 },
  hideLight:  { color: 0x4088a6 },
  hideDark:   { color: 0x1f4866 },
  scale:      { color: 0x367698 },
  scaleLight: { color: 0x559aac },
  scaleDark:  { color: 0x285672 },
  lip:        { color: 0x6b9484 },
  jaw:        { color: 0xb4b463 },
  jawLight:   { color: 0xd2d07c },
  jawDark:    { color: 0x7f8a45 },
  belly:      { color: 0xc09670 },
  bellyLight: { color: 0xdcb48c },
  bellyDark:  { color: 0x87634a },
  plate:      { color: 0x625f8c },
  plateLight: { color: 0x7a76a2 },
  plateEdge:  { color: 0x937f98 },
  plateDark:  { color: 0x2b2944 },
  bone:       { color: 0xdcb890 },
  boneLight:  { color: 0xffe6bd },
  boneDark:   { color: 0xa67f5e },
  slime:      { color: 0xa6cf1f, emissive: 0x2c3a00 },
  slimeLight: { color: 0xd0f046, emissive: 0x40500a },
  slimeDark:  { color: 0x6d9a1c },
  mouth:      { color: 0x35121c },
  flesh:      { color: 0x8e3a3c },
  tongue:     { color: 0xcf5448 },
  tongueLight:{ color: 0xe57a66 },
  black:      { color: 0x10161e },
  glow:       { color: 0x20e6ea, emissive: 0x14c4cc },
  glowHot:    { color: 0xd8ffff, emissive: 0xb0f4f4 },
  outline:    { color: 0x0a0f16, unlit: true },
};
const mech = createMech({ name: 'siegebreaker', title: 'Sinistro', materials: MATERIALS, edges: {
  hide: ['hideLight', 'hideDark'], scale: ['scaleLight', 'scaleDark'], scaleLight: ['lip', 'scale'], jaw: ['jawLight', 'jawDark'],
  belly: ['bellyLight', 'bellyDark'], plate: ['plateLight', 'plateEdge'], bone: ['boneLight', 'boneDark'],
  slime: ['slimeLight', 'slimeDark'], tongue: ['tongueLight', 'flesh'],
} });
const { node, chain, part } = mech;

// ---------------------------------------------------------------------------
// Rig. Joint positions are in model space at rest; geometry is stored relative to its joint.
// ---------------------------------------------------------------------------
const ROOT = 'siegebreaker';
const BODY = [0, 1.9, -0.6], NECK = [[0, 2.45, 0.55], [0, 2.5, 1.05]], HEAD = [0, 2.6, 1.5], JAW = [0, 2.38, 1.42], TONGUE = [0, 2.02, 1.7];
const ANKLE = 0.42;
// Legs: root joint, bone lengths, the way the knee points, the standing ankle and where its walking stride is centred.
const LEGS = {
  FL: { s: 1, front: true, root: [1.22, 2.08, 0.25], a: 1.05, b: 1.05, pole: [0.5, 0.15, -1], foot: [1.78, ANKLE, 0.12], mid: 0.52 },
  FR: { s: -1, front: true, root: [-1.22, 2.08, 0.25], a: 1.05, b: 1.05, pole: [-0.5, 0.15, -1], foot: [-1.78, ANKLE, 1.2], mid: 0.52 },
  HL: { s: 1, root: [1.08, 1.7, -1.75], a: 0.9, b: 0.9, pole: [0.45, 0, 1], foot: [1.64, ANKLE, -1.95], mid: -1.85 },
  HR: { s: -1, root: [-1.08, 1.7, -1.75], a: 0.9, b: 0.9, pole: [-0.45, 0, 1], foot: [-1.64, ANKLE, -1.6], mid: -1.85 },
};
const TAIL = [[0, 1.55, -2.2], [-0.1, 1.17, -2.6], [-0.2, 0.86, -2.98], [-0.12, 0.64, -3.34], [0.2, 0.55, -3.6], [0.62, 0.55, -3.68], [1.05, 0.66, -3.62], [1.42, 0.86, -3.46]];
const TAIL_END = [1.74, 1.16, -3.24], TAIL_R = [0.56, 0.5, 0.44, 0.38, 0.32, 0.27, 0.22, 0.16, 0.05];

node(ROOT, null);
node('body', ROOT, BODY);
node('shell', 'body');
chain('neck', 'body', BODY, NECK);
node('head', 'neck1', sub(HEAD, NECK[1]));
node('eyes', 'head');
node('jaw', 'head', sub(JAW, HEAD));
node('tongue', 'jaw', sub(TONGUE, JAW));
node('charge', 'head', sub([0, 2.27, 2.3], HEAD));
node('blast', 'head', sub([0, 2.26, 2.75], HEAD));
for (const [k, l] of Object.entries(LEGS)) {
  node('upper' + k, 'body', sub(l.root, BODY));
  node('lower' + k, 'upper' + k, [0, -l.a, 0]);
  node('foot' + k, 'lower' + k, [0, -l.b, 0]);
  if (l.front) node('crack' + k, 'lower' + k, [0, -0.42, 0]);
}
const tailIds = chain('tail', 'body', BODY, TAIL);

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
const lookAt = n => (Math.abs(n[1]) > 0.98 ? qaxis([1, 0, 0], n[1] > 0 ? -90 : 90) : qlook(n));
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
// One round scale lying on a surface with normal n.
const disc = (p, mat, at, n, r, o) => p.pipe(mat, add(at, mul(n, -0.05)), add(at, mul(n, 0.075)), r, r * 0.74, { sides: 6, ...o });
// Round scales on a bevelled box: [azimuth from the front toward the outside, elevation, size].
function cobble(p, c, size, bev, map, list) {
  list.forEach(([az, el, r], i) => {
    const { p: at, n } = surface(size, bev, map(polar(az, el)));
    disc(p, i % 3 ? 'scale' : 'scaleLight', add(map(c), at), n, r * 0.57);
  });
}

// ---------------------------------------------------------------------------
// Carapace: ridge height, half width and rim height along z; u runs from the ridge (0) to the rim (1).
// ---------------------------------------------------------------------------
const PROFILE = [[1.25, 3.34, 0.88, 3.1], [0.7, 3.48, 1.5, 2.62], [0, 3.55, 1.92, 2.36], [-0.7, 3.44, 2.0, 2.16], [-1.3, 3.14, 1.84, 1.98],
  [-1.9, 2.7, 1.45, 1.8], [-2.4, 2.24, 1.0, 1.66], [-2.95, 1.75, 0.6, 1.5]];
function dome(z, u, inset = 0) {
  const i = Math.max(1, Math.min(PROFILE.length - 1, PROFILE.findIndex(r => r[0] <= z))), a = PROFILE[i - 1], b = PROFILE[i];
  const [, y, w, e] = lerp(a, b, (a[0] - z) / (a[0] - b[0])), k = u * Math.PI / 2;
  return [Math.sin(k) * (w - inset), e + (y - inset - e) * Math.cos(k), z];
}
const PLATES = [];
function plate(id, z, u, s, w, l, skew, tilt = 9) {
  const d = 0.05, o = dome(z, u), du = norm(sub(dome(z, u + d), dome(z, u - d))), dz = norm(sub(dome(z - d, u), dome(z + d, u)));
  let n = norm(cross(du, dz));
  if (n[1] < 0) n = mul(n, -1);
  const k = skew * Math.PI / 180, down = norm(add(mul(du, Math.cos(k)), mul(dz, Math.sin(k))));
  const flip = v => [v[0] * s, v[1], v[2]], nn = flip(n), y = mul(flip(down), -1), x = norm(cross(y, nn));
  const at = add(flip(o), add(mul(y, l * 0.42), mul(nn, 0.02)));                // hinged at its upper edge
  node(id, 'shell', sub(at, BODY));
  PLATES.push({ id, q: qmul(qbasis(x, y, cross(x, y)), euler([-tilt, 0, 0])), u, z });
  const p = part(id), h = w / 2, t = 0.2;
  const f = t / 2 + 0.012;
  p.slab('plate', 'z', [[-h * 0.6, 0.06], [h * 0.6, 0.06], [h, -l * 0.4], [h * 0.54, -l], [-h * 0.54, -l], [-h, -l * 0.4]], -t / 2, t / 2 + 0.02, { bev: 0.07 });
  p.slab('plateEdge', 'z', [[h * 0.8, -l * 0.58], [h * 0.48, -l * 0.92], [-h * 0.48, -l * 0.92], [-h * 0.8, -l * 0.58]], f, f + 0.018, flat);
  // Cracks in the stone.
  p.box('plateDark', [h * 0.1, -l * 0.42, t / 2 + 0.03], [0.026, l * 0.34, 0.014], { ...flat, rot: [0, 0, 38] });
  p.box('plateDark', [-h * 0.18, -l * 0.52, t / 2 + 0.03], [0.026, l * 0.22, 0.014], { ...flat, rot: [0, 0, -50] });
}
function buildShell() {
  const p = part('shell', BODY);
  for (let i = 1; i < PROFILE.length; i++) {                                    // the dark dome under the plates, in bands
    const [z0, z1] = [PROFILE[i - 1][0], PROFILE[i][0]], zm = z0 + (z1 - z0) * (i === 1 ? 0.75 : i > 4 ? 0.62 : 0.5);
    const half = [0, 0.25, 0.5, 0.75, 1].map(u => dome(zm, u, 0.1)), pts = [...half.map(([x, y]) => [x, y]), ...half.slice(1).reverse().map(([x, y]) => [-x, y])];
    p.slab('plateDark', 'z', pts, z1 - 0.04, i === 1 ? z0 - 0.32 : z0 + 0.02, { bev: 0, line: false });
  }
  for (const [k, s] of SIDES) {
    // Three staggered columns down each side.
    [[0.72, 0.8], [-0.05, 0.98], [-0.82, 1.02], [-1.52, 0.92], [-2.12, 0.74]].forEach(([z, w], i) => plate(`plateA${i}${k}`, z, 0.36, s, w, w * 0.98, 42));
    [[0.62, 0.74], [-0.1, 0.94], [-0.86, 1.0], [-1.55, 0.86], [-2.2, 0.62, 30]].forEach(([z, w, tilt], i) => plate(`plateB${i}${k}`, z, 0.7, s, w, w * 0.92, 36, tilt));
    [[0.2, 0.7, 20], [-0.5, 0.86, 16], [-1.2, 0.86, 30], [-1.85, 0.7, 48]].forEach(([z, w, tilt], i) => plate(`plateC${i}${k}`, z, 0.95, s, w, w * 0.78, 26, tilt));
    // The gull-winged plate over the head.
    loft(p, 'plate', [0, 3.42, 1.2], [s * 0.92, 3.13, 1.12], [0.72, 0.2], [0.5, 0.18], { side: [0, 0.18, 1], bev: 0.07 });
  }
  loft(p, 'plate', [0, 3.42, 1.58], [0, 3.5, 0.75], [0.3, 0.2], [0.34, 0.22], { bev: 0.08 });
  // Plates down the spine behind the last large spikes, each with a bone keel.
  for (const [z, w] of [[-1.35, 0.7], [-1.95, 0.95], [-2.5, 1.1]]) {
    const a = dome(z + 0.34, 0), b = dome(z - 0.3, 0), up = [0, 0.09, 0];
    for (const s of [-1, 1]) loft(p, 'plate', add(a, [s * w * 0.2, 0.05, 0]), add(b, [s * w * 0.25, 0.04, 0]), [w * 0.42, 0.2], [w * 0.52, 0.22], { side: [1, -s * 0.38, 0], bev: 0.07 });
    loft(p, 'bone', add(a, up), add(b, mul(up, 1.9)), [0.12, 0.16], [0.34, 0.24], { bev: 0.05 });
  }
  // Spikes: one swept fin each, thinning evenly to its tip, with a shaded rear half and a lit keel up the front.
  const spike = (y, z, w, d, h, back) => {
    const y0 = y - 0.14, H = h + 0.14, front = k => [z + d / 2 - (d / 2 + back) * k ** 1.9, y0 + H * k], tip = [z - back, y0 + H], wide = k => w * (1 - k) + 0.03;
    const cuts = [0, 0.3, 0.55, 0.76, 0.9].map(front), rear = k => [z - d / 2 + (d / 2 - back) * k, y0 + H * k];
    p.slab('bone', 'x', [...cuts, tip, rear(0)], -wide(0) / 2, wide(0) / 2, { bev: 0, narrow: 1 - 0.03 / wide(0) });
    const in_ = k => { const a = front(k), b = rear(k); return [a[0] + (b[0] - a[0]) * 0.42, a[1]]; }, g = 0.012;
    p.slab('boneDark', 'x', [in_(0), in_(0.3), in_(0.55), ...[0.8, 0].map(k => [rear(k)[0] + 0.05 * (1 - k), rear(k)[1]])], -wide(0) / 2 - g, wide(0) / 2 + g, { bev: 0, line: false, narrow: 1 - (wide(0.8) + 2 * g) / (wide(0) + 2 * g) });
    [0, 0.3, 0.55, 0.76].forEach((k, i) => loft(p, 'boneLight', [0, cuts[i][1], cuts[i][0]], [0, cuts[i + 1][1], cuts[i + 1][0]], [0.09, 0.05], [0.07, 0.05], { bev: 0, line: false }));
    loft(p, 'boneLight', [0, rear(0.05)[1], rear(0.05)[0] - 0.015], [0, rear(0.9)[1], rear(0.9)[0] - 0.015], [w * 0.16, 0.05], [0.05, 0.05], { bev: 0, line: false });
  };
  spike(3.44, 0.8, 0.5, 0.5, 0.42, 0.4);
  spike(3.5, -0.2, 0.86, 1.12, 0.78, 1.0);
  spike(3.26, -1.2, 0.74, 0.86, 0.52, 0.94);
  spike(2.74, -1.94, 0.6, 0.56, 0.38, 0.72);
  spike(2.22, -2.42, 0.46, 0.4, 0.2, 0.5);
  for (const s of [-1, 1]) horn(p, 'bone', [[[s * 0.66, 3.4, 0.3], 0.34, 0.4], [[s * 0.72, 3.68, 0.2], 0.2, 0.24], [[s * 0.76, 3.78, 0.02], 0.05, 0.05]], { bev: 0 });
}

// ---------------------------------------------------------------------------
// Slime: puddles lying on the shell and strands (chains of two joints) that hang straight down whatever the body does.
// ---------------------------------------------------------------------------
const STRANDS = [];
function strand(id, parent, origin, at, l, r) {
  const mid = add(at, [0, -l * 0.5, 0]), ids = chain(id, parent, origin, [at, mid]);
  STRANDS.push({ ids, parent, l, at });
  part(ids[0]).pipe('slime', [0, 0.08, 0], [0, -l * 0.52, 0], r, r * 0.8, { sides: 5 });
  part(ids[1]).pipe('slime', [0, 0, 0], [0, -l * 0.44, 0], r * 0.8, r * 0.75, { sides: 5 });
  part(ids[1]).pipe('slimeLight', [0, -l * 0.3, 0], [0, -l * 0.5, 0], r * 0.7, r * 1.25, { sides: 5, line: false });
}
function buildSlime() {
  const p = part('shell', BODY);
  for (const [k, s] of SIDES) {
    // A band running over the shell's widest part, ridge to rim.
    const at = (z, u, h = 0.17) => { const [x, y] = dome(z, u); const n = norm([Math.sin(u * 1.57), Math.cos(u * 1.57) * 0.9, 0]); return [s * (x + n[0] * h), y + n[1] * h, z]; };
    // A thick puddle: a round, flat drop lying on the plates.
    const pool = (z, u, r, h = 0.19) => { const n = norm([s * Math.sin(u * 1.57), Math.cos(u * 1.57), 0]), c = at(z, u, h); p.pipe('slime', add(c, mul(n, -0.1)), add(c, mul(n, 0.055)), r, r * 0.76, { sides: 7 }); };
    const run = (pts, w, bev = 0.05) => { for (let i = 1; i < pts.length; i++) loft(p, 'slime', pts[i - 1], pts[i], [w[i - 1], 0.16], [w[i], 0.16], { side: [0, 0, 1], bev }); };
    // A run of slime down the shell at one z, ending in a drop.
    const drip = (z, u0, u1, w, h = 0.2) => { const m = (u0 + u1) / 2; run([at(z, u0, h), at(z, m, h + 0.02), at(z - 0.02, u1, h + 0.03)], [w * 1.3, w, w * 0.9], 0); p.box('slimeLight', at(z - 0.02, u1, h + 0.04), [w * 1.2, 0.14, w * 1.2], { bev: 0 }); };
    // A puddle along the top, trickling down to the rim.
    pool(0.5, 0.25, 0.27); pool(0.08, 0.3, 0.34); pool(-0.3, 0.27, 0.26);
    [[0.62, 0.46, 0.13], [0.36, 0.54, 0.14], [-0.34, 0.5, 0.14]].forEach(([z, u, w]) => drip(z, 0.2, u, w));
    run([at(0.06, 0.22), at(0.08, 0.45), at(0.06, 0.66, 0.2), at(0.02, 0.84, 0.22), at(0, 1.0, 0.24)], [0.5, 0.42, 0.34, 0.36, 0.26]);
    pool(0.0, 0.92, 0.23, 0.22);
    strand(`dripA0${k}_`, 'shell', BODY, add(at(-0.02, 1.0, 0.26), [s * 0.03, 0, 0]), 0.62, 0.07);
    strand(`dripA1${k}_`, 'shell', BODY, at(0.13, 0.97, 0.26), 0.32, 0.055);
    // Behind the second spike, on the flank and at the rear.
    pool(-1.02, 0.24, 0.2); pool(-1.36, 0.3, 0.27, 0.2); pool(-1.7, 0.38, 0.22, 0.2);
    drip(-1.1, 0.24, 0.5, 0.11); drip(-1.4, 0.3, 0.52, 0.11); drip(-1.72, 0.36, 0.72, 0.15);
    pool(-0.56, 0.8, 0.2, 0.22); pool(-0.8, 0.88, 0.22, 0.22);
    strand(`dripC0${k}_`, 'shell', BODY, at(-0.82, 0.98, 0.27), 0.58, 0.07);
    strand(`dripC1${k}_`, 'shell', BODY, at(-0.56, 0.98, 0.26), 0.34, 0.055);
    pool(-2.06, 0.86, 0.23, 0.24); pool(-2.34, 0.8, 0.26, 0.26);
    [[-2.06, 0.95, 0.36, 0.055], [-2.32, 0.93, 0.62, 0.07]].forEach(([z, u, l, r], i) => strand(`dripD${i}${k}_`, 'shell', BODY, at(z, u, 0.27), l, r));
    strand(`drool0${k}_`, 'jaw', JAW, [s * 0.56, 2.02, 2.18], 0.46, 0.055);
  }
  strand('drool1_', 'jaw', JAW, [0.2, 1.62, 2.76], 0.52, 0.055);
  strand('drool2_', 'jaw', JAW, [-0.24, 1.64, 2.66], 0.32, 0.045);
}

// ---------------------------------------------------------------------------
// Body, neck, head and tail
// ---------------------------------------------------------------------------
function buildBody() {
  const b = part('body', BODY), n0 = part('neck0', NECK[0]), n1 = part('neck1', NECK[1]);
  loft(b, 'hideDark', [0, 1.98, 0.75], [0, 1.95, -0.5], [1.7, 1.5], [2.1, 1.75], { bev: 0.3 });
  loft(b, 'hideDark', [0, 1.95, -0.45], [0, 1.62, -2.2], [2.1, 1.7], [1.35, 1.05], { bev: 0.28 });
  loft(b, 'hide', [0, 1.62, -2.0], [0, 1.45, -2.6], [1.3, 1.0], [0.95, 0.85], { bev: 0.2 });
  loft(n0, 'hide', [0, 2.38, 0.3], [0, 2.46, 1.15], [1.75, 1.3], [1.5, 1.05], { bev: 0.26 });
  loft(n1, 'hide', [0, 2.48, 1.0], [0, 2.56, 1.5], [1.5, 1.05], [1.3, 0.9], { bev: 0.2 });
  // Belly: segments in two halves, from the throat down between the front legs and along the underside.
  const seg = (p, y, z, w, l, tilt) => { for (const s of [-1, 1]) p.box('belly', [s * w / 4, y, z], [w / 2 - 0.02, l, 0.34], { rot: [tilt, 0, 0], bev: 0.07, line: tilt < 90 }); };
  seg(n1, 1.93, 1.5, 0.95, 0.5, 62);
  seg(n0, 1.72, 1.2, 1.3, 0.46, 46);
  seg(b, 1.46, 0.98, 1.66, 0.42, 34);
  seg(b, 1.14, 0.74, 1.62, 0.42, 44);
  seg(b, 0.9, 0.36, 1.3, 0.5, 72);
  for (const [z, w] of [[-0.12, 1.36], [-0.6, 1.44], [-1.08, 1.4], [-1.56, 1.2]]) seg(b, 0.97 + Math.max(0, -z - 1) * 0.2, z, w, 0.46, 90);
  for (const s of [-1, 1]) {
    for (const z of [-0.45, -0.95]) b.box('belly', [s * 0.9, 1.2, z], [0.3, 0.6, 0.44], { rot: [0, 0, s * -14], bev: 0.08 });
    // Neck scales between the head and the shoulder.
    for (const [y, z, w] of [[2.78, 0.62, 0.34], [2.46, 0.72, 0.36], [2.12, 0.7, 0.34]]) disc(n0, 'scale', [s * 0.86, y, z], [s, 0.1, 0.1], w * 0.55);
    for (const [y, z, w] of [[2.74, 1.05, 0.32], [2.4, 1.12, 0.34]]) disc(n1, 'scale', [s * 0.77, y, z], [s, 0.1, 0.1], w * 0.55);
    for (const [y, z] of [[1.9, -2.2], [1.45, -2.25]]) disc(b, 'scale', [s * 0.6, y, z], norm([s, 0, -0.5]), 0.24);
  }
}

function buildHead() {
  const h = part('head', HEAD), e = part('eyes', HEAD), j = part('jaw', JAW), t = part('tongue', TONGUE);
  loft(h, 'hide', [0, 2.72, 1.34], [0, 2.8, 2.12], [1.4, 0.68], [1.06, 0.58], { bev: 0.16 });         // skull
  loft(h, 'hide', [0, 2.83, 1.95], [0, 2.85, 3.0], [0.92, 0.42], [0.74, 0.36], { bev: 0.1 });           // snout
  loft(h, 'hide', [0, 2.84, 2.9], [0, 2.82, 3.16], [0.78, 0.4], [0.62, 0.3], { bev: 0.09 });            // muzzle
  h.box('hide', [0, 3.06, 1.72], [0.34, 0.2, 0.7], { bev: 0.07 });
  h.box('hide', [0, 3.04, 2.3], [0.2, 0.1, 0.56], { bev: 0.04 });
  for (const s of [-1, 1]) {
    h.box('hide', [s * 0.2, 3.05, 2.9], [0.26, 0.18, 0.34], { bev: 0.06 });                               // nostrils
    h.box('black', [s * 0.21, 3.04, 3.075], [0.12, 0.08, 0.03], { ...flat, rot: [0, 0, s * 24] });
    h.box('black', [s * 0.335, 3.05, 2.93], [0.02, 0.07, 0.15], flat);
    // Lips: a pale scaly rim that sags toward the cheeks.
    horn(h, 'lip', [[[s * 0.28, 2.7, 3.1], 0.2, 0.2], [[s * 0.4, 2.68, 2.72], 0.2, 0.2], [[s * 0.5, 2.62, 2.25], 0.2, 0.24], [[s * 0.68, 2.54, 1.8], 0.22, 0.3]], { bev: 0.05 });
    // Brows, low toward the snout, over glowing eyes in dark sockets.
    loft(h, 'hide', [s * 0.24, 2.98, 2.28], [s * 0.78, 3.12, 2.0], [0.34, 0.2], [0.46, 0.2], { side: [0, 0, 1], bev: 0.07 });
    loft(h, 'hide', [s * 0.62, 3.12, 2.0], [s * 0.62, 3.0, 1.4], [0.36, 0.2], [0.24, 0.16], { bev: 0.06 });
    h.box('black', [s * 0.51, 2.87, 2.03], [0.42, 0.32, 0.42], { bev: 0.08 });
    e.box('glow', [s * 0.63, 2.87, 2.13], [0.29, 0.26, 0.31], { bev: 0.085, line: false });
    e.box('glowHot', [s * 0.63, 2.86, 2.25], [0.12, 0.09, 0.09], { bev: 0.02, line: false });
    e.box('glowHot', [s * 0.745, 2.86, 2.13], [0.08, 0.09, 0.13], { bev: 0.02, line: false });
    // Cheek scales.
    for (const [x, y, z, w, l] of [[0.72, 2.64, 1.86, 0.3, 0.34], [0.8, 2.66, 1.54, 0.34, 0.36], [0.76, 2.9, 1.46, 0.28, 0.4], [0.74, 2.62, 1.24, 0.34, 0.3]]) {
      h.box('scale', [s * x, y, z], [0.24, w, l], { bev: 0.08, rot: [0, s * 10, s * 8] });
    }
    // Upper teeth, along the side and across the front.
    for (const [x, y, z, l, r] of [[0.12, 2.68, 3.08, 0.24, 0.085], [0.33, 2.67, 2.98, 0.28, 0.095], [0.42, 2.63, 2.68, 0.23, 0.09], [0.48, 2.57, 2.38, 0.25, 0.09], [0.55, 2.49, 2.08, 0.19, 0.075]]) {
      h.pipe('bone', [s * x, y + 0.04, z], [s * x * 0.94, y - l, z + 0.02], r, 0.012, { sides: 5 });
    }
    // Lower jaw: a deep cheek tapering to the chin, the flesh between the jaws and the lower teeth.
    loft(j, 'jaw', [s * 0.72, 2.32, 1.3], [s * 0.68, 2.14, 1.78], [0.3, 0.5], [0.32, 0.64], { bev: 0.13 });
    loft(j, 'jaw', [s * 0.68, 2.16, 1.74], [s * 0.5, 1.86, 2.32], [0.3, 0.6], [0.24, 0.32], { bev: 0.08 });
    loft(j, 'jaw', [s * 0.51, 1.87, 2.28], [s * 0.15, 1.64, 2.92], [0.24, 0.32], [0.22, 0.18], { bev: 0.06 });
    j.box('flesh', [s * 0.56, 2.36, 1.66], [0.1, 0.5, 0.36], { bev: 0.03, rot: [-24, 0, 0], line: false });
    j.box('jawDark', [s * 0.835, 2.2, 1.6], [0.015, 0.05, 0.3], { ...flat, rot: [35, 0, 0] });
    j.box('jawDark', [s * 0.835, 2.28, 1.48], [0.015, 0.05, 0.2], { ...flat, rot: [-50, 0, 0] });
    for (const [x, y, z, l, r] of [[0.1, 1.7, 2.88, 0.22, 0.08], [0.27, 1.74, 2.74, 0.26, 0.09], [0.39, 1.86, 2.46, 0.22, 0.085], [0.5, 2.0, 2.18, 0.23, 0.085]]) {
      j.pipe('bone', [s * x, y - 0.04, z], [s * x * 0.96, y + l, z + 0.03], r, 0.012, { sides: 5 });
    }
  }
  h.box('mouth', [0, 2.6, 2.3], [0.76, 0.1, 1.3], { bev: 0.02, line: false });
  h.box('mouth', [0, 2.38, 1.5], [1.04, 0.62, 0.3], { bev: 0.04, line: false });
  loft(j, 'jaw', [0, 1.98, 1.42], [0, 1.6, 2.8], [1.2, 0.2], [0.5, 0.16], { bev: 0.05 });
  loft(j, 'mouth', [0, 2.09, 1.5], [0, 1.72, 2.76], [1.04, 0.1], [0.42, 0.08], { bev: 0.02, line: false });
  loft(j, 'jaw', [0, 1.63, 2.72], [0, 1.6, 3.0], [0.44, 0.2], [0.26, 0.14], { bev: 0.05 });
  loft(j, 'jaw', [0, 1.66, 2.76], [0, 1.4, 2.66], [0.46, 0.2], [0.08, 0.08], { bev: 0.04 });               // the pointed chin
  for (const s of [-1, 1]) {
    loft(t, 'tongue', [s * 0.13, 2.06, 1.62], [s * 0.15, 2.1, 2.12], [0.3, 0.2], [0.34, 0.2], { bev: 0.06, line: false });
    loft(t, 'tongue', [s * 0.15, 2.1, 2.08], [s * 0.09, 1.88, 2.5], [0.34, 0.2], [0.2, 0.12], { bev: 0.05, line: false });
  }
  const c = part('charge'), f = part('blast');
  c.box('glow', [0, 0, 0], [0.62, 0.5, 0.62], { bev: 0.17, line: false });
  c.box('glowHot', [0, 0.03, 0.12], [0.44, 0.4, 0.54], { bev: 0.13, line: false });
  addFlash(f, 1.5);
  f.pipe('glow', [0, 0, 0], [0, 0, 0.62], 0.4, 0.31, { sides: 8, line: false });
  f.pipe('glowHot', [0, 0, 0.1], [0, 0, 1.95], 0.3, 0.2, { sides: 8, line: false });
  f.pipe('glow', [0, 0, 1.85], [0, 0, 2.6], 0.24, 0.01, { sides: 8, line: false });
}

function buildTail() {
  const pts = [...TAIL, TAIL_END];
  tailIds.forEach((id, i) => {
    const p = part(id, TAIL[i]), a = pts[i], b = pts[i + 1], d = norm(sub(b, a)), side = norm(cross([0, 1, 0], d)), up = norm(cross(d, side));
    const r0 = TAIL_R[i], r1 = TAIL_R[i + 1], back = add(a, mul(d, i ? -0.04 : -0.2)), o = { side, bev: r1 * 0.45 };
    loft(p, i % 2 ? 'scale' : 'hide', back, b, [r0 * 1.8, r0 * 1.6], [r1 * 1.8, r1 * 1.6], o);
    const top = (k, r) => add(add(a, mul(sub(b, a), k)), mul(up, r));
    loft(p, 'belly', top(0, -r0 * 0.68), top(0.96, -r1 * 0.68), [r0 * 1.4, r0 * 0.44], [r1 * 1.4, r1 * 0.44], { side, bev: 0.04 });
    if (i < 5) loft(p, 'plate', top(-0.1, r0 * 0.8), top(0.92, r1 * 0.9 + 0.06), [r0 * 1.45, 0.14], [r1 * 1.75, 0.16], { side, bev: 0 });
    if (i < 3) loft(p, 'bone', top(0.1, r0 * 0.9), top(0.94, r1 + 0.13), [0.1, 0.1], [0.26, 0.2], { side, bev: 0 });
    if (i > 2) horn(p, 'bone', [[top(0.45, r0 * 0.6), 0.2, 0.22], [add(top(0.6, r0 + 0.22 + (i === 7 ? 0.08 : 0)), mul(d, 0.02)), 0.03, 0.03]], { side, bev: 0 });
    if (i === 7) horn(p, 'bone', [[a, 0.24, 0.24], [b, 0.05, 0.05], ], { side, bev: 0.05 });
  });
}

// ---------------------------------------------------------------------------
// Legs. A front leg's elbow points back, so its joints face backwards: `m` turns natural coordinates (x outward, z forward) into theirs.
// ---------------------------------------------------------------------------
function buildLeg(k, { s, front, a, b }) {
  const m = front ? ([x, y, z]) => [-s * x, y, -z] : ([x, y, z]) => [s * x, y, z];
  const u = part('upper' + k), l = part('lower' + k), f = part('foot' + k, [0, ANKLE, 0]);
  const ball = (p, c, size, bev) => p.box('hideDark', m(c), size, { bev });
  if (front) {
    const S = [1.02, 1.2, 1.16], F = [1.12, 1.3, 1.14];
    ball(u, [0.06, -0.28, 0], S, 0.32);
    cobble(u, [0.06, -0.28, 0], S, 0.32, m, [[8, 30, 0.38], [44, 38, 0.4], [86, 34, 0.42], [130, 32, 0.38], [22, -4, 0.38], [62, 0, 0.42], [104, -4, 0.42], [146, -4, 0.36], [-18, 4, 0.32], [40, -34, 0.34], [82, -36, 0.36], [6, -36, 0.32], [122, -36, 0.32], [70, 68, 0.38]]);
    ball(l, [0.03, -0.4, 0], F, 0.34);
    cobble(l, [0.03, -0.4, 0], F, 0.34, m, [[0, 34, 0.36], [40, 40, 0.38], [82, 38, 0.4], [124, 34, 0.38], [165, 24, 0.34], [-28, 14, 0.32], [142, -6, 0.36], [150, -40, 0.32], [118, -26, 0.32], [-14, -14, 0.32], [70, -42, 0.36], [30, -44, 0.34], [-10, -44, 0.3], [20, -4, 0.34], [54, 2, 0.38], [96, 2, 0.38]]);
    // Glowing crack: a zigzag over the outside and the front of the forearm. It has its own joint so it can go out.
    const g = part('crack' + k), zig = [[24, 8], [40, 16], [54, -4], [70, 0], [86, 2], [98, 18], [112, 12], [124, -6], [132, -26]].map(([az, el]) => {
      const { p, n } = surface(F, 0.34, m(polar(az, el))); return add(add(m([0.03, 0.02, 0]), p), mul(n, 0.085));
    });
    for (let i = 1; i < zig.length; i++) g.pipe(i % 3 ? 'glow' : 'glowHot', zig[i - 1], zig[i], 0.042, 0.042, { sides: 4, line: false });
  } else {
    const S = [0.98, 1.18, 1.26], F = [0.96, 1.0, 1.02];
    ball(u, [0.08, -0.32, 0.02], S, 0.32);
    cobble(u, [0.08, -0.32, 0.02], S, 0.32, m, [[6, 26, 0.38], [48, 32, 0.4], [92, 34, 0.42], [138, 30, 0.38], [26, -8, 0.36], [64, -4, 0.4], [106, -4, 0.4], [150, -8, 0.38], [48, -38, 0.36], [88, -40, 0.4], [130, -40, 0.34], [84, 68, 0.38]]);
    l.box('hide', m([0.02, -0.42, -0.04]), F, { bev: 0.3 });
    cobble(l, [0.02, -0.42, -0.04], F, 0.3, m, [[40, 8, 0.32], [84, 14, 0.36], [130, 6, 0.34], [172, 4, 0.36], [108, -30, 0.3]]);
  }
  // Foot, drawn facing +Z in model orientation.
  const w = front ? 1.3 : 1.1, d = front ? 1 : 0.92;
  loft(f, 'hide', [0, 0.3, -0.5 * d], [0, 0.26, 0.52 * d], [w * 0.74, 0.58], [w, 0.4], { bev: 0.14 });
  loft(f, 'hide', [0, 0.62, -0.1], [0, 0.4, 0.42 * d], [w * 0.7, 0.44], [w * 0.8, 0.3], { bev: 0.12 });
  [-1.5, -0.5, 0.5, 1.5].forEach((i, n) => {
    const x = i * w * 0.285, big = (Math.abs(i) < 1 ? 1.08 : 0.95) * (front ? 1 : 0.88), z = (Math.abs(i) < 1 ? 0.5 : 0.36) * d, out = x * 1.14;
    f.box(n % 2 ? 'scaleLight' : 'scale', [x, 0.46, z - 0.06], [w * 0.29, 0.32, 0.36], { bev: 0.1, rot: [18, i * 8, 0], line: false });
    const c = [[x, 0.36, z - 0.02], [lerp([x], [out], 0.6)[0], 0.33, z + 0.24 * big], [out, 0.055, z + 0.5 * big]], r = 0.21 * big;
    f.pipe('bone', c[0], c[1], r * 0.95, r, { sides: 6 });
    f.pipe('bone', add(c[1], [0, 0.02, -0.07]), c[2], r, 0.075, { sides: 6 });
  });
}

buildBody();
buildShell();
buildSlime();
buildHead();
buildTail();
for (const [k, l] of Object.entries(LEGS)) buildLeg(k, l);

// ---------------------------------------------------------------------------
// Posing
// ---------------------------------------------------------------------------
const TAU = Math.PI * 2, wave = (t, d = 0) => Math.sin((t - d) * TAU);
const restFoot = k => ({ p: LEGS[k].foot, q: euler([0, LEGS[k].s * 9, 0]) });
const standing = () => ({ FL: restFoot('FL'), FR: restFoot('FR'), HL: restFoot('HL'), HR: restFoot('HR') });
const rise = (foot, up, dz = 0, pitch = 0, dx = 0) => ({ p: add(foot.p, [dx, up, dz]), q: qmul(foot.q, euler([pitch, 0, 0])) });
const TAIL_SEG = TAIL.map((p, i) => { const v = sub(TAIL[i + 1] || TAIL_END, p); return { l: len(v), d: norm(v) }; });
const arc = (a, b) => { const c = cross(a, b), w = 1 + dot(a, b), l = Math.hypot(...c, w); return [...mul(c, 1 / l), w / l]; };

// pose (all optional but feet): body: offset, lean: body rotation; shell: { t: offset, q }; bristle: degrees the plates stand out;
// neck, head: [pitch, yaw, roll] added at each joint, reach: how far the neck stretches; jaw: degrees it closes from the image's gape;
// tongue: pitch; tail(i): [pitch, yaw] of the way segment i points; swing: [z, x] degrees the slime trails; eyes, cracks, charge,
// blast: sizes; limp: how much the tail sags; rim: extra degrees the outermost plates are pushed up; prop: { plate: degrees it alone is pushed up };
// droop: how far the neck sinks at the shoulders; skull: { q: the head's rotation in model space, k: how much it replaces `head` };
// loll: how far the tongue hangs out; feet: { p, q } of each ankle; pole: { leg: way its knee points }.
const pulled = {};
function solve(pose) {
  const out = {}, bodyP = add(BODY, pose.body || [0, 0, 0]), lean = pose.lean || ID;
  out.body = { t: bodyP, q: lean };
  out.shell = { t: pose.shell?.t || [0, 0, 0], q: pose.shell?.q || ID };
  const bristle = pose.bristle || 0;
  PLATES.forEach(({ id, q, u }, i) => { out[id] = { q: qmul(q, euler([(u > 0.9 ? -(pose.rim || 0) : 0) - (pose.prop?.[id] || 0) - bristle * (0.8 + 0.4 * ((i * 7) % 5) / 4), 0, 0])) }; });
  const neck = pose.neck || [0, 0, 0], reach = pose.reach || 0;
  out.neck0 = { t: add(sub(NECK[0], BODY), [0, -(pose.droop || 0), reach * 0.35]), q: euler(neck) };
  out.neck1 = { t: add(sub(NECK[1], NECK[0]), [0, 0, reach * 0.35]), q: euler(neck) };
  out.head = { t: add(sub(HEAD, NECK[1]), [0, 0, reach * 0.3]), q: euler(pose.head || [0, 0, 0]) };
  if (pose.skull) {                                                             // blend to a head lying in the world, whatever the neck does
    const up = qmul(lean, qmul(out.neck0.q, out.neck1.q));
    out.head.q = nlerp(out.head.q, qmul(qinv(up), pose.skull.q), pose.skull.k);
  }
  out.jaw = { q: euler([-(pose.jaw || 0), 0, 0]) };
  out.tongue = { t: add(sub(TONGUE, JAW), pose.loll ? mul([-0.1, 0.06, 0.34], pose.loll) : [0, 0, 0]), q: euler([pose.tongue || 0, 26 * (pose.loll || 0), 0]) };
  out.eyes = { s: 1 };
  if (pose.eyes !== undefined) out.eyes = { s: pose.eyes };
  out.charge = { s: pose.charge || 0 };
  out.blast = { s: pose.blast || 0 };
  for (const [k, l] of Object.entries(LEGS)) {
    const from = add(bodyP, qrot(lean, sub(l.root, BODY)));
    let foot = pose.feet[k];
    const far = len(sub(foot.p, from)), max = (l.a + l.b) * 0.992;
    if (far > max) { pulled[k] = Math.max(pulled[k] || 0, far - max); foot = { ...foot, p: add(from, mul(sub(foot.p, from), max / far)) }; }   // the foot is dragged along
    solveLimb(out, ['upper' + k, 'lower' + k, 'foot' + k], lean, from, foot, l.a, l.b, pose.pole?.[k] || qrot(lean, l.pole));
    if (l.front) out['crack' + k] = { s: pose.cracks ?? 1 };
  }
  // Tail: every segment has a direction of its own and never goes through the ground.
  let at = add(bodyP, qrot(lean, sub(TAIL[0], BODY))), up = lean;
  TAIL_SEG.forEach(({ l, d }, i) => {
    const [pitch, yaw] = pose.tail ? pose.tail(i) : [0, 0];
    let v = qrot(euler([0, yaw, 0]), qrot(qmul(lean, euler([pitch, 0, 0])), d));
    v = norm([v[0], v[1] - 0.8 * (pose.limp || 0), v[2]]);
    const low = TAIL_R[i + 1] * 0.92 + 0.045, y = Math.max(-0.98, (low - at[1]) / l);
    if (v[1] < y) { const f = Math.sqrt(1 - y * y) / Math.hypot(v[0], v[2]); v = [v[0] * f, y, v[2] * f]; }
    const turn = pose.limp === undefined ? ID : euler([0, yaw, 0]), q = qmul(arc(qrot(turn, d), v), turn);   // a limp tail turns a long way: without rolling over
    out[tailIds[i]] = { q: qmul(qinv(up), q) };
    up = q;
    at = add(at, mul(v, l));
  });
  // Slime hangs down in the world, trailing the motion, and lies down where the ground is too close.
  const W = mech.world(out), [sz, sx] = pose.swing || [0, 0];
  STRANDS.forEach(({ ids, parent, l, at: a }, i) => {
    const o = parent === 'jaw' ? JAW : BODY, y = add(W[parent].p, qrot(W[parent].q, sub(a, o)))[1], fit = Math.max(0, Math.min(1, (y - 0.08) / (l * 1.04)));
    const lie = Math.acos(fit) * 180 / Math.PI, wob = 0.75 + 0.5 * ((i * 5) % 7) / 6, side = Math.sign(a[0]) || 1;
    const one = k => euler([-sz * wob * k, 0, parent === 'jaw' && Math.abs(a[0]) < 0.4 ? -sx * wob * k : Math.max(lie, 0) * side - sx * wob * k * (lie > 5 ? 0 : 1)]);
    const q = one(1), tip = one(1.9);
    if (parent === 'jaw' && Math.abs(a[0]) < 0.4 && lie > 0) { const f = qmul(euler([-lie, 0, 0]), ID); out[ids[0]] = { q: qmul(qinv(W[parent].q), f) }; out[ids[1]] = { q: ID }; return; }
    out[ids[0]] = { q: qmul(qinv(W[parent].q), q) };
    out[ids[1]] = { q: qmul(qinv(q), tip) };
  });
  return out;
}

// One foot of the walk at phase ph: on the ground, sliding back at walking speed, for DUTY of the cycle, then swinging forward.
const DUTY = 0.7;
function stride(k, ph, step, lift) {
  const { foot, mid } = LEGS[k], q = restFoot(k).q;
  ph = ((ph % 1) + 1) % 1;
  if (ph < DUTY) return { p: [foot[0], ANKLE, mid + step - 2 * step * ph / DUTY], q };
  const u = (ph - DUTY) / (1 - DUTY), up = Math.sin(u * Math.PI);
  return { p: [foot[0] * (1 + 0.04 * up), ANKLE + (lift + 0.28 * (1 - u)) * up, mid - step + 2 * step * smooth(u)], q: qmul(q, euler([(1 - u) * up * 34 - u * up * 16, 0, 0])) };
}

// The corpse: where each limp leg ends up, { ankle x and z, foot: [pitch, yaw, roll], knee: the way it points }. The feet lie on their
// sides or turned over: footHeight gives the ankle's height that puts the lowest of the foot's corners (FOOT) on the ground, and sink
// takes off what the bevels leave under it once it has turned over.
const LIMP = {
  FR: { at: [-2.55, 1.76], foot: [0, -48, 145], knee: [-1.08, -1.09, -1.24], sink: 0.05 },
  FL: { at: [2.75, -0.2], foot: [0, 104, 168], knee: [0.5, -0.8, -0.8], sink: 0.08 },
  HR: { at: [-2.42, -2.83], foot: [0, -128, 160], knee: [-0.86, -0.34, 1.2], sink: 0.1 },
  HL: { at: [2.35, -2.5], foot: [0, 128, -140], knee: [0.6, -1.3, 0.4], sink: 0.05 },
};
const FOOT = [false, true].map(hind => {
  const w = hind ? 1.1 : 1.3, d = hind ? 0.92 : 1, pts = [];
  for (const s of [-1, 1]) {
    pts.push([s * w * 0.33, -0.41, -0.5 * d], [s * w * 0.37, -0.2, -0.5 * d], [s * w * 0.31, 0.2, -0.4 * d], [s * w * 0.33, 0.42, -0.1], [s * w * 0.4, 0.14, 0.42 * d], [s * w * 0.43, 0.2, 0.2], [s * w * 0.56, 0.18, 0.3 * d], [s * w * 0.5, -0.35, 0.5 * d]);
    for (const i of [0.5, 1.5]) { const big = (i < 1 ? 1.08 : 0.95) * (hind ? 0.88 : 1), z = (i < 1 ? 0.5 : 0.36) * d, x = i * w * 0.285; pts.push([s * x * 1.14, -0.42, z + 0.5 * big], [s * (x * 1.1 + 0.19 * big), -0.09, z + 0.24 * big], [s * x * 1.08, 0.1, z + 0.24 * big]); }
  }
  return pts;
});
const footHeight = (k, q) => -Math.min(...FOOT[LEGS[k].front ? 0 : 1].map(v => qrot(q, v)[1]));
// Degrees each tail segment turns to lie uncurled, sweeping to the other side: from its rest heading to the one listed.
const TAIL_LIMP = TAIL_SEG.map(({ d }, i) => { const turn = [184, 190, 200, 214, 226, 234, 238, 236][i] - Math.atan2(d[0], d[2]) * 180 / Math.PI; return ((turn % 360) + 540) % 360 - 180; });
// Plates that the limp shoulders and thighs push up from below (or press flat) once the shell lies on them, in degrees.
const PROPPED = { plateA0R: 14, plateA1R: 36, plateA3R: 30, plateB0R: -30, plateB1L: 12, plateB3L: 20, plateC0R: -14, plateC3R: 52 };

const CLIPS = {
  idle: { time: 2, frames: 24, pose: t => ({
    body: [0, 0.03 * (Math.cos(t * TAU) - 1), 0], lean: euler([0.8 * wave(t), 0, 0]),
    shell: { t: [0, 0.03 * wave(t, 0.1) + 0.0176, 0], q: euler([0, 0, 0]) }, bristle: 1.5 - 1.5 * Math.cos(t * TAU),
    neck: [1.5 * wave(t), 1.5 * wave(t), 0], head: [-1.5 * wave(t), 2 * wave(t), 0], jaw: 3.5 - 3.5 * Math.cos(t * TAU), tongue: 4 * wave(t),
    tail: i => [0, i * 1.6 * wave(t, i * 0.05)], swing: [3 * wave(t, 0.1), 3 * wave(t, 0.2)], feet: standing(),
  }) },
  // A slow four-beat gait: hind left, front left, hind right, front right.
  walking: { time: 2.2, frames: 44, pose: t => {
    const roll = wave(t, 0.1), nod = Math.sin(t * TAU * 2);
    return {
      body: [0.12 * wave(t, 0.1), -0.1 + 0.045 * nod, 0], lean: euler([1.4 * Math.cos(t * TAU * 2), 3.2 * wave(t, 0.32), -3.4 * roll]),
      shell: { t: [0.04 * wave(t, 0.2), 0.02 * Math.sin((t - 0.08) * TAU * 2), 0], q: euler([0, 0, -3.4 * wave(t, 0.2)]) }, bristle: 3 + 3 * nod,
      neck: [2 + 1.5 * nod, 4 * wave(t, 0.55), 0], head: [-3 - 2 * Math.sin((t - 0.08) * TAU * 2), 3 * wave(t, 0.62), 2 * roll], jaw: 9 + 5 * Math.sin((t - 0.12) * TAU * 2), tongue: 4 * nod,
      tail: i => [0, (4 + i * 3.4) * wave(t, 0.3 + i * 0.06)], swing: [6 * Math.sin((t - 0.1) * TAU * 2), 10 * wave(t, 0.3)],
      feet: { HL: stride('HL', t + 0.95, 0.44, 0.34), FL: stride('FL', t + 0.7, 0.46, 0.42), HR: stride('HR', t + 0.45, 0.44, 0.34), FR: stride('FR', t + 0.2, 0.46, 0.42) },
    };
  } },
  // Rears up on its hind legs with the right front leg raised high, then comes down on it, jaws snapping shut with the impact.
  attack: { time: 1, frames: 30, pose: t => {
    const k = (...keys) => track(t, keys), hit = burst(t, 0.5, 9);
    const up = k([0, 0], [0.34, 1], [0.4, 1.04], [0.5, -0.12, 'fall'], [0.62, -0.1], [1, 0]);
    const paw = k([0, 0], [0.34, 1], [0.42, 1.06], [0.5, 0, 'fall'], [1, 0]), fwd = k([0, 0], [0.34, 0.2], [0.42, 0.45], [0.5, 0.36, 'fall'], [0.7, 0.36], [0.95, 0], [1, 0]);
    const back = k([0, 0], [0.7, 0], [0.82, 0.16], [0.95, 0], [1, 0]);
    return {
      body: [0.24 * Math.max(0, up), up > 0 ? 0.04 * up : 1.3 * up, k([0, 0], [0.34, -0.2], [0.5, 0.3, 'fall'], [0.66, 0.28], [1, 0])],
      lean: euler([-18 * Math.max(0, up) + k([0, 0], [0.4, 0], [0.5, 5, 'fall'], [0.66, 3.5], [1, 0]), k([0, 0], [0.36, -7], [0.5, 6, 'fall'], [0.66, 5], [1, 0]), k([0, 0], [0.36, -6], [0.5, 3, 'fall'], [1, 0])]),
      shell: { t: [0, 0.05 * up - 0.08 * hit, 0], q: euler([2 * hit, 0, 0]) }, bristle: 7 * Math.max(0, up) + 16 * hit,
      neck: [k([0, 0], [0.36, -4], [0.5, 9, 'fall'], [0.66, 7], [1, 0]), 0, 0], reach: k([0, 0], [0.36, -0.2], [0.5, 0.35, 'fall'], [0.66, 0.3], [1, 0]),
      head: [k([0, 0], [0.36, 1], [0.5, 4, 'fall'], [0.66, -3], [1, 0]), 0, k([0, 0], [0.36, 6], [0.5, -5, 'fall'], [1, 0])],
      jaw: k([0, 0], [0.3, -11], [0.44, -11], [0.52, 24, 'fall'], [0.62, 23], [0.78, 5], [1, 0]), tongue: k([0, 0], [0.4, -6], [0.52, 6], [1, 0]),
      tail: i => [k([0, 0], [0.36, -3], [0.5, 5, 'fall'], [1, 0]) , (5 + i * 5) * track(Math.max(0, t - i * 0.012), [[0, 0], [0.34, 0.9], [0.56, -0.8], [0.8, 0.25], [1 - i * 0.012, 0]])],
      swing: [k([0, 0], [0.3, -14], [0.44, 0], [0.54, 34], [0.68, -14], [0.84, 6], [1, 0]), k([0, 0], [0.3, 10], [0.54, -14], [0.75, 6], [1, 0])],
      feet: { ...standing(), FR: rise(restFoot('FR'), 1.85 * paw + back, fwd, k([0, 0], [0.18, 30], [0.34, -20], [0.44, -26], [0.5, 0], [1, 0]), -0.1 * paw), FL: rise(restFoot('FL'), 0.2 * Math.max(0, up), 0, 11 * Math.max(0, up)) },
      pole: { FR: lerp(LEGS.FR.pole, [-1, -0.35, -0.6], Math.min(1, Math.max(0, paw))) },
    };
  } },
  // Siege mode: digs in, drops the shell to the ground with the plates bristling, opens wide while the throat lights up, fires, recoils and stands up.
  special: { time: 1.6, frames: 48, pose: t => {
    const k = (...keys) => track(t, keys), FIRE = 0.625, hit = burst(t, FIRE, 6), shot = t < FIRE - 1e-6 ? 0 : k([0, 0], [FIRE, 1], [0.7, 0.95], [0.77, 0], [1, 0]);
    const down = k([0, 0], [0.08, -0.08], [0.24, 1.05, 'fall'], [0.3, 0.95], [0.6, 1], [0.8, 1], [0.97, 0], [1, 0]);
    const grow = k([0, 0], [0.26, 0], [0.58, 1], [FIRE, 0.7], [0.76, 0.3], [0.82, 0], [1, 0]), shake = grow * Math.sin(t * TAU * 12) * (t < FIRE ? 1 : 0);
    const kick = k([0, 0], [0.3, 0], [0.6, 0.1], [FIRE, 0.1], [0.67, -0.2], [0.78, -0.12], [0.95, 0], [1, 0]);
    return {
      body: [0.012 * shake, -0.56 * down, kick], lean: euler([2 * down - 5 * hit, 0, 0]),
      shell: { t: [0, -0.04 * down, 0], q: euler([-3 * hit, 0, 0.5 * shake]) }, rim: 6 * down + 9 * hit, bristle: 18 * down * (0.75 + 0.25 * grow) + 10 * hit,
      neck: [k([0, 0], [0.3, -3], [0.6, -5], [0.67, -11], [0.8, -4], [1, 0]), 0, 0], reach: k([0, 0], [0.3, 0.45], [0.6, 0.6], [0.67, 0.1], [0.8, 0.3], [1, 0]),
      head: [k([0, 0], [0.3, 2], [0.6, 4], [0.67, 9], [0.8, 3], [1, 0]), 0, 0.6 * shake], jaw: k([0, 0], [0.14, 16], [0.3, -4], [0.6, -15], [0.67, -20], [0.78, -10], [0.9, 8], [1, 0]), tongue: 8 * grow,
      tail: i => [0, (2 + i * 2.5) * k([0, 0], [0.24, -0.8], [0.6, 0.3], [0.7, 1.3], [1, 0])],
      swing: [k([0, 0], [0.14, -8], [0.28, 12], [0.4, 0], [0.62, -4], [0.68, 32], [0.8, -10], [0.92, 5], [1, 0]), 3 * shake], charge: 1.05 * grow * (1 + 0.1 * Math.sin(t * TAU * 10)), blast: shot * (1 + 0.08 * Math.sin(t * TAU * 16)),
      feet: standing(),
    };
  } },
  // The right legs give way first and the shell crashes down on that side, then the left ones slide out from under it; it bounces
  // once and settles: belly on the ground, legs flung out limp, shell slumped over to the right, neck stretched, head on its side.
  death: { time: 2, frames: 48, pose: t => {
    const k = (...keys) => track(t, keys), R = k([0, 0], [0.14, 0], [0.38, 1, 'fall'], [1, 1]), L = k([0, 0], [0.34, 0], [0.54, 1, 'fall'], [1, 1]);
    const flopR = k([0, 0], [0.26, 0], [0.5, 1], [1, 1]), flopL = k([0, 0], [0.44, 0], [0.66, 1], [1, 1]);
    const roll = k([0, 0], [0.08, -3], [0.16, -2], [0.38, 14, 'fall'], [0.42, 12], [0.54, 2, 'fall'], [0.6, 1], [0.68, 4, 'fall'], [1, 4]);
    const y = k([0, 0], [0.08, 0.02], [0.18, 0], [0.38, -0.44, 'fall'], [0.42, -0.4], [0.54, -0.67, 'fall'], [0.6, -0.56], [0.68, -0.67, 'fall'], [1, -0.67]);
    const slack = k([0, 0], [0.5, 0], [0.74, 1, 'fall'], [1, 1]), die = t < 0.5 ? 1 : k([0, 1], [0.5, 1], [0.58, 0.45], [0.62, 0.95], [0.72, 0.3], [0.76, 0.7], [0.88, 0], [1, 0]);
    const slump = k([0, 0], [0.3, 0], [0.38, 0.35, 'fall'], [0.42, 0.25], [0.54, 0.8, 'fall'], [0.6, 0.55], [0.68, 1, 'fall'], [1, 1]);
    const splay = (key, out, flop) => {
      const { foot } = LEGS[key], end = LIMP[key], q = nlerp(restFoot(key).q, euler(end.foot), flop), x = lerp([foot[0], foot[2]], end.at, Math.sqrt(out));
      return { p: [x[0], footHeight(key, q) - end.sink * flop ** 4 + 0.08 * Math.sin(out * Math.PI) + 0.07 * Math.sin(flop * Math.PI), x[1]], q };
    };
    const legs = { FR: [R, flopR], HR: [R, flopR], FL: [L, flopL], HL: [L, flopL] };
    return {
      body: [k([0, 0], [0.16, 0.05], [0.38, -0.2, 'fall'], [0.56, -0.1], [1, -0.1]), y, k([0, 0], [0.08, -0.06], [0.2, 0], [1, 0.05])],
      lean: euler([k([0, 0], [0.08, -3], [0.2, 0], [0.54, 0], [1, 0]), k([0, 0], [0.38, -3], [1, -3]), roll]),
      shell: { t: mul([-0.1, -0.5, 0], slump), q: euler([5 * slump, 0, 12 * slump]) },
      bristle: 14 * burst(t, 0.375, 9) + 20 * burst(t, 0.542, 7) + 4 * smooth((t - 0.3) * 4),
      neck: [k([0, 0], [0.08, -5], [0.24, 0], [0.38, 2], [0.52, -2], [0.74, 16, 'fall'], [0.8, 12], [0.86, 16, 'fall'], [1, 16]), k([0, 0], [0.3, 3], [0.6, -2], [0.74, 8], [1, 8]), 0],
      reach: k([0, 0], [0.26, 0], [0.38, 0.45, 'fall'], [0.54, 0.6], [0.74, 0.8], [1, 0.8]), droop: 0.36 * slack,
      head: [k([0, 0], [0.08, -4], [0.24, 2], [0.5, -6], [1, -6]), 0, k([0, 0], [0.38, 5], [0.55, -3], [1, -3])],
      skull: { k: slack, q: qmul(euler([0, 14, 0]), euler([15, 0, -71])) },
      jaw: k([0, 0], [0.08, -12], [0.24, 6], [0.4, -8], [0.56, -6], [0.74, 14, 'fall'], [0.84, -2], [1, -2]), tongue: 5 * slack, loll: slack,
      tail: i => [k([0, 0], [0.1, -4], [0.3, 0], [0.56, -7], [0.72, 0, 'fall'], [1, 0]), (3 + i * 3) * k([0, 0], [0.12, 1], [0.36, -1], [0.6, 0.6], [0.9, 0], [1, 0]) + TAIL_LIMP[i] * slack],
      swing: [k([0, 0], [0.08, 14], [0.22, -8], [0.5, 4], [0.6, -10], [0.75, 0], [1, 0]), k([0, 0], [0.3, -12], [0.42, 16], [0.56, -10], [0.72, 0], [1, 0])],
      limp: slack, rim: 24 * smooth((t - 0.25) * 5) + 22 * slump, prop: Object.fromEntries(Object.entries(PROPPED).map(([id, a]) => [id, a * slump])),
      eyes: die, cracks: die > 0.05 ? 0.94 + 0.06 * die : 0,
      feet: Object.fromEntries(Object.entries(legs).map(([key, u]) => [key, splay(key, ...u)])),
      pole: Object.fromEntries(Object.entries(legs).map(([key, [u]]) => [key, lerp(LEGS[key].pole, LIMP[key].knee, u)])),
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
  // The thighs and shoulders are left out: the rim plates rest on them.
  const plates = PLATES.map(p => p.id), trunk = ['body', 'neck0', 'neck1'];
  const legs = keys => keys.flatMap(k => ['lower' + k, 'foot' + k]);
  mech.report({ clips: CLIPS, solve, groups: {
    front: [legs(['FL', 'FR']), trunk],
    hind: [legs(['HL', 'HR']), [...trunk, 'tail0', 'tail1']],
    legs: [legs(['FL', 'FR']), ['upperHL', 'upperHR', ...legs(['HL', 'HR'])]],
    shell: [legs(Object.keys(LEGS)), ['shell', ...plates]],
    tail: [tailIds.slice(2), ['body', 'shell', ...plates, 'upperHL', 'upperHR', ...legs(['HL', 'HR'])]],
    head: [['head', 'jaw'], ['shell', ...plates, 'body', 'upperFL', 'upperFR', ...legs(['FL', 'FR'])]],
    jaw: [['jaw'], ['neck0', 'head'], { skip: (n, c) => n === 'head' && c[2] < 0.3 }],   // not the skull, where it hinges
  } });
}
