// Builds the low-poly 3D model of the Mage Mech ("Chumbo Grosso"): green armor, visor, twin rocket pods, heavy gun.
// Usage: node tools/models/build-mage-model.mjs [--check]     (--check prints how far arms and gun sink into the body, per frame)
// Outputs:
//   - assets/models/mage.glb          (glTF 2.0: rigid node rig, clips idle / walking / attack / fly / special / death)
//   - assets/models/mage-viewer.html  (viewer.html with the model embedded; opens straight from disk)
//
// About 4.6 units tall. "L" is the mech's left (+X). Proportions are measured on the four-view reference sheet.

import {
  add, sub, mul, lerp, smooth, qmul, qinv, qrot, euler, nlerp, qlook, flat, mirror, addJet, addFlash, flicker, burst, addExplosion, blasts, collapse, createMech, ID, SIDES, walkFoot,
} from './mech-kit.mjs';

const MATERIALS = {
  armor:      { color: 0x7b8a3e },
  armorLight: { color: 0xa0aa4e },
  armorDark:  { color: 0x465026 },
  joint:      { color: 0x1f1d1c },
  metal:      { color: 0x655b59 },
  metalLight: { color: 0x94877f },
  metalDark:  { color: 0x3d3737 },
  rust:       { color: 0xa2552c },
  ember:      { color: 0x7a2210, emissive: 0x4a1206 },
  glow:       { color: 0xff6a14, emissive: 0xff5a0a },
  glowHot:    { color: 0xffd21e, emissive: 0xffbe14 },
  outline:    { color: 0x121110, unlit: true },
};

const mech = createMech({
  name: 'mage', title: 'Chumbo Grosso', materials: MATERIALS,
  edges: { armor: ['armorLight', 'armorDark'], metal: ['metalLight', 'metalDark'] },
});
const { node, part } = mech;

// ---------------------------------------------------------------------------
// Rig. Joint positions are in model space at rest; geometry is stored relative to its joint.
// ---------------------------------------------------------------------------
const UPPER = 0.82, FORE = 0.95, THIGH = 0.66, SHIN = 1.04, ANKLE = 0.31, ANKLE_Z = -0.1;
const HIPS = [0, 2.0, 0], TORSO = [0, 2.45, 0], HEAD = [0, 3.5, 0.22];
const shoulder = s => [s * 1.13, 3.28, -0.05], hip = s => [s * 0.44, 1.9, 0];
const podAt = s => [s * 0.84, 4.29, -0.55];
const rig = mech.rig({ UPPER, FORE, THIGH, SHIN, HIPS, TORSO, HEAD, shoulder, hip });

node('gun', 'torso');
const BLASTS = [[0.3, 3.1, 0.85], [-0.95, 3.6, 0.3], [0.1, 3.3, -0.85]];   // where it blows up when it dies
BLASTS.forEach((p, i) => node('boom' + i, 'torso', sub(p, TORSO)));
node('muzzle', 'gun', [0, 0, 2.37]);     // where shots start; holds the muzzle flash, scaled to 0 until it fires
for (const [k, s] of SIDES) {
  node('pod' + k, 'torso', sub(podAt(s), TORSO));
  node('blast' + k, 'pod' + k, [0, 0, 0.36]);          // rocket launch flash
  node('jet' + k, 'torso', sub([s * 0.48, 2.66, -0.7], TORSO));   // jetpack flame
  rig.limbs(k, s);
}

// ---------------------------------------------------------------------------
// Geometry
// ---------------------------------------------------------------------------
function buildTorso() {
  const p = part('torso', TORSO);
  // Waist: dark core with small armor segments, front and back.
  p.box('joint', [0, 2.5, 0], [0.64, 0.5, 0.5]);
  for (const f of [-1, 1]) {
    for (const y of [2.42, 2.54]) p.box('armorDark', [0, y, f * 0.26], [0.3, 0.075, 0.06], flat);
    for (const x of [-0.25, 0.25]) for (const y of [2.42, 2.54]) p.box('armorDark', [x, y, f * 0.255], [0.1, 0.075, 0.05], flat);
  }
  // Chest: angular barrel jutting forward, belly plate tucked under it, three front panels.
  p.slab('armor', 'x', [[0.785, 3.15], [0.7, 3.26], [0.42, 3.33], [-0.35, 3.33], [-0.35, 2.82], [0.7, 2.82], [0.785, 2.87]], -0.7, 0.7, { bev: 0.07 });
  p.slab('armor', 'z', [[-0.62, 2.88], [0.62, 2.88], [0.46, 2.68], [-0.46, 2.68]], -0.3, 0.6, { bev: 0.05 });
  p.slab('armor', 'x', [[0.8, 3.15], [0.71, 3.275], [0.5, 3.33], [0.5, 2.83], [0.72, 2.83], [0.8, 2.88]], -0.23, 0.23, { bev: 0.02, line: false });
  // Dark well the neck rises from.
  p.box('joint', [0, 3.33, 0.08], [0.86, 0.1, 0.8], flat);
  p.tube('joint', [0, 3.5, 0.2], 0.2, 0.3, 'y');
  p.box('rust', [0.46, 3.03, 0.787], [0.11, 0.11, 0.01], { ...flat, rot: [0, 0, 45] });
  p.box('rust', [0.54, 2.97, 0.787], [0.07, 0.06, 0.01], flat);

  for (const [, s] of SIDES) {
    p.slab('armorDark', 'x', [[0.792, 3.15], [0.705, 3.27], [0.5, 3.325], [0.5, 2.83], [0.71, 2.83], [0.792, 2.875]], s * 0.23, s * 0.258, flat);
    p.box('joint', [s * 0.53, 2.89, 0.77], [0.15, 0.06, 0.05], { ...flat, rot: [0, 0, s * 20] });
    // Collar tower with its clip.
    p.box('armor', [s * 0.54, 3.46, 0.06], [0.25, 0.44, 0.74], { bev: 0.045 });
    p.box('joint', [s * 0.51, 3.5, 0.435], [0.14, 0.14, 0.03], flat);
    p.box('armorLight', [s * 0.51, 3.5, 0.45], [0.08, 0.08, 0.03], flat);
    p.box('joint', [s * 0.62, 3.5, 0.43], [0.09, 0.035, 0.02], flat);
    // Pauldron: stepped dome, with lobes front and back that arch over the arm, each with a bolt.
    p.tube('joint', [s * 0.8, 3.3, -0.05], 0.2, 0.3, 'x');
    p.slab('armor', 'z', mirror([[0.79, 3.71], [1.31, 3.71], [1.48, 3.56], [1.56, 3.36], [1.56, 3.2], [1.49, 3.15], [0.77, 3.15]], s), -0.47, 0.37, { bev: 0.06, narrow: 0.24 });
    p.slab('armorDark', 'z', mirror([[0.785, 3.2], [1.565, 3.2], [1.5, 3.14], [0.785, 3.14]], s), -0.42, 0.32, flat);
    for (const [z0, z1, face] of [[0.15, 0.375, 0.38], [-0.475, -0.25, -0.48]]) {
      p.slab('armor', 'z', mirror([[0.78, 3.34], [1.17, 3.34], [1.13, 3.05], [0.83, 3.02], [0.77, 3.1]], s), z0, z1, { bev: 0.03 });
      p.tube('joint', [s * 0.96, 3.25, face], 0.1, 0.02, 'z', { sides: 8, line: false });
      p.tube('armorLight', [s * 0.96, 3.25, face], 0.062, 0.05, 'z', { sides: 8, line: false });
    }
    // Rust, different on each side.
    for (const [y, z, h, d] of s > 0 ? [[3.48, 0.12, 0.05, 0.05], [3.4, -0.16, 0.06, 0.05]] : [[3.47, 0.06, 0.08, 0.13], [3.42, -0.03, 0.05, 0.1]]) {
      p.box('rust', [s * (1.52 - (y - 3.46) * 0.4), y, z], [0.012, h, d], { ...flat, rot: [0, 0, s * 21.8] });
    }
    // Strut up to the rocket pod.
    p.beam('metal', [s * 0.5, 3.42, -0.42], [s * 0.8, 4.0, -0.55], 0.14);
    // Backpack side block and its angled nozzle.
    p.slab('armor', 'x', [[-0.3, 3.48], [-0.6, 3.48], [-0.67, 3.4], [-0.67, 2.98], [-0.56, 2.84], [-0.3, 2.84]], s * 0.35, s * 0.65, { bev: 0.04 });
    p.box('armorDark', [s * 0.5, 3.34, -0.672], [0.18, 0.04, 0.012], flat);
    p.box('rust', [s * 0.44, 3.04, -0.672], [0.06, 0.07, 0.012], flat);
    p.pipe('metal', [s * 0.48, 2.9, -0.5], [s * 0.48, 2.66, -0.7], 0.11, 0.135, { sides: 8 });
    p.pipe('joint', [s * 0.48, 2.668, -0.694], [s * 0.48, 2.655, -0.705], 0.09, 0.09, { sides: 8, line: false });
  }
  // Backpack centre block, with vents and a louvred exhaust.
  p.slab('armor', 'x', [[-0.3, 3.62], [-0.68, 3.62], [-0.79, 3.48], [-0.79, 2.97], [-0.58, 2.7], [-0.3, 2.7]], -0.29, 0.29, { bev: 0.05 });
  p.box('armorDark', [0, 3.4, -0.792], [0.34, 0.055, 0.012], flat);
  p.box('armorDark', [0, 3.28, -0.792], [0.4, 0.045, 0.012], flat);
  for (const s of [-1, 1]) p.box('joint', [s * 0.15, 3.06, -0.792], [0.1, 0.035, 0.012], { ...flat, rot: [0, 0, -s * 45] });
  p.box('metal', [0, 2.8, -0.63], [0.36, 0.3, 0.32], { bev: 0.04 });
  p.box('joint', [0, 2.8, -0.793], [0.25, 0.19, 0.01], flat);
  for (const y of [2.77, 2.83]) p.box('metalLight', [0, y, -0.797], [0.19, 0.025, 0.012], flat);
}

function buildHead() {
  const p = part('head', HEAD);
  // Dark face behind the visor and mouth.
  p.box('joint', [0, 3.64, 0.4], [0.56, 0.48, 0.4], flat);
  // Skull, dome with a front peak, and the raised crown ridge.
  p.slab('armor', 'x', [[-0.05, 3.68], [-0.05, 3.88], [0.41, 3.88], [0.41, 3.64], [0.28, 3.58], [0.05, 3.62]], -0.355, 0.355, { bev: 0.04 });
  p.slab('armor', 'x', [[-0.03, 3.85], [-0.01, 4], [0.07, 4.09], [0.17, 4.13], [0.46, 4.13], [0.6, 4.05], [0.72, 3.93], [0.72, 3.86]], -0.33, 0.33, { bev: 0.06 });
  p.slab('armor', 'x', [[-0.06, 3.88], [-0.04, 4.02], [0.06, 4.13], [0.17, 4.2], [0.46, 4.2], [0.62, 4.12], [0.78, 3.94], [0.78, 3.845]], -0.165, 0.165, { bev: 0.04 });
  p.box('armorDark', [0, 3.905, 0.782], [0.24, 0.03, 0.01], flat);
  p.box('armorDark', [0, 3.93, -0.05], [0.24, 0.03, 0.03], flat);
  // Visor: U-shaped in front, wrapping round to the sides, hot along the bottom.
  p.box('glow', [0, 3.675, 0.6], [0.4, 0.17, 0.08], flat);
  p.box('glowHot', [0, 3.63, 0.615], [0.33, 0.075, 0.07], flat);
  // Mouth guard.
  p.box('armor', [0, 3.455, 0.62], [0.26, 0.19, 0.2], { bev: 0.025 });
  for (const [, s] of SIDES) {
    p.box('glow', [s * 0.235, 3.72, 0.59], [0.09, 0.19, 0.08], flat);
    p.box('glow', [s * 0.27, 3.745, 0.52], [0.04, 0.14, 0.2], flat);
    p.box('glowHot', [s * 0.19, 3.67, 0.614], [0.07, 0.1, 0.07], { ...flat, rot: [0, 0, -s * 20] });
    p.box('glowHot', [s * 0.275, 3.72, 0.565], [0.04, 0.07, 0.1], flat);
    // Jaw guard sweeping down to the chin, and the ear panel.
    p.slab('armor', 'x', [[0.28, 3.74], [0.41, 3.71], [0.62, 3.57], [0.64, 3.4], [0.52, 3.4], [0.26, 3.58]], s * 0.2, s * 0.345, { bev: 0.025, rot: [0, 0, -s * 12] });
    p.box('armor', [s * 0.352, 3.77, 0.19], [0.06, 0.24, 0.2], { bev: 0.02 });
  }
}

function buildPod(k) {
  const p = part('pod' + k);
  const W = 0.7, H = 0.58, D = 0.68, F = D / 2;
  // Octagonal shell with a 3 x 2 grid of launch tubes in front.
  const shell = [[-0.35, 0.2], [-0.27, 0.29], [0.27, 0.29], [0.35, 0.2], [0.35, -0.2], [0.27, -0.29], [-0.27, -0.29], [-0.35, -0.2]];
  p.slab('armor', 'z', shell, -F, F, { bev: 0.03 });
  for (const x of [-0.185, 0, 0.185]) for (const y of [-0.115, 0.115]) p.box('joint', [x, y, F], [0.135, 0.155, 0.012], flat);
  // Panel lines and rivet on the sides.
  for (const s of [-1, 1]) {
    p.box('armorDark', [s * W / 2, 0, 0.18], [0.012, 0.4, 0.035], flat);
    p.box('armorDark', [s * W / 2, -0.04, -0.08], [0.012, 0.035, 0.5], flat);
    p.box('armorDark', [s * W / 2, 0.13, -0.24], [0.012, 0.055, 0.055], flat);
    p.box('rust', [s * W / 2, 0.02, -0.02], [0.012, 0.055, 0.08], flat);
    for (const y of [-0.19, 0.2]) p.box('armorDark', [s * 0.25, y, -F], [0.055, 0.055, 0.012], flat);
  }
  // Metal mount set into the back.
  p.box('joint', [0, -0.12, -F], [0.34, 0.35, 0.02], flat);
  p.box('metal', [0, -0.15, -F - 0.02], [0.25, 0.27, 0.12], { bev: 0.03 });
}

function buildArm(k, s) {
  const up = part('upperArm' + k), fo = part('foreArm' + k), ha = part('hand' + k);
  up.tube('joint', [0, -0.4, 0], 0.15, 0.8, 'y', { sides: 8 });
  up.box('armor', [0, -0.44, 0], [0.44, 0.38, 0.42], { bev: 0.05, bot: [0.92, 0.92] });
  fo.tube('joint', [0, 0, 0], 0.15, 0.36, 'x', { sides: 8 });
  for (const f of [-1, 1]) fo.cap('armor', [f * 0.2, 0, 0], 0.14, f);
  // Heavy forearm: elbow end, gauntlet, then a narrower wrist.
  fo.box('armor', [0, -0.45, 0], [0.5, 0.54, 0.52], { bev: 0.06, bot: [0.92, 0.92] });
  fo.box('armorDark', [0, -0.3, 0], [0.505, 0.03, 0.525], flat);
  fo.box('joint', [s * 0.25, -0.24, 0.06], [0.012, 0.05, 0.1], flat);
  fo.tube('joint', [0, -0.78, 0], 0.15, 0.2, 'y', { sides: 8 });
  // Fists use the gun's axes: +Z along the barrel. The right one holds the pistol grip, the left one cups the barrel.
  if (k === 'R') {
    ha.box('armor', [0, 0, -0.1], [0.3, 0.34, 0.2], { bev: 0.04 });
    for (const y of [-0.11, 0, 0.11]) ha.box('armor', [0, y, 0.08], [0.28, 0.085, 0.15], { bev: 0.02 });
  } else {
    ha.box('armor', [0.03, 0, 0], [0.2, 0.32, 0.34], { bev: 0.04 });
    for (const z of [-0.12, 0, 0.12]) ha.box('armor', [-0.14, -0.15, z], [0.24, 0.1, 0.09], { bev: 0.02 });
  }
}

function buildHips() {
  const p = part('hips', HIPS);
  p.slab('armor', 'z', [[-0.5, 2.3], [0.5, 2.3], [0.5, 2.12], [0.24, 1.78], [-0.24, 1.78], [-0.5, 2.12]], -0.29, 0.31, { bev: 0.05 });
  for (const [f, z] of [[-1, -0.29], [1, 0.31]]) {
    p.slab('armor', 'z', [[-0.22, 2.2], [0.22, 2.2], [0.22, 1.98], [0.14, 1.75], [-0.14, 1.75], [-0.22, 1.98]], z - f * 0.03, z + f * 0.05, { bev: 0.02 });
    p.box('armor', [0, 2.24, z + f * 0.03], [0.32, 0.14, 0.1], { bev: 0.02 });
  }
  for (const [, s] of SIDES) {
    // Hip plates hanging over the thighs: side and rear.
    p.slab('armor', 'x', [[-0.16, 2.24], [0.2, 2.24], [0.2, 2.02], [0.1, 1.84], [-0.06, 1.84], [-0.16, 2.02]], s * 0.72, s * 0.8, { bev: 0.02, rot: [0, 0, s * 10] });
    p.box('armor', [s * 0.67, 2.08, -0.3], [0.13, 0.42, 0.13], { bev: 0.03, rot: [6, 0, s * 14] });
  }
}

function buildLeg(k, s) {
  const th = part('thigh' + k), sh = part('shin' + k), fo = part('foot' + k, [0, ANKLE, ANKLE_Z]);
  th.tube('metal', [0, 0, 0], 0.2, 0.46, 'x', { sides: 8 });
  th.slab('armor', 'x', [[-0.22, 0], [0.28, 0.04], [0.42, -0.1], [0.42, -0.4], [0.28, -0.5], [-0.1, -0.5], [-0.22, -0.38]], -0.27, 0.27, { bev: 0.05 });
  th.box('armorDark', [s * 0.27, -0.3, 0.02], [0.012, 0.3, 0.035], flat);
  // Knee: exposed joint, with a loose pad standing off in front.
  sh.tube('joint', [0, 0, 0], 0.14, 0.44, 'x', { sides: 8 });
  for (const f of [-1, 1]) sh.cap('metal', [f * 0.23, 0, 0], 0.12, f);
  sh.box('metal', [0, 0, -0.13], [0.2, 0.17, 0.08], { bev: 0.02 });
  sh.slab('armor', 'x', [[0.34, 0.1], [0.53, 0.07], [0.55, -0.2], [0.47, -0.41], [0.3, -0.38], [0.23, -0.29], [0.23, -0.06]], -0.27, 0.27, { bev: 0.05 });
  // Shin flaring toward the ankle, rounded calf over it, plates front and back.
  sh.slab('armor', 'x', [[0.05, -0.25], [0.32, -0.32], [0.42, -0.78], [0.42, -0.88], [-0.24, -0.88], [-0.34, -0.8], [-0.24, -0.4]], -0.3, 0.3, { bev: 0.05 });
  sh.slab('armor', 'x', [[-0.2, -0.14], [0.1, -0.14], [0.19, -0.25], [0.19, -0.42], [0, -0.61], [-0.16, -0.58], [-0.32, -0.45], [-0.32, -0.25]], -0.345, 0.345, { bev: 0.05 });
  sh.box('armor', [0, -0.67, 0.39], [0.54, 0.38, 0.14], { bev: 0.04, top: [0.86, 0.9] });
  sh.box('armor', [0, -0.71, -0.31], [0.4, 0.26, 0.1], { bev: 0.03 });
  sh.box('armorDark', [s * 0.3, -0.74, -0.06], [0.012, 0.22, 0.035], flat);
  if (s > 0) sh.box('rust', [s * 0.346, -0.36, -0.1], [0.012, 0.07, 0.07], flat);
  sh.tube('joint', [0, -0.95, 0], 0.17, 0.26, 'y', { sides: 8 });
  for (const f of [-1, 1]) sh.cap('armor', [f * 0.27, -SHIN + 0.02, 0], 0.13, f);
  // Foot: sloped front with three toes, and a separate heel block.
  fo.box('joint', [0, 0.12, -0.04], [0.44, 0.2, 0.4], flat);
  fo.slab('armor', 'x', [[0.05, 0], [0.05, 0.14], [0.2, 0.33], [0.34, 0.33], [0.6, 0.25], [0.6, 0]], -0.35, 0.35, { bev: 0.04 });
  for (const x of [-0.24, 0, 0.24]) fo.slab('armor', 'x', [[0.52, 0], [0.52, 0.25], [0.66, 0.23], [0.77, 0.18], [0.77, 0]], x - 0.095, x + 0.095, { bev: 0.02 });
  fo.slab('armor', 'x', [[-0.43, 0], [-0.43, 0.19], [-0.36, 0.27], [-0.24, 0.27], [-0.14, 0.12], [-0.14, 0]], -0.29, 0.29, { bev: 0.04 });
}

// Barrel along +Z with its axis at the origin's height. Grips are where the fists go.
const GRIPS = { R: [0, -0.33, -0.06], L: [0.2, -0.12, 1.08] };
function buildGun() {
  const p = part('gun');
  const around = (count, r, y, fn) => {
    for (let i = 0; i < count; i++) {
      const a = i / count * Math.PI * 2;
      fn([Math.sin(a) * r, y + Math.cos(a) * r], -a * 180 / Math.PI, i);
    }
  };
  // Stock, receiver, pistol grip.
  p.box('metal', [0, 0.02, -0.36], [0.2, 0.24, 0.28], { bev: 0.03 });
  p.box('joint', [0, 0, -0.17], [0.12, 0.14, 0.14], flat);
  p.box('metal', [0, 0, 0.36], [0.27, 0.28, 0.94], { bev: 0.04 });
  for (const s of [-1, 1]) for (const [y, z, h, d] of [[0.03, 0.05, 0.1, 0.08], [0, 0.2, 0.1, 0.06]]) p.box('joint', [s * 0.136, y, z], [0.012, h, d], flat);
  p.box('joint', [0, -0.26, -0.03], [0.14, 0.34, 0.14], flat);
  // Drum: ember belt with hot shells between two steel plates.
  const DY = -0.33;
  p.tube('metal', [0, DY, 0.34], 0.34, 0.09, 'z', { sides: 14 });
  p.tube('ember', [0, DY, 0.5], 0.31, 0.26, 'z', { sides: 14 });
  around(9, 0.31, DY, ([x, y], deg) => p.box('glowHot', [x, y, 0.5], [0.09, 0.03, 0.22], { ...flat, rot: [0, 0, deg] }));
  p.tube('metal', [0, DY, 0.72], 0.36, 0.17, 'z', { sides: 14 });
  p.tube('metalDark', [0, DY, 0.81], 0.24, 0.02, 'z', { sides: 14, line: false });
  p.box('glow', [0, DY + 0.12, 0.822], [0.05, 0.05, 0.01], flat);
  // Heat tube above the receiver.
  p.box('joint', [0, 0.2, 0.62], [0.1, 0.16, 0.36], flat);
  p.tube('metal', [0, 0.32, 0.5], 0.125, 0.18, 'z', { sides: 8 });
  p.tube('ember', [0, 0.32, 0.88], 0.095, 0.6, 'z', { sides: 8 });
  around(4, 0.09, 0.32, ([x, y], deg) => { for (const z of [0.69, 0.84, 0.99, 1.12]) p.box('glowHot', [x, y, z], [0.07, 0.02, 0.1], { ...flat, rot: [0, 0, deg] }); });
  p.tube('glow', [0, 0.32, 1.23], 0.12, 0.1, 'z', { sides: 8 });
  p.tube('glowHot', [0, 0.32, 1.285], 0.075, 0.02, 'z', { sides: 8, line: false });
  // Barrel shroud with long hot slots, glowing ring, flared muzzle.
  p.tube('metalDark', [0, 0, 0.9], 0.16, 0.2, 'z', { sides: 8 });
  p.tube('metal', [0, 0, 1.38], 0.215, 0.8, 'z', { sides: 8 });
  around(4, 0.198, 0, ([x, y], deg) => {
    p.box('ember', [x, y, 1.36], [0.13, 0.02, 0.62], { ...flat, rot: [0, 0, deg] });
    p.box('glowHot', [x * 1.03, y * 1.03, 1.36], [0.05, 0.02, 0.52], { ...flat, rot: [0, 0, deg] });
  });
  p.tube('glowHot', [0, 0, 1.83], 0.232, 0.08, 'z', { sides: 8 });
  p.tube('glow', [0, 0, 1.89], 0.218, 0.05, 'z', { sides: 8, line: false });
  p.tube('metal', [0, 0, 2.1], 0.195, 0.36, 'z', { r1: 0.215, sides: 8 });
  p.tube('metalLight', [0, 0, 2.31], 0.24, 0.1, 'z', { sides: 8 });
  p.tube('joint', [0, 0, 2.362], 0.165, 0.01, 'z', { sides: 8, line: false });
}

buildHips();
buildTorso();
buildHead();
buildGun();
for (const [k, s] of SIDES) { buildPod(k); buildArm(k, s); buildLeg(k, s); addJet(part('jet' + k), [0, -0.77, -0.64]); addFlash(part('blast' + k), 1.1); }
addFlash(part('muzzle'));
BLASTS.forEach((_, i) => addExplosion(part('boom' + i), 1.3));

// ---------------------------------------------------------------------------
// Posing. A pose is given in model space; two-bone IK turns hand and foot targets into joint rotations.
// ---------------------------------------------------------------------------
const REST_GUN = { p: sub([-0.53, 2.46, 0.68], TORSO), q: qlook([0.88, -0.33, 0.34]) };   // relative to the torso
const restElbow = s => [s * 0.5, -0.4, -0.8];     // the way an elbow points, relative to the torso
const restFoot = s => ({ p: [s * 0.86, ANKLE, ANKLE_Z], q: euler([0, s * 10, 0]) });

// pose: { hips: offset, lean: torso rotation, head: rotation, feet: { L, R }, elbow?: { L, R },
//         gun?: { p, q }, or hold?: offset from the rest hold, pelvis?: hips rotation, pods?: { q: rotation, L, R: recoil },
//         fire?: { jet, muzzle, L, R, booms: [] }: flame sizes, 0 when missing, hands?: { L, R: { p, q } } off the gun }
function solve(pose) {
  const out = {};
  const hipsP = add(HIPS, pose.hips);
  const hipsQ = pose.pelvis || ID, torsoQ = pose.lean;
  const inHips = p => add(hipsP, qrot(hipsQ, sub(p, HIPS)));
  const torsoP = inHips(TORSO);
  const inTorso = p => add(torsoP, qrot(torsoQ, p));
  const fire = { jet: 0, muzzle: 0, L: 0, R: 0, ...pose.fire };
  out.hips = { t: hipsP, q: hipsQ };
  out.torso = { q: qmul(qinv(hipsQ), torsoQ) };
  out.head = { q: qmul(qinv(torsoQ), pose.head) };
  const gun = pose.gun || { p: inTorso(add(REST_GUN.p, pose.hold || [0, 0, 0])), q: qmul(torsoQ, REST_GUN.q) };
  out.gun = { t: qrot(qinv(torsoQ), sub(gun.p, torsoP)), q: qmul(qinv(torsoQ), gun.q) };
  out.muzzle = { s: fire.muzzle };
  BLASTS.forEach((_, i) => { out['boom' + i] = { s: fire.booms?.[i] || 0 }; });
  for (const [k, s] of SIDES) {
    out['jet' + k] = { s: fire.jet };
    out['blast' + k] = { s: fire[k] };
    out['pod' + k] = { t: add(sub(podAt(s), TORSO), [0, 0, -0.14 * (pose.pods?.[k] || 0)]), q: pose.pods?.q || ID };
    const hand = pose.hands?.[k] || { p: add(gun.p, qrot(gun.q, GRIPS[k])), q: gun.q };
    rig.arm(out, k, s, hand, pose.elbow?.[k] || restElbow(s), { p: torsoP, q: torsoQ });
    rig.leg(out, k, s, pose.feet[k], { p: hipsP, q: hipsQ });
  }
  return out;
}

const TAU = Math.PI * 2;
const standing = () => ({ L: restFoot(1), R: restFoot(-1) });

// Side-on stance with the gun levelled at +Z beside the right hip, clear of the body. aim: 0 = rest, 1 = levelled;
// kick: the gun's recoil; drop: how far the knees give; rock: degrees the chest is thrown back.
function aimed(aim, kick, drop = 0, rock = 0) {
  const lean = nlerp(ID, euler([4 - 9 * kick - rock, -54, 0]), aim);
  const hips = [0, -0.1 * aim - drop, -0.1 * kick];
  const torsoP = add(TORSO, hips);
  const rest = { p: add(torsoP, qrot(lean, REST_GUN.p)), q: qmul(lean, REST_GUN.q) };
  const level = { p: [-0.83, 2.49 - drop, 0.44 - 0.12 * kick], q: euler([-7 * kick, 0, 0]) };
  return {
    hips, lean,
    elbow: { R: lerp(restElbow(-1), [-0.63, -0.16, -0.42], aim) },
    head: euler([2 * aim, 0, 0]),
    // Mid-swing the gun bows inward and up: clear of the hip plate and within the left arm's reach.
    gun: { p: add(lerp(rest.p, level.p, aim), mul([0.15, 0.06, -0.06], 4 * aim * (1 - aim))), q: nlerp(rest.q, level.q, aim) },
    feet: standing(),
  };
}

// How it falls (see collapse in mech-kit.mjs).
const inGun = k => ({ p: add(REST_GUN.p, qrot(REST_GUN.q, GRIPS[k])), q: REST_GUN.q });
const FALL = {
  hips: HIPS, torso: TORSO, hip, leg: THIGH + SHIN, shoulder, arm: UPPER + FORE, foot: restFoot,
  hands: { L: inGun('L'), R: inGun('R') }, weapon: REST_GUN,
  dropped: { p: [-2.15, 0.37, 0.35], q: qmul(qlook([-0.12, 0, 1]), euler([0, 0, 90])) },
  clear: [-0.12, 0.12, 0.3], toes: 0.68, knees: [1.24, -0.35], ankle: [0.62, 0.46, -1.05],
  prone: [0.84, 0.35], heel: [0.62, 0.46, -1.9], palms: { L: [1.5, 0.21, 2.6], R: [-1.42, 0.18, 2.45] },
};

// Clip names match the game's sheet animations. Looping clips end on their first pose.
const CLIPS = {
  idle: { time: 2, frames: 24, pose: t => ({
    hips: [0, -0.025 + 0.025 * Math.cos(t * TAU), 0],
    lean: euler([1.2 * Math.sin(t * TAU), 0, 0]),
    head: euler([0, 5 * Math.sin(t * TAU), 0]),
    feet: standing(),
  }) },
  walking: { time: 1, frames: 24, pose: t => {
    const foot = (s, ph) => walkFoot(restFoot(s), ph, { x: s * 0.66, step: 0.52, lift: 0.34, pitch: 16 });
    const sway = Math.sin(t * TAU);
    return {
      hips: [0.05 * sway, -0.15 + 0.05 * Math.cos(t * TAU * 2 + Math.PI), 0],
      lean: euler([5, 7 * Math.cos(t * TAU), -2 * sway]),
      head: euler([2, 0, 0]),
      hold: [0.13, 0.08, 0.22],                       // carried higher and further out, clear of the rising thighs
      elbow: { L: [0.66, 0.49, -0.28], R: [-0.66, 0.49, -0.28] },
      feet: { L: foot(1, t), R: foot(-1, t + 0.5) },
    };
  } },
  // Turns side-on, levels the gun, fires at frame 10 of 24 and settles back.
  attack: { time: 0.8, frames: 24, pose: t => {
    const aim = smooth(t / 0.32) * (1 - smooth((t - 0.68) / 0.32));
    return { ...aimed(aim, burst(t, 10 / 24, 14) * aim), fire: { muzzle: burst(t, 10 / 24, 16) } };
  } },
  // Jetpack flight: body pitched forward, legs trailing, gun carried in front.
  fly: { time: 0.8, frames: 24, pose: t => {
    const w = Math.sin(t * TAU), v = Math.cos(t * TAU);
    const trail = (s, y, z, pitch) => ({ p: [s * 0.56, y + 0.03 * w, z], q: euler([pitch, s * 6, 0]) });
    return {
      hips: [0, 0.42 + 0.04 * w, 0],
      pelvis: euler([20, 0, 0]),
      lean: euler([26 + 1.5 * v, 0, 2 * w]),
      head: euler([4, 0, 0]),
      hold: [0.13, 0.08, 0.22],
      elbow: { L: [0.66, 0.49, -0.28], R: [-0.66, 0.49, -0.28] },
      feet: { L: trail(1, 1.05, -0.78, 48), R: trail(-1, 0.84, -0.62, 38) },
      fire: { jet: flicker(t) },
    };
  } },
  // Rocket salvo: braces low, swings both pods onto the target, launches right, left, then both with the gun.
  special: { time: 1.2, frames: 36, pose: t => {
    const aim = smooth(t / 0.22) * (1 - smooth((t - 0.78) / 0.22));
    const last = burst(t, 21 / 36, 14), R = burst(t, 10 / 36, 18) + last, L = burst(t, 15 / 36, 18) + last;
    const pose = aimed(aim, last * aim, 0.12 * aim, 1.2 * (L + R));
    return {
      ...pose,
      pods: { q: nlerp(ID, qmul(qinv(pose.lean), euler([-4, 0, 0])), aim), L, R },
      fire: { muzzle: last, L, R },
    };
  } },
  // Hit and staggering, down on its knees, then face down beside its gun. Ends lying there.
  death: { time: 2, frames: 40, pose: t => {
    const { weapon, ...pose } = collapse(t, FALL);
    const elbow = s => lerp(restElbow(s), [s, 0.1, -0.25], smooth(t / 0.6));
    return { ...pose, gun: weapon, elbow: { L: elbow(1), R: elbow(-1) }, fire: { booms: blasts(t) } };
  } },
};

mech.write({ clips: CLIPS, solve });
if (process.argv.includes('--check')) {
  const body = ['torso', 'hips', 'thighL', 'thighR'];
  const skip = (joint, c) => joint === 'torso' && Math.abs(c[0]) > 0.75;   // the arms hang inside the pauldrons
  mech.report({ clips: CLIPS, solve, groups: {
    armR: [['foreArmR', 'handR'], body, { skip }], armL: [['foreArmL', 'handL'], body, { skip }], gun: [['gun'], body, { skip }],
  } });
}
