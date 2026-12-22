// Builds the low-poly 3D model of the Bateria de Mísseis: a wide armoured base and a turret with two pods of four missiles.
// Usage: node tools/models/build-bateria-misseis-model.mjs [--check]
// Outputs: assets/models/bateria-misseis.glb and assets/models/bateria-misseis-viewer.html (opens straight from disk).
// --check: how deep the turret, the pods and the thrown pieces sink into the rest, and the lowest point, in every clip.

import { add, mul, qrot, euler, flat, sub, createMech, mirror, plate, SIDES, track, burst, addFlash, addJet, addExplosion } from './mech-kit.mjs';
import { PALETTE, EDGES, wall, rocks, bush, addPuff, puff, thrown, repaint, movingJoints, animate, checkStructure } from './defense-kit.mjs';

const NAME = 'bateria-misseis';
const mech = createMech({ name: NAME, title: 'Bateria de Mísseis', materials: { ...PALETTE, white: { color: 0xe4eaff } }, edges: { ...EDGES } });
const { node, part } = mech, { joint, rest } = movingJoints(mech);

// Joints. The base never moves; the turret turns about the neck; the pods tilt on the axle between them, and are drawn level:
// their joint holds the elevation, so each missile flies along its own +Z.
const TURRET = [0, 2.32, 0], PODS = [0, 3.58, 0], ELEVATION = 10;
const POD_X = 0.8, TAIL = -0.7, LEAN = euler([-ELEVATION, 0, 0]);
node(NAME, null);
node('base', NAME);
joint('baseLights', NAME, undefined, { s: 1 });
joint('turret', NAME, TURRET);
joint('turretLights', 'turret', undefined, { s: 1 });
joint('pods', 'turret', sub(PODS, TURRET), { q: LEAN });
for (const [k, s] of SIDES) joint('pod' + k, 'pods', [s * POD_X, 0, 0], { s: 1 });
// 0..3 in the left pod, 4..7 in the right one: top pair, then bottom pair.
const MISSILES = SIDES.flatMap(([, s]) => [1, -1].flatMap(y => [-1, 1].map(x => [x * 0.225, y * 0.24, TAIL])));
MISSILES.forEach((at, i) => joint('missile' + i, i < 4 ? 'podL' : 'podR', at, { s: 1 }));

// Fire and smoke. The missile each pod fires is the outer one of its top pair.
const FIRED = { L: 1, R: 4 }, SMOKES = 8, SOOTS = 11;
for (const [k, s] of SIDES) {
  joint('jet' + k, 'missile' + FIRED[k], undefined, { s: 0 });
  joint('flash' + k, 'pod' + k, [s * 0.225, 0.24, 1.2], { s: 0 });
  joint('back' + k, 'pod' + k, [0, 0, -1.4], { s: 0, q: euler([0, 180, 0]) });
}
for (let i = 0; i < SMOKES; i++) joint('smoke' + i, 'turret', undefined, { s: 0 });
for (let i = 0; i < SOOTS; i++) joint('soot' + i, NAME, undefined, { s: 0 });
// Death: where, when and how big each explosion is (balls: the sides, x, with a fireball that hides a whole pod), then the wreck that takes
// the place of the pods.
const BOOMS = [
  { p: [0, 3.6, 0], at: 1 / 40, size: 5.2, balls: [-0.95, 0.95] },
  { p: [-0.9, 3.7, 1.1], at: 9 / 40, size: 1.9 },
  { p: [1, 1.5, 1.5], at: 14 / 40, size: 2.2 },
  { p: [-0.9, 1.6, -1.3], at: 14 / 40, size: 2.2 },
  { p: [-0.6, 3.2, 0.1], at: 19 / 40, size: 4.4, balls: [-0.5] },
];
BOOMS.forEach(({ p }, i) => joint('boom' + i, NAME, p, { s: 0 }));
joint('scars', NAME, undefined, { s: 0 });
joint('wreckL', NAME, undefined, { s: 0 });
joint('tailL', NAME, undefined, { s: 0 });
joint('wreckR', 'pods', [-POD_X, 0, 0], { s: 0 });
const BITS = 7;
for (let i = 0; i < BITS; i++) joint('bit' + i, NAME, undefined, { s: 0 });

// Part whose lit solids go to a joint of their own, so they can go out.
const lit = (id, origin) => {
  const p = part(id, origin), lights = part(id + 'Lights', origin), pick = f => (mat, ...a) => (/^(amber|cyan)/.test(mat) ? lights : p)[f](mat, ...a);
  return { ...p, box: pick('box'), tube: pick('tube') };
};
// The same part drawn burnt, lamps out.
const BURNT = { steelLight: 'steel', steel: 'hull', hull: 'hullDark', yellow: 'yellowDark', amber: 'joint', amberHot: 'joint' };
const burnt = p => repaint(p, BURNT);

function buildBase() {
  const p = lit('base');
  rocks(p, { rx: 2.3, rz: 2.2, h: 0.32, n: 18, seed: 4 });
  bush(p, [1.52, 0.26, 1.18], 0.72, 2);
  bush(p, [-1.5, 0.26, 1.2], 0.66, 5);
  bush(p, [1.36, 0.26, -1.42], 0.62, 8);

  p.box('hull', [0, 1.2, 0], [2.3, 1.9, 2.1], { bev: 0.08, top: [0.9, 0.9] });
  // Front plate: a steep slope over an upright foot.
  p.slab('steel', 'x', [[0.5, 0.25], [1.86, 0.25], [1.86, 0.62], [1.16, 2.14], [0.5, 2.14]], -0.9, 0.9, { bev: 0.09, narrow: 0.26 });
  const f = wall(p, [0, 1.38, 1.51], 0, 24.7), up = sub(f.put(0, 1, 0), f.put(0, 0, 0)), out = sub(f.put(0, 0, 1), f.put(0, 0, 0));
  f.lamp('amber', 0, -0.44, 1.0, 0.27, 0.07);
  for (const s of [-1, 1]) {
    plate(p, 'white', mirror([[0, -0.2], [0, -0.05], [0.2, 0.17], [0.2, 0.02]], s), f.put(0, 0.3, 0.005), up, out, 0.05, flat);
  }
  f.panel('white', 0, 0.44, 0.13, 0.13, 0.03);
  wall(p, [0, 0.45, 1.86]).hazard(0, 0, 1.62, 0.27);

  // Back plate.
  p.slab('steel', 'x', [[-0.5, 0.25], [-1.62, 0.25], [-1.62, 0.62], [-1.2, 2.14], [-0.5, 2.14]], -0.9, 0.9, { bev: 0.09, narrow: 0.26 });
  wall(p, [0, 1.38, -1.41], 180, 15.4).vent(0, 0.06, 0.98, 0.94, 5);
  wall(p, [0, 0.45, -1.62], 180).hazard(0, 0, 1.62, 0.27);

  for (const [, s] of SIDES) {
    // Flank beside the front plate, with a lit strip in front and a window at the side.
    p.slab('hull', 'x', [[0.3, 0.25], [1.5, 0.25], [1.5, 0.5], [0.98, 2.08], [0.3, 2.08]], s * 0.7, s * 1.24, { bev: 0.07 });
    wall(p, [s * 1.03, 1.29, 1.24], 0, 18.2).lamp('cyan', 0, 0.08, 0.15, 0.95, 0.05);
    const side = wall(p, [s * 1.24, 1.2, 0.9], s * 90);
    side.lamp('cyan', s * 0.04, 0.2, 0.36, 0.26);
    side.panel('yellow', s * 0.13, 0.5, 0.6, 0.1);
    side.panel('yellow', s * 0.38, 0.18, 0.1, 0.56);
    // Shoulder, then the lower block outside it.
    p.box('steel', [s * 1.32, 1.2, -0.27], [0.8, 1.86, 1.42], { bev: 0.1, top: [0.86, 0.9] });
    wall(p, [s * 1.3, 2.13, -0.27], 0, 90).vent(s * 0.08, 0, 0.32, 0.8, 4);
    for (const [z, yaw] of [[0.405, 0], [-0.945, 180]]) {
      const w = wall(p, [s * 1.46, 1.76, z], yaw, 2), out = yaw ? -s : s;
      w.panel('amber', 0, 0.06, 0.32, 0.1, 0.03);
      w.panel('amber', out * 0.11, -0.05, 0.1, 0.16, 0.03);
    }
    p.box('steel', [s * 1.72, 0.82, -0.25], [0.64, 1.2, 1.24], { bev: 0.12, top: [0.86, 0.9] });
    wall(p, [s * 1.79, 0.8, 0.345], 0, 3).lamp('amber', 0, 0, 0.15, 0.42);
    wall(p, [s * 1.79, 0.8, -0.845], 180, 3).lamp('amber', 0, 0, 0.15, 0.42);
    wall(p, [s * 2.02, 0.8, -0.25], s * 90, 2).lamp('amber', 0, 0, 0.5, 0.2);
  }
  p.tube('steelDark', [0, 2.13, 0], 1.2, 0.18, 'y', { r1: 1.12, sides: 12 });
  p.tube('steelLight', [0, 2.25, 0], 1.02, 0.08, 'y', { sides: 12, line: false });
}

function buildTurret() {
  const p = lit('turret', TURRET);
  p.tube('hull', [0, 2.33, 0], 0.88, 0.08, 'y', { sides: 12 });
  p.tube('cyan', [0, 2.45, 0], 0.76, 0.2, 'y', { sides: 12, line: false });
  p.tube('joint', [0, 2.45, 0], 0.7, 0.2, 'y', { sides: 12, line: false });   // seen once the light is out
  for (let i = 0; i < 6; i++) {
    const a = (i + 0.5) / 6 * Math.PI * 2;
    const yaw = a * 180 / Math.PI, at = [Math.sin(a) * 0.74, 2.45, Math.cos(a) * 0.74];
    p.box('hullDark', at, [0.2, 0.18, 0.12], { ...flat, rot: [0, yaw, 0] });
    const b = a - Math.PI / 6;
    p.box('cyanHot', [Math.sin(b) * 0.735, 2.47, Math.cos(b) * 0.735], [0.3, 0.07, 0.05], { ...flat, rot: [0, b * 180 / Math.PI, 0] });
  }
  p.tube('hull', [0, 2.56, 0], 0.86, 0.07, 'y', { sides: 12 });
  // Column between the pods that carries their axle.
  p.box('hull', [0, 3.14, 0], [0.2, 1.16, 0.95], { bev: 0.04, top: [1, 0.7] });
}

const octagon = (w, h, cut) => [[-w + cut, -h], [w - cut, -h], [w, -h + cut], [w, h - cut], [w - cut, h], [-w + cut, h], [-w, h - cut], [-w, -h + cut]];

// A pod, from its middle, on side s: the front half with the tubes, and the tail. They break apart when the left pod is blown off.
function podFront(p, s) {
  p.slab('steel', 'z', octagon(0.65, 0.8, 0.24), -0.42, 0.98, { bev: 0.04 });
  // Frame around the recess with the missiles.
  for (const k of [1, -1]) {
    p.slab(k > 0 ? 'steelLight' : 'steel', 'z', [[-0.47, k * 0.5], [0.47, k * 0.5], [0.65, k * 0.56], [0.41, k * 0.8], [-0.41, k * 0.8], [-0.65, k * 0.56]], 0.96, 1.25, { bev: 0.03 });
    p.slab('steel', 'z', [[k * 0.47, -0.5], [k * 0.65, -0.56], [k * 0.65, 0.56], [k * 0.47, 0.5]], 0.96, 1.25, { bev: 0.03 });
  }
  p.box('hullDark', [0, 0, 0.98], [0.96, 1.02, 0.03], flat);
  for (const x of [-1, 1]) for (const y of [-1, 1]) p.tube('joint', [x * 0.225, y * 0.24, 1], 0.205, 0.03, 'z', { line: false });
  p.box('steelLight', [s * 0.65, 0, 0.42], [0.1, 1.1, 0.13], { bev: 0.02, rot: [42, 0, 0] });   // brace

  p.box('steelLight', [0, 0.82, 0.3], [0.68, 0.12, 1.02], { bev: 0.04 });
  const roof = wall(p, [0, 0.88, 0.3], 0, 90);
  roof.panel('steel', 0, 0.05, 0.46, 0.66, 0.02);
  roof.panel('yellow', 0, -0.4, 0.46, 0.09, 0.02);
}
function podTail(p, s) {
  p.slab('hull', 'z', octagon(0.6, 0.73, 0.22), -1.3, -0.4, { bev: 0.1 });
  p.slab('steel', 'z', octagon(0.5, 0.58, 0.16), -1.42, -1.25, { bev: 0.05 });
  const back = wall(p, [0, 0, -1.42], 180);
  back.lamp('amber', 0, 0.26, 0.5, 0.17);
  back.vent(0, -0.2, 0.62, 0.46, 3);
  wall(p, [0, 0.73, -0.82], 0, 90).vent(0, 0, 0.58, 0.56, 3);
  p.box('steel', [s * 0.69, 0, -0.6], [0.2, 0.92, 0.84], { bev: 0.06 });   // bracket plate
  const side = wall(p, [s * 0.79, 0, -0.6], s * 90);
  side.panel('yellow', s * 0.18, 0, 0.1, 0.6, 0.03);
  for (const y of [-0.25, 0.25]) side.panel('yellow', s * 0.05, y, 0.2, 0.1, 0.03);
}
function buildPods() {
  part('pods').tube('joint', [0, 0, 0], 0.22, 0.4, 'x', { sides: 8 });
  for (const [k, s] of SIDES) {
    podFront(part('pod' + k), s);
    podTail(part('pod' + k), s);
  }
}

function buildMissiles() {
  MISSILES.forEach((_, i) => {
    const p = part('missile' + i);           // from its tail toward +Z
    p.tube('steelLight', [0, 0, 0.85], 0.14, 1.7, 'z', { sides: 8 });
    p.tube('joint', [0, 0, -0.03], 0.1, 0.08, 'z', { sides: 8, line: false });
    for (const rot of [45, 135]) p.box('red', [0, 0, 0.16], [0.4, 0.04, 0.26], { ...flat, rot: [0, 0, rot] });
    p.tube('red', [0, 0, 1.84], 0.19, 0.3, 'z', { sides: 8 });
    p.tube('red', [0, 0, 2.1], 0.19, 0.24, 'z', { sides: 8, r1: 0.09 });
    p.tube('redHot', [0, 0, 2.225], 0.085, 0.03, 'z', { sides: 8, line: false });
    p.box('redHot', [-0.05, 0.14, 2.1], [0.09, 0.06, 0.13], { ...flat, rot: [22, 0, 18] });
  });
}

// Jagged hole of about size r on a wall w (see wall), its torn rim lighter.
function hole(p, w, x, y, r, seed) {
  const up = sub(w.put(0, 1, 0), w.put(0, 0, 0)), out = sub(w.put(0, 0, 1), w.put(0, 0, 0));
  const star = k => Array.from({ length: 7 }, (_, i) => { const a = i / 7 * Math.PI * 2, d = r * k * (1 + 0.14 * Math.sin(seed + i * 2.4)); return [Math.cos(a) * d, Math.sin(a) * d]; });
  plate(p, 'hullDark', star(1.3), w.put(x, y, 0.04), up, out, 0.05, flat);
  plate(p, 'joint', star(1), w.put(x, y, 0.07), up, out, 0.05, flat);
}

function buildFire() {
  for (const [k] of SIDES) {
    addJet(part('jet' + k), [0, 0, -1], 1.3);
    addFlash(part('flash' + k), 1.7);
    addFlash(part('back' + k), 1.3);
  }
  for (let i = 0; i < SMOKES; i++) addPuff(part('smoke' + i), 1, 'smokeLight', 'white');
  for (let i = 0; i < SOOTS; i++) addPuff(part('soot' + i));
  BOOMS.forEach(({ size, balls = [] }, i) => {
    addExplosion(part('boom' + i), size);
    for (const x of balls) for (const z of [-0.95, 0.95]) {
      part('boom' + i).box('glow', [x, -0.05, z], [2.15, 2.1, 2.15], { bev: 0.6, line: false });
      part('boom' + i).box('glowHot', [x * 0.9, 0.35, z * 0.9], [1.8, 1.9, 1.8], { bev: 0.5, line: false });
    }
  });
}

function buildWreck() {
  podFront(burnt(part('wreckL')), 1);
  part('wreckL').box('joint', [0, 0, -0.42], [0.95, 1.2, 0.06], flat);
  podTail(burnt(part('tailL')), 1);
  part('tailL').box('joint', [0, 0, -0.4], [0.85, 1.1, 0.06], flat);
  podFront(burnt(part('wreckR')), -1);
  podTail(burnt(part('wreckR')), -1);

  const p = part('scars');
  hole(p, wall(p, [0, 1.38, 1.51], 0, 24.7), 0.04, 0.34, 0.3, 1);
  hole(p, wall(p, [0, 1.38, -1.41], 180, 15.4), 0.2, 0.1, 0.36, 3);
  for (const s of [1, -1]) {
    hole(p, wall(p, [s * 1.3, 2.13, -0.27], 0, 90), s * 0.05, 0.1 * s, 0.25, 4 + s);
    hole(p, wall(p, [s * 1.7, 1.75, -0.27], s * 90, 4), 0.15 * s, -0.05, 0.24, 7 + s);
  }
  for (let i = 0; i < BITS; i++) {
    const k = 0.75 + (i * 0.37) % 0.5;
    part('bit' + i).box(['steel', 'hull', 'steelDark'][i % 3], [0, 0, 0], [0.5 * k, 0.16, 0.36 * k], { bev: 0.03, top: [0.6, 0.8] });
  }
}

buildBase();
buildTurret();
buildPods();
buildMissiles();
buildFire();
buildWreck();

// A flash that ends before it is a speck.
const flare = (t, at, rate) => { const s = burst(t, at, rate); return s < 0.2 ? 0 : s; };
const wave = t => Math.sin(t * Math.PI * 2);
const ahead = v => add(rest.pods.t, qrot(LEAN, v));      // from a point of the pods at rest to the turret's space

// One puff: where it is born, how far it drifts, its size, birth and life.
const smoke = (t, { from, drift, size, at, life }) => { const { rise, s } = puff(t, at, life); return { move: add(from, mul(drift, rise)), s: s < 0.35 ? 0 : s * size }; };
// The backblast (thrown far behind the pod) and the smoke at the tube. s: the side of the pod.
const SHOT_SMOKE = s => {
  const back = ahead([s * POD_X, 0, -1.6]), mouth = ahead([s * (POD_X + 0.225), 0.24, 1.5]);
  return [
    { from: back, drift: [0, 0.3, -1.3], size: 1.8, at: -0.08, life: 0.62 }, { from: back, drift: [s * 0.6, 0.6, -0.8], size: 1.5, at: -0.06, life: 0.66 }, { from: back, drift: [-s * 0.45, 0.7, -0.8], size: 1.4, at: -0.06, life: 0.7 },
    { from: back, drift: [s * 0.1, 1.3, -0.5], size: 1.6, at: -0.04, life: 0.85 }, { from: back, drift: [s * 0.35, 1.0, -1.2], size: 1.2, at: 0.02, life: 0.7 },
    { from: mouth, drift: [s * 0.5, 0.6, 0.3], size: 1.1, at: 0.02, life: 0.5 }, { from: mouth, drift: [-s * 0.3, 0.8, 0.2], size: 1.0, at: 0.03, life: 0.55 }, { from: mouth, drift: [s * 0.1, 1.2, 0], size: 0.9, at: 0.05, life: 0.6 },
  ];
};
const shot = (k, s) => {
  const puffs = SHOT_SMOKE(s);
  return t => {
    const rock = track(t, [[0, 1], [0.22, -0.3], [0.42, 0.14], [0.6, 0], [1, 0]]);      // the whole mount, rocking to rest
    const slide = track(t, [[0, 1], [0.08, 1], [0.5, 0], [1, 0]]);                      // the pod runs back on its axle and creeps home
    const seat = track(t, [[0, 0], [0.76, 0], [0.82, 1], [0.96, 0], [1, 0]]);           // the new missile knocks home
    const gone = t > 0.1 && t < 0.5;
    const pose = {
      turret: { turn: [-3 * rock, s * 6 * rock, 0] },
      pods: { turn: [-7 * rock + 2 * seat, 0, 0] },
      ['pod' + k]: { move: [0, 0, -0.32 * slide + 0.07 * seat] },
      ['missile' + FIRED[k]]: { move: [0, 0, t < 0.5 ? track(t, [[0, 0.35], [0.1, 2, 'even'], [1, 2]]) : track(t, [[0, -0.6], [0.52, -0.6], [0.8, 0], [1, 0]])], s: gone ? 0 : 1 },
      ['jet' + k]: { s: t < 0.1 ? 1 : 0 },
      ['flash' + k]: { s: flare(t, 0, 12) },
      ['back' + k]: { s: flare(t, 0, 14) },
    };
    puffs.forEach((p, i) => { pose['smoke' + i] = smoke(t, p); });
    return pose;
  };
};

// ---- Death ----
// The two halves of the left pod: where they come to lie (place, turn), how high they fly, when they land and the full turn they make.
const HALVES = {
  wreckL: { to: [1.6, 1.4, 1.5], lie: [12, 50, -20], up: 1.3, land: 0.4, flip: 360 },
  tailL: { to: [1.6, 0.03, -1.69], lie: [80, 30, 0], up: 1.7, land: 0.46, flip: -360 },
};
const HOP = 0.125;
const BIT = [{ to: [-1.37, 0.44, 1.57], yaw: 40, land: 0.36 }, { to: [0.35, 0.42, 2.11], yaw: 100, land: 0.42 }, { to: [-1.93, 1.52, -0.2], yaw: 15, land: 0.44 }, { to: [-1.5, 0.42, -1.36], yaw: 70, land: 0.5 }, { to: [-0.75, 0.42, 1.98], yaw: 160, land: 0.6 }, { to: [2.02, 0.42, 0.68], yaw: 20, land: 0.62 }, { to: [-2.05, 0.42, 0.62], yaw: 95, land: 0.64 }];
const SOOT = [
  { from: [0.8, 3.6, 0.6], drift: [1.0, 1.0, 0.3], size: 1.8, at: 0.05, life: 0.4 }, { from: [-0.7, 3.7, 0.5], drift: [-0.9, 1.3, 0.2], size: 1.7, at: 0.06, life: 0.42 }, { from: [0, 4.1, -0.5], drift: [0.1, 1.7, -0.4], size: 1.9, at: 0.07, life: 0.46 }, { from: [0.2, 3.3, 1.0], drift: [0.2, 1.2, 0.8], size: 1.4, at: 0.1, life: 0.36 },
  { from: [1.1, 1.8, 1.6], drift: [0.5, 1.6, 0.3], size: 1.3, at: 0.36, life: 0.42 }, { from: [-1, 1.9, -1.5], drift: [-0.4, 1.7, -0.3], size: 1.3, at: 0.36, life: 0.42 },
  { from: [-0.6, 3.2, 0.7], drift: [-0.8, 1.3, 0.3], size: 1.8, at: 0.49, life: 0.35 }, { from: [0.4, 3.1, 0.5], drift: [0.7, 1.5, 0.2], size: 1.7, at: 0.5, life: 0.35 }, { from: [-0.1, 3.4, -0.5], drift: [0, 2.0, -0.3], size: 1.7, at: 0.51, life: 0.35 }, { from: [0.2, 2.9, 0], drift: [0.2, 2.3, 0], size: 1.1, at: 0.6, life: 0.27 }, { from: [-0.5, 2.9, 0.2], drift: [-0.3, 2.2, 0], size: 0.9, at: 0.62, life: 0.25 },
];
const FIRST = BOOMS[0].at, LAST = BOOMS.at(-1).at;
function die(t) {
  const blown = t >= FIRST - 1e-6, over = t >= LAST - 1e-6;
  const pose = {
    baseLights: { s: t < 0.34 ? 1 : 0 }, turretLights: { s: t < LAST ? 1 : 0 }, scars: { s: t < 0.34 ? 0 : 1 },
    // The mount jolts away from the first blast, sways, and falls over to the right when the last pod goes up.
    turret: {
      move: [0, track(t, [[0, 0], [LAST, 0], [0.6, -0.3, 'fall'], [1, -0.3]]), 0],
      turn: track(t, [[0, [0, 0, 0]], [FIRST, [0, 0, 0]], [0.09, [-6, -8, 10], 'out'], [0.22, [3, -4, 4]], [LAST, [0, -8, 9]], [0.62, [6, -16, 24], 'fall'], [0.68, [5, -16, 21]], [0.74, [6, -16, 24], 'fall'], [1, [6, -16, 24]]]),
    },
    pods: { turn: [track(t, [[0, 0], [FIRST, 0], [0.09, -8, 'out'], [0.22, 4], [LAST, 0], [0.64, 18, 'fall'], [0.7, 13], [0.78, 16], [1, 16]]), 0, 0] },
    podL: { s: blown ? 0 : 1 }, podR: { s: over ? 0 : 1 }, wreckR: { s: over ? 1 : 0 },
    // Two missiles of the right pod go off on their own before it blows up.
    missile5: { move: [0, 0, track(t, [[0, 0], [7 / 40, 0], [11 / 40, 4, 'fall'], [1, 4]])], s: t < 11.5 / 40 ? 1 : 0 },
    missile4: { move: [0, 0, track(t, [[0, 0], [12 / 40, 0], [16 / 40, 4, 'fall'], [1, 4]])], s: t < 16.5 / 40 ? 1 : 0 },
    jetR: { s: t > 11.5 / 40 && t < 16.5 / 40 ? 1.2 : 0 },
  };
  for (const [id, { flip, ...half }] of Object.entries(HALVES)) {
    pose[id] = thrown(t, { ...half, at: FIRST, from: [POD_X, 3.58, 0], spin: sub([-ELEVATION - flip, 0, 0], half.lie), hop: HOP });
  }
  BIT.forEach(({ to, yaw, land }, i) => {
    pose['bit' + i] = thrown(t, { at: i < 4 ? FIRST : LAST - 0.1, land, from: [to[0] * 0.3, i < 4 ? 3.6 : 2.2, to[2] * 0.3], to, up: 1.6, spin: [-360, -yaw, -360], lie: [0, yaw, 0], hop: HOP });
  });
  BOOMS.forEach(({ at, balls }, i) => { pose['boom' + i] = { s: flare(balls && t > at ? Math.max(at, t - 1 / 40) : t, at, 11) }; });   // a fireball lasts a frame longer
  SOOT.forEach((p, i) => { pose['soot' + i] = smoke(t, p); });
  return pose;
}

const clips = {
  // On guard: the turret scans, and the pods rise on one side of the sweep and sink back on the other.
  idle: { time: 2.4, frames: 48, pose: t => ({ turret: { turn: [0, 6 * wave(t), 0] }, pods: { turn: [-2.5 * (1 - Math.cos(t * Math.PI * 2)), 0, 0] } }) },
  turn: { time: 3, frames: 72, pose: t => ({ turret: { turn: [0, 360 * t, 0] } }) },
  attack: { time: 1.1, frames: 33, pose: shot('L', 1) },
  attack2: { time: 1.1, frames: 33, pose: shot('R', -1) },
  death: { time: 1.6, frames: 40, pose: die },
};
const model = animate(rest, clips);
mech.write(model);
if (process.argv.includes('--check')) {
  checkStructure(mech, model, /^(boom|soot|smoke|jet|flash|back)/, {
    turret: [['turret'], ['base']], pods: [['podL', 'podR', 'wreckR'], ['base', 'turret']], halves: [Object.keys(HALVES), ['base', 'turret', 'podR', 'wreckR']],
    bits: [BIT.map((_, i) => 'bit' + i), ['base', 'turret', 'wreckL', 'tailL', 'wreckR']],
  });
}
