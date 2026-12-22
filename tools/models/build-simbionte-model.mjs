// Builds the low-poly 3D model of the Kaiju "Simbionte" (id simbionte): floating jellyfish with a ribbed, scalloped bell, two angry
// glowing eyes set into its front, a crystal core hanging underneath and eleven long wavy tentacles.
// Usage: node tools/models/build-simbionte-model.mjs [--check]     (--check prints overlaps and the lowest point)
// Outputs:
//   - assets/models/simbionte.glb          (glTF 2.0: rigid node rig, clips idle, walking, attack, special, death)
//   - assets/models/simbionte-viewer.html  (viewer.html with the model embedded; opens straight from disk)
//
// About 4.4 units tall. "L" is its left (+X). It hovers: the lowest tentacle tip is at y = 0.
// Rig: simbionte > body > dome > eyeL, eyeR;  body > core;  body > tent<A-E><L|R>0..4 and tentF0..4.
// Effects, at scale 0 until used: flare (the shot) and pulse (the heal) on the core; every mesh has an unlit twin (domeDead,
// coreDead, tent..<j>Dead beside tent..<j>Lit) that takes its place in `death`.

import { add, sub, mul, dot, cross, len, norm, lerp, smooth, qmul, qinv, qrot, qaxis, euler, nlerp, track, burst, addFlash, addExplosion, ID, SIDES, createMech } from './mech-kit.mjs';

const MATERIALS = {
  crown:      { color: 0x8ffaff, emissive: 0x1a8a92 },
  cyan:       { color: 0x13dcf0, emissive: 0x0a6a80 },
  sky:        { color: 0x2f9ae6, emissive: 0x0c3866 },
  blue:       { color: 0x4668d4, emissive: 0x101c50 },
  indigo:     { color: 0x4a2a9c },
  purple:     { color: 0x7a38d6, emissive: 0x160630 },
  purpleLight:{ color: 0x9450e4 },
  purpleDark: { color: 0x5c2cb0, emissive: 0x12062a },
  rim:        { color: 0xc058f6, emissive: 0x3c0c54 },
  rimDark:    { color: 0x9a3cdc, emissive: 0x240838 },
  under:      { color: 0x2c1460 },
  tide:       { color: 0x18c8e0, emissive: 0x086074 },
  tideLight:  { color: 0x74f4fc, emissive: 0x10747e },
  tideDark:   { color: 0x1c78b8, emissive: 0x062c4c },
  shard:      { color: 0x1488cc, emissive: 0x0a4a80 },
  shardDark:  { color: 0x0e5aa0, emissive: 0x06305c },
  socket:     { color: 0x160a34 },
  glow:       { color: 0x18e4f6, emissive: 0x12b8d0 },
  glowHot:    { color: 0xf0ffff, emissive: 0xc8f8ff },
  outline:    { color: 0x0f0a18, unlit: true },
};
// The same body with its light out: the same colours, darker and greyer, with no glow of its own.
const DEAD = {};
for (const [m, { color, unlit }] of Object.entries(MATERIALS)) if (!unlit) {
  const c = [16, 8, 0].map(b => color >> b & 255), grey = c.reduce((a, b) => a + b) / 3, tint = [0.5, 0.54, 0.78];
  DEAD[m] = m + 'Dead';
  MATERIALS[DEAD[m]] = { color: c.reduce((n, v, i) => n << 8 | Math.round(Math.min(170, v * 0.6 + grey * 0.4) * tint[i]), 0) };
}
const LINE = 0.028;                      // outline thickness
const mech = createMech({ name: 'simbionte', title: 'Simbionte', materials: MATERIALS, outline: LINE });
const { node, part, chain } = mech;

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
const clamp01 = t => Math.min(1, Math.max(0, t));
// Catmull-Rom spline through pts cut into n equal lengths.
function resample(pts, n) {
  const fine = [], at = i => pts[i] || (i < 0 ? sub(mul(pts[0], 2), pts[1]) : sub(mul(pts.at(-1), 2), pts.at(-2)));
  for (let i = 0; i < pts.length - 1; i++) for (let k = 0; k < 16; k++) {
    const t = k / 16, [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    fine.push([0, 1, 2].map(j => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t ** 3)));
  }
  fine.push(pts.at(-1));
  const run = [0];
  for (let i = 1; i < fine.length; i++) run.push(run[i - 1] + len(sub(fine[i], fine[i - 1])));
  let j = 0;
  return Array.from({ length: n + 1 }, (_, i) => {
    const s = run.at(-1) * i / n;
    while (j < fine.length - 2 && run[j + 1] < s) j++;
    return lerp(fine[j], fine[j + 1], (s - run[j]) / (run[j + 1] - run[j]));
  });
}
// Free meshes, kept per joint and handed over as that joint's `geo` with the pose (see solve). What part() adds to such a joint
// is not drawn: it counts for the overlap check alone.
const SKIN = {};
function face(n, mat, pts, nr) {
  if (!MATERIALS[mat]) throw new Error('no material ' + mat);
  const g = (SKIN[n] ||= {})[mat] ||= { pos: [], nrm: [], idx: [] }, base = g.pos.length / 3;
  for (const p of pts) { g.pos.push(...p); g.nrm.push(...nr); }
  for (let i = 2; i < pts.length; i++) g.idx.push(base, base + i - 1, base + i);
}
// A flat face turned away from the point `inside` (toward it with `flip`, for outlines). mat: a name or (normal, centre) => name.
function facet(n, mat, pts, inside, flip = false) {
  let nr = pts.length > 3 ? cross(sub(pts[2], pts[0]), sub(pts[3], pts[1])) : cross(sub(pts[1], pts[0]), sub(pts[2], pts[0]));
  if (len(nr) < 1e-9) return;
  nr = norm(nr);
  const mid = mul(pts.reduce(add), 1 / pts.length);
  if ((dot(nr, sub(mid, inside)) < 0) !== flip) { nr = mul(nr, -1); pts = [...pts].reverse(); }
  face(n, typeof mat === 'function' ? mat(nr, mid) : mat, pts, nr);
}
const TONES = { purple: ['purpleLight', 'purpleDark'], tide: ['tideLight', 'tideDark'], rim: ['rim', 'rimDark'], purpleLight: ['rim', 'purple'] };
// Lighter where a face looks up and away from the middle of the body, darker where it looks down and inward.
const toned = (mat, origin) => (nr, mid) => {
  const p = add(mid, origin), out = norm([p[0], 0, p[2] + 0.01]), k = dot(nr, norm([out[0], 0.9, out[2]]));
  return TONES[mat] ? (k > 0.68 ? TONES[mat][0] : k < -0.7 ? TONES[mat][1] : mat) : mat;
};
// One smooth surface through rings [[center, rx, ry?, direction of rx?], ...], outlined only at its silhouette. x: direction of rx; mat: one name or one per span;
// before, after: the points next to it on a longer curve, so that the pieces of a tentacle meet without a step.
function loft(n, origin, mat, rings, { sides = 6, x = [1, 0, 0], end = true, line = true, solid = true, before, after } = {}) {
  const c = rings.map(g => sub(g[0], origin)), last = rings.length - 1;
  const frames = c.map((p, i) => { const t = norm(sub(i === last && after ? sub(after, origin) : c[Math.min(last, i + 1)], i === 0 && before ? sub(before, origin) : c[Math.max(0, i - 1)])), w = rings[i][3] || x, u = norm(sub(w, mul(t, dot(w, t)))); return { t, u, v: cross(t, u) }; });
  const ring = (i, grow, push = 0) => Array.from({ length: sides }, (_, k) => {
    const a = (k + 0.5) / sides * Math.PI * 2, { t, u, v } = frames[i], [, rx, ry = rx] = rings[i];
    return add(add(c[i], mul(t, push)), add(mul(u, Math.cos(a) * (rx + grow)), mul(v, Math.sin(a) * (ry + grow))));
  });
  const span = (a, b, mid, m, flip) => { for (let k = 0; k < sides; k++) facet(n, m, [a[k], a[(k + 1) % sides], b[(k + 1) % sides], b[k]], mid, flip); };
  for (let i = 0; i < last; i++) {
    const m = Array.isArray(mat) ? mat[Math.min(i, mat.length - 1)] : mat, mid = lerp(c[i], c[i + 1], 0.5);
    span(ring(i, 0), ring(i + 1, 0), mid, toned(m, origin), false);
    if (line) span(ring(i, LINE), ring(i + 1, end && i === last - 1 ? LINE * 0.8 : LINE, end && i === last - 1 ? LINE : 0), mid, 'outline', true);
    const size = g => (g[1] + (g[2] ?? g[1])) / 2;
    if (solid) part(n, origin).pipe('under', rings[i][0], rings[i + 1][0], size(rings[i]), size(rings[i + 1]), { sides: 6, line: false });
  }
  if (end) {
    facet(n, Array.isArray(mat) ? mat.at(-1) : mat, ring(last, 0), c[last - 1]);
    if (line) facet(n, 'outline', ring(last, LINE * 0.8, LINE), c[last - 1], true);
  }
}

// ---------------------------------------------------------------------------
// The bell's surface. S(a, u, h): a = degrees round it (0 front, 90 its left), u = row of PROFILE (0 the top), h = height above it.
// ---------------------------------------------------------------------------
const TOP = 4.37, LOBES = 12;
//             radius, height (1 the top, 0 the rim)
const PROFILE = [[0, 1], [0.2, 0.98], [0.4, 0.895], [0.59, 0.745], [0.745, 0.55], [0.855, 0.355], [0.915, 0.225], [1.02, 0.13], [1.06, 0.02], [1.0, -0.09], [0.86, -0.07], [0.7, 0.08], [0.4, 0.13], [0, 0.13]];
const RIM = 9, ROWS = PROFILE.length - 1;    // outside down to RIM, underside from there
const mix = (a, keys) => { const i = Math.min(keys.length - 2, keys.findLastIndex(k => k[0] <= a)), [p, q] = [keys[i], keys[i + 1]]; return p[1] + (q[1] - p[1]) * smooth((a - p[0]) / (q[0] - p[0])); };
const rimY = a => mix(Math.abs(a), [[0, 2.92], [38, 3.14], [85, 3.02], [180, 3.3]]);       // dips at the nose, rises to the back
const rimR = a => mix(Math.abs(a), [[0, 1.46], [90, 1.5], [180, 1.7]]);
function base(a, u) {
  a = ((a + 180) % 360 + 360) % 360 - 180;
  const i = Math.min(ROWS - 1, Math.floor(u)), k = u - i, r = PROFILE[i][0] + (PROFILE[i + 1][0] - PROFILE[i][0]) * k, y = PROFILE[i][1] + (PROFILE[i + 1][1] - PROFILE[i][1]) * k;
  const groove = 1 - Math.abs(Math.cos(a / 360 * LOBES * Math.PI)), g = groove * smooth((Math.abs(a) - 43) / 15), w = clamp01((u - 1.5) / 5.5) * clamp01((12 - u) / 2);
  const R = rimR(a) * r * (1 - 0.14 * g * w), t = a * Math.PI / 180, low = rimY(a);
  return [Math.sin(t) * R, low + (TOP - low) * y + 0.17 * g * w * clamp01((u - 4) / 3), Math.cos(t) * R];
}
function S(a, u, h = 0) {
  const p = base(a, u);
  if (!h) return p;
  if (u < 0.05) return add(p, [0, h, 0]);
  const e = 0.25, n = norm(cross(sub(base(a, Math.min(ROWS, u + e)), base(a, Math.max(0.01, u - e))), sub(base(a + 3, u), base(a - 3, u))));
  return add(p, mul(n, h));
}
// The point of the bell's front that is seen at (x, y) from straight ahead.
function front(x, y, h = 0) {
  let lo = 0.5, hi = 8, a = 0, u = 4;
  for (let i = 0; i < 26; i++) {
    u = (lo + hi) / 2;
    for (let k = 0; k < 5; k++) { const r = Math.hypot(base(a, u)[0], base(a, u)[2]); a = Math.asin(Math.max(-0.99, Math.min(0.99, x / r))) * 180 / Math.PI; }
    if (base(a, u)[1] > y) lo = u; else hi = u;
  }
  return S(a, u, h);
}

// ---------------------------------------------------------------------------
// Rig. Joint positions are in model space at rest.
// ---------------------------------------------------------------------------
const ROOT = 'simbionte', BODY = [0, 3.2, 0], CORE = [0, 3.02, 0.36], O = [0, 0, 0];
const EYE = s => front(s * 0.56, 3.37);
const JOINTS = 5, SPANS = 4;             // per tentacle, and spans per joint
// Tentacles: radius at the root, materials from root to tip, and a path (its left; mirrored for the right one).
const TENTACLES = {
  A: [0.155, ['purple', 'purple', 'purple', 'purpleLight', 'rim'], [[0.5, 3.12, 0.82], [0.56, 2.66, 0.96], [0.8, 2.2, 0.84], [0.62, 1.72, 0.46], [0.34, 1.3, 0.3], [0.44, 0.84, 0.2], [0.62, 0.5, -0.1], [0.44, 0.42, -0.5], [0.26, 0.62, -0.72]]],
  B: [0.135, ['purple', 'blue', 'tide', 'tide', 'tide'], [[0.92, 3.14, 0.48], [1.02, 2.7, 0.66], [0.98, 2.24, 0.96], [1.2, 1.8, 1.08], [1.34, 1.42, 0.84], [1.14, 1.08, 0.56], [1.2, 0.74, 0.5], [1.4, 0.58, 0.62]]],
  C: [0.17, ['purple', 'purple', 'purple', 'blue', 'tide'], [[0.72, 3.14, 0.02], [0.76, 2.62, 0.06], [0.84, 2.12, -0.2], [1.1, 1.92, -0.7], [1.14, 1.86, -1.16], [0.96, 1.4, -1.42], [0.98, 0.94, -1.56], [1.22, 0.78, -1.98], [1.12, 0.62, -2.34], [0.92, 0.3, -2.44]]],
  D: [0.15, ['purple', 'blue', 'tide', 'tide', 'tide'], [[0.86, 3.24, -0.5], [1.02, 2.84, -0.76], [1.26, 2.46, -1.12], [1.5, 2.34, -1.56], [1.7, 2.46, -1.98], [1.74, 2.3, -2.38], [1.6, 1.9, -2.5], [1.68, 1.64, -2.74]]],
  E: [0.155, ['purpleDark', 'purple', 'purple', 'purple', 'rim'], [[0.36, 3.2, -0.62], [0.36, 2.66, -0.6], [0.54, 2.1, -0.76], [0.38, 1.62, -1.2], [0.24, 1.3, -1.6], [0.48, 0.9, -1.78], [0.52, 0.46, -2.02], [0.34, 0.3, -2.4], [0.2, 0.44, -2.66]]],
  F: [0.15, ['purple', 'blue', 'tide', 'tide', 'tide'], [[0, 3.16, -0.22], [0, 2.6, -0.14], [0.06, 2.06, -0.24], [-0.1, 1.54, -0.52], [0.1, 1.02, -0.6], [0.12, 0.54, -0.74], [-0.08, 0.2, -1.04], [-0.24, 0.03, -1.3]]],
};
node(ROOT, null);
node('body', ROOT, BODY);
node('dome', 'body');
node('core', 'body', sub(CORE, BODY));
node('domeDead', 'body');
node('coreDead', 'body', sub(CORE, BODY));
node('flare', 'body');
node('pulse', 'body');
for (const [k, s] of SIDES) node('eye' + k, 'dome', sub(EYE(s), BODY));
const tentacles = Object.entries(TENTACLES).flatMap(([id, [r, mats, pts]]) => (id === 'F' ? [['', 1]] : SIDES).map(([k, s]) => {
  const line = resample(pts.map(([x, y, z]) => [s * x, y, z]), JOINTS * SPANS), name = `tent${id}${k}`;
  return { name, mats, line, radius: i => 0.012 + (r - 0.012) * (1 - (i / (JOINTS * SPANS)) ** 1.8) * (i < 2 ? 1.12 : 1), ids: chain(name, 'body', BODY, Array.from({ length: JOINTS }, (_, j) => line[j * SPANS])) };
}));

// ---------------------------------------------------------------------------
// Geometry
// ---------------------------------------------------------------------------
// Colour of a facet of the bell at row u, d = 0 at a rib .. 1 in the groove between two: cyan runs down the ribs, purple climbs them from the rim.
function bellColor(u, d, face) {
  if (u > 11) return 'under';
  if (u > 7) return ['rim', 'rim', 'rimDark', 'purpleDark'][Math.floor(u) - 7];
  const up = u - (face ? 0.7 : 0) + 1.1 * d, low = u + (face ? 1.4 : 0) - 1.1 * d;
  if (low > 5.7) return 'purpleLight';
  if (low > 4.6) return 'purple';
  return up < 1.3 ? 'crown' : up < 2.7 ? 'cyan' : up < 3.6 ? 'sky' : up < 4.7 ? 'blue' : 'indigo';
}
function buildBell() {
  const at = (a, u, h) => sub(S(a, u, h), BODY), step = 360 / LOBES / 4, inside = v => sub([0, 3.3, 0], BODY);
  for (let c = 0; c < LOBES * 4; c++) for (let row = 0; row < ROWS; row++) {
    const a = c * step - 180, b = a + step;
    const dA = [0, 0.5, 1, 0.5][c % 4], dB = [0.5, 1, 0.5, 0][c % 4], brow = Math.abs(a + step / 2) < 45;
    const quad = h => [at(a, row, h), at(b, row, h), at(b, row + 1, h), at(a, row + 1, h)].slice(row === 0 ? 1 : 0, row === ROWS - 1 ? 3 : 4);
    // The rolled rim turns inward, so its faces look away from the middle of the roll instead.
    const mid = S(a + step / 2, 7.4), hub = row < 7 ? inside() : row < 11 ? sub(add(mul([mid[0], 0, mid[2]], 0.9), [0, mid[1] + 0.02, 0]), BODY) : sub([0, 9, 0], BODY);
    // Cut from the rib's low corner to the groove's high one, so the colours meet in points.
    const Q = quad(0), tri = (i, j, k, u, d) => facet('dome', bellColor(u, d, brow), [Q[i], Q[j], Q[k]], hub);
    if (Q.length < 4) facet('dome', bellColor(row + 0.4, 0.5, brow), Q, hub);
    else if (dA < dB) { tri(0, 1, 3, row + 0.33, (dA * 2 + dB) / 3); tri(1, 2, 3, row + 0.67, (dA + dB * 2) / 3); }
    else { tri(0, 1, 2, row + 0.33, (dA + dB * 2) / 3); tri(0, 2, 3, row + 0.67, (dA * 2 + dB) / 3); }
    if (row < 11) facet('dome', 'outline', quad(LINE), hub, true);
  }
  // Ribs from the crown down the middle of every lobe, fading from cyan to the colour of the rim. The front one is the nose ridge.
  for (let l = 0; l < LOBES; l++) {
    const a = l * 360 / LOBES, big = l % 2 ? 0.75 : 1, face = l === 0 || l === 1 || l === LOBES - 1;
    if (l === 1 || l === LOBES - 1) {     // stops above the brow
      loft('dome', BODY, ['crown', 'cyan', 'sky'], [0.7, 1.6, 2.4, 3.1].map((u, i) => [S(a, u, -0.005), [0.03, 0.042, 0.036, 0.01][i]]), { sides: 5, line: false, solid: false });
      continue;
    }
    loft('dome', BODY, ['crown', 'crown', 'cyan', 'cyan', 'sky', face ? 'purpleLight' : 'blue', 'purpleLight'], [0.5, 1.4, 2.4, 3.4, 4.4, 5.4, 6.4, 7.3].map((u, i) => [S(a, u, -0.005), big * [0.03, 0.05, 0.055, 0.052, 0.05, 0.048, 0.045, 0.02][i]]), { sides: 5, line: false, solid: false });
  }
  // Solids for the overlap check: the dome, and the rim hanging below it.
  const p = part('dome', BODY);
  for (const [y0, y1, r0, r1] of [[3.3, 3.7, 1.3, 1.1], [3.7, 4.1, 1.1, 0.7], [4.1, 4.35, 0.7, 0.2]]) p.pipe('under', [0, y0, 0], [0, y1, 0], r0, r1, { line: false });
  for (let a = 0; a < 360; a += 20) p.pipe('under', S(a, 8, -0.1), S(a + 20, 8, -0.1), 0.1, 0.1, { sides: 6, line: false });
}
// A ridge of flesh lying on the bell's front: pts [x, y, height, half width, half thickness].
const ridge = (mat, s, pts) => loft('dome', BODY, mat, pts.map(([x, y, h, w, t]) => [front(s * x, y, h), t, w, norm(sub(front(s * x, y, 0.1), front(s * x, y)))]), { sides: 7, solid: false });
function buildFace() {
  for (const [k, s] of SIDES) {
    const n = 'eye' + k, E = EYE(s), rim = [[0.27, 3.17], [0.44, 3.17], [0.63, 3.26], [0.77, 3.4], [0.85, 3.6], [0.66, 3.55], [0.46, 3.42]], c = [0.56, 3.36];
    const shape = (f, h) => rim.map(p => front(s * (c[0] + (p[0] - c[0]) * f), c[1] + (p[1] - c[1]) * f, h));
    const fan = (joint, o, mat, f, h, hc) => { const r = shape(f, h).map(p => sub(p, o)), m = sub(front(s * c[0], c[1], hc), o); r.forEach((p, i) => facet(joint, mat, [p, r[(i + 1) % r.length], m], sub([0, 3.3, 0], o))); };
    fan('dome', BODY, 'socket', 1.3, 0.035, 0.06);
    fan(n, E, 'tide', 1.0, 0.06, 0.085);
    fan(n, E, 'glow', 0.82, 0.08, 0.105);
    fan(n, E, 'glowHot', 0.46, 0.105, 0.125);
    // Heavy brow, from the nose up and out over the eye, and the cheek under it.
    ridge(['purple', 'purpleLight', 'purpleLight', 'purpleLight', 'purple'], s, [[0.08, 3.12, 0, 0.05, 0.05], [0.22, 3.33, 0.03, 0.1, 0.085], [0.44, 3.57, 0.05, 0.13, 0.1], [0.7, 3.72, 0.04, 0.12, 0.09], [0.9, 3.72, 0.01, 0.085, 0.06], [1.0, 3.6, -0.02, 0.03, 0.03]]);
    ridge(['purple', 'purpleLight', 'purpleLight', 'purple'], s, [[0.16, 3.08, 0, 0.03, 0.03], [0.4, 3.08, 0.01, 0.055, 0.05], [0.68, 3.16, 0.01, 0.06, 0.055], [0.9, 3.34, 0, 0.055, 0.05], [1.0, 3.56, -0.02, 0.02, 0.02]]);
  }
}
// The crystal: rings of six corners, every other one turned, so the sides are triangles; a white heart shows on its faces.
function buildCore() {
  const c = [0, 2.5, 0.5], ring = (y, r, turn) => Array.from({ length: 6 }, (_, i) => { const a = (i + turn) / 6 * Math.PI * 2; return [Math.sin(a) * r, y, c[2] + Math.cos(a) * r * 0.88]; });
  const rings = [ring(2.98, 0.17, 0), ring(2.68, 0.41, 0.5), ring(2.4, 0.41, 0), ring(1.96, 0.02, 0.5)];
  const draw = (grow, flip) => {
    const R = rings.map(r => r.map(p => sub(add(p, mul(norm(sub(p, c)), grow)), CORE))), o = sub(c, CORE), paint = m => (flip ? 'outline' : m);
    for (let i = 0; i < 6; i++) {
      const j = (i + 1) % 6;
      facet('core', paint(i % 2 ? 'shard' : 'shardDark'), [R[0][i], R[0][j], R[1][i]], o, flip);
      facet('core', paint('tide'), [R[1][i], R[1][(i + 5) % 6], R[0][i]], o, flip);
      facet('core', paint('glow'), [R[1][i], R[1][(i + 5) % 6], R[2][i]], o, flip);
      facet('core', paint(i % 2 ? 'crown' : 'tide'), [R[2][i], R[2][j], R[1][i]], o, flip);
      facet('core', paint(i % 3 === 0 ? 'glow' : i % 2 ? 'shard' : 'tide'), [R[2][i], R[2][j], R[3][i]], o, flip);
    }
  };
  draw(0, false); draw(LINE, true);
  for (const d of [1, -1]) {              // white heart, front and back
    const z = c[2] + d * 0.35, pts = [[0, 2.76], [0.15, 2.46], [0, 2.2], [-0.15, 2.46]].map(([x, y]) => sub([x, y, z - d * 0.06], CORE)), tip = sub([0, 2.43, z + d * 0.09], CORE);
    pts.forEach((p, i) => facet('core', 'glowHot', [p, pts[(i + 1) % 4], tip], sub(c, CORE)));
  }
  for (const [x, y, z, r] of [[0.3, 2.86, 0.6, 0.1], [-0.3, 2.86, 0.6, 0.1], [0.36, 2.34, 0.42, 0.085], [-0.36, 2.34, 0.42, 0.085]]) {    // smaller crystals growing on it
    const p = [x, y, z], d = norm(sub(p, c));
    loft('core', CORE, ['shard', 'tide'], [[add(p, mul(d, -0.16)), r * 0.8], [p, r], [add(p, mul(d, 0.16)), 0.01]], { sides: 5, solid: false });
  }
  const p = part('core', CORE);
  p.pipe('under', [0, 2.42, 0.5], [0, 2.95, 0.5], 0.34, 0.2, { sides: 6, line: false });
  p.pipe('under', [0, 2.02, 0.5], [0, 2.42, 0.5], 0.03, 0.34, { sides: 6, line: false });
  loft('core', CORE, 'purpleDark', [[[0, 3.16, 0.4], 0.26], [[0, 2.98, 0.48], 0.2], [[0, 2.88, 0.5], 0.23]], { sides: 8, solid: false });
}
function buildTentacles() {
  for (const { ids, radius, mats, line } of tentacles) {
    ids.forEach((id, j) => {
      const rings = Array.from({ length: SPANS + 1 }, (_, i) => [line[j * SPANS + i], radius(j * SPANS + i)]);
      // A knuckle inside the seam, so that a bend shows no gap.
      const i = j * SPANS, along = norm(sub(line[i + 1], line[Math.max(0, i - 1)])), k = radius(i);
      if (j) loft(id, line[i], mats[j], [[-0.75, 0.55], [-0.4, 0.86], [0, 0.95], [0.4, 0.84], [0.75, 0.5]].map(([d, f]) => [add(line[i], mul(along, d * k)), k * f]), { line: false, solid: false });
      loft(id, line[j * SPANS], mats[j], rings, { end: j === JOINTS - 1, before: line[j * SPANS - 1], after: line[(j + 1) * SPANS + 1] });
    });
  }
}
buildBell(); buildFace(); buildCore(); buildTentacles();
const dead = skin => Object.fromEntries(Object.entries(skin).map(([m, g]) => [DEAD[m] || m, g]));
for (const n of ['dome', 'core']) SKIN[n + 'Dead'] = dead(SKIN[n]);
for (const n of tentacles.flatMap(t => t.ids)) {
  node(n + 'Lit', n);
  node(n + 'Dead', n);
  SKIN[n + 'Lit'] = SKIN[n];
  SKIN[n + 'Dead'] = dead(SKIN[n]);
  delete SKIN[n];
}
addFlash(part('flare'), 1.5);
addExplosion(part('pulse'), 1.5);

// ---------------------------------------------------------------------------
// Pose, relative to the rest pose:
//   body: offset, q: rotation;  dome: scale of the bell, lift: its offset, tilt: its rotation;  core, eyes, flare, pulse: scales
//   lit: 1..0, the light in the bell and core (left out: always lit); dark(k): a piece of tentacle is 0 lit, 1 both (for a frame), 2 dead
//   past(s): the pose s seconds earlier
//   move(k, st): degrees a piece of tentacle turns, k = 0 (root) .. 0.8;  aim(k, st): [direction in model space, weight 0..1] it is drawn toward
//   drag: how much the tentacles trail behind the body's motion;  limp: how much they hang straight down;  flat: how level their curves lie
// ---------------------------------------------------------------------------
const wave = t => Math.sin(t * Math.PI * 2);
// Shortest rotation from direction a to b.
const qfrom = (a, b) => { const c = cross(a, b), w = 1 + dot(a, b); if (w < 1e-6) return qaxis([1, 0, 0], 180); const q = [...c, w], l = Math.hypot(...q); return q.map(v => v / l); };
const bearing = (az, el) => { const a = az * Math.PI / 180, e = el * Math.PI / 180; return [Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e)]; };
const PETAL = { A: 32, B: 61, C: 90, D: 119, E: 149, F: 180 };             // where each tentacle points when they spread out (its left)
for (const t of tentacles) { t.id = t.name[4]; t.s = t.name[5] === 'R' ? -1 : 1; t.i = 'ABCDEF'.indexOf(t.id); t.petal = t.s * PETAL[t.id]; }
const FLOOR = 0.015;                     // the outline's share
const HEART = [0, 2.5, 0.5];             // middle of the crystal

const trunk = pose => ({ p: add(BODY, pose.body), q: pose.q });
const rootOf = (st, pose, { p, q }) => add(p, qrot(q, add(pose.lift, qrot(pose.tilt, mul(sub(st.line[0], BODY), 1 + (pose.dome - 1) * 0.8)))));
function solve(pose) {
  const body = trunk(pose), lit = pose.lit ?? 1, out = { body: { t: body.p, q: body.q } };
  const bell = { t: pose.lift, q: pose.tilt }, crystal = { t: add(sub(CORE, BODY), pose.lift), q: pose.tilt }, heart = add(crystal.t, qrot(pose.tilt, mul(sub(HEART, CORE), pose.core)));
  // The unlit twin waits just inside the lit one, so that one can shrink away without the body seeming to.
  for (const [n, at, s] of [['dome', bell, pose.dome], ['core', crystal, pose.core]]) {
    out[n] = { ...at, s: s * lit };
    out[n + 'Dead'] = { ...at, s: pose.lit === undefined ? 0 : s * (1 - 0.06 * lit) };
  }
  for (const [k] of SIDES) out['eye' + k] = { s: pose.eyes };
  out.flare = { t: add(heart, qrot(pose.tilt, [0, 0, 0.3])), q: pose.tilt, s: pose.flare };
  out.pulse = { t: heart, q: pose.tilt, s: pose.pulse };
  const axis = [2.88, 2.12].map(y => add(body.p, qrot(body.q, add(crystal.t, qrot(pose.tilt, mul(sub([0, y, 0.5], CORE), pose.core))))));
  for (const st of tentacles) {
    const { ids, line, radius } = st, from = rootOf(st, pose, body), at = j => (j < JOINTS ? line[j * SPANS] : line.at(-1));
    let p = from, up = body.q;
    ids.forEach((id, j) => {
      const k = j / JOINTS, was = pose.past(k * 0.16), old = trunk(was), rest = sub(at(j + 1), at(j)), l = len(rest), thick = radius((j + 1) * SPANS);
      const turned = qmul(old.q, euler(pose.move(k, st).map((v, a) => (a ? st.s * v : v)))), d0 = norm(qrot(turned, rest)), [to, w] = pose.aim(k, st);
      let d = qrot(nlerp(ID, qfrom(d0, norm(to)), w), d0);
      d = add(d, mul(sub(rootOf(st, was, old), from), pose.drag));
      d = norm(add(mul(norm(d), 1 - pose.limp), [0, -pose.limp, 0]));
      for (const f of [0.5, 1]) {                            // round the crystal
        const e = add(p, mul(d, l * f)), ab = sub(axis[1], axis[0]), c = add(axis[0], mul(ab, clamp01(dot(sub(e, axis[0]), ab) / dot(ab, ab)))), off = sub(e, c), gap = 0.4 * pose.core + thick - len(off);
        if (gap > 0) d = norm(sub(add(e, mul(norm(off), gap)), p));
      }
      const curve = Array.from({ length: SPANS }, (_, i) => sub(line[j * SPANS + i + 1], at(j)));
      const place = () => {
        const q = qmul(qfrom(d0, d), turned);
        if (!pose.flat) return q;
        const m = qrot(q, curve[SPANS / 2 - 1]), bow = sub(m, mul(d, dot(m, d))), side = cross([0, 1, 0], d);      // lying down: its curve turned level with the ground
        if (len(bow) < 1e-3 || len(side) < 0.2) return q;
        const level = norm(side), want = dot(level, bow) < 0 ? mul(level, -1) : level;
        return qmul(nlerp(ID, qfrom(norm(bow), want), pose.flat), q);
      };
      let q = place();
      for (let n = 0; n < 8; n++) {                          // above the floor
        const [sink, i] = curve.map((c, i) => [FLOOR + radius(j * SPANS + i + 1) - p[1] - qrot(q, c)[1], i]).reduce((a, b) => (b[0] > a[0] ? b : a));
        if (sink < 1e-3) break;
        const y = Math.min(0.95, d[1] + sink / len(curve[i])), flat = Math.hypot(d[0], d[2]) > 0.05 ? [d[0], 0, d[2]] : [d0[0], 0, d0[2]];
        d = add(mul(norm(flat), Math.sqrt(1 - y * y)), [0, y, 0]);
        q = place();
      }
      out[id] = { q: qmul(qinv(up), q), geo: {} };         // its solids are for the check alone
      const dark = pose.lit === undefined ? 0 : pose.dark(k);
      out[id + 'Lit'] = { s: dark < 2 ? 1 : 0 };
      out[id + 'Dead'] = { s: dark ? 1 : 0 };
      if (!j) out[id].t = qrot(qinv(body.q), sub(from, body.p));
      p = add(p, qrot(q, rest)); up = q;
    });
  }
  for (const [n, geo] of Object.entries(SKIN)) (out[n] ||= {}).geo = geo;
  return out;
}

// ---------------------------------------------------------------------------
// Clips
// ---------------------------------------------------------------------------
const BASE = { body: O, q: ID, dome: 1, lift: O, tilt: ID, core: 1, eyes: 1, flare: 0, pulse: 0, move: () => O, aim: () => [[0, -1, 0], 0], drag: 0, limp: 0, flat: 0 };
// A wave running down the tentacles, zero at t = 0 so that a clip can start on the rest pose.
const sway = (t, lag, n = 1) => wave(n * t - lag) + wave(lag);
const ripple = (t, a, n = 1) => (k, { i, s }) => {
  const lag = k * 0.8 + i * 0.17 + (s > 0 ? 0 : 0.12), g = a * (0.25 + k);
  return [g * sway(t, lag, n), 0, g * 0.8 * sway(t, lag + 0.25, n)];
};

// Hovers up as the bell closes and sinks back as it opens.
function idle(t) {
  const rise = 0.5 - 0.5 * wave(t + 0.25), close = Math.max(0, wave(t)) ** 2, open = Math.max(0, -wave(t)) ** 2;
  return {
    ...BASE, body: [0, 0.36 * rise, 0], q: euler([-3 * rise, 0, 2.5 * wave(t) * rise]),
    dome: 1 - 0.12 * close + 0.06 * open, lift: [0, 0.06 * close, 0], core: 1 + 0.16 * rise, eyes: 1 + 0.08 * rise,
    move: ripple(t, 20),
  };
}
// One swim stroke per loop: the bell snaps shut and it surges, then glides while the bell opens again.
function walking(t) {
  const shut = u => track((u + 2) % 1, [[0, 0], [0.24, 1], [0.42, 0.9], [1, 0]]);
  const go = track(t, [[0, 0], [0.1, 0], [0.42, 1], [1, 0]]), c = shut(t);
  return {
    ...BASE, body: [0, 0.18 + 0.32 * go, -0.2 + 0.5 * go], q: euler([12 + 14 * go, 0, 0]),
    dome: 1.07 - 0.22 * c, lift: [0, 0.12 * c, 0], core: 1 + 0.12 * c,
    move: (k, { i, s }) => { const g = 14 * (0.2 + k); return [g * wave(t - k * 0.8 - i * 0.12), 0, g * wave(t - k * 0.8 - i * 0.1 - (s > 0 ? 0 : 0.2))]; },
    aim: (k, { s, i, petal }) => {
      const tight = shut(t - 0.08 - k * 0.3), side = Math.abs(Math.sin(petal * Math.PI / 180));
      return [[s * side * (1.2 - 1.05 * tight), -1.05 + 0.45 * k + 0.4 * tight * k + 0.05 * i, 0.1 - 0.7 * k - 0.85 * tight], 0.5 + 0.35 * k];
    },
    drag: 0.6,
  };
}
// Leans back with the tentacles drawn in while the core swells, then snaps forward and fires at t = 0.5.
function attack(t) {
  const K = (u, ...v) => track(clamp01(u), [0, 0.2, 0.4, 0.5, 0.62, 0.8, 1].map((k, i) => [k, v[i], i === 3 ? 'fall' : '']));
  const back = K(t, 0, 0.6, 1, 0, 0, 0, 0), out = K(t, 0, 0, 0, 1, 0.9, 0.3, 0), shot = burst(t, 0.5, 9);
  return {
    ...BASE, body: [0, 0.5 * back + 0.2 * out, -0.42 * back + 0.6 * out], q: euler([-26 * back + 20 * out, 0, 0]),
    dome: 1 + 0.08 * back - 0.14 * out, lift: [0, 0.06 * out, 0], core: 1 + 0.32 * back + 0.35 * out * (t < 0.62 ? 1 : out) + 0.15 * shot, eyes: 1 + 0.1 * back + 0.12 * out, flare: shot,
    move: ripple(t, 7),
    aim: (k, { s, petal }) => {
      const u = t - k * 0.1 * smooth((1 - t) * 4), b = K(u, 0, 0.6, 1, 0, 0, 0, 0), o = K(u, 0, 0, 0, 1, 0.9, 0.3, 0), side = Math.sin(petal * Math.PI / 180);
      const gather = [side * (0.25 - 0.55 * k), -1, 0.2 + 0.75 * k + (Math.abs(petal) > 100 ? 0.25 : 0)], fling = add(bearing(petal, -42 + 40 * k), [side * 0.25, 0, -0.75]);
      return [o > b ? fling : gather, 0.85 * Math.max(b, o)];
    },
  };
}
// Rises and opens all tentacles like a flower; the healing pulse leaves the core at t = 0.5.
function special(t) {
  const K = (u, ...v) => track(clamp01(u), [0, 0.14, 0.38, 0.5, 0.66, 1].map((k, i) => [k, v[i]]));
  const dip = K(t, 0, 1, 0, 0, 0, 0), bloom = K(t, 0, 0, 0.86, 1, 0.92, 0), shot = burst(t, 0.5, 8);
  return {
    ...BASE, body: [0, 0.04 * dip + 0.7 * bloom, 0], q: euler([5 * dip - 9 * bloom, 0, 0]),
    dome: 1 - 0.12 * dip + 0.07 * bloom + 0.07 * shot, lift: [0, 0.04 * bloom, 0], core: 1 - 0.1 * dip + 0.35 * bloom + 0.25 * shot, eyes: 1 + 0.16 * bloom, pulse: 1.3 * shot,
    move: ripple(t, 6),
    aim: (k, { s, petal }) => {
      const u = t - k * 0.1 * smooth((1 - t) * 4), b = K(u, 0, 0, 0.86, 1, 0.92, 0), d = K(u, 0, 1, 0, 0, 0, 0), side = Math.sin(petal * Math.PI / 180), front = Math.max(0, Math.cos(petal * Math.PI / 180));
      return [add(mul(bearing(petal, -56 + (135 - 50 * front) * k), b), mul([side * 0.2, -1, 0.1], 0.5 * d + 1e-3)), Math.min(1, b * 1.05 + 0.5 * d)];
    },
  };
}
// The light flickers out, it drops onto its right side at t = 0.5 and the tentacles flop out round it.
//                where each tentacle ends up pointing on the ground: none under the low side of the bell
const FAN = { CL: 90, BL: 66, AL: 42, AR: 16, BR: -12, CR: -38, DL: 113, EL: 137, F: 160, ER: 184, DR: 210 };
function contact(pose) {                 // how far the bell and the crystal reach below the body's joint
  let low = 0;
  for (const [n, o, s] of [['dome', O, pose.dome], ['core', sub(CORE, BODY), pose.core]]) for (const { pos } of Object.values(SKIN[n])) for (let i = 0; i < pos.length; i += 3)
    low = Math.min(low, qrot(pose.q, add(pose.lift, qrot(pose.tilt, add(o, mul(pos.slice(i, i + 3), s)))))[1]);
  return -low;
}
function death(t) {
  const K = (...v) => track(t, [0, 0.07, 0.2, 0.32, 0.5, 0.58, 0.66, 1].map((k, i) => [k, v[i], i === 4 || i === 6 ? 'fall' : '']));
  const hit = K(0, 1, 0.35, 0.1, 0, 0, 0, 0), over = K(0, 0, 0.06, 0.14, 1, 0.93, 1, 1);
  const lit = track(t, [[0, 1], [0.08, 1], [0.1, 0], [0.13, 0], [0.16, 1], [0.2, 1], [0.22, 0], [0.27, 0], [0.29, 1], [0.32, 0], [1, 0]]);
  const pose = {
    ...BASE, q: qmul(euler([-26 * hit - 14 * over, -14 * over, 0]), euler([0, 0, 10 * hit + 50 * over])),
    dome: 1 + K(0, 0.1, -0.05, 0, -0.1, 0.03, -0.05, -0.05), core: 1 - 0.1 * over, eyes: lit * (t < 0.1 ? 1.15 : 0.8), lit, dark: k => { const f = Math.round(t * 48) - 15 - Math.round(k * 10); return f < 0 ? 0 : f < 1 ? 1 : 2; },
    move: ripple(t, 34 * hit, 5), drag: 0.9 * (1 - over * smooth((t - 0.5) / 0.1)), limp: K(0, 0, 0.25, 0.45, 0.25, 0.3, 0.3, 0.3), flat: smooth((t - 0.44) / 0.14),
    aim: (k, st) => {
      const f = smooth((t - 0.36 - 0.1 * k) / 0.22), splay = hit * 0.8;
      return f > 0 ? [bearing(FAN[st.id + (st.id === 'F' ? '' : st.s > 0 ? 'L' : 'R')] + 30 * wave(k * 1.1 + st.i * 0.3), -35 + 45 * k), f] : [bearing(st.petal, -20 + 40 * k), splay];
    },
  };
  const air = 3.2 + K(0, 0.2, 0.02, -0.02, -3.2, -3.2, -3.2, -3.2), hop = K(0, 0, 0, 0, 0, 0.14, 0, 0);
  return { ...pose, body: [-0.75 * over, Math.max(air, contact(pose) + hop) - 3.2, -0.3 * hit] };
}

const CLIPS = {
  idle:    { time: 2,   frames: 40, pose: idle, loop: true },
  walking: { time: 1.2, frames: 36, pose: walking, loop: true },
  attack:  { time: 0.9, frames: 36, pose: attack },
  special: { time: 1.2, frames: 40, pose: special },
  death:   { time: 1.8, frames: 48, pose: death },
};
for (const c of Object.values(CLIPS)) {
  const pose = c.pose;
  c.pose = t => ({ ...pose(t), past: s => { const u = t - s / c.time; return pose(c.loop ? (u + 1) % 1 : Math.max(0, u)); } });
}

if (process.argv.includes('--check')) {
  // Measured on the free meshes at their real scale, which the kit's own check leaves out: the lowest point, how deep the tentacles
  // sink into the crystal and the bell, and how far a clip's ends are from the rest pose.
  const crystal = y => (y < 1.96 || y > 2.98 ? 0 : y < 2.4 ? 0.02 + 0.39 * (y - 1.96) / 0.44 : y < 2.68 ? 0.41 : 0.41 - 0.24 * (y - 2.68) / 0.3);
  const rim = Array.from({ length: 36 }, (_, i) => S(i * 10, 8, -0.1));
  const measure = solved => {
    const W = mech.world(solved), low = { v: 9 }, core = { v: 0 }, bell = { v: 0 }, worse = (o, v, n) => { if (v > o.v) Object.assign(o, { v, n }); };
    for (const [n, g] of Object.entries(SKIN)) {
      const s = solved[n].s ?? 1, j = /^tent/.test(n) ? +n.match(/\d/)[0] : -1;
      if (!s) continue;
      for (const { pos } of Object.values(g)) for (let i = 0; i < pos.length; i += 9) {
        const p = add(W[n].p, qrot(W[n].q, mul(pos.slice(i, i + 3), s)));
        if (p[1] < low.v) Object.assign(low, { v: p[1], n });
        if (j < 0) continue;
        const inside = (joint, o) => add(o, mul(qrot(qinv(W[joint].q), sub(p, W[joint].p)), 1 / (solved[joint].s || solved[joint + 'Dead'].s)));
        const c = inside('core', CORE); worse(core, crystal(c[1]) - Math.hypot(c[0], c[2] - 0.5), n);
        const b = inside('dome', BODY);
        if (j) { worse(bell, 0.13 - Math.min(...rim.map(q => len(sub(b, q)))), n); if (b[1] > 3.3) worse(bell, Math.min(b[1] - 3.3, (b[1] < 3.7 ? 1.3 : 1.1) - Math.hypot(b[0], b[2])), n); }
      }
    }
    return { low, core, bell };
  };
  for (const [clip, { frames, pose }] of Object.entries(CLIPS)) {
    const all = Array.from({ length: frames / 2 + 1 }, (_, i) => measure(solve(pose(i * 2 / frames))));
    for (const key of ['low', 'core', 'bell']) { const w = all.map(m => m[key]).reduce((a, b) => ((key === 'low' ? b.v < a.v : b.v > a.v) ? b : a)); console.log(clip.padEnd(8), key.padEnd(8), all.map(m => m[key].v.toFixed(2)).join(' '), w.n ? `| ${w.n}` : ''); }
    const off = u => Math.max(...tentacles.flatMap(t => t.ids).map(id => 1 - Math.abs(solve(pose(u))[id].q[3])));
    console.log(clip.padEnd(8), 'off rest', off(0).toFixed(5), off(1).toFixed(5));
  }
  const groups = {};
  for (const { name, ids } of tentacles) groups[name.slice(4)] = [ids, tentacles.filter(t => t.name !== name).flatMap(t => t.ids)];
  mech.report({ clips: CLIPS, solve, groups });
} else mech.write({ clips: CLIPS, solve });
