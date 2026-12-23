// Builds the low-poly 3D model of the Mini Torreta ("Mini Robô Onça Tanque"): cute rounded kawaii pet tank
// matching Onça Atômica's golden-amber palette and approved concept art (assets/models/mini-torreta-concept.png).
// Usage: node tools/models/build-mini-torreta-model.mjs [--check]
// Outputs:
//   - assets/models/mini-torreta.glb          (glTF 2.0: rigid node rig, clips idle / walking / attack / death)
//   - assets/models/mini-torreta-viewer.html  (viewer.html with the model embedded; opens straight from disk)
//
// About 2.95 units tall, treads resting cleanly on y = 0. "L" is the pet's left (+X).

import {
  add, sub, smooth, euler, flat, mirror,
  addFlash, addExplosion, burst, blasts, track, createMech, ID, SIDES,
} from './mech-kit.mjs';

const NAME = 'mini-torreta';
const MATERIALS = {
  armor:      { color: 0xfcae14 },
  armorLight: { color: 0xffd45c },
  armorDark:  { color: 0xd98c1a },
  spot:       { color: 0x8c4c14 },
  nose:       { color: 0x4d2a12 },
  tread:      { color: 0x3b3533 },
  treadLight: { color: 0x5c5350 },
  treadDark:  { color: 0x221f1e },
  wheel:      { color: 0x524a47 },
  gunMetal:   { color: 0x3a3636 },
  gunLight:   { color: 0x615a58 },
  gunDark:    { color: 0x221f1f },
  eyeDark:    { color: 0x16681e, emissive: 0x0b3a10 },
  eye:        { color: 0x2cc838, emissive: 0x168a22 },
  eyeSpark:   { color: 0xe8ffe0, emissive: 0xc8ffb8 },
  glow:       { color: 0x35c81c, emissive: 0x22a010 },
  glowHot:    { color: 0xc4ff62, emissive: 0x9cf040 },
  outline:    { color: 0x121011, unlit: true },
};

const mech = createMech({
  name: NAME,
  title: 'Mini Torreta',
  materials: MATERIALS,
  edges: {
    armor: ['armorLight', 'armorDark'],
    tread: ['treadLight', 'treadDark'],
    gunMetal: ['gunLight', 'gunDark'],
  },
  outline: 0.03,
});
const { node, part } = mech;

// ---------------------------------------------------------------------------
// Rig. Joint positions are in model space at rest.
// ---------------------------------------------------------------------------
const CHASSIS = [0, 0.45, 0];
const TURRET  = [0, 1.0, 0.02];
const ANTENNA = [0, 2.02, -0.92];
const GUN_POS = s => [s * 1.24, 1.38, 0.16];
const EAR_POS = s => [s * 0.68, 2.2, 0.05];
const BOOM_AT = [[0.2, 1.65, 0.72], [-0.85, 1.72, 0.05], [0.1, 1.62, -0.68]];

node(NAME, null);
node('chassis', NAME, CHASSIS);
node('turret', 'chassis', sub(TURRET, CHASSIS));
node('antenna', 'turret', sub(ANTENNA, TURRET));
for (const [k, s] of SIDES) {
  node('ear' + k, 'turret', sub(EAR_POS(s), TURRET));
  node('gun' + k, 'turret', sub(GUN_POS(s), TURRET));
  node('flash' + k, 'gun' + k, [0, 0, 0.66]);
}
BOOM_AT.forEach((p, i) => node('boom' + i, 'turret', sub(p, TURRET)));

// ---------------------------------------------------------------------------
// Helper for rounded convex 2D profiles (counter-clockwise in XY or ZY).
// ---------------------------------------------------------------------------
function roundedRect(cx, cy, hw, hh, n = 12) {
  const pts = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const c = Math.cos(a), s = Math.sin(a);
    // Superellipse exponent 0.68 -> soft plump kawaii rounded shape
    const px = Math.sign(c) * Math.pow(Math.abs(c), 0.68) * hw;
    const py = Math.sign(s) * Math.pow(Math.abs(s), 0.68) * hh;
    pts.push([cx + px, cy + py]);
  }
  return pts;
}

function ellipse(cx, cy, rx, ry, n = 12) {
  return Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2;
    return [cx + Math.cos(a) * rx, cy + Math.sin(a) * ry];
  });
}

// ---------------------------------------------------------------------------
// Geometry
// ---------------------------------------------------------------------------
function buildChassis() {
  const p = part('chassis', CHASSIS);

  // Cute chunky golden belly / lower hull connecting the two treads
  p.slab('armor', 'z', roundedRect(0, 0.62, 0.66, 0.34, 12), -0.78, 0.78, { bev: 0.08 });
  // Small dark turret ring collar connecting chassis to turret
  p.tube('gunDark', [0, 0.96, 0.02], 0.56, 0.14, 'y', { sides: 12 });

  // Left and right rounded tank treads (pill shape along Z, resting flat on y = 0.0)
  const pill = [
    [-0.62, 0.0], [0.62, 0.0],
    [0.82, 0.04], [0.97, 0.16], [1.05, 0.32], [1.07, 0.45],
    [1.05, 0.58], [0.97, 0.74], [0.82, 0.86], [0.62, 0.9],
    [-0.62, 0.9],
    [-0.82, 0.86], [-0.97, 0.74], [-1.05, 0.58], [-1.07, 0.45],
    [-1.05, 0.32], [-0.97, 0.16], [-0.82, 0.04],
  ];
  for (const [, s] of SIDES) {
    const xIn = s * 0.66, xOut = s * 1.18, xMid = (xIn + xOut) / 2;
    p.slab('tread', 'x', pill, xIn, xOut, { bev: 0.045 });

    // Subtle tread bar ribs along top and front/back
    for (const z of [-0.46, -0.15, 0.15, 0.46]) {
      p.box('treadDark', [xMid, 0.905, z], [0.46, 0.03, 0.1], { ...flat });
    }

    // 3 simple cute round wheels visible on the outer side of each tread
    const xFace = xOut + s * 0.008;
    for (const z of [-0.56, 0, 0.56]) {
      p.tube('treadDark', [xFace, 0.45, z], 0.29, 0.06, 'x', { sides: 12, line: false });
      p.tube('wheel', [xFace + s * 0.025, 0.45, z], 0.22, 0.05, 'x', { sides: 10, line: false });
      p.tube('treadDark', [xFace + s * 0.042, 0.45, z], 0.11, 0.04, 'x', { sides: 8, line: false });
      p.tube('wheel', [xFace + s * 0.055, 0.45, z], 0.055, 0.03, 'x', { sides: 8, line: false });
    }
  }
}

function buildTurret() {
  const p = part('turret', TURRET);

  // Main chubby kawaii jaguar-cat head (layered soft convex rounded slabs so it reads plump from every angle)
  p.slab('armor', 'z', roundedRect(0, 1.56, 1.04, 0.72, 16), -0.64, 0.72, { bev: 0.24 });
  p.slab('armor', 'z', roundedRect(0, 1.55, 1.12, 0.62, 16), -0.44, 0.54, { bev: 0.22, line: false });

  // Soft rounded rear body hump behind the head (gives the cute chunky pet-tank silhouette from side/back)
  p.slab('armor', 'x', roundedRect(-0.56, 1.54, 0.58, 0.58, 14), -0.82, 0.82, { bev: 0.2 });

  // Cute round collar / side cheek seam trim (subtle, clean)
  for (const [, s] of SIDES) {
    p.tube('armorDark', [s * 0.94, 1.38, 0.16], 0.29, 0.18, 'x', { sides: 10 });
  }

  // ---- Face on front (+Z = 0.72 + bevel → proud surface around z = 0.96)
  // Actually slab z from -0.64 to 0.72 with bev 0.24 has front flat face at z = 0.72!
  const zFace = 0.73;

  // Big round friendly glowing emerald-green eyes
  for (const [, s] of SIDES) {
    const ex = s * 0.44, ey = 1.52;
    p.tube('outline', [ex, ey, zFace], 0.24, 0.025, 'z', { sides: 14, line: false });
    p.tube('eyeDark', [ex, ey, zFace + 0.012], 0.205, 0.025, 'z', { sides: 14, line: false });
    p.tube('eye', [ex, ey, zFace + 0.022], 0.18, 0.025, 'z', { sides: 14, line: false });
    // Cute big upper sparkle + tiny lower sparkle
    p.tube('eyeSpark', [ex - 0.055, ey + 0.065, zFace + 0.036], 0.068, 0.02, 'z', { sides: 10, line: false });
    p.tube('eyeSpark', [ex + 0.065, ey - 0.055, zFace + 0.036], 0.035, 0.02, 'z', { sides: 8, line: false });
  }

  // Tiny cute dark-brown triangular nose at center
  p.slab('nose', 'z', [[-0.085, 1.4], [0.085, 1.4], [0, 1.3]], zFace, zFace + 0.035, { bev: 0.015, line: false });

  // Two cute tiny crisp whisker marks on each cheek
  for (const [, s] of SIDES) {
    p.box('outline', [s * 0.78, 1.36, zFace + 0.01], [0.22, 0.032, 0.02], { ...flat, rot: [0, 0, s * 10] });
    p.box('outline', [s * 0.76, 1.26, zFace + 0.01], [0.2, 0.032, 0.02], { ...flat, rot: [0, 0, s * -12] });
  }

  // Cute simple dark-brown jaguar spots on the forehead (front & top)
  const spotsFront = [
    [0, 1.98, 0.09, 0.065],
    [-0.24, 1.9, 0.075, 0.052],
    [0.24, 1.9, 0.075, 0.052],
    [-0.13, 1.78, 0.06, 0.042],
    [0.13, 1.78, 0.06, 0.042],
  ];
  for (const [sx, sy, rx, ry] of spotsFront) {
    p.slab('spot', 'z', ellipse(sx, sy, rx, ry, 8), zFace - 0.01, zFace + 0.022, { ...flat });
  }

  // Cute simple jaguar spots on the top of the head/body
  const spotsTop = [
    [0, 2.28, 0.05, 0.11, 0.08],
    [-0.3, 2.26, -0.18, 0.085, 0.07],
    [0.3, 2.26, -0.18, 0.085, 0.07],
    [0, 2.13, -0.62, 0.1, 0.08],
  ];
  for (const [sx, sy, sz, rx, rz] of spotsTop) {
    p.tube('spot', [sx, sy, sz], (rx + rz) / 2, 0.03, 'y', { sides: 8, line: false });
  }

  // Cute simple jaguar spots on both sides/cheeks
  for (const [, s] of SIDES) {
    p.tube('spot', [s * 1.12, 1.72, -0.15], 0.085, 0.04, 'x', { sides: 8, line: false });
    p.tube('spot', [s * 1.08, 1.56, -0.45], 0.075, 0.04, 'x', { sides: 8, line: false });
    p.tube('spot', [s * 0.92, 1.85, -0.68], 0.07, 0.04, 'x', { sides: 8, line: false });
  }

  // Soft rounded rear tail-bump/badge on back
  p.slab('armorLight', 'z', roundedRect(0, 1.54, 0.42, 0.34, 10), -1.16, -1.0, { bev: 0.06, line: false });
  p.tube('glow', [0, 1.54, -1.16], 0.1, 0.04, 'z', { sides: 8, line: false });
}

function buildEars() {
  for (const [k, s] of SIDES) {
    const p = part('ear' + k, EAR_POS(s));
    const earShape = mirror([[0.36, 2.02], [0.92, 2.0], [0.84, 2.52], [0.68, 2.66], [0.46, 2.48]], s);
    p.slab('armor', 'z', earShape, -0.1, 0.24, { bev: 0.06 });
    const inner = mirror([[0.48, 2.1], [0.8, 2.09], [0.74, 2.43], [0.66, 2.52], [0.54, 2.41]], s);
    p.slab('spot', 'z', inner, 0.21, 0.26, { ...flat });
  }
}

function buildAntenna() {
  const p = part('antenna', ANTENNA);
  p.pipe('armorDark', ANTENNA, [0, 2.58, -1.14], 0.055, 0.032, { sides: 8 });
  p.box('armor', [0, 2.64, -1.16], [0.16, 0.16, 0.16], { bev: 0.055 });
  p.tube('armorLight', [0, 2.68, -1.16], 0.05, 0.04, 'y', { sides: 8, line: false });
}

function buildGuns() {
  for (const [k, s] of SIDES) {
    const at = GUN_POS(s);
    const p = part('gun' + k, at);
    // Cute stubby rounded golden plasma blaster sleeve
    p.tube('armor', [at[0], at[1], at[2] + 0.08], 0.24, 0.56, 'z', { sides: 12 });
    p.box('armorLight', [at[0] + s * 0.12, at[1] + 0.02, at[2] + 0.06], [0.08, 0.12, 0.34], { bev: 0.02, line: false });
    // Dark gunmetal muzzle ring + glowing green tip
    p.tube('gunMetal', [at[0], at[1], at[2] + 0.38], 0.225, 0.18, 'z', { sides: 12 });
    p.tube('gunDark', [at[0], at[1], at[2] + 0.48], 0.16, 0.06, 'z', { sides: 12, line: false });
    p.tube('glow', [at[0], at[1], at[2] + 0.5], 0.12, 0.05, 'z', { sides: 10, line: false });
    p.tube('glowHot', [at[0], at[1], at[2] + 0.525], 0.065, 0.025, 'z', { sides: 8, line: false });

    addFlash(part('flash' + k), 0.72);
  }
}

buildChassis();
buildTurret();
buildEars();
buildAntenna();
buildGuns();
BOOM_AT.forEach((_, i) => addExplosion(part('boom' + i), 0.85));

// ---------------------------------------------------------------------------
// Animation clips: idle, walking, attack, death
// ---------------------------------------------------------------------------
function pose(o = {}) {
  const out = {
    chassis: { t: add(CHASSIS, o.chassisT || [0, 0, 0]), q: o.chassisQ || ID },
    turret:  { t: add(sub(TURRET, CHASSIS), o.turretT || [0, 0, 0]), q: o.turretQ || ID },
    antenna: { q: o.antennaQ || ID },
  };
  for (const [k, s] of SIDES) {
    out['ear' + k]   = { q: o['ear' + k] || ID };
    out['gun' + k]   = { t: add(sub(GUN_POS(s), TURRET), o['gunT' + k] || [0, 0, 0]), q: o['gunQ' + k] || ID };
    out['flash' + k] = { s: Math.max(o['flash' + k] || 0, 1e-4) };
  }
  BOOM_AT.forEach((_, i) => { out['boom' + i] = { s: Math.max(o.booms?.[i] || 0, 1e-4) }; });
  return out;
}

function idle(u) {
  const a = u * Math.PI * 2;
  const bob = Math.sin(a) * 0.035;
  const wiggle = Math.sin(a * 2) * 3.5;
  return pose({
    turretT: [0, bob, 0],
    turretQ: euler([Math.sin(a) * 1.8, Math.sin(a) * 2.5, 0]),
    antennaQ: euler([Math.sin(a - 0.5) * 6, 0, Math.cos(a) * 4]),
    earL: euler([0, 0, wiggle]),
    earR: euler([0, 0, -wiggle]),
  });
}

function walking(u) {
  const a = u * Math.PI * 2;
  const hop = Math.abs(Math.sin(a * 2)) * 0.055;
  const roll = Math.sin(a) * 4.5;
  const pitch = Math.sin(a * 2) * 3.2;
  return pose({
    chassisT: [0, hop * 0.4, 0],
    chassisQ: euler([pitch * 0.5, 0, roll * 0.5]),
    turretT: [0, hop * 0.6, 0],
    turretQ: euler([pitch, Math.sin(a) * 3.5, roll]),
    antennaQ: euler([-14 + Math.sin(a * 2) * 10, 0, -roll * 2.2]),
    earL: euler([-6, 0, Math.sin(a * 2) * 5]),
    earR: euler([-6, 0, -Math.sin(a * 2) * 5]),
  });
}

function attack(u) {
  // Twin blasters fire right at u = 0.5 with a cute recoil hop!
  const aim = smooth(track(u, [[0, 0], [0.35, 1], [0.65, 1], [1, 0]]));
  const kickL = burst(u, 0.5, 12);
  const flash = Math.max(0, 1 - Math.abs(u - 0.5) / 0.14);
  const recoil = kickL * 0.24;
  return pose({
    turretT: [0, -kickL * 0.04, -recoil * 0.45],
    turretQ: euler([-recoil * 26 + aim * -4, 0, 0]),
    antennaQ: euler([recoil * 36, 0, 0]),
    gunTL: [0, 0, -recoil],
    gunTR: [0, 0, -recoil],
    gunQL: euler([-aim * 3, 0, 0]),
    gunQR: euler([-aim * 3, 0, 0]),
    flashL: flash * 1.1,
    flashR: flash * 1.1,
    earL: euler([-aim * 6, 0, recoil * 14]),
    earR: euler([-aim * 6, 0, -recoil * 14]),
  });
}

function death(u) {
  const drop = smooth(track(u, [[0, 0], [0.22, -0.18], [0.55, 0.12], [0.8, 0.02], [1, 0]]));
  const tilt = smooth(track(u, [[0, 0], [0.3, 0.25], [0.75, 1], [1, 1]]));
  return pose({
    chassisQ: euler([tilt * 4, 0, tilt * 8]),
    turretT: [0, -drop * 0.06, -tilt * 0.08],
    turretQ: euler([tilt * 24, tilt * -14, tilt * 12]),
    antennaQ: euler([tilt * 48, 0, tilt * -28]),
    gunQL: euler([tilt * 28, 0, 0]),
    gunQR: euler([tilt * 22, 0, 0]),
    earL: euler([tilt * 18, 0, tilt * 18]),
    earR: euler([tilt * 18, 0, -tilt * 18]),
    booms: blasts(u),
  });
}

const CLIPS = {
  idle:    { time: 2.0, frames: 25, pose: idle },
  walking: { time: 0.9, frames: 19, pose: walking },
  attack:  { time: 0.8, frames: 21, pose: attack },
  death:   { time: 1.2, frames: 25, pose: death },
};

const solve = p => p;
mech.write({ clips: CLIPS, solve });
if (process.argv.includes('--check')) {
  mech.report({
    clips: CLIPS,
    solve,
    groups: {
      guns: [['gunL', 'gunR'], ['chassis']],
      turret: [['turret', 'earL', 'earR'], ['chassis']],
    },
  });
}
