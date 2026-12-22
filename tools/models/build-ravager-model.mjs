// Builds the low-poly 3D model of Tubatouro, the shark-bull Kaiju (boss `ravager`).
// Usage: node tools/models/build-ravager-model.mjs [--check]     (--check prints how far legs, jaw, horns and tail sink into the
//                                                                body and each other, and the lowest point, also of the skins, per frame)
// Outputs:
//   - assets/models/ravager.glb          (glTF 2.0: rigid node rig, clips idle / walking / attack / special / death)
//   - assets/models/ravager-viewer.html  (viewer.html with the model embedded; opens straight from disk)
//
// "L" is the creature's left (+X). Proportions are measured on the reference image (front, profile, back).

import {
  add, sub, mul, cross, dot, norm, len, lerp, smooth, qmul, qinv, qrot, qaxis, qbasis, euler, nlerp, flat, mirror,
  track, solveLimb, createMech, ID, SIDES,
} from './mech-kit.mjs';

// Colours sampled from the reference. The belly, lips and teeth glow a little: they mostly face the ground and would go dark.
const MATERIALS = {
  hide:       { color: 0x323a7c },
  hideLight:  { color: 0x434d9c },
  hideDark:   { color: 0x21254f },
  belly:      { color: 0xb3a490, emissive: 0x463d33 },
  bellyDark:  { color: 0x857a72, emissive: 0x2a2422 },
  fin:        { color: 0x4465ba },
  finLight:   { color: 0x5fa6ec },
  cyan:       { color: 0x18cfd2, emissive: 0x0a9aa4 },
  glow:       { color: 0x14e8e4, emissive: 0x0cc4c4 },
  glowHot:    { color: 0xd6fffb, emissive: 0x8ff5ee },
  horn:       { color: 0xc4976a },
  hornLight:  { color: 0xd9b083 },
  hornDark:   { color: 0x8a6547 },
  bone:       { color: 0xd8bf9c },
  stone:      { color: 0xa59e96 },
  stoneLight: { color: 0xc4baa6 },
  stoneDark:  { color: 0x756c66 },
  tooth:      { color: 0xf0e2bd, emissive: 0x4a4334 },
  mouth:      { color: 0x742a36 },
  tongue:     { color: 0x9c3f4a },
  throat:     { color: 0x0e0408 },
  outline:    { color: 0x0d0c14, unlit: true },
};

const mech = createMech({ name: 'ravager', title: 'Tubatouro', materials: MATERIALS, outline: 0.042 });
const { node, chain, part } = mech;

// ---------------------------------------------------------------------------
// Rig. Joint positions are in model space at rest; legs hang down each joint's own -Y.
// ---------------------------------------------------------------------------
const HIPS = [0, 1.8, -1.2], CHEST = [0, 2.0, -0.35], NECK = [0, 2.3, 1.2], HEAD = [0, 2.6, 1.95], JAW = [0, 2.25, 2.1], TONGUE = [0, 2.02, 2.3];
const TAIL = [[0, 1.85, -1.75], [0, 1.74, -2.15], [0, 1.66, -2.5]];
const ANKLE = 0.42;
// Per leg pair: root joint, bones, which way the middle joint bends (z), where the foot stands.
const LEGS = {
  F: { ids: ['armU', 'armL', 'footF'], root: s => [s * 1.12, 2.02, 0.45], a: 1.06, b: 1.05, bend: -1, parent: 'chest', at: CHEST },
  H: { ids: ['thigh', 'shin', 'footH'], root: s => [s * 0.95, 1.65, -1.35], a: 0.8, b: 0.86, bend: 1, parent: 'hips', at: HIPS },
};
const FEET = { FL: [1.6, 0.9], FR: [-1.6, 1.62], HL: [1.36, -1.95], HR: [-1.36, -1.05] };   // the reference's staggered stance: [x, z]

node('ravager', null);
node('hips', 'ravager', HIPS);
node('chest', 'hips', sub(CHEST, HIPS));
node('neck', 'chest', sub(NECK, CHEST));
node('gills', 'neck');
node('gillFlare', 'neck');
node('head', 'neck', sub(HEAD, NECK));
node('jaw', 'head', sub(JAW, HEAD));
node('tongue', 'jaw', sub(TONGUE, JAW));
const tail = chain('tail', 'hips', HIPS, TAIL);
const EYE = s => [s * 0.53, 2.91, 2.68];
for (const [k, s] of SIDES) {
  node('eye' + k, 'head', sub(EYE(s), HEAD));
  node('eyeFlare' + k, 'head', sub(EYE(s), HEAD));
  for (const { ids, root, a, b, parent, at } of Object.values(LEGS)) {
    node(ids[0] + k, parent, sub(root(s), at));
    node(ids[1] + k, ids[0] + k, [0, -a, 0]);
    node(ids[2] + k, ids[1] + k, [0, -b, 0]);
  }
  node('legFin' + k, 'armL' + k, [s * 0.44, 0.06, -0.12]);
}

// ---------------------------------------------------------------------------
// Shapes on top of the kit's
// ---------------------------------------------------------------------------
// The kit's solids are convex and outlined one by one, which cuts a muscular body into boxes with a dark ring at every joint.
// skin() makes one smooth surface through rings of points instead, outlined only at its silhouette. The kit has no call for free
// meshes, so they are kept here per joint and handed over as that joint's `geo` with the first pose (see solve). They hang from a
// joint of their own, `<joint>Skin`: what the kit draws there (stand()) is replaced by the skin and only serves the overlap check.
const SKIN = {}, LINE = 0.042;
const TONES = { hide: ['hideLight', 'hideDark'], horn: ['hornLight', 'hornDark'], stone: ['stoneLight', 'stoneDark'] };
function skinJoint(joint) {
  const id = joint + 'Skin';
  if (!SKIN[id]) { node(id, joint); SKIN[id] = {}; }
  return id;
}
function face(id, mat, pts, nrs) {
  if (!MATERIALS[mat]) throw new Error('no material ' + mat);
  const g = SKIN[id][mat] ||= { pos: [], nrm: [], idx: [] }, base = g.pos.length / 3;
  pts.forEach((p, i) => { g.pos.push(...p); g.nrm.push(...nrs[i]); });
  for (let i = 2; i < pts.length; i++) g.idx.push(base, base + i - 1, base + i);
}
// rings: lists of the same number of points, in the joint's space. mat: a name, or (ring, side, middle, normal) => name. first, last:
// how that end is closed: a point (the tip of a cone over it), 'flat', or nothing for an end buried in another shape, which gets no outline.
function skin(joint, rings, mat, { first, last, line = true, smooth: soft = true, tone = true } = {}) {
  const id = skinJoint(joint), n = rings[0].length, quads = [], mid = r => mul(r.reduce(add), 1 / r.length);
  for (let i = 1; i < rings.length; i++) for (let k = 0; k < n; k++) quads.push({ i: i - 1, k, at: [[i - 1, k], [i - 1, (k + 1) % n], [i, (k + 1) % n], [i, k]], c: lerp(mid(rings[i - 1]), mid(rings[i]), 0.5) });
  const all = [...rings];
  for (const [tip, r] of [[first, 0], [last, rings.length - 1]]) if (tip) {
    all.push([tip === 'flat' ? mid(rings[r]) : tip]);
    for (let k = 0; k < n; k++) { const at = [[r, k], [r, (k + 1) % n], [all.length - 1, 0]]; quads.push({ i: r, k, at: r ? at : at.reverse(), c: mid(rings[r ? r - 1 : 1]) }); }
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
    const pts = q.at.map(P), nr = norm(q.n), m = typeof mat === 'string' ? mat : mat(q.i, q.k, mid(pts), nr);
    face(id, tone && TONES[m] ? (nr[1] > 0.66 ? TONES[m][0] : nr[1] < -0.5 ? TONES[m][1] : m) : m, pts, soft ? q.at.map(N) : pts.map(() => nr));
    if (!line || (q.i === 0 && !first) || (q.i === rings.length - 2 && !last)) continue;
    const hull = q.at.map(v => add(P(v), mul(N(v), line === true ? LINE : line))).reverse();
    face(id, 'outline', hull, hull.map(() => mul(nr, -1)));
  }
}
// A closed ring from its right half, top to bottom ([x, y, z] with x >= 0, the ends at x = 0); half(k, half): side k counted down that half.
const ring = half => [...half, ...half.slice(1, -1).reverse().map(([x, y, z]) => [-x, y, z])];
const side = (k, half) => Math.min(k, 2 * half - 3 - k);
// Stand-in solid for the overlap check, between two sections [x, y, z, width, height].
function stand(joint, a, b) {
  const y = norm(sub(b, a.slice(0, 3)).slice(0, 3)), x = norm(sub([1, 0, 0], mul(y, y[0]))), w = Math.max(a[3], b[3]), h = Math.max(a[4], b[4]), pa = a.slice(0, 3), pb = b.slice(0, 3), l = len(sub(pb, pa));
  part(skinJoint(joint)).box('hide', mul(add(pa, pb), 0.5), [w, l, h], { bev: Math.min(Math.min(w, h) * 0.29, l * 0.45), line: false, q: qbasis(x, y, cross(x, y)), bot: [a[3] / w, a[4] / h], top: [b[3] / w, b[4] / h] });
}
// The same for a stretch of the trunk or the skull: one cross-section from z0 to z1.
const standSlab = (joint, origin, pts, z0, z1) => part(skinJoint(joint), origin).slab('hide', 'z', pts.map(p => p.slice(0, 2)), z0, z1, flat);
// Muscle: a round shape through sections [centre, rx, rz], rx measured along `x`; round: how far each end bulges out, 0 leaves it open.
function muscle(joint, mat, secs, { x = [1, 0, 0], sides = 14, round = [0, 0], solid = true, ...o } = {}) {
  const c = secs.map(v => v[0]), end = c.length - 1, rings = [], tips = [];
  const at = (p, t, rx, rz) => {
    const u = norm(sub(x, mul(t, dot(x, t)))), v = cross(t, u);
    return Array.from({ length: sides }, (_, k) => { const a = (k + 0.5) / sides * Math.PI * 2; return add(p, add(mul(u, Math.cos(a) * rx), mul(v, Math.sin(a) * rz))); });
  };
  const dir = i => norm(sub(c[Math.min(end, i + 1)], c[Math.max(0, i - 1)]));
  c.forEach((p, i) => {
    const [, rx, rz = rx] = secs[i], t = dir(i), bulge = i === 0 ? -round[0] : i === end ? round[1] : 0;
    const dome = bulge ? [40, 68].map(d => d * Math.PI / 180).map(d => at(add(p, mul(t, bulge * Math.sin(d))), t, rx * Math.cos(d), rz * Math.cos(d))) : [];
    if (bulge) tips[i ? 1 : 0] = add(p, mul(t, bulge));
    rings.push(...(i === 0 ? dome.reverse() : []), at(p, t, rx, rz), ...(i ? dome : []));
    if (i && solid) part(skinJoint(joint)).pipe('hide', c[i - 1], p, (secs[i - 1][1] + (secs[i - 1][2] ?? secs[i - 1][1])) / 2, (rx + rz) / 2, { sides: 12, line: false });
  });
  skin(joint, rings, mat, { first: tips[0], last: tips[1], tone: mat !== 'hide', ...o });
}
// Egg around c with half sizes r; q turns it.
function egg(joint, mat, c, [rx, ry, rz], { q = ID, solid = true, ...o } = {}) {
  const along = v => add(c, qrot(q, [0, v * ry, 0]));
  const small = Math.max(rx, ry, rz) < 0.4, cuts = small ? [-0.64, 0, 0.64] : [-0.72, -0.35, 0.05, 0.42, 0.75];
  muscle(joint, mat, cuts.map(v => [along(v), rx * Math.sqrt(1 - v * v), rz * Math.sqrt(1 - v * v)]), { x: qrot(q, [1, 0, 0]), solid: false, sides: small ? 9 : 16, ...(small ? { first: along(-1), last: along(1) } : { round: [ry * 0.28, ry * 0.25] }), ...o });
  if (solid) stand(joint, [...along(-0.92), rx * 1.66, rz * 1.66], [...along(0.92), rx * 1.66, rz * 1.66]);
}

// An edge of a fin moved outward, away from the edge across from it, by the width of the outline; the tip moves on along itself.
function rim(edge, other, d = 0.05) {
  return edge.map((v, i) => {
    const a = edge[Math.max(0, i - 1)], b = edge[Math.min(edge.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    let n = [-(b[1] - a[1]) / l, (b[0] - a[0]) / l];
    const across = other[Math.min(i, edge.length - 2)], from = edge[Math.min(i, edge.length - 2)];
    if (n[0] * (across[0] - from[0]) + n[1] * (across[1] - from[1]) > 0) n = [-n[0], -n[1]];
    const on = i === edge.length - 1 ? d * 1.4 / l : 0;
    return [v[0] + n[0] * d + (b[0] - a[0]) * on, v[1] + n[1] * d + (b[1] - a[1]) * on];
  });
}
// Upright shark fin in the x = 0 plane from its leading and trailing edges ([z, y] lists of equal length, root to tip), lens-shaped in
// section: a light band behind the leading edge, thickest where it ends, and a darker web, so from behind it is a spearhead; the lower `lit` of the rear rim is `rim`. half: half its thickness at the root.
function fin(joint, origin, lead, trail, half, { band = 0.34, front = 'finLight', web = 'fin', rim = 'cyan', lit = 0.4, back = 0.8, streaks = [] } = {}) {
  const n = lead.length - 1, at = (x, z, y) => sub([x, y, z], origin), mix = (i, k) => lerp(lead[i], trail[i], k), wide = i => half * Math.max(0.04, 1 - (i / n) ** 1.5);
  const rings = lead.map((_, i) => { const w = wide(i), l = mix(i, 0), m = mix(i, band), r = mix(i, back), t = mix(i, 1); return [at(0, ...l), at(w, ...m), at(w * 0.42, ...r), at(0, ...t), at(-w * 0.42, ...r), at(-w, ...m)]; });
  skin(joint, rings, (i, k) => (k === 0 || k === 5 ? front : (k === 2 || k === 3) && i < n * lit ? rim : web), { last: 'flat', smooth: false });
  const p = part(skinJoint(joint), origin);
  for (const s of [-1, 1]) for (const [a, b, w] of streaks) {             // from the rim into the web: [level, how far back], twice
    const on = ([i, k]) => { const j = Math.min(n - 1, Math.floor(i)), f = i - j, z = lerp(mix(j, k), mix(j + 1, k), f), x = lerp([wide(j)], [wide(j + 1)], f)[0] * (1 - (k - band) / (1 - band) * 0.9); return at(s * (x + 0.012), ...z); };
    const [u, v] = [on(a), on(b)], up = mul(norm(cross(sub(v, u), [1, 0, 0])), w), pts = [add(u, up), sub(u, up), v], nr = [s, 0, 0];
    face(skinJoint(joint), 'cyan', dot(cross(sub(pts[1], pts[0]), sub(pts[2], pts[0])), nr) > 0 ? pts : pts.reverse(), [nr, nr, nr]);
  }
  p.slab('fin', 'x', [lead[0], lead[n >> 1], lead[n], trail[0]], -half * 0.4, half * 0.4, { bev: 0, line: false });
}

// ---------------------------------------------------------------------------
// Geometry
// ---------------------------------------------------------------------------
// Trunk sections [z, top, bottom, half width], front to back: hide above, belly below a border a little under the widest point.
const ROUND = [0, 22, 44, 66, 88, 103, 122, 141, 161, 180].map(d => d * Math.PI / 180), BORDER = 5;
function section([z, top, bottom, w], pinch = 1) {
  const m = (top + bottom) / 2, h = (top - bottom) / 2;
  return ring(ROUND.map((a, i) => { const k = i >= BORDER ? pinch : 1; return [Math.abs(Math.sin(a)) ** 0.88 * w * k * (i % 9 ? 1 : 0), m + h * Math.cos(a) * k, z]; }));
}
const cut = (secs, z) => { const i = Math.max(1, secs.findIndex((v, j) => v[0] <= z || j === secs.length - 1)); z = Math.max(z, secs.at(-1)[0]); return lerp(secs[i - 1], secs[i], (secs[i - 1][0] - z) / (secs[i - 1][0] - secs[i][0])); };
// How far out the trunk's side is at height y of a section.
const flank = ([, top, bottom, w], y) => { const k = (y - (top + bottom) / 2) / ((top - bottom) / 2); return w * Math.max(0, 1 - k * k) ** 0.44; };
// seams: z of the folds between the belly scutes.
function trunkSkin(joint, origin, secs, { seams = [], ...o } = {}) {
  const at = secs.map(v => ({ v })), local = r => r.map(p => sub(p, origin));
  for (const z of seams) at.push({ v: cut(secs, z + 0.02), pinch: 0.985, seam: true }, { v: cut(secs, z - 0.02), pinch: 0.985 });
  at.sort((a, b) => b.v[0] - a.v[0]);
  skin(joint, at.map(a => local(section(a.v, a.pinch))), (i, k) => (side(k, 10) < BORDER ? 'hide' : at[i].seam ? 'bellyDark' : 'belly'), o);
  if (seams.length) for (let i = 1; i < at.length; i++) {           // the seam down the middle
    const [a, b] = [at[i - 1].v, at[i].v];
    face(joint + 'Skin', 'bellyDark', [[-0.017, a[2] - 0.006, a[0]], [0.017, a[2] - 0.006, a[0]], [0.017, b[2] - 0.006, b[0]], [-0.017, b[2] - 0.006, b[0]]].map(p => sub(p, origin)).reverse(), Array(4).fill([0, -1, 0]));
  }
  for (let i = 1; i < secs.length; i++) standSlab(joint, origin, section(lerp(secs[i - 1], secs[i], 0.5)), secs[i][0], secs[i - 1][0]);
}
const CHEST_SECS = [[1.75, 2.75, 1.6, 0.5], [1.5, 3.06, 1.2, 0.82], [1.1, 3.17, 0.97, 0.98], [0.6, 3.15, 0.87, 1.05], [0.05, 3.03, 0.89, 1.06], [-0.45, 2.85, 0.98, 1.02], [-0.8, 2.66, 1.06, 0.97], [-1.0, 2.35, 1.35, 0.7]];
const HIP_SECS = [[-0.4, 2.6, 1.25, 0.8], [-0.62, 2.76, 1.02, 1.0], [-1.0, 2.53, 1.1, 0.92], [-1.4, 2.26, 1.2, 0.76], [-1.75, 2.05, 1.3, 0.56], [-1.95, 1.85, 1.45, 0.34]];
const NECK_SECS = [[2.16, 3.1, 1.8, 0.74], [1.98, 3.23, 1.6, 0.86], [1.7, 3.25, 1.36, 0.91], [1.4, 3.24, 1.1, 0.95], [1.1, 3.2, 0.95, 0.99], [0.8, 2.95, 1.25, 0.8]];
const TAIL_SECS = [[[-1.5, 2.0, 1.4, 0.45], [-1.74, 2.055, 1.295, 0.565], [-2.15, 1.86, 1.38, 0.36], [-2.3, 1.75, 1.5, 0.2]],
  [[-1.98, 1.85, 1.42, 0.32], [-2.14, 1.865, 1.375, 0.365], [-2.5, 1.75, 1.47, 0.2], [-2.62, 1.68, 1.54, 0.1]], [[-2.38, 1.73, 1.49, 0.18], [-2.49, 1.755, 1.465, 0.205], [-2.75, 1.7, 1.55, 0.09]]];

function buildTrunk() {
  trunkSkin('chest', CHEST, CHEST_SECS, { seams: [1.25, 0.9, 0.5, 0.05, -0.4] });
  trunkSkin('hips', HIPS, HIP_SECS, { seams: [-0.85, -1.25] });
  // Dorsal fins and the bone spikes along the spine.
  fin('chest', CHEST, [[0.74, 3.02], [0.5, 3.32], [0.16, 3.58], [-0.3, 3.8], [-0.98, 3.93]], [[-0.52, 2.72], [-0.44, 3.05], [-0.52, 3.32], [-0.62, 3.6], [-0.98, 3.9]], 0.29,
    { back: 0.88, streaks: [[[0.9, 0.9], [2.6, 0.5], 0.035], [[0.5, 0.55], [2.0, 0.62], 0.03]] });
  fin('hips', HIPS, [[-0.68, 2.64], [-0.9, 2.86], [-1.2, 2.98], [-1.72, 2.98]], [[-1.44, 2.1], [-1.36, 2.45], [-1.44, 2.7], [-1.72, 2.95]], 0.27, { front: 'finLight', web: 'fin', lit: 1, streaks: [[[0.6, 0.85], [1.4, 0.45], 0.03]] });
  fin('hips', HIPS, [[-1.5, 2.12], [-1.68, 2.34], [-2.08, 2.4]], [[-1.92, 1.82], [-1.86, 2.14], [-2.08, 2.37]], 0.2, { front: 'cyan', web: 'finLight', lit: 1 });
  const c = part('chest', CHEST), h = part('hips', HIPS);
  const bone = (p, secs, z, x, r) => { const top = cut(secs, z)[1] - (x ? 0.05 + x * 0.12 : 0.05); for (const s of x ? [-1, 1] : [1]) p.pipe('bone', [s * x, top, z], [s * (x + r * 0.35), top + r * 1.55, z - r * 0.9], r, 0.014, { sides: 5 }); };
  for (const [z, x, r] of [[1.02, 0, 0.12], [0.68, 0.18, 0.13], [0.32, 0.27, 0.16], [-0.06, 0.28, 0.15], [-0.42, 0.24, 0.13]]) bone(c, CHEST_SECS, z, x, r);
  for (const [z, x, r] of [[-0.76, 0.17, 0.13], [-1.08, 0.24, 0.13], [-1.42, 0.14, 0.11], [-1.68, 0.18, 0.1]]) bone(h, HIP_SECS, z, x, r);
}

function buildTail() {
  tail.forEach((id, i) => trunkSkin(id, TAIL[i], TAIL_SECS[i], i === 2 ? { last: sub([0, 1.62, -2.9], TAIL[2]) } : {}));
  fin(tail[2], TAIL[2], [[-2.4, 1.7], [-2.62, 2.18], [-2.98, 2.52], [-3.56, 2.74]], [[-3.0, 1.62], [-3.06, 1.96], [-3.2, 2.3], [-3.56, 2.7]], 0.13, { rim: 'fin', lit: 0 });
  fin(tail[2], TAIL[2], [[-2.42, 1.66], [-2.72, 1.14], [-3.05, 0.88], [-3.46, 0.7]], [[-3.0, 1.66], [-3.05, 1.4], [-3.18, 1.12], [-3.46, 0.74]], 0.13, { front: 'belly', rim: 'fin', lit: 0 });
  const b = part(tail[1], TAIL[1]);
  for (const [z, y] of [[-2.12, 1.83], [-2.34, 1.76]]) b.pipe('horn', [0, y - 0.03, z], [0, y + 0.16, z - 0.08], 0.075, 0.012, { sides: 5 });
}

const GILLS = [[1.68, 0], [1.46, -0.06], [1.24, -0.12], [1.04, -0.14]];   // z and y of each slash, front to back
// Skull sections: z, top, half width, height of the widest point, top and bottom edge of the lip, palate.
const SKULL = [[1.55, 3.05, 0.72, 2.74, 2.4, 2.2, 2.42], [1.95, 3.25, 0.84, 2.7, 2.42, 2.24, 2.44], [2.25, 3.26, 0.82, 2.66, 2.48, 2.3, 2.54], [2.55, 3.2, 0.71, 2.69, 2.58, 2.4, 2.64],
  [2.85, 3.12, 0.57, 2.76, 2.68, 2.5, 2.74], [3.12, 3.05, 0.43, 2.82, 2.76, 2.58, 2.8], [3.34, 2.98, 0.3, 2.86, 2.81, 2.64, 2.8], [3.48, 2.92, 0.18, 2.87, 2.83, 2.7, 2.8]];
// Lower jaw sections along its rim, which drops from the corner of the mouth to the chin: distance, half width, depth, depth of the mouth.
const GAPE = [2.3, 2.18], CHIN = [1.54, 3.03], JAWLINE = [[-0.35, 0.6, 0.36, 0.1], [-0.08, 0.8, 0.46, 0.16], [0.22, 0.71, 0.45, 0.2], [0.52, 0.57, 0.41, 0.2], [0.8, 0.43, 0.36, 0.18], [1.0, 0.31, 0.3, 0.14], [1.11, 0.19, 0.23, 0.1]];
const RIM = norm([0, CHIN[0] - GAPE[0], CHIN[1] - GAPE[1]]), RIMUP = [0, RIM[2], -RIM[1]];
const jawAt = (d, x, up) => add([x, GAPE[0], GAPE[1]], add(mul(RIM, d), mul(RIMUP, up)));
const between = (table, i) => { const j = Math.min(table.length - 2, Math.floor(i)); return lerp(table[j], table[j + 1], i - j); };

function buildHead() {
  trunkSkin('neck', NECK, NECK_SECS, { seams: [1.95, 1.6] });
  for (const [z, dy] of GILLS) for (const [joint, mat, w, out] of [['gills', 'glow', 0.042, 0.02], ['gillFlare', 'glowHot', 0.07, 0.05]]) for (const s of [-1, 1]) {
    const at = (u, k) => { const zz = z + 0.1 - 0.42 * u * u + k * w * (1 - Math.abs(2 * u - 1) ** 3), y = 1.84 + dy + 0.74 * u; return sub([s * (Math.max(flank(cut(NECK_SECS, zz), y), flank(cut(CHEST_SECS, zz), y)) + out), y, zz], NECK); };
    for (let i = 0; i < 6; i++) {
      const pts = [at(i / 6, -1), at(i / 6, 1), at((i + 1) / 6, 1), at((i + 1) / 6, -1)], n = norm(cross(sub(pts[2], pts[0]), sub(pts[3], pts[1])));
      face(skinJoint(joint), mat, n[0] * s > 0 ? pts : pts.reverse(), Array(4).fill(n[0] * s > 0 ? n : mul(n, -1)));
    }
  }
  // Skull and upper jaw in one: a domed forehead running out into a blunt snout over a pale lip, hollow underneath.
  const skull = SKULL.map(([z, t, w, y, lt, lb, roof]) => ring([[0, t, z], [w * 0.32, t - (t - y) * 0.05, z], [w * 0.6, t - (t - y) * 0.26, z], [w * (z < 2 ? 0.88 : 0.79), t - (t - y) * 0.62, z], [w, y, z], [w * 0.99, lt, z],
    [w * 0.92, lb, z], [w * 0.78, lb + 0.05, z], [w * 0.55, roof, z], [0, roof + 0.03, z]]).map(p => sub(p, HEAD)));
  const end = SKULL.length - 1;
  skin('head', skull, (i, k) => { const j = side(k, 10); return i === end ? (j < 5 ? 'hide' : 'belly') : j < 5 ? 'hide' : j === 5 ? 'belly' : j < 8 ? 'mouth' : 'throat'; }, { last: sub([0, 2.83, 3.54], HEAD) });
  for (let i = 1; i < SKULL.length; i++) {
    const [, t, w, y, , lb] = lerp(SKULL[i - 1], SKULL[i], 0.5);
    standSlab('head', HEAD, ring([[0, t], [w * 0.6, t - (t - y) * 0.26], [w * 0.85, t - (t - y) * 0.62], [w, y], [w * 0.92, lb], [0, lb]]), SKULL[i - 1][0], SKULL[i][0]);
  }
  egg('head', 'throat', sub([0, 2.24, 1.92], HEAD), [0.72, 0.46, 0.2], { line: false, solid: false });
  // Lower jaw: a pale trough with red gums.
  const jaw = JAWLINE.map(([d, w, h, floor]) => ring([[0, -floor - 0.02], [w * 0.55, -floor], [w * 0.8, -0.05], [w * 0.92, 0], [w, -0.08], [w * 0.97, -h * 0.45], [w * 0.7, -h * 0.82], [0, -h]].map(([x, up]) => sub(jawAt(d, x, up), JAW))));
  skin('jaw', jaw, (i, k) => (i === JAWLINE.length - 1 ? 'belly' : side(k, 8) < 3 ? (i < 2 ? 'throat' : 'mouth') : 'belly'), { last: sub(jawAt(1.17, 0, -0.1), JAW) });
  for (let i = 1; i < JAWLINE.length; i++) stand('jaw', ...[JAWLINE[i - 1], JAWLINE[i]].map(([d, w, h]) => [...sub(jawAt(d, 0, -h / 2), JAW), w * 2, h]));
  const tongue = (d, x, up) => sub(jawAt(d, x, up), TONGUE);
  for (const s of [-1, 1]) muscle('tongue', 'tongue', [[tongue(0.12, s * 0.1, -0.1), 0.15, 0.09], [tongue(0.36, s * 0.11, -0.13), 0.18, 0.08], [tongue(0.56, s * 0.09, -0.13), 0.13, 0.06]], { round: [0.1, 0.13], sides: 8, line: 0.02 });
  const d = part('head', HEAD), j = part('jaw', JAW);
  for (const [k, s] of SIDES) {
    // Eyes set deep under heavy, angry brows.
    const eye = { q: qmul(euler([-6, s * 52, 0]), qaxis([0, 0, 1], s * -16)), solid: false }, on = (joint, mat, r, out, o) => egg(joint, mat, add(sub(EYE(s), joint === 'head' ? HEAD : EYE(s)), qrot(eye.q, [0, 0, out])), r, { ...eye, ...o });
    on('head', 'throat', [0.235, 0.185, 0.1], 0, { line: false });
    on('eye' + k, 'glow', [0.175, 0.135, 0.12], 0.035, { line: false });
    on('eye' + k, 'glowHot', [0.08, 0.07, 0.07], 0.1, { line: false });
    const P = p => [s * p[0], p[1], p[2]], H = p => sub(P(p), HEAD);
    muscle('head', 'hide', [[H([0.72, 3.04, 2.32]), 0.1, 0.09], [H([0.64, 3.11, 2.54]), 0.13, 0.1], [H([0.47, 3.07, 2.84]), 0.12, 0.09], [H([0.27, 2.97, 3.08]), 0.08, 0.06]], { round: [0.08, 0.06], sides: 8, line: 0.026, solid: false });
    egg('head', 'throat', H([0.19, 2.93, 3.36]), [0.035, 0.035, 0.07], { q: euler([20, s * 30, 0]), line: false, solid: false });
    // Horns: out, forward of the shoulders, up and in.
    const path = [[0.5, 2.94, 2.02, 0.2], [0.86, 2.96, 1.86, 0.235], [1.2, 3.0, 1.6, 0.25], [1.46, 3.12, 1.32, 0.245], [1.56, 3.32, 1.12, 0.22], [1.5, 3.53, 1.08, 0.18], [1.3, 3.7, 1.18, 0.125], [1.04, 3.8, 1.34, 0.07], [0.8, 3.84, 1.5, 0.015]];
    const curve = path.flatMap((v, i) => {                        // a point more between every two, on a smooth curve
      if (!i) return [v];
      const [a, b, c, d] = [path[Math.max(0, i - 2)], path[i - 1], v, path[Math.min(path.length - 1, i + 1)]];
      return [b.map((_, j) => (9 * (b[j] + c[j]) - a[j] - d[j]) / 16), v];
    });
    muscle('head', 'horn', curve.slice(0, -1).map(v => [H(v), v[3]]), { x: [0, 1, 0], sides: 10, last: H(curve.at(-1)) });
    for (const [i, k] of [[0, 0.55], [0, 0.85], [1, 0.25], [1, 0.75], [2, 0.5]]) {
      const n = Math.floor((i + k) * 2), a = curve[n], b = curve[n + 1], c = lerp(a, b, (i + k) * 2 - n), dir = norm(sub(P(b), P(a)));
      d.pipe('hornDark', add(P(c), mul(dir, -0.016)), add(P(c), mul(dir, 0.016)), c[3] + 0.018, c[3] + 0.018, { sides: 12, line: false });
    }
    // Teeth along both lips: [place along the table, length].
    for (const [i, l] of [[6.8, 0.14], [5.8, 0.29], [4.95, 0.2], [4.15, 0.25], [3.35, 0.19], [2.6, 0.16]]) {
      const [z, , w, , , lb] = between(SKULL, i);
      const x = w * 0.9 - 0.1;
      d.pipe('tooth', [s * x, lb + 0.05, z - (i > 6 ? 0.1 : 0.02)], [s * x * 0.94, lb - l, z - (i > 6 ? 0.06 : 0)], 0.115, 0.01, { sides: 4, line: false });
    }
    for (const [i, l] of [[5.8, 0.17], [4.9, 0.3], [4.1, 0.21], [3.3, 0.26], [2.5, 0.19]]) {
      const [q, w] = between(JAWLINE, i);
      const x = w * 0.9 - 0.09;
      j.pipe('tooth', jawAt(q - (i > 5 ? 0.06 : 0), s * x, -0.05), jawAt(q + (i > 5 ? 0 : 0.04), s * x * 0.95, l), 0.105, 0.01, { sides: 4, line: false });
    }
  }
  fin('head', HEAD, [[2.68, 3.1], [2.42, 3.38], [2.1, 3.56], [1.66, 3.65]], [[1.95, 3.05], [1.9, 3.24], [1.84, 3.44], [1.66, 3.62]], 0.16, { lit: 0.3, rim: 'fin', streaks: [[[0.4, 0.75], [1.7, 0.6], 0.03]] });
}
function buildEyeFlare(k, s) {      // light streaming back from the eye
  const p = part('eyeFlare' + k), o = { sides: 6, line: false };
  p.pipe('glowHot', [s * 0.04, 0, 0.05], [s * 0.14, 0.05, -0.32], 0.12, 0.08, o);
  p.pipe('glow', [s * 0.12, 0.04, -0.25], [s * 0.3, 0.16, -0.95], 0.1, 0.01, o);
  p.pipe('glow', [s * 0.08, 0.06, -0.1], [s * 0.18, 0.3, -0.55], 0.07, 0.01, o);
}

function buildFoot(joint, s, w = 1) {
  // The joint is the ankle. Two big hooves and a small darker one on the inner side, under fleshy knuckles.
  const G = p => sub(p, [0, ANKLE, 0]);
  muscle(joint, 'hide', [[G([0, 0.01, -0.08]), 0.42 * w, 0.42], [G([0, 0.24, -0.08]), 0.46 * w, 0.46], [G([0, 0.5, -0.04]), 0.42 * w, 0.43]], { round: [0, 0.3], first: 'flat' });
  for (const [mat, x, z, r, h, yaw] of [['horn', s * -0.05, 0.36, 0.25, 0.4, s * 6], ['horn', s * 0.36, 0.08, 0.23, 0.38, s * 52], ['hornDark', s * -0.4, 0.12, 0.17, 0.32, s * -45]]) {
    const q = qaxis([0, 1, 0], yaw), x0 = qrot(q, [1, 0, 0]), back = qrot(q, [0, 0, -1]);
    muscle(joint, mat, [[G([x, 0, z]), r, r * 1.08], [G([x, h * 0.45, z]), r * 0.97, r * 1.05], [G(add([x, h * 0.72, z], mul(back, r * 0.12))), r * 0.76, r * 0.86]], { x: x0, first: 'flat', round: [0, h * 0.28], sides: 10 });
    if (mat === 'horn') egg(joint, 'hide', G(add([x, h * 0.98, z], mul(back, r * 0.95))), [r * 0.95, r * 0.72, r], { q, line: 0.024, solid: false });
  }
}

function buildFrontLeg(k, s) {
  const U = rested('armU' + k), L = rested('armL' + k);
  // The shoulder and its stones are set down in model space at rest.
  const C = [s * 1.24, 2.07, 0.42], R = [0.52, 0.66, 0.68];
  egg('armU' + k, 'hide', U.p(C), R, { q: U.q() });
  muscle('armU' + k, 'hide', [[[s * 0.08, -0.25, 0], 0.44, 0.5], [[0, -0.7, 0], 0.45, 0.5], [[0, -1.0, 0], 0.44, 0.47]], { round: [0, 0.35] });
  muscle('armL' + k, 'hide', [[[0, 0.1, 0], 0.44, 0.48], [[s * 0.02, -0.18, 0.02], 0.5, 0.54], [[s * 0.02, -0.45, 0.02], 0.47, 0.5], [[0, -0.72, 0], 0.4, 0.42], [[0, -0.98, 0], 0.4, 0.41]], { round: [0.35, 0] });
  // The bulge of the inner forearm, pale underneath.
  egg('armL' + k, i => (i ? 'hide' : 'belly'), [s * -0.24, -0.18, 0.33], [0.32, 0.36, 0.32], { q: L.q(euler([0, 0, s * -32])), solid: false, sides: 16, tone: false });
  const pebble = (joint, T, c, r, y, z, h, w) => {
    const v = [0, (y - c[1]) / r[1], (z - c[2]) / r[2]], out = Math.sqrt(Math.max(0.05, 1 - v[1] ** 2 - v[2] ** 2)), n = norm([s * out / r[0], v[1] / r[1], v[2] / r[2]]);
    egg(joint, 'stone', T.p(add([c[0] + s * out * r[0], y, z], mul(n, 0.02))), [0.1, h / 2, w / 2], { q: qmul(T.q(), qbasis(n, norm(cross(cross(n, [0, 1, 0]), n)), norm(cross(n, [0, 1, 0])))), sides: 9, line: 0.03, solid: false });
  };
  for (const [y, z, w, h] of [[2.45, 0.3, 0.42, 0.27], [2.17, 0.58, 0.4, 0.34], [2.18, 0.24, 0.29, 0.32], [2.52, 0.06, 0.18, 0.17], [2.28, 0.0, 0.21, 0.2], [1.9, 0.62, 0.22, 0.22], [1.93, 0.42, 0.22, 0.17]]) pebble('armU' + k, U, C, R, y, z, h, w);
  for (const [y, z, r] of [[0.14, 0.12, 0.2], [0.1, -0.14, 0.17], [-0.1, 0.02, 0.17], [-0.34, 0.12, 0.2]]) egg('armL' + k, 'stone', [s * (0.5 + Math.min(0, y) * 0.02), y, z], [0.07, r / 2, r * 0.45], { sides: 8, line: 0.026, solid: false });
  // The leg fin, sweeping out, back and down.
  const w = part('legFin' + k), fan = [[-0.06, 0.24], [0.1, 0.54], [0.38, 0.22], [0.58, -0.28]], under = [[-0.06, 0], [0.02, -0.2], [0.24, -0.08], [0.58, -0.3]];
  const inner = fan.map((v, i) => [0, 1].map(a => v[a] + (under[i][a] - v[a]) * 0.4));
  for (let i = 1; i < fan.length; i++) for (const [mat, a, b] of [['finLight', fan, inner], ['fin', inner, under]]) {
    const pts = [a[i - 1], a[i], b[i], b[i - 1]].filter((v, j, all) => j === 0 || Math.hypot(v[0] - all[j - 1][0], v[1] - all[j - 1][1]) > 0.03);
    w.slab(mat, 'z', mirror(pts, s), -0.05, 0.05, flat);
  }
  const [out, low] = [rim(fan, under), rim(under, fan)];
  for (let i = 1; i < fan.length; i++) w.slab('outline', 'z', mirror([out[i - 1], out[i], low[i], low[i - 1]], s), -0.012, 0.012, flat);
  buildFoot('footF' + k, s);
}

function buildHindLeg(k, s) {
  muscle('thigh' + k, 'hide', [[[s * 0.06, 0.18, -0.02], 0.4, 0.46], [[s * 0.08, -0.12, 0], 0.46, 0.57], [[s * 0.06, -0.42, 0.02], 0.43, 0.52], [[0, -0.72, 0.02], 0.34, 0.39]], { round: [0.28, 0.22], sides: 14 });
  muscle('shin' + k, 'hide', [[[0, 0.02, 0.02], 0.34, 0.38], [[0, -0.28, 0], 0.37, 0.4], [[0, -0.56, -0.02], 0.33, 0.34], [[0, -0.82, -0.02], 0.35, 0.37]], { round: [0.26, 0] });
  egg('shin' + k, 'hide', [s * 0.06, 0.02, 0.32], [0.18, 0.17, 0.14], { line: 0.026, solid: false });
  buildFoot('footH' + k, s, 0.95);
}

// ---------------------------------------------------------------------------
// Posing
// ---------------------------------------------------------------------------
const HALF = qaxis([0, 1, 0], 180);
const foot = (x, z, y = ANKLE, pitch = 0, yaw = 0) => ({ p: [x, y, z], q: euler([pitch, yaw, 0]) });
const standing = () => Object.fromEntries(Object.entries(FEET).map(([k, [x, z]]) => [k, foot(x, z)]));
// Lifts a foot whose tilted hooves would dig into the ground.
const HOOF = SIDES.flatMap(([, x]) => [[x * 0.36, -ANKLE, 0.62], [x * 0.62, -ANKLE, 0.3], [x * 0.6, -0.14, 0.16], [x * 0.4, -ANKLE, -0.46], [x * 0.3, -0.08, 0.56], [x * 0.38, 0.26, 0.2]]);
const above = ({ p, q }) => ({ p: [p[0], Math.max(p[1], -Math.min(...HOOF.map(v => qrot(q, v)[1]))), p[2]], q });
const PAWS = Object.entries(LEGS).flatMap(([pair, leg]) => SIDES.map(([k, s]) => ({ pair, leg, k, s })));

// pose: { hips: offset, pelvis, chest: rotations in model space, stretch: how far the chest slides forward, neck, head: rotations
// relative to the parent, jaw: degrees (0 is the reference's wide open mouth, SHUT closes it), tongue: degrees, tail: [[pitch, yaw], ...]
// per joint, feet: { FL, FR, HL, HR: { p, q } } in model space, fins: degrees the leg fins fold back, flare: 0..1 (light streaming
// from eyes and gills), dark: 0..1 (eyes and gills going out), crane: how far the neck stretches forward, tuck: how far the left legs'
// roots are pressed into the body, splay: { FL, ... } how far outward elbows and knees point }
const SHUT = -35, JAW_SCALE = 45 / 35;
// Where the two halves of the trunk are in a pose: { hips, chest: { p, q } }.
function trunk({ hips = [0, 0, 0], pelvis = ID, chest = ID, stretch = 0 }) {
  const p = add(HIPS, hips);
  return { hips: { p, q: pelvis }, chest: { p: add(p, qrot(pelvis, add(sub(CHEST, HIPS), [0, 0, stretch]))), q: chest } };
}
function solve(pose) {
  const { pelvis = ID, chest = ID, neck = ID, head = ID, jaw = 0, tongue = 0, tail: bends = [], flare = 0, dark = 0, crane = 0, tuck = 0 } = pose, out = {};
  const frames = trunk(pose);
  out.hips = { t: frames.hips.p, q: pelvis };
  out.chest = { t: qrot(qinv(pelvis), sub(frames.chest.p, frames.hips.p)), q: qmul(qinv(pelvis), chest) };
  out.neck = { t: add(sub(NECK, CHEST), [0, 0, crane]), q: neck };
  out.head = { q: head };
  out.jaw = { q: euler([jaw * JAW_SCALE, 0, 0]) };
  out.tongue = { q: euler([tongue, 0, 0]) };
  tail.forEach((id, i) => { out[id] = { q: euler([...(bends[i] || [0, 0]), 0]) }; });
  out.gillFlare = { s: 0.8 + 0.21 * flare - 0.2 * dark };
  out.gills = { s: 1 - 0.2 * dark };
  for (const [k] of SIDES) { out['eyeFlare' + k] = { s: flare }; out['eye' + k] = { s: 1 - 0.99 * dark }; }
  for (const { pair, leg, k, s } of PAWS) {
    const ids = leg.ids.map(id => id + k), F = frames[leg.parent], root = add(sub(leg.root(s), leg.at), [k === 'L' ? -tuck : 0, 0, 0]), from = add(F.p, qrot(F.q, root));
    const paw = above(pose.feet[pair + k]), d = sub(paw.p, from), reach = leg.a + leg.b - 0.004;
    const target = len(d) > reach ? { p: add(from, mul(d, reach / len(d))), q: paw.q } : paw;
    solveLimb(out, ids, F.q, from, target, leg.a, leg.b, qrot(F.q, [s * (pose.splay?.[pair + k] ?? (pair === 'F' ? 0.3 : 0.1)), 0, leg.bend]));
    out[ids[0]].t = root;
    if (leg.bend < 0) {      // bent backwards the bones come out facing back: turn them round so +Z is the front on every leg
      out[ids[0]].q = qmul(out[ids[0]].q, HALF);
      for (const id of ids.slice(1)) out[id].q = qmul(HALF, id === ids[2] ? out[id].q : qmul(out[id].q, HALF));
    }
  }
  for (const [k, s] of SIDES) out['legFin' + k] = { q: qmul(FIN_REST[k], euler([0, s * (pose.fins || 0), 0])) };
  for (const [id, geo] of Object.entries(SKIN)) out[id] = { geo };
  return out;
}
const FIN_REST = { L: ID, R: ID };

// Geometry of the legs is set down on the standing pose, so it needs the joints' rotations there.
const REST = mech.world(solve({ feet: standing() }));
for (const [k, s] of SIDES) FIN_REST[k] = qmul(qinv(REST['armL' + k].q), euler([0, s * 38, 0]));
// Places and directions given in model space at rest, seen from a joint that is tilted there; at() goes the other way.
function rested(joint) {
  const { p, q } = REST[joint], back = qinv(q);
  return { p: v => qrot(back, sub(v, p)), q: (r = ID) => qmul(back, r), at: v => add(p, qrot(q, v)) };
}
buildTrunk();
buildTail();
buildHead();
for (const [k, s] of SIDES) { buildFrontLeg(k, s); buildHindLeg(k, s); buildEyeFlare(k, s); }

const TAU = Math.PI * 2, wave = (t, lag = 0, n = 1) => Math.sin((t * n - lag) * TAU);
const swish = (t, amp, n = 1) => tail.map((_, i) => [0, amp * (0.6 + 0.4 * i) * wave(t, 0.13 * i, n)]);

// One foot of a gait at phase ph: planted, sliding back at a constant speed for `duty` of the cycle, then swinging forward.
function step(ph, { x, z, stride, lift, duty, curl = 30 }) {
  ph = ((ph % 1) + 1) % 1;
  if (ph < duty) return foot(x, z + stride * (0.5 - ph / duty));
  const k = (ph - duty) / (1 - duty), up = Math.sin(k * Math.PI);
  return foot(x, z + stride * (smooth(k) - 0.5), ANKLE + lift * up, curl * Math.sin(k * TAU) * (k < 0.5 ? 1 : 0.6));
}

const turn = (pitch, yaw = 0, roll = 0) => euler([pitch, yaw, roll]);
const keys = (t, ...ks) => track(t, ks);

// The gallop: each foot's x and when in the stride it lands; per leg pair the middle of its step, step length, lift and elbow or knee splay.
const RUN = { FL: [1.5, 0.44], FR: [-1.5, 0.52], HL: [1.6, 0], HR: [-1.6, 0.08], F: [1.1, 1.45, 0.6, 0.6], H: [-1.5, 1.45, 0.28, -0.3] };

// Where the feet go in the fall. kneel: folded back under the chest (model space); drawn: pulled in while it rolls, and limp: how they
// come to rest (both in the space of the trunk part the leg hangs from). splay: the left elbow and knee on the ground.
const FALL = {
  kneel: { FL: [1.99, 0.58, 0], FR: [-1.87, 0.61, 0.63], HL: [1.43, 0.45, -1.75], HR: [-1.38, ANKLE, -1.37] },
  drawn: { FL: [1.7, 2.02, 2.66], FR: [-1.44, 1.23, 1.56], HL: [0.77, 0.2, -2.2], HR: [-1.69, 0.64, -0.85] },
  limp: { FL: [1.38, 0.48, 1.54], FR: [-1.02, 0.16, 0.24], HL: [0.65, 1.04, -1.64], HR: [-0.23, 0.2, -2.01] },
  splay: [0.12, 0.51], tuck: 0.15, tail: [-17, -5, -2],
};

const CLIPS = {
  idle: { time: 2, frames: 24, pose: t => {
    const b = 0.5 - 0.5 * Math.cos(t * TAU);
    return { hips: [0, -0.04 * b, 0], chest: turn(1.4 * b), neck: turn(2 * b, 4 * wave(t)), head: turn(-1 * b, 3 * wave(t)),
      jaw: -8 * b, tongue: 5 * wave(t), tail: tail.map((_, i) => [0, (6 + 3 * i) * wave(t) - 3 * i * wave(t, 0, 2)]), feet: standing() };
  } },
  // Four-beat prowl: each shoulder rides up over its planted leg.
  walking: { time: 1.4, frames: 32, pose: t => {
    const at = (x, z, land) => step(t - land, { x, z, stride: 1, lift: 0.34, duty: 0.64, curl: 26 });
    const swing = (land, amp) => amp * Math.cos((t - land) * TAU);               // peaks when the left foot of that pair is `land`ed
    return {
      hips: [swing(0.31, 0.05), -0.1 + 0.05 * Math.cos((t - 0.3) * TAU * 2), 0],
      pelvis: turn(1.5 * wave(t, 0.1, 2), swing(0, -5), swing(0.31, 5)),
      chest: turn(4 + 2 * wave(t, 0.35, 2), swing(0.75, -6), swing(0.06, 7)),
      neck: turn(7 + 3 * wave(t, 0.42, 2), swing(0.75, 5), swing(0.06, -4)), head: turn(3 - 2 * wave(t, 0.5, 2), swing(0.8, 3), swing(0.1, -3)),
      jaw: -20 + 6 * wave(t, 0.1, 2), tongue: 5 * wave(t, 0.2, 2), tail: swish(t, 15),
      feet: { HL: at(1.36, -1.6, 0), FL: at(1.5, 0.95, 0.75), HR: at(-1.36, -1.6, 0.5), FR: at(-1.5, 0.95, 0.25) },
    };
  } },
  // Horn gore: sinks back with the head down, tosses it up through the target at 50% and snaps the jaws shut on the way.
  attack: { time: 0.9, frames: 28, pose: t => {
    const gore = keys(t, [0, 0], [0.32, -1], [0.5, 0.72, 'fall'], [0.6, 1], [0.72, 0.8], [1, 0]);   // -1 wound up, 1 tossed
    const part = (down, up) => (gore < 0 ? -gore * down : gore * up);
    const hop = Math.sin(Math.PI * Math.max(0, Math.min(1, (t - 0.38) / 0.34))), feet = standing();
    for (const [k, lag] of [['FL', 0], ['FR', 0.1]]) { feet[k].p[1] += (0.5 - lag) * hop; feet[k].p[2] += 0.14 * hop; feet[k].q = turn(34 * hop); }
    return {
      hips: [0, part(-0.2, -0.12), part(-0.34, 0.26)], pelvis: turn(part(5, -10), part(4, -3)), chest: turn(part(13, -19), part(9, -8), part(5, -5)),
      crane: 0.16 * Math.max(0, -gore), neck: turn(part(18, -15), part(8, -8), part(8, -10)), head: turn(part(20, -13), part(4, -6), part(10, -14)),
      jaw: keys(t, [0, 0], [0.3, -22], [0.46, 0], [0.5, 2], [0.58, SHUT, 'fall'], [0.74, SHUT + 2], [1, 0]), tongue: part(-6, 0),
      tail: tail.map((_, i) => [part(-10, 14), part(14, -20) * (0.7 + 0.3 * i)]), feet,
      flare: keys(t, [0, 0], [0.3, 0.35], [0.5, 1], [0.7, 0.5], [0.9, 0], [1, 0]),
    };
  } },
  // Full gallop, looping: gathered when the stride wraps, stretched out at 36%.
  special: { time: 0.7, frames: 28, pose: t => {
    const reach = -Math.cos((t - 0.88) * TAU), rock = Math.cos((t - 0.17) * TAU);  // 1 stretched, -1 bunched; 1 rearing, -1 diving
    const paw = k => { const [x, land] = RUN[k], [z, stride, lift] = RUN[k[0]]; return step(t - land, { x, z, stride, lift, duty: 0.3, curl: 48 }); };
    const lash = tail.map((_, i) => [-8 * reach + 7 * Math.cos((t - 0.3 - 0.12 * i) * TAU), 5 * wave(t, 0.12 * i)]);
    return {
      hips: [0, 0.03 + 0.15 * reach, 0.12 * rock], pelvis: turn(9 * reach - 3 * rock), chest: turn(1 - 5 * reach - 10 * rock, 0, 2 * wave(t)), crane: 0.32, stretch: 0.2 + 0.1 * reach,
      neck: turn(17 + 6 * rock, 0, -2 * wave(t)), head: turn(24 + 5 * rock), jaw: -24 + 9 * reach, tongue: 6 * reach,
      tail: lash, fins: 25, splay: { FL: RUN.F[3], FR: RUN.F[3], HL: RUN.H[3], HR: RUN.H[3] }, feet: { HL: paw('HL'), HR: paw('HR'), FL: paw('FL'), FR: paw('FR') },
      flare: 0.8 + 0.2 * Math.cos((t - 0.36) * TAU),
    };
  } },
  // The front legs give way mid-stride, the chest ploughs in, and it rolls over onto its left side.
  death: { time: 2, frames: 40, pose: t => {
    const roll = turn(0, 0, keys(t, [0, 0], [0.38, 0], [0.62, -88, 'fall'], [0.69, -82], [0.76, -88, 'fall'], [1, -88]));
    const lay = (pitch, yaw) => qmul(turn(pitch, yaw), roll);
    const pose = {
      hips: keys(t, [0, [0, 0, 0]], [0.1, [0, 0.05, 0.12]], [0.26, [0, -0.2, 0.42], 'fall'], [0.38, [0, -0.44, 0.5]], [0.5, [0.05, -0.3, 0.5]], [0.62, [0.1, -0.2, 0.5]], [0.69, [0.1, -0.3, 0.5]], [0.76, [0.1, -0.35, 0.5], 'fall'], [1, [0.1, -0.35, 0.5]]),
      pelvis: lay(keys(t, [0, 0], [0.1, -4], [0.26, 14, 'fall'], [0.38, 4], [0.62, -21], [1, -21]), keys(t, [0, 0], [0.38, 0], [0.62, 6], [1, 6])),
      chest: lay(keys(t, [0, 0], [0.1, -8], [0.26, 12, 'fall'], [0.38, 6], [0.62, 0], [1, 0]), keys(t, [0, 0], [0.38, 0], [0.62, -4], [1, -4])),
      tuck: keys(t, [0, 0], [0.42, 0], [0.58, FALL.tuck], [1, FALL.tuck]), splay: { FL: keys(t, [0, 0.3], [0.38, 0.3], [0.5, FALL.splay[0]], [1, FALL.splay[0]]), HL: keys(t, [0, 0.1], [0.38, 0.1], [0.5, FALL.splay[1]], [1, FALL.splay[1]]) },
      neck: turn(keys(t, [0, 0], [0.1, -16], [0.26, 4], [0.32, -14], [0.6, 4], [1, 8]), keys(t, [0, 0], [0.4, 0], [0.62, -6], [0.66, 9, 'fall'], [1, 9])),
      head: turn(keys(t, [0, 0], [0.1, -10], [0.26, -8], [0.34, -18], [0.6, 0], [1, 6]), keys(t, [0, 0], [0.4, 0], [0.7, 4], [1, 4])),
      jaw: keys(t, [0, 0], [0.12, 4], [0.27, SHUT, 'fall'], [0.4, -14], [0.62, -30, 'fall'], [0.75, -16], [1, -16]), tongue: keys(t, [0, 0], [0.6, 0], [0.8, 10], [1, 10]),
      tail: tail.map((_, i) => [keys(t, [0, 0], [0.26, -14], [0.4, 12], [0.54, 25], [0.7, 0], [1, 0]), keys(t, [0, 0], [0.2, 10], [0.4, -12], [0.6, 9], [0.76, FALL.tail[i], 'fall'], [1, FALL.tail[i]])]),
      fins: keys(t, [0, 0], [0.3, 0], [0.42, 60], [0.6, 95], [0.72, 60], [1, 60]),
      dark: keys(t, [0, 0], [0.62, 0], [0.7, 0.7], [0.74, 0.2], [0.84, 1], [1, 1]),
    };
    const body = trunk(pose), feet = standing();
    // Planted, buckling under the chest, then limp: laid out in the space of the trunk part each leg hangs from.
    const fold = keys(t, [0, 0], [0.06, 0], [0.24, 1], [1, 1]), go = keys(t, [0, 0], [0.36, 0], [0.5, 1], [1, 1]), spread = keys(t, [0, 0], [0.52, 0], [0.72, 1], [1, 1]);
    for (const [k, v] of Object.entries(FALL.limp)) {
      const front = k[0] === 'F', F = front ? body.chest : body.hips, at = front ? CHEST : HIPS;
      const down = { p: lerp(feet[k].p, FALL.kneel[k], fold), q: turn(front ? 80 * fold : 0) };
      down.p[1] += (front ? 0.2 : 0) * Math.sin(Math.PI * fold);
      down.p[1] += 0.25 * Math.sin(Math.PI * go);
      feet[k] = { p: lerp(down.p, add(F.p, qrot(F.q, sub(lerp(FALL.drawn[k], v, spread), at))), go), q: nlerp(down.q, qmul(F.q, turn(front ? 30 : 25)), go) };
    }
    return { ...pose, feet };
  } },
};

mech.write({ clips: CLIPS, solve });
if (process.argv.includes('--check')) {
  const both = (...ids) => ids.flatMap(id => [id + 'L', id + 'R']);
  const hinge = (joint, c) => c[2] < 0.8;                       // the back of the skull and the palate, where the jaw hangs
  const nape = (joint, c) => joint === 'chestSkin' && (c[2] > 1.4 || (c[1] > 0.1 && c[2] > 0.6));   // the front of the trunk, inside the neck
  const skinned = list => list.flatMap(id => (SKIN[id + 'Skin'] ? [id, id + 'Skin'] : [id]));
  const groups = {
    front: [both('armL', 'footF'), ['chest', 'hips', 'neck', 'head', 'jaw', ...both('thigh', 'shin', 'footH')]],
    hind: [both('shin', 'footH'), ['hips', 'chest', ...tail, ...both('armU', 'armL', 'footF')]],
    left: [['armLL', 'footFL', 'shinL', 'footHL', 'legFinL'], ['armLR', 'footFR', 'shinR', 'footHR']],
    head: [['head', 'jaw'], ['chest', ...both('armU', 'armL', 'footF')], { skip: nape }],
    jaw: [['jaw', 'tongue'], ['head'], { skip: hinge }],
    tail: [tail, both('thigh', 'shin', 'footH')],
    fins: [both('legFin'), ['hips', ...both('thigh', 'shin')]],
  };
  for (const [clip, { frames, pose }] of Object.entries(CLIPS)) {      // the lowest point of the skins themselves
    const low = Array.from({ length: frames / 2 + 1 }, (_, i) => {
      const W = mech.world(solve(pose(i * 2 / frames)));
      return Math.min(...Object.entries(SKIN).flatMap(([id, geo]) => Object.entries(geo).filter(([m]) => m !== 'outline').map(([, { pos }]) => {
        const { p, q } = W[id], up = [0, 1, 2].map(a => qrot(q, [0, 1, 2].map(b => +(a === b)))[1]);
        let y = Infinity;
        for (let v = 0; v < pos.length; v += 3) y = Math.min(y, p[1] + up[0] * pos[v] + up[1] * pos[v + 1] + up[2] * pos[v + 2]);
        return y;
      })));
    });
    console.log(clip.padEnd(8), 'skin'.padEnd(8), low.map(y => y.toFixed(2)).join(' '));
  }
  mech.report({ clips: CLIPS, solve, groups: Object.fromEntries(Object.entries(groups).map(([k, [a, b, o]]) => [k, [skinned(a), skinned(b), o]])) });
}
