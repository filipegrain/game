// Builds Agora F*deu, the final boss (id tyrant in the game):
// the body comes from agora-fudeo-source.glb.gz, a detailed model without animations made outside this repo on the same skeleton, reworked
// here to read as a game sprite: fewer and larger facets, thicker cracks and tentacles, the game's outline and brighter colours, a shorter
// tail, no scythe blades on the shoulders and many more tentacles on the back. Poses and effects are the final boss's (tyrant-rig.mjs), plus the
// surge of the special: its lights turn red (what hurts the players) one after the other from the tip of the tail to the mouth, where the energy leaves as the breath.
// Usage: node tools/models/build-agora-fudeo-model.mjs [--check]     (--check prints overlaps and the lowest point, per frame)
// Outputs: assets/models/agora-fudeo.glb and agora-fudeo-viewer.html

import fs from 'node:fs';
import zlib from 'node:zlib';
import { add, sub, mul, dot, cross, len, norm, lerp, nlerp, smooth, track, burst, qmul, qrot, euler, createMech, ID, SIDES } from './mech-kit.mjs';
import { finalBoss, along, TORSO, ANKLE, SPECIAL, DYING } from './tyrant-rig.mjs';

const MATERIALS = {
  scale:      { color: 0x4a4cb4 },
  scaleLight: { color: 0x737ee0 },
  scaleDark:  { color: 0x2e2a80 },
  lapis:      { color: 0x5a66cc },
  iris:       { color: 0x5a3cac },
  midnight:   { color: 0x231e5c },
  hide:       { color: 0x373088 },
  flesh:      { color: 0x5e2288 },
  fleshLight: { color: 0x8a30a6 },
  fleshDark:  { color: 0x34125a },
  tendril:    { color: 0xa62cc4 },
  garnet:     { color: 0x8c2c86 },
  bone:       { color: 0xdca484 },
  boneLight:  { color: 0xffdcae },
  boneDark:   { color: 0x9c5e78 },
  tooth:      { color: 0xf8e6c4 },
  maw:        { color: 0x1c0a24 },
  tongue:     { color: 0xc04878 },
  vein:       { color: 0xd030e8, emissive: 0x9010b8 },
  glow:       { color: 0xff36ee, emissive: 0xc818c0 },
  glowHot:    { color: 0xffd8ff, emissive: 0xffa0ff },
  surge:      { color: 0xff3b30, emissive: 0xc41c14 },
  surgeHot:   { color: 0xffe4dc, emissive: 0xffb0a0 },
  void:       { color: 0x090414, unlit: true },
  outline:    { color: 0x0e0820, unlit: true },
};
const LIGHTS = ['vein', 'glow', 'glowHot', 'void'];      // no outline
const LINE = 0.034;
const DETAIL = 0.03;                                     // how far simplifying may move the surface (a sprite px is 0.024)
const FATTER = { vein: 0.014, glow: 0.01 };              // the source's cracks are thinner than a sprite pixel
const TAIL_SCALE = 0.82;                                 // of the tail from joint 3 on

// ---------------------------------------------------------------------------
// The source: joints { p, q } in model space at rest, and each joint's triangles { mat, pts } in its own space (limbs and blades) or
// upright around its joint (the rest, which stand unturned)
// ---------------------------------------------------------------------------
function readSource() {
  const glb = zlib.gunzipSync(fs.readFileSync(new URL('./agora-fudeo-source.glb.gz', import.meta.url)));
  const size = glb.readUInt32LE(12), gltf = JSON.parse(glb.subarray(20, 20 + size)), bin = glb.subarray(28 + size);
  const read = (i, n) => {
    const a = gltf.accessors[i], v = gltf.bufferViews[a.bufferView], at = (v.byteOffset || 0) + (a.byteOffset || 0), out = [];
    for (let k = 0; k < a.count * n; k++) out.push(n === 3 ? bin.readFloatLE(at + k * 4) : a.componentType === 5125 ? bin.readUInt32LE(at + k * 4) : bin.readUInt16LE(at + k * 2));
    return out;
  };
  const joints = {};
  (function visit(i, up) {
    const { name, translation = [0, 0, 0], rotation = ID, scale = [1, 1, 1], mesh, children = [] } = gltf.nodes[i];
    const s = scale.map((v, a) => (v || 1) * up.s[a]);                       // tail0 is stretched, and with it the tail
    const j = { p: add(up.p, qrot(up.q, translation.map((v, a) => v * up.s[a]))), q: qmul(up.q, rotation), s, tris: [] };
    joints[name] = j;
    if (mesh !== undefined) for (const { attributes, indices, material } of gltf.meshes[mesh].primitives) {
      const mat = gltf.materials[material].name;
      if (mat === 'outline') continue;
      const pos = read(attributes.POSITION, 3), idx = read(indices, 1);
      for (let k = 0; k < idx.length; k += 3) j.tris.push({ mat, pts: [0, 1, 2].map(c => [0, 1, 2].map(a => pos[idx[k + c] * 3 + a] * s[a])) });
    }
    for (const c of children) visit(c, j);
  })(gltf.scenes[gltf.scene].nodes[0], { p: [0, 0, 0], q: ID, s: [1, 1, 1] });
  return joints;
}
const SOURCE = readSource(), at = id => SOURCE[id].p;

// ---------------------------------------------------------------------------
// Meshes: { verts, faces: [{ mat, v: [a, b, c] }] }
// ---------------------------------------------------------------------------
// The faces of a piece that show. The source stacks copies of a face, split along either diagonal (claws, horns, tendrils), and closes each of
// their segments inside: copies count once, and faces back to back go.
function skin(verts, faces) {
  const tri = faces.map(f => { const n = normal(verts, f.v), l = len(n); return l > 1e-10 && { f, n: mul(n, 1 / l), p: f.v.map(v => verts[v]), c: mul(f.v.map(v => verts[v]).reduce(add), 1 / 3) }; }).filter(Boolean);
  const covers = (t, c) => Math.abs(dot(t.n, sub(c, t.p[0]))) < 5e-4 && t.p.every((a, k) => dot(cross(sub(t.p[(k + 1) % 3], a), sub(c, a)), t.n) > -1e-7);
  const kept = [];
  for (const t of tri) {
    if (kept.some(o => dot(o.n, t.n) > 0.999 && covers(o, t.c)) || tri.some(o => dot(o.n, t.n) < -0.999 && covers(o, t.c))) continue;
    kept.push(t);
  }
  return kept.length > 3 ? kept.map(t => t.f) : faces;                       // a sheet with two sides stays
}
// Triangles split into the pieces that touch, with shared corners.
function pieces(tris) {
  const index = new Map(), verts = [], root = [];
  const find = v => { while (root[v] !== v) v = root[v] = root[root[v]]; return v; };
  const faces = tris.map(({ mat, pts }) => {
    const v = pts.map(p => {
      const key = p.map(c => Math.round(c * 5000)).join();
      if (!index.has(key)) { index.set(key, verts.length); root.push(verts.length); verts.push(p); }
      return index.get(key);
    });
    root[find(v[1])] = find(v[0]); root[find(v[2])] = find(v[0]);
    return { mat, v };
  }).filter(({ v: [a, b, c] }) => a !== b && b !== c && c !== a);
  const out = new Map();
  for (const f of faces) {
    const r = find(f.v[0]), m = out.get(r) || { verts: [], faces: [], map: new Map() };
    out.set(r, m);
    m.faces.push({ mat: f.mat, v: f.v.map(v => { if (!m.map.has(v)) { m.map.set(v, m.verts.length); m.verts.push(verts[v]); } return m.map.get(v); }) });
  }
  return [...out.values()].map(({ verts, faces }) => ({ verts, faces: skin(verts, faces) }));
}
const normal = (V, [a, b, c]) => cross(sub(V[b], V[a]), sub(V[c], V[a]));
const extent = V => len([0, 1, 2].map(a => Math.max(...V.map(p => p[a])) - Math.min(...V.map(p => p[a]))));
// How thick a piece is: the diameter of a rod, twice the depth of a plate.
function thickness({ verts, faces }) {
  const c = mul(verts.reduce(add), 1 / verts.length);
  let volume = 0, area = 0;
  for (const { v } of faces) { const n = normal(verts, v); volume += dot(n, sub(verts[v[0]], c)) / 6; area += len(n) / 2; }
  return 4 * Math.abs(volume) / area;
}
// Every corner moved out by d from the faces around it (sharp corners a little farther, so that the faces move by about d).
function grown({ verts, faces }, d) {
  const sum = verts.map(() => [0, 0, 0]), around = verts.map(() => []);
  for (const { v } of faces) { const n = normal(verts, v); if (len(n) > 1e-10) for (const i of v) { sum[i] = add(sum[i], n); around[i].push(norm(n)); } }
  return { faces, verts: verts.map((p, i) => {
    if (len(sum[i]) < 1e-10) return p;
    const n = norm(sum[i]);
    return add(p, mul(n, d / Math.max(0.55, Math.min(...around[i].map(m => dot(n, m))))));
  }) };
}

// Merges corners, cheapest first by the squared distance to the planes they stood for (quadric error), while the surface moves less than `most`.
function simplify({ verts, faces }, most) {
  const V = [...verts], F = faces.map(f => ({ ...f, v: [...f.v] })), Q = V.map(() => new Float64Array(10)), of = V.map(() => new Set());
  const plane = (q, n, d, w) => { const v = [...n, d]; let k = 0; for (let i = 0; i < 4; i++) for (let j = i; j < 4; j++) q[k++] += w * v[i] * v[j]; };
  const cost = (q, [x, y, z]) => q[0] * x * x + 2 * q[1] * x * y + 2 * q[2] * x * z + 2 * q[3] * x + q[4] * y * y + 2 * q[5] * y * z + 2 * q[6] * y + q[7] * z * z + 2 * q[8] * z + q[9];
  const edges = new Map();
  F.forEach((f, i) => {
    const n = normal(V, f.v), unit = len(n) > 1e-12 && norm(n);
    f.v.forEach((a, k) => {
      const b = f.v[(k + 1) % 3], key = a < b ? a + ',' + b : b + ',' + a;
      of[a].add(i);
      if (unit) plane(Q[a], unit, -dot(unit, V[a]), 1);
      const e = edges.get(key) || { a, b, mats: new Set(), n: unit, count: 0 };
      e.mats.add(f.mat); e.count++; edges.set(key, e);
    });
  });
  for (const e of edges.values()) if (e.n && (e.count === 1 || e.mats.size > 1)) {       // rims and colour borders hold their line
    const d = sub(V[e.b], V[e.a]); if (len(d) < 1e-9) continue;
    const n = norm(cross(d, e.n)); for (const v of [e.a, e.b]) plane(Q[v], n, -dot(n, V[v]), e.count === 1 ? 1 : 0.3);
  }
  for (let left = V.length; left > 6;) {
    const options = [];
    const done = new Set();
    for (const f of F) if (f) f.v.forEach((a, k) => {
      const b = f.v[(k + 1) % 3], key = Math.min(a, b) + ',' + Math.max(a, b);
      if (done.has(key)) return;
      done.add(key);
      const q = Q[a].map((x, i) => x + Q[b][i]);
      const [p, c] = [V[a], V[b], mul(add(V[a], V[b]), 0.5)].map(p => [p, Math.max(0, cost(q, p))]).reduce((x, y) => (y[1] < x[1] - 1e-12 ? y : x));
      if (c < most * most) options.push({ a, b, p, q, c: c + 1e-6 * len(sub(V[a], V[b])) });
    });
    options.sort((x, y) => x.c - y.c);
    const touched = new Set();
    let merged = 0;
    for (const { a, b, p, q } of options) {
      if (left <= 6 || touched.has(a) || touched.has(b)) continue;
      const near = new Set([...of[a], ...of[b]]);
      const flips = [...near].some(i => {
        const { v } = F[i];
        if (v.includes(a) && v.includes(b)) return false;
        const was = normal(V, v), now = v.map(x => (x === a || x === b ? p : V[x])), n = cross(sub(now[1], now[0]), sub(now[2], now[0]));
        return len(n) < 1e-9 || dot(norm(n), len(was) > 1e-12 ? norm(was) : norm(n)) < 0.4;
      });
      const ring = v => new Set([...of[v]].flatMap(i => F[i].v)), ra = ring(a);
      if (flips || [...ring(b)].filter(v => ra.has(v) && v !== a && v !== b).length > 2) continue;         // would fold over or pinch
      for (const i of near) {
        const f = F[i];
        for (const v of f.v) touched.add(v);
        if (f.v.includes(a) && f.v.includes(b)) { for (const v of f.v) of[v].delete(i); F[i] = null; continue; }
        f.v = f.v.map(v => (v === b ? a : v)); of[a].add(i);
      }
      of[b].clear(); V[a] = p; Q[a] = q; left--; merged++;
    }
    if (!merged) break;
  }
  return { verts: V, faces: F.filter(Boolean) };
}

// Adds a mesh to geo ({ material: { pos, nrm, idx } }), every face flat; mat: one material for all of it; inside: turned inside out.
function put(geo, { verts, faces }, mat, inside) {
  for (const f of faces) {
    const n = normal(verts, f.v), m = mat || f.mat, g = geo[m] ||= { pos: [], nrm: [], idx: [] }, base = g.pos.length / 3;
    if (!MATERIALS[m]) throw new Error('no material ' + m);
    if (len(n) < 1e-10) continue;
    for (const v of inside ? [...f.v].reverse() : f.v) { g.pos.push(...verts[v]); g.nrm.push(...mul(norm(n), inside ? -1 : 1)); }
    g.idx.push(base, base + 1, base + 2);
  }
}

// ---------------------------------------------------------------------------
// Rig
// ---------------------------------------------------------------------------
const mech = createMech({ name: 'agora-fudeo', title: 'Agora F*deu', materials: MATERIALS, outline: LINE });

// The tail: joints from 3 on drawn together, each lying as high off the ground as it did.
const under = (id, k) => at(id)[1] - k * -Math.min(0, ...SOURCE[id].tris.flatMap(t => t.pts.map(p => p[1])));
const tailScale = i => (i < 3 ? 1 : TAIL_SCALE);
const TAIL = [];
for (let i = 0; i < 16; i++) {
  const p = at('tail' + i);
  if (i <= 3) { TAIL.push(p); continue; }
  const step = mul(sub(p, at('tail' + (i - 1))), TAIL_SCALE), q = add(TAIL[i - 1], step), low = p[1] - under('tail' + i, 1);
  TAIL.push([q[0], under('tail' + i, 1) + low * TAIL_SCALE, q[2]]);
}
const TAIL_END = add(TAIL[15], [-0.16, 0.1, -0.22]);
const belly = i => -Math.min(0, ...SOURCE['tail' + i].tris.flatMap(t => t.pts.map(p => p[1]))) * tailScale(i);
const TAIL_R = TAIL.map((p, i) => Math.max(0.02, Math.min(belly(i), p[1]) - 0.09)).concat(0.02);

// Tentacles and tendrils: every other joint of the source, drawn thicker.
const TYRANT_JOINTS = { back: 8, low: 7, tipL: 5, tipR: 4, beard: 6, wisp: 4 };
const STRANDS = [];
for (const [id, from, thick] of [...SIDES.flatMap(([k]) => [['back' + k, 'torso', 1.5], ['low' + k, 'hips', 1.5]]), ['tipL', 'tail2', 1.5], ['tipR', 'tail3', 1.5],
  ...SIDES.flatMap(([k]) => [['beard' + k, 'neck1', 1.35], ['wisp' + k, 'neck1', 1.35]])]) {
  const all = Object.keys(SOURCE).filter(n => n.startsWith(id) && /^\d+$/.test(n.slice(id.length))), points = all.map(at), n = Math.ceil(points.length / 2);
  const end = add(points.at(-1), sub(points.at(-1), points.at(-2)));
  // How thick the source is at a joint: its corners' distance from the way to the next one.
  const radius = all.map((name, i) => { const d = norm(sub(points[i + 1] || end, points[i])); return Math.max(...SOURCE[name].tris.flatMap(t => t.pts.map(p => len(cross(p, d))))); });
  const r = Array.from({ length: n }, (_, i) => radius[i * 2] * thick);
  STRANDS.push([id, from, Array.from({ length: n }, (_, i) => points[i * 2]), end, r[0], (TYRANT_JOINTS[id] || TYRANT_JOINTS[id.slice(0, -1)]) / n, r]);
}

// More tentacles than the source has, fanning out where its shoulder blades were and along the spine: [id, radius, points of the left one].
const MORE = [
  ['crest', 0.15, [[0.42, 3.45, 0.05], [0.66, 4.15, -0.2], [1.0, 4.8, -0.55], [1.42, 5.1, -1.05], [1.66, 4.82, -1.55]]],
  ['side', 0.17, [[0.92, 3.1, 0.15], [1.5, 3.62, -0.15], [2.1, 4.12, -0.55], [2.66, 4.22, -1.05], [2.96, 3.82, -1.45]]],
  ['flank', 0.15, [[0.8, 2.8, -0.6], [1.4, 2.98, -1.1], [1.95, 3.3, -1.6], [2.46, 3.3, -2.1], [2.76, 2.9, -2.5]]],
  ['spine', 0.14, [[0.24, 3.3, -0.45], [0.38, 3.95, -0.95], [0.54, 4.5, -1.5], [0.8, 4.76, -2.1], [0.9, 4.4, -2.6]]],
];
for (const [id, r, pts] of MORE) for (const [k, s] of SIDES) {
  const n = 9, own = pts.map(([x, y, z], i) => [s * x * (1 - s * 0.03 * i), y + s * 0.05 * i, z + s * 0.06 * i]);        // the two sides differ a little
  STRANDS.push([id + k, 'torso', Array.from({ length: n }, (_, i) => along(own, i / n)), own.at(-1), r, 8 / n, Array.from({ length: n }, (_, i) => r * (1 - 0.8 * (i / n) ** 1.3)), { spine: 16, crest: 5 }[id]]);    // limp, the middle ones fall over the flanks
}

// Outermost corners of a joint's mesh.
const tips = id => {
  const all = SOURCE[id].tris.flatMap(t => t.pts), out = new Set();
  for (const x of [-1, 0, 1]) for (const y of [-1, 0, 1]) for (const z of [-1, 0, 1]) if (x || y || z) out.add(all.reduce((a, b) => (dot(b, [x, y, z]) > dot(a, [x, y, z]) ? b : a)));
  return [...out];
};
const both = pts => pts.flatMap(p => [p, [-p[0], p[1], p[2]]]);

const CORE = add(at('core'), [0, -0.14, 0.03]), CHARGE = add(TORSO, [0, 0.55, 0.35]), MOUTH = [0, 3.4, 2.6];
const boss = finalBoss(mech, 'agora-fudeo', {
  shoulder: s => [s * 1.18, 2.88, 0.79], CORE, CHARGE, EYES: at('eyes'), MOUTH, BLASTS: [[0.6, 2.8, 1.3], [-0.8, 3.2, 0.4], [0, 2.44, 1.3]],
  TAIL, TAIL_END, TAIL_R, tailStep: 6 / 16, TAIL_LIMP: 0.5, strands: STRANDS,
  REST_HAND: s => [s * 2.09, 1.44, 2.32], REST_GRIP: [11, 7.5, -14], WALK_HAND: [2.15, 1.5, 1.95], SWING: [0, 0.12, 0.62],
  restFoot: s => ({ p: [s * 1.32, ANKLE, s > 0 ? -0.88 : -0.64], q: euler([0, s * 14, 0]) }), ROAR: [-4, 4], NECK: -7,
  HAND_TIPS: both(tips('handL')), FOOT_TIPS: both(tips('footL')),
});

// ---------------------------------------------------------------------------
// Body
// ---------------------------------------------------------------------------
const strandJoint = new Set(STRANDS.flatMap(([id]) => Object.keys(SOURCE).filter(n => n.startsWith(id) && /^\d+$/.test(n.slice(id.length)))));
let before = 0, after = 0;
// The lights are cut into bands from the tip of the tail (0) to the mouth (1), one joint per band and body joint, so that they can go out one after
// the other; the core and the eyes have joints of their own. The surge is a copy of every light in the colour of the energy, cut the same way: a band is hidden at size 0 and covers its light at size 1. The core's lights are discs behind the black hole, so the hole is copied in front of theirs.
const BANDS = 26, TIP = TAIL_END[2], SURGE = { vein: 'surge', glow: 'surge', glowHot: 'surgeHot', void: 'void' }, bands = {};
function addBands(id, { verts, faces }, light) {
  const origin = id.startsWith('tail') ? TAIL[+id.slice(4)] : id === 'core' ? CORE : at(id), arm = /Arm|hand/.test(id);
  for (const f of faces) {
    const z = add(origin, qrot(SOURCE[id].q, mul(f.v.map(v => verts[v]).reduce(add), 1 / 3)))[2];
    const u = Math.max(0, Math.min(arm ? 0.92 : 1, (z - TIP) / (MOUTH[2] - TIP))), band = Math.round(u * BANDS), name = (light ? 'light_' : 'surge_') + id + '_' + band;
    if (!bands[name]) { bands[name] = { u: band / BANDS, light, geo: {} }; mech.node(name, id); }
    put(bands[name].geo, { verts, faces: [f] }, light ? f.mat : SURGE[f.mat]);
  }
}
for (const [id, { tris }] of Object.entries(SOURCE)) {
  if (!tris.length || strandJoint.has(id) || id.startsWith('blade')) continue;
  const k = id.startsWith('tail') ? tailScale(+id.slice(4)) : 1, geo = {}, solid = [];
  before += tris.length;
  for (let m of pieces(k === 1 ? tris : tris.map(t => ({ mat: t.mat, pts: t.pts.map(p => mul(p, k)) })))) {
    const { mat } = m.faces[0], light = LIGHTS.includes(mat), size = extent(m.verts);
    if (size < 0.05) continue;                                                 // specks
    const thick = thickness(m);
    if (id === 'neck1' && thick < 0.07 && size > 0.4) continue;                // stiff hairs under the jaw: they hid the core, and the tendrils stay
    if (FATTER[mat] && id !== 'core' && id !== 'eyes') m = grown(m, FATTER[mat]);
    m = simplify(m, light ? DETAIL / 3 : Math.min(DETAIL, size * 0.05));
    after += m.faces.length;
    const banded = light && id !== 'core' && id !== 'eyes';
    if (banded) addBands(id, m, true); else put(geo, m);
    if (light) { const lit = m.faces.filter(f => SURGE[f.mat]); if (lit.length) addBands(id, grown({ ...m, faces: lit }, id.startsWith('tail') ? 0.035 : 0.02)); continue; }
    if (size > 0.16) put(geo, grown(m, Math.min(LINE * k, thick * 0.3)), 'outline', true);
    if (size > 0.3) solid.push(m.faces.map(f => f.v.map(v => m.verts[v])));
  }
  mech.mesh(id, geo, solid);
}
for (const [name, { geo }] of Object.entries(bands)) mech.mesh(name, geo);
for (const [id, , pts, end, , , r] of STRANDS) boss.ids[id].forEach((joint, i) => {
  mech.part(joint, pts[i]).pipe('tendril', pts[i], pts[i + 1] || end, r[i], r[i + 1] ?? 0.015, { sides: 6 });
});
boss.buildEffects('surge', 'surgeHot');
console.log(`body: ${before} triangles in the source, ${after} here`);

// ---------------------------------------------------------------------------
// The special and the death, on top of the final boss's clips. at and u: 0..1 of the clip and of the way from the tail to the mouth.
// ---------------------------------------------------------------------------
const { special, death } = boss.clips;
// A pose of the special at its moment u, second t, with the tentacles rolling up and shooting out.
const charging = (t, u) => pose => ({ ...pose, charge: 0, tense: {
  coil: track(u, [[0, 0], [0.04, 0], [0.4, 1], [0.45, 1], [0.52, 0, 'fall'], [1, 0]]) * (1 - 0.03 * (1 + Math.sin(t * 57))),
  erect: track(u, [[0, 0], [0.45, 0], [0.53, 1, 'fall'], [0.84, 1], [1, 0]]) * (1 - 0.03 * (1 + Math.sin(t * 57))),
} });

// The special: a slow, gathering charge while the surge climbs to the mouth and the tentacles roll up, a held breath, and the release in a few
// hundredths of a second. The surge runs out of the mouth, tail first, during the breath.
const LENGTH = SPECIAL.length, OUT = SPECIAL.breath - 0.005, PACE = [[0, 0], [1.4, 0.435, 'gather'], [1.5, 0.44, 'even'], [OUT, 0.54, 'even'], [2.07, 0.84, 'even'], [LENGTH, 1, 'even']];
function specialPose(at) {
  const t = at * LENGTH, m = t < 1.4 ? 0.435 * (t / 1.4) ** 1.5 : track(t, PACE), pose = special.pose(m);
  return { ...charging(t, m)(pose), ball: pose.ball * smooth((m - 0.35) / 0.08), surge: u => (m >= 0.03 + 0.4 * u && m < 0.54 + 0.3 * u ? 1 : 0) };
}

// The death: a special that gets out of hand. The charge climbs flickering, with blasts and shakes, until the core bursts (BURST), the tentacles
// shoot out and the last breath goes up into the sky; then the lights go out for good, tail first, and it falls as the final boss does.
const BURST = 1.35, FALL = 1.65;
const flash = (t, when, rate) => burst(t / DYING, when / DYING, rate * DYING);
const flickers = (t, u) => { const x = Math.sin(Math.floor(t * 20) * 12.9898 + u * 311.7) * 43758.5453; return x - Math.floor(x) > 0.3; };
function deathPose(at) {
  const t = at * DYING, m = Math.min(0.435, 0.435 * (t / 1.25) ** 1.3), blown = t >= BURST - 1e-6, rage = track(t, [[0, 0.35], [BURST, 1], [FALL, 0.8], [FALL + 0.4, 0], [DYING, 0]]);
  const jolt = flash(t, 0.05, 6) + flash(t, 0.55, 6) + flash(t, 0.95, 6) + 1.6 * flash(t, BURST, 5), shake = rage * Math.sin(t * 71), sway = rage * Math.sin(t * 23);
  const pose = charging(t, blown ? track(t, [[BURST, 0.45], [BURST + 0.07, 0.53, 'even'], [DYING, 0.54]]) : m)(special.pose(m));
  const breath = blown ? track(t, [[BURST, 0.3], [BURST + 0.06, 1.15], [FALL, 0.95], [FALL + 0.2, 0], [DYING, 0]]) * (0.82 + 0.18 * Math.sin(t * 90)) : 0;
  return {
    from: { ...pose, lean: add(pose.lean, [-5 * jolt + 1.6 * shake, 5 * sway, 2.5 * shake]), head: add(pose.head, [3 * shake, 9 * sway, 0]), beam: 1,
      jaw: blown ? 24 + 3 * shake : pose.jaw + 14 * jolt },
    to: death.pose(track(t, [[0, 0.24], [FALL, 0.24], [DYING, 1, 'even']])), mix: smooth((t - FALL) / 0.45),
    lights: {
      core: blown ? Math.max(0, 2.1 - (t - BURST) * 26) : 1 + 0.55 * (t / BURST) ** 2 + 0.12 * rage * Math.sin(t * 40) + 0.3 * jolt,
      ball: blown ? breath : 1.1 * smooth((t - 0.95) / 0.35) * (1 + 0.15 * shake), breath, charge: 0,
      boom0: flash(t, 0.55, 6) + 0.7 * flash(t, 1.55, 6), boom1: flash(t, 0.05, 6) + flash(t, 0.95, 6), boom2: 1.5 * flash(t, BURST, 4.2),
    },
    surge: u => (t >= 0.05 + 1.1 * u ** 0.8 && t < out(u) && (t > 1.2 || flickers(t, u)) ? 1 : 0),
    light: u => (t < out(u) ? 1 : 0),
  };
}
const out = u => 1.55 + 0.55 * u;

// A solved pose part of the way (k) to another.
function blend(a, b, k) {
  const mixed = {};
  for (const id of new Set([...Object.keys(a), ...Object.keys(b)])) {
    const x = a[id] || {}, y = b[id] || {};
    mixed[id] = {
      ...(x.t && y.t && { t: lerp(x.t, y.t, k) }), ...(x.q && y.q && { q: nlerp(x.q, y.q, k) }),
      ...((x.s !== undefined || y.s !== undefined) && { s: (x.s ?? 1) * (1 - k) + (y.s ?? 1) * k }),
    };
  }
  return mixed;
}
function solve(pose) {
  const solved = pose.from ? blend(boss.solve(pose.from), boss.solve(pose.to), pose.mix) : boss.solve(pose);
  if (pose.from) for (const [k, s] of SIDES) boss.leg(solved, k, s, { p: solved.hips.t, q: solved.hips.q }, pose.to);      // blended legs would sink
  for (const [id, s] of Object.entries(pose.lights || {})) solved[id] = { ...solved[id], s };
  for (const [name, { u, light }] of Object.entries(bands)) solved[name] = { s: light ? pose.light?.(u) ?? 1 : pose.surge?.(u) || 0 };
  return solved;
}
const clips = { ...boss.clips, special: { time: LENGTH, frames: 96, pose: specialPose }, death: { time: DYING, frames: 136, pose: deathPose } };

mech.write({ clips, solve });
if (process.argv.includes('--check')) boss.check(solve, clips);
