// Builds the low-poly 3D model of the Kaiju boss "Sereia do Capiroto" (id necromancer): purple sea siren with three bone horns,
// webbed ear fins, mouth tentacles, wild tentacle hair and a coiled serpent body with rows of glowing orbs.
// Usage: node tools/models/build-necromancer-model.mjs [--check]     (--check prints overlaps and the lowest point, per frame)
// Outputs:
//   - assets/models/necromancer.glb          (glTF 2.0: rigid node rig, clips idle / walking / attack / special / death)
//   - assets/models/necromancer-viewer.html  (viewer.html with the model embedded; opens straight from disk)
//
// About 4.3 units tall. "L" is her left (+X). Proportions are measured on the three-view reference sheet.
// The serpent body is a spline (`PATH`) sampled into BODY joints that hang straight from the root, so any pose of the path works.

import {
  add, sub, mul, dot, cross, len, norm, lerp, smooth, qmul, qinv, qrot, qaxis, euler, nlerp, qbasis, ID, SIDES, burst, track,
  solveLimb, addFlash, createMech,
} from './mech-kit.mjs';

const MATERIALS = {
  skin:       { color: 0x9a7ce4 },
  skinLight:  { color: 0xb498f8 },
  skinDark:   { color: 0x6a50b4 },
  face:       { color: 0x7440ae },
  faceLight:  { color: 0x9a68cc },
  faceDark:   { color: 0x3a1c6a },
  lip:        { color: 0xb034b4 },
  hair:       { color: 0x6a22a0 },
  hairLight:  { color: 0x7e2cb0 },
  hairDark:   { color: 0x3e1470 },
  rib:        { color: 0x9a28b4, emissive: 0x1c0424 },
  ribLight:   { color: 0xc04cd0, emissive: 0x1c0424 },
  web:        { color: 0x42c4c0, emissive: 0x1a7670 },
  webMid:     { color: 0x4a86c0, emissive: 0x123c60 },
  webIn:      { color: 0x5a4ab0, emissive: 0x1c1648 },
  bone:       { color: 0xdcc2aa },
  boneLight:  { color: 0xf0dcc8 },
  boneDark:   { color: 0xa47c70 },
  barnacle:   { color: 0xb296a4 },
  barnLight:  { color: 0xdcc4d0 },
  hole:       { color: 0x4a3038 },
  tentacle:   { color: 0xc8406e },
  tentLight:  { color: 0xe4688c },
  tentDark:   { color: 0x86264c },
  belly:      { color: 0x6c84cc },
  bellyDark:  { color: 0x5868b4 },
  scale:      { color: 0x7a38b4 },
  scaleDark:  { color: 0x5540ac },
  core:       { color: 0x160c30 },
  mouth:      { color: 0x1a0a1c },
  glow:       { color: 0xe02cf0, emissive: 0xb412cc },
  glowHot:    { color: 0xffc8ff, emissive: 0xf090ff },
  void:       { color: 0x2c0a4a, emissive: 0x1c0434 },
  outline:    { color: 0x0f0a18, unlit: true },
};
const LINE = 0.026;                      // outline thickness
const mech = createMech({
  name: 'necromancer', title: 'Sereia do Capiroto', materials: MATERIALS, outline: LINE,
});
const { node, part, chain } = mech;
const ROOT = 'necromancer';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
const clamp01 = t => Math.min(1, Math.max(0, t));
const wave = a => Math.sin(a * Math.PI * 2);
// Shortest rotation from unit vector a to unit vector b.
function qfrom(a, b) {
  const c = cross(a, b), d = dot(a, b);
  if (d < -0.9999) return qaxis(norm(cross(a, Math.abs(a[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0])), 180);
  const q = [...c, 1 + d], l = Math.hypot(...q);
  return q.map(v => v / l);
}
// Catmull-Rom spline through pts, 16 steps per span.
function spline(pts) {
  const fine = [], at = i => pts[i] || (i < 0 ? sub(mul(pts[0], 2), pts[1]) : sub(mul(pts.at(-1), 2), pts.at(-2)));
  for (let i = 0; i < pts.length - 1; i++) for (let k = 0; k < 16; k++) {
    const t = k / 16, [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    fine.push([0, 1, 2].map(j => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t ** 3)));
  }
  return [...fine, pts.at(-1)];
}
const along = (fine, m) => { const i = Math.min(fine.length - 2, Math.floor(m)); return lerp(fine[i], fine[i + 1], m - i); };
// Places on that spline that cut it into n equal lengths.
function marks(fine, n) {
  const run = [0];
  for (let i = 1; i < fine.length; i++) run.push(run[i - 1] + len(sub(fine[i], fine[i - 1])));
  let j = 0;
  return Array.from({ length: n + 1 }, (_, i) => {
    const s = run.at(-1) * i / n;
    while (j < fine.length - 2 && run[j + 1] < s) j++;
    return j + (s - run[j]) / (run[j + 1] - run[j]);
  });
}
const resample = (pts, n) => { const fine = spline(pts); return marks(fine, n).map(m => along(fine, m)); };
// Organic shapes. The kit outlines every solid separately, which draws a dark ring at each joint of a horn or a strand of hair.
// loft() makes one continuous surface through elliptical rings instead, outlined only at its silhouette. The kit has no call for
// free meshes, so they are kept here per joint and handed over as that joint's `geo` with the first pose (see solve): such a
// joint shows only these meshes, and what part() adds to it counts for the overlap check alone.
const SKIN = {};
const TONES = { skin: ['skinLight', 'skinDark'], face: ['faceLight', 'faceDark'], bone: ['boneLight', 'boneDark'], hair: ['hairLight', 'hairDark'], rib: ['ribLight', 'rib'], tentacle: ['tentLight', 'tentDark'] };
function face(n, mat, pts, nr) {
  if (!MATERIALS[mat]) throw new Error('no material ' + mat);
  const g = (SKIN[n] ||= {})[mat] ||= { pos: [], nrm: [], idx: [] }, base = g.pos.length / 3;
  for (const p of pts) { g.pos.push(...p); g.nrm.push(...nr); }
  for (let i = 2; i < pts.length; i++) g.idx.push(base, base + i - 1, base + i);
}
// rings: [[center, rx, ry?], ...]; x: direction of rx; end: close the last ring; lift: extra room under the outline; mat: one name or one per span.
function loft(n, origin, mat, rings, { sides = 8, x = [1, 0, 0], end = true, line = true, lift = 0, tone = true, solid = true } = {}) {
  const c = rings.map(g => sub(g[0], origin)), last = rings.length - 1;
  const frames = c.map((p, i) => { const t = norm(sub(c[Math.min(last, i + 1)], c[Math.max(0, i - 1)])), u = norm(sub(x, mul(t, dot(x, t)))); return { t, u, v: cross(t, u) }; });
  const ring = (i, grow, push = 0) => Array.from({ length: sides }, (_, k) => {
    const a = (k + 0.5) / sides * Math.PI * 2, { t, u, v } = frames[i], [, rx, ry = rx] = rings[i];
    return add(add(c[i], mul(t, push)), add(mul(u, Math.cos(a) * (rx + grow)), mul(v, Math.sin(a) * (ry + grow))));
  });
  const span = (a, b, mid, m, flip) => { for (let k = 0; k < sides; k++) {
    let q = [a[k], a[(k + 1) % sides], b[(k + 1) % sides], b[k]], nr = cross(sub(q[2], q[0]), sub(q[3], q[1]));
    if (len(nr) < 1e-10) continue;
    nr = norm(nr);
    if ((dot(nr, sub(mul(q.reduce(add), 0.25), mid)) < 0) !== flip) { nr = mul(nr, -1); q = q.reverse(); }
    face(n, !flip && tone && TONES[m] ? (nr[1] > 0.62 ? TONES[m][0] : nr[1] < -0.45 ? TONES[m][1] : m) : m, q, nr);
  } };
  for (let i = 0; i < last; i++) {
    const m = Array.isArray(mat) ? mat[Math.min(i, mat.length - 1)] : mat, mid = lerp(c[i], c[i + 1], 0.5);
    span(ring(i, 0), ring(i + 1, 0), mid, m, false);
    if (line) span(ring(i, LINE + lift), ring(i + 1, end && i === last - 1 ? LINE * 0.8 : LINE + lift, end && i === last - 1 ? LINE : 0), mid, 'outline', true);
    const size = g => (g[1] + (g[2] ?? g[1])) / 2;
    if (solid) part(n, origin).pipe('core', rings[i][0], rings[i + 1][0], size(rings[i]), size(rings[i + 1]), { sides: 6, line: false });
  }
  if (end) {
    const t = frames[last].t, m = Array.isArray(mat) ? mat.at(-1) : mat, cap = ring(last, 0);
    face(n, m, dot(cross(sub(cap[1], cap[0]), sub(cap[2], cap[1])), t) > 0 ? cap : cap.reverse(), t);
    if (line) { const h = ring(last, LINE * 0.8, LINE); face(n, 'outline', dot(cross(sub(h[1], h[0]), sub(h[2], h[1])), t) < 0 ? h : h.reverse(), mul(t, -1)); }
  }
}
// A horn, claw or rib: a round loft through pts with radii rs, smoothed to `steps` spans.
const horn = (n, origin, mat, pts, rs, { steps = 5, ...o } = {}) =>
  loft(n, origin, mat, resample(pts, steps).map((p, i) => { const k = i / steps * (rs.length - 1), j = Math.min(rs.length - 2, Math.floor(k)); return [p, rs[j] + (rs[j + 1] - rs[j]) * (k - j)]; }), { sides: 6, ...o });
// Webbed fin on joint n: rays [[root, bend, tip], ...] with a membrane between neighbours, scalloped at the rim.
function fin(n, origin, rays, { r = 0.05, dip = 0.74 } = {}) {
  const arcs = rays.map(a => resample(a, 4)), sheet = (mat, ...pts) => {
    const q = pts.map(p => sub(p, origin)), up = cross(sub(q[1], q[0]), sub(q[2], q[0]));
    if (len(up) < 1e-9) return;            // rays that share their root
    const nr = norm(up);
    face(n, mat, q, nr); face(n, mat, [...q].reverse(), mul(nr, -1));
  };
  arcs.forEach((a, i) => { const k = i === 0 ? 1.4 : 1; loft(n, origin, 'rib', a.map((p, j) => [p, [1, 0.95, 0.78, 0.5, 0.12][j] * r * k]), { sides: 6, solid: i % 2 === 0 }); });
  for (let i = 1; i < arcs.length; i++) {
    const a = arcs[i - 1], b = arcs[i], mid = j => lerp(a[j], b[j], 0.5), rim = lerp(mid(0), mid(4), dip);
    const quad = (mat, j, p, q) => { sheet(mat, a[j], a[j + 1], p); sheet(mat, a[j], p, q); sheet(mat, b[j + 1], b[j], p); sheet(mat, b[j], q, p); };
    const m = [mid(0), lerp(mid(0), rim, 0.36), lerp(mid(0), rim, 0.7), rim];
    quad('webIn', 0, m[1], m[0]); quad('webMid', 1, m[2], m[1]); quad('web', 2, m[3], m[2]);
    sheet('web', a[3], a[4], m[3]); sheet('web', b[4], b[3], m[3]);
    horn(n, origin, 'outline', [a[4], lerp(lerp(a[4], b[4], 0.5), rim, 1.05), b[4]], [0.012, 0.016, 0.012], { steps: 4, sides: 4, line: false, solid: false });
  }
}

// ---------------------------------------------------------------------------
// Rig. Joint positions are in model space at rest.
// ---------------------------------------------------------------------------
const HIPS = [0, 1.85, -0.12], TORSO = [0, 2.08, 0.04], NECK = [0, 2.86, 0.46], HEAD = [0, 3.28, 0.72], JAW = [0, 3.34, 0.95];
const UPPER = 0.84, FORE = 0.86;
const shoulder = s => [s * 0.6, 2.74, 0.26];

// The serpent body, seen from above a big S: from the hips it winds down her left side to the ground, bends round in front of her,
// runs back along her right side and bends the other way into the tail, whose fin stands at her right.
const PATH = [
  [0.06, 1.37, -0.31], [0.35, 1.08, -0.45], [0.78, 0.86, -0.25], [1.0, 0.69, 0.24], [0.92, 0.57, 0.8], [0.46, 0.5, 1.24], [-0.14, 0.47, 1.3], [-0.64, 0.44, 0.98],
  [-0.86, 0.42, 0.42], [-0.84, 0.41, -0.2], [-0.84, 0.4, -0.8], [-1.06, 0.39, -1.3], [-1.6, 0.42, -1.5], [-2.05, 0.8, -1.16],
];
const BODY = 28;                         // joints
const radius = s => track(s, [[0, 0.36], [0.07, 0.46], [0.15, 0.52], [0.3, 0.52], [0.45, 0.49], [0.6, 0.44], [0.75, 0.38], [0.86, 0.3], [0.94, 0.2], [1, 0.1]]);
let bodyMarks = null;                    // where each joint sits on the path: set by the resting pose
// Joints { p, q } of the body for one pose: +Z runs toward the tail, +Y is the belly side, which ends up on top on the ground.
function bodyFrames(hips, hipsQ, path) {
  const at = v => add(hips, qrot(hipsQ, v)), fine = spline([at([0, 0, 0]), at([0, -0.36, -0.13]), ...path]), pts = (bodyMarks ||= marks(fine, BODY)).map(m => along(fine, m));
  pts.forEach((p, i) => { p[1] = Math.max(p[1], radius(i / BODY) * 0.88 + 0.03); });
  const front = qrot(hipsQ, [0, 0, 1]);
  return pts.slice(0, -1).map((p, i) => {
    const z = norm(sub(pts[i + 1], p)), k = smooth(i / BODY / 0.3), ref = add(mul(front, 1 - k), [0, k, 0]);
    const y = norm(sub(ref, mul(z, dot(ref, z))));
    return { p, q: qbasis(cross(y, z), y, z) };
  });
}
const SPINES = { 0: [0.2, 1.15], 1: [1.15, 2.05], 2: [2.05, 2.85], 3: [2.85, 3.6] };   // glowing plates down her back: joint -> stretch of the body
const REST = bodyFrames(HIPS, ID, PATH), SEG = len(sub(REST[9].p, REST[8].p));

node(ROOT, null);
const bodies = REST.map((b, i) => { node('body' + i, ROOT, b.p); node('orbs' + i, 'body' + i); if (i in SPINES) node('spine' + i, 'body' + i); return 'body' + i; });
node('hips', ROOT, HIPS);
node('torso', 'hips', sub(TORSO, HIPS));
node('neck', 'torso', sub(NECK, TORSO));
node('head', 'neck', sub(HEAD, NECK));
node('jaw', 'head', sub(JAW, HEAD));
node('flesh', 'torso'); node('skull', 'head');
node('waist', 'hips');
node('dorsal', 'torso', sub([0, 2.85, 0.12], TORSO));
// A joint at model-space point p that hangs from body joint i; its geometry is drawn upright (its rest rotation undoes the body's).
const onBody = (id, i, p) => { node(id, 'body' + i, qrot(qinv(REST[i].q), sub(p, REST[i].p))); return qinv(REST[i].q); };
const HIPFIN = [1.2, 0.46, -0.05], TAILFIN = REST.at(-1).p, HIP_AT = REST.reduce((b, f, i) => (len(sub(f.p, HIPFIN)) < len(sub(REST[b].p, HIPFIN)) ? i : b), 0);
onBody('hipfin', HIP_AT, HIPFIN); onBody('tailfin', BODY - 1, TAILFIN); onBody('tailfin2', BODY - 1, TAILFIN);

const EYE = s => [s * 0.2, 3.56, 1.19], EAR = s => [s * 0.3, 3.46, 0.78], POD = s => [s * 0.66, 2.74, 0.2];
// Strands of hair and mouth tentacles: joints along a spline, and the radius at both ends. `s` mirrors them.
const HAIR = [
  [0.15, 0.03, [[0.1, 3.74, 0.62], [0.2, 3.93, 0.2], [0.3, 4.0, -0.2], [0.48, 3.88, -0.6], [0.74, 3.64, -0.9], [1.04, 3.6, -1.16], [1.28, 3.76, -1.36], [1.36, 3.98, -1.4]]],
  [0.2, 0.04, [[0.26, 3.56, 0.55], [0.56, 3.74, 0.1], [0.84, 3.7, -0.35], [1.1, 3.4, -0.85], [1.34, 3.2, -1.25], [1.56, 3.34, -1.62], [1.76, 3.44, -1.94], [1.9, 3.26, -2.18], [1.9, 3.0, -2.24]]],
  [0.2, 0.04, [[0.28, 3.34, 0.5], [0.6, 3.36, 0], [0.96, 3.2, -0.4], [1.28, 2.82, -0.86], [1.56, 2.58, -1.24], [1.84, 2.7, -1.64], [2.06, 2.78, -1.98], [2.2, 2.6, -2.22], [2.2, 2.34, -2.28]]],
  [0.15, 0.03, [[0.22, 3.18, 0.42], [0.46, 3.06, -0.18], [0.76, 2.86, -0.54], [0.98, 2.5, -0.82], [1.2, 2.28, -1.06], [1.44, 2.33, -1.28], [1.62, 2.18, -1.44], [1.64, 1.96, -1.48]]],
];
const TENT = [
  [0.062, 0.02, [[0.13, 3.34, 1.24], [0.16, 3.08, 1.3], [0.15, 2.84, 1.26], [0.17, 2.62, 1.32], [0.27, 2.5, 1.44]]],
  [0.062, 0.02, [[0.29, 3.36, 1.02], [0.33, 3.14, 1.08], [0.3, 2.92, 1.06], [0.33, 2.74, 1.12], [0.28, 2.66, 1.24]]],
];
const strands = [];
for (const [k, s] of SIDES) {
  mech.armJoints(k, sub(shoulder(s), TORSO), UPPER, FORE);
  node('fingers' + k, 'hand' + k, [0, -0.25, 0]);
  node('pod' + k, 'torso', sub(POD(s), TORSO));
  node('eye' + k, 'head', sub(EYE(s), HEAD));
  node('ear' + k, 'head', sub(EAR(s), HEAD));
  for (const [kind, list, joints] of [['hair', HAIR, 11], ['tent', TENT, 6]]) list.forEach(([r0, r1, pts], i) => {
    // The right side is a little lower and shorter, so the hair does not look stamped.
    const skew = kind === 'hair' && s < 0 ? [0.97, i % 2 ? 0.06 : -0.05] : [1, 0];
    const line = resample(pts.map(([x, y, z], j) => [s * x * skew[0], y + skew[1] * j / pts.length, z]), joints);
    const ids = chain(kind + k + i + '_', 'head', HEAD, line.slice(0, -1));
    strands.push({ kind, s, i, ids, line, r: j => r0 + (r1 - r0) * (j / joints) ** (kind === 'hair' ? 1.5 : 1) });
  });
}
node('flash', ROOT); node('charge', ROOT); node('vortex', ROOT); node('shock', ROOT);

// ---------------------------------------------------------------------------
// Geometry
// ---------------------------------------------------------------------------
const orb = (p, c, d, r) => {            // glowing bead sitting on a surface facing d
  p.pipe('glow', add(c, mul(d, -r * 0.4)), add(c, mul(d, r * 0.35)), r * 0.86, r, { sides: 7 });
  p.pipe('glow', add(c, mul(d, r * 0.35)), add(c, mul(d, r * 0.85)), r, r * 0.55, { sides: 7, line: false });
  p.pipe('glowHot', add(c, mul(d, r * 0.8)), add(c, mul(d, r * 0.95)), r * 0.42, r * 0.3, { sides: 6, line: false });
};
// The resting skin of the body: the point at u (0..BODY along it), angle a (degrees from the belly side toward +X) and height h
// over the surface. Every joint gets its slice of it, so the coils are smooth at rest however tight they turn.
const RINGS = (() => {
  const end = REST.at(-1), tip = add(end.p, qrot(end.q, [0, 0, SEG]));
  return [...REST, { p: tip, q: end.q }].map((b, i) => ({ p: b.p, q: i && i < BODY ? nlerp(REST[i - 1].q, b.q, 0.5) : b.q }));
})();
function skinAt(u, a, h = 0) {
  const i = Math.max(0, Math.min(BODY - 1, Math.floor(u))), k = u - i, A = RINGS[i], B = RINGS[i + 1], t = a * Math.PI / 180, r = radius(clamp01(u / BODY)) + h;
  const p = add(lerp(A.p, B.p, k), qrot(nlerp(A.q, B.q, Math.max(0, Math.min(1, k))), [Math.sin(t) * r, Math.cos(t) * r, 0]));
  p[1] = Math.max(p[1], 0.015);
  return p;
}
// A six-sided scale around (u, a) of a surface S, du by da in size, its tip (toward +u) standing a little proud. local: model space -> joint.
function tile(n, local, S, mat, u, a, du, da, h = 0.055) {
  const shape = [[-0.5, 0], [-0.2, 0.5], [0.2, 0.5], [0.5, 0], [0.2, -0.5], [-0.2, -0.5]];
  const ring = (k, lo, hi) => shape.map(([x, y]) => local(S(u + x * du * k, a + y * da * k, lo + (hi - lo) * (x + 0.5))));
  const low = ring(0.96, -0.005, 0.01), top = ring(0.78, h * 0.7, h * 1.15), c = mul(top.reduce(add), 1 / 6), inside = local(S(u, a, -0.3));
  const put = pts => {
    let nr = pts.reduce((v, p, i) => add(v, cross(sub(p, pts[0]), sub(pts[(i + 1) % pts.length], pts[0]))), [0, 0, 0]);
    if (len(nr) < 1e-9) return;
    nr = norm(nr);
    if (dot(nr, sub(pts[0], inside)) < 0) { nr = mul(nr, -1); pts = [...pts].reverse(); }
    face(n, mat, pts, nr);
  };
  put(top);
  low.forEach((p, i) => { const j = (i + 1) % 6; put([p, low[j], top[j], top[i]]); });
  return c;
}
function tubeOf(n, local, S, mat, u0, u1, h, flip) {
  const sides = 12, at = (u, k) => local(S(u, (k + 0.5) / sides * 360, h));
  for (let k = 0; k < sides; k++) {
    let q = [at(u0, k), at(u0, k + 1), at(u1, k + 1), at(u1, k)], nr = cross(sub(q[2], q[0]), sub(q[3], q[1]));
    if (len(nr) < 1e-9) continue;
    nr = norm(nr);
    if (dot(nr, sub(q[0], local(S((u0 + u1) / 2, 0, -radius((u0 + u1) / 2 / BODY))))) < 0 !== flip) { nr = mul(nr, -1); q = q.reverse(); }
    face(n, mat, q, nr);
  }
}
function buildBody() {
  for (let i = 0; i < BODY; i++) {
    const n = 'body' + i, r = radius(i / BODY), local = v => qrot(qinv(REST[i].q), sub(v, REST[i].p));
    part(n).pipe('core', [0, 0, 0], [0, 0, SEG], r * 0.9, radius((i + 1) / BODY) * 0.9, { sides: 10, line: false });     // for the overlap check only
    // Under the scales; near the hips, where the joints bend most, it reaches further so that no gap opens.
    if (i < 6) { tubeOf(n, local, skinAt, 'faceDark', Math.max(0, i - 0.8), i + 0.5, -0.015, false); tubeOf(n, local, skinAt, 'faceDark', i + 0.5, i + 1.8, -0.015, false); } else tubeOf(n, local, skinAt, 'core', i - 0.2, i + 1.2, 0, false);
    tubeOf(n, local, skinAt, 'outline', i, i + 1, 0.06 + LINE, true);
    const count = i > 22 ? 6 : 8, step = 360 / count;
    for (let c = 0; c < count; c++) {
      let a = (c + (i % 2) / 2) * step; if (a > 180) a -= 360;
      const side = Math.abs(a);
      if (skinAt(i + 0.5, a)[1] < 0.03) continue;                        // flat on the ground
      const mat = side < 40 ? (i % 2 ? 'belly' : 'bellyDark') : side < 88 ? 'scale' : i < 8 && side > 120 ? (c % 2 ? 'bellyDark' : 'scaleDark') : (i + c) % 3 ? 'scaleDark' : 'scale';
      tile(n, local, skinAt, mat, i + 0.5, a, 1.43, step);
    }
    // Two rows of orbs along the flanks: a big one, then small beads.
    const o = part('orbs' + i), size = 0.4 + 0.6 * Math.min(1, r / 0.5);
    const bead = (u, a, k, h) => {            // smaller on the inside of a bend, where the row is squeezed
      const p = local(skinAt(u, a, h)), room = len(sub(skinAt(u + 1, a, h), skinAt(u - 1, a, h))) / (2 * SEG);
      return [p, norm(sub(p, local(skinAt(u, a, h - 0.2)))), k * size * Math.min(1, 0.35 + 0.7 * room)];
    };
    if (i > 0 && i < BODY - 1) for (const s of [-60, 60]) {
      if (i % 2) orb(o, ...bead(i + 0.5, s, 0.14, 0.05));
      else for (const [x, z, k] of [[4, 0.3, 0.055], [-6, 0.75, 0.045]]) { const [c, e, w] = bead(i + z, s + x, k, 0.05); o.pipe('glow', c, add(c, mul(e, 0.06)), w, w * 0.5, { sides: 6, line: false }); }
    }
    if (SPINES[i]) {
      const [u0, u1] = SPINES[i], m = i ? 'glow' : 'rib', um = (u0 + u1) / 2, w = i ? 17 : 14, h = i ? 0.24 : 0.14;
      for (const [grow, flip] of [[0, false], [LINE, true]]) {
        const g = grow / 0.5 * 4, pts = [[u0 - g, 180], [um, 180 + w + g * 12], [u1 + g, 180], [um, 180 - w - g * 12]].map(([u, a]) => local(skinAt(u, a, 0.04 + grow))), top = local(skinAt(um, 180, h + grow * 1.6)), base = local(skinAt(um, 180, 0));
        pts.forEach((p, j) => {
          let q = [p, pts[(j + 1) % 4], top], nr = norm(cross(sub(q[1], q[0]), sub(q[2], q[0])));
          if (dot(nr, sub(mul(q.reduce(add), 1 / 3), base)) < 0 !== flip) { nr = mul(nr, -1); q = q.reverse(); }
          face('spine' + i, flip ? 'outline' : j % 3 === 0 && i ? 'glow' : m, q, nr);
        });
      }
      if (i) face('spine' + i, 'glowHot', [u0 + 0.5, um, u1 - 0.5].map((u, j) => local(skinAt(u, 180 + (j === 1 ? 3 : 0), j === 1 ? h + 0.012 : h * 0.62))), norm(sub(local(skinAt(um, 180, 1)), local(skinAt(um, 180, 0)))));
    }
  }
}
// Rings of the torso: [center, half width, half depth]; the armour sits on them.
const CHEST = [[[0, 1.92, -0.06], 0.33, 0.3], [[0, 2.18, 0.08], 0.32, 0.28], [[0, 2.48, 0.24], 0.44, 0.35], [[0, 2.72, 0.36], 0.5, 0.35], [[0, 2.88, 0.44], 0.28, 0.23]];
function buildTorso() {
  part('hips', HIPS).pipe('scaleDark', [0, 1.72, -0.18], [0, 2.1, 0.02], 0.42, 0.34, { sides: 10 });
  part('hips', HIPS).pipe('scaleDark', [0, 1.4, -0.24], [0, 1.76, -0.17], 0.43, 0.41, { sides: 10, line: false });      // shows when she rises off the coils
  for (const s of [1, -1]) {             // small fins at the waist
    fin('waist', HIPS, [[[s * 0.28, 2.1, -0.04], [s * 0.56, 1.94, -0.04], [s * 0.74, 1.58, -0.02]], [[s * 0.3, 1.94, -0.02], [s * 0.45, 1.76, 0], [s * 0.5, 1.5, 0.02]]], { r: 0.04, dip: 0.8 });
    loft('flesh', TORSO, 'skin', [[[s * 0.15, 2.7, 0.33], 0.22], [[s * 0.42, 2.77, 0.3], 0.21], [[s * 0.66, 2.73, 0.26], 0.16]], { sides: 8 });
  }
  loft('flesh', TORSO, ['skinDark', 'skin', 'skin', 'skin'], CHEST, { sides: 12, lift: 0.045 });
  // Chest armour growing out of the serpent body: broad belly plates down the middle, rows of scales on both flanks.
  const ring = t => { const k = t * (CHEST.length - 1), i = Math.min(CHEST.length - 2, Math.floor(k)), [a, b] = [CHEST[i], CHEST[i + 1]]; return [lerp(a[0], b[0], k - i), a[1] + (b[1] - a[1]) * (k - i), a[2] + (b[2] - a[2]) * (k - i), norm(sub(b[0], a[0]))]; };
  const S = (t, a, h) => { const [c, rx, rz, up] = ring(clamp01(t)), front = norm(cross([1, 0, 0], up)), g = a * Math.PI / 180; return add(c, add([Math.sin(g) * (rx + h), 0, 0], mul(front, Math.cos(g) * (rz + h)))); };
  for (let row = 0; row < 7; row++) tile('flesh', v => sub(v, TORSO), S, row % 2 ? 'bellyDark' : 'belly', 0.84 - row * 0.128, 0, -0.2, [46, 50, 56, 60, 60, 58, 54][row], 0.07);
  for (let row = 0; row < 6; row++) for (const s of [1, -1]) for (const [a, off, da, mat] of [[46, 0.5, 36, 'scale'], [79, 0, 38, 'scale'], [114, 0.5, 38, 'scaleDark'], [148, 0, 36, 'scaleDark']]) {
    const t = 0.8 - (row + off) * 0.135; if (t > 0.02) tile('flesh', v => sub(v, TORSO), S, mat, t, s * a, -0.2, da, 0.05);
  }
  const gem = (t, r0) => { const [c, , rz, up] = ring(t), d = norm(cross([1, 0, 0], up)); orb(part('torso', TORSO), add(c, mul(d, rz + 0.085)), d, r0); };
  gem(0.78, 0.095); gem(0.62, 0.055); gem(0.5, 0.045);
  // Dorsal fin: a spine standing off the back with a web spreading to both shoulder blades.
  const o = [0, 2.85, 0.12], spine = [[0, 2.96, 0.14], [0, 2.6, -0.34], [0, 2.08, -0.72]];
  for (const s of [1, -1]) fin('dorsal', o, [spine, [[s * 0.05, 2.88, 0.14], [s * 0.2, 2.62, -0.2], [s * 0.36, 2.32, -0.42]], [[s * 0.1, 2.9, 0.14], [s * 0.36, 2.8, -0.06], [s * 0.6, 2.58, -0.16]]], { r: 0.036, dip: 0.8 });
  loft('neck', NECK, ['skin', 'skin', 'face'], [[[0, 2.7, 0.38], 0.27, 0.23], [[0, 2.96, 0.56], 0.2, 0.19], [[0, 3.16, 0.7], 0.19, 0.19], [[0, 3.42, 0.86], 0.22, 0.2]], { sides: 8, end: false });
}
function buildHead() {
  const j = part('jaw', JAW), k0 = ['skull', HEAD];
  loft(...k0, 'face', [[[0, 3.56, 0.42], 0.14, 0.13], [[0, 3.6, 0.58], 0.29, 0.24], [[0, 3.58, 0.8], 0.345, 0.27], [[0, 3.55, 1.02], 0.345, 0.24], [[0, 3.49, 1.2], 0.29, 0.18], [[0, 3.44, 1.38], 0.22, 0.12], [[0, 3.43, 1.52], 0.12, 0.06]], { sides: 12 });
  for (const s of [1, -1]) {
    const d = eyeDir(s), at = m => add(EYE(s), mul(d, m));
    loft(...k0, ['face', 'face', 'mouth', 'mouth'], [[at(-0.2), 0.15], [at(-0.06), 0.19], [at(0.02), 0.172], [at(0.015), 0.15], [at(-0.03), 0.13]], { sides: 10, end: false });
    horn(...k0, 'face', [[s * 0.03, 3.6, 1.37], [s * 0.18, 3.7, 1.32], [s * 0.36, 3.8, 1.14], [s * 0.4, 3.8, 0.94]], [0.04, 0.058, 0.055, 0.02]);       // angry brow
    // Fangs under the lip.
    horn(...k0, 'bone', [[s * 0.075, 3.4, 1.47], [s * 0.075, 3.26, 1.48], [s * 0.07, 3.16, 1.44]], [0.048, 0.036, 0.006], { steps: 3 });
    horn(...k0, 'bone', [[s * 0.21, 3.38, 1.38], [s * 0.215, 3.22, 1.4], [s * 0.2, 3.08, 1.34]], [0.056, 0.044, 0.006], { steps: 3 });
    horn(...k0, 'bone', [[s * 0.24, 3.72, 0.84], [s * 0.42, 3.8, 0.68], [s * 0.56, 3.98, 0.5], [s * 0.63, 4.22, 0.3]], [0.125, 0.11, 0.075, 0.01], { steps: 6, sides: 7 });
    horn(...k0, 'hair', [[s * 0.13, 3.74, 0.8], [s * 0.2, 3.94, 0.66], [s * 0.22, 4.04, 0.5]], [0.085, 0.06, 0.02], { steps: 3 });          // tufts between the horns
  }
  horn(...k0, 'bone', [[0, 3.72, 1.06], [0, 3.94, 0.93], [0, 4.2, 0.74], [0, 4.44, 0.48]], [0.13, 0.125, 0.08, 0.01], { steps: 6, sides: 7 });
  horn(...k0, 'faceLight', [[0, 3.78, 1.06], [0, 3.68, 1.26], [0, 3.52, 1.46]], [0.05, 0.045, 0.03], { steps: 3 });                          // nose ridge
  // Frowning upper lip, all the way round the snout.
  horn(...k0, 'lip', [[-0.33, 3.32, 0.84], [-0.35, 3.29, 1.08], [-0.26, 3.35, 1.34], [0, 3.43, 1.52], [0.26, 3.35, 1.34], [0.35, 3.29, 1.08], [0.33, 3.32, 0.84]], [0.02, 0.05, 0.06, 0.066, 0.06, 0.05, 0.02], { steps: 12 });
  part('head', HEAD).box('mouth', [0, 3.33, 1.14], [0.42, 0.1, 0.5], { bev: 0.02, line: false });
  j.slab('faceDark', 'x', [[0.9, 3.34], [0.88, 3.22], [1.1, 3.16], [1.3, 3.2], [1.33, 3.25], [1.1, 3.3]], -0.2, 0.2, { bev: 0.05 });
  // Hair cap and the locks that fall down the nape.
  loft(...k0, 'hair', [[[0, 3.84, 0.86], 0.14, 0.08], [[0, 3.8, 0.6], 0.3, 0.16], [[0, 3.58, 0.4], 0.32, 0.2], [[0, 3.3, 0.3], 0.24, 0.16]], { sides: 10 });
  for (const [x, y, z, w] of [[0, 3.08, 0.02, 0.13], [0.22, 3.02, 0.06, 0.14], [-0.22, 3.04, 0.06, 0.14], [0.42, 3.14, 0.16, 0.12], [-0.42, 3.14, 0.16, 0.12]]) {
    horn(...k0, 'hair', [[x * 0.4, 3.88, 0.6], [x * 0.9, 3.64, 0.24], [x * 1.1, 3.32, 0.08], [x * 1.25, y, z]], [w * 0.7, w, w * 0.85, 0.03], { sides: 7 });
  }
  for (const [k, s] of SIDES) {
    const e = part('eye' + k, EYE(s)), d = eyeDir(s), out = m => add(EYE(s), mul(d, m)), o = { sides: 10, line: false };
    e.pipe('glow', out(-0.03), out(0.035), 0.136, 0.128, o);
    e.pipe('glow', out(0.035), out(0.08), 0.128, 0.08, o);
    e.pipe('glowHot', out(0.06), out(0.085), 0.068, 0.045, { sides: 8, line: false });
    fin('ear' + k, EAR(s), [
      [[s * 0.3, 3.58, 0.8], [s * 0.7, 3.72, 0.42], [s * 1.2, 3.84, -0.08]],
      [[s * 0.32, 3.46, 0.8], [s * 0.66, 3.45, 0.5], [s * 1.0, 3.42, 0.16]],
      [[s * 0.31, 3.36, 0.84], [s * 0.54, 3.24, 0.62], [s * 0.78, 3.04, 0.38]],
    ], { r: 0.045, dip: 0.8 });
  }
}
const eyeDir = s => norm([s * 0.46, 0.08, 0.88]);
function buildStrands() {
  for (const { kind, ids, line, r } of strands) ids.forEach((id, j) => {
    const a = line[j], b = line[j + 1], last = j === ids.length - 1;
    loft(id, a, kind === 'hair' ? 'hair' : 'tentacle', [[lerp(a, b, j ? -0.12 : 0), r(j)], [last ? b : lerp(a, b, 1.04), last ? 0.01 : r(j + 1)]], { sides: kind === 'hair' ? 8 : 6, end: last, x: [0.6, 0, 0.8] });
  });
}
function buildArms() {
  for (const [k, s] of SIDES) {
    const O = [0, 0, 0], g = 'fingers' + k, limb = (n, ...rings) => loft(n, O, 'skin', rings.map(([y, a, b]) => [[0, y, 0], a, b]));
    limb('upperArm' + k, [0.1, 0.13], [0, 0.18], [-0.2, 0.19], [-0.5, 0.15], [-UPPER, 0.12]);
    limb('foreArm' + k, [0.1, 0.08], [0.02, 0.125], [-0.2, 0.155], [-0.55, 0.125], [-FORE, 0.1]);
    limb('hand' + k, [0.06, 0.1, 0.09], [-0.14, 0.17, 0.095], [-0.29, 0.2, 0.08]);
    for (const x of [-0.14, 0.01, 0.15]) {
      const y = x === 0.01 ? -0.04 : 0;
      loft(g, O, 'skin', [[[x, 0.07, 0], 0.07], [[x * 1.3, -0.06 + y, 0.05], 0.08], [[x * 1.55, -0.18 + y, 0.05], 0.07]], { sides: 7 });
      horn(g, O, 'bone', [[x * 1.52, -0.14 + y, 0.05], [x * 1.8, -0.32 + y, 0.03], [x * 1.75, -0.48 + y, -0.08]], [0.058, 0.056, 0.008], { steps: 4 });
    }
    loft('hand' + k, O, 'skin', [[[-s * 0.1, -0.06, -0.02], 0.07], [[-s * 0.22, -0.16, 0], 0.076], [[-s * 0.3, -0.26, -0.02], 0.062]], { sides: 7 });
    horn('hand' + k, O, 'bone', [[-s * 0.29, -0.23, -0.02], [-s * 0.34, -0.38, -0.03], [-s * 0.28, -0.52, -0.12]], [0.052, 0.05, 0.008], { steps: 4 });
    // Barnacles on the shoulder.
    const b = part('pod' + k, POD(s)), c = [s * 0.58, 2.66, 0.2];
    for (const [x, y, z, r] of [[0.5, 2.94, 0.34, 0.1], [0.66, 3.0, 0.16, 0.115], [0.5, 2.92, 0.08, 0.105], [0.78, 2.86, 0.34, 0.11], [0.84, 2.88, 0.08, 0.12], [0.68, 2.86, -0.08, 0.12], [0.9, 2.68, 0.24, 0.105], [0.86, 2.66, -0.04, 0.105]]) {
      const at = [s * x, y, z], d = norm(sub(at, c));
      b.pipe('barnacle', add(at, mul(d, -r)), at, r * 0.75, r * 1.05, { sides: 6 });
      b.pipe('barnLight', at, add(at, mul(d, r * 0.75)), r * 1.05, r * 0.6, { sides: 6 });
      b.pipe('hole', add(at, mul(d, r * 0.7)), add(at, mul(d, r * 0.79)), r * 0.34, r * 0.3, { sides: 6, line: false });
    }
  }
}
function buildFins() {
  const B = TAILFIN, t = (x, y, z) => add(B, [x, y, z]);
  loft('tailfin', B, 'rib', [[t(0.12, -0.12, -0.08), 0.12], [t(0, 0, 0), 0.15], [t(-0.09, 0.14, -0.08), 0.12], [t(-0.12, 0.24, -0.14), 0.05]], { sides: 7 });   // the rays grow out of this
  // Tail fin: a fan of six rays, leaning back so that it reads from the front and from the side.
  const ray = (tip, bow = [0, 0, 0]) => [[...B], add(lerp(B, tip, 0.5), bow), tip];
  const C = ray([-1.82, 2.2, -2.3], [-0.16, 0.1, 0]);
  fin('tailfin', B, [C, ray([-1.6, 1.72, -1.7], [-0.12, 0.04, 0]), ray([-1.62, 1.22, -1.32], [-0.08, 0, 0])], { r: 0.06, dip: 0.82 });
  fin('tailfin2', B, [C, ray([-2.84, 1.62, -2.6], [0.02, 0.1, 0]), ray([-2.86, 0.72, -2.3], [0, 0.08, 0]), ray([-2.3, 0.16, -1.86], [0, 0.04, 0])], { r: 0.06, dip: 0.8 });
  const H = HIPFIN;
  fin('hipfin', H, [
    [[1.14, 0.62, -0.02], [1.6, 1.0, -0.2], [2.3, 0.86, -0.5]],
    [[1.2, 0.46, -0.05], [1.62, 0.58, -0.24], [2.14, 0.42, -0.48]],
    [[1.16, 0.28, -0.05], [1.46, 0.26, -0.2], [1.74, 0.07, -0.36]],
  ], { r: 0.055, dip: 0.76 });
}
function buildMagic() {
  const swirl = (p, mat, pts, rs) => pts.slice(1).forEach((b, i) => p.pipe(mat, pts[i], b, rs[i], rs[i + 1], { sides: 5, line: false }));
  addFlash(part('flash'), 1.1);
  const ball = part('charge'), v = part('vortex'), w = part('shock'), bare = { sides: 8, line: false };
  for (const d of [[1, 0, 0], [0, 1, 0], [0, 0, 1], [-1, 0, 0], [0, -1, 0], [0, 0, -1]]) {
    ball.pipe('glowHot', [0, 0, 0], mul(d, 0.17), 0.17, 0.07, bare);
    ball.pipe('glow', mul(d, 0.1), mul(d, 0.36), 0.11, 0.01, bare);
  }
  for (const d of [1, -1]) v.pipe('void', [0, 0, 0], [0, d * 0.2, 0], 0.3, 0.12, { sides: 10, line: false });
  for (let a = 0; a < 5; a++) {          // spiral arms, turning in the plane of the ground
    const at = (r, th, y) => { const g = (a / 5 + th) * Math.PI * 2; return [Math.cos(g) * r, y, Math.sin(g) * r]; };
    swirl(v, 'glow', [at(0.26, 0, 0.02), at(0.46, 0.1, 0.03), at(0.62, 0.22, 0), at(0.7, 0.35, -0.03)], [0.09, 0.08, 0.055, 0.01]);
    swirl(v, 'glowHot', [at(0.2, 0.08, 0), at(0.32, 0.18, 0), at(0.4, 0.3, 0)], [0.05, 0.04, 0.008]);
  }
  for (let a = 0; a < 14; a++) {         // shock ring on the ground
    const g = a / 14 * Math.PI * 2, at = (r, y, o = 0) => [Math.cos(g + o) * r, y, Math.sin(g + o) * r];
    w.pipe('glow', at(0.8, 0.05), at(1.0, 0.26 + (a % 2) * 0.14, 0.1), 0.1, 0.01, { sides: 5, line: false });
    w.pipe('glowHot', at(0.78, 0.03, -0.24), at(0.78, 0.03, 0.24), 0.035, 0.035, { sides: 5, line: false });
  }
}
buildBody(); buildTorso(); buildHead(); buildStrands(); buildArms(); buildFins(); buildMagic();

// ---------------------------------------------------------------------------
// Pose solving
// pose: { hips: offset, hipsQ, torso, neck, head: rotations in model space, path: body spline, hands: { L, R: { p, q } } relative to
//   the resting torso (or in model space with `loose`), elbow(s), curl: { L, R } finger degrees, hair, tent: (j 0..1, strand) =>
//   [x, y, z] degrees, limp: 0..1 how far strands hang down, jaw, eyes, orbs(i), ears, dorsal, tail, hipfin: degrees or rotations,
//   flash, charge, vortex, shock: { p, s, spin } }
// ---------------------------------------------------------------------------
const RESTHAND = {
  L: { p: sub([1.18, 1.92, 0.44], TORSO), q: handQ([0.3, -0.82, 0.42], [0.25, 0.5, 0.9]) },
  R: { p: sub([-1.16, 1.98, 1.08], TORSO), q: handQ([-0.3, -0.82, 0.42], [-0.25, 0.5, 0.9]) },
};
// Hand rotation: fingers along `dir`, back of the hand toward `back`.
function handQ(dir, back) {
  const y = mul(norm(dir), -1), x = norm(cross(y, back));
  return qbasis(x, y, cross(x, y));
}
const reach = (from, to, max) => { const d = sub(to, from), l = len(d); return l <= max ? to : add(from, mul(d, max / l)); };
function trunk(pose) {
  const hips = { p: add(HIPS, pose.hips), q: pose.hipsQ }, torso = { p: add(hips.p, qrot(hips.q, sub(TORSO, HIPS))), q: pose.torso };
  const neck = { p: add(torso.p, qrot(torso.q, sub(NECK, TORSO))), q: pose.neck }, head = { p: add(neck.p, qrot(neck.q, sub(HEAD, NECK))), q: pose.head };
  return { hips, torso, neck, head };
}
function solve(pose) {
  const out = {}, { hips, torso, neck, head } = trunk(pose), body = bodyFrames(hips.p, hips.q, pose.path);
  body.forEach((b, i) => { out['body' + i] = { t: b.p, q: b.q }; out['orbs' + i] = { s: pose.orbs(i) }; });
  out.hips = { t: hips.p, q: hips.q };
  out.torso = { q: qmul(qinv(hips.q), torso.q) };
  out.neck = { q: qmul(qinv(torso.q), neck.q) };
  out.head = { q: qmul(qinv(neck.q), head.q) };
  out.jaw = { q: euler([pose.jaw, 0, 0]) };
  out.dorsal = { q: euler([pose.dorsal, 0, 0]) };
  // The fins keep upright, but follow the piece of body they sit on part of the way.
  const upright = (i, follow) => qmul(qinv(body[i].q), nlerp(ID, qmul(body[i].q, qinv(REST[i].q)), follow)), undo = upright(BODY - 1, 0.5);
  out.hipfin = { q: qmul(upright(HIP_AT, 0.2), pose.hipfin) };
  out.tailfin = { q: qmul(undo, pose.tail[0]) }; out.tailfin2 = { q: qmul(undo, pose.tail[1]) };
  const at = {}, bones = [];                // bones: arm capsules [from, to, radius] the hair slides off
  for (const [k, s] of SIDES) {
    const from = add(torso.p, qrot(torso.q, sub(shoulder(s), TORSO))), h = pose.hands[k];
    const free = pose.loose ? h : { p: add(torso.p, qrot(torso.q, h.p)), q: qmul(torso.q, h.q) };
    const target = { p: reach(from, free.p, UPPER + FORE - 0.01), q: free.q };
    solveLimb(out, ['upperArm' + k, 'foreArm' + k, 'hand' + k], torso.q, from, target, UPPER, FORE, qrot(torso.q, pose.elbow(s)));
    at[k] = target;
    const elbow = add(from, qrot(qmul(torso.q, out['upperArm' + k].q), [0, -UPPER, 0]));
    bones.push([from, elbow, 0.19], [elbow, target.p, 0.16], [target.p, add(target.p, qrot(target.q, [0, -0.3, 0])), 0.16]);
    out['fingers' + k] = { q: euler([pose.curl[k], 0, 0]) };
    const down = qrot(out['upperArm' + k].q, [0, -1, 0]);
    out['pod' + k] = { q: nlerp(ID, qfrom(POD_DOWN[k] ||= down, down), 0.45) };
    out['eye' + k] = { s: pose.eyes };
    out['ear' + k] = { q: euler([0, s * pose.ears - (s < 0 ? 50 * (pose.fold || 0) : 0), s * pose.ears * 0.4]) };
  }
  // What strands may not sink into: the floor and, when she lies down, the coils.
  const floor = ([x, , z]) => !pose.drape ? 0 : body.reduce((y, b, i) => {
    const r = radius(i / BODY) + 0.13, d = Math.hypot(x - b.p[0], z - b.p[2]);
    return d < r ? Math.max(y, b.p[1] + Math.sqrt(r * r - d * d)) : y;
  }, 0);
  if (pose.drape) bones.push([torso.p, neck.p, 0.42]);
  for (const st of strands) {
    const { ids, line, kind, r } = st, n = ids.length, move = pose[kind];
    let p = add(head.p, qrot(head.q, sub(line[0], HEAD))), up = head.q;
    ids.forEach((id, j) => {
      const k = j / n, was = pose.past ? trunk(pose.past(k * (kind === 'hair' ? 0.16 : 0.08))).head.q : head.q;
      const rest = sub(line[j + 1], line[j]), l = len(rest), limp = pose.limp * (kind === 'hair' ? Math.min(1, 0.35 + k * 1.4) : 1);
      const turned = qmul(was, euler(move(k, st).map((v, a) => (a ? st.s * v : v)))), d0 = norm(qrot(turned, rest));
      let d = norm(add(mul(d0, 1 - limp), [0, -limp, 0]));
      if (kind === 'hair' && j > 1) for (const [a, b, thick] of bones) {
        const e = add(p, mul(d, l)), ab = sub(b, a), c = add(a, mul(ab, clamp01(dot(sub(e, a), ab) / dot(ab, ab)))), off = sub(e, c), gap = thick + r(j + 1) + 0.03 - len(off);
        if (gap > 0) d = norm(sub(add(e, mul(norm(off), gap)), p));
      }
      const low = floor(add(p, mul(d, l))) + r(j + 1) + 0.03 - p[1];
      if (d[1] * l < low) {
        const y = Math.max(-1, Math.min(0.95, low / l)), flatD = Math.hypot(d[0], d[2]) > 0.05 ? [d[0], 0, d[2]] : [d0[0], 0, d0[2]];
        d = add(mul(norm(flatD), Math.sqrt(1 - y * y)), [0, y, 0]);
      }
      const q = qmul(qfrom(d0, d), turned);
      out[id] = { q: qmul(qinv(up), q) };
      p = add(p, qrot(q, rest)); up = q;
    });
  }
  const palm = add(at.R.p, qrot(at.R.q, [0, -0.42, -0.24]));
  out.charge = { t: palm, q: euler([pose.charge * 200, pose.charge * 300, 0]), s: pose.charge };
  out.flash = { t: palm, q: ID, s: pose.flash };
  out.vortex = { t: pose.vortex.p, q: qmul(euler([pose.vortex.tilt, 0, 0]), euler([0, pose.vortex.spin, 0])), s: pose.vortex.s };
  out.shock = { t: [0.1, 0.04, 2.2], q: euler([0, pose.shock * 60, 0]), s: pose.shock };
  for (const [n, geo] of Object.entries(SKIN)) (out[n] ||= {}).geo = geo;
  return out;
}
const POD_DOWN = {};

// ---------------------------------------------------------------------------
// Clips
// ---------------------------------------------------------------------------
// A ripple that is zero at t = 0, so every looping clip starts on the reference pose.
const sway = (t, lag, n = 1) => wave(n * t - lag) + wave(lag);
const hairWave = (t, a, n = 1) => (k, { i, s }) => {
  const lag = k * 0.75 + i * 0.21 + (s > 0 ? 0 : 0.13), g = a * (0.25 + k * 0.75);
  return [g * sway(t, lag, n), g * 0.8 * sway(t, lag + 0.2, n), g * 0.6 * sway(t, lag + 0.4, n)];
};
const tentWave = (t, a, n = 1) => (k, { i, s }) => {
  const lag = k * 0.55 + i * 0.35 + (s > 0 ? 0 : 0.27), g = a * (0.3 + k * 0.9);
  return [g * sway(t, lag, n), 0, g * 0.7 * sway(t, lag + 0.25, n)];
};
// The coils' path pushed sideways by a wave of size `a` that runs from the hips to the tail.
function slither(t, a, { lift = 0, ramp = 1.1, waves = 1.5, zero = false } = {}) {
  const full = [HIPS, ...PATH, sub(mul(PATH.at(-1), 2), PATH.at(-2))];
  return PATH.map((p, i) => {
    const k = (i + 1) / PATH.length, d = sub(full[i + 2], full[i]), side = norm([d[2], 0, -d[0]]), g = a * Math.min(1, k * ramp);
    const w = zero ? sway(t, k * waves) : wave(t - k * waves);
    return add(p, [side[0] * w * g, lift * Math.max(0, wave(t - k * waves + 0.25)) * Math.min(1, k * 2), side[2] * w * g]);
  });
}
const BASE = {
  hips: [0, 0, 0], hipsQ: ID, torso: ID, neck: ID, head: ID, path: PATH, hands: RESTHAND, elbow: s => [s * 0.12, -0.35, -1],
  curl: { L: 0, R: 0 }, limp: 0, jaw: 0, eyes: 1, orbs: () => 1, ears: 0, dorsal: 0, tail: [ID, ID], hipfin: ID,
  hair: () => [0, 0, 0], tent: () => [0, 0, 0], flash: 0, charge: 0, vortex: { p: [0, 3.9, 0.9], s: 0, spin: 0, tilt: 60 }, shock: 0,
};
const shift = (h, p, q = ID) => ({ p: add(h.p, p), q: qmul(q, h.q) });

function idle(t) {
  const b = sway(t, 0), slow = sway(t, 0.12);
  return {
    ...BASE, hips: [0.02 * slow, 0.025 * b, 0],
    torso: euler([1.6 * b, 1.5 * slow, 1.2 * slow]), neck: euler([0.6 * b, 2 * slow, 0]), head: euler([-1.4 * b, 3.5 * slow, -1.2 * slow]),
    path: slither(t, 0.045, { zero: true }),
    hands: { L: shift(RESTHAND.L, [0.02 * slow, 0.05 * sway(t, 0.15), 0.02 * b]), R: shift(RESTHAND.R, [0.02 * slow, 0.05 * sway(t, 0.3), 0.03 * b]) },
    curl: { L: 9 * sway(t, 0.2), R: 9 * sway(t, 0.45) }, jaw: 2.5 + 2.5 * b,
    orbs: i => 1 + 0.035 * sway(t, i * 0.09), eyes: 1 + 0.05 * b, ears: 4 * sway(t, 0.1), dorsal: 3 * b,
    tail: [euler([0, 5 * sway(t, 0.6), 4 * sway(t, 0.7)]), euler([0, 6 * sway(t, 0.65), -3 * sway(t, 0.75)])], hipfin: euler([0, 0, 6 * sway(t, 0.4)]),
    hair: hairWave(t, 9), tent: tentWave(t, 11),
  };
}
// Slither: the wave runs down the coils while the torso leans into each stroke, surging forward twice per loop.
function walking(t) {
  const w = wave(t), c = wave(t + 0.25), surge = wave(2 * t);
  return {
    ...BASE, hips: [0.13 * w, 0.03 - 0.05 * wave(2 * t + 0.25), 0.06 + 0.07 * surge],
    hipsQ: euler([4, 9 * c, -4 * w]), torso: euler([8 + 3 * surge, -11 * c, -7 * w]), neck: euler([3 + 2 * surge, -5 * c, -3 * w]), head: euler([-1 - 2 * surge, 3 * c, 3 * w]),
    path: slither(t, 0.31, { lift: 0.1, ramp: 1.4 }),
    hands: {
      L: shift(RESTHAND.L, [0.08, 0.14 + 0.1 * c, 0.24 * c], euler([-14 - 14 * c, 0, 8])),
      R: shift(RESTHAND.R, [-0.08, 0.14 - 0.1 * c, -0.1 - 0.24 * c], euler([-14 + 14 * c, 0, -8])),
    },
    curl: { L: 10 * c, R: -10 * c }, jaw: 5 + 4 * surge,
    orbs: i => 1 + 0.1 * Math.max(0, wave(t - i * 0.075)), ears: 6 * wave(2 * t - 0.15), dorsal: 5 * wave(2 * t - 0.1),
    tail: [euler([0, 14 * wave(t - 0.2), 6 * wave(t - 0.3)]), euler([0, 18 * wave(t - 0.25), 8 * wave(t - 0.35)])], hipfin: euler([0, 10 * wave(t - 0.1), 5 + 9 * wave(t - 0.2)]),
    hair: (k, st) => { const lag = k * 0.8 + st.i * 0.17 + (st.s > 0 ? 0 : 0.5), g = 5 + 13 * k; return [-4 + g * 0.8 * wave(t - lag), st.s * g * wave(t - k * 0.8), g * 0.5 * wave(t - lag + 0.2)]; },
    tent: (k, st) => [10 + 9 * wave(2 * t - k * 0.5 - st.i * 0.2), 0, st.s * 12 * wave(t - k * 0.5)],
  };
}
// Ranged cast: coils back with the ball growing in her right hand, hurls it at t = 0.5, then follows through.
function attack(t) {
  const K = (...v) => track(t, [0, 0.16, 0.38, 0.5, 0.62, 0.78, 1].map((k, i) => [k, v[i], i === 3 ? 'fall' : '']));
  const back = K(0, 0.55, 1, 0, 0, 0, 0), out = K(0, 0, 0, 1, 1, 0.45, 0), after = K(0, 0, 0, 0, 1, 0.5, 0);
  const rel = p => sub(p, TORSO), R = RESTHAND.R, L = RESTHAND.L;
  const Rp = track(t, [[0, R.p], [0.16, rel([-1.5, 2.6, 0.6])], [0.38, rel([-1.66, 3.42, 0.4])], [0.45, rel([-1.05, 3.72, 0.7])], [0.5, rel([-0.5, 3.3, 1.72])], [0.62, rel([-0.12, 2.5, 1.7])], [0.8, rel([-0.86, 2.02, 1.3])], [1, R.p]]);
  const palmBack = handQ([-0.25, 0.7, -0.55], [-0.2, -0.5, -0.8]), palmOut = handQ([0.1, 0.2, 1], [0, 1, -0.2]), palmDown = handQ([0.25, -0.7, 0.7], [0, 0.6, 0.7]);
  const Rq = t < 0.38 ? nlerp(R.q, palmBack, smooth(t / 0.34)) : t < 0.5 ? nlerp(palmBack, palmOut, smooth((t - 0.38) / 0.12)) : t < 0.66 ? nlerp(palmOut, palmDown, smooth((t - 0.5) / 0.16)) : nlerp(palmDown, R.q, smooth((t - 0.66) / 0.34));
  const Lp = track(t, [[0, L.p], [0.38, rel([1.3, 2.3, 1.4])], [0.52, rel([1.3, 2.2, 0.1])], [0.66, rel([1.42, 2.1, -0.14])], [1, L.p]]);
  return {
    ...BASE, hips: [0.1 * back - 0.05 * out, -0.1 * back + 0.05 * out - 0.1 * after, -0.22 * back + 0.26 * out],
    hipsQ: euler([-6 * back + 8 * out, -14 * back + 12 * out, 0]), torso: euler([-13 * back + 20 * out + 7 * after, -32 * back + 26 * out, 5 * back - 4 * out]),
    neck: euler([-7 * back + 9 * out, -18 * back + 12 * out, 0]), head: euler([-12 * back + 3 * out + 6 * after, -3 * back + 3 * out, -5 * back]),
    path: slither(t, 0.1 * Math.sin(Math.PI * t)).map((p, i) => (i < 3 ? add(p, [0, 0.03 * back, (-0.08 * back + 0.1 * out) * (1 - i / 3)]) : p)),
    hands: { R: { p: Rp, q: Rq }, L: { p: Lp, q: nlerp(L.q, handQ([0.3, -0.1, 1], [0.1, 1, 0.1]), back) } },
    elbow: s => (s < 0 ? norm(lerp([-0.75, -0.25, -1], [-1, 0.1, -0.35], Math.max(back, out))) : [0.9, -0.4, -0.8]),
    curl: { R: -26 * back + 14 * out, L: -14 * back + 20 * after }, jaw: 4 * back + 30 * out - 6 * after, eyes: 1 + 0.3 * back + 0.35 * burst(t, 0.5, 9),
    orbs: i => 1 + 0.16 * back + 0.2 * burst(t, 0.5 + 0 * i, 9), ears: -14 * back + 16 * out, dorsal: 14 * back - 8 * out,
    tail: [euler([0, -16 * back + 16 * out, 0]), euler([0, -20 * back + 20 * out, 8 * back])], hipfin: euler([0, 0, 18 * back + 5 * out]),
    hair: (k, st) => { const a = hairWave(t, 8)(k, st); return add(a, [k * (22 * back - 14 * out), 0, -10 * back * k]); },
    tent: (k, st) => add(tentWave(t, 9, 2)(k, st), [-(18 * back) * k - 46 * out * k - 8 * out, 0, 10 * out * (0.4 + k)]),
    charge: t < 0.5 ? smooth((t - 0.08) / 0.3) * (1 + 0.1 * wave(t * 12)) : 0, flash: burst(t, 0.5, 14),
  };
}
// Abyssal vortex: rises off her coils with both arms up while it grows between the hands, then tears it down to the ground (t = 0.66).
function special(t) {
  const K = (...v) => track(t, [0, 0.12, 0.38, 0.54, 0.66, 0.78, 1].map((k, i) => [k, v[i], i === 4 ? 'fall' : '']));
  const dip = K(0, 1, 0, 0, 0, 0, 0), up = K(0, 0, 1, 1.08, 0, 0, 0), slam = K(0, 0, 0, 0, 1, 0.9, 0), shake = up * 0.7 * wave(t * 15);
  const rel = p => sub(p, TORSO), hands = {};
  for (const [k, s] of SIDES) {
    const r = RESTHAND[k], high = handQ([s * -0.3, 0.9, 0.3], [0, 0.2, -1]), low = handQ([s * 0.2, -0.8, 0.6], [0, 0.6, 0.8]);
    hands[k] = {
      p: track(t, [[0, r.p], [0.12, rel([s * 1.1, 2.0, 1.05])], [0.25, rel([s * 1.62, 2.8, 0.55])], [0.38, rel([s * 1.02, 4.04, 0.3])], [0.54, rel([s * 0.96, 4.1, 0.22])], [0.6, rel([s * 0.95, 3.5, 1.25])], [0.66, rel([s * 0.78, 2.3, 1.62])], [0.78, rel([s * 0.82, 2.28, 1.55])], [0.9, rel([s * 1.15, 2.1, 1.0])], [1, r.p]]),
      q: t < 0.54 ? nlerp(r.q, high, smooth((t - 0.1) / 0.26)) : t < 0.8 ? nlerp(high, low, smooth((t - 0.54) / 0.12)) : nlerp(low, r.q, smooth((t - 0.8) / 0.2)),
    };
  }
  const drop = clamp01((t - 0.54) / 0.12) ** 2, grown = smooth((t - 0.2) / 0.28);
  return {
    ...BASE, hips: [0.012 * shake, -0.18 * dip + 0.4 * up - 0.24 * slam, -0.05 * dip - 0.02 * up + 0.2 * slam],
    hipsQ: euler([5 * dip - 6 * up + 10 * slam, 0, 0]), torso: euler([14 * dip - 17 * up + 32 * slam, 0, 1.2 * shake]),
    neck: euler([8 * dip - 14 * up + 20 * slam, 0, 0]), head: euler([14 * dip - 18 * up + 8 * slam, 0, 1.5 * shake]),
    path: slither(t, 0.14 * Math.sin(Math.PI * t), { waves: 2 }).map((p, i) => (i < 3 ? add(p, [0, (0.3 * up - 0.06 * slam) * (1 - i / 3), 0]) : p)),
    hands, elbow: s => norm(lerp([s * 0.12, -0.35, -1], [s, 0.05, -0.1], Math.max(up, slam))),
    curl: { L: -16 * up + 20 * slam, R: -16 * up + 20 * slam }, jaw: 34 * up + 12 * slam, eyes: 1 + 0.55 * up + 0.2 * slam, orbs: i => 1 + 0.22 * up * (1 + 0.35 * wave(t * 6 - i * 0.1)) + 0.12 * slam,
    ears: 24 * up - 14 * slam, dorsal: 18 * up, hipfin: euler([0, 0, 20 * up + 4 * slam]),
    tail: [euler([0, 10 * shake, 0]), euler([-6 * up, 12 * shake, 10 * up])],
    // The hair fans out and up, then whips forward.
    hair: (k, st) => { const a = hairWave(t, 7, 2)(k, st); return add(a, [up * (16 + 26 * k) - slam * 20 * k, up * -(18 - 5 * st.i), up * (8 + 6 * st.i + 8 * wave(t * 5 - k)) - 8 * slam * k]); },
    tent: (k, st) => add(tentWave(t, 8, 2)(k, st), [-26 * up * k - 22 * slam * k, 0, up * (14 + 20 * k)]),
    vortex: { p: lerp([0, 5.3, 0.45], [0.05, 0.4, 2.2], drop), tilt: 66 - 60 * drop, s: t < 0.66 ? 1.3 * grown * (1 + 0.05 * shake) : 1.3 * Math.max(0, 1 - (t - 0.66) / 0.08), spin: t * 1100 },
    shock: t < 0.66 ? 0 : 1.5 * Math.sqrt((t - 0.66) / 0.2) * clamp01((0.92 - t) / 0.12),
  };
}
// Death: jerks back, writhes with her hands at her throat, then topples to her right over the coils and lies still.
const FALLEN = PATH.map((p, i) => add(p, { 0: [0.16, -0.34, 0.2], 1: [0.18, -0.2, 0.28], 2: [0.12, -0.14, 0.14], 3: [0.05, -0.08, 0], 7: [0.24, 0, 0.2], 8: [0.4, 0, 0], 9: [0.4, 0, 0], 10: [0.24, 0, 0], 13: [0, -0.15, 0] }[i] || [0, 0, 0]));
function death(t) {
  const K = (...v) => track(t, [0, 0.06, 0.18, 0.3, 0.42, 0.66, 0.73, 0.8, 1].map((k, i) => [k, v[i], i === 5 || i === 7 ? 'fall' : '']));
  const down = K(0, 0, 0, 0, 0, 1, 0.955, 1, 1), pain = K(0, 1, 0.7, 1, 0.7, 0, 0, 0, 0), limp = K(0, 0, 0, 0, 0.1, 0.8, 0.9, 1, 1);
  const twist = K(0, 0.2, -1, 1, -0.5, 0, 0, 0, 0), w = pain * wave(t * 7), rest = 1 - smooth((t - 0.42) / 0.35);
  const lie = (e, f) => nlerp(euler(e), qmul(euler([0, f[3], f[2]]), euler([f[0], f[1], 0])), down);      // f: pitch and twist of the body, then its fall to the right and heading
  const path = slither(t * 3, 0.24 * pain, { waves: 1.4, lift: 0.12 * pain }).map((p, i) => lerp(p, add(FALLEN[i], sub(p, PATH[i])), down));
  const pose = {
    ...BASE, drape: down > 0.3, hips: [0.08 * twist - 0.24 * down, -0.12 * pain - 0.42 * down, -0.14 * pain + 0.3 * down],
    hipsQ: lie([-8 * pain, 10 * twist, -4 * twist], [14, -6, 62, 0]), torso: lie([-20 * pain + 14 * Math.abs(twist), 22 * twist, -12 * twist], [24, -14, 112, -18]),
    neck: lie([-16 * pain + 10 * Math.abs(twist), 16 * twist, -14 * twist], [26, -24, 120, -22]), head: lie([-24 * pain + 14 * Math.abs(twist), 14 * twist, -18 * twist + 5 * w], [6, -38, 125, -12]),
    path, jaw: 34 * pain + 16 * down, eyes: K(1, 1.4, 1, 1.35, 1, 0.6, 0.55, 0.4, 0.3), orbs: i => 1 + 0.14 * pain * Math.max(0, wave(t * 5 - i * 0.12)) - 0.12 * down,
    ears: 14 * pain * wave(t * 6) - 16 * down, fold: down, dorsal: 12 * pain + 6 * down,
    tail: [nlerp(euler([0, 24 * w, 0]), TAIL_DOWN, down), nlerp(euler([0, 30 * w, 0]), TAIL_DOWN, down)], hipfin: euler([0, 0, 14 * Math.abs(w) + 14 * down]),
    hair: (k, st) => mul(hairWave(t, 26 * pain * (0.5 + k), 5)(k, st), rest), tent: (k, st) => mul(tentWave(t, 24 * pain, 5)(k, st), rest),
    limp, curl: { L: 30 * pain - 14 * down, R: 30 * pain - 14 * down },
  };
  // Hands go to the throat, then drop to the floor; worked out in model space.
  const { torso } = trunk(pose), abs = o => ({ p: add(torso.p, qrot(torso.q, o.p)), q: qmul(torso.q, o.q) }), hands = {};
  for (const [k, s] of SIDES) {
    const throat = { p: sub([s * 0.56, 2.72, 1.24], TORSO), q: handQ([s * -0.55, 0.45, 0.2], [s * 0.3, 0.2, 1]) };
    const a = K(0, 0.3, 1, 1, 0.8, 0, 0, 0, 0), up = abs({ p: lerp(RESTHAND[k].p, throat.p, a), q: nlerp(RESTHAND[k].q, throat.q, a) });
    const f = smooth((t - 0.44) / 0.24), to = PALMS[k];
    hands[k] = { p: add(lerp(up.p, to.p, f), [0, 0.4 * Math.sin(f * Math.PI), 0.3 * Math.sin(f * Math.PI)]), q: nlerp(up.q, handQ(to.dir, [0, 1, 0]), f) };
  }
  return { ...pose, hands, loose: true, elbow: s => lerp([s * 0.12, -0.35, -1], s > 0 ? [1, 0, 0.6] : [0, 0.6, -1], down) };
}
// The fallen tail fin: laid flat, its tips sagging to the floor.
const TAIL_DOWN = (() => {
  const B = TAILFIN, up = norm(cross(sub([-1.82, 2.2, -2.3], B), sub([-2.86, 0.72, -2.3], B))), flat = qfrom(up[1] < 0 ? mul(up, -1) : up, [0, 1, 0]);
  const out = qrot(flat, sub([-2.6, 1.5, -2.5], B)), axis = norm(cross([0, 1, 0], [out[0], 0, out[2]]));
  return qmul(qaxis(axis, 7), flat);
})();
const PALMS = { L: { p: [-0.35, 1.12, 1.22], dir: [0.3, -0.5, 1] }, R: { p: [-1.75, 0.19, -0.35], dir: [-1, -0.06, -0.3] } };

const CLIPS = {
  idle:    { time: 2,    frames: 40, pose: idle, loop: true },
  walking: { time: 1.3,  frames: 32, pose: walking, loop: true },
  attack:  { time: 0.95, frames: 36, pose: attack },
  special: { time: 1.5,  frames: 50, pose: special },
  death:   { time: 2,    frames: 50, pose: death },
};
// Strands trail behind the head: `past(k)` is the pose k of a second (roughly) earlier.
for (const c of Object.values(CLIPS)) {
  const pose = c.pose;
  c.pose = t => ({ ...pose(t), past: k => { const u = t - k / c.time; return pose(c.loop ? (u + 1) % 1 : Math.max(0, u)); } });
}
CLIPS.idle.pose(0);
solve(BASE);                             // records how the resting arms hang, for the barnacles

if (process.argv.includes('--check')) {
  // Lowest visible point: the free meshes are not in the kit's own ground line.
  const low = solved => { const W = mech.world(solved); let best = { y: 9 }; for (const [n, g] of Object.entries(SKIN)) for (const { pos } of Object.values(g)) for (let i = 0; i < pos.length; i += 3) { const y = W[n].p[1] + qrot(W[n].q, pos.slice(i, i + 3))[1]; if (y < best.y) best = { y, n }; } return best; };
  for (const [clip, { frames, pose }] of Object.entries(CLIPS)) { const all = Array.from({ length: frames / 2 + 1 }, (_, i) => low(solve(pose(i * 2 / frames)))), w = all.reduce((a, b) => (b.y < a.y ? b : a)); console.log(clip.padEnd(8), 'skin'.padEnd(8), all.map(v => v.y.toFixed(2)).join(' '), `| ${w.n}`); }
  const trunkParts = ['flesh', 'torso', 'hips', 'neck', 'head', 'skull', 'jaw'], coils = bodies.slice(1), ids = (kind, from) => strands.filter(s => s.kind === kind).flatMap(s => s.ids.slice(from));
  mech.report({
    clips: CLIPS, solve,
    groups: {
      armL: [['foreArmL', 'handL', 'fingersL'], [...trunkParts, ...coils, 'hipfin']],
      armR: [['foreArmR', 'handR', 'fingersR'], [...trunkParts, ...coils]],
      arms: [['foreArmL', 'handL', 'fingersL'], ['foreArmR', 'handR', 'fingersR', 'upperArmR']],
      head: [['skull', 'jaw'], ['flesh', 'torso', 'podL', 'podR', ...coils]],
      ears: [['earL', 'earR'], ['flesh', 'podL', 'podR', 'upperArmL', 'upperArmR', ...coils]],
      tents: [ids('tent', 1), ['flesh', 'neck', ...coils]],
      hair: [ids('hair', 3), ['flesh', 'podL', 'podR', 'upperArmL', 'upperArmR', 'foreArmL', 'foreArmR', 'dorsal', ...coils, 'tailfin', 'tailfin2']],
      tail: [['tailfin', 'tailfin2'], bodies.slice(0, 19)],
      trunk: [['flesh'], bodies.slice(4)],
      coils: [bodies.slice(0, 7), bodies.slice(12)],
    },
  });
} else mech.write({ clips: CLIPS, solve });
