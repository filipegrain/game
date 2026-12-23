// Rig, effects and poses of the final boss, used by its builder (build-agora-fudeo-model.mjs),
// which brings its own body and numbers.

import {
  add, sub, mul, dot, cross, len, norm, lerp, smooth, qmul, qinv, qrot, qaxis, euler, nlerp, track, burst, ID, SIDES, solveLimb, addExplosion, mirrorX as S,
} from './mech-kit.mjs';

// Joint positions in model space at rest, and bone lengths.
export const HIPS = [0, 1.8, -0.6], TORSO = [0, 1.95, -0.4], NECK0 = [0, 3.0, 0.7], NECK1 = [0, 3.22, 0.98], HEAD = [0, 3.4, 1.22], JAW = [0, 3.36, 1.42];
export const UPPER = 1.12, FORE = 1.32, THIGH = 1.0, SHIN = 0.95, ANKLE = 0.42;
export const hip = s => [s * 0.68, 1.72, -0.55];
// Seconds: the special's length and the moment its breath leaves the mouth, and the death's length. The builder times its clips and
// render-kaiju.mjs picks its frames by them; CONFIG.view.kaijuSprite.sheets.tyrant holds breath / length (poses) and the lengths by hand.
export const SPECIAL = { length: 2.4, breath: 1.575 }, DYING = 3.4;

// Point at u (0..1) of a smooth curve through pts.
export function along(pts, u) {
  const f = u * (pts.length - 1), i = Math.min(pts.length - 2, Math.floor(f)), k = f - i, at = j => pts[Math.max(0, Math.min(pts.length - 1, j))];
  const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
  return b.map((_, n) => b[n] + 0.5 * k * (c[n] - a[n] + k * (2 * a[n] - 5 * b[n] + 4 * c[n] - d[n] + k * (3 * (b[n] - c[n]) + d[n] - a[n]))));
}

// Adds the joints to `mech` (named `name`) and returns { tail, ids: the joints of each strand, buildEffects, solve, leg, clips, check }.
//   shoulder(s), CORE, CHARGE, EYES, MOUTH, BLASTS: places of joints. TAIL, TAIL_END, TAIL_R: the tail's joints, tip and radii (one more than joints).
//   strands: tentacles and tendrils (those of neck1), [id, joint it grows from, points, tip, radius, step, (the builder's own), spread?: how far to the side it falls when limp]. The clips are written for
//   6 tail joints and shorter strands: tailStep and a strand's step say how many of those one joint counts for. TAIL_LIMP: how much of the strands' droop the tail takes (0..1).
//   REST_HAND(s), REST_GRIP, WALK_HAND, restFoot(s): standing and walking; SWING: added to where the hands go in attack and special.
//   ROAR: head thrown back and jaw dropped in every pose; NECK: degrees each neck joint is pitched in every pose.
//   HAND_TIPS, FOOT_TIPS: outermost points of a hand and a foot in its joint's space, kept above the ground.
export function finalBoss(mech, name, {
  shoulder, CORE, CHARGE, EYES, MOUTH, BLASTS, TAIL, TAIL_END, TAIL_R, tailStep, TAIL_LIMP, strands,
  REST_HAND, REST_GRIP, WALK_HAND, restFoot, SWING, ROAR, NECK, HAND_TIPS, FOOT_TIPS,
}) {
  const { node, part, chain } = mech;
  node(name, null);
  node('hips', name, HIPS);
  node('torso', 'hips', sub(TORSO, HIPS));
  node('neck0', 'torso', sub(NECK0, TORSO));
  node('neck1', 'neck0', sub(NECK1, NECK0));
  node('head', 'neck1', sub(HEAD, NECK1));
  node('jaw', 'head', sub(JAW, HEAD));
  const tail = chain('tail', 'hips', HIPS, TAIL);
  const ORIGIN = { hips: HIPS, torso: TORSO, neck1: NECK1, tail2: TAIL[2], tail3: TAIL[3] };
  const ids = Object.fromEntries(strands.map(([id, from, pts]) => [id, chain(id, from, ORIGIN[from], pts)]));
  for (const [k, s] of SIDES) {
    mech.armJoints(k, sub(shoulder(s), TORSO), UPPER, FORE);
    mech.legJoints(k, sub(hip(s), HIPS), THIGH, SHIN);
  }
  // Effects, scaled from 0 (see solve): the core's light, overcharged cracks that rise out of the hide, the ball of energy in the
  // mouth, the breath, and the explosions of the death.
  node('core', 'torso', sub(CORE, TORSO));
  node('charge', 'torso', sub(CHARGE, TORSO));
  node('eyes', 'head', sub(EYES, HEAD));
  node('ball', 'head', sub(MOUTH, HEAD));
  node('breath', 'head', sub(MOUTH, HEAD));
  BLASTS.forEach((p, i) => node('boom' + i, 'torso', sub(p, TORSO)));

  // The ball, the breath and the explosions, in the given materials; the builder draws the core and the charge on its own body.
  function buildEffects(glow, glowHot) {
    const bare = { sides: 8, line: false }, b = part('ball', MOUTH), r = part('breath');
    // Energy gathering in the mouth: hot ball with magenta spikes.
    b.tube(glowHot, MOUTH, 0.2, 0.3, 'z', { r1: 0.1, ...bare });
    b.tube(glowHot, [0, MOUTH[1], MOUTH[2] - 0.12], 0.1, 0.2, 'z', { r1: 0.2, ...bare });
    for (let i = 0; i < 8; i++) {
      const a = i / 8 * Math.PI * 2, d = [Math.cos(a), Math.sin(a), 0.35 * (i % 2 ? 1 : -1)];
      b.pipe(glow, add(MOUTH, mul(d, 0.14)), add(MOUTH, mul(d, 0.42)), 0.07, 0.005, { sides: 5, line: false });
    }
    // Breath along +Z: hot core, darker strands twisting round it, a burst at the far end.
    const L = 2.5;
    r.pipe(glowHot, [0, 0, 0], [0, 0, L * 0.45], 0.12, 0.23, bare);
    r.pipe(glowHot, [0, 0, L * 0.45], [0, 0, L], 0.23, 0.16, bare);
    for (let j = 0; j < 4; j++) for (let i = 0; i < 6; i++) {
      const at = q => { const a = j / 4 * Math.PI * 2 + q * 0.62, rr = 0.13 + 0.12 * Math.sin(Math.min(1, q / 3) * Math.PI / 2); return [Math.cos(a) * rr, Math.sin(a) * rr, q / 6 * L]; };
      r.pipe(glow, at(i), at(i + 1), 0.05 + 0.012 * i, 0.062 + 0.012 * i, { sides: 5, line: false });
    }
    for (let i = 0; i < 8; i++) {
      const a = i / 8 * Math.PI * 2, far = i % 2 ? 0.56 : 0.8;
      r.pipe(glow, [0, 0, L - 0.12], [Math.cos(a) * far, Math.sin(a) * far, L + (i % 2 ? 0.38 : -0.04)], 0.16, 0.006, { sides: 5, line: false });
    }
    r.pipe(glow, [0, 0, L - 0.1], [0, 0, L + 0.55], 0.22, 0.01, bare);
    BLASTS.forEach((_, i) => addExplosion(part('boom' + i), i === 2 ? 2.4 : 1.6, glow, glowHot));
  }

  // ---------------------------------------------------------------------------
  // Posing
  // ---------------------------------------------------------------------------
  const restElbow = s => [s * 0.75, 0.1, -1];                                         // the way an elbow points, relative to the torso
  const TAU = Math.PI * 2, wave = (t, cycles, lag = 0) => Math.sin(TAU * (cycles * t - lag));
  const standing = () => ({ L: restFoot(1), R: restFoot(-1) });

  // Shortest rotation from direction a to b.
  function between(a, b) {
    const c = cross(a, b), w = 1 + dot(a, b), l = Math.hypot(...c, w);
    return l < 1e-6 ? ID : [...mul(c, 1 / l), w / l];
  }
  // Poses a chain in model space: joints ids at rest points pts (then `end`), hanging from a joint now at up { p, q } that rests at
  // `origin`. turn(i): model-space Euler degrees added to segment i. `follow`: 1 carried stiffly by the parent, 0 keeping its rest
  // direction. droop: 0..1 toward hanging limp, `spread` to the side.
  // tense: { coil, erect }, 0..1 each: rolled up tight like a spring, or straight and stiff, pointing away from the body. floor(i): lowest height of the far end of segment i.
  function poseChain(out, ids, pts, end, origin, up, { turn = () => [0, 0, 0], follow = 1, droop = 0, spread = 2.4, tense, floor }) {
    let p = add(up.p, qrot(up.q, sub(pts[0], origin))), parent = up.q;
    const { coil = 0, erect = 0 } = tense || {}, size = 1 - 0.22 * coil + 0.2 * erect, chord = sub(end, pts[0]);
    const out0 = norm(add(chord, [0, 0.3 * len(chord), 0])), hinge = norm(cross(out0, [0, 1, 0]));               // rolls up and over, clear of the back
    const base = nlerp(ID, up.q, follow);
    ids.forEach((id, i) => {
      const rest = sub(pts[i + 1] || end, pts[i]), l = len(rest) * size, own = qmul(euler(turn(i)), base);
      let d = norm(qrot(own, rest));
      if (coil || erect) d = qrot(own, qrot(qaxis(hinge, coil * 480 * (i / ids.length) ** 2), norm(lerp(norm(rest), out0, Math.max(coil, erect)))));
      if (droop) d = norm(lerp(d, norm([d[0] * spread, -0.7, d[2]]), droop));
      const low = floor(i);
      if (p[1] + d[1] * l < low) {                                   // slides along the ground instead of sinking in
        const y = Math.max(-0.98, Math.min(0.98, (low - p[1]) / l)), flatLen = Math.hypot(d[0], d[2]) || 1, k = Math.sqrt(1 - y * y) / flatLen;
        d = [d[0] * k, y, d[2] * k];
      }
      const q = qmul(between(norm(qrot(own, rest)), d), own);
      out[id] = { q: qmul(qinv(parent), q), ...(tense && !i && { s: size }) };
      p = add(p, mul(d, l));
      parent = q;
    });
  }

  // One leg from the hips H { p, q } to the pose's foot, which stays above the ground.
  function leg(out, k, s, H, pose) {
    const foot = pose.feet[k], step = Math.max(0, -Math.min(...FOOT_TIPS.map(v => foot.p[1] + qrot(foot.q, v)[1])));
    solveLimb(out, ['thigh' + k, 'shin' + k, 'foot' + k], H.q, add(H.p, qrot(H.q, sub(hip(s), HIPS))), { p: add(foot.p, [0, step, 0]), q: foot.q }, THIGH, SHIN, pose.knee?.(s) || [s * 0.3, 0, 1]);
  }

  // pose, everything optional but feet: hips: offset; pelvis, lean: model-space rotations of hips and torso (Euler degrees, like all
  // angles here); neck, head: turns of each neck joint and the head on it; jaw: degrees it opens beyond the reference's roar;
  // hands: { L, R: [place in the unturned torso, turn] } or, with world: true, in model space; elbow: { L, R };
  // tail(i): turn of a tail joint;
  // swirl: { t, amp, droop } of tentacles and tendrils; tense: { coil, erect } of the tentacles (see poseChain); core, eyes, charge, ball, breath, booms: sizes of the lights; beam: pitch of the breath.
  function solve(pose) {
    const { hips = [0, 0, 0], pelvis = [0, 0, 0], lean = [0, 0, 0], neck = [0, 0, 0], head = [0, 0, 0], jaw = 0, swirl = {} } = pose, out = {};
    const H = { p: add(HIPS, hips), q: euler(pelvis) }, T = { p: add(H.p, qrot(H.q, sub(TORSO, HIPS))), q: euler(lean) };
    const bend = euler([neck[0] + NECK, neck[1], neck[2]]);
    out.hips = { t: H.p, q: H.q };
    out.torso = { q: qmul(qinv(H.q), T.q) };
    out.neck0 = { q: bend };
    out.neck1 = { q: bend };
    out.head = { q: euler([head[0] + ROAR[0], head[1], head[2]]) };
    out.jaw = { q: euler([jaw + ROAR[1], 0, 0]) };
    for (const [k, s] of SIDES) {
      const [place, turn] = pose.hands?.[k] || [REST_HAND(s), REST_GRIP], q = euler([turn[0], s * turn[1], s * turn[2]]), back = qinv(T.q);
      const at = pose.world ? place : add(T.p, qrot(T.q, sub(place, TORSO)));
      const turned = pose.world ? q : qmul(T.q, q);
      const lift = Math.max(0, 0.05 - Math.min(...HAND_TIPS.map(v => at[1] + qrot(turned, v)[1])));      // claws stay above the ground
      const hand = { p: qrot(back, sub(add(at, [0, lift, 0]), T.p)), q: qmul(back, turned) };
      solveLimb(out, ['upperArm' + k, 'foreArm' + k, 'hand' + k], ID, sub(shoulder(s), TORSO), hand, UPPER, FORE, pose.elbow?.[k] || restElbow(s));
      leg(out, k, s, H, pose);
    }
    poseChain(out, tail, TAIL, TAIL_END, HIPS, H, { turn: pose.tail && (i => pose.tail(i * tailStep)), follow: 0.35, droop: TAIL_LIMP * (pose.swirl?.droop || 0), floor: i => TAIL_R[i + 1] + 0.09 });
    const n0 = { p: add(T.p, qrot(T.q, sub(NECK0, TORSO))), q: qmul(T.q, bend) }, n1 = { p: add(n0.p, qrot(n0.q, sub(NECK1, NECK0))), q: qmul(n0.q, bend) };
    const { t = 0, amp = 9, droop = 0, cycles = 1 } = swirl, W = mech.world(out), up = { hips: H, torso: T, neck1: n1, tail2: W.tail2, tail3: W.tail3 };
    strands.forEach(([id, from, pts, end, r, step, , spread], j) => {
      const hair = from === 'neck1', tense = hair ? undefined : pose.tense, a = amp * (hair ? 0.7 : 1) * (1 - 0.85 * Math.max(tense?.coil || 0, tense?.erect || 0)), lag = j * 0.29;
      poseChain(out, ids[id], pts, end, ORIGIN[from], up[from], {
        turn: n => { const i = n * step, k = a * (0.35 + 0.32 * i); return [k * wave(t, cycles, lag + i * 0.13), k * 0.8 * wave(t, cycles, lag + 0.3 + i * 0.15), 0]; },
        follow: hair ? 0.35 : 0.8, droop: hair ? Math.max(droop, 0) : droop, spread, tense, floor: () => r + 0.02,
      });
    });
    out.core = { s: pose.core ?? 1 };
    out.eyes = { s: pose.eyes ?? 1 };
    for (const id of ['charge', 'ball']) out[id] = { s: pose[id] || 0 };
    out.breath = { s: pose.breath || 0, q: euler([(pose.beam || 0) - ROAR[0] - 2 * NECK, 0, 0]) };
    BLASTS.forEach((_, i) => { out['boom' + i] = { s: pose.booms?.[i] || 0 }; });
    return out;
  }

  // Tables of keys [t, value, ease?] for both hands: [t, place, turn] with the right hand's x given as for the left (mirrored).
  const handAt = (t, s, keys) => [S(s, track(t, keys.map((k, i) => [k[0], i && i < keys.length - 1 ? add(k[1], SWING) : k[1], k[3]]))), track(t, keys.map(k => [k[0], k[2], k[3]]))];
  const REST = [REST_HAND(1), REST_GRIP];

  // Attack: right claw across, then the left one crashes down across the other way with the whole body behind it.
  const SWIPE_R = [[0, ...REST], [0.2, [2.55, 2.75, 0.1], [-50, 20, -70]], [0.27, [2.35, 2.45, 1.5], [-10, 0, -80]], [0.35, [0.55, 2.0, 2.15], [10, -50, -85]],
    [0.46, [1.9, 1.7, 0.9], [10, 10, -30]], [0.62, [2.3, 1.6, 0.3], [20, 20, 0]], [1, ...REST]];
  const SWIPE_L = [[0, ...REST], [0.2, [2.1, 1.5, 1.2], [0, 10, 0]], [0.38, [2.35, 3.45, 0.0], [-75, 10, -30]], [0.44, [2.2, 3.1, 1.5], [-40, 0, -40]], [0.5, [1.1, 1.6, 2.25], [25, -30, -60], 'fall'],
    [0.6, [0.6, 1.35, 2.0], [40, -55, -70]], [0.72, [0.9, 1.35, 1.9], [35, -40, -50]], [1, ...REST]];

  // Special: rears back while the core and the cracks charge, then lunges into the breath.
  const FIRE = 0.5, CEASE = 0.84;

  const CLIPS = {
    idle: { time: 2, frames: 24, pose: t => {
      const b = wave(t, 1), c = 1 - Math.cos(t * TAU);
      return {
        hips: [0, -0.025 * c, 0], lean: [1.6 * b, 0, 0], neck: [-1.2 * b, 1.5 * b, 0], head: [-1.5 * b, 2.5 * b, 0], jaw: -4 * c,
        hands: { L: [add(REST_HAND(1), [0, 0.05 * b, 0]), REST_GRIP], R: [add(REST_HAND(-1), [0, 0.05 * b, 0]), REST_GRIP] },
        tail: i => [0, 1.4 * (i + 1) * wave(t, 1, i * 0.09), 0], feet: standing(), swirl: { t }, core: 1 + 0.05 * wave(t, 2),
      };
    } },
    // Earth-shaking steps: the body drops onto each foot and rolls over it, arms against the legs, tail against the hips.
    walking: { time: 1.4, frames: 28, pose: t => {
      const sway = wave(t, 1), stride = Math.cos(t * TAU), drop = Math.cos(2 * TAU * (t - 0.06));         // drop: +1 just after a foot lands
      const foot = (s, ph) => {
        ph %= 1;
        const swing = ph >= 0.5, k = swing ? (ph - 0.5) * 2 : ph * 2, up = swing ? Math.sin(Math.PI * k ** 1.25) : 0;
        return { p: [s * (1.02 + 0.08 * up), ANKLE + 0.42 * up, -0.5 + (swing ? -0.5 + smooth(k) : 0.5 - k)], q: euler([swing ? 26 * Math.sin(TAU * k) * (1 - k) : 0, s * 10, 0]) };
      };
      const hand = (s, v) => [[s * (WALK_HAND[0] + 0.06 * v), WALK_HAND[1] + 0.12 * v, WALK_HAND[2] + 0.5 * v], [6 - 10 * v, 8, 0]];
      return {
        hips: [0.13 * sway, -0.12 - 0.07 * drop, 0.03 * drop], pelvis: [0, -7 * stride, -3.5 * sway], lean: [5 + 2.5 * drop, 9 * stride, -4 * sway],
        neck: [-1.5 - drop, -3 * stride, 1.4 * sway], head: [-2 - 2 * drop, -3 * stride, 1.4 * sway], jaw: -6 + 5 * drop,
        hands: { L: hand(1, -stride), R: hand(-1, stride) },
        feet: { L: foot(1, t), R: foot(-1, t + 0.5) }, tail: i => [0, (4 + 2.2 * i) * -Math.cos(TAU * (t - 0.08 - i * 0.07)), 0], swirl: { t, amp: 11 },
        core: 1 + 0.06 * wave(t, 2),
      };
    } },
    attack: { time: 1, frames: 30, pose: t => {
      const yaw = track(t, [[0, 0], [0.2, -34], [0.35, 30], [0.4, 34], [0.5, -20, 'fall'], [0.6, -34], [0.72, -30], [1, 0]]);
      const pitch = track(t, [[0, 0], [0.2, -8], [0.33, 8], [0.4, -10], [0.5, 17, 'fall'], [0.62, 20], [1, 0]]);
      const push = track(t, [[0, 0], [0.2, -0.22], [0.35, 0.12], [0.4, -0.08], [0.5, 0.3, 'fall'], [0.66, 0.3], [1, 0]]);
      const sink = track(t, [[0, 0], [0.2, 0.06], [0.35, 0.12], [0.4, 0.04], [0.5, 0.16, 'fall'], [0.66, 0.15], [1, 0]]), hit = burst(t, 0.5, 14) * Math.sin(t * 90);
      return {
        hips: [0.05 * hit, -sink, push], pelvis: [pitch * 0.25, yaw * 0.35, 0], lean: [pitch, yaw, track(t, [[0, 0], [0.2, -5], [0.4, 6], [0.5, -4], [0.66, -5], [1, 0]])],
        neck: [-pitch * 0.25, -yaw * 0.22, 0], head: [-pitch * 0.3 + 3 * hit, -yaw * 0.3, 0], jaw: track(t, [[0, 0], [0.2, -22], [0.33, 8], [0.4, -14], [0.5, 14], [0.7, 8], [1, 0]]),
        hands: { R: handAt(t, -1, SWIPE_R), L: handAt(t, 1, SWIPE_L) },
        elbow: { R: lerp(restElbow(-1), [-1, 0.25, -0.5], smooth(t / 0.15) * (1 - smooth((t - 0.6) / 0.3))), L: lerp(restElbow(1), [1, 0.25, -0.5], smooth(t / 0.3) * (1 - smooth((t - 0.72) / 0.25))) },
        tail: i => [0, -(0.16 + 0.05 * i) * track(Math.max(0, t - i * 0.02), [[0, 0], [0.2, -34], [0.37, 34], [0.55, -40], [0.75, -20], [1 - i * 0.02, 0], [1.01, 0]]), 0],
        feet: standing(), knee: s => [s * 0.65, 0, 1], swirl: { t, amp: 9 + 9 * Math.sin(Math.PI * t) }, core: 1 + 0.25 * burst(t, 0.5, 9),
      };
    } },
    special: { time: 1.6, frames: 48, pose: t => {
      const back = track(t, [[0, 0], [0.4, 1], [0.44, 1.06], [FIRE, 0, 'fall'], [1, 0]]), out = track(t, [[0, 0], [0.44, 0], [FIRE + 0.02, 1, 'fall'], [CEASE, 0.92], [1, 0]]);
      const on = t >= FIRE - 1e-6 && t <= CEASE + 0.04 ? track(t, [[FIRE, 0.25], [FIRE + 0.05, 1], [CEASE, 1], [CEASE + 0.04, 0]]) : 0, shake = on * Math.sin(t * 48 * Math.PI * 0.62);
      const charge = track(t, [[0, 0], [0.12, 0.9], [0.4, 1], [CEASE, 1], [0.92, 0.9], [1, 0]]), full = track(t, [[0, 0], [0.42, 1], [CEASE, 1], [0.95, 0], [1, 0]]);
      const hand = s => [S(s, lerp(lerp(REST_HAND(1), add([2.75, 2.25, -0.35], SWING), Math.min(1, back)), add([2.45, 1.35, 1.0], SWING), out)), lerp(lerp(REST_GRIP, [-35, 40, 20], Math.min(1, back)), [15, 25, 0], out)];
      return {
        hips: [0.012 * shake, -0.12 * back - 0.2 * out, -0.24 * back + 0.22 * out - 0.035 * on + 0.02 * shake], pelvis: [-5 * back + 3 * out, 0, 0],
        lean: [-19 * back + 9 * out + 1.3 * shake, 0, 0], neck: [-7 * back + 1.5 * out, 0, 0], head: [-6 * back - 9 * out + 1.6 * shake, 0, 0],
        jaw: track(t, [[0, 0], [0.22, -20], [0.42, -12], [FIRE, 25, 'fall'], [CEASE, 23], [0.92, -16], [1, 0]]) + 1.5 * shake,
        hands: { L: hand(1), R: hand(-1) }, elbow: { L: lerp(restElbow(1), [0.8, -0.2, -0.8], full), R: lerp(restElbow(-1), [-0.8, -0.2, -0.8], full) },
        feet: standing(),
        tail: i => [(1.5 + 2 * i) * back, 2.5 * i * wave(t, 2, i * 0.1) * Math.sin(Math.PI * t), 0], swirl: { t, amp: 9 + 12 * full, cycles: 2 },
        core: 1 + 0.32 * full + 0.07 * full * Math.sin(t * 48 * 1.9), charge: charge * (1 + 0.012 * Math.sin(t * 48 * 1.7)),
        ball: track(t, [[0, 0], [0.2, 0], [0.42, 0.95], [FIRE, 1.25], [CEASE, 0.9], [CEASE + 0.04, 0], [1, 0]]) * (1 + 0.12 * Math.sin(t * 48 * 2.3)),
        breath: on * (1 + 0.05 * Math.sin(t * 48 * 2.1)), beam: 1,
      };
    } },
    // The core bursts, it falls on its knees, then on its face; the tail comes down last.
    death: { time: 2.4, frames: 48, pose: t => {
      const KNEES = 0.44, TIP = 0.54, DOWN = 0.7;
      const hips = track(t, [[0, [0, 0, 0]], [0.07, [0, -0.06, -0.18]], [0.24, [0, -0.2, -0.1]], [KNEES, [0, -0.62, 0.1], 'fall'], [TIP, [0, -0.6, 0.12]], [DOWN, [0, -0.5, 0.3], 'fall'], [0.76, [0, -0.45, 0.3]], [0.83, [0, -0.5, 0.3], 'fall'], [1, [0, -0.5, 0.3]]]);
      const pitch = track(t, [[0, 0], [0.07, -14], [0.17, -6], [0.24, -16], [KNEES, 12, 'fall'], [TIP, 8], [DOWN, 46, 'fall'], [0.76, 42], [0.83, 46, 'fall'], [1, 46]]);
      const nod = track(t, [[0, 0], [0.07, -12], [0.24, -14], [KNEES, 12], [TIP, 0], [DOWN, -3, 'fall'], [0.76, -8], [0.83, -3, 'fall'], [1, -3]]);
      const shake = Math.sin(t * 100) * track(t, [[0, 1], [0.3, 1], [KNEES, 0], [1, 0]]), limp = track(t, [[0, 0], [0.3, 0], [0.75, 1], [1, 1]]);
      const foot = s => {
        const up = restFoot(s), k = track(t, [[0, 0], [0.26, 0], [KNEES, 1], [1, 1]]), late = track(t, [[0, 0], [TIP, 0], [DOWN, 1], [1, 1]]);
        const p = lerp(up.p, [s * 1.12, 0.3, -1.5], k);
        p[1] += 0.34 * Math.sin(Math.PI * k);
        return { p: add(p, [s * 0.1 * late, 0, 0.1 * late]), q: euler([165 * k, s * 14, 0]) };
      };
      const hand = s => [track(t, [[0, S(s, [2.2, 1.2, 1.3])], [0.07, S(s, [2.6, 2.0, 0.6])], [0.24, S(s, [2.45, 2.1, 0.9])], [KNEES, S(s, [2.2, 0.85, 0.9]), 'fall'], [TIP, S(s, [2.3, 1.0, 1.4])], [DOWN, S(s, [2.35, 0.46, 2.1]), 'fall'], [1, S(s, [2.35, 0.46, 2.1])]]),
        track(t, [[0, REST_GRIP], [0.07, [-30, 20, 10]], [0.24, [-20, 20, 10]], [KNEES, [20, 8, -30]], [DOWN, [0, 10, -90]], [1, [0, 10, -90]]])];
      return {
        hips, pelvis: [pitch * 0.55, 0, 0], lean: [pitch + shake, 2 * shake, 0], neck: [nod * 0.8, 0, 0], head: [nod + 2 * shake, track(t, [[0, 0], [TIP, 0], [DOWN, 10], [1, 10]]), 0],   // rolls aside a little
        jaw: track(t, [[0, 0], [0.07, 14], [0.3, 10], [KNEES, -8], [TIP, 6], [DOWN, -31, 'fall'], [0.83, -33], [1, -33]]),
        world: true, hands: { L: hand(1), R: hand(-1) }, elbow: { L: lerp(restElbow(1), [1, 0.1, -0.3], limp), R: lerp(restElbow(-1), [-1, 0.1, -0.3], limp) },
        feet: { L: foot(1), R: foot(-1) }, knee: s => [s * 0.3, 0, 1],
        tail: i => [track(Math.max(0, t - i * 0.015), [[0, 0], [0.24, 0], [TIP, -4], [DOWN, 14 + 5 * i], [0.88, -10, 'fall'], [0.92, -4], [0.95, -10, 'fall'], [1, -10]]), 3 * i * (1 - limp) * wave(t, 2, i * 0.1) + 5 * limp, 0],
        swirl: { t: t * (1 - limp * 0.5), amp: 16 * (1 - limp), droop: limp, cycles: 2 },
        eyes: track(t, [[0, 1], [0.72, 1], [0.76, 0], [0.79, 0.95], [0.86, 0], [1, 0]]),
        core: track(t, [[0, 1], [0.05, 1.5], [0.12, 1.1], [0.22, 1.7], [0.3, 1.9], [0.34, 0], [1, 0]]), charge: track(t, [[0, 0], [0.05, 1], [0.3, 1.02], [0.38, 0], [1, 0]]),
        booms: [burst(t, 2 / 48, 13) + 0.8 * burst(t, 32 / 48, 13), burst(t, 8 / 48, 13), 1.3 * burst(t, 15 / 48, 9)],
      };
    } },
  };

  // Prints how far limbs, tail and jaw sink into the body, and the lowest point, per frame.
  function check(solve, CLIPS) {
    const trunk = ['torso', 'hips', 'neck0', 'neck1', 'head', 'jaw'], legs = SIDES.flatMap(([k]) => ['thigh' + k, 'shin' + k, 'foot' + k]);
    const skip = (joint, c) => joint === 'torso' && Math.abs(c[0]) > 0.6;                  // what the arms are attached to
    const ends = strands.filter(([, from]) => from === 'torso' || from === 'hips').flatMap(([id]) => ids[id].slice(3));
    mech.report({ clips: CLIPS, solve, groups: {
      ...Object.fromEntries(SIDES.map(([k]) => ['arm' + k, [['foreArm' + k, 'hand' + k], [...trunk, ...legs], { skip }]])),
      legs: [['thighL', 'shinL', 'footL'], ['thighR', 'shinR', 'footR']],
      feet: [['footL', 'footR', 'shinL', 'shinR'], ['torso', 'hips']],
      tail: [tail.slice(1), legs],
      jaw: [['jaw'], ['torso']],
      tentacle: [ends, ['torso', 'hips', ...tail]],
    } });
  }

  return { tail, ids, buildEffects, solve, leg, clips: CLIPS, check };
}
