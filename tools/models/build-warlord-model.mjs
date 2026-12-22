// Builds the 3D model of the Warlord boss (Enchente, a toad Kaiju): assets/models/warlord.glb and warlord-viewer.html.
//   node tools/models/build-warlord-model.mjs [--check]     --check prints how deep the limbs, head and jaw sink into the body per frame
// Space: +Y up, +Z front, feet at y = 0. A heavy quadruped: two front arms (the "hands") and two folded hind legs, all on IK.

import {
  add, sub, mul, dot, cross, len, lerp, smooth, norm, qmul, qinv, qrot, qbasis, euler, solveLimb, track, burst, mirror, ID, SIDES, createMech,
} from './mech-kit.mjs';

const LINE = 0.032;                                              // the kit's outline: crystals, claws, warts, slime
const INK = 0.05;                                                // outline of the rounded body parts (see `ink`): looks as strong as the kit's on a crystal
const mech = createMech({
  outline: LINE,
  name: 'warlord',
  title: 'Enchente',
  materials: {
    skin: { color: 0x41366f, emissive: 0x1f1942 },
    skinLight: { color: 0x574a92, emissive: 0x241d48 },
    skinDark: { color: 0x33294f, emissive: 0x141026 },
    lip: { color: 0x85738a },
    lipLight: { color: 0x9c8aa0 },
    lipDark: { color: 0x5f5066 },
    belly: { color: 0xa0963a, emissive: 0x2c290c },
    bellyLight: { color: 0xb9b04a },
    bellyDark: { color: 0x76742c },
    olive: { color: 0x62642a, emissive: 0x14160a },
    oliveLight: { color: 0x74752f },
    oliveDark: { color: 0x44481c },
    fold: { color: 0x26270f },
    claw: { color: 0xc09a78 },
    clawLight: { color: 0xd9b893 },
    clawDark: { color: 0x86664c },
    bone: { color: 0xe0cba0 },
    mouth: { color: 0x3a1a28 },
    tongue: { color: 0xb8566a },
    nostril: { color: 0x17121f },
    crystal: { color: 0x06b8ac, emissive: 0x067a72 },
    crystalLight: { color: 0x4ff0dc, emissive: 0x0f7f74 },
    crystalDark: { color: 0x047c7c, emissive: 0x044a4c },
    slime: { color: 0x9fd82e, emissive: 0x3d5c08 },
    slimeLight: { color: 0xc6f25a, emissive: 0x557a12 },
    glow: { color: 0x14d8d0, emissive: 0x10c4bc },
    glowHot: { color: 0xe8fffb, emissive: 0xc8fff6 },
    outline: { color: 0x0c0a12, unlit: true },
  },
  edges: {
    skin: ['skinLight', 'skinDark'], lip: ['lipLight', 'lipDark'], belly: ['bellyLight', 'bellyDark'], olive: ['oliveLight', 'oliveDark'],
    claw: ['clawLight', 'clawDark'], crystal: ['crystalLight', 'crystalDark'], slime: ['slimeLight', 'slime'],
  },
});
const { node } = mech;
const part = (id, origin = [0, 0, 0]) => Object.assign(mech.part(id, origin), { id, origin });

// ---------------------------------------------------------------------------
// Skeleton, read off the reference (model space at rest)
// ---------------------------------------------------------------------------
const HIPS = [0, 1.2, -1.5], TORSO = [0, 1.5, -0.9], HEAD = [0, 2.75, 0.75], JAW = [0, 2.5, 1.05];
const EYE = s => [s * 0.73, 3.24, 1.69];
const GUT = [0, 0.9, -0.95], BELLY = [0, 1.1, 0.3], THROAT = [0, 2.0, 0.9];
const shoulder = s => [s * 1.4, 2.44, -0.14], hip = s => [s * 1.2, 1.1, -2.0];
// Circles around the underside of the trunk: [joint, y, z, radius] (see the body and belly rolls).
const UNDERSIDE = [['gut', 0.14, -0.95, 0.72], ['gut', 0.4, -0.95, 0.98], ['hips', 0.4, -1.08, 0.56], ['hips', 0.7, -1.08, 0.9], ['torso', 0.7, -0.2, 0.72],
  ['torso', 1.0, -0.2, 1.08], ['torso', 1.4, -0.2, 1.34], ['belly', 0.12, 0, 0.72], ['belly', 0.14, 0.12, 0.72], ['belly', 0.34, 0.12, 1.04],
  ['belly', 0.62, 0.12, 1.2], ['belly', 0.83, 0.13, 1.34], ['belly', 1.1, 0.13, 1.35], ['belly', 1.45, 0.12, 1.32]];
const WRIST = s => [s * 1.95, 0.42, 0.68], ANKLE = s => [s * 1.62, 0.34, -1.95];
const UPPER = 1.25, FORE = 1.55, THIGH = 0.98, SHIN = 0.98;
// Spine plates: [joint they grow from, base front, base back, tip] in side view [z, y], half width.
const PLATES = [
  ['head', [1.28, 3.4], [1.0, 3.38], [0.97, 3.64], 0.1],
  ['torso', [0.92, 3.36], [0.42, 3.4], [0.4, 3.88], 0.17],
  ['torso', [0.24, 3.36], [-0.72, 3.2], [-0.78, 4.24], 0.32],
  ['torso', [-0.68, 3.18], [-1.42, 2.62], [-1.68, 3.5], 0.3],
  ['hips', [-1.4, 2.6], [-1.95, 1.95], [-2.2, 2.72], 0.25],
  ['hips', [-1.95, 1.95], [-2.2, 1.45], [-2.5, 1.78], 0.17],
];
const AT = { hips: HIPS, torso: TORSO, head: HEAD };
// Slime strands: where each starts under the lip, its joints and its length.
const SLIME = [
  { p: [-0.66, 2.8, 2.2], n: 3, len: 1.78, r: 0.055 }, { p: [0.76, 2.8, 2.14], n: 3, len: 1.72, r: 0.055 },
  { p: [-0.36, 2.86, 2.44], n: 2, len: 0.62, r: 0.055 }, { p: [0.42, 2.86, 2.42], n: 2, len: 0.68, r: 0.055 },
  { p: [-1.0, 2.62, 1.98], n: 2, len: 0.62, r: 0.04 }, { p: [1.04, 2.62, 1.94], n: 2, len: 0.55, r: 0.04 },
];

// Poses at rest
const TAU = Math.PI * 2, sin = Math.sin, cos = Math.cos;
const restHand = s => ({ p: WRIST(s), q: ID }), restFoot = s => ({ p: ANKLE(s), q: ID });
const reach = (from, to, max) => { const d = sub(to, from), l = len(d); return l <= max ? to : add(from, mul(d, max / l)); };

node('warlord', null);
node('hips', 'warlord', HIPS);
node('gut', 'hips', sub(GUT, HIPS));
node('rump', 'hips');
node('torso', 'hips', sub(TORSO, HIPS));
node('belly', 'torso', sub(BELLY, TORSO));
node('throat', 'torso', sub(THROAT, TORSO));
node('head', 'torso', sub(HEAD, TORSO));
node('jaw', 'head', sub(JAW, HEAD));
for (const [k, s] of SIDES) node('lid' + k, 'head', sub(EYE(s), HEAD));
PLATES.forEach(([on, a, b], i) => node('plate' + i, on, sub([0, (a[1] + b[1]) / 2, (a[0] + b[0]) / 2], AT[on])));
for (const [k, s] of SIDES) {
  mech.armJoints(k, sub(shoulder(s), TORSO), UPPER, FORE);
  mech.legJoints(k, sub(hip(s), HIPS), THIGH, SHIN);
}
SLIME.forEach((d, i) => {
  d.points = Array.from({ length: d.n }, (_, j) => add(d.p, [0, -d.len * j / d.n, 0]));
  d.ids = mech.chain(`slime${i}_`, 'head', HEAD, d.points);
});

// ---------------------------------------------------------------------------
// Rounded shapes the kit lacks
// ---------------------------------------------------------------------------
// Faceted ellipsoid: one or two crossed prisms with wide bevels, centred at c, radii r. o: rot (degrees), n: corners, one: only
// the prism along x (small things).
function blob(p, mat, c, [rx, ry, rz], { rot, n = 12, one = false, line } = {}) {
  const ring = (a, b) => Array.from({ length: n }, (_, i) => { const u = (i + 0.5) / n * Math.PI * 2; return [Math.cos(u) * a, Math.sin(u) * b]; });
  const layer = (axis, a, b, d) => {
    const off = axis === 'x' ? [c[2], c[1], c[0]] : [c[0], c[1], c[2]];
    const pts = ring(a, b).map(q => [q[0] + off[0], q[1] + off[1]]);
    p.slab(mat, axis, pts, off[2] - d, off[2] + d, { bev: Math.min(0.88 * d, 0.6 * Math.min(a, b)), rot, line });
  };
  layer('x', rz, ry, rx * 0.95);
  if (!one) layer('z', rx, ry * 0.985, rz * 0.95);
}
// Outline in one piece around a whole rounded part. The kit outlines every solid on its own, which draws a ring at each step of a
// limb made of stacked cones. rings: closed loops of points in p's space, one per step, already grown by INK. They become one
// inside-out shell on a joint of its own under p's, which `write` below hands to the kit. seam: the rings close into a black cord instead.
const INKS = {};
function ink(p, rings, seam = false) {
  const id = 'ink_' + p.id;
  if (!INKS[id]) { node(id, p.id); INKS[id] = { geo: { outline: { pos: [], nrm: [], idx: [] } } }; }
  const g = INKS[id].geo.outline, base = g.pos.length / 3, n = rings[0].length, at = (r, i) => r * n + i % n, tris = [];
  const mids = rings.map(r => mul(r.reduce(add), 1 / n)), pts = rings.flat();
  for (let r = 1; r < rings.length; r++) for (let i = 0; i < n; i++) tris.push([at(r - 1, i), at(r - 1, i + 1), at(r, i + 1)], [at(r - 1, i), at(r, i + 1), at(r, i)]);
  if (seam) for (let i = 0; i < n; i++) tris.push([at(rings.length - 1, i), at(rings.length - 1, i + 1), at(0, i + 1)], [at(rings.length - 1, i), at(0, i + 1), at(0, i)]);
  else for (let i = 2; i < n; i++) tris.push([at(0, 0), at(0, i), at(0, i - 1)], [at(rings.length - 1, 0), at(rings.length - 1, i - 1), at(rings.length - 1, i)]);
  const volume = tris.reduce((v, t) => { const [a, b, c] = t.map(i => sub(pts[i], mids[0])); return v + dot(a, cross(b, c)); }, 0);
  for (const [a, b, c] of tris) g.idx.push(...(volume > 0 !== seam ? [a, c, b] : [a, b, c]).map(i => base + i));
  rings.forEach((r, k) => r.forEach(v => { g.pos.push(...sub(v, p.origin)); g.nrm.push(...norm(sub(seam ? v : mids[k], seam ? mids[k] : v))); }));
}
// Loop of a pipe's cross-section at c around the direction y, the corners where the kit puts them.
function loop(c, y, r, sides) {
  const x = norm(cross(y, [0.01, 0, 1])), z = cross(x, y);
  return Array.from({ length: sides }, (_, i) => { const a = (i + 0.5) / sides * Math.PI * 2; return add(c, add(mul(x, Math.cos(a) * r), mul(z, Math.sin(a) * r))); });
}
// Body of revolution from a to b: profile is [[0..1 along the axis, radius], ...], one cone per step, one outline around them all.
// mat null: the outline alone.
function lathe(p, mat, a, b, profile, { sides = 11, line = true } = {}) {
  if (mat) for (let i = 1; i < profile.length; i++) p.pipe(mat, lerp(a, b, profile[i - 1][0]), lerp(a, b, profile[i][0]), profile[i - 1][1], profile[i][1], { sides, line: false });
  if (!line) return;
  const L = len(sub(b, a)), dir = norm(sub(b, a)), at = profile.map(([t, r]) => [t * L, r]);
  const out = [[-1, 0], ...at.slice(1).map((q, i) => { const d = [q[0] - at[i][0], q[1] - at[i][1]], l = Math.hypot(...d); return [-d[1] / l, d[0] / l]; }), [1, 0]];   // each step's outward normal
  ink(p, at.map(([h, r], i) => {
    const [u, v] = [out[i], out[i + 1]], k = INK / Math.max(0.6, 1 + u[0] * v[0] + u[1] * v[1]);   // mitred, blunted at sharp tips
    return loop(add(a, mul(dir, h + (u[0] + v[0]) * k)), dir, r + (u[1] + v[1]) * k, sides);
  }));
}
// Ball of radius r; long: how much longer than wide along its axis.
function ball(p, mat, c, r, { axis = [0, 1, 0], bands = 5, long = 1, ...o } = {}) {
  const profile = Array.from({ length: bands + 1 }, (_, i) => { const u = (i + 0.35 * (i === 0) - 0.35 * (i === bands)) / bands * Math.PI; return [0.5 - 0.5 * Math.cos(u), r * Math.sin(u)]; });
  const d = mul(norm(axis), r * long);
  lathe(p, mat, sub(c, d), add(c, d), profile, o);
}
// Dark line where a ball (centre c, radius r, bulging toward `out`) sinks into the ellipsoids `hosts` [centre, radius, axis, long]: its own
// outline only shows where it stands clear of what is behind it.
function seam(p, c, r, out, hosts, w = INK * 0.75) {
  const y = norm(out), x = norm(cross(y, [0.01, 0, 1])), z = cross(x, y), N = 20;
  const inside = v => hosts.some(([o, R, axis, long = 1]) => { const d = sub(v, o), h = dot(d, norm(axis)); return dot(d, d) - h * h + (h / long) ** 2 < R * R; });
  const line = Array.from({ length: N }, (_, i) => {
    const a = i / N * Math.PI * 2, side = add(mul(x, Math.cos(a)), mul(z, Math.sin(a))), on = u => add(c, add(mul(y, Math.cos(u) * r), mul(side, Math.sin(u) * r)));
    let u = 0.4;
    while (u < 2.4 && !inside(on(u))) u += 0.02;
    return on(u);
  });
  ink(p, line.map((v, i) => loop(v, norm(sub(line[(i + 1) % N], line.at(i - 1))), w, 5)), true);
}
// Flat piece drawn from above: pts [x, z], from y0 to y1, tilted by `tilt` degrees (+ raises the front).
function deck(p, mat, pts, y0, y1, { tilt = 0, ...o } = {}) {
  const cz = pts.reduce((a, q) => a + q[1], 0) / pts.length, cy = (y0 + y1) / 2;
  p.slab(mat, 'z', pts.map(([x, z]) => [x, cy - (z - cz)]), cz + y0 - cy, cz + y1 - cy, { ...o, rot: [-90 - tilt, 0, 0] });
}
const across = half => [...half.slice(1).reverse().map(([x, ...q]) => [-x, ...q]), ...half];       // the same for a line that starts in the middle
const both = half => [...half, ...mirror(half, -1).reverse()];   // right half of a symmetric outline -> the whole one
// Tube through a list of points, its ends rounded off. The pipes overlap at each bend so that no gap opens on its outside.
function rope(p, mat, pts, r, { sides = 8 } = {}) {
  const n = pts.length - 1, dirs = pts.slice(1).map((q, i) => norm(sub(q, pts[i]))), ends = [[0, mul(dirs[0], -1)], [n, dirs[n - 1]]];
  const bend = i => (i > 0 && i < n ? r[i] * Math.tan(Math.acos(Math.min(1, dot(dirs[i - 1], dirs[i]))) / 2) : 0);
  for (let i = 1; i <= n; i++) p.pipe(mat, sub(pts[i - 1], mul(dirs[i - 1], bend(i - 1))), add(pts[i], mul(dirs[i - 1], bend(i))), r[i - 1], r[i], { sides, line: false });
  for (const [i, d] of ends) p.pipe(mat, pts[i], add(pts[i], mul(d, r[i] * 0.45)), r[i], r[i] * 0.6, { sides, line: false });
  const rings = pts.map((q, i) => loop(q, norm(add(dirs[Math.max(0, i - 1)], dirs[Math.min(n - 1, i)])), r[i] + INK, sides));
  const [first, last] = ends.map(([i, d]) => loop(add(pts[i], mul(d, r[i] * 0.45 + INK)), dirs[Math.min(i, n - 1)], r[i] * 0.6 + INK * 0.6, sides));
  ink(p, [first, ...rings, last]);
}

// ---------------------------------------------------------------------------
// Body
// ---------------------------------------------------------------------------
{
  const p = part('hips', HIPS);
  ball(p, 'skin', [0, 1.38, -1.08], 1.13, { axis: [0, 0.5, -1], bands: 5, sides: 14 });
  const back = [[0, 1.95, -0.3], [0, 1.5, -1.45], [[0, 1.38], [1, 0.98]]];       // sloping down to the rump
  lathe(p, 'skin', ...back, { sides: 16, line: false });
  lathe(part('rump', HIPS), null, ...back, { sides: 16 });       // its outline, needed once the torso bends away: at rest it would draw a ring on the back
  lathe(part('gut', GUT), 'olive', [0, 0.14, -0.95], [0, 1.0, -0.95], [[0, 0.72], [0.3, 0.98], [1, 1.05]], { sides: 14 });
}
{
  const p = part('torso', TORSO), trunk = [[0, 1.96, -0.2], 1.45, [0, -0.35, 1]], hump = s => [[s * 0.78, 2.7, -0.18], 0.62, [s, -0.55, 0], 1.15];
  ball(p, 'skin', trunk[0], trunk[1], { axis: trunk[2], bands: 7, sides: 15 });
  for (const s of [1, -1]) {
    const [c, r, axis, long] = hump(s);                          // hump over the shoulder
    ball(p, 'skin', c, r, { axis, bands: 5, sides: 10, long });
    seam(p, shoulder(s), 0.62, [s, 0, 0], [trunk, hump(s)]);     // around the ball the arm turns on, so it holds in every pose
  }
  ball(p, 'skin', [0, 2.72, 0.5], 0.82, { axis: [0, 0, 1], bands: 5, sides: 14, long: 1.1 });                              // neck
}
{
  const p = part('belly', BELLY);                                // olive belly, folded into three rolls
  const roll = (mat, z, y0, y1, profile) => lathe(p, mat, [0, y0, z], [0, y1, z], profile, { sides: 14 });
  roll('olive', 0, 0.12, 2.0, [[0, 0.72], [0.12, 1.02], [0.25, 1.2], [0.45, 1.34], [0.75, 1.32], [1, 1.05]]);
  roll('olive', 0.12, 0.14, 0.62, [[0, 0.72], [0.4, 1.04], [1, 1.2]]);
  p.pipe('fold', [0, 0.615, 0.12], [0, 0.66, 0.12], 1.28, 1.28, { sides: 14, line: false });       // dark creases between them
  roll('belly', 0.13, 0.67, 1.21, [[0, 1.2], [0.3, 1.34], [0.75, 1.35], [1, 1.2]]);
  p.pipe('fold', [0, 1.225, 0.12], [0, 1.27, 0.12], 1.28, 1.28, { sides: 14, line: false });
  roll('belly', 0.12, 1.28, 1.9, [[0, 1.18], [0.25, 1.32], [0.65, 1.27], [1, 1.02]]);
}
{
  const p = part('throat', THROAT);
  ball(p, 'olive', [0, 2.12, 0.62], 1.0, { bands: 4, sides: 14, long: 0.5 });
}

// Spine plates: a shark fin in side view, a pointed leaf from the back, darker along the trailing edge.
PLATES.forEach(([, a, b, tip, w], i) => {
  const c = [0, (a[1] + b[1]) / 2, (a[0] + b[0]) / 2], p = part('plate' + i, c);
  const mid = lerp(a, tip, 0.55), up = norm(sub([...tip, 0], [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, 0]));
  const bow = [mid[0] + 0.1 * up[1] * w * 3, mid[1] + 0.06 * w * 3];      // the leading edge bows forward
  p.slab('crystal', 'x', [a, bow, tip, b], -w * 0.3, w * 0.3, { bev: w * 0.12, narrow: 0.5 });
  const back = lerp(b, tip, 0.5), root = lerp(a, b, 0.45);
  p.slab('crystalDark', 'x', [root, lerp(root, tip, 0.6), [back[0] - 0.02, back[1]], [b[0] - 0.03, b[1] - 0.02]], -w * 0.38, w * 0.38, { bev: w * 0.12, narrow: 0.4, line: false });
  // The leaf seen from the front and back: across the fin, leaning back with it.
  const foot = lerp(a, b, 0.88), h = Math.hypot(tip[0] - foot[0], tip[1] - foot[1]), lean = Math.atan2(foot[0] - tip[0], tip[1] - foot[1]) * 180 / Math.PI;
  const leaf = (mat, pts, d, o) => {
    const c2 = mul(pts.reduce((q, v) => [q[0] + v[0], q[1] + v[1], 0], [0, 0, 0]), 1 / pts.length), k = c2[1] / h;
    const zc = foot[0] + (tip[0] - foot[0]) * k * 0.94, yc = foot[1] + (tip[1] - foot[1]) * k * 0.94;
    p.slab(mat, 'z', pts.map(([x, y]) => [x, y - c2[1] + yc]), zc - d, zc + d, { ...o, rot: [-lean, 0, 0] });
  };
  leaf('crystal', [[0, h], [w, h * 0.42], [w * 0.62, 0], [-w * 0.62, 0], [-w, h * 0.42]], w * 0.42, { bev: w * 0.34 });
  leaf('crystalDark', [[0, h * 0.5], [w * 0.8, h * 0.27], [w * 0.5, 0], [-w * 0.5, 0], [-w * 0.8, h * 0.27]], w * 0.45, { bev: w * 0.1, line: false });
});
{
  const p = part('torso', TORSO);
  for (const s of [1, -1]) {                                     // the small pair beside the big plate
    const pts = [[s * 0.42, 3.25], [s * 0.86, 3.05], [s * 0.86, 3.38], [s * 0.68, 3.74], [s * 0.52, 3.6]];
    p.slab('crystal', 'z', pts, -0.62, -0.2, { bev: 0.09, narrow: 0.6, rot: [-18, 0, 0] });
  }
}

// ---------------------------------------------------------------------------
// Head and jaw
// ---------------------------------------------------------------------------
{
  const p = part('head', HEAD);
  // Lip: arching from the middle of the snout down and back to the corners of the mouth.
  const lip = [[0, 3.05, 2.54, 0.13], [0.5, 3.0, 2.46, 0.145], [0.93, 2.84, 2.12, 0.16], [1.18, 2.57, 1.72, 0.18], [1.26, 2.34, 1.32, 0.185], [1.13, 2.32, 0.94, 0.14]];
  rope(p, 'lip', across(lip).map(q => q.slice(0, 3)), across(lip).map(q => q[3]), { sides: 9 });
  deck(p, 'skin', both([[0.5, 2.56], [0.92, 2.2], [1.2, 1.65], [1.27, 1.1], [1.0, 0.7]]), 2.6, 3.06, { bev: 0.14, tilt: 5 });
  deck(p, 'skin', both([[0.34, 2.46], [0.43, 1.95], [0.51, 1.3], [0.56, 0.6]]), 2.95, 3.4, { bev: 0.14, tilt: -5 });
  deck(p, 'mouth', both([[0.42, 2.42], [0.85, 2.1], [1.08, 1.55], [1.08, 0.95]]), 2.56, 2.72, { bev: 0.04, tilt: 8, line: false });
  blob(p, 'mouth', [0, 2.45, 1.02], [0.92, 0.36, 0.4], { line: false });
  for (const [k, s] of SIDES) {
    ball(part('lid' + k), 'skin', [0, 0, 0], 0.325, { axis: [1, 0, 0], sides: 10, line: false });          // eyelid: grows over the eye
    ball(p, 'skin', [s * 0.86, 2.77, 1.2], 0.5, { axis: [0, -0.25, 1], bands: 5, sides: 10, long: 1.1 });            // cheek
    ball(p, 'skin', [s * 0.64, 3.24, 1.42], 0.43, { axis: [s * 0.45, 0, 1], bands: 5, sides: 10 });                  // brow dome
    const look = [s * 0.5, 0, 1], eye = EYE(s);
    ball(p, 'nostril', add(eye, [s * -0.03, 0, -0.05]), 0.285, { axis: look, bands: 5, line: false });    // dark rim
    ball(p, 'glow', eye, 0.255, { axis: look, bands: 6, line: false });
    ball(p, 'glowHot', add(eye, [s * -0.02, 0.05, 0.225]), 0.07, { bands: 3, sides: 6, line: false });
    ball(p, 'glowHot', add(eye, [s * 0.215, 0.05, 0.05]), 0.06, { bands: 3, sides: 6, line: false });
    p.beam('skin', [s * 0.42, 3.5, 1.74], [s * 0.9, 3.54, 1.6], 0.13, { bev: 0.04 });                     // lid over the eye
    ball(p, 'skin', [s * 0.21, 3.18, 2.32], 0.17, { axis: [0, 0, 1], bands: 4, sides: 8, long: 1.5 });     // nostril bump
    ball(p, 'nostril', [s * 0.2, 3.17, 2.53], 0.075, { axis: [0, 0, 1], bands: 3, sides: 6, long: 0.8, line: false });
    for (const [x, y, z, h] of [[0.17, 2.86, 2.46, 0.27], [0.52, 2.84, 2.36, 0.33], [0.86, 2.72, 2.06, 0.3]]) {
      p.pipe('bone', [s * x, y + 0.04, z], [s * x, y - h, z - 0.02], 0.09, 0.012, { sides: 6 });
    }
  }
}
{
  const p = part('jaw', JAW), o = { tilt: -13 };
  deck(p, 'olive', both([[0.36, 2.26], [0.72, 2.02], [0.98, 1.5], [1.02, 0.95]]), 2.08, 2.34, { bev: 0.09, ...o });
  deck(p, 'mouth', both([[0.28, 2.1], [0.58, 1.9], [0.82, 1.45], [0.84, 1.0]]), 2.34, 2.4, { bev: 0.02, line: false, ...o });
  blob(p, 'tongue', [0, 2.36, 1.68], [0.42, 0.13, 0.52], { rot: [12, 0, 0], n: 10 });
  const gum = across([[0, 2.14, 2.28, 0.085], [0.36, 2.15, 2.22, 0.085], [0.72, 2.24, 1.96, 0.08], [0.96, 2.36, 1.46, 0.06]]);
  rope(p, 'claw', gum.map(q => q.slice(0, 3)), gum.map(q => q[3]));
  for (const s of [1, -1]) {
    for (const [x, y, z] of [[0.16, 2.2, 2.24], [0.44, 2.22, 2.14]]) p.pipe('bone', [s * x, y, z], [s * x, y + 0.2, z + 0.02], 0.065, 0.012, { sides: 6 });
  }
}
SLIME.forEach(({ ids, points, len: L, n, r }) => ids.forEach((id, j) => {
  const p = part(id, points[j]), a = points[j], b = add(a, [0, -L / n, 0]), k = 1 - j * 0.12;
  p.pipe('slime', add(a, [0, 0.03, 0]), b, r * k * (j ? 0.95 : 1.5), r * k * 0.85, { sides: 5 });
  if (j === n - 1) p.pipe('slimeLight', add(b, [0, 0.1, 0]), add(b, [0, -0.06, 0]), r * 0.8, r * 1.3, { sides: 6 });   // drop
}));

// ---------------------------------------------------------------------------
// Limbs. Bones hang down -Y; the arms bend backward, so in the arm joints +z is the model's back and -x * s points outward.
// ---------------------------------------------------------------------------
// Three fat toes with claws. toes: [root, knuckle, claw base, claw tip] in model space at rest.
function toes(p, list, r) {
  for (const [a, b] of list) {
    const d = norm([b[0] - a[0], 0, b[2] - a[2]]), at = (k, y) => [b[0] + d[0] * k, y, b[2] + d[2] * k];
    p.pipe('skin', a, at(0, r * 1.05), r * 1.15, r * 1.02, { sides: 7 });
    p.pipe('claw', at(-r * 0.2, r * 0.98), at(r * 1.1, r * 0.92), r * 0.95, r * 0.86, { sides: 7 });
    p.pipe('claw', at(r * 1.05, r * 0.9), at(r * 2.0, r * 0.42), r * 0.86, r * 0.36, { sides: 7 });
  }
}
const REST = mech.world(solve({}));
for (const [k, s] of SIDES) {
  const local = (joint, v) => qrot(qinv(REST[joint].q), sub(v, REST[joint].p));   // model space at rest -> the joint's own
  const at = (joint, x, y, z) => local(joint, [s * x, y, z]);
  let j = 'upperArm' + k, p = part(j);
  ball(p, 'skin', [0, 0, 0], 0.62, { bands: 6 });
  lathe(p, 'skin', [0, 0, 0], [0, -1.45, 0], [[0, 0.42], [0.35, 0.45], [0.6, 0.54], [0.85, 0.47], [1, 0.3]]);
  for (const [x, y, z, r] of [[1.77, 2.6, 0.24, 0.235], [1.8, 2.84, -0.13, 0.16], [1.95, 2.44, -0.22, 0.2], [1.98, 2.24, 0.08, 0.09], [1.62, 2.7, -0.52, 0.19]]) {
    blob(p, 'belly', at(j, x, y, z), [r, r, r], { n: 10, one: true });
  }
  j = 'foreArm' + k; p = part(j);
  lathe(p, 'skin', [0, 0.3, 0], [0, -1.55, 0], [[0, 0.3], [0.12, 0.46], [0.35, 0.56], [0.6, 0.53], [0.85, 0.44], [1, 0.4]], { sides: 10 });
  lathe(p, 'crystal', at(j, 2.22, 1.08, -0.2), at(j, 2.76, 1.86, -0.74), [[0, 0.13], [0.4, 0.26], [1, 0.01]], { sides: 4 });   // elbow fin
  lathe(p, 'glow', at(j, 2.36, 1.2, 0.02), at(j, 2.42, 1.36, -0.06), [[0, 0.03], [0.5, 0.075], [1, 0.02]], { sides: 5 });
  p = part('hand' + k, WRIST(s));
  ball(p, 'skin', [s * 1.95, 0.4, 0.74], 0.46, { bands: 5, sides: 12, long: 0.8 });
  toes(p, [[[s * 1.76, 0.36, 0.86], [s * 1.42, 0, 1.38]], [[s * 1.98, 0.38, 0.88], [s * 1.98, 0, 1.3]], [[s * 2.18, 0.36, 0.74], [s * 2.44, 0, 1.0]]], 0.225);

  p = part('thigh' + k);                                         // here +z is the knee's side: forward
  ball(p, 'skin', [s * 0.1, -0.4, -0.12], 0.77, { bands: 6, sides: 12, long: 1.08 });
  p = part('shin' + k);
  lathe(p, 'skin', [0, 0.1, 0], [0, -0.98, 0], [[0, 0.34], [0.4, 0.44], [1, 0.34]]);
  p = part('foot' + k, ANKLE(s));
  ball(p, 'skin', [s * 1.5, 0.36, -1.95], 0.36, { axis: [1, 0, 0], bands: 5, long: 1.4 });
  toes(p, [[[s * 1.52, 0.28, -1.7], [s * 1.5, 0, -1.3]], [[s * 1.72, 0.28, -1.72], [s * 1.92, 0, -1.42]], [[s * 1.86, 0.26, -1.86], [s * 2.18, 0, -1.72]]], 0.18);
}

// ---------------------------------------------------------------------------
// Poses
// ---------------------------------------------------------------------------
// pose, all rotations in model space: { hips: offset, hipsQ, torsoQ, headQ, jaw: degrees more open, lids: 1 shuts the eyes, hands, feet: { L, R: { p, q } }
//   (model space), elbow: { L, R } poles relative to the torso, breath, throat: scales, flare: extra size of the spine plates,
//   lie: 1 lays the trunk on the ground, sway(i, j): [x, z] degrees strand i bends at joint j }
function solve(pose, settled = false) {
  const { hips: hips0 = [0, 0, 0], lie = 0, hipsQ = ID, torsoQ = hipsQ, headQ = torsoQ, jaw = 0, lids = 0, elbow = {}, breath = 1, throat = 1, flare = 0 } = pose, out = {};
  const hipsP = add(HIPS, hips0), torsoP = add(hipsP, qrot(hipsQ, sub(TORSO, HIPS))), headP = add(torsoP, qrot(torsoQ, sub(HEAD, TORSO)));
  out.hips = { t: hipsP, q: hipsQ };
  out.torso = { q: qmul(qinv(hipsQ), torsoQ) };
  out.rump = { s: 0.9 + 0.1 * smooth((2 * Math.acos(Math.min(1, Math.abs(out.torso.q[3]))) * 180 / Math.PI - 13) / 6) };   // below full size it hides in the back
  out.head = { q: qmul(qinv(torsoQ), headQ) };
  out.jaw = { q: euler([jaw, 0, 0]) };
  for (const [k] of SIDES) out['lid' + k] = { s: lids };
  out.belly = out.gut = { s: breath };
  out.throat = { s: throat };
  PLATES.forEach((_, i) => { out['plate' + i] = { s: 1 + (typeof flare === 'function' ? flare(i) : flare) }; });
  for (const [k, s] of SIDES) {
    const from = add(torsoP, qrot(torsoQ, sub(shoulder(s), TORSO))), root = add(hipsP, qrot(hipsQ, sub(hip(s), HIPS)));
    const hand = pose.hands?.[k] || restHand(s), foot = pose.feet?.[k] || restFoot(s);
    solveLimb(out, ['upperArm' + k, 'foreArm' + k, 'hand' + k], torsoQ, from, { ...hand, p: reach(from, hand.p, UPPER + FORE - 0.01) }, UPPER, FORE, qrot(torsoQ, elbow[k] || [s * 0.35, 0, -1]));
    solveLimb(out, ['thigh' + k, 'shin' + k, 'foot' + k], hipsQ, root, { ...foot, p: reach(root, foot.p, THIGH + SHIN - 0.01) }, THIGH, SHIN, qrot(hipsQ, [s * 0.45, 0.2, 1]));
  }
  // Slime hangs straight down whatever the head does, and shortens before it reaches the ground.
  SLIME.forEach((d, i) => d.ids.forEach((id, j) => {
    const [x, z] = pose.sway?.(i, j) || [0, 0], bend = euler([x, 0, z]);
    out[id] = { q: j ? bend : qmul(qinv(headQ), bend), s: 1 };
    if (!j) out[id].s = Math.max(0.05, Math.min(1, (add(headP, qrot(headQ, sub(d.p, HEAD)))[1] - 0.03) / (d.len + 0.08)));
  }));
  // The trunk never sinks into the ground: it is lifted until it clears it, or (lie: 0..1) laid down on it.
  if (!settled) {
    const low = Math.min(...UNDERSIDE.map(([joint, y, z, r]) => {          // lowest point of a level circle once turned
      const [p, q, at] = joint === 'hips' || joint === 'gut' ? [hipsP, hipsQ, HIPS] : [torsoP, torsoQ, TORSO], up = qrot(q, [0, 1, 0])[1];
      const c = { gut: GUT, belly: BELLY }[joint], k = c ? breath : 1, v = c ? add(c, mul(sub([0, y, z], c), k)) : [0, y, z];
      return add(p, qrot(q, sub(v, at)))[1] - r * k * Math.sqrt(Math.max(0, 1 - up * up));
    })) - 0.02;
    if (low < 0 || lie) return solve({ ...pose, hips: add(hips0, [0, low < 0 ? -low : -low * lie, 0]) }, true);
  }
  return out;
}
const drip = (t, amp = 4) => (i, j) => [amp * sin(t * TAU - j * 0.9 + i), amp * 0.6 * sin(t * TAU - j * 0.9 + i * 2) - amp * 0.6 * sin(i * 2 - j * 0.9)];

const CLIPS = {
  idle: { time: 2, frames: 24, pose: t => {
    const w = sin(t * TAU), b = 0.5 - 0.5 * cos(t * TAU);
    return {
      hips: [0, -0.03 * b, 0], hipsQ: euler([0.4 * w, 0, 0]), torsoQ: euler([-1.6 * b, 0, 0]), headQ: euler([-2 * b, 3 * w, 0]),
      jaw: -5 * b, breath: 1 + 0.035 * b, throat: 1 + 0.12 * b, sway: drip(t), flare: 0.03 * b,
      lids: track(t, [[0, 0], [16 / 24, 0], [17 / 24, 1], [18 / 24, 1], [19 / 24, 0], [1, 0]]),
    };
  } },
  // Heavy four-beat gait: each foot is planted for 70% of the cycle, sliding back at one speed, while the body rolls over it.
  walking: { time: 1.6, frames: 32, pose: t => {
    const step = (rest, ph, lift, pitch) => {
      ph = ((ph % 1) + 1) % 1;
      const D = 0.7, S = 0.4, swing = ph > D, k = swing ? (ph - D) / (1 - D) : ph / D, up = swing ? sin(k * Math.PI) : 0;
      const tip = (swing ? sin(k * Math.PI * 2) : 0) * pitch;
      return { p: add(rest.p, [0, up * lift + Math.max(0, tip) * 0.016, swing ? -S + 2 * S * smooth(k) : S - 2 * S * k]), q: euler([tip, 0, 0]) };
    };
    const a = t * TAU, roll = sin(a - 0.5), pound = cos(a * 2 - 0.8);
    return {
      hips: [0.1 * sin(a + 0.6), -0.05 + 0.05 * pound, 0], hipsQ: euler([1.5 * pound, 5 * cos(a), 5 * sin(a + 0.6)]),
      torsoQ: euler([3 + 2.2 * sin(a * 2), -6 * cos(a), -5 * roll]), headQ: euler([2 + 3 * sin(a * 2 - 0.9), -3 * cos(a), -2.5 * roll]),
      jaw: 3 * sin(a * 2 - 1.4) - 3, breath: 1 + 0.02 * pound, throat: 1 + 0.08 * sin(a * 2), sway: drip(t, 9), flare: 0,
      feet: { L: step(restFoot(1), t, 0.26, 14), R: step(restFoot(-1), t + 0.5, 0.26, 14) },
      hands: { L: step(restHand(1), t + 0.75, 0.42, 22), R: step(restHand(-1), t + 0.25, 0.42, 22) },
    };
  } },
  // Overhand smash with the right arm: hauled up behind the head by 38%, lands in front of the jaw at 50%, then drags itself back.
  attack: { time: 0.9, frames: 24, pose: t => {
    const k = (...v) => track(t, [0, 0.12, 0.36, 0.42, 0.5, 0.56, 0.68, 1].map((u, i) => [u, v[i], i === 4 ? 'fall' : '']));
    const p = track(t, [[0, WRIST(-1)], [0.1, [-2.0, 0.55, 0.6]], [0.22, [-2.55, 2.3, 0.7]], [0.36, [-2.1, 4.75, 0.0]], [0.42, [-2.05, 4.9, -0.25]],
      [0.46, [-2.05, 3.5, 1.75], 'fall'], [0.5, [-1.6, 0.42, 2.35], 'fall'], [0.66, [-1.6, 0.42, 2.3]], [0.84, [-1.85, 0.75, 1.4]], [1, WRIST(-1)]]);
    const hit = burst(t, 0.5, 9), up = smooth((t - 0.08) / 0.2) * (1 - smooth((t - 0.42) / 0.08));
    return {
      hips: [k(0, 0.05, 0.12, 0.12, -0.05, -0.05, -0.03, 0), k(0, -0.12, 0.05, 0.08, -0.22, -0.18, -0.1, 0), k(0, -0.1, -0.22, -0.24, 0.42, 0.42, 0.32, 0)],
      hipsQ: euler([k(0, 2, -8, -9, 7, 6, 3, 0), k(0, -2, -7, -8, 7, 7, 4, 0), 0]),
      torsoQ: euler([k(0, 4, -19, -21, 15, 13, 7, 0), k(0, -5, -19, -21, 17, 17, 9, 0), k(0, 0, 9, 10, -6, -5, -2, 0)]),
      headQ: euler([k(0, 6, -16, -19, 10, 4, 3, 0), k(0, -3, -6, -6, 8, 8, 4, 0), k(0, 0, 4, 5, -4, -3, 0, 0)]),
      jaw: k(0, -14, -5, -4, 12, 8, 0, 0), throat: k(1, 1.05, 1.2, 1.2, 1, 1, 1, 1), flare: 0.12 * up + 0.3 * hit,
      hands: { R: { p, q: euler([k(0, 0, -65, -75, 0, 0, 0, 0), 0, k(0, 0, 15, 15, 0, 0, 0, 0)]) }, L: restHand(1) },
      elbow: { R: lerp([-0.35, 0, -1], [-1, 0.1, -0.5], up), L: lerp([0.35, 0, -1], [1, 0.1, -0.5], k(0, 0, 0, 0, 1, 1, 1, 0)) },
      sway: (i, j) => [k(0, 10, 26, 14, -38, -24, 20, 0) * (1 - 0.25 * j), k(0, -4, -14, -10, 26, 12, -8, 0) * (1 - 0.25 * j)],
    };
  } },
  // Seismic slam: gathers itself, rears up on the hind legs with both fists high, hangs there with the spine flaring, then drops
  // its whole weight at 2/3 of the clip, the spine flaring again. The game draws the tidal wave that bursts out of the impact.
  special: { time: 1.5, frames: 36, pose: t => {
    const HIT = 24 / 36;
    const k = (...v) => track(t, [0, 0.12, 0.36, 0.56, HIT, 0.72, 0.84, 1].map((u, i) => [u, v[i], i === 4 ? 'fall' : '']));
    const hand = s => ({
      p: track(t, [[0, WRIST(s)], [0.12, WRIST(s)], [0.24, [s * 2.45, 2.4, 0.7]], [0.36, [s * 1.75, 5.2, -0.5]], [0.56, [s * 1.65, 5.45, -0.75]],
        [0.62, [s * 1.9, 3.7, 1.6], 'fall'], [HIT, [s * 1.76, 0.42, 1.75], 'fall'], [0.8, [s * 1.76, 0.42, 1.75]], [0.9, [s * 1.9, 0.62, 1.2]], [1, WRIST(s)]]),
      q: euler([k(0, 0, -70, -80, 0, 0, 0, 0), 0, 0]),
    });
    const up = smooth((t - 0.14) / 0.2) * (1 - smooth((t - 0.6) / 0.07)), hit = burst(t, HIT, 5) * (t < HIT ? 0 : 1);
    return {
      hips: [0, k(0, -0.16, 0.42, 0.5, -0.24, -0.2, -0.12, 0), k(0, -0.1, -0.05, -0.08, 0.2, 0.2, 0.14, 0)],
      hipsQ: euler([k(0, 4, -27, -30, 8, 7, 3, 0), 0, 0]), torsoQ: euler([k(0, 7, -46, -52, 15, 13, 6, 0), 0, 0]),
      headQ: euler([k(0, 9, -32, -38, 14, 6, 3, 0), 0, 0]),
      jaw: k(0, -16, -6, -5, 12, 8, 0, 0), throat: k(1, 0.95, 1.2, 1.25, 1, 1, 1, 1), breath: k(1, 0.97, 1.04, 1.06, 0.98, 1, 1, 1),
      flare: i => 0.22 * up * (0.75 + 0.25 * sin(t * TAU * 5 - i)) + 0.4 * hit,
      hands: { L: hand(1), R: hand(-1) }, elbow: { L: lerp([0.35, 0, -1], [1, 0.1, -0.45], up), R: lerp([-0.35, 0, -1], [-1, 0.1, -0.45], up) },
      sway: (i, j) => [k(0, 14, 24, 6, -42, -20, 20, 0) * (1 - 0.25 * j), 6 * up * sin(t * 40 + i - j)],
    };
  } },
  // Staggers back from the hit, the front limbs give way, it crashes onto the belly and settles tilted to its right.
  death: { time: 2, frames: 40, pose: t => {
    const k = (...v) => track(t, [0, 0.08, 0.2, 0.3, 0.46, 0.54, 0.62, 0.8, 1].map((u, i) => [u, v[i], i === 4 || i === 6 ? 'fall' : '']));
    const splay = smooth((t - 0.28) / 0.2), out = smooth(t / 0.06);
    const hand = s => {
      const down = s > 0 ? [2.95, 0.42, 2.0] : [-3.15, 0.42, 1.5], stagger = s > 0 ? 0 : sin(Math.min(1, t / 0.2) * Math.PI);
      const p = lerp(add(WRIST(s), [s * 0.1 * stagger, 0.35 * stagger, -0.2 * stagger]), down, splay);
      return { p: [p[0], p[1] + 0.2 * sin(splay * Math.PI), p[2]], q: euler([0, s * 25 * splay, 0]) };
    };
    const slide = s => ({ p: add(ANKLE(s), [s * 0.3 * splay, 0, -0.15 * splay]), q: euler([0, s * 18 * splay, 0]) });   // the hind legs skid outward
    return {
      hips: [k(0, 0.05, -0.1, 0.05, 0, 0, 0, -0.05, -0.05), k(0, 0.02, -0.1, -0.05, -0.1, -0.08, -0.1, -0.1, -0.1), k(0, -0.25, -0.1, -0.05, 0.1, 0.1, 0.1, 0.1, 0.1)],
      hipsQ: euler([k(0, -5, 2, 3, 6, 3, 2, -4, -4), 0, k(0, 0, 4, -3, 3, 5, 8, 18, 18)]),
      torsoQ: euler([k(0, -14, 5, 6, 34, 29, 38, 40, 40), k(0, 5, -6, 4, 0, 0, 0, 0, 0), k(0, -3, 7, -6, 4, 7, 11, 24, 24)]),
      headQ: euler([k(0, -26, 12, -10, 30, 22, 36, 36, 36), k(0, 10, -10, 8, 4, 6, 8, 12, 12), k(0, 6, -6, 5, 6, 8, 14, 22, 22)]),
      jaw: k(0, 12, -4, 10, -22, -14, -20, -22, -22), breath: k(1, 1.02, 1, 1.03, 0.72, 0.85, 0.62, 0.5, 0.5), throat: k(1, 1.15, 1, 1.15, 0.9, 0.95, 0.9, 0.85, 0.85),
      hands: { L: hand(1), R: hand(-1) }, elbow: { L: lerp([0.35, 0, -1], [1, 0, -0.7], out), R: lerp([-0.35, 0, -1], [-1, 0, -0.7], out) },
      feet: { L: slide(1), R: slide(-1) }, lie: smooth((t - 0.3) / 0.16), lids: track(t, [[0, 0], [0.04, 0], [0.08, 0.9], [0.2, 0], [0.5, 0], [0.58, 1], [0.66, 0], [0.8, 0], [0.88, 1], [1, 1]]),
      sway: (i, j) => [k(0, 30, -20, 12, -34, 14, -6, 0, 0) * (1 - 0.3 * j), k(0, -14, 14, -10, 8, -4, 0, 0, 0)], flare: 0,
    };
  } },
};

// The kit copies what `solve` returns for the first pose onto its joints, so the outline shells travel along as those joints' `geo`.
mech.write({ clips: CLIPS, solve: pose => ({ ...solve(pose), ...INKS }) });
if (process.argv.includes('--check')) {
  const body = ['torso', 'hips', 'gut', 'belly', 'head', 'jaw'];
  const skip = (joint, c) => joint === 'torso' && Math.abs(c[0]) > 0.6;   // the humps the arms grow from
  // The jaw's hinge sits in the neck.
  mech.report({ clips: CLIPS, solve, groups: {
    armR: [['foreArmR', 'handR'], [...body, 'thighR', 'footR'], { skip }], armL: [['foreArmL', 'handL'], [...body, 'thighL', 'footL'], { skip }],
    feet: [['footL', 'footR'], ['belly', 'hips']], jaw: [['jaw'], ['belly', 'torso'], { skip: (joint, c) => joint === 'torso' && c[1] > 1 }], head: [['head'], ['belly']],
  } });
}
