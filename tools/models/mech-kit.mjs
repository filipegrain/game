// Shared kit for the low-poly 3D mech and Kaiju models: maths, convex solids, two-bone IK, overlap check and the glTF writer.
// Used by tools/models/build-<hero>-model.mjs, which hold each mech's proportions, rig and poses.
//
// Space: +Y up, +Z is the mech's front, feet at y = 0. Every part is a convex solid parented to one joint (no skinning).

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.resolve(HERE, '../../assets/models');

// ---------------------------------------------------------------------------
// Vector and quaternion ([x, y, z, w]) helpers
// ---------------------------------------------------------------------------
export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = a => Math.hypot(...a);
export const norm = a => mul(a, 1 / len(a));
export const lerp = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
export const smooth = t => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); };

export const qmul = (a, b) => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
  a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
  a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
];
export const ID = [0, 0, 0, 1];
export const qinv = q => [-q[0], -q[1], -q[2], q[3]];
export const qrot = (q, v) => qmul(qmul(q, [...v, 0]), qinv(q)).slice(0, 3);
export const qaxis = (axis, deg) => { const h = deg * Math.PI / 360; return [...mul(axis, Math.sin(h)), Math.cos(h)]; };
// Euler degrees, applied X first, then Z, then Y (yaw last).
export const euler = ([x = 0, y = 0, z = 0]) => qmul(qaxis([0, 1, 0], y), qmul(qaxis([0, 0, 1], z), qaxis([1, 0, 0], x)));
export function nlerp(a, b, t) {
  const s = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3] < 0 ? -1 : 1;
  const q = a.map((v, i) => v * (1 - t) + b[i] * s * t), l = Math.hypot(...q);
  return q.map(v => v / l);
}
export function qbasis(x, y, z) {
  const [a, b, c, d, e, f, g, h, i] = [x[0], y[0], z[0], x[1], y[1], z[1], x[2], y[2], z[2]];
  const tr = a + e + i;
  if (tr > 0) { const s = 2 * Math.sqrt(tr + 1); return [(h - f) / s, (c - g) / s, (d - b) / s, s / 4]; }
  if (a > e && a > i) { const s = 2 * Math.sqrt(1 + a - e - i); return [s / 4, (b + d) / s, (c + g) / s, (h - f) / s]; }
  if (e > i) { const s = 2 * Math.sqrt(1 + e - a - i); return [(b + d) / s, s / 4, (f + h) / s, (c - g) / s]; }
  const s = 2 * Math.sqrt(1 + i - a - e); return [(c + g) / s, (f + h) / s, s / 4, (d - b) / s];
}
// Rotation whose +Z looks along dir, with +Y as close to up as possible.
export function qlook(dir) {
  const z = norm(dir), x = norm(cross([0, 1, 0], z));
  return qbasis(x, cross(z, x), z);
}

// ---------------------------------------------------------------------------
// Two-bone IK: rotations of both bones (hanging along their own -Y) that take the chain from `from` to `to`, bending toward pole.
// ---------------------------------------------------------------------------
export function twoBone(from, to, a, b, pole, what) {
  const d = sub(to, from), dist = len(d);
  if (dist > a + b) throw new Error(`${what}: target out of reach (${dist.toFixed(2)} > ${a + b})`);
  const dir = norm(d);
  const x = norm(cross(mul(dir, -1), pole));      // hinge; both bones hang along their own -Y
  const side = cross(x, mul(dir, -1));            // the way the joint bends
  const along = (a * a - b * b + dist * dist) / (2 * dist);
  const mid = add(add(from, mul(dir, along)), mul(side, Math.sqrt(Math.max(0, a * a - along * along))));
  const bone = (p, q) => { const y = norm(sub(p, q)); return qbasis(x, y, cross(x, y)); };
  return [bone(from, mid), bone(mid, to)];
}

// Solves a two-bone limb into `out` (a solved pose): joints [upper, lower, end] from `from` to `target` { p, q }, bone lengths
// a and b, bending toward `pole`; parentQ is the rotation of the joint `upper` hangs from. All in one space. Works for any leg or arm.
export function solveLimb(out, [upper, lower, end], parentQ, from, target, a, b, pole) {
  const [u, l] = twoBone(from, target.p, a, b, pole, upper);
  out[upper] = { q: qmul(qinv(parentQ), u) };
  out[lower] = { q: qmul(qinv(u), l) };
  out[end] = { q: qmul(qinv(l), target.q) };
}

// One foot of a walk at phase ph: planted and sliding back at walking speed for the first half, swinging forward for the rest.
// rest: the standing foot { p, q }; x: how far out it walks; step: half the stride; lift: height; pitch: degrees the toes rise.
export function walkFoot(rest, ph, { x, step, lift, pitch }) {
  ph %= 1;
  const swing = ph >= 0.5, k = swing ? (ph - 0.5) * 2 : ph * 2, up = swing ? Math.sin(k * Math.PI) : 0;
  const z = swing ? -step + 2 * step * smooth(k) : step - 2 * step * k;
  return { p: [x, rest.p[1] + up * lift, z + rest.p[2]], q: qmul(rest.q, euler([up * pitch, 0, 0])) };
}

// ---------------------------------------------------------------------------
// Faces of the convex solids
// ---------------------------------------------------------------------------
const edge = f => Object.assign(f, { edge: true });

function boxFaces([w, h, d], bev, top, bot, place) {
  const half = [w / 2, h / 2, d / 2];
  // Corner point pulled in by the bevel on every axis except `keep`.
  const v = (sg, keep) => {
    const p = sg.map((s, a) => s * (half[a] - (a === keep ? 0 : bev)));
    const k = p[1] / h + 0.5;
    return place([p[0] * (bot[0] + (top[0] - bot[0]) * k), p[1], p[2] * (bot[1] + (top[1] - bot[1]) * k)]);
  };
  const faces = [];
  for (let a = 0; a < 3; a++) {
    const b = (a + 1) % 3, c = (a + 2) % 3;
    const sg = (sa, sb, sc) => { const r = []; r[a] = sa; r[b] = sb; r[c] = sc; return r; };
    for (const s of [-1, 1]) faces.push([[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([p, q]) => v(sg(s, p, q), a)));
    if (bev) for (const p of [-1, 1]) for (const q of [-1, 1]) {   // the edge running along axis a
      faces.push(edge([v(sg(-1, p, q), b), v(sg(1, p, q), b), v(sg(1, p, q), c), v(sg(-1, p, q), c)]));
    }
  }
  if (bev) for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) {
    faces.push(edge([0, 1, 2].map(k => v([x, y, z], k))));
  }
  return faces;
}

function tubeFaces(r0, r1, length, sides, place) {
  const ring = (r, y) => Array.from({ length: sides }, (_, i) => {
    const a = (i + 0.5) / sides * Math.PI * 2;
    return place([Math.cos(a) * r, y, Math.sin(a) * r]);
  });
  const a = ring(r0, -length / 2), b = ring(r1, length / 2);
  return [a, b, ...a.map((p, i) => [p, a[(i + 1) % sides], b[(i + 1) % sides], b[i]])];
}
const AXES = { x: p => [p[1], p[0], p[2]], y: p => p, z: p => [p[0], p[2], p[1]] };

// Convex polygon grown outward by d, edge by edge.
function grow(pts, d) {
  const area = pts.reduce((s, p, i) => { const q = pts[(i + 1) % pts.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0);
  const sg = Math.sign(area);
  const lines = pts.map((p, i) => {
    const q = pts[(i + 1) % pts.length], l = Math.hypot(q[0] - p[0], q[1] - p[1]);
    const nx = sg * (q[1] - p[1]) / l, ny = -sg * (q[0] - p[0]) / l;
    return [nx, ny, nx * p[0] + ny * p[1] + d];
  });
  return lines.map((b, i) => {
    const a = lines.at(i - 1), det = a[0] * b[1] - a[1] * b[0];
    return [(a[2] * b[1] - a[1] * b[2]) / det, (a[0] * b[2] - a[2] * b[0]) / det];
  });
}
function slabFaces(pts, lo, hi, bev, place) {
  const mid = mul(pts.reduce((a, p) => [a[0] + p[0], a[1] + p[1], 0], [0, 0, 0]), 1 / pts.length);
  const reach = Math.min(...pts.map(p => Math.hypot(p[0] - mid[0], p[1] - mid[1])));
  const k = 1 - bev / reach;
  const ring = (w, f) => pts.map(p => place(mid[0] + (p[0] - mid[0]) * f, mid[1] + (p[1] - mid[1]) * f, w));
  const rings = bev ? [ring(lo, k), ring(lo + bev, 1), ring(hi - bev, 1), ring(hi, k)] : [ring(lo, 1), ring(hi, 1)];
  const faces = [rings[0], rings.at(-1)];
  for (let r = 1; r < rings.length; r++) for (let i = 0; i < pts.length; i++) {
    const j = (i + 1) % pts.length, f = [rings[r - 1][i], rings[r - 1][j], rings[r][j], rings[r][i]];
    faces.push(bev && r !== 2 ? edge(f) : f);
  }
  return faces;
}
export const SIDES = [['L', 1], ['R', -1]];   // the mech's left is +X
export const flat = { bev: 0, line: false };
export const mirror = (pts, s) => pts.map(([x, y]) => [x * s, y]);

// Fire for a joint's part p, growing from its origin: `glowHot` at the source, `glow` toward the tips, no outline.
// Scale the joint (s) to show it.
const bare = { sides: 8, line: false };
export function addJet(p, dir, size = 1) {
  const at = d => mul(dir, d * size);
  p.pipe('glowHot', at(-0.02), at(0.5), 0.13 * size, 0.1 * size, bare);
  p.pipe('glow', at(0.4), at(1.15), 0.14 * size, 0.01, bare);
}
export function addFlash(p, size = 1) {     // muzzle flash toward +Z
  p.pipe('glowHot', [0, 0, 0], [0, 0, 0.45 * size], 0.2 * size, 0.13 * size, bare);
  p.pipe('glow', [0, 0, 0.4 * size], [0, 0, 0.9 * size], 0.15 * size, 0.01, bare);
  for (let i = 0; i < 6; i++) {
    const a = (i + 0.5) / 6 * Math.PI * 2, ray = (r, z) => [Math.cos(a) * r * size, Math.sin(a) * r * size, z * size];
    p.pipe('glowHot', ray(0.05, 0.1), ray(0.32, 0.18), 0.13 * size, 0.085 * size, bare);
    p.pipe('glow', ray(0.3, 0.175), ray(0.58, 0.26), 0.1 * size, 0.01, bare);
  }
}
// A shot's flash or recoil: 0 until t = at (put that on a keyframe), then 1 and dying away at `rate`.
export const burst = (t, at, rate) => (t < at - 1e-6 || t > at + 0.3 ? 0 : Math.exp((at - t) * rate));
export function addExplosion(p, size = 1, glow = 'glow', glowHot = 'glowHot') {
  const g = (1 + Math.sqrt(5)) / 2, dirs = [];       // the 12 corners of an icosahedron
  for (const a of [-1, 1]) for (const b of [-g, g]) dirs.push([0, a, b], [a, b, 0], [b, 0, a]);
  for (const d of dirs.map(norm)) {
    p.pipe(glowHot, [0, 0, 0], mul(d, 0.3 * size), 0.17 * size, 0.1 * size, bare);
    p.pipe(glow, mul(d, 0.28 * size), mul(d, 0.62 * size), 0.115 * size, 0.01, bare);
  }
}
// Size of a steady jet flame at t of a looping clip.
export const flicker = t => 1 + 0.16 * Math.sin(t * Math.PI * 8) + 0.08 * Math.sin(t * Math.PI * 12);

// ---------------------------------------------------------------------------
// Organic shapes on top of the convex solids
// ---------------------------------------------------------------------------
const DEG = 180 / Math.PI;
// Euler angles (the kit's X, Z, Y order) of a basis; slabs only take angles.
const angles = (x, y, z) => [Math.atan2(-z[1], y[1]) * DEG, Math.atan2(-x[2], x[0]) * DEG, Math.asin(Math.max(-1, Math.min(1, x[1]))) * DEG];
// Convex outline pts ([across, along] from `at`) lying along `dir`, facing `normal`, `thick` deep, cut like a gem.
export function plate(p, mat, pts, at, dir, normal, thick, o = {}) {
  const y = norm(dir), x = norm(cross(y, normal)), z = cross(x, y);
  const m = mul(pts.reduce((a, q) => [a[0] + q[0], a[1] + q[1]], [0, 0]).concat(0), 1 / pts.length);
  const c = add(at, add(mul(x, m[0]), mul(y, m[1])));
  p.slab(mat, 'z', pts.map(q => [c[0] + q[0] - m[0], c[1] + q[1] - m[1]]), c[2] - thick / 2, c[2] + thick / 2, { bev: thick * 0.5, ...o, rot: angles(x, y, z) });
}
// Pointed plate: base at `at`, tip along dir.
export const leaf = (p, mat, at, dir, normal, l, w, thick = 0.12, o) => plate(p, mat,
  [[-0.3 * w, 0], [0.3 * w, 0], [0.5 * w, 0.36 * l], [0.34 * w, 0.72 * l], [0.05 * w, l], [-0.05 * w, l], [-0.34 * w, 0.72 * l], [-0.5 * w, 0.36 * l]], at, dir, normal, thick, o);
export const oval = (rx, ry, n = 10) => Array.from({ length: n }, (_, i) => { const a = (i + 0.5) / n * Math.PI * 2; return [Math.cos(a) * rx, Math.sin(a) * ry]; });
// Muscle: an oval lying along `dir`, facing `normal`.
export const muscle = (p, mat, c, dir, normal, w, l, thick, o) => plate(p, mat, oval(w / 2, l / 2, o?.n), c, dir, normal, thick, { bev: thick * 0.36, ...o });
// Curved horn or claw through pts, w wide (along `side`) and d deep at each of them.
export function horn(p, mat, pts, w, d, side, o = {}) {
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], y = norm(sub(b, a)), z = norm(cross(side, y)), x = cross(y, z), last = i === pts.length - 1;
    const bev = Math.min(w[i - 1], d[i - 1]) * 0.47, L = len(sub(b, a)), more = i > 1 ? bev : 0, after = last ? 0 : bev;
    const at = (v, q) => v[i - 1] + (v[i] - v[i - 1]) * q / L, size = q => [at(w, q), at(d, q)], [w0, d0] = size(-more), [w1, d1] = size(L + after);
    p.box(mat, add(a, mul(y, (L + after - more) / 2)), [w0, L + more + after, d0], { bev, top: [w1 / w0, d1 / d0], ...o, q: qbasis(x, y, z) });
  }
}
// Round claw through pts with radii r.
export function claw(p, mat, pts, r, sides = 6) {
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], last = i === pts.length - 1;
    p.pipe(mat, a, last ? b : add(b, mul(norm(sub(b, a)), r[i] * 0.3)), r[i - 1], r[i], { sides });
  }
}
// A point or direction on the side s (1: as given, -1: mirrored).
export const mirrorX = (s, v) => [v[0] * s, v[1], v[2]];

// ---------------------------------------------------------------------------
// Free meshes: one surface through rings of points, outlined only at its silhouette. The builder keeps them per joint and hands them over
// as that joint's `geo` in solve().
// ---------------------------------------------------------------------------
// Adds a convex face to geo ({ material: { pos, nrm, idx } }).
export function addFace(geo, materials, mat, pts, nrs) {
  if (!materials[mat]) throw new Error('no material ' + mat);
  const g = geo[mat] ||= { pos: [], nrm: [], idx: [] }, base = g.pos.length / 3;
  pts.forEach((p, i) => { g.pos.push(...p); g.nrm.push(...nrs[i]); });
  for (let i = 2; i < pts.length; i++) g.idx.push(base, base + i - 1, base + i);
}
// rings: lists of the same number of points. paint({ i: ring, k: side, c: middle of the rings }, normal, middle) => material; face(mat, pts,
// normals) takes each face. first, last: how that end is closed: a point (the tip of a cone over it), 'flat', or nothing for an end buried
// in another shape, which gets no outline. line: the outline's width; soft: smooth normals.
export function skinRings(rings, { first, last, line, soft, paint, face }) {
  const n = rings[0].length, quads = [], mid = r => mul(r.reduce(add), 1 / r.length), all = [...rings];
  for (let i = 1; i < rings.length; i++) for (let k = 0; k < n; k++) quads.push({ i: i - 1, k, at: [[i - 1, k], [i - 1, (k + 1) % n], [i, (k + 1) % n], [i, k]], c: lerp(mid(rings[i - 1]), mid(rings[i]), 0.5) });
  for (const [tip, r] of [[first, 0], [last, rings.length - 1]]) if (tip) {
    all.push([tip === 'flat' ? mid(rings[r]) : tip]);
    for (let k = 0; k < n; k++) quads.push({ i: r, k, at: r ? [[r, k], [r, (k + 1) % n], [all.length - 1, 0]] : [[all.length - 1, 0], [r, (k + 1) % n], [r, k]], c: mid(rings[r ? r - 1 : 1]) });
  }
  const P = ([i, k]) => all[i][k], sums = all.map(r => r.map(() => [0, 0, 0]));
  let out = 0;
  for (const q of quads) {
    const [a, b, c, d] = q.at.map(P);
    q.n = mul(d ? cross(sub(c, a), sub(d, b)) : cross(sub(b, a), sub(c, a)), 0.5);
    out += dot(q.n, sub(mul(add(a, c), 0.5), q.c));
  }
  for (const q of quads) {
    if (out < 0) { q.n = mul(q.n, -1); q.at.reverse(); }
    for (const [i, k] of q.at) sums[i][k] = add(sums[i][k], q.n);
  }
  const N = ([i, k]) => (len(sums[i][k]) > 1e-9 ? norm(sums[i][k]) : [0, 1, 0]);
  for (const q of quads) {
    if (len(q.n) < 1e-7) continue;
    const pts = q.at.map(P), nr = norm(q.n);
    face(paint(q, nr, mid(pts)), pts, soft ? q.at.map(N) : pts.map(() => nr));
    if (!line || (q.i === 0 && !first) || (q.i === rings.length - 2 && !last)) continue;
    const hull = q.at.map(v => add(P(v), mul(N(v), line))).reverse();
    face('outline', hull, hull.map(() => mul(nr, -1)));
  }
}
// A closed ring from its right half (top to bottom), and the index in that half of a side of it.
export const ring = half => [...half, ...half.slice(1, -1).reverse().map(([x, y, z]) => [-x, y, z])];
export const ringSide = (k, half) => Math.min(k, 2 * half - 3 - k);
// Row i (fractions between rows) of a table of numbers.
export const between = (table, i) => { const j = Math.min(table.length - 2, Math.floor(i)); return lerp(table[j], table[j + 1], i - j); };
// The lower jaw's line from its hinge gape to chin ([y, z]): (d along it, x, up from it) => point.
export function jawLine(gape, chin) {
  const rim = norm([0, chin[0] - gape[0], chin[1] - gape[1]]), up = [0, rim[2], -rim[1]];
  return (d, x, h) => add([x, gape[0], gape[1]], add(mul(rim, d), mul(up, h)));
}

const linear = hex => [16, 8, 0].map(sh => {
  const c = (hex >> sh & 255) / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
});

// ---------------------------------------------------------------------------
// Death, shared by every mech: hit and staggering, down on the knees, then face down with the weapon dropped alongside.
// ---------------------------------------------------------------------------
// Value at t of a key table [[t, value, ease?], ...]. The ease into a key: 'fall' speeds up, 'out' slows down, 'even' does neither, none eases both ways.
const EASE = { fall: k => k * k, out: k => 1 - (1 - k) ** 2, even: k => k };
export function track(t, keys) {
  const i = Math.max(0, Math.min(keys.length - 2, keys.findLastIndex(k => k[0] <= t + 1e-9)));
  const [a, b] = [keys[i], keys[i + 1]], e = (EASE[b[2]] || smooth)(Math.min(1, Math.max(0, (t - a[0]) / (b[0] - a[0]))));
  return typeof a[1] === 'number' ? a[1] + (b[1] - a[1]) * e : lerp(a[1], b[1], e);
}
const within = (from, to, max) => { const d = sub(to, from), l = len(d); return l <= max ? to : add(from, mul(d, max / l)); };
const HIT = 0.08, DROP = 0.2, KNEES = 0.42, TIP = 0.52, DOWN = 0.72, BOUNCE = 0.78, STILL = 0.85;

// rig, in model space unless noted: { hips, torso: joints at rest; hip(s), leg: its reach; shoulder(s), arm: its reach;
//   clear: how far the weapon arm swings out before it lets go (torso space); foot(s): standing { p, q }; hands: { L, R } and weapon: rest { p, q } relative to the torso; dropped: { p, q } of the weapon;
//   toes: how far the ankles lift as the feet roll over; knees: [hips y, z] and ankle: [x, y, z] kneeling; prone: [hips y, z], heel: [x, y, z] and palms: { L, R } lying }
// Returns { hips (offset), pelvis, lean, head, feet, hands, weapon, frame: the torso's { p, q } }, all in model space.
export function collapse(t, rig) {
  const frame = u => {
    const [ky, kz] = rig.knees, [py, pz] = rig.prone, [x, y, z] = rig.hips;
    const hips = track(u, [[0, [x, y, z]], [HIT, [x, y - 0.06, z - 0.14]], [DROP, [x, y - 0.2, z + 0.02]], [KNEES, [x, ky, z + kz], 'fall'],
      [TIP, [x, ky, z + kz + 0.04]], [DOWN, [x, py, z + pz], 'fall'], [BOUNCE, [x, py + 0.07, z + pz]], [STILL, [x, py, z + pz], 'fall'], [1, [x, py, z + pz]]]);
    if (u > TIP && u < DOWN) hips[2] = z + kz + 0.04 + (pz - kz - 0.04) * Math.sqrt((u - TIP) / (DOWN - TIP));   // forward before down: the legs trail straight
    const pitch = (...v) => track(u, [0, HIT, DROP, KNEES, TIP, DOWN, BOUNCE, STILL, 1].map((k, i) => [k, v[i], i === 5 ? 'fall' : '']));
    const pelvis = euler([pitch(0, -4, 4, 4, 12, 88, 86, 88, 88), 0, 0]);
    const lean = euler([pitch(0, -15, 14, 16, 30, 90, 85, 90, 90), 0, 0]);
    const turn = track(u, [[0, 0], [TIP, 0], [DOWN, 14], [1, 14]]);
    const head = qmul(euler([0, turn, 0]), euler([pitch(0, -26, 22, 34, 46, 74, 62, 76, 76), 0, 0]));
    return { hips, pelvis, lean, head, p: add(hips, qrot(pelvis, sub(rig.torso, rig.hips))) };
  };
  const now = frame(t), out = (o, f) => ({ p: add(f.p, qrot(f.lean, o.p)), q: qmul(f.lean, o.q) });
  const feet = {}, hands = {};
  const loose = frame(DROP), gone = track(t, [[0, 0], [DROP, 0], [TIP, 1], [1, 1]]), sink = Math.max(0, Math.min(1, (t - DROP) / (TIP - 0.04 - DROP))) ** 2;
  // The weapon arm swings clear of the body before it lets go.
  const clear = mul(rig.clear || [0, 0, 0], track(t, [[0, 0], [DROP, 1], [1, 1]])), carried = o => ({ p: add(o.p, clear), q: o.q });
  const held = out(carried(rig.weapon), t < DROP ? now : loose), slide = lerp(held.p, rig.dropped.p, gone);
  const weapon = { p: [held.p[0] + (rig.dropped.p[0] - held.p[0]) * Math.sqrt(gone), held.p[1] + (rig.dropped.p[1] - held.p[1]) * sink, slide[2]], q: nlerp(held.q, rig.dropped.q, Math.sqrt(gone)) };
  for (const [k, s] of [['L', 1], ['R', -1]]) {
    const up = rig.foot(s), [ax, ay, az] = rig.ankle, [hx, hy, hz] = rig.heel;
    const p = track(t, [[0, up.p], [DROP, up.p], [KNEES, [s * ax, ay, az]], [TIP, [s * ax, ay, az]], [0.58, [s * hx, hy, hz]], [1, [s * hx, hy, hz]]]);
    const roll = track(t, [[0, 0], [DROP, 0], [KNEES, 1], [1, 1]]);
    p[1] += rig.toes * Math.sin(roll * Math.PI);                        // the toes swing under the ankle
    feet[k] = {
      p: within(add(now.hips, qrot(now.pelvis, sub(rig.hip(s), rig.hips))), p, rig.leg - 0.005),
      q: qmul(euler([0, s * 10, 0]), euler([track(t, [[0, 0], [DROP, 0], [KNEES, 150], [DOWN, 166], [1, 166]]), 0, 0])),
    };
    const root = sub(rig.shoulder(s), rig.torso), hang = v => add(root, mul([s * v[0], v[1], v[2]], rig.arm));
    const back = qinv(now.lean), palm = qrot(back, sub(rig.palms[k], now.p));
    const free = k === 'R' ? DROP : HIT;                             // when the hand lets go
    const grip = k === 'R' ? add(rig.hands.R.p, clear) : rig.hands.L.p;
    const at = track(t, [[0, grip], [free, grip], [0.32, hang([0.36, -0.6, 0.3])], [KNEES, hang([0.28, -0.76, 0.22])],
      [TIP, hang([0.24, -0.78, 0.3])], [DOWN, palm], [1, palm]]);
    const q = nlerp(qmul(now.lean, rig.hands[k].q), euler([0, s * 24, 0]), track(t, [[0, 0], [free, 0], [KNEES, 1], [1, 1]]));
    hands[k] = { p: add(now.p, qrot(now.lean, within(root, at, rig.arm - 0.02))), q };
  }
  return { hips: sub(now.hips, rig.hips), pelvis: now.pelvis, lean: now.lean, head: now.head, feet, hands, weapon, frame: { p: now.p, q: now.lean } };
}
// Sizes of the three explosions of the fall, on the torso: chest, shoulder, back.
export const blasts = t => [burst(t, 2 / 40, 11), 0.8 * burst(t, 9 / 40, 12) + 0.7 * burst(t, 20 / 40, 12), 1.25 * burst(t, 29 / 40, 9) * Math.min(1, (1 - t) * 8)];

// ---------------------------------------------------------------------------
// A mech under construction. materials: { name: { color, emissive?, unlit? } }, with an `outline` entry for the dark
// inverted-hull outline (`outline` thick; 0 leaves it out). edges: { material: [top, bottom] } are the materials painted on
// that material's chamfers, lit along top edges and dark along bottom ones, like the pixel art.
// ---------------------------------------------------------------------------
export function createMech({ name, title, materials, edges = {}, outline = 0.032 }) {
  const nodes = [], nodeIndex = {}, solids = [];
  function node(id, parent, translation = [0, 0, 0]) {
    nodeIndex[id] = nodes.length;
    nodes.push({ name: id, parent, t: translation, q: [0, 0, 0, 1], geo: {} });
  }
  const N = id => nodes[nodeIndex[id]];

  // One side's arm and leg joints, for any two-armed or two-legged rig. at: the shoulder relative to the torso, the hip relative to the hips.
  function armJoints(k, at, upper, fore) {
    node('upperArm' + k, 'torso', at);
    node('foreArm' + k, 'upperArm' + k, [0, -upper, 0]);
    node('hand' + k, 'foreArm' + k, [0, -fore, 0]);
  }
  function legJoints(k, at, thigh, shin) {
    node('thigh' + k, 'hips', at);
    node('shin' + k, 'thigh' + k, [0, -thigh, 0]);
    node('foot' + k, 'shin' + k, [0, -shin, 0]);
  }

  // The skeleton every mech shares: adds root, hips, torso and head, and returns
  //   limbs(k, s): adds one side's arm and leg joints; arm(...) and leg(...): solve them with IK into `out`.
  // UPPER, FORE, THIGH, SHIN: bone lengths; HIPS, TORSO, HEAD and shoulder(s), hip(s): joints in model space at rest.
  function rig({ UPPER, FORE, THIGH, SHIN, HIPS, TORSO, HEAD, shoulder, hip }) {
    node(name, null);
    node('hips', name, HIPS);
    node('torso', 'hips', sub(TORSO, HIPS));
    node('head', 'torso', sub(HEAD, TORSO));
    return {
      limbs(k, s) {
        armJoints(k, sub(shoulder(s), TORSO), UPPER, FORE);
        legJoints(k, sub(hip(s), HIPS), THIGH, SHIN);
      },
      // hand: { p, q } in the space `torso` ({ p, q }) is given in; without it, relative to the torso. elbow: the way it points,
      // relative to the torso.
      arm(out, k, s, hand, elbow, torso = { p: [0, 0, 0], q: ID }) {
        const from = add(torso.p, qrot(torso.q, sub(shoulder(s), TORSO)));
        solveLimb(out, ['upperArm' + k, 'foreArm' + k, 'hand' + k], torso.q, from, hand, UPPER, FORE, qrot(torso.q, elbow));
      },
      // hips and foot: { p, q } in model space.
      leg(out, k, s, foot, hips) {
        const from = add(hips.p, qrot(hips.q, sub(hip(s), HIPS)));
        solveLimb(out, ['thigh' + k, 'shin' + k, 'foot' + k], hips.q, from, foot, THIGH, SHIN, qrot(hips.q, [s * 0.18, 0, 1]));
      },
    };
  }

  // A chain of joints for a tail, neck or tentacle: id0, id1, ... at `points` (model space at rest), the first hanging from
  // `parent`, whose own joint is at `origin`. Draw segment i with part(ids[i], points[i]); bend it by rotating each joint. Returns the ids.
  function chain(id, parent, origin, points) {
    return points.map((p, i) => { node(id + i, i ? id + (i - 1) : parent, sub(p, i ? points[i - 1] : origin)); return id + i; });
  }

  function emit(n, mat, faces, center, flip) {
    if (!flip) solids.push({ n, center, faces });
    for (const f of faces) {
      let nr = cross(sub(f[1], f[0]), sub(f[2], f[0]));
      if (len(nr) < 1e-9) continue;
      nr = norm(nr);
      const mid = mul(f.reduce(add), 1 / f.length);
      let pts = f;
      if (dot(nr, sub(mid, center)) < 0) { nr = mul(nr, -1); pts = [...f].reverse(); }
      const m = f.edge && edges[mat] && Math.abs(nr[1]) > 0.35 ? edges[mat][nr[1] > 0 ? 0 : 1] : mat;
      if (flip) { nr = mul(nr, -1); pts = [...pts].reverse(); }
      const g = N(n).geo[m] ||= { pos: [], nrm: [], idx: [] };
      const base = g.pos.length / 3;
      for (const p of pts) { g.pos.push(...p); g.nrm.push(...nr); }
      for (let i = 2; i < pts.length; i++) g.idx.push(base, base + i - 1, base + i);
    }
  }

  // A finished mesh, { material: { pos, nrm, idx } }, added to joint n; pieces: the face lists of its convex pieces, for the overlap check.
  function mesh(n, geo, pieces = []) {
    Object.assign(N(n).geo, geo);
    for (const faces of pieces) { const pts = faces.flat(); solids.push({ n, faces, center: mul(pts.reduce(add), 1 / pts.length) }); }
  }

  // Box centred at c. o: rot (degrees) or q, bev, top / bot ([x, z] scale of that end), line (outline on/off).
  function box(n, mat, c, size, o = {}) {
    const { rot, q = rot && euler(rot), bev = 0.05, top = [1, 1], bot = [1, 1], line = true } = o;
    const place = p => add(q ? qrot(q, p) : p, c);
    emit(n, mat, boxFaces(size, bev, top, bot, place), c);
    if (line && outline) emit(n, 'outline', boxFaces(size.map(v => v + outline * 2), bev, top, bot, place), c, true);
  }

  // Prism along an axis ('x', 'y', 'z') or, with o.q, along that rotation's +Y; r1 is the radius at the + end.
  function tube(n, mat, c, r, length, axis, o = {}) {
    const { r1 = r, sides = 10, line = true, q } = o;
    const place = p => add(q ? qrot(q, p) : AXES[axis](p), c);
    emit(n, mat, tubeFaces(r, r1, length, sides, place), c);
    if (line && outline) emit(n, 'outline', tubeFaces(r + outline, r1 + outline, length + outline * 2, sides, place), c, true);
  }

  // Convex outline extruded from w0 to w1. Axis 'x': pts are side-view [z, y]; axis 'z': pts are front-view [x, y].
  // o.narrow: how much thinner the extrusion gets from the bottom of the outline to its top (0..1).
  function slab(n, mat, axis, pts, w0, w1, o = {}) {
    const { bev = 0.05, line = true, rot, narrow = 0, origin = [0, 0, 0] } = o;
    const lo = Math.min(w0, w1), hi = Math.max(w0, w1);
    const q = rot && euler(rot);
    const raw = axis === 'x' ? (a, b, w) => [w, b, a] : (a, b, w) => [a, b, w];
    const m = mul(pts.reduce((a, p) => [a[0] + p[0], a[1] + p[1], 0], [0, 0, 0]), 1 / pts.length);
    const c = raw(m[0], m[1], (lo + hi) / 2);
    const y0 = Math.min(...pts.map(p => p[1])), y1 = Math.max(...pts.map(p => p[1]));
    const thin = (b, w) => (lo + hi) / 2 + (w - (lo + hi) / 2) * (1 - narrow * (b - y0) / (y1 - y0));
    const solid = (a, b, w) => raw(a, b, thin(b, w));
    const place = (a, b, w) => sub(q ? add(c, qrot(q, sub(solid(a, b, w), c))) : solid(a, b, w), origin);
    emit(n, mat, slabFaces(pts, lo, hi, bev, place), sub(c, origin));
    if (line && outline) emit(n, 'outline', slabFaces(grow(pts, outline), lo - outline, hi + outline, bev, place), sub(c, origin), true);
  }

  // Drawing calls for one joint, with positions measured from `origin` (its place in model space at rest, for upright joints).
  function part(n, origin = [0, 0, 0]) {
    const along = (a, b) => { const y = norm(sub(b, a)), x = norm(cross(y, [0.01, 0, 1])); return qbasis(x, y, cross(x, y)); };
    const p = {
      box: (mat, c, size, o) => box(n, mat, sub(c, origin), size, o),
      tube: (mat, c, r, length, axis, o) => tube(n, mat, sub(c, origin), r, length, axis, o),
      slab: (mat, axis, pts, w0, w1, o) => slab(n, mat, axis, pts, w0, w1, { ...o, origin }),
      // Square beam and round pipe from a to b.
      beam: (mat, a, b, w, o) => p.box(mat, mul(add(a, b), 0.5), [w, len(sub(b, a)), w], { bev: 0.02, ...o, q: along(a, b) }),
      pipe: (mat, a, b, r, r1, o) => p.tube(mat, mul(add(a, b), 0.5), r, len(sub(b, a)), null, { r1, ...o, q: along(a, b) }),
      // Round joint cap facing out along x at side s: a ring with a dark square hub.
      cap: (mat, c, r, s) => {
        p.tube(mat, c, r, 0.1, 'x', { sides: 8 });
        p.box('metalDark', [c[0] + s * 0.052, c[1], c[2]], [0.02, r * 0.85, r * 0.85], flat);
      },
    };
    return p;
  }

  // Joint name -> { p, q } in model space for a solved pose.
  function world(solved) {
    const out = {};
    for (const n of nodes) {
      const { t = n.t, q = n.q } = solved[n.name] || {};
      const up = n.parent ? out[n.parent] : { p: [0, 0, 0], q: [0, 0, 0, 1] };
      out[n.name] = { p: add(up.p, qrot(up.q, t)), q: qmul(up.q, q) };
    }
    return out;
  }

  // Whether a joint, or one it hangs from, is scaled away in a solved pose.
  function hidden(solved, id) {
    for (let n = N(id); n; n = n.parent && N(n.parent)) if (solved[n.name]?.s < 0.1) return true;
    return false;
  }

  // How deep the solids of `movers` joints sink into those of `body` joints in one pose: { depth, at }. Hidden joints, and solids smaller
  // than 0.09, are ignored; `margin` fattens the body; `skip(joint, center)` leaves body solids out (where a limb is attached).
  function overlap(solved, movers, body, { margin = 0, skip = () => false } = {}) {
    const W = world(solved);
    let best = { depth: 0, at: '' };
    const pick = names => {
      const shown = names.filter(id => !hidden(solved, id));
      return solids.filter(s => shown.includes(s.n) && prepare(s).reach > 0.09);
    };
    const targets = pick(body).filter(s => !skip(s.n, s.center));
    for (const a of pick(movers)) for (const b of targets) {
      const wa = W[a.n], wb = W[b.n], back = qinv(wb.q);
      const gap = sub(add(wa.p, qrot(wa.q, a.center)), add(wb.p, qrot(wb.q, b.center)));
      if (len(gap) > a.reach + b.reach + margin) continue;
      for (const v of a.samples) {
        const p = qrot(back, sub(add(wa.p, qrot(wa.q, v)), wb.p));
        let depth = Infinity;
        for (const [n, k] of b.planes) {
          depth = Math.min(depth, k + margin - dot(n, p));
          if (depth <= best.depth) break;
        }
        if (depth > best.depth) best = { depth, at: `${a.n} in ${b.n} [${b.center.map(c => c.toFixed(2))}]` };
      }
    }
    return best;
  }
  function prepare(s) {
    if (s.planes) return s;
    const points = [...new Map(s.faces.flat().map(p => [p.map(c => c.toFixed(4)).join(), p])).values()];
    s.reach = Math.max(...points.map(p => len(sub(p, s.center))));
    s.samples = points.flatMap(p => [1, 0.6, 0.2].map(k => add(s.center, mul(sub(p, s.center), k))));
    s.planes = s.faces.flatMap(f => {
      let n = cross(sub(f[1], f[0]), sub(f[2], f[0]));
      if (len(n) < 1e-9) return [];
      n = norm(n);
      if (dot(n, sub(f[0], s.center)) < 0) n = mul(n, -1);
      return [[n, dot(n, f[0])]];
    });
    return s;
  }
  // Lowest point of the mech in one pose, without flames: { y, at }.
  function lowest(solved) {
    const W = world(solved);
    let best = { y: Infinity, at: '' };
    for (const s of solids) {
      if (solved[s.n]?.s !== undefined) continue;
      const w = W[s.n];
      for (const v of prepare(s).samples) {
        const y = w.p[1] + qrot(w.q, v)[1];
        if (y < best.y) best = { y, at: `${s.n} [${s.center.map(c => c.toFixed(2))}]` };
      }
    }
    return best;
  }
  // Prints the overlap (and the lowest point) per frame of every clip. groups: { label: [movers, body, options] }.
  function report({ clips, solve, groups }) {
    for (const [clip, { frames, pose }] of Object.entries(clips)) {
      const low = Array.from({ length: frames / 2 + 1 }, (_, i) => lowest(solve(pose(i * 2 / frames))));
      const worst = low.reduce((a, b) => (b.y < a.y ? b : a));
      console.log(clip.padEnd(8), 'ground'.padEnd(8), low.map(r => r.y.toFixed(2)).join(' '), `| ${worst.at}`);
    }
    for (const [clip, { frames, pose }] of Object.entries(clips)) for (const [label, args] of Object.entries(groups)) {
      const all = Array.from({ length: frames / 2 + 1 }, (_, i) => overlap(solve(pose(i * 2 / frames)), ...args));
      const worst = all.reduce((a, b) => (b.depth > a.depth ? b : a));
      console.log(clip.padEnd(8), label.padEnd(8), all.map(r => r.depth.toFixed(2)).join(' '), worst.at && `| ${worst.at}`);
    }
  }

  // Writes assets/models/<name>.glb and <name>-viewer.html. clips: { name: { time, frames, pose(t 0..1) } } with an `idle`,
  // whose first pose is also the file's rest pose; solve(pose) returns { joint: { q?, t?, s? } }
  // (s: uniform scale; flames and flashes sit at 0 until they show).
  function write({ clips, solve }) {
    const FLOAT = 5126, USHORT = 5123;
    const chunks = [], bufferViews = [], accessors = [];
    let binLength = 0;
    function accessor(data, type, componentType, { target, bounds } = {}) {
      const size = { SCALAR: 1, VEC3: 3, VEC4: 4 }[type];
      const arr = componentType === FLOAT ? new Float32Array(data) : new Uint16Array(data);
      const bytes = Buffer.from(arr.buffer);
      bufferViews.push({ buffer: 0, byteOffset: binLength, byteLength: bytes.length, ...(target && { target }) });
      const pad = (4 - bytes.length % 4) % 4;
      chunks.push(bytes, Buffer.alloc(pad));
      binLength += bytes.length + pad;
      const acc = { bufferView: bufferViews.length - 1, componentType, count: data.length / size, type };
      if (bounds) {
        acc.min = Array(size).fill(Infinity); acc.max = Array(size).fill(-Infinity);
        arr.forEach((v, i) => { acc.min[i % size] = Math.min(acc.min[i % size], v); acc.max[i % size] = Math.max(acc.max[i % size], v); });
      }
      accessors.push(acc);
      return accessors.length - 1;
    }

    const matNames = Object.keys(materials).filter(m => m !== 'outline' || outline);
    const gltfMaterials = matNames.map(name => {
      const m = materials[name];
      return {
        name,
        pbrMetallicRoughness: { baseColorFactor: [...linear(m.color), 1], metallicFactor: 0, roughnessFactor: 0.85 },
        ...(m.emissive && { emissiveFactor: linear(m.emissive) }),
        ...(m.unlit && { extensions: { KHR_materials_unlit: {} } }),
      };
    });

    // The file's own node transforms hold the first idle frame.
    for (const [joint, tr] of Object.entries(solve(clips.idle.pose(0)))) Object.assign(N(joint), tr);

    const meshes = [];
    let triangles = 0;
    const gltfNodes = nodes.map((n, i) => {
      const out = { name: n.name, translation: n.t, rotation: n.q, ...(n.s !== undefined && { scale: [n.s, n.s, n.s] }) };
      const children = nodes.flatMap((c, j) => (c.parent === n.name ? [j] : []));
      if (children.length) out.children = children;
      const prims = Object.entries(n.geo).map(([mat, g]) => {
        if (g.pos.length / 3 > 65535) throw new Error(`${n.name}/${mat}: too many vertices for 16-bit indices`);
        triangles += g.idx.length / 3;
        return {
          attributes: { POSITION: accessor(g.pos, 'VEC3', FLOAT, { target: 34962, bounds: true }), NORMAL: accessor(g.nrm, 'VEC3', FLOAT, { target: 34962 }) },
          indices: accessor(g.idx, 'SCALAR', USHORT, { target: 34963 }),
          material: matNames.indexOf(mat),
        };
      });
      if (prims.length) { out.mesh = meshes.length; meshes.push({ name: n.name, primitives: prims }); }
      return out;
    });

    const animations = Object.entries(clips).map(([clipName, clip]) => {
      const times = [], tracks = {};
      for (let f = 0; f <= clip.frames; f++) {
        times.push(f / clip.frames * clip.time);
        for (const [joint, tr] of Object.entries(solve(clip.pose(f / clip.frames)))) {
          const tk = tracks[joint] ||= { rotation: [], translation: [], scale: [], last: null };
          const q = tk.last && tr.q?.reduce((s, v, i) => s + v * tk.last[i], 0) < 0 ? tr.q.map(v => -v) : tr.q;
          tk.last = q;
          if (q) tk.rotation.push(...q);
          if (tr.t) tk.translation.push(...tr.t);
          if (tr.s !== undefined) tk.scale.push(tr.s, tr.s, tr.s);
        }
      }
      const input = accessor(times, 'SCALAR', FLOAT, { bounds: true });
      const samplers = [], channels = [];
      for (const [joint, tk] of Object.entries(tracks)) for (const p of ['rotation', 'translation', 'scale']) {
        if (!tk[p].length) continue;
        channels.push({ sampler: samplers.length, target: { node: nodeIndex[joint], path: p } });
        samplers.push({ input, output: accessor(tk[p], p === 'rotation' ? 'VEC4' : 'VEC3', FLOAT), interpolation: 'LINEAR' });
      }
      return { name: clipName, channels, samplers };
    });

    const gltf = {
      asset: { version: '2.0', generator: `tools/models/build-${name}-model.mjs` },
      ...(outline && { extensionsUsed: ['KHR_materials_unlit'] }),
      scene: 0,
      scenes: [{ name, nodes: [0] }],
      nodes: gltfNodes, meshes, materials: gltfMaterials, animations, accessors, bufferViews,
      buffers: [{ byteLength: binLength }],
    };
    const chunk = (type, data, fill) => {
      const body = Buffer.concat([data, Buffer.alloc((4 - data.length % 4) % 4, fill)]);
      const head = Buffer.alloc(8);
      head.writeUInt32LE(body.length, 0); head.write(type, 4, 'latin1');
      return Buffer.concat([head, body]);
    };
    const body = Buffer.concat([chunk('JSON', Buffer.from(JSON.stringify(gltf)), 0x20), chunk('BIN\0', Buffer.concat(chunks), 0)]);
    const header = Buffer.alloc(12);
    header.write('glTF', 0, 'latin1'); header.writeUInt32LE(2, 4); header.writeUInt32LE(12 + body.length, 8);
    const glb = Buffer.concat([header, body]);

    fs.mkdirSync(OUT, { recursive: true });
    fs.writeFileSync(path.join(OUT, `${name}.glb`), glb);
    const viewer = fs.readFileSync(path.join(HERE, 'viewer.html'), 'utf8').replaceAll('__TITLE__', title);
    fs.writeFileSync(path.join(OUT, `${name}-viewer.html`), viewer.replace('__GLB_BASE64__', () => glb.toString('base64')));
    console.log(`${name}.glb: ${(glb.length / 1024).toFixed(0)} KB, ${triangles} triangles, ${nodes.length} nodes, clips: ${Object.keys(clips).join(', ')}`);
  }

  return { node, chain, armJoints, legJoints, part, mesh, rig, world, overlap, report, write };
}
