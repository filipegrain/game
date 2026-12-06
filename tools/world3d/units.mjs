// Enemy, boss and creep models: the Redhide horde (olive orcs and goblins in red), its five bosses, and the Keep's
// blue footmen and archers. Every unit is a rigged figure (tools/hero3d/rig.mjs skeleton) with three key poses
// (idle, wind, strike); the tags (idle, walk, attack, death) are built from them, so a new unit is mostly its look.
import { sphere, ellipsoid, roundCone, capsule, chain, mirror, arc, hex, lerp3, apply, cross, IDENT } from '../hero3d/sdf.mjs';
import { skeleton, keys } from '../hero3d/rig.mjs';
import { model, scaled, box, cyl, U, cut, smin, bumpy, mix, tint, planks, flat, glow, vnoise3, hash, norm, add, sub, mul, dot } from './lib.mjs';

export const C = {
  blue: hex('#2f5fb0'), blueDark: hex('#1f3f78'), white: hex('#e8e4d8'), gold: hex('#d4a640'), steel: hex('#b9c0c9'),
  iron: hex('#5a5f68'), chain: hex('#8a9099'), leather: hex('#5b3a24'), leatherDark: hex('#3b2618'), wood: hex('#6b4528'),
  woodLight: hex('#8a6038'), skin: hex('#d6a07c'), axeEdge: hex('#dfe4ea'),
  orc: hex('#6e7c3a'), orcDark: hex('#4f5a29'), gob: hex('#8a9a44'), ogre: hex('#757b58'), red: hex('#a3271f'),
  redDark: hex('#6e1a15'), rust: hex('#6f5446'), bone: hex('#e2d6b8'), rag: hex('#7a6448'), hair: hex('#1d1a17'),
  eyeOrc: hex('#ffcc33'), purple: hex('#6a3a9a'), purpleDark: hex('#43245f'), spirit: hex('#d9a8ff'), orange: hex('#d9822b'),
  spark: hex('#ffe08a'), brass: hex('#c9a04a'), black: hex('#141110'), bark: hex('#5a4030'),
  stone: hex('#8d9196'), stoneDark: hex('#5b6066'), moss: hex('#5f7a3a'), rune: hex('#7cf2ff'),
};
const lerp = (a, b, t) => a + (b - a) * t;

// ------------------------------------------------------------------ shape helpers
// a local frame at o: u along dir, v toward `side`, w the normal
export function frame(o, dir, side) {
  const u = norm(dir), w = norm(cross(u, side)), v = cross(w, u);
  return (x, y, z) => { const p = [x - o[0], y - o[1], z - o[2]]; return [dot(p, u), dot(p, v), dot(p, w)]; };
}
// a flat 2D shape d2(u, v) in a frame, extruded ±t(u, v)
export function slab(L, d2, t) {
  return (x, y, z) => {
    const [u, v, w] = L(x, y, z), d = d2(u, v), wv = Math.abs(w) - (typeof t === 'function' ? t(u, v) : t);
    return Math.min(Math.max(d, wv), 0) + Math.hypot(Math.max(d, 0), Math.max(wv, 0));
  };
}
export const box2 = (u, v, cu, cv, hu, hv) => { const a = Math.abs(u - cu) - hu, b = Math.abs(v - cv) - hv; return Math.min(Math.max(a, b), 0) + Math.hypot(Math.max(a, 0), Math.max(b, 0)); };
export const circ2 = (u, v, cu, cv, r) => Math.hypot(u - cu, v - cv) - r;
const ring = (c, r, t, h) => (x, y, z) => Math.max(Math.abs(Math.hypot(x - c[0], z - c[2]) - r) - t, Math.abs(y - c[1]) - h);

export function figure(rest, pose, build) {
  const sk = skeleton(rest, pose), G = { root: [], pelvis: [], chest: [], head: [] };
  build(sk, G, pose.x || {});
  return model(sk.rootM, [[IDENT, G.root], [sk.pelvis, G.pelvis], [sk.chest, G.chest], [sk.head, G.head]]);
}
export function legs(sk, G, { r = [0.075, 0.058, 0.048], pants, boot, bootFrom = 0.55, bootR = [0.058, 0.05], toe = 0.12 }) {
  for (const s of [sk.L, sk.R]) {
    G.root.push({ f: chain([s.hip, s.knee, s.foot], r), color: pants });
    G.root.push({ f: roundCone(lerp3(s.knee, s.foot, bootFrom), s.foot, bootR[0], bootR[1]), color: boot });
    G.root.push({ f: roundCone(add(s.foot, [0, -0.025, -0.02]), add(s.foot, [0, -0.035, toe]), bootR[1] * 0.95, bootR[1] * 0.75), color: boot });
  }
}
export function arms(sk, G, { r = [0.048, 0.04, 0.034], sleeve, cuff = 0, skin, hand = 0.038, glove }) {
  for (const s of [sk.L, sk.R]) {
    G.root.push({ f: roundCone(s.sh, s.elbow, r[0], r[1]), color: sleeve || skin });
    const m = lerp3(s.elbow, s.hand, cuff), rm = lerp(r[1], r[2], cuff);
    if (cuff > 0) G.root.push({ f: roundCone(s.elbow, m, r[1], rm), color: sleeve });
    if (cuff < 1) G.root.push({ f: roundCone(m, s.hand, rm, r[2]), color: skin });
    G.root.push({ f: sphere(s.hand, hand), color: glove || skin });
  }
}
// face colouring for a head sphere at c (radius r): two eyes on the front, everything else `rest(q)`
export const face = (c, r, eye, rest) => (q) => {
  const dx = q[0] - c[0], dy = q[1] - c[1], dz = q[2] - c[2];
  if (dz > r * 0.55 && dy > -r * 0.02 && dy < r * 0.2 && Math.abs(dx) > r * 0.17 && Math.abs(dx) < r * 0.52) return { rgb: eye };
  return rest(q, dx, dy, dz);
};
// a blade in the hand: grip back `back`, a flat blade along dir with its broad face across `side`
export function blade(G, grip, dir, side, { len = 0.75, w0 = 0.035, w1 = 0.035, tip = 0.12, back = 0.12, guard = 0.09, metal = C.steel, edge = C.axeEdge, hilt = C.leather, t = 0.012 }) {
  const d = norm(dir), L = frame(grip, d, side);
  G.root.push({ f: capsule(add(grip, mul(d, -back)), add(grip, mul(d, 0.05)), 0.022), color: flat(hilt) });
  if (guard) G.root.push({ f: slab(L, (u, v) => box2(u, v, 0.07, 0, 0.018, guard), 0.025), color: flat(C.iron, 0.4) });
  const d2 = (u, v) => {
    const k = (u - 0.08) / len, hw = lerp(w0, w1, Math.min(1, Math.max(0, k)));
    return Math.max(box2(u, v, 0.08 + len / 2, 0, len / 2, hw), (u - (0.08 + len - tip)) * 0.7 + Math.abs(v) - hw * 0.4);
  };
  G.root.push({ f: slab(L, d2, (u, v) => t * (1 - 0.5 * Math.abs(v) / Math.max(w0, w1))), color: (q) => {
    const [, v] = L(...q);
    return { rgb: Math.abs(v) > Math.max(w0, w1) * 0.7 ? edge : metal, spec: 0.7 };
  } });
}
// a bow through the grip: axis up the limbs, belly toward `out`; drawn to `nock` when given
export function bow(G, grip, ax, out, { len = 0.62, nock = null, color = C.wood, arrow = false }) {
  ax = norm(ax); out = norm(out);
  const at = (t) => add(add(grip, mul(ax, len * t)), mul(out, -0.12 * t * t + (nock ? 0.05 : 0)));
  G.root.push({ f: arc(at, 8, (t) => 0.024 - 0.012 * Math.abs(t)), color: flat(color) });
  const top = at(1), bot = at(-1), n = nock || lerp3(top, bot, 0.5);
  G.root.push({ f: capsule(top, n, 0.005), color: flat(C.white) }, { f: capsule(n, bot, 0.005), color: flat(C.white) });
  if (arrow && nock) {
    const dd = norm(sub(grip, nock)), tipP = add(nock, mul(dd, 0.75));
    G.root.push({ f: capsule(nock, tipP, 0.008), color: flat(C.woodLight) }, { f: roundCone(tipP, add(tipP, mul(dd, 0.06)), 0.018, 0.002), color: flat(C.steel, 0.6) });
  }
}
function shieldRound(G, c, n, r, paint) {
  const L = frame(c, n, Math.abs(n[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0]);
  G.root.push({ f: (x, y, z) => { const [u, v, w] = L(x, y, z), a = Math.hypot(v, w) - r, b = Math.abs(u) - 0.025; return Math.min(Math.max(a, b), 0) + Math.hypot(Math.max(a, 0), Math.max(b, 0)) - 0.01; },
    color: (q) => { const [, v, w] = L(...q), rr = Math.hypot(v, w) / r; return rr > 0.88 ? { rgb: C.iron, spec: 0.4 } : { rgb: paint(v / r, w / r) }; } });
  G.root.push({ f: sphere(add(c, mul(norm(n), 0.03)), r * 0.2), color: flat(C.iron, 0.6) });
}
function shieldKite(G, c, n, paint) {
  const L = frame(c, n, [0, 1, 0]);
  const d2 = (v, w) => Math.max(v - 0.24, Math.hypot(w + 0.22, v - 0.08) - 0.44, Math.hypot(w - 0.22, v - 0.08) - 0.44);
  G.root.push({ f: (x, y, z) => { const [u, v, w] = L(x, y, z), a = d2(v, w), b = Math.abs(u) - 0.02 + 0.03 * (w * w + v * v); return Math.min(Math.max(a, b), 0) + Math.hypot(Math.max(a, 0), Math.max(b, 0)) - 0.008; },
    color: (q) => { const [, v, w] = L(...q); return d2(v, w) > -0.035 ? { rgb: C.steel, spec: 0.5 } : { rgb: paint(v, w) }; } });
}

// ------------------------------------------------------------------ poses and tags
const BONES = ['root', 'pelvis', 'chest', 'head'];
const ZERO_BONE = { pitch: 0, yaw: 0, roll: 0, off: [0, 0, 0], lift: [0, 0, 0], pivot: [0, 0, 0] };
// a pose with every field filled from the rest pose, so any two poses blend field by field
function full(p, R) {
  const o = { x: { ...(p.x || {}) } };
  for (const b of BONES) o[b] = { ...ZERO_BONE, ...(p[b] || {}) };
  o.footL = p.footL || R.feet[0]; o.footR = p.footR || R.feet[1];
  o.handL = p.handL || R.hands[0]; o.handR = p.handR || R.hands[1];
  o.elbowL = p.elbowL || [0.7, -0.2, -0.7]; o.elbowR = p.elbowR || [-0.7, -0.2, -0.7];
  return o;
}
function mixVal(a, b, t) {
  if (typeof a === 'number' && typeof b === 'number') return a + (b - a) * t;
  if (Array.isArray(a) && Array.isArray(b)) return a.map((v, i) => v + (b[i] - v) * t);
  if (a && b && typeof a === 'object') {
    const o = {};
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) o[k] = !(k in a) ? b[k] : !(k in b) ? a[k] : mixVal(a[k], b[k], t);
    return o;
  }
  return t < 0.5 ? a : b;
}
const smooth = (t) => t * t * (3 - 2 * t);
// pose at t through [[t0, pose0], [t1, pose1], ...] (eased), every pose already `full`
function through(track, t) {
  if (t <= track[0][0]) return track[0][1];
  for (let i = 1; i < track.length; i++) if (t <= track[i][0]) {
    const [t0, a] = track[i - 1], [t1, b] = track[i];
    return mixVal(a, b, smooth((t - t0) / ((t1 - t0) || 1)));
  }
  return track[track.length - 1][1];
}

// frames per tag and ms per frame. The attack's strike lands on frame `hit` (UnitSprite plays it from the start of
// the swing, which is when the game deals the damage, so the strike frame comes early).
export const TAG_SPEC = { idle: { n: 1, ms: 200 }, walk: { n: 8, ms: 80 }, attack: { n: 6, ms: 70, hit: 2 }, death: { n: 7, ms: 90 } };

export function tagPoses(spec, tag) {
  const R = spec.rest, idle = full(spec.idle, R), n = TAG_SPEC[tag].n;
  return Array.from({ length: n }, (_, i) => {
    const t = n === 1 ? 0 : tag === 'walk' ? i / n : i / (n - 1);   // walk loops; the rest end on their last pose
    if (tag === 'idle') return idle;
    if (tag === 'walk') {
      const P = mixVal(idle, {}, 0), ph = 2 * Math.PI * t, sw = Math.sin(ph), s = spec.stride || 1;
      const foot = (f, a) => [f[0], f[1] + 0.1 * s * Math.max(0, Math.cos(a)), f[2] * 0.3 + 0.2 * s * Math.sin(a)];
      P.footL = foot(R.feet[0], ph); P.footR = foot(R.feet[1], ph + Math.PI);
      const bob = 0.035 * s * Math.cos(2 * ph) - 0.02 * s;
      P.pelvis = { ...P.pelvis, off: add(P.pelvis.off, [0, bob, 0]), yaw: P.pelvis.yaw + 0.12 * sw };
      P.chest = { ...P.chest, yaw: P.chest.yaw - 0.14 * sw };
      P.handL = add(P.handL, [0, 0.5 * bob, -0.08 * s * sw]); P.handR = add(P.handR, [0, 0.5 * bob, 0.08 * s * sw]);
      return P;
    }
    if (tag === 'attack') {
      const wind = full(spec.wind || spec.idle, R), strike = full(spec.strike, R);
      return through([[0, wind], [0.4, strike], [0.6, strike], [1, idle]], t);
    }
    // death: knees give, falls on the back; the last frames rest on the ground
    const knee = keys(t, [[0, 0], [0.35, 1], [0.6, 0.6]]), fall = keys(t, [[0.2, 0], [0.75, 1]]);
    const P = mixVal(idle, {}, 0);
    P.root = { ...P.root, pivot: [0, 0, -0.1], pitch: -1.45 * fall, lift: [0, 0.12 * fall, 0.5 * fall] };
    P.pelvis = { ...P.pelvis, off: add(P.pelvis.off, [0, -0.22 * knee, -0.05 * knee]), pitch: P.pelvis.pitch + 0.2 * knee };
    P.chest = { ...P.chest, pitch: P.chest.pitch * (1 - fall) - 0.2 * knee + 0.15 * fall };
    P.head = { ...P.head, pitch: -0.3 * knee, yaw: 0.4 * fall };
    P.footL = add(R.feet[0], [0, 0, 0.12 * knee]); P.footR = add(R.feet[1], [0, 0, 0.16 * knee]);
    P.handL = lerp3(P.handL, [0.5, 1.15, -0.1], fall); P.handR = lerp3(P.handR, [-0.5, 1.2, 0.05], fall);
    P.x = { ...P.x, dead: true };
    return P;
  });
}

// ------------------------------------------------------------------ humanoid base (1.8 m)
const BASE = {
  pelvisPivot: [0, 0.92, 0], chestPivot: [0, 1.02, 0], headPivot: [0, 1.42, 0.02],
  hips: [[0.09, 0.89, 0], [-0.09, 0.89, 0]], feet: [[0.12, 0.07, 0.04], [-0.12, 0.07, -0.04]],
  shoulders: [[0.19, 1.34, 0], [-0.19, 1.34, 0]], hands: [[0.27, 0.95, 0.12], [-0.27, 0.95, 0.12]], leg: [0.42, 0.42], arm: [0.28, 0.26],
};
const rest = (o) => ({ ...BASE, ...o });
const stance = { footL: [0.15, 0.07, 0.18], footR: [-0.14, 0.07, -0.15] };

// ------------------------------------------------------------------ allies
const mail = (q) => ({ rgb: ((Math.floor(q[1] * 90) + Math.floor(q[0] * 90 + q[2] * 90)) & 1) ? C.chain : tint(C.chain, 0.8), spec: 0.3 });
const soldier = {
  rest: BASE, k: 1, view: { bound: 1.0, top: 2.2 },
  idle: { handR: [-0.27, 1.0, 0.2], handL: [0.24, 1.12, 0.24], x: { wdir: [0.05, 0.25, 1], wside: [0, 1, 0] } },
  wind: { chest: { yaw: 0.35, pitch: 0.05 }, ...stance, handR: [-0.32, 1.45, -0.05], handL: [0.24, 1.15, 0.28], x: { wdir: [-0.2, 0.7, -0.6], wside: [0, 0.3, 1] } },
  strike: { chest: { yaw: -0.3, pitch: 0.12 }, ...stance, handR: [-0.08, 1.15, 0.5], handL: [0.26, 1.12, 0.2], x: { wdir: [0.15, -0.1, 1], wside: [0, 1, 0] } },
  build(sk, G, x) {
    legs(sk, G, { pants: flat(C.blueDark), boot: flat(C.leather), bootFrom: 0.45, bootR: [0.06, 0.052] });
    arms(sk, G, { sleeve: mail, cuff: 0.6, skin: flat(C.skin), glove: flat(C.leather) });
    G.pelvis.push({ f: roundCone([0, 0.98, 0], [0, 0.72, 0.01], 0.15, 0.19), color: (q) => ({ rgb: q[2] > 0.05 || q[2] < -0.08 ? (q[1] < 0.75 ? C.white : C.blue) : C.chain }) });
    G.pelvis.push({ f: ellipsoid([0, 0.96, 0], [0.165, 0.035, 0.125]), color: flat(C.leather) });
    G.chest.push({ f: ellipsoid([0, 1.2, 0.01], [0.19, 0.19, 0.13]), color: (q) => {
      const [x0, y, z] = q;
      if (Math.abs(z) < 0.06 && Math.abs(x0) > 0.12) return mail(q);
      if (z > 0 && Math.abs(y - 1.27 + Math.abs(x0) * 0.8) < 0.03) return { rgb: C.white };
      return { rgb: z > 0 ? C.blue : C.blueDark };
    } });
    G.chest.push({ f: mirror(ellipsoid([0.17, 1.33, 0], [0.08, 0.055, 0.08])), color: flat(C.steel, 0.6) });
    G.chest.push({ f: capsule([0, 1.34, 0], [0, 1.44, 0.02], 0.05), color: mail });
    const hc = [0, 1.54, 0.03];
    G.head.push({ f: sphere(hc, 0.092), color: face(hc, 0.092, C.black, () => ({ rgb: C.skin })) });
    G.head.push({ f: (px, py, pz) => Math.max(sphere([0, 1.56, 0.02], 0.112)(px, py, pz), 1.575 - py), color: flat(C.iron, 0.5) });
    G.head.push({ f: ring([0, 1.585, 0.02], 0.135, 0.035, 0.008), color: flat(C.iron, 0.5) });
    blade(G, sk.R.hand, x.wdir, x.wside, { len: 0.62, w0: 0.032, w1: 0.028 });
    shieldKite(G, add(sk.L.hand, [0.05, 0.02, 0.06]), norm([0.4, 0.05, 1]), (v, w) => (Math.abs(v - 0.02 + Math.abs(w) * 0.9) < 0.045 ? C.white : C.blue));
  },
};
const allyNock = [-0.04, 1.36, 0.06];
const allyArcher = {
  rest: BASE, k: 1, view: { bound: 1.0, top: 2.0 }, ranged: true,
  idle: { handL: [0.28, 1.0, 0.18], x: { draw: 0, bowAx: [0.15, 0.98, 0], bowOut: [1, -0.15, 0] } },
  wind: { chest: { yaw: 0.5 }, head: { yaw: -0.4 }, footL: [0.12, 0.07, 0.16], footR: [-0.14, 0.07, -0.12], handL: [0.3, 1.38, 0.45], handR: allyNock, x: { draw: 1, bowAx: [0.05, 0.97, 0.1], bowOut: [0.1, 0, 1] } },
  strike: { chest: { yaw: 0.5 }, head: { yaw: -0.4 }, footL: [0.12, 0.07, 0.16], footR: [-0.14, 0.07, -0.12], handL: [0.3, 1.38, 0.45], handR: [-0.12, 1.4, -0.04], x: { draw: 0, bowAx: [0.05, 0.97, 0.1], bowOut: [0.1, 0, 1] } },
  build(sk, G, x) {
    legs(sk, G, { pants: flat(C.leatherDark), boot: flat(C.leather), bootFrom: 0.4 });
    arms(sk, G, { sleeve: flat(C.woodLight), cuff: 0.3, skin: flat(C.leather), glove: flat(C.leather) });
    G.pelvis.push({ f: roundCone([0, 0.98, 0], [0, 0.74, 0.01], 0.15, 0.18), color: flat(C.leather) });
    G.chest.push({ f: ellipsoid([0, 1.2, 0.01], [0.18, 0.19, 0.12]), color: (q) => ({ rgb: Math.abs(q[0]) < 0.012 && q[2] > 0 ? C.leatherDark : C.woodLight }) });
    G.chest.push({ f: ellipsoid([0, 1.3, -0.04], [0.23, 0.1, 0.17]), color: flat(C.blue) });
    G.chest.push({ f: ellipsoid([0, 1.05, -0.12], [0.2, 0.28, 0.05]), color: flat(C.blueDark) });
    G.chest.push({ f: roundCone([0.1, 1.38, -0.15], [-0.08, 0.95, -0.13], 0.045, 0.05), color: flat(C.leather) });
    G.chest.push({ f: capsule([0.1, 1.38, -0.15], [0.13, 1.5, -0.16], 0.02), color: flat(C.white) });
    const hc = [0, 1.54, 0.03];
    G.head.push({ f: sphere(hc, 0.09), color: face(hc, 0.09, C.black, () => ({ rgb: C.skin })) });
    G.head.push({ f: cut(roundCone([0, 1.5, -0.04], [0, 1.6, -0.02], 0.12, 0.115), sphere([0, 1.53, 0.12], 0.1)), color: flat(C.blue) });
    G.head.push({ f: roundCone([0, 1.6, -0.08], [0, 1.52, -0.22], 0.06, 0.015), color: flat(C.blue) });
    const drawn = x.draw > 0.5;
    bow(G, sk.L.hand, x.bowAx, x.bowOut, { len: 0.72, nock: drawn ? sk.R.hand : null, arrow: drawn });
  },
};

// ------------------------------------------------------------------ the horde
const gruntRest = rest({ shoulders: [[0.22, 1.32, 0], [-0.22, 1.32, 0]], hips: [[0.1, 0.88, 0], [-0.1, 0.88, 0]], feet: [[0.15, 0.07, 0.06], [-0.15, 0.07, -0.06]] });
const grunt = {
  rest: gruntRest, k: 1, view: { bound: 1.0, top: 2.2 },
  idle: { chest: { pitch: 0.18 }, head: { pitch: -0.15 }, pelvis: { off: [0, -0.04, 0] }, handR: [-0.3, 0.92, 0.18], handL: [0.3, 1.05, 0.28], x: { wdir: [-0.1, -0.35, 0.95], wside: [0, 1, 0] } },
  wind: { chest: { pitch: 0.25, yaw: 0.3 }, head: { pitch: -0.2 }, pelvis: { off: [0, -0.05, 0] }, handR: [-0.22, 1.62, -0.02], handL: [0.3, 1.1, 0.32], ...stance, x: { wdir: [0.05, 0.6, -0.8], wside: [0, 0, 1] } },
  strike: { chest: { pitch: 0.4, yaw: -0.3 }, head: { pitch: -0.2 }, pelvis: { off: [0, -0.07, 0] }, handR: [-0.06, 1.0, 0.45], handL: [0.3, 1.05, 0.25], ...stance, x: { wdir: [0.1, -0.6, 0.8], wside: [0, 0.8, 0.6] } },
  build(sk, G, x) {
    legs(sk, G, { r: [0.088, 0.07, 0.056], pants: flat(C.leatherDark), boot: flat(C.rag), bootFrom: 0.55, bootR: [0.064, 0.058] });
    arms(sk, G, { r: [0.068, 0.058, 0.048], skin: flat(C.orc), hand: 0.05 });
    for (const s of [sk.L, sk.R]) G.root.push({ f: roundCone(lerp3(s.elbow, s.hand, 0.35), lerp3(s.elbow, s.hand, 0.9), 0.054, 0.05), color: flat(C.leather) });
    G.pelvis.push({ f: ellipsoid([0, 0.9, 0], [0.18, 0.09, 0.14]), color: flat(C.leatherDark) });
    G.pelvis.push({ f: ellipsoid([0, 0.96, 0], [0.19, 0.04, 0.15]), color: flat(C.leather) });
    G.pelvis.push({ f: box([0, 0.8, 0.14], [0.08, 0.13, 0.012], 0.01), color: flat(C.red) });
    G.chest.push({ f: smin(0.06, ellipsoid([0, 1.2, 0.02], [0.22, 0.2, 0.16]), ellipsoid([0, 1.06, 0.03], [0.17, 0.12, 0.13])), color: (q) => {
      const [x0, y, z] = q;
      if (z > 0.08 && Math.abs(x0) < 0.01) return { rgb: C.black };
      if (Math.abs((y * 11) % 1) < 0.08) return { rgb: C.redDark };
      return { rgb: z > 0.12 && Math.abs(x0) < 0.06 ? C.orc : C.red };
    } });
    G.chest.push({ f: ellipsoid([0.22, 1.37, 0], [0.12, 0.075, 0.12]), color: flat(C.rust, 0.3) });
    G.chest.push({ f: U(roundCone([0.25, 1.42, 0.03], [0.3, 1.55, 0.03], 0.025, 0.003), roundCone([0.25, 1.42, -0.05], [0.3, 1.54, -0.07], 0.025, 0.003)), color: flat(C.bone) });
    G.chest.push({ f: capsule([0, 1.32, 0.02], [0, 1.42, 0.05], 0.07), color: flat(C.orc) });
    orcHead(G, C.orc);
    G.head.push({ f: U(sphere([0, 1.6, 0.0], 0.05), roundCone([0, 1.63, -0.01], [0, 1.72, -0.1], 0.035, 0.01)), color: flat(C.hair) });
    blade(G, sk.R.hand, x.wdir, x.wside, { len: 0.5, w0: 0.06, w1: 0.1, tip: 0.04, metal: C.rust, edge: C.steel, guard: 0, t: 0.014 });
    shieldRound(G, add(sk.L.hand, [0.06, 0.03, 0.07]), norm([0.45, 0.1, 1]), 0.27, (v, w) => {
      const r = Math.hypot(v, w);
      return r < 0.45 && Math.abs(v) < 0.12 + 0.3 * Math.abs(w) ? C.bone : Math.abs(Math.floor(w * 5)) % 2 ? C.red : C.redDark;
    });
  },
};
function orcHead(G, skin, eye = C.eyeOrc) {
  const hc = [0, 1.5, 0.06];
  G.head.push({ f: sphere(hc, 0.1), color: face(hc, 0.1, eye, () => ({ rgb: skin })) });
  G.head.push({ f: ellipsoid([0, 1.45, 0.09], [0.1, 0.06, 0.085]), color: flat(skin) });
  G.head.push({ f: ellipsoid([0, 1.535, 0.13], [0.09, 0.024, 0.035]), color: flat(tint(skin, 0.72)) });
  G.head.push({ f: mirror(roundCone([0.045, 1.43, 0.15], [0.055, 1.5, 0.17], 0.014, 0.004)), color: flat(C.bone) });
  G.head.push({ f: mirror(roundCone([0.09, 1.51, 0.04], [0.18, 1.56, -0.01], 0.03, 0.005)), color: flat(skin) });
}

// goblins: big head, long ears, skinny limbs (built at 1.8 m and scaled down)
const GOB = rest({ headPivot: [0, 1.38, 0.04], shoulders: [[0.17, 1.3, 0], [-0.17, 1.3, 0]] });
function gobHead(G, skin, hood) {
  const hc = [0, 1.52, 0.08];
  G.head.push({ f: sphere(hc, 0.14), color: face(hc, 0.14, C.eyeOrc, () => ({ rgb: skin })) });
  G.head.push({ f: roundCone([0, 1.52, 0.2], [0, 1.47, 0.27], 0.035, 0.018), color: flat(skin) });
  G.head.push({ f: mirror(roundCone([0.12, 1.53, 0.05], [0.33, 1.6, -0.04], 0.045, 0.006)), color: flat(skin) });
  G.head.push({ f: ellipsoid([0, 1.43, 0.15], [0.09, 0.03, 0.06]), color: flat(tint(skin, 0.7)) });
  if (hood) G.head.push({ f: cut(roundCone([0, 1.55, 0.0], [0, 1.82, -0.18], 0.17, 0.02), sphere([0, 1.5, 0.2], 0.15)), color: flat(hood) });
}
const runner = {
  rest: GOB, k: 0.66, view: { bound: 0.8, top: 1.4 }, stride: 1.3,
  idle: { chest: { pitch: 0.35 }, head: { pitch: -0.3 }, pelvis: { off: [0, -0.08, 0] }, handL: [0.28, 0.98, 0.3], handR: [-0.28, 0.98, 0.3] },
  wind: { chest: { pitch: 0.3, yaw: 0.3 }, head: { pitch: -0.3 }, pelvis: { off: [0, -0.08, 0] }, handL: [0.28, 1.0, 0.3], handR: [-0.3, 1.2, -0.12], ...stance },
  strike: { chest: { pitch: 0.5, yaw: -0.3 }, head: { pitch: -0.4 }, pelvis: { off: [0, -0.1, 0.04] }, handL: [0.26, 1.0, 0.25], handR: [-0.1, 1.08, 0.5], ...stance },
  build(sk, G) {
    legs(sk, G, { r: [0.06, 0.045, 0.038], pants: flat(C.rag), boot: flat(C.gob), bootFrom: 0.85, bootR: [0.045, 0.045], toe: 0.16 });
    arms(sk, G, { r: [0.04, 0.035, 0.03], skin: flat(C.gob), hand: 0.042 });
    G.pelvis.push({ f: roundCone([0, 0.98, 0], [0, 0.76, 0], 0.13, 0.17), color: (q) => ({ rgb: q[1] < 0.79 && hash(Math.floor(Math.atan2(q[0], q[2]) * 4)) > 0.5 ? C.leatherDark : C.rag }) });
    G.chest.push({ f: ellipsoid([0, 1.17, 0.02], [0.15, 0.18, 0.11]), color: flat(C.rag) });
    G.chest.push({ f: ellipsoid([0, 1.33, 0.0], [0.19, 0.07, 0.15]), color: flat(C.red) });
    G.chest.push({ f: roundCone([0, 1.32, -0.1], [0.05, 1.05, -0.25], 0.06, 0.02), color: flat(C.red) });
    gobHead(G, C.gob, C.red);
    blade(G, sk.R.hand, [0, -0.2, 1], [0, 1, 0], { len: 0.3, w0: 0.03, w1: 0.02, guard: 0.04, metal: C.rust });
    blade(G, sk.L.hand, [0.1, -0.2, 1], [0, 1, 0], { len: 0.3, w0: 0.03, w1: 0.02, guard: 0.04, metal: C.rust });
  },
};
const gobNock = [-0.02, 1.32, 0.0];
const enemyArcher = {
  rest: GOB, k: 0.72, view: { bound: 0.8, top: 1.5 }, ranged: true,
  idle: { chest: { pitch: 0.25 }, head: { pitch: -0.2 }, pelvis: { off: [0, -0.06, 0] }, handL: [0.28, 1.0, 0.24], x: { draw: 0, bowAx: [0.15, 0.98, 0], bowOut: [1, -0.15, 0] } },
  wind: { chest: { pitch: 0.2, yaw: 0.5 }, head: { pitch: -0.2, yaw: -0.4 }, pelvis: { off: [0, -0.06, 0] }, footL: [0.12, 0.07, 0.18], footR: [-0.14, 0.07, -0.12], handL: [0.28, 1.32, 0.42], handR: gobNock, x: { draw: 1, bowAx: [0.05, 0.97, 0.1], bowOut: [0.1, 0, 1] } },
  strike: { chest: { pitch: 0.2, yaw: 0.5 }, head: { pitch: -0.2, yaw: -0.4 }, pelvis: { off: [0, -0.06, 0] }, footL: [0.12, 0.07, 0.18], footR: [-0.14, 0.07, -0.12], handL: [0.28, 1.32, 0.42], handR: [-0.12, 1.36, -0.08], x: { draw: 0, bowAx: [0.05, 0.97, 0.1], bowOut: [0.1, 0, 1] } },
  build(sk, G, x) {
    legs(sk, G, { r: [0.06, 0.045, 0.038], pants: flat(C.leatherDark), boot: flat(C.leather), bootFrom: 0.6, bootR: [0.046, 0.044], toe: 0.14 });
    arms(sk, G, { r: [0.04, 0.035, 0.03], sleeve: flat(C.rag), cuff: 0.2, skin: flat(C.gob), hand: 0.04 });
    G.pelvis.push({ f: roundCone([0, 0.98, 0], [0, 0.72, 0], 0.13, 0.19), color: flat(C.redDark) });
    G.chest.push({ f: ellipsoid([0, 1.17, 0.02], [0.15, 0.18, 0.11]), color: flat(C.leather) });
    G.chest.push({ f: ellipsoid([0, 1.1, -0.1], [0.2, 0.3, 0.06]), color: flat(C.red) });
    G.chest.push({ f: roundCone([0.08, 1.35, -0.14], [-0.08, 0.98, -0.12], 0.045, 0.05), color: flat(C.leatherDark) });
    G.chest.push({ f: capsule([0.08, 1.35, -0.14], [0.1, 1.47, -0.15], 0.02), color: flat(C.redDark) });
    gobHead(G, C.gob, C.red);
    const drawn = x.draw > 0.5;
    bow(G, sk.L.hand, x.bowAx, x.bowOut, { len: 0.46, nock: drawn ? sk.R.hand : null, arrow: drawn, color: C.bark });
  },
};
const sapper = {
  rest: GOB, k: 0.7, view: { bound: 0.8, top: 1.4 },
  idle: { chest: { pitch: 0.3 }, head: { pitch: -0.25 }, pelvis: { off: [0, -0.07, 0] }, handR: [-0.28, 1.0, 0.25], handL: [0.28, 0.98, 0.25] },
  wind: { chest: { pitch: 0.2, yaw: 0.3 }, head: { pitch: -0.25 }, pelvis: { off: [0, -0.07, 0.03] }, ...stance, handR: [-0.25, 1.5, -0.05], handL: [0.28, 1.0, 0.3] },
  strike: { chest: { pitch: 0.45, yaw: -0.3 }, head: { pitch: -0.3 }, pelvis: { off: [0, -0.09, 0.05] }, ...stance, handR: [-0.08, 1.1, 0.5], handL: [0.28, 1.0, 0.25] },
  build(sk, G) {
    legs(sk, G, { r: [0.06, 0.045, 0.038], pants: flat(C.rag), boot: flat(C.leather), bootFrom: 0.6, bootR: [0.046, 0.044] });
    arms(sk, G, { r: [0.042, 0.036, 0.031], sleeve: flat(C.orange), cuff: 0.3, skin: flat(C.gob), glove: flat(C.leather), hand: 0.042 });
    G.pelvis.push({ f: roundCone([0, 0.98, 0], [0, 0.76, 0], 0.13, 0.16), color: flat(C.rag) });
    G.chest.push({ f: ellipsoid([0, 1.17, 0.02], [0.16, 0.18, 0.12]), color: flat(C.orange) });
    G.chest.push({ f: box([0, 1.08, 0.12], [0.12, 0.22, 0.02], 0.02), color: flat(C.leather) });
    G.chest.push({ f: (px, py, pz) => { const r = 0.17 + 0.02 * Math.cos((py - 1.2) * 6); return Math.max(Math.hypot(px, pz + 0.26) - r, Math.abs(py - 1.2) - 0.22) - 0.01; },
      color: (q) => ({ rgb: Math.abs(Math.abs(q[1] - 1.2) - 0.14) < 0.022 ? C.iron : planks(Math.atan2(q[0], q[2] + 0.26) * 0.17, q[1], C.woodLight, { w: 0.06 }), spec: 0.1 }) });
    G.chest.push({ f: capsule([0, 1.42, -0.26], [0.06, 1.5, -0.3], 0.015), color: flat(C.black) });
    gobHead(G, C.gob, null);
    G.head.push({ f: ring([0, 1.56, 0.08], 0.145, 0.012, 0.02), color: flat(C.leather) });
    G.head.push({ f: mirror(cyl(0.055, 0.215, 1.545, 1.575, 0.042)), color: (q) => ({ rgb: Math.hypot(Math.abs(q[0]) - 0.055, q[1] - 1.56) < 0.026 ? C.spark : C.brass, spec: 0.8 }) });
    const b = add(sk.R.hand, [0, 0.06, 0.04]);
    G.root.push({ f: sphere(b, 0.09), color: flat(C.black, 0.5) });
    G.root.push({ f: capsule(add(b, [0, 0.08, 0]), add(b, [0.02, 0.14, 0]), 0.012), color: flat(C.leather) });
    G.root.push({ f: sphere(add(b, [0.025, 0.16, 0]), 0.03), color: glow(C.spark) });
  },
};

// robed casters: the shaman, and (bigger, recoloured) the Necromancer and Stormcaller bosses
function caster(o) {
  const P = { robe: C.purple, robeDark: C.purpleDark, skin: C.orc, orb: C.spirit, mask: C.bone, trim: C.redDark, horns: true, k: 0.95, ...o };
  return {
    rest: rest({ shoulders: [[0.2, 1.32, 0], [-0.2, 1.32, 0]] }), k: P.k, view: { bound: P.k, top: 2.5 * P.k }, ranged: true,
    idle: { chest: { pitch: 0.3 }, head: { pitch: -0.25 }, pelvis: { off: [0, -0.04, 0] }, handR: [-0.28, 1.12, 0.2], handL: [0.26, 1.02, 0.22], x: { orb: 0.065 } },
    wind: { chest: { pitch: 0.05 }, head: { pitch: -0.05 }, handR: [-0.24, 1.55, 0.25], handL: [0.3, 1.3, 0.35], x: { orb: 0.09 } },
    strike: { chest: { pitch: 0.25 }, head: { pitch: -0.2 }, handR: [-0.2, 1.3, 0.42], handL: [0.3, 1.25, 0.4], x: { orb: 0.075 } },
    build(sk, G, x) {
      legs(sk, G, { pants: flat(P.robeDark), boot: flat(P.skin), bootFrom: 0.9, bootR: [0.05, 0.05] });
      arms(sk, G, { r: [0.06, 0.07, 0.06], sleeve: flat(P.robe), cuff: 0.7, skin: flat(P.skin), hand: 0.045 });
      const avg = lerp3(sk.L.foot, sk.R.foot, 0.5), dead = x.dead;
      G.root.push({ f: (px, py, pz) => Math.max(roundCone([avg[0] * 0.6, 0.15, avg[2] * 0.5 - 0.02], apply(sk.chest, [0, 1.3, 0]), 0.3, 0.17)(px, py, pz), 0.12 - py), color: (q) => {
        const a = Math.floor(Math.atan2(q[0], q[2]) * 5);
        if (q[1] < 0.15 + 0.12 * hash(a, 7)) return { rgb: P.robeDark };
        return { rgb: q[2] < -0.05 ? P.robeDark : P.robe };
      } });
      G.chest.push({ f: (px, py, pz) => Math.max(Math.abs(Math.hypot(px, pz - 0.02) - 0.17) - 0.03, Math.abs(py - 1.3 + 0.08 * Math.cos(Math.atan2(px, pz) * 2)) - 0.03), color: (q) => ({ rgb: hash(Math.floor(Math.atan2(q[0], q[2]) * 4)) > 0.5 ? P.mask : P.trim }) });
      G.chest.push({ f: capsule([0, 1.32, 0.02], [0, 1.42, 0.05], 0.06), color: flat(P.skin) });
      G.head.push({ f: sphere([0, 1.5, 0.05], 0.1), color: flat(P.skin) });
      G.head.push({ f: ellipsoid([0, 1.5, 0.11], [0.09, 0.1, 0.06]), color: (q) => {
        const dx = Math.abs(q[0]), dy = q[1] - 1.51;
        if (dx > 0.02 && dx < 0.055 && dy > -0.01 && dy < 0.025) return { rgb: P.orb, glow: true };
        if (dy < -0.05 && Math.floor(q[0] * 60) % 2) return { rgb: C.black };
        return { rgb: P.mask };
      } });
      if (P.horns) {
        G.head.push({ f: mirror(chain([[0.07, 1.58, 0.03], [0.16, 1.7, 0.0], [0.2, 1.82, -0.04], [0.28, 1.88, -0.05]], [0.022, 0.018, 0.012, 0.006])), color: flat(P.mask) });
        G.head.push({ f: mirror(chain([[0.18, 1.73, -0.01], [0.27, 1.76, 0.0]], [0.012, 0.005])), color: flat(P.mask) });
      } else G.head.push({ f: cut(roundCone([0, 1.52, -0.02], [0, 1.85, -0.12], 0.14, 0.02), sphere([0, 1.5, 0.16], 0.12)), color: flat(P.robeDark) });
      G.head.push({ f: bumpy(chain([[0, 1.58, -0.04], [0, 1.4, -0.14], [0, 1.2, -0.17]], [0.08, 0.07, 0.04]), 0.02, 30), color: flat(C.hair) });
      const g = sk.R.hand, d = norm([0, 1, 0.05]), bot = add(g, mul(d, -1.1)), topP = add(g, mul(d, 0.62));
      G.root.push({ f: chain([bot, lerp3(bot, topP, 0.4), add(lerp3(bot, topP, 0.75), [0.02, 0, 0]), topP], [0.025, 0.027, 0.03, 0.035]), color: flat(C.bark) });
      const sk0 = add(topP, mul(d, 0.03));
      G.root.push({ f: sphere(add(sk0, [0, 0, 0.03]), 0.065), color: (q) => {
        const p = sub(q, add(sk0, [0, 0, 0.03]));
        return p[2] > 0.035 && Math.abs(p[1] - 0.005) < 0.02 && Math.abs(Math.abs(p[0]) - 0.025) < 0.015 ? { rgb: C.black } : { rgb: C.bone };
      } });
      if (!dead) G.root.push({ f: sphere(add(topP, mul(d, 0.2)), x.orb || 0.065), color: glow(P.orb) });
      G.root.push({ f: mirror(chain([add(topP, [0.04, -0.02, 0]), add(topP, [0.08, -0.12, 0.02]), add(topP, [0.07, -0.2, 0.03])], [0.01, 0.012, 0.02])), color: flat(P.trim) });
    },
  };
}

// ogres: the Brute, and (bigger) the Ravager and Siegebreaker bosses
function ogre(o) {
  const P = { skin: C.ogre, cloth: C.red, metal: C.iron, weapon: 'club', horns: false, k: 1.38, ...o };
  const R = rest({ shoulders: [[0.27, 1.3, 0], [-0.27, 1.3, 0]], hips: [[0.12, 0.86, 0], [-0.12, 0.86, 0]], feet: [[0.17, 0.07, 0.04], [-0.17, 0.07, -0.04]], headPivot: [0, 1.4, 0.05] });
  return {
    rest: R, k: P.k, view: { bound: 1.1 * P.k, top: 2.35 * P.k },
    idle: { chest: { pitch: 0.2 }, head: { pitch: -0.15 }, pelvis: { off: [0, -0.04, 0] }, handR: [-0.3, 1.33, 0.12], handL: [0.36, 0.92, 0.12], x: { wdir: [-0.1, 0.6, -0.8] } },
    wind: { chest: { pitch: 0.05, yaw: 0.35 }, head: { pitch: -0.1 }, pelvis: { off: [0, -0.05, 0] }, handR: [-0.18, 1.7, -0.05], handL: [0.36, 1.0, 0.25], ...stance, x: { wdir: [0.05, 0.5, -0.86] } },
    strike: { chest: { pitch: 0.45, yaw: -0.35 }, head: { pitch: -0.2 }, pelvis: { off: [0, -0.1, 0.03] }, handR: [-0.05, 1.0, 0.5], handL: [0.36, 0.98, 0.2], ...stance, x: { wdir: [0.05, -0.55, 0.83] } },
    build(sk, G, x) {
      legs(sk, G, { r: [0.12, 0.1, 0.085], pants: flat(P.skin), boot: flat(C.leather), bootFrom: 0.7, bootR: [0.095, 0.09], toe: 0.13 });
      arms(sk, G, { r: [0.1, 0.085, 0.075], skin: flat(P.skin), hand: 0.075 });
      for (const s of [sk.L, sk.R]) G.root.push({ f: roundCone(lerp3(s.elbow, s.hand, 0.4), lerp3(s.elbow, s.hand, 0.88), 0.082, 0.077), color: flat(P.metal, 0.3) });
      G.pelvis.push({ f: ellipsoid([0, 0.9, 0], [0.24, 0.12, 0.19]), color: flat(C.leatherDark) });
      G.pelvis.push({ f: box([0, 0.75, 0.18], [0.12, 0.16, 0.015], 0.01), color: flat(P.cloth) });
      G.chest.push({ f: smin(0.1, ellipsoid([0, 1.2, 0.0], [0.3, 0.2, 0.2]), ellipsoid([0, 1.02, 0.08], [0.26, 0.2, 0.22])), color: (q) => ({ rgb: q[1] < 1.07 && q[2] > 0.2 && Math.abs(q[0]) < 0.02 ? tint(P.skin, 0.7) : P.skin }) });
      if (P.armored) G.chest.push({ f: ellipsoid([0, 1.18, 0.02], [0.315, 0.21, 0.21]), color: (q) => ({ rgb: (q[1] * 10) % 1 < 0.1 ? C.black : P.metal, spec: 0.5 }) });
      G.chest.push({ f: ellipsoid([0.27, 1.36, 0], [0.15, 0.09, 0.15]), color: flat(P.metal, 0.4) });
      G.chest.push({ f: mirror(roundCone([0.32, 1.42, 0], [0.36, 1.55, 0], 0.03, 0.004)), color: flat(C.steel, 0.5) });
      G.chest.push({ f: (px, py, pz) => { const t = Math.max(-1, Math.min(1, px / 0.3)); return Math.hypot(px - t * 0.3, py - (1.38 - (t + 1) * 0.2), pz - (0.17 + 0.04 * (1 - t * t) + (P.armored ? 0.04 : 0))) - 0.022; },
        color: (q) => ({ rgb: Math.floor(q[0] * 35) % 2 ? C.iron : C.steel, spec: 0.5 }) });
      const hc = [0, 1.47, 0.1];
      G.head.push({ f: sphere(hc, 0.09), color: face(hc, 0.09, C.eyeOrc, () => ({ rgb: P.skin })) });
      G.head.push({ f: ellipsoid([0, 1.41, 0.14], [0.1, 0.06, 0.08]), color: flat(P.skin) });
      G.head.push({ f: mirror(roundCone([0.05, 1.4, 0.2], [0.06, 1.47, 0.22], 0.016, 0.004)), color: flat(C.bone) });
      G.head.push({ f: (px, py, pz) => Math.max(sphere([0, 1.49, 0.09], 0.105)(px, py, pz), 1.5 - py), color: flat(P.metal, 0.5) });
      if (P.horns) G.head.push({ f: mirror(chain([[0.08, 1.55, 0.08], [0.2, 1.6, 0.12], [0.26, 1.7, 0.2], [0.24, 1.78, 0.28]], [0.035, 0.028, 0.016, 0.004])), color: flat(C.bone) });
      const g = sk.R.hand, d = norm(x.wdir || [-0.1, 0.6, -0.8]);
      if (P.weapon === 'hammer') {
        const end = add(g, mul(d, 0.9)), side = norm(cross(d, [1, 0, 0.001]));
        G.root.push({ f: capsule(add(g, mul(d, -0.2)), end, 0.035), color: flat(C.wood) });
        G.root.push({ f: (px, py, pz) => { const L = frame(end, side, d), [u, v, w] = L(px, py, pz); return box([0, 0, 0], [0.26, 0.13, 0.13], 0.02)(u, v, w); }, color: (q) => ({ rgb: P.metal, spec: 0.5 }) });
      } else {
        const end = add(g, mul(d, 0.95));
        G.root.push({ f: roundCone(add(g, mul(d, -0.15)), end, 0.04, 0.12), color: flat(C.wood) });
        for (let i = 0; i < 7; i++) {
          const t = 0.5 + 0.07 * i, a = i * 2.4, o2 = add(g, mul(d, 0.95 * t)), side = norm(cross(d, [Math.cos(a), 0.3, Math.sin(a)]));
          G.root.push({ f: roundCone(o2, add(o2, mul(side, 0.16 + 0.05 * t)), 0.018, 0.002), color: flat(C.steel, 0.6) });
        }
      }
    },
  };
}

// Stone Golem (the Mage's ultimate): the ogre's frame built of rough grey stone, moss in the cracks, boulder fists and
// shoulders, a small head sunk between them with glowing cyan eyes and a rune on the chest.
function golem() {
  const base = ogre({ k: 1.9 }), P = { k: 1.9 };
  const stone = (q) => {
    const n = vnoise3(q[0] * 11, q[1] * 11, q[2] * 11);
    return { rgb: n > 0.7 ? C.stoneDark : n < 0.2 ? C.moss : mix(C.stone, C.stoneDark, n * 0.4), spec: 0.1 };
  };
  const rock = (f) => bumpy(f, 0.035, 9);
  return {
    ...base, k: P.k, view: { bound: 1.15 * P.k, top: 2.3 * P.k },
    build(sk, G) {
      legs(sk, G, { r: [0.13, 0.11, 0.1], pants: stone, boot: stone, bootFrom: 0.75, bootR: [0.11, 0.11], toe: 0.1 });
      for (const s of [sk.L, sk.R]) {
        G.root.push({ f: rock(roundCone(s.sh, s.elbow, 0.12, 0.1)), color: stone });
        G.root.push({ f: rock(roundCone(s.elbow, s.hand, 0.1, 0.11)), color: stone });
        G.root.push({ f: rock(sphere(s.hand, 0.13)), color: stone });   // boulder fists
        G.root.push({ f: rock(ellipsoid(add(s.sh, [0, 0.06, 0]), [0.17, 0.13, 0.16])), color: stone });
      }
      G.pelvis.push({ f: rock(ellipsoid([0, 0.9, 0], [0.25, 0.14, 0.2])), color: stone });
      G.chest.push({ f: rock(smin(0.12, ellipsoid([0, 1.2, 0], [0.33, 0.22, 0.22]), ellipsoid([0, 1.02, 0.06], [0.27, 0.2, 0.22]))), color: (q) => {
        if (q[2] > 0.16 && Math.abs(q[0]) < 0.05 && Math.abs(q[1] - 1.17) < 0.08 && Math.abs(Math.abs(q[0]) - (q[1] - 1.09) * 0.5) < 0.018) return { rgb: C.rune, glow: true };
        return stone(q);
      } });
      const hc = [0, 1.43, 0.12];
      G.head.push({ f: rock(ellipsoid(hc, [0.11, 0.09, 0.1])), color: (q) => {
        const dx = Math.abs(q[0] - hc[0]), dy = q[1] - hc[1];
        if (q[2] > hc[2] + 0.06 && dx > 0.025 && dx < 0.06 && dy > -0.005 && dy < 0.03) return { rgb: C.rune, glow: true };
        return stone(q);
      } });
    },
  };
}

// Warlord (boss): crimson-black plate, a horned helm, a red cape and a two-handed war cleaver
const wlRest = rest({ shoulders: [[0.25, 1.33, 0], [-0.25, 1.33, 0]], hips: [[0.11, 0.88, 0], [-0.11, 0.88, 0]], feet: [[0.16, 0.07, 0.06], [-0.16, 0.07, -0.06]] });
const warlord = {
  rest: wlRest, k: 2.0, view: { bound: 2.1, top: 5.0 },
  idle: { chest: { pitch: 0.1 }, pelvis: { off: [0, -0.03, 0] }, handR: [-0.2, 1.05, 0.3], handL: [0.0, 1.08, 0.33], x: { wdir: [0, 1, 0.02], wside: [1, 0, 0] } },
  wind: { chest: { pitch: 0.05, yaw: 0.4 }, head: { pitch: -0.15 }, pelvis: { off: [0, -0.06, 0] }, ...stance, handR: [-0.15, 1.7, -0.05], handL: [-0.05, 1.6, 0.05], x: { wdir: [0.0, 0.55, -0.83], wside: [0, 0.83, 0.55] } },
  strike: { chest: { pitch: 0.45, yaw: -0.3 }, head: { pitch: -0.2 }, pelvis: { off: [0, -0.1, 0.03] }, ...stance, handR: [-0.05, 1.05, 0.5], handL: [0.05, 1.08, 0.46], x: { wdir: [0.05, -0.5, 0.86], wside: [0, 0.86, 0.5] } },
  build(sk, G, x) {
    const plate = (q) => ({ rgb: (q[1] * 9) % 1 < 0.07 ? C.black : C.redDark, spec: 0.5 });
    legs(sk, G, { r: [0.095, 0.075, 0.062], pants: plate, boot: flat(C.black, 0.5), bootFrom: 0.4, bootR: [0.075, 0.07], toe: 0.15 });
    arms(sk, G, { r: [0.08, 0.068, 0.058], sleeve: plate, cuff: 1, skin: flat(C.orc), glove: flat(C.black, 0.5), hand: 0.058 });
    for (const s of [sk.L, sk.R]) G.root.push({ f: ellipsoid(add(s.sh, [0, 0.06, 0]), [0.15, 0.1, 0.15]), color: (q) => ({ rgb: C.redDark, spec: 0.6 }) });
    for (const s of [sk.L, sk.R]) G.root.push({ f: roundCone(add(s.sh, [0, 0.12, 0]), add(s.sh, [Math.sign(s.sh[0]) * 0.05, 0.3, -0.02]), 0.03, 0.003), color: flat(C.bone) });
    G.pelvis.push({ f: roundCone([0, 1.0, 0], [0, 0.6, 0.0], 0.19, 0.25), color: (q) => ({ rgb: Math.abs(q[0]) < 0.08 && q[2] > 0 ? C.red : C.black, spec: 0.3 }) });
    G.chest.push({ f: ellipsoid([0, 1.2, 0.02], [0.25, 0.22, 0.17]), color: (q) => {
      const [x0, y, z] = q;
      if (z > 0.1 && Math.hypot(x0, (y - 1.22) * 1.2) < 0.07) return { rgb: C.bone };
      return { rgb: C.redDark, spec: 0.5 };
    } });
    G.chest.push({ f: ellipsoid([0, 1.0, -0.2], [0.33, 0.5, 0.06]), color: flat(C.red) });
    orcHead(G, C.orc);
    G.head.push({ f: (px, py, pz) => Math.max(sphere([0, 1.52, 0.05], 0.12)(px, py, pz), 1.53 - py), color: flat(C.black, 0.6) });
    G.head.push({ f: mirror(chain([[0.1, 1.57, 0.05], [0.22, 1.62, 0.07], [0.28, 1.75, 0.08], [0.26, 1.86, 0.04]], [0.04, 0.032, 0.02, 0.006])), color: flat(C.bone) });
    blade(G, lerp3(sk.R.hand, sk.L.hand, 0.5), x.wdir, x.wside, { len: 1.05, w0: 0.08, w1: 0.13, tip: 0.1, back: 0.25, guard: 0.14, metal: C.iron, edge: C.steel, hilt: C.black, t: 0.018 });
  },
};

// Ashen Tyrant (final boss): the other bosses in one body. Obsidian plate split by molten seams, a crown of great
// curved horns over a slit helm, a tattered cape, a cleaver-hammer carried on the shoulder and swung two-handed, and an
// ember orb floating over the free hand (with a halo of ember runes behind the head) for its spells.
const TY = { plate: hex('#433e47'), obsidian: hex('#26222a'), ember: hex('#ff7a1f'), hot: hex('#ffc25a'), cape: hex('#2b1514'), horn: hex('#57493e'), skin: hex('#5d5853') };
const tyRest = rest({ shoulders: [[0.3, 1.36, 0], [-0.3, 1.36, 0]], hips: [[0.12, 0.88, 0], [-0.12, 0.88, 0]], feet: [[0.18, 0.07, 0.06], [-0.18, 0.07, -0.06]], headPivot: [0, 1.44, 0.03] });
const tyrant = {
  rest: tyRest, k: 2.3, view: { bound: 1.1 * 2.3, top: 2.6 * 2.3 },
  idle: { chest: { pitch: 0.08 }, pelvis: { off: [0, -0.03, 0] }, handR: [-0.32, 1.2, 0.18], handL: [0.4, 1.0, 0.3], x: { wdir: [-0.1, 0.75, -0.65], orb: 0.085 } },
  wind: { chest: { pitch: -0.05, yaw: 0.35 }, head: { pitch: -0.1 }, pelvis: { off: [0, -0.06, 0] }, ...stance, handR: [-0.25, 1.55, -0.1], handL: [-0.1, 1.5, 0.0], x: { wdir: [-0.45, 0.6, -0.66] } },
  strike: { chest: { pitch: 0.5, yaw: -0.25 }, head: { pitch: -0.25 }, pelvis: { off: [0, -0.12, 0.04] }, ...stance, handR: [-0.05, 1.02, 0.38], handL: [0.06, 1.05, 0.33], x: { wdir: [0.05, -0.8, 0.6] } },
  build(sk, G, x) {
    // charcoal plate in bands, every band edge a molten seam
    const plate = (q) => (q[1] * 8 + 0.3 * Math.sin(q[0] * 20 + q[2] * 14)) % 1 < 0.07 ? { rgb: TY.ember, glow: true } : { rgb: TY.plate, spec: 0.45 };
    legs(sk, G, { r: [0.11, 0.088, 0.072], pants: plate, boot: flat(TY.obsidian, 0.5), bootFrom: 0.45, bootR: [0.09, 0.082], toe: 0.17 });
    arms(sk, G, { r: [0.092, 0.078, 0.066], sleeve: plate, cuff: 1, skin: flat(TY.skin), glove: flat(TY.obsidian, 0.5), hand: 0.068 });
    for (const s of [sk.L, sk.R]) {
      const sx = Math.sign(s.sh[0]);
      G.root.push({ f: ellipsoid(add(s.sh, [0.02 * sx, 0.07, 0]), [0.18, 0.12, 0.17]), color: (q) => Math.abs(q[1] - s.sh[1] - 0.07) < 0.012 ? { rgb: TY.ember, glow: true } : { rgb: TY.obsidian, spec: 0.6 } });
      for (const [dz, h] of [[0.07, 0.34], [-0.07, 0.26]]) G.root.push({ f: roundCone(add(s.sh, [0.05 * sx, 0.14, dz]), add(s.sh, [0.14 * sx, 0.14 + h, dz - 0.03]), 0.035, 0.003), color: flat(TY.horn) });
    }
    G.pelvis.push({ f: roundCone([0, 1.0, 0], [0, 0.58, 0.0], 0.21, 0.28), color: (q) => Math.abs(q[0]) < 0.07 && q[2] > 0 ? { rgb: TY.ember, glow: Math.abs(q[0]) < 0.015 } : { rgb: TY.obsidian, spec: 0.3 } });
    G.chest.push({ f: ellipsoid([0, 1.2, 0.02], [0.3, 0.24, 0.19]), color: (q) => {
      const [x0, y, z] = q, r = Math.hypot(x0, (y - 1.2) * 1.1);
      if (z > 0.1 && r < 0.055) return { rgb: TY.hot, glow: true };                                    // the molten heart
      if (z > 0.1 && r < 0.16 && Math.abs(Math.sin(Math.atan2(y - 1.2, x0) * 3)) < 0.18) return { rgb: TY.ember, glow: true };   // cracks out of it
      return { rgb: TY.plate, spec: 0.5 };
    } });
    // tattered cape: a long sheet down the back, its hem torn into strips
    G.chest.push({ f: (px, py, pz) => Math.max(ellipsoid([0, 0.8, -0.24], [0.38, 0.72, 0.06])(px, py, pz), 0.12 + 0.22 * hash(Math.floor(px * 14), 3) - py, py - 1.4), color: (q) => {
      if (q[2] < -0.27) {   // a burning sigil on the back: a ring around a triangle
        const u = q[0], v = q[1] - 0.95, r = Math.hypot(u, v), a = Math.atan2(v, u);
        if (Math.abs(r - 0.2) < 0.016 || Math.abs(r * Math.cos(((a + Math.PI / 2) % (2 * Math.PI / 3) + 2 * Math.PI / 3) % (2 * Math.PI / 3) - Math.PI / 3) - 0.09) < 0.013 && r < 0.19) return { rgb: TY.ember, glow: true };
        return { rgb: tint(TY.cape, 0.75) };
      }
      return { rgb: TY.cape };
    } });
    // helm: a closed obsidian dome with a burning eye slit, a jagged crown and two great horns sweeping out and up
    const hc = [0, 1.53, 0.05];
    G.head.push({ f: smin(0.04, sphere(hc, 0.13), ellipsoid([0, 1.46, 0.1], [0.1, 0.07, 0.08])), color: (q) => {
      const dy = q[1] - 1.535;
      if (q[2] > 0.12 && Math.abs(dy) < 0.014 && Math.abs(q[0]) < 0.085) return { rgb: TY.hot, glow: true };
      return { rgb: TY.obsidian, spec: 0.6 };
    } });
    for (let i = 0; i < 7; i++) {
      const a = (i - 3) * 0.45, b = [Math.sin(a) * 0.12, 1.62, 0.05 + Math.cos(a) * 0.12], h = i === 3 ? 0.16 : 0.1;
      G.head.push({ f: roundCone(b, add(b, [Math.sin(a) * 0.03, h, Math.cos(a) * 0.02]), 0.022, 0.003), color: i === 3 ? glow(TY.ember) : flat(TY.horn) });
    }
    G.head.push({ f: mirror(chain([[0.11, 1.6, 0.03], [0.3, 1.66, -0.02], [0.48, 1.82, -0.06], [0.5, 2.05, 0.0], [0.4, 2.2, 0.1]], [0.065, 0.052, 0.038, 0.022, 0.005])), color: (q) => ({ rgb: q[1] > 2.08 ? TY.ember : TY.horn, glow: q[1] > 2.08 }) });
    if (!x.dead) {
      // halo of ember runes behind the crown, and the orb over the free hand
      for (let i = 0; i < 5; i++) { const a = (i - 2) * 0.55; G.chest.push({ f: sphere([Math.sin(a) * 0.42, 1.68 + Math.cos(a) * 0.42, -0.3], 0.05), color: glow(TY.ember) }); }
      if (x.orb) G.root.push({ f: sphere(add(sk.L.hand, [0.02, 0.17, 0.03]), x.orb), color: (q) => ({ rgb: Math.hypot(...sub(q, add(sk.L.hand, [0.02, 0.17, 0.03]))) < x.orb * 0.97 ? TY.hot : TY.ember, glow: true }) });
    }
    // the cleaver-hammer: a long haft, a broad cleaver on one side of its head (molten edge) and a block hammer on the other
    const g = sk.R.hand, d = norm(x.wdir), side = norm(cross(d, [1, 0, 0.001])), end = add(g, mul(d, 0.9)), L = frame(end, d, side);
    G.root.push({ f: capsule(add(g, mul(d, -0.35)), add(end, mul(d, 0.2)), 0.04), color: (q) => ({ rgb: Math.floor(dot(sub(q, g), d) * 14) % 2 ? TY.obsidian : TY.horn }) });
    G.root.push({ f: slab(L, (u, v) => Math.max(box2(u, v, 0, -0.35, 0.28, 0.33), circ2(u, v, 0, -0.04, 0.68)), (u, v) => 0.035 - 0.03 * Math.max(0, -v - 0.3)), color: (q) => {
      const [u, v] = L(...q);
      return circ2(u, v, 0, -0.04, 0.68) > -0.07 ? { rgb: TY.ember, glow: true } : { rgb: tint(TY.plate, 1.3), spec: 0.6 };
    } });
    G.root.push({ f: (px, py, pz) => { const [u, v, w] = L(px, py, pz); return box([0, 0.12, 0], [0.12, 0.1, 0.1], 0.02)(u, v, w); }, color: flat(TY.obsidian, 0.6) });
    G.root.push({ f: roundCone(add(end, mul(d, 0.18)), add(end, mul(d, 0.36)), 0.05, 0.004), color: flat(TY.horn) });
  },
};

// name -> spec. Keys match CONFIG.enemies / CONFIG.bosses / CONFIG.allies (allies are prefixed `ally_`); `golem` is the
// Stone Golem summon (CONFIG.skills.mage.golem).
export const UNITS = {
  grunt, runner, brute: ogre({}), archer: enemyArcher, sapper, shaman: caster({}),
  warlord,
  necromancer: caster({ k: 1.9, robe: hex('#2b2b33'), robeDark: hex('#17171c'), skin: hex('#b8c4a8'), orb: hex('#8dff9a'), mask: hex('#d8d2c0'), trim: hex('#3a6b3a'), horns: false }),
  stormcaller: caster({ k: 1.9, robe: hex('#2a5a8a'), robeDark: hex('#173755'), orb: hex('#9fe8ff'), mask: hex('#d4c48a'), trim: hex('#c9a04a') }),
  ravager: ogre({ k: 2.1, skin: hex('#8a5a3a'), cloth: hex('#d0552b'), horns: true }),
  siegebreaker: ogre({ k: 2.25, skin: hex('#6c7062'), metal: hex('#6b7280'), cloth: hex('#3d4250'), weapon: 'hammer', armored: true }),
  ally_soldier: soldier, ally_archer: allyArcher,
  golem: golem(),
  tyrant,
};

// a posed unit model, scaled to its size
export function buildUnit(name, pose) {
  const s = UNITS[name], m = figure(s.rest, pose, s.build);
  return s.k === 1 ? m : scaled(m, s.k);
}
