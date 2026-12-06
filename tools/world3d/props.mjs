// Structures and nature: the Keep, the lane tower, the four buildings, oaks, pines and rocks. Stills facing south
// (dir 2); structures are lit with more ambient light so their south faces keep their detail.
import { sphere, ellipsoid, roundCone, capsule, chain, arc, hex, rot, IDENT } from '../hero3d/sdf.mjs';
import {
  model, box, cone, cyl, pyramid, U, cut, smin, bumpy, crystal, rod, mix, tint, bricks, shingles, planks,
  flat, glow, vnoise3, vnoise2, hash, add,
} from './lib.mjs';

const C = {
  black: hex('#141110'),
  // allies and the Keep: blue and steel
  blue: hex('#2f5fb0'), gold: hex('#d4a640'), steel: hex('#b9c0c9'),
  iron: hex('#5a5f68'), wood: hex('#6b4528'),
  woodLight: hex('#8a6038'), stone: hex('#9a9486'), stoneDark: hex('#7c7668'), mortar: hex('#57524a'),
  slate: hex('#3f5f92'), window: hex('#ffd27a'), bronze: hex('#b07a3a'),
  // nature
  leaf: hex('#4c7a30'), leafDark: hex('#2f5320'), leafLight: hex('#79a447'), pine: hex('#2f5b3a'), pineDark: hex('#1e3f29'),
  bark: hex('#5a4030'), rock: hex('#8c877b'), rockDark: hex('#6a665c'), lichen: hex('#7f8c55'), ice: hex('#bdf3ff'),
  iceDeep: hex('#5ec8ef'), rime: hex('#e6f6ff'), gold2: hex('#f2c23a'),
};
const box2 = (u, v, cu, cv, hu, hv) => { const a = Math.abs(u - cu) - hu, b = Math.abs(v - cv) - hv; return Math.min(Math.max(a, b), 0) + Math.hypot(Math.max(a, 0), Math.max(b, 0)); };
const circ2 = (u, v, cu, cv, r) => Math.hypot(u - cu, v - cv) - r;
// rotate a primitive about c
function turned(f, c, pitch = 0, yaw = 0, roll = 0) {
  const R = rot(pitch, yaw, roll);
  return (x, y, z) => {
    const a = x - c[0], b = y - c[1], d = z - c[2];
    return f(R[0] * a + R[3] * b + R[6] * d + c[0], R[1] * a + R[4] * b + R[7] * d + c[1], R[2] * a + R[5] * b + R[8] * d + c[2]);
  };
}
// a wheel: disc about an axis parallel to x
const wheel = (c, r, t) => (x, y, z) => { const a = Math.hypot(y - c[1], z - c[2]) - r, b = Math.abs(x - c[0]) - t; return Math.min(Math.max(a, b), 0) + Math.hypot(Math.max(a, 0), Math.max(b, 0)); };

// ------------------------------------------------------------------ structures (meters; facing south)
const stoneC = (base = C.stone, opts) => (q, n) => {
  const u = Math.abs(n[0]) > Math.abs(n[2]) ? q[2] : q[0];
  let rgb = bricks(u, q[1], base, C.mortar, opts);
  if (q[1] < 0.5 && vnoise3(q[0] * 3, q[1] * 6, q[2] * 3) > 0.62) rgb = mix(rgb, C.lichen, 0.55);
  return { rgb };
};
const roundStone = (cx, cz, r, base = C.stone, opts) => (q) => {
  let rgb = bricks(Math.atan2(q[0] - cx, q[2] - cz) * r, q[1], base, C.mortar, opts);
  if (q[1] < 0.6 && vnoise3(q[0] * 3, q[1] * 6, q[2] * 3) > 0.6) rgb = mix(rgb, C.lichen, 0.5);
  return { rgb };
};
const slateRoundC = (cx, cz, yTop) => (q) => ({ rgb: shingles(Math.atan2(q[0] - cx, q[2] - cz) * Math.max(0.3, (yTop - q[1])) * 0.9, yTop - q[1], C.slate), spec: 0.1 });
const slatePyrC = (yTop) => (q) => {
  const ax = Math.abs(q[0]) > Math.abs(q[2]);
  return { rgb: shingles(ax ? q[2] : q[0], yTop - q[1], C.slate), spec: 0.1 };
};
const pennant = (S, base, h, color = C.blue) => {
  S.push({ f: rod(base, add(base, [0, h, 0]), 0.025), color: flat(C.wood) });
  S.push({ f: sphere(add(base, [0, h + 0.03, 0]), 0.05), color: flat(C.gold, 0.8) });
  const top = base[1] + h - 0.08;
  S.push({ f: (x, y, z) => {
    const u = x - base[0]; if (u < 0) return Math.hypot(u, Math.max(0, Math.abs(y - top + 0.15) - 0.15), z - base[2]) - 0.02;
    const half = 0.15 * (1 - u / 0.75), zz = z - base[2] - 0.06 * Math.sin(u * 7);
    return Math.max(Math.abs(y - top + 0.15) - half, u - 0.75, Math.abs(zz) - 0.012);
  }, color: flat(color) });
};
const windowsOn = (base, test) => (q, n) => (test(q, n) ? { rgb: C.window, glow: true } : base(q, n));
const parts = (S) => model(IDENT, [[IDENT, S]]);

function laneTower() {
  const S = [], R = 1.0;
  S.push({ f: cone(0, 0, 0, 0.55, 1.18, 1.06), color: roundStone(0, 0, 1.1, C.stoneDark, { h: 0.27, l: 0.6 }), b: [0, 0.3, 0, 1.3] });
  const slit = (q) => { const a = Math.atan2(q[0], q[2]); return (Math.abs(a - 0.25) < 0.05 && q[1] > 2.6 && q[1] < 3.2) || (Math.abs(a + 1.2) < 0.05 && q[1] > 1.4 && q[1] < 2.0); };
  S.push({ f: cone(0, 0, 0.5, 4.3, 1.04, 0.96), b: [0, 2.4, 0, 2.2], color: (q, n) => {
    if (slit(q)) return { rgb: C.black };
    const a = Math.atan2(q[0], q[2]);
    if (Math.abs(a) < 0.3 && q[1] < 1.55 && Math.hypot(a * 1.0, Math.max(0, q[1] - 1.25)) < 0.3) return { rgb: planks(a, q[1], C.wood, { w: 0.09 }) };
    return roundStone(0, 0, R)(q, n);
  } });
  S.push({ f: (x, y, z) => Math.max(Math.abs(Math.hypot(x, z) - 1.0) - 0.05, Math.abs(y - 2.25) - 0.06), color: roundStone(0, 0, 1, C.stoneDark), b: [0, 2.25, 0, 1.15] });
  S.push({ f: cone(0, 0, 4.25, 4.6, 0.97, 1.17), color: roundStone(0, 0, 1.1, C.stoneDark, { h: 0.12, l: 0.3 }), b: [0, 4.4, 0, 1.3] });
  const notch = (x, y, z) => { const a = Math.atan2(x, z) * 10 / Math.PI, m = Math.abs(a - Math.round(a)); return Math.max(0.22 - m, 4.95 - y); };
  S.push({ f: cut(cut(cyl(0, 0, 4.55, 5.2, 1.17), cyl(0, 0, 4.7, 5.5, 1.0)), notch), color: roundStone(0, 0, 1.17, C.stone, { h: 0.22, l: 0.36 }), b: [0, 4.9, 0, 1.4] });
  S.push({ f: cone(0, 0, 4.7, 6.7, 0.92, 0.03), color: slateRoundC(0, 0, 6.7), b: [0, 5.7, 0, 1.5] });
  pennant(S, [0, 6.65, 0], 0.75);
  return parts(S);
}

function keep() {
  const S = [], H = 4.3, W = 2.35;
  S.push({ f: box([0, 0.25, 0], [3.2, 0.25, 3.2], 0.04), color: stoneC(C.stoneDark, { h: 0.25, l: 0.8 }), b: [0, 0.25, 0, 4.6] });
  S.push({ f: box([0, 0.14, 3.55], [0.95, 0.14, 0.4], 0.02), color: stoneC(C.stoneDark, { h: 0.14, l: 0.5 }), b: [0, 0.14, 3.55, 1.1] });
  // the hall with an arched gate cut into its south face
  const arch2 = (x, y) => Math.min(box2(x, y, 0, 0.95, 0.72, 0.95), circ2(x, y, 0, 1.9, 0.72));
  const archCut = (x, y, z) => Math.max(arch2(x, y), Math.abs(z - (W + 0.2)) - 0.32);
  const gateFace = (q) => q[2] > W - 0.02;
  S.push({ f: cut(box([0, 0.5 + H / 2, 0], [W, H / 2, W]), archCut), b: [0, 2.6, 0, 3.8], color: windowsOn((q, n) => {
    if (gateFace(q) && arch2(q[0], q[1]) < 0.2) return { rgb: bricks(Math.atan2(q[0], q[1] - 1.9) * 0.6, arch2(q[0], q[1]), C.stone, C.mortar, { h: 0.2, l: 0.28 }) };
    return stoneC()(q, n);
  }, (q) => gateFace(q) && q[1] > 3.25 && q[1] < 3.85 && Math.abs(Math.abs(q[0]) - 0.18) < 0.09 && (q[1] < 3.75 || Math.abs(Math.abs(q[0]) - 0.18) < 0.06)) });
  S.push({ f: (x, y, z) => Math.max(arch2(x, y), Math.abs(z - (W - 0.1)) - 0.04), b: [0, 1.4, W, 1.5], color: (q) => {
    const iron = Math.abs(q[1] - 0.6) < 0.05 || Math.abs(q[1] - 1.5) < 0.05;
    return iron ? { rgb: C.iron, spec: 0.5 } : { rgb: planks(q[0] + 1, q[1], C.wood, { w: 0.18 }) };
  } });
  S.push({ f: box([0, 0.5 + H + 0.06, 0], [W + 0.13, 0.07, W + 0.13]), color: stoneC(C.stoneDark), b: [0, H + 0.5, 0, 3.6] });
  const notch = (x, y, z) => { const u = Math.abs(x) > Math.abs(z) ? z : x, m = ((u % 0.6) + 0.6) % 0.6 - 0.3; return Math.max(0.14 - Math.abs(m), H + 0.92 - y); };
  S.push({ f: cut(cut(box([0, H + 0.85, 0], [W + 0.13, 0.3, W + 0.13]), box([0, H + 1, 0], [W - 0.1, 0.5, W - 0.1])), notch), color: stoneC(C.stone, { h: 0.2, l: 0.36 }), b: [0, H + 0.85, 0, 3.6] });
  S.push({ f: pyramid(0, 0, H + 0.6, H + 3.0, W - 0.15), color: slatePyrC(H + 3.0), b: [0, H + 1.6, 0, 2.9] });
  S.push({ f: sphere([0, H + 3.05, 0], 0.09), color: flat(C.gold, 0.8), b: [0, H + 3.05, 0, 0.1] });
  // banners either side of the gate: blue with a gold border and a gold crown
  for (const sx of [-1.4, 1.4]) {
    S.push({ f: cut(box([sx, 3.15, W + 0.05], [0.34, 0.75, 0.025]), (x, y) => y - (2.4 + 0.28 * (1 - Math.abs(x - sx) / 0.34))), b: [sx, 3.15, W, 0.9], color: (q) => {
      const dx = Math.abs(q[0] - sx), dy = q[1] - 3.15;
      if (dx > 0.27 || dy > 0.66) return { rgb: C.gold, spec: 0.4 };
      if (Math.hypot(dx, dy - 0.12) < 0.13 && Math.hypot(dx, dy - 0.12) > 0.07) return { rgb: C.gold, spec: 0.4 };
      return { rgb: C.blue };
    } });
    S.push({ f: rod([sx - 0.42, 3.92, W + 0.08], [sx + 0.42, 3.92, W + 0.08], 0.025), color: flat(C.wood), b: [sx, 3.92, W, 0.5] });
  }
  // round corner towers with conical slate roofs, windows lit warm, pennants on the front pair
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const cx = sx * 2.5, cz = sz * 2.5, r = 0.95;
    S.push({ f: cyl(cx, cz, 0.3, 5.7, r), b: [cx, 3, cz, 2.9], color: windowsOn(roundStone(cx, cz, r), (q) => {
      const a = Math.atan2(q[0] - cx, q[2] - cz), dy = q[1];
      return Math.abs(a - 0.35 * sx) < 0.09 && ((dy > 3.5 && dy < 4.05) || (dy > 1.8 && dy < 2.2 && Math.abs(a - 0.35 * sx) < 0.06));
    }) });
    S.push({ f: cone(cx, cz, 5.55, 5.9, r, r + 0.16), color: roundStone(cx, cz, r + 0.1, C.stoneDark, { h: 0.12, l: 0.3 }), b: [cx, 5.7, cz, 1.25] });
    S.push({ f: cone(cx, cz, 5.85, 8.1, r + 0.2, 0.03), color: slateRoundC(cx, cz, 8.1), b: [cx, 6.9, cz, 1.7] });
    if (sz > 0) pennant(S, [cx, 8.05, cz], 0.8);
    else S.push({ f: sphere([cx, 8.12, cz], 0.07), color: flat(C.gold, 0.8), b: [cx, 8.12, cz, 0.1] });
  }
  return parts(S);
}

function arrowTower() {
  const S = [];
  S.push({ f: box([0, 0.55, 0], [1.05, 0.55, 1.05], 0.04), color: stoneC(C.stone, { h: 0.22, l: 0.4 }), b: [0, 0.55, 0, 1.6] });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    S.push({ f: rod([sx * 0.85, 1.05, sz * 0.85], [sx * 0.8, 2.85, sz * 0.8], 0.085), color: (q) => ({ rgb: planks(q[0] + q[2], q[1], C.wood, { w: 0.05 }) }), b: [sx * 0.82, 1.95, sz * 0.82, 1] });
    S.push({ f: rod([sx * 0.98, 3.0, sz * 0.98], [sx * 0.98, 3.95, sz * 0.98], 0.06), color: flat(C.wood), b: [sx, 3.5, sz, 0.55] });
  }
  for (const sz of [-1, 1]) S.push({ f: U(rod([-0.8, 1.15, sz * 0.82], [0.8, 2.7, sz * 0.82], 0.045), rod([0.8, 1.15, sz * 0.82], [-0.8, 2.7, sz * 0.82], 0.045)), color: flat(C.woodLight), b: [0, 1.95, sz * 0.82, 1.2] });
  S.push({ f: box([0, 2.88, 0], [1.18, 0.09, 1.18], 0.02), color: (q) => ({ rgb: planks(q[0] + 2, q[2], C.woodLight) }), b: [0, 2.88, 0, 1.7] });
  S.push({ f: cut(box([0, 3.22, 0], [1.16, 0.26, 1.16]), box([0, 3.4, 0], [1.04, 0.4, 1.04])), b: [0, 3.22, 0, 1.7], color: (q, n) => {
    const u = Math.abs(n[0]) > Math.abs(n[2]) ? q[2] : q[0];
    return { rgb: Math.abs(q[1] - 3.1) < 0.035 ? C.iron : planks(u + 2, q[1], C.wood, { w: 0.13 }) };
  } });
  // a ballista peeking over the parapet
  S.push({ f: rod([0, 3.42, -0.35], [0, 3.48, 0.75], 0.055), color: flat(C.woodLight), b: [0, 3.45, 0.2, 0.6] });
  S.push({ f: arc((t) => [t * 0.55, 3.5, 0.62 - 0.12 * t * t], 6, (t) => 0.035 - 0.015 * Math.abs(t)), color: flat(C.wood), b: [0, 3.5, 0.6, 0.6] });
  S.push({ f: roundCone([0, 3.53, 0.6], [0, 3.53, 0.95], 0.02, 0.004), color: flat(C.steel, 0.6), b: [0, 3.53, 0.8, 0.2] });
  S.push({ f: pyramid(0, 0, 3.92, 5.35, 1.25), color: slatePyrC(5.35), b: [0, 4.5, 0, 1.8] });
  pennant(S, [0, 5.3, 0], 0.55);
  return parts(S);
}

function cannonTower() {
  const S = [];
  const oct = (y0, y1, r) => (x, y, z) => Math.max(Math.abs(y - (y0 + y1) / 2) - (y1 - y0) / 2, Math.max(Math.abs(x), Math.abs(z)) - r, (Math.abs(x) + Math.abs(z)) * 0.7071 - r * 1.15);
  S.push({ f: oct(0, 1.25, 1.2), color: stoneC(C.stoneDark, { h: 0.25, l: 0.5 }), b: [0, 0.6, 0, 1.9] });
  S.push({ f: oct(1.25, 1.33, 1.28), color: stoneC(C.stone, { h: 0.08, l: 0.3 }), b: [0, 1.3, 0, 1.9] });
  S.push({ f: cut(cut(oct(1.3, 1.7, 1.25), oct(1.2, 2, 1.05)), box([0, 1.7, 1.2], [0.35, 0.25, 0.5])), color: stoneC(C.stone, { h: 0.2, l: 0.34 }), b: [0, 1.5, 0, 1.9] });
  // the bronze gun on a timber carriage
  S.push({ f: box([0, 1.48, -0.1], [0.24, 0.13, 0.5], 0.03), color: (q) => ({ rgb: planks(q[2] + 3, q[0], C.wood, { w: 0.12 }) }), b: [0, 1.48, -0.1, 0.6] });
  for (const sx of [-1, 1]) for (const sz of [-0.38, 0.22]) S.push({ f: wheel([sx * 0.29, 1.5, sz], 0.2, 0.045), color: (q) => ({ rgb: Math.hypot(q[1] - 1.5, q[2] - sz) > 0.16 ? C.iron : C.wood }), b: [sx * 0.29, 1.5, sz, 0.22] });
  S.push({ f: roundCone([0, 1.66, -0.42], [0, 1.76, 0.95], 0.2, 0.13), color: (q) => ({ rgb: C.bronze, spec: 0.7 }), b: [0, 1.7, 0.25, 0.75] });
  S.push({ f: U(capsule([0, 1.76, 0.92], [0, 1.77, 1.0], 0.16), capsule([0, 1.7, 0.1], [0, 1.71, 0.16], 0.19)), color: flat(C.bronze, 0.7), b: [0, 1.73, 0.55, 0.6] });
  S.push({ f: sphere([0, 1.65, -0.56], 0.1), color: flat(C.bronze, 0.7), b: [0, 1.65, -0.56, 0.12] });
  S.push({ f: cyl(0, 1.0, 1.73, 1.79, 0.09), color: flat(C.black), b: [0, 1.76, 1.0, 0.1] });
  for (const [x, z, y] of [[0.62, -0.62, 1.45], [0.85, -0.62, 1.45], [0.73, -0.82, 1.45], [0.73, -0.68, 1.62]]) S.push({ f: sphere([x, y, z], 0.115), color: flat(C.black, 0.5), b: [x, y, z, 0.13] });
  S.push({ f: (x, y, z) => Math.max(Math.hypot(x + 0.65, z + 0.55) - 0.2 - 0.02 * Math.cos((y - 1.55) * 7), Math.abs(y - 1.55) - 0.22), b: [-0.65, 1.55, -0.55, 0.35],
    color: (q) => ({ rgb: Math.abs(Math.abs(q[1] - 1.55) - 0.13) < 0.025 ? C.iron : planks(Math.atan2(q[0] + 0.65, q[2] + 0.55) * 0.2 + 1, q[1], C.woodLight, { w: 0.06 }) }) });
  pennant(S, [0.9, 1.33, 0.9], 1.1);
  return parts(S);
}

function frostTower() {
  const S = [];
  const hex2 = (x, z, r) => Math.max(Math.abs(x) * 0.866 + Math.abs(z) * 0.5, Math.abs(z)) - r;
  const frosty = (base) => (q, n) => {
    const c = base(q, n), f = vnoise3(q[0] * 4, q[1] * 4, q[2] * 4) * 0.6 + Math.max(0, n[1]) * 0.6 + Math.max(0, q[1] - 1.6) * 0.35;
    return f > 0.62 ? { rgb: mix(c.rgb, C.rime, 0.75) } : c;
  };
  S.push({ f: (x, y, z) => Math.max(hex2(x, z, 1.05), Math.abs(y - 0.3) - 0.3), color: frosty(stoneC(C.stone, { h: 0.2, l: 0.45 })), b: [0, 0.3, 0, 1.4] });
  S.push({ f: cone(0, 0, 0.55, 2.75, 0.6, 0.42), b: [0, 1.6, 0, 1.4], color: frosty((q, n) => {
    const a = Math.atan2(q[0], q[2]);
    if (Math.abs(a) < 0.12 && ((q[1] * 3) % 1) < 0.5 && q[1] > 0.9 && q[1] < 2.4) return { rgb: C.iceDeep, glow: true };
    return roundStone(0, 0, 0.5, C.stone, { h: 0.22, l: 0.34 })(q, n);
  }) });
  S.push({ f: cone(0, 0, 2.7, 2.95, 0.42, 0.62), color: frosty(roundStone(0, 0, 0.55, C.stoneDark, { h: 0.12, l: 0.3 })), b: [0, 2.82, 0, 0.7] });
  for (let i = 0; i < 4; i++) {
    const a = i * Math.PI / 2 + Math.PI / 4, x = Math.sin(a) * 0.5, z = Math.cos(a) * 0.5;
    S.push({ f: roundCone([x, 2.9, z], [x * 0.55, 3.55, z * 0.55], 0.06, 0.015), color: flat(C.stoneDark), b: [x * 0.8, 3.2, z * 0.8, 0.45] });
  }
  const iceC = (q, n) => ({ rgb: mix(C.iceDeep, C.ice, Math.min(1, Math.max(0, n[1] * 0.5 + 0.5 + 0.3 * (vnoise3(q[0] * 9, q[1] * 9, q[2] * 9) - 0.5)))), spec: 0.9 });
  S.push({ f: crystal([0, 3.65, 0], [0.24, 0.62, 0.24]), color: iceC, b: [0, 3.65, 0, 0.65] });
  S.push({ f: sphere([0, 3.62, 0.0], 0.1), color: glow(C.ice), b: [0, 3.62, 0, 0.11] });
  for (const [x, z, p, r, s] of [[0.22, 0.1, 0.5, 0.2, 0.33], [-0.22, 0.05, -0.45, -0.3, 0.3], [0.05, -0.22, 0.2, 0.9, 0.28]])
    S.push({ f: turned(crystal([x, 3.35, z], [0.1, s, 0.1]), [x, 3.2, z], p, 0, r), color: iceC, b: [x, 3.4, z, 0.45] });
  for (const [x, z, a, s] of [[0.95, 0.5, 0.5, 0.3], [-0.9, 0.62, -0.4, 0.38], [0.7, -0.85, 0.3, 0.26], [-0.55, -0.95, -0.2, 0.22], [0.2, 1.05, 0.1, 0.2]])
    S.push({ f: turned(crystal([x, 0.12, z], [0.09, s, 0.09]), [x, 0, z], a * 0.6, 0, a), color: iceC, b: [x, 0.2, z, s + 0.1] });
  return parts(S);
}

function goldMine() {
  const S = [];
  const mound = bumpy(smin(0.4, ellipsoid([0, 0, -0.25], [1.3, 1.25, 1.05]), ellipsoid([0.65, 0, 0.15], [0.75, 0.8, 0.7]), ellipsoid([-0.7, 0, 0.1], [0.6, 0.65, 0.6])), 0.12, 4.2);
  const tunnel = (x, y, z) => Math.max(Math.min(box2(x, y, 0, 0.45, 0.4, 0.45), circ2(x, y, 0, 0.85, 0.4)), 0.2 - z);
  S.push({ f: (x, y, z) => Math.max(cut(mound, tunnel)(x, y, z), -y), b: [0, 0.5, -0.1, 1.9], color: (q, n) => {
    const v = vnoise3(q[0] * 5, q[1] * 5, q[2] * 5), g = vnoise3(q[0] * 14 + 9, q[1] * 14, q[2] * 14);
    if (g > 0.78) return { rgb: C.gold2, spec: 0.9 };
    if (n[1] > 0.75 && v > 0.45) return { rgb: mix(C.leaf, C.lichen, v) };
    return { rgb: tint(v > 0.5 ? C.rock : C.rockDark, 0.95 + 0.1 * vnoise3(q[0] * 30, q[1] * 30, q[2] * 30)) };
  } });
  S.push({ f: box([0, 0.5, 0.25], [0.42, 0.5, 0.03]), color: flat(C.black), b: [0, 0.5, 0.25, 0.7] });
  for (const sx of [-1, 1]) S.push({ f: rod([sx * 0.47, 0, 0.95], [sx * 0.45, 1.25, 0.95], 0.07), color: (q) => ({ rgb: planks(q[0] * 3 + 1, q[1], C.wood, { w: 0.05 }) }), b: [sx * 0.46, 0.62, 0.95, 0.7] });
  S.push({ f: rod([-0.65, 1.25, 0.95], [0.65, 1.25, 0.95], 0.085), color: flat(C.woodLight), b: [0, 1.25, 0.95, 0.7] });
  S.push({ f: sphere([0.62, 1.0, 1.08], 0.06), color: glow(C.window), b: [0.62, 1.0, 1.08, 0.07] });
  S.push({ f: rod([0.47, 1.15, 0.97], [0.62, 1.12, 1.06], 0.012), color: flat(C.iron), b: [0.55, 1.13, 1.0, 0.12] });
  for (const sx of [-1, 1]) S.push({ f: box([sx * 0.2, 0.02, 1.4], [0.025, 0.02, 0.55]), color: flat(C.iron, 0.5), b: [sx * 0.2, 0.02, 1.4, 0.6] });
  for (let i = 0; i < 5; i++) S.push({ f: box([0, 0.012, 0.95 + i * 0.24], [0.32, 0.012, 0.05]), color: flat(C.wood), b: [0, 0.01, 0.95 + i * 0.24, 0.35] });
  S.push({ f: cut(box([0, 0.37, 1.45], [0.3, 0.17, 0.25], 0.03), box([0, 0.47, 1.45], [0.25, 0.17, 0.2])), color: (q, n) => ({ rgb: Math.abs(q[1] - 0.45) < 0.025 ? C.iron : planks((Math.abs(n[0]) > 0.5 ? q[2] : q[0]) + 1, q[1], C.wood, { w: 0.1 }) }), b: [0, 0.37, 1.45, 0.45] });
  for (const sx of [-1, 1]) for (const sz of [1.3, 1.6]) S.push({ f: wheel([sx * 0.3, 0.1, sz], 0.09, 0.025), color: flat(C.iron, 0.5), b: [sx * 0.3, 0.1, sz, 0.1] });
  S.push({ f: (x, y, z) => Math.max(bumpy(sphere([0, 0.42, 1.45], 0.27), 0.08, 18)(x, y, z), 0.42 - y), color: (q) => ({ rgb: vnoise3(q[0] * 40, q[1] * 40, q[2] * 40) > 0.4 ? C.gold2 : C.gold, spec: 0.9 }), b: [0, 0.55, 1.45, 0.35] });
  return parts(S);
}

// ------------------------------------------------------------------ nature
function oak(seed = 1) {
  const S = [], r = (i) => hash(seed, i), lean = (r(0) - 0.5) * 0.2;
  S.push({ f: chain([[0, 0, 0], [lean * 0.5, 0.8, 0], [lean, 1.6, 0.02]], [0.24, 0.17, 0.13]), color: (q) => ({ rgb: tint(C.bark, 0.85 + 0.3 * vnoise2(Math.atan2(q[0], q[2]) * 3, q[1] * 12)) }), b: [0, 0.8, 0, 1] });
  for (let i = 0; i < 3; i++) { const a = i * 2.1 + r(1) * 3; S.push({ f: roundCone([0, 0.12, 0], [Math.cos(a) * 0.4, 0.0, Math.sin(a) * 0.4], 0.13, 0.04), color: flat(C.bark), b: [0, 0.1, 0, 0.5] }); }
  const blobs = [[lean, 2.55, 0, 0.95]];
  for (let i = 0; i < 6; i++) { const a = i * 1.05 + r(2 + i) * 0.6; blobs.push([lean + Math.cos(a) * 0.62, 2.25 + r(9 + i) * 0.7, Math.sin(a) * 0.55, 0.55 + r(20 + i) * 0.25]); }
  S.push({ f: bumpy(smin(0.3, ...blobs.map(([x, y, z, rr]) => sphere([x, y, z], rr))), 0.16, 6.5, seed * 13), b: [lean, 2.5, 0, 1.9],
    color: (q, n) => { const v = vnoise3(q[0] * 7 + seed, q[1] * 7, q[2] * 7); return { rgb: v > 0.62 ? C.leafLight : v > 0.36 ? C.leaf : C.leafDark }; } });
  return parts(S);
}
function pine(seed = 1) {
  const S = [], h = 0.85 + hash(seed, 1) * 0.3;
  S.push({ f: cyl(0, 0, 0, 1.0 * h, 0.14), color: flat(C.bark), b: [0, 0.5, 0, 0.7] });
  for (let i = 0; i < 4; i++) {
    const y0 = (0.55 + i * 0.62) * h, r0 = (1.0 - i * 0.2) * (0.9 + hash(seed, i) * 0.2);
    S.push({ f: bumpy(cone(0, 0, y0, y0 + 1.15 * h, r0, 0.04), 0.07, 9, seed + i), b: [0, y0 + 0.5, 0, r0 + 0.7],
      color: (q, n) => ({ rgb: vnoise3(q[0] * 9 + seed, q[1] * 9, q[2] * 9) > 0.55 ? C.pine : C.pineDark }) });
  }
  return parts(S);
}
function rocks(seed = 1) {
  const S = [], r = (i) => hash(seed, i), blobs = [];
  for (let i = 0; i < 4; i++) blobs.push(ellipsoid([(r(i) - 0.5) * 1.4, 0, (r(i + 5) - 0.5) * 1.0], [0.5 + r(i + 9) * 0.5, 0.45 + r(i + 13) * 0.6, 0.45 + r(i + 17) * 0.35]));
  S.push({ f: (x, y, z) => Math.max(bumpy(bumpy(smin(0.25, ...blobs), 0.14, 3.5, seed), 0.04, 11, seed + 3)(x, y, z), -y), b: [0, 0.4, 0, 1.6],
    color: (q, n) => {
      const v = vnoise3(q[0] * 3 + seed, q[1] * 3, q[2] * 3), crack = Math.abs(vnoise3(q[0] * 8, q[1] * 8, q[2] * 8) - 0.5) < 0.03;
      if (crack) return { rgb: C.rockDark };
      if (n[1] > 0.6 && v > 0.55) return { rgb: C.lichen };
      return { rgb: tint(C.rock, 0.9 + 0.2 * v) };
    } });
  return parts(S);
}


// name -> [build(), view]. Structures render at full size; trees and rocks are built smaller than the concept so a
// forest tile holds one tree.
export const PROPS = {
  keep: [keep, { bound: 3.7, top: 9.1, amb: 0.5 }],
  laneTower: [laneTower, { bound: 1.4, top: 7.6, amb: 0.5 }],
  arrow: [arrowTower, { bound: 1.5, top: 5.9, amb: 0.5 }],
  cannon: [cannonTower, { bound: 1.5, top: 2.6, amb: 0.5 }],
  frost: [frostTower, { bound: 1.3, top: 4.4, amb: 0.5 }],
  mine: [goldMine, { bound: 1.8, top: 1.7, amb: 0.5 }],
  oak1: [() => oak(1), { bound: 1.7, top: 3.7, k: 0.62 }], oak2: [() => oak(2), { bound: 1.7, top: 3.7, k: 0.62 }], oak3: [() => oak(5), { bound: 1.7, top: 3.7, k: 0.62 }],
  pine1: [() => pine(1), { bound: 1.3, top: 4.2, k: 0.62 }], pine2: [() => pine(4), { bound: 1.3, top: 4.2, k: 0.62 }],
  rocks1: [() => rocks(1), { bound: 1.5, top: 1.4, k: 0.6 }], rocks2: [() => rocks(7), { bound: 1.5, top: 1.4, k: 0.6 }], rocks3: [() => rocks(11), { bound: 1.5, top: 1.4, k: 0.6 }],
};
