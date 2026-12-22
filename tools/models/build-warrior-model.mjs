// Builds the low-poly 3D model of the Warrior Mech ("Cangaceiro de Ferro"): blue armor, visor, chest reactor, hot sword.
// Usage: node tools/models/build-warrior-model.mjs [--check]     (--check prints how far arms and sword sink into the body, per frame)
// Outputs:
//   - assets/models/warrior.glb          (glTF 2.0: rigid node rig, clips idle / walking / attack / attack2 / fly / death)
//   - assets/models/warrior-viewer.html  (viewer.html with the model embedded; opens straight from disk)
//
// About 4.4 units tall. "L" is the mech's left (+X). Proportions are measured on the four-view reference sheet.

import {
  add, sub, cross, norm, lerp, smooth, qmul, qinv, qrot, qbasis, euler, nlerp, qlook, flat, mirror, addJet, flicker, addExplosion, blasts, collapse, createMech, SIDES, walkFoot,
} from './mech-kit.mjs';

const MATERIALS = {
  armor:      { color: 0x5684c0 },
  armorLight: { color: 0x94c0ea },
  armorDark:  { color: 0x324572 },
  joint:      { color: 0x1c1a1f },
  metal:      { color: 0x7a685e },
  metalLight: { color: 0xa88f80 },
  metalDark:  { color: 0x463c3a },
  ember:      { color: 0xa62406, emissive: 0x7a1602 },
  glow:       { color: 0xff7d0a, emissive: 0xff6400 },
  glowHot:    { color: 0xffe04a, emissive: 0xffc62a },
  plasma:     { color: 0xfffbe6, emissive: 0xfff3c4 },   // white-hot heart of the slash
  outline:    { color: 0x121116, unlit: true },
};

const mech = createMech({
  name: 'warrior', title: 'Cangaceiro de Ferro', materials: MATERIALS,
  edges: { armor: ['armorLight', 'armorDark'], metal: ['metalLight', 'metalDark'] },
});
const { node, part } = mech;

// ---------------------------------------------------------------------------
// Rig. Joint positions are in model space at rest; geometry is stored relative to its joint.
// ---------------------------------------------------------------------------
const UPPER = 0.72, FORE = 0.8, THIGH = 0.68, SHIN = 1.05, ANKLE = 0.29, ANKLE_Z = -0.09;
const HIPS = [0, 2.05, 0.1], TORSO = [0, 2.42, 0.15], HEAD = [0, 3.5, 0.25];
const shoulder = s => [s * 0.88, 3.25, -0.06], hip = s => [s * 0.37, 1.95, 0.1];
const rig = mech.rig({ UPPER, FORE, THIGH, SHIN, HIPS, TORSO, HEAD, shoulder, hip });
const TIP = 2.04;   // blade tip along the sword's +Z

node('sword', 'torso');
const BLASTS = [[0.25, 2.95, 0.9], [-0.75, 3.55, 0.2], [0.1, 3.2, -0.62]];   // where it blows up when it dies
BLASTS.forEach((p, i) => node('boom' + i, 'torso', sub(p, TORSO)));
node('swordTip', 'sword', [0, 0, TIP]);     // empty: for trails and sparks
const TRAILS = 8;                           // slash trails, one per drawn frame of both cuts (see TRAIL), scaled to 0 until theirs
for (let i = 0; i < TRAILS; i++) node('trail' + i, 'warrior');
for (const [k, s] of SIDES) {
  node('jet' + k, 'torso', sub([s * 0.44, 2.86, -0.54], TORSO));   // exhaust flame, scaled to 0 until it flies
  rig.limbs(k, s);
}

// ---------------------------------------------------------------------------
// Geometry
// ---------------------------------------------------------------------------
function buildTorso() {
  const p = part('torso', TORSO);
  // Waist: dark core, metal belly plates in front, slanted struts at the sides.
  p.box('joint', [0, 2.5, 0.16], [0.5, 0.4, 0.56]);
  p.box('metal', [0, 2.42, 0.47], [0.3, 0.13, 0.14], { bev: 0.02 });
  p.box('metal', [0, 2.55, 0.47], [0.24, 0.05, 0.1], flat);
  // Chest: deep barrel jutting forward, tapering to a belly keel.
  p.slab('armor', 'x', [[0.8, 3.14], [0.71, 3.26], [0.58, 3.32], [0.3, 3.35], [-0.3, 3.35], [-0.3, 2.84], [-0.1, 2.72], [0.73, 2.72], [0.8, 2.79]], -0.53, 0.53, { bev: 0.05 });
  p.slab('armor', 'z', [[-0.4, 2.8], [0.4, 2.8], [0.24, 2.58], [-0.24, 2.58]], -0.1, 0.76, { bev: 0.04 });
  // Reactor: glowing disc in a dark red ring.
  p.tube('ember', [0, 2.93, 0.82], 0.205, 0.08, 'z', { sides: 12 });
  p.tube('glow', [0, 2.93, 0.845], 0.16, 0.08, 'z', { sides: 12, line: false });
  p.tube('glowHot', [0, 2.93, 0.86], 0.1, 0.08, 'z', { sides: 12, line: false });
  // Neck: dark well with metal rings, closed behind by the armor collar.
  p.box('joint', [0, 3.35, 0.2], [0.62, 0.08, 0.7], flat);
  p.tube('joint', [0, 3.5, 0.2], 0.2, 0.36, 'y');
  p.box('metal', [0, 3.385, 0.5], [0.32, 0.07, 0.1], { bev: 0.015 });
  p.box('metalDark', [0, 3.6, 0], [0.34, 0.05, 0.1], flat);
  p.box('armor', [0, 3.44, -0.24], [0.74, 0.34, 0.2], { bev: 0.05, top: [0.8, 0.9] });

  for (const [, s] of SIDES) {
    p.beam('metal', [s * 0.33, 2.66, 0.36], [s * 0.21, 2.4, 0.4], 0.09);
    p.beam('metal', [s * 0.3, 2.66, 0.02], [s * 0.22, 2.4, 0.02], 0.1);
    // Flank: a darker plate wider than the chest, notched toward the belly.
    p.slab('armor', 'z', mirror([[0.42, 3.14], [0.54, 3.14], [0.6, 2.94], [0.6, 2.76], [0.46, 2.62], [0.36, 2.62], [0.34, 2.8]], s), 0.0, 0.66, { bev: 0.04 });
    for (const [x, y, w, h] of [[0.42, 2.86, 0.09, 0.03], [0.38, 2.835, 0.03, 0.05], [0.455, 2.835, 0.03, 0.05]]) p.box('armorDark', [s * x, y, 0.802], [w, h, 0.012], flat);
    // Lit crease across each breast.
    p.box('armorLight', [s * 0.425, 3.115, 0.8], [0.045, 0.13, 0.012], { ...flat, rot: [0, 0, -s * 40] });
    p.box('armorLight', [s * 0.32, 3.075, 0.8], [0.16, 0.035, 0.012], flat);
    // Collar tower with its rivet.
    p.box('armor', [s * 0.385, 3.41, 0.14], [0.19, 0.26, 0.62], { bev: 0.04 });
    p.box('joint', [s * 0.385, 3.38, 0.452], [0.13, 0.07, 0.02], flat);
    p.box('metalLight', [s * 0.385, 3.39, 0.46], [0.065, 0.04, 0.02], flat);
    // Pauldron: riveted dome, with a deeper lobe in front carrying a bolt.
    p.tube('joint', [s * 0.62, 3.26, -0.06], 0.18, 0.3, 'x');
    p.slab('armor', 'z', mirror([[0.6, 3.585], [1, 3.585], [1.11, 3.5], [1.17, 3.31], [1.17, 3.1], [0.6, 3.1]], s), -0.43, 0.3, { bev: 0.06, narrow: 0.26 });
    for (const [z0, z1, y] of [[0.08, 0.315, 2.99], [-0.445, -0.26, 3.03]]) {
      p.slab('armor', 'z', mirror([[0.6, 3.34], [0.98, 3.34], [1.0, 3.09], [0.86, y], [0.6, y]], s), z0, z1, { bev: 0.03 });
    }
    p.tube('joint', [s * 0.74, 3.18, 0.32], 0.085, 0.02, 'z', { sides: 8, line: false });
    p.tube('metalLight', [s * 0.74, 3.18, 0.325], 0.055, 0.05, 'z', { sides: 8, line: false });
    for (const [y, z] of [[3.42, -0.2], [3.42, 0.06], [3.22, -0.25], [3.22, 0.04]]) {
      const x = y > 3.31 ? 1.17 - (y - 3.31) * 0.316 : 1.17, rot = [0, 0, y > 3.31 ? s * 17.5 : 0];
      p.box('armorDark', [s * x, y - 0.018, z], [0.012, 0.085, 0.085], { ...flat, rot });
      p.box('metalLight', [s * (x + 0.006), y, z], [0.03, 0.05, 0.05], { ...flat, rot });
    }
    // Exhaust: hooded stack over the shoulder, then a lower housing ending in a round nozzle.
    p.slab('metal', 'x', [[-0.48, 3.86], [-0.32, 3.86], [-0.18, 3.72], [-0.18, 3.64], [-0.36, 3.36], [-0.56, 3.36], [-0.6, 3.46], [-0.6, 3.66]], s * 0.41, s * 0.7, { bev: 0.03 });
    p.box('joint', [s * 0.555, 3.76, -0.54], [0.19, 0.16, 0.02], { ...flat, rot: [31, 0, 0] });
    p.box('metalDark', [s * 0.555, 3.79, -0.25], [0.17, 0.12, 0.02], { ...flat, rot: [-45, 0, 0] });
    p.slab('metal', 'x', [[-0.32, 3.34], [-0.55, 3.34], [-0.6, 3.27], [-0.6, 3.1], [-0.52, 3.0], [-0.32, 3.0]], s * 0.36, s * 0.6, { bev: 0.03 });
    p.box('metalDark', [s * 0.48, 3.06, -0.565], [0.16, 0.03, 0.06], flat);
    p.pipe('metal', [s * 0.44, 3.02, -0.36], [s * 0.44, 2.86, -0.54], 0.12, 0.125, { sides: 8 });
    p.pipe('joint', [s * 0.44, 2.868, -0.531], [s * 0.44, 2.853, -0.548], 0.085, 0.085, { sides: 8, line: false });
    p.box('metalDark', [s * 0.27, 3.08, -0.32], [0.08, 0.18, 0.1], flat);
  }
  // Spine: one long plate, then shrinking vertebrae down to the pelvis.
  p.slab('metal', 'x', [[-0.28, 3.52], [-0.46, 3.52], [-0.56, 3.42], [-0.56, 3.0], [-0.28, 3.0]], -0.18, 0.18, { bev: 0.04 });
  for (const s of [-1, 1]) p.box('metalDark', [s * 0.095, 3.33, -0.562], [0.045, 0.035, 0.012], flat);
  p.box('metalDark', [0, 3.07, -0.562], [0.18, 0.04, 0.012], flat);
  for (const [y, z, w] of [[2.89, -0.36, 0.3], [2.76, -0.3, 0.27], [2.64, -0.23, 0.24], [2.52, -0.18, 0.22], [2.41, -0.18, 0.2]]) {
    p.box('metal', [0, y, z], [w, 0.095, 0.24], { bev: 0.02 });
  }
}

function buildHead() {
  const p = part('head', HEAD);
  // Dark face behind the visor and mouth.
  p.box('joint', [0, 3.76, 0.36], [0.6, 0.46, 0.36], flat);
  // Round helmet: skull, dome narrowing upward, crown ridge, and a brim that dips in the middle.
  p.slab('armor', 'x', [[-0.1, 3.7], [-0.17, 3.8], [-0.17, 4.08], [0.33, 4.08], [0.33, 3.74], [0.24, 3.7]], -0.345, 0.345, { bev: 0.05 });
  p.slab('armor', 'x', [[-0.17, 4], [-0.125, 4.17], [-0.03, 4.27], [0.1, 4.325], [0.42, 4.325], [0.54, 4.27], [0.66, 4.14], [0.71, 4.03], [0.71, 3.99]], -0.355, 0.355, { bev: 0.08, narrow: 0.16 });
  p.slab('armor', 'x', [[-0.195, 4.02], [-0.15, 4.19], [-0.045, 4.305], [0.1, 4.365], [0.43, 4.365], [0.56, 4.3], [0.68, 4.17], [0.68, 4.1], [0.1, 4.0]], -0.16, 0.16, { bev: 0.03 });
  p.slab('armor', 'z', [[-0.15, 3.92], [0.15, 3.92], [0.335, 4.03], [0.335, 4.1], [-0.335, 4.1], [-0.335, 4.03]], 0.4, 0.75, { bev: 0.03 });
  p.box('armorDark', [0, 4.215, 0.645], [0.29, 0.1, 0.03], { ...flat, rot: [-43, 0, 0] });
  p.box('armorDark', [0, 3.955, -0.172], [0.62, 0.028, 0.012], flat);
  p.box('armorDark', [0, 3.82, -0.172], [0.5, 0.024, 0.012], flat);
  // Visor: a deep V in a dark red frame, orange inside, hot along the middle.
  p.slab('ember', 'z', [[-0.2, 3.9], [0.2, 3.9], [0.14, 3.655], [-0.14, 3.655]], 0.55, 0.655, flat);
  p.slab('glow', 'z', [[-0.2, 3.865], [0.2, 3.865], [0.15, 3.7], [-0.15, 3.7]], 0.55, 0.667, flat);
  p.slab('glowHot', 'z', [[-0.11, 3.78], [0.11, 3.78], [0.09, 3.715], [-0.09, 3.715]], 0.55, 0.68, flat);
  // Mouth guard.
  p.box('armor', [0, 3.565, 0.62], [0.2, 0.2, 0.17], { bev: 0.02 });
  for (const [, s] of SIDES) {
    // Visor ends, rising outward and wrapping round the side of the face.
    p.slab('ember', 'z', mirror([[0.1, 3.9], [0.31, 4.0], [0.31, 3.8], [0.14, 3.68]], s), 0.59, 0.645, flat);
    p.slab('glow', 'z', mirror([[0.1, 3.86], [0.28, 3.965], [0.28, 3.825], [0.13, 3.71]], s), 0.59, 0.66, flat);
    p.slab('glowHot', 'z', mirror([[0.08, 3.79], [0.235, 3.905], [0.235, 3.855], [0.09, 3.715]], s), 0.59, 0.675, flat);
    p.slab('ember', 'x', [[0.33, 4.0], [0.63, 3.965], [0.63, 3.76], [0.33, 3.83]], s * 0.2, s * 0.306, flat);
    p.slab('glow', 'x', [[0.37, 3.95], [0.63, 3.9], [0.63, 3.79], [0.37, 3.86]], s * 0.2, s * 0.314, flat);
    p.slab('glowHot', 'x', [[0.42, 3.92], [0.62, 3.865], [0.62, 3.825], [0.42, 3.875]], s * 0.2, s * 0.32, flat);
    // Jaw guard sweeping down to the chin.
    p.slab('armor', 'x', [[0.08, 3.82], [0.36, 3.82], [0.61, 3.76], [0.62, 3.5], [0.48, 3.5], [0.14, 3.66]], s * 0.155, s * 0.325, { bev: 0.025, rot: [0, 0, -s * 14] });
    // Ear disc.
    p.tube('joint', [s * 0.35, 3.89, 0.1], 0.145, 0.03, 'x', { sides: 8, line: false });
    p.tube('armor', [s * 0.375, 3.89, 0.1], 0.112, 0.07, 'x', { sides: 8 });
    p.tube('armorLight', [s * 0.412, 3.89, 0.1], 0.075, 0.01, 'x', { sides: 8, line: false });
    // Panel seams on the back of the dome.
    p.box('armorDark', [s * 0.19, 4.02, -0.172], [0.028, 0.13, 0.012], flat);
  }
}

function buildArm(k, s) {
  const up = part('upperArm' + k), fo = part('foreArm' + k), ha = part('hand' + k);
  up.tube('joint', [0, -0.36, 0], 0.13, 0.72, 'y', { sides: 8 });
  up.box('armor', [0, -0.42, 0], [0.34, 0.32, 0.38], { bev: 0.05, top: [0.92, 0.92] });
  fo.tube('joint', [0, 0, 0], 0.12, 0.3, 'x', { sides: 8 });
  for (const f of [-1, 1]) fo.cap('metal', [f * 0.16, 0, 0], 0.105, f);
  // Gauntlet, with an outer plate that rises past the elbow.
  fo.box('armor', [0, -0.34, 0], [0.4, 0.46, 0.46], { bev: 0.05, bot: [0.84, 0.82] });
  fo.box('armor', [s * 0.215, -0.25, 0], [0.09, 0.6, 0.36], { bev: 0.03, bot: [1, 0.8], rot: [0, 0, -s * 3] });
  fo.tube('joint', [0, -0.62, 0], 0.11, 0.18, 'y', { sides: 8 });
  if (k === 'R') {
    // Fist round the sword's hilt, in the sword's axes: armored back outside, metal fingers closing toward the body.
    ha.box('armor', [-0.1, 0.02, 0], [0.14, 0.27, 0.27], { bev: 0.035 });
    for (const z of [-0.09, 0, 0.09]) ha.box('metal', [0.07, -0.03, z], [0.13, 0.19, 0.075], { bev: 0.015 });
    ha.box('metal', [0.02, 0.13, 0.03], [0.18, 0.07, 0.1], { bev: 0.015 });
  } else {
    // Closed fist, hanging free: armored back outside, fingers curled in underneath, thumb in front.
    ha.box('joint', [-0.03, 0, 0], [0.2, 0.22, 0.22], flat);
    ha.box('armor', [0.075, 0.02, 0], [0.13, 0.27, 0.27], { bev: 0.035 });
    for (const z of [-0.09, 0, 0.09]) {
      ha.box('metal', [-0.03, -0.12, z], [0.2, 0.08, 0.075], { bev: 0.015 });
      ha.box('metal', [-0.12, -0.03, z], [0.075, 0.14, 0.075], { bev: 0.015 });
    }
    ha.box('metal', [-0.05, 0.06, 0.13], [0.09, 0.17, 0.07], { bev: 0.015, rot: [0, 0, 20] });
  }
}

function buildHips() {
  const p = part('hips', HIPS);
  p.slab('armor', 'z', [[-0.42, 2.38], [0.42, 2.38], [0.42, 2.28], [0.17, 1.9], [-0.17, 1.9], [-0.42, 2.28]], -0.22, 0.5, { bev: 0.05 });
  // Codpiece plate in front, belt tab and keel behind.
  p.slab('armor', 'x', [[0.44, 2.31], [0.62, 2.29], [0.62, 2.08], [0.5, 1.85], [0.36, 1.85]], -0.165, 0.165, { bev: 0.03 });
  p.box('armor', [0, 2.3, -0.24], [0.24, 0.12, 0.08], { bev: 0.02 });
  p.slab('armor', 'z', [[-0.17, 2.2], [0.17, 2.2], [0.17, 1.98], [0.11, 1.84], [-0.11, 1.84], [-0.17, 1.98]], -0.27, -0.18, { bev: 0.02 });
}

function buildLeg(k, s) {
  const th = part('thigh' + k), sh = part('shin' + k), fo = part('foot' + k, [0, ANKLE, ANKLE_Z]);
  th.tube('metal', [-s * 0.08, 0, 0], 0.12, 0.3, 'x', { sides: 8 });
  // Thigh: long plate tapering up over the hip.
  th.slab('armor', 'z', mirror([[-0.24, -0.52], [0.23, -0.52], [0.25, -0.2], [0.17, 0.22], [0.02, 0.26], [-0.1, 0.02], [-0.23, -0.26]], s), -0.18, 0.36, { bev: 0.05, narrow: 0.3 });
  th.box('armor', [-s * 0.14, -0.44, 0.06], [0.2, 0.28, 0.42], { bev: 0.04 });
  // Knee: exposed joint with ribbed metal behind, and a loose pad in front.
  sh.tube('joint', [0, 0, 0], 0.13, 0.4, 'x', { sides: 8 });
  for (const f of [-1, 1]) sh.cap('metal', [f * 0.205, 0, 0], 0.105, f);
  for (const x of [-0.085, 0.085]) sh.box('metal', [x, -0.01, -0.13], [0.09, 0.17, 0.07], { bev: 0.015 });
  sh.slab('armor', 'x', [[0.2, 0.07], [0.4, 0.05], [0.42, -0.2], [0.35, -0.35], [0.2, -0.35], [0.12, -0.24], [0.12, -0.04]], -0.19, 0.19, { bev: 0.04 });
  // Shin flaring toward the ankle, rounded calf over it, plates front and back.
  sh.slab('armor', 'x', [[0, -0.22], [0.24, -0.28], [0.34, -0.8], [0.34, -0.9], [-0.22, -0.9], [-0.28, -0.8], [-0.2, -0.38]], -0.23, 0.23, { bev: 0.05 });
  sh.slab('armor', 'x', [[-0.16, -0.12], [0.03, -0.12], [0.1, -0.22], [0.1, -0.38], [-0.02, -0.53], [-0.14, -0.51], [-0.25, -0.4], [-0.25, -0.22]], -0.275, 0.275, { bev: 0.05 });
  sh.box('armor', [0, -0.62, 0.285], [0.36, 0.36, 0.12], { bev: 0.03, top: [0.88, 0.9] });
  sh.box('armor', [0, -0.85, 0.3], [0.46, 0.12, 0.17], { bev: 0.03 });
  sh.box('armor', [0, -0.67, -0.24], [0.28, 0.24, 0.09], { bev: 0.03 });
  sh.tube('joint', [0, -0.95, 0], 0.15, 0.26, 'y', { sides: 8 });
  sh.box('metalDark', [0, -0.97, 0.13], [0.2, 0.05, 0.06], flat);
  for (const f of [-1, 1]) sh.cap('metal', [f * 0.23, -SHIN + 0.02, 0], 0.115, f);
  // Foot: armored instep over metal toe caps, and a separate metal heel.
  fo.box('joint', [0, 0.11, -0.04], [0.36, 0.18, 0.36], flat);
  fo.slab('armor', 'x', [[0.06, 0.13], [0.13, 0.27], [0.28, 0.29], [0.5, 0.2], [0.58, 0.13]], -0.28, 0.28, { bev: 0.04 });
  fo.slab('metal', 'x', [[0.04, 0], [0.04, 0.14], [0.53, 0.14], [0.53, 0]], -0.29, 0.29, { bev: 0.025 });
  for (const x of [-0.2, 0, 0.2]) fo.slab('metal', 'x', [[0.46, 0], [0.46, 0.17], [0.6, 0.165], [0.69, 0.12], [0.69, 0]], x - 0.08, x + 0.08, { bev: 0.02 });
  fo.slab('metal', 'x', [[-0.38, 0], [-0.38, 0.13], [-0.31, 0.22], [-0.2, 0.22], [-0.12, 0.1], [-0.12, 0]], -0.23, 0.23, { bev: 0.03 });
}

// Blade along +Z, flat side facing x; the origin is the middle of the grip.
function buildSword() {
  const p = part('sword');
  p.tube('metalDark', [0, 0, 0.02], 0.05, 0.56, 'z', { sides: 8 });
  p.tube('metal', [0, 0, -0.3], 0.085, 0.12, 'z', { sides: 8 });
  // Guard: two wings swept forward from the hilt, with heat leaking at the root.
  p.box('metal', [0, 0, 0.33], [0.17, 0.2, 0.14], { bev: 0.03 });
  for (const f of [-1, 1]) {
    p.beam('metal', [0, f * 0.06, 0.31], [0, f * 0.24, 0.56], 0.115);
    p.box('glow', [0, f * 0.15, 0.46], [0.05, 0.03, 0.16], { ...flat, rot: [-f * 36, 0, 0] });
  }
  // Blade: red heat rim (its outline), hot edges, orange core with a second hot line along one side.
  const blade = (r, tip) => [[0.38, -0.13 - r], [0.38, 0.13 + r], [1.6, 0.13 + r], [tip, 0], [1.6, -0.13 - r]];
  p.slab('ember', 'x', blade(0.03, TIP), -0.03, 0.03, flat);
  p.slab('glowHot', 'x', blade(0, TIP - 0.05), -0.042, 0.042, flat);
  p.slab('glow', 'x', blade(-0.042, TIP - 0.16), -0.052, 0.052, flat);
  p.slab('glowHot', 'x', [[0.42, -0.062], [0.42, -0.045], [1.6, -0.045], [1.7, -0.062]], -0.056, 0.056, flat);
}

buildHips();
buildTorso();
buildHead();
buildSword();
for (const [k, s] of SIDES) { buildArm(k, s); buildLeg(k, s); addJet(part('jet' + k), [0, -0.66, -0.75], 0.95); }
BLASTS.forEach((_, i) => addExplosion(part('boom' + i), 1.2));

// ---------------------------------------------------------------------------
// Posing. A pose is given in model space; two-bone IK turns hand and foot targets into joint rotations.
// ---------------------------------------------------------------------------
// Rest holds, relative to the torso. The right fist is on the sword's origin; the left one hangs free.
const REST_SWORD = { p: sub([-1.02, 1.79, 0.06], TORSO), q: qlook([-0.33, -0.6, 0.72]) };
const REST_FIST = { p: sub([1.02, 1.79, 0.06], TORSO), q: euler([-8, 0, 0]) };
const restFoot = s => ({ p: [s * 0.72, ANKLE, ANKLE_Z], q: euler([0, s * 10, 0]) });

// pose: { hips: offset, lean: torso rotation, head: rotation, feet: { L, R }, and optionally sword and fist: { p, q }
// relative to the torso, elbow: { L, R } bend directions, pelvis: hips rotation, jet: flame size, booms: explosion sizes,
// grip: { p, q } of the right fist off the sword, trail: index of the slash trail showing }
function solve(pose) {
  const out = {};
  const hipsP = add(HIPS, pose.hips);
  const { pelvis: hipsQ = [0, 0, 0, 1], jet = 0, booms = [] } = pose, torsoQ = pose.lean;
  out.hips = { t: hipsP, q: hipsQ };
  out.torso = { q: qmul(qinv(hipsQ), torsoQ) };
  BLASTS.forEach((_, i) => { out['boom' + i] = { s: booms[i] || 0 }; });
  for (let i = 0; i < TRAILS; i++) out['trail' + i] = { s: pose.trail === i ? 1 : 0 };
  out.head = { q: qmul(qinv(torsoQ), pose.head) };
  const { sword = REST_SWORD, fist = REST_FIST } = pose;
  out.sword = { t: sword.p, q: sword.q };
  for (const [k, s] of SIDES) {
    out['jet' + k] = { s: jet };
    const hand = k === 'R' ? pose.grip || sword : fist;
    rig.arm(out, k, s, hand, pose.elbow?.[k] || [s * 0.3, 0, -1]);
    rig.leg(out, k, s, pose.feet[k], { p: hipsP, q: hipsQ });
  }
  return out;
}

const TAU = Math.PI * 2;
const standing = () => ({ L: restFoot(1), R: restFoot(-1) });

// Sword held at p, blade toward dir, with its cutting edge toward `edge`.
function hold(p, dir, edge) {
  const z = norm(dir), x = norm(cross(edge, z));
  return { p, q: qbasis(x, cross(z, x), z) };
}
// The two cleaves, keyed on the frames of the game's sheet (tools/models/render-skin.mjs draws frames 0..14 of the clip):
// a deep coil, one frame of cut, contact on frame HIT (CONFIG.view.heroSprite.sheets.warrior.hitFrame), overshoot, recovery.
// Model space: f; yaw, pitch and roll of the torso; pelvis yaw; hips offset; the feet as [x, z, lift, yaw, heel up in
// degrees]; the hand, the blade's direction and its edge's (absent: the rest hold); the left fist (relative to the unturned torso).
const CUT_FRAMES = 14, HIT = 7, TOE = 0.68;   // TOE: ankle to toe tip, which a raised heel turns on
const FEET = { L: [0.72, 0, 0, 10, 0], R: [-0.72, 0, 0, -10, 0] };
const CUTS = {
  attack: { swing: [5, 8.6], trails: 0, keys: [
    { f: 0 },
    { f: 2, yaw: -40, pitch: 6, pelvis: -16, hips: [-0.1, -0.16, -0.08], R: [-0.74, -0.1, 0, -24, 0],
      hand: [-1.5, 2.75, -0.35], dir: [-0.8, 0.5, -0.35], edge: [0.2, 0.6, 0.5], fist: [0.95, 2.6, 0.75] },
    { f: 5, yaw: -74, pitch: -4, roll: 4, pelvis: -30, hips: [-0.22, -0.3, -0.22], L: [0.58, 0.35, 0.22, 4, -14], R: [-0.74, -0.2, 0, -34, 0],
      hand: [-1.3, 3.3, -1.25], dir: [-0.6, 0.6, -0.55], edge: [-0.5, 0.2, 0.8], fist: [0.75, 2.75, 0.95] },
    { f: 6, yaw: -34, pitch: 6, pelvis: -6, hips: [-0.06, -0.36, 0.16], L: [0.56, 0.9, 0.1, 2, -10], R: [-0.74, -0.2, 0, -34, 0],
      hand: [-1.5, 3.0, 0.25], dir: [-1, 0.16, 0.15], edge: [0.1, -0.2, 1], fist: [1.0, 2.5, 0.5] },
    { f: 7, yaw: 20, pitch: 14, roll: 0, pelvis: 12, hips: [0.06, -0.46, 0.6], L: [0.56, 1.3, 0, 4, 0], R: [-0.74, -0.22, 0, -34, 18],
      hand: [-0.3, 2.5, 1.85], dir: [0.2, -0.12, 1], edge: [1, -0.3, 0], fist: [1.2, 2.3, -0.2] },
    { f: 8, yaw: 62, pitch: 15, roll: -4, pelvis: 24, hips: [0.12, -0.52, 0.7], L: [0.56, 1.3, 0, 4, 0], R: [-0.74, -0.22, 0, -34, 24],
      hand: [0.6, 2.16, 1.88], dir: [1, -0.24, 0.1], edge: [0.1, -0.3, -1], fist: [1.25, 2.3, -0.45] },
    { f: 9, yaw: 72, pitch: 16, roll: -5, pelvis: 26, hips: [0.13, -0.54, 0.7], L: [0.56, 1.3, 0, 4, 0], R: [-0.74, -0.22, 0, -34, 24],
      hand: [0.68, 2.04, 1.76], dir: [0.92, -0.26, -0.4], edge: [-0.4, -0.2, -0.9], fist: [1.25, 2.3, -0.45] },
    { f: 11, yaw: 66, pitch: 13, roll: -3, pelvis: 22, hips: [0.1, -0.46, 0.58], L: [0.56, 1.3, 0, 4, 0], R: [-0.74, -0.18, 0, -30, 9],
      hand: [0.58, 2.04, 1.64], dir: [0.96, -0.34, -0.2], edge: [-0.2, -0.2, -0.9], fist: [1.2, 2.2, -0.2] },
    { f: 13, yaw: 16, pitch: 6, pelvis: 6, hips: [0, -0.16, 0.12], L: [0.66, 0.35, 0.14, 8, 0], R: [-0.72, -0.05, 0, -14, 0],
      hand: [-0.8, 2.1, 1.05], dir: [0.1, -0.4, 0.95], edge: [0.6, 0.7, 0.1] },
    { f: 14 },
  ] },
  attack2: { swing: [5, 8.6], trails: 4, keys: [
    { f: 0 },
    { f: 2, yaw: 32, pitch: 8, pelvis: 12, hips: [0.08, -0.18, -0.02], L: [0.74, -0.08, 0, 20, 0],
      hand: [-0.25, 2.7, 1.45], dir: [0.6, 0.35, 0.75], edge: [0.6, 0.4, -0.4], fist: [1.15, 2.2, -0.1] },
    { f: 5, yaw: 70, pitch: -2, roll: -4, pelvis: 28, hips: [0.18, -0.34, -0.12], L: [0.74, -0.15, 0, 30, 0], R: [-0.56, 0.35, 0.22, -4, -14],
      hand: [0.72, 3.1, 1.1], dir: [0.7, 0.62, -0.4], edge: [0.5, 0, 0.9], fist: [1.25, 2.3, -0.4] },
    { f: 6, yaw: 44, pitch: 6, pelvis: 8, hips: [0.06, -0.38, 0.22], L: [0.74, -0.15, 0, 30, 0], R: [-0.54, 0.9, 0.1, -2, -10],
      hand: [0.45, 2.95, 1.6], dir: [0.95, 0.28, 0.3], edge: [-0.2, -0.2, 1], fist: [1.2, 2.3, -0.3] },
    { f: 7, yaw: -8, pitch: 14, pelvis: -10, hips: [-0.04, -0.46, 0.6], L: [0.74, -0.18, 0, 30, 18], R: [-0.54, 1.3, 0, -4, 0],
      hand: [-0.75, 2.5, 1.9], dir: [-0.15, -0.12, 1], edge: [-1, -0.3, 0], fist: [1.1, 2.4, 0.1] },
    { f: 8, yaw: -50, pitch: 13, roll: 4, pelvis: -22, hips: [-0.1, -0.52, 0.68], L: [0.74, -0.18, 0, 30, 24], R: [-0.54, 1.3, 0, -4, 0],
      hand: [-1.6, 2.0, 0.8], dir: [-1, -0.28, 0], edge: [-0.1, -0.3, -1], fist: [0.95, 2.6, 0.5] },
    { f: 9, yaw: -62, pitch: 13, roll: 5, pelvis: -26, hips: [-0.12, -0.54, 0.68], L: [0.74, -0.18, 0, 30, 24], R: [-0.54, 1.3, 0, -4, 0],
      hand: [-1.65, 1.95, 0.25], dir: [-0.85, -0.24, -0.5], edge: [-0.5, -0.2, -0.8], fist: [0.9, 2.65, 0.6] },
    { f: 11, yaw: -54, pitch: 11, roll: 3, pelvis: -20, hips: [-0.1, -0.46, 0.56], L: [0.74, -0.16, 0, 26, 9], R: [-0.54, 1.3, 0, -4, 0],
      hand: [-1.62, 1.98, 0.25], dir: [-0.88, -0.24, -0.38], edge: [-0.4, -0.2, -0.8], fist: [0.9, 2.6, 0.6] },
    { f: 13, yaw: -14, pitch: 4, pelvis: -6, hips: [0, -0.14, 0.1], L: [0.72, -0.04, 0, 14, 0], R: [-0.66, 0.35, 0.14, -8, 0],
      hand: [-1.3, 1.95, 0.35], dir: [-0.6, -0.45, 0.5], edge: [0, 0.8, 0.3] },
    { f: 14 },
  ] },
};
// Every key filled in: the hold relative to the torso, so the arm follows the twist.
for (const c of Object.values(CUTS)) {
  c.keys = c.keys.map(({ f, yaw = 0, pitch = 0, roll = 0, pelvis = 0, hips = [0, 0, 0], L = FEET.L, R = FEET.R, hand, dir, edge, fist }) => {
    const back = qinv(euler([pitch, yaw, roll])), h = hand && hold(hand, dir, edge);
    const at = [0, 0, 0].map((_, i) => HIPS[i] + hips[i] + qrot(euler([0, pelvis, 0]), sub(TORSO, HIPS))[i]);
    return { f, body: [yaw, pitch, roll, pelvis, ...hips], L, R, sword: h ? { p: qrot(back, sub(h.p, at)), q: qmul(back, h.q) } : REST_SWORD, fist: fist ? sub(fist, TORSO) : REST_FIST.p };
  });
}
// Catmull-Rom through values v (arrays) at segment i.
function curve(v, i, k) {
  const [a, b, c, d] = [v[Math.max(0, i - 1)], v[i], v[i + 1], v[Math.min(v.length - 1, i + 2)]];
  return b.map((_, n) => b[n] + 0.5 * k * (c[n] - a[n] + k * (2 * a[n] - 5 * b[n] + 4 * c[n] - d[n] + k * (3 * (b[n] - c[n]) + d[n] - a[n]))));
}
function cut({ keys, swing, trails }, t) {
  const f = t * CUT_FRAMES, i = Math.min(keys.length - 2, keys.findLastIndex(k => k.f <= f + 1e-6)), a = keys[i], b = keys[i + 1];
  const k = (f - a.f) / (b.f - a.f), slow = f < swing[0] || f > swing[1] ? smooth(k) : k;
  const [yaw, pitch, roll, pelvis, ...hips] = lerp(a.body, b.body, slow);
  const foot = side => { const [x, z, lift, turn, heel] = lerp(a[side], b[side], slow); return { p: [x, ANKLE + lift + TOE * Math.sin(Math.max(0, heel) * Math.PI / 180), ANKLE_Z + z], q: euler([heel, turn, 0]) }; };
  const shown = Math.floor(f + 1e-6) - HIT;
  return {
    hips, pelvis: euler([0, pelvis, 0]), lean: euler([pitch, yaw, roll]), head: euler([4, yaw * 0.22, 0]),
    feet: { L: foot('L'), R: foot('R') },
    elbow: { R: lerp([-0.3, 0, -1], [-1, 0.1, -0.35], smooth(f / 4) * (1 - smooth((f - 11) / 3))) },
    sword: { p: curve(keys.map(h => h.sword.p), i, slow), q: nlerp(a.sword.q, b.sword.q, slow) },
    fist: { p: lerp(a.fist, b.fist, slow), q: REST_FIST.q },
    ...(shown >= 0 && shown < TRAIL.length && { trail: trails + shown }),
  };
}

// The slash trail: the crescent the blade has swept, redrawn for each frame from contact on as pixel artists do, thick and
// white-hot at first, then a cooling line that breaks up. from, to: the stretch of the swing shown (frames); wide: its
// thickness at the thickest; heat: how many of the layers it has; gaps: leaves out every gaps-th piece.
const TRAIL = [
  { from: 5.3, to: 7, wide: 2.1, heat: 4 },
  { from: 5.7, to: 8, wide: 1.9, heat: 4 },
  { from: 6.4, to: 8.3, wide: 0.95, heat: 3 },
  { from: 6.9, to: 8.4, wide: 0.42, heat: 2, gaps: 3 },
];
// Layers from the cold rim to the heart: material, start and end across the crescent (0: the outer edge), thickness.
const HEAT = [['ember', 0, 1, 0.03], ['glow', 0.05, 0.8, 0.05], ['glowHot', 0.1, 0.56, 0.07], ['plasma', 0.16, 0.36, 0.09]];
function buildTrail(c) {
  const PIECES = 18, OUT = TIP + 0.55;
  TRAIL.forEach(({ from, to, wide, heat, gaps }, n) => {
    const p = part('trail' + (c.trails + n));
    const blade = Array.from({ length: PIECES + 1 }, (_, i) => mech.world(solve(cut(c, (from + (to - from) * i / PIECES) / CUT_FRAMES))).sword);
    for (let i = 0; i < PIECES; i++) {
      if (gaps && i % gaps === gaps - 1) continue;
      const k = (i + 0.5) / PIECES, w = wide * k ** 0.8 * (n ? Math.min(1, (1 - k) * 5 + 0.25) : 1);   // thin tail; from the second frame on, a thin tip too
      for (const [mat, a, b, thick] of HEAT.slice(0, heat)) {
        const [o0, o1, i0, i1] = [a, a, b, b].map((r, j) => { const s = blade[i + j % 2]; return add(s.p, qrot(s.q, [0, 0, OUT - w * r])); });
        const mid = q => lerp(q[0], q[1], 0.5), top = mid([o0, o1]), bot = mid([i0, i1]), y = norm(sub(top, bot));
        const along = sub(lerp(o1, i1, 0.5), lerp(o0, i0, 0.5)), d = along[0] * y[0] + along[1] * y[1] + along[2] * y[2];
        const x = norm(sub(along, y.map(v => v * d))), L = Math.hypot(...sub(o1, o0)) * 1.06, l = Math.hypot(...sub(i1, i0)) * 1.06;
        p.box(mat, lerp(top, bot, 0.5), [L, Math.hypot(...sub(top, bot)), thick], { ...flat, q: qbasis(x, y, cross(x, y)), bot: [l / L, 1] });
      }
    }
  });
}
Object.values(CUTS).forEach(buildTrail);

// How it falls (see collapse in mech-kit.mjs).
const FALL = {
  hips: HIPS, torso: TORSO, hip, leg: THIGH + SHIN, shoulder, arm: UPPER + FORE, foot: restFoot,
  hands: { L: REST_FIST, R: REST_SWORD }, weapon: REST_SWORD,
  dropped: { p: [-1.75, 0.1, 0.5], q: qmul(qlook([-0.2, 0, 1]), euler([0, 0, 90])) },
  toes: 0.54, knees: [1.1, -0.35], ankle: [0.55, 0.42, -1.0],
  prone: [0.82, 0.3], heel: [0.55, 0.42, -1.9], palms: { L: [1.2, 0.17, 2.4], R: [-1.15, 0.14, 2.25] },
};

// Clip names match the game's sheet animations. Looping clips end on their first pose.
const CLIPS = {
  idle: { time: 2, frames: 24, pose: t => ({
    hips: [0, -0.02 + 0.02 * Math.cos(t * TAU), 0],
    lean: euler([1.2 * Math.sin(t * TAU), 0, 0]),
    head: euler([0, 5 * Math.sin(t * TAU), 0]),
    feet: standing(),
  }) },
  walking: { time: 1, frames: 24, pose: t => {
    const foot = (s, ph) => walkFoot(restFoot(s), ph, { x: s * 0.56, step: 0.48, lift: 0.32, pitch: 16 });
    const sway = Math.sin(t * TAU), stride = Math.cos(t * TAU);   // stride: +1 with the left foot forward
    return {
      hips: [0.04 * sway, -0.14 + 0.045 * Math.cos(t * TAU * 2 + Math.PI), 0],
      lean: euler([5, -7 * stride, -2 * sway]),
      head: euler([2, 0, 0]),
      feet: { L: foot(1, t), R: foot(-1, t + 0.5) },
      // Arms counter the legs; the sword arm swings less and keeps the tip off the ground.
      fist: { p: add(REST_FIST.p, [0.03, 0.1 + 0.05 * Math.abs(stride), 0.12 - 0.42 * stride]), q: euler([-14 + 24 * stride, 0, 0]) },
      sword: { p: add(REST_SWORD.p, [-0.05, 0.14, 0.14 + 0.22 * stride]), q: qmul(euler([-10 - 6 * stride, 0, 0]), REST_SWORD.q) },
    };
  } },
  // Forehand from high behind the right shoulder, then a backhand from over the left one: the game alternates them.
  attack: { time: 0.9, frames: CUT_FRAMES * 2, pose: t => cut(CUTS.attack, t) },
  attack2: { time: 0.9, frames: CUT_FRAMES * 2, pose: t => cut(CUTS.attack2, t) },
  // Jetpack flight: body pitched forward, legs trailing, sword swept back beside the right leg.
  fly: { time: 0.8, frames: 24, pose: t => {
    const w = Math.sin(t * TAU), v = Math.cos(t * TAU);
    const trail = (s, y, z, pitch) => ({ p: [s * 0.46, y + 0.03 * w, z], q: euler([pitch, s * 6, 0]) });
    return {
      hips: [0, 0.42 + 0.04 * w, 0],
      pelvis: euler([20, 0, 0]),
      lean: euler([28 + 1.5 * v, 0, 2 * w]),
      head: euler([4, 0, 0]),
      sword: hold(sub([-1.16, 1.92 + 0.02 * v, -0.12], TORSO), [-0.42, -0.5, -0.75], [0, -0.8, 0.5]),
      fist: { p: sub([1.12, 1.92 - 0.02 * v, -0.16], TORSO), q: euler([24, 0, 0]) },
      feet: { L: trail(1, 1.05, -0.72, 48), R: trail(-1, 0.88, -0.58, 38) },
      jet: flicker(t),
    };
  } },
  // Hit and staggering, down on its knees, then face down beside its sword. Ends lying there.
  death: { time: 2, frames: 40, pose: t => {
    const { weapon, hands, frame, ...pose } = collapse(t, FALL), back = qinv(frame.q);
    const inTorso = o => ({ p: qrot(back, sub(o.p, frame.p)), q: qmul(back, o.q) });
    const elbow = s => lerp([s * 0.3, 0, -1], [s, 0.1, -0.25], smooth(t / 0.6));
    return { ...pose, sword: inTorso(weapon), fist: inTorso(hands.L), grip: inTorso(hands.R), elbow: { L: elbow(1), R: elbow(-1) }, booms: blasts(t) };
  } },
};

mech.write({ clips: CLIPS, solve });
if (process.argv.includes('--check')) {
  const body = ['torso', 'hips', 'head', 'thighL', 'thighR', 'shinL', 'shinR', 'footL', 'footR'];
  const skip = (joint, c) => joint === 'torso' && Math.abs(c[0]) > 0.7;   // the arms hang inside the pauldrons
  mech.report({ clips: CLIPS, solve, groups: {
    armR: [['foreArmR', 'handR'], body, { skip }], armL: [['foreArmL', 'handL'], body, { skip }], sword: [['sword'], [...body, 'upperArmL', 'foreArmL'], { skip: () => false }],
  } });
}
