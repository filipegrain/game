// Builds the low-poly 3D model of Torre Balística.
// Usage: node tools/models/build-torre-balistica-model.mjs [--check]
// Outputs: assets/models/torre-balistica.glb and assets/models/torre-balistica-viewer.html (opens straight from disk).
// --check: how deep the head and the thrown pieces sink into the rest, and the lowest point, in every clip.

import { sub, add, euler, createMech, track, burst, addFlash, addExplosion, SIDES } from './mech-kit.mjs';
import { PALETTE, EDGES, wall, lampOut, rocks, bush, addPuff, puff, kick, thrown, movingJoints, animate, checkStructure } from './defense-kit.mjs';

const NAME = 'torre-balistica';
const mech = createMech({
  name: NAME, title: 'Torre Balística',
  materials: { ...PALETTE, shine: { color: 0xc2cef8 } },   // the lit edges of the light turret head
  edges: { ...EDGES, steelLight: ['shine', 'steel'] },
});
const { node, part } = mech, { joint, rest } = movingJoints(mech);

// Joints. The base never moves; the turret turns about its own vertical axis; the head rocks on the neck (and is blown off it);
// each barrel slides along its Z. Lit parts have joints of their own, so that they can go out.
const TURRET = [0, 2.12, 0], HEAD = [0, 2.72, 0];
const barrel = s => [s * 0.34, 3.4, 1.35], TIP = 2.6;
node(NAME, null);
node('base', NAME);
joint('baseLights', 'base', undefined, { s: 1 });
joint('collar', 'base', undefined, { s: 1 });
joint('turret', NAME, TURRET);
joint('neck', 'turret', undefined, { s: 1 });
joint('neckLights', 'neck', undefined, { s: 1 });
joint('head', 'turret', sub(HEAD, TURRET));
joint('headLights', 'head', undefined, { s: 1 });
for (const [k, s] of SIDES) {
  joint('barrel' + k, 'head', sub(barrel(s), HEAD), { s: 1 });
  joint('muzzle' + k, 'barrel' + k, [0, 0, TIP - barrel(s)[2]], { s: 0 });
}
// Joint that stays hidden until some clip shows it: at `at` from its parent, turned `rot`. Returns its part, drawn round the joint's own origin.
const hidden = (id, parent, at, rot) => joint(id, parent, at, { s: 0, ...(rot && { q: euler(rot) }) });

const GROUND = 0.32;

// Block leaning on the bunker, facing `yaw`: w wide and reaching `out` from the axis at its foot, `top` high.
// Returns the wall of its sloping face (0, 0 is its middle), its height h and how far the face leans back.
function buttress(p, yaw, w, out, top) {
  const d = 1.1, h = top - GROUND + 0.1, y = top - h / 2, a = yaw * Math.PI / 180, taper = [0.82, 0.58];
  const at = r => [Math.sin(a) * r, y, Math.cos(a) * r];
  p.box('steel', at(out - d / 2), [w, h, d], { bev: 0.07, top: taper, rot: [0, yaw, 0] });
  const run = d / 2 * (1 - taper[1]), lean = Math.atan(run / h) * 180 / Math.PI;
  return { f: wall(p, at(out - run / 2), yaw, lean), h, lean };
}
// Yellow paint over a buttress's upper edge and down both corners.
function paint(f, h, w, leg) {
  const y = h / 2 - 0.2;
  f.panel('yellow', 0, y, w, 0.15);
  for (const [, s] of SIDES) f.panel('yellow', s * (w / 2 - 0.065), y - leg / 2, 0.13, leg + 0.15);
}

function buildBase() {
  const p = part('base'), light = part('baseLights'), collar = part('collar');
  rocks(p, { rx: 2.1, h: GROUND, n: 15, seed: 4 });
  bush(p, [0.95, GROUND - 0.05, 1.7], 0.55, 1);
  bush(p, [-1.75, GROUND - 0.05, 0.62], 0.62, 2);
  bush(p, [1.75, GROUND - 0.05, -0.62], 0.6, 3);
  bush(p, [-0.98, GROUND - 0.05, -1.68], 0.5, 4);

  p.tube('hull', [0, 1.02, 0], 1.5, 1.44, 'y', { r1: 1.26, sides: 8 });
  p.tube('steel', [0, 1.76, 0], 1.32, 0.14, 'y', { r1: 1.24, sides: 8 });

  for (const yaw of [45, 135, -135, -45]) {
    const { f, h } = buttress(p, yaw, 0.86, 1.78, 1.68);
    paint(f, h, 0.6, 0.42);
  }
  const front = buttress(p, 0, 1.16, 1.8, 1.64);
  paint(front.f, front.h, 0.86, 0.42);
  front.f.panel('joint', 0, -0.21, 0.5, 0.94, 0.02);
  front.f.panel('hull', 0, -0.24, 0.38, 0.84, 0.035);
  front.f.panel('joint', 0, 0.02, 0.2, 0.07, 0.042);
  wall(light, front.f.put(0, 0, 0), 0, front.lean).panel('cyan', 0, 0.02, 0.22, 0.09, 0.05);
  p.box('steel', [0, GROUND + 0.06, 1.8], [1.16, 0.26, 0.34], { bev: 0.04 });
  wall(p, [0, GROUND + 0.07, 1.97]).hazard(0, 0, 1.04, 0.17, 5);

  const back = buttress(p, 180, 1.36, 1.8, 1.8);
  back.f.vent(0, 0.14, 0.86, 0.7, 4);
  back.f.hazard(0, -0.5, 1.16, 0.22, 5);
  for (const [, s] of SIDES) lampOut(p, light, [s * 1.275, 1.02, 0], s * 90, 'amber', 0.62, 0.26, { y: 0.1, tilt: 8.7, frame: 0.07 });

  collar.tube('joint', [0, 1.88, 0], 1.14, 0.1, 'y', { sides: 16, line: false });
  light.tube('amber', [0, 1.88, 0], 1.17, 0.12, 'y', { sides: 16 });
  collar.tube('steel', [0, 2.01, 0], 1.1, 0.2, 'y', { r1: 1.02, sides: 16 });
  collar.tube('hullDark', [0, 2.105, 0], 0.92, 0.04, 'y', { sides: 16, line: false });
}

function buildTurret() {
  const neck = part('neck', TURRET), neckLight = part('neckLights', TURRET), p = part('head', HEAD), light = part('headLights', HEAD);
  // Neck: the same from all eight directions.
  neck.tube('hullDark', [0, 2.37, 0], 0.8, 0.54, 'y', { sides: 8 });
  for (let i = 0; i < 8; i++) {
    const a = i * Math.PI / 4, r = 0.739;
    lampOut(neck, neckLight, [Math.sin(a) * r, 2.34, Math.cos(a) * r], i * 45, 'cyan', 0.42, 0.24, { frame: 0.04 });
  }
  neck.tube('hull', [0, 2.67, 0], 0.86, 0.22, 'y', { sides: 8 });

  p.box('steelLight', [0, 3.54, -0.2], [2.16, 1.66, 2.2], { bev: 0.34 });
  p.box('steel', [0, 4.43, -0.2], [1.12, 0.26, 1.2], { bev: 0.07 });
  const roof = wall(p, [0, 4.56, -0.2], 0, 90);
  roof.panel('hull', 0, 0, 0.84, 0.92);
  for (const y of [-0.24, 0, 0.24]) roof.panel('hullDark', 0, y, 0.6, 0.1, 0.03);

  for (const [, s] of SIDES) {
    p.box('steel', [s * 1.12, 3.52, -0.2], [0.3, 1.2, 1.5], { bev: 0.1 });
    p.box('steelLight', [s * 1.36, 3.52, -0.2], [0.46, 1.0, 1.26], { bev: 0.12 });
    lampOut(p, light, [s * 1.59, 3.52, -0.2], s * 90, 'cyan', 0.78, 0.5, { frame: 0.07 });
    lampOut(p, light, [s * 1.39, 3.52, 0.43], 0, 'cyan', 0.16, 0.5, { frame: 0.04 });
    lampOut(p, light, [s * 1.39, 3.52, -0.83], 180, 'cyan', 0.16, 0.5, { frame: 0.04 });
  }

  wall(p, [0, 3.54, -1.3], 180).panel('steel', 0, 0, 1.16, 0.86, 0.05);
  wall(p, [0, 3.54, -1.35], 180).vent(0, 0, 0.92, 0.64, 4);

  // Barrel mount.
  p.box('steelLight', [0, 3.42, 1.0], [1.5, 1.08, 0.7], { bev: 0.16 });
  wall(p, [0, 3.4, 1.35]).panel('hull', 0, 0, 1.18, 0.72, 0.02);
  for (const [k, s] of SIDES) {
    p.tube('steel', [s * 0.77, 3.42, 1.03], 0.17, 0.12, 'x', { sides: 8 });

    drawBarrel(part('barrel' + k, barrel(s)), barrel(s));
  }
}
function drawBarrel(b, at) {
  const z = v => [at[0], at[1], v];
  b.pipe('steel', z(1.05), z(1.55), 0.23, 0.23);
  b.pipe('hull', z(1.05), z(TIP - 0.1), 0.17, 0.17);
  b.pipe('steelLight', z(2.1), z(2.2), 0.21, 0.21);
  b.pipe('yellow', z(2.22), z(TIP), 0.28, 0.28);
  b.tube('joint', z(TIP), 0.17, 0.03, 'z', { line: false });
}
buildBase();
buildTurret();

// Shots: a flash on each muzzle and two wisps of smoke that stay where the muzzle was.
const WISPS = [{ at: 0.12, life: 0.75, size: 0.8 }, { at: 0.28, life: 0.7, size: 0.55 }];
for (const [k, s] of SIDES) {
  addFlash(part('muzzle' + k), 2.1);
  WISPS.forEach(({ size }, i) => addPuff(hidden('wisp' + k + i, 'head', add(sub(barrel(s), HEAD), [0, 0.1, TIP - 1.25])), size, 'smokeLight', 'smokeLight'));
}
const shot = k => t => ({
  ['barrel' + k]: { move: [0, 0, -0.28 * kick(t, 0, 0.85)] },
  ['muzzle' + k]: { s: kick(t, 0, 0.42) },
  head: { turn: [-2 * kick(t, 0, 0.9), 0, 0] },
  ...Object.fromEntries(WISPS.map(({ at, life }, i) => { const f = puff(t, at, life); return ['wisp' + k + i, { move: [0, 0.7 * f.rise, 0.15 * i], s: f.s }]; })),
});

// Death. Everything that breaks is swapped at BOOM, inside the first explosion.
const BOOM = 1 / 40, LAND = 17 / 40;
const BLASTS = [{ at: BOOM, rate: 9 }, { at: 11 / 40, rate: 12 }, { at: LAND, rate: 10 }, { at: 21 / 40, rate: 13 }];
{
  // The first one covers the turret whichever way it faces.
  hidden('boom0', NAME, [0, 3.3, 0]);
  for (const [at, size] of [[[0, 1, 0], 3.4], [[0, 0.1, 1.7], 3], [[0, 0.1, -1.7], 3], [[1.6, 0.1, 0], 3], [[-1.6, 0.1, 0], 3], [[1.15, 0, 1.15], 2.4], [[-1.15, 0, 1.15], 2.4], [[1.15, 0, -1.15], 2.4], [[-1.15, 0, -1.15], 2.4], [[1, -1, 1], 1.8], [[-1, -1, 1], 1.8], [[0, -1, -1.3], 1.8]])
    addExplosion(part('boom0', sub([0, 0, 0], at)), size);
  addExplosion(hidden('boom1', NAME, [-1.1, 1.5, 1.3]), 2);
  addExplosion(hidden('boom2', NAME, [0.9, 1.9, 1.9]), 2.6);
  addExplosion(hidden('boom3', NAME, [-0.6, 2.2, 0.9]), 1.7);
}
// What the head leaves on the bunker: a burnt hole with torn plates round it.
{
  const p = hidden('wreck', 'base', [0, 0, 0]);
  p.tube('joint', [0, 1.86, 0], 1.12, 0.08, 'y', { sides: 8, line: false });
  p.tube('hullDark', [-0.25, 2.0, -0.25], 0.72, 0.4, 'y', { r1: 0.6, sides: 8 });
  [[10, 0.5, 0.45, 40], [62, 0.42, 0.3, 60], [118, 0.5, 0.5, 25], [165, 0.6, 0.35, 45], [205, 0.45, 0.62, 12], [250, 0.55, 0.5, 30], [292, 0.4, 0.66, 16], [330, 0.5, 0.4, 48]].forEach(([yaw, w, h, out], i) => {
    const a = yaw * Math.PI / 180;
    p.box(i % 3 ? 'steel' : 'hull', [Math.sin(a) * 1.12, 1.84 + h * 0.36, Math.cos(a) * 1.12], [w, h, 0.12], { bev: 0.03, top: [0.45, 1], rot: [out, yaw, 0] });
  });
}
// Burns on the head, and the socket the left barrel was torn from.
{
  hidden('burns', 'head', [0, 0, 0]);
  const p = part('burns', HEAD), at = barrel(1);
  p.tube('joint', [at[0], at[1], 1.38], 0.3, 0.06, 'z', { sides: 8, line: false });
  p.pipe('steelDark', [at[0], at[1], 1.2], [at[0] + 0.04, at[1] - 0.03, 1.52], 0.19, 0.15);
  const top = wall(p, [0, 4.56, -0.2], 0, 90), gash = wall(p, [0.91, 4.2, -0.2], 90, 45);
  top.panel('joint', 0.1, -0.12, 0.66, 0.62, 0.05);
  gash.panel('joint', 0.05, 0, 1.05, 0.46, 0.02);
  for (const [x, y, w, h, turn] of [[-0.36, 0.2, 0.34, 0.26, 20], [0.1, 0.24, 0.4, 0.22, -14], [0.5, 0.16, 0.26, 0.34, 30], [-0.12, -0.24, 0.44, 0.24, 10], [0.4, -0.22, 0.3, 0.26, -24]])
    p.box('steel', gash.put(x, y, 0.06), [w, 0.08, h], { bev: 0.03, rot: [turn, 90 + turn, -30] });
}
// Pieces thrown off: where each comes to rest and how it lies, where it starts, height of its flight, landing moment, spin.
const PIECES = {
  barrelOff: { at: [-0.27, 0.69, 1.99], lie: [4, -100, 0], from: [0.4, 3.4, 1.9], up: 1.3, land: 0.5, spin: [360, 100, 0] },
  bit0: { at: [1.62, 0.43, 1.2], lie: [0, 30, 0], from: [0.8, 3.4, 0.6], up: 1.4, land: 0.42, spin: [360, 0, 200] },
  bit1: { at: [-1.75, 0.42, 1.12], lie: [0, 60, 8], from: [-0.8, 3.6, 0.5], up: 1.7, land: 0.52, spin: [-300, 90, 0] },
  bit2: { at: [-1.95, 0.42, -0.2], lie: [0, 10, 0], from: [-0.9, 3.2, -0.2], up: 1.0, land: 0.38, spin: [0, 80, 360] },
  bit3: { at: [1.15, 0.43, -1.65], lie: [0, 70, 0], from: [0.6, 3.6, -0.7], up: 1.6, land: 0.5, spin: [-360, 0, 90] },
};
hidden('barrelOff', NAME, PIECES.barrelOff.at, PIECES.barrelOff.lie);
drawBarrel(part('barrelOff', [0, 0, (1.05 + TIP) / 2]), [0, 0, 0]);
[['steelLight', [0.5, 0.2, 0.36]], ['steel', [0.42, 0.18, 0.5]], ['yellow', [0.36, 0.18, 0.26]], ['steelLight', [0.5, 0.2, 0.4]]].forEach(([mat, size], i) =>
  hidden('bit' + i, NAME, PIECES['bit' + i].at, PIECES['bit' + i].lie).box(mat, [0, 0, 0], size, { bev: 0.04, top: [0.7, 0.8] }));

const SMOKE = [
  { p: [0.3, 2.6, 0.5], at: 0.06, life: 0.4, size: 1.9 }, { p: [-0.6, 2.4, 0.3], at: 0.14, life: 0.42, size: 1.6 },
  { p: [-0.9, 1.7, 1.3], at: 0.3, life: 0.36, size: 1.3 }, { p: [0.5, 2.6, 0.7], at: 0.42, life: 0.4, size: 1.9 },
  { p: [-0.5, 2.5, 0.2], at: 0.5, life: 0.35, size: 1.7 }, { p: [0.1, 2.9, 0], at: 0.58, life: 0.26, size: 1.3 },
];
SMOKE.forEach(({ p, size }, i) => addPuff(hidden('smoke' + i, NAME, p), size));

const HEAD_FALL = [   // t, [x, y, z] from its place on the neck, degrees
  [0, [0, 0, 0], [0, 0, 0]], [BOOM, [0, 0.1, 0], [-4, 0, 0]], [0.13, [0.05, 0.85, 0], [-22, 6, 10]], [0.22, [0.12, 1.05, 0.05], [-24, 12, 6]],
  [0.32, [0.22, 0.45, 0.15], [-6, 17, -10]], [LAND, [0.47, -1.02, 0.4], [20, 20, -22]], [0.48, [0.49, -0.86, 0.42], [13, 21, -17]], [0.55, [0.49, -1.02, 0.42], [18, 22, -22]], [1, [0.49, -1.02, 0.42], [18, 22, -22]],
];
function death(t) {
  const whole = t < BOOM - 1e-6 ? 1 : 0;
  return {
    head: { move: track(t, HEAD_FALL.map(([at, move]) => [at, move])), turn: track(t, HEAD_FALL.map(([at, , turn]) => [at, turn])) },
    ...Object.fromEntries(['neck', 'collar', 'baseLights', 'neckLights', 'headLights', 'barrelL'].map(id => [id, { s: whole }])),
    ...Object.fromEntries(['wreck', 'burns'].map(id => [id, { s: 1 - whole }])),
    barrelR: { turn: [14 * (1 - whole), 0, 0] },
    ...Object.fromEntries(Object.entries(PIECES).map(([id, { at, from, up, land, spin }]) => [id, thrown(t, { at: BOOM, land, from: sub(from, at), to: [0, 0, 0], up, spin })])),
    ...Object.fromEntries(BLASTS.map(({ at, rate }, i) => ['boom' + i, { s: burst(t, at, rate), turn: [0, t * 120, 0] }])),
    ...Object.fromEntries(SMOKE.map(({ at, life }, i) => { const f = puff(t, at, life); return ['smoke' + i, { move: [0.25 * f.rise, 1.9 * f.rise, 0], s: f.s }]; })),
  };
}

const wave = (t, n = 1) => Math.sin(t * n * Math.PI * 2);
const model = animate(rest, {
  idle: { time: 2.4, frames: 48, pose: t => ({ turret: { turn: [0, 8 * wave(t), 0] }, ...Object.fromEntries(['barrelL', 'barrelR'].map(id => [id, { turn: [3.5 * wave(t, 2), 0, 0] }])) }) },
  turn: { time: 3, frames: 48, pose: t => ({ turret: { turn: [0, 360 * t, 0] } }) },   // for the viewer: how it aims
  attack: { time: 0.35, frames: 14, pose: shot('L') },
  attack2: { time: 0.35, frames: 14, pose: shot('R') },
  death: { time: 1.6, frames: 40, pose: death },
});
mech.write(model);
if (process.argv.includes('--check')) {
  const still = ['base', 'collar', 'wreck'];
  checkStructure(mech, model, /^(boom|smoke|wisp|muzzle)/, { head: [['head', 'barrelL', 'barrelR'], still], bits: [Object.keys(PIECES), [...still, 'head', 'barrelR']] });
}
