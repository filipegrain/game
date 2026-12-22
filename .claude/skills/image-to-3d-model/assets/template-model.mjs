// Builds the low-poly 3D model of __TITLE__.
// Usage: node tools/models/build-__ID__-model.mjs [--check]     (--check prints how far arms and weapon sink into the body,
//                                                                and the lowest point, per frame)
// Outputs:
//   - assets/models/__ID__.glb          (glTF 2.0: rigid node rig, clips idle / walking / attack / death)
//   - assets/models/__ID__-viewer.html  (viewer.html with the model embedded; opens straight from disk)
//
// "L" is the character's left (+X). Proportions are measured on the reference image.

import {
  add, sub, lerp, smooth, qmul, qinv, qrot, euler, nlerp, qlook, flat, mirror, track, collapse, createMech, ID, SIDES, walkFoot,
} from './mech-kit.mjs';

// Colours sampled from the reference. `edges` gives a material a lighter top and a darker underside on its bevels.
const MATERIALS = {
  main:      { color: 0x6f8fae },
  mainLight: { color: 0xa9c4dc },
  mainDark:  { color: 0x3f5468 },
  second:    { color: 0x8a6f5a },
  joint:     { color: 0x24222a },
  metal:     { color: 0x8c8a8f },
  glow:      { color: 0xffc23a, emissive: 0xd88a10 },
  outline:   { color: 0x141218, unlit: true },
};

const mech = createMech({ name: '__ID__', title: '__TITLE__', materials: MATERIALS, edges: { main: ['mainLight', 'mainDark'] } });
const { node, part } = mech;

// ---------------------------------------------------------------------------
// Rig. Joint positions are in model space at rest; geometry is stored relative to its joint.
// Keep |hip - ankle| a little under THIGH + SHIN: the bend that is left is what the idle and the walk move in.
// ---------------------------------------------------------------------------
const UPPER = 0.7, FORE = 0.7, THIGH = 0.85, SHIN = 0.97, ANKLE = 0.24, ANKLE_Z = -0.04;
const HIPS = [0, 2.1, 0], TORSO = [0, 2.4, 0], HEAD = [0, 3.55, 0.04];
const shoulder = s => [s * 0.76, 3.22, 0], hip = s => [s * 0.3, 2.02, 0];
const rig = mech.rig({ UPPER, FORE, THIGH, SHIN, HIPS, TORSO, HEAD, shoulder, hip });

node('weapon', 'torso');
for (const [k, s] of SIDES) {
  rig.limbs(k, s);
}

// ---------------------------------------------------------------------------
// Geometry: plain blocks to be replaced by the character's own shapes. Torso, head and hips are drawn in model space
// (part's second argument); limbs hang down their own -Y from the joint.
// ---------------------------------------------------------------------------
function buildBody() {
  const t = part('torso', TORSO), h = part('hips', HIPS), d = part('head', HEAD);
  t.box('joint', [0, 2.52, 0], [0.5, 0.34, 0.4]);
  t.slab('main', 'z', [[-0.42, 2.62], [0.42, 2.62], [0.6, 3.1], [0.5, 3.42], [-0.5, 3.42], [-0.6, 3.1]], -0.3, 0.36, { bev: 0.06 });
  t.tube('joint', [0, 3.5, 0.02], 0.15, 0.2, 'y');
  h.slab('main', 'z', [[-0.4, 2.36], [0.4, 2.36], [0.36, 2.1], [0.13, 1.9], [-0.13, 1.9], [-0.36, 2.1]], -0.22, 0.24);
  d.slab('main', 'x', [[-0.36, 3.75], [-0.3, 4.3], [-0.1, 4.46], [0.22, 4.44], [0.38, 4.28], [0.4, 3.8], [0.3, 3.6], [-0.2, 3.6]], -0.36, 0.36, { bev: 0.07 });
  for (const s of [-1, 1]) d.box('glow', [s * 0.16, 4.05, 0.4], [0.16, 0.1, 0.04], flat);
}

function buildArm(k, s) {
  const u = part('upperArm' + k), f = part('foreArm' + k), h = part('hand' + k);
  u.slab('main', 'z', mirror([[-0.14, 0.22], [0.2, 0.2], [0.3, 0], [0.26, -0.24], [-0.1, -0.24]], s), -0.24, 0.24, { bev: 0.05 });
  u.box('second', [s * 0.04, -0.42, 0], [0.24, 0.42, 0.26]);
  f.tube('joint', [s * 0.02, 0, 0], 0.13, 0.28, 'x', { sides: 8 });
  f.box('main', [s * 0.03, -0.36, 0], [0.32, 0.5, 0.34], { bot: [0.85, 0.85] });
  h.box('joint', [0, 0, 0], [0.2, 0.22, 0.24], { bev: 0.04 });
}

function buildLeg(k, s) {
  const th = part('thigh' + k), sh = part('shin' + k), fo = part('foot' + k, [0, ANKLE, ANKLE_Z]);
  th.box('main', [s * 0.03, -0.4, 0], [0.42, 0.74, 0.46], { bot: [0.8, 0.85] });
  sh.tube('joint', [0, 0, 0], 0.15, 0.34, 'x', { sides: 8 });
  sh.box('main', [0, -0.03, 0.14], [0.3, 0.28, 0.16], { bev: 0.04 });
  sh.box('main', [0, -0.52, 0], [0.4, 0.68, 0.44], { top: [0.8, 0.8] });
  sh.tube('joint', [0, -SHIN + 0.04, 0], 0.13, 0.24, 'y', { sides: 8 });
  fo.slab('second', 'x', [[-0.26, 0], [-0.26, 0.16], [-0.1, 0.27], [0.12, 0.27], [0.46, 0.14], [0.46, 0]], -0.2, 0.2);
}

// The weapon points along +Z with the right fist at its origin.
function buildWeapon() {
  const p = part('weapon');
  p.tube('second', [0, 0, 0.05], 0.05, 0.7, 'z', { sides: 8 });
  p.box('metal', [0, 0, 0.95], [0.14, 0.14, 1.2], { bev: 0.04 });
}

buildBody();
buildWeapon();
for (const [k, s] of SIDES) { buildArm(k, s); buildLeg(k, s); }

// ---------------------------------------------------------------------------
// Posing. A pose is given in model space; two-bone IK turns hand and foot targets into joint rotations.
// ---------------------------------------------------------------------------
const REST_WEAPON = { p: sub([-1.0, 2.02, 0.22], TORSO), q: qlook([-0.3, -0.62, 0.72]) };   // relative to the torso
const REST_FIST = { p: sub([1.0, 1.98, 0.1], TORSO), q: euler([-8, 0, 0]) };                // the free left fist, likewise
const restElbow = s => [s * 0.3, 0, -1];                                                    // the way an elbow points, likewise
const restFoot = s => ({ p: [s * 0.5, ANKLE, ANKLE_Z], q: euler([0, s * 10, 0]) });
const standing = () => ({ L: restFoot(1), R: restFoot(-1) });

// pose: { hips: offset, lean: torso rotation, head: rotation, feet: { L, R: { p, q } } } and optionally pelvis: hips rotation,
// weapon: { p, q }, hands: { L, R: { p, q } } (R defaults to the weapon's grip), swing: offset of the free fist, elbow: { L, R }.
// Everything is in model space except swing and elbow, which are relative to the torso.
function solve(pose) {
  const { pelvis = ID, lean, hands = {} } = pose, out = {};
  const hipsP = add(HIPS, pose.hips), torsoP = add(hipsP, qrot(pelvis, sub(TORSO, HIPS)));
  const inTorso = o => ({ p: add(torsoP, qrot(lean, o.p)), q: qmul(lean, o.q) });
  out.hips = { t: hipsP, q: pelvis };
  out.torso = { q: qmul(qinv(pelvis), lean) };
  out.head = { q: qmul(qinv(lean), pose.head) };
  const weapon = pose.weapon || inTorso(REST_WEAPON);
  out.weapon = { t: qrot(qinv(lean), sub(weapon.p, torsoP)), q: qmul(qinv(lean), weapon.q) };
  const fists = { R: hands.R || weapon, L: hands.L || inTorso({ p: add(REST_FIST.p, pose.swing || [0, 0, 0]), q: REST_FIST.q }) };
  for (const [k, s] of SIDES) {
    rig.arm(out, k, s, fists[k], pose.elbow?.[k] || restElbow(s), { p: torsoP, q: lean });
    rig.leg(out, k, s, pose.feet[k], { p: hipsP, q: pelvis });
  }
  return out;
}

const TAU = Math.PI * 2;

// How it falls (see collapse in mech-kit.mjs).
const FALL = {
  hips: HIPS, torso: TORSO, hip, leg: THIGH + SHIN, shoulder, arm: UPPER + FORE, foot: restFoot,
  hands: { L: REST_FIST, R: REST_WEAPON }, weapon: REST_WEAPON,
  dropped: { p: [-1.6, 0.1, 0.5], q: qlook([-0.2, 0, 1]) },
  clear: [-0.15, 0.1, 0.15], toes: 0.52, knees: [1.14, -0.35], ankle: [0.45, 0.34, -1.0],
  prone: [0.5, 0.35], heel: [0.45, 0.34, -1.9], palms: { L: [1.05, 0.14, 2.3], R: [-1.0, 0.14, 2.15] },
};

// Looping clips end on their first pose.
const CLIPS = {
  idle: { time: 2, frames: 24, pose: t => ({
    hips: [0, -0.02 + 0.02 * Math.cos(t * TAU), 0],
    lean: euler([1.2 * Math.sin(t * TAU), 0, 0]),
    head: euler([0, 6 * Math.sin(t * TAU), 0]),
    feet: standing(),
  }) },
  walking: { time: 0.9, frames: 24, pose: t => {
    const foot = (s, ph) => walkFoot(restFoot(s), ph, { x: s * 0.38, step: 0.46, lift: 0.3, pitch: 18 });
    const sway = Math.sin(t * TAU), stride = Math.cos(t * TAU);               // stride: +1 when the left foot is forward
    return {
      hips: [0.04 * sway, -0.12 + 0.045 * Math.cos(t * TAU * 2 + Math.PI), 0],
      lean: euler([5, 8 * stride, -2 * sway]),
      head: euler([2, 0, 0]),
      swing: [0.04, 0.08 * stride * stride, -0.3 * stride],                   // the free arm swings against the left leg
      feet: { L: foot(1, t), R: foot(-1, t + 0.5) },
    };
  } },
  // One-handed strike: raised by 35% of the clip, lands at 50%, then settles back.
  attack: { time: 0.8, frames: 24, pose: t => {
    const turn = track(t, [[0, 0], [0.35, -30], [0.5, 24], [0.66, 28], [1, 0]]), away = track(t, [[0, 0], [0.3, 1], [0.7, 1], [1, 0]]);
    const lean = euler([track(t, [[0, 0], [0.35, -6], [0.5, 12], [0.66, 12], [1, 0]]), turn, 0]), hips = [0, -0.08 * away, 0];
    const torsoP = add(TORSO, hips), rest = { p: add(torsoP, qrot(lean, REST_WEAPON.p)), q: qmul(lean, REST_WEAPON.q) };
    const p = track(t, [[0, [-0.95, 3.35, 0.35]], [0.35, [-0.95, 3.55, 0.2]], [0.5, [-0.3, 2.65, 1.15]], [0.66, [-0.2, 2.45, 1.1]], [1, [-0.6, 2.2, 0.8]]]);
    const dir = track(t, [[0, [-0.2, 0.9, 0.3]], [0.35, [-0.1, 0.9, -0.3]], [0.5, [0.15, 0.1, 1]], [0.66, [0.3, -0.35, 1]], [1, [0, -0.4, 1]]]);
    return {
      hips, lean, head: euler([2 * away, 0, 0]), feet: standing(),
      weapon: { p: lerp(rest.p, p, away), q: nlerp(rest.q, qlook(dir), away) },
      elbow: { R: lerp(restElbow(-1), [-0.8, -0.5, -0.4], away) },
    };
  } },
  // Hit and staggering, down on its knees, then face down beside its weapon. Ends lying there.
  death: { time: 2, frames: 40, pose: t => {
    const elbow = s => lerp(restElbow(s), [s, 0.1, -0.25], smooth(t / 0.6));
    return { ...collapse(t, FALL), elbow: { L: elbow(1), R: elbow(-1) } };
  } },
};

mech.write({ clips: CLIPS, solve });
if (process.argv.includes('--check')) {
  const body = ['torso', 'hips', 'thighL', 'thighR'];
  const skip = (joint, c) => joint === 'torso' && Math.abs(c[0]) > 0.45;   // leave out what the arms are attached to
  mech.report({ clips: CLIPS, solve, groups: {
    armR: [['foreArmR', 'handR'], body, { skip }], armL: [['foreArmL', 'handL'], body, { skip }],
    weapon: [['weapon'], [...body, 'head', 'shinR', 'footR']],
  } });
}
