// Raymarches a posed hero into one sprite cell: orthographic, from a high 3/4 camera south of the hero, lit from the
// upper left with a cast shadow to the lower right, matching the Knight sheet. Supersampled, with a hard alpha edge
// and banded tones so it reads as pixel art.
import { norm } from './sdf.mjs';

export const CELL = 128, PPU = 36, FEET_Y = 92;   // feet row: CONFIG.view.heroSprite.sheets[hero].originY = FEET_Y / CELL
const PITCH = 48 * Math.PI / 180, SS = 3;
const LIGHT = norm([-0.7, 1.9, -0.45]);
const FWD = [0, -Math.sin(PITCH), -Math.cos(PITCH)], UP = [0, Math.cos(PITCH), -Math.sin(PITCH)];
const BOUND = 2.1, TOP = 2.8;

// dir: facing index, k·45° from East with screen y down (tools/sprite-dirs.mjs). scale: render at scale× resolution.
export function renderCell(model, dir, scale = 1) {
  const S = CELL * scale, ppu = PPU * scale, ox = S / 2, oy = FEET_Y * scale;
  const a = dir * Math.PI / 4, phi = Math.atan2(Math.cos(a), Math.sin(a)), c = Math.cos(phi), s = Math.sin(phi);
  // world -> hero space: undo the facing turn about y
  const sdf = (x, y, z) => model.map(c * x - s * z, y, s * x + c * z);
  const dist = (x, y, z) => {
    const box = Math.max(Math.abs(x) - BOUND, Math.abs(z) - BOUND, y - TOP, -y - 0.05);
    return box > 0.05 ? box : sdf(x, y, z).d;
  };
  const px = Buffer.alloc(S * S * 4);
  for (let py = 0; py < S; py++) for (let qx = 0; qx < S; qx++) {
    let r = 0, g = 0, b = 0, cov = 0, sh = 0;
    for (let sy = 0; sy < SS; sy++) for (let sx = 0; sx < SS; sx++) {
      const u = (qx + (sx + 0.5) / SS - ox) / ppu, v = (oy - (py + (sy + 0.5) / SS)) / ppu;
      const o = [u, -FWD[1] * 6 + UP[1] * v, -FWD[2] * 6 + UP[2] * v];
      const hit = march(dist, o, FWD);
      if (hit) {
        const col = shade(sdf, dist, hit);
        r += col[0]; g += col[1]; b += col[2]; cov++;
      } else {
        const t = -o[1] / FWD[1], p = [o[0], 0.001, o[2] + FWD[2] * t];
        if (march(dist, p, LIGHT, 4)) sh++;
      }
    }
    const i = (py * S + qx) * 4, n = SS * SS;
    if (cov * 2 >= n) { px[i] = r / cov; px[i + 1] = g / cov; px[i + 2] = b / cov; px[i + 3] = 255; }
    else if (sh * 2 >= n) { px[i] = 8; px[i + 1] = 8; px[i + 2] = 12; px[i + 3] = 190; }
  }
  return px;
}

function march(dist, o, d, maxT = 12) {
  let t = 0;
  for (let k = 0; k < 160 && t < maxT; k++) {
    const x = o[0] + d[0] * t, y = o[1] + d[1] * t, z = o[2] + d[2] * t;
    const v = dist(x, y, z);
    if (v < 0.0015) return [x, y, z];
    t += Math.max(v * 0.9, 0.001);
  }
  return null;
}

function shade(sdf, dist, p) {
  const e = 0.002, f = (x, y, z) => sdf(x, y, z).d;
  const n = norm([f(p[0] + e, p[1], p[2]) - f(p[0] - e, p[1], p[2]), f(p[0], p[1] + e, p[2]) - f(p[0], p[1] - e, p[2]),
    f(p[0], p[1], p[2] + e) - f(p[0], p[1], p[2] - e)]);
  const hit = sdf(...p), mat = hit.part.color(hit.q);
  if (mat.glow) return mat.rgb;
  const o = [p[0] + n[0] * 0.01, p[1] + n[1] * 0.01, p[2] + n[2] * 0.01];
  const lit = march(dist, o, LIGHT, 3) ? 0 : 1;
  const ndl = Math.max(0, n[0] * LIGHT[0] + n[1] * LIGHT[1] + n[2] * LIGHT[2]);
  // a short probe along the normal darkens creases
  const ao = Math.min(1, 0.55 + 6 * f(p[0] + n[0] * 0.06, p[1] + n[1] * 0.06, p[2] + n[2] * 0.06));
  const k = Math.round((0.38 + 0.85 * ndl * lit) * ao * 7) / 7;
  const hl = norm([LIGHT[0] - FWD[0], LIGHT[1] - FWD[1], LIGHT[2] - FWD[2]]);
  const spec = lit * (mat.spec || 0) * Math.pow(Math.max(0, n[0] * hl[0] + n[1] * hl[1] + n[2] * hl[2]), 24);
  return mat.rgb.map((c) => Math.min(255, c * k + 255 * spec));
}
