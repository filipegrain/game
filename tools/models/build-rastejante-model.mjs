// Builds the 3D model of the Rastejante (a hunched, pustule-covered toad crawler) and its clips: assets/models/rastejante.glb and rastejante-viewer.html.
//   node tools/models/build-rastejante-model.mjs [--check]     --check prints how deep the limbs, jaw and slime sink into the body
// Space: +Y up, +Z front, feet at y = 0. All geometry below is written in model space at rest, whatever joint it hangs from.

import { add, sub, mul, dot, cross, len, lerp, smooth, norm, qmul, qinv, qrot, euler, solveLimb, nlerp, track, ID, SIDES, createMech } from './mech-kit.mjs';

const INK = 0.045;
const mech = createMech({
  name: 'rastejante',
  title: 'Rastejante',
  materials: {
    trunkLight: { color: 0x9c4c94, emissive: 0x180a1c },
    trunk: { color: 0x7a3c80, emissive: 0x140818 },
    trunkDark: { color: 0x5c306c, emissive: 0x100818 },
    deep: { color: 0x44285a, emissive: 0x0c0816 },
    skinLight: { color: 0xbc529a, emissive: 0x200c20 },
    skin: { color: 0xa44a90, emissive: 0x1a0a1c },
    skinDark: { color: 0x743880, emissive: 0x140818 },
    lipLight: { color: 0xe076b0, emissive: 0x280e20 },
    lip: { color: 0xc4549a, emissive: 0x200a1a },
    belly: { color: 0xc49aa6, emissive: 0x20141a },
    bellyDark: { color: 0x9a6c88, emissive: 0x180c16 },
    lipDark: { color: 0x8c3a80, emissive: 0x180a18 },
    pusHot: { color: 0xf2fa8a, emissive: 0x7a8a20 },
    pusLight: { color: 0xb9dc2c, emissive: 0x4a6208 },
    pus: { color: 0x88ac2a, emissive: 0x2c4208 },
    pusDark: { color: 0x587a28, emissive: 0x1a2a08 },
    husk: { color: 0x59652f },
    huskDark: { color: 0x3a4429 },
    claw: { color: 0xd8bc94 },
    clawLight: { color: 0xf0dcb4 },
    clawDark: { color: 0x957358 },
    bone: { color: 0xe8d49a },
    mouth: { color: 0x2a1030 },
    ink: { color: 0x1a0d20 },
    eye: { color: 0xf0cc30, emissive: 0x6a5008 },
    eyeHot: { color: 0xfff2a0, emissive: 0x8a7a30 },
    pupil: { color: 0xc4201c, emissive: 0x6a0c08 },
    slime: { color: 0x9fd82e, emissive: 0x3d5c08 },
    slimeLight: { color: 0xc6f25a, emissive: 0x557a12 },
    outline: { color: 0x0c0a12, unlit: true },
  },
});
const { node } = mech;

// Facets take a colour of their family by how far they face the light, painted like the pixel art: [colour, least cosine].
const UP = [0, 1, 0];
const TRUNK = [['trunkLight', 0.72], ['trunk', 0.05], ['trunkDark', -0.55], ['deep', -2]];
const SKIN = [['skinLight', 0.55], ['skin', -0.1], ['skinDark', -0.65], ['deep', -2]];
const LIP = [['lipLight', 0.5], ['lip', -0.3], ['lipDark', -2]];
const PUS = [['pusHot', 0.93], ['pusLight', 0.62], ['pus', 0.1], ['pusDark', -2]];
const HUSK = [['husk', 0.5], ['huskDark', -2]];
const BELLY = [['belly', 0.6], ['bellyDark', -2]];
const CLAW = [['clawLight', 0.55], ['claw', -0.2], ['clawDark', -2]];
const plain = mat => [[mat, -2]];

// ---------------------------------------------------------------------------
// Skeleton
// ---------------------------------------------------------------------------
const HIPS = [0, 1.5, -1.2], TORSO = [0, 1.9, -0.4], NECK = [0, 2.4, 0.6], HEAD = [0, 2.6, 0.95], JAW = [0, 2.05, 1.2], MOUTH = [0, 2.1, 1.35];
const EYE = s => [s * 0.85, 3.03, 1.8], LOOK = s => norm([s * 0.62, 0, 0.8]);
const shoulder = s => [s * 1.5, 2.05, 0.3], ELBOW = s => [s * 2.05, 1.2, 0.02], WRIST = s => [s * 1.92, 0.52, 1.45];
const hip = s => [s * 1.02, 1.3, -1.65], KNEE = s => [s * 1.62, 1.42, -0.84], ANKLE = s => [s * 1.52, 0.4, -1.72];
const span = (a, b) => len(sub(b(1), a(1)));
const UPPER = span(shoulder, ELBOW), FORE = span(ELBOW, WRIST), THIGH = span(hip, KNEE), SHIN = span(KNEE, ANKLE);

// Cross-sections of the trunk along z: [z, widest y, top, bottom, half width].
const CHEST = [[-1.15, 1.95, 2.9, 1.2, 0.9], [-0.85, 1.95, 3.36, 0.85, 1.32], [-0.25, 1.95, 3.78, 0.66, 1.56], [0.4, 1.95, 3.98, 0.72, 1.56], [0.9, 2.1, 3.9, 1.25, 1.38], [1.2, 2.5, 3.6, 2.05, 1.0]];
const RUMP = [[-2.4, 1.2, 1.55, 0.9, 0.3], [-2.25, 1.25, 1.98, 0.7, 0.7], [-1.9, 1.35, 2.5, 0.56, 1.06], [-1.4, 1.5, 2.96, 0.5, 1.34], [-0.8, 1.7, 3.3, 0.55, 1.42], [-0.2, 1.8, 3.4, 0.7, 1.3]];
const THROAT = [[0.55, 1.9, 2.7, 0.95, 1.12], [0.95, 1.9, 2.7, 1.0, 1.08], [1.16, 1.9, 2.4, 1.42, 0.86]];
const SKULL = [[0.65, 2.65, 3.75, 1.85, 1.15], [1.15, 2.65, 3.74, 1.98, 1.24], [1.65, 2.72, 3.6, 2.3, 1.14], [2.1, 2.76, 3.33, 2.52, 0.94], [2.45, 2.78, 3.08, 2.6, 0.68], [2.68, 2.8, 2.98, 2.66, 0.42]];

// Pustules: [joint, z, degrees from the top (+ is the left side), radius], sitting on that joint's trunk surface.
const PUSTULES = [
  ['torso', 0.62, 0, 0.33], ['torso', -0.8, 0, 0.56],
  ['torso', 0.36, 30, 0.31], ['torso', 0.36, -30, 0.31],
  ['torso', 0.12, 58, 0.36], ['torso', 0.12, -58, 0.36],
  ['hips', -1.12, 48, 0.48], ['hips', -1.12, -48, 0.48],
  ['hips', -1.98, 34, 0.32], ['hips', -1.84, -26, 0.2], ['hips', -2.08, -42, 0.22],
  ['hips', -2.31, 0, 0.37],
  ['head', 1.32, 0, 0.17], ['head', 1.2, 24, 0.13], ['head', 1.2, -24, 0.13],
];
const SURFACE = { torso: CHEST, hips: RUMP, head: SKULL };
const LIMB_PUS = [['upperArm', [1.98, 2.36, 0.12], [0.8, 0.6, -0.15], 0.25], ['foreArm', [2.44, 1.34, 0.12], [0.95, 0.35, -0.1], 0.28]];

// Slime strands from the upper lip: start, joints, length, radius.
const SLIME = [
  { p: [-0.26, 2.6, 2.56], n: 4, len: 2.1, r: 0.062 }, { p: [0.4, 2.56, 2.5], n: 3, len: 1.62, r: 0.055 },
  { p: [-0.62, 2.42, 2.3], n: 2, len: 0.95, r: 0.045 }, { p: [0.74, 2.34, 2.2], n: 2, len: 0.66, r: 0.045 }, { p: [0.1, 2.6, 2.58], n: 2, len: 0.42, r: 0.04 },
];

node('rastejante', null);
node('hips', 'rastejante', HIPS);
node('torso', 'hips', sub(TORSO, HIPS));
node('neck', 'torso', sub(NECK, TORSO));
node('head', 'neck', sub(HEAD, NECK));
node('jaw', 'head', sub(JAW, HEAD));
node('mouth', 'head', sub(MOUTH, HEAD));
for (const [k, s] of SIDES) {
  node('eye' + k, 'head', sub(EYE(s), HEAD));
  node('lid' + k, 'head', sub(EYE(s), HEAD));
  mech.armJoints(k, sub(shoulder(s), TORSO), UPPER, FORE);
  mech.legJoints(k, sub(hip(s), HIPS), THIGH, SHIN);
}
const PALE = ['hips', 'torso', 'neck', 'jaw'];          // joints with a pale underside, on a joint of its own that only the death shows
for (const id of PALE) node('pale_' + id, id);
for (const [i, d] of SLIME.entries()) {
  d.points = Array.from({ length: d.n }, (_, j) => add(d.p, [0, -d.len * j / d.n, 0]));
  d.ids = mech.chain(`slime${i}_`, 'head', HEAD, d.points);
}

// pose, rotations in model space: { hips: offset, hipsQ, torsoQ, neckQ, headQ, jaw: degrees more open, lids: 1 shuts the eyes,
//   hands, feet: { L, R: { p, q } } in model space, elbow: { L, R } poles relative to the torso, knees: how far they turn out, pus: size of the pustules (or i => size),
//   throat, slime: their size, sway(i, j): [x, z] degrees strand i bends at joint j, pale: size of the pale underside,
//   lie: 1 lays the body on the ground, air: how high above it,
//   limp: { hands, feet: { L, R: { p, q, k } } } that move with the torso or hips (p, q at rest), k: 0..1 how much they do }
function solve(pose, settled = false) {
  const { hips = [0, 0, 0], hipsQ = ID, torsoQ = hipsQ, neckQ = torsoQ, headQ = neckQ, jaw = 0, lids = 0, pus = 1, throat = 1, elbow = {}, knees = 0, slime = 1, pale = 0, lie = 0, air = 0, limp } = pose, out = {};
  const hipsP = add(HIPS, hips), torsoP = add(hipsP, qrot(hipsQ, sub(TORSO, HIPS)));
  out.hips = { t: hipsP, q: hipsQ };
  out.torso = { q: qmul(qinv(hipsQ), torsoQ) };
  out.neck = { q: qmul(qinv(torsoQ), neckQ) };
  out.head = { q: qmul(qinv(neckQ), headQ) };
  out.jaw = { q: euler([jaw, 0, 0]) };
  out.mouth = { s: 1 - Math.abs(jaw) * 0.012 };          // the dark of the mouth stays inside the lips
  out.shell_neck = { ...SHELLS.shell_neck, s: throat };
  PUS_IDS.forEach((id, i) => { out[id] = { s: typeof pus === 'function' ? pus(i) : pus }; });
  for (const id of PALE) out['pale_' + id] = { s: pale };
  // Where a limb ends: in model space, or carried by the joint it hangs from; while limp, never out of reach nor through the ground.
  const end = (id, at, loose, from, rest, p, q, reach) => {
    if (!limp) return at;
    const goal = loose ? { p: lerp(at.p, add(p, qrot(q, sub(loose.p, rest))), loose.k), q: nlerp(at.q, qmul(q, loose.q), loose.k) } : at;
    const low = goal.p[1] + Math.min(...TIPS[id].map(v => qrot(goal.q, v)[1])), d = sub(add(goal.p, [0, Math.max(0, -low), 0]), from);
    return { p: add(from, mul(d, Math.min(1, reach / len(d)))), q: goal.q };
  };
  for (const [k, s] of SIDES) {
    out['lid' + k] = { s: lids };
    const from = add(torsoP, qrot(torsoQ, sub(shoulder(s), TORSO))), root = add(hipsP, qrot(hipsQ, sub(hip(s), HIPS)));
    solveLimb(out, ['upperArm' + k, 'foreArm' + k, 'hand' + k], torsoQ, from, end('hand' + k, pose.hands?.[k] || { p: WRIST(s), q: ID }, limp?.hands[k], from, TORSO, torsoP, torsoQ, UPPER + FORE - 0.02), UPPER, FORE, qrot(torsoQ, elbow[k] || sub(ELBOW(s), shoulder(s))));
    solveLimb(out, ['thigh' + k, 'shin' + k, 'foot' + k], hipsQ, root, end('foot' + k, pose.feet?.[k] || { p: ANKLE(s), q: ID }, limp?.feet[k], root, HIPS, hipsP, hipsQ, THIGH + SHIN - 0.02), THIGH, SHIN, qrot(hipsQ, add(sub(KNEE(s), hip(s)), [s * knees, 0, 0])));
  }
  const neckP = add(torsoP, qrot(torsoQ, sub(NECK, TORSO))), headP = add(neckP, qrot(neckQ, sub(HEAD, NECK)));
  // Slime hangs straight down whatever the head does, and shortens before it reaches the ground.
  SLIME.forEach((d, i) => d.ids.forEach((id, j) => {
    const [x, z] = pose.sway?.(i, j) || [0, 0], bend = euler([x, 0, z]);
    out[id] = { q: j ? bend : qmul(qinv(headQ), bend), s: 1 };
    if (!j) out[id].s = Math.max(0.05 * slime, Math.min(slime, (add(headP, qrot(headQ, sub(d.p, HEAD)))[1] - 0.05) / (d.len + 0.1)));
  }));
  // The body never sinks into the ground: it is lifted until it clears it, or (lie: 0..1) laid down on it, on its pustules too.
  if (!settled && HULL.length) {
    const W = mech.world(out), low = Math.min(...[...HULL, ...(lie ? PUS_HULL : [])].flatMap(([id, pts]) => pts.map(p => W[id].p[1] + (out[id].s ?? 1) * qrot(W[id].q, p)[1])));
    if (low < 0 || lie) return solve({ ...pose, hips: add(hips, [0, (low < 0 ? -low : -low * lie) + air, 0]) }, true);
  }
  return out;
}
const SHELLS = {};                                          // see Shapes
const PUS_IDS = [], HULL = [], PUS_HULL = [], TIPS = {};   // points of the trunk, head and jaw, and of the pustules on them: [joint, points in its space]; TIPS: of each hand and foot
let REST = mech.world(solve({}));

// ---------------------------------------------------------------------------
// Shapes. Each is a smooth faceted shell with one outline, drawn on a joint of its own under the joint it moves with (`SHELLS`,
// handed to the kit by `write`), around plain convex solids of the kit that the overlap check reads.
// ---------------------------------------------------------------------------
const local = (id, v) => qrot(qinv(REST[id].q), sub(v, REST[id].p));
// Shell through closed loops of points, ends capped. light: the direction the family's bright facets face.
function shell(id, family, rings, { light = UP, line = INK } = {}) {
  const key = 'shell_' + id, n = rings[0].length, pts = rings.flat(), last = rings.length - 1, at = (r, i) => r * n + i % n;
  if (['hips', 'torso', 'neck', 'head', 'jaw'].includes(id)) HULL.push([id, pts.map(p => local(id, p))]);
  if (/^(hand|foot)/.test(id)) (TIPS[id] ||= []).push(...pts.map(p => local(id, p)));
  if (/^pus/.test(id) && +id.slice(3) < PUSTULES.length) PUS_HULL.push([id, pts.map(p => local(id, p))]);
  if (!SHELLS[key]) { node(key, id); SHELLS[key] = { geo: {} }; }
  const mid = mul(pts.reduce(add), 1 / pts.length), faces = [];
  for (let r = 0; r < last; r++) for (let i = 0; i < n; i++) faces.push([at(r, i), at(r, i + 1), at(r + 1, i + 1), at(r + 1, i)]);
  faces.push(Array.from({ length: n }, (_, i) => at(0, n - 1 - i)), Array.from({ length: n }, (_, i) => at(last, i)));
  const normal = f => { const [a, b, c, d] = f.length > 4 ? [0, 1, 2, 3].map(k => f[Math.floor(k * f.length / 4)]) : f; return norm(cross(sub(pts[c], pts[a]), sub(pts[d], pts[b]))); };
  const volume = faces.reduce((v, f) => f.slice(2).reduce((w, _, i) => w + dot(sub(pts[f[0]], mid), cross(sub(pts[f[i + 1]], mid), sub(pts[f[i + 2]], mid))), v), 0);
  if (volume < 0) for (const f of faces) f.reverse();
  const geo = SHELLS[key].geo, soft = pts.map(() => [0, 0, 0]);
  const put = (mat, f, at, nr, flip) => {
    const g = geo[mat] ||= { pos: [], nrm: [], idx: [] }, base = g.pos.length / 3;
    for (const i of f) { g.pos.push(...local(id, at(i))); g.nrm.push(...qrot(qinv(REST[id].q), nr(i))); }
    for (let i = 2; i < f.length; i++) g.idx.push(base, ...(flip ? [base + i, base + i - 1] : [base + i - 1, base + i]));
  };
  for (const f of faces) {
    const nr = normal(f);
    put(family.find(([, min]) => dot(nr, light) >= min)[0], f, i => pts[i], () => nr);
    for (const i of f) soft[i] = add(soft[i], nr);
  }
  if (line) for (const f of faces) put('outline', f, i => add(pts[i], mul(norm(soft[i]), line)), i => norm(soft[i]), true);
}
// Loop of `sides` points around c, square to the direction y; r: [across, along up] or one radius.
function loop(c, y, r, sides = 9) {
  y = norm(y);
  const x = norm(cross(y, Math.abs(y[1]) > 0.95 ? [0, 0, 1] : UP)), z = cross(x, y), [a, b] = [r].flat().concat(r);
  return Array.from({ length: sides }, (_, i) => { const u = (i + 0.5) / sides * Math.PI * 2; return add(c, add(mul(x, Math.cos(u) * a), mul(z, Math.sin(u) * b))); });
}
// Ellipsoid of radius r, h high along `axis`. dome: only the end toward +axis, for one that sits in a surface.
function ball(id, family, c, r, { axis = UP, h = r, bands = 5, sides = 10, core = true, dome = false, ...o } = {}) {
  axis = norm(axis);
  shell(id, family, Array.from({ length: bands + 1 }, (_, i) => {
    const k = (i + 0.3 * (i === 0) - 0.3 * (i === bands)) / bands, u = (dome ? 0.45 + 0.55 * (i / bands - 0.07 * (i === bands)) : k) * Math.PI;
    return loop(add(c, mul(axis, -h * Math.cos(u))), axis, r * Math.sin(u), sides);
  }), o);
  if (core) solid(id, sub(c, mul(axis, h * 0.7)), add(c, mul(axis, h * 0.7)), r * 0.56, r * 0.56);
}
const solid = (id, a, b, r, r1) => mech.part(id).pipe('ink', local(id, a), local(id, b), r, r1, { sides: 4, line: false });
// Rounded tube through points with a radius each.
function limb(id, family, pts, r, { sides = 9, core = true, ends = 0.5, ...o } = {}) {
  const n = pts.length - 1, dir = i => norm(add(norm(sub(pts[Math.min(n, i + 1)], pts[Math.min(n - 1, i)])), norm(sub(pts[Math.max(1, i)], pts[Math.max(0, i - 1)]))));
  const cap = (i, s) => loop(add(pts[i], mul(dir(i), s * r[i] * ends)), dir(i), r[i] * 0.62, sides);
  shell(id, family, [...(ends ? [cap(0, -1)] : []), ...pts.map((p, i) => loop(p, dir(i), r[i], sides)), ...(ends ? [cap(n, 1)] : [])], o);
  if (core === 'one') solid(id, pts[0], pts[n], r[0] * 0.7, r[n]);
  else if (core) for (let i = 1; i <= n; i++) solid(id, pts[i - 1], pts[i], r[i - 1] * 0.82, r[i] * 0.82);
}
const point = ([z, y, top, bot, w], a) => [w * Math.sin(a), y + (Math.cos(a) > 0 ? top - y : y - bot) * Math.cos(a), z];
function trunk(id, family, sections, { sides = 16, ...o } = {}) {
  const ring = s => Array.from({ length: sides }, (_, i) => point(s, (i + 0.5) / sides * Math.PI * 2));
  shell(id, family, sections.map(ring), o);
  for (let i = 1; i < sections.length; i++) {
    const [a, b] = [ring(sections[i - 1]), ring(sections[i])], c = [0, (sections[i][1] + sections[i - 1][1]) / 2];
    const inner = a.map((p, k) => (Math.hypot(p[0], p[1] - c[1]) < Math.hypot(b[k][0], b[k][1] - c[1]) ? p : b[k])).map(p => [p[0] * 0.97, c[1] + (p[1] - c[1]) * 0.97]).filter((_, k) => k % 3 === 1);
    mech.part(id, REST[id].p).slab('ink', 'z', inner, sections[i - 1][0] + 0.02, sections[i][0] - 0.02, { bev: 0, line: false });
  }
}
// Point and normal of a trunk's surface at z, `deg` from the top.
function surface(sections, z, deg) {
  const i = Math.max(1, sections.findIndex(s => s[0] >= z)), section = v => lerp(sections[i - 1], sections[i], (v - sections[i - 1][0]) / (sections[i][0] - sections[i - 1][0]));
  const a = deg * Math.PI / 180, at = (v, u) => point(section(v), u), p = at(z, a);
  return [p, norm(cross(sub(at(z + 0.01, a), p), sub(at(z, a + 0.01), p)))];
}
function pustule(on, p, out, r) {
  const id = 'pus' + PUS_IDS.length;
  node(id, on, local(on, p));
  PUS_IDS.push(id);
  REST = mech.world(solve({}));
  const rim = r > 0.15 ? 0.09 : 0.05;
  shell(on, plain('deep'), [[-0.2, r + rim * 1.3], [0.05, r + rim * 0.6]].map(([h, w]) => loop(add(p, mul(out, h * Math.min(1, r * 4))), out, w, 9)), { line: 0 });
  const light = norm(add(mul(out, 0.55), [0, 0.8, 0.1]));
  ball(on, HUSK, add(p, mul(out, r * 0.05)), r * 0.6, { axis: out, h: r * 0.42, bands: 3, dome: true, sides: 9, core: false, light });   // what is left once it deflates
  ball(id, PUS, add(p, mul(out, r * 0.1)), r, { axis: out, h: r * 0.8, bands: 3, dome: true, sides: 9, light });
}
// Pale scute over the underside of a trunk, from z0 to z1, up to `half` degrees to each side, on the trunk's `pale_` joint.
function scute(on, sections, z0, z1, half) {
  const at = (z, u, h) => { const [p, n] = surface(sections, z, 180 + u); return add(p, mul(n, h)); }, N = 8;
  const ring = (z, w, h) => [...Array.from({ length: N + 1 }, (_, i) => at(z, (i / N * 2 - 1) * w, h * (i % N ? 1 : 0.3))), ...Array.from({ length: N + 1 }, (_, i) => at(z, (1 - i / N * 2) * w, -0.12))];
  shell('pale_' + on, BELLY, [ring(z0, half * 0.8, 0.02), ring(lerp([z0], [z1], 0.25)[0], half, 0.06), ring(lerp([z0], [z1], 0.75)[0], half, 0.06), ring(z1, half * 0.85, 0.02)], { light: [0, -1, 0] });
}
const across = half => [...half.slice(1).reverse().map(([x, ...q]) => [-x, ...q]), ...half];

// ---------------------------------------------------------------------------
// Trunk
// ---------------------------------------------------------------------------
trunk('hips', TRUNK, RUMP);
trunk('torso', TRUNK, CHEST);
trunk('neck', TRUNK, THROAT);
for (const [on, sections, z0, z1, half] of [['hips', RUMP, -2.15, -1.62, 50], ['hips', RUMP, -1.6, -1.02, 58], ['hips', RUMP, -1, -0.42, 62], ['torso', CHEST, -0.22, 0.12, 62], ['torso', CHEST, 0.14, 0.5, 58], ['neck', THROAT, 0.6, 0.93, 50]]) scute(on, sections, z0, z1, half);
for (const [on, z, deg, r] of PUSTULES) pustule(on, ...surface(SURFACE[on], z, deg), r);

// ---------------------------------------------------------------------------
// Head and jaw
// ---------------------------------------------------------------------------
trunk('head', SKIN, SKULL);
const LIP_PATH = across([[0, 2.79, 2.72, 0.19], [0.46, 2.72, 2.6, 0.2], [0.86, 2.5, 2.24, 0.205], [1.08, 2.2, 1.84, 0.2], [1.12, 1.96, 1.46, 0.17]]);
limb('head', LIP, LIP_PATH.map(q => q.slice(0, 3)), LIP_PATH.map(q => q[3]), { sides: 8 });
ball('mouth', plain('mouth'), MOUTH, 0.95, { axis: [1, 0, 0], h: 0.94, core: false, line: 0 });
for (const [k, s] of SIDES) {
  const eye = EYE(s), look = LOOK(s), side = [look[2], 0, -look[0]], on = (a, b, c) => add(eye, add(mul(side, a), add([0, b, 0], mul(look, c))));
  ball('head', plain('ink'), on(0, 0, -0.08), 0.38, { axis: look, h: 0.2, core: false, line: 0 });
  ball('eye' + k, [['eyeHot', 0.9], ['eye', -2]], eye, 0.32, { axis: look, h: 0.26, bands: 4, light: norm(add(look, [0, 0.9, 0])), line: 0 });
  const inner = -s * 0.08;
  ball('eye' + k, plain('pupil'), on(inner, 0.01, 0.2), 0.105, { axis: look, h: 0.07, bands: 4, sides: 8, core: false, line: 0 });
  ball('eye' + k, plain('ink'), on(inner, 0.01, 0.255), 0.05, { axis: look, h: 0.03, bands: 3, sides: 6, core: false, line: 0 });
  ball('lid' + k, SKIN, eye, 0.36, { axis: look, h: 0.33, bands: 4, core: false, line: 0 });
  limb('head', LIP, [on(-0.35, -0.13, 0.03), on(0, -0.29, 0.13), on(0.35, -0.13, 0.03)], [0.07, 0.11, 0.07], { sides: 6, core: false });
  ball('head', SKIN, [s * 0.68, 3.16, 1.42], 0.5, { axis: [0, -0.3, 1], h: 0.6, line: 0 });
  // Angry brow: low beside the snout, high and thick over the outer corner of the eye.
  limb('head', SKIN, [[s * 0.3, 3.16, 2.18], [s * 0.56, 3.32, 2.02], [s * 0.88, 3.45, 1.74], [s * 1.08, 3.38, 1.36], [s * 1.12, 3.2, 1.1]], [0.12, 0.18, 0.21, 0.18, 0.12], { sides: 8, core: false });
  ball('head', SKIN, [s * 1.2, 2.6, 1.28], 0.27, { axis: [s, 0.1, 0.4], h: 0.2, bands: 4, core: false });
  ball('head', SKIN, [s * 0.2, 3.02, 2.5], 0.14, { axis: [0, 0.3, 1], bands: 4, sides: 8, core: false });
  ball('head', plain('ink'), [s * 0.21, 3.05, 2.62], 0.06, { axis: [0, 0.2, 1], h: 0.04, bands: 3, sides: 6, core: false, line: 0 });
}
const tooth = (id, a, d, r) => limb(id, plain('bone'), [a, add(a, d)], [r, 0.012], { sides: 5, ends: 0, line: 0.028, core: false });
for (const [x, y, z, h, r] of [[-0.94, 2.26, 1.94, 0.2, 0.07], [-0.74, 2.42, 2.2, 0.32, 0.085], [-0.45, 2.56, 2.42, 0.24, 0.075], [-0.12, 2.64, 2.56, 0.36, 0.09],
  [0.2, 2.62, 2.54, 0.22, 0.075], [0.56, 2.52, 2.38, 0.36, 0.09], [0.84, 2.34, 2.08, 0.26, 0.08], [1.0, 2.18, 1.8, 0.18, 0.065]]) tooth('head', [x, y, z], [0, -h, -0.03], r);

const JAW_DIR = norm([0, -0.7, 0.78]), JAW_UP = [0, JAW_DIR[2], -JAW_DIR[1]];
{
  const at = (d, h) => add([0, 1.98, 1.12], add(mul(JAW_DIR, d), mul(JAW_UP, h)));
  const scoop = (w, d, up, down) => Array.from({ length: 14 }, (_, i) => { const a = (i + 0.5) / 14 * Math.PI * 2, v = Math.sin(a); return add(at(d, v * (v > 0 ? up : down)), [Math.cos(a) * w, 0, 0]); });
  shell('jaw', SKIN, [scoop(0.86, -0.1, 0.06, 0.26), scoop(1.04, 0.2, 0.06, 0.44), scoop(0.94, 0.62, 0.06, 0.42), scoop(0.66, 0.95, 0.06, 0.3), scoop(0.32, 1.15, 0.04, 0.14)]);
  shell('jaw', plain('mouth'), [scoop(0.86, 0.1, 0.1, 0), scoop(0.76, 0.58, 0.1, 0), scoop(0.45, 0.92, 0.1, 0)], { line: 0 });
  const chin = (w, d, h) => [...Array.from({ length: 7 }, (_, i) => { const a = i / 6 * Math.PI; return add(at(d, -h * (0.35 + 0.65 * Math.sin(a))), [-Math.cos(a) * w, 0, 0]); }), add(at(d, -0.1), [w * 0.9, 0, 0]), add(at(d, -0.1), [-w * 0.9, 0, 0])];
  shell('pale_jaw', BELLY, [chin(0.62, 0.12, 0.44), chin(0.7, 0.3, 0.5), chin(0.6, 0.62, 0.48), chin(0.36, 0.92, 0.36)], { light: mul(JAW_UP, -1) });
  solid('jaw', at(0.3, -0.18), at(0.95, -0.1), 0.2, 0.13);
  const rim = across([[0, 1.18, 0.07, 0.1], [0.38, 1.08, 0.07, 0.11], [0.78, 0.78, 0.07, 0.115], [1.02, 0.34, 0.07, 0.115], [1.04, 0.02, 0.1, 0.1]]);
  limb('jaw', LIP, rim.map(([x, d, h]) => add(at(d, h), [x, 0, 0])), rim.map(q => q[3]), { sides: 6, core: false });
  for (const [x, d, h, r] of [[-0.86, 0.62, 0.2, 0.065], [-0.54, 0.96, 0.28, 0.08], [-0.16, 1.14, 0.18, 0.065], [0.24, 1.12, 0.3, 0.08], [0.64, 0.88, 0.2, 0.07], [0.95, 0.48, 0.24, 0.07]]) tooth('jaw', add(at(d, 0.12), [x, 0, 0]), [0, h, 0.02], r);
}
for (const { ids, points, len: L, n, r } of SLIME) for (const [j, id] of ids.entries()) {
  const a = points[j], b = add(a, [0, -L / n, 0]), w = r * (1 - j * 0.1), p = mech.part(id, a);
  p.pipe('slime', add(a, [0, 0.04, 0]), b, w * (j ? 0.95 : 1.7), w * 0.85, { sides: 5 });
  if (j === n - 1) p.pipe('slimeLight', add(b, [0, 0.12, 0]), add(b, [0, -0.07, 0]), w * 0.8, w * 1.5, { sides: 5 });
}

// ---------------------------------------------------------------------------
// Limbs
// ---------------------------------------------------------------------------
// Toes with a hooked claw: [knuckle, claw base, reach of the claw] for each.
function toes(id, from, list, r) {
  for (const [knuckle, base, reach] of list) {
    const d = norm([base[0] - knuckle[0], 0, base[2] - knuckle[2]]), at = (k, y) => add([base[0], y, base[2]], mul(d, k * reach));
    limb(id, SKIN, [from, knuckle, base], [r * 1.05, r * 1.15, r], { sides: 6, ends: 0, core: 'one' });
    limb(id, CLAW, [at(-0.12, base[1]), at(0.5, base[1] * 0.82), at(1, 0.03)], [r * 0.86, r * 0.78, 0.02], { sides: 6, ends: 0, core: 'one' });
  }
}
for (const [k, s] of SIDES) {
  const x = ([a, y, z]) => [s * a, y, z], [sh, el, wr, hp, kn, an] = [shoulder, ELBOW, WRIST, hip, KNEE, ANKLE].map(f => f(s));
  ball('upperArm' + k, SKIN, add(sh, x([0.06, 0.02, 0])), 0.6, { bands: 6 });
  limb('upperArm' + k, SKIN, [sh, lerp(sh, el, 0.5), el], [0.46, 0.47, 0.38]);
  limb('foreArm' + k, SKIN, [el, lerp(el, wr, 0.28), lerp(el, wr, 0.6), wr], [0.38, 0.47, 0.4, 0.31], { sides: 10 });
  ball('hand' + k, SKIN, x([1.92, 0.4, 1.56]), 0.42, { h: 0.31, bands: 4 });
  toes('hand' + k, x([1.92, 0.42, 1.55]), [[x([1.5, 0.42, 1.76]), x([1.18, 0.33, 1.92]), 0.42], [x([1.74, 0.46, 1.95]), x([1.62, 0.36, 2.16]), 0.48],
    [x([2.12, 0.46, 1.93]), x([2.22, 0.36, 2.13]), 0.48], [x([2.34, 0.42, 1.7]), x([2.62, 0.33, 1.8]), 0.42]], 0.19);
  limb('thigh' + k, SKIN, [hp, lerp(hp, kn, 0.5), kn], [0.5, 0.54, 0.42], { sides: 10 });
  limb('shin' + k, SKIN, [kn, lerp(kn, an, 0.35), an], [0.38, 0.37, 0.24]);
  ball('foot' + k, SKIN, x([1.52, 0.29, -1.7]), 0.34, { h: 0.27, bands: 4, sides: 8 });
  toes('foot' + k, x([1.52, 0.3, -1.68]), [[x([1.3, 0.3, -1.5]), x([1.12, 0.25, -1.36]), 0.34], [x([1.58, 0.32, -1.42]), x([1.62, 0.27, -1.24]), 0.38], [x([1.82, 0.3, -1.52]), x([2.04, 0.25, -1.4]), 0.34]], 0.15);
  for (const [on, p, out, r] of LIMB_PUS) pustule(on + k, x(p), norm(x(out)), r);
}

// ---------------------------------------------------------------------------
// Clips
// ---------------------------------------------------------------------------
const { sin, cos, PI } = Math, TAU = PI * 2;
// Swinging slime, still at t = 0 when `still`.
const drip = (t, amp, still = 0) => (i, j) => {
  const at = u => [amp * sin(u * TAU - j * 0.9 + i), amp * 0.6 * sin(u * TAU - j * 0.9 + i * 2)];
  return sub([...at(t), 0], mul([...at(0), 0], still));
};
// 0..1 along the body, from the rump to the snout, for each pustule: what runs over the body in turn.
const ALONG = PUS_IDS.map((id, i) => (i < PUSTULES.length ? (PUSTULES[i][1] + 2.31) / 3.63 : 0.62 + 0.05 * (i % 3)));
const bump = (t, at, width) => { const k = (t - at) / width; return k > 0 && k < 1 ? sin(k * PI) ** 2 : 0; };

const CLIPS = {
  idle: { time: 2, frames: 24, pose: t => {
    const w = sin(t * TAU), b = 0.5 - 0.5 * cos(t * TAU), gulp = bump(t, 0.05, 0.45) + 0.7 * bump(t, 0.5, 0.45);
    return {
      hips: [0.05 * w, -0.18 * b, 0], hipsQ: euler([2 * b, 0, 1.2 * w]), torsoQ: euler([-5 * b, 0, 1.8 * w]), headQ: euler([-5 * b, 5 * w, 2 * w]),
      jaw: -9 * b, throat: 1 + 0.13 * gulp, pus: i => 1 + 0.3 * bump(t, 0.02 + 0.5 * ALONG[i], 0.45), sway: drip(t, 7, 1),
      lids: track(t, [[0, 0], [15 / 24, 0], [16 / 24, 1], [18 / 24, 1], [19 / 24, 0], [1, 0]]),
    };
  } },
  // Low crawl: an arm reaches far ahead, plants and hauls the body past it, the opposite hind leg pushing. Each limb is on the
  // ground for D of the cycle, sliding back at one speed through 2 * S.
  walking: { time: 0.9, frames: 24, pose: t => {
    const D = 0.6, S = 0.62;
    const step = (rest, s, ph, lift, pitch, toe) => {
      ph = ((ph % 1) + 1) % 1;
      const swing = ph > D, k = swing ? (ph - D) / (1 - D) : ph / D, up = swing ? sin(k * PI) : 0, tip = (swing ? sin(k * TAU) : 0) * pitch;
      return { p: add(rest, [s * 0.22 * up, up * lift + Math.max(0, tip) * toe, swing ? -S + 2 * S * smooth(k) : S - 2 * S * k]), q: euler([tip, 0, 0]) };
    };
    const hind = s => add(ANKLE(s), [s * 0.2, 0, -0.45]), fore = s => add(WRIST(s), [s * 0.1, 0, 0.15]);
    const a = t * TAU, reach = cos(a), late = cos(a - 0.7), roll = cos(a - 0.8 * TAU), haul = cos(a * 2 - 1.2);
    return {
      hips: [0.16 * sin(a), -0.25 + 0.07 * haul, 0.06 * sin(a * 2)], hipsQ: euler([2 * haul, 12 * reach, -5 * roll]),
      torsoQ: euler([4 + 3 * haul, -15 * reach, 8 * roll]), neckQ: euler([2 + 3 * haul, -9 * reach, 6 * roll]), headQ: euler([-2 + 5 * cos(a * 2 - 2.2), 9 * late, 6 * roll]),
      jaw: -4 + 6 * cos(a * 2 - 2.6), knees: 0.3, elbow: { L: [1, -0.5, 0], R: [-1, -0.5, 0] }, throat: 1.03 + 0.05 * sin(a * 2), pus: i => 1 + 0.09 * cos(a * 2 - 1.2 - ALONG[i] * 3),
      hands: { L: step(fore(1), 1, t, 0.55, 26, 0.021), R: step(fore(-1), -1, t + 0.5, 0.55, 26, 0.021) },
      feet: { L: step(hind(1), 1, t + 0.58, 0.32, 20, 0.018), R: step(hind(-1), -1, t + 0.08, 0.32, 20, 0.018) },
      sway: (i, j) => [9 * cos(a * 2 - 2.8 - j * 0.8) + 6, 15 * sin(a - 1.2 - j * 0.8)],
    };
  } },
  // Rocks back on its haunches with the mouth wide open, throws the whole body forward and snaps the jaws shut at 50%, the right
  // hand clawing down ahead of them, then drags itself back.
  attack: { time: 0.8, frames: 24, pose: t => {
    const k = (...v) => track(t, [0, 0.14, 0.32, 0.41, 0.5, 0.58, 0.72, 1].map((u, i) => [u, v[i], i === 4 ? 'fall' : '']));
    const claw = track(t, [[0, WRIST(-1)], [0.14, [-2.15, 0.85, 1.3]], [0.32, [-2.5, 2.2, 0.75]], [0.41, [-2.45, 2.5, 0.85]], [0.46, [-2.1, 2.1, 2.3]],
      [0.5, [-1.75, 0.55, 3.15], 'fall'], [0.62, [-1.75, 0.52, 3.1]], [0.8, [-1.9, 0.75, 2.2]], [1, WRIST(-1)]]);
    return {
      hips: [0, k(0, -0.12, -0.2, -0.22, -0.24, -0.28, -0.18, 0), k(0, -0.2, -0.45, -0.5, 1.1, 1.1, 0.65, 0)],
      hipsQ: euler([k(0, -2, -8, -9, 7, 6, 3, 0), k(0, -2, -6, -6, 6, 6, 3, 0), 0]),
      torsoQ: euler([k(0, -4, -15, -17, 9, 8, 4, 0), k(0, -4, -10, -11, 11, 11, 5, 0), k(0, 2, 5, 5, -4, -4, -2, 0)]),
      headQ: euler([k(0, -6, -26, -30, 8, 11, 5, 0), k(0, -2, -5, -5, 5, 5, 3, 0), k(0, 1, 3, 3, -3, -3, 0, 0)]),
      knees: k(0, 0.6, 1.4, 1.4, 1.2, 1.2, 1, 0), jaw: k(0, 6, 18, 20, -32, -30, -8, 0), throat: k(1, 1.05, 1.12, 1.14, 0.98, 1, 1, 1), pus: k(1, 1.05, 1.18, 1.22, 0.86, 0.94, 1.05, 1),
      hands: { R: { p: claw, q: euler([k(0, 5, -20, -35, 0, 0, 0, 0), k(0, 0, 0, 0, 8, 8, 4, 0), 0]) }, L: { p: add(WRIST(1), [0, 0, k(0, -0.1, -0.35, -0.4, 0.15, 0.15, 0.1, 0)]), q: ID } },
      elbow: { R: lerp([-0.55, -0.85, -0.28], [-1, 0.2, -0.4], k(0, 0.5, 1, 1, 0.6, 0.6, 0.3, 0)), L: lerp([0.55, -0.85, -0.28], [1, 0, -0.8], k(0, 0, 0, 0, 1, 1, 0.6, 0)) },
      sway: (i, j) => [track(t, [[0, 0], [0.14, -8], [0.32, 14], [0.41, 8], [0.46, 16], [0.5, -34], [0.58, -52], [0.72, 24], [0.86, -10], [1, 0]]) * (1 - 0.3 * j), 0],
    };
  } },
  // Shudders from the hit and rears up, is thrown over its left side, lands on its back at 50%, bounces and rocks there, and ends
  // belly up, tipped to its right: the left arm flopped on the ground palm up, the right one over the chest and the legs fallen open; the right
  // one kicks once more at 70%. The pustules deflate, the slime flies off and the lids close.
  death: { time: 1.8, frames: 36, pose: t => {
    const k = (...v) => track(t, [0, 0.08, 0.2, 0.3, 0.4, 0.5, 0.58, 0.68, 0.78, 0.86, 1].map((u, i) => [u, v[i], i === 5 ? 'fall' : '']));
    const shake = sin(t * 18 * PI) * k(0, 1, 0.8, 0.3, 0, 0, 0, 0, 0, 0, 0);
    const roll = track(t, [[0, 0], [0.08, 4], [0.2, 10], [0.3, -30], [0.5, -170], [0.59, -186], [0.69, -146], [0.78, -160], [0.86, -155], [1, -155]]);
    const Q = (x, y, z) => euler([x, y + k(0, 0, 0, 4, 8, 12, 12, 12, 12, 12, 12), z + roll]);
    const hipsQ = Q(k(0, -8, 3, -22, -16, -4, -2, 0, 0, 0, 0), 3 * shake, 4 * shake), MID = [0, 2.1, -0.1], from = sub(HIPS, MID);
    const mid = [k(0, 0, -0.1, 0.1, 0.5, 0.75, 0.8, 0.7, 0.72, 0.72, 0.72) + 0.09 * shake, 0, k(0, -0.3, -0.1, -0.3, -0.3, -0.2, -0.2, -0.2, -0.2, -0.2, -0.2)];
    const at = keys => track(t, keys), still = (p, q = [0, 0, 0]) => ({ p, q: euler(q) });
    const kick = bump(t, 0.64, 0.14);
    return {
      hips: add([mid[0], k(0, 0.08, 0.02, 0.25, 0.2, 0, 0, 0, 0, 0, 0), mid[2]], sub(qrot(hipsQ, from), from)), hipsQ,
      torsoQ: Q(k(0, -14, 5, -32, -20, 2, -4, 0, 0, 0, 0), -4 * shake, -6 * shake), neckQ: Q(k(0, -18, 6, -38, -20, 8, -8, -3, -4, -4, -4), 0, 0),
      headQ: Q(k(0, -28, 8, -46, -14, 16, -14, -4, -8, -8, -8), 10 * shake, k(0, 0, 0, 0, -6, 0, 10, 4, 10, 10, 10)),
      jaw: k(0, 14, 2, 15, 6, 2, 13, 9, 11, 11, 11), throat: k(1, 1.12, 1.05, 1.14, 1, 0.95, 1, 0.95, 0.92, 0.92, 0.92),
      pale: smooth((t - 0.1) / 0.14),
      pus: i => (1 + 0.16 * shake * (i % 2 ? 1 : -1) + 0.2 * bump(t, 0.2, 0.3)) * (1 - 0.7 * smooth((t - 0.48 - 0.14 * ALONG[i]) / 0.16)),
      hands: {
        L: still(at([[0, WRIST(1)], [0.4, WRIST(1)], [0.42, [-2.85, 0.24, 1.35]], [1, [-2.85, 0.24, 1.35]]]), t < 0.41 ? [0, 0, 0] : [0, -65, 180]),
        R: still(WRIST(-1)),
      },
      limp: {
        hands: {
          L: { ...still(at([[0, WRIST(1)], [0.2, WRIST(1)], [0.32, [2.4, 1.5, 2.1]], [0.42, [2.3, 0.6, 1.9]], [0.5, [2.9, 1.1, 1.4]], [1, [2.9, 1.1, 1.4]]])), k: at([[0, 0], [0.2, 0], [0.3, 1], [0.5, 1], [0.6, 0], [1, 0]]) },
          R: { ...still(at([[0, WRIST(-1)], [0.2, WRIST(-1)], [0.32, [-2.8, 1.9, 1.9]], [0.5, [-2.6, 0.2, 1.4]], [0.6, [-0.5, 0.05, 0.6]], [0.84, [-0.3, 0.1, 0.4]], [1, [-0.3, 0.1, 0.4]]]), [0, 60 * smooth((t - 0.45) / 0.15), 0]), k: smooth((t - 0.16) / 0.12) },
        },
        feet: {
          L: { ...still(at([[0, ANKLE(1)], [0.26, ANKLE(1)], [0.33, [1.8, 0.9, -3.3]], [0.42, [1.8, 0.1, -2.6]], [0.52, [2.3, 0.6, -2.5]], [0.64, [2.5, 2, -2.4]], [1, [2.5, 2, -2.4]]]), [40, 0, 0]), k: smooth((t - 0.26) / 0.1) },
          R: { ...still(add(at([[0, ANKLE(-1)], [0.22, ANKLE(-1)], [0.4, [-1.7, 0, -2.6]], [0.52, [-2.2, 0.5, -2.8]], [0.64, [-2.4, 1.1, -2.4]], [1, [-2.4, 1.1, -2.4]]]), [0, -0.5 * kick, -0.4 * kick]), [40, 0, 0]), k: smooth((t - 0.2) / 0.12) },
        },
      },
      elbow: { L: lerp([0.55, -0.85, -0.28], [0.3, 1, -0.3], smooth((t - 0.48) / 0.1)), R: lerp([-0.55, -0.85, -0.28], [-1, -0.6, -0.1], smooth((t - 0.4) / 0.2)) },
      lie: smooth((t - 0.24) / 0.14), air: at([[0, 0], [0.24, 0], [0.37, 1.05], [0.5, 0, 'fall'], [0.57, 0.28], [0.65, 0, 'fall'], [1, 0]]),
      slime: 1 - smooth((t - 0.34) / 0.16), lids: at([[0, 0], [0.05, 0.95], [0.14, 0], [0.5, 0], [0.55, 1], [0.64, 0], [0.74, 0], [0.84, 1], [1, 1]]),
      sway: (i, j) => [k(0, 16, -18, 6, -20, -34, 0, 0, 0, 0, 0) * (1 - 0.3 * j), 14 * shake + 30 * bump(t, 0.24, 0.3)],
    };
  } },
};

mech.write({ clips: CLIPS, solve: pose => ({ ...SHELLS, ...solve(pose) }) });
if (process.argv.includes('--check')) {
  const body = ['torso', 'hips', 'neck', 'head', 'jaw'], legs = k => ['thigh' + k, 'shin' + k, 'foot' + k];
  mech.report({ clips: CLIPS, solve, groups: {
    armR: [['foreArmR', 'handR'], [...body, ...legs('R')]], armL: [['foreArmL', 'handL'], [...body, ...legs('L')]],
    upperArm: [['upperArmL', 'upperArmR'], ['head', 'jaw', ...legs('L'), ...legs('R')]],
    legs: [['shinL', 'shinR', 'footL', 'footR'], ['torso', 'hips']],
    jaw: [['jaw'], ['torso', 'neck']], slime: [SLIME.flatMap(d => d.ids), ['jaw', 'neck', 'torso', 'handL', 'handR']],
    dead: [['upperArmL', 'upperArmR', 'thighL', 'thighR', ...['L', 'R'].flatMap(k => ['foreArm' + k, 'hand' + k, 'shin' + k, 'foot' + k])], ['head', 'jaw']],
    legArm: [['shinL', 'shinR', 'footL', 'footR'], ['foreArmL', 'foreArmR', 'handL', 'handR']],
    pus: [PUS_IDS.filter((_, i) => i < PUSTULES.length), ['upperArmL', 'upperArmR', 'thighL', 'thighR']],
  } });
}
