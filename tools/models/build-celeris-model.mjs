// Builds the low-poly 3D model of Celeris, the fast raptor Kaiju with a fan of teal webbed spikes.
// Usage: node tools/models/build-celeris-model.mjs [--check]     (--check prints how far limbs, jaw, frill and tail sink into the
//                                                                body and each other, and the lowest point, also of the skins)
// Outputs:
//   - assets/models/celeris.glb          (glTF 2.0: rigid node rig, animations: idle, walking, attack, death)
//   - assets/models/celeris-viewer.html  (viewer.html with the model embedded; opens straight from disk)
//
// "L" is the creature's left (+X). Proportions are measured on the reference image (front, profile, back).

import {
  add, sub, mul, cross, dot, norm, len, lerp, qmul, qinv, qrot, qaxis, euler, nlerp, qbasis, smooth, track, solveLimb, createMech, ID, SIDES,
  addFace, skinRings, ring, ringSide as side, between, jawLine,
} from './mech-kit.mjs';

const MATERIALS = {
  blue:       { color: 0x3d74c8 },
  blueDark:   { color: 0x35509c },
  hide:       { color: 0x5b3f9c },
  hideDark:   { color: 0x382f74 },
  belly:      { color: 0x2a2458 },
  violet:     { color: 0x7d48a6 },
  pink:       { color: 0xb051ae },
  pinkLight:  { color: 0xd268bd, emissive: 0x2c0c28 },
  spike:      { color: 0x25b4c8, emissive: 0x073c46 },
  spikeLight: { color: 0x6fece6, emissive: 0x1c6a6c },
  web:        { color: 0x1590ad, emissive: 0x05303c },
  webDark:    { color: 0x136e94, emissive: 0x04202e },
  eye:        { color: 0xffd92e, emissive: 0xc08a08 },
  eyeHot:     { color: 0xfffbd0, emissive: 0xe8dc90 },
  claw:       { color: 0xd9c3a0 },
  clawDark:   { color: 0xa88b74 },
  tooth:      { color: 0xf4e6c6, emissive: 0x4a4334 },
  mouth:      { color: 0x8e1f4c, emissive: 0x24040f },
  tongue:     { color: 0xc93a6c, emissive: 0x300a18 },
  throat:     { color: 0x1a0614 },
  outline:    { color: 0x0d0c14, unlit: true },
};
const LINE = 0.036;
const mech = createMech({ name: 'celeris', title: 'Celeris', materials: MATERIALS, outline: LINE });
const { node, chain } = mech;

// ---------------------------------------------------------------------------
// Rig. Joint positions are in model space at rest; limbs hang down each joint's own -Y, trunk, head and tail joints are upright.
// ---------------------------------------------------------------------------
const HIPS = [0, 2.1, -0.75], CHEST = [0, 2.35, -0.3], NECK = [0, 2.8, 0.45], HEAD = [0, 3.0, 1.15], JAW = [0, 2.72, 1.3], TONGUE = [0, 2.5, 1.45];
const TAIL = [[0, 1.8, -1.5], [0, 1.45, -2.05], [0, 1.08, -2.65], [0, 0.8, -3.25], [0, 0.72, -3.8]], TAILFIN = [0, 0.95, -4.27];
const THIGH = 1.2, SHIN = 1.08, META = 0.85, UPPER = 0.74, FORE = 0.84;
const hip = s => [s * 0.52, 2.02, -0.75], shoulder = s => [s * 0.56, 2.4, 0.3], EYE = s => [s * 0.415, 3.13, 1.95];
const FRILL = [0, 3.15, 0.55];

node('celeris', null);
node('hips', 'celeris', HIPS);
node('chest', 'hips', sub(CHEST, HIPS));
node('neck', 'chest', sub(NECK, CHEST));
node('crest', 'neck', sub(FRILL, NECK));
node('head', 'neck', sub(HEAD, NECK));
node('jaw', 'head', sub(JAW, HEAD));
node('tongue', 'jaw', sub(TONGUE, JAW));
const tail = chain('tail', 'hips', HIPS, TAIL);
node('tailFin', tail.at(-1), sub(TAILFIN, TAIL.at(-1)));
for (const [k, s] of SIDES) {
  node('frill' + k, 'neck', sub(FRILL, NECK));
  node('eye' + k, 'head', sub(EYE(s), HEAD));
  node('armU' + k, 'chest', sub(shoulder(s), CHEST));
  node('armL' + k, 'armU' + k, [0, -UPPER, 0]);
  node('hand' + k, 'armL' + k, [0, -FORE, 0]);
  node('thigh' + k, 'hips', sub(hip(s), HIPS));
  node('shin' + k, 'thigh' + k, [0, -THIGH, 0]);
  node('meta' + k, 'shin' + k, [0, -SHIN, 0]);
  node('foot' + k, 'meta' + k, [0, -META, 0]);
}

// ---------------------------------------------------------------------------
// Posing
// ---------------------------------------------------------------------------
// pose: { hips: offset, pelvis, chest: rotations in model space, neck, head: rotations relative to the parent, jaw: degrees (0 is the
// wide open mouth, SHUT closes it), tongue: degrees, tail: [[pitch, yaw], ...] per joint, tailFin: degrees, crest: degrees the whole crown
// leans forward, frill: degrees the side spikes fold back round the middle one (negative flares them), dark: 0..1 (eyes going out),
// crane: how far the neck slides forward, tuck: how far the left limbs' roots are pressed into the body, splay and elbow: which way knees and elbows point, loose: feet out of
// reach are pulled in,
// feet: { L, R: { p: the ball of the foot, q, meta: rotation of the bone from the ball up to the hock } } in model space,
// hands: { L, R: { p: the wrist, q } } relative to the chest joint }
const BALL = 0.17;
// The middle spike of the crown, seen from its joint: the side fans hinge along it, so their web never tears off it.
const SPIKE = [0, 0.4, 0.2], SPINE = norm([0, 0.98, -1.2]);
const REST_POSE = {
  feet: Object.fromEntries([['L', 1, -0.4], ['R', -1, 0.42]].map(([k, s, z]) => [k, { p: [s * 1.34, BALL, z], q: euler([0, s * 14, 0]), meta: euler([-44, 0, s * 4]) }])),
  hands: Object.fromEntries([['L', 1, 1.0, 1.42], ['R', -1, 1.2, 1.55]].map(([k, s, z, y]) => [k, { p: sub([s * 0.74, y, z], CHEST), q: euler([34, s * -10, 0]) }])),
};
const SKIN = {};
function solve(pose) {
  const { hips = [0, 0, 0], pelvis = ID, chest = ID, neck = ID, head = ID, jaw = 0, tongue = 0, tail: bends = [], tailFin = 0, crest = 0, frill = 0, dark = 0, crane = 0, tuck = 0, splay = 0.42, elbow = [0.75, -0.35, -0.6], loose, feet, hands } = pose;
  const H = { p: add(HIPS, hips), q: pelvis }, C = { p: add(H.p, qrot(pelvis, sub(CHEST, HIPS))), q: chest };
  const out = { hips: { t: H.p, q: pelvis }, chest: { q: qmul(qinv(pelvis), chest) }, neck: { t: add(sub(NECK, CHEST), [0, 0, crane]), q: neck }, head: { q: head }, jaw: { q: euler([jaw, 0, 0]) }, tongue: { q: euler([tongue, 0, 0]) }, tailFin: { q: euler([tailFin, 0, 0]) } };
  tail.forEach((id, i) => { out[id] = { q: euler(bends[i] || [0, 0]) }; });
  const lean = euler([crest, 0, 0]);
  out.crest = { q: lean };
  for (const [k, s] of SIDES) {
    const foot = feet[k];
    const press = [s > 0 ? -tuck : 0, 0, 0], leg = add(sub(hip(s), HIPS), press), arm = add(sub(shoulder(s), CHEST), press);
    const from = add(H.p, qrot(pelvis, leg)), far = sub(add(foot.p, qrot(foot.meta, [0, META, 0])), from), reach = THIGH + SHIN - 0.01;
    const hock = add(from, loose && len(far) > reach ? mul(far, reach / len(far)) : far);
    solveLimb(out, ['thigh' + k, 'shin' + k, 'meta' + k], pelvis, from, { p: hock, q: foot.meta }, THIGH, SHIN, qrot(pelvis, [s * splay, 0, 1]));
    out['foot' + k] = { q: qmul(qinv(foot.meta), foot.q) };
    solveLimb(out, ['armU' + k, 'armL' + k, 'hand' + k], ID, arm, hands[k], UPPER, FORE, [s * elbow[0], elbow[1], elbow[2]]);
    out['thigh' + k].t = leg; out['armU' + k].t = arm;
    const fold = qaxis(SPINE, s * frill);
    out['frill' + k] = { t: add(sub(FRILL, NECK), qrot(lean, sub(SPIKE, qrot(fold, SPIKE)))), q: qmul(lean, fold) };
    out['eye' + k] = { s: 1 - 0.99 * dark };
  }
  for (const [id, geo] of Object.entries(SKIN)) out[id] = { ...out[id], geo };
  return out;
}
const REST = mech.world(solve(REST_POSE));
const at = joint => REST[joint].p;

// ---------------------------------------------------------------------------
// Shapes. All of them are given in model space at rest and moved into their joint's space here.
// The kit's solids are outlined one by one, which cuts an animal into pieces with a dark ring at every joint. skin() makes one smooth
// surface through rings of points, outlined only at its silhouette. The kit has no call for free meshes, so they are kept in SKIN and
// handed over as the joint's `geo` by solve(): that replaces what the kit draws there, and its solids only serve the overlap check.
// ---------------------------------------------------------------------------
const local = (joint, v) => qrot(qinv(REST[joint].q), sub(v, REST[joint].p));
function face(joint, mat, pts, nrs) {
  const back = qinv(REST[joint].q);
  addFace(SKIN[joint] ||= {}, MATERIALS, mat, pts.map(p => local(joint, p)), nrs.map(n => qrot(back, n)));
}
// The kit's skinRings. mat: a name, or (ring, side, normal, middle) => name.
function skin(joint, rings, mat, { first, last, line = LINE, smooth: soft = true } = {}) {
  skinRings(rings, { first, last, line, soft, face: (m, pts, nrs) => face(joint, m, pts, nrs), paint: (q, nr, middle) => (typeof mat === 'string' ? mat : mat(q.i, q.k, nr, middle)) });
}
// Stand-in solid for the overlap check.
function stand(joint, a, b, ra, rb = ra) { mech.part(joint).pipe('hide', local(joint, a), local(joint, b), ra, rb, { sides: 8, line: false }); }
// Catmull-Rom through rows of numbers, `steps` per span.
function spline(rows, steps) {
  const get = i => rows[i] || (i < 0 ? lerp(rows[1], rows[0], 2) : lerp(rows.at(-2), rows.at(-1), 2)), out = [];
  for (let i = 0; i < rows.length - 1; i++) for (let j = 0; j < steps; j++) {
    const t = j / steps, [a, b, c, d] = [get(i - 1), get(i), get(i + 1), get(i + 2)];
    out.push(b.map((_, n) => 0.5 * (2 * b[n] + (c[n] - a[n]) * t + (2 * a[n] - 5 * b[n] + 4 * c[n] - d[n]) * t * t + (3 * b[n] - a[n] - 3 * c[n] + d[n]) * t ** 3)));
  }
  return [...out, rows.at(-1)];
}
// Round shape through sections [x, y, z, rx, rz]: rx is measured along `x`. round: how far each end bulges out (0 leaves it open).
function loft(joint, mat, secs, { x = [1, 0, 0], sides = 12, steps = 2, round = [0, 0], solid = true, ...o } = {}) {
  const rows = spline(secs, steps), end = rows.length - 1, c = rows.map(v => v.slice(0, 3)), rings = [], tips = [];
  const ringAt = (p, t, rx, rz) => {
    const u = norm(sub(x, mul(t, dot(x, t)))), v = cross(t, u);
    return Array.from({ length: sides }, (_, k) => { const a = (k + 0.5) / sides * Math.PI * 2; return add(p, add(mul(u, Math.cos(a) * rx), mul(v, Math.sin(a) * rz))); });
  };
  c.forEach((p, i) => {
    const [, , , rx, rz] = rows[i], t = norm(sub(c[Math.min(end, i + 1)], c[Math.max(0, i - 1)])), bulge = i === 0 ? -round[0] : i === end ? round[1] : 0;
    const dome = bulge && sides > 8 ? (sides > 10 ? [38, 68] : [50]).map(d => d * Math.PI / 180).map(d => ringAt(add(p, mul(t, bulge * Math.sin(d))), t, rx * Math.cos(d), rz * Math.cos(d))) : [];
    if (bulge) tips[i ? 1 : 0] = add(p, mul(t, bulge));
    rings.push(...(i === 0 ? dome.reverse() : []), ringAt(p, t, rx, rz), ...(i ? dome : []));
  });
  if (solid) for (let i = 1; i < secs.length; i++) { const [a, b] = [secs[i - 1], secs[i]]; stand(joint, a.slice(0, 3), b.slice(0, 3), Math.min(a[3], a[4]) * 0.95, Math.min(b[3], b[4]) * 0.95); }
  skin(joint, rings, mat, { first: tips[0], last: tips[1], ...o });
}
// Egg around c with half sizes r; q turns it.
function egg(joint, mat, c, [rx, ry, rz], { q = ID, ...o } = {}) {
  loft(joint, mat, [-0.62, 0, 0.62].map(v => [...add(c, qrot(q, [0, v * ry, 0])), rx * Math.sqrt(1 - v * v), rz * Math.sqrt(1 - v * v)]), { x: qrot(q, [1, 0, 0]), sides: 10, steps: 1, round: [ry * 0.38, ry * 0.38], solid: false, ...o });
}
// Cone bent through three points.
function claw(joint, mat, [a, b, c], r, { sides = 6, line = 0.026, ...o } = {}) {
  const [p, q] = [lerp(a, b, 0.5), lerp(b, c, 0.5)];
  loft(joint, mat, [[...a, r, r], [...lerp(p, b, 0.7), r * 0.8, r * 0.8], [...lerp(b, q, 0.7), r * 0.48, r * 0.48]], { sides, steps: 1, last: c, line, solid: false, smooth: false, ...o });
}

// Webbed fan (a ray with r 0 only holds the web): rays [[root, bend, tip], ...] as bent four-sided spikes, bright along the front, with a scalloped two-tone web between them.
function fan(joint, rays, { r = 0.1, dip = 0.6, thick = 0.72 } = {}) {
  const arcs = rays.map(a => spline(a, 3));
  arcs.forEach((a, n) => {
    if (r[n] === 0) return;
    const w = Array.isArray(r) ? r[n] : r;
    const rings = a.slice(0, -1).map((p, i) => {
      const t = norm(sub(a[i + 1], a[Math.max(0, i - 1)])), next = arcs[n + 1] || arcs[n - 1], away = sub(next[i], p), u = norm(sub(away, mul(t, dot(away, t)))), v = cross(t, u), k = w * [1, 1.05, 0.98, 0.85, 0.66, 0.38][i];
      return [mul(u, k * 1.25), mul(v, k * thick), mul(u, -k * 1.25), mul(v, -k * thick)].map(d => add(p, d));
    });
    skin(joint, rings, (i, k, nr) => (nr[1] > 0.12 || i > 3 ? 'spikeLight' : 'spike'), { last: a.at(-1), smooth: false, line: 0.03 });
    stand(joint, a[1], a[3], w * 0.8, w * 0.7); stand(joint, a[3], a[6], w * 0.7, 0.02);
  });
  const sheet = (mat, ...pts) => {
    const up = cross(sub(pts[1], pts[0]), sub(pts[2], pts[0]));
    if (len(up) < 1e-9) return;
    const nr = norm(up), n = pts.map(() => nr);
    face(joint, mat, pts, n); face(joint, mat, [...pts].reverse(), n.map(v => mul(v, -1)));
  };
  for (let i = 1; i < arcs.length; i++) {
    const [a, b] = [arcs[i - 1], arcs[i]], E = 5, low = lerp(a[0], b[0], 0.5), rim = lerp(low, lerp(a[E], b[E], 0.5), dip), mid = [0, 0.4, 0.72, 1].map(k => lerp(low, rim, k));
    const row = j => [0, 1, 3, E][j];
    for (let j = 0; j < 3; j++) for (const e of [a, b]) { sheet(j ? 'web' : 'webDark', e[row(j)], e[row(j + 1)], mid[j + 1]); sheet(j ? 'web' : 'webDark', e[row(j)], mid[j + 1], mid[j]); }
    for (const e of [a, b]) loft(joint, 'outline', [[...e[E], 0.014, 0.014], [...rim, 0.016, 0.016]], { sides: 3, steps: 1, line: 0, solid: false });
  }
}
// Upright swept-back spike on the midline: root from z0 to z1 along the back, rising to `tip`.
function blade(joint, front, back, tip, w) {
  const F = i => add(lerp(front, tip, i), [0, 0.14 * len(sub(tip, front)) * Math.sin(Math.PI * i), 0]), B = i => add(lerp(back, tip, i), [0, 0.05 * Math.sin(Math.PI * i), 0]);
  const rings = [0, 0.35, 0.7].map(i => { const f = F(i), b = B(i), m = lerp(f, b, 0.4), k = w * (1 - i * 0.75); return [f, add(m, [k, 0, 0]), b, add(m, [-k, 0, 0])]; });
  skin(joint, rings, (i, k) => (k === 0 || k === 3 ? 'spikeLight' : i ? 'spike' : 'web'), { last: tip, smooth: false, line: 0.028 });
}

// ---------------------------------------------------------------------------
// Geometry
// ---------------------------------------------------------------------------
const TRUNK_PAINT = (i, k, n) => (n[1] > 0.56 ? 'blue' : n[1] > 0.3 ? 'blueDark' : n[1] > -0.32 ? 'hide' : n[1] > -0.7 ? 'hideDark' : 'belly');
const TAIL_PAINT = root => (i, k, n) => (n[1] > 0.66 ? 'blue' : n[1] > 0.45 ? 'violet' : n[1] > 0.08 ? (root && i < 2 ? 'violet' : 'pink') : n[1] > -0.25 ? 'violet' : n[1] > -0.6 ? 'hide' : 'hideDark');
// Limbs: blue on top, magenta where the light catches the muscle, dark underneath.
const limb = s => (i, k, n) => (n[1] > 0.84 ? 'blue' : n[1] < -0.5 || n[0] * s < -0.6 ? 'hideDark' : ['hide', 'violet', 'pink'][(dot(n, norm([s * 0.85, 0.42, 0.3])) > 0.66) + (dot(n, norm([s * 0.85, 0.42, 0.3])) > 0.87)]);

function buildTrunk() {
  // [x, y, z, half width, half height across the spine]
  loft('chest', TRUNK_PAINT, [[0, 2.8, 0.85, 0.42, 0.5], [0, 2.66, 0.45, 0.56, 0.74], [0, 2.5, 0.08, 0.61, 0.82], [0, 2.35, -0.32, 0.53, 0.68], [0, 2.22, -0.62, 0.45, 0.54]], { sides: 16, round: [0.16, 0.1] });
  loft('hips', TRUNK_PAINT, [[0, 2.26, -0.45, 0.44, 0.54], [0, 2.1, -0.8, 0.5, 0.56], [0, 1.94, -1.18, 0.44, 0.5], [0, 1.78, -1.52, 0.35, 0.41]], { sides: 16, round: [0.1, 0.16] });
  loft('neck', TRUNK_PAINT, [[0, 2.74, 0.35, 0.46, 0.62], [0, 2.95, 0.7, 0.41, 0.53], [0, 3.05, 1.02, 0.4, 0.44], [0, 3.05, 1.28, 0.34, 0.36]], { sides: 14, round: [0.12, 0.1] });
  const secs = [[0, 1.8, -1.5, 0.35, 0.41], [0, 1.45, -2.05, 0.285, 0.335], [0, 1.08, -2.65, 0.22, 0.265], [0, 0.8, -3.25, 0.165, 0.2], [0, 0.72, -3.8, 0.12, 0.145], [0, 0.95, -4.27, 0.06, 0.075]];
  const fine = spline(secs, 3);
  tail.forEach((id, i) => loft(id, TAIL_PAINT(!i), fine.slice(i * 3, i * 3 + 4), { sides: 12, steps: 1, round: [0.06, secs[i + 1][3] * 0.7] }));
}

function buildFins() {
  // The crown: a tall spike on the midline and four swept back on each side, joined by webs.
  const mid = [[0, 3.42, 0.95], [0, 4.02, 0.5], [0, 4.4, -0.25]];
  fan('crest', [[[0, 3.42, 1.25], [0, 3.85, 1.02], [0, 4.1, 0.6]], mid, [[0, 3.32, 0.55], [0, 3.62, -0.05], [0, 3.68, -0.95]], [[0, 3.1, 0.3], [0, 3.22, -0.45], [0, 3.0, -1.25]]], { r: [0.075, 0.115, 0.095, 0.075], dip: 0.62, thick: 1.15 });
  for (const [k, s] of SIDES) fan('frill' + k, [
    [[0, 3.42, 0.95], [0, 3.95, 0.5], [0, 4.16, -0.02]],
    [[0.18, 3.4, 0.95], [0.46, 3.86, 0.6], [0.92, 4.05, 0.1]],
    [[0.3, 3.24, 0.85], [0.78, 3.5, 0.45], [1.28, 3.46, -0.2]],
    [[0.36, 3.02, 0.75], [0.86, 3.12, 0.36], [1.34, 2.92, -0.3]],
    [[0.4, 2.82, 0.62], [0.78, 2.8, 0.2], [1.1, 2.52, -0.4]],
  ].map(ray => ray.map(([x, y, z]) => [s * x, y, z])), { r: [0, 0.095, 0.095, 0.088, 0.075], dip: 0.64 });
  // Down the head, back and tail.
  blade('head', [0, 3.2, 2.12], [0, 3.38, 1.76], [0, 3.62, 1.68], 0.07);
  blade('head', [0, 3.36, 1.8], [0, 3.42, 1.4], [0, 3.86, 1.28], 0.085);
  for (const [joint, z, y, l, h] of [['chest', -0.02, 3.2, 0.46, 0.34], ['chest', -0.4, 2.92, 0.42, 0.34], ['hips', -0.72, 2.66, 0.42, 0.34], ['hips', -1.08, 2.46, 0.4, 0.32], [tail[0], -1.48, 2.18, 0.36, 0.28], [tail[0], -1.8, 1.94, 0.34, 0.26],
    [tail[1], -2.12, 1.7, 0.3, 0.24], [tail[1], -2.4, 1.51, 0.28, 0.22], [tail[2], -2.72, 1.29, 0.26, 0.2], [tail[2], -3.0, 1.13, 0.24, 0.17], [tail[3], -3.32, 0.96, 0.22, 0.15], [tail[3], -3.58, 0.89, 0.2, 0.14]]) {
    const slope = joint === tail[3] ? 0.25 : 0.6;
    blade(joint, [0, y - 0.05, z], [0, y - 0.09 - l * slope, z - l], [0, y + h * 0.42 - l * slope * 0.5, z - l - h * 0.95], l * 0.3);
  }
  // The fin at the tip: three rays curling up.
  loft('tailFin', 'hide', [[0, 0.9, -4.22, 0.07, 0.08], [0, 1.04, -4.34, 0.05, 0.05]], { sides: 8, steps: 1, round: [0.05, 0.06] });
  fan('tailFin', [[[0, 0.98, -4.24], [0, 1.38, -4.36], [0, 1.72, -4.18]], [[0, 0.98, -4.3], [0, 1.2, -4.5], [0, 1.4, -4.56]], [[0, 0.93, -4.3], [0, 0.98, -4.5], [0, 1.08, -4.68]]], { r: [0.075, 0.055, 0.05], dip: 0.66 });
}

// Skull sections: z, top, half width, height of the widest point, top and bottom edge of the lip, palate.
const SKULL = [[0.95, 3.36, 0.3, 3.04, 2.9, 2.78, 2.8], [1.15, 3.44, 0.45, 3.06, 2.9, 2.76, 2.84], [1.45, 3.5, 0.56, 3.06, 2.9, 2.75, 2.9], [1.8, 3.42, 0.54, 3.02, 2.85, 2.7, 2.88], [2.1, 3.21, 0.41, 2.95, 2.78, 2.63, 2.8],
  [2.4, 3.05, 0.31, 2.87, 2.71, 2.56, 2.73], [2.68, 2.98, 0.265, 2.8, 2.63, 2.48, 2.64], [2.87, 2.88, 0.19, 2.73, 2.58, 2.46, 2.56]];
// Lower jaw along its rim, from the corner of the mouth down to the chin: distance, half width, depth, depth of the mouth.
const GAPE = [2.76, 1.36], CHIN = [1.72, 2.3], JAWLINE = [[-0.14, 0.4, 0.26, 0.06], [0.06, 0.51, 0.36, 0.12], [0.36, 0.46, 0.34, 0.14], [0.7, 0.38, 0.28, 0.13], [1.02, 0.3, 0.23, 0.11], [1.28, 0.2, 0.14, 0.06]];
const jawAt = jawLine(GAPE, CHIN);

function buildHead() {
  const skull = SKULL.map(([z, t, w, y, lt, lb, roof]) => ring([[0, t, z], [w * 0.4, t - (t - y) * 0.06, z], [w * 0.74, t - (t - y) * 0.34, z], [w * 0.95, t - (t - y) * 0.72, z], [w, y, z], [w * 1.01, lt, z], [w * 0.92, lb, z], [w * 0.74, lb + 0.04, z], [w * 0.5, roof, z], [0, roof + 0.03, z]]));
  skin('head', skull, (i, k) => { const j = side(k, 10); return j < 2 ? 'blue' : j < 3 ? 'blueDark' : j < 4 ? 'hide' : j < 5 ? 'violet' : j < 6 ? 'pinkLight' : i === SKULL.length - 1 ? 'pink' : j < 8 ? 'mouth' : 'throat'; }, { last: [0, 2.68, 2.96] });
  for (let i = 1; i < SKULL.length; i++) {
    const [a, b] = [SKULL[i - 1], SKULL[i]], c = v => [0, (v[1] + v[5]) / 2, v[0]], r = v => Math.min(v[2], (v[1] - v[5]) / 2);
    stand('head', c(a), c(b), r(a), r(b));
  }
  const jaw = JAWLINE.map(([d, w, h, floor]) => ring([[0, -floor - 0.02], [w * 0.55, -floor], [w * 0.8, -0.04], [w * 0.92, 0.01], [w, -0.08], [w * 0.95, -h * 0.5], [w * 0.65, -h * 0.86], [0, -h]].map(([x, up]) => jawAt(d, x, up))));
  skin('jaw', jaw, (i, k) => { const j = side(k, 8); return i === JAWLINE.length - 1 ? 'pink' : j < 3 ? (i < 1 ? 'throat' : 'mouth') : j < 4 ? 'pinkLight' : j < 5 ? 'pink' : 'hide'; }, { first: 'flat', last: jawAt(1.42, 0, -0.04) });
  for (let i = 1; i < JAWLINE.length; i++) { const [a, b] = [JAWLINE[i - 1], JAWLINE[i]], c = v => jawAt(v[0], 0, -v[2] / 2); stand('jaw', c(a), c(b), a[2] / 2, b[2] / 2); }
  egg('head', 'throat', [0, 2.72, 1.36], [0.4, 0.26, 0.1], { line: 0 });
  loft('tongue', 'tongue', [[...jawAt(0.1, 0, -0.12), 0.2, 0.06], [...jawAt(0.45, 0, -0.1), 0.17, 0.06], [...jawAt(0.75, 0, -0.08), 0.11, 0.045]], { sides: 8, round: [0.05, 0.12], line: 0.016, solid: false });
  for (const [k, s] of SIDES) {
    const q = qmul(euler([-8, s * 58, 0]), qaxis([0, 0, 1], s * -26)), out = d => add(EYE(s), qrot(q, [0, 0, d]));
    egg('head', 'throat', add(out(0), qrot(q, [0, -0.045, 0])), [0.23, 0.115, 0.1], { q, sides: 8, line: 0 });
    egg('eye' + k, 'eye', out(0.03), [0.19, 0.1, 0.09], { q, line: 0 });
    egg('eye' + k, 'eyeHot', out(0.085), [0.07, 0.055, 0.05], { q, sides: 6, line: 0 });
    // Angry brow, running back into the skull.
    loft('head', 'blue', [[s * 0.42, 3.33, 1.55, 0.08, 0.07], [s * 0.47, 3.31, 1.84, 0.12, 0.085], [s * 0.37, 3.18, 2.13, 0.1, 0.075], [s * 0.2, 3.02, 2.37, 0.05, 0.04]], { sides: 8, steps: 1, round: [0.08, 0.05], line: 0.024, solid: false });
    egg('head', 'throat', [s * 0.15, 2.9, 2.78], [0.035, 0.04, 0.06], { q: euler([25, s * 35, 0]), line: 0 });
    for (const [i, l] of [[6.85, 0.14], [6.2, 0.19], [5.5, 0.13], [4.8, 0.17], [4.1, 0.12], [3.3, 0.15]]) {
      const [z, , w, , , lb] = between(SKULL, i), x = s * (w * 0.88 - 0.03);
      claw('head', 'tooth', [[x, lb + 0.04, z], [x, lb - l * 0.5, z + 0.01], [x * 0.94, lb - l, z - 0.02]], 0.056, { sides: 3, line: 0 });
    }
    for (const [i, l] of [[4.85, 0.18], [4.2, 0.14], [3.55, 0.18], [2.9, 0.13], [2.25, 0.16], [1.6, 0.12]]) {
      const [d, w] = between(JAWLINE, i), x = s * (w * 0.88 - 0.02);
      claw('jaw', 'tooth', [jawAt(d, x, -0.04), jawAt(d, x, l * 0.5), jawAt(d - 0.03, x * 0.94, l)], 0.052, { sides: 3, line: 0 });
    }
  }
}

// Sections along the bone from a to b: [how far, half width, half depth, push forward].
const bone = (a, b, list) => list.map(([k, rx, rz, z = 0]) => [...add(lerp(a, b, k), [0, 0, z]), rx, rz]);
function buildArm(k, s) {
  const [S, E, W] = ['armU', 'armL', 'hand'].map(id => at(id + k)), paint = limb(s);
  loft('armU' + k, paint, bone(S, E, [[-0.05, 0.22, 0.27], [0.25, 0.23, 0.28], [0.65, 0.17, 0.2], [1, 0.145, 0.155]]), { sides: 10, round: [0.17, 0.12] });
  loft('armL' + k, paint, bone(E, W, [[0, 0.14, 0.15], [0.28, 0.165, 0.175], [0.7, 0.115, 0.12], [1, 0.1, 0.1]]), { sides: 10, round: [0.12, 0.08] });
  // Two long fingers and a thumb, claws curling down.
  const { p, q } = REST['hand' + k], H = v => add(p, qrot(q, [s * v[0], v[1], v[2]]));
  loft('hand' + k, paint, [[...H([0, 0.02, -0.04]), 0.11, 0.1], [...H([0, -0.02, 0.14]), 0.145, 0.095], [...H([0, -0.05, 0.26]), 0.12, 0.08]], { sides: 10, steps: 1, round: [0.08, 0.06] });
  for (const [x, z, yaw, l] of [[-0.075, 0.24, -10, 0.24], [0.085, 0.22, 16, 0.24], [-0.1, 0.06, -62, 0.15]]) {
    const dir = qrot(qaxis([0, 1, 0], yaw), [0, 0, 1]), F = (d, y) => H(add([x, y, z], mul(dir, d)));
    loft('hand' + k, paint, [[...F(0, -0.04), 0.07, 0.07], [...F(l * 0.6, -0.05), 0.06, 0.06], [...F(l, -0.1), 0.055, 0.055]], { sides: 7, steps: 1, round: [0.04, 0.05], line: 0.026 });
    claw('hand' + k, 'claw', [F(l - 0.02, -0.09), F(l + 0.13, -0.17), F(l + 0.12, -0.36)], 0.06);
  }
}

function buildLeg(k, s) {
  const [J, K, A, B] = ['thigh', 'shin', 'meta', 'foot'].map(id => at(id + k)), paint = limb(s);
  loft('thigh' + k, paint, bone(J, K, [[-0.08, 0.28, 0.42], [0.18, 0.36, 0.48], [0.45, 0.33, 0.41], [0.75, 0.24, 0.27], [1, 0.2, 0.21]]), { round: [0.22, 0.14] });
  loft('shin' + k, paint, bone(K, A, [[0, 0.19, 0.2], [0.28, 0.215, 0.24], [0.65, 0.155, 0.16], [1, 0.135, 0.14]]), { sides: 10, round: [0.14, 0.1] });
  loft('meta' + k, paint, bone(A, B, [[0, 0.135, 0.14], [0.45, 0.12, 0.125], [1, 0.15, 0.13]]), { sides: 10, round: [0.1, 0.06] });
  const { p, q } = REST['foot' + k], F = (v, yaw = 0) => add(p, qrot(q, qrot(qaxis([0, 1, 0], s * yaw), v)));
  loft('foot' + k, paint, [[...F([0, 0.0, -0.14]), 0.13, 0.12], [...F([0, 0.02, 0.06]), 0.19, 0.14], [...F([0, -0.02, 0.2]), 0.16, 0.11]], { sides: 10, steps: 1, round: [0.08, 0.06] });
  for (const [yaw, l] of [[-34, 0.4], [4, 0.5], [42, 0.4]]) {
    loft('foot' + k, paint, [[...F([0, -0.02, 0.08], yaw), 0.1, 0.1], [...F([0, 0.0, l * 0.7], yaw), 0.1, 0.105], [...F([0, -0.04, l], yaw), 0.09, 0.09]], { sides: 8, steps: 1, round: [0.05, 0.07], line: 0.03 });
    claw('foot' + k, 'claw', [F([0, -0.02, l + 0.01], yaw), F([0, 0.04, l + 0.24], yaw), F([0, 0.012 - BALL, l + 0.4], yaw)], 0.095);
    stand('foot' + k, F([0, 0.02, l + 0.1], yaw), F([0, 0.02 - BALL, l + 0.38], yaw), 0.08, 0.01);
  }
}

buildTrunk();
buildFins();
buildHead();
for (const [k, s] of SIDES) { buildArm(k, s); buildLeg(k, s); }

// ---------------------------------------------------------------------------
// Animation
// ---------------------------------------------------------------------------
const TAU = Math.PI * 2, wave = (t, lag = 0, n = 1) => Math.sin((t * n - lag) * TAU);
const turn = (pitch, yaw = 0, roll = 0) => euler([pitch, yaw, roll]);
const keys = (t, ...ks) => track(t, ks);
const SHUT = -38;
const hand = (s, x, y, z, pitch = 34, yaw = -10) => ({ p: [s * x, y, z], q: turn(pitch, s * yaw) });
const handsAt = (k, to) => Object.fromEntries(SIDES.map(([id, s]) => { const a = REST_POSE.hands[id], b = hand(s, ...to); return [id, { p: lerp(a.p, b.p, k), q: nlerp(a.q, b.q, k) }]; }));
// Smooth curve through rows [t, ...values] that does not stop at them.
function flow(t, rows) {
  const i = Math.max(1, Math.min(rows.length - 3, rows.findLastIndex(r => r[0] <= t))), [a, b, c, d] = rows.slice(i - 1, i + 3), h = c[0] - b[0], k = (t - b[0]) / h;
  return b.slice(1).map((v, n) => {
    n++;
    const m0 = (c[n] - a[n]) / (c[0] - a[0]) * h, m1 = (d[n] - b[n]) / (d[0] - b[0]) * h;
    return (2 * k ** 3 - 3 * k * k + 1) * v + (k ** 3 - 2 * k * k + k) * m0 + (3 * k * k - 2 * k ** 3) * c[n] + (k ** 3 - k * k) * m1;
  });
}

// The run. While planted the tip of the toes slides back at a constant speed and the foot rolls up over it; then the leg folds up under the
// body and reaches forward. Rows: [phase, z and height of the ball, pitch of the foot, lean of the bone above it].
const TOE = 0.9, STRIDE = { from: 1.35, length: 3, duty: 0.34, x: 0.66 };
function planted(ph) {
  const k = ph / STRIDE.duty, roll = 42 * smooth((k - 0.45) / 0.55), p = qrot(turn(roll), [0, -BALL, TOE]);
  return [ph, STRIDE.from - STRIDE.length * k - p[2], -p[1], roll, -46 + 30 * k + 28 * smooth((k - 0.45) / 0.55)];
}
const SWING = [planted(STRIDE.duty - 0.04), planted(STRIDE.duty), [0.46, -2.2, 1.1, 74, 50], [0.62, -1.15, 0.94, 54, 30], [0.78, 0.1, 0.66, 14, -14], [0.91, 0.72, 0.38, -12, -46], [1, ...planted(0).slice(1)], [1.04, ...planted(0.04).slice(1)]];
function stride(s, t) {
  const ph = ((t % 1) + 1) % 1, [z, y, pitch, lean] = ph < STRIDE.duty ? planted(ph).slice(1) : flow(ph, SWING);
  return { p: [s * STRIDE.x, y, z], q: turn(pitch, s * 5), meta: turn(lean) };
}

// How the legs come to rest in the fall: the hock (measured from the hips, but its height from the ground), which way the bone below it
// points, and the foot.
const limpLeg = ([hock, bone, toes]) => { const y = mul(norm(bone), -1), x = norm(cross(y, cross([0, -1, 0], y))); return { p: add(hock, mul(y, -META)), q: turn(...toes), meta: qbasis(x, y, cross(x, y)) }; };
const LIMP = { L: limpLeg([[-1.35, 0.2, 0.2], [-0.8, 0, -0.45], [0, -115]]), R: limpLeg([[-1.6, 0.42, -0.75], [-0.75, -0.28, -0.6], [0, -135]]) };
const LAID = { roll: -82, tuck: 0.06, tail: [-16, -4, 7, 7, 4] };

const CLIPS = {
  idle: { time: 2, frames: 40, pose: t => {
    const b = 0.5 - 0.5 * Math.cos(t * TAU * 4);
    const cock = keys(t, [0, 0], [0.1, 0], [0.17, 1], [0.42, 1], [0.5, -1], [0.78, -1], [0.86, 0], [1, 0]);
    const flick = keys(t, [0, 0], [0.12, 0], [0.18, 1], [0.24, -0.3], [0.3, 0.8], [0.4, 0], [0.48, 0], [0.54, 1], [0.64, 0], [1, 0]);
    const curl = 0.5 - 0.5 * Math.cos(t * TAU), sink = keys(t, [0, 0], [0.17, 0.4], [0.5, 1], [0.8, 0.5], [1, 0]);
    return { ...REST_POSE, hips: [0.05 * cock, -0.05 * b - 0.05 * sink, 0], splay: 0.42 + 0.3 * sink, pelvis: turn(0, 0, -2 * cock), chest: turn(3.5 * b, 4 * cock), neck: turn(-3 * b - 4 * Math.abs(cock), 13 * cock, -5 * cock),
      head: turn(4 * Math.abs(cock), 11 * cock, -17 * cock), jaw: -9 * b + keys(t, [0, 0], [0.4, 0], [0.46, -30], [0.52, 0], [1, 0]), tongue: 8 * b,
      crest: 13 * flick, frill: -20 * flick, tail: tail.map((_, i) => [(1 + 5 * i) * curl, (4 + 4 * i) * wave(t, 0) - 2 * i * wave(t, 0, 2)]), tailFin: 22 * curl };
  } },
  // Flat-out run: two steps, each followed by a moment with both feet off the ground.
  walking: { time: 0.55, frames: 22, pose: t => {
    const up = -Math.cos((t - 0.15) * TAU * 2), side = Math.cos((t - 0.1) * TAU);       // 1 in the air, -1 on the leg; 1 when the left foot is in front
    return {
      hips: [0.05 * side, 0.16 + 0.15 * up, 0.05], pelvis: turn(7 - 3 * wave(t, 0.1, 2), -8 * side, 4 * side), chest: turn(15 + 3 * wave(t, 0.2, 2), 7 * side, -4 * side),
      neck: turn(9 - 3 * wave(t, 0.25, 2), -4 * side, 2 * side), head: turn(-25 - 1.5 * wave(t, 0.2, 2), -3 * side, 2 * side), crane: 0.12,
      jaw: -20 - 6 * up, tongue: 6 * up, crest: -20 + 5 * wave(t, 0.4, 2), frill: 14 + 7 * wave(t, 0.45, 2),
      tail: tail.map((_, i) => [[13, 9, 9, 6, 2][i] + 4 * wave(t, 0.3 + 0.12 * i, 2), (6 + 5 * i) * Math.cos((t - 0.1 - 0.13 * i) * TAU)]), tailFin: -16 + 10 * wave(t, 0.8, 2),
      hands: Object.fromEntries(SIDES.map(([k, s]) => [k, hand(s, 0.52, -0.3 + 0.05 * up, 1.38 - 0.08 * s * side, 66)])), elbow: [0.6, -1, 0.9], splay: 1.15,
      feet: { L: stride(1, t), R: stride(-1, t - 0.5) },
    };
  } },
  // Bite: coils back over its hind legs, then snaps forward on a stamping step; the jaws shut at 50%.
  attack: { time: 0.6, frames: 24, pose: t => {
    const bite = keys(t, [0, 0], [0.3, -1], [0.37, -1], [0.5, 1, 'fall'], [0.6, 0.94], [1, 0]);   // -1 coiled, 1 at full stretch
    const part = (coil, lunge) => (bite < 0 ? -bite * coil : bite * lunge);
    const step = keys(t, [0, 0], [0.34, 0], [0.5, 1, 'fall'], [0.62, 1], [0.84, 0], [1, 0]), lift = Math.sin(Math.PI * step) * 0.32, push = Math.max(0, bite);
    const { L, R } = REST_POSE.feet, heel = 38 * push, toe = add(L.p, qrot(L.q, [0, -BALL, TOE]));
    const rear = qmul(L.q, turn(heel));
    return {
      hips: [0, part(-0.52, -0.14), part(-0.62, 0.7)], splay: 0.42 + 0.85 * Math.abs(bite), elbow: lerp([0.75, -0.35, -0.6], [1, -0.6, 0.2], Math.max(0, -bite)), pelvis: turn(part(-9, 9)), chest: turn(part(-19, 15), part(-7, 5)), crane: part(-0.08, 0.2),
      neck: turn(part(-14, 19), part(-6, 0)), head: turn(part(19, -28), part(-4, 0)),
      jaw: keys(t, [0, 0], [0.2, -12], [0.36, 0], [0.44, 4], [0.5, SHUT, 'fall'], [0.64, SHUT], [0.82, -12], [1, 0]), tongue: part(-6, 6),
      crest: keys(t, [0, 0], [0.3, 9], [0.38, 9], [0.5, 15], [0.66, 12], [1, 0]), frill: keys(t, [0, 0], [0.3, 14], [0.38, 14], [0.5, -42], [0.68, -34], [1, 0]),
      tail: tail.map((_, i) => [part([4, 6, 8, 10, 12][i], [16, 10, 6, -2, -6][i]), part(9, -4) * (0.5 + 0.4 * i)]), tailFin: part(24, -20),
      hands: handsAt(Math.abs(bite), bite < 0 ? [1.05, -0.35, 1.35, 10] : [1.0, -0.62, 1.55, 5, 14]),
      feet: { L: { p: sub(toe, qrot(rear, [0, -BALL, TOE])), q: rear, meta: qmul(L.meta, turn(0.9 * heel)) },
        R: { p: add(R.p, [0, lift, 0.75 * step]), q: qmul(R.q, turn(-60 * lift)), meta: qmul(R.meta, turn(part(-6, 14))) } },
    };
  } },
  // A stumble in mid-run: the legs fold, it drops onto its left side at 50% and slides, the tail lashes once and the eyes go out.
  death: { time: 1.8, frames: 36, pose: t => {
    const roll = turn(0, 0, keys(t, [0, 0], [0.22, 3], [0.5, LAID.roll, 'fall'], [0.57, LAID.roll + 7], [0.64, LAID.roll, 'fall'], [1, LAID.roll]));
    const lay = (pitch, yaw) => qmul(turn(pitch, yaw), roll), limp = keys(t, [0, 0], [0.2, 0], [0.54, 1], [1, 1]), end = keys(t, [0, 0], [0.12, 0], [0.34, 1], [1, 1]);
    const pose = {
      hips: [keys(t, [0, 0], [0.25, 0], [0.5, 0.25], [1, 0.25]), keys(t, [0, 0], [0.09, 0.08], [0.28, -0.5, 'fall'], [0.36, -0.55], [0.5, -1.24, 'fall'], [0.57, -1.15], [0.64, -1.24, 'fall'], [1, -1.24]),
        t < 0.5 ? keys(t, [0, 0], [0.09, -0.12], [0.5, 0.7, 'fall']) : 0.7 + 0.45 * (1 - (1 - Math.min(1, (t - 0.5) / 0.32)) ** 2.4)],
      pelvis: lay(keys(t, [0, 0], [0.09, -6], [0.3, 14], [0.5, 0], [1, 0]), keys(t, [0, 0], [0.3, 0], [0.5, 8], [0.8, 14], [1, 14])),
      chest: lay(keys(t, [0, 0], [0.09, -14], [0.3, 22], [0.5, 4], [1, 4]), keys(t, [0, 0], [0.3, -5], [0.5, 0], [0.8, 16], [1, 16])),
      neck: turn(keys(t, [0, 0], [0.09, -18], [0.3, 12], [0.5, -10], [1, 6]), keys(t, [0, 0], [0.3, 0], [0.46, -5], [0.54, 3, 'fall'], [0.6, -4], [0.67, 0, 'fall'], [1, 0])),
      head: turn(keys(t, [0, 0], [0.09, -14], [0.3, -14], [0.5, 10], [1, 4]), keys(t, [0, 0], [0.4, 0], [0.54, 6], [1, 8])),
      jaw: keys(t, [0, 0], [0.09, 6], [0.3, -14], [0.44, 0], [0.54, -30, 'fall'], [0.72, -16], [1, -16]), tongue: keys(t, [0, 0], [0.5, 0], [0.75, 12], [1, 12]),
      crest: keys(t, [0, 0], [0.09, 12], [0.4, 0], [0.6, 0], [1, 0]), frill: keys(t, [0, 0], [0.09, -30], [0.34, 0], [0.46, 22], [1, 24]),
      tail: tail.map((_, i) => [keys(t, [0, 0], [0.12, 3], [0.32, 14], [0.5, 0], [0.8, 0], [1, 0]), keys(t, [0, 0], [0.16, 8], [0.38, -14], [0.5, 4], [0.6 + 0.012 * i, 16 + 4 * i], [0.76, LAID.tail[i], 'fall'], [1, LAID.tail[i]])]),
      tailFin: keys(t, [0, 0], [0.5, 0], [0.6, 24], [0.74, -20], [0.84, 0], [1, 0]),
      tuck: LAID.tuck * limp, splay: 0.42 + 0.3 * keys(t, [0, 0], [0.15, 1], [0.36, 1], [0.5, -1.4], [1, -1.4]), elbow: [0.75 - 0.75 * limp, -0.35, -0.6], dark: keys(t, [0, 0], [0.6, 0], [0.68, 0.75], [0.72, 0.2], [0.84, 1], [1, 1]),
      hands: { L: limpHand(1, end), R: limpHand(-1, end) },
    };
    const H = add(HIPS, pose.hips), skid = keys(t, [0, 0], [0.09, 0], [0.3, 1], [1, 1]);
    const feet = Object.fromEntries(SIDES.map(([k]) => {
      const a = REST_POSE.feet[k], b = LIMP[k], slip = [0, 0.3 * Math.sin(Math.PI * skid) * (k === 'R'), k === 'R' ? 0.3 * skid : -0.35 * skid];
      return [k, { p: add(lerp(add(a.p, slip), [H[0] + b.p[0], b.p[1], H[2] + b.p[2]], limp), [0, (k === 'L' ? 0.3 : 0.42) * Math.sin(Math.PI * limp), 0]), q: nlerp(a.q, b.q, limp), meta: nlerp(qmul(a.meta, turn(-14 * skid)), b.meta, limp) }];
    }));
    return { ...pose, feet, loose: true };
  } },
};
// Arms folded limp against the chest.
function limpHand(s, k) {
  const a = REST_POSE.hands[s > 0 ? 'L' : 'R'], b = s > 0 ? hand(1, 0.1, -0.5, 1.45, 40, 0) : hand(-1, 0.2, -0.65, 1.2, 50, 0);
  return { p: lerp(a.p, b.p, k), q: nlerp(a.q, b.q, k) };
}
mech.write({ clips: CLIPS, solve });

if (process.argv.includes('--check')) {
  const both = (...ids) => ids.flatMap(id => [id + 'L', id + 'R']);
  // Lowest point of the skins: per frame, and per joint in the last pose of the fall, where a limb left in the air would show.
  const low = pose => {
    const W = mech.world(solve(pose));
    return Object.entries(SKIN).filter(([id]) => !id.startsWith('eye')).map(([id, geo]) => {
      const { p, q } = W[id], up = [[1, 0, 0], [0, 1, 0], [0, 0, 1]].map(a => qrot(q, a)[1]);
      let y = Infinity;
      for (const [m, { pos }] of Object.entries(geo)) if (m !== 'outline') for (let v = 0; v < pos.length; v += 3) y = Math.min(y, p[1] + up[0] * pos[v] + up[1] * pos[v + 1] + up[2] * pos[v + 2]);
      return [y, id];
    }).sort((a, b) => a[0] - b[0]);
  };
  for (const [clip, { frames, pose }] of Object.entries(CLIPS)) console.log(clip.padEnd(8), 'skin'.padEnd(8), Array.from({ length: frames / 2 + 1 }, (_, i) => low(pose(i * 2 / frames))[0]).map(([y, id]) => y.toFixed(2) + (y < -0.03 ? id : '')).join(' '));
  console.log('corpse  ', low(CLIPS.death.pose(1)).map(([y, id]) => id + ' ' + y.toFixed(2)).join(', '));
  const trunk = ['chest', 'hips', 'neck', 'head', 'jaw'], legs = both('thigh', 'shin', 'meta', 'foot'), arms = both('armU', 'armL', 'hand');
  mech.report({ clips: CLIPS, solve, groups: {
    arms: [both('armL', 'hand'), [...trunk, ...legs]],
    elbows: [both('armU'), ['neck', 'head', 'jaw', 'hips', ...legs]],
    legs: [both('shin', 'meta', 'foot'), [...trunk, ...tail]],
    thighs: [both('thigh'), ['chest', 'neck', 'jaw', ...tail.slice(1)]],
    left: [['thighL', 'shinL', 'metaL', 'footL', 'armUL', 'armLL', 'handL'], ['thighR', 'shinR', 'metaR', 'footR', 'armUR', 'armLR', 'handR']],
    head: [['jaw'], ['chest', 'neck', ...arms]],
    skull: [['head'], ['chest', ...arms]],
    jaw: [['jaw'], ['head'], { skip: (joint, c) => c[2] < 0.9 }],            // the back of the skull, where the jaw hangs
    frill: [['crest', ...both('frill')], ['head', 'hips', ...arms]],
    tail: [[...tail.slice(1), 'tailFin'], ['hips', ...legs]],
  } });
}
