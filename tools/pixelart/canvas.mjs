// Chunky 2.5D pixel-art canvas primitives, sprite-sheet builder, and preview contact-sheet writer.
// Zero external dependencies; uses tools/png.mjs for PNG encoding.

import fs from 'node:fs';
import path from 'node:path';
import { encodePng } from '../png.mjs';

export const OUTLINE = '#0b0e14';

// Facing direction unit vectors for the 5 master rows (0=S, 1=SE, 2=E, 3=NE, 4=N).
export const DIR_VECS = [[0, 1], [1, 1], [1, 0], [1, -1], [0, -1]];

const COLOR_CACHE = new Map();
export function parseColor(c) {
  if (Array.isArray(c)) return c;
  let cached = COLOR_CACHE.get(c);
  if (cached) return cached;
  const h = c.startsWith('#') ? c.slice(1) : c;
  if (h.length === 6) {
    cached = [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16), 255];
  } else if (h.length === 8) {
    cached = [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16), parseInt(h.slice(6, 8), 16)];
  } else {
    throw new Error('Bad color: ' + c);
  }
  COLOR_CACHE.set(c, cached);
  return cached;
}

export class PixelCanvas {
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
    if (a < 255 && this.data[i + 3] > 0) {
      const sa = a / 255, da = 1 - sa;
      this.data[i] = Math.round(r * sa + this.data[i] * da);
      this.data[i + 1] = Math.round(g * sa + this.data[i + 1] * da);
      this.data[i + 2] = Math.round(b * sa + this.data[i + 2] * da);
      this.data[i + 3] = Math.min(255, Math.round(a + this.data[i + 3] * da));
      return;
    }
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
    const rw = Math.round(w), rh = Math.round(h);
    for (let j = 0; j < rh; j++) for (let i = 0; i < rw; i++) this.px(x0 + i, y0 + j, col);
  }

  bevelRect(x, y, w, h, main, hi, dk) {
    const x0 = Math.round(x), y0 = Math.round(y);
    const rw = Math.round(w), rh = Math.round(h);
    if (rw <= 0 || rh <= 0) return;
    this.rect(x0, y0, rw, rh, main);
    if (hi) {
      this.hline(x0, x0 + rw - 1, y0, hi);
      if (rh > 2) this.vline(x0, y0, y0 + rh - 2, hi);
    }
    if (dk && rh > 1) {
      this.hline(x0, x0 + rw - 1, y0 + rh - 1, dk);
      if (rw > 2) this.vline(x0 + rw - 1, y0 + 1, y0 + rh - 1, dk);
    }
  }

  hline(x1, x2, y, col) {
    const a = Math.round(Math.min(x1, x2)), b = Math.round(Math.max(x1, x2)), ry = Math.round(y);
    for (let x = a; x <= b; x++) this.px(x, ry, col);
  }

  vline(x, y1, y2, col) {
    const a = Math.round(Math.min(y1, y2)), b = Math.round(Math.max(y1, y2)), rx = Math.round(x);
    for (let y = a; y <= b; y++) this.px(rx, y, col);
  }

  _bresenham(x0, y0, x1, y1, plot) {
    let x = Math.round(x0), y = Math.round(y0);
    const tx = Math.round(x1), ty = Math.round(y1);
    const dx = Math.abs(tx - x), sx = x < tx ? 1 : -1;
    const dy = -Math.abs(ty - y), sy = y < ty ? 1 : -1;
    let err = dx + dy;
    for (;;) {
      plot(x, y);
      if (x === tx && y === ty) break;
      const e2 = 2 * err;
      if (e2 >= dy) { err += dy; x += sx; }
      if (e2 <= dx) { err += dx; y += sy; }
    }
  }

  line(x0, y0, x1, y1, col) {
    this._bresenham(x0, y0, x1, y1, (x, y) => this.px(x, y, col));
  }

  thickLine(x0, y0, x1, y1, r, col) {
    const rr = Math.max(0.5, r);
    this._bresenham(x0, y0, x1, y1, (x, y) => this.ellipse(x, y, rr, rr, col));
  }

  ellipse(cx, cy, rx, ry, col) {
    const x0 = Math.floor(cx - rx), x1 = Math.ceil(cx + rx);
    const y0 = Math.floor(cy - ry), y1 = Math.ceil(cy + ry);
    const arx = rx || 0.5, ary = ry || 0.5;
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const dx = (x - cx) / arx, dy = (y - cy) / ary;
        if (dx * dx + dy * dy <= 1) this.px(x, y, col);
      }
    }
  }

  shadedEllipse(cx, cy, rx, ry, main, hi, dk) {
    const x0 = Math.floor(cx - rx), x1 = Math.ceil(cx + rx);
    const y0 = Math.floor(cy - ry), y1 = Math.ceil(cy + ry);
    const arx = rx || 0.5, ary = ry || 0.5;
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const dx = (x - cx) / arx, dy = (y - cy) / ary;
        if (dx * dx + dy * dy > 1) continue;
        const light = dx * 0.55 + dy * 0.85;
        const col = light < -0.35 && hi ? hi : light > 0.42 && dk ? dk : main;
        this.px(x, y, col);
      }
    }
  }

  // Scanline polygon fill for integer/float 2D point arrays [[x,y], ...]
  poly(pts, col) {
    if (!pts || pts.length < 3) return;
    let minY = Infinity, maxY = -Infinity;
    for (const [, y] of pts) {
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
    const yStart = Math.floor(minY), yEnd = Math.ceil(maxY);
    for (let y = yStart; y <= yEnd; y++) {
      const sy = y + 0.01;
      const xs = [];
      for (let i = 0, n = pts.length; i < n; i++) {
        const [x1, y1] = pts[i];
        const [x2, y2] = pts[(i + 1) % n];
        if ((y1 <= sy && y2 > sy) || (y2 <= sy && y1 > sy)) {
          xs.push(x1 + ((sy - y1) * (x2 - x1)) / (y2 - y1));
        }
      }
      xs.sort((a, b) => a - b);
      for (let i = 0; i + 1 < xs.length; i += 2) {
        const a = Math.round(xs[i]), b = Math.round(xs[i + 1]);
        for (let x = a; x <= b; x++) this.px(x, y, col);
      }
    }
  }

  // Adds a crisp 1px dark outline around opaque pixels (4-connected).
  outline(col = OUTLINE, maxY = this.h - 1) {
    const c = parseColor(col);
    const toMark = [];
    const limY = Math.min(this.h - 1, maxY);
    for (let y = 0; y <= limY; y++) {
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

export function toDataUri(W, H, buf) {
  return 'data:image/png;base64,' + encodePng(W, H, buf).toString('base64');
}

// Measures visible height inside a single frame buffer relative to its foot anchor oy.
export function computeCellHeight(frameW, frameH, buf, oy) {
  for (let y = 0; y < frameH; y++) {
    for (let x = 0; x < frameW; x++) {
      if (buf[(y * frameW + x) * 4 + 3] > 0) return Math.max(1, oy - y);
    }
  }
  return 16;
}

function blitFrame(dst, dstW, src, srcW, srcH, dx, dy) {
  for (let y = 0; y < srcH; y++) {
    const sOff = y * srcW * 4;
    const dOff = ((dy + y) * dstW + dx) * 4;
    src.copy(dst, dOff, sOff, sOff + srcW * 4);
  }
}

// Builds a cols x rows spritesheet of cellW x cellH native sprites integer-upscaled by `upscale`.
// Rows: 0=S, 1=SE, 2=E, 3=NE, 4=N (SW/W/NW use flipX on SE/E/NE at runtime).
export function buildSheet({
  cols, rows, cellW, cellH, upscale = 2, ox, oy, scale, flyLift = 0, outlineMaxY, drawCell,
}) {
  const frameW = cellW * upscale;
  const frameH = cellH * upscale;
  const sheetW = frameW * cols;
  const sheetH = frameH * rows;
  const sheetBuf = Buffer.alloc(sheetW * sheetH * 4);
  let height = 24;
  const maxY = outlineMaxY != null ? outlineMaxY : cellH - 2;

  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const g = new PixelCanvas(cellW, cellH);
      drawCell(g, row, col);
      g.outline(OUTLINE, maxY);
      const { buf } = g.upscale(upscale);
      if (row === 0 && col === 0) height = computeCellHeight(frameW, frameH, buf, oy);
      blitFrame(sheetBuf, sheetW, buf, frameW, frameH, col * frameW, row * frameH);
    }
  }

  const out = {
    frameW, frameH, cols, rows, ox, oy, height,
    src: toDataUri(sheetW, sheetH, sheetBuf),
    _raw: { sheetW, sheetH, buf: sheetBuf },
  };
  if (scale != null) out.scale = scale;
  if (flyLift) out.flyLift = flyLift;
  return out;
}

// Writes a readable contact sheet of selected spritesheets (all rows/cols) for visual inspection.
export function writePreviewSheet(outPath, entries) {
  const pad = 10;
  let totalW = 0, totalH = pad;
  for (const e of entries) {
    const raw = e._raw;
    if (!raw) continue;
    totalW = Math.max(totalW, raw.sheetW + pad * 2);
    totalH += raw.sheetH + pad;
  }
  const buf = Buffer.alloc(totalW * totalH * 4);
  for (let i = 0; i < totalW * totalH; i++) {
    const x = i % totalW, y = (i - x) / totalW;
    const checker = ((x >> 4) + (y >> 4)) & 1;
    const o = i * 4;
    buf[o] = checker ? 18 : 24;
    buf[o + 1] = checker ? 26 : 34;
    buf[o + 2] = checker ? 42 : 52;
    buf[o + 3] = 255;
  }

  let curY = pad;
  for (const e of entries) {
    const raw = e._raw;
    if (!raw) continue;
    // Draw subtle cell border boxes
    for (let r = 0; r < e.rows; r++) {
      for (let c = 0; c < e.cols; c++) {
        const bx = pad + c * e.frameW;
        const by = curY + r * e.frameH;
        for (let x = 0; x < e.frameW; x++) {
          for (const yy of [by, by + e.frameH - 1]) {
            const o = (yy * totalW + bx + x) * 4;
            buf[o] = 56; buf[o + 1] = 84; buf[o + 2] = 118;
          }
        }
        for (let y = 0; y < e.frameH; y++) {
          for (const xx of [bx, bx + e.frameW - 1]) {
            const o = ((by + y) * totalW + xx) * 4;
            buf[o] = 56; buf[o + 1] = 84; buf[o + 2] = 118;
          }
        }
      }
    }
    // Alpha-blend raw sheet over background
    for (let y = 0; y < raw.sheetH; y++) {
      for (let x = 0; x < raw.sheetW; x++) {
        const s = (y * raw.sheetW + x) * 4;
        const a = raw.buf[s + 3];
        if (a === 0) continue;
        const d = ((curY + y) * totalW + (pad + x)) * 4;
        const sa = a / 255, da = 1 - sa;
        buf[d] = Math.round(raw.buf[s] * sa + buf[d] * da);
        buf[d + 1] = Math.round(raw.buf[s + 1] * sa + buf[d + 1] * da);
        buf[d + 2] = Math.round(raw.buf[s + 2] * sa + buf[d + 2] * da);
      }
    }
    curY += raw.sheetH + pad;
  }

  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, encodePng(totalW, totalH, buf));
}
