// Builds the low-poly 3D model of the Bateria Costeira, the big fixed twin gun that guards each lane.
// Usage: node tools/models/build-bateria-costeira-model.mjs [--check]
// Outputs: assets/models/bateria-costeira.glb and assets/models/bateria-costeira-viewer.html (opens straight from disk).
// --check: how deep the turret, the snapped mast and the thrown pieces sink into the rest, and the lowest point, in every clip.

import { add, mul, qrot, euler, flat, sub, mirror, plate, track, addFlash, addExplosion, createMech, SIDES } from './mech-kit.mjs';
import { PALETTE, EDGES, wall, lampOut, rocks, bush, addPuff, puff, thrown, movingJoints, animate, checkStructure } from './defense-kit.mjs';

const NAME = 'bateria-costeira';
const mech = createMech({ name: NAME, title: 'Bateria Costeira', materials: { ...PALETTE, haze: { color: 0x868da8 }, hazeLight: { color: 0xb6bedb } }, edges: { ...EDGES } });
const { node, part } = mech, { joint, rest } = movingJoints(mech);

// Joints. Each barrel sits where it leaves the turret and points along +Z, so it can recoil on its own.
const GROUND = 0.55;                       // top of the rock
const TURRET = [0, 2.75, 0];
const barrel = s => [s * 0.42, 3.6, 0.95];
const TIP = 3.02;                          // z of the muzzles
// The mast stands outside the turret's reach (1.8) and ends below the barrels (3.35), which pass over it.
const MAST = [1.82, -1.16], BEACON = [MAST[0], 3.06, MAST[1]];
const SNAP = [MAST[0], 1.69, MAST[1]], CORE = [0, 0.9, 0];
node(NAME, null);
node('base', NAME);
joint('baseLights', 'base', CORE, { s: 1 });   // everything lit sits on joints of its own, to go dark in the wreck
joint('pedestal', 'base', CORE, { s: 1 });     // swapped for the stump by the first explosion
joint('stump', 'base', CORE, { s: 0 });
joint('mastTop', 'base', SNAP);
joint('beacon', 'mastTop', sub(BEACON, SNAP), { s: 1 });
joint('turret', NAME, TURRET);
joint('lights', 'turret', undefined, { s: 1 });
joint('scars', 'turret', undefined, { s: 0 });
for (const [k, s] of SIDES) {
  joint('barrel' + k, 'turret', sub(barrel(s), TURRET));
  node('muzzle' + k, 'barrel' + k, [0, 0, TIP - barrel(s)[2]]);
  joint('flash' + k, 'muzzle' + k, undefined, { s: 0 });
}
const MUZZLE = [0, barrel(1)[1] - TURRET[1], TIP + 0.15];   // between the muzzles; a shot moves its smoke to one side
const GUN_SMOKE = [0, 1, 2, 3];
for (const i of GUN_SMOKE) joint('gunSmoke' + i, 'turret', MUZZLE, { s: 0 });
// Explosions of the wreck: at full size from the first frame, then shrinking until `end`.
const BLASTS = [
  { p: [0, 3.35, 0], size: 5.4, at: 0.025, end: 0.2, turn: 0 }, { p: [0, 3.35, 0], size: 4.4, at: 0.025, end: 0.15, turn: 31 },
  { p: [-0.95, 1.7, 0.9], size: 2.6, at: 0.3, end: 0.46, turn: 20 }, { p: [0.75, 1.75, 0.8], size: 3, at: 0.5, end: 0.68, turn: 50 },
  { p: [-0.2, 2.4, -0.6], size: 2.4, at: 0.6, end: 0.74, turn: 10 },
];
BLASTS.forEach(({ p }, i) => joint('blast' + i, NAME, p, { s: 0 }));
// Smoke of the wreck: where and when it is born, how long it lives.
const FUMES = [
  { p: [-0.7, 2.3, 0.5], at: 0.1, life: 0.45, size: 1.9 }, { p: [0.8, 2.4, 0.3], at: 0.14, life: 0.46, size: 1.7 },
  { p: [0, 2.9, -0.3], at: 0.2, life: 0.48, size: 2.1 }, { p: [-1.1, 1.7, 0.8], at: 0.32, life: 0.42, size: 1.4 },
  { p: [0.7, 2.0, 0.7], at: 0.45, life: 0.38, size: 1.7 }, { p: [-0.4, 2.4, -0.4], at: 0.5, life: 0.35, size: 1.8 },
  { p: [0.5, 2.6, -0.6], at: 0.56, life: 0.29, size: 1.3 },
];
FUMES.forEach(({ p }, i) => joint('fume' + i, NAME, p, { s: 0 }));
// Pieces thrown off, which stay lying around: where, how turned and when they land.
const BITS = [
  { mat: 'steel', size: [0.62, 0.14, 0.46], to: [-0.57, 0.62, 1.72], lie: [8, 35, 0], land: 0.4 },
  { mat: 'steel', size: [0.5, 0.13, 0.36], to: [0.98, 0.61, 1.7], lie: [0, -28, 7], land: 0.46 },
  { mat: 'hull', size: [0.42, 0.26, 0.3], to: [-2.13, 0.68, 0.05], lie: [0, 20, 6], land: 0.36 },
  { mat: 'steel', size: [0.56, 0.14, 0.4], to: [-0.75, 0.62, -1.8], lie: [-6, 60, 0], land: 0.42 },
  { mat: 'hull', size: [0.34, 0.2, 0.3], to: [0.1, 0.65, 1.98], lie: [0, 50, 0], land: 0.5 },
  { mat: 'yellow', size: [0.44, 0.12, 0.24], to: [2.18, 0.6, 0.4], lie: [0, 70, 0], land: 0.44 },
];
BITS.forEach((_, i) => joint('bit' + i, NAME, undefined, { s: 0 }));

const FOOT = GROUND - 0.05, TOP = 2.4;
const LEAN = Math.atan(1.42 * 0.28 / (TOP - FOOT)) * 180 / Math.PI;
// The pedestal up to height h, and `side(yaw, y)`: a point on the middle of one of its four faces.
function pedestalBody(p, h) {
  const k = (h - FOOT) / (TOP - FOOT);
  p.tube('hull', [0, (FOOT + h) / 2, 0], 1.36, h - FOOT, 'y', { r1: 1.36 - 0.38 * k, sides: 8 });
  // Four tapered plates, one per side, over the darker core.
  const w = 0.82 - 0.22 * k, face = [[-0.82, FOOT], [0.82, FOOT], [w, h], [-w, h]];
  p.slab('steel', 'z', face, -1.42, 1.42, { bev: 0.07, narrow: 0.28 * k });
  p.slab('steel', 'x', face, -1.42, 1.42, { bev: 0.07, narrow: 0.28 * k });
  for (const yaw of [0, 90, 180, -90]) wall(p, side(yaw, 0.76), yaw, LEAN).hazard(0, 0, 1.5, 0.27, 5);
}
function side(yaw, y) {
  const a = yaw * Math.PI / 180, r = 1.42 * (1 - 0.28 * (y - FOOT) / (TOP - FOOT));
  return [Math.sin(a) * r, y, Math.cos(a) * r];
}
function buildPedestal() {
  const p = part('pedestal', CORE);
  pedestalBody(p, TOP);
  wall(p, side(180, 1.62), 180, LEAN).vent(0, 0, 0.82, 0.72);
  p.slab('hullLight', 'z', [[-0.6, 0.98], [0.6, 0.98], [0.46, 2.2], [-0.46, 2.2]], 0, 1.36, { bev: 0.03, narrow: 0.38 });
  // Neck with the lit ring.
  p.tube('hull', [0, 2.42, 0], 1.06, 0.14, 'y', { sides: 12 });
  p.tube('joint', [0, 2.6, 0], 0.86, 0.3, 'y', { sides: 12, line: false });
  p.tube('cyan', [0, 2.6, 0], 0.93, 0.17, 'y', { sides: 12, line: false });
  p.tube('cyanHot', [0, 2.61, 0], 0.945, 0.06, 'y', { sides: 12, line: false });
  p.tube('joint', [0, 2.75, 0], 0.8, 0.2, 'y', { sides: 12, line: false });   // fills the gap when the turret rocks
}
// What the magazine leaves of the pedestal: burst open, low in front and high behind, where the turret leans on it.
function buildStump() {
  const p = part('stump', CORE), H = 1.2;
  pedestalBody(p, H);
  p.tube('joint', [0, H + 0.02, 0], 1.02, 0.08, 'y', { sides: 8, line: false });
  // Torn plates still standing: [face, left, right, height at each of them].
  for (const [yaw, x0, x1, y0, y1] of [[180, -0.7, -0.08, 1.75, 2.25], [180, -0.12, 0.66, 2.1, 1.55], [90, 0.1, 0.72, 1.5, 1.95], [-90, -0.72, -0.16, 1.9, 1.4], [0, -0.74, -0.42, 1.5, 1.24], [0, 0.34, 0.74, 1.22, 1.42]]) {
    const q = euler([-LEAN, yaw, 0]), base = 1.05;
    plate(p, 'steel', [[x0, 0], [x1, 0], [x1 * 0.92, y1 - base], [x0 * 0.92, y0 - base]], add(side(yaw, base), qrot(q, [0, 0, -0.07])), qrot(q, [0, 1, 0]), qrot(q, [0, 0, 1]), 0.13, { bev: 0.03 });
  }
}
function buildBunker(p, lit, s) {
  const x0 = s * 1.02, x1 = s * 1.92, front = 0.82, back = -0.62;
  p.slab('steel', 'x', [[back, 0.45], [front, 0.45], [front, 1.42], [front - 0.2, 1.64], [back + 0.12, 1.64], [back, 1.5]], x0, x1, { bev: 0.07 });
  const door = wall(p, [s * 1.5, 0.95, front], 0);
  door.panel('yellow', 0, 0, 0.56, 0.78, 0.03);
  door.panel('joint', 0, -0.05, 0.36, 0.68, 0.045);
  wall(lit, [s * 1.5, 0.95, front], 0).panel('cyan', 0, 0.12, 0.2, 0.2, 0.06);
  lampOut(p, lit, [x1, 1.12, 0.05], s * 90, 'cyan', 0.7, 0.12);
  p.box('hull', [s * 1.5, 1.68, -0.02], [0.5, 0.12, 0.62], { bev: 0.03 });
  wall(p, [s * 1.5, 1.74, -0.02], 0, 90).vent(0, 0, 0.36, 0.48, 3);
}
function buildMast(p) {
  const [x, z] = MAST;
  p.box('hull', [x, 0.62, z], [0.52, 0.24, 0.52], { bev: 0.05 });
  p.tube('hullDark', [x, (0.65 + SNAP[1]) / 2, z], 0.17, SNAP[1] - 0.65, 'y', { sides: 8 });
  for (const y of [1.1, 1.65]) p.tube('hull', [x, y, z], 0.2, 0.09, 'y', { sides: 8, line: false });
  const t = part('mastTop', SNAP);
  t.tube('hullDark', [x, (SNAP[1] + 2.25) / 2, z], 0.17, 2.25 - SNAP[1], 'y', { sides: 8 });
  t.tube('steel', [x, 2.2, z], 0.2, 0.18, 'y', { r1: 0.26, sides: 8 });
  t.tube('yellow', [x, 2.37, z], 0.27, 0.17, 'y', { sides: 8 });
  t.tube('steel', [x, 2.7, z], 0.07, 0.55, 'y', { sides: 6 });
  t.box('hullDark', BEACON, [0.14, 0.19, 0.14], { bev: 0.03 });   // the lamp while it is off
  const b = part('beacon', BEACON);
  b.box('red', BEACON, [0.22, 0.28, 0.22], { bev: 0.06 });
  b.box('redHot', [x, 3.08, z], [0.11, 0.16, 0.24], flat);
  b.box('redHot', [x, 3.08, z], [0.24, 0.16, 0.11], flat);
}
function buildBase() {
  const p = part('base');
  rocks(p, { rx: 2.5, h: GROUND, n: 17, seed: 3 });
  const lit = part('baseLights', CORE);
  for (const [, s] of SIDES) buildBunker(p, lit, s);
  buildMast(p);
  // Taller blocks here and there, so the rim is not an even ring: [x, z, width, height, turn].
  for (const [x, z, w, h, turn] of [[-2.1, -0.75, 0.62, 0.95, 20], [-1.62, -1.5, 0.7, 0.82, 48], [2.2, -0.42, 0.5, 0.86, 8], [0.62, -2.08, 0.6, 0.8, -14],
    [-2.26, 0.62, 0.46, 0.76, -16], [2.1, 1.0, 0.54, 0.78, 24], [-0.98, 2.02, 0.6, 0.72, -26]]) {
    p.box('rock', [x, h / 2, z], [w, h, w * 0.86], { bev: 0.07, top: [0.86, 0.84], rot: [0, turn, 0] });
  }
  bush(p, [-1.55, 0.5, -1.02], 0.85, 2);
  bush(p, [1.12, 0.5, -1.78], 0.62, 5);
  bush(p, [-1.5, 0.5, 1.5], 0.6, 7);
  bush(p, [1.72, 0.5, 1.45], 0.5, 11);
}

function buildTurret() {
  const p = part('turret', TURRET), lit = part('lights', TURRET);
  p.tube('hullDark', [0, 2.82, 0], 1.02, 0.16, 'y', { sides: 12 });
  // Dark core, with a steel cheek on each side and steel roof armour.
  const core = [[-0.95, 2.86], [0.95, 2.86], [1.15, 3.1], [1.15, 3.9], [0.85, 4.16], [-0.85, 4.16], [-1.15, 3.9], [-1.15, 3.1]];
  p.slab('hull', 'z', core, -1.24, 0.92, { bev: 0.1 });
  p.slab('steel', 'x', [[0.7, 2.86], [1.12, 3.02], [1.12, 3.22], [0.8, 3.3], [0.3, 3.3], [0.3, 2.86]], -0.86, 0.86, { bev: 0.05 });
  for (const [, s] of SIDES) {
    p.slab('steel', 'x', [[-0.86, 2.92], [0.6, 2.92], [0.86, 3.12], [0.86, 3.5], [0.55, 3.98], [-0.8, 3.98], [-1.02, 3.76], [-1.02, 3.1]], s * 0.98, s * 1.42, { bev: 0.1 });
    lampOut(p, lit, [s * 1.42, 3.45, -0.1], s * 90, 'cyan', 0.92, 0.2, { frame: 0.06 });
    lampOut(p, lit, [s * 1.255, 3.38, 0.86], 0, 'cyan', 0.11, 0.32, { frame: 0.03 });
    lampOut(p, lit, [s * 1.255, 3.45, -1.02], 180, 'cyan', 0.11, 0.36, { frame: 0.03 });
    p.slab('steel', 'z', mirror([[0.5, 4.1], [0.84, 4.1], [0.84, 4.18], [0.72, 4.26], [0.5, 4.26]], s), -1.05, 0.75, { bev: 0.03 });
  }
  p.box('steel', [0, 4.17, -0.86], [1.0, 0.14, 0.5], { bev: 0.04 });
  wall(p, [0, 4.24, -0.86], 0, 90).vent(0, 0, 0.72, 0.3, 3);
  p.box('steel', [0, 4.17, 0.68], [1.0, 0.14, 0.34], { bev: 0.04 });
  wall(p, [0, 4.24, 0.68], 0, 90).panel('yellow', 0, 0, 0.7, 0.12);
  const rear = wall(p, [0, 3.5, -1.24], 180);
  rear.panel('steel', 0, 0, 1.3, 0.92, 0.05);
  wall(p, [0, 3.5, -1.29], 180).vent(0, 0, 0.96, 0.66, 4);
  // Dome on the roof.
  p.tube('hullDark', [0, 4.22, -0.06], 0.68, 0.16, 'y', { sides: 10 });
  p.tube('hullDark', [0, 4.42, -0.06], 0.53, 0.26, 'y', { r1: 0.36, sides: 10 });    // the dome gone dark, inside the lit one
  lit.tube('cyan', [0, 4.36, -0.06], 0.58, 0.16, 'y', { sides: 10 });
  lit.tube('cyan', [0, 4.51, -0.06], 0.58, 0.16, 'y', { r1: 0.38, sides: 10 });
  lit.tube('cyanHot', [0, 4.595, -0.06], 0.3, 0.03, 'y', { sides: 10, line: false });
  // Holes blown in the armour, for the wreck: roof, left cheek, rear.
  const scars = part('scars', TURRET);
  const hole = (at, dir, normal, w) => {
    plate(scars, 'steelLight', [[-0.5, -0.2], [-0.1, -0.5], [0.42, -0.36], [0.52, 0.16], [0.08, 0.5], [-0.4, 0.34]].map(q => mul(q, w)), at, dir, normal, 0.05, { bev: 0 });
    plate(scars, 'joint', [[-0.38, -0.14], [-0.08, -0.38], [0.32, -0.26], [0.4, 0.12], [0.06, 0.38], [-0.3, 0.26]].map(q => mul(q, w)), at, dir, normal, 0.08, flat);
  };
  hole([-0.66, 4.26, 0.38], [0, 0, 1], [0, 1, 0], 0.52);
  hole([1.43, 3.4, 0.2], [0, 1, 0], [1, 0, 0], 0.7);
  hole([-1.43, 3.55, -0.5], [0, 1, 0], [-1, 0, 0], 0.62);
}
function buildBarrel(k, s) {
  const at = barrel(s), [x, y] = at, p = part('barrel' + k, at);
  const step = (mat, z0, z1, r, o) => p.tube(mat, [x, y, (z0 + z1) / 2], r, z1 - z0, 'z', { sides: 8, ...o });
  step('steel', 0.7, 1.36, 0.33);          // starts inside the turret, so a recoil opens no gap
  step('hull', 1.3, 1.8, 0.25);
  step('steel', 1.75, 2.8, 0.16);
  step('hullDark', 2.2, 2.32, 0.185, { line: false });
  step('steelLight', 2.72, TIP, 0.2);
  step('joint', TIP - 0.02, TIP + 0.012, 0.13, { line: false });
}

function buildEffects() {
  for (const [k] of SIDES) addFlash(part('flash' + k), 1.9);
  for (const i of GUN_SMOKE) addPuff(part('gunSmoke' + i), 1.15, 'haze', 'hazeLight');
  BLASTS.forEach(({ size }, i) => addExplosion(part('blast' + i), size));
  addPuff(part('blast0'), 5.3, 'glow', 'glowHot');       // a ball of fire that hides the whole turret
  FUMES.forEach((_, i) => addPuff(part('fume' + i), 1, 'smokeLight', 'hazeLight'));
  BITS.forEach(({ mat, size }, i) => part('bit' + i).box(mat, [0, 0, 0], size, { bev: 0.04, top: [0.8, 0.7] }));
}

buildBase();
buildPedestal();
buildStump();
buildTurret();
for (const [k, s] of SIDES) buildBarrel(k, s);
buildEffects();

// ---------------------------------------------------------------------------
// Clips
// ---------------------------------------------------------------------------
const idle = t => ({
  turret: { turn: [0, 6 * Math.max(-1, Math.min(1, 1.25 * Math.sin(t * Math.PI * 2))), 0] },
  beacon: { s: track(t, [[0, 1], [0.05, 1.5], [0.2, 1.5], [0.25, 0], [0.5, 0], [0.55, 1.5], [0.7, 1.5], [0.75, 0], [0.95, 0], [1, 1]]) },
});

// A shot of the barrel on side s: everything is at its peak at t = 0.
const shot = (k, s) => t => {
  const rock = track(t, [[0, 1], [0.05, 1], [0.24, -0.45], [0.44, 0.22], [0.64, 0], [1, 0]]);
  const pose = {
    turret: { move: [0, Math.abs(rock) * 0.055, -0.13 * rock], turn: [-3 * rock, s * 3 * rock, 0] },
    ['barrel' + k]: { move: [0, 0, -0.24 * track(t, [[0, 1], [0.12, 1], [0.85, 0], [1, 0]])] },
    ['flash' + k]: { s: track(t, [[0, 1], [0.05, 1], [0.24, 0, 'out'], [1, 0]]) },
  };
  GUN_SMOKE.forEach(i => {
    const p = puff(t, i * 0.07 - 0.02, 0.62 + i * 0.05), out = [0.1, 0.42, -0.3, 0.1][i];
    pose['gunSmoke' + i] = { move: [s * 0.42 + out * p.rise, (0.35 + i * 0.3) * p.rise, 0.15 + (0.75 - i * 0.22) * p.rise], s: p.s * (0.6 + 0.65 * p.rise) };
  });
  return pose;
};

// Frame of death on which the first explosion hides everything: the pedestal becomes the stump and the lights go out.
const FRAMES = 40, GONE = 2 / FRAMES;
const WRECK = { move: [-0.05, -0.69, -0.35], turn: [33, 9, -10] };
function death(t) {
  // The barrels jump back inside the first fireball, slide out in flight, and are rammed in by the landing.
  const rammed = z => track(t, [[0, 0], [0.025, -1.6], [0.1, -1.6], [0.24, -0.1], [0.5, -0.1], [0.55, z], [1, z]]);
  const gone = t >= GONE - 1e-6, pose = {
    baseLights: { s: gone ? 0 : 1 }, lights: { s: gone ? 0 : 1 }, pedestal: { s: gone ? 0 : 1 }, stump: { s: gone ? 1 : 0 }, scars: { s: gone ? 1 : 0 },
    beacon: { s: gone ? 0 : 1 },
    // Thrown up, nose rising, then down nose first into the stump.
    turret: {
      move: track(t, [[0, [0, 0, 0]], [GONE, [0, 0.35, 0]], [0.24, [0.15, 1.25, -0.2], 'out'], [0.5, WRECK.move, 'fall'], [0.57, add(WRECK.move, [0, 0.2, 0]), 'out'], [0.65, WRECK.move, 'fall'], [1, WRECK.move]]),
      turn: track(t, [[0, [0, 0, 0]], [GONE, [-6, 0, 4]], [0.24, [-16, 14, 18]], [0.5, WRECK.turn, 'even'], [0.57, add(WRECK.turn, [-6, 0, -3])], [0.65, WRECK.turn], [1, WRECK.turn]]),
    },
    barrelL: { move: [0, 0, rammed(-0.4)], turn: [track(t, [[0, 0], [0.46, 0], [0.55, 4], [1, 4]]), 0, 0] },
    barrelR: { move: [0, 0, rammed(-0.62)] },
    // Snaps off and comes to lie across its stump and the bunker's roof.
    mastTop: { move: [0, track(t, [[0, 0], [0.12, 0], [0.3, 0.15, 'out'], [1, 0.15]]), 0], turn: [track(t, [[0, 0], [GONE, 0], [0.12, -10], [0.36, 86, 'fall'], [0.42, 78, 'out'], [0.48, 86, 'fall'], [1, 86]]), 0, 0] },
  };
  BLASTS.forEach(({ at, end, turn }, i) => {
    pose['blast' + i] = { s: t < at - 1e-6 ? 0 : track(t, [[at, 1], [at + 0.04, 1.08], [end, 0], [1.01, 0]]), turn: [turn, turn * 1.7, 0] };
  });
  FUMES.forEach(({ at, life, size }, i) => {
    const p = puff(t, at, life);
    pose['fume' + i] = { move: [Math.sin(i * 2.4) * 0.5 * p.rise, 2.3 * p.rise, Math.cos(i * 2.4) * 0.3 * p.rise], s: p.s * size * (0.55 + 0.6 * p.rise) };
  });
  BITS.forEach(({ to, lie, land }, i) => {
    pose['bit' + i] = thrown(t, { at: GONE, land, from: [to[0] * 0.3, 2.6, to[2] * 0.3], to, up: 1.56 + (i % 3) * 0.36, spin: [300, 160, 240 - i * 90], lie });
  });
  return pose;
}

const model = animate(rest, {
  idle: { time: 2.4, frames: 40, pose: idle },
  turn: { time: 4, frames: 48, pose: t => ({ turret: { turn: [0, 360 * t, 0] } }) },
  attack: { time: 0.55, frames: 22, pose: shot('L', 1) },
  attack2: { time: 0.55, frames: 22, pose: shot('R', -1) },
  death: { time: 1.6, frames: FRAMES, pose: death },
});
mech.write(model);
if (process.argv.includes('--check')) {
  const guns = ['turret', 'barrelL', 'barrelR'];
  checkStructure(mech, model, /^(blast|fume|gunSmoke|flash)/, {
    guns: [guns, ['base', 'mastTop', 'beacon']], mast: [['mastTop'], ['base', 'turret']], barrels: [['barrelL', 'barrelR'], ['base', 'mastTop']],
    bits: [BITS.map((_, i) => 'bit' + i), ['base', 'stump', 'turret', 'mastTop']],
  });
}
