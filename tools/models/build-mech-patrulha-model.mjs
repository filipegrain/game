// Builds the low-poly 3D model of Mech de Patrulha, the lane mech with the shield.
// Usage: node tools/models/build-mech-patrulha-model.mjs [--check]     (--check prints how far arms and shield sink into the body,
//                                                                      and the lowest point, per frame)
// Outputs:
//   - assets/models/mech-patrulha.glb          (glTF 2.0: rigid node rig, clips idle / walking / attack / death)
//   - assets/models/mech-patrulha-viewer.html  (viewer.html with the model embedded; opens straight from disk)
//
// "L" is the mech's left (+X). Proportions are measured on the reference image; head, feet and shield are a little larger,
// because the game draws it small.

import {
  add, sub, mul, dot, cross, norm, lerp, nlerp, smooth, qmul, qinv, qrot, qbasis, euler, flat, mirror, track, walkFoot,
  addExplosion, burst, blasts, collapse, createMech, ID, SIDES,
} from './mech-kit.mjs';
import { PALETTE, EDGES, wall } from './defense-kit.mjs';

const NAME = 'mech-patrulha';
const mech = createMech({
  name: NAME, title: 'Mech de Patrulha',
  materials: { ...PALETTE, white: { color: 0xe8eeff }, emblem: { color: 0xf4f8ff, emissive: 0x6a7690 } },   // white: the light steel's lit edges
  edges: { ...EDGES, steelLight: ['white', 'steel'], steelDark: ['steel', 'hullDark'] },
});
const { node, part } = mech;

// ---------------------------------------------------------------------------
// Rig. Joint positions are in model space at rest; geometry is stored relative to its joint.
// ---------------------------------------------------------------------------
const UPPER = 0.75, FORE = 0.92, THIGH = 0.8, SHIN = 1.14, ANKLE = 0.42;
const HIPS = [0, 2.35, 0], TORSO = [0, 2.7, 0], HEAD = [0, 3.84, 0.08], ANTENNA = [-1.06, 3.97, -0.82];
const shoulder = s => [s * 1.12, 3.55, 0], hip = s => [s * 0.52, 2.3, 0];
const rig = mech.rig({ UPPER, FORE, THIGH, SHIN, HIPS, TORSO, HEAD, shoulder, hip });
for (const [k, s] of SIDES) rig.limbs(k, s);
node('antenna', 'torso', sub(ANTENNA, TORSO));
for (const [k, s] of SIDES) node('pad' + k, 'torso', sub(shoulder(s), TORSO));                    // shoulder pads: they only pitch with the arm
const BOOMS = [[0.25, 3.35, 0.95], [-0.95, 3.75, 0.1], [0.2, 3.5, -0.6]];                          // explosions of the fall: chest, shoulder, back
BOOMS.forEach((p, i) => node('boom' + i, 'torso', sub(p, TORSO)));
node('spark', NAME);                                                                              // where the punch lands

// ---------------------------------------------------------------------------
// Posing. A pose is given in model space; two-bone IK turns hand and foot targets into joint rotations.
// ---------------------------------------------------------------------------
const restFist = s => ({ p: sub([s * 1.48, 2.08, 0.42], TORSO), q: euler([-38, 0, s * 14]) });   // relative to the torso
const restElbow = s => [s * 0.3, 0, -1];                                                           // the way an elbow points, likewise
const restFoot = s => ({ p: [s * 0.94, ANKLE, 0], q: euler([0, s * 5, 0]) });

const PADS = {};
// pose: { hips: offset, lean: torso rotation, head: rotation, feet: { L, R: { p, q } } } and optionally pelvis: hips rotation,
// antenna: rotation, shield: { p, q } once it has come off the arm, spark: { p, s }, booms: sizes of the explosions, and relative to the
// torso hands: { L, R: { p, q } } and elbow: { L, R }. Everything else is in model space.
function solve(pose) {
  const { pelvis = ID, lean, hands = {} } = pose, out = {};
  const hipsP = add(HIPS, pose.hips), torsoP = add(hipsP, qrot(pelvis, sub(TORSO, HIPS)));
  out.hips = { t: hipsP, q: pelvis };
  out.torso = { q: qmul(qinv(pelvis), lean) };
  out.head = { q: qmul(qinv(lean), pose.head) };
  for (const [k, s] of SIDES) {
    rig.arm(out, k, s, hands[k] || restFist(s), pose.elbow?.[k] || restElbow(s));
    rig.leg(out, k, s, pose.feet[k], { p: hipsP, q: pelvis });
    const down = qrot(out['upperArm' + k].q, [0, -1, 0]), level = Math.hypot(down[1], down[2]);      // an arm pointing sideways has no pitch
    PADS[k] ||= { q: out['upperArm' + k].q, pitch: Math.atan2(-down[2], -down[1]) * level };           // the first pose solved is REST
    const swung = (Math.atan2(-down[2], -down[1]) * level - PADS[k].pitch) * 180 / Math.PI;
    out['pad' + k] = { q: qmul(euler([swung, 0, 0]), PADS[k].q) };
  }
  out.antenna = { q: pose.antenna || ID };
  out.spark = { t: pose.spark?.p || [0, 3, 2], s: Math.max(pose.spark?.s || 0, 1e-4) };
  BOOMS.forEach((_, i) => { out['boom' + i] = { s: Math.max(pose.booms?.[i] || 0, 1e-4) }; });
  if (SHIELD) out.shield = SHIELD;
  if (pose.shield) {
    const arm = mech.world(out).foreArmR, back = qinv(arm.q);
    out.shield = { t: qrot(back, sub(pose.shield.p, arm.p)), q: qmul(back, pose.shield.q) };
  }
  return out;
}
const REST = { hips: [0, 0, 0], lean: ID, head: ID, feet: { L: restFoot(1), R: restFoot(-1) } };

// The shield is strapped to the outside of the right forearm, along it, and turned so that at rest it faces out and forward.
let SHIELD = null;
{
  const arm = mech.world(solve(REST)).foreArmR, back = qinv(arm.q);
  const up = norm(add(qrot(arm.q, [0, 1, 0]), [0, 0.35, 0])), face = norm([-0.72, 0, 0.7]);
  const z = norm(sub(face, mul(up, dot(face, up)))), x = cross(up, z);
  SHIELD = { t: add([0, -0.6, 0], qrot(back, add(mul(z, 0.26), mul(x, 0.1)))), q: qmul(back, qbasis(x, up, z)) };
  node('shield', 'foreArmR', SHIELD.t);
}

// ---------------------------------------------------------------------------
// Geometry. Torso, head and hips are drawn in model space (part's second argument); limbs hang down their own -Y from the joint.
// ---------------------------------------------------------------------------
const oct = (w, y0, y1, cut) => [[-w + cut, y0], [w - cut, y0], [w, y0 + cut], [w, y1 - cut], [w - cut, y1], [-w + cut, y1], [-w, y1 - cut], [-w, y0 + cut]];

function buildTorso() {
  const p = part('torso', TORSO);
  p.box('joint', [0, 2.68, 0], [0.74, 0.42, 0.56]);
  p.slab('blue', 'z', [[-0.56, 2.8], [0.56, 2.8], [0.8, 3.08], [0.8, 3.78], [0.68, 3.92], [-0.68, 3.92], [-0.8, 3.78], [-0.8, 3.08]], -0.42, 0.46, { bev: 0.06 });
  p.box('joint', [0, 3.88, 0.06], [0.62, 0.16, 0.6], { bev: 0.03 });
  for (const s of [-1, 1]) p.tube('joint', [s * 0.8, 3.52, 0], 0.27, 0.14, 'x', { sides: 8 });
  // Chest plate with the chevron, and a lamp on each side of it.
  p.slab('blue', 'z', oct(0.58, 2.84, 3.74, 0.18), 0.4, 0.86, { bev: 0.09 });
  const front = wall(p, [0, 3.3, 0.86]);
  for (const s of [-1, 1]) {
    p.box('emblem', front.put(s * 0.125, -0.07, 0), [0.12, 0.42, 0.04], { ...flat, rot: [0, 0, -s * 38] });
    wall(p, [s * 0.69, 3.42, 0.46]).lamp('amber', 0, 0, 0.1, 0.32, 0.04);
  }
  p.box('emblem', front.put(0, 0.17, 0), [0.15, 0.15, 0.04], { ...flat, rot: [0, 0, 45] });
  // Back plate: cyan slot over two amber lamps.
  p.slab('blue', 'z', oct(0.56, 2.86, 3.8, 0.12), -0.56, -0.36, { bev: 0.06 });
  const back = wall(p, [0, 3.34, -0.56], 180);
  back.panel('hullDark', 0, -0.02, 0.8, 0.68, 0.01);
  back.lamp('cyan', 0, 0.2, 0.56, 0.08, 0);
  for (const y of [-0.02, -0.21]) back.lamp('amber', 0, y, 0.6, 0.12, 0);
  // Radio pack behind the right shoulder, on a bracket.
  p.box('joint', [-0.72, 3.4, -0.62], [0.4, 0.4, 0.24], { bev: 0.03 });
  p.box('steel', [-1.06, 3.68, -0.82], [0.52, 0.52, 0.46], { bev: 0.06 });
  p.box('steelDark', [-1.06, 3.16, -0.82], [0.46, 0.56, 0.4], { bev: 0.05 });
  wall(p, [-1.06, 3.7, -1.05], 180).lamp('cyan', 0, 0, 0.24, 0.18, 0.04);
  wall(p, [-1.06, 3.18, -1.02], 180).lamp('amber', 0, 0, 0.12, 0.26, 0.04);
  wall(p, [-1.32, 3.7, -0.82], -90).lamp('cyan', 0, 0, 0.18, 0.16, 0.04);
}

function buildAntenna() {
  const p = part('antenna');
  p.box('steelDark', [0, 0.02, 0], [0.26, 0.14, 0.26], { bev: 0.03 });
  p.tube('steel', [0, 0.26, 0], 0.09, 0.4, 'y', { sides: 6, r1: 0.075 });
  p.tube('joint', [0, 0.52, 0], 0.05, 0.3, 'y', { sides: 6 });
  p.tube('amber', [0, 0.78, 0], 0.08, 0.28, 'y', { sides: 6 });
  p.tube('amberHot', [0, 0.88, 0], 0.085, 0.1, 'y', { sides: 6, line: false });
}

function buildHead() {
  const p = part('head', HEAD);
  // Blue shell, and the light steel face around the visor.
  p.slab('blue', 'x', [[-0.42, 3.98], [-0.42, 4.42], [-0.26, 4.6], [0.44, 4.6], [0.44, 3.84], [-0.28, 3.84]], -0.56, 0.56, { bev: 0.08 });
  p.slab('steelLight', 'x', [[0.36, 4.4], [0.36, 4.62], [0.6, 4.62], [0.72, 4.52], [0.72, 4.4]], -0.6, 0.6, { bev: 0.05 });
  p.slab('steelLight', 'x', [[0.36, 3.82], [0.36, 4.0], [0.76, 4.0], [0.76, 3.92], [0.68, 3.82]], -0.56, 0.56, { bev: 0.05 });
  p.box('joint', [0, 4.2, 0.5], [1.06, 0.46, 0.36], { bev: 0.02 });
  for (const s of [-1, 1]) {
    p.box('steelLight', [s * 0.51, 4.2, 0.65], [0.12, 0.46, 0.18], { bev: 0.03 });
    wall(p, [s * 0.53, 4.2, 0.46], s * 90).lamp('cyan', 0, 0, 0.2, 0.3, 0);
    p.box('steel', [s * 0.59, 4.2, -0.02], [0.12, 0.34, 0.34], { bev: 0.04 });
    wall(p, [s * 0.65, 4.2, -0.02], s * 90).panel('joint', 0, 0, 0.16, 0.16, 0.012);
  }
  wall(p, [0, 4.19, 0.68]).lamp('cyan', 0, 0, 0.84, 0.34, 0);
  // Roof ridge and the plate at the back.
  p.box('blue', [0, 4.6, 0], [0.5, 0.1, 0.56], { bev: 0.04 });
  wall(p, [0, 4.22, -0.42], 180).panel('blueDark', 0, 0, 0.6, 0.2, 0.02);
}

function buildHips() {
  const p = part('hips', HIPS);
  p.box('joint', [0, 2.36, 0], [0.8, 0.34, 0.5]);
  p.slab('steel', 'z', [[-0.25, 2.62], [0.25, 2.62], [0.25, 2.24], [0.14, 2.08], [-0.14, 2.08], [-0.25, 2.24]], -0.36, 0.42, { bev: 0.05 });
  for (const yaw of [0, 180]) wall(p, [0, 2.4, yaw ? -0.36 : 0.42], yaw).panel('steelLight', 0, 0, 0.26, 0.2, 0.02);
}

function buildArm(k, s) {
  const o = -s;     // the elbows bend backward, which leaves the arm bones' own +X pointing at the other side of the body
  const u = part('upperArm' + k), a = part('pad' + k), f = part('foreArm' + k), h = part('hand' + k);
  // Shoulder pad, turned back square to the body: the bone it hangs on leans out and forward.
  const square = [0, s * 16, s * 20], pad = [[-0.24, 0.34], [0.2, 0.34], [0.36, 0.16], [0.36, -0.3], [0.26, -0.42], [-0.24, -0.42]];
  a.slab('blue', 'z', mirror(pad, o), -0.43, 0.43, { bev: 0.09, rot: square });
  const middle = [o * 0.117, -0.05, 0];
  a.box('emblem', add(middle, qrot(euler(square), [o * 0.243, 0.03, 0])), [0.03, 0.1, 0.36], { ...flat, rot: square });
  u.tube('joint', [0, -0.52, 0], 0.17, 0.46, 'y', { sides: 8 });
  f.tube('steelDark', [0, 0, 0], 0.19, 0.4, 'x', { sides: 8 });
  f.box('steelLight', [0, -0.44, 0], [0.46, 0.64, 0.5], { bev: 0.07, top: [0.9, 0.9] });
  if (k === 'L') wall(f, [o * 0.23, -0.44, 0], o * 90).lamp('amber', 0, 0, 0.16, 0.36, 0.045);
  // Fist with amber knuckles.
  h.box('steelDark', [0, 0, 0], [0.36, 0.34, 0.38], { bev: 0.05 });
  for (const x of [-0.12, 0, 0.12]) h.box('amber', [x, -0.09, 0.15], [0.1, 0.2, 0.14], { bev: 0.025, line: false });
}

function buildShield() {
  const p = part('shield');
  p.box('joint', [0, 0, 0.02], [0.3, 0.44, 0.12], { bev: 0.02 });
  p.slab('steelLight', 'z', oct(0.54, -0.98, 0.78, 0.2), 0.06, 0.28, { bev: 0.07 });
  p.slab('joint', 'z', oct(0.39, -0.82, 0.62, 0.12), 0.2, 0.29, flat);
  p.slab('blue', 'z', oct(0.34, -0.77, 0.57, 0.1), 0.2, 0.33, { bev: 0.03, line: false });
  wall(p, [0, -0.1, 0.33]).lamp('amber', 0, 0, 0.2, 0.88, 0.05);
  wall(p, [0, 0, 0.06], 180).panel('steelDark', 0, -0.1, 0.66, 1.3, 0.03);
}

function buildLeg(k, s) {
  const th = part('thigh' + k), sh = part('shin' + k), fo = part('foot' + k, [0, ANKLE, 0]);
  th.slab('blue', 'x', [[-0.36, 0.04], [-0.2, 0.2], [0.24, 0.2], [0.42, 0], [0.38, -0.54], [0.2, -0.64], [-0.26, -0.64], [-0.4, -0.46]], -0.27, 0.27, { bev: 0.07 });
  // Knee, with the amber piston in front.
  sh.tube('joint', [0, 0, 0], 0.2, 0.4, 'x', { sides: 8 });
  sh.box('steelDark', [0, -0.04, 0.24], [0.26, 0.36, 0.14], { bev: 0.03 });
  wall(sh, [0, 0, 0.31]).lamp('amber', 0, 0, 0.14, 0.24, 0);
  // Shin: blue sides and calf, light plate in front.
  sh.slab('blue', 'x', [[-0.3, -0.14], [0.26, -0.14], [0.36, -0.34], [0.24, -0.86], [-0.16, -0.86], [-0.32, -0.6]], -0.33, 0.33, { bev: 0.07 });
  sh.slab('steelLight', 'x', [[0.24, -0.12], [0.42, -0.18], [0.44, -0.4], [0.34, -0.86], [0.18, -0.86]], -0.23, 0.23, { bev: 0.05 });
  sh.box('blue', [0, -0.36, -0.38], [0.5, 0.46, 0.3], { bev: 0.08 });
  sh.box('joint', [0, -0.96, -0.02], [0.32, 0.4, 0.34], { bev: 0.03 });
  sh.box('steelDark', [0, -0.88, -0.27], [0.26, 0.42, 0.18], { bev: 0.03 });
  wall(sh, [0, -0.88, -0.36], 180).lamp('amber', 0, 0, 0.14, 0.24, 0);
  // Foot: dark sole in two halves, light toe cap, heel block and ankle caps.
  fo.box('steelDark', [0, 0.17, 0.52], [1.2, 0.34, 0.94], { bev: 0.05 });
  fo.box('steelDark', [0, 0.17, -0.42], [1.14, 0.34, 0.8], { bev: 0.05 });
  fo.slab('steelLight', 'x', [[0.12, 0.3], [0.12, 0.64], [0.4, 0.62], [0.78, 0.46], [0.88, 0.3]], -0.4, 0.4, { bev: 0.07 });
  fo.box('steel', [0, 0.42, -0.36], [0.86, 0.3, 0.6], { bev: 0.07 });
  fo.tube('steelLight', [0, 0.52, -0.1], 0.17, 0.98, 'x', { sides: 8 });
}

buildTorso();
buildAntenna();
buildHead();
buildHips();
buildShield();
for (const [k, s] of SIDES) { buildArm(k, s); buildLeg(k, s); }
BOOMS.forEach((_, i) => addExplosion(part('boom' + i), 1.3));
addExplosion(part('spark'), 1.1);

// ---------------------------------------------------------------------------
// Clips. Looping ones end on their first pose; the others start and end at rest, except death.
// ---------------------------------------------------------------------------
const TAU = Math.PI * 2;
const moved = (o, move, turn = [0, 0, 0]) => ({ p: add(o.p, move), q: qmul(euler(turn), o.q) });
// Shield arm from rest (k = 0) to the shield held up in front of the right side (k = 1), clear of the shoulder pad.
const guard = k => ({ hand: moved(restFist(-1), mul([-0.05, 0.35, 0.65], k)), elbow: lerp(restElbow(-1), [-1.1, 0, -1], k) });
const standing = () => ({ L: restFoot(1), R: restFoot(-1) });

// Heavy step: heel up as the foot leaves the ground, toes up before it lands. STEP: half a stride; one full cycle covers 4 * STEP.
const STEP = 0.72;
function marchFoot(s, ph) {
  const foot = walkFoot({ p: [0, 0, 0], q: ID }, ph, { x: s * 0.76, step: STEP, lift: 0.38, pitch: 0 }), k = Math.max(0, ph % 1 - 0.5) * 2;
  const tip = 20 * Math.sin(k * TAU), a = Math.abs(tip) * Math.PI / 180;
  foot.p[1] += ANKLE * Math.cos(a) + (tip > 0 ? 1 : 0.84) * Math.sin(a);           // the toe or heel that tips down stays above the ground
  return { p: foot.p, q: euler([tip, s * 5, 0]) };
}

// Left punch, torso turned with it. Keys in model space: the fist, the hips' offset, the torso's pitch and yaw.
const HIT = 0.5, arc = (t, a, b) => (t <= a || t >= b ? 0 : Math.sin((t - a) / (b - a) * Math.PI));   // arc: a hop from a to b
const PUNCH = {
  fist: [[0, [1.48, 2.08, 0.42]], [0.32, [1.75, 3.2, -1.15]], [0.38, [1.75, 3.2, -1.15]], [HIT, [0.62, 3.1, 2.72], 'fall'], [0.6, [0.62, 3.05, 2.78]], [0.78, [1.35, 2.5, 1.0]], [1, [1.48, 2.08, 0.42]]],
  hips: [[0, [0, 0, 0]], [0.32, [0, -0.3, -0.35]], [0.38, [0, -0.3, -0.35]], [HIT, [0, -0.36, 0.62], 'fall'], [0.6, [0, -0.38, 0.66]], [0.84, [0, -0.12, 0.1]], [1, [0, 0, 0]]],
  pitch: [[0, 0], [0.32, -10], [0.38, -10], [HIT, 16, 'fall'], [0.6, 17], [0.84, 4], [1, 0]],
  yaw: [[0, 0], [0.32, 42], [0.38, 42], [HIT, -48, 'fall'], [0.6, -50], [0.84, -8], [1, 0]],
};

// How it falls (see collapse in mech-kit.mjs); its weapon is the shield, which comes off the arm and lands on its back.
const SHIELD_REST = (() => {
  const s = mech.world(solve(REST)).shield;
  return { p: sub(s.p, TORSO), q: s.q };
})();
const FALL = {
  hips: HIPS, torso: TORSO, hip, leg: THIGH + SHIN, shoulder, arm: UPPER + FORE, foot: restFoot,
  hands: { L: restFist(1), R: restFist(-1) }, weapon: SHIELD_REST,
  dropped: { p: [-2.55, 0.05, 0.6], q: euler([-90, 18, 0]) },
  toes: 0.68, knees: [1.13, -0.35], ankle: [0.84, 0.44, -1.0],
  prone: [0.89, 0.3], heel: [0.84, 0.51, -1.5], palms: { L: [1.5, 0.2, 2.3], R: [-1.5, 0.2, 2.2] },
};

const CLIPS = {
  // Weight sinking and rising, a look to both sides, the shield coming up a little.
  idle: { time: 2, frames: 24, pose: t => {
    const w = Math.sin(t * TAU), sink = (1 - Math.cos(t * TAU)) / 2, shield = guard(0.35 * sink);
    return {
      hips: [0, -0.13 * sink, 0], lean: euler([4 * sink, 3 * w, 0]), head: euler([2 * sink, 20 * w, 0]), feet: standing(),
      hands: { L: moved(restFist(1), [0.04 * sink, 0.05 * sink, 0]), R: shield.hand }, elbow: { R: shield.elbow },
      antenna: euler([-4 * sink, 0, -11 * w]),
    };
  } },
  // March: planted feet slide back at a constant speed, the body drops on every step and rises over the standing leg.
  walking: { time: 0.9, frames: 24, pose: t => {
    const sway = Math.sin(t * TAU), stride = Math.cos(t * TAU), drop = Math.cos(t * TAU * 2);   // stride: +1 with the left foot forward
    return {
      hips: [0.07 * sway, -0.2 - 0.1 * drop, 0], pelvis: euler([0, -5 * stride, 0]),
      lean: euler([9 + 2 * drop, 9 * stride, -3 * sway]), head: euler([3, 0, 0]),
      feet: { L: marchFoot(1, t), R: marchFoot(-1, t + 0.5) },
      hands: {
        L: moved(restFist(1), [0.06, 0.14 + 0.12 * stride * stride, 0.05 - 0.6 * stride], [-10 + 40 * stride, 0, 0]),
        R: guard(1).hand,
      },
      elbow: { R: guard(1).elbow },
      antenna: euler([-16 - 13 * Math.sin(t * TAU * 2), 0, 7 * stride]),
    };
  } },
  // Winds up low with the fist behind its shoulder, then lunges into a straight left that lands at HIT.
  attack: { time: 0.8, frames: 24, pose: t => {
    const at = k => track(t, PUNCH[k]), hips = at('hips'), lean = euler([at('pitch'), at('yaw'), 0]), away = track(t, [[0, 0], [0.3, 1], [0.78, 1], [1, 0]]);
    const torsoP = add(TORSO, hips), back = qinv(lean), rest = restFist(1);
    const step = track(t, [[0, 0], [0.3, 0], [HIT - 1 / 24, 1], [0.7, 1], [0.92, 0], [1, 0]]), lift = arc(t, 0.3, HIT - 1 / 24) + 0.7 * arc(t, 0.7, 0.92);
    const L = restFoot(1);
    return {
      hips, lean, head: euler([at('pitch') * 0.4, at('yaw') * 0.25, 0]),
      feet: { L: { p: add(L.p, [-0.1 * step, 0.3 * lift, 0.95 * step]), q: L.q }, R: restFoot(-1) },
      hands: {
        L: { p: lerp(rest.p, qrot(back, sub(at('fist'), torsoP)), away), q: nlerp(rest.q, back, away) },
        R: guard(away).hand,
      },
      elbow: { L: lerp(restElbow(1), [0.8, -0.3, -0.7], away), R: guard(away).elbow },
      antenna: euler([track(t, [[0, 0], [0.32, 12], [0.4, 6], [HIT, -34], [0.62, 22], [0.76, -10], [0.88, 5], [1, 0]]), 0, 0]),
      spark: { p: [0.62, 3.1, 3.05], s: 1.1 * burst(t, HIT, 12) - 0.1 },
    };
  } },
  // Hit and staggering, the shield falls off, down on its knees, then face down. Lies still from 0.85 on.
  death: { time: 1.4, frames: 40, pose: t => {
    const { weapon, hands, frame, ...pose } = collapse(t, FALL), back = qinv(frame.q);
    const inTorso = o => ({ p: qrot(back, sub(o.p, frame.p)), q: qmul(back, o.q) });
    for (const [k] of SIDES) {                                                       // as the legs slide back: shins clear of the ground, toes down to it
      const { p, q } = pose.feet[k];
      pose.feet[k] = { p: add(p, [0, 0.14 * arc(t, 0.5, 0.62), 0]), q: qmul(euler([track(t, [[0, 0], [0.52, 0], [0.72, -18], [1, -18]]), 0, 0]), q) };
    }
    const elbow = s => lerp(restElbow(s), [s, 0.1, -0.25], smooth((t - 0.2) / 0.4));
    return {
      ...pose, hands: { L: inTorso(hands.L), R: inTorso(hands.R) }, elbow: { L: elbow(1), R: elbow(-1) }, booms: blasts(t),
      shield: t > 0.2 ? weapon : null,
      antenna: euler([track(t, [[0, 0], [0.08, 26], [0.2, -18], [0.42, 14], [0.52, 0], [0.72, -30], [0.78, 22], [0.85, 0], [1, 0]]), 0, 0]),
    };
  } },
};

mech.write({ clips: CLIPS, solve });
if (process.argv.includes('--check')) {
  const body = ['torso', 'hips', 'head', 'antenna', 'thighL', 'thighR', 'shinL', 'shinR', 'footL', 'footR'];
  mech.report({ clips: CLIPS, solve, groups: {
    armR: [['padR', 'upperArmR', 'foreArmR', 'handR'], body], armL: [['padL', 'upperArmL', 'foreArmL', 'handL'], body],
    shield: [['shield'], [...body, 'padR', 'upperArmR', 'handR']],
    legs: [['shinL', 'footL'], ['shinR', 'footR']],
  } });
}
