// Builds the low-poly 3D model of the Torre Criogênica (frost tower).
// Usage: node tools/models/build-torre-criogenica-model.mjs [--check]
// Outputs: assets/models/torre-criogenica.glb and assets/models/torre-criogenica-viewer.html (opens straight from disk).
// --check: how deep the crown, the tanks and the thrown pieces sink into the rest, and the lowest point, in every clip.

import { add, sub, mul, norm, lerp, qrot, euler, flat, createMech, addExplosion, burst, track, SIDES } from './mech-kit.mjs';
import { PALETTE, EDGES, wall, lampOut, addPuff, puff, thrown, movingJoints, animate, checkStructure } from './defense-kit.mjs';

const NAME = 'torre-criogenica';
// Little emissive, so that the crystals' facets keep their shading.
const ICE = {
  iceDeep: { color: 0x2a8fe0, emissive: 0x083a70 },
  ice:     { color: 0x5cc0f8, emissive: 0x125a90 },
  iceTip:  { color: 0xc4ecff, emissive: 0x4a7c9c },
  iceDead: { color: 0x78a8e4 },                         // what is left of it in the wreck
  frost:   { color: 0xf4fdff, emissive: 0xb4e4f4 },     // core of the cold flash
  mistDim: { color: 0xb4dcf4, emissive: 0x4a80a0 },     // underside of the mist
};
const mech = createMech({ name: NAME, title: 'Torre Criogênica', materials: { ...PALETTE, ...ICE }, edges: { ...EDGES } });
const { node, part } = mech, { joint, rest } = movingJoints(mech);

// Joints. Nothing turns: the ice floats and flares on its own, the coolant drains and refills inside each tank.
const CROWN = [0, 3.62, -0.1], TOP = [0, 5, -0.1], NECK = [0, 2.9, -0.1];
const tankAt = s => [s * 1.12, 1.58, 0.1];
const COOL = [0, -0.35, 0], BAND = [0, -0.4, 0];       // foot of the coolant and of its bright band, in the tank
const many = (id, n) => Array.from({ length: n }, (_, i) => id + i);
// Loose parts, all hanging from the root at its origin and hidden until a clip shows them.
const MIST = many('mist', 8), CHILL = many('chill', 8), SPARKS = many('spark', 8), SHARDS = many('shard', 8), SMOKE = many('smoke', 6), CHUNKS = many('chunk', 5), BOOMS = many('boom', 2);

node(NAME, null);
node('base', NAME);
joint('tower', NAME, undefined, { s: 1 });                  // the whole column; the wreck shows `stump` in its place
joint('stump', NAME, undefined, { s: 0 });
joint('crown', NAME, NECK);
joint('lights', 'crown', undefined, { s: 1 });
joint('stubs', 'crown', undefined, { s: 0 });               // broken ice left in the crown
joint('crystals', NAME, CROWN, { s: 1 });
node('emitter', 'crystals', sub(TOP, CROWN));
for (const [k, s] of SIDES) {
  joint('tank' + k, NAME, tankAt(s));
  joint('coolant' + k, 'tank' + k, COOL, { s: 1 });
  joint('band' + k, 'tank' + k, BAND, { s: 0 });
}
joint('flash', NAME, undefined, { s: 0 });
for (const id of [...MIST, ...CHILL, ...SPARKS, ...SHARDS, ...SMOKE, ...CHUNKS, ...BOOMS]) joint(id, NAME, undefined, { s: 0 });

const base = part('base'), tower = part('tower'), crown = part('crown', NECK), lights = part('lights', NECK);

function buildPlinth() {
  const p = base;
  p.box('hull', [0, 0.23, 0], [3.2, 0.46, 3.2], { bev: 0.05 });
  for (const [, s] of SIDES) for (const z of [-1, 1]) {
    p.box('steel', [s * 1.32, 0.26, z * 1.32], [0.76, 0.52, 0.76], { bev: 0.08 });
    p.box('steelLight', [s * 1.5, 0.53, z * 1.5], [0.14, 0.05, 0.14], flat);
  }
  for (const yaw of [0, 90, 180, -90]) {
    const w = wall(p, [0, 0, 0], yaw), side = Math.abs(yaw) === 90;
    p.box('steel', w.put(0, 0.3, 1.34), side ? [0.7, 0.6, 1.5] : [1.5, 0.6, 0.7], { bev: 0.08 });
    const face = wall(p, w.put(0, 0.29, 1.69), yaw);
    if (side) face.vent(0, 0, 0.9, 0.26, 2);
    else {
      face.panel('joint', 0, 0, 1.2, 0.36, 0.012);
      face.hazard(0, 0, 1.08, 0.25, 4);
    }
  }
}

function buildTower() {
  const p = tower;
  p.box('hull', [0, 1.8, -0.1], [1.24, 2.7, 1.3], { bev: 0.06 });
  // Front spine: a sunken face between two side plates with light rails along their front edge.
  const spine = (z, top) => [[0, 0.44], [1.316 + z, 0.44], [1 + z, 2.62], [0.6 + z, top], [0, top]];
  p.slab('hullDark', 'x', spine(-0.1, 2.98), -0.52, 0.52, { bev: 0 });
  for (const [, s] of SIDES) {
    p.slab('steel', 'x', spine(0, 3.08), s * 0.46, s * 0.7, { bev: 0.05 });
    p.slab('steelLight', 'x', [[1.2, 0.5], [1.345, 0.5], [1.035, 2.65], [0.92, 2.6]], s * 0.45, s * 0.72, { bev: 0.03, line: false });
    p.slab('steelLight', 'x', [[0.92, 2.6], [1.035, 2.65], [0.61, 3.12], [0.52, 3.05]], s * 0.45, s * 0.72, { bev: 0.03, line: false });
  }
  const tilt = Math.atan2(0.3, 2.07) * 180 / Math.PI, f = wall(p, [0, 1.585, 1.05], 0, tilt);
  for (const y of [0.17, 0.75]) f.lamp('cyan', 0, y, 0.76, 0.4, 0.05);
  f.panel('steelDark', 0, -0.24, 0.72, 0.16, 0.03);
  f.panel('steel', 0, -0.72, 0.9, 0.5, 0.06);
  f.panel('joint', 0, -0.72, 0.6, 0.2, 0.075);
  wall(p, [0, 2.8, 0.7], 0, Math.atan2(0.4, 0.36) * 180 / Math.PI).panel('steelLight', 0, 0, 0.8, 0.3, 0.07);

  // Rear armour, with its vents on the sides.
  for (const [, s] of SIDES) {
    p.slab('steel', 'x', [[-0.92, 0.44], [-0.2, 0.44], [-0.2, 2.45], [-0.32, 2.62], [-0.7, 2.62], [-0.86, 2.4]], s * 0.5, s * 0.78, { bev: 0.05 });
    wall(p, [s * 0.78, 1.15, -0.55], s * 90).vent(0, 0, 0.36, 0.8, 5);
  }
  p.box('steel', [0, 2.24, -0.86], [1.34, 1.2, 0.24], { bev: 0.07 });
  wall(p, [0, 2.24, -0.98], 180).vent(0, 0.05, 0.8, 0.5);
  for (const [, s] of SIDES) {
    p.pipe('steel', [s * 0.25, 0.44, -0.95], [s * 0.25, 1.5, -0.95], 0.12, 0.12);
    p.pipe('steel', [s * 0.25, 1.46, -0.95], [s * 0.25, 1.68, -0.76], 0.12, 0.12);
    p.tube('steelLight', [s * 0.25, 0.66, -0.95], 0.16, 0.12, 'y', { line: false });
  }

}

// Splayed feet, from the tower's corners out to the plinth's.
function buildFeet() {
  const p = base;
  for (const [, s] of SIDES) for (const z of [-1, 1]) {
    const foot = [s * 1.12, 0.5, z * 1.26], top = [s * 0.5, 1.68, z > 0 ? 0.7 : -0.62];
    p.beam('steel', foot, top, 0.44, { bev: 0.07 });
    p.beam('steelLight', add(lerp(foot, top, 0.1), [s * 0.13, 0.12, z * 0.13]), add(lerp(foot, top, 0.76), [s * 0.13, 0.12, z * 0.13]), 0.16, { line: false });
    p.box('steel', [s * 1.14, 0.55, z * 1.26], [0.58, 0.24, 0.52], { bev: 0.06 });
  }
}

function buildCrown() {
  const p = crown, [, , z] = CROWN;
  p.box('hullDark', [0, 3.2, z], [1.16, 0.6, 1.16], { bev: 0.04 });
  for (const yaw of [90, 180, -90]) {
    const w = wall(p, [0, 3.14, z], yaw), face = wall(p, w.put(0, 0, 0.58), yaw);
    lampOut(p, lights, w.put(0, 0, 0.58), yaw, 'amber', 0.2, 0.22);
    for (const x of [-0.38, 0.38]) face.panel('hullLight', x, 0, 0.12, 0.4, 0.05);
  }
  p.box('hull', [0, 3.46, z], [1.5, 0.22, 1.5], { bev: 0.04, bot: [0.84, 0.84] });
  lights.box('iceDeep', [0, 3.575, z], [1.26, 0.04, 1.26], flat);           // cold light under the ice
  for (const s of [-1, 1]) {
    p.box('steel', [0, 3.59, z + s * 0.72], [1.3, 0.26, 0.18], { bev: 0.05 });
    p.box('steel', [s * 0.72, 3.59, z], [0.18, 0.26, 1.3], { bev: 0.05 });
    for (const t of [-1, 1]) {
      p.box('steel', [s * 0.75, 3.58, z + t * 0.75], [0.3, 0.64, 0.3], { bev: 0.06 });
      p.box('steelLight', [s * 0.75, 3.9, z + t * 0.75], [0.2, 0.05, 0.2], flat);
    }
  }
  p.box('steel', [0, 3.4, z + 0.76], [0.86, 0.28, 0.2], { bev: 0.05 });
  lampOut(p, lights, [0, 3.4, z + 0.86], 0, 'amber', 0.56, 0.14);
}

// One ice crystal from a to its tip: a faceted shaft that widens a little, then narrows to a point, paler all the way up.
function crystal(c, a, tip, r, sides) {
  const at = t => lerp(a, tip, t);
  c.pipe('iceDeep', at(0), at(0.3), r * 0.86, r, { sides });
  c.pipe('ice', at(0.3), at(0.68), r, r * 0.74, { sides });
  c.pipe('iceTip', at(0.68), at(1), r * 0.74, r * 0.06, { sides });
}
function buildCrystals() {
  const c = part('crystals', CROWN), y = 3.6, [, , z] = CROWN;
  crystal(c, [0, y, z], TOP, 0.36, 6);
  // [angle from the front, distance at the foot, distance at the tip, height, radius]
  const shards = [
    [30, 0.32, 0.4, 0.84, 0.22], [100, 0.34, 0.58, 1.12, 0.24], [172, 0.32, 0.42, 0.92, 0.23], [-110, 0.34, 0.6, 0.96, 0.24], [-42, 0.36, 0.5, 0.72, 0.22],
    [-6, 0.32, 0.58, 0.5, 0.17], [66, 0.36, 0.86, 0.64, 0.17], [136, 0.36, 0.8, 0.56, 0.17], [-154, 0.32, 0.66, 0.5, 0.17], [-76, 0.36, 0.92, 0.52, 0.17],
  ];
  for (const [deg, r0, r1, h, r] of shards) {
    const a = deg * Math.PI / 180, out = [Math.sin(a), 0, Math.cos(a)];
    crystal(c, add([0, y, z], mul(out, r0)), add([0, y + h, z], mul(out, r1)), r, 5);
  }
}

function buildTanks() {
  for (const [k, s] of SIDES) {
    const at = tankAt(s), [x, y, z] = at, up = (h, mat, r, l, o) => t.tube(mat, [x, y + h, z], r, l, 'y', { sides: 8, ...o });
    const t = part('tank' + k, at);
    t.tube('hullDark', at, 0.14, 0.7, 'y', { sides: 8, line: false });      // the empty tank behind the coolant
    const c = part('coolant' + k, add(at, COOL));
    c.tube('cyan', at, 0.27, 0.7, 'y', { sides: 8 });
    part('band' + k).tube('frost', [0, 0, 0], 0.285, 0.13, 'y', { sides: 8, line: false });
    for (const yaw of [0, 90, 180, -90]) wall(c, wall(c, at, yaw).put(0, 0, 0.25), yaw).panel('cyanHot', 0, 0.03, 0.13, 0.46, 0.01);
    for (const e of [-1, 1]) {
      up(e * 0.4, 'steel', 0.34, 0.16);
      up(e * 0.52, 'steelLight', e < 0 ? 0.22 : 0.32, 0.1, { r1: e < 0 ? 0.32 : 0.22 });
    }
    // Guard bars at the corners, clear of the coolant.
    for (const a of [45, 135, 225, 315]) {
      const v = [Math.sin(a * Math.PI / 180) * 0.31, 0, Math.cos(a * Math.PI / 180) * 0.31];
      t.beam('steelDark', add([x, y - 0.36, z], v), add([x, y + 0.36, z], v), 0.05, { bev: 0, line: false });
    }
    up(-0.8, 'hullDark', 0.2, 0.6);
    // Bent pipes: over the top into the tower (they break with it), and out of the foot into the plinth.
    const bend = (p, r, ...pts) => {
      for (let i = 1; i < pts.length; i++) {
        const d = mul(norm(sub(pts[i], pts[i - 1])), i < pts.length - 1 ? r * 0.4 : 0);
        p.pipe('steel', pts[i - 1], add(pts[i], d), r, r, { sides: 8 });
      }
    };
    t.pipe('steel', [x, 2.1, z], [x, 2.4, z], 0.1, 0.1, { sides: 8 });
    bend(tower, 0.1, [x, 2.36, z], [x - s * 0.16, 2.52, z], [s * 0.6, 2.52, z]);
    bend(tower, 0.1, [s * 0.92, 2.5, z], [s * 0.92, 2.72, z], [s * 0.78, 2.86, z], [s * 0.55, 2.86, z]);
    bend(t, 0.09, [x, 0.84, z], [x, 0.84, z + 0.42], [x, 0.7, z + 0.56], [x, 0.46, z + 0.56]);
  }
}

// The column after the blast: burst open at about half height, plates torn at different heights, soot inside.
function buildStump() {
  const p = part('stump');
  p.box('hull', [0, 1.06, -0.1], [1.24, 1.22, 1.3], { bev: 0.04 });
  p.box('joint', [0, 1.67, -0.1], [1.06, 0.06, 1.1], flat);
  // Torn walls round the hole: [middle x, z, width x, depth z, height, lean x, lean z]
  for (const [x, z, w, d, h, lx, lz] of [
    [-0.36, 0.52, 0.42, 0.1, 0.42, 8, 6], [0.3, 0.54, 0.3, 0.1, 0.24, 14, -8], [-0.6, -0.3, 0.1, 0.5, 0.5, 0, 10],
    [0.6, 0.02, 0.1, 0.46, 0.3, 0, -14], [0.12, -0.72, 0.6, 0.1, 0.46, -10, 0],
  ]) p.box('hullDark', [x, 1.6 + h / 2, z], [w, h, d], { bev: 0.02, top: [w > d ? 0.35 : 1, d > w ? 0.35 : 1], rot: [lx, 0, lz] });
  p.slab('hullDark', 'x', [[0, 0.44], [1.216, 0.44], [1.04, 1.52], [0, 1.6]], -0.52, 0.52, { bev: 0 });
  const f = wall(p, [0, 0.9, 1.15], 0, 8.2);
  f.panel('steel', 0, -0.05, 0.9, 0.5, 0.06);
  f.panel('joint', 0, -0.05, 0.6, 0.2, 0.075);
  f.panel('steelDark', 0, 0.42, 0.72, 0.16, 0.03);
  for (const [s, y] of [[1, 1.36], [-1, 1.84]]) {        // front rails, one torn off lower than the other
    p.slab('steel', 'x', [[0, 0.44], [1.316, 0.44], [1.31 - (y - 0.44) * 0.14, y], [0.8, y + 0.2], [0, y - 0.1]], s * 0.46, s * 0.7, { bev: 0.05 });
    p.slab('steelLight', 'x', [[1.2, 0.5], [1.345, 0.5], [1.34 - (y - 0.5) * 0.144, y - 0.04], [1.08, y + 0.08]], s * 0.45, s * 0.72, { bev: 0.03, line: false });
  }
  for (const [s, y] of [[1, 1.95], [-1, 1.5]]) {
    p.slab('steel', 'x', [[-0.92, 0.44], [-0.2, 0.44], [-0.2, y - 0.25], [-0.5, y], [-0.88, y - 0.15]], s * 0.5, s * 0.78, { bev: 0.05 });
    wall(p, [s * 0.78, 1, -0.55], s * 90).vent(0, 0, 0.36, 0.6, 4);
  }
  for (const [, s] of SIDES) p.pipe('steel', [s * 0.25, 0.44, -0.95], [s * 0.25, 1.4 + s * 0.2, -0.95], 0.12, 0.12);
}

// Flash of cold: white core, ice spikes every way.
function coldBurst(p, size) {
  for (let i = 0; i < 14; i++) {
    const y = 1 - (i + 0.5) / 7, r = Math.sqrt(1 - y * y), a = i * 2.4, d = [Math.cos(a) * r, y, Math.sin(a) * r], long = i % 2 ? 0.72 : 0.5;
    p.pipe('frost', [0, 0, 0], mul(d, 0.3 * size), 0.16 * size, 0.09 * size, { sides: 6, line: false });
    p.pipe('cyanHot', mul(d, 0.28 * size), mul(d, long * size), 0.1 * size, 0.01, { sides: 6, line: false });
  }
}

function buildLoose() {
  coldBurst(part('flash'), 1);
  for (const id of BOOMS) addExplosion(part(id), 1.9);
  for (const id of [...MIST, ...CHILL]) addPuff(part(id), 1, 'mistDim', 'mist');
  for (const id of SMOKE) addPuff(part(id), 1);
  // Ice splinters along x: bright ones for the shot, dead ones for the wreck.
  for (const [ids, tail] of [[SPARKS, 'ice'], [SHARDS, 'iceDead']]) ids.forEach((id, i) => {
    const q = part(id), l = 0.24 + (i % 3) * 0.06, r = 0.11 + (i % 2) * 0.03;
    q.pipe(tail, [-l, 0, 0], [0, 0, 0], r * 0.7, r, { sides: 5 });
    q.pipe('iceTip', [0, 0, 0], [l, 0, 0], r, 0.01, { sides: 5 });
  });
  const stubs = part('stubs', NECK), [, , z] = CROWN;
  for (const [x, dz, h, r, lean] of [[0, 0, 0.42, 0.3, 0.06], [0.36, 0.2, 0.26, 0.2, 0.1], [-0.34, 0.22, 0.34, 0.2, -0.08], [-0.2, -0.34, 0.3, 0.22, 0], [0.32, -0.28, 0.2, 0.2, 0.05]]) {
    const foot = [x, 3.58, z + dz], cut = [x + lean, 3.58 + h, z + dz];
    stubs.pipe('iceDead', foot, cut, r, r * 0.72, { sides: 6 });
    stubs.pipe('iceDead', cut, add(cut, [r * 0.35, r * 0.5, 0]), r * 0.7, r * 0.2, { sides: 6 });
  }
  // Plates of the upper tower, each flat on y = 0 of its joint.
  const [a, b, c, d, e] = CHUNKS.map(id => part(id));
  a.box('steel', [0, 0.07, 0], [0.75, 0.14, 0.5], { bev: 0.05, top: [0.8, 0.9] });
  a.box('joint', [0.05, 0.15, 0], [0.36, 0.03, 0.22], flat);            // a dead window
  b.box('steelLight', [0, 0.08, 0], [0.62, 0.16, 0.24], { bev: 0.04, top: [0.7, 1] });
  c.box('steel', [0, 0.1, 0], [0.5, 0.2, 0.42], { bev: 0.06, top: [0.7, 0.8] });
  d.pipe('steel', [-0.26, 0.1, 0], [0.26, 0.1, 0], 0.1, 0.1, { sides: 8 });
  e.box('hullDark', [0, 0.09, 0], [0.4, 0.18, 0.34], { bev: 0.04, top: [0.6, 0.8] });
}

buildPlinth();
buildTower();
buildFeet();
buildCrown();
buildCrystals();
buildTanks();
buildStump();
buildLoose();

// ---------------------------------------------------------------------------
// Clips
// ---------------------------------------------------------------------------
const TAU = Math.PI * 2;
const around = (deg, r, y, z = CROWN[2]) => [Math.sin(deg / 180 * Math.PI) * r, y, z + Math.cos(deg / 180 * Math.PI) * r];
// A puff on its way from a to b, `size` wide at its fullest.
const drift = (t, at, life, a, b, size) => { const { rise, s } = puff(t, at, life); return { move: lerp(a, b, rise), s: s * size }; };

// Two bright bands rise through each tank per loop. They start and end inside the caps, hidden while they go back down.
function coolant(t) {
  const k = (t * 2) % 1, band = { move: [0, 0.8 * Math.min(1, k / 0.86), 0], s: k > 0.01 && k < 0.87 ? 1 : 0 };
  return { bandL: band, bandR: band };
}
// The cold breathes out at both sides of the plinth; the air is clear at t = 0, the approved picture.
const breath = t => Object.fromEntries(MIST.map((id, i) => {
  const s = i % 2 ? -1 : 1, n = i >> 1, z = [0.9, 0.35, 1.3, 0.65][n];
  return [id, drift(t, 0.01 + n * 0.11 + (s < 0 ? 0.05 : 0), 0.6, [s * 1.45, 0.6, z], [s * [2.1, 1.85, 1.95, 2.25][n], [0.5, 0.85, 0.35, 0.6][n], z + 0.1], [0.95, 0.8, 0.75, 1][n])];
}));

function idle(t) {
  const up = (1 - Math.cos(t * TAU)) / 2;
  return { crystals: { move: [0, 0.14 * up, 0], turn: [0, 9 * Math.sin(t * TAU), 0], s: 1 + 0.06 * up }, ...coolant(t), ...breath(t) };
}

function attack(t) {
  const level = track(t, [[0, 0.62], [0.2, 0.55, 'out'], [0.75, 1], [1, 1]]);
  const pose = {
    crystals: { move: [0, track(t, [[0, 0.24], [0.28, 0, 'out'], [1, 0]]), 0], s: track(t, [[0, 1.32], [0.3, 0.8], [0.58, 1.06], [0.8, 1], [1, 1]]) },
    flash: { move: [0, 4.75, 0.6], turn: [0, 0, t * 120], s: 2 * burst(t, 0, 11) },
  };
  for (const [k] of SIDES) pose['coolant' + k] = { move: [0, -0.2 * (1 - level) / 0.45, 0], s: level };
  CHILL.forEach((id, i) => {
    const deg = i * 45 + 22, k = Math.min(1, t / 0.62), out = 1 - (1 - k) ** 2;
    pose[id] = { move: lerp(around(deg, 0.95, 3.75), around(deg, 1.75, 3.62), out), s: 0.62 * (1 - k) ** 0.7 };
  });
  SPARKS.forEach((id, i) => {
    const deg = i * 45, k = Math.min(1, t / 0.5), far = 0.55 + 0.95 * (1 - (1 - k) ** 2), high = i % 2 ? 0.75 : 0.3;
    pose[id] = { move: around(deg, far, 4.45 + high * far - 0.7 * k * k), turn: [0, deg - 90, i % 2 ? 40 : 18], s: 1.15 * (1 - k) ** 0.6 };
  });
  return pose;
}

const ICE_GO = 0.05, TANK_GO = { L: 0.15, R: 0.2 }, BLAST = 0.3, HITS = 0.5;
// Where the ice and the plates come to lie on the plinth; ice without a place melts away in the air.
const ICE_LIE = [[-1.27, 0.84, 1.34], [0.38, 0.76, 1.5], [1.36, 0.71, 0.5], null, null, [-1.36, 0.71, -0.3], null, [1.29, 0.86, -1.3]];
const PLATES = [
  { to: [-0.45, 0.62, 1.44], lie: [14, 12, 0], spin: [300, 90, 0] }, { to: [1.25, 0.69, 1.3], lie: [0, 50, 0], spin: [0, 200, 330] },
  { to: [-1.43, 0.6, 0.55], lie: [0, 30, 0], spin: [240, 0, 200] }, { to: [0.85, 0.6, 1.52], lie: [0, -14, 0], spin: [0, 340, 120] },
  { to: [-1.2, 0.8, -1.41], lie: [0, 20, 0], spin: [-260, 60, 0] },
];
// A tank leaning over its foot, on the plinth.
const lean = turn => { const foot = [0, -1.08, 0]; return { move: sub(foot, qrot(euler(turn), foot)), turn }; };

function death(t) {
  const shake = t < BLAST ? Math.sin(t * 190) * 0.05 * Math.min(1, t * 20) : 0, gone = t > BLAST - 1e-6;
  const fall = track(t, [[0, 0], [BLAST, 0], [HITS, 1, 'fall'], [0.56, 0.93, 'out'], [0.62, 1, 'fall'], [1, 1]]);
  const tip = track(t, [[0, 0], [BLAST, 0.12], [HITS, 0.8, 'even'], [0.62, 1], [1, 1]]);
  const pose = {
    crystals: { s: track(t, [[0, 1], [0.025, 1.3], [0.075, 0], [1, 0]]) },
    flash: { move: [0, 4.3, 0], s: 2.6 * burst(t, ICE_GO, 13) },
    stubs: { s: t > ICE_GO ? 1 : 0 },
    lights: { s: t > ICE_GO ? 0 : 1 },
    tower: { move: [shake, 0, 0], s: t > BLAST + 1e-6 ? 0 : 1 },    // goes one frame after the stump comes, inside the blast
    stump: { s: gone ? 1 : 0 },
    crown: { move: [shake * 1.4, -1.03 * fall, 0.19 * fall], turn: [15 * tip, 8 * tip, -17 * tip] },
    boom0: { move: [0.1, 2.3, 0.5], s: 1.35 * burst(t, BLAST, 10) },
    boom1: { move: [-0.45, 1.8, 0.7], turn: [0, 40, 30], s: 0.9 * burst(t, HITS, 12) },
  };
  for (const [k, s] of SIDES) {
    const at = TANK_GO[k], over = track(t, [[0, 0], [at, 0], [at + 0.14, 1.15, 'out'], [at + 0.22, 1], [1, 1]]);
    pose['tank' + k] = lean(mul(s > 0 ? [4, 0, -12] : [13, 0, 5], over));
    pose['coolant' + k] = { s: t < at - 0.03 ? 1 : t < at ? 1.2 : 0 };
  }
  MIST.forEach((id, i) => {                              // the coolant bursts out of the tanks
    const s = i % 2 ? -1 : 1, n = i >> 1, at = s > 0 ? TANK_GO.L : TANK_GO.R;
    pose[id] = drift(t, at - 0.025 + n * 0.025, 0.34 + n * 0.05, [s * 1.2, 1.6, 0.5], [s * [2, 1.7, 2.2, 1.3][n], [1.4, 2.4, 2, 0.95][n], [0.7, 0.5, 0.1, 1.5][n]], [1.1, 1, 0.8, 0.9][n]);
  });
  CHILL.forEach((id, i) => { pose[id] = drift(t, 0.025, 0.3, around(i * 45, 0.6, 3.9), around(i * 45, 1.8, 3.5), 0.8); });
  SHARDS.forEach((id, i) => {
    const b = ICE_LIE[i], deg = b ? Math.atan2(b[0], b[2]) * 180 / Math.PI : i * 100;
    const p = thrown(t, { at: 0.05, land: 0.42 + (i % 3) * 0.05, from: around(deg, 0.4, 4.2), to: b || around(deg, 2.1, 2.4), up: 0.7, spin: [0, 200, 330], lie: [0, i * 80 - 70, 0], s: 1.1 });
    pose[id] = b ? p : { ...p, s: p.s * (1 - Math.min(1, t / 0.35)) };
  });
  CHUNKS.forEach((id, i) => { pose[id] = thrown(t, { at: BLAST, land: 0.56 + (i % 3) * 0.05, from: [PLATES[i].to[0] * 0.4, 2.3, PLATES[i].to[2] * 0.5], up: 0.9, ...PLATES[i] }); });
  SMOKE.forEach((id, i) => {
    const x = [-0.4, 0.45, 0, -0.55, 0.5, 0.1][i];
    pose[id] = drift(t, BLAST + 0.02 + i * 0.035, 0.34, [x, 2, 0.5 - (i % 2) * 0.4], [x * 1.7, 3.7 + (i % 3) * 0.5, 0.2], 0.85 + (i % 3) * 0.2);
  });
  return pose;
}

const model = animate(rest, {
  idle: { time: 2.4, frames: 48, pose: idle },
  attack: { time: 0.7, frames: 28, pose: attack },
  death: { time: 1.6, frames: 40, pose: death },
});
mech.write(model);
if (process.argv.includes('--check')) {
  const tanks = ['tankL', 'tankR'], still = ['base', 'tower', 'stump'];
  checkStructure(mech, model, /^(boom|smoke|mist|chill|flash|spark)/, {
    crown: [['crown'], ['base', 'stump', ...tanks]], tanks: [tanks, still], bits: [[...SHARDS, ...CHUNKS], [...still, 'crown', ...tanks]],
  });
}
