// Builds the low-poly 3D model of Portador Dourado (id portador-dourado): an upright golden Kaiju with ivory spines and a green star core.
// Usage: node tools/models/build-portador-dourado-model.mjs [--check]     (--check prints how far limbs, jaw and spines sink into
//                                                                          the body, and the lowest point)
// Outputs:
//   - assets/models/portador-dourado.glb          (glTF 2.0: rigid node rig with the idle, walking and death clips; it never attacks)
//   - assets/models/portador-dourado-viewer.html  (viewer.html with the model embedded; opens straight from disk)
//
// "L" is the character's left (+X). Proportions are measured on the reference image.

import { add, sub, mul, cross, len, norm, lerp, smooth, track, qmul, qinv, qrot, nlerp, euler, flat, createMech, SIDES, solveLimb, plate, leaf, muscle, horn, claw as kitClaw, mirrorX as S } from './mech-kit.mjs';

// Colours sampled from the reference. `edges` gives a material a lighter top and a darker underside on its bevels.
const MATERIALS = {
  gold:       { color: 0xf8aa0a },
  goldLight:  { color: 0xffc42e },
  goldDark:   { color: 0xc8780a },
  brown:      { color: 0x935612 },
  brownLight: { color: 0xb8730f },
  brownDark:  { color: 0x553419 },
  ivory:      { color: 0xf8e6a8 },
  ivoryLight: { color: 0xfff8dc },
  ivoryDark:  { color: 0xc9a35a },
  maw:        { color: 0x17430f },
  glow:       { color: 0x62f51c, emissive: 0x3cb808 },
  glowHot:    { color: 0xf2ffd4, emissive: 0xd2ff90 },
  outline:    { color: 0x1e1006, unlit: true },
};

const mech = createMech({
  name: 'portador-dourado', title: 'Portador Dourado', materials: MATERIALS, outline: 0.026,
  edges: { gold: ['goldLight', 'goldDark'], goldDark: ['gold', 'brown'], brown: ['brownLight', 'brownDark'], ivory: ['ivoryLight', 'ivoryDark'] },
});
const { node, part } = mech;

// ---------------------------------------------------------------------------
// Rig. Joint positions are in model space at rest; body geometry is drawn in model space, limbs hang down their joints' own -Y.
// ---------------------------------------------------------------------------
const HIPS = [0, 1.86, -0.05], TORSO = [0, 2.12, -0.05], NECK = [0, 3.1, 0.12], HEAD = [0, 3.5, 0.46], JAW = [0, 3.42, 0.6];
const CORE = [0, 2.72, 0.62], EYES = [0, 3.63, 0.94], THROAT = [0, 3.38, 0.86];
const UPPER = 0.74, FORE = 0.8, THIGH = 0.84, SHIN = 0.88, ANKLE = 0.4;
const shoulder = s => [s * 0.88, 2.92, -0.1], hip = s => [s * 0.4, 1.82, -0.05], padAt = s => [s * 0.8, 3.0, -0.1];
// Spines down the back: joint they hang from, base, bend, tip, width, depth.
const SPINES = [
  ['neck', [0, 3.6, 0.06], [0, 3.78, -0.36], [0, 3.86, -0.96], 0.4, 0.48],
  ['torso', [0, 3.16, -0.42], [0, 3.32, -0.88], [0, 3.22, -1.5], 0.54, 0.62],
  ['torso', [0, 2.72, -0.56], [0, 2.74, -0.98], [0, 2.46, -1.48], 0.52, 0.6],
  ['hips', [0, 2.24, -0.38], [0, 2.14, -0.76], [0, 1.78, -1.12], 0.42, 0.46],
];

node('portador-dourado', null);
node('hips', 'portador-dourado', HIPS);
node('torso', 'hips', sub(TORSO, HIPS));
node('neck', 'torso', sub(NECK, TORSO));
node('head', 'neck', sub(HEAD, NECK));
node('jaw', 'head', sub(JAW, HEAD));
node('eyes', 'head', sub(EYES, HEAD));
node('throat', 'head', sub(THROAT, HEAD));
node('tongue', 'jaw');
node('core', 'torso', sub(CORE, TORSO));
const ORIGIN = { hips: HIPS, torso: TORSO, neck: NECK };
SPINES.forEach(([from, base], i) => node('spine' + i, from, sub(base, ORIGIN[from])));
for (const [k, s] of SIDES) {
  node('pad' + k, 'torso', sub(padAt(s), TORSO));
  mech.armJoints(k, sub(shoulder(s), TORSO), UPPER, FORE);
  mech.legJoints(k, sub(hip(s), HIPS), THIGH, SHIN);
}

// ---------------------------------------------------------------------------
// Organic shapes on top of the kit's convex solids
// ---------------------------------------------------------------------------
const claw = (p, pts, r) => kitClaw(p, 'ivory', pts, r);

// ---------------------------------------------------------------------------
// Geometry
// ---------------------------------------------------------------------------
function buildBody() {
  const t = part('torso', TORSO), h = part('hips', HIPS);
  // Dark trunk: rib cage leaning forward, narrow waist, pelvis.
  t.slab('brown', 'z', [[-0.4, 3.24], [0.4, 3.24], [0.7, 3.04], [0.7, 2.76], [0.46, 2.3], [-0.46, 2.3], [-0.7, 2.76], [-0.7, 3.04]], -0.58, 0.5, { bev: 0.2, rot: [10, 0, 0] });
  t.slab('brown', 'x', [[-0.36, 1.95], [-0.46, 2.4], [0.36, 2.5], [0.3, 1.95]], -0.42, 0.42, { bev: 0.14 });
  h.slab('brownDark', 'z', [[-0.42, 2.02], [0.42, 2.02], [0.46, 1.78], [0.14, 1.46], [-0.14, 1.46], [-0.46, 1.78]], -0.36, 0.24, { bev: 0.12 });
  // Chevrons of the belly, each overlapping the one below.
  leaf(h, 'brown', [0, 2.04, 0.22], [0, -1, -0.1], [0, 0, 1], 0.56, 0.6, 0.14);
  for (const [y, z, w, mat] of [[2.08, 0.33, 0.34, 'goldDark'], [2.27, 0.4, 0.38, 'gold'], [2.46, 0.47, 0.42, 'gold']]) {
    plate(t, mat, [[-w, 0.12], [w, 0.12], [w * 0.92, -0.02], [0, -0.22], [-w * 0.92, -0.02]], [0, y, z], [0, 1, 0.22], [0, -0.22, 1], 0.13, { bev: 0.05 });
  }
  for (const s of [-1, 1]) {
    // Pectorals framing the core, collar and lats.
    plate(t, 'gold', [[-0.06, -0.3], [0.2, -0.36], [0.5, -0.24], [0.62, 0.06], [0.42, 0.26], [0, 0.24]].map(([x, y]) => [s * x, y]), [s * 0.08, 2.76, 0.5], [0, 1, -0.06], [s * 0.32, 0.06, 1], 0.3, { bev: 0.08 });
    leaf(t, 'gold', [s * 0.06, 2.98, 0.42], [s, 0.34, -0.42], [s * 0.2, 0.6, 0.8], 0.72, 0.3, 0.16);
    leaf(t, 'goldDark', [s * 0.62, 2.72, 0.12], [s * -0.4, -1, 0.05], [s, -0.1, 0.35], 0.6, 0.42, 0.14);
    // Back: shoulder blades and the long muscles beside the spine.
    leaf(t, 'gold', [s * 0.2, 3.26, -0.36], [s * 0.72, -0.75, -0.2], [s * 0.35, 0.4, -1], 0.66, 0.42, 0.18);
    leaf(t, 'gold', [s * 0.18, 2.88, -0.6], [s * 0.5, -0.85, 0.2], [s * 0.3, 0, -1], 0.62, 0.4, 0.18);
    leaf(t, 'goldDark', [s * 0.16, 2.5, -0.48], [s * 0.3, -0.9, 0.2], [s * 0.3, -0.1, -1], 0.56, 0.36, 0.14);
    leaf(h, 'brown', [s * 0.36, 2.06, -0.28], [s * -0.5, -0.9, -0.1], [s * 0.1, -0.1, -1], 0.6, 0.34, 0.14);
    muscle(t, 'gold', [s * 0.36, 3.16, -0.06], [s, -0.42, -0.1], [0, 1, 0.1], 0.5, 0.66, 0.24);
  }
}

// The star: a gem in a dark socket, with four long points and small rays between them.
function buildCore() {
  const t = part('torso', TORSO), c = part('core', CORE), [, y, z] = CORE, n = [0, -0.05, 1];
  const gem = (rx, ry) => [[-rx, 0], [0, ry], [rx, 0], [0, -ry]];
  plate(t, 'brownDark', gem(0.36, 0.4), [0, y - 0.02, z - 0.16], [0, 1, 0.05], n, 0.32, { bev: 0.05 });
  plate(c, 'glow', gem(0.27, 0.3), [0, y, z + 0.02], [0, 1, 0.05], n, 0.16, { bev: 0.06, line: false });
  plate(c, 'glowHot', gem(0.15, 0.18), [0, y, z + 0.07], [0, 1, 0.05], n, 0.14, { bev: 0.06, line: false });
  for (let i = 0; i < 8; i++) {
    const a = i / 8 * Math.PI * 2, main = i % 2 === 0, far = main ? (i % 4 ? 0.42 : 0.42) : 0.29, d = [Math.cos(a), Math.sin(a), 0];
    const at = (r, dz) => add(CORE, add(mul(d, r), [0, 0, dz]));
    c.pipe('glow', at(0.1, 0.05), at(far, 0.05), main ? 0.12 : 0.08, 0.006, { sides: 4, line: false });
    if (main) c.pipe('glowHot', at(0.06, 0.13), at(far * 0.8, 0.09), 0.065, 0.005, { sides: 4, line: false });
  }
}

function buildHead() {
  const n = part('neck', NECK), d = part('head', HEAD), j = part('jaw', JAW), l = part('tongue', JAW), e = part('eyes', EYES), g = part('throat', THROAT);
  n.pipe('brownDark', [0, 3.0, 0.0], [0, 3.6, 0.44], 0.34, 0.22, { sides: 8 });
  for (const s of [-1, 1]) leaf(n, 'brown', [s * 0.26, 3.52, 0.24], [s * 0.1, -0.9, -0.3], [s, 0.1, 0.3], 0.52, 0.26, 0.1);
  // Skull and tapering muzzle.
  d.slab('gold', 'x', [[0.24, 3.46], [0.2, 3.74], [0.42, 3.94], [0.74, 3.92], [1.0, 3.76], [0.98, 3.5], [0.7, 3.42]], -0.33, 0.33, { bev: 0.12, narrow: 0.2 });
  d.slab('gold', 'x', [[0.86, 3.45], [0.86, 3.8], [1.04, 3.79], [1.3, 3.66], [1.38, 3.55], [1.34, 3.45]], -0.19, 0.19, { bev: 0.07, narrow: 0.45 });
  leaf(d, 'goldLight', [0, 3.7, 1.32], [0, 0.3, -1], [0, 1, 0.3], 0.5, 0.16, 0.07);
  for (const s of [-1, 1]) {
    d.box('brownDark', [s * 0.09, 3.625, 1.345], [0.05, 0.04, 0.06], { ...flat, rot: [30, s * 20, s * 30] });
    // Slanted glowing eye under a heavy brow that runs back into the side spike.
    const normal = norm([s * 0.42, 0.14, 0.9]);
    const eye = (p, mat, w, h, out, o) => plate(p, mat, [[-0.5 * w, -0.1 * h], [-0.1 * w, 0.5 * h], [0.5 * w, 0.45 * h], [0.3 * w, -0.4 * h], [-0.2 * w, -0.5 * h]].map(([x, y]) => [s * x, y]),
      add([s * 0.265, 3.63, 0.99], mul(normal, out)), [s * -0.5, 1, 0], normal, 0.1, { bev: 0.02, line: false, ...o });
    eye(d, 'brownDark', 0.36, 0.2, 0);
    eye(e, 'glow', 0.3, 0.15, 0.025);
    eye(e, 'glowHot', 0.17, 0.075, 0.04);
    leaf(d, 'gold', [s * 0.03, 3.7, 1.18], [s * 0.5, 0.3, -0.62], [s * 0.3, 1, 0.55], 0.8, 0.26, 0.13);
    // Cheek guard over the hinge of the jaw.
    leaf(d, 'gold', [s * 0.23, 3.5, 0.98], [s * 0.24, -0.02, -0.9], [s, 0, 0.25], 0.72, 0.3, 0.12);
    // Side spikes of the crown, sweeping up, out and back; fins below them.
    horn(d, 'ivory', [[0.21, 3.82, 0.6], [0.4, 4.08, 0.28], [0.7, 4.34, -0.18]].map(v => S(s, v)), [0.27, 0.22, 0.015], [0.3, 0.23, 0.015], [0, 0, 1]);
    horn(d, 'ivory', [[0.32, 3.56, 0.5], [0.46, 3.66, 0.36], [0.6, 3.84, 0.14]].map(v => S(s, v)), [0.18, 0.15, 0.015], [0.14, 0.1, 0.015], [0, 0, 1]);
    // Upper fangs.
    for (const [x, z, l, r] of [[0.125, 1.28, 0.15, 0.042], [0.17, 1.12, 0.1, 0.036], [0.18, 0.98, 0.1, 0.034]]) {
      d.pipe('ivoryLight', [s * x, 3.48, z], [s * x, 3.46 - l, z + 0.01], r, 0.004, { sides: 5, line: false });
    }
    // Lower jaw: one ramus each side, converging on the chin.
    j.slab('gold', 'x', [[0.5, 3.44], [0.7, 3.42], [0.84, 3.3], [0.8, 3.14], [0.62, 3.16], [0.48, 3.28]], s * 0.12, s * 0.25, { bev: 0.04 });
    j.beam('gold', [s * 0.18, 3.235, 0.74], [s * 0.1, 3.27, 1.15], 0.14, { bev: 0.04 });
    for (const [x, z, l, r] of [[0.075, 1.18, 0.1, 0.034], [0.14, 1.02, 0.07, 0.03]]) j.pipe('ivoryLight', [s * x, 3.33, z], [s * x, 3.34 + l, z], r, 0.004, { sides: 5, line: false });
  }
  j.slab('gold', 'x', [[1.06, 3.18], [1.04, 3.34], [1.22, 3.36], [1.26, 3.28], [1.18, 3.17]], -0.11, 0.11, { bev: 0.05 });
  j.slab('goldDark', 'x', [[0.62, 3.15], [0.62, 3.24], [1.12, 3.27], [1.12, 3.19]], -0.13, 0.13, flat);
  l.slab('glow', 'x', [[0.62, 3.24], [0.62, 3.3], [1.08, 3.33], [1.1, 3.27]], -0.11, 0.11, flat);      // lit tongue
  // Lit throat behind the teeth.
  g.box('glow', [0, 3.36, 0.72], [0.36, 0.26, 0.08], flat);
  g.box('glowHot', [0, 3.35, 0.765], [0.16, 0.13, 0.03], flat);
  d.box('maw', [0, 3.435, 1.02], [0.3, 0.04, 0.6], flat);
  // Central spike of the crown.
  horn(d, 'ivory', [[0, 3.82, 0.92], [0, 4.1, 0.74], [0, 4.46, 0.56]], [0.24, 0.29, 0.015], [0.26, 0.22, 0.015], [1, 0, 0]);
}

// Ivory blades sweeping backward from golden roots.
function buildSpines() {
  SPINES.forEach(([, base, up, tip, w, d], i) => {
    const p = part('spine' + i, base), back = norm(sub(up, base));
    horn(p, 'gold', [sub(base, mul(back, 0.12)), add(base, mul(back, 0.24))], [w * 1.15, w * 0.95], [d * 1.12, d * 0.86], [1, 0, 0], { bev: w * 0.3 });
    const drop = mul(norm(cross(back, [1, 0, 0])), d * 0.2), under = v => add(v, back[2] < 0 && drop[1] > 0 ? mul(drop, -1) : drop);
    horn(p, 'gold', [under(base), under(up), add(up, mul(sub(tip, up), 0.72))], [w * 0.88, w * 0.8, 0.015], [d * 0.8, d * 0.5, 0.015], [1, 0, 0]);
    horn(p, 'ivory', [base, up, tip], [w * 0.8, w * 0.94, 0.015], [d * 0.84, d * 0.56, 0.015], [1, 0, 0]);
  });
}

// Shoulder guard: a golden dome with a lip, and the ivory spike sweeping up and back out of it.
function buildPad(k, s) {
  const p = part('pad' + k, padAt(s));
  muscle(p, 'gold', [s * 0.92, 2.95, -0.12], [0, 0, 1], [s * 0.55, 1, 0], 0.74, 1.0, 0.44, { n: 12, bev: 0.18 });
  muscle(p, 'gold', [s * 1.12, 2.82, -0.12], [0, 0, 1], [s, 0.7, 0], 0.5, 1.0, 0.24, { bev: 0.1 });
  horn(p, 'ivory', [[0.9, 3.08, -0.06], [1.16, 3.27, -0.28], [1.42, 3.5, -0.66]].map(v => S(s, v)), [0.34, 0.32, 0.015], [0.46, 0.36, 0.015], [0, 0, 1]);
}

// Arms: local +Z is the side the elbow points to, and -s * X is outward.
function buildArm(k, s) {
  const u = part('upperArm' + k), f = part('foreArm' + k), h = part('hand' + k), o = -s;
  muscle(u, 'brown', [0, -0.14, 0], [0, 1, 0], [1, 0, 0], 0.4, 0.56, 0.38);
  muscle(u, 'gold', [o * 0.03, -0.42, -0.02], [0, 1, 0], [1, 0, 0], 0.42, 0.56, 0.38);
  muscle(f, 'goldDark', [0, -0.02, 0], [0, 1, 0], [1, 0, 0], 0.32, 0.34, 0.3);
  f.pipe('goldDark', [0, -0.1, 0], [0, -0.78, 0], 0.17, 0.13, { sides: 8 });
  // Gauntlet: cuff round the forearm and the big outer blade running past the elbow into a point.
  f.box('ivory', [0, -0.42, 0], [0.42, 0.56, 0.46], { bev: 0.11, bot: [0.72, 0.72] });
  f.slab('ivory', 'x', [[-0.2, -0.74], [0.14, -0.78], [0.36, -0.42], [0.4, 0.0], [0.1, -0.02], [-0.25, -0.16], [-0.31, -0.42]], o * 0.13, o * 0.34, { bev: 0.07 });
  horn(f, 'ivory', [[o * 0.235, -0.36, 0.1], [o * 0.25, 0.02, 0.24], [o * 0.3, 0.52, 0.4]], [0.12, 0.2, 0.015], [0.4, 0.38, 0.015], [1, 0, 0]);
  // Hand, hanging down its own -Y with the palm turned inward: three clawed fingers and a thumb in front.
  h.box('goldDark', [s * 0.01, -0.15, 0], [0.26, 0.3, 0.38], { bev: 0.08 });
  for (const z of [-0.15, 0.01, 0.17]) {
    const Z = z * 1.15;
    h.pipe('gold', [s * 0.05, -0.24, z], [s * 0.12, -0.37, Z], 0.09, 0.085, { sides: 6 });
    claw(h, [[s * 0.12, -0.36, Z], [s * 0.1, -0.5, Z], [-s * 0.04, -0.61, Z]], [0.085, 0.07, 0.006]);
  }
  h.pipe('gold', [-s * 0.08, -0.1, 0.14], [-s * 0.2, -0.27, 0.22], 0.085, 0.075, { sides: 6 });
  claw(h, [[-s * 0.2, -0.26, 0.22], [-s * 0.21, -0.38, 0.23], [-s * 0.13, -0.5, 0.21]], [0.07, 0.055, 0.006]);
}

// Legs: local +Z is forward, s * X outward.
function buildLeg(k, s) {
  const th = part('thigh' + k), sh = part('shin' + k), fo = part('foot' + k, [0, ANKLE, 0]);
  muscle(th, 'brown', [-s * 0.06, -0.3, -0.06], [0, 1, 0], [1, 0, 0], 0.72, 0.96, 0.42);
  muscle(th, 'gold', [s * 0.07, -0.32, 0.05], [s * -0.08, 1, 0], [1, 0, 0], 0.7, 1.02, 0.44, { n: 12 });
  // Knee cap over a thick calf that narrows to the ankle.
  muscle(sh, 'gold', [0, 0.0, 0.12], [0, 1, 0], [0, 0, 1], 0.4, 0.42, 0.34);
  muscle(sh, 'gold', [0, -0.28, -0.08], [0, 1, 0], [1, 0, 0], 0.62, 0.76, 0.6);
  sh.pipe('goldDark', [0, -0.36, -0.03], [0, -0.92, 0], 0.25, 0.22, { sides: 8 });
  leaf(sh, 'gold', [0, -0.86, 0.18], [0, 1, 0], [0, 0.1, 1], 0.72, 0.38, 0.12);
  // Foot: brown sole and heel, golden instep, three toes with big claws.
  fo.slab('brown', 'x', [[-0.36, 0], [-0.4, 0.12], [-0.34, 0.28], [0.2, 0.28], [0.34, 0.16], [0.34, 0]], -0.27, 0.27, { bev: 0.08 });
  fo.slab('gold', 'x', [[-0.36, 0.24], [-0.3, 0.46], [-0.2, 0.58], [0.12, 0.58], [0.4, 0.3], [0.38, 0.12], [0, 0.12]], -0.3, 0.3, { bev: 0.12, narrow: 0.25 });
  for (const x of [-0.29, 0, 0.29]) {
    const X = s * x, z = 0.08 - Math.abs(x) * 0.4;
    muscle(fo, 'gold', [X, 0.2, 0.28 + z], [X * 0.5, -0.05, 1], [0, 1, 0], 0.3, 0.44, 0.32, { n: 8 });
    claw(fo, [[X * 1.08, 0.2, 0.38 + z], [X * 1.24, 0.17, 0.6 + z], [X * 1.36, 0.02, 0.84 + z]], [0.135, 0.12, 0.012]);
  }
}

buildBody();
buildCore();
buildHead();
buildSpines();
for (const [k, s] of SIDES) { buildPad(k, s); buildArm(k, s); buildLeg(k, s); }

// ---------------------------------------------------------------------------
// Posing
// ---------------------------------------------------------------------------
const restHand = s => ({ p: [s * 1.2, 1.76, 0.08], q: euler([-14, s * -14, s * 4]) });
const restFoot = s => ({ p: [s * 0.76, ANKLE, s > 0 ? 0.28 : -0.6], q: euler([0, s * 10, 0]) });

const REST = { L: restHand(1), R: restHand(-1) }, STAND = { L: restFoot(1), R: restFoot(-1) };
const restElbow = s => [s * 0.35, 0, -1];
const FOOT_TIPS = [-1, 1].flatMap(x => [[x * 0.4, -ANKLE + 0.01, 0.8], [0, -ANKLE + 0.01, 0.9], [x * 0.25, -ANKLE, -0.36], [x * 0.3, 0.18, -0.2], [x * 0.3, 0.18, 0.12], [x * 0.36, -0.04, 0.5]]);

// pose, everything optional: hips: offset; pelvis, lean: model-space turns of hips and torso (Euler degrees, like every angle here);
// neck, head: turns of each on the joint below; jaw: degrees it opens; feet: { L, R } of { p, q }, the ankles in model space;
// hands: { L, R } of { p, q }, the wrists as if the torso stood in its rest place; palms: the same in model space, taken over by
// `down` (0..1); loose: 0..1 toward a hand hanging straight on its forearm, curl: degrees it then bends; elbow, knee: { L, R }, the
// way they point, relative to torso and hips; pads: { L, R } degrees each guard rises; spines(i): degrees a spine rises;
// core, eyes, mouth: sizes of the lights.
function solve({ hips = [0, 0, 0], pelvis = [0, 0, 0], lean = [0, 0, 0], neck = [0, 0, 0], head = [0, 0, 0], jaw = 10, feet = STAND, hands = REST, palms, down = 0,
  loose = 0, curl = 0, elbow = {}, knee = {}, pads = {}, spines = () => 0, core = 1, eyes = 1, mouth = 1 }) {
  const out = {}, H = { p: add(HIPS, hips), q: euler(pelvis) }, T = { p: add(H.p, qrot(H.q, sub(TORSO, HIPS))), q: euler(lean) }, back = qinv(T.q);
  out.hips = { t: H.p, q: H.q };
  out.torso = { q: qmul(qinv(H.q), T.q) };
  out.neck = { q: euler(neck) };
  out.head = { q: euler(head) };
  out.jaw = { q: euler([jaw, 0, 0]) };
  SPINES.forEach((_, i) => { out['spine' + i] = { q: euler([spines(i), 0, 0]) }; });
  for (const [k, s] of SIDES) {
    let hand = { p: sub(hands[k].p, TORSO), q: hands[k].q };
    if (down) hand = { p: lerp(hand.p, qrot(back, sub(palms[k].p, T.p)), down), q: nlerp(hand.q, qmul(back, palms[k].q), down) };
    const from = sub(shoulder(s), TORSO), names = ['upperArm' + k, 'foreArm' + k, 'hand' + k];
    solveLimb(out, names, euler([0, 0, 0]), from, { p: within(from, hand.p, UPPER + FORE - 0.01), q: hand.q }, UPPER, FORE, elbow[k] || restElbow(s));
    if (loose) out[names[2]] = { q: nlerp(out[names[2]].q, euler([curl, 180, 0]), loose * (1 - down)) };
    const foot = feet[k], root = add(H.p, qrot(H.q, sub(hip(s), HIPS)));
    const lift = Math.max(0, -Math.min(...FOOT_TIPS.map(v => foot.p[1] + qrot(foot.q, v)[1])));        // the foot stays above the ground
    solveLimb(out, ['thigh' + k, 'shin' + k, 'foot' + k], H.q, root, { p: within(root, add(foot.p, [0, lift, 0]), THIGH + SHIN - 0.005), q: foot.q }, THIGH, SHIN, qrot(H.q, knee[k] || [s * 0.3, 0, 1]));
    out['pad' + k] = { q: euler([0, 0, s * (pads[k] || 0)]) };
  }
  out.core = { s: core, t: sub(CORE, add(TORSO, [0, 0, 0.17 * Math.max(0, core - 1.5)])) };     // a big flare sinks into the chest, not into the ground
  out.eyes = { s: eyes };
  out.throat = out.tongue = { s: mouth };
  return out;
}
function within(from, to, max) { const d = sub(to, from), l = len(d); return l <= max ? to : add(from, mul(d, max / l)); }

const TAU = Math.PI * 2, wave = (t, cycles, lag = 0) => Math.sin(TAU * (cycles * t - lag));

// Sprint. Each foot is down for STANCE of the cycle, so both are in the air twice; planted, its claw tips slide back at constant
// speed from REACH to PUSH and the heel comes up over them. Then the heel kicks up behind and the knee drives through.
const STANCE = 0.34, REACH = 1.46, PUSH = -0.84, TIP = 0.86, ROLL = 40;
const STRIDE = (REACH - PUSH) / STANCE;                                             // ground covered in one cycle
const SWING = [[0.44, -1.4, 1.24, 80], [0.6, -0.9, 1.06, 72], [0.75, 0.36, 1.04, 26], [0.89, 0.98, 0.94, -10]];      // phase, ankle z and y, pitch
function planted(ph) {
  const a = ROLL * smooth((ph / STANCE - 0.35) / 0.65), r = qrot(euler([a, 0, 0]), [0, ANKLE, -TIP]);
  return [REACH - STRIDE * ph + r[2], r[1], a];
}
const STEP = [[STANCE - 0.02, ...planted(STANCE - 0.02)], [STANCE, ...planted(STANCE)], ...SWING, [1, ...planted(0)], [1.02, ...planted(0.02)]];
function gait(ph) {
  let v = planted(ph);
  if (ph > STANCE) {                                                                // smooth curve through the keys
    const i = Math.min(STEP.length - 3, STEP.findLastIndex(k => k[0] <= ph)), [a, b, c, d] = STEP.slice(i - 1, i + 3), h = c[0] - b[0], k = (ph - b[0]) / h;
    v = [1, 2, 3].map(n => {
      const m0 = (c[n] - a[n]) / (c[0] - a[0]) * h, m1 = (d[n] - b[n]) / (d[0] - b[0]) * h;
      return (1 + 2 * k) * (1 - k) ** 2 * b[n] + k * (1 - k) ** 2 * m0 + k * k * (3 - 2 * k) * c[n] + k * k * (k - 1) * m1;
    });
  }
  return v;
}
const runFoot = (s, ph) => { const [z, y, pitch] = gait(ph % 1); return { p: [s * 0.44, y, z], q: euler([pitch, s * 6, 0]) }; };
function run(t) {
  const swing = Math.cos(TAU * (t - 0.04)), bob = Math.cos(2 * TAU * (t - STANCE / 2)), lag = Math.cos(2 * TAU * (t - STANCE / 2 - 0.1));   // swing: +1 left leg forward; bob: +1 in mid-stance
  const arm = (s, v) => {                                                           // v: +1 fist up in front, -1 elbow high behind
    const f = (v + 1) / 2;
    return [{ p: S(s, lerp([1.5, 2.16, -0.72], [1.12, 2.95, 0.9], f).map((q, i) => q + [0.18, -0.2, 0][i] * 4 * f * (1 - f))), q: REST.L.q }, lerp([s * 0.5, 0.35, -1], [s * 0.9, -0.8, -0.3], f)];
  };
  const [L, eL] = arm(1, -swing), [R, eR] = arm(-1, swing);
  return {
    hips: [0, -0.06 - 0.2 * bob, 0.08], pelvis: [20, -10 * swing, 0], lean: [34 + 3 * bob, 13 * swing, 0],
    neck: [-15 - 2 * lag, -6 * swing, 0], head: [-18 - 2 * lag, -6 * swing, 0], jaw: 14 + 4 * lag,
    feet: { L: runFoot(1, t), R: runFoot(-1, t + 0.5) }, hands: { L, R }, elbow: { L: eL, R: eR }, loose: 1, curl: -12,
    pads: { L: 5 - 5 * lag, R: 5 - 5 * lag }, spines: i => (i ? 0 : 4) + 5 * Math.cos(2 * TAU * (t - STANCE / 2 - 0.12 - 0.04 * i)), core: 1 + 0.12 * bob,
  };
}

const FLAT_HAND = s => euler([-90, s * 14, s * 90]);                                // palm on the ground, fingers forward
// Keyed values with the first one given.
const from = (t, first, keys) => track(t, [[0, first], ...keys]);

const CLIPS = {
  // Skittish: bobbing on bent knees with the hands up a little, a snap look over each shoulder, the core glinting with each.
  idle: { time: 2, frames: 40, pose: t => {
    const look = track(t, [[0, 0], [0.1, 0], [0.18, 1], [0.36, 1], [0.45, 0], [0.54, 0], [0.62, -1], [0.82, -1], [0.93, 0], [1, 0]]);
    const crouch = track(t, [[0, 0], [0.12, 1], [0.24, 0.5], [0.36, 0.7], [0.5, 0.2], [0.58, 1], [0.7, 0.5], [0.82, 0.7], [1, 0]]), b = wave(t, 2), on = Math.sin(Math.PI * t) ** 0.5;
    const hand = s => ({ p: add(REST[s > 0 ? 'L' : 'R'].p, [s * 0.12 * on, 0.16 * on + 0.05 * b, 0.16 * on - 0.12 * s * look]), q: REST[s > 0 ? 'L' : 'R'].q });
    const glint = at => Math.max(0, 1 - Math.abs(t - at) / 0.07);
    return {
      hips: [0.09 * look, -0.13 * crouch, 0], pelvis: [0, 5 * look, 0], lean: [5 * crouch + 1.5 * b, 17 * look, -3 * look], neck: [-2 * crouch, 30 * look, 0], head: [-3 * crouch - 2 * b, 25 * look, 5 * look],
      jaw: 10 + 5 * b, hands: { L: hand(1), R: hand(-1) }, spines: i => 4 * Math.sin(Math.PI * t) * wave(t, 2, 0.1 + 0.07 * i),
      core: 1 + 0.45 * glint(0.2) + 0.3 * glint(0.34) + 0.45 * glint(0.65) + 0.3 * glint(0.8),
    };
  } },
  walking: { time: 0.7, frames: 28, pose: run },
  // Cut down in mid-sprint: a foot catches, it dives at full stretch, lands on its chest at 0.5 and skids.
  death: { time: 1.8, frames: 36, pose: t => {
    const a = run(0.08), DIVE = 0.3, LAND = 0.5, FLOP = 0.64;
    const hips = from(t, a.hips, [[0.12, [0, -0.3, 0.2]], [DIVE, [0, 0.12, 0.15]], [LAND, [0, -1.12, 0.25], 'fall'], [0.57, [0, -1.1, 0.25]], [FLOP, [0, -1.29, 0.25], 'fall'], [1, [0, -1.29, 0.25]]]);
    const slide = 1 - (1 - Math.max(0, Math.min(1, (t - LAND) / 0.36))) ** 2, skew = track(t, [[0, 0], [LAND, 0], [0.85, 1], [1, 1]]);
    hips[2] += 0.5 * slide;
    const foot = (k, s, keys) => ({
      p: add(from(t, a.feet[k].p, keys.map(([u, p, , e]) => [u, S(s, p), e])), [0, 0, t > LAND ? 0.5 * slide : 0]),
      q: euler([from(t, k === 'L' ? gait(0.08)[2] : gait(0.58)[2], keys.map(([u, , q, e]) => [u, q, e])), s * 8, 0]),
    });
    const fly = s => ({ p: S(s, from(t, S(s, a.hands[s > 0 ? 'L' : 'R'].p), [[0.12, s > 0 ? [1.5, 3.2, 0.9] : [1.6, 2.6, 0.9]], [DIVE, s > 0 ? [1.2, 4.2, 0.55] : [1.5, 4.0, 0.7]], [LAND, [1.5, 3.9, 0.6]], [1, [1.5, 3.9, 0.6]]])), q: REST.L.q });
    const settle = s => (s > 0 ? track(t, [[0, [1.25, 0.26, 2.55]], [LAND, [1.25, 0.26, 2.55]], [0.8, [1.25, 0.24, 2.65]], [1, [1.25, 0.24, 2.65]]]) : track(t, [[0, [-1.6, 0.26, 2.3]], [LAND, [-1.6, 0.26, 2.3]], [0.82, [-2.0, 0.24, 1.55]], [1, [-2.0, 0.24, 1.55]]]));
    const palm = s => ({ p: add(settle(s), [0, 0, 0.5 * slide]), q: FLAT_HAND(s) }), limp = smooth(t / 0.12);
    return {
      hips, pelvis: from(t, a.pelvis, [[0.12, [32, 0, 0]], [DIVE, [66, 0, 0]], [LAND, [98, 0, 0], 'fall'], [FLOP, [80, 0, 0]], [1, [80, 6, 0]]]),
      lean: add(from(t, a.lean, [[0.12, [46, 8, 0]], [DIVE, [58, 0, 0]], [LAND, [84, 0, 0], 'fall'], [0.57, [72, 0, 0]], [FLOP, [78, 0, 0], 'fall'], [1, [78, 0, 0]]]), [0, 12 * skew, 0]),
      neck: from(t, a.neck, [[0.12, [-14, 0, 0]], [DIVE, [-26, 0, 0]], [LAND, [-20, 0, 0], 'fall'], [0.57, [-34, 0, 0]], [0.66, [-22, 0, 0], 'fall'], [1, [-22, 0, 0]]]),
      head: from(t, a.head, [[0.12, [-18, 0, 0]], [DIVE, [-30, 0, 0]], [LAND, [-46, 0, 0], 'fall'], [0.57, [-38, 6, 0]], [0.66, [-34, 10, 0], 'fall'], [1, [-34, 10, 0]]]),
      jaw: from(t, a.jaw, [[0.12, 24], [DIVE, 28], [LAND, 1, 'fall'], [0.57, 14], [0.68, 2], [1, 2]]),
      feet: {
        L: foot('L', 1, [[0.14, [0.44, 0.75, -0.1], 40], [DIVE, [0.5, 1.2, -1.4], 96], [LAND, [0.55, 1.6, -1.15], 140, 'fall'], [FLOP, [0.6, 0.22, -1.4], 168, 'fall'], [0.7, [0.6, 0.4, -1.4], 160], [0.76, [0.6, 0.22, -1.4], 168, 'fall'], [1, [0.6, 0.22, -1.4], 168]]),
        R: foot('R', -1, [[0.1, [0.44, 0.8, -0.75], 60], [DIVE, [0.5, 1.6, -1.45], 106], [LAND, [0.55, 1.85, -0.95], 140, 'fall'], [0.68, [0.7, 0.22, -1.3], 168, 'fall'], [0.74, [0.7, 0.38, -1.3], 160], [0.8, [0.7, 0.22, -1.3], 168, 'fall'], [1, [0.7, 0.22, -1.3], 168]]),
      },
      hands: { L: fly(1), R: fly(-1) }, palms: { L: palm(1), R: palm(-1) }, down: track(t, [[0, 0], [0.36, 0], [LAND, 1], [1, 1]]), loose: 1, curl: -12 + 12 * limp,
      knee: Object.fromEntries(SIDES.map(([k, s]) => [k, lerp([s * 0.3, 0, 1], [s, 0, 0.15], smooth((t - DIVE) / (FLOP - DIVE)))])),
      elbow: { L: lerp(a.elbow.L, [1, 0.1, -0.05], limp), R: lerp(a.elbow.R, [-1, 0.1, -0.05], limp) },
      pads: { L: track(t, [[0, 5], [DIVE, 14], [LAND, 4], [1, 4]]), R: track(t, [[0, 5], [DIVE, 14], [LAND, 4], [1, 4]]) },
      spines: i => from(t, a.spines(i), [[DIVE, 6], [LAND + 0.02 * i, -7], [FLOP + 0.02 * i, 5], [0.76, 0], [1, 0]]) + (i ? 0 : 10 * smooth(t / 0.2)),
      core: from(t, a.core, [[0.12, 0.8], [DIVE, 1.1], [0.44, 1.5], [LAND, 3.3, 'fall'], [0.58, 1.1], [0.62, 0.4], [0.65, 0.9], [0.7, 0], [1, 0]]),
      eyes: track(t, [[0, 1], [LAND, 1.05], [0.58, 0.8], [0.62, 0.2], [0.66, 0.9], [0.74, 0], [1, 0]]),
      mouth: track(t, [[0, 1], [LAND, 1], [0.7, 0], [1, 0]]),
    };
  } },
};

mech.write({ clips: CLIPS, solve });
if (process.argv.includes('--check')) {
  const trunk = ['torso', 'hips', 'neck', 'head', 'jaw', 'core'], legs = SIDES.flatMap(([k]) => ['thigh' + k, 'shin' + k, 'foot' + k]);
  const spines = SPINES.map((_, i) => 'spine' + i);
  mech.report({ clips: CLIPS, solve, groups: {
    ...Object.fromEntries(SIDES.map(([k]) => ['arm' + k, [['foreArm' + k, 'hand' + k], [...trunk, ...legs, 'pad' + k]]])),
    upper: [['upperArmL', 'upperArmR'], [...trunk, ...legs], { skip: (joint, c) => joint === 'torso' && c[1] > 0.4 }],   // the chest they hang from
    swing: [['foreArmL', 'foreArmR', 'handL', 'handR'], spines],
    legs: [['thighL', 'shinL', 'footL'], ['thighR', 'shinR', 'footR']],
    shins: [['shinL', 'shinR', 'footL', 'footR'], trunk],
    jaw: [['jaw'], ['torso', 'neck', 'core', 'padL', 'padR']],
    pads: [['padL', 'padR'], ['head', 'neck', 'jaw']],
    spines: [spines.slice(1), ['head', 'padL', 'padR', 'spine0', ...legs]],
  } });
}
