// Builds the low-poly 3D model of Tenente (id tenente): a hunched, armoured biped Kaiju with a star core in its chest.
// Usage: node tools/models/build-tenente-model.mjs [--check]     (--check prints how far limbs and jaw sink into the body, and the lowest point)
// Outputs: assets/models/tenente.glb and assets/models/tenente-viewer.html, with the clips idle, walking, attack and death.
//
// "L" is the character's left (+X). Proportions are measured on the reference image (.verify/tenente/ref.png).

import {
  add, sub, mul, dot, cross, len, norm, lerp, smooth, qmul, qinv, qrot, qbasis, nlerp, euler, burst, flat, createMech, SIDES, solveLimb,
  track, plate, muscle, horn, leaf as kitLeaf, claw as kitClaw, mirrorX as S,
} from './mech-kit.mjs';

// Colours sampled from the reference, a little brighter. `edges` gives a material a lighter top and a darker underside on its bevels.
const MATERIALS = {
  slate:       { color: 0x35487a },
  slateLight:  { color: 0x566ea6 },
  slateDark:   { color: 0x202c52 },
  hide:        { color: 0x222e54 },
  brown:       { color: 0xa06c48 },
  brownLight:  { color: 0xc89264 },
  brownDark:   { color: 0x694332 },
  silver:      { color: 0xaec4e4 },
  silverLight: { color: 0xdcebff },
  silverDark:  { color: 0x7088b4 },
  maw:         { color: 0x0a2438 },
  glow:        { color: 0x1cd2f4, emissive: 0x0c9cc8 },
  glowHot:     { color: 0xc4fcff, emissive: 0x86ecff },
  outline:     { color: 0x090e1c, unlit: true },
};

const mech = createMech({
  name: 'tenente', title: 'Tenente', materials: MATERIALS, outline: 0.034,
  edges: { slate: ['slateLight', 'slateDark'], hide: ['slate', 'slateDark'], brown: ['brownLight', 'brownDark'], silver: ['silverLight', 'silverDark'] },
});
const { node, part } = mech;

// ---------------------------------------------------------------------------
// Rig. Joint positions are in model space at rest; body geometry is drawn in model space, limbs hang down their joints' own -Y.
// ---------------------------------------------------------------------------
const HIPS = [0, 1.9, -0.15], TORSO = [0, 2.15, -0.12], NECK = [0, 3.2, 0.2], HEAD = [0, 3.55, 0.62], JAW = [0, 3.5, 0.82];
const CORE = [0, 2.72, 0.86], EYES = [0, 3.74, 1.1], THROAT = [0, 3.4, 0.92], TONGUE = [0, 3.33, 1.1];
const veinsAt = o => add(o, [0, 0.12, 0]);                        // a point deep inside the part, where its lines shrink to
const UPPER = 0.78, FORE = 0.82, THIGH = 0.86, SHIN = 0.86, ANKLE = 0.42;
const shoulder = s => [s * 1.14, 2.92, -0.15], hip = s => [s * 0.5, 1.84, -0.15], padAt = s => [s * 0.95, 3.05, -0.15];

node('tenente', null);
node('hips', 'tenente', HIPS);
node('torso', 'hips', sub(TORSO, HIPS));
node('neck', 'torso', sub(NECK, TORSO));
node('head', 'neck', sub(HEAD, NECK));
node('jaw', 'head', sub(JAW, HEAD));
node('eyes', 'head', sub(EYES, HEAD));
node('core', 'torso', sub(CORE, TORSO));
// Every other light has its own joint, so that it can flare and go out: throat and tongue in the mouth, veins the lines on each body part.
node('throat', 'head', sub(THROAT, HEAD));
node('tongue', 'jaw', sub(TONGUE, JAW));
const VEINS = { hips: HIPS, torso: TORSO, neck: NECK, head: HEAD };
for (const [id, o] of Object.entries(VEINS)) node(id + 'Veins', id, sub(veinsAt(o), o));
for (const [k, s] of SIDES) {
  mech.armJoints(k, sub(shoulder(s), TORSO), UPPER, FORE);
  node('pad' + k, 'torso', sub(padAt(s), TORSO));
  mech.legJoints(k, sub(hip(s), HIPS), THIGH, SHIN);
}

// ---------------------------------------------------------------------------
// Organic shapes on top of the kit's convex solids
// ---------------------------------------------------------------------------
const leaf = (p, mat, at, dir, normal, l, w, thick = 0.16, o) => kitLeaf(p, mat, at, dir, normal, l, w, thick, o);   // thicker armour
const claw = (p, pts, r) => kitClaw(p, 'silver', pts, r, 5);
// Glowing line through pts, lying on a surface facing `normal`.
function crack(p, pts, normal, w = 0.05, mat = 'glow') {
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], y = norm(sub(b, a)), z = norm(sub(normal, mul(y, dot(normal, y)))), x = cross(y, z);
    p.box(mat, mul(add(a, b), 0.5), [w, len(sub(b, a)) + w * 0.5, 0.05], { bev: 0, line: false, q: qbasis(x, y, z) });
  }
}

// ---------------------------------------------------------------------------
// Geometry
// ---------------------------------------------------------------------------
function buildBody() {
  const t = part('torso', TORSO), h = part('hips', HIPS), veins = part('torsoVeins', veinsAt(TORSO));
  // Dark trunk under the muscles.
  t.slab('hide', 'x', [[0.5, 1.95], [0.7, 2.4], [0.76, 2.85], [0.5, 3.2], [0.05, 3.45], [-0.45, 3.45], [-0.8, 3.15], [-0.85, 2.7], [-0.66, 2.1], [-0.2, 1.85]], -0.48, 0.48, { bev: 0.24, narrow: -0.55 });
  h.slab('hide', 'z', mirrorPts([[0.54, 2.14], [0.5, 1.82], [0.14, 1.42]]), -0.62, 0.4, { bev: 0.14 });
  // Belly: chevron plates narrowing down to a point between the legs.
  leaf(h, 'slate', [0, 2.16, 0.42], [0, -1, -0.12], [0, -0.12, 1], 0.76, 0.84, 0.18);
  leaf(t, 'slate', [0, 2.44, 0.6], [0, -1, -0.16], [0, -0.16, 1], 0.5, 0.94, 0.2);
  leaf(t, 'slate', [0, 2.7, 0.72], [0, -1, -0.12], [0, -0.12, 1], 0.5, 1.04, 0.18);
  for (const s of [-1, 1]) {
    const at = (p, mat, c, dir, n, w, l, th, o) => muscle(p, mat, S(s, c), S(s, dir), S(s, n), w, l, th, o);
    at(t, 'slate', [0.4, 2.84, 0.62], [1, 0.12, -0.35], [0.35, 0.12, 1], 0.6, 0.84, 0.3);              // pec
    at(t, 'slate', [0.6, 2.72, -0.08], [0.22, 1, 0], [1, -0.22, 0.1], 1.08, 1.0, 0.3);                 // side of the chest
    at(t, 'slate', [0.44, 2.2, 0.16], [0.2, 1, 0.1], [0.9, -0.1, 0.4], 0.56, 0.56, 0.22);              // waist
    at(t, 'slate', [0.38, 2.5, -0.74], [0.3, 1, 0], [0.35, -0.1, -1], 0.6, 0.9, 0.26);                 // lower back
    at(t, 'slate', [0.42, 3.08, -0.68], [1, 0.3, 0.1], [0.3, 0.45, -1], 0.62, 0.84, 0.3);              // shoulder blade
    at(h, 'slate', [0.3, 1.86, -0.6], [0.2, 1, 0], [0.3, 0, -1], 0.52, 0.66, 0.24);                    // rump
    leaf(t, 'slate', S(s, [0.18, 3.42, 0.24]), S(s, [1, -0.34, -0.1]), S(s, [0.3, 1, 0.5]), 0.8, 0.52, 0.24);   // trapezius
    leaf(t, 'slate', S(s, [0.14, 3.5, -0.3]), S(s, [1, -0.36, -0.2]), S(s, [0.3, 1, -0.4]), 0.84, 0.6, 0.24);
    leaf(t, 'brown', S(s, [0.4, 3.3, 0.5]), S(s, [0.8, -0.5, -0.05]), S(s, [0.4, 0.6, 0.8]), 0.46, 0.26, 0.16); // collar plates
    // Glowing seams: collar to core, and the arrow on the back.
    crack(veins, [[0.44, 3.02, 0.775], [0.64, 3.13, 0.655]].map(v => S(s, v)), S(s, [0.35, 0.4, 1]), 0.045);
    crack(veins, [[0.1, 2.26, -0.9], [0.26, 2.46, -0.905], [0.42, 2.74, -0.885]].map(v => S(s, v)), S(s, [0.25, 0, -1]), 0.06);
  }
}

// Four-pointed crystal star, with short spikes between the points.
function buildCore() {
  const t = part('torso', TORSO), c = part('core', CORE), [, y, z] = CORE;
  plate(t, 'maw', [[0, -0.4], [0.36, 0], [0, 0.36], [-0.36, 0]], [0, y, z - 0.07], [0, 1, 0], [0, 0, 1], 0.12);
  for (const [dx, dy, l] of [[1, 0, 0.42], [-1, 0, 0.42], [0, 1, 0.38], [0, -1, 0.46]]) {
    c.pipe('glow', [dx * 0.02, y + dy * 0.02, z + 0.04], [dx * l, y + dy * l, z + 0.02], 0.19, 0.008, { sides: 4 });
  }
  for (const [dx, dy] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
    c.pipe('glow', [dx * 0.06, y + dy * 0.06, z + 0.04], [dx * 0.23, y + dy * 0.23, z + 0.04], 0.1, 0.006, { sides: 4 });
  }
  plate(c, 'glowHot', [[0, -0.3], [0.25, 0], [0, 0.25], [-0.25, 0]], [0, y, z + 0.13], [0, 1, 0], [0, 0, 1], 0.16, { bev: 0.078, line: false });
}

function buildHead() {
  const n = part('neck', NECK), d = part('head', HEAD), j = part('jaw', JAW), e = part('eyes', EYES);
  const throat = part('throat', THROAT), tongue = part('tongue', TONGUE);
  n.pipe('hide', [0, 3.0, 0.0], [0, 3.66, 0.6], 0.52, 0.34, { sides: 8 });
  // Skull: brown helmet, wedge-shaped muzzle, dark lips.
  d.slab('brown', 'x', [[0.46, 3.62], [0.44, 3.88], [0.66, 4.06], [0.92, 4.04], [1.16, 3.86], [1.16, 3.58], [0.8, 3.52]], -0.41, 0.41, { bev: 0.14 });
  d.slab('brown', 'x', [[1.0, 3.58], [1.0, 3.9], [1.2, 3.86], [1.5, 3.72], [1.58, 3.62], [1.56, 3.52]], -0.27, 0.27, { bev: 0.09, narrow: 0.35 });
  d.slab('slate', 'x', [[0.84, 3.46], [0.84, 3.58], [1.55, 3.56], [1.53, 3.47]], -0.29, 0.29, { bev: 0.03 });
  for (const s of [-1, 1]) {
    const v = (...p) => S(s, p);
    d.box('maw', v(0.1, 3.62, 1.565), [0.07, 0.045, 0.06], { ...flat, rot: [30, s * 14, s * 24] });       // nostril
    // Slanted glowing eye under a heavy brow.
    d.box('maw', v(0.29, 3.735, 1.13), [0.33, 0.19, 0.15], { ...flat, rot: [0, s * 40, s * 20] });
    e.box('glow', v(0.295, 3.735, 1.145), [0.3, 0.15, 0.18], { bev: 0.03, line: false, rot: [0, s * 40, s * 20] });
    e.box('glowHot', v(0.3, 3.735, 1.16), [0.16, 0.085, 0.18], { ...flat, rot: [0, s * 40, s * 20] });
    leaf(d, 'brown', v(0.05, 3.82, 1.3), v(0.72, 0.4, -0.72), v(0.2, 1, 0.5), 0.66, 0.24, 0.13);
    // Cheek, side fins and the small crest spikes above them.
    leaf(d, 'brown', v(0.27, 3.6, 1.2), v(0.34, -0.02, -0.9), v(1, 0.1, 0.3), 0.62, 0.24, 0.12);
    horn(d, 'silver', [v(0.36, 3.76, 0.74), v(0.52, 3.8, 0.58), v(0.66, 3.88, 0.36)], [0.24, 0.2, 0.02], [0.14, 0.11, 0.02], [0, 1, 0]);
    horn(d, 'brown', [v(0.36, 3.92, 0.72), v(0.44, 4.04, 0.62), v(0.5, 4.2, 0.48)], [0.2, 0.15, 0.02], [0.15, 0.12, 0.02], [0, 0, 1]);
    leaf(n, 'slate', v(0.4, 3.62, 0.44), v(0.12, -1, -0.12), v(1, 0.1, 0.5), 0.72, 0.5, 0.16);           // side of the neck
    // Upright horns.
    horn(d, 'brown', [v(0.17, 3.94, 0.82), v(0.19, 4.2, 0.72), v(0.17, 4.46, 0.5)], [0.2, 0.15, 0.03], [0.28, 0.2, 0.03], [1, 0, 0]);
    // Fangs.
    for (const [x, z, l] of [[0.09, 1.53, 0.09], [0.21, 1.46, 0.15], [0.24, 1.26, 0.1], [0.25, 1.08, 0.12]]) {
      d.pipe('silverLight', v(x, 3.48, z), v(x * 0.95, 3.47 - l, z + 0.01), 0.04, 0.005, { sides: 5, line: false });
    }
    // Lower jaw, drawn closed: one side each, joined at the chin. The rest pose opens it.
    j.slab('slate', 'x', [[0.82, 3.44], [1.0, 3.44], [1.12, 3.3], [1.0, 3.16], [0.86, 3.22]], s * 0.2, s * 0.35, { bev: 0.05 });
    j.beam('slate', v(0.26, 3.32, 0.92), v(0.18, 3.33, 1.42), 0.17, { bev: 0.05 });
    leaf(j, 'brown', v(0.37, 3.31, 0.86), v(-0.3, 0.06, 1), v(1, 0, 0.3), 0.5, 0.2, 0.09);
    for (const [x, z, l] of [[0.1, 1.45, 0.13], [0.2, 1.32, 0.1], [0.23, 1.14, 0.08]]) {
      j.pipe('silverLight', v(x, 3.39, z), v(x, 3.4 + l, z + 0.01), 0.038, 0.005, { sides: 5, line: false });
    }
    crack(part('neckVeins', veinsAt(NECK)), [v(0.37, 3.34, 0.74), v(0.36, 3.16, 0.62), v(0.34, 3.06, 0.56)], v(0.5, -0.2, 0.8), 0.05);
  }
  j.slab('slate', 'z', mirrorPts([[0.23, 3.4], [0.23, 3.28], [0.12, 3.18]]), 1.3, 1.5, { bev: 0.05 });
  // Light in the mouth: on the head at the throat, on the jaw as its floor.
  throat.box('glow', THROAT, [0.38, 0.2, 0.1], flat);
  tongue.slab('glow', 'x', [[0.86, 3.38], [1.38, 3.385], [1.36, 3.26], [0.9, 3.24]], -0.19, 0.19, flat);
  tongue.slab('glowHot', 'x', [[0.96, 3.41], [1.3, 3.4], [1.3, 3.3], [0.96, 3.3]], -0.09, 0.09, flat);
  crack(part('headVeins', veinsAt(HEAD)), [[0, 4.06, 0.88], [0, 3.93, 1.1], [0, 3.86, 1.23]], [0, 1, 0.4], 0.045);
}
const mirrorPts = pts => [...pts, ...pts.map(([x, y]) => [-x, y]).reverse()];

// Row of big spines down the back, brown with a silver tip and a thin glowing line on top: joint, base, bend, tip, width, depth.
function buildSpine() {
  for (const [id, o, base, up, tip, w, d] of [
    ['neck', NECK, [0, 3.58, 0.34], [0, 3.98, -0.02], [0, 4.38, -0.54], 0.38, 0.56],
    ['torso', TORSO, [0, 3.34, -0.12], [0, 3.76, -0.56], [0, 4.04, -1.2], 0.46, 0.7],
    ['torso', TORSO, [0, 3.06, -0.46], [0, 3.38, -0.98], [0, 3.48, -1.68], 0.5, 0.7],
    ['torso', TORSO, [0, 2.72, -0.58], [0, 2.88, -1.1], [0, 2.66, -1.78], 0.48, 0.62],
    ['torso', TORSO, [0, 2.36, -0.56], [0, 2.4, -1.0], [0, 2.14, -1.52], 0.4, 0.48],
    ['hips', HIPS, [0, 2.02, -0.5], [0, 2.0, -0.8], [0, 1.78, -1.2], 0.3, 0.36],
  ]) {
    const p = part(id, o), veins = part(id + 'Veins', veinsAt(o)), W = [w * 0.8, w, w * 0.9], D = [d, d * 0.8, d * 0.7], cut = lerp(up, tip, 0.18);
    horn(p, 'brown', [base, up, cut], W, D, [1, 0, 0]);
    horn(p, 'silver', [cut, tip], [W[2] * 0.72, 0.02], [D[2] * 1.06, 0.02], [1, 0, 0], { bev: 0.05 });
    const n = norm(cross([1, 0, 0], sub(tip, up))), at = (k, half) => add(lerp(cut, tip, k), mul(n, half));
    crack(veins, [at(0.12, D[2] * 1.06 * 0.44), at(0.8, D[2] * 1.06 * 0.1)], n, 0.045);
    const m = norm(cross([1, 0, 0], sub(up, base)));
    crack(veins, [add(lerp(base, up, 0.5), mul(m, d * 0.45)), add(up, mul(m, d * 0.4))], m, 0.05);
  }
}

// Shoulder pad: brown dome with a silver blade that rises backward along its top.
function buildPad(k, s) {
  const p = part('pad' + k, padAt(s)), v = (...q) => S(s, q);
  p.slab('brown', 'x', [[0.4, 2.98], [0.32, 3.2], [-0.1, 3.42], [-0.58, 3.5], [-0.74, 3.3], [-0.72, 2.92], [-0.4, 2.84], [0.2, 2.84]], s * 0.74, s * 1.5, { bev: 0.16, narrow: 0.2 });
  p.slab('brown', 'x', [[0.02, 3.2], [-0.4, 3.52], [-0.78, 3.66], [-0.76, 3.1], [-0.3, 3.0]], s * 1.2, s * 1.5, { bev: 0.1, narrow: 0.35 });
  horn(p, 'silver', [v(0.92, 3.16, 0.42), v(1.16, 3.42, 0.02), v(1.38, 3.6, -0.44), v(1.52, 3.74, -0.92)], [0.14, 0.42, 0.34, 0.02], [0.08, 0.2, 0.16, 0.02], [1, -0.6, 0].map((c, i) => (i ? c : c * s)));
  p.slab('slate', 'x', [[0.36, 2.74], [0.4, 2.92], [-0.7, 2.94], [-0.66, 2.72], [-0.2, 2.64]], s * 0.92, s * 1.55, { bev: 0.08 });
}

// Arms: local +Z is the side the elbow points to, and -s * X is outward.
function buildArm(k, s) {
  const u = part('upperArm' + k), f = part('foreArm' + k), h = part('hand' + k), o = -s;
  muscle(u, 'slate', [o * 0.06, -0.16, 0], [0, 1, 0], [1, 0, 0], 0.76, 0.62, 0.62);
  muscle(u, 'slate', [o * 0.02, -0.52, 0], [0, 1, 0], [1, 0, 0], 0.54, 0.74, 0.5);
  muscle(f, 'slate', [0, 0, 0], [0, 1, 0], [1, 0, 0], 0.5, 0.5, 0.46);
  muscle(f, 'slate', [0, -0.42, 0], [0, 1, 0], [1, 0, 0], 0.46, 0.84, 0.42);
  // Gauntlet: a cuff round the forearm and an outer blade swept up past the elbow.
  f.slab('silver', 'x', [[-0.28, -0.24], [-0.3, -0.6], [-0.1, -0.78], [0.2, -0.76], [0.34, -0.5], [0.32, -0.2], [0, -0.14]], o * -0.22, o * 0.32, { bev: 0.1 });
  f.slab('silver', 'x', [[-0.36, -0.14], [-0.34, -0.62], [-0.06, -0.86], [0.2, -0.76], [0.4, -0.3], [0.48, 0.2], [0.46, 0.8], [0.4, 0.8], [-0.02, 0.24]], o * 0.14, o * 0.42, { bev: 0.05, narrow: 0.45 });
  // Hand hanging, palm inward: three clawed fingers side by side along z, and a thumb in front.
  muscle(h, 'slate', [0, -0.08, 0], [0, 1, 0], [1, 0, 0], 0.44, 0.4, 0.3);
  for (const z of [-0.17, 0, 0.17]) {
    muscle(h, 'slate', [s * 0.04, -0.27, z * 1.1], [s * 0.1, -1, z * 0.6], [1, 0, 0], 0.18, 0.28, 0.2, { n: 8 });
    claw(h, [[s * 0.06, -0.34, z * 1.2], [s * 0.05, -0.48, z * 1.45], [-s * 0.05, -0.62, z * 1.5]], [0.085, 0.08, 0.008]);
  }
  muscle(h, 'slate', [-s * 0.16, -0.14, 0.17], [-s * 0.7, -1, 0.5], [0, 0, 1], 0.17, 0.26, 0.18, { n: 8 });
  claw(h, [[-s * 0.21, -0.22, 0.22], [-s * 0.26, -0.34, 0.26], [-s * 0.2, -0.47, 0.26]], [0.075, 0.07, 0.008]);
}

// Legs: local +Z is forward, s * X is outward.
function buildLeg(k, s) {
  const th = part('thigh' + k), sh = part('shin' + k), fo = part('foot' + k, [0, ANKLE, 0]);
  muscle(th, 'slate', [s * 0.04, -0.3, 0], [0, 1, 0], [1, 0, 0], 0.86, 1.08, 0.66);
  muscle(th, 'slate', [0, -0.7, 0], [0, 1, 0], [1, 0, 0], 0.54, 0.56, 0.5);
  leaf(th, 'brown', [s * 0.12, 0.12, 0.33], [s * 0.24, -1, 0.02], [s * 0.55, 0.05, 0.9], 0.88, 0.56, 0.18);
  muscle(sh, 'slate', [0, 0.02, 0.24], [0, 1, 0], [0, 0, 1], 0.46, 0.46, 0.24, { n: 8 });            // kneecap
  sh.slab('slate', 'x', [[0.2, 0.12], [0.28, -0.2], [0.2, -0.6], [0.2, -1.0], [-0.24, -1.0], [-0.36, -0.6], [-0.5, -0.26], [-0.38, 0.06]], -0.24, 0.24, { bev: 0.1, narrow: -0.25 });
  muscle(sh, 'slate', [0, -0.26, -0.12], [0, 1, 0.1], [1, 0, 0], 0.92, 0.84, 0.8);                     // calf
  fo.slab('slate', 'x', [[-0.4, 0], [-0.42, 0.2], [-0.26, 0.5], [0.08, 0.54], [0.4, 0.34], [0.46, 0]], -0.38, 0.38, { bev: 0.12, narrow: 0.25 });
  for (const x of [-0.28, 0, 0.28]) {
    const X = x * 1.1, z = x ? 0 : 0.1;
    muscle(fo, 'slate', [X, 0.22, 0.42 + z], [x * 0.7, -0.1, 1], [0, 1, 0], 0.34, 0.54, 0.38, { n: 8 });
    claw(fo, [[X * 1.12, 0.17, 0.6 + z], [X * 1.35, 0.15, 0.78 + z], [X * 1.5, 0.03, 1.0 + z]], [0.14, 0.135, 0.03]);
  }
}

buildBody();
buildCore();
buildHead();
buildSpine();
for (const [k, s] of SIDES) { buildPad(k, s); buildArm(k, s); buildLeg(k, s); }

// ---------------------------------------------------------------------------
// Posing
// ---------------------------------------------------------------------------
const REST_HAND = s => ({ p: [s * 1.52, 1.68, s > 0 ? 0.12 : 0.34], q: euler([-14, s * -6, s * 4]) });
const REST_FOOT = s => ({ p: [s * 0.84, ANKLE, s > 0 ? -0.78 : 0.56], q: euler([0, s * 16, 0]) });
const REST_ELBOW = s => [s * 0.2, 0, -1];                        // the way an elbow points, relative to the torso
const REST_JAW = 24;                                              // degrees the mouth stands open

// Points of a foot and a hand that can touch the ground, from their joints.
const FOOT_TIPS = [[0.38, -0.42, -0.42], [-0.38, -0.42, -0.42], [0.48, -0.4, 1.02], [-0.48, -0.4, 1.02], [0, -0.4, 1.12]];
const TOES = [0, -0.42, 0.75];                                    // what a foot rolls over when its heel comes up
const REACH = (UPPER + FORE) * 0.985;

// pose, everything optional: hips: offset; pelvis, lean: model-space rotations of hips and torso (Euler degrees, like all angles);
// neck, head: turns of those joints; jaw: degrees open; hands: { L, R } { p, q, grip, wrist } in the unturned torso, given in model
// space at rest, or with world: true in model space (grip: 0..1 from q toward lying along the forearm, bent there by wrist);
// elbow: { L, R }; feet: { L, R } { p, q } in model space; knee(s): the way a knee points; pad: { L, R } turns of the shoulder pads;
// core, eyes, mouth, veins: sizes of the lights.
function solve(pose) {
  const { hips = [0, 0, 0], pelvis = [0, 0, 0], lean = [0, 0, 0], neck = [0, 0, 0], head = [0, 0, 0], jaw = REST_JAW } = pose, out = {};
  const H = { p: add(HIPS, hips), q: euler(pelvis) }, tq = euler(lean), T = add(H.p, qrot(H.q, sub(TORSO, HIPS)));
  out.hips = { t: H.p, q: H.q };
  out.torso = { q: qmul(qinv(H.q), tq) };
  out.neck = { q: euler(neck) };
  out.head = { q: euler(head) };
  out.jaw = { q: euler([jaw, 0, 0]) };
  for (const [k, s] of SIDES) {
    const { p, q, grip = 0, wrist = [0, 0, 0] } = pose.hands?.[k] || REST_HAND(s), from = sub(shoulder(s), TORSO), foot = pose.feet?.[k] || REST_FOOT(s);
    const reach = sub(pose.world ? qrot(qinv(tq), sub(p, T)) : sub(p, TORSO), from), arm = ['upperArm' + k, 'foreArm' + k, 'hand' + k];
    const to = add(from, mul(reach, Math.min(1, REACH / len(reach))));
    solveLimb(out, arm, [0, 0, 0, 1], from, { p: to, q }, UPPER, FORE, pose.elbow?.[k] || REST_ELBOW(s));
    if (grip) out[arm[2]] = { q: nlerp(out[arm[2]].q, qmul(euler([0, 180, 0]), euler([wrist[0], s * wrist[1], s * wrist[2]])), grip) };
    const sink = Math.max(0, -Math.min(...FOOT_TIPS.map(v => foot.p[1] + qrot(foot.q, v)[1])));
    solveLimb(out, ['thigh' + k, 'shin' + k, 'foot' + k], H.q, add(H.p, qrot(H.q, sub(hip(s), HIPS))), { p: add(foot.p, [0, sink, 0]), q: foot.q }, THIGH, SHIN, pose.knee?.(s) || qrot(H.q, [s * 0.3, 0, 1]));
    out['pad' + k] = { q: euler(pose.pad?.[k] || [0, 0, 0]) };
  }
  const { core = 1, eyes = 1, mouth = 1, veins = 1 } = pose;
  Object.assign(out, { core: { s: core }, eyes: { s: eyes }, throat: { s: mouth }, tongue: { s: mouth } });
  for (const id of Object.keys(VEINS)) out[id + 'Veins'] = { s: veins };
  return out;
}

const TAU = Math.PI * 2, wave = (t, cycles, lag = 0) => Math.sin(TAU * (cycles * t - lag));
// Foot with its heel raised by deg, toes staying where they are.
const heelUp = ({ p, q }, deg) => { const r = qmul(q, euler([deg, 0, 0])); return { p: add(p, sub(qrot(q, TOES), qrot(r, TOES))), q: r }; };

// Attack: the right arm goes far back and up, then rakes across the front and down while the right foot stamps forward.
const HIT = 0.5, ARM = REST_HAND(-1).p;
const RAKE = {
  p: [[0, ARM], [0.2, [-2.42, 2.55, -0.4]], [0.38, [-2.25, 3.35, -0.85]], [0.44, [-2.65, 3.0, 0.2], 'fall'], [HIT, [-1.05, 2.95, 1.4], 'even'], [0.58, [-0.66, 2.42, 1.4], 'out'], [0.7, [-0.72, 2.3, 1.38]], [0.84, [-1.6, 1.85, 0.8]], [1, ARM]],
  elbow: [[0, REST_ELBOW(-1)], [0.2, [-0.7, -0.5, -0.8]], [0.38, [-0.5, -0.8, -0.3]], [0.44, [-0.5, -0.2, -1], 'even'], [HIT, [-1, -0.1, -0.1], 'even'], [0.7, [-1, 0.1, -0.1]], [1, REST_ELBOW(-1)]],
  wrist: [[0, [0, 0, 0]], [0.38, [-20, 0, 25]], [0.44, [-25, 0, 10]], [HIT, [5, 0, 5]], [0.6, [15, 0, -30], 'out'], [1, [0, 0, 0]]],
};

// Half a stride: a foot is on the ground for half a cycle, so one cycle covers 4 * STEP.
const STEP = 0.6;

const CLIPS = {
  idle: { time: 2, frames: 24, pose: t => {
    const b = wave(t, 1), c = (1 - Math.cos(t * TAU)) / 2, flex = (1 - Math.cos(TAU * 2 * t)) / 2;      // c: breath in; flex: the claws close twice a breath
    const hand = s => { const { p, q } = REST_HAND(s); return { p: add(p, [s * 0.16 * c, 0.1 * c, 0.08 * c]), q: qmul(q, euler([-18 * flex, 0, s * (10 * c - 38 * flex)])) }; };
    return {
      hips: [0, -0.09 * c, -0.04 * c], lean: [-7 * c, 2 * b, 0], neck: [3 * c, -1 * b, 0], head: [6 * c, 6 * b, 0], jaw: REST_JAW - 15 * c,
      hands: { L: hand(1), R: hand(-1) }, pad: { L: [-4 * c, 0, 9 * c], R: [-4 * c, 0, -9 * c] }, core: 1 + 0.3 * c,
    };
  } },
  // A heavy prowl: the body drops onto each foot and rolls over it, shoulders against the hips, the head held on its prey.
  walking: { time: 1.2, frames: 24, pose: t => {
    const sway = wave(t, 1), stride = Math.cos(t * TAU), drop = Math.cos(2 * TAU * (t - 0.07));         // stride: +1 with the left foot forward; drop: +1 just after a foot lands
    const foot = (s, ph) => {
      ph %= 1;
      const swing = ph >= 0.5, k = swing ? (ph - 0.5) * 2 : ph * 2, up = swing ? Math.sin(Math.PI * k) : 0;
      return { p: [s * (0.72 + 0.06 * up), ANKLE + 0.36 * up, -0.2 + STEP * (swing ? -1 + 2 * smooth(k) : 1 - 2 * k)], q: euler([swing ? 34 * Math.sin(TAU * k) * (1 - k * 0.6) : 0, s * 8, 0]) };
    };
    const hand = (s, v) => ({ p: [s * (1.84 - 0.04 * v), 1.78 + 0.06 * Math.abs(v), 0.24 + 0.56 * v], q: REST_HAND(s).q, grip: 0.75, wrist: [-8 - 8 * v, 0, 0] });      // v: +1 forward
    return {
      hips: [0.1 * sway, -0.17 - 0.06 * drop, 0.02], pelvis: [4, -9 * stride, 2.5 * sway], lean: [8 + 2.5 * drop, 13 * stride, -6 * sway],
      neck: [-3 - drop, -5 * stride, 2.5 * sway], head: [-5 - 1.5 * drop, -8 * stride, 3.5 * sway], jaw: 18 + 5 * drop,
      hands: { L: hand(1, -stride), R: hand(-1, stride) }, elbow: { L: [0.35, 0, -1], R: [-0.35, 0, -1] },
      pad: { L: [-6 * stride, 0, 4 + 4 * sway], R: [6 * stride, 0, -4 + 4 * sway] },
      feet: { L: foot(1, t), R: foot(-1, t + 0.5) }, core: 1 + 0.06 * drop,
    };
  } },
  attack: { time: 0.9, frames: 28, pose: t => {
    const yaw = track(t, [[0, 0], [0.2, -32], [0.38, -50], [0.44, -32, 'fall'], [HIT, 14, 'even'], [0.58, 40, 'out'], [0.7, 38], [1, 0]]);
    const pitch = track(t, [[0, 0], [0.2, -4], [0.38, -9], [HIT, 15, 'fall'], [0.6, 20, 'out'], [0.72, 18], [1, 0]]);
    const roll = track(t, [[0, 0], [0.38, -7], [HIT, 5, 'fall'], [0.6, 8, 'out'], [1, 0]]), jolt = burst(t, HIT, 14) * Math.sin(t * 90);
    const flare = track(t, [[0, 0], [0.38, 0.5], [HIT, 1, 'fall'], [0.64, 0.7], [0.85, 0], [1, 0]]), held = track(t, [[0, 0], [0.18, 1], [0.8, 1], [1, 0]]);
    const step = track(t, [[0, 0], [0.18, 0], [0.38, 0.16], [HIT, 1, 'fall'], [0.76, 1], [0.94, 0], [1, 0]]), R = REST_FOOT(-1);
    const lift = track(t, [[0, 0], [0.18, 0], [0.36, 0.3], [0.42, 0.28], [HIT, 0, 'fall'], [0.76, 0], [0.85, 0.12], [0.94, 0], [1, 0]]);
    return {
      hips: track(t, [[0, [0, 0, 0]], [0.38, [-0.1, -0.14, -0.2]], [HIT, [-0.02, -0.3, 0.36], 'fall'], [0.6, [0, -0.34, 0.42], 'out'], [0.74, [0, -0.32, 0.4]], [1, [0, 0, 0]]]),
      pelvis: [pitch * 0.3, yaw * 0.4, 0], lean: [pitch, yaw, roll], neck: [-pitch * 0.2, -yaw * 0.3, 0], head: [-pitch * 0.35 + 3 * jolt, -yaw * 0.42, -roll * 0.6],
      jaw: track(t, [[0, REST_JAW], [0.36, 6], [HIT, 42, 'fall'], [0.66, 38], [1, REST_JAW]]),
      hands: {
        R: { p: track(t, RAKE.p), q: REST_HAND(-1).q, grip: held, wrist: track(t, RAKE.wrist) },
        L: { p: track(t, [[0, REST_HAND(1).p], [0.38, [1.6, 2.05, 0.95]], [HIT, [2.05, 1.95, -0.2], 'fall'], [0.6, [2.15, 2.05, -0.5], 'out'], [0.72, [2.1, 2.0, -0.45]], [1, REST_HAND(1).p]]), q: REST_HAND(1).q, grip: held, wrist: [-10, 0, 0] },
      },
      elbow: { R: track(t, RAKE.elbow), L: lerp(REST_ELBOW(1), [0.8, 0, -1], held) },
      pad: { R: track(t, [[0, [0, 0, 0]], [0.16, [-8, 4, -26]], [0.38, [-10, 8, -24]], [HIT, [0, 0, -14], 'fall'], [0.72, [6, 0, -4]], [1, [0, 0, 0]]]), L: [0, 0, 8 * held] },
      feet: {
        L: heelUp(REST_FOOT(1), track(t, [[0, 0], [0.4, 0], [HIT, 22, 'fall'], [0.6, 28, 'out'], [0.74, 26], [0.96, 0], [1, 0]])),
        R: { p: add(R.p, [0.02 * step, lift, 0.42 * step]), q: euler([-34 * lift, -16, 0]) },
      },
      core: 1 + 0.38 * flare, mouth: 1 + 0.12 * flare,
    };
  } },
  // Struck, it staggers a step back, drops on its knees and falls on its face; the lights flicker and go out.
  death: { time: 2, frames: 40, pose: t => {
    const KNEES = 0.35, TIP = 0.4, DOWN = 0.525, HOP = 0.575, STILL = 0.625;
    const hips = track(t, [[0, [0, 0, 0]], [0.075, [0, -0.08, -0.22], 'out'], [0.2, [0.04, -0.2, -0.42]], [KNEES, [0, -0.81, -0.2], 'fall'], [TIP, [0, -0.82, -0.12]], [0.5, [0, -0.89, 0.2], 'fall'], [DOWN, [0, -0.96, 0.3], 'even'], [HOP, [0, -0.88, 0.3], 'out'], [STILL, [0, -0.96, 0.3], 'fall'], [1, [0, -0.96, 0.3]]]);
    const pitch = track(t, [[0, 0], [0.075, -18, 'out'], [0.2, -12], [KNEES, 14, 'fall'], [TIP, 16], [DOWN, 82, 'fall'], [HOP, 78, 'out'], [STILL, 82, 'fall'], [1, 82]]);
    const nod = track(t, [[0, 0], [0.075, -18, 'out'], [0.2, -6], [KNEES, 9, 'fall'], [TIP, 5], [DOWN, -34, 'fall'], [HOP, -38], [STILL, -34, 'fall'], [1, -34]]);
    const kneel = track(t, [[0, 0], [0.22, 0], [KNEES, 1, 'fall'], [1, 1]]), prone = track(t, [[0, 0], [TIP, 0], [DOWN, 1, 'fall'], [1, 1]]);
    const back = track(t, [[0, 0], [0.05, 0], [0.2, 1], [1, 1]]), limp = track(t, [[0, 0], [0.1, 1], [1, 1]]), twist = track(t, [[0, 0], [0.075, 10, 'out'], [KNEES, 0], [1, 0]]);
    const foot = s => {
      const rest = REST_FOOT(s), stand = s > 0 ? rest.p : add(rest.p, [0, 0.24 * Math.sin(Math.PI * back), -0.7 * back]);
      const p = lerp(lerp(stand, [s * 0.74, 0.46, -1.3], kneel), [s * 0.78, 0.3, -1.42], prone);
      return { p, q: euler([lerp([0], [150], kneel)[0] + 12 * prone, s * lerp([16], [10], kneel)[0], 0]) };
    };
    const hand = s => ({
      p: track(t, [[0, add(REST_HAND(s).p, [0, 0, 0])], [0.075, [s * 2.15, 2.6, 0.45], 'out'], [0.2, [s * 2.05, 2.1, 0.1]], [KNEES, [s * 1.75, 0.95, 0.4], 'fall'], [TIP, [s * 1.8, 1.1, 0.7]], [DOWN, [s * 2.15, 0.43, 1.9], 'fall'], [1, [s * 2.15, 0.43, 1.9]]]),
      q: REST_HAND(s).q, grip: limp, wrist: track(t, [[0, [0, 0, 0]], [0.075, [-30, 0, 15]], [KNEES, [20, 0, 0]], [DOWN, [0, 0, 20]], [1, [0, 0, 20]]]),
    });
    const elbow = s => track(t, [[0, REST_ELBOW(s)], [0.075, [s * 0.6, -0.3, -0.8]], [KNEES, [s * 0.6, 0, -1]], [DOWN, [s, -0.7, -0.3]], [1, [s, -0.7, -0.3]]]);
    const flicker = track(t, [[0, 1], [0.6, 1], [0.65, 0.3], [0.7, 0.9], [0.775, 0], [1, 0]]);
    return {
      hips, pelvis: [pitch * 0.35 + 52 * prone, 0, 0], lean: [pitch, twist, 0], neck: [nod * 0.8, 0, 0], head: [nod, track(t, [[0, 0], [0.075, -14, 'out'], [KNEES, 0], [1, 0]]), 0],
      jaw: track(t, [[0, REST_JAW], [0.075, 42, 'out'], [0.25, 34], [KNEES, 14, 'fall'], [TIP, 22], [DOWN, 2, 'fall'], [1, 2]]),
      world: true, hands: { L: hand(1), R: hand(-1) }, elbow: { L: elbow(1), R: elbow(-1) }, feet: { L: foot(1), R: foot(-1) }, knee: s => [s * 0.3, -0.7 * prone, 1],
      core: track(t, [[0, 1], [0.075, 1.4, 'out'], [0.2, 0.9], [KNEES, 1.15], [0.55, 0.8], [0.6, 0.35], [0.65, 0.7], [0.75, 0], [1, 0]]),
      eyes: flicker, mouth: flicker, veins: t < 0.675 - 1e-6 ? 1 : 0,
    };
  } },
};

mech.write({ clips: CLIPS, solve });
if (process.argv.includes('--check')) {
  const legs = SIDES.flatMap(([k]) => ['thigh' + k, 'shin' + k, 'foot' + k]);
  mech.report({ clips: CLIPS, solve, groups: {
    ...Object.fromEntries(SIDES.map(([k]) => ['arm' + k, [['foreArm' + k, 'hand' + k], ['torso', 'hips', 'neck', 'head', 'jaw', 'padL', 'padR', ...legs]]])),
    ...Object.fromEntries(SIDES.map(([k]) => ['pad' + k, [['pad' + k], ['neck', 'head', 'jaw', 'foreArm' + k]]])),
    arms: [['upperArmL', 'foreArmL', 'handL'], ['upperArmR', 'foreArmR', 'handR']],
    legs: [['thighL', 'shinL', 'footL'], ['thighR', 'shinR', 'footR']],
    shins: [['footL', 'footR', 'shinL', 'shinR'], ['torso', 'hips']],
    jaw: [['jaw'], ['torso', 'neck', 'core']],
    head: [['head'], ['torso', 'core']],
  } });
}
