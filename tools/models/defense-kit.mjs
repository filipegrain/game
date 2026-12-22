// What the allied defences' models share (coastal battery, towers, power plant, base, lane mechs), so they look like one
// army: the palette, and the panels, vents, hazard stripes, rocks and bushes drawn on them. Works on the parts of
// mech-kit.mjs; used by their tools/models/build-<id>-model.mjs.

import { add, mul, lerp, qmul, qrot, euler, plate, flat, ID } from './mech-kit.mjs';

// A builder may add its own materials next to these, but not change them.
export const PALETTE = {
  steel:      { color: 0x6876b4 },   // armour plates
  steelLight: { color: 0xa9bbf4 },
  steelDark:  { color: 0x3a447a },
  hull:       { color: 0x43508c },   // darker structure behind and between the plates
  hullLight:  { color: 0x7383c4 },
  hullDark:   { color: 0x262e5a },
  joint:      { color: 0x1d1e2b },   // near-black: gaps, slots, muzzles, stripes
  blue:       { color: 0x1f64ec },   // the lane mechs' armour, banners
  blueLight:  { color: 0x6aabff },
  blueDark:   { color: 0x183c9c },
  yellow:     { color: 0xf2b01e },   // painted trim and hazard stripes
  yellowDark: { color: 0xb87812 },
  cyan:       { color: 0x22b8f0, emissive: 0x0f7fc0 },   // windows, energy
  cyanHot:    { color: 0xa8f2ff, emissive: 0x6fd8f0 },
  amber:      { color: 0xffb020, emissive: 0xd88410 },   // lamps
  amberHot:   { color: 0xffe884, emissive: 0xe8c050 },
  red:        { color: 0xe8281e, emissive: 0x9c1008 },   // warheads, beacons
  redHot:     { color: 0xffa090, emissive: 0xe06048 },
  rock:       { color: 0x6b5d70 },
  rockLight:  { color: 0x95859a },
  rockDark:   { color: 0x40364a },
  rockTop:    { color: 0x7d6e7c },   // the flat ground on top
  leaf:       { color: 0x5f9a1c },
  leafLight:  { color: 0xa4d42c },
  leafDark:   { color: 0x2f5a1c },
  glow:       { color: 0xff7d0a, emissive: 0xff6400 },   // fire: mech-kit's addFlash, addExplosion and addJet use these two
  glowHot:    { color: 0xffe04a, emissive: 0xffc62a },
  smoke:      { color: 0x4a4858 },
  smokeLight: { color: 0x8a889c },
  mist:       { color: 0xc8f0ff, emissive: 0x4a7a90 },
  outline:    { color: 0x121116, unlit: true },
};
// Bevels: light along the top edges, dark along the bottom ones.
export const EDGES = {
  steel: ['steelLight', 'steelDark'], hull: ['hullLight', 'hullDark'], blue: ['blueLight', 'blueDark'],
  yellow: ['yellow', 'yellowDark'], rock: ['rockLight', 'rockDark'], leaf: ['leafLight', 'leafDark'],
};

// A wall to draw flat things on: `at` is its middle in model space, `yaw` the way it faces (0 front, 90 the model's left,
// 180 back, -90 right), `tilt` how far it leans back (degrees). x runs to the right as you look at the wall, y up it.
export function wall(p, at, yaw = 0, tilt = 0) {
  const q = euler([-tilt, yaw, 0]);
  const put = (x, y, z) => add(at, qrot(q, [x, y, z]));
  const w = {
    put,
    // Panel w × h whose face stands `out` proud of the wall.
    panel: (mat, x, y, wd, h, out = 0.015, o) => p.box(mat, put(x, y, out / 2 - 0.02), [wd, h, out + 0.04], { ...flat, ...o, q }),
    // Lit window or lamp: dark frame, colour, hot core. mat: 'cyan', 'amber' or 'red'.
    lamp(mat, x, y, wd, h, frame = 0.045) {
      if (frame) w.panel('joint', x, y, wd + frame * 2, h + frame * 2, 0.012);
      w.panel(mat, x, y, wd, h, 0.024);
      w.panel(mat + 'Hot', x, y + h * 0.08, wd * 0.62, h * 0.42, 0.034);
    },
    // Louvres: a dark recess with n slats.
    vent(x, y, wd, h, n = 4, mat = 'steel') {
      w.panel('joint', x, y, wd, h, 0.012);
      for (let i = 0; i < n; i++) w.panel(mat, x, y + h * ((i + 0.5) / n - 0.5), wd * 0.86, h / n * 0.5, 0.04);
    },
    // Hazard strip: yellow with slanted dark stripes.
    hazard(x, y, wd, h, n = Math.max(2, Math.round(wd / h / 1.1))) {
      w.panel('yellow', x, y, wd, h, 0.02);
      const step = wd / n, half = step * 0.25, lean = Math.min(h * 0.4, step * 0.24), up = qrot(q, [0, 1, 0]), out = qrot(q, [0, 0, 1]);
      for (let i = 0; i < n; i++) {
        const c = x - wd / 2 + step * (i + 0.5);
        plate(p, 'joint', [[-half - lean, -h / 2], [half - lean, -h / 2], [half + lean, h / 2], [-half + lean, h / 2]], put(c, y, 0.012), up, out, 0.04, flat);
      }
    },
  };
  return w;
}

// Lamp that can go out: its dark frame stays on part p while the light sits on part `light`, whose joint is scaled away. at, yaw, tilt: the
// wall (see `wall`); x, y: the lamp's middle on it; pane: the material seen inside the frame once the light is out.
export function lampOut(p, light, at, yaw, mat, w, h, { x = 0, y = 0, tilt = 0, frame = 0.045, pane } = {}) {
  const f = wall(p, at, yaw, tilt);
  f.panel('joint', x, y, w + frame * 2, h + frame * 2, 0.012);
  if (pane) f.panel(pane, x, y, w - 0.03, h - 0.03, 0.016);
  wall(light, at, yaw, tilt).lamp(mat, x, y, w, h, 0);
}

// Broken wall along the axis 'x' or 'z', `thick` deep from w on, standing on y = foot; its torn top edge runs through tops: [[along, y], ...].
// Built of one convex piece per stretch of that edge.
export function tornWall(p, mat, axis, foot, tops, w, thick, o) {
  for (let i = 1; i < tops.length; i++) {
    const [a, b] = [tops[i - 1], tops[i]];
    p.slab(mat, axis === 'x' ? 'z' : 'x', [[a[0], foot], [b[0], foot], b, a], w, w + thick, { bev: 0.025, ...o });
  }
}

// Part p drawn in other materials: { material: the one used instead }. For burnt pieces, or fire of another colour.
export const repaint = (p, swap) => Object.fromEntries(Object.entries(p).map(([shape, draw]) => [shape, (mat, ...a) => draw(swap[mat] || mat, ...a)]));

const dice = seed => { let n = seed; return () => { const v = Math.sin(++n * 127.1) * 43758.5453; return v - Math.floor(v); }; };

// Low rocky ground under a structure: blocky stones around a flat top at height h. rx, rz: the outer radii; n: stones.
export function rocks(p, { rx, rz = rx, h = 0.4, n = 16, seed = 1 }) {
  const roll = dice(seed);
  const top = Array.from({ length: 14 }, (_, i) => { const a = i / 14 * Math.PI * 2; return [Math.cos(a) * rx * 0.86, Math.sin(a) * rz * 0.86]; });
  plate(p, 'rockTop', top, [0, h / 2, 0], [0, 0, 1], [0, 1, 0], h, { bev: 0, line: false });
  for (let i = 0; i < n; i++) {
    const a = (i + 0.5) / n * Math.PI * 2, wide = Math.PI * (rx + rz) / n * (0.92 + roll() * 0.25), deep = 0.4 + roll() * 0.14, tall = h * (0.82 + roll() * 0.26);
    const c = [Math.sin(a) * (rx - deep / 2), tall / 2, Math.cos(a) * (rz - deep / 2)];
    p.box('rock', c, [wide, tall, deep], { bev: 0.06, top: [0.86, 0.84], rot: [0, a * 180 / Math.PI + (roll() - 0.5) * 14, 0] });
  }
}

// A leafy clump about `size` wide standing at `at`.
export function bush(p, at, size = 0.5, seed = 1) {
  const roll = dice(seed);
  const lumps = [[0, 0.3, 0, 0.62], [-0.3, 0.2, 0.08, 0.46], [0.3, 0.2, 0.04, 0.48], [0.05, 0.18, 0.28, 0.44], [-0.05, 0.2, -0.26, 0.44]];
  for (const [x, y, z, s] of lumps) {
    p.box('leaf', add(at, mul([x, y, z], size)), [s * size, s * size * 0.9, s * size], { bev: s * size * 0.27, rot: [roll() * 30 - 15, roll() * 90, roll() * 30 - 15] });
  }
}

// A ball of smoke about `size` wide round the joint's origin, darker below. Scale the joint (s) to show it.
export function addPuff(p, size = 1, dark = 'smoke', light = 'smokeLight') {
  for (const [mat, x, y, z, w] of [[dark, 0, -0.06, 0, 0.62], [dark, 0.26, -0.1, 0.1, 0.42], [dark, -0.26, -0.08, -0.06, 0.44], [light, -0.06, 0.16, 0.06, 0.48], [light, 0.18, 0.12, -0.14, 0.36]]) {
    p.box(mat, mul([x, y, z], size), [w * size, w * size, w * size], { bev: w * size * 0.28, line: false, rot: [x * 90, z * 200, 20] });
  }
}
// Life of a puff born at t = at: { rise: 0..1, s: size, 0 before and after }. In a looping clip pass (t + phase) % 1 and at = 0.
export function puff(t, at, life) {
  const k = (t - at) / life;
  return k <= 0 || k >= 1 ? { rise: 0, s: 0 } : { rise: 1 - (1 - k) ** 2, s: Math.min(1, k * 5) * (1 - k) ** 0.6 };
}
// What a shot at t = at leaves of a recoil: 1 at the shot, then back to 0 within `len`.
export const kick = (t, at, len) => (t < at - 1e-6 || t >= at + len ? 0 : (1 - (t - at) / len) ** 2);

// Pose of a piece thrown from `from` at t = at that lands on `to` at t = land, `up` over the straight line between them, and stays there turned
// `lie` (degrees), after `spin` more on the way. hop: height of a small bounce where it lands. Hidden until it flies.
export function thrown(t, { at, land, from, to, up, spin = [0, 0, 0], lie = [0, 0, 0], hop = 0, s = 1 }) {
  const share = (a, b) => Math.min(1, Math.max(0, (t - a) / (b - a))), arc = k => 4 * k * (1 - k), k = share(at, land);
  return { move: add(lerp(from, to, k), [0, up * arc(k) + hop * arc(share(land, land + 0.1)), 0]), turn: add(lie, mul(spin, 1 - k)), s: t < at - 1e-6 ? 0 : s };
}

// The joints of a structure that some clip moves. joint(id, parent, t, { s, q }) adds one to the mech at t (relative to its parent), turned q,
// and returns its part; `rest` keeps the rest places for `animate`. s only for joints that change size: 0 for fire, smoke and wreckage,
// hidden until they show.
export function movingJoints(mech) {
  const rest = {};
  return { rest, joint(id, parent, t = [0, 0, 0], { s, q } = {}) {
    mech.node(id, parent, t);
    rest[id] = { t, ...(q && { q }), ...(s !== undefined && { s }) };
    return mech.part(id);
  } };
}

// Clips and solve of a structure, for mech.write. joints: the `rest` of movingJoints. A clip's pose(t) returns
// { id: { move: [x, y, z], turn: degrees [x, y, z], s } }, relative to rest; what it leaves out stays at rest.
export const animate = (joints, clips) => ({ clips, solve: pose => Object.fromEntries(Object.entries(joints).map(([id, rest]) => {
  const { move, turn, s = rest.s } = pose[id] || {}, q = rest.q || ID;
  return [id, { t: move ? add(rest.t, move) : rest.t, q: turn ? qmul(q, euler(turn)) : q, ...(rest.s !== undefined && { s: Math.max(s, 1e-4) }) }];
})) });

// Prints the lowest point and how deep the `groups` (see mech.report) sink into each other, per frame. model: what `animate` returned;
// fire: matches the joints of fire and smoke, which may go through anything.
export function checkStructure(mech, { clips, solve }, fire, groups) {
  // `report` takes joints with a size for flames: drop the size of the solid ones while they show.
  const solid = pose => Object.fromEntries(Object.entries(solve(pose)).map(([id, { s, ...o }]) => [id, s === undefined || (s > 0.5 && !fire.test(id)) ? o : { ...o, s }]));
  mech.report({ clips, solve: solid, groups });
}
