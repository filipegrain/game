// Mage: an old man in a long dark blue robe and wide-brimmed pointed hat, long white hair and beard, casting through
// a gnarled wooden cane with a glowing gem. Rest-pose coordinates are the approved concept (feet at y=0, facing +z,
// left hand on +x).
import { sphere, ellipsoid, roundCone, capsule, chain, mirror, hex, add, sub, mul, norm, lerp3, apply, cross, unapplyDir, IDENT } from './sdf.mjs';
import { scene, solid, skeleton, keys, wave, springTracks } from './rig.mjs';

const C = {
  robe: hex('#2c3d7c'), robeDark: hex('#1c2754'), trim: hex('#b9b49a'), rope: hex('#8b7448'),
  skin: hex('#c8977a'), hair: hex('#f6f4ee'), hat: hex('#283872'), band: hex('#a88a3c'),
  wood: hex('#6e4a2a'), gem: hex('#8fe4ff'), gemHot: hex('#e8fbff'), shoe: hex('#3a2a1e'), orb: hex('#9fe8ff'),
};
const GLOW = (rgb) => () => ({ rgb, glow: true });

const REST = {
  pelvisPivot: [0, 0.9, 0], chestPivot: [0, 1.0, 0], headPivot: [0, 1.42, 0.06],
  hips: [[0.09, 0.88, 0], [-0.09, 0.88, 0]], feet: [[0.1, 0.07, 0.1], [-0.1, 0.07, 0.1]],
  shoulders: [[0.21, 1.3, 0], [-0.21, 1.3, 0]], hands: [[0.3, 1.2, 0.27], [-0.325, 1.03, 0.255]],
  leg: [0.4, 0.42], arm: [0.27, 0.25],
};
const HAIR_TIP = [0, 1.0, -0.14], BEARD_TIP = [0.01, 0.95, 0.18], HAT_TIP = [0.07, 1.99, -0.21];
const lean = { chest: 0.1, head: -0.1 };   // the old man's stoop, added to every pose

function build(pose, sec) {
  const sk = skeleton(REST, pose), x = pose.x || {}, groups = [];
  const limb = [];

  // feet and legs: only the shoe tips show under the robe, legs when it lifts
  const floor = Math.min(sk.L.foot[1], sk.R.foot[1]) - 0.07;
  for (const s of [sk.L, sk.R]) {
    limb.push({ f: chain([s.hip, s.knee, s.foot], [0.07, 0.055, 0.045]), color: solid(C.robeDark) });
    limb.push({ f: ellipsoid(add(s.foot, [0, -0.035, 0.06]), [0.06, 0.04, 0.09]), color: solid(C.shoe) });
  }
  // the robe: a bell from the shoulders to the ground that follows the feet, flaring as it lifts
  const avg = lerp3(sk.L.foot, sk.R.foot, 0.5), top = apply(sk.chest, [0, 1.3, 0.02]);
  const hem = [avg[0] * 0.7, floor + 0.12, (avg[2] - 0.1) * 0.6 - 0.02], flare = x.flare || 0;
  const bell = roundCone(hem, top, 0.34 + flare, 0.17);
  limb.push({ f: (px, py, pz) => Math.max(bell(px, py, pz), floor - py),
    color: (q) => {
      if (q[1] < floor + 0.08) return { rgb: C.trim };
      const front = q[2] - hem[2] > 0.1 && Math.abs(q[0] - hem[0]) < 0.028 && q[1] < 0.95;
      return { rgb: front ? C.trim : q[2] - hem[2] < -0.07 ? C.robeDark : C.robe };
    } });
  // sleeves bell out toward the wrists; hands peek out
  for (const s of [sk.L, sk.R]) {
    const wrist = lerp3(s.elbow, s.hand, 0.82);
    limb.push({ f: chain([s.sh, s.elbow, wrist], [0.075, 0.08, 0.095]), color: solid(C.robe) });
    limb.push({ f: sphere(add(s.hand, mul(norm(sub(s.hand, s.elbow)), 0.01)), 0.045), color: solid(C.skin) });
  }
  // cane in the right hand: shaft, a curled head and the gem it cradles
  const dir = norm(x.caneDir || [0, 1, -0.01]), side = norm(cross(dir, [0, 0, 1])), fwd = cross(side, dir);
  const grip = sk.R.hand, bottom = add(grip, mul(dir, -1.03)), tip = add(grip, mul(dir, 0.69));
  const at = (o) => add(add(add(tip, mul(side, o[0])), mul(dir, o[1])), mul(fwd, o[2]));
  limb.push({ f: chain([bottom, lerp3(bottom, tip, 0.35), lerp3(bottom, tip, 0.7), tip], [0.024, 0.026, 0.028, 0.03]), color: solid(C.wood) });
  limb.push({ f: chain([tip, at([0.06, 0.1, 0]), at([0.04, 0.2, -0.02]), at([-0.04, 0.18, -0.02]), at([-0.05, 0.1, 0])], [0.03, 0.028, 0.026, 0.022, 0.018]), color: solid(C.wood) });
  const glow = x.glow ?? 0.3, gem = at([0.005, 0.115, -0.005]);
  limb.push({ f: sphere(gem, 0.042 * (1 + 0.6 * glow)), color: GLOW(lerp3(C.gem, C.gemHot, glow)) });
  if (x.orb > 0.005) limb.push({ f: sphere(add(sk.L.hand, [0, 0.03, 0.08]), x.orb), color: GLOW(C.orb) });
  if (x.burst > 0.01) limb.push({ f: ellipsoid([bottom[0], 0.01, bottom[2]], [0.6 * x.burst, 0.02, 0.6 * x.burst]), color: GLOW(lerp3(C.orb, C.gemHot, 0.4)) });
  // long hair down the back and a long beard, their tips on springs
  const hb = apply(sk.head, [0, 1.54, 0]), hm = add(apply(sk.chest, [0, 1.27, -0.09]), mul(sec.hair.off, 0.5));
  limb.push({ f: chain([hb, hm, add(apply(sk.chest, HAIR_TIP), sec.hair.off)], [0.1, 0.09, 0.07]), color: solid(C.hair, 0.05) });
  const bb = apply(sk.head, [0, 1.46, 0.15]), bm = add(apply(sk.head, [0, 1.3, 0.2]), mul(sec.beard.off, 0.4));
  limb.push({ f: chain([bb, bm, add(apply(sk.chest, [0, 1.08, 0.2]), mul(sec.beard.off, 0.8)), add(apply(sk.chest, BEARD_TIP), sec.beard.off)],
    [0.09, 0.085, 0.05, 0.02]), color: solid(C.hair, 0.05) });
  groups.push([IDENT, limb]);

  groups.push([sk.pelvis, [
    { f: ellipsoid([0, 0.98, 0.02], [0.215, 0.03, 0.175]), color: solid(C.rope) },
    { f: capsule([0.06, 0.97, 0.17], [0.09, 0.72, 0.19], 0.014), color: solid(C.rope) },
  ]]);
  groups.push([sk.chest, [
    { f: ellipsoid([0, 1.3, 0.01], [0.24, 0.13, 0.15]), color: (q) => {
      const v = Math.abs(q[0]) - (1.38 - q[1]) * 0.35;
      return { rgb: q[1] < 1.4 && q[2] > 0.08 && Math.abs(v) < 0.02 ? C.trim : C.robe };
    } },
  ]]);
  // head: nose, moustache, brows, side hair, the hat with its bent tip on a spring
  const hatTip = add(HAT_TIP, unapplyDir(sk.head, sec.hat.off));
  groups.push([sk.head, [
    { f: sphere([0, 1.52, 0.09], 0.1), color: solid(C.skin) },
    { f: sphere([0, 1.51, 0.195], 0.028), color: solid(C.skin) },
    { f: ellipsoid([0, 1.475, 0.18], [0.085, 0.028, 0.04]), color: solid(C.hair) },
    { f: mirror(ellipsoid([0.04, 1.56, 0.17], [0.04, 0.016, 0.03])), color: solid(C.hair) },
    { f: mirror(roundCone([0.085, 1.53, 0.05], [0.14, 1.22, 0.02], 0.05, 0.03)), color: solid(C.hair) },
    { f: ellipsoid([0, 1.615, 0.06], [0.235, 0.02, 0.235]), color: solid(C.hat) },
    { f: chain([[0, 1.61, 0.05], [0, 1.84, 0], [0.03, 1.96, -0.1], hatTip], [0.125, 0.07, 0.033, 0.012]),
      color: (q) => q[1] > 1.635 && q[1] < 1.68 ? { rgb: C.band, spec: 0.4 } : { rgb: C.hat } },
  ]]);
  return scene(sk.rootM, groups);
}

function secondaryOf(poses, dt, loop) {
  const track = springTracks(poses.map((p) => skeleton(REST, withLean(p))), dt, loop);
  const hair = track('chest', HAIR_TIP, { k: 45, c: 6 }, 0.3), beard = track('chest', BEARD_TIP, { k: 60, c: 6 }, 0.2);
  const hat = track('head', HAT_TIP, { k: 90, c: 7 }, 0.12);
  return poses.map((_, i) => ({ hair: hair[i], beard: beard[i], hat: hat[i] }));
}

// the stoop rides on top of every animation's chest and head
function withLean(p) {
  return { ...p, chest: { ...(p.chest || {}), pitch: (p.chest?.pitch || 0) + lean.chest }, head: { ...(p.head || {}), pitch: (p.head?.pitch || 0) + lean.head } };
}

// ------------------------------------------------------------------ animations
const v = add, F = REST.feet, H = REST.hands;
const TAGS = {
  idle: { n: 12, ms: 100, loop: true, pose: (t) => ({
    pelvis: { off: [0, 0.006 * wave(t, 0.25), 0] },
    chest: { pitch: 0.025 * wave(t, 0.25), off: [0, 0.006 * wave(t, 0.25), 0] },
    head: { pitch: 0.03 * wave(t, 0.5), yaw: 0.05 * wave(t) },
    handL: v(H[0], [0.01 * wave(t), 0.02 * wave(t, 0.25), 0]), handR: v(H[1], [0, 0.006 * wave(t, 0.25), 0]),
    x: { glow: 0.3 + 0.2 * wave(t) },
  }) },
  walk: { n: 12, ms: 55, loop: true, pose: (t) => {
    const foot = (ph, x) => [x, 0.07 + 0.07 * Math.max(0, Math.cos(2 * Math.PI * ph)), 0.08 + 0.17 * Math.sin(2 * Math.PI * ph)];
    const bob = 0.022 * Math.cos(4 * Math.PI * t) - 0.012;
    return {
      pelvis: { off: [0.012 * wave(t), bob, 0.02], yaw: 0.1 * wave(t), pitch: 0.05 },
      chest: { yaw: -0.12 * wave(t), pitch: 0.05 },
      head: { yaw: 0.05 * wave(t) },
      footL: foot(t, 0.1), footR: foot(t + 0.5, -0.1),
      handL: v(H[0], [0, bob - 0.04, 0.08 * wave(t, 0.5)]), handR: v(H[1], [0, bob, 0.1 * wave(t)]),
      x: { caneDir: [0, 1, -0.22 * wave(t)], glow: 0.35, flare: 0.02 },
    };
  } },
  // basic attack: the cane swings forward and the gem flares on frame 6 (sheets.mage.impactFrame), the fireball
  attack: { n: 12, ms: 45, loop: false, pose: (t) => {
    const back = keys(t, [[0, 0], [0.35, 1], [0.5, 0]]), thrust = keys(t, [[0.35, 0], [0.545, 1], [0.7, 1], [1, 0]]);
    return {
      pelvis: { off: [0, 0, 0.05 * thrust], yaw: 0.25 * back - 0.2 * thrust },
      chest: { pitch: -0.1 * back + 0.22 * thrust, yaw: 0.3 * back - 0.3 * thrust },
      head: { pitch: -0.1 * thrust },
      footR: v(F[1], [0, 0, 0.12 * thrust]),
      handR: lerp3(lerp3(H[1], [-0.3, 1.3, 0.08], back), [-0.18, 1.3, 0.52], thrust),
      handL: v(H[0], [0.04 * thrust, -0.08 * thrust, -0.08 * thrust]),
      x: { caneDir: lerp3(lerp3([0, 1, -0.01], [0.1, 1, -0.35], back), [0.05, 0.45, 0.9], thrust),
        glow: keys(t, [[0, 0.3], [0.45, 0.8], [0.545, 1], [0.7, 0.7], [1, 0.3]]) },
    };
  } },
  // skills: an orb gathers in the left palm and is thrust forward
  spell: { n: 12, ms: 55, loop: false, pose: (t) => {
    const gather = keys(t, [[0, 0], [0.4, 1]]), push = keys(t, [[0.4, 0], [0.5, 1], [0.75, 1], [1, 0]]);
    return {
      chest: { pitch: 0.15 * push - 0.05 * gather, yaw: -0.2 * push },
      head: { pitch: -0.05 * push },
      footL: v(F[0], [0, 0, 0.1 * push]),
      handL: lerp3(lerp3(H[0], [0.18, 1.22, 0.22], gather), [0.12, 1.38, 0.62], push),
      handR: v(H[1], [0, 0.03 * gather, 0]),
      x: { orb: t < 0.5 ? 0.09 * gather : 0.09 * keys(t, [[0.5, 1], [0.72, 0]]), glow: 0.3 + 0.5 * gather * (1 - keys(t, [[0.6, 0], [1, 1]])) },
    };
  } },
  // big skills: the cane is raised in both hands and driven into the ground, a ring of light bursting from it
  spell2: { n: 12, ms: 60, loop: false, pose: (t) => {
    const up = keys(t, [[0, 0], [0.38, 1], [0.48, 0]]), slam = keys(t, [[0.38, 0], [0.52, 1], [0.8, 1], [1, 0]]);
    return {
      pelvis: { off: [0, -0.13 * slam + 0.03 * up, 0.04 * slam], pitch: 0.15 * slam },
      chest: { pitch: -0.2 * up + 0.3 * slam },
      head: { pitch: -0.2 * up },
      footR: v(F[1], [0, 0, 0.1 * slam]), footL: v(F[0], [0.04 * slam, 0, -0.06 * slam]),
      handR: lerp3(lerp3(H[1], [-0.1, 1.72, 0.14], up), [-0.06, 0.98, 0.45], slam),
      handL: lerp3(lerp3(H[0], [0.04, 1.6, 0.17], up), [0.05, 1.13, 0.44], slam),
      elbowL: [0.7, -0.3, -0.3],
      x: { caneDir: lerp3([0, 1, -0.01], [0, 1, 0.3], slam), glow: 0.3 + 0.7 * Math.max(up, slam * (1 - keys(t, [[0.8, 0], [1, 1]]))),
        burst: slam > 0.95 ? keys(t, [[0.5, 0.2], [0.75, 1], [0.95, 0]]) : 0 },
    };
  } },
  hit: { n: 6, ms: 50, loop: false, pose: (t) => {
    const k = keys(t, [[0, 0], [0.25, 1], [1, 0]]);
    return {
      pelvis: { off: [0, -0.03 * k, -0.06 * k] }, chest: { pitch: -0.3 * k, roll: 0.08 * k }, head: { pitch: -0.3 * k },
      handL: v(H[0], [0.08 * k, 0.1 * k, -0.08 * k]), handR: v(H[1], [0, 0.06 * k, -0.05 * k]),
      x: { glow: 0.3 - 0.2 * k },
    };
  } },
  // blink / dash motions: a crouch, a float with the robe flaring, a landing
  jump: { n: 10, ms: 45, loop: false, pose: (t) => {
    const crouch = keys(t, [[0, 0], [0.15, 1], [0.3, 0], [0.75, 0], [0.88, 1], [1, 0]]);
    const lift = 0.35 * Math.sin(Math.PI * keys(t, [[0.15, 0], [0.85, 1]]));
    return {
      root: { lift: [0, lift, 0] },
      pelvis: { off: [0, -0.12 * crouch, 0], pitch: 0.2 * crouch },
      chest: { pitch: 0.25 * crouch - 0.1 * lift },
      footL: v(F[0], [0, 0.05 * lift, -0.1 * lift]), footR: v(F[1], [0, 0.1 * lift, -0.15 * lift]),
      handL: v(H[0], [0.12 * lift, 0.15 * lift, -0.1 * lift]),
      x: { flare: 0.25 * lift, glow: 0.3 + lift, caneDir: [0, 1, -0.4 * lift] },
    };
  } },
  // knees give, then he topples forward onto his face, the cane falling with him
  death: { n: 12, ms: 80, loop: false, pose: (t) => {
    const stag = keys(t, [[0, 0], [0.2, 1], [0.4, 0.5]]), knee = keys(t, [[0.15, 0], [0.45, 1]]);
    const fall = keys(t, [[0.45, 0], [0.8, 1]]), bounce = keys(t, [[0.8, 0], [0.86, 1], [0.94, 0]]);
    return {
      root: { pivot: [0, 0, 0.12], pitch: 1.45 * fall, lift: [0, 0.14 * fall + 0.03 * bounce, -0.55 * fall] },
      pelvis: { off: [0, -0.3 * knee, 0.05 * knee], pitch: 0.2 * knee },
      chest: { pitch: -0.25 * stag + 0.2 * knee }, head: { pitch: -0.3 * stag + 0.2 * fall },
      footL: v(F[0], [0, 0, -0.1 * knee]), footR: v(F[1], [0, 0, -0.05 * knee]),
      handL: lerp3(H[0], [0.4, 1.15, 0.45], fall), handR: lerp3(H[1], [-0.42, 1.1, 0.4], fall),
      x: { glow: 0.3 * (1 - fall), flare: -0.14 * fall, caneDir: lerp3([0, 1, -0.01], [-0.4, 1, 0.3], fall) },
    };
  } },
};

export default { name: 'mage', file: 'Mage.aseprite', TAGS, REST, build: (pose, sec) => build(withLean(pose), sec), secondary: secondaryOf };
