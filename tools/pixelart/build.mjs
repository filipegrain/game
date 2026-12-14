// Procedural 2D pixel-art sprite builder for Litoral Defense (Pacific Rim Mechs vs Kaijus).
// Zero external dependencies; uses tools/png.mjs to emit base64 PNG data URIs into src/sprites.js and src/world-sprites.js.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { encodePng } from '../png.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUTLINE = '#0b0e14';

function parseColor(c) {
  if (Array.isArray(c)) return c;
  const h = c.startsWith('#') ? c.slice(1) : c;
  if (h.length === 6) {
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16), 255];
  }
  if (h.length === 8) {
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16), parseInt(h.slice(6, 8), 16)];
  }
  throw new Error('Bad color: ' + c);
}

class PixelCanvas {
  constructor(w, h) {
    this.w = w;
    this.h = h;
    this.data = new Uint8Array(w * h * 4);
  }

  px(x, y, col) {
    const ix = Math.round(x), iy = Math.round(y);
    if (ix < 0 || iy < 0 || ix >= this.w || iy >= this.h) return;
    const [r, g, b, a] = parseColor(col);
    const i = (iy * this.w + ix) * 4;
    this.data[i] = r;
    this.data[i + 1] = g;
    this.data[i + 2] = b;
    this.data[i + 3] = a;
  }

  alphaAt(x, y) {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return 0;
    return this.data[(y * this.w + x) * 4 + 3];
  }

  rect(x, y, w, h, col) {
    const x0 = Math.round(x), y0 = Math.round(y);
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.px(x0 + i, y0 + j, col);
  }

  hline(x1, x2, y, col) {
    const a = Math.min(x1, x2), b = Math.max(x1, x2);
    for (let x = a; x <= b; x++) this.px(x, y, col);
  }

  vline(x, y1, y2, col) {
    const a = Math.min(y1, y2), b = Math.max(y1, y2);
    for (let y = a; y <= b; y++) this.px(x, y, col);
  }

  line(x0, y0, x1, y1, col) {
    let x = Math.round(x0), y = Math.round(y0);
    const tx = Math.round(x1), ty = Math.round(y1);
    const dx = Math.abs(tx - x), sx = x < tx ? 1 : -1;
    const dy = -Math.abs(ty - y), sy = y < ty ? 1 : -1;
    let err = dx + dy;
    for (;;) {
      this.px(x, y, col);
      if (x === tx && y === ty) break;
      const e2 = 2 * err;
      if (e2 >= dy) { err += dy; x += sx; }
      if (e2 <= dx) { err += dx; y += sy; }
    }
  }

  ellipse(cx, cy, rx, ry, col) {
    const x0 = Math.floor(cx - rx), x1 = Math.ceil(cx + rx);
    const y0 = Math.floor(cy - ry), y1 = Math.ceil(cy + ry);
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const dx = (x - cx) / (rx || 0.5), dy = (y - cy) / (ry || 0.5);
        if (dx * dx + dy * dy <= 1) this.px(x, y, col);
      }
    }
  }

  symPx(cx, dx, y, col) {
    this.px(cx - dx, y, col);
    this.px(cx + dx, y, col);
  }

  symRect(cx, dx, y, w, h, col) {
    this.rect(cx - dx - w + 1, y, w, h, col);
    this.rect(cx + dx, y, w, h, col);
  }

  // Adds a crisp 1px dark outline around opaque pixels (4-connected).
  outline(col = OUTLINE, maxY = this.h - 1) {
    const c = parseColor(col);
    const toMark = [];
    for (let y = 0; y <= maxY; y++) {
      for (let x = 0; x < this.w; x++) {
        if (this.alphaAt(x, y) > 0) continue;
        if (
          this.alphaAt(x - 1, y) > 0 ||
          this.alphaAt(x + 1, y) > 0 ||
          this.alphaAt(x, y - 1) > 0 ||
          this.alphaAt(x, y + 1) > 0
        ) {
          toMark.push([x, y]);
        }
      }
    }
    for (const [x, y] of toMark) {
      const i = (y * this.w + x) * 4;
      this.data[i] = c[0];
      this.data[i + 1] = c[1];
      this.data[i + 2] = c[2];
      this.data[i + 3] = c[3];
    }
  }

  // Nearest-neighbor integer upscale to an RGBA Buffer.
  upscale(scale) {
    const W = this.w * scale, H = this.h * scale;
    const out = Buffer.alloc(W * H * 4);
    for (let y = 0; y < this.h; y++) {
      for (let x = 0; x < this.w; x++) {
        const s = (y * this.w + x) * 4;
        const r = this.data[s], g = this.data[s + 1], b = this.data[s + 2], a = this.data[s + 3];
        if (a === 0) continue;
        for (let dy = 0; dy < scale; dy++) {
          const ty = y * scale + dy;
          for (let dx = 0; dx < scale; dx++) {
            const tx = x * scale + dx;
            const d = (ty * W + tx) * 4;
            out[d] = r; out[d + 1] = g; out[d + 2] = b; out[d + 3] = a;
          }
        }
      }
    }
    return { W, H, buf: out };
  }
}

function toDataUri(W, H, buf) {
  return 'data:image/png;base64,' + encodePng(W, H, buf).toString('base64');
}

function computeHeight(W, H, buf, oy) {
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      if (buf[(y * W + x) * 4 + 3] > 0) return Math.max(1, oy - y);
    }
  }
  return 16;
}

// ---------------------------------------------------------------------------
// 3 Hero Mechs (32x32 -> 128x128, feet+outline end at row 27 => y = 112)
// ---------------------------------------------------------------------------
function makeHero(drawFn) {
  const g = new PixelCanvas(32, 32);
  drawFn(g);
  g.outline(OUTLINE, 27);
  const { W, H, buf } = g.upscale(4);
  return { frameW: 128, frameH: 128, src: toDataUri(W, H, buf) };
}

function drawHeroWarrior(g) {
  const cobalt = '#2563eb', cobaltDk = '#1e3a8a', cobaltHi = '#60a5fa';
  const steel = '#64748b', steelHi = '#cbd5e1', joint = '#1e293b';
  const glow = '#ff6b1a', glowHi = '#ffd166', blade = '#fff3b0';

  // Legs & heavy boots (feet end at y=26 so outline lands on y=27 -> 112)
  g.rect(11, 18, 4, 6, cobaltDk);
  g.rect(17, 18, 4, 6, cobaltDk);
  g.rect(11, 19, 3, 2, steel);
  g.rect(18, 19, 3, 2, steel);
  g.rect(10, 24, 5, 3, steel);
  g.rect(17, 24, 5, 3, steel);
  g.hline(10, 14, 26, joint);
  g.hline(17, 21, 26, joint);

  // Pelvis & chunky armored torso
  g.rect(12, 16, 8, 3, joint);
  g.rect(14, 16, 4, 2, steel);
  g.rect(10, 9, 12, 7, cobalt);
  g.rect(11, 10, 10, 5, cobaltDk);
  g.rect(12, 9, 8, 2, cobaltHi);
  // Glowing orange chest core
  g.rect(14, 11, 4, 3, glow);
  g.rect(15, 12, 2, 1, glowHi);

  // Heavy shoulder pauldrons
  g.rect(6, 7, 5, 5, cobalt);
  g.rect(7, 7, 3, 2, cobaltHi);
  g.hline(6, 10, 10, glow);
  g.rect(21, 7, 5, 5, cobalt);
  g.rect(22, 7, 3, 2, cobaltHi);
  g.hline(21, 25, 10, glow);

  // Head & glowing orange visor
  g.rect(13, 4, 6, 5, steelHi);
  g.rect(14, 4, 4, 1, cobaltHi);
  g.rect(13, 6, 6, 2, joint);
  g.hline(14, 17, 6, glow);
  g.hline(15, 16, 6, glowHi);

  // Left arm (shielded buckler)
  g.rect(6, 12, 4, 5, steel);
  g.rect(5, 13, 3, 6, cobalt);
  g.rect(5, 14, 2, 4, steelHi);
  g.px(6, 15, glow);

  // Right arm & glowing orange plasma sword
  g.rect(22, 12, 3, 5, steel);
  g.rect(22, 16, 4, 2, joint);
  g.line(25, 16, 30, 8, glow);
  g.line(25, 15, 29, 8, glowHi);
  g.line(26, 14, 29, 9, blade);
}

function drawHeroMage(g) {
  const vio = '#5b21b6', vioDk = '#3b0764', vioHi = '#8b5cf6';
  const slate = '#475569', slateHi = '#94a3b8', joint = '#1e293b';
  const cyan = '#06b6d4', cyanHi = '#67e8f9', white = '#ecfeff';

  // Sleek legs & thruster greaves
  g.rect(12, 18, 3, 6, vioDk);
  g.rect(17, 18, 3, 6, vioDk);
  g.rect(11, 24, 4, 3, slate);
  g.rect(17, 24, 4, 3, slate);
  g.px(12, 22, cyan); g.px(19, 22, cyan);

  // Tapered torso + cyan arc core
  g.rect(13, 16, 6, 2, joint);
  g.rect(11, 9, 10, 7, vio);
  g.rect(12, 10, 8, 5, vioDk);
  g.rect(14, 11, 4, 3, cyan);
  g.rect(15, 12, 2, 1, white);
  g.hline(12, 19, 9, slateHi);

  // Twin shoulder plasma cannons
  g.rect(7, 4, 3, 7, slate);
  g.rect(7, 3, 3, 2, cyanHi);
  g.px(8, 3, white);
  g.rect(22, 4, 3, 7, slate);
  g.rect(22, 3, 3, 2, cyanHi);
  g.px(23, 3, white);

  // Shoulder mounts
  g.rect(8, 9, 4, 3, vioHi);
  g.rect(20, 9, 4, 3, vioHi);

  // Angular V-crest head & cyan visor
  g.rect(13, 4, 6, 5, vioHi);
  g.px(12, 3, slateHi); g.px(19, 3, slateHi);
  g.rect(14, 6, 4, 2, joint);
  g.hline(14, 17, 6, cyanHi);

  // Sleek arms with plasma emitters
  g.rect(7, 12, 3, 5, slate);
  g.rect(6, 16, 3, 3, vio);
  g.px(7, 18, cyanHi);
  g.rect(22, 12, 3, 5, slate);
  g.rect(23, 16, 3, 3, vio);
  g.px(24, 18, cyanHi);
}

function drawHeroArcher(g) {
  const em = '#059669', emDk = '#065f46', emHi = '#34d399';
  const gun = '#334155', gunHi = '#94a3b8', joint = '#0f172a';
  const yel = '#eab308', yelHi = '#fef08a';

  // Agile legs
  g.rect(11, 18, 3, 6, gun);
  g.rect(18, 18, 3, 6, gun);
  g.rect(12, 19, 2, 3, em);
  g.rect(18, 19, 2, 3, em);
  g.rect(10, 24, 4, 3, gunHi);
  g.rect(18, 24, 4, 3, gunHi);
  g.px(11, 25, yel); g.px(20, 25, yel);

  // Streamlined ranger torso + yellow chevron core
  g.rect(13, 16, 6, 2, joint);
  g.rect(11, 9, 10, 7, em);
  g.rect(12, 10, 8, 4, emDk);
  g.px(14, 11, yel); g.px(17, 11, yel);
  g.hline(15, 16, 12, yelHi);
  g.rect(12, 9, 8, 1, emHi);

  // Radar head crest + yellow visor
  g.rect(13, 5, 6, 4, em);
  g.vline(17, 2, 5, gunHi);
  g.px(17, 2, yelHi);
  g.rect(14, 6, 4, 2, joint);
  g.hline(14, 17, 6, yelHi);

  // Shoulders & twin arm railgun pods
  g.rect(8, 9, 3, 3, emHi);
  g.rect(21, 9, 3, 3, emHi);
  // Left railgun pod
  g.rect(5, 12, 4, 4, gun);
  g.hline(3, 7, 14, gunHi);
  g.hline(2, 4, 14, yelHi);
  // Right railgun pod
  g.rect(23, 12, 4, 4, gun);
  g.hline(25, 29, 14, gunHi);
  g.hline(28, 30, 14, yelHi);
}

function drawHeroEngineer(g) {
  const copper = '#d97706', copperDk = '#92400e', copperHi = '#fbbf24';
  const steel = '#475569', steelHi = '#94a3b8', joint = '#1e293b';
  const cyan = '#06b6d4', cyanHi = '#a5f3fc';

  // Heavy industrial legs & magnetic boots (feet end at y=26 -> outline on 27)
  g.rect(10, 18, 4, 6, copperDk);
  g.rect(18, 18, 4, 6, copperDk);
  g.rect(11, 19, 3, 2, steelHi);
  g.rect(18, 19, 3, 2, steelHi);
  g.rect(9, 24, 6, 3, steel);
  g.rect(17, 24, 6, 3, steel);
  g.hline(9, 14, 26, joint);
  g.hline(17, 22, 26, joint);

  // Broad utility torso + cyan fusion core
  g.rect(12, 16, 8, 2, joint);
  g.rect(9, 9, 14, 7, copper);
  g.rect(11, 10, 10, 5, copperDk);
  g.rect(11, 9, 10, 1, copperHi);
  g.rect(14, 11, 4, 3, cyan);
  g.rect(15, 12, 2, 1, cyanHi);

  // Left shoulder turret pod & radar dish
  g.rect(6, 5, 5, 5, steel);
  g.rect(7, 4, 3, 2, cyan);
  g.hline(4, 7, 7, steelHi);
  g.px(4, 7, cyanHi);
  // Right heavy pauldron
  g.rect(21, 7, 5, 5, copper);
  g.rect(22, 7, 3, 2, copperHi);
  g.hline(21, 25, 10, cyan);

  // Armored welding helmet + cyan visor
  g.rect(13, 4, 6, 5, steelHi);
  g.rect(14, 4, 4, 1, copperHi);
  g.rect(13, 6, 6, 2, joint);
  g.hline(14, 17, 6, cyan);
  g.hline(15, 16, 6, cyanHi);

  // Left arm (emitter gauntlet)
  g.rect(6, 12, 3, 5, steel);
  g.rect(5, 15, 3, 3, copper);
  g.px(6, 17, cyanHi);

  // Right arm & heavy plasma-wrench / arc cannon
  g.rect(23, 12, 3, 5, steel);
  g.rect(23, 16, 5, 3, steelHi);
  g.rect(26, 14, 4, 2, copperHi);
  g.rect(27, 13, 2, 1, cyanHi);
  g.px(28, 17, cyan);
}

// ---------------------------------------------------------------------------
// 2 Hero Projectiles (8x8 -> 16x16)
// ---------------------------------------------------------------------------
function drawProjArrow() {
  const g = new PixelCanvas(8, 8);
  g.hline(1, 5, 3, '#22d3ee');
  g.hline(1, 5, 4, '#06b6d4');
  g.px(1, 2, '#fde047'); g.px(1, 5, '#fde047');
  g.rect(5, 3, 2, 2, '#fef08a');
  g.px(6, 3, '#ffffff');
  g.outline(OUTLINE);
  const { W, H, buf } = g.upscale(2);
  return { frameW: 16, frameH: 16, frames: 1, ms: 100, src: toDataUri(W, H, buf) };
}

function drawProjFireball() {
  const g = new PixelCanvas(8, 8);
  g.ellipse(3.5, 3.5, 2.4, 2.4, '#7c3aed');
  g.ellipse(3.5, 3.5, 1.6, 1.6, '#22d3ee');
  g.rect(3, 3, 2, 2, '#ecfeff');
  g.outline(OUTLINE);
  const { W, H, buf } = g.upscale(2);
  return { frameW: 16, frameH: 16, frames: 1, ms: 100, src: toDataUri(W, H, buf) };
}

// ---------------------------------------------------------------------------
// 15 World Units (32x32 -> 128x128, ox: 64, oy: 112)
// ---------------------------------------------------------------------------
function makeUnit(scale, drawFn) {
  const g = new PixelCanvas(32, 32);
  drawFn(g);
  g.outline(OUTLINE, 27);
  const { W, H, buf } = g.upscale(4);
  const oy = 112;
  return {
    frameW: 128, frameH: 128, ox: 64, oy,
    height: computeHeight(W, H, buf, oy),
    scale,
    src: toDataUri(W, H, buf),
  };
}

const KAIJU_HEADS = {
  none: () => {},
  crest: (g, hy, { spine }) => {
    g.vline(16, hy - 4, hy, spine);
    g.px(14, hy - 2, spine); g.px(18, hy - 2, spine);
  },
  shark: (g, hy, { bodyHi, spine }) => {
    g.vline(16, hy - 4, hy, spine);
    g.vline(15, hy - 3, hy, bodyHi);
    g.hline(13, 19, hy + 4, '#f8fafc');
  },
  bull: (g, hy, { spine }) => {
    g.line(12, hy, 8, hy - 4, spine); g.line(20, hy, 24, hy - 4, spine);
  },
  ram: (g, hy, { spine }) => {
    g.line(12, hy + 1, 7, hy + 2, spine); g.line(20, hy + 1, 25, hy + 2, spine);
    g.rect(13, hy, 6, 2, spine);
  },
  crown: (g, hy, { spine }) => {
    g.line(12, hy, 9, hy - 4, spine); g.line(20, hy, 23, hy - 4, spine);
    g.vline(14, hy - 3, hy - 1, spine); g.vline(18, hy - 3, hy - 1, spine);
  },
};

function drawKaiju(g, {
  body = '#7f1d1d', bodyHi = '#dc2626', belly = '#334155',
  eye = '#fde047', spine = '#f97316',
  bulk = 0, tall = 0,
  head = 'none', back = 'spines', arms = 'default', core = 'none',
}) {
  const top = 7 - tall;
  // Tail silhouette behind left/right
  g.line(10 - bulk, 20, 4, 23, body);
  g.line(5, 22, 4, 21, spine);

  // Legs
  const lx = 11 - Math.min(2, bulk);
  const rx = 18 + Math.min(2, bulk);
  g.rect(lx, 19, 4, 6, body);
  g.rect(rx, 19, 4, 6, body);
  g.rect(lx - 1, 25, 4, 2, belly);
  g.rect(rx, 25, 4, 2, belly);

  // Torso & chest core
  g.ellipse(16, 15 - tall / 2, 6 + bulk, 6 + Math.floor(tall / 2), body);
  g.ellipse(16, 16 - tall / 2, 3 + Math.floor(bulk / 2), 4, belly);
  if (core === 'acid') {
    g.ellipse(16, 15, 3, 3, '#84cc16');
    g.px(16, 14, '#ecfccb');
  } else if (core === 'tyrant') {
    g.rect(14, 12, 4, 5, '#f97316');
    g.rect(15, 13, 2, 3, '#fef08a');
  }

  // Dorsal spines / fins / wings
  if (back === 'fins') {
    g.line(9, 10, 5, 4, spine); g.line(9, 12, 4, 8, bodyHi);
    g.line(23, 10, 27, 4, spine); g.line(23, 12, 28, 8, bodyHi);
  } else {
    g.px(15, top - 1, spine); g.px(17, top - 1, spine);
    g.px(13 - bulk, top + 3, spine); g.px(19 + bulk, top + 3, spine);
  }
  if (back === 'wings') {
    g.line(9, 11, 3, 5, bodyHi); g.line(8, 13, 4, 9, spine);
    g.line(23, 11, 29, 5, bodyHi); g.line(24, 13, 28, 9, spine);
  }

  // Head
  const hy = top + 1;
  g.ellipse(16, hy + 2, 4 + (head === 'shark' ? 2 : 0), 3, bodyHi);
  KAIJU_HEADS[head](g, hy, { bodyHi, spine });

  // Glowing eyes
  g.px(14, hy + 1, eye);
  g.px(18, hy + 1, eye);

  // Arms / Claws
  if (arms === 'crab') {
    g.rect(4, 12, 5, 6, bodyHi); g.rect(5, 13, 3, 2, spine);
    g.rect(23, 12, 5, 6, bodyHi); g.rect(24, 13, 3, 2, spine);
  } else {
    g.rect(7 - bulk, 13, 4, 5, body);
    g.rect(21 + bulk, 13, 4, 5, body);
    if (arms === 'claws') {
      g.px(6 - bulk, 18, spine); g.px(8 - bulk, 18, spine);
      g.px(23 + bulk, 18, spine); g.px(25 + bulk, 18, spine);
    }
  }
}

function drawPatrolMech(g, { color = '#3b82f6', hi = '#93c5fd', shield = false, gun = false, heavy = false }) {
  const hull = heavy ? '#64748b' : '#cbd5e1', dk = '#1e293b', glow = '#22d3ee';
  const w = heavy ? 2 : 0;
  // Legs
  g.rect(12 - w, 19, 3, 6, dk);
  g.rect(17 + w, 19, 3, 6, dk);
  g.rect(11 - w, 24, 4, 3, hull);
  g.rect(17 + w, 24, 4, 3, hull);
  // Torso
  g.rect(11 - w, 10, 10 + w * 2, 9, color);
  g.rect(12 - w, 11, 8 + w * 2, 5, hull);
  g.rect(15, 12, 2, 2, glow);
  // Head
  g.rect(13, 5, 6, 5, hi);
  g.hline(14, 17, 7, glow);
  // Arms
  g.rect(7 - w, 11, 3, 6, hull);
  g.rect(22 + w, 11, 3, 6, hull);
  if (shield) {
    g.rect(5, 12, 4, 8, color);
    g.vline(6, 13, 18, '#f8fafc');
  }
  if (gun) {
    g.hline(23, 29, 13, dk);
    g.hline(24, 29, 14, glow);
    g.rect(21, 7, 3, 3, color);
  }
  if (heavy) {
    g.rect(6, 9, 4, 4, color);
    g.rect(22, 9, 4, 4, color);
  }
}

const UNITS = {
  grunt: makeUnit(0.42, g => drawKaiju(g, { body: '#7f1d1d', bodyHi: '#b91c1c', belly: '#334155', eye: '#fde047', spine: '#f97316', arms: 'claws' })),
  runner: makeUnit(0.36, g => drawKaiju(g, { body: '#991b1b', bodyHi: '#ef4444', belly: '#451a03', eye: '#fef08a', spine: '#fb923c', tall: 1, head: 'crest' })),
  brute: makeUnit(0.56, g => drawKaiju(g, { body: '#450a0a', bodyHi: '#991b1b', belly: '#1e293b', eye: '#fb923c', spine: '#f59e0b', bulk: 3, tall: 1, arms: 'claws' })),
  archer: makeUnit(0.40, g => drawKaiju(g, { body: '#831843', bodyHi: '#db2777', belly: '#3b0764', eye: '#bef264', spine: '#a3e635', head: 'crest', core: 'acid' })),
  sapper: makeUnit(0.44, g => drawKaiju(g, { body: '#7c2d12', bodyHi: '#ea580c', belly: '#292524', eye: '#fef08a', spine: '#fbbf24', bulk: 1, head: 'ram' })),
  shaman: makeUnit(0.45, g => drawKaiju(g, { body: '#4c1d95', bodyHi: '#7c3aed', belly: '#1e1b4b', eye: '#2dd4bf', spine: '#22d3ee', tall: 2, head: 'crest' })),
  warlord: makeUnit(0.78, g => drawKaiju(g, { body: '#7f1d1d', bodyHi: '#dc2626', belly: '#1f2937', eye: '#fef08a', spine: '#fb923c', bulk: 3, tall: 2, head: 'bull', arms: 'claws' })),
  necromancer: makeUnit(0.72, g => drawKaiju(g, { body: '#3b0764', bodyHi: '#6b21a8', belly: '#0f172a', eye: '#4ade80', spine: '#22c55e', bulk: 1, tall: 2, head: 'crest', back: 'fins' })),
  stormcaller: makeUnit(0.72, g => drawKaiju(g, { body: '#1e3a8a', bodyHi: '#0284c7', belly: '#0f172a', eye: '#e0f2fe', spine: '#38bdf8', bulk: 2, tall: 2, back: 'fins' })),
  ravager: makeUnit(0.76, g => drawKaiju(g, { body: '#27272a', bodyHi: '#c2410c', belly: '#18181b', eye: '#fde047', spine: '#f97316', bulk: 2, tall: 2, head: 'shark', arms: 'claws' })),
  siegebreaker: makeUnit(0.80, g => drawKaiju(g, { body: '#334155', bodyHi: '#64748b', belly: '#1e293b', eye: '#fbbf24', spine: '#f59e0b', bulk: 3, tall: 1, arms: 'crab' })),
  tyrant: makeUnit(0.80, g => drawKaiju(g, { body: '#18181b', bodyHi: '#991b1b', belly: '#09090b', eye: '#fef08a', spine: '#f97316', bulk: 3, tall: 3, head: 'crown', back: 'wings', arms: 'claws', core: 'tyrant' })),
  ally_soldier: makeUnit(0.38, g => drawPatrolMech(g, { color: '#2563eb', hi: '#93c5fd', shield: true })),
  ally_archer: makeUnit(0.36, g => drawPatrolMech(g, { color: '#0284c7', hi: '#7dd3fc', gun: true })),
  golem: makeUnit(0.52, g => drawPatrolMech(g, { color: '#475569', hi: '#94a3b8', heavy: true })),
  turret: makeUnit(0.36, g => {
    // Tripod autonomous plasma turret
    g.line(16, 18, 10, 26, '#334155');
    g.line(16, 18, 22, 26, '#334155');
    g.vline(16, 18, 26, '#475569');
    g.rect(11, 13, 10, 6, '#d97706');
    g.rect(12, 11, 8, 4, '#fbbf24');
    g.rect(18, 12, 8, 3, '#64748b');
    g.rect(24, 12, 3, 3, '#22d3ee');
    g.px(15, 13, '#a5f3fc');
  }),
  carrier: makeUnit(0.45, g => drawKaiju(g, { body: '#ca8a04', bodyHi: '#facc15', belly: '#713f12', eye: '#ffffff', spine: '#fef08a', bulk: 1, tall: 1, head: 'crest', core: 'acid' })),
};

// ---------------------------------------------------------------------------
// World Props (half size -> upscaled 2x, scale: 1)
// ---------------------------------------------------------------------------
function makeProp(hw, hh, ox, oy, drawFn) {
  const g = new PixelCanvas(hw, hh);
  drawFn(g);
  g.outline(OUTLINE);
  const { W, H, buf } = g.upscale(2);
  return {
    w: W, h: H, ox, oy,
    height: computeHeight(W, H, buf, oy),
    scale: 1,
    ppu: 24,
    src: toDataUri(W, H, buf),
  };
}

function drawKeep(g) {
  // 80x80 -> 160x160, ox=80, oy=128 (bottom at y~63)
  const conc = '#64748b', concDk = '#334155', concHi = '#94a3b8';
  const haz = '#eab308', hazDk = '#1e293b', blue = '#0ea5e9', cyan = '#67e8f9';
  // Concrete base apron
  g.rect(10, 44, 60, 20, concDk);
  g.rect(12, 42, 56, 18, conc);
  // Left & right hangar wings
  g.rect(14, 28, 18, 22, conc);
  g.rect(48, 28, 18, 22, conc);
  g.rect(16, 26, 14, 4, concHi);
  g.rect(50, 26, 14, 4, concHi);
  // Hangar doors
  g.rect(18, 40, 10, 14, hazDk);
  g.rect(52, 40, 10, 14, hazDk);
  // Central command bunker
  g.rect(28, 22, 24, 34, concHi);
  g.rect(30, 24, 20, 30, conc);
  // Glowing blue reactor dome
  g.ellipse(40, 22, 10, 7, blue);
  g.ellipse(40, 21, 6, 4, cyan);
  g.rect(38, 19, 4, 2, '#ecfeff');
  // Radar tower on right wing
  g.rect(56, 10, 4, 18, concDk);
  g.rect(52, 8, 12, 3, concHi);
  g.px(58, 6, cyan);
  // Main central bay gate + hazard stripes
  g.rect(33, 44, 14, 14, hazDk);
  for (let x = 14; x < 66; x += 4) {
    g.rect(x, 59, 2, 2, haz);
    g.rect(x + 2, 59, 2, 2, hazDk);
  }
}

function drawLaneTower(g) {
  // 32x40 -> 64x80, ox=32, oy=66 (bottom y~32)
  g.rect(8, 22, 16, 11, '#475569');
  g.rect(10, 12, 12, 16, '#64748b');
  g.rect(11, 13, 10, 4, '#94a3b8');
  // Turret + twin cannons
  g.rect(9, 7, 14, 6, '#334155');
  g.hline(4, 9, 9, '#cbd5e1');
  g.hline(4, 9, 11, '#cbd5e1');
  // Blue beacon
  g.rect(14, 4, 4, 3, '#0ea5e9');
  g.rect(15, 4, 2, 2, '#67e8f9');
  // Hazard base trim
  for (let x = 9; x < 23; x += 4) {
    g.rect(x, 30, 2, 2, '#eab308');
    g.rect(x + 2, 30, 2, 2, '#1e293b');
  }
}

function drawAutocannon(g) {
  // 32x32 -> 64x64, ox=32, oy=52 (bottom y~25)
  g.rect(9, 17, 14, 9, '#475569');
  g.rect(11, 13, 10, 6, '#cbd5e1');
  g.rect(10, 9, 12, 5, '#e2e8f0');
  // Twin autocannon barrels
  g.hline(19, 28, 10, '#64748b');
  g.hline(19, 28, 12, '#64748b');
  g.px(28, 10, '#fef08a'); g.px(28, 12, '#fef08a');
  g.rect(13, 10, 3, 2, '#38bdf8');
}

function drawMissileBattery(g) {
  // 32x32 -> 64x64, ox=32, oy=52
  g.rect(8, 17, 16, 9, '#334155');
  g.rect(10, 12, 12, 7, '#475569');
  // Missile pods with orange warheads
  g.rect(8, 7, 7, 7, '#1e293b');
  g.rect(17, 7, 7, 7, '#1e293b');
  g.px(10, 9, '#f97316'); g.px(12, 9, '#f97316'); g.px(10, 11, '#fb923c'); g.px(12, 11, '#fb923c');
  g.px(19, 9, '#f97316'); g.px(21, 9, '#f97316'); g.px(19, 11, '#fb923c'); g.px(21, 11, '#fb923c');
  g.hline(10, 21, 24, '#eab308');
}

function drawCryoTower(g) {
  // 32x32 -> 64x64, ox=32, oy=52
  g.rect(9, 18, 14, 8, '#334155');
  g.rect(11, 10, 10, 10, '#64748b');
  // Glowing cyan cryo coils
  g.hline(12, 19, 12, '#22d3ee');
  g.hline(12, 19, 15, '#22d3ee');
  g.rect(13, 5, 6, 5, '#06b6d4');
  g.rect(14, 4, 4, 4, '#a5f3fc');
}

function drawSolarPlant(g) {
  // 32x32 -> 64x64, ox=32, oy=52
  g.rect(8, 18, 16, 8, '#475569');
  g.rect(10, 14, 12, 6, '#334155');
  // Gold solar wings & turbine core
  g.rect(5, 9, 7, 7, '#ca8a04');
  g.rect(6, 10, 5, 5, '#facc15');
  g.rect(20, 9, 7, 7, '#ca8a04');
  g.rect(21, 10, 5, 5, '#facc15');
  g.rect(13, 9, 6, 7, '#94a3b8');
  g.rect(15, 11, 2, 3, '#fde047');
}

function drawPalm(g, lean) {
  // 16x24 -> 32x48, ox=16, oy=44 (bottom y~21)
  const tx = 8 + lean;
  for (let y = 8; y <= 21; y++) {
    const t = (y - 8) / 13;
    const x = Math.round(tx - lean * t);
    g.rect(x, y, 2, 1, y % 2 === 0 ? '#92400e' : '#78350f');
  }
  // Coconuts
  g.px(tx, 8, '#451a03'); g.px(tx + 1, 8, '#713f12');
  // Fronds
  g.line(tx, 7, tx - 5, 5, '#16a34a'); g.line(tx - 5, 5, tx - 6, 8, '#15803d');
  g.line(tx + 1, 7, tx + 6, 5, '#16a34a'); g.line(tx + 6, 5, tx + 7, 8, '#15803d');
  g.line(tx, 6, tx - 3, 2, '#22c55e');
  g.line(tx + 1, 6, tx + 4, 2, '#22c55e');
  g.hline(tx - 2, tx + 3, 7, '#22c55e');
}

function drawBuilding(g, variant) {
  // 16x24 -> 32x48, ox=16, oy=44 (bottom y~21)
  const wall = variant === 1 ? '#f5ebe0' : '#fca5a5';
  const shade = variant === 1 ? '#d5bdaf' : '#ef4444';
  const trim = variant === 1 ? '#b45309' : '#f8fafc';
  const win = variant === 1 ? '#38bdf8' : '#fde047';
  g.rect(3, 6, 10, 16, wall);
  g.rect(11, 6, 2, 16, shade);
  g.hline(3, 12, 6, trim);
  // Rooftop water tank / antenna
  if (variant === 1) {
    g.rect(5, 3, 5, 3, '#38bdf8');
  } else {
    g.vline(8, 2, 5, '#64748b');
    g.rect(5, 4, 4, 2, '#94a3b8');
  }
  // Pixel windows
  for (let y = 8; y <= 17; y += 3) {
    g.rect(5, y, 2, 2, win);
    g.rect(8, y, 2, 2, win);
  }
  g.rect(7, 19, 2, 3, '#334155');
}

function drawRocks(g, variant) {
  // 16x16 -> 32x32, ox=16, oy=28 (bottom y~13)
  if (variant === 1) {
    g.ellipse(8, 10, 5, 4, '#64748b');
    g.ellipse(7, 8, 3, 2, '#94a3b8');
    g.rect(4, 11, 3, 3, '#475569');
  } else if (variant === 2) {
    g.ellipse(6, 10, 3, 3, '#64748b');
    g.ellipse(10, 10, 4, 4, '#475569');
    g.ellipse(10, 8, 2, 2, '#94a3b8');
  } else {
    g.ellipse(8, 11, 6, 3, '#475569');
    g.ellipse(8, 8, 4, 3, '#64748b');
    g.hline(6, 9, 6, '#cbd5e1');
  }
}

const PROPS = {
  keep: makeProp(80, 80, 80, 128, drawKeep),
  laneTower: makeProp(32, 40, 32, 66, drawLaneTower),
  arrow: makeProp(32, 32, 32, 52, drawAutocannon),
  cannon: makeProp(32, 32, 32, 52, drawMissileBattery),
  frost: makeProp(32, 32, 32, 52, drawCryoTower),
  mine: makeProp(32, 32, 32, 52, drawSolarPlant),
  palm1: makeProp(16, 24, 16, 44, g => drawPalm(g, 1)),
  palm2: makeProp(16, 24, 16, 44, g => drawPalm(g, -1)),
  palm3: makeProp(16, 24, 16, 44, g => drawPalm(g, 0)),
  bldg1: makeProp(16, 24, 16, 44, g => drawBuilding(g, 1)),
  bldg2: makeProp(16, 24, 16, 44, g => drawBuilding(g, 2)),
  rocks1: makeProp(16, 16, 16, 28, g => drawRocks(g, 1)),
  rocks2: makeProp(16, 16, 16, 28, g => drawRocks(g, 2)),
  rocks3: makeProp(16, 16, 16, 28, g => drawRocks(g, 3)),
};

const SPRITES = {
  heroes: {
    warrior: makeHero(drawHeroWarrior),
    mage: makeHero(drawHeroMage),
    archer: makeHero(drawHeroArcher),
    engineer: makeHero(drawHeroEngineer),
  },
  projectiles: {
    arrow: drawProjArrow(),
    fireball: drawProjFireball(),
  },
};

const WORLD_SPRITES = {
  units: UNITS,
  props: PROPS,
};

const spritesOut = '// GENERATED by tools/pixelart/build.mjs. Do not edit; rerun the tool.\nconst SPRITES = ' + JSON.stringify(SPRITES, null, 1) + ';\n';
const worldOut = '// GENERATED by tools/pixelart/build.mjs. Do not edit; rerun the tool.\nconst WORLD_SPRITES = ' + JSON.stringify(WORLD_SPRITES) + ';\n';

fs.writeFileSync(path.join(ROOT, 'src/sprites.js'), spritesOut);
fs.writeFileSync(path.join(ROOT, 'src/world-sprites.js'), worldOut);

console.log('Generated src/sprites.js:', Buffer.byteLength(spritesOut), 'bytes');
console.log('Generated src/world-sprites.js:', Buffer.byteLength(worldOut), 'bytes');
