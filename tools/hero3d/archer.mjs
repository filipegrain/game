// Archer: a female elf in dark green and gold, long white hair, wooden recurve bow in the left hand.
// Rest-pose coordinates are the approved concept (feet at y=0, facing +z, left hand on +x).
import { sphere, ellipsoid, roundCone, capsule, clipBelow, chain, mirror, arc, hex, add, sub, mul, norm, lerp3, apply, IDENT } from './sdf.mjs';
import { scene, solid, skeleton, keys, wave, springTracks } from './rig.mjs';

const C = {
  skin: hex('#efc4a6'), hair: hex('#f1f0f4'), green: hex('#1e4a2c'), greenDark: hex('#143320'), gold: hex('#d1a83e'),
  boot: hex('#4b3020'), bow: hex('#7d5530'), string: hex('#e6e1d2'), quiver: hex('#5a3a22'), fletch: hex('#e8e2cf'),
  eye: hex('#2e8f5a'), shaft: hex('#a07a4c'), steel: hex('#c9ccd2'), magic: hex('#bff7c9'),
};
const GOLD = solid(C.gold, 0.5);

const REST = {
  pelvisPivot: [0, 0.9, 0], chestPivot: [0, 1.02, 0], headPivot: [0, 1.45, 0.02],
  hips: [[0.085, 0.86, 0], [-0.085, 0.86, 0]], feet: [[0.11, 0.07, 0.06], [-0.12, 0.07, -0.03]],
  shoulders: [[0.16, 1.32, 0], [-0.16, 1.32, 0]], hands: [[0.31, 1.04, 0.2], [-0.22, 0.92, 0.05]],
  leg: [0.4, 0.41], arm: [0.27, 0.26],
};
const BREAST = [[0.072, 1.235, 0.095], [-0.072, 1.235, 0.095]], BREAST_R = 0.1;
const HAIR_MID = [0, 1.25, -0.13], HAIR_TIP = [0, 0.95, -0.12];
const BOW_AX = norm([0.24, 0.97, 0]), BOW_OUT = norm([0.97, -0.24, 0]);

// ------------------------------------------------------------------ build one posed frame
function build(pose, sec) {
  const sk = skeleton(REST, pose), x = pose.x || {};
  const groups = [];

  // limbs, bow, arrow and the springy hair live in root space
  const limb = [];
  for (const s of [sk.L, sk.R]) {
    const cuff = lerp3(s.knee, s.foot, 0.12);
    limb.push({ f: chain([s.hip, s.knee, cuff], [0.078, 0.05, 0.047]), color: solid(C.skin) });
    limb.push({ f: capsule(lerp3(s.knee, s.foot, 0.1), lerp3(s.knee, s.foot, 0.15), 0.054), color: GOLD });
    limb.push({ f: roundCone(cuff, s.foot, 0.05, 0.042), color: solid(C.boot) });
    limb.push({ f: roundCone(add(s.foot, [0, -0.03, -0.02]), add(s.foot, [0, -0.04, 0.13]), 0.042, 0.035), color: solid(C.boot) });
    // arm with a green bracer and gold cuffs on the forearm
    limb.push({ f: chain([s.sh, s.elbow, s.hand], [0.04, 0.034, 0.03]), color: solid(C.skin) });
    const b0 = lerp3(s.elbow, s.hand, 0.15), b1 = lerp3(s.elbow, s.hand, 0.85);
    limb.push({ f: roundCone(b0, b1, 0.04, 0.035), color: solid(C.green) });
    limb.push({ f: capsule(lerp3(s.elbow, s.hand, 0.12), lerp3(s.elbow, s.hand, 0.18), 0.043), color: GOLD });
    limb.push({ f: capsule(lerp3(s.elbow, s.hand, 0.82), lerp3(s.elbow, s.hand, 0.88), 0.038), color: GOLD });
    limb.push({ f: sphere(s.hand, 0.032), color: solid(C.skin) });
  }
  // bow through the left hand: axis up the limbs, belly away from the string; the string meets the nock when drawn
  const grip = sk.L.hand, ax = norm(x.bowAx || BOW_AX), out = norm(x.bowOut || BOW_OUT);
  const bowAt = (t) => { const bend = -0.13 * t * t + (Math.abs(t) > 0.85 ? 0.04 * (Math.abs(t) - 0.85) / 0.15 : 0); return add(add(grip, mul(ax, 0.64 * t)), mul(out, bend)); };
  limb.push({ f: arc(bowAt, 8, (t) => 0.025 - 0.014 * Math.abs(t)), color: solid(C.bow) });
  const top = bowAt(1), bot = bowAt(-1);
  const nock = x.draw > 0 ? sk.R.hand : lerp3(top, bot, 0.5);
  limb.push({ f: capsule(top, nock, 0.005), color: solid(C.string) });
  limb.push({ f: capsule(nock, bot, 0.005), color: solid(C.string) });
  if (x.arrow) {
    const dir = norm(sub(grip, nock)), tip = add(nock, mul(dir, 0.82)), glow = x.arrow === 'magic';
    limb.push({ f: capsule(nock, tip, 0.008), color: glow ? () => ({ rgb: C.magic, glow: true }) : solid(C.shaft) });
    limb.push({ f: roundCone(tip, add(tip, mul(dir, 0.06)), 0.018, 0.002), color: glow ? () => ({ rgb: C.magic, glow: true }) : solid(C.steel, 0.6) });
    limb.push({ f: roundCone(add(nock, mul(dir, 0.02)), add(nock, mul(dir, 0.12)), 0.012, 0.02), color: solid(C.fletch) });
  }
  // long hair: from the back of the head, its middle and tip trailing on springs
  const hb = apply(sk.head, [0, 1.57, -0.03]);
  const hm = add(apply(sk.chest, HAIR_MID), mul(sec.hair.off, 0.5)), ht = add(apply(sk.chest, HAIR_TIP), sec.hair.off);
  limb.push({ f: chain([hb, hm, ht], [0.097, 0.085, 0.058]), color: solid(C.hair, 0.05) });
  groups.push([IDENT, limb]);

  // hips: short flared skirt (gold hem), gold belt, bare midriff
  groups.push([sk.pelvis, [
    { f: (px, py, pz) => Math.max(clipBelow(roundCone([0, 0.985, 0], [0, 0.89, 0.01], 0.13, 0.175 + (x.skirtFlare || 0)), 0.85)(px, py, pz), py - 0.975),
      color: (q) => q[1] < 0.875 ? { rgb: C.gold, spec: 0.5 } : { rgb: q[2] < -0.05 ? C.greenDark : C.green } },
    { f: ellipsoid([0, 0.965, 0], [0.15, 0.03, 0.12]), color: GOLD },
    { f: ellipsoid([0, 1.06, 0], [0.105, 0.1, 0.08]), color: solid(C.skin) },
  ]]);
  // chest: band under the bust, shoulders, gold shoulder guard and straps, neck, quiver on the back
  groups.push([sk.chest, [
    { f: ellipsoid([0, 1.2, 0], [0.135, 0.12, 0.095]), color: (q) => ({ rgb: q[1] > 1.17 ? C.green : C.skin }) },
    { f: ellipsoid([0, 1.33, -0.01], [0.165, 0.05, 0.075]), color: solid(C.skin) },
    { f: mirror(capsule([0.1, 1.27, 0.07], [0.1, 1.37, -0.02], 0.014)), color: GOLD },
    { f: ellipsoid([0.17, 1.345, -0.005], [0.075, 0.045, 0.075]), color: GOLD },
    { f: capsule([0, 1.35, 0], [0, 1.45, 0.02], 0.035), color: solid(C.skin) },
    { f: roundCone([-0.1, 1.4, -0.13], [0.08, 0.93, -0.12], 0.048, 0.055), color: solid(C.quiver) },
    { f: capsule([-0.1, 1.42, -0.13], [-0.14, 1.53, -0.13], 0.02), color: solid(C.fletch) },
    { f: capsule([-0.07, 1.42, -0.14], [-0.08, 1.55, -0.15], 0.018), color: solid(C.fletch) },
  ]]);
  // each breast rides the chest on its own spring and stretches along its motion like a balloon
  BREAST.forEach((c, i) => {
    const s = sec.breast[i], st = Math.max(-0.22, Math.min(0.22, s.vel[1] * 0.12));
    const Mb = { R: sk.chest.R, t: add(sk.chest.t, s.off) };
    groups.push([Mb, [{
      f: ellipsoid(c, [BREAST_R * (1 - st * 0.45), BREAST_R * (1 + st), BREAST_R * (1 - st * 0.45)]),
      // the top covers the lower half of each breast, with a gold edge
      color: (q) => { const dy = q[1] - c[1]; return dy < 0.01 ? { rgb: C.green } : dy < 0.023 ? { rgb: C.gold, spec: 0.5 } : { rgb: C.skin }; },
    }]]);
  });
  // head: face under a white fringe, long pointed ears, locks behind the ears
  groups.push([sk.head, [
    { f: sphere([0, 1.54, 0.03], 0.09), color: (q) => {
      const [hx, hy, hz] = q;
      if (hz < -0.01 || hy > 1.605 || (hy > 1.58 && Math.abs(hx) > 0.04)) return { rgb: C.hair, spec: 0.05 };
      if (hy > 1.535 && hy < 1.556 && Math.abs(hx) > 0.02 && Math.abs(hx) < 0.05 && hz > 0.08) return { rgb: C.eye };
      return { rgb: C.skin };
    } },
    { f: mirror(roundCone([0.08, 1.54, 0.02], [0.2, 1.63, -0.04], 0.024, 0.004)), color: solid(C.skin) },
    { f: mirror(roundCone([0.07, 1.56, -0.01], [0.13, 1.22, -0.02], 0.04, 0.025)), color: solid(C.hair, 0.05) },
  ]]);
  return scene(sk.rootM, groups);
}

// ------------------------------------------------------------------ animations
// Every tag: frames n, ms per frame, loop?, pose(t) with t in [0, 1) for loops and [0, 1] for one-shots.
// Hand and foot targets are in root space (hero facing +z, left hand +x).
const v = (a, b) => add(a, b);
const F = REST.feet, H = REST.hands;

const TAGS = {
  idle: { n: 12, ms: 90, loop: true, pose: (t) => ({
    pelvis: { off: [0.015 * wave(t), 0.008 * wave(t, 0.25), 0], roll: 0.03 * wave(t) },
    chest: { pitch: -0.025 * wave(t, 0.25), roll: -0.02 * wave(t), off: [0, 0.008 * wave(t, 0.25), 0] },
    head: { pitch: 0.03 * wave(t, 0.5), roll: 0.02 * wave(t) },
    handL: v(H[0], [0.01 * wave(t), 0.015 * wave(t, 0.25), 0]), handR: v(H[1], [0, 0.015 * wave(t, 0.3), 0.01 * wave(t)]),
  }) },
  walk: { n: 12, ms: 50, loop: true, pose: (t) => {
    const foot = (ph, x) => [x, 0.07 + 0.11 * Math.max(0, Math.cos(2 * Math.PI * ph)), 0.02 + 0.24 * Math.sin(2 * Math.PI * ph)];
    const bob = 0.055 * Math.cos(4 * Math.PI * t) - 0.025;
    return {
      pelvis: { off: [0.02 * wave(t), bob, 0], pitch: 0.12, yaw: 0.16 * wave(t), roll: 0.05 * wave(t) },
      chest: { yaw: -0.22 * wave(t), pitch: 0.02 },
      head: { yaw: 0.06 * wave(t), pitch: -0.08 },
      footL: foot(t, 0.1), footR: foot(t + 0.5, -0.1),
      handL: v(H[0], [0, bob, 0.04 - 0.1 * wave(t)]), handR: v([-0.2, 0.98, 0.04], [0, bob, 0.2 * wave(t)]),
      x: { bowAx: [0.24, 0.97, 0.15 * wave(t)] },
    };
  } },
  // draw from the hip, anchor at the chin, release on frame 7 (CONFIG.view.heroSprite.sheets.archer.impactFrame)
  attack: { n: 12, ms: 45, loop: false, pose: (t) => shot(t, 7 / 11, false) },
  // skill cast: a high shot with a glowing arrow, released on frame 6
  attack2: { n: 12, ms: 50, loop: false, pose: (t) => shot(t, 6 / 11, true) },
  hit: { n: 6, ms: 50, loop: false, pose: (t) => {
    const k = keys(t, [[0, 0], [0.25, 1], [1, 0]]);
    return {
      pelvis: { off: [0, -0.04 * k, -0.07 * k], pitch: -0.1 * k },
      chest: { pitch: -0.35 * k, roll: 0.1 * k }, head: { pitch: -0.35 * k },
      handL: v(H[0], [0.08 * k, 0.12 * k, -0.05 * k]), handR: v(H[1], [-0.1 * k, 0.2 * k, 0]),
    };
  } },
  // Tumble and other dashes: a tucked forward flip
  jump: { n: 10, ms: 45, loop: false, pose: (t) => {
    const crouch = keys(t, [[0, 0], [0.12, 1], [0.25, 0.2], [0.75, 0.2], [0.88, 1], [1, 0]]);
    const flip = keys(t, [[0.15, 0], [0.85, 2 * Math.PI]]), lift = 0.5 * Math.sin(Math.PI * keys(t, [[0.15, 0], [0.85, 1]]));
    const tuck = keys(t, [[0.15, 0], [0.3, 1], [0.7, 1], [0.85, 0]]);
    return {
      root: { pivot: [0, 0.7, 0], pitch: flip, lift: [0, lift, 0] },
      pelvis: { off: [0, -0.18 * crouch + 0.1 * tuck, 0], pitch: 0.3 * crouch },
      chest: { pitch: 0.4 * crouch + 0.5 * tuck },
      head: { pitch: 0.3 * tuck },
      footL: lerp3(F[0], [0.1, 0.55, 0.3], tuck), footR: lerp3(F[1], [-0.1, 0.55, 0.28], tuck),
      handL: lerp3(v(H[0], [0, -0.14 * crouch, 0.14 * crouch]), [0.18, 0.75, 0.38], tuck), handR: lerp3(v(H[1], [0, -0.14 * crouch, 0.14 * crouch]), [-0.16, 0.78, 0.36], tuck),
    };
  } },
  // staggers back, knees give, falls flat on her back; the last frames hold while the springs settle
  death: { n: 12, ms: 70, loop: false, pose: (t) => {
    const stag = keys(t, [[0, 0], [0.25, 1], [0.5, 1]]), knee = keys(t, [[0.25, 0], [0.5, 1], [0.6, 0.6]]);
    const fall = keys(t, [[0.45, 0], [0.8, 1]]), bounce = keys(t, [[0.8, 0], [0.86, 1], [0.94, 0]]);
    return {
      root: { pivot: [0, 0, -0.05], pitch: -1.5 * fall, lift: [0, 0.11 * fall + 0.04 * bounce, 0.55 * fall] },
      pelvis: { off: [0, -0.25 * knee, -0.08 * stag], pitch: 0.2 * knee - 0.1 * stag },
      chest: { pitch: -0.3 * stag + 0.15 * fall, roll: 0.15 * stag },
      head: { pitch: -0.3 * stag, yaw: 0.4 * fall },
      footL: v(F[0], [0, 0, 0.12 * knee]), footR: v(F[1], [0, 0, 0.18 * knee]),
      handL: lerp3(v(H[0], [0.1 * stag, 0.15 * stag, -0.1 * stag]), [0.5, 1.15, -0.1], fall),
      handR: lerp3(v(H[1], [-0.1 * stag, 0.25 * stag, 0]), [-0.5, 1.2, 0.05], fall),
    };
  } },
};

function shot(t, release, high) {
  const draw = t < release ? keys(t, [[0.05, 0], [release - 0.15, 1]]) : 0;
  const raise = keys(t, [[0, 0], [0.2, 1], [release + 0.12, 1], [1, 0]]);
  const after = keys(t, [[release - 0.01, 0], [release + 0.06, 1], [release + 0.25, 0.4], [1, 0]]);
  const aimY = high ? 1.62 : 1.36, aimZ = high ? 0.46 : 0.56;
  const grip = lerp3(H[0], [0.06, aimY, aimZ], raise);
  const nock = [0.03, aimY - 0.04, aimZ - 0.08], anchor = [-0.04, 1.45, 0.02];
  const handR = lerp3(lerp3(H[1], nock, keys(t, [[0, 0], [0.18, 1]])), anchor, draw);
  const out = high ? [0, 0.55, 0.83] : [0, 0, 1];
  return {
    pelvis: { yaw: -0.4 * raise, pitch: -0.04 * raise },
    chest: { yaw: -0.55 * raise, pitch: -0.06 * draw },
    head: { yaw: 0.55 * raise, pitch: high ? -0.2 * raise : 0 },
    footL: lerp3(F[0], [0.13, 0.07, 0.16], raise), footR: lerp3(F[1], [-0.13, 0.07, -0.14], raise),
    handL: grip, handR: t >= release ? add(anchor, [-0.1 * after, 0.03 * after, -0.08 * after]) : handR,
    elbowR: [-0.6, 0.2, -0.8],
    x: {
      draw: t < release ? Math.max(draw, keys(t, [[0, 0], [0.18, 1]])) : 0,
      arrow: t < release && t > 0.08 ? (high ? 'magic' : true) : false,
      bowAx: lerp3(BOW_AX, high ? [0.1, 0.83, -0.55] : norm([0.15, 1, 0]), raise),
      bowOut: lerp3(BOW_OUT, out, raise),
    },
  };
}

export default { name: 'archer', file: 'Archer.aseprite', TAGS, REST, build, secondary: secondaryOf };

// springs over a whole tag: each breast and the hair tip lag behind the body (world space, so flips and falls swing
// them too), applied as root-space offsets and capped so they never leave the body
function secondaryOf(poses, dt, loop) {
  const track = springTracks(poses.map((p) => skeleton(REST, p)), dt, loop);
  const br = [track('chest', BREAST[0], { k: 42, c: 1.6 }, 0.085, 1.8), track('chest', BREAST[1], { k: 48, c: 1.5 }, 0.085, 1.8)];
  const hair = track('chest', HAIR_TIP, { k: 40, c: 5 }, 0.18);
  return poses.map((_, i) => ({ breast: [br[0][i], br[1][i]], hair: hair[i] }));
}
