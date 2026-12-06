// Signed-distance primitives and the small amount of 3D math the hero rigs need.
// Space: meters, y up, the hero's feet at the origin facing +z, the hero's right hand on -x.

export const len3 = (x, y, z) => Math.sqrt(x * x + y * y + z * z);
export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const norm = (a) => { const l = Math.hypot(...a) || 1; return mul(a, 1 / l); };
export const lerp3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

// ------------------------------------------------------------------ rigid transforms { R: row-major 3×3, t }
export const IDENT = { R: [1, 0, 0, 0, 1, 0, 0, 0, 1], t: [0, 0, 0] };
// rotation from pitch (about x, positive tips the top toward +z), yaw (about y) and roll (about z), applied roll→pitch→yaw
export function rot(pitch = 0, yaw = 0, roll = 0) {
  const cp = Math.cos(pitch), sp = Math.sin(pitch), cy = Math.cos(yaw), sy = Math.sin(yaw), cr = Math.cos(roll), sr = Math.sin(roll);
  const P = [1, 0, 0, 0, cp, -sp, 0, sp, cp], Y = [cy, 0, sy, 0, 1, 0, -sy, 0, cy], Z = [cr, -sr, 0, sr, cr, 0, 0, 0, 1];
  return mm(Y, mm(P, Z));
}
function mm(A, B) {
  const C = new Array(9);
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) C[i * 3 + j] = A[i * 3] * B[j] + A[i * 3 + 1] * B[3 + j] + A[i * 3 + 2] * B[6 + j];
  return C;
}
const mv = (R, v) => [R[0] * v[0] + R[1] * v[1] + R[2] * v[2], R[3] * v[0] + R[4] * v[1] + R[5] * v[2], R[6] * v[0] + R[7] * v[1] + R[8] * v[2]];
const mtv = (R, v) => [R[0] * v[0] + R[3] * v[1] + R[6] * v[2], R[1] * v[0] + R[4] * v[1] + R[7] * v[2], R[2] * v[0] + R[5] * v[1] + R[8] * v[2]];
export const apply = (M, p) => add(mv(M.R, p), M.t);
export const unapplyDir = (M, v) => mtv(M.R, v);
export const compose = (A, B) => ({ R: mm(A.R, B.R), t: add(mv(A.R, B.t), A.t) });
// a bone: rotate `R` about `pivot` (in the parent's rest space), then move by `offset`
export const bone = (parent, pivot, R, offset = [0, 0, 0]) =>
  compose(parent, { R, t: sub(add(pivot, offset), mv(R, pivot)) });
// world point -> the transform's local space, as a flat function for the inner loop
export function inverter(M) {
  const R = M.R, t = M.t;
  return (x, y, z) => { const a = x - t[0], b = y - t[1], c = z - t[2]; return [R[0] * a + R[3] * b + R[6] * c, R[1] * a + R[4] * b + R[7] * c, R[2] * a + R[5] * b + R[8] * c]; };
}

// two-bone IK: the middle joint for a chain from `a` reaching toward `target`, bending toward `pole`
export function ik(a, target, l1, l2, pole) {
  let d = sub(target, a), dl = Math.hypot(...d);
  dl = Math.max(1e-4, Math.min(dl, (l1 + l2) * 0.999));
  const dir = norm(d), along = (l1 * l1 - l2 * l2 + dl * dl) / (2 * dl), h = Math.sqrt(Math.max(0, l1 * l1 - along * along));
  const pv = norm(sub(pole, mul(dir, dot(pole, dir))));
  return add(add(a, mul(dir, along)), mul(pv, h));
}

// ------------------------------------------------------------------ primitives (each returns f(x, y, z) -> distance)
export const sphere = (c, r) => (x, y, z) => len3(x - c[0], y - c[1], z - c[2]) - r;
export const ellipsoid = (c, r) => (x, y, z) => {
  const px = (x - c[0]) / r[0], py = (y - c[1]) / r[1], pz = (z - c[2]) / r[2];
  const k0 = len3(px, py, pz), k1 = len3(px / r[0], py / r[1], pz / r[2]);
  return k0 * (k0 - 1) / (k1 || 1e-6);
};
// IQ's round cone between two points (radius r1 at a, r2 at b)
export function roundCone(a, b, r1, r2) {
  const ba = sub(b, a), l2 = dot(ba, ba) || 1e-8, rr = r1 - r2, a2 = l2 - rr * rr, il2 = 1 / l2;
  return (x, y, z) => {
    const p0 = x - a[0], p1 = y - a[1], p2 = z - a[2];
    const yv = p0 * ba[0] + p1 * ba[1] + p2 * ba[2], zv = yv - l2;
    const x0 = p0 * l2 - ba[0] * yv, x1 = p1 * l2 - ba[1] * yv, x2v = p2 * l2 - ba[2] * yv;
    const x2 = x0 * x0 + x1 * x1 + x2v * x2v, y2 = yv * yv * l2, z2 = zv * zv * l2;
    const k = Math.sign(rr) * rr * rr * x2;
    if (Math.sign(zv) * a2 * z2 > k) return Math.sqrt(x2 + z2) * il2 - r2;
    if (Math.sign(yv) * a2 * y2 < k) return Math.sqrt(x2 + y2) * il2 - r1;
    return (Math.sqrt(x2 * a2 * il2) + yv * rr) * il2 - r1;
  };
}
export const capsule = (a, b, r) => roundCone(a, b, r, r);
export const clipBelow = (f, yMin) => (x, y, z) => Math.max(f(x, y, z), yMin - y);
// a polyline of round cones: limbs, canes, bows, hair
export function chain(pts, radii) {
  const segs = pts.slice(1).map((p, i) => roundCone(pts[i], p, radii[i], radii[i + 1]));
  return (x, y, z) => { let d = 1e9; for (const s of segs) { const v = s(x, y, z); if (v < d) d = v; } return d; };
}
export const mirror = (f) => (x, y, z) => f(Math.abs(x), y, z);   // left/right pair from one +x primitive
// an arc of n segments through `at(t)`, t in [-1, 1]
export const arc = (at, n, radius) => chain(Array.from({ length: n + 1 }, (_, i) => at(-1 + 2 * i / n)),
  Array.from({ length: n + 1 }, (_, i) => radius(-1 + 2 * i / n)));

export const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
