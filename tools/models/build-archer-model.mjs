// Builds the low-poly 3D model of the Archer Mech ("Onça Atômica"): golden jaguar with hollow ears, green visor, slim rifle.
// Usage: node tools/models/build-archer-model.mjs [--check]     (--check prints how far arms and gun sink into the body, per frame)
// Outputs:
//   - assets/models/archer.glb          (glTF 2.0: rigid node rig, clips idle / walking / attack / fly / special / death)
//   - assets/models/archer-viewer.html  (viewer.html with the model embedded; opens straight from disk)
//
// About 4.6 units tall. "L" is the mech's left (+X). Proportions are measured on the four-view reference sheet.

import {
  add, sub, mul, len, lerp, smooth, qmul, qinv, qrot, euler, nlerp, qlook, flat, mirror, addJet, addFlash, flicker, burst, addExplosion, blasts, collapse, createMech, ID, SIDES, walkFoot,
} from './mech-kit.mjs';

const MATERIALS = {
  armor:      { color: 0xfcae14 },
  armorLight: { color: 0xffd45c },
  armorDark:  { color: 0xbf7a14 },
  seam:       { color: 0x95560f },
  ring:       { color: 0x7a2c0c },
  claw:       { color: 0xdccab6 },
  joint:      { color: 0x1f1c1c },
  metal:      { color: 0x6b605d },
  metalLight: { color: 0x9b8f85 },
  metalDark:  { color: 0x433c3b },
  glowDark:   { color: 0x0d6a12, emissive: 0x064006 },
  glow:       { color: 0x35c81c, emissive: 0x22a010 },
  glowHot:    { color: 0xc4ff62, emissive: 0x9cf040 },
  outline:    { color: 0x121011, unlit: true },
};

const mech = createMech({
  name: 'archer', title: 'Onça Atômica', materials: MATERIALS,
  edges: { armor: ['armorLight', 'armorDark'], metal: ['metalLight', 'metalDark'] },
});
const { node, part } = mech;

// ---------------------------------------------------------------------------
// Rig. Joint positions are in model space at rest; geometry is stored relative to its joint.
// ---------------------------------------------------------------------------
const UPPER = 0.68, FORE = 0.69, THIGH = 0.77, SHIN = 1.11, ANKLE = 0.26, ANKLE_Z = -0.03;
const HIPS = [0, 2.15, 0.1], TORSO = [0, 2.42, 0.1], HEAD = [0, 3.5, 0.08];
const shoulder = s => [s * 0.62, 3.2, -0.05], hip = s => [s * 0.34, 2.08, 0.1], ear = s => [s * 0.395, 4.2, 0.04];
const rig = mech.rig({ UPPER, FORE, THIGH, SHIN, HIPS, TORSO, HEAD, shoulder, hip });

node('gun', 'torso');
const BLASTS = [[0.15, 3.05, 0.65], [-0.5, 3.4, 0.15], [0.05, 3.15, -0.45]];   // where it blows up when it dies
BLASTS.forEach((p, i) => node('boom' + i, 'torso', sub(p, TORSO)));
node('muzzle', 'gun', [0, 0, 1.45]);     // where shots start; holds the muzzle flash, scaled to 0 until it fires
node('charge', 'gun', [0, 0, 1.55]);     // energy ball of the special, likewise
for (const [k, s] of SIDES) {
  node('ear' + k, 'head', sub(ear(s), HEAD));
  node('jet' + k, 'torso', sub([s * 0.28, 2.92, -0.4], TORSO));    // jetpack flame
  rig.limbs(k, s);
}

// ---------------------------------------------------------------------------
// Geometry
// ---------------------------------------------------------------------------
function buildTorso() {
  const p = part('torso', TORSO);
  // Waist: dark core, steel belly plate, spine and ribs.
  p.box('joint', [0, 2.6, 0.13], [0.3, 0.5, 0.36]);
  p.box('metal', [0, 2.59, 0.34], [0.25, 0.32, 0.1], { bev: 0.025 });
  for (const y of [2.48, 2.59, 2.7]) p.box('metal', [0, y, -0.06], [0.2, 0.085, 0.08], flat);
  // Chest: rounded barrel jutting forward, with a lower lobe on each side of the waist.
  p.slab('armor', 'x', [[0.2, 3.32], [0.44, 3.27], [0.58, 3.08], [0.58, 2.93], [0.47, 2.82], [-0.18, 2.82], [-0.27, 2.95], [-0.27, 3.25], [-0.2, 3.32]], -0.42, 0.42, { bev: 0.06 });
  p.box('seam', [0, 3.225, 0.485], [0.26, 0.03, 0.02], { ...flat, rot: [-38, 0, 0] });
  // Neck.
  p.tube('joint', [0, 3.48, 0.08], 0.14, 0.4, 'y', { sides: 8 });
  for (const y of [3.4, 3.5]) p.tube('metalDark', [0, y, 0.08], 0.165, 0.05, 'y', { sides: 8, line: false });
  // Back plate with its raised centre panel.
  p.slab('armor', 'x', [[-0.22, 3.43], [-0.33, 3.42], [-0.4, 3.31], [-0.4, 3.02], [-0.34, 2.88], [-0.22, 2.84]], -0.41, 0.41, { bev: 0.045 });
  p.slab('seam', 'x', [[-0.3, 3.32], [-0.405, 3.32], [-0.405, 2.99], [-0.3, 2.99]], -0.205, 0.205, flat);
  p.slab('armor', 'x', [[-0.3, 3.3], [-0.43, 3.29], [-0.43, 3.03], [-0.3, 3.01]], -0.175, 0.175, { bev: 0.02, line: false });
  for (const y of [3.06, 3.2]) p.box('seam', [-0.1, y, -0.431], [0.045, 0.045, 0.01], flat);

  for (const [, s] of SIDES) {
    for (const y of [2.52, 2.65]) {
      p.box('metalDark', [s * 0.18, y, 0.14], [0.08, 0.075, 0.26], flat);
      p.box('metal', [s * 0.19, y, -0.03], [0.09, 0.07, 0.06], flat);
    }
    p.slab('armor', 'z', mirror([[0.41, 2.92], [0.41, 2.82], [0.33, 2.71], [0.22, 2.71], [0.14, 2.84], [0.14, 2.92]], s), 0, 0.3, { bev: 0.035, narrow: -1 });
    // Strap over the shoulder, beside the neck.
    p.box('armor', [s * 0.3, 3.37, 0.02], [0.17, 0.16, 0.46], { bev: 0.035 });
    // Chest vents: a slit, a pale muzzle-like ridge and a round port under it.
    p.box('joint', [s * 0.29, 3.18, 0.515], [0.13, 0.085, 0.03], { ...flat, rot: [-38, 0, s * 18] });
    p.box('claw', [s * 0.27, 3.06, 0.58], [0.17, 0.08, 0.03], { ...flat, rot: [0, 0, s * 22] });
    p.tube('joint', [s * 0.3, 2.95, 0.57], 0.075, 0.05, 'z', { sides: 8, line: false });
    p.tube('metal', [s * 0.3, 2.955, 0.58], 0.042, 0.05, 'z', { sides: 8, line: false });
    // Back slots and nozzles.
    for (const y of [3.17, 3.25]) p.box('joint', [s * 0.29, y, -0.4], [0.12, 0.032, 0.02], flat);
    p.box('seam', [s * 0.24, 3.0, -0.395], [0.12, 0.03, 0.02], { ...flat, rot: [0, 0, s * 45] });
    p.tube('joint', [s * 0.28, 2.92, -0.36], 0.08, 0.06, 'z', { sides: 8, line: false });
    p.tube('metal', [s * 0.28, 2.92, -0.37], 0.042, 0.06, 'z', { sides: 8, line: false });
    // Pauldron: small stepped block, with a ring bolt in front, behind and outside.
    p.tube('joint', [s * 0.48, 3.2, -0.05], 0.11, 0.24, 'x', { sides: 8 });
    p.slab('armor', 'z', mirror([[0.45, 3.45], [0.72, 3.45], [0.8, 3.35], [0.84, 3.29], [0.84, 3.09], [0.75, 3], [0.49, 3], [0.45, 3.06]], s), -0.3, 0.21, { bev: 0.045, narrow: 0.2 });
    for (const f of [-1, 1]) {
      p.tube('ring', [s * 0.62, 3.2, -0.045 + f * 0.234], 0.068, 0.02, 'z', { sides: 8, line: false });
      p.tube('armorLight', [s * 0.62, 3.2, -0.045 + f * 0.238], 0.032, 0.02, 'z', { sides: 8, line: false });
    }
    p.tube('seam', [s * 0.838, 3.19, -0.05], 0.085, 0.015, 'x', { sides: 8, line: false });
    p.tube('armor', [s * 0.84, 3.19, -0.05], 0.052, 0.02, 'x', { sides: 8, line: false });
  }
}

function buildHead() {
  const p = part('head', HEAD);
  // Dark face behind the visor.
  p.box('joint', [0, 3.83, 0.31], [0.76, 0.4, 0.44], flat);
  // Skull: lower half, and a dome narrowing toward the top.
  p.slab('armor', 'x', [[-0.28, 3.7], [-0.35, 3.83], [-0.35, 4.08], [0.21, 4.08], [0.21, 3.62], [0.1, 3.6], [-0.17, 3.66]], -0.42, 0.42, { bev: 0.06 });
  p.slab('armor', 'x', [[-0.36, 4.04], [-0.31, 4.22], [-0.17, 4.36], [0, 4.43], [0.28, 4.43], [0.42, 4.4], [0.54, 4.29], [0.6, 4.2], [0.63, 4.04]], -0.42, 0.42, { bev: 0.05, narrow: 0.42 });
  // Raised forehead and nape panels, each over a slightly larger seam plate.
  const fore = d => [[0, 4.45 + d], [0.28, 4.45 + d], [0.43, 4.42 + d], [0.555 + d, 4.3 + d], [0.62 + d, 4.19], [0.63 + d, 4.14 - d], [0, 4.14 - d]];
  p.slab('seam', 'x', fore(0), -0.19, 0.19, flat);
  p.slab('armor', 'x', fore(0.012).map(([z, y], i) => (i > 4 ? [z, 4.165] : [z, y])), -0.165, 0.165, { bev: 0.01, line: false });
  p.slab('seam', 'x', [[0, 4.44], [-0.18, 4.37], [-0.325, 4.235], [-0.372, 4.06], [0, 4.06]], -0.215, 0.215, flat);
  p.slab('armor', 'x', [[0, 4.455], [-0.185, 4.385], [-0.337, 4.24], [-0.38, 4.09], [0, 4.09]], -0.185, 0.185, { bev: 0.01, line: false });
  p.box('seam', [0, 3.85, -0.35], [0.36, 0.035, 0.015], flat);
  // Brow: a low centre block, with the sides rising toward the temples.
  p.slab('armor', 'x', [[0.2, 4.12], [0.2, 4.0], [0.56, 3.89], [0.65, 3.92], [0.66, 4.08], [0.62, 4.14]], -0.13, 0.13, { bev: 0.02, line: false });
  // Visor bridge and muzzle.
  p.box('glow', [0, 3.785, 0.53], [0.26, 0.085, 0.05], flat);
  p.slab('armor', 'x', [[0.4, 3.73], [0.6, 3.73], [0.61, 3.6], [0.54, 3.46], [0.4, 3.46]], -0.155, 0.155, { bev: 0.025 });
  p.box('glowHot', [0, 3.725, 0.58], [0.15, 0.045, 0.05], flat);

  for (const [, s] of SIDES) {
    p.slab('armor', 'z', mirror([[0.1, 3.89], [0.2, 3.91], [0.425, 4.05], [0.425, 4.12], [0.1, 4.14]], s), 0.2, 0.62, { bev: 0.025 });
    // Slanted eye, wrapping round to the side of the head.
    p.slab('glowDark', 'z', mirror([[0.09, 3.7], [0.09, 3.84], [0.385, 4], [0.385, 3.81], [0.25, 3.67], [0.13, 3.67]], s), 0.5, 0.535, flat);
    p.slab('glow', 'z', mirror([[0.1, 3.72], [0.1, 3.82], [0.36, 3.96], [0.36, 3.83], [0.245, 3.7], [0.14, 3.7]], s), 0.5, 0.548, flat);
    p.beam('glowHot', [s * 0.15, 3.755, 0.524], [s * 0.315, 3.885, 0.524], 0.06, flat);
    p.slab('glowDark', 'x', [[0.23, 3.98], [0.23, 3.82], [0.42, 3.69], [0.53, 3.74], [0.53, 3.88]], s * 0.37, s * 0.39, flat);
    p.slab('glow', 'x', [[0.27, 3.95], [0.27, 3.84], [0.42, 3.715], [0.52, 3.75], [0.52, 3.86]], s * 0.37, s * 0.396, flat);
    p.beam('glowHot', [s * 0.385, 3.9, 0.32], [s * 0.385, 3.79, 0.46], 0.05, flat);
    // Cheek guard sweeping down beside the muzzle.
    p.slab('armor', 'x', [[0.08, 3.61], [0.08, 3.86], [0.21, 3.84], [0.45, 3.7], [0.43, 3.55], [0.27, 3.53]], s * 0.23, s * 0.42, { bev: 0.03, rot: [0, 0, -s * 10] });
    // Ear disc.
    p.tube('seam', [s * 0.43, 3.9, -0.02], 0.185, 0.06, 'x', { sides: 10 });
    p.tube('armor', [s * 0.45, 3.9, -0.02], 0.155, 0.07, 'x', { sides: 10, line: false });
    p.tube('seam', [s * 0.486, 3.9, -0.02], 0.1, 0.012, 'x', { sides: 8, line: false });
    p.tube('armorDark', [s * 0.49, 3.9, -0.02], 0.068, 0.014, 'x', { sides: 8, line: false });
    // Nape seams.
    p.beam('seam', [s * 0.2, 4.05, -0.352], [s * 0.36, 3.97, -0.345], 0.03, flat);
    p.beam('seam', [s * 0.18, 3.85, -0.35], [s * 0.36, 3.77, -0.315], 0.03, flat);
  }
}

// Hollow cat ear, drawn facing +Z; its joint turns it outward. x runs toward the outside of the head.
function buildEar(k, s) {
  const p = part('ear' + k);
  const m = pts => mirror(pts, s);
  p.slab('armor', 'z', m([[0.19, 0.41], [0.07, 0.41], [-0.19, 0.17], [-0.19, -0.1], [0.04, -0.13], [0.19, 0.04]]), -0.15, 0, { bev: 0.035 });
  p.slab('joint', 'z', m([[0.15, 0.35], [0.12, 0.35], [-0.13, 0.13], [-0.13, -0.02], [0.04, -0.09], [0.15, 0.03]]), -0.02, 0.015, flat);
  // Raised rim: outside edge, slanted inside edge, base.
  p.slab('armor', 'z', m([[0.19, 0.41], [0.145, 0.41], [0.145, 0.0], [0.19, 0.04]]), -0.02, 0.055, { bev: 0.01 });
  p.slab('armor', 'z', m([[0.17, 0.41], [0.07, 0.41], [-0.19, 0.17], [-0.19, 0.1], [-0.13, 0.1]]), -0.02, 0.055, { bev: 0.01 });
  p.slab('armor', 'z', m([[-0.19, 0.12], [-0.13, 0.12], [0.02, -0.07], [0.04, -0.13], [-0.19, -0.1]]), -0.02, 0.055, { bev: 0.01 });
}

function buildArm(k, s) {
  const up = part('upperArm' + k), fo = part('foreArm' + k), ha = part('hand' + k);
  const o = -s;     // elbows bend backward, which leaves the arm bones' own +X pointing at the other side of the body
  up.tube('joint', [0, -0.35, 0], 0.085, 0.66, 'y', { sides: 8 });
  up.box('armor', [0, -0.42, 0], [0.21, 0.32, 0.24], { bev: 0.035, bot: [0.9, 0.9] });
  fo.tube('metal', [0, 0, 0], 0.095, 0.2, 'x', { sides: 8 });
  for (const f of [-1, 1]) fo.tube('metalDark', [f * 0.102, 0, 0], 0.05, 0.01, 'x', { sides: 8, line: false });
  // Gauntlet with a fin running up past the elbow.
  fo.box('armor', [0, -0.32, 0], [0.27, 0.41, 0.3], { bev: 0.04, bot: [0.86, 0.86] });
  fo.box('armor', [o * 0.15, -0.23, 0], [0.07, 0.52, 0.2], { bev: 0.025, top: [0.8, 0.5] });
  fo.tube('joint', [0, -0.56, 0], 0.08, 0.16, 'y', { sides: 8 });
  // Dark fist with a golden back plate, in the grip's axes: +Z along the barrel (or straight ahead when empty).
  ha.box('joint', [0, 0, 0], [0.19, 0.2, 0.22], { bev: 0.04 });
  ha.box('armor', [s * 0.095, 0.015, -0.01], [0.075, 0.17, 0.17], { bev: 0.025 });
  for (const y of [-0.06, 0.005, 0.07]) ha.box('metal', [-s * 0.03, y, 0.11], [0.13, 0.05, 0.05], { bev: 0.012, line: false });
  for (const z of [-0.05, 0.03]) ha.box('metal', [0, -0.1, z], [0.12, 0.04, 0.06], { bev: 0.01, line: false });
}

function buildHips() {
  const p = part('hips', HIPS);
  p.slab('armor', 'z', [[-0.26, 2.38], [0.26, 2.38], [0.24, 2.2], [0.12, 1.97], [-0.12, 1.97], [-0.24, 2.2]], -0.16, 0.36, { bev: 0.045 });
  for (const [f, z] of [[-1, -0.16], [1, 0.36]]) {
    p.slab('armor', 'z', [[-0.17, 2.36], [0.17, 2.36], [0.17, 2.2], [0.09, 1.99], [-0.09, 1.99], [-0.17, 2.2]], z - f * 0.03, z + f * 0.05, { bev: 0.02 });
  }
  for (const [, s] of SIDES) {
    // Raised hip corners, then the exposed hip joint.
    p.slab('armor', 'z', mirror([[0.16, 2.44], [0.35, 2.44], [0.35, 2.34], [0.26, 2.22], [0.16, 2.28]], s), -0.13, 0.37, { bev: 0.03 });
    p.box('metalDark', [s * 0.25, 2.1, 0.1], [0.14, 0.17, 0.42], { bev: 0.03, rot: [0, 0, s * 28] });
  }
}

function buildLeg(k, s) {
  const th = part('thigh' + k), sh = part('shin' + k), fo = part('foot' + k, [0, ANKLE, ANKLE_Z]);
  th.slab('armor', 'x', [[-0.12, 0.06], [0.1, 0.08], [0.23, -0.06], [0.22, -0.45], [0.12, -0.63], [-0.05, -0.6], [-0.17, -0.46], [-0.2, -0.1]], -0.17, 0.17, { bev: 0.045 });
  th.box('armor', [s * 0.13, 0.0, 0.02], [0.09, 0.34, 0.24], { bev: 0.03, top: [0.7, 0.5] });
  // Knee: exposed steel joint, with a pointed pad in front.
  sh.tube('joint', [0, 0, 0], 0.09, 0.3, 'x', { sides: 8 });
  for (const f of [-1, 1]) {
    sh.tube('metal', [f * 0.15, 0, 0], 0.09, 0.05, 'x', { sides: 8 });
    sh.tube('metalDark', [f * 0.177, 0, 0], 0.045, 0.01, 'x', { sides: 8, line: false });
  }
  sh.box('metal', [0, 0, -0.09], [0.12, 0.17, 0.07], { bev: 0.02 });
  sh.slab('armor', 'x', [[0.25, 0.1], [0.34, 0.07], [0.4, -0.04], [0.4, -0.2], [0.33, -0.32], [0.2, -0.3], [0.14, -0.18], [0.15, -0.02]], -0.155, 0.155, { bev: 0.04 });
  // Rounded calf over a slim shin that flares at the ankle.
  sh.slab('armor', 'x', [[-0.1, -0.13], [0.09, -0.13], [0.16, -0.24], [0.14, -0.4], [0.02, -0.57], [-0.1, -0.55], [-0.18, -0.42], [-0.18, -0.24]], -0.2, 0.2, { bev: 0.05 });
  sh.slab('armor', 'x', [[-0.02, -0.25], [0.2, -0.28], [0.22, -0.68], [0.2, -0.84], [-0.1, -0.84], [-0.1, -0.5]], -0.15, 0.15, { bev: 0.035 });
  sh.slab('armor', 'x', [[-0.08, -0.64], [0.21, -0.64], [0.33, -0.87], [0.33, -0.94], [-0.14, -0.94], [-0.15, -0.86]], -0.18, 0.18, { bev: 0.035, narrow: 0.2, line: false });
  sh.slab('armor', 'x', [[-0.13, -0.82], [0.29, -0.82], [0.33, -0.87], [0.33, -0.94], [-0.14, -0.94], [-0.15, -0.86]], -0.18, 0.18, { bev: 0.02 });
  sh.box('seam', [0, -0.37, 0.205], [0.2, 0.09, 0.02], flat);
  sh.box('seam', [0, -0.52, -0.115], [0.2, 0.03, 0.06], flat);
  sh.tube('joint', [0, -1, 0], 0.1, 0.24, 'y', { sides: 8 });
  for (const f of [-1, 1]) {
    sh.tube('metal', [f * 0.17, -SHIN + 0.02, 0], 0.085, 0.06, 'x', { sides: 8 });
    sh.tube('metalDark', [f * 0.202, -SHIN + 0.01, 0], 0.045, 0.01, 'x', { sides: 8, line: false });
  }
  // Paw: sloped instep, three toes with pale claws, separate heel.
  fo.box('joint', [0, 0.1, 0.02], [0.28, 0.16, 0.3], flat);
  fo.slab('armor', 'x', [[0.05, 0], [0.05, 0.12], [0.17, 0.3], [0.37, 0.3], [0.47, 0.2], [0.47, 0]], -0.22, 0.22, { bev: 0.035 });
  for (const x of [-0.15, 0, 0.15]) {
    fo.slab('armor', 'x', [[0.36, 0.06], [0.36, 0.19], [0.5, 0.19], [0.62, 0.14], [0.62, 0.06]], x - 0.065, x + 0.065, { bev: 0.018 });
    fo.slab('claw', 'x', [[0.4, 0], [0.4, 0.11], [0.62, 0.115], [0.69, 0.07], [0.69, 0]], x - 0.05, x + 0.05, { bev: 0.015 });
  }
  fo.slab('armor', 'x', [[-0.24, 0], [-0.24, 0.2], [-0.13, 0.21], [-0.03, 0.1], [-0.03, 0]], -0.17, 0.17, { bev: 0.03 });
}

// Barrel along +Z with its axis at the origin's height. Grips are where the fists go.
const GRIPS = { R: [0, -0.28, 0], L: [0.02, -0.16, 0.74] };
function buildGun() {
  const p = part('gun');
  // Tubular stock, slim receiver, stepped fore-end, muzzle.
  p.tube('metal', [0, 0, -0.29], 0.065, 0.38, 'z', { sides: 8 });
  p.box('metalDark', [0, 0, 0.18], [0.13, 0.18, 0.6], { bev: 0.03 });
  p.box('joint', [0, 0, 0.55], [0.1, 0.13, 0.18], flat);
  p.box('metalDark', [0, -0.01, 0.83], [0.13, 0.17, 0.48], { bev: 0.03 });
  p.box('metalLight', [0, 0.09, 0.46], [0.1, 0.06, 0.09], { bev: 0.015 });
  p.box('metalLight', [0, 0.085, 0.8], [0.08, 0.05, 0.4], { bev: 0.015 });
  p.tube('joint', [0, 0, 1.12], 0.04, 0.14, 'z', { sides: 8 });
  p.tube('metal', [0, 0, 1.31], 0.055, 0.26, 'z', { r1: 0.065, sides: 8 });
  p.tube('joint', [0, 0, 1.442], 0.035, 0.01, 'z', { sides: 8, line: false });
  // Light strips on both flanks.
  for (const s of [-1, 1]) {
    p.box('glow', [s * 0.066, 0.01, 0.2], [0.012, 0.045, 0.46], flat);
    p.box('glow', [s * 0.066, -0.01, 0.84], [0.012, 0.04, 0.38], flat);
    p.box('joint', [s * 0.066, -0.05, 0.42], [0.012, 0.05, 0.06], flat);
  }
  // Scope on two mounts, with a lit lens.
  for (const z of [0.0, 0.2]) p.box('joint', [0, 0.13, z], [0.05, 0.1, 0.06], flat);
  p.tube('metal', [0, 0.21, 0.1], 0.075, 0.42, 'z', { sides: 8 });
  p.tube('glow', [0, 0.21, 0.34], 0.065, 0.07, 'z', { sides: 8 });
  p.tube('glowHot', [0, 0.21, 0.378], 0.035, 0.01, 'z', { sides: 8, line: false });
  // Pistol grip, and the energy orb hanging under the receiver.
  p.box('joint', [0, -0.21, 0], [0.07, 0.32, 0.1], flat);
  p.box('joint', [0, -0.12, 0.47], [0.05, 0.12, 0.08], flat);
  p.tube('glow', [0, -0.2, 0.475], 0.095, 0.07, 'y', { r1: 0.05, sides: 8, line: false });
  p.tube('glow', [0, -0.265, 0.475], 0.095, 0.06, 'y', { sides: 8 });
  p.tube('glowDark', [0, -0.33, 0.475], 0.05, 0.07, 'y', { r1: 0.095, sides: 8, line: false });
  p.box('glowHot', [0, -0.255, 0.475], [0.14, 0.09, 0.14], { bev: 0.02, line: false, rot: [0, 45, 0] });
}

buildHips();
buildTorso();
buildHead();
buildGun();
addFlash(part('muzzle'), 0.75);
BLASTS.forEach((_, i) => addExplosion(part('boom' + i)));
for (const rot of [[0, 0, 0], [45, 0, 45], [0, 45, 45]]) {
  part('charge').box('glow', [0, 0, 0], [0.26, 0.26, 0.26], { ...flat, rot });
  part('charge').box('glowHot', [0, 0, 0], [0.09, 0.09, 0.5], { ...flat, rot: [rot[0] * 2, rot[1] * 2, 0] });
}
for (const [k, s] of SIDES) { buildEar(k, s); buildArm(k, s); buildLeg(k, s); addJet(part('jet' + k), [0, -0.5, -0.87], 0.75); }

// ---------------------------------------------------------------------------
// Posing. A pose is given in model space; two-bone IK turns hand and foot targets into joint rotations.
// ---------------------------------------------------------------------------
const REST_GUN = { p: sub([-0.99, 2.075, 0.373], TORSO), q: qlook([-0.361, -0.83, 0.424]) };   // relative to the torso
const REST_LEFT = { p: sub([0.88, 1.93, 0.02], TORSO), q: euler([0, -8, 4]) };                 // the free fist, likewise
const restElbow = s => [s * 0.25, -0.2, -0.95];     // the way an elbow points, relative to the torso
const restFoot = s => ({ p: [s * 0.7, ANKLE, ANKLE_Z], q: euler([0, s * 14, 0]) });

const torsoAt = (hips, pelvis = ID) => add(add(HIPS, hips), qrot(pelvis, sub(TORSO, HIPS)));

// pose: { hips: offset, lean: torso rotation, head: rotation, feet: { L, R }, elbow?: { L, R }, ears?: twitch in degrees,
//         gun?: { p, q } (else the rest hold), left?: { p, q } of the left fist (else hanging, moved by swing),
//         pelvis?: hips rotation, fire?: { jet, muzzle, charge, booms: [] }: sizes, 0 when missing,
//         right?: { p, q } of the right fist off the gun }
function solve(pose) {
  const out = {};
  const hipsP = add(HIPS, pose.hips);
  const hipsQ = pose.pelvis || ID, torsoQ = pose.lean;
  const torsoP = torsoAt(pose.hips, hipsQ);
  const inTorso = p => add(torsoP, qrot(torsoQ, p));
  const fire = { jet: 0, muzzle: 0, charge: 0, ...pose.fire };
  out.hips = { t: hipsP, q: hipsQ };
  out.torso = { q: qmul(qinv(hipsQ), torsoQ) };
  out.muzzle = { s: fire.muzzle };
  BLASTS.forEach((_, i) => { out['boom' + i] = { s: fire.booms?.[i] || 0 }; });
  out.charge = { s: fire.charge };
  out.head = { q: qmul(qinv(torsoQ), pose.head) };
  const gun = pose.gun || { p: inTorso(REST_GUN.p), q: qmul(torsoQ, REST_GUN.q) };
  out.gun = { t: qrot(qinv(torsoQ), sub(gun.p, torsoP)), q: qmul(qinv(torsoQ), gun.q) };
  const hands = {
    R: pose.right || { p: add(gun.p, qrot(gun.q, GRIPS.R)), q: gun.q },
    L: pose.left || { p: inTorso(add(REST_LEFT.p, pose.swing || [0, 0, 0])), q: qmul(torsoQ, REST_LEFT.q) },
  };
  for (const [k, s] of SIDES) {
    out['ear' + k] = { q: euler([0, s * (46 + (pose.ears || 0)), 0]) };
    out['jet' + k] = { s: fire.jet };
    rig.arm(out, k, s, hands[k], pose.elbow?.[k] || restElbow(s), { p: torsoP, q: torsoQ });
    rig.leg(out, k, s, pose.feet[k], { p: hipsP, q: hipsQ });
  }
  return out;
}

const TAU = Math.PI * 2;
const standing = () => ({ L: restFoot(1), R: restFoot(-1) });

// Side-on stance with the rifle levelled at +Z in both hands. aim: 0 = rest, 1 = levelled; kick: recoil; drop: how far the
// knees give.
function aimed(aim, kick, drop = 0) {
  const lean = nlerp(ID, euler([4 - 5 * kick, -50, 0]), aim);
  const hips = [0, -0.07 * aim - drop, -0.05 * kick];
  const torsoP = add(TORSO, hips);
  const carry = o => ({ p: add(torsoP, qrot(lean, o.p)), q: qmul(lean, o.q) });
  const rest = carry(REST_GUN), hang = carry(REST_LEFT);
  const level = { p: [-0.67, 2.9 - drop, 0.44 - 0.1 * kick], q: euler([-5 * kick, 0, 0]) };
  const gun = { p: lerp(rest.p, level.p, aim), q: nlerp(rest.q, level.q, aim) };
  // The left hand leaves for the fore-end once the rifle comes up, stretching no further than the arm allows on the way.
  const reach = smooth((aim - 0.35) / 0.65), from = add(torsoP, qrot(lean, sub(shoulder(1), TORSO)));
  const way = sub(lerp(hang.p, add(gun.p, qrot(gun.q, GRIPS.L)), reach), from);
  const left = add(from, mul(way, Math.min(1, (UPPER + FORE) * 0.985 / len(way))));
  return {
    hips, lean, gun,
    left: { p: left, q: nlerp(hang.q, gun.q, reach) },
    elbow: { R: lerp(restElbow(-1), [-0.72, -0.85, -0.35], aim), L: lerp(restElbow(1), [0.91, -0.16, -0.59], aim) },
    head: euler([2 * aim, 0, 0]),
    feet: standing(),
  };
}

// How it falls (see collapse in mech-kit.mjs).
const FALL = {
  hips: HIPS, torso: TORSO, hip, leg: THIGH + SHIN, shoulder, arm: UPPER + FORE, foot: restFoot,
  hands: { L: REST_LEFT, R: { p: add(REST_GUN.p, qrot(REST_GUN.q, GRIPS.R)), q: REST_GUN.q } }, weapon: REST_GUN,
  dropped: { p: [-1.5, 0.1, 0.6], q: qmul(qlook([-0.2, 0, 1]), euler([0, 0, 90])) },
  clear: [-0.4, 0.25, 0.3], toes: 0.52, knees: [1.16, -0.35], ankle: [0.5, 0.34, -1.05],
  prone: [0.58, 0.35], heel: [0.5, 0.32, -2], palms: { L: [0.95, 0.13, 2.3], R: [-0.9, 0.13, 2.15] },
};

// Clip names match the game's sheet animations. Looping clips end on their first pose.
const CLIPS = {
  idle: { time: 2, frames: 24, pose: t => ({
    hips: [0, -0.02 + 0.02 * Math.cos(t * TAU), 0],
    lean: euler([1.2 * Math.sin(t * TAU), 0, 0]),
    head: euler([0, 6 * Math.sin(t * TAU), 0]),
    ears: 10 * Math.max(0, Math.sin(t * TAU * 2)) * (t < 0.5 ? 1 : 0),
    feet: standing(),
  }) },
  walking: { time: 0.9, frames: 24, pose: t => {
    const foot = (s, ph) => walkFoot(restFoot(s), ph, { x: s * 0.5, step: 0.5, lift: 0.32, pitch: 18 });
    const sway = Math.sin(t * TAU), stride = Math.cos(t * TAU);     // stride: +1 when the left foot is forward
    return {
      hips: [0.04 * sway, -0.13 + 0.045 * Math.cos(t * TAU * 2 + Math.PI), 0],
      lean: euler([5, 8 * stride, -2 * sway]),
      head: euler([2, 0, 0]),
      swing: [0.02, 0.07 + 0.1 * stride * stride, -0.3 * stride + 0.06],                  // the free arm swings against the left leg
      feet: { L: foot(1, t), R: foot(-1, t + 0.5) },
    };
  } },
  // Turns side-on, brings the left hand under the fore-end, levels the rifle, fires at frame 10 of 24 and settles back.
  attack: { time: 0.8, frames: 24, pose: t => {
    const aim = smooth(t / 0.32) * (1 - smooth((t - 0.68) / 0.32));
    return { ...aimed(aim, burst(t, 10 / 24, 16) * aim), fire: { muzzle: burst(t, 10 / 24, 16) } };
  } },
  // Jetpack flight: body pitched forward, legs trailing, rifle swept back beside the right leg.
  fly: { time: 0.8, frames: 24, pose: t => {
    const w = Math.sin(t * TAU), v = Math.cos(t * TAU);
    const trail = (s, y, z, pitch) => ({ p: [s * 0.42, y + 0.03 * w, z], q: euler([pitch, s * 8, 0]) });
    const hips = [0, 0.42 + 0.04 * w, 0], pelvis = euler([20, 0, 0]), lean = euler([28 + 1.5 * v, 0, 2 * w]);
    return {
      hips, pelvis, lean,
      head: euler([4, 0, 0]),
      ears: -14 + 4 * v,
      gun: { p: add(torsoAt(hips, pelvis), qrot(lean, sub([-0.98, 2.2 + 0.02 * v, -0.12], TORSO))), q: qmul(lean, qlook([-0.36, -0.75, 0.1])) },
      swing: [0.08, 0.1 - 0.02 * v, -0.18],
      feet: { L: trail(1, 1.08, -0.8, 50), R: trail(-1, 0.92, -0.64, 40) },
      fire: { jet: flicker(t) },
    };
  } },
  // Overload: charges a ball of energy at the muzzle, then lets go two quick shots and a heavy one.
  special: { time: 1.2, frames: 36, pose: t => {
    const aim = smooth(t / 0.22) * (1 - smooth((t - 0.8) / 0.2));
    const shots = 0.7 * (burst(t, 16 / 36, 26) + burst(t, 19 / 36, 26)), heavy = burst(t, 23 / 36, 12);
    const charge = t < 16 / 36 - 1e-6 ? smooth((t - 0.14) / 0.28) * (1 + 0.15 * Math.sin(t * TAU * 9)) : 0;
    return { ...aimed(aim, (shots * 0.6 + heavy * 1.6) * aim, 0.03 * aim), fire: { charge, muzzle: shots + 1.35 * heavy } };
  } },
  // Hit and staggering, down on its knees, then face down beside its rifle. Ends lying there, ears flat.
  death: { time: 2, frames: 40, pose: t => {
    const { weapon, hands, ...pose } = collapse(t, FALL);
    const elbow = s => lerp(restElbow(s), [s, 0.1, -0.25], smooth(t / 0.6));
    return { ...pose, gun: weapon, left: hands.L, right: hands.R, ears: 30 * smooth(t / 0.3), elbow: { L: elbow(1), R: elbow(-1) }, fire: { booms: blasts(t) } };
  } },
};

mech.write({ clips: CLIPS, solve });
if (process.argv.includes('--check')) {
  const body = ['torso', 'hips', 'thighL', 'thighR'];
  const skip = (joint, c) => joint === 'torso' && Math.abs(c[0]) > 0.45;   // the arms hang inside the pauldrons
  mech.report({ clips: CLIPS, solve, groups: {
    armR: [['foreArmR', 'handR'], body, { skip }], armL: [['foreArmL', 'handL'], body, { skip }],
    gun: [['gun'], [...body, 'head', 'shinR', 'footR']], stock: [['gun'], ['upperArmR', 'foreArmR']],
  } });
}
