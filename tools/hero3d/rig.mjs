// Rigging for the hero models: a pose (plain numbers per bone, plus foot and hand targets) becomes bone transforms
// and solved limb joints; keyframe tracks drive the poses and damped springs add follow-through (hair, chest).
import { IDENT, rot, bone, apply, inverter, ik, add, sub, mul, unapplyDir } from './sdf.mjs';

// ------------------------------------------------------------------ posed scene
// groups: [[M (group rest space -> root space), parts: [{ f, color }]]]; rootM: root space -> world.
// map() returns the nearest part with the query point in that part's group space (for position-based colouring).
export function scene(rootM, groups) {
  const toRoot = inverter(rootM), inv = groups.map(([M]) => inverter(M));
  return {
    map(x, y, z) {
      const r = toRoot(x, y, z);
      let d = 1e9, part = null, q = null;
      for (let g = 0; g < groups.length; g++) {
        const p = inv[g](r[0], r[1], r[2]), parts = groups[g][1];
        for (let k = 0; k < parts.length; k++) {
          const v = parts[k].f(p[0], p[1], p[2]);
          if (v < d) { d = v; part = parts[k]; q = p; }
        }
      }
      return { d, part, q };
    },
  };
}

// a part colour: flat `rgb` with an optional specular share
export const solid = (rgb, spec = 0) => () => ({ rgb, spec });

// ------------------------------------------------------------------ keyframes
const smooth = (t) => t * t * (3 - 2 * t);
// value at t from [[t0, v0], [t1, v1], ...] (numbers or arrays), eased between keys and held past the ends
export function keys(t, track) {
  if (t <= track[0][0]) return track[0][1];
  for (let i = 1; i < track.length; i++) {
    const [t1, v1] = track[i], [t0, v0] = track[i - 1];
    if (t <= t1) {
      const u = smooth((t - t0) / ((t1 - t0) || 1));
      return Array.isArray(v0) ? v0.map((a, j) => a + (v1[j] - a) * u) : v0 + (v1 - v0) * u;
    }
  }
  return track[track.length - 1][1];
}
export const wave = (t, phase = 0, cycles = 1) => Math.sin(2 * Math.PI * (t * cycles + phase));

// ------------------------------------------------------------------ springs
// Follow-through for a point riding on the body: `anchor(i)` is where the point rests at frame i (root space); the
// spring lags behind it. Loops run three cycles and keep the last so frame n-1 flows into frame 0; one-shots start
// at rest. Returns per-frame { off: spring - anchor, vel }.
export function spring(n, dt, loop, anchor, { k = 120, c = 6, gravity = 0 } = {}) {
  const sub_ = 12, h = dt / sub_, out = new Array(n);
  let x = anchor(0), v = [0, 0, 0];
  const cycles = loop ? 3 : 1;
  for (let cyc = 0; cyc < cycles; cyc++) for (let i = 0; i < n; i++) {
    const a0 = anchor(i), a1 = anchor(loop ? (i + 1) % n : Math.min(n - 1, i + 1));
    for (let s = 0; s < sub_; s++) {
      const a = add(a0, mul(sub(a1, a0), s / sub_));
      const acc = add(sub(mul(sub(a, x), k), mul(v, c)), [0, -gravity, 0]);
      v = add(v, mul(acc, h)); x = add(x, mul(v, h));
    }
    if (cyc === cycles - 1) out[i] = { off: sub(x, a1), vel: v };
  }
  return out;
}

// ------------------------------------------------------------------ skeleton
// rest: { pelvisPivot, chestPivot, headPivot, hips: [L, R], shoulders: [L, R], leg: [thigh, shin], arm: [upper, fore] }
// (L is +x, the hero's left). A pose may omit anything; feet and hands default to their rest targets.
export function skeleton(rest, pose) {
  const P = (b) => pose[b] || {};
  const root = P('root'), pel = P('pelvis'), ch = P('chest'), hd = P('head');
  // root space -> world: falls, flips and lifts turn the whole body about root.pivot
  const rootM = bone(IDENT, root.pivot || [0, 0, 0], rot(root.pitch, root.yaw, root.roll), root.lift);
  const pelvis = bone(IDENT, rest.pelvisPivot, rot(pel.pitch, pel.yaw, pel.roll), pel.off);
  const chest = bone(pelvis, rest.chestPivot, rot(ch.pitch, ch.yaw, ch.roll), ch.off);
  const head = bone(chest, rest.headPivot, rot(hd.pitch, hd.yaw, hd.roll));
  const side = (i) => {
    const hip = apply(pelvis, rest.hips[i]), sh = apply(chest, rest.shoulders[i]), sx = i === 0 ? 1 : -1;
    const foot = pose[i === 0 ? 'footL' : 'footR'] || rest.feet[i];
    const hand = pose[i === 0 ? 'handL' : 'handR'] || rest.hands[i];
    const knee = ik(hip, foot, rest.leg[0], rest.leg[1], add([0, 0, 1], [sx * 0.1, 0, 0]));
    const elbow = ik(sh, hand, rest.arm[0], rest.arm[1], pose[i === 0 ? 'elbowL' : 'elbowR'] || [sx * 0.7, -0.2, -0.7]);
    return { hip, knee, foot, sh, elbow, hand };
  };
  return { rootM, pelvis, chest, head, L: side(0), R: side(1) };
}

// Springs over a whole tag for points riding on the body. `sks` are the tag's skeletons; the returned
// track(bone, pt, opts, cap, gain) follows `pt` (in `bone`'s rest space) in world space, so flips and falls swing it
// too, and gives per frame { off, vel } in root space, scaled by gain and capped at `cap` so it never leaves the body.
export function springTracks(sks, dt, loop) {
  const n = sks.length;
  return (boneName, pt, opts, cap, gain = 1) =>
    spring(n, dt, loop, (i) => apply(sks[i].rootM, apply(sks[i][boneName], pt)), opts).map((s, i) => {
      let off = mul(unapplyDir(sks[i].rootM, s.off), gain);
      const l = Math.hypot(...off);
      if (l > cap) off = mul(off, cap / l);
      return { off, vel: mul(unapplyDir(sks[i].rootM, s.vel), gain) };
    });
}
