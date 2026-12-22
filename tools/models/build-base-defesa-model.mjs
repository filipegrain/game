// Builds the low-poly 3D model of the Base de Defesa, the headquarters the player defends.
// Usage: node tools/models/build-base-defesa-model.mjs [--check]
// Outputs: assets/models/base-defesa.glb and assets/models/base-defesa-viewer.html (opens straight from disk).
// --check: how deep the dish, the banners, the sections that fall and the thrown pieces sink into the rest, and the lowest point, in every clip.

import { add, mul, sub, flat, createMech, plate, skinRings, addFace, addExplosion, track, norm, dot, cross, SIDES } from './mech-kit.mjs';
import { PALETTE, EDGES, wall, tornWall, addPuff, puff, kick, thrown, repaint, movingJoints, animate, checkStructure } from './defense-kit.mjs';

const NAME = 'base-defesa';
const materials = {
  ...PALETTE,
  glass:     { color: 0x1c9cea, emissive: 0x0b62b4 },
  glassDeep: { color: 0x1670cc, emissive: 0x0a4490 },
  glassHot:  { color: 0x5cd0fa, emissive: 0x2496d4 },
  royal:     { color: 0x2468ec, emissive: 0x0c2c84 },   // banner cloth
  white:     { color: 0xf0f6ff, emissive: 0x606878 },
  glassLit:  { color: 0x3cb4f4, emissive: 0x1a86d8 },   // the pulse over the glass
  redOff:    { color: 0x6a1a24 },
  // The burnt building.
  ash:       { color: 0x4a4f6c },
  ashLight:  { color: 0x6c7294 },
  ashDark:   { color: 0x2a2d44 },
  soot:      { color: 0x33374f },
  sootLight: { color: 0x4c5170 },
  sootDark:  { color: 0x1c1e30 },
  ashYellow: { color: 0x8c6a28 },
  ashBlue:   { color: 0x274484 },
  shard:     { color: 0x4c8cc0 },
};
// What each colour burns to. Everything lit goes out.
const BURNT = {
  steel: 'ash', steelLight: 'ashLight', steelDark: 'ashDark', hull: 'soot', hullLight: 'sootLight', hullDark: 'sootDark',
  yellow: 'ashYellow', yellowDark: 'ashDark', royal: 'ashBlue', blueLight: 'ashBlue', white: 'ashLight', red: 'redOff', redHot: 'redOff',
  cyan: 'joint', cyanHot: 'sootDark', amber: 'joint', amberHot: 'sootDark',
};
const mech = createMech({ name: NAME, title: 'Base de Defesa', materials, edges: { ...EDGES, ash: ['ashLight', 'ashDark'], soot: ['sootLight', 'sootDark'] } });
const { node, part } = mech, moving = movingJoints(mech);

const DECK = 0.42;                                    // top of the platform
const DOME = [0, 3.12, 0], DOME_R = 0.93;
const DISH = [1.72, 3.56, -0.4], BOWL = [1.72, 3.95, -0.42], BOWL_R = 0.72;
const BEACON = { L: [1.66, 4.72, -1.62], R: [-1.62, 3.95, -1.5] };
const banner = s => [s * 1.6, 2.32, 1.87];
node(NAME, null);

// The building is made of sections, each on a joint that can move in `death`, with two children: <id>Lit as it stands, and <id>Ash,
// burnt, which takes its place under an explosion. `p` is the part being drawn on.
let p, burnt;
// at: the joint's place in model space, like `from`, its parent's.
const joint = (id, parent, at, s, from = [0, 0, 0]) => moving.joint(id, parent, sub(at, from), { s });
const charred = q => repaint(q, BURNT);
function section(id, at, draw, ruin = draw) {
  joint(id, NAME, at);
  for (const [state, s, fn] of [['Lit', 1, draw], ['Ash', 0, ruin]]) {
    joint(id + state, id, at, s, at);
    burnt = !s;
    p = part(id + state, at);
    if (burnt) p = charred(p);
    fn();
  }
}
// Block between two corners, given for the left side and mirrored by s.
const block = (mat, s, [x0, x1], [y0, y1], [z0, z1], o) =>
  p.box(mat, [s * (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2], [x1 - x0, y1 - y0, z1 - z0], { bev: 0.06, ...o });
// Sunken dark floor of a roof, which leaves its rim light.
const roof = (s, x, y, z, rim = 0.12, mat = 'hull') => block(mat, s, [x[0] + rim, x[1] - rim], [y - 0.05, y + 0.012], [z[0] + rim, z[1] - rim], flat);
// Louvres lying on a roof.
function grille(x, y, z, w, d, n = 3) {
  p.box('steel', [x, y + 0.05, z], [w + 0.14, 0.12, d + 0.14], { bev: 0.03 });
  p.box('joint', [x, y + 0.1, z], [w, 0.04, d], flat);
  for (let i = 0; i < n; i++) p.box('steelLight', [x, y + 0.12, z + d * ((i + 0.5) / n - 0.5)], [w, 0.05, d / n * 0.42], flat);
}
function hatch(x, y, z, w, mat = 'yellow') {
  p.box('steelDark', [x, y + 0.04, z], [w, 0.1, w], { bev: 0.03 });
  p.box('steelLight', [x, y + 0.09, z], [w * 0.72, 0.03, w * 0.72], flat);
  p.box(mat, [x, y + 0.105, z], [w * 0.5, 0.03, 0.07], flat);
}
// Bent yellow pipe through pts.
function pipes(pts, r = 0.075) {
  for (let i = 1; i < pts.length; i++) p.pipe('yellow', pts[i - 1], pts[i], r, r, { sides: 8 });
  for (const q of pts) p.box('yellowDark', q, [r * 2.7, r * 2.7, r * 2.7], { bev: r * 0.6 });
}

function buildPlatform() {
  const [X, F, B, C] = [3.05, 2.2, -2.62, 0.55];
  const plan = (d, c) => [[-X + d, B + c], [-X + c, B + d], [X - c, B + d], [X - d, B + c], [X - d, F - c], [X - c, F - d], [-X + c, F - d], [-X + d, F - c]];
  plate(p, 'steel', plan(0, C), [0, DECK / 2, 0], [0, 0, 1], [0, 1, 0], DECK, { bev: 0.08 });
  plate(p, 'hullLight', plan(0.2, C + 0.08), [0, DECK - 0.02, 0], [0, 0, 1], [0, 1, 0], 0.064, flat);
  // Slab joints, across the deck and down its sides.
  const seam = (c, size) => p.box('hullDark', c, size, flat);
  for (const [, s] of SIDES) {
    for (const z of [-1.4, -0.2, 1]) {
      seam([s * 2.78, DECK, z], [0.36, 0.05, 0.05]);
      seam([s * X, 0.2, z], [0.03, 0.24, 0.05]);
    }
    seam([s * 1.95, DECK, F - 0.12], [0.05, 0.05, 0.1]);
    for (const x of [0.62, 1.9]) {
      seam([s * x, DECK, B + 0.17], [0.05, 0.05, 0.3]);
      seam([s * x, 0.2, B], [0.05, 0.24, 0.03]);
    }
    seam([s * 1.95, 0.2, F], [0.05, 0.24, 0.03]);
    wall(p, [s * 1.26, 0.21, B], 180).lamp('cyan', 0, 0, 0.42, 0.12, 0.04);
    for (const [z, a] of [[F - 0.42, 1], [B + 0.42, -1]]) {   // painted corners
      plate(p, 'yellow', [[-0.3, -0.055], [0.3, -0.055], [0.3, 0.055], [-0.3, 0.055]], [s * (X - 0.42), DECK + 0.012, z], [s, 0, a], [0, 1, 0], 0.03, flat);
    }
  }
  // Ramp.
  p.slab('steel', 'x', [[1.75, 0.01], [2.86, 0.01], [2.86, 0.12], [2.05, 0.54], [1.75, 0.54]], -1, 1, { bev: 0.05 });
  const dir = [0, 0.42, -0.81], up = [0, 0.81, 0.42], at = k => [0, 0.12 + 0.42 * k, 2.86 - 0.81 * k];
  const strip = (mat, k, w, h, out) => plate(p, mat, [[-w, -h], [w, -h], [w, h], [-w, h]], add(at(k), mul(up, out)), dir, up, 0.04, flat);
  strip('hull', 0.5, 0.74, 0.36, 0);
  for (let i = 0; i < 4; i++) strip('yellow', 0.17 + i * 0.22, 0.62, 0.05, 0.014);
}

function buildGate() {
  block('hull', 1, [-2.15, 2.15], [0.3, 2.3], [-2, 1.45]);
  block('steel', 1, [-1.22, 1.22], [2, 2.5], [-2.08, 1.5], { bev: 0.07 });
  for (const [, s] of SIDES) {
    block('steel', s, [0.76, 1.16], [0.3, 2.42], [1.2, 2.02], { bev: 0.07 });
    wall(p, [s * 0.96, 1.3, 2.02]).panel('steelLight', 0, 0, 0.12, 1.4, 0.014);
  }
  buildDoor();
}
function buildLintel() {
  block('steel', 1, [-1.14, 1.14], [1.78, 2.52], [1.2, 1.97], { bev: 0.08 });
  roof(1, [-1.14, 1.14], 2.52, [1.05, 1.97], 0.11);
  grille(0, 2.52, 1.5, 0.9, 0.34, 3);
  wall(p, [0, 2.09, 1.97]).lamp('amber', 0, 0, 1.3, 0.24, 0.07);
  for (const [, s] of SIDES) hatch(s * 0.86, 2.52, 1.5, 0.3);
}
function buildDoor() {
  // Recess: glowing header over the double door.
  const back = wall(p, [0, 0, 1.45]);
  back.panel('hullDark', 0, 1.1, 1.52, 1.4, 0.014);
  back.panel('steelDark', 0, 1.6, 1.4, 0.14, 0.16);
  back.lamp('cyan', 0, 1.38, 0.98, 0.15, 0);
  back.panel('joint', 0, 0.86, 1.12, 0.78, 0.03);
  for (const [, s] of SIDES) {
    back.panel('steel', s * 0.265, 0.84, 0.47, 0.72, 0.07);
    back.panel('amber', s * 0.085, 0.86, 0.06, 0.4, 0.085);
    back.panel('cyan', s * 0.66, 0.95, 0.07, 0.8, 0.05);
  }
}

// Front wings with the banners, the lamps at their foot and the outer buttresses.
function buildWing(s) {
  const X = [1.1, 2.24], Z = [0.3, 1.72];
  block('hull', s, X, [0.3, 2.5], Z);
  block('steel', s, [X[1] - 0.24, X[1] + 0.03], [0.3, 2.5], [1.4, 1.76], { bev: 0.05 });
  const f = wall(p, [s * 1.6, 1.8, 1.72]);
  f.panel('hullDark', 0, 0, 0.82, 1.14, 0.014);
  buildPlinth(s);

  block('steel', s, [2, 2.66], [0.3, 2.06], [0.42, 1.12], { bev: 0.09 });
  roof(s, [2.2, 2.66], 2.06, [0.42, 1.12], 0.13);
  for (const [at, yaw] of [[[s * 2.45, 1.72, 1.12], 0], [[s * 2.66, 1.72, 0.77], s * 90]]) {
    const w = wall(p, at, yaw), wide = yaw ? 0.5 : 0.3;
    w.panel('yellow', 0, 0, wide, 0.09, 0.02);
    w.panel('hullDark', 0, -0.45, wide - 0.02, 0.56, 0.014);
    w.panel('cyan', 0, -0.45, 0.08, 0.4, 0.03);
  }
}
function buildCap(s) {
  block('steel', s, [0.95, 2.31], [2.38, 2.7], [0.3, 1.82], { bev: 0.08 });
  roof(s, [0.95, 2.31], 2.7, [0.3, 1.82], 0.14);
  grille(s * 1.62, 2.7, 1.2, 0.62, 0.5, 4);
  hatch(s * 1.95, 2.7, 0.62, 0.32);
}
function buildRod(s) {
  p.beam('yellow', [s * 1.24, 2.34, 1.87], [s * 1.96, 2.34, 1.87], 0.075);
  for (const x of [1.24, 1.96]) p.box('yellowDark', [s * x, 2.34, 1.83], [0.11, 0.13, 0.2], { bev: 0.02 });
}
// What stands at the foot of a wing.
function buildPlinth(s) {
  block('steel', s, [1.2, 1.98], [0.3, 1.08], [1.5, 2.06], { bev: 0.08 });
  wall(p, [s * 1.59, 0.74, 2.06]).lamp('amber', 0, 0, 0.44, 0.32, 0.07);

  block('steel', s, [2.1, 2.74], [0.3, 1.14], [0.95, 1.5], { bev: 0.08 });
  wall(p, [s * 2.74, 0.78, 1.22], s * 90).lamp('amber', 0, 0, 0.3, 0.36, 0.06);
  wall(p, [s * 2.47, 0.78, 1.5]).lamp('amber', 0, 0, 0.22, 0.36, 0.06);
}

// Vent house, machine room with its doorway, and the tower of the beacon.
function buildFlank(s) {
  const out = (x, y, z) => wall(p, [s * x, y, z], s * 90);        // on it, -s * x runs to the front
  block('steel', s, [1.2, 2.36], [1.2, 2.82], [-1.02, 0.2], { bev: 0.08 });
  roof(s, [1.2, 2.36], 2.82, [-1.02, 0.2], 0.14);
  out(2.36, 2.2, -0.38).vent(0, 0, 0.8, 0.74, 4);

  block('hull', s, [1.16, 2.16], [0.3, 3.16], [-2.06, -1.06], { bev: 0.08 });
  block('steel', s, [1.14, 2.19], [2.88, 3.17], [-2.09, -1.04], { bev: 0.08 });
  roof(s, [1.14, 2.19], 3.17, [-2.09, -1.04], 0.14);
  out(2.16, 2.32, -1.56).lamp('cyan', 0, 0, 0.44, 0.13);
  wall(p, [s * 1.9, 2.5, -2.06], 180).lamp('cyan', 0, 0, 0.32, 0.14);

  buildRoom(s);
}
function buildRoom(s) {
  const out = (x, y, z) => wall(p, [s * x, y, z], s * 90);
  block('steel', s, [2, 2.78], [0.3, 1.7], [-1.94, 0.24], { bev: 0.09 });
  roof(s, [2.32, 2.78], 1.7, [-1.94, 0.24], 0.12);
  p.box('steelLight', [s * 2.55, 1.74, -0.35], [0.24, 0.1, 0.6], { bev: 0.03 });
  p.box('steelDark', [s * 2.55, 1.74, -1.35], [0.24, 0.1, 0.4], { bev: 0.03 });
  const room = out(2.78, 0, -0.85);
  room.panel('steelDark', -s * 0.45, 0.9, 0.72, 1.1, 0.03);
  room.panel('joint', -s * 0.45, 0.84, 0.48, 0.86, 0.045);
  room.panel('yellow', -s * 0.45, 1.36, 0.72, 0.1, 0.06);
  room.panel('hullDark', s * 0.45, 1, 0.8, 0.84, 0.014);
  for (const [y, z, end] of [[1.2, -1.66, 0.42], [0.98, -1.45, 0.42]]) pipes([[s * 2.86, y, -0.82], [s * 2.86, y, z], [s * 2.86, end, z]], 0.07);
}
function buildMast(k) {
  const [x, y, z] = BEACON[k], tall = y - 3.17;
  p.tube('steel', [x, 3.25, z], 0.24, 0.2, 'y', { r1: 0.17, sides: 8 });
  p.pipe('steelDark', [x, 3.3, z], [x, 3.17 + tall * 0.55, z], 0.095, 0.095, { sides: 8 });
  p.pipe('hull', [x, 3.17 + tall * 0.5, z], [x, y - 0.08, z], 0.06, 0.06, { sides: 8 });
  p.tube('steelLight', [x, 3.17 + tall * 0.55, z], 0.125, 0.08, 'y', { sides: 8 });
}

function buildVents() {
  for (const [, s] of SIDES) {
    block('steel', s, [0.7, 1.82], [0.3, 1.98], [-2.34, -1.8], { bev: 0.09 });
    roof(s, [0.7, 1.82], 1.98, [-2.34, -2.06], 0.08);
    wall(p, [s * 1.26, 1.18, -2.34], 180).vent(0, 0, 0.7, 1.04, 5);
    pipes([[s * 1.8, 0.82, -2.18], [s * 2.42, 0.82, -2.18], [s * 2.42, 0.42, -2.18]]);
  }
}
function buildBack() {
  buildVents();
  wall(p, [0, 1.42, -2], 180).panel('steelDark', 0, 0, 1.2, 0.62, 0.03);
  wall(p, [0, 1.42, -2.03], 180).lamp('cyan', 0, 0, 0.8, 0.22, 0.06);
  wall(p, [0, 2.24, -2.08], 180).lamp('cyan', 0, 0, 0.9, 0.16, 0.05);
  pipes([[-0.72, 0.84, -2.14], [-0.26, 0.84, -2.14], [0.26, 0.84, -2.14], [0.72, 0.84, -2.14]]);
  for (const x of [-0.26, 0.26]) p.pipe('yellow', [x, 0.84, -2.14], [x, DECK, -2.14], 0.06, 0.06, { sides: 8 });
  roof(1, [-1.14, 1.14], 2.5, [-2.08, -1.02], 0.12);
  grille(0, 2.5, -1.56, 1, 0.5, 4);
}

function buildDrum() {
  p.tube('steelDark', [0, 2.56, 0], 1.2, 0.2, 'y', { sides: 16 });
  p.tube('steel', [0, 2.75, 0], 1.1, 0.62, 'y', { sides: 16 });
  p.tube('steelLight', [0, 3.07, 0], 1.12, 0.1, 'y', { r1: 1.05, sides: 16 });
  for (const yaw of [0, 90, 180, 270]) {
    const a = yaw * Math.PI / 180;
    wall(p, [Math.sin(a) * 1.1, 2.82, Math.cos(a) * 1.1], yaw).lamp('cyan', 0, 0, 0.42, 0.18, 0.06);
  }
  for (const [, s] of SIDES) for (const f of [1, -1]) {           // pylons around the glass
    const c = [s * 0.93, 2.86, f * 0.78];
    p.box('steel', c, [0.4, 0.78, 0.44], { bev: 0.08 });
    wall(p, add(c, [0, 0, f * 0.22]), f > 0 ? 0 : 180).lamp('cyan', 0, -0.02, 0.18, 0.24, 0.045);
    wall(p, add(c, [s * 0.2, 0, 0]), s * 90).lamp('cyan', 0, -0.02, 0.18, 0.24, 0.045);
  }
}

const TIERS = [0, 20, 41, 63, 81], PANES = 12;
const glassAt = (e, i, r = DOME_R) => {
  const b = e * Math.PI / 180, a = (i + 0.5) / PANES * Math.PI * 2;
  return add(DOME, [Math.cos(a) * Math.cos(b) * r, Math.sin(b) * r, Math.sin(a) * Math.cos(b) * r]);
};
const bar = { sides: 5, line: false };
// Row t of the panes.
function paneRing(d, mat, t, o) {
  const [r0, r1] = [TIERS[t], TIERS[t + 1]].map(e => Math.cos(e * Math.PI / 180) * DOME_R), [y0, y1] = [glassAt(TIERS[t], 0)[1], glassAt(TIERS[t + 1], 0)[1]];
  d.tube(mat, [DOME[0], (y0 + y1) / 2, DOME[2]], r0, y1 - y0, 'y', { r1, sides: PANES, ...o });
}
function buildDome() {
  joint('dome', 'drum', DOME, 1, DRUM);
  const d = part('dome', DOME), mats = ['glassDeep', 'glass', 'glass', 'glassHot'];
  for (let t = 0; t < 4; t++) {
    paneRing(d, mats[t], t);
    for (let i = 0; i < PANES; i++) {
      if (t < 3 || i % 2) d.pipe('cyanHot', glassAt(TIERS[t], i), glassAt(TIERS[t + 1], i), 0.024, 0.024, bar);
      if (t) d.pipe('cyanHot', glassAt(TIERS[t], i), glassAt(TIERS[t], i + 1), 0.024, 0.024, bar);
    }
  }
  d.tube('cyanHot', add(DOME, [0, DOME_R * 0.988, 0]), 0.16, 0.03, 'y', { sides: PANES, line: false });
  // Brighter panes, just proud of the glass when shown: a row each for the pulse, all of them for the shot.
  joint('flare', 'dome', DOME, 0, DOME);
  for (let t = 0; t < 4; t++) {
    joint('pulse' + t, 'dome', DOME, 0, DOME);
    paneRing(part('pulse' + t, DOME), ['glass', 'glassLit', 'glassLit', 'cyanHot'][t], t, { line: false });
    paneRing(part('flare', DOME), t < 1 ? 'glassHot' : t < 2 ? 'cyanHot' : 'white', t, { line: false });
  }
}
// What is left of it: bent ribs, a few panes and the dark hole.
function buildRibs() {
  joint('ribs', 'drumAsh', DRUM, undefined, DRUM);
  p.tube('sootDark', add(DOME, [0, 0.02, 0]), 0.9, 0.05, 'y', { sides: PANES, line: false });
  const rib = { sides: 5 };
  [3, 1, 2, 0, 1, 3, 2, 1, 0, 2, 1, 2].forEach((top, i) => {
    for (let t = 0; t < top; t++) p.pipe('ashLight', glassAt(TIERS[t], i), glassAt(TIERS[t + 1], i), 0.045, 0.04, rib);
  });
  for (const i of [0, 5, 6, 10, 11]) p.pipe('ashLight', glassAt(20, i), glassAt(20, i + 1), 0.035, 0.035, rib);
  for (const i of [1, 5, 10]) {
    const [a, b, c] = [glassAt(0, i), glassAt(0, i + 1), glassAt(20, i + i % 2)];
    addTriangle('shard', a, b, c);
  }
}
const ribGlass = {};
function addTriangle(mat, a, b, c) {
  const n = norm(sub(mul(add(add(a, b), c), 1 / 3), DOME)), at = [a, b, c].map(q => sub(q, DRUM)), out = dot(cross(sub(b, a), sub(c, a)), n) > 0 ? at : [...at].reverse();
  addFace(ribGlass, materials, mat, out, out.map(() => n));
  addFace(ribGlass, materials, 'ashDark', [...out].reverse(), out.map(() => mul(n, -1)));
}

// The dish: a mast on the left vent house, a head that turns, and a hollow bowl tilted to the sky.
const TILT = 46 * Math.PI / 180, AXIS = [0, Math.sin(TILT), Math.cos(TILT)], RISE = [0, Math.cos(TILT), -Math.sin(TILT)];
const bowl = {}, bowlAsh = {};
function buildDishMast() {
  const [x, , z] = DISH;
  p.box('steel', [x, 2.9, z], [0.66, 0.22, 0.66], { bev: 0.06 });
  p.tube('hull', [x, 3.22, z], 0.19, 0.6, 'y', { sides: 8 });
  for (const [, s] of SIDES) p.box('steel', [x + s * 0.2, 3.16, z], [0.12, 0.46, 0.26], { bev: 0.03 });
  p.tube('steelLight', [x, 3.48, z], 0.27, 0.1, 'y', { sides: 8 });
}
function buildDish() {
  const [x, , z] = DISH, id = burnt ? 'bowlAsh' : 'bowl', d = p;
  joint(id, burnt ? 'dishAsh' : 'dishLit', BOWL, undefined, DISH);
  d.tube('steelDark', [x, 3.6, z], 0.22, 0.14, 'y', { sides: 8 });
  d.box('hull', [x, 3.74, z - 0.06], [0.3, 0.34, 0.3], { bev: 0.05 });

  const RINGS = [[0.2, -0.07], [0.5, 0.04], [BOWL_R, 0.22], [BOWL_R - 0.07, 0.25], [0.44, 0.115], [0.16, 0.05]];
  const rings = RINGS.map(([r, h]) => Array.from({ length: 14 }, (_, i) => {
    const a = i / 14 * Math.PI * 2;
    return add(add([Math.cos(a) * r, 0, 0], mul(RISE, Math.sin(a) * r)), mul(AXIS, h));
  }));
  const paint = ({ i, k }) => (i < 2 ? 'steel' : i === 2 ? 'steelLight' : i === 3 ? (k % 2 ? 'steel' : 'hullLight') : 'hull');
  skinRings(rings, { first: 'flat', last: 'flat', line: 0.032, paint, face: (mat, pts, nrs) => addFace(burnt ? bowlAsh : bowl, materials, burnt ? BURNT[mat] || mat : mat, pts, nrs) });
  const along = h => add(BOWL, mul(AXIS, h));
  d.pipe('steelDark', along(0.02), along(0.46), 0.045, 0.045, { sides: 6 });
  d.pipe('yellow', along(0.42), along(0.56), 0.08, 0.06, { sides: 6 });
}

function drawBeacon(b, k, size = 1) {
  const c = BEACON[k];
  b.box('red', c, mul([0.25, 0.27, 0.25], size), { bev: 0.08 });
  for (const v of [[0.11, 0.1, 0.27], [0.27, 0.1, 0.11]]) b.box('redHot', add(c, [0, 0.04, 0]), mul(v, size), flat);
  b.box('redHot', add(c, [0, 0.13 * size, 0]), mul([0.1, 0.03, 0.1], size), flat);
}
function buildBeacon(k) {
  const c = BEACON[k];
  drawBeacon(charred(part(`top${k}Lit`, TOP[k])), k, 0.94);          // the lens when it is off
  joint('beacon' + k, `top${k}Lit`, c, 1, TOP[k]);
  drawBeacon(part('beacon' + k, c), k);
}

// Three pieces of cloth hanging from each other, so that it can wave; the emblem is on the middle one.
const HEMS = [0, -0.26, -0.74], cloth = i => `banner${i}`;
function drawCloth(b, s, i) {
  const [x, y, z] = banner(s), top = y + HEMS[i], w = wall(b, [x, y - 0.5, z + 0.025]);
  // Its dark edge is a wider sheet behind it: an outline round each piece would rule lines across the cloth.
  for (const [mat, d, z0, z1] of [['royal', 0, z - 0.025, z + 0.025], ['outline', 0.034, z - 0.04, z - 0.026]]) for (const h of [1, -1]) {
    const [mid, side] = i < 2 ? [HEMS[i + 1], HEMS[i + 1]] : [-0.93 - d, -1.1 - d];     // swallow tail
    b.slab(mat, 'z', [[x, top], [x + h * (0.27 + d), top], [x + h * (0.27 + d), y + side], [x, y + mid]], z0, z1, flat);
  }
  if (!i) w.panel('blueLight', 0, 0.42, 0.54, 0.05, 0.012);
  if (i !== 1) return;
  const stroke = (a, c) => { const m = [(a[0] + c[0]) / 2, (a[1] + c[1]) / 2], l = Math.hypot(c[0] - a[0], c[1] - a[1]) / 2 + 0.02;
    plate(b, 'white', [[-0.032, -l], [0.032, -l], [0.032, l], [-0.032, l]], w.put(m[0], m[1], 0.008), [c[0] - a[0], c[1] - a[1], 0], [0, 0, 1], 0.026, flat); };
  stroke([0, -0.2], [0, 0.2]);                                     // a trident
  for (const h of [1, -1]) { stroke([h * 0.01, -0.19], [h * 0.145, -0.06]); stroke([h * 0.145, -0.06], [h * 0.145, 0.09]); }
}
function buildBanner(k, s) {
  const o = banner(s), at = i => add(o, [0, HEMS[i], 0]);
  for (let i = 0; i < 3; i++) {
    joint(cloth(i) + k, i ? cloth(i - 1) + k : `rod${k}Lit`, at(i), undefined, at(Math.max(0, i - 1)));
    drawCloth(part(cloth(i) + k, at(i)), s, i);
  }
}

// ---------------------------------------------------------------------------
// The ruin
// ---------------------------------------------------------------------------
// Broken wall along x (or z) from a to b, `thick` deep from w on, its top edge running through the heights hs.
function brokenWall(mat, axis, [a, b], w, thick, hs) {
  tornWall(p, mat, axis, 0.3, hs.map((y, i) => [a + (b - a) / (hs.length - 1) * i, y]), w, thick);
}
// Gutted block: four broken walls round a dark pit. Corners x and z as in block().
function gutted(mat, s, [x0, x1], [z0, z1], { front, back, inner, outer, pit = 0.9 }, thick = 0.2) {
  const [l, r] = s > 0 ? [x0, x1] : [-x1, -x0], dir = hs => (s > 0 ? hs : [...hs].reverse());
  block('joint', s, [x0 + 0.05, x1 - 0.05], [0.3, pit], [z0 + 0.05, z1 - 0.05], flat);
  brokenWall(mat, 'x', [l, r], z1 - thick, thick, dir(front));
  brokenWall(mat, 'x', [l, r], z0, thick, dir(back));
  brokenWall(mat, 'z', [z0 + thick, z1 - thick], s > 0 ? x0 : -x0 - thick, thick, inner);
  brokenWall(mat, 'z', [z0 + thick, z1 - thick], s > 0 ? x1 - thick : -x1, thick, outer);
}
const rubble = (mat, c, size, rot) => p.box(mat, c, size, { bev: 0.05, rot });

function ruinHall() {
  gutted('hull', 1, [-1.2, 1.2], [-2, 1.45], { front: [1.9, 1.45, 1.75, 1.3, 1.05, 1.3], back: [1.5, 1.9, 1.3, 1.75, 1.2], inner: [1.6, 1.3, 1.9, 1.5], outer: [1.3, 1.7, 1.1, 1.4], pit: 1 });
  buildVents();
  brokenWall('steel', 'x', [0.76, 1.16], 1.4, 0.62, [1.1, 1.42, 0.9]);
  brokenWall('steel', 'x', [-1.16, -0.76], 1.4, 0.62, [2.2, 1.95, 2.3]);
  const back = wall(p, [0, 0, 1.45]);
  back.panel('joint', 0, 0.8, 1.2, 0.8, 0.02);
  back.panel('steel', -0.3, 0.78, 0.46, 0.7, 0.07);
}
const RUIN = {   // the left side fell further than the right one
  L: { wing: { front: [1.15, 1.4, 1, 1.25], back: [1.2, 1.5, 1.1], inner: [1.3, 1, 1.3], outer: [1.1, 1.45, 1.1] }, post: [1.05, 1.5, 1.25],
    vent: { front: [1.5, 1.9, 1.6, 2.05], back: [1.8, 1.5, 1.9], inner: [1.7, 1.5, 1.6], outer: [1.8, 2.15, 1.7, 2.05], pit: 1.4 },
    tower: { front: [1.9, 1.6, 2.05], back: [1.8, 2.1, 1.7], inner: [1.7, 2, 1.7], outer: [1.8, 1.5, 1.7], pit: 1.5 } },
  R: { wing: { front: [1.7, 1.95, 1.6, 2.15], back: [1.7, 2.1, 1.8], inner: [1.7, 1.4, 1.7], outer: [1.8, 2.2, 2.1] }, post: [1.9, 1.55, 1.75],
    vent: { front: [2, 2.4, 1.9, 2.3], back: [2.2, 1.9, 2.3], inner: [2, 1.8, 2.1], outer: [2.3, 2.6, 2.1, 2.4], pit: 1.7 },
    tower: { front: [2, 2.3, 2.1], back: [2.3, 2, 2.2], inner: [2.1, 1.9, 2], outer: [2.2, 2, 2.3], pit: 1.8 } },
};
function ruinWing(k, s) {
  gutted('hull', s, [1.1, 2.24], [0.3, 1.72], RUIN[k].wing);
  buildPlinth(s);
  const hs = RUIN[k].post;
  brokenWall('steel', 'x', s > 0 ? [2, 2.66] : [-2.66, -2], 0.42, 0.7, s > 0 ? hs : [...hs].reverse());
}
function ruinFlank(k, s) {
  gutted('steel', s, [1.2, 2.36], [-1.02, 0.2], RUIN[k].vent);
  gutted('hull', s, [1.16, 2.16], [-2.06, -1.06], RUIN[k].tower);
  buildRoom(s);
}
// The head of a tower, which breaks off in one piece.
function ruinTop(k, s) {
  block('hull', s, [1.16, 2.16], [2.1, 3], [-2.06, -1.06], { bev: 0.08 });
  for (const [x, z, a] of [[1.4, -1.3, 20], [1.85, -1.75, -30], [1.9, -1.25, 50]]) rubble('hull', [s * x, 2.05, z], [0.36, 0.34, 0.36], [a, a, 0]);
  block('steel', s, [1.14, 2.19], [2.88, 3.17], [-2.09, -1.04], { bev: 0.08 });
  roof(s, [1.14, 2.19], 3.17, [-2.09, -1.04], 0.14);
  buildMast(k);
  drawBeacon(p, k);
}
// Soot on the deck.
function buildScorch() {
  for (const [x, z, r] of [[-1.2, 2.02, 0.2], [2.75, 1.7, 0.3], [-2.75, 0.4, 0.28], [2.86, -1.9, 0.2], [-2.7, -2.1, 0.32]]) p.tube('sootDark', [x, DECK + 0.02, z], r, 0.02, 'y', { sides: 9, line: false });
}

// ---------------------------------------------------------------------------
// Sections
// ---------------------------------------------------------------------------
const DRUM = [0, 2.62, 0], TOP = { L: [1.66, 2.6, -1.56], R: [-1.66, 2.6, -1.56] };
section('base', [0, 0, 0], buildPlatform, () => { buildPlatform(); buildScorch(); });
section('hall', [0, 1.4, 0], () => { buildGate(); buildBack(); }, ruinHall);
section('lintel', [0, 2.15, 1.6], buildLintel);
section('drum', DRUM, buildDrum, () => { buildDrum(); buildRibs(); });
buildDome();
section('dish', DISH, buildDish);
for (const [k, s] of SIDES) {
  section('wing' + k, [s * 1.7, 1.3, 1], () => buildWing(s), () => ruinWing(k, s));
  section('cap' + k, [s * 1.63, 2.54, 1.06], () => buildCap(s));
  section('rod' + k, banner(s), () => buildRod(s), () => { buildRod(s); for (let i = 0; i < 3; i++) drawCloth(p, s, i); });
  buildBanner(k, s);
  section('flank' + k, [s * 2, 1.3, -0.9], () => { buildFlank(s); s > 0 ? buildDishMast() : buildVentRoof(); }, () => ruinFlank(k, s));
  section('top' + k, TOP[k], () => buildMast(k), () => ruinTop(k, s));
  buildBeacon(k);
}
function buildVentRoof() {
  hatch(-1.72, 2.82, -0.68, 0.34);
  grille(-1.75, 2.82, -0.15, 0.6, 0.36, 3);
}

// ---------------------------------------------------------------------------
// Fire, smoke and debris
// ---------------------------------------------------------------------------
// The shot: a burst out of the dome's top, and a ring of light around the drum.
joint('bolt', NAME, [0, 4.02, 0], 0);
{
  const b = part('bolt'), bare = { sides: 8, line: false };
  b.pipe('white', [0, -0.1, 0], [0, 0.75, 0], 0.3, 0.16, bare);
  b.pipe('cyanHot', [0, 0.7, 0], [0, 1.4, 0], 0.17, 0.01, bare);
  for (let i = 0; i < 8; i++) {
    const a = (i + 0.5) / 8 * Math.PI * 2, ray = (r, y) => [Math.cos(a) * r, y, Math.sin(a) * r], long = i % 2 ? 1.05 : 0.8;
    b.pipe('cyanHot', ray(0.1, 0.05), ray(long * 0.55, 0.3), 0.15, 0.1, bare);
    b.pipe('cyan', ray(long * 0.52, 0.29), ray(long, 0.5), 0.115, 0.01, bare);
  }
}
joint('wave', NAME, [0, 3.14, 0], 0);
part('wave').tube('cyanHot', [0, 0, 0], 1.24, 0.13, 'y', { sides: 16, line: false });

const F = f => f / 60;                                // a frame of `death`
// Explosions. Each hides what burns at that moment.
const FALL = { dome: 0, right: F(9), back: F(15), gate: F(21), left: F(27), last: F(34) };
const BLASTS = [
  { at: FALL.dome, p: [0, 3.7, 0.9], size: 3.3 }, { at: FALL.dome, p: [1.75, 3.95, 0.5], size: 3 },
  { at: FALL.right, p: [-1.8, 1.9, 2], size: 3 }, { at: FALL.back, p: [-1.8, 3, -0.4], size: 3 }, { at: FALL.gate, p: [0, 1.7, 2.3], size: 3.1 },
  { at: FALL.left, p: [1.9, 1.7, 2.1], size: 3.1 }, { at: FALL.left, p: [1.9, 3, -0.4], size: 2.8 }, { at: FALL.last, p: [0, 2.2, 1.9], size: 5 }, { at: F(40), p: [-2.1, 1.4, 1.9], size: 1.8 }, { at: F(42), p: [2.2, 2, 0.6], size: 1.6 },
];
BLASTS.forEach(({ p: at }, i) => { joint('blast' + i, NAME, at, 0); addExplosion(part('blast' + i), 1); });

// Puffs: born at frame `at`, living for `life` frames, climbing `up`.
const SMOKE = [
  { at: 3, life: 22, p: [-0.4, 3.9, 0.6], size: 2.3, up: 1.9 }, { at: 6, life: 24, p: [0.6, 3.7, 0.3], size: 2.0, up: 2.2 }, { at: 9, life: 22, p: [1.6, 3.9, 0.2], size: 1.8, up: 1.6 },
  { at: 11, life: 24, p: [-1.9, 2.3, 1.8], size: 2.2, up: 1.9 }, { at: 17, life: 24, p: [-1.6, 3.1, -0.4], size: 2.3, up: 1.9 }, { at: 23, life: 23, p: [0.3, 2.3, 2], size: 2.2, up: 2 },
  { at: 29, life: 21, p: [2, 2, 1.8], size: 2.3, up: 2 }, { at: 30, life: 20, p: [1.7, 3, -0.4], size: 2.2, up: 1.8 }, { at: 35, life: 16, p: [-0.6, 2.4, 1.4], size: 2.8, up: 1.8 }, { at: 36, life: 15, p: [0.8, 2.2, 1.6], size: 2.6, up: 1.5 },
  { at: 38, life: 13, p: [0, 2.9, 0.2], size: 2.7, up: 1.6 }, { at: 40, life: 11, p: [-1.9, 1.8, 1.4], size: 2.0, up: 1.2 }, { at: 41, life: 10, p: [1.9, 1.8, 1.2], size: 1.9, up: 1.1 },
];
SMOKE.forEach(({ p: at }, i) => { joint('smoke' + i, NAME, at, 0); addPuff(part('smoke' + i), 1); });

// Thrown pieces, which stay where they land: thrown at frame `at`, `air` frames in the air.
const DEBRIS = [
  { mat: 'shard', size: [0.34, 0.04, 0.28], at: 2, air: 17, from: [-0.5, 3.6, 0.6], to: [-0.45, 0.69, 1.95], up: 1.3, lie: [5, 30, 0] },
  { mat: 'shard', size: [0.3, 0.04, 0.34], at: 2, air: 20, from: [0.5, 3.7, 0.6], to: [2.3, 0.46, 1.98], up: 1.5, lie: [0, 70, 0] },
  { mat: 'shard', size: [0.36, 0.04, 0.26], at: 2, air: 19, from: [-0.7, 3.8, 0.2], to: [-2.08, 0.46, 2.05], up: 1.7, lie: [0, 20, 0] },
  { mat: 'shard', size: [0.3, 0.04, 0.3], at: 2, air: 21, from: [0.2, 3.9, 0.5], to: [0.55, 0.44, 2.28], up: 1.9, lie: [27, 15, 0] },
  { mat: 'shard', size: [0.3, 0.04, 0.24], at: 2, air: 18, from: [0.6, 3.6, -0.5], to: [2.86, 0.46, 0.38], up: 1.4, lie: [0, 50, 0] },
  { mat: 'shard', size: [0.3, 0.04, 0.24], at: 2, air: 18, from: [-0.6, 3.6, -0.5], to: [-0.5, 0.46, -2.45], up: 1.6, lie: [0, 50, 0] },
  { mat: 'steel', size: [0.42, 0.3, 0.34], at: 9, air: 17, from: [-1.7, 2.3, 1.7], to: [-2.42, 0.56, 1.72], up: 1.1, lie: [0, 35, 0] },
  { mat: 'hull', size: [0.36, 0.28, 0.32], at: 9, air: 15, from: [-1.6, 2, 1.7], to: [-1.12, 0.56, 2.15], up: 0.7, lie: [0, -20, 0] },
  { mat: 'steel', size: [0.4, 0.3, 0.36], at: 15, air: 19, from: [-2, 3, -1], to: [-2.7, 0.56, -2.15], up: 1.3, lie: [0, 25, 0] },
  { mat: 'hull', size: [0.46, 0.34, 0.38], at: 21, air: 16, from: [0.4, 2.2, 1.9], to: [-0.55, 0.6, 2.3], up: 1, lie: [28, 20, 0] },
  { mat: 'steel', size: [0.44, 0.3, 0.36], at: 27, air: 16, from: [2, 2.3, 1.7], to: [2.44, 0.56, 1.7], up: 1.2, lie: [0, -30, 0] },
  { mat: 'hull', size: [0.34, 0.26, 0.3], at: 27, air: 17, from: [2, 2.6, -0.8], to: [2.84, 0.55, 0.78], up: 1, lie: [0, 15, 0] },
  { mat: 'steel', size: [0.4, 0.26, 0.34], at: 34, air: 14, from: [0.2, 2.4, 1.6], to: [-2.85, 0.54, 0.75], up: 1.6, lie: [0, 30, 0] },
  { mat: 'ashLight', size: [0.36, 0.24, 0.3], at: 34, air: 15, from: [0.1, 2.4, 1.6], to: [0.62, 0.42, 2.5], up: 1.7, lie: [27, -25, 0] },
];
DEBRIS.forEach(({ mat, size, from }, i) => {
  joint('debris' + i, NAME, from, 0);
  part('debris' + i).box(BURNT[mat] || mat, [0, 0, 0], size, mat === 'shard' ? { bev: 0.01 } : { bev: 0.07 });
});

// ---------------------------------------------------------------------------
// Clips
// ---------------------------------------------------------------------------
const wave = (t, n = 1) => Math.sin(t * n * Math.PI * 2), swell = (t, n = 1) => (1 - Math.cos(t * n * Math.PI * 2)) / 2;

// The wind lifts the cloth off the wall (-x) and rocks it sideways (z), more toward the hem.
function wind(k, t) {
  const side = k === 'L' ? wave(t, 2) : 0.7 * wave(t, 2) - 0.5 * wave(t), out = k === 'L' ? swell(t, 2) : 0.6 * swell(t, 2) + 0.5 * swell(t);
  return Object.fromEntries([[-9, 3], [-14, 6], [-16, 10]].map(([x, z], i) => [cloth(i) + k, { turn: [x * out, 0, z * side] }]));
}
// A lamp that goes dark twice a loop and comes back with a flare; `off`: when.
const blink = (t, off) => { const k = (t * 2 - off + 1) % 1; return k < 0.36 ? 0 : k < 0.52 ? 1.35 : 1; };
function idle(t) {
  const row = i => { const k = (t * 2 - 0.12 - i * 0.17 + 1) % 1; return t > 0.01 && t < 0.99 && k < 0.34 ? 1.012 : 0; };
  return {
    dish: { turn: [0, t * 360, 0] },
    beaconL: { s: blink(t, 0.3) }, beaconR: { s: t < 0.01 || t > 0.99 ? 1 : blink(t, 0.8) },
    dome: { s: 1 + 0.03 * swell(t, 2) },
    ...Object.fromEntries([0, 1, 2, 3].map(i => ['pulse' + i, { s: row(i) }])),
    ...wind('L', t), ...wind('R', t),
  };
}

function attack(t) {
  const hit = kick(t, 0, 0.6);
  return {
    dome: { s: 1 + 0.12 * kick(t, 0, 0.5) }, flare: { s: t < 0.34 ? 1.014 : 0 },
    pulse1: { s: t >= 0.34 && t < 0.56 ? 1.012 : 0 }, pulse2: { s: t >= 0.34 && t < 0.7 ? 1.012 : 0 }, pulse3: { s: t >= 0.34 && t < 0.84 ? 1.012 : 0 },
    bolt: { move: [0, 0.5 * (1 - hit), 0], s: hit > 0.15 ? 1.35 * hit : 0 },
    wave: { move: [0, track(t, [[0, 0], [0.12, 0], [0.7, -0.52, 'even'], [1, -0.52]]), 0], s: t < 0.72 ? 1 : 0 },
  };
}

// How each section comes down: when it burns, when it starts to move and lands, and where it ends up (move, turn).
const COLLAPSE = {
  base:   { burn: FALL.last },
  hall:   { burn: FALL.gate },
  drum:   { burn: FALL.dome, keys: [[FALL.dome, [0, 0, 0], [0, 0, 0]], [F(8), [0, -0.12, 0], [3, 0, -4]], [FALL.last - F(2), [0, -0.16, 0], [4, 0, -5]], [F(45), [-0.05, -1.22, 0.1], [13, 0, -9], 'fall']] },
  dish:   { burn: FALL.dome, keys: [[FALL.dome, [0, 0, 0], [0, 0, 0]], [F(9), [0.05, 0.1, 0.4], [22, -6, -6]], [F(18), [0.1, -0.6, 1.75], [20, -18, -28], 'fall'], [F(22), [0.12, -0.45, 1.8], [2, -20, -26], 'out'], [F(26), [0.12, -0.6, 1.8], [10, -20, -28], 'fall'], [F(30), [0.12, -0.5, 1.8], [6, -20, -26]], [F(41), [0.12, -1.9, 1.22], [2, -18, -34], 'fall']] },
  lintel: { burn: FALL.gate, keys: [[FALL.gate, [0, 0, 0], [0, 0, 0]], [F(25), [0, -0.05, 0.05], [0, 0, -5]], [F(36), [0.1, -1.05, 0.4], [16, -6, -19], 'fall']] },
  wingL:  { burn: FALL.left }, wingR: { burn: FALL.right }, flankL: { burn: FALL.left }, flankR: { burn: FALL.back },
  capL:   { burn: FALL.left, keys: [[FALL.left, [0, 0, 0], [0, 0, 0]], [F(30), [0, 0.1, 0], [-4, 0, 4]], [F(41), [0.09, -1.25, 0], [16, 0, -15], 'fall']] },
  capR:   { burn: FALL.right, keys: [[FALL.right, [0, 0, 0], [0, 0, 0]], [F(12), [0, 0.12, 0], [-5, 0, -4]], [F(22), [-0.05, -0.45, 0.05], [12, 0, 17], 'fall']] },
  rodL:   { burn: FALL.left, keys: [[FALL.left, [0, 0, 0], [0, 0, 0]], [F(31), [0, -0.1, 0.25], [-30, 0, 20]], [F(41), [0.4, -1.4, 0.28], [0, 0, -72], 'fall']] },
  rodR:   { burn: FALL.right, keys: [[FALL.right, [0, 0, 0], [0, 0, 0]], [F(20), [0.05, -0.3, 0.02], [0, 0, 38], 'fall'], [F(25), [0.05, -0.3, 0.02], [0, 0, 22]], [F(30), [0.05, -0.3, 0.02], [0, 0, 30]]] },
  topL:   { burn: FALL.left, keys: [[FALL.left, [0, 0, 0], [0, 0, 0]], [F(32), [0.05, 0, 0], [0, 0, -6]], [F(43), [0.5, -0.75, 0.05], [6, 0, -38], 'fall']] },
  topR:   { burn: FALL.back, keys: [[FALL.back, [0, 0, 0], [0, 0, 0]], [F(21), [0, -0.05, 0], [0, 0, -4]], [F(33), [0.12, -0.35, 0], [8, 0, -20], 'fall']] },
};
function death(t) {
  const pose = { dome: { s: t < FALL.dome - 1e-6 ? 1 : 0 } };
  for (const [id, { burn, keys }] of Object.entries(COLLAPSE)) {
    const gone = t > burn - 1e-6;
    pose[id + 'Lit'] = { s: gone ? 0 : 1 };
    pose[id + 'Ash'] = { s: gone ? 1 : 0 };
    if (keys) {
      const u = Math.max(keys[0][0], Math.min(t, keys.at(-1)[0]));
      pose[id] = { move: track(u, keys.map(([at, v, , ease]) => [at, v, ease])), turn: track(u, keys.map(([at, , v, ease]) => [at, v, ease])) };
    }
  }
  BLASTS.forEach(({ at, size }, i) => {
    const k = (t - at + 1e-6) / 0.1;
    pose['blast' + i] = { turn: [-24, i * 70, 0], s: k < 0 || k > 1 ? 0 : size * (1 - k * k) };
  });
  SMOKE.forEach(({ at, life, size, up }, i) => { const v = puff(t, F(at), F(life)); pose['smoke' + i] = { move: [0, v.rise * up, 0], turn: [0, v.rise * 90, 0], s: size * v.s }; });
  DEBRIS.forEach(({ at, air, from, to, up, lie }, i) => {
    pose['debris' + i] = thrown(t, { at: F(at), land: F(at + air), from: [0, 0, 0], to: sub(to, from), up, spin: [360, 0, 180], lie });
  });
  return pose;
}

const model = animate(moving.rest, {
  idle: { time: 4, frames: 96, pose: idle },
  attack: { time: 0.6, frames: 24, pose: attack },
  death: { time: 2.4, frames: 60, pose: death },
});
mech.write({ ...model, solve: pose => { const out = model.solve(pose); out.bowl.geo = bowl; out.bowlAsh.geo = bowlAsh; out.ribs.geo = ribGlass; return out; } });
if (process.argv.includes('--check')) {
  const both = (...ids) => ids.flatMap(id => SIDES.flatMap(([k]) => [id + k + 'Lit', id + k + 'Ash'])), still = ['baseLit', 'baseAsh', 'hallLit', 'hallAsh', ...both('wing', 'flank')];
  checkStructure(mech, model, /^(blast|smoke|bolt|wave|flare|pulse)/, {
    dish: [['dishLit', 'dishAsh'], [...still, 'drumLit', 'drumAsh', ...both('cap', 'top')]], cloth: [SIDES.flatMap(([k]) => [0, 1, 2].map(i => cloth(i) + k)), still],
    lintel: [['lintelAsh'], still], caps: [both('cap'), still], tops: [both('top'), still], rods: [both('rod'), still], bits: [DEBRIS.map((_, i) => 'debris' + i), still],
  });
}
