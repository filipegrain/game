// Builds the low-poly 3D model of the allied lane mech "Mech Artilheiro": blue armour, light steel limbs, a huge arm cannon.
// Usage: node tools/models/build-mech-artilheiro-model.mjs [--check]     (--check prints how far arms and cannon sink into the body,
//                                                                          and the lowest point)
// Outputs:
//   - assets/models/mech-artilheiro.glb          (glTF 2.0: rigid node rig; clips idle, walking, attack, death)
//   - assets/models/mech-artilheiro-viewer.html  (viewer.html with the model embedded; opens straight from disk)
//
// 4.6 units to the top of the head. "L" is the mech's left (+X), the cannon's side. Proportions are measured on the front view.

import {
  add, sub, mul, norm, qmul, qinv, qrot, euler, qlook, flat, mirror, oval, createMech, ID, SIDES,
  walkFoot, track, burst, collapse, blasts, addFlash, addExplosion,
} from './mech-kit.mjs';
import { PALETTE, EDGES, wall, addPuff, puff } from './defense-kit.mjs';

const mech = createMech({
  name: 'mech-artilheiro', title: 'Mech Artilheiro',
  materials: { ...PALETTE, steelPale: { color: 0xe4ebff }, smokePale: { color: 0xc9c6d8 } },   // lit edges of the light steel; top of the smoke
  edges: { ...EDGES, steelLight: ['steelPale', 'steel'] },
});
const { node, part } = mech;

// ---------------------------------------------------------------------------
// Rig. Joint positions are in model space at rest; geometry is stored relative to its joint.
// ---------------------------------------------------------------------------
const UPPER = 0.6, FORE = 0.95, THIGH = 0.82, SHIN = 1.03, ANKLE = 0.55, ANKLE_Z = -0.12;
const HIPS = [0, 2.25, 0], TORSO = [0, 2.6, 0], HEAD = [0, 3.72, 0.1];
const shoulder = s => [s * 1.26, 3.36, 0], hip = s => [s * 0.52, 2.28, 0.05];
const rig = mech.rig({ UPPER, FORE, THIGH, SHIN, HIPS, TORSO, HEAD, shoulder, hip });
for (const [k, s] of SIDES) rig.limbs(k, s);

const MUZZLE = 1.2;                                  // the cannon's tip along its +Z
const ANTENNA = [-1.06, 3.86, -0.7];                  // the antenna's foot, on top of the radio pack
node('cannon', 'handL');
node('muzzle', 'cannon', [0, 0, MUZZLE]);            // the flash, and where the shell appears
node('antenna', 'torso', sub(ANTENNA, TORSO));
node('antennaTip', 'antenna', [0, 0.6, 0]);          // the lit half, so the antenna bends when it whips
// Explosions of the fall (sizes from `blasts`), in model space at rest, and puffs of smoke, which stay behind in the world.
const BLASTS = [[0.1, 3.2, 1.05], [1.1, 3.6, 0.2], [-0.5, 3.3, -0.9]];
BLASTS.forEach((p, i) => node('boom' + i, 'torso', sub(p, TORSO)));
const SMOKES = [1.1, 0.8, 0.95, 0.7, 1, 0.75];                    // sizes
SMOKES.forEach((_, i) => node('smoke' + i, 'mech-artilheiro'));

// ---------------------------------------------------------------------------
// Geometry. Torso, head and hips are drawn in model space; limbs hang down their own -Y from the joint.
// ---------------------------------------------------------------------------
function buildTorso() {
  const p = part('torso', TORSO);
  p.box('joint', [0, 2.62, 0.02], [0.66, 0.4, 0.6]);
  // Chest: a deep core between two flanks, with the octagonal plate in front.
  p.slab('blue', 'x', [[-0.42, 2.72], [-0.5, 2.95], [-0.5, 3.66], [-0.36, 3.8], [0.42, 3.8], [0.76, 3.6], [0.78, 2.95], [0.55, 2.68]], -0.64, 0.64, { bev: 0.05 });
  for (const [, s] of SIDES) {
    p.slab('blue', 'z', mirror([[0.5, 3.84], [0.74, 3.84], [0.86, 3.7], [0.86, 3.0], [0.64, 2.72], [0.5, 2.72]], s), -0.42, 0.66, { bev: 0.07 });
    p.box('joint', [s * 0.76, 3.32, 0.66], [0.13, 0.36, 0.03], flat);
    p.box('amber', [s * 0.76, 3.32, 0.68], [0.075, 0.28, 0.03], flat);
    p.box('amberHot', [s * 0.76, 3.36, 0.69], [0.05, 0.12, 0.03], flat);
    p.box('blueDark', [s * 0.72, 3.845, 0.12], [0.13, 0.012, 0.5], flat);
  }
  p.slab('blue', 'z', [[-0.42, 3.66], [0.42, 3.66], [0.6, 3.48], [0.6, 3.04], [0.4, 2.8], [-0.4, 2.8], [-0.6, 3.04], [-0.6, 3.48]], 0.66, 0.95, { bev: 0.09 });
  p.slab('blueLight', 'z', [[-0.4, 3.48], [0.4, 3.48], [0.4, 3.26], [0.24, 3.0], [-0.24, 3.0], [-0.4, 3.26]], 0.9, 0.962, flat);
  p.slab('steelPale', 'z', [[-0.32, 3.42], [0.32, 3.42], [0.32, 3.3], [0.24, 3.17], [-0.24, 3.17], [-0.32, 3.3]], 0.9, 0.974, flat);
  for (const [, s] of SIDES) p.tube('joint', [s * 1, 3.36, 0], 0.2, 0.4, 'x', { sides: 8 });   // shoulder sockets
  p.slab('joint', 'x', [[-0.2, 3.7], [-0.2, 3.86], [0.44, 3.86], [0.56, 3.7]], -0.36, 0.36, { bev: 0.03 });
  // Back plate: a cyan slit over a row of amber lamps.
  p.slab('blue', 'z', [[-0.42, 3.66], [0.42, 3.66], [0.56, 3.52], [0.56, 3.0], [0.42, 2.86], [-0.42, 2.86], [-0.56, 3.0], [-0.56, 3.52]], -0.7, -0.44, { bev: 0.07 });
  const back = wall(p, [0, 3.26, -0.7], 180);
  back.lamp('cyan', 0, 0.12, 0.56, 0.09);
  back.panel('joint', 0, -0.17, 0.7, 0.2, 0.012);
  for (const x of [-0.22, 0, 0.22]) back.lamp('amber', x, -0.17, 0.18, 0.13, 0);
  // Radio pack behind the right shoulder, on a bracket.
  p.box('hullDark', [-0.86, 3.3, -0.5], [0.34, 0.5, 0.2], { bev: 0.02 });
  p.box('steel', [-1.06, 3.3, -0.74], [0.46, 1.06, 0.42], { bev: 0.06 });
  for (const [at, yaw] of [[[-1.06, 3.3, -0.95], 180], [[-1.29, 3.3, -0.74], -90]]) {
    const side = wall(p, at, yaw);
    side.lamp('cyan', 0, 0.2, 0.18, 0.17);
    side.lamp('amber', 0, -0.17, 0.18, 0.2);
  }
}

function buildAntenna() {
  const p = part('antenna');
  p.tube('steelDark', [0, 0.03, 0], 0.13, 0.12, 'y', { sides: 8 });
  p.tube('yellow', [0, 0.18, 0], 0.075, 0.2, 'y', { sides: 8 });
  p.tube('steelDark', [0, 0.45, 0], 0.045, 0.36, 'y', { sides: 6 });
  const tip = part('antennaTip', [0, 0.6, 0]);
  tip.tube('amber', [0, 0.8, 0], 0.062, 0.36, 'y', { sides: 6 });
  tip.tube('amberHot', [0, 0.92, 0], 0.066, 0.13, 'y', { sides: 6, line: false });
}

function buildHead() {
  const p = part('head', HEAD);
  p.box('joint', [0, 3.8, 0.22], [0.6, 0.16, 0.6], flat);
  // Helmet: a box with a sloping crown; brow, cheeks and chin stand round the visor.
  p.slab('steelLight', 'x', [[-0.24, 3.94], [-0.28, 4.1], [-0.24, 4.42], [-0.08, 4.6], [0.56, 4.6], [0.72, 4.5], [0.72, 3.88], [0.0, 3.86]], -0.54, 0.54, { bev: 0.09 });
  p.slab('steelLight', 'x', [[0.5, 4.58], [0.66, 4.58], [0.88, 4.47], [0.9, 4.35], [0.5, 4.35]], -0.53, 0.53, { bev: 0.05 });
  p.box('steelLight', [0, 3.88, 0.7], [1.0, 0.17, 0.46], { bev: 0.05 });
  p.box('joint', [0, 4.15, 0.68], [0.98, 0.44, 0.36], flat);
  p.box('cyan', [0, 4.135, 0.7], [0.82, 0.31, 0.35], flat);
  p.box('cyanHot', [0, 4.16, 0.705], [0.66, 0.15, 0.36], flat);
  for (const [, s] of SIDES) {
    p.box('steelLight', [s * 0.485, 4.14, 0.75], [0.11, 0.46, 0.3], { bev: 0.03 });
    wall(p, [s * 0.54, 4.14, 0.74], s * 90).lamp('cyan', 0, 0, 0.16, 0.26, 0.03);
    // Ear plates, and a seam along the crown.
    p.box('steel', [s * 0.55, 4.18, 0.14], [0.08, 0.36, 0.4], { bev: 0.03 });
    p.box('steel', [s * 0.3, 4.6, 0.24], [0.05, 0.02, 0.5], flat);
  }
  p.box('steel', [0, 4.22, -0.275], [0.6, 0.05, 0.03], flat);
}

function buildArm(k, s) {
  const u = part('upperArm' + k), f = part('foreArm' + k), h = part('hand' + k);
  const o = -s;   // outward: with the elbow bending backward the arm bones' +X points to the mech's right and +Z back
  // Pauldron: a block falling away outward.
  u.slab('blue', 'z', mirror([[-0.3, 0.26], [-0.22, 0.36], [0.16, 0.36], [0.4, 0.14], [0.44, -0.2], [0.34, -0.3], [-0.14, -0.3], [-0.24, -0.18]], o), -0.41, 0.41, { bev: 0.09 });
  u.box('blueLight', [o * -0.02, 0.365, 0], [0.2, 0.02, 0.44], flat);
  u.tube('joint', [0, -0.42, 0], 0.17, 0.4, 'y', { sides: 8 });
  f.tube('joint', [0, 0, 0], 0.17, 0.36, 'x', { sides: 8 });
  f.tube('steel', [o * 0.18, 0, 0], 0.12, 0.08, 'x', { sides: 8 });
  if (k === 'L') {                                  // buried in the cannon
    f.tube('joint', [0, -0.3, 0], 0.2, 0.5, 'y', { sides: 8 });
    return;
  }
  f.box('steelLight', [0, -0.44, 0], [0.54, 0.74, 0.54], { bev: 0.1, bot: [0.94, 0.94], top: [0.86, 0.86] });
  f.box('steel', [o * 0.265, -0.46, 0], [0.04, 0.36, 0.22], { bev: 0.01, line: false });
  f.tube('joint', [0, -0.82, 0], 0.17, 0.12, 'y', { sides: 8 });
  // Fist: dark, with yellow knuckles.
  h.box('hull', [0, -0.03, 0], [0.44, 0.4, 0.46], { bev: 0.1 });
  for (const z of [-0.13, 0, 0.13]) h.box('yellow', [s * 0.04, -0.19, z], [0.4, 0.14, 0.11], { bev: 0.03 });
  h.box('yellow', [-s * 0.17, 0, 0.22], [0.12, 0.2, 0.1], { bev: 0.03 });
}

// The cannon points along +Z with the left hand at its origin, and swallows the forearm behind it.
function buildCannon() {
  const p = part('cannon');
  const oct = oval(0.45, 0.45, 8);
  p.slab('steel', 'z', oval(0.36, 0.36, 8), -0.54, -0.32, { bev: 0.05 });
  p.slab('steelLight', 'z', oct, -0.42, 0.86, { bev: 0.06 });
  p.slab('hull', 'z', oval(0.4, 0.4, 8), 0.8, 0.96, flat);
  for (const yaw of [90, -90]) wall(p, [Math.sign(yaw) * 0.416, 0, 0.1], yaw).vent(0, 0, 0.6, 0.2, 2);
  p.box('steel', [0, 0.42, 0.1], [0.2, 0.06, 0.8], { bev: 0.02 });
  p.box('cyan', [0, 0.45, 0.1], [0.08, 0.02, 0.5], flat);
  // Muzzle ring, with a lip of eight blocks round the sunken bore.
  p.slab('yellow', 'z', oval(0.52, 0.52, 8), 0.88, 1.13, { bev: 0 });
  const at = (r, i) => { const a = (i + 0.5) / 8 * Math.PI * 2; return [Math.cos(a) * r, Math.sin(a) * r]; };
  for (let i = 0; i < 8; i++) p.slab('yellow', 'z', [at(0.52, i), at(0.52, i + 1), at(0.32, i + 1), at(0.32, i)], 1.12, MUZZLE, flat);
  p.slab('joint', 'z', oval(0.36, 0.36, 8), 1.0, 1.145, flat);
  p.slab('hullDark', 'z', oval(0.17, 0.17, 8), 1.0, 1.16, flat);
}

function buildHips() {
  const p = part('hips', HIPS);
  p.box('hull', [0, 2.4, 0], [0.84, 0.22, 0.6], { bev: 0.05 });
  p.slab('hull', 'z', [[-0.34, 2.5], [0.34, 2.5], [0.34, 2.16], [0.2, 1.94], [-0.2, 1.94], [-0.34, 2.16]], -0.36, 0.42, { bev: 0.06 });
  p.box('steelLight', [0, 2.32, 0.42], [0.42, 0.32, 0.1], { bev: 0.03 });
  p.box('steel', [0, 2.31, 0.47], [0.2, 0.14, 0.02], flat);
  p.box('steelLight', [0, 2.32, -0.36], [0.42, 0.32, 0.1], { bev: 0.03 });
  p.box('steel', [0, 2.31, -0.41], [0.2, 0.14, 0.02], flat);
}

function buildLeg(k, s) {
  const th = part('thigh' + k), sh = part('shin' + k), fo = part('foot' + k, [0, ANKLE, ANKLE_Z]);
  th.tube('joint', [0, 0, -0.02], 0.2, 0.46, 'x', { sides: 8 });
  th.box('blue', [s * 0.05, -0.27, 0.05], [0.6, 0.74, 0.66], { bev: 0.11, top: [0.8, 0.88], bot: [0.9, 0.9] });
  th.box('blue', [s * 0.05, -0.02, -0.33], [0.4, 0.4, 0.24], { bev: 0.07 });
  // Knee: a dark joint with an amber piston in front.
  sh.tube('joint', [0, 0, 0], 0.19, 0.42, 'x', { sides: 8 });
  sh.box('joint', [0, 0.0, 0.2], [0.27, 0.34, 0.2], { bev: 0.03 });
  sh.box('amber', [0, 0.0, 0.3], [0.15, 0.26, 0.06], flat);
  sh.box('amberHot', [0, 0.05, 0.31], [0.09, 0.12, 0.06], flat);
  // Shin: blue block with a light plate in front and the calf behind.
  sh.box('blue', [0, -0.48, -0.02], [0.72, 0.72, 0.58], { bev: 0.11, top: [0.84, 0.92], bot: [0.88, 0.8] });
  sh.slab('steelLight', 'x', [[0.2, -0.16], [0.33, -0.17], [0.4, -0.3], [0.47, -0.74], [0.38, -0.82], [0.16, -0.84]], -0.25, 0.25, { bev: 0.05 });
  sh.box('blue', [0, -0.4, -0.36], [0.44, 0.42, 0.28], { bev: 0.09 });
  sh.tube('joint', [0, -0.9, 0], 0.18, 0.34, 'y', { sides: 8 });
  sh.box('steelLight', [0, -0.86, -0.2], [0.24, 0.3, 0.1], { bev: 0.03 });
  // Foot: dark sole blocks under a light instep, with round ankle bolts.
  fo.tube('steelLight', [0, ANKLE, ANKLE_Z], 0.18, 0.66, 'x', { sides: 8 });
  fo.box('hull', [0, 0.19, 0.5], [1.18, 0.38, 0.98], { bev: 0.06 });
  fo.box('hull', [0, 0.19, -0.5], [1.12, 0.38, 0.9], { bev: 0.06 });
  fo.slab('steelLight', 'x', [[0.02, 0.36], [0.06, 0.66], [0.22, 0.72], [0.52, 0.62], [0.86, 0.44], [0.9, 0.36]], -0.27, 0.27, { bev: 0.06 });
  for (const f of [-1, 1]) fo.slab('hullLight', 'x', [[0.06, 0.36], [0.08, 0.56], [0.24, 0.62], [0.5, 0.54], [0.74, 0.36]], f * 0.27, f * 0.48, { bev: 0.05 });
  fo.slab('steelLight', 'x', [[-0.84, 0.36], [-0.8, 0.5], [-0.6, 0.62], [-0.34, 0.6], [-0.26, 0.36]], -0.36, 0.36, { bev: 0.05 });
}

buildHips();
buildTorso();
buildAntenna();
buildHead();
buildCannon();
for (const [k, s] of SIDES) { buildArm(k, s); buildLeg(k, s); }
addFlash(part('muzzle'), 2);
BLASTS.forEach((_, i) => addExplosion(part('boom' + i), 1.7));
SMOKES.forEach((size, i) => addPuff(part('smoke' + i), size, 'smokeLight', 'smokePale'));

// ---------------------------------------------------------------------------
// Posing. A pose is given in model space; two-bone IK turns hand and foot targets into joint rotations.
// ---------------------------------------------------------------------------
const inTorsoSpace = p => sub(p, TORSO);
const TAU = Math.PI * 2;
// The cannon's arm is given by two directions in model space: drop, the way the upper arm points, and aim, the way the forearm and
// the cannon lying along it do.
const REST_HOLD = { drop: norm([0.03, -0.56, -0.12]), aim: norm([0.17, -0.14, 1]) };
const REST_FIST = { p: inTorsoSpace([-1.5, 2.12, 0.58]), q: euler([-42, 0, -14]) };
const restFoot = s => ({ p: [s * 1.02, ANKLE, ANKLE_Z], q: ID });
const standing = () => ({ L: restFoot(1), R: restFoot(-1) });

// pose: { hips: offset, lean: torso rotation, head: rotation, feet: { L, R: { p, q } } } in model space, and optionally pelvis: hips
// rotation, hold: { drop, aim }, slide: how far the cannon runs back on its arm, fist: { p, q } and elbow (the right ones, relative to
// the torso), whip: [back, sideways] degrees the antenna bends, flash, booms: [sizes], smoke: [{ p, s }].
function solve({ hips, pelvis = ID, lean, head, feet, hold = REST_HOLD, slide = 0, fist = REST_FIST, elbow = [-0.06, 0, -1], whip = [0, 0], flash = 0, booms = [], smoke = [] }) {
  const out = {}, hipsP = add(HIPS, hips), back = qinv(lean), drop = qrot(back, norm(hold.drop)), aim = norm(hold.aim);
  out.hips = { t: hipsP, q: pelvis };
  out.torso = { q: qmul(qinv(pelvis), lean) };
  out.head = { q: qmul(back, head) };
  const cannon = { p: add(inTorsoSpace(shoulder(1)), add(mul(drop, UPPER), mul(qrot(back, aim), FORE))), q: qmul(back, qlook(aim)) };
  rig.arm(out, 'L', 1, cannon, drop);
  rig.arm(out, 'R', -1, fist, elbow);
  for (const [k, s] of SIDES) rig.leg(out, k, s, feet[k], { p: hipsP, q: pelvis });
  out.cannon = { t: [0, 0, -slide] };
  out.muzzle = { s: flash };
  out.antenna = { q: euler([-whip[0] * 0.55, 0, whip[1] * 0.55]) };
  out.antennaTip = { q: euler([-whip[0], 0, whip[1]]) };
  BLASTS.forEach((_, i) => { out['boom' + i] = { s: booms[i] || 0 }; });
  SMOKES.forEach((_, i) => { out['smoke' + i] = { t: smoke[i]?.p || [0, 2, 0], s: smoke[i]?.s || 0 }; });
  return out;
}

// The right arm swung `turn` degrees back (negative: forward) and `out` degrees away from the body, about its shoulder.
function swing(turn, out = 0) {
  const q = euler([turn, 0, -out]), at = inTorsoSpace(shoulder(-1));
  return { p: add(at, qrot(q, sub(REST_FIST.p, at))), q: qmul(q, REST_FIST.q) };
}

// One cycle of the walk covers 4 × STEP units of ground.
const STEP = 0.66;
const SHOT = 0.5;
const LEVEL = { drop: [0.1, -0.35, 1], aim: [0, 0, 1] };                       // the cannon thrust out at shoulder height
const DRIFT = [[0.1, 0.3, 0.45], [0.6, 0.6, 0.1], [-0.55, 0.7, 0], [0.1, 1.15, -0.2]];   // where the shot's puffs go

// How it falls (see collapse in mech-kit.mjs). The cannon stays on its arm, so the helper's weapon goes unused.
const FALL = {
  hips: HIPS, torso: TORSO, hip, leg: THIGH + SHIN, shoulder, arm: UPPER + FORE, foot: restFoot,
  hands: { L: REST_FIST, R: REST_FIST }, weapon: REST_FIST, dropped: REST_FIST,
  toes: 0.76, knees: [1.13, -0.3], ankle: [0.88, 0.55, -1.0],
  prone: [0.98, -0.1], heel: [0.88, 0.55, -1.8], palms: { L: [1.5, 0.3, 1.9], R: [-2.1, 0.26, 1.7] },
};
const SETTLE = [[0, 0], [0.25, 0], [0.35, -0.13], [0.4, -0.12], [0.45, -0.045], [0.55, -0.03], [0.6, -0.09], [0.65, -0.08], [0.7, -0.01], [0.75, 0], [1, 0]];   // keeps knees and hands on the ground
const WRECK = [   // the fall's smoke: start, life, place
  [0.05, 0.36, [0.25, 3.1, 1.0]], [0.09, 0.36, [-0.3, 3.3, 0.8]], [0.24, 0.36, [0.9, 2.7, 0.3]],
  [0.29, 0.34, [0.5, 3.0, 0.2]], [0.5, 0.33, [-0.5, 2.3, 0.3]], [0.54, 0.3, [0.1, 2.2, 0.5]],
];

// Clip names match the game's sheet animations. Looping clips end on their first pose; the others start on the idle pose.
const CLIPS = {
  // Shifts its weight and looks left, then right.
  idle: { time: 2, frames: 24, pose: t => {
    const w = Math.sin(t * TAU), sink = (1 - Math.cos(t * TAU * 2)) / 2;
    return {
      hips: [0.06 * w, -0.09 * sink, 0],
      lean: euler([3 * sink, 3 * w, -1.5 * w]),
      head: euler([0, track(t, [[0, 0], [0.18, 24], [0.36, 24], [0.62, -22], [0.8, -22], [1, 0]]), 0]),
      feet: standing(),
      hold: { drop: REST_HOLD.drop, aim: add(REST_HOLD.aim, [0.03 * w, -0.1 * sink, 0]) },
      fist: swing(-5 * sink, 3 * sink),
      whip: [5 * Math.sin(t * TAU * 2), 9 * w],
    };
  } },
  walking: { time: 0.9, frames: 24, pose: t => {
    const foot = (s, ph) => walkFoot(restFoot(s), ph, { x: s * 0.76, step: STEP, lift: 0.42, pitch: 14 });
    const sway = Math.sin(t * TAU), stride = Math.cos(t * TAU);               // stride: +1 when the left foot is forward
    return {
      hips: [0.09 * sway, -0.24 - 0.09 * Math.cos(t * TAU * 2), 0.04],
      lean: euler([9, 9 * stride, -4 * sway]),
      head: euler([3, 0, 0]),
      feet: { L: foot(1, t), R: foot(-1, t + 0.5) },
      hold: { drop: [0.16, -0.56, -0.02], aim: [0.12, 0.02, 1] },
      fist: swing(-3 - 32 * stride, 10),
      elbow: [0.1, 0, -1],
      whip: [15 - 13 * Math.cos(t * TAU * 2 - 1.2), 8 * Math.sin(t * TAU - 0.8)],
    };
  } },
  // Steps back into a brace, thrusts the cannon out level, fires at half time and is thrown back.
  attack: { time: 0.8, frames: 24, pose: t => {
    const brace = track(t, [[0, 0], [0.25, 1], [0.7, 1], [1, 0]]), shove = track(t, [[0, 0], [SHOT, 0], [0.58, 1, 'out'], [0.68, 0.8], [0.96, 0], [1, 0]]);
    const step = (s, z) => {
      const up = Math.sin(Math.min(1, t / 0.25) * Math.PI) + Math.sin(Math.max(0, (t - 0.72) / 0.28) * Math.PI);
      return { p: add(restFoot(s).p, [0, s < 0 ? 0.16 * up : 0, z * brace]), q: ID };
    };
    return {
      hips: [0, -0.26 * brace - 0.06 * shove, 0.1 * track(t, [[0, 0], [0.42, 1], [SHOT, 1], [1, 0]]) - 0.3 * shove],
      lean: euler([track(t, [[0, 0], [0.2, -3], [0.42, 9], [SHOT, 9], [1, 0]]) - 24 * shove, track(t, [[0, 0], [0.2, 8], [0.42, -14], [SHOT, -14], [1, 0]]) + 26 * shove, 0]),
      head: euler([3 * brace - 12 * shove, 0, 0]),
      feet: { L: step(1, 0.08), R: step(-1, -0.42) },
      hold: {
        drop: track(t, [[0, REST_HOLD.drop], [0.2, [0.14, -0.75, -0.55]], [0.42, LEVEL.drop], [SHOT, LEVEL.drop], [0.58, [0.26, -1, 0.42], 'out'], [0.7, [0.2, -1, 0.2]], [1, REST_HOLD.drop]]),
        aim: track(t, [[0, REST_HOLD.aim], [0.2, [0.12, -0.6, 1]], [0.42, LEVEL.aim], [SHOT, LEVEL.aim], [0.58, [0.05, 0.5, 1], 'out'], [0.7, [0.06, 0.3, 1]], [1, REST_HOLD.aim]]),
      },
      slide: 0.1 * burst(t, SHOT, 9),
      fist: swing(track(t, [[0, 0], [0.2, -12], [0.42, 34], [SHOT, 34], [0.6, -26], [1, 0]]), 16 * brace),
      whip: [track(t, [[0, 0], [0.2, -8], [0.42, 16], [SHOT, 6], [0.58, -34], [0.72, 20], [0.86, -8], [1, 0]]), 0],
      flash: t < 0.57 ? burst(t, SHOT, 14) : 0,
      smoke: DRIFT.map((to, i) => { const { rise, s } = puff(t, SHOT + 0.02 * i, 0.42 - 0.01 * i); return { p: add(SMOKE_AT, add([0, 0, -0.3], mul(to, rise))), s: 1.4 * s }; }),
    };
  } },
  // Hit and staggering, down on its knees, then face down with the cannon stretched out beside it. Ends lying there.
  death: { time: 1.4, frames: 40, pose: t => {
    const { hips, pelvis, lean, head, feet, hands: { R }, frame } = collapse(t, FALL), back = qinv(frame.q);
    const down = v => add(v, [0, track(t, SETTLE), 0]), foot = o => ({ p: down(o.p), q: o.q }), out = Math.min(1, Math.max(0, (0.84 - t) * 10));
    return {
      hips: down(hips), pelvis, lean, head, feet: { L: foot(feet.L), R: foot(feet.R) },
      hold: {
        drop: track(t, [[0, REST_HOLD.drop], [0.08, [0.2, -0.8, 0.25]], [0.42, [0.35, -0.9, 0.15]], [0.52, [0.4, -0.9, 0.2]], [0.72, [0.6, -0.72, 0.35], 'fall'], [1, [0.6, -0.72, 0.35]]]),
        aim: track(t, [[0, REST_HOLD.aim], [0.08, [0.35, 0.45, 1]], [0.2, [0.25, 0.1, 1]], [0.42, [0.35, -0.45, 1], 'fall'], [0.52, [0.35, -0.4, 1]], [0.72, [0.35, 0, 1], 'fall'], [1, [0.35, 0, 1]]]),
      },
      fist: { p: qrot(back, sub(R.p, frame.p)), q: qmul(back, R.q) },
      elbow: track(t, [[0, [-0.06, 0, -1]], [0.3, [0.05, 0, -1]], [0.5, [0, -0.2, -1]], [0.6, [0, -0.7, -0.8]], [0.7, [0, -0.8, -0.05]], [0.8, [0.3, 0, -1]], [0.84, [0.3, -0.3, -1]], [1, [0.3, -0.3, -1]]]),
      whip: [track(t, [[0, 0], [0.08, 26], [0.2, -24], [0.42, 14], [0.5, -20], [0.7, 24], [0.78, -26], [0.85, 0], [1, 0]]), 0],
      booms: blasts(t).map(s => s * out),
      smoke: WRECK.map(([at, life, p]) => { const { rise, s } = puff(t, at, life); return { p: add(p, [0, 1.3 * rise, -0.2 * rise]), s: 1.3 * s }; }),
    };
  } },
};
const SMOKE_AT = mech.world(solve({ ...CLIPS.idle.pose(0), hold: LEVEL })).muzzle.p;   // the muzzle, levelled

mech.write({ clips: CLIPS, solve });
if (process.argv.includes('--check')) {
  const skip = (joint, c) => joint === 'torso' && Math.abs(c[0]) > 0.95 && c[2] > -0.1;   // the shoulder sockets
  const body = ['torso', 'antenna', 'antennaTip', 'head', 'hips', 'thighL', 'thighR', 'shinL', 'shinR', 'footL', 'footR'];
  mech.report({ clips: CLIPS, solve, groups: {
    armR: [['upperArmR', 'foreArmR', 'handR'], body, { skip }], armL: [['upperArmL', 'foreArmL', 'handL'], body, { skip }], cannon: [['cannon'], [...body, 'upperArmL']],
  } });
}
