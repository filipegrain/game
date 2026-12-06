// Renderer for the world models (tools/world3d): the same camera, light and banded shading as tools/hero3d/render.mjs,
// but for any size of object (a Keep or a goblin) at any pixel density, with parts that carry bounding spheres so big
// structures stay fast. Units: meters, y up, the object's feet at the origin facing +z (toward the camera at dir 2).
import { norm, len3, inverter, add, sub, mul, dot, roundCone } from '../hero3d/sdf.mjs';

export const PPU = 36;   // game scale: pixels per meter at zoom 1 (a 1.8 m hero is ~65 px)
const PITCH = 48 * Math.PI / 180;
const LIGHT = norm([-0.7, 1.9, -0.45]);
const FWD = [0, -Math.sin(PITCH), -Math.cos(PITCH)], UP = [0, Math.cos(PITCH), -Math.sin(PITCH)];
const SP = Math.sin(PITCH), CP = Math.cos(PITCH);

// ------------------------------------------------------------------ scene graph with bounded parts
// groups: [[M (group space -> root), parts: [{ f, color, b?: [cx, cy, cz, r] }]]]
export function model(rootM, groups) {
  const toRoot = inverter(rootM), inv = groups.map(([M]) => inverter(M));
  return {
    map(x, y, z) {
      const r = toRoot(x, y, z);
      let d = 1e9, part = null, q = null;
      for (let g = 0; g < groups.length; g++) {
        const p = inv[g](r[0], r[1], r[2]), parts = groups[g][1];
        for (let k = 0; k < parts.length; k++) {
          const pt = parts[k], b = pt.b;
          if (b && len3(p[0] - b[0], p[1] - b[1], p[2] - b[2]) - b[3] > d) continue;
          const v = pt.f(p[0], p[1], p[2]);
          if (v < d) { d = v; part = pt; q = p; }
        }
      }
      return { d, part, q };
    },
  };
}
export const scaled = (m, k) => ({ map(x, y, z) { const r = m.map(x / k, y / k, z / k); return { d: r.d * k, part: r.part, q: r.q }; } });

// ------------------------------------------------------------------ render
// view: { bound (m, half width of the box holding the object), top (m), dir (facing index, 2 = S), ppu, ss, amb (ambient light) }
// returns { w, h, ox, oy, px } with (ox, oy) the pixel under the object's origin.
export function render(m, { bound = 1.3, top = 2.6, dir = 2, ppu = PPU, ss = 3, amb = 0.38 }) {
  const w = Math.ceil((2 * bound + 0.4 * top) * ppu) + 4, ox = Math.ceil(bound * ppu) + 2;
  const oy = Math.ceil((top * CP + bound * SP) * ppu) + 2, h = oy + Math.ceil((bound + 0.26 * top) * SP * ppu) + 4;
  const a = dir * Math.PI / 4, phi = Math.atan2(Math.cos(a), Math.sin(a)), c = Math.cos(phi), s = Math.sin(phi);
  const D = top + 2 * bound + 1, maxT = 2 * D + top;
  const sdf = (x, y, z) => m.map(c * x - s * z, y, s * x + c * z);
  const dist = (x, y, z) => {
    const lx = c * x - s * z, lz = s * x + c * z;
    const box = Math.max(Math.abs(lx) - bound, Math.abs(lz) - bound, y - top, -y - 0.05);
    return box > 0.05 ? box : sdf(x, y, z).d;
  };
  const px = Buffer.alloc(w * h * 4);
  for (let py = 0; py < h; py++) for (let qx = 0; qx < w; qx++) {
    let r = 0, g = 0, b = 0, cov = 0, sh = 0;
    for (let sy = 0; sy < ss; sy++) for (let sx = 0; sx < ss; sx++) {
      const u = (qx + (sx + 0.5) / ss - ox) / ppu, v = (oy - (py + (sy + 0.5) / ss)) / ppu;
      const o = [u - FWD[0] * D, UP[1] * v - FWD[1] * D, UP[2] * v - FWD[2] * D];
      const hit = march(dist, o, FWD, maxT);
      if (hit) {
        const col = shade(sdf, dist, hit, amb);
        r += col[0]; g += col[1]; b += col[2]; cov++;
      } else {
        const t = -o[1] / FWD[1], p = [o[0], 0.001, o[2] + FWD[2] * t];
        if (march(dist, p, LIGHT, top * 1.2 + 1)) sh++;
      }
    }
    const i = (py * w + qx) * 4, n = ss * ss;
    if (cov * 2 >= n) { px[i] = r / cov; px[i + 1] = g / cov; px[i + 2] = b / cov; px[i + 3] = 255; }
    else if (sh * 2 >= n) { px[i] = 8; px[i + 1] = 8; px[i + 2] = 12; px[i + 3] = 150; }
  }
  return { w, h, ox, oy, px };
}

function march(dist, o, d, maxT) {
  let t = 0;
  for (let k = 0; k < 220 && t < maxT; k++) {
    const x = o[0] + d[0] * t, y = o[1] + d[1] * t, z = o[2] + d[2] * t;
    const v = dist(x, y, z);
    if (v < 0.0015) return [x, y, z];
    t += Math.max(v * 0.85, 0.001);
  }
  return null;
}

function shade(sdf, dist, p, amb) {
  const e = 0.002, f = (x, y, z) => sdf(x, y, z).d;
  const n = norm([f(p[0] + e, p[1], p[2]) - f(p[0] - e, p[1], p[2]), f(p[0], p[1] + e, p[2]) - f(p[0], p[1] - e, p[2]),
    f(p[0], p[1], p[2] + e) - f(p[0], p[1], p[2] - e)]);
  const hit = sdf(...p), mat = hit.part.color(hit.q, n);
  if (mat.glow) return mat.rgb;
  const o = [p[0] + n[0] * 0.01, p[1] + n[1] * 0.01, p[2] + n[2] * 0.01];
  const lit = march(dist, o, LIGHT, 8) ? 0 : 1;
  const ndl = Math.max(0, dot(n, LIGHT));
  const ao = Math.min(1, 0.55 + 6 * f(p[0] + n[0] * 0.06, p[1] + n[1] * 0.06, p[2] + n[2] * 0.06));
  const k = Math.round((amb + 0.85 * ndl * lit) * ao * 7) / 7;
  const hl = norm([LIGHT[0] - FWD[0], LIGHT[1] - FWD[1], LIGHT[2] - FWD[2]]);
  const spec = lit * (mat.spec || 0) * Math.pow(Math.max(0, dot(n, hl)), 24);
  return mat.rgb.map((c) => Math.min(255, c * k + 255 * spec));
}

// ------------------------------------------------------------------ noise
export function hash(x, y = 0, z = 0) {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(z | 0, 1103515245);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
const sm = (t) => t * t * (3 - 2 * t);
export function vnoise2(x, y) {
  const ix = Math.floor(x), iy = Math.floor(y), fx = sm(x - ix), fy = sm(y - iy);
  const a = hash(ix, iy), b = hash(ix + 1, iy), c = hash(ix, iy + 1), d = hash(ix + 1, iy + 1);
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
}
export function vnoise3(x, y, z) {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z), fx = sm(x - ix), fy = sm(y - iy), fz = sm(z - iz);
  const l = (a, b, t) => a + (b - a) * t;
  const v = (i, j, k) => hash(ix + i, iy + j, iz + k);
  return l(l(l(v(0, 0, 0), v(1, 0, 0), fx), l(v(0, 1, 0), v(1, 1, 0), fx), fy),
    l(l(v(0, 0, 1), v(1, 0, 1), fx), l(v(0, 1, 1), v(1, 1, 1), fx), fy), fz);
}
export const fbm2 = (x, y, oct = 4) => { let s = 0, a = 0.5, f = 1; for (let i = 0; i < oct; i++) { s += a * vnoise2(x * f, y * f); a *= 0.5; f *= 2.03; } return s / (1 - Math.pow(0.5, oct)); };

// ------------------------------------------------------------------ extra primitives and operators
export const box = (c, hs, r = 0) => (x, y, z) => {
  const qx = Math.abs(x - c[0]) - hs[0] + r, qy = Math.abs(y - c[1]) - hs[1] + r, qz = Math.abs(z - c[2]) - hs[2] + r;
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qy, qz), 0) - r;
};
// vertical capped cone / cylinder from y0 (radius r0) to y1 (radius r1) about the axis through (cx, cz)
export const cone = (cx, cz, y0, y1, r0, r1) => {
  const h = (y1 - y0) / 2, cy = (y0 + y1) / 2, k2x = r1 - r0, k2y = 2 * h, k2l = k2x * k2x + k2y * k2y;
  return (x, y, z) => {
    const qx = Math.hypot(x - cx, z - cz), qy = y - cy;
    const cax = qx - Math.min(qx, qy < 0 ? r0 : r1), cay = Math.abs(qy) - h;
    const t = Math.max(0, Math.min(1, ((r1 - qx) * k2x + (h - qy) * k2y) / k2l));
    const cbx = qx - r1 + k2x * t, cby = qy - h + k2y * t;
    const s = cbx < 0 && cay < 0 ? -1 : 1;
    return s * Math.sqrt(Math.min(cax * cax + cay * cay, cbx * cbx + cby * cby));
  };
};
export const cyl = (cx, cz, y0, y1, r) => cone(cx, cz, y0, y1, r, r);
// square pyramid (hip roof) on the base y0 with half size a, apex at y1
export const pyramid = (cx, cz, y0, y1, a) => {
  const H = y1 - y0, l = Math.hypot(H, a);
  return (x, y, z) => {
    const m = Math.max(Math.abs(x - cx), Math.abs(z - cz)), py = y - y0;
    return Math.max((m * H + py * a - a * H) / l, -py);
  };
};
export const U = (...fs) => (x, y, z) => { let d = 1e9; for (const f of fs) { const v = f(x, y, z); if (v < d) d = v; } return d; };
export const I = (...fs) => (x, y, z) => { let d = -1e9; for (const f of fs) { const v = f(x, y, z); if (v > d) d = v; } return d; };
export const cut = (f, g) => (x, y, z) => Math.max(f(x, y, z), -g(x, y, z));
export const smin = (k, ...fs) => (x, y, z) => {
  let d = fs[0](x, y, z);
  for (let i = 1; i < fs.length; i++) { const b = fs[i](x, y, z), h = Math.max(k - Math.abs(d - b), 0) / k; d = Math.min(d, b) - h * h * k * 0.25; }
  return d;
};
export const bumpy = (f, amp, freq, seed = 0) => (x, y, z) => f(x, y, z) + amp * (vnoise3(x * freq + seed, y * freq, z * freq) - 0.5);
// an elongated octahedron (crystal) centred at c, half extents r
export const crystal = (c, r) => (x, y, z) => {
  const px = Math.abs(x - c[0]) / r[0], py = Math.abs(y - c[1]) / r[1], pz = Math.abs(z - c[2]) / r[2];
  return (px + py + pz - 1) * 0.577 * Math.min(r[0], r[1], r[2]);
};
// a straight shaft from a to b with radius r (thin wrapper so call sites read like the rest)
export const rod = (a, b, r0, r1 = r0) => roundCone(a, b, r0, r1);

// ------------------------------------------------------------------ materials
export const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const tint = (c, k) => c.map((v) => Math.max(0, Math.min(255, v * k)));
// running-bond masonry: u runs along the wall, y up
export function bricks(u, y, base, mortar, { h = 0.24, l = 0.42, vary = 0.16, seed = 0 } = {}) {
  const row = Math.floor(y / h), off = (row & 1) * l * 0.5, col = Math.floor((u + off) / l);
  const fy = y / h - row, fx = (u + off) / l - col;
  if (fy < 0.09 || fx < 0.05) return mortar;
  const n = hash(row, col, seed), k = 1 + vary * (n * 2 - 1) + 0.05 * (vnoise2(u * 30, y * 30) - 0.5);
  return tint(base, k);
}
// overlapping shingle rows (roof tiles): u across, y down the slope
export function shingles(u, y, base, { h = 0.16, l = 0.22, vary = 0.18, seed = 3 } = {}) {
  const row = Math.floor(y / h), off = (row & 1) * l * 0.5, col = Math.floor((u + off) / l);
  const fy = y / h - row, fx = (u + off) / l - col;
  const n = hash(row, col, seed), edge = fy < 0.16 ? 0.62 : fx < 0.06 ? 0.75 : 1;
  return tint(base, edge * (1 + vary * (n * 2 - 1)));
}
export function planks(u, v, base, { w = 0.16, vary = 0.14, seed = 5 } = {}) {
  const i = Math.floor(u / w), fu = u / w - i, n = hash(i, seed);
  const grain = 0.06 * (vnoise2(i * 7.1, v * 9) - 0.5);
  return fu < 0.08 ? tint(base, 0.55) : tint(base, 1 + vary * (n * 2 - 1) + grain);
}
export const furry = (a, b) => (q) => {
  const n = vnoise3(q[0] * 55, q[1] * 55, q[2] * 55);
  return { rgb: mix(a, b, Math.round(n * 3) / 3) };
};
export const flat = (rgb, spec = 0) => () => ({ rgb, spec });
export const glow = (rgb) => () => ({ rgb, glow: true });
export { norm, add, sub, mul, dot, len3 };
