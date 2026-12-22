// Builds the low-poly 3D model of Ácido-Spitter, the acid-spitting reptile Kaiju (`acido-spitter`).
// Usage: node tools/models/build-acido-spitter-model.mjs [--check]     (--check prints how far legs, head, jaw, acid and tail sink
//                                                                      into the body and each other, and the lowest point, also of the skins)
// Outputs:
//   - assets/models/acido-spitter.glb          (glTF 2.0: rigid node rig, clips idle, walking, attack, death)
//   - assets/models/acido-spitter-viewer.html  (viewer.html with the model embedded; opens straight from disk)
//
// "L" is the creature's left (+X). Proportions are measured on the reference image (front, profile, back).

import {
  add, sub, mul, cross, dot, norm, len, lerp, qmul, qinv, qrot, qaxis, qbasis, euler, flat, smooth, nlerp, track, solveLimb, createMech, ID, SIDES,
  addFace, skinRings, ring, ringSide as side, between, jawLine,
} from './mech-kit.mjs';

// Colours sampled from the reference. The sacs glow from inside: hot at the top, deep green underneath.
const MATERIALS = {
  hideLight:  { color: 0xc84f94 },
  hide:       { color: 0xa0408f },
  hideDark:   { color: 0x742f7e },
  hideDeep:   { color: 0x4d2459 },
  belly:      { color: 0x4d2756 },
  bellyDark:  { color: 0x33294a },
  crest:      { color: 0x1f7a56 },
  crestLight: { color: 0x43b780 },
  crestDark:  { color: 0x2c532e },
  crestEdge:  { color: 0xb4f5b0, emissive: 0x2c5c38 },
  acid:       { color: 0xaecd0c, emissive: 0x36440a },
  acidLight:  { color: 0xd6de1a, emissive: 0x55590a },
  acidDark:   { color: 0x6f9a12, emissive: 0x263a04 },
  acidDeep:   { color: 0x456e14, emissive: 0x142604 },
  slime:      { color: 0x9cc814, emissive: 0x3f5c06 },
  acidHot:    { color: 0xfbffb0, emissive: 0xb8bc58 },
  sagLight:   { color: 0x68744a },          // the empty sacs of the corpse
  sag:        { color: 0x4c5a3a },
  sagDark:    { color: 0x333f30 },
  eye:        { color: 0xe0f01e, emissive: 0x9ab010 },
  tooth:      { color: 0xf3dfae, emissive: 0x4a4030 },
  claw:       { color: 0xd9b684 },
  clawLight:  { color: 0xf0d8aa },
  clawDark:   { color: 0x9c7456 },
  mouth:      { color: 0x8a2350 },
  gum:        { color: 0xc23c72 },
  throat:     { color: 0x15060f },
  outline:    { color: 0x130a18, unlit: true },
};

const mech = createMech({ name: 'acido-spitter', title: 'Ácido-Spitter', materials: MATERIALS, outline: 0.036 });
const { node, chain, part } = mech;

// ---------------------------------------------------------------------------
// Rig. Joint positions are in model space at rest; legs hang down each joint's own -Y.
// ---------------------------------------------------------------------------
const HIPS = [0, 1.9, -1.2], CHEST = [0, 2.1, -0.3], NECK = [0, 2.5, 0.95], HEAD = [0, 2.75, 1.55], JAW = [0, 2.3, 1.75];
const TAIL = [[0, 1.68, -1.75], [0, 1.26, -2.12], [0, 0.88, -2.46], [0, 0.58, -2.84], [0, 0.43, -3.22]], TAIL_TIP = [0, 0.52, -3.66];
const THROAT = [0, 2.06, 1.98];                                     // the glow at the back of the mouth, on the head
const ACID = [[0, 1.72, 2.32], [0, 1.66, 2.82], [0, 1.48, 3.18], [0, 1.18, 3.42], [0, 0.86, 3.5]], ACID_TIP = [0, 0.56, 3.52];   // the strand, on the jaw
const GULP = [[0, 1.78, 0.85], [0, 1.98, 1.62]];                     // the mouthful of acid that climbs the throat before a spit: from, to
const EYE = s => [s * 0.545, 2.8, 2.36];
// Acid sacs: joint, parent, its place at rest, centre, half sizes [x, y, z]. A sac's joint sits where it grows out of the body, so scaling it swells it outward.
const SACS = [
  ['sacBack', 'hips', [0, 2.5, -1.12], [0, 2.78, -1.2], [0.56, 0.54, 0.56]],
  ...SIDES.flatMap(([k, s]) => [
    ['sacA' + k, 'chest', [s * 0.8, 2.75, 0.38], [s * 1.06, 2.94, 0.36], [0.32, 0.33, 0.33]],
    ['sacB' + k, 'chest', [s * 0.85, 2.55, -0.38], [s * 1.24, 2.7, -0.4], [0.5, 0.56, 0.58]],
    ['sacC' + k, 'hips', [s * 0.75, 2.2, -1.1], [s * 1.14, 2.5, -1.14], [0.42, 0.45, 0.46]],
  ]),
];
// Tiny blisters, fixed to the trunk: joint, parent, centre, radius.
const BLISTERS = SIDES.flatMap(([k, s]) => [['chest', [0.86, 3.2, 0.02], 0.17], ['chest', [0.98, 2.12, -0.56], 0.14], ['hips', [0.8, 2.86, -0.86], 0.18], ['hips', [0.86, 1.98, -1.5], 0.15]]
  .map(([parent, c, r], i) => ['blister' + i + k, parent, [s * c[0], c[1], c[2]], r]));
// Per leg pair: root joint, bones, which way the middle joint bends (z), how far out it points, where the foot stands.
const ANKLE = 0.42;
const LEGS = {
  F: { ids: ['armU', 'armL', 'footF'], root: s => [s * 0.98, 2.1, 0.55], a: 1.16, b: 1.36, bend: -1, splay: 0.75, parent: 'chest', at: CHEST },
  H: { ids: ['thigh', 'shin', 'footH'], root: s => [s * 0.82, 1.62, -1.4], a: 0.86, b: 1.1, bend: 1, splay: 0.55, parent: 'hips', at: HIPS },
};
const FEET = { FL: [1.42, 0.95], FR: [-1.42, 1.5], HL: [1.42, -1.78], HR: [-1.42, -1.25] };   // the reference's staggered stance: [x, z]

node('acido-spitter', null);
node('hips', 'acido-spitter', HIPS);
node('chest', 'hips', sub(CHEST, HIPS));
node('neck', 'chest', sub(NECK, CHEST));
node('head', 'neck', sub(HEAD, NECK));
node('jaw', 'head', sub(JAW, HEAD));
node('throatGlow', 'head', sub(THROAT, HEAD));
node('pool', 'jaw');
node('gulp', 'neck', sub(GULP[0], NECK));
const acid = chain('acid', 'jaw', JAW, ACID);
const tail = chain('tail', 'hips', HIPS, TAIL);
const PLACE = { hips: HIPS, chest: CHEST };
for (const [id, parent, at] of [...SACS, ...BLISTERS]) node(id, parent, sub(at, PLACE[parent]));
for (const [k, s] of SIDES) {
  node('eye' + k, 'head', sub(EYE(s), HEAD));
  for (const { ids, root, a, b, parent, at } of Object.values(LEGS)) {
    node(ids[0] + k, parent, sub(root(s), at));
    node(ids[1] + k, ids[0] + k, [0, -a, 0]);
    node(ids[2] + k, ids[1] + k, [0, -b, 0]);
  }
}

// ---------------------------------------------------------------------------
// Posing
// ---------------------------------------------------------------------------
const HALF = qaxis([0, 1, 0], 180);
const standing = () => Object.fromEntries(Object.entries(FEET).map(([k, [x, z]]) => [k, { p: [x, ANKLE, z], q: ID }]));
const SKIN = {};                                                    // free meshes per joint, see skin()

// pose: { hips: offset, pelvis, chest: rotations in model space, neck, head: rotations relative to the parent, jaw: degrees (0 is the
// reference's wide open mouth, negative closes it), tail, acid: [[pitch, yaw], ...] per joint, sacs: { joint: scale }, throat: scale of
// the glow, strand: scale of the acid strand (0 hides it), gulp: [scale, how far up the throat], pool: scale of the acid in the jaw, blisters: scale,
// eyes: scale, splay: { FL, ... } how far out elbows and knees point, limp: legs that do not reach their feet stop short, feet: { FL, FR, HL, HR: { p, q } } in model space }
function solve(pose) {
  const { hips = [0, 0, 0], pelvis = ID, chest = ID, neck = ID, head = ID, jaw = 0, tail: bends = [], acid: sway = [], sacs = {}, throat = 1, strand = 1, gulp = [0, 0], pool = 1, blisters = 1, eyes = 1 } = pose, out = {};
  const at = add(HIPS, hips), frames = { hips: { p: at, q: pelvis }, chest: { p: add(at, qrot(pelvis, sub(CHEST, HIPS))), q: chest } };
  out.hips = { t: at, q: pelvis };
  out.chest = { q: qmul(qinv(pelvis), chest) };
  out.neck = { q: neck };
  out.head = { q: head };
  out.jaw = { q: euler([jaw, 0, 0]) };
  out.throatGlow = { s: throat };
  tail.forEach((id, i) => { out[id] = { q: euler([...(bends[i] || [0, 0]), 0]) }; });
  // The strand lies over the jaw and hangs plumb from its bend, however the head is held.
  const ahead = qrot([chest, neck, head, out.jaw.q].reduce(qmul), [0, 0, 1]), plumb = Math.atan2(ahead[1], ahead[2]) * 180 / Math.PI;
  acid.forEach((id, i) => { const [pitch, yaw] = sway[i] || [0, 0]; out[id] = { q: euler([pitch + (i === 2 ? plumb : 0), yaw, 0]), ...(i ? {} : { s: strand }) }; });
  out.gulp = { t: sub(lerp(...GULP, gulp[1]), NECK), s: gulp[0] };
  out.pool = { s: pool };
  for (const [id] of BLISTERS) out[id] = { s: blisters };
  for (const [k] of SIDES) out['eye' + k] = { s: eyes };
  for (const [id] of SACS) out[id] = { s: sacs[id] ?? 1 };
  for (const [pair, leg] of Object.entries(LEGS)) for (const [k, s] of SIDES) {
    const ids = leg.ids.map(id => id + k), F = frames[leg.parent], from = add(F.p, qrot(F.q, sub(leg.root(s), leg.at)));
    const foot = pose.feet[pair + k], d = sub(foot.p, from), reach = leg.a + leg.b - 0.004;
    const target = pose.limp && len(d) > reach ? { p: add(from, mul(d, reach / len(d))), q: foot.q } : foot;
    solveLimb(out, ids, F.q, from, target, leg.a, leg.b, qrot(F.q, [s * (pose.splay?.[pair + k] ?? leg.splay), 0, leg.bend]));
    if (leg.bend < 0) {      // bent backwards the bones come out facing back: turn them round so +Z is the front on every leg
      out[ids[0]].q = qmul(out[ids[0]].q, HALF);
      for (const id of ids.slice(1)) out[id].q = qmul(HALF, id === ids[2] ? out[id].q : qmul(out[id].q, HALF));
    }
  }
  for (const [id, geo] of Object.entries(SKIN)) out[id] = { geo };
  return out;
}
const REST = mech.world(solve({ feet: standing() }));
// A place in model space at rest, seen from its joint.
const from = joint => { const { p, q } = REST[joint], back = qinv(q); return v => qrot(back, sub(v, p)); };

// ---------------------------------------------------------------------------
// Shapes on top of the kit's
// ---------------------------------------------------------------------------
// The kit's solids are convex and outlined one by one, which cuts a muscular body into boxes with a dark ring at every joint.
// skin() makes one faceted surface through rings of points instead, outlined only at its silhouette. The kit has no call for free
// meshes, so they are kept here per joint and handed over as that joint's `geo` with the pose (see solve). They hang from a joint of
// their own, `<joint>Skin`: what the kit draws there (stand()) is replaced by the skin and only serves the overlap check.
const LINE = 0.036;
// Tones by how far a face looks up at rest: [above this, material]. The hide is mottled: each face is nudged a little up or down.
const TONES = {
  hide: [[0.55, 'hideLight'], [-0.05, 'hide'], [-0.6, 'hideDark'], [-2, 'hideDeep']],
  belly: [[-0.35, 'belly'], [-2, 'bellyDark']],
  acid: [[0.88, 'acidHot'], [0.45, 'acidLight'], [-0.2, 'acid'], [-0.65, 'acidDark'], [-2, 'acidDeep']],
  sag: [[0.4, 'sagLight'], [-0.3, 'sag'], [-2, 'sagDark']],
  claw: [[0.5, 'clawLight'], [-0.25, 'claw'], [-2, 'clawDark']],
};
function skinJoint(joint) {
  const id = joint + 'Skin';
  if (!SKIN[id]) { node(id, joint); SKIN[id] = {}; }
  return id;
}
const face = (id, mat, pts, nrs) => addFace(SKIN[id], MATERIALS, mat, pts, nrs);
// The kit's skinRings in the joint's space. mat: a name, or (ring, side, middle, normal) => name.
function skin(joint, rings, mat, { first, last, line = true, smooth: soft = false, up: light = [0, 1, 0] } = {}) {
  const id = skinJoint(joint), turn = REST[joint].q;
  skinRings(rings, { first, last, soft, line: line === true ? LINE : line, face: (m, pts, nrs) => face(id, m, pts, nrs), paint: (q, nr, middle) => {
    const m = typeof mat === 'string' ? mat : mat(q.i, q.k, middle, nr), up = dot(qrot(turn, nr), light) + (m === 'hide' ? 0.22 * Math.sin(q.i * 12.9 + q.k * 78.2 + q.c[0] * 9) : 0);
    return TONES[m]?.find(([y]) => up > y)[1] || m;
  } });
}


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
    const dome = bulge ? (sides < 10 ? [52] : [40, 68]).map(d => d * Math.PI / 180).map(d => at(add(p, mul(t, bulge * Math.sin(d))), t, rx * Math.cos(d), rz * Math.cos(d))) : [];
    if (bulge) tips[i ? 1 : 0] = add(p, mul(t, bulge));
    rings.push(...(i === 0 ? dome.reverse() : []), at(p, t, rx, rz), ...(i ? dome : []));
    if (i && solid) part(skinJoint(joint)).pipe('hide', c[i - 1], p, (secs[i - 1][1] + (secs[i - 1][2] ?? secs[i - 1][1])) / 2, (rx + rz) / 2, { sides: 12, line: false });
  });
  skin(joint, rings, mat, { first: tips[0], last: tips[1], ...o });
}
// Egg around c with half sizes r; q turns it.
function egg(joint, mat, c, [rx, ry, rz], { q = ID, solid = true, ...o } = {}) {
  const along = v => add(c, qrot(q, [0, v * ry, 0]));
  const small = Math.max(rx, ry, rz) < 0.4, cuts = small ? [-0.64, 0, 0.64] : [-0.72, -0.35, 0.05, 0.42, 0.75];
  muscle(joint, mat, cuts.map(v => [along(v), rx * Math.sqrt(1 - v * v), rz * Math.sqrt(1 - v * v)]), { x: qrot(q, [1, 0, 0]), solid: false, sides: small ? 9 : 10, ...(small ? { first: along(-1), last: along(1) } : { round: [ry * 0.28, ry * 0.25] }), ...o });
  if (solid) stand(joint, [...along(-0.92), rx * 1.66, rz * 1.66], [...along(0.92), rx * 1.66, rz * 1.66]);
}


// Curved spike: a ridge of light runs down its leading edge. base, tip and the point the curve bends toward (ctrl) are in model space;
// half: half its width along the curve's plane at the root, thick: half its thickness; lead: roughly where the leading edge faces.
function spike(joint, base, ctrl, tip, half, thick, { lead = [0, 1, 0.6], dark = false, steps = 4 } = {}) {
  const to = from(joint), at = t => add(add(mul(base, (1 - t) ** 2), mul(ctrl, 2 * t * (1 - t))), mul(tip, t * t));
  const flatAxis = norm(cross(lead, sub(tip, base)));
  const rings = Array.from({ length: steps }, (_, i) => {
    const t = i / steps, dir = norm(add(mul(sub(ctrl, base), 1 - t), mul(sub(tip, ctrl), t))), k = 1 - t ** 1.35;
    let u = norm(cross(dir, flatAxis));
    if (dot(u, lead) < 0) u = mul(u, -1);
    const p = (a, b) => to(add(at(t), add(mul(u, a * half * k), mul(flatAxis, b * thick * k))));
    return [p(1, -0.16), p(1, 0.16), p(0.05, 1), p(-1, 0), p(0.05, -1)];
  });
  const [ridge, front, back] = dark ? ['crestLight', 'crest', 'crestDark'] : ['crestEdge', 'crestLight', 'crest'];
  skin(joint, rings, (i, k) => (k === 0 ? ridge : k === 1 || k === 4 ? front : back), { last: to(tip), line: 0.03 });
  part(skinJoint(joint)).pipe('crest', to(base), to(tip), (half + thick) * 0.45, 0.012, { sides: 6, line: false });
}

// ---------------------------------------------------------------------------
// Geometry
// ---------------------------------------------------------------------------
// Trunk sections [z, top, bottom, half width], front to back: hide above, belly below a border a little under the widest point.
const ROUND = [0, 26, 52, 78, 104, 130, 155, 180].map(d => d * Math.PI / 180), BORDER = 4;
const section = ([z, top, bottom, w]) => ring(ROUND.map((a, i) => [i % 7 ? Math.sin(a) ** 0.88 * w : 0, (top + bottom) / 2 + (top - bottom) / 2 * Math.cos(a), z]));
function trunkSkin(joint, origin, secs, o) {
  skin(joint, secs.map(v => section(v).map(p => sub(p, origin))), (i, k) => (side(k, 8) < BORDER ? 'hide' : 'belly'), o);
  for (let i = 1; i < secs.length; i++) standSlab(joint, origin, section(lerp(secs[i - 1], secs[i], 0.5)), secs[i][0], secs[i - 1][0]);
}
const CHEST_SECS = [[1.15, 3.1, 1.6, 0.68], [0.8, 3.3, 1.38, 0.9], [0.4, 3.4, 1.24, 1.0], [-0.05, 3.36, 1.2, 1.02], [-0.5, 3.16, 1.24, 0.98], [-0.9, 2.9, 1.34, 0.84]];
const HIP_SECS = [[-0.5, 3.02, 1.38, 0.86], [-0.85, 2.96, 1.24, 0.95], [-1.25, 2.72, 1.16, 0.88], [-1.65, 2.36, 1.12, 0.68], [-1.95, 2.0, 1.1, 0.46]];
const NECK_SECS = [[1.85, 3.1, 2.1, 0.56], [1.55, 3.28, 1.8, 0.7], [1.2, 3.38, 1.56, 0.8], [0.85, 3.38, 1.42, 0.86], [0.5, 3.2, 1.6, 0.74]];

function buildTrunk() {
  trunkSkin('chest', CHEST, CHEST_SECS);
  trunkSkin('hips', HIPS, HIP_SECS);
  trunkSkin('neck', NECK, NECK_SECS);
  // The big spikes down the spine, front to back; the last ones ride on the tail, broad blades swept along it.
  for (const [joint, base, ctrl, tip, half, thick] of [
    ['neck', [0, 3.2, 1.12], [0, 3.95, 1.05], [0, 4.4, 0.42], 0.42, 0.29],
    ['chest', [0, 3.2, 0.28], [0, 3.95, 0.2], [0, 4.2, -0.72], 0.42, 0.27],
    ['chest', [0, 3.05, -0.42], [0, 3.6, -0.55], [0, 3.62, -1.35], 0.32, 0.2],
    ['hips', [0, 2.1, -1.66], [0, 2.6, -1.9], [0, 2.32, -2.42], 0.3, 0.16],
    ['tail0', [0, 1.75, -1.95], [0, 2.1, -2.2], [0, 1.7, -2.68], 0.3, 0.15],
    ['tail1', [0, 1.34, -2.32], [0, 1.62, -2.56], [0, 1.24, -2.96], 0.25, 0.12],
    ['tail2', [0, 0.96, -2.66], [0, 1.16, -2.88], [0, 0.88, -3.2], 0.18, 0.1],
    ['tail3', [0, 0.66, -3.0], [0, 0.82, -3.16], [0, 0.66, -3.42], 0.12, 0.07],
  ]) spike(joint, base, ctrl, tip, half, thick);
  // The fan to both sides behind the head, and the scale plates that shingle the back.
  for (const [, s] of SIDES) {
    const m = ([x, y, z]) => [s * x, y, z], out = { lead: [s * 0.35, 1, 0.5] };
    spike('neck', m([0.36, 3.14, 0.98]), m([0.5, 3.62, 1.0]), m([0.86, 3.88, 0.5]), 0.24, 0.15, out);
    spike('neck', m([0.6, 2.92, 0.92]), m([0.92, 3.26, 0.96]), m([1.32, 3.48, 0.52]), 0.23, 0.15, out);
    spike('chest', m([0.34, 3.2, 0.16]), m([0.5, 3.55, 0.08]), m([0.72, 3.68, -0.46]), 0.17, 0.12, out);
    for (const [joint, x, y, z, l] of [['neck', 0.3, 3.24, 0.72, 0.5], ['chest', 0.62, 3.1, 0.2, 0.44], ['chest', 0.32, 3.1, -0.3, 0.44], ['chest', 0.62, 2.94, -0.36, 0.44], ['hips', 0.6, 2.62, -1.0, 0.42], ['hips', 0.42, 2.3, -1.52, 0.44]])
      spike(joint, m([x, y, z]), m([x * 1.12, y + 0.2, z - l * 0.4]), m([x * 1.14, y + 0.02, z - l]), 0.13, 0.17, { ...out, dark: true, steps: 3 });
  }
}

function buildTail() {
  const R = [0.45, 0.35, 0.265, 0.185, 0.12], at = i => (i < TAIL.length ? TAIL[i] : TAIL_TIP);
  tail.forEach((id, i) => {
    const to = from(id), dir = norm(sub(at(i + 1), at(i))), last = i === tail.length - 1;
    const secs = [[sub(at(i), mul(dir, i ? 0.08 : 0.25)), R[i] * 0.94], [at(i), R[i]], [lerp(at(i), at(i + 1), 0.55), (R[i] + (R[i + 1] ?? 0.03)) / 2]];
    if (!last) secs.push([at(i + 1), R[i + 1] * 1.0], [add(at(i + 1), mul(dir, 0.08)), R[i + 1] * 0.7]);
    muscle(id, 'hide', secs.map(([p, r]) => [to(p), r]), { sides: 8, last: last ? to(TAIL_TIP) : undefined });
  });
}

// Skull sections: z, top, half width, height of the widest point, top and bottom edge of the lip, palate.
const SKULL = [[1.35, 3.14, 0.62, 2.76, 2.5, 2.3, 2.5], [1.7, 3.26, 0.76, 2.72, 2.48, 2.3, 2.56], [2.05, 3.22, 0.76, 2.68, 2.48, 2.3, 2.58], [2.4, 3.0, 0.63, 2.6, 2.44, 2.26, 2.52],
  [2.75, 2.8, 0.48, 2.52, 2.36, 2.18, 2.42], [3.08, 2.72, 0.41, 2.44, 2.28, 2.1, 2.32], [3.34, 2.68, 0.37, 2.38, 2.21, 2.05, 2.24], [3.5, 2.53, 0.27, 2.32, 2.18, 2.06, 2.2]];
// Lower jaw sections along its rim, which drops from the corner of the mouth to the chin: distance, half width, depth, depth of the mouth.
const GAPE = [2.24, 1.72], CHIN = [1.2, 2.82], JAWLINE = [[-0.35, 0.58, 0.34, 0.1], [-0.06, 0.8, 0.46, 0.14], [0.3, 0.74, 0.44, 0.18], [0.65, 0.58, 0.38, 0.18], [1.0, 0.43, 0.31, 0.16], [1.28, 0.32, 0.26, 0.12], [1.44, 0.2, 0.2, 0.08]];
const jawAt = jawLine(GAPE, CHIN);

function buildHead() {
  // Skull and upper jaw in one: a sloping forehead running out into a long snout, hollow underneath.
  const skull = SKULL.map(([z, t, w, y, lt, lb, roof]) => ring([[0, t, z], [w * 0.5, t - (t - y) * 0.14, z], [w * 0.84, t - (t - y) * 0.55, z], [w, y, z], [w * 0.98, lt, z],
    [w * 0.92, lb, z], [w * 0.76, lb + 0.05, z], [w * 0.55, roof, z], [0, roof + 0.03, z]]).map(p => sub(p, HEAD)));
  const end = SKULL.length - 1;
  skin('head', skull, (i, k) => { const j = side(k, 9); return i === end || j < 4 ? 'hide' : j === 4 ? 'hideLight' : j < 7 ? 'mouth' : 'throat'; }, { last: sub([0, 2.3, 3.57], HEAD) });
  for (let i = 1; i < SKULL.length; i++) {
    const [, t, w, y, , lb] = lerp(SKULL[i - 1], SKULL[i], 0.5);
    standSlab('head', HEAD, ring([[0, t], [w * 0.5, t - (t - y) * 0.14], [w * 0.84, t - (t - y) * 0.55], [w, y], [w * 0.92, lb], [0, lb]]), SKULL[i - 1][0], SKULL[i][0]);
  }
  egg('head', 'throat', sub([0, 2.1, 1.74], HEAD), [0.68, 0.52, 0.2], { line: false, solid: false });
  // Lower jaw: a trough with pink gums and a pool of acid.
  const jaw = JAWLINE.map(([d, w, h, floor]) => ring([[0, -floor - 0.02], [w * 0.55, -floor], [w * 0.8, -0.05], [w * 0.92, 0], [w, -0.08], [w * 0.97, -h * 0.45], [w * 0.66, -h * 0.84], [0, -h]].map(([x, up]) => sub(jawAt(d, x, up), JAW))));
  skin('jaw', jaw, (i, k) => { const j = side(k, 8); return i === JAWLINE.length - 1 ? 'hide' : j < 2 ? 'mouth' : j === 2 ? 'gum' : j === 3 ? 'hideLight' : j < 6 ? 'hide' : 'belly'; }, { last: sub(jawAt(1.5, 0, -0.1), JAW) });
  for (let i = 1; i < JAWLINE.length; i++) stand('jaw', ...[JAWLINE[i - 1], JAWLINE[i]].map(([d, w, h]) => [...sub(jawAt(d, 0, -h / 2), JAW), w * 2, h]));

  // Sloping face plates between brows and forehead, and the crest that starts on them.
  for (const [base, ctrl, tip, half, thick] of [[[0, 2.72, 2.98], [0, 2.98, 3.02], [0, 3.16, 2.78], 0.12, 0.09], [[0, 2.9, 2.62], [0, 3.38, 2.7], [0, 3.62, 2.26], 0.2, 0.17], [[0, 3.1, 2.06], [0, 3.78, 2.12], [0, 4.06, 1.54], 0.28, 0.23]]) spike('head', base, ctrl, tip, half, thick);
  const d = part('head', HEAD), j = part('jaw', JAW);
  for (const [k, s] of SIDES) {
    const P = p => [s * p[0], p[1], p[2]], H = p => sub(P(p), HEAD);
    // Eyes set deep under heavy, angry brows that run back into horns.
    const q = qmul(euler([-8, s * 50, 0]), qaxis([0, 0, 1], s * -20)), on = (joint, mat, r, out, o) => egg(joint, mat, add(sub(EYE(s), joint === 'head' ? HEAD : EYE(s)), qrot(q, [0, 0, out])), r, { q, solid: false, line: false, ...o });
    on('head', 'throat', [0.25, 0.185, 0.1], 0);
    on('eye' + k, 'eye', [0.19, 0.14, 0.12], 0.035);
    on('eye' + k, 'acidHot', [0.1, 0.06, 0.05], 0.11);
    on('eye' + k, 'throat', [0.032, 0.105, 0.05], 0.13);
    muscle('head', 'hide', [[H([0.24, 2.8, 2.86]), 0.09, 0.07], [H([0.44, 2.94, 2.62]), 0.13, 0.11], [H([0.62, 3.1, 2.3]), 0.15, 0.13], [H([0.7, 3.22, 1.92]), 0.14, 0.13], [H([0.75, 3.36, 1.5]), 0.1, 0.1]], { round: [0.07, 0], sides: 7, line: 0.028, solid: false, last: H([0.84, 3.54, 1.0]) });
    muscle('head', 'hide', [[H([0.42, 2.5, 2.72]), 0.05, 0.06], [H([0.6, 2.56, 2.36]), 0.09, 0.09], [H([0.76, 2.66, 1.94]), 0.13, 0.13], [H([0.86, 2.8, 1.58]), 0.12, 0.12]], { round: [0.06, 0], sides: 7, line: 0.028, solid: false, last: H([1.08, 3.0, 1.06]) });
    egg('head', 'throat', H([0.2, 2.6, 3.4]), [0.05, 0.05, 0.07], { q: euler([20, s * 30, 0]), line: false, solid: false });
    egg('head', 'hide', H([0.19, 2.66, 3.28]), [0.1, 0.07, 0.13], { q: euler([10, s * 20, 0]), line: 0.02, solid: false });
    // Muscle at the corner of the jaw.
    egg('jaw', 'hide', sub(P([0.7, 2.14, 1.68]), JAW), [0.19, 0.46, 0.3], { q: euler([24, 0, 0]), line: 0.028, solid: false });
    // Teeth along both lips: [place along the table, length].
    for (const [i, l] of [[6.75, 0.2], [5.9, 0.28], [5.1, 0.18], [4.35, 0.25], [3.6, 0.17], [2.85, 0.2]]) {
      const [z, , w, , , lb] = between(SKULL, i), x = w * 0.9 - 0.06;
      d.pipe('tooth', [s * x, lb + 0.05, z - 0.03], [s * x * 0.94, lb - l, z - 0.03], 0.085, 0.01, { sides: 4, line: false });
    }
    for (const [i, l] of [[5.75, 0.24], [5.0, 0.2], [4.2, 0.26], [3.4, 0.19], [2.6, 0.22]]) {
      const [r, w] = between(JAWLINE, i), x = w * 0.9 - 0.06;
      j.pipe('tooth', jawAt(r, s * x, -0.05), jawAt(r + 0.03, s * x * 0.95, l), 0.08, 0.01, { sides: 4, line: false });
    }
  }
}

function buildAcid() {
  for (const [id, parent, at, c, r] of SACS) {
    // The bands of light circle a bright spot high on the outer side.
    const light = norm([Math.sign(c[0]) * 0.75, 1, c[0] ? 0.1 : -0.75]), x = norm(cross(light, [0, 0.2, 1]));
    egg(id, 'acid', sub(c, at), [(r[0] + r[1]) / 2, r[1], r[2]], { q: qbasis(x, light, cross(x, light)), up: light, sides: 12, smooth: true });
    // The empty bag inside it, seen once the sac has shrunk away: slumped against the body.
    egg(parent, 'sag', sub(lerp(at, c, 0.72), PLACE[parent]), [r[0] * 0.64, r[1] * 0.46, r[2] * 0.64], { q: qbasis(x, light, cross(x, light)), sides: 9, solid: false });
  }
  for (const [id, parent, c, r] of BLISTERS) {
    egg(id, 'acid', [0, 0, 0], [r, r, r], { line: 0.028, solid: false });
    egg(parent, 'sag', sub(c, PLACE[parent]), [r * 0.7, r * 0.7, r * 0.7], { line: false, solid: false });
  }
  egg('gulp', 'acidLight', [0, 0, 0], [0.74, 0.4, 0.42], { q: euler([-28, 0, 0]), solid: false, smooth: true });
  // Glow at the back of the mouth, and the pool the strand runs out of.
  egg('throatGlow', 'acidDark', [0, -0.04, -0.06], [0.44, 0.3, 0.14], { line: false, solid: false });
  egg('throatGlow', 'slime', [0, -0.06, 0.03], [0.28, 0.19, 0.1], { line: false, solid: false });
  const pool = from('jaw');
  muscle('pool', 'slime', [[pool(jawAt(0.12, 0, -0.2)), 0.36, 0.1], [pool(jawAt(0.5, 0, -0.17)), 0.33, 0.1], [pool(jawAt(0.85, 0, -0.17)), 0.17, 0.07]], { round: [0.06, 0.1], sides: 8, line: false, solid: false });
  // The strand: thick at the tongue, thin where it stretches, a heavy drop at the end.
  const R = [0.13, 0.095, 0.07, 0.065, 0.075], at = i => (i < ACID.length ? ACID[i] : ACID_TIP);
  acid.forEach((id, i) => {
    const to = from(id), last = i === acid.length - 1;
    muscle(id, 'acid', last ? [[to(at(i)), R[i]], [to(lerp(at(i), ACID_TIP, 0.55)), 0.14], [to(lerp(at(i), ACID_TIP, 0.9)), 0.12]] : [[to(at(i)), R[i]], [to(at(i + 1)), R[i + 1]]],
      { sides: 7, line: 0.026, round: last ? [0, 0.08] : i ? [0, 0] : [0.1, 0] });
  });
}

function buildFoot(joint, s, w = 1) {
  // The joint is the ankle: four thick toes fanned out, each ending in a bone claw.
  const G = p => sub(p, [0, ANKLE, 0]);
  muscle(joint, 'hide', [[G([0, 0.02, -0.02]), 0.3 * w, 0.3], [G([0, 0.2, 0]), 0.33 * w, 0.33], [G([0, 0.42, -0.02]), 0.27 * w, 0.27]], { round: [0, 0.18], first: 'flat', sides: 9 });
  for (const [yaw, l] of [[-34, 0.52], [-6, 0.62], [22, 0.6], [56, 0.5]]) {
    const q = qaxis([0, 1, 0], s * yaw), T = (y, z, x = 0) => G(qrot(q, [x, y, z])), x = qrot(q, [1, 0, 0]);
    muscle(joint, 'hide', [[T(0.2, 0.14), 0.15, 0.15], [T(0.21, l * 0.62), 0.145, 0.15], [T(0.15, l), 0.12, 0.12]], { x, sides: 7, line: 0.028, last: 'flat', solid: false });
    muscle(joint, 'claw', [[T(0.17, l - 0.06), 0.115, 0.115], [T(0.15, l + 0.13), 0.1, 0.105]], { x, sides: 6, line: 0.028, last: T(0.012, l + 0.36), first: 'flat', solid: false });
    part(skinJoint(joint)).pipe('claw', T(0.14, 0.1), T(0.1, l + 0.24), 0.12, 0.08, { sides: 6, line: false });
  }
}

function buildLeg(k, s) {
  // Front: a round shoulder, a hard upper arm and a forearm that swells under the elbow.
  const U = 'armU' + k, L = 'armL' + k, T = 'thigh' + k, S = 'shin' + k;
  egg(U, 'hide', [s * 0.1, -0.02, 0.04], [0.42, 0.52, 0.46], { sides: 10 });
  muscle(U, 'hide', [[[s * 0.04, -0.3, 0.02], 0.33, 0.37], [[s * 0.02, -0.68, 0.03], 0.33, 0.35], [[0, -1.0, 0], 0.27, 0.28], [[0, -1.16, 0], 0.27, 0.28]], { round: [0, 0.2], sides: 9 });
  egg(U, 'hide', [s * 0.08, -0.62, 0.24], [0.2, 0.3, 0.17], { line: 0.028, solid: false });
  muscle(L, 'hide', [[[0, 0.04, 0], 0.26, 0.27], [[s * 0.03, -0.3, 0.02], 0.33, 0.34], [[s * 0.02, -0.62, 0.02], 0.29, 0.3], [[0, -1.0, 0], 0.215, 0.22], [[0, -1.3, 0], 0.23, 0.24]], { round: [0.2, 0], sides: 9 });
  egg(L, 'hide', [s * 0.16, -0.36, 0.17], [0.18, 0.32, 0.17], { line: 0.028, solid: false });
  buildFoot('footF' + k, s);
  // Hind: a heavy haunch over a slim shank.
  egg(T, 'hide', [s * 0.16, -0.3, 0.02], [0.44, 0.56, 0.54], { sides: 10 });
  muscle(T, 'hide', [[[s * 0.06, -0.5, 0.02], 0.36, 0.42], [[0, -0.9, 0], 0.28, 0.31]], { round: [0, 0.2], sides: 9 });
  egg(T, 'hide', [s * 0.26, -0.56, 0.22], [0.22, 0.26, 0.2], { line: 0.028, solid: false });
  muscle(S, 'hide', [[[0, 0, 0], 0.28, 0.3], [[0, -0.32, -0.04], 0.29, 0.32], [[0, -0.72, -0.02], 0.21, 0.22], [[0, -1.05, 0], 0.23, 0.24]], { round: [0.2, 0], sides: 9 });
  buildFoot('footH' + k, s, 0.95);
}

buildTrunk();
buildTail();
buildHead();
buildAcid();
for (const [k, s] of SIDES) buildLeg(k, s);

// ---------------------------------------------------------------------------
// Clips
// ---------------------------------------------------------------------------
const TAU = Math.PI * 2, SHUT = -33;                               // jaw: degrees that close the mouth
const wave = (t, lag = 0, n = 1) => Math.sin((t * n - lag) * TAU);
const turn = (pitch, yaw = 0, roll = 0) => euler([pitch, yaw, roll]);
const keys = (t, ...ks) => track(t, ks);
const bump = (t, at, wide) => { const k = (t - at) / wide; return k > 0 && k < 1 ? Math.sin(k * Math.PI) ** 2 : 0; };   // 0 to 1 and back
const each = f => Object.fromEntries(SACS.map(([id]) => [id, f(id)]));
const foot = (x, z, y = ANKLE, pitch = 0, yaw = 0) => ({ p: [x, y, z], q: turn(pitch, yaw) });
// One foot of a gait at phase ph: planted, sliding back at a constant speed for `duty` of the cycle, then swinging forward.
function step(ph, { x, z, stride, lift, duty, curl, yaw }) {
  ph = ((ph % 1) + 1) % 1;
  if (ph < duty) return foot(x, z + stride * (0.5 - ph / duty), ANKLE, 0, yaw);
  const k = (ph - duty) / (1 - duty);
  return foot(x + Math.sign(x) * 0.12 * Math.sin(k * Math.PI), z + stride * (smooth(k) - 0.5), ANKLE + lift * Math.sin(k * Math.PI), curl * Math.sin(k * Math.PI), yaw);
}
const WAKE = { sacC: 0.04, sacBack: 0.22, sacB: 0.4, sacA: 0.6 };   // idle: when each sac fills, back to front
const kind = id => id.replace(/(?<=[ABC])[LR]$/, '');
// How the corpse lies: where the feet end up, elbows and knees, and the tail along the ground.
const LIE = {
  feet: { FL: foot(2.72, 1.75, ANKLE, 0, 35), FR: foot(-2.95, 0.35, ANKLE, 0, -75), HL: foot(2.3, -2.3, ANKLE, 0, 100), HR: foot(-2.2, -0.85, ANKLE, 0, -60) },
  splay: { FL: 0.3, FR: 0.3, HL: 0.6, HR: 0.6 },
  hips: [0, -1.1, 0.1], tail: [[28, 8], [11, 14], [2, 16], [-13, 14], [-24, 12]],
};

const CLIPS = {
  idle: { time: 2, frames: 24, pose: t => {
    const b = 0.5 - 0.5 * Math.cos(t * TAU), sway = wave(t);
    return { hips: [0, -0.07 * b, 0], pelvis: turn(-1.5 * b), chest: turn(2.5 * b), neck: turn(-5 * b, 5 * sway), head: turn(4 * b, 5 * sway, 3 * sway), jaw: -9 * b,
      sacs: each(id => 1 + (kind(id) === 'sacC' ? 0.09 : 0.17) * bump(t, WAKE[kind(id)] + (id.endsWith('R') ? 0.05 : 0), 0.35)), throat: 1 + 0.15 * b,
      tail: tail.map((_, i) => [0, (3 + 5 * i) * sway - 3 * i * wave(t, 0, 2)]), acid: acid.map((_, i) => [i > 1 ? 5 * wave(t, 0, 2) : 0, i > 1 ? 9 * sway : 0]), feet: standing() };
  } },
  // Low lizard crawl on diagonal pairs; shoulders and hips swing against each other.
  walking: { time: 0.9, frames: 28, pose: t => {
    const at = (x, z, land, yaw) => step(t - land, { x, z, stride: 1.2, lift: 0.36, duty: 0.55, curl: 24, yaw });
    const c = Math.cos(t * TAU), bob = Math.cos((t - 0.28) * TAU * 2);   // c: 1 as front right and hind left land
    const lag = Math.cos((t - 0.1) * TAU), jig = n => Math.cos((t - 0.4 - n) * TAU * 2);
    return {
      hips: [0.05 * wave(t), -0.23 + 0.045 * bob, 0], pelvis: turn(1, -10 * c, 3 * wave(t)), chest: turn(3 + 1.5 * wave(t, 0.1, 2), 10 * c, -4 * wave(t)),
      neck: turn(-3, -9 * lag, 0), head: turn(3 - 2 * wave(t, 0.2, 2), -5 * lag, 0), jaw: -4 + 4 * wave(t, 0.1, 2),
      sacs: each(id => 1 + (kind(id) === 'sacC' ? 0.05 : 0.1) * jig({ sacC: 0, sacBack: 0.05, sacB: 0.1, sacA: 0.15 }[kind(id)])),
      tail: tail.map((_, i) => [i ? 2 : 12, (i ? 15 : 9) * Math.cos((t - 0.13 - 0.12 * i) * TAU)]),
      acid: acid.map((_, i) => [i > 1 ? 8 * wave(t, 0.3, 2) : 0, i > 1 ? 9 * Math.cos((t - 0.2 - 0.08 * i) * TAU) : 0]),
      splay: { FL: 1.1, FR: 1.1, HL: 0.35, HR: 0.35 },
      feet: { FR: at(-1.58, 1.3, 0, -8), HL: at(1.42, -1.62, 0, 12), FL: at(1.58, 1.3, 0.5, 8), HR: at(-1.42, -1.62, 0.5, -12) },
    };
  } },
  // Rears back with the mouth shut while the sacs fill, squeezes them into the throat and whips the head forward: the acid leaves at 50%.
  attack: { time: 0.9, frames: 28, pose: t => {
    const w = keys(t, [0, 0], [0.33, -1], [0.4, -1.08], [0.5, 0.92, 'fall'], [0.57, 1], [0.7, 0.75], [1, 0]);   // -1 reared back, 1 thrown forward
    const part = (back, fore) => (w < 0 ? -w * back : w * fore);
    const fill = lag => keys(t, [0, 1], [0.27 + lag, 1.24], [0.35 + lag, 1.2], [0.5, 0.74], [0.68, 0.76], [1, 1]);
    return {
      hips: [0, part(-0.16, -0.12), part(-0.3, 0.34)], pelvis: turn(part(-11, 5)), chest: turn(part(-17, 10)), neck: turn(part(-14, 16)), head: turn(part(-5, -23)),
      jaw: keys(t, [0, 0], [0.24, SHUT], [0.4, SHUT], [0.5, 9], [0.62, 9], [0.8, -7], [1, 0]),
      sacs: each(id => (/sac[AC]/.test(id) ? 1 + (fill(0) - 1) * 0.6 : fill(id === 'sacBack' ? 0 : 0.02))),
      gulp: [keys(t, [0, 0], [0.22, 0], [0.32, 1], [0.42, 1], [0.49, 0], [1, 0]), keys(t, [0, 0], [0.24, 0], [0.44, 1], [1, 1])],
      throat: keys(t, [0, 1], [0.24, 0.8], [0.42, 0.9], [0.5, 1.6], [0.6, 1.3], [1, 1]),
      strand: keys(t, [0, 1], [0.13, 0], [0.45, 0], [0.5, 1.15], [0.6, 0.8], [0.72, 0.6], [1, 1]),
      acid: acid.map((_, i) => [keys(t, [0, 0], [0.45, 0], [0.5, [-20, -8, -24, -20, -12][i]], [0.58, [-14, -5, -16, -12, -8][i]], [0.74, i > 1 ? 9 : 0], [0.88, i > 1 ? -4 : 0], [1, 0]), 0]),
      tail: tail.map((_, i) => [part(i ? 3 : 8, i ? 8 : 12), 0]), feet: standing(),
    };
  } },
  // Convulses as the sacs burst one after the other, the legs slide out from under it and it drops flat on its belly.
  death: { time: 1.8, frames: 36, pose: t => {
    const fit = keys(t, [0, 0], [0.08, 1], [0.3, 0.8], [0.44, 0], [1, 0]), shake = n => fit * Math.sin(t * TAU * 7 + n);
    const slide = keys(t, [0, 0], [0.22, 0], [0.5, 1, 'fall'], [1, 1]), down = keys(t, [0, 0], [0.08, -0.05], [0.24, 0.16], [0.5, 1, 'fall'], [0.57, 0.93], [0.64, 1, 'fall'], [1, 1]);
    const flop = keys(t, [0, 0], [0.4, 0], [0.56, 1, 'fall'], [0.62, 0.86], [0.69, 1, 'fall'], [1, 1]), limp = keys(t, [0, 0], [0.3, 0], [0.72, 1], [1, 1]);
    const out = lag => keys(t, [0, 1], [0.08 + lag, 1.22], [0.13 + lag, 0.85], [0.18 + lag, 1.15], [0.36 + lag, 0.6], [0.6 + lag, 0.01], [1, 0.01]);
    const stand = standing(), feet = Object.fromEntries(Object.entries(LIE.feet).map(([k, v]) => [k, { p: add(lerp(stand[k].p, v.p, slide), [0, 0.18 * Math.max(0, shake(k.charCodeAt(0) + k.charCodeAt(1) * 2)) * (1 - slide), 0]), q: nlerp(ID, v.q, slide) }]));
    const dark = keys(t, [0, 0], [0.5, 0], [0.6, 0.7], [0.65, 0.2], [0.76, 1], [1, 1]);
    return {
      hips: add(mul(LIE.hips, down), [0.08 * shake(0), 0, keys(t, [0, 0], [0.08, -0.22], [0.3, 0], [1, 0])]), limp: true,
      pelvis: turn(keys(t, [0, 0], [0.08, -7], [0.24, 0], [1, 0]), -5 * slide, 5 * shake(1) + 2 * slide), chest: turn(keys(t, [0, 0], [0.08, -13], [0.24, 2], [0.5, 4, 'fall'], [1, 4]), 7 * slide, 6 * shake(2.4) - 2 * slide),
      neck: turn(keys(t, [0, 0], [0.08, -14], [0.2, -8], [0.3, -14], [0.5, -12], [1, -12]) * (1 - flop) + 10.5 * flop, 9 * shake(3) + 12 * flop, 0),
      head: turn(keys(t, [0, 0], [0.1, -8], [0.24, 8], [0.4, -10], [1, -10]) * (1 - flop) - 6 * flop, 8 * shake(4) + 8 * flop, 10 * shake(2) + 14 * flop),
      jaw: keys(t, [0, 0], [0.08, 8], [0.2, -18], [0.3, 5], [0.42, 2], [0.56, -24, 'fall'], [1, -24]),
      sacs: each(id => out({ sacA: 0, sacB: 0.04, sacBack: 0.09, sacC: 0.13 }[kind(id)] + (id.endsWith('R') ? 0.03 : 0))), blisters: keys(t, [0, 1], [0.4, 1], [0.62, 0.01], [1, 0.01]),
      throat: 1 - 0.99 * dark, pool: 1 - 0.99 * dark, eyes: 1 - 0.99 * dark, strand: keys(t, [0, 1], [0.1, 1], [0.34, 0], [1, 0]),
      acid: acid.map((_, i) => [i > 1 ? 12 * shake(i) : 0, i > 1 ? 14 * shake(i + 2) : 0]),
      tail: tail.map((_, i) => [keys(t, [0, 0], [0.1, 12], [0.3, 6], [0.5, 22 - i * 3], [1, 0]) * (1 - limp) + LIE.tail[i][0] * limp, 10 * shake(-i * 0.9) * (1 - limp) + LIE.tail[i][1] * limp]),
      splay: Object.fromEntries(Object.entries(LIE.splay).map(([k, v]) => [k, (k[0] === 'F' ? LEGS.F : LEGS.H).splay * (1 - slide) + v * slide])), feet,
    };
  } },
};

mech.write({ clips: CLIPS, solve });
if (process.argv.includes('--check')) {
  const both = (...ids) => ids.flatMap(id => [id + 'L', id + 'R']);
  const skinned = list => list.flatMap(id => (SKIN[id + 'Skin'] ? [id, id + 'Skin'] : [id]));
  const hinge = (joint, c) => c[2] < 0.55;                      // the back of the skull, where the jaw hangs
  const nape = (joint, c) => joint === 'chestSkin' && c[2] > 0.7;   // the front of the trunk, inside the neck
  const sacs = SACS.map(v => v[0]);
  const groups = {
    front: [both('armL', 'footF'), ['chest', 'hips', 'neck', 'head', 'jaw', ...sacs, ...acid, ...both('thigh', 'shin', 'footH')]],
    hind: [both('shin', 'footH'), ['hips', 'chest', ...sacs, ...tail, ...both('armU', 'armL', 'footF')]],
    left: [['armLL', 'footFL', 'shinL', 'footHL'], ['armLR', 'footFR', 'shinR', 'footHR']],
    sacs: [sacs, ['neck', 'head', ...both('armU', 'armL', 'thigh', 'shin')]],
    head: [['head', 'jaw'], ['chest', ...sacs, ...both('armU', 'armL', 'footF')], { skip: nape }],
    jaw: [['jaw'], ['head'], { skip: hinge }],
    tail: [tail, both('thigh', 'shin', 'footH')],
    nape: [['neck'], sacs],
  };
  // The lowest point of the skins themselves, without what is scaled away; and the strand while it shows.
  for (const [clip, { frames, pose }] of Object.entries(CLIPS)) {
    const poses = Array.from({ length: frames / 2 + 1 }, (_, i) => pose(i * 2 / frames));
    const low = poses.map(p => {
      const solved = solve(p), W = mech.world(solved);
      return Object.entries(SKIN).filter(([id]) => solved[id.slice(0, -4)]?.s === undefined && !id.startsWith('acid')).flatMap(([id, geo]) => Object.entries(geo).filter(([m]) => m !== 'outline').map(([, { pos }]) => {
        const { p: at, q } = W[id], up = [0, 1, 2].map(a => qrot(q, [0, 1, 2].map(b => +(a === b)))[1]);
        let y = Infinity;
        for (let v = 0; v < pos.length; v += 3) y = Math.min(y, at[1] + up[0] * pos[v] + up[1] * pos[v + 1] + up[2] * pos[v + 2]);
        return [y, id];
      })).reduce((a, b) => (b[0] < a[0] ? b : a));
    });
    console.log(clip.padEnd(8), 'skin'.padEnd(8), low.map(([y]) => y.toFixed(2)).join(' '), '|', low.reduce((a, b) => (b[0] < a[0] ? b : a))[1]);
    const wet = poses.map(p => ((p.strand ?? 1) < 0.3 ? { depth: 0, at: '' } : mech.overlap(solve(p), skinned(acid.slice(1)), skinned(['head', 'jaw', 'neck', 'chest']))));
    console.log(clip.padEnd(8), 'acid'.padEnd(8), wet.map(r => r.depth.toFixed(2)).join(' '), '|', wet.reduce((a, b) => (b.depth > a.depth ? b : a)).at);
  }
  mech.report({ clips: CLIPS, solve, groups: Object.fromEntries(Object.entries(groups).map(([k, [a, b, o]]) => [k, [skinned(a), skinned(b), o]])) });
}
