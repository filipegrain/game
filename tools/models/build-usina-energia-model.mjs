// Builds the low-poly 3D model of the power plant, the building that earns gold.
// Usage: node tools/models/build-usina-energia-model.mjs [--check]
// Outputs: assets/models/usina-energia.glb and assets/models/usina-energia-viewer.html (opens straight from disk).
// --check: how deep the crown, the tanks, their pipes and the thrown pieces sink into the rest, and the lowest point, in every clip.

import { add, sub, mul, norm, smooth, plate, flat, track, burst, addExplosion, createMech, SIDES } from './mech-kit.mjs';
import { PALETTE, EDGES, wall, lampOut, tornWall, addPuff, puff, kick, thrown, repaint, movingJoints, animate, checkStructure } from './defense-kit.mjs';

const NAME = 'usina-energia';
// Energy: more golden than the palette's amber lamps, and in three tones so the tanks do not read as one flat patch.
const materials = {
  ...PALETTE,
  energyDark: { color: 0xe07a00, emissive: 0x9a4c00 },
  energy: { color: 0xffb400, emissive: 0xc88000 },
  energyLight: { color: 0xffd21c, emissive: 0xe0a408 },
  energyHot: { color: 0xfff2a0, emissive: 0xe8cc60 },
  steam: { color: 0xb8c2dc, emissive: 0x3a4460 },
  steamLight: { color: 0xeef4ff, emissive: 0x808aa0 },
};
const mech = createMech({ name: NAME, title: 'Usina de Energia', materials, edges: { ...EDGES } });
const { node, part } = mech, moving = movingJoints(mech);

// Every joint hangs from the root unless it has a parent here. at: its place in model space, which its part is drawn in; s: its size at rest,
// for those that change it (0: hidden until some clip shows it).
const places = {};
function joint(id, at, s, parent) {
  places[id] = at;
  moving.joint(id, parent || NAME, parent ? sub(at, places[parent]) : at, { s });
  return part(id, at);
}
const tank = s => [s * 1.3, 2.62, 0.1], CORE = [0, 2.42, 0.82], LIGHT = [0, 4.26, 0.05], FOOT = [0, 0.9, 0], CROWN = [0, 3.4, -0.1];
const TANK_H = 1.06, TANK_R = 0.62;
node(NAME, null);

const round = { sides: 8 }, bare = { sides: 8, line: false };

// Thick pipe from a to b round the corner c, with a collar at both ends.
function bentPipe(p, a, c, b, r = 0.18) {
  const bend = r * 1.7, cut = v => add(c, mul(norm(sub(v, c)), bend)), a1 = cut(a), b1 = cut(b);
  const centre = sub(add(a1, b1), c), mid = add(centre, mul(norm(sub(c, centre)), bend)), past = (u, v) => add(v, mul(norm(sub(v, u)), r * 0.2));
  p.pipe('steel', a, past(a, a1), r, r, round);
  p.pipe('steel', b, past(b, b1), r, r, round);
  p.pipe('steelLight', a1, past(a1, mid), r, r, round);
  p.pipe('steelLight', b1, past(b1, mid), r, r, round);
  for (const [end, to] of [[a, a1], [b, b1]]) p.pipe('hull', end, add(end, mul(norm(sub(to, end)), 0.12)), r + 0.07, r + 0.07, round);
}

// Lightning bolt h tall in the middle of a dark sign, on the wall w that faces `out` along z.
function boltSign(p, w, x, y, h, out) {
  w.panel('steelDark', x, y, h * 0.98, h * 1.26, 0.03);
  w.panel('joint', x, y, h * 0.84, h * 1.12, 0.045);
  for (const pts of [[[0, 0.5], [0.26, 0.5], [0.08, -0.1], [-0.3, -0.1]], [[-0.08, 0.12], [0.32, 0.12], [-0.18, -0.5]]]) {
    for (const [q, mat, thick] of [[p, 'hullDark', 0.02], [lit, 'energyLight', 0.05]]) plate(q, mat, pts.map(v => [v[0] * h, v[1] * h]), w.put(x, y, 0.05), [0, 1, 0], [0, 0, out], thick, flat);
  }
}
function buildPlinth(p) {
  p.box('hull', [0, 0.21, 0], [3.6, 0.42, 3.6], { bev: 0.05 });
  for (const [, s] of SIDES) for (const z of [-1, 1]) p.box('steel', [s * 1.33, 0.22, z * 1.33], [1.2, 0.44, 1.2], { bev: 0.07, top: [0.94, 0.94] });
  for (const yaw of [0, 90, 180, -90]) {
    const a = yaw * Math.PI / 180;
    wall(p, [Math.sin(a) * 1.8, 0.21, Math.cos(a) * 1.8], yaw).hazard(0, 0, 1.34, 0.27, 5);
  }
}

function buildSideBlocks(p) {
  for (const [, s] of SIDES) {
    // Front block with the lamp and the foot of the lower pipe; behind it a taller machine block.
    p.box('steel', [s * 1.36, 0.63, 0.86], [0.92, 0.5, 1.5], { bev: 0.08 });
    lampOut(p, lit, [s * 1.36, 0.64, 1.61], 0, 'cyan', 0.56, 0.2, { pane: 'hullDark' });
    p.box('steel', [s * 1.2, 0.86, -0.86], [1.2, 0.98, 1.36], { bev: 0.09 });
    const at = [s * 1.8, 0.88, -0.86];
    for (const y of [-0.13, 0.13]) lampOut(p, lit, at, s * 90, 'cyan', 0.36, 0.13, { x: s * 0.3, y, pane: 'hullDark' });
    wall(p, at, s * 90).vent(-s * 0.3, 0, 0.44, 0.46, 3);
    p.box('hull', [s * 1.24, 1.4, -0.86], [0.66, 0.16, 0.8], { bev: 0.05 });
    wall(p, [s * 1.24, 0.88, -1.54], 180).vent(0, 0, 0.56, 0.44, 3);
  }
}

function buildRoof(p) {
  p.box('steel', [0, 3.97, -0.1], [1.4, 0.16, 1.2], { bev: 0.06 });
  p.tube('hull', [0, 4.1, 0.05], 0.44, 0.14, 'y', { sides: 10 });
  p.box('hull', [-0.42, 4.09, -0.48], [0.32, 0.12, 0.26], { bev: 0.03 });
  // The dome when it is out, inside the lit one.
  p.tube('hullDark', add(LIGHT, [0, -0.03, 0]), 0.32, 0.18, 'y', { sides: 10, r1: 0.29, line: false });
  p.tube('blueDark', add(LIGHT, [0, 0.11, 0]), 0.28, 0.1, 'y', { sides: 10, r1: 0.15, line: false });
}
function buildTower(p) {
  p.slab('hull', 'x', [[-0.9, 0.4], [0.7, 0.4], [0.7, 3.62], [0.46, 3.92], [-0.66, 3.92], [-0.9, 3.62]], -0.64, 0.64, { bev: 0.06 });
  buildRoof(p);
  buildMasts(p);
  // Front plate around the window.
  p.box('steel', [0, 2.42, 0.7], [1.02, 1.96, 0.2], { bev: 0.06 });
  p.box('steelLight', [0, 3.3, 0.76], [1.06, 0.2, 0.2], { bev: 0.05 });
  wall(p, [0, 2.36, 0.8]).panel('joint', 0, 0, 0.66, 1.46, 0.02);
  wall(p, [0, 3.58, 0.7]).panel('joint', 0, -0.03, 0.9, 0.09, 0.012);
  wall(p, [0, 2.9, -0.9], 180).vent(0, -0.08, 0.84, 0.56, 4);
  p.box('steelLight', [0, 3.36, -0.92], [1, 0.18, 0.14], { bev: 0.04 });
}
// The same tower broken in two: the husk that stays, with torn walls, and the crown that falls off.
const CUT = 2.55;
function buildHusk(p) {
  p.slab('hull', 'x', [[-0.9, 0.4], [0.7, 0.4], [0.7, CUT], [-0.9, CUT]], -0.64, 0.64, { bev: 0.05 });
  p.box('joint', [0, CUT, -0.1], [1.1, 0.06, 1.4], flat);
  p.box('steel', [0, 1.99, 0.7], [1.02, 1.1, 0.2], { bev: 0.06 });
  wall(p, [0, 2.1, 0.8]).panel('joint', 0, 0, 0.66, 0.94, 0.02);
  // Torn walls standing on the edge: the axis they run along, their middle on it, where they stand across it, width, height, where they are highest.
  for (const [mat, axis, mid, across, w, h, tip] of [['steel', 'x', -0.3, 0.71, 0.46, 0.5, -0.12], ['steel', 'x', 0.36, 0.71, 0.3, 0.2, 0.06], ['hull', 'z', -0.1, -0.6, 1.34, 0.6, -0.3], ['hull', 'z', -0.24, 0.6, 1.04, 0.24, -0.2], ['hull', 'x', -0.05, -0.85, 1.1, 0.72, -0.24]]) {
    const lean = Math.sign(tip) || 1, tops = [[-lean * w / 2, 0.2], [tip - lean * w * 0.2, 0.72], [tip, 1], [lean * w / 2, 0.45]].sort((a, b) => a[0] - b[0]);
    tornWall(p, mat, axis, CUT - 0.14, tops.map(([u, k]) => [mid + u, CUT + h * k]), across - 0.05, 0.1, { bev: 0.02 });
  }
}
function buildCrown(p) {
  p.slab('hull', 'x', [[-0.9, 2.95], [0.7, 2.95], [0.7, 3.62], [0.46, 3.92], [-0.66, 3.92], [-0.9, 3.62]], -0.64, 0.64, { bev: 0.06 });
  for (const tooth of [[[-0.9, 3.1], [-0.9, 2.95], [-0.5, 2.7], [0.1, 2.92], [0.1, 3.1]], [[0.1, 3.1], [0.1, 2.92], [0.7, 2.75], [0.7, 3.1]]]) p.slab('hull', 'x', tooth, -0.64, 0.64, { bev: 0.03 });   // its torn foot
  p.box('joint', [0, 2.86, -0.1], [1.06, 0.14, 1.3], flat);
  p.box('steelLight', [0, 3.3, 0.76], [1.06, 0.2, 0.2], { bev: 0.05 });
  wall(p, [0, 3.58, 0.7]).panel('joint', 0, -0.03, 0.9, 0.09, 0.012);
  p.box('steelLight', [0, 3.36, -0.92], [1, 0.18, 0.14], { bev: 0.04 });
  buildRoof(p);
  p.pipe('steelLight', [0.5, 4.05, -0.46], [0.5, 4.4, -0.46], 0.05, 0.05, { sides: 6 });
  p.pipe('steelLight', [0.5, 4.38, -0.46], [0.8, 4.62, -0.3], 0.05, 0.04, { sides: 6 });
}

function buildMachines(p) {
  // Machine block in front.
  p.box('steel', [0, 0.92, 0.95], [1.62, 1.06, 0.72], { bev: 0.09 });
  p.box('steelLight', [0, 1.44, 0.95], [1.7, 0.12, 0.8], { bev: 0.04 });
  const front = wall(p, [0, 0.88, 1.31]);
  boltSign(p, front, 0, 0, 0.66, 1);
  for (const [, s] of SIDES) front.vent(s * 0.56, 0, 0.32, 0.62, 4);
  // Back: service block with the sign, vents above and below it.
  p.box('steel', [0, 1.36, -1.08], [1.24, 1.92, 0.6], { bev: 0.08 });
  const back = wall(p, [0, 1.36, -1.38], 180);
  boltSign(p, back, 0, 0.44, 0.54, -1);
  back.vent(0, -0.42, 0.74, 0.66, 5);
}

// What holds a tank: both caps with their arms, the pipe over it and the one below.
function buildMount(k, s) {
  const c = tank(s), [x, y, z] = c, lid = y + TANK_H / 2, floor = y - TANK_H / 2, p = joint('mount' + k, c);
  p.tube('hull', [x, lid + 0.07, z], TANK_R + 0.06, 0.16, 'y', round);
  p.tube('hullLight', [x, lid + 0.18, z], TANK_R - 0.02, 0.08, 'y', { ...round, r1: TANK_R - 0.16 });
  p.tube('hull', [x, floor - 0.07, z], TANK_R + 0.06, 0.16, 'y', round);
  lit.tube('energyDark', [x, floor - 0.19, z], TANK_R - 0.06, 0.1, 'y', round);
  p.tube('hullDark', [x, floor - 0.3, z], TANK_R - 0.12, 0.14, 'y', { ...round, r1: TANK_R - 0.04 });
  for (const h of [lid + 0.07, floor - 0.1]) p.box('hullDark', [s * 0.82, h, z - 0.1], [0.6, 0.13, 0.6], { bev: 0.02 });
  bentPipe(joint('pipe' + k, [x, lid + 0.56, z]), [x, lid + 0.2, z], [x, lid + 0.56, z], [s * 0.62, lid + 0.56, z], 0.16);
  bentPipe(joint('feed' + k, [x, 0.86, 0.72]), [x, 0.86, 0.72], [x, 1.5, 0.72], [s * 0.8, 1.5, 0.72]);
  // Burst tank: a dark, empty inside with splinters of the wall on both caps.
  const e = joint('shell' + k, c, 0, 'mount' + k);
  e.tube('joint', c, 0.4, TANK_H + 0.1, 'y', { sides: 8 });
  e.tube('hullDark', [x, floor - 0.19, z], TANK_R - 0.1, 0.12, 'y', round);
  for (let i = 0; i < 8; i++) {
    const a = i / 8 * Math.PI * 2, out = [Math.sin(a), 0, Math.cos(a)], up = i % 2 ? 1 : -1, h = [0.62, 0.34, 0.5, 0.42][i % 4];
    plate(e, 'steelDark', [[-0.22, 0], [0.22, 0], [0.16, h * 0.5], [i % 3 ? 0.06 : -0.1, h], [-0.18, h * 0.4]], add([x, up > 0 ? floor : lid, z], mul(out, 0.54)), [0, up, 0], out, 0.05, flat);
  }
}

function buildMasts(p) {
  const mast = (x, z, r, top) => {
    p.tube('hull', [x, 4.12, z], r * 2.2, 0.2, 'y', { sides: 6 });
    p.pipe('steelLight', [x, 4.1, z], [x, top, z], r, r * 0.8, { sides: 6 });
  };
  mast(0.5, -0.46, 0.05, 5.1);
  mast(0.2, -0.54, 0.035, 4.66);
  p.tube('hullDark', [0.2, 4.72, -0.54], 0.05, 0.12, 'y', { sides: 6, line: false });
}

// Energy rising through a tank or the window: the bright patch in its middle is cut in `n` slices that climb together, and one that
// leaves at the top comes back at the bottom. reach: how far from the middle a slice is gone; edge: over how much it shrinks before that.
const flows = [];
function flow(id, parent, at, mid, n, h, reach, edge, draw) {
  for (let i = 0; i < n; i++) {
    const y = mid + (i - (n - 1) / 2) * h;
    draw(joint(id + i, add(at, [0, y, 0]), 1, parent), y);
    flows.push({ id: id + i, y, reach, edge });
  }
}
const rise = u => Object.fromEntries(flows.map(({ id, y, reach, edge }) => {
  const span = 2 * reach + 0.08, now = ((y + u * span + span / 2) % span + span) % span - span / 2;
  return [id, { move: [0, now - y, 0], s: Math.min(1, Math.max(0, (reach - Math.abs(now)) / edge)) }];
}));

// Glowing cylinder: dark at the rims, lighter on the faces toward the four sides, brightest in their middle.
function buildTank(k, s) {
  const c = tank(s), p = joint('tank' + k, c, 1), face = TANK_R * Math.cos(Math.PI / 8), wide = 2 * TANK_R * Math.sin(Math.PI / 8), h = TANK_H * 0.46 / 4;
  const faces = [0, 90, 180, -90].map(yaw => { const a = yaw * Math.PI / 180; return [yaw, add(c, [Math.sin(a) * face, 0, Math.cos(a) * face])]; });
  p.tube('energy', c, TANK_R, TANK_H, 'y', round);
  for (const e of [-1, 1]) p.tube('energyDark', add(c, [0, e * (TANK_H / 2 - 0.06), 0]), TANK_R + 0.012, 0.12, 'y', bare);
  for (const [yaw, at] of faces) wall(p, at, yaw).panel('energyLight', 0, 0, wide, TANK_H - 0.24, 0.014);
  flow('flow' + k, 'tank' + k, c, 0.06, 4, h, TANK_H / 2 + 0.07, 0.005, (q, y) => { for (const [yaw, at] of faces) wall(q, at, yaw).panel('energyHot', 0, y, wide * 0.56, h, 0.026); });
  // The payout lights the whole tank up, then leaves it brighter for a moment. Below full size these are inside the energy.
  joint('flare' + k, c, 0, 'tank' + k).tube('energyHot', c, TANK_R + 0.034, TANK_H, 'y', bare);
  joint('warm' + k, c, 0, 'tank' + k).tube('energyLight', c, TANK_R + 0.022, TANK_H, 'y', bare);
}
function buildCore() {
  const p = joint('core', CORE, 1), mid = add(CORE, [0, -0.06, 0.05]), at = z => add(CORE, [0, -0.06, z]);
  p.box('energy', at(0.01), [0.5, 1.3, 0.06], flat);
  p.box('energyLight', at(0.025), [0.36, 1.14, 0.06], flat);
  flow('flowC', 'core', mid, 0, 5, 0.172, 0.57, 0.086, (q, y) => q.box('energyHot', add(at(0.04), [0, y, 0]), [0.18, 0.172, 0.06], flat));
  joint('flareC', add(CORE, [0, -0.06, 0]), 0, 'core').box('energyHot', at(0.05), [0.52, 1.34, 0.07], flat);
}
function buildLight() {
  const p = joint('light', LIGHT, 1), y = h => add(LIGHT, [0, h, 0]);
  p.tube('cyan', y(-0.03), 0.35, 0.2, 'y', { sides: 10, r1: 0.32 });
  p.tube('cyanHot', y(0.12), 0.31, 0.12, 'y', { sides: 10, r1: 0.17 });
  const b = [0.2, 4.72, -0.54];
  joint('beacon', b, 1).tube('cyan', b, 0.07, 0.16, 'y', { sides: 6 });
}

// --- Effects ---
const GOLD = { glow: 'energy', glowHot: 'energyHot' };
const SPARKS = 10, STEAM = [[-1.3, 3.8, 0.1], [1.3, 3.8, 0.1]];
const spark = i => { const a = (i * 0.382 + 0.1) * Math.PI * 2; return [Math.cos(a), Math.sin(a)]; };
function buildPayout() {
  const halo = joint('halo', LIGHT, 0), n = 12;
  for (let i = 0; i < n; i++) {
    const a = (i + 0.5) / n * Math.PI * 2, at = [Math.cos(a), 0, Math.sin(a)];
    halo.box('energyHot', add(LIGHT, at), [0.13, 0.2, 0.55], { ...flat, rot: [0, -a * 180 / Math.PI, 0] });
    halo.box('energy', add(LIGHT, add(at, [0, -0.12, 0])), [0.17, 0.12, 0.56], { ...flat, rot: [0, -a * 180 / Math.PI, 0] });
  }
  joint('gleam', LIGHT, 0);
  addExplosion(repaint(part('gleam'), GOLD), 2.4);
  for (let i = 0; i < SPARKS; i++) {
    const p = joint('spark' + i, LIGHT, 0), at = y => add(LIGHT, [0, y, 0]);
    p.pipe('energyHot', at(0), at(0.24), 0.13, 0.01, { sides: 4, line: false });
    p.pipe('energy', at(0), at(-0.24), 0.13, 0.01, { sides: 4, line: false });
  }
}
// Explosions of the fall: when, where, size, golden for the tanks.
const at40 = f => f / 40;
const BOOMS = [
  { at: at40(2), p: [0, 2.9, 0.7], size: 4.2 },
  { at: at40(7), p: [1.35, 2.6, 0.5], size: 2.9, gold: true },
  { at: at40(12), p: [-1.35, 2.5, 0.5], size: 2.9, gold: true },
  { at: at40(19), p: [0.9, 1.7, 0.6], size: 2 },
];
// Smoke of the fall.
const SMOKE = [{ at: 0.1, p: [0.3, 3, 0.5], size: 1.1 }, { at: 0.2, p: [1.3, 2.4, 0.5], size: 1.2 }, { at: 0.28, p: [-0.4, 3, 0.4], size: 1.2 }, { at: 0.34, p: [-1.3, 2.3, 0.6], size: 1.3 }, { at: 0.42, p: [0.2, 2.9, 0.3], size: 1.1 }, { at: 0.5, p: [1.1, 1.9, 0.6], size: 1.2 }, { at: 0.56, p: [-0.3, 2.7, 0.3], size: 0.9 }];
const SMOKE_LIFE = 0.28;
// Pieces thrown off, and where they come to lie on the ground.
const DEBRIS = [
  { at: BOOMS[0].at, from: [0.4, 3.2, 0.7], to: [0.95, 0.09, 2.2], size: [0.34, 0.18, 0.26], mat: 'steel', up: 1.5 },
  { at: BOOMS[0].at, from: [-0.4, 3, 0.7], to: [-0.5, 0.08, 2.25], size: [0.4, 0.16, 0.22], mat: 'steelLight', up: 1.2 },
  { at: BOOMS[1].at, from: [1.5, 2.6, 0.4], to: [2.2, 0.1, 1.2], size: [0.26, 0.2, 0.3], mat: 'hull', up: 1.2 },
  { at: BOOMS[1].at, from: [1.6, 2.8, 0.2], to: [2.15, 0.07, -0.4], size: [0.34, 0.14, 0.24], mat: 'steelDark', up: 1.6 },
  { at: BOOMS[2].at, from: [-1.5, 2.6, 0.4], to: [-2.2, 0.09, 0.9], size: [0.3, 0.18, 0.3], mat: 'hull', up: 1.3 },
  { at: BOOMS[2].at, from: [-1.6, 2.8, 0.2], to: [-2.1, 0.07, -0.7], size: [0.24, 0.14, 0.3], mat: 'steel', up: 1.6 },
];
function buildEffects() {
  STEAM.forEach((p, k) => { for (let i = 0; i < 3; i++) { const id = 'steam' + k + i; joint(id, p, 0); addPuff(part(id), 0.62, 'steam', 'steamLight'); } });
  buildPayout();
  BOOMS.forEach((b, i) => { joint('boom' + i, b.p, 0); const p = part('boom' + i); addExplosion(b.gold ? repaint(p, GOLD) : p, b.size); });
  SMOKE.forEach(({ p, size }, i) => { joint('smoke' + i, p, 0); addPuff(part('smoke' + i), size); });
  DEBRIS.forEach(({ from, size, mat }, i) => joint('bit' + i, from, 0).box(mat, from, size, { bev: 0.04, rot: [0, i * 50, 0] }));
}

const lit = joint('lit', [0, 0.8, 0], 1), base = joint('base', [0, 0, 0]);
buildPlinth(base);
buildSideBlocks(base);
buildMachines(base);
buildTower(joint('tower', FOOT, 1));
buildHusk(joint('husk', FOOT, 0));
buildCrown(joint('crown', CROWN, 0));
for (const [k, s] of SIDES) { buildMount(k, s); buildTank(k, s); }
buildCore();
buildLight();
buildEffects();

// --- Clips ---
const on = b => (b ? 1 : 0);
// Steam from the elbow of pipe k (0 right, 1 left), blown at t = at.
function steam(pose, t, k, at) {
  for (let i = 0; i < 3; i++) {
    const { rise: up, s } = puff(t, at + i * 0.06, 0.28);
    pose['steam' + k + i] = { move: [(k ? 1 : -1) * (0.05 + up * 0.35), up * up, 0], s };
  }
}
function idle(t) {
  const beat = Math.sin(t * Math.PI * 4), blink = t % 0.5, pose = rise(t);
  for (const [k, s] of SIDES) Object.assign(pose, { ['tank' + k]: { s: 1 + 0.04 * Math.max(0, s * beat) }, ['warm' + k]: { s: on(s * beat > 0.6) } });
  pose.light = { s: on(blink < 0.29 || blink > 0.46) };
  pose.beacon = { s: on(blink < 0.04 || blink > 0.21) };
  steam(pose, t, 0, 0.12);
  steam(pose, t, 1, 0.56);
  return pose;
}
function income(t) {
  const flash = on(t < 0.13 || (t > 0.2 && t < 0.29)), warm = on(t < 0.62), swell = 1 + 0.03 * kick(t, 0, 0.6);
  const pose = { ...rise(1 - (1 - t) ** 2), core: { s: swell }, flareC: { s: flash }, light: { s: on(t < 0.29 || t > 0.4) * (1 + 0.45 * kick(t, 0, 0.5)) } };
  for (const [k] of SIDES) Object.assign(pose, { ['tank' + k]: { s: swell }, ['flare' + k]: { s: flash }, ['warm' + k]: { s: warm } });
  pose.gleam = { s: burst(t, 0, 9) };
  pose.halo = { move: [0, 0.1 + 1.5 * (1 - (1 - t) ** 2), 0], s: track(t, [[0, 0.5], [0.3, 1.25, 'out'], [0.84, 0], [1, 0]]) };
  for (let i = 0; i < SPARKS; i++) {
    const [x, z] = spark(i), k = Math.min(1, t / (0.62 + 0.3 * (i % 3) / 2)), far = 0.35 + 1.15 * (1 - (1 - k) ** 2), high = 1.1 + 0.4 * (i % 4) / 3;
    pose['spark' + i] = { move: [x * far, 0.2 + high * 2.6 * k * (1 - 0.62 * k), z * far], turn: [0, 360 * k, 0], s: (1.35 - 0.35 * k) * (1 - k ** 4) };
  }
  return pose;
}
// Falls from rest to `move`, `turn` between t = a and b, then a small bounce.
function fall(t, a, b, move, turn, hop = 0.12) {
  const k = Math.min(1, Math.max(0, (t - a) / (b - a))), out = 1 - (1 - k) ** 1.6, y = k * k;
  const up = t > b ? hop * Math.sin(Math.min(1, (t - b) / 0.09) * Math.PI) : 0;
  return { move: [move[0] * out, move[1] * y + up, move[2] * out], turn: mul(turn, smooth(k) * 0.5 + y * 0.5) };
}
function death(t) {
  const [b0, bL, bR, b3] = BOOMS.map(b => b.at - 1e-6), pose = {};
  BOOMS.forEach((b, i) => { pose['boom' + i] = { s: burst(t, b.at, i ? 11 : 9) }; });
  const whole = on(t < b0), broken = on(t >= b0);
  for (const id of ['tower', 'lit', 'core', 'light', 'beacon']) pose[id] = { s: whole };
  const lean = track(t, [[0, 0], [b0, 0], [bL, 5], [bR, 3], [b3, 13, 'fall'], [0.54, 11], [0.62, 13], [1, 13]]);
  pose.husk = { move: [0, -0.16 * lean / 13, 0], turn: [-lean * 0.5, 0, lean], s: broken };
  pose.crown = { ...fall(t, at40(9), at40(19), [1.05, -1.42, -0.55], [10, 20, -72]), s: broken };
  for (const [k, s, hit] of [['L', 1, bL], ['R', -1, bR]]) {
    pose['tank' + k] = { s: on(t < hit) * (1 + 0.04 * Math.max(0, Math.sin(t * 90))) };
    pose['shell' + k] = { s: on(t >= hit) };
    pose['pipe' + k] = s > 0 ? fall(t, hit, hit + 0.2, [-1.0, -3.1, 1.42], [-90, 12, 0]) : fall(t, hit, hit + 0.22, [0.03, -2.03, -0.95], [90, 40, 0]);
  }
  pose.mountL = fall(t, bL, bL + 0.2, [0.05, -0.95, 0.72], [40, -20, -30]);
  pose.mountR = fall(t, bR, bR + 0.18, [0.02, -1.15, 0.75], [84, 14, 0]);
  pose.feedL = fall(t, bL, bL + 0.16, [0, 0, 0], [0, 30, -20], 0);
  pose.feedR = fall(t, bR, bR + 0.16, [0, 0, 0], [60, 0, 0], 0);
  SMOKE.forEach(({ at }, i) => { const { rise: up, s } = puff(t, at, SMOKE_LIFE); pose['smoke' + i] = { move: [0.25 * Math.sin(i * 2.4) * up, 1.7 * up, 0], turn: [0, 60 * up, 0], s: s * (0.7 + 0.6 * up) }; });
  DEBRIS.forEach(({ at, from, to, up }, i) => { pose['bit' + i] = thrown(t, { at, land: at + 0.26, from: [0, 0, 0], to: sub(to, from), up, spin: [-360, 0, -360] }); });
  return pose;
}
const model = animate(moving.rest, {
  idle: { time: 2.4, frames: 48, pose: idle },
  income: { time: 1, frames: 30, pose: income },
  death: { time: 1.6, frames: 40, pose: death },
});
mech.write(model);
if (process.argv.includes('--check')) {
  const both = id => SIDES.map(([k]) => id + k), still = ['base', 'tower', 'husk'];
  checkStructure(mech, model, /^(boom|smoke|steam|gleam|halo|spark|flare|warm|flow)/, {
    crown: [['crown'], ['base', 'husk', ...both('mount')]], tanks: [[...both('mount'), ...both('tank')], still], pipes: [[...both('pipe'), ...both('feed')], still],
    bits: [DEBRIS.map((_, i) => 'bit' + i), still],
  });
}
