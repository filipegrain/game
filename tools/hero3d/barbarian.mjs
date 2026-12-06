// Barbarian (the warrior): a big auburn-haired fighter with blue woad paint, a fur mantle and cape, a leather strip
// kilt and fur boots, swinging a double-bitted great axe with a woad-blue rune. Rest-pose coordinates are the
// approved concept (feet at y=0, facing +z, left hand on +x).
import { sphere, ellipsoid, roundCone, capsule, chain, mirror, hex, lerp3, add, sub, mul, norm, cross, dot, IDENT } from './sdf.mjs';
import { skeleton, keys, wave } from './rig.mjs';
import { model, box, smin, bumpy, tint, furry, flat, vnoise3, hash } from '../world3d/lib.mjs';

const C = {
  tan: hex('#c48660'), tanDark: hex('#9c6444'), woad: hex('#2f6fd0'), furDark: hex('#5e4a36'), fur: hex('#8b7354'),
  furLight: hex('#b39c79'), auburn: hex('#7a3a1c'), auburnDark: hex('#56260f'), leather: hex('#5b3a24'),
  leatherDark: hex('#3b2618'), wood: hex('#6b4528'), iron: hex('#5a5f68'), steel: hex('#cdd3da'), edge: hex('#dfe4ea'), black: hex('#141110'),
};

const REST = {
  pelvisPivot: [0, 0.98, 0], chestPivot: [0, 1.08, 0], headPivot: [0, 1.56, 0.04],
  hips: [[0.12, 0.95, 0], [-0.12, 0.95, 0]], feet: [[0.17, 0.08, 0.06], [-0.17, 0.08, -0.05]],
  shoulders: [[0.3, 1.45, 0], [-0.3, 1.45, 0]], hands: [[0.4, 0.98, 0.1], [-0.26, 1.3, 0.22]], leg: [0.47, 0.47], arm: [0.32, 0.3],
};
// the axe: haft direction from the right hand, and the direction its edges point (made square to the haft)
const AXE_REST = { dir: [-0.12, 0.8, -0.58], edge: [1, 0.12, 0] };

const box2 = (u, v, cu, cv, hu, hv) => { const a = Math.abs(u - cu) - hu, b = Math.abs(v - cv) - hv; return Math.min(Math.max(a, b), 0) + Math.hypot(Math.max(a, 0), Math.max(b, 0)); };
const circ2 = (u, v, cu, cv, r) => Math.hypot(u - cu, v - cv) - r;

function axe(parts, grip, dir, edgeDir) {
  const d = norm(dir), b = norm(sub(edgeDir, mul(d, dot(edgeDir, d)))), w = cross(d, b);
  const bottom = add(grip, mul(d, -0.42)), top = add(grip, mul(d, 1.02)), head = add(grip, mul(d, 0.86));
  const L = (x, y, z) => { const p = [x - head[0], y - head[1], z - head[2]]; return [dot(p, d), dot(p, b), dot(p, w)]; };
  parts.push({ f: capsule(bottom, top, 0.03), color: (q) => {
    const t = dot(sub(q, grip), d), wrap = (t > -0.3 && t < 0.25) || (t > 0.6 && t < 0.72);
    return wrap ? { rgb: Math.floor(t * 28) % 2 ? C.leather : C.leatherDark } : { rgb: C.wood };
  } });
  parts.push({ f: sphere(bottom, 0.045), color: flat(C.iron, 0.5) });
  // double-bitted head: two crescents flaring from the socket, an edge that sweeps 0.56 m
  const bit = (u, v) => {
    const av = Math.abs(v), disc = circ2(u, av, 0, 0.1, 0.27), inner = Math.min(circ2(u, av, 0.36, 0, 0.25), circ2(u, av, -0.36, 0, 0.25));
    return Math.min(Math.max(disc, -inner, 0.04 - av), box2(u, av, 0, 0.04, 0.085, 0.07));
  };
  parts.push({ f: (x, y, z) => {
    const [u, v, ww] = L(x, y, z), dd = bit(u, v), t = Math.max(0.006, 0.042 - 0.1 * Math.max(0, Math.abs(v) - 0.08)), wv = Math.abs(ww) - t;
    return Math.min(Math.max(dd, wv), 0) + Math.hypot(Math.max(dd, 0), Math.max(wv, 0));
  }, color: (q) => {
    const [u, v] = L(...q), av = Math.abs(v);
    if (av > 0.28 || circ2(u, av, 0, 0.1, 0.27) > -0.035) return { rgb: C.edge, spec: 0.9 };
    if (Math.abs(av - 0.17) < 0.012 && Math.abs(u) < 0.12) return { rgb: C.woad, glow: true };
    return { rgb: C.iron, spec: 0.5 };
  } });
  parts.push({ f: roundCone(head, add(head, mul(d, 0.2)), 0.04, 0.004), color: flat(C.iron, 0.6) });
}

function build(pose) {
  const sk = skeleton(REST, pose), x = pose.x || {};
  const root = [], pelvis = [], chest = [], head = [];
  const furC = furry(C.furDark, C.furLight);
  for (const s of [sk.L, sk.R]) {
    root.push({ f: chain([s.hip, s.knee, s.foot], [0.105, 0.082, 0.068]), color: flat(C.leatherDark) });
    root.push({ f: roundCone(lerp3(s.knee, s.foot, 0.4), s.foot, 0.095, 0.08), color: furC });
    root.push({ f: roundCone(add(s.foot, [0, -0.025, -0.02]), add(s.foot, [0, -0.035, 0.15]), 0.076, 0.06), color: furC });
    for (const t of [0.55, 0.72, 0.88]) root.push({ f: capsule(lerp3(s.knee, s.foot, t - 0.01), lerp3(s.knee, s.foot, t + 0.01), 0.094 - t * 0.02), color: flat(C.leather) });
    root.push({ f: roundCone(s.sh, s.elbow, 0.092, 0.075), color: flat(C.tan) });
    root.push({ f: roundCone(s.elbow, s.hand, 0.075, 0.062), color: flat(C.tan) });
    root.push({ f: sphere(s.hand, 0.062), color: flat(C.tan) });
    root.push({ f: roundCone(lerp3(s.elbow, s.hand, 0.35), lerp3(s.elbow, s.hand, 0.9), 0.074, 0.067), color: (q) => (vnoise3(q[0] * 90, q[1] * 90, q[2] * 90) > 0.82 ? { rgb: C.steel, spec: 0.8 } : { rgb: C.leather }) });
    root.push({ f: ellipsoid(add(s.sh, [0, 0.03, 0]), [0.11, 0.08, 0.11]), color: flat(C.tan) });
  }
  axe(root, sk.R.hand, x.axeDir || AXE_REST.dir, x.axeEdge || AXE_REST.edge);

  pelvis.push({ f: (px, py, pz) => Math.max(roundCone([0, 1.0, 0], [0, 0.72, 0], 0.19, 0.225)(px, py, pz), py - 1.0), color: (q) => {
    const a = Math.atan2(q[0], q[2]) * 6 / Math.PI, f = a - Math.floor(a);
    if (q[1] < 0.76) return { rgb: C.furLight };
    return { rgb: f < 0.1 ? C.leatherDark : tint(C.leather, 0.9 + 0.2 * hash(Math.floor(a), 1)) };
  } });
  pelvis.push({ f: ellipsoid([0, 1.0, 0], [0.24, 0.065, 0.185]), color: flat(C.leatherDark) });
  pelvis.push({ f: box([0, 1.0, 0.18], [0.07, 0.055, 0.02], 0.01), color: flat(C.iron, 0.7) });

  chest.push({ f: smin(0.08, ellipsoid([0, 1.33, 0.02], [0.29, 0.21, 0.17]), ellipsoid([0, 1.13, 0.02], [0.22, 0.15, 0.14]), mirror(ellipsoid([0.11, 1.37, 0.1], [0.12, 0.09, 0.08]))), color: (q) => {
    const [px, py, pz] = q;
    if (pz > 0.06 && px > 0.02 && (Math.abs(py + 0.55 * px - 1.47) < 0.016 || Math.abs(py + 0.55 * px - 1.41) < 0.016)) return { rgb: C.woad };
    if (pz > 0.1 && ((Math.abs(px) < 0.007 && py < 1.3) || (Math.abs(px) < 0.09 && (Math.abs(py - 1.16) < 0.006 || Math.abs(py - 1.22) < 0.006)))) return { rgb: C.tanDark };
    return { rgb: C.tan };
  } });
  chest.push({ f: chain([[0.26, 1.49, 0.12], [0.02, 1.25, 0.2], [-0.21, 1.03, 0.16]], [0.024, 0.024, 0.024]), color: flat(C.leather) });
  chest.push({ f: bumpy(ellipsoid([0, 1.51, -0.04], [0.4, 0.12, 0.25]), 0.03, 28), color: furC, b: [0, 1.51, -0.04, 0.45] });
  chest.push({ f: bumpy(ellipsoid([0, 1.12, -0.2], [0.32, 0.4, 0.07]), 0.025, 24, 3), color: furry(C.furDark, C.fur), b: [0, 1.12, -0.2, 0.45] });
  chest.push({ f: capsule([0, 1.48, 0], [0, 1.6, 0.03], 0.08), color: flat(C.tan) });

  const hc = [0, 1.68, 0.05];
  head.push({ f: sphere(hc, 0.105), color: (q) => {
    const dx = q[0] - hc[0], dy = q[1] - hc[1], dz = q[2] - hc[2];
    if (dz > 0.058 && dy > -0.002 && dy < 0.021 && Math.abs(dx) > 0.018 && Math.abs(dx) < 0.055) return { rgb: C.black };
    return { rgb: dz > 0.03 && dy > -0.02 && dy < 0.035 ? C.woad : C.tan };
  } });
  head.push({ f: ellipsoid([0, 1.62, 0.08], [0.088, 0.065, 0.085]), color: flat(C.tan) });
  head.push({ f: ellipsoid([0, 1.715, 0.125], [0.085, 0.02, 0.035]), color: flat(C.tanDark) });
  head.push({ f: roundCone([0, 1.69, 0.15], [0, 1.65, 0.175], 0.016, 0.022), color: flat(C.tan) });
  const hairC = (q) => ({ rgb: vnoise3(q[0] * 70, q[1] * 70, q[2] * 70) > 0.55 ? C.auburn : C.auburnDark });
  head.push({ f: bumpy(ellipsoid([0, 1.74, -0.03], [0.135, 0.11, 0.13]), 0.035, 30), color: hairC, b: [0, 1.74, -0.03, 0.17] });
  head.push({ f: bumpy(chain([[0, 1.72, -0.08], [0, 1.5, -0.17], [0, 1.3, -0.2]], [0.12, 0.11, 0.07]), 0.03, 26), color: hairC, b: [0, 1.51, -0.15, 0.36] });
  head.push({ f: (px, py, pz) => Math.max(Math.abs(Math.hypot(px, pz - 0.03) - 0.118) - 0.012, Math.abs(py - 1.735) - 0.015), color: flat(C.leather) });
  head.push({ f: chain([[0, 1.6, 0.13], [0, 1.5, 0.175], [0, 1.38, 0.17]], [0.078, 0.048, 0.025]), color: (q) => ({ rgb: (q[1] * 32) % 1 < 0.3 ? C.auburnDark : C.auburn }) });
  head.push({ f: mirror(roundCone([0, 1.645, 0.15], [0.055, 1.6, 0.14], 0.02, 0.012)), color: flat(C.auburn) });

  return model(sk.rootM, [[IDENT, root], [sk.pelvis, pelvis], [sk.chest, chest], [sk.head, head]]);
}

// ------------------------------------------------------------------ animations
const v = (a, b) => add(a, b);
const F = REST.feet, H = REST.hands;
const AXE_UP = { dir: [0.05, 0.35, -0.94], edge: [0, 0.94, 0.35] };      // raised behind the head, edge up
const AXE_DOWN = { dir: [0.02, -0.4, 0.92], edge: [0, -0.92, -0.4] };    // chopped down in front, edge down
const STANCE = { footL: [0.2, 0.08, 0.26], footR: [-0.18, 0.08, -0.22] };
const mixAxe = (a, b, t) => ({ axeDir: lerp3(a.dir, b.dir, t), axeEdge: lerp3(a.edge, b.edge, t) });
// overhead chop: wind-up behind the head, the strike on `impact` (t), then back to rest
function chop(t, impact) {
  const up = keys(t, [[0, 0], [impact - 0.2, 1], [impact - 0.05, 1], [impact, 0]]);
  const down = keys(t, [[impact - 0.15, 0], [impact, 1], [impact + 0.15, 1], [1, 0]]);
  const st = keys(t, [[0, 0], [0.2, 1], [0.8, 1], [1, 0]]);
  const rest = 1 - Math.max(up, down);
  const hR = add(add(mul(H[1], rest), mul([-0.08, 1.98, -0.05], up)), mul([-0.04, 1.08, 0.55], down));
  const hL = add(add(mul(H[0], rest), mul([0.07, 1.84, 0.04], up)), mul([0.08, 1.12, 0.45], down));
  const axeRest = { dir: AXE_REST.dir, edge: AXE_REST.edge };
  const a = up >= down ? mixAxe(axeRest, AXE_UP, up) : mixAxe(axeRest, AXE_DOWN, down);
  return {
    pelvis: { off: [0, -0.06 * st - 0.05 * down, 0.03 * down] },
    chest: { pitch: -0.15 * up + 0.4 * down, yaw: 0.15 * up - 0.1 * down }, head: { pitch: 0.12 * up - 0.15 * down },
    footL: lerp3(F[0], STANCE.footL, st), footR: lerp3(F[1], STANCE.footR, st),
    handR: hR, handL: hL, elbowR: [-0.9, 0.2, 0.3], elbowL: [0.9, 0.2, 0.3],
    x: a,
  };
}

const TAGS = {
  idle: { n: 12, ms: 90, loop: true, pose: (t) => ({
    pelvis: { off: [0, 0.012 * wave(t, 0.25) - 0.02, 0] }, chest: { pitch: 0.04 + 0.025 * wave(t, 0.25) }, head: { pitch: 0.03 * wave(t, 0.5) },
    handL: v(H[0], [0.01 * wave(t), 0.015 * wave(t, 0.25), 0]), handR: v(H[1], [0, 0.012 * wave(t, 0.25), 0]),
  }) },
  walk: { n: 12, ms: 55, loop: true, pose: (t) => {
    const foot = (ph, x) => [x, 0.08 + 0.12 * Math.max(0, Math.cos(2 * Math.PI * ph)), 0.24 * Math.sin(2 * Math.PI * ph)];
    const bob = 0.05 * Math.cos(4 * Math.PI * t) - 0.03;
    return {
      pelvis: { off: [0.02 * wave(t), bob, 0], pitch: 0.08, yaw: 0.14 * wave(t) },
      chest: { yaw: -0.18 * wave(t), pitch: 0.06 }, head: { pitch: -0.05 },
      footL: foot(t, 0.15), footR: foot(t + 0.5, -0.15),
      handL: v(H[0], [0, bob, 0.05 - 0.16 * wave(t)]), handR: v(H[1], [0, bob, 0]),
    };
  } },
  // the basic attack: impact on frame 7 (CONFIG.view.heroSprite.sheets.warrior.impactFrame)
  attack: { n: 12, ms: 45, loop: false, pose: (t) => chop(t, 7 / 11) },
  // War Cry, Riposte, War Banner: the axe raised overhead in both hands, a roar
  block: { n: 12, ms: 55, loop: false, pose: (t) => {
    const k = keys(t, [[0, 0], [0.3, 1], [0.8, 1], [1, 0]]), roar = keys(t, [[0.25, 0], [0.4, 1], [0.75, 1], [0.9, 0]]);
    return {
      pelvis: { off: [0, -0.08 * k, 0] }, chest: { pitch: -0.2 * roar }, head: { pitch: 0.35 * roar },
      footL: lerp3(F[0], [0.26, 0.08, 0.08], k), footR: lerp3(F[1], [-0.26, 0.08, -0.02], k),
      handR: lerp3(H[1], [-0.32, 1.98, 0.1], k), handL: lerp3(H[0], [0.32, 1.98, 0.1], k), elbowR: [-0.9, -0.1, 0.2], elbowL: [0.9, -0.1, 0.2],
      x: mixAxe(AXE_REST, { dir: [1, 0.05, 0], edge: [0, 1, 0.1] }, k),
    };
  } },
  hit: { n: 6, ms: 50, loop: false, pose: (t) => {
    const k = keys(t, [[0, 0], [0.25, 1], [1, 0]]);
    return {
      pelvis: { off: [0, -0.04 * k, -0.07 * k], pitch: -0.1 * k }, chest: { pitch: -0.3 * k, roll: 0.1 * k }, head: { pitch: -0.3 * k },
      handL: v(H[0], [0.08 * k, 0.12 * k, -0.05 * k]), handR: v(H[1], [-0.05 * k, 0.1 * k, -0.05 * k]),
    };
  } },
  // Charge and Leap Slam: crouch, spring up with the axe raised, land chopping
  jump: { n: 10, ms: 45, loop: false, pose: (t) => {
    const crouch = keys(t, [[0, 0], [0.15, 1], [0.3, 0], [0.8, 0], [0.92, 1], [1, 0.4]]), air = keys(t, [[0.15, 0], [0.3, 1], [0.75, 1], [0.85, 0]]);
    const c = chop(keys(t, [[0, 0], [0.3, 0.4], [0.75, 0.55], [0.9, 0.75], [1, 0.8]]), 0.64);
    return {
      ...c,
      root: { lift: [0, 0.25 * Math.sin(Math.PI * keys(t, [[0.2, 0], [0.85, 1]])), 0] },
      pelvis: { off: [0, -0.2 * crouch, 0], pitch: 0.25 * crouch },
      footL: lerp3(STANCE.footL, [0.15, 0.3, 0.12], air), footR: lerp3(STANCE.footR, [-0.15, 0.35, -0.2], air),
    };
  } },
  // staggers back, knees give, falls flat on his back with the axe dropped beside him
  death: { n: 12, ms: 70, loop: false, pose: (t) => {
    const stag = keys(t, [[0, 0], [0.25, 1], [0.5, 1]]), knee = keys(t, [[0.25, 0], [0.5, 1], [0.6, 0.6]]);
    const fall = keys(t, [[0.45, 0], [0.8, 1]]), bounce = keys(t, [[0.8, 0], [0.86, 1], [0.94, 0]]);
    return {
      root: { pivot: [0, 0, -0.05], pitch: -1.5 * fall, lift: [0, 0.12 * fall + 0.04 * bounce, 0.6 * fall] },
      pelvis: { off: [0, -0.25 * knee, -0.08 * stag], pitch: 0.2 * knee - 0.1 * stag },
      chest: { pitch: -0.3 * stag + 0.15 * fall, roll: 0.15 * stag }, head: { pitch: -0.3 * stag, yaw: 0.4 * fall },
      footL: v(F[0], [0, 0, 0.12 * knee]), footR: v(F[1], [0, 0, 0.18 * knee]),
      handL: lerp3(v(H[0], [0.1 * stag, 0.15 * stag, -0.1 * stag]), [0.55, 1.2, -0.1], fall),
      handR: lerp3(v(H[1], [-0.1 * stag, 0.25 * stag, 0]), [-0.55, 1.25, 0.05], fall),
      x: mixAxe(AXE_REST, { dir: [-0.25, -0.95, 0.15], edge: [1, 0, 0.2] }, fall),
    };
  } },
};

export default { name: 'barbarian', file: 'Barbarian.aseprite', TAGS, REST, build: (pose) => build(pose), secondary: (poses) => poses.map(() => ({})) };
