// The painted ground: grass, dirt lanes, the river with its bank and foam, bridges, with the trees and rocks
// (WORLD_SPRITES.props oak*/pine*/rocks*) stamped on, all baked into canvas chunks once per game. The tile grid only
// decides what goes where; edges between kinds follow smoothed, noise-warped fields so they don't read as squares.
// Where a tree or rock rises over walkable ground, its tile row is restamped into an occluder strip sorted with the
// units (CONFIG.depthY of the row bottom), so a unit north of it walks behind it. Never runs in the sim.

const Terrain = {
  TREES: ['oak1', 'oak2', 'oak3', 'pine1', 'pine2'],
  ROCKS: ['rocks1', 'rocks2', 'rocks3'],
  C: {
    grass: [95, 124, 55], grassLight: [116, 145, 63], grassDark: [74, 102, 41], forest: [52, 74, 32], tuft: [134, 166, 74], tuftDark: [60, 85, 34],
    dirt: [141, 110, 71], dirtLight: [163, 132, 90], dirtDark: [111, 85, 54], pebble: [187, 168, 134],
    rock: [104, 100, 92], rockDark: [74, 70, 64],
    deep: [34, 80, 110], shallow: [61, 128, 150], ripple: [134, 196, 208], foam: [212, 236, 238], bank: [77, 59, 40], bankDark: [53, 40, 27],
    plank: [138, 100, 64], plankDark: [94, 65, 41], beam: [79, 54, 34],
    flowers: [[242, 239, 226], [243, 211, 90], [200, 160, 232]],
  },

  // ---------------------------------------------------------------- noise (a periodic value-noise table)
  table: null,
  noise(x, y) {
    const N = 256, t = this.table || (this.table = (() => {
      const a = new Float32Array(N * N);
      for (let i = 0; i < a.length; i++) { let h = Math.imul(i, 2654435761) ^ 0x5bd1e995; h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d); a[i] = ((h ^ (h >>> 12)) >>> 0) / 4294967296; }
      return a;
    })());
    const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy, sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
    const x0 = ix & 255, y0 = (iy & 255) * N, x1 = (ix + 1) & 255, y1 = ((iy + 1) & 255) * N;
    const a = t[y0 + x0], b = t[y0 + x1], c = t[y1 + x0], d = t[y1 + x1];
    return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
  },
  fbm(x, y) { return (this.noise(x, y) * 4 + this.noise(x * 2 + 17, y * 2 + 9) * 2 + this.noise(x * 4 + 41, y * 4 + 3)) / 7; },
  hash(x, y, k) { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(k, 1103515245); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; },

  // Paint px per metre: the tree stills' render scale (tools/world3d GROUND_PPU), so they stamp on unscaled.
  ppu() { const p = WORLD_SPRITES.props[this.TREES[0]]; return (p && p.ppu) || 30; },
  // Paint px per world px.
  scale() { return this.ppu() / CONFIG.view.worldSprite.pxPerM; },

  // ---------------------------------------------------------------- paint
  // Paints the ground chunks and occluder strips into `scene` (removing any from an earlier game).
  paint(scene) {
    const t0 = performance.now();
    const R = CONFIG.terrain, S = this.scale(), T = CONFIG.TILE, TP = T * S, MW = CONFIG.MAP_W, MH = CONFIG.MAP_H, p = scene.pathing;
    const W = Math.round(CONFIG.WORLD_W * S), H = Math.round(CONFIG.WORLD_H * S);
    const tile = (x, y) => p.tileType(Math.max(0, Math.min(MW - 1, x)), Math.max(0, Math.min(MH - 1, y)));
    // per-tile field values, sampled bilinearly between tile centres
    const field = (fn) => { const f = new Float32Array(MW * MH); for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) f[y * MW + x] = fn(tile(x, y), x, y); return f; };
    const dirtF = field((t) => (t === TILE_T.DIRT || t === TILE_T.BRIDGE || t === TILE_T.KEEP ? 1 : 0));
    const waterF = field((t) => (t === TILE_T.WATER ? 1 : 0));
    const rockF = field((t) => (t === TILE_T.ROCK ? 1 : 0));
    const treeF = field((t) => (t === TILE_T.TREE ? 1 : 0));
    // water depth: tiles from the nearest land, capped at 3
    const depthF = field((t, x, y) => { if (t !== TILE_T.WATER) return 0; for (let r = 1; r <= 3; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) if (tile(x + dx, y + dy) !== TILE_T.WATER) return (r - 1) / 2; return 1; });
    // blur the depth twice so its contours round off instead of following the tile squares
    const blur = (f) => { const o = new Float32Array(f.length); for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) { let s = 0, n = 0; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const xx = x + dx, yy = y + dy; if (xx >= 0 && yy >= 0 && xx < MW && yy < MH) { s += f[yy * MW + xx]; n++; } } o[y * MW + x] = f[y * MW + x] ? s / n : 0; } return o; };
    const depthS = blur(blur(depthF));
    const tuned = this.ppu() / 36;   // the look's sizes were tuned in 36 px/m pixels; scale them to the paint's px/m
    // Low-frequency noise is computed once on a coarse grid (every CELL paint px) and read back bilinearly: per-pixel
    // fbm made the paint take seconds.
    const CELL = 5, CW = Math.ceil(W / CELL) + 2, CH = Math.ceil(H / CELL) + 2;
    const grid = (fn) => { const a = new Float32Array(CW * CH); for (let j = 0; j < CH; j++) for (let i = 0; i < CW; i++) a[j * CW + i] = fn(i * CELL, j * CELL); return a; };
    const warp = R.warp * TP;   // edges between kinds meander: fields are read at a point pushed around by noise
    const warpBy = (v) => Math.max(-warp, Math.min(warp, warp * 6 * (v - 0.5)));   // fbm stays near 0.5: stretch it
    const warpX = grid((x, y) => warpBy(this.fbm(x / 110 + 7, y / 110))), warpY = grid((x, y) => warpBy(this.fbm(x / 110, y / 110 + 13)));
    const bigN = grid((x, y) => this.fbm(x / (140 * tuned), y / (140 * tuned)));
    const patchN = grid((x, y) => this.fbm(x / (46 * tuned) + 30, y / (46 * tuned)));
    const dirtEdgeN = grid((x, y) => 0.45 * (this.fbm(x / (22 * tuned), y / (22 * tuned)) - 0.5) + 0.5 * (this.noise(x / (90 * tuned) + 50, y / (90 * tuned)) - 0.5));
    const rockEdgeN = grid((x, y) => 0.45 * (this.fbm(x / (30 * tuned), y / (30 * tuned)) - 0.5) + 0.4 * (this.noise(x / (90 * tuned) + 90, y / (90 * tuned)) - 0.5));
    const waterEdgeN = grid((x, y) => 0.3 * (this.noise(x / (40 * tuned), y / (40 * tuned)) - 0.5));
    const depthN = grid((x, y) => 0.35 * (this.fbm(x / (60 * tuned), y / (60 * tuned)) - 0.5));
    // a coarse-grid noise read back at paint px (px, py)
    const coarse = (a, px, py) => {
      const fx = Math.max(0, px) / CELL, fy = Math.max(0, py) / CELL, ix = Math.min(CW - 2, fx | 0), iy = Math.min(CH - 2, fy | 0), ax = fx - ix, ay = fy - iy, i = iy * CW + ix;
      const A = a[i], B = a[i + 1], Cc = a[i + CW], D = a[i + CW + 1];
      return A + (B - A) * ax + (Cc - A) * ay + (A - B - Cc + D) * ax * ay;
    };
    const sample = (f, px, py) => {
      px += coarse(warpX, px, py); py += coarse(warpY, px, py);
      const fx = Math.max(0, Math.min(MW - 1.001, px / TP - 0.5)), fy = Math.max(0, Math.min(MH - 1.001, py / TP - 0.5));
      const ix = Math.floor(fx), iy = Math.floor(fy), ax = fx - ix, ay = fy - iy, i = iy * MW + ix;
      const a = f[i], b = f[i + 1], c = f[i + MW], d = f[i + MW + 1];
      return a + (b - a) * ax + (c - a) * ay + (a - b - c + d) * ax * ay;
    };
    const isWater = (px, py) => sample(waterF, px, py) + coarse(waterEdgeN, px, py) > 0.5;
    // a tile whose 3×3 is all one kind is that kind everywhere (the warp moves edges less than half a tile)
    const pure = new Uint8Array(MW * MH);
    for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) {
      let same = 1;
      for (let dy = -1; dy <= 1 && same; dy++) for (let dx = -1; dx <= 1; dx++) if (tile(x + dx, y + dy) !== tile(x, y)) { same = 0; break; }
      pure[y * MW + x] = same;
    }
    const C = this.C, mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t], tint = (a, f) => [a[0] * f, a[1] * f, a[2] * f];
    const bankH = Math.round(R.bank * tuned), foamH = Math.round(R.foam * tuned);

    const waterColor = (px, py, edges, fine) => {
      if (edges && !isWater(px, py - bankH)) return tint((px * 7 + py * 3) % 9 < 2 ? C.bankDark : C.bank, 0.9 + 0.2 * fine);   // the north bank's face
      const depth = Math.max(0, Math.min(1, sample(depthS, px, py) * 1.6 + coarse(depthN, px, py)));
      let rgb = mix(C.shallow, C.deep, Math.round(depth * 5) / 5);
      if (edges && !isWater(px, py - bankH * 2)) rgb = tint(rgb, 0.82);   // in the bank's shade
      const r = this.fbm(px / (34 * tuned) + py / (90 * tuned), py / (5.5 * tuned));
      if (r > 0.64) rgb = mix(rgb, C.ripple, r > 0.71 ? 0.85 : 0.45);
      if (edges && !isWater(px, py + foamH + 3 * this.noise(px / 9, 0))) rgb = C.foam;
      return rgb;
    };
    const dirtColor = (big, fine, d, wet) => {
      let rgb = mix(mix(C.dirtDark, C.dirt, Math.min(1, big * 1.6)), C.dirtLight, Math.max(0, fine - 0.7) * 1.5);
      if (d < 0.56) rgb = tint(rgb, 0.9);
      return tint(rgb, wet);
    };
    const grassColor = (px, py, big, fine, forest, wet) => {
      let rgb = mix(C.grassDark, C.grass, Math.min(1, big * 1.7));
      if (coarse(patchN, px, py) > 0.6) rgb = mix(rgb, C.grassLight, 0.6);
      if (forest) rgb = mix(rgb, C.forest, Math.min(1, forest * 1.2) * 0.8);
      return tint(rgb, (0.94 + 0.12 * fine) * wet);
    };
    const colorAt = (px, py) => {
      const tx = Math.floor(px / TP), ty = Math.floor(py / TP), t = tile(tx, ty);
      const big = coarse(bigN, px, py), fine = this.noise(px / (3.1 * tuned), py / (3.1 * tuned));
      if (t === TILE_T.BRIDGE) {   // planks across the way, dark beams along the sides
        const vert = tile(tx, ty - 1) === TILE_T.WATER || tile(tx, ty + 1) === TILE_T.WATER;
        const u = vert ? px - tx * TP : py - ty * TP, v = vert ? py : px;
        const sideA = tile(tx - (vert ? 1 : 0), ty - (vert ? 0 : 1)) !== TILE_T.BRIDGE, sideB = tile(tx + (vert ? 1 : 0), ty + (vert ? 0 : 1)) !== TILE_T.BRIDGE;
        const edge = Math.min(sideA ? u : 99, sideB ? TP - u : 99);
        if (edge < 8) return edge < 2 ? tint(C.beam, 0.7) : ((v % 46) < 10 ? tint(C.beam, 1.35) : C.beam);
        const row = Math.floor(v / 9);
        return v % 9 < 1 ? C.plankDark : tint(C.plank, 0.88 + 0.24 * this.hash(row, vert ? tx : ty, 7) + 0.08 * (this.noise(u / 12, row * 3) - 0.5));
      }
      if (pure[Math.min(MH - 1, ty) * MW + Math.min(MW - 1, tx)]) {
        if (t === TILE_T.WATER) return waterColor(px, py, false, fine);
        if (t === TILE_T.ROCK) return tint(mix(C.rockDark, C.rock, Math.min(1, big * 1.6)), 0.9 + 0.2 * fine);
        if (t === TILE_T.DIRT || t === TILE_T.KEEP) return dirtColor(big, fine, 1, 1);
        return grassColor(px, py, big, fine, t === TILE_T.TREE ? 1 : 0, 1);
      }
      if (isWater(px, py)) return waterColor(px, py, true, fine);
      const wet = isWater(px, py - 5) ? R.shoreDark : 1;   // grass just south of the water
      if (sample(rockF, px, py) + coarse(rockEdgeN, px, py) > 0.45) return tint(mix(C.rockDark, C.rock, Math.min(1, big * 1.6)), (0.9 + 0.2 * fine) * wet);
      const d = sample(dirtF, px, py) + coarse(dirtEdgeN, px, py);
      if (d > 0.5) return dirtColor(big, fine, d, wet);
      return grassColor(px, py, big, fine, sample(treeF, px, py), wet);
    };

    // tree and rock stamps, one per tile, jittered; sorted by their feet so the ones further south draw on top
    const stamps = [];
    for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) {
      const t = tile(x, y);
      if (t !== TILE_T.TREE && t !== TILE_T.ROCK) continue;
      // inside a rock field, leave gaps so it doesn't read as a grid
      const inner = t === TILE_T.ROCK && [[1, 0], [-1, 0], [0, 1], [0, -1]].every(([dx, dy]) => tile(x + dx, y + dy) === TILE_T.ROCK);
      if (inner && this.hash(x, y, 4) < R.innerRockGap) continue;
      const set = t === TILE_T.TREE ? this.TREES : this.ROCKS, name = set[Math.floor(this.hash(x, y, 1) * set.length)];
      const pr = WORLD_SPRITES.props[name], img = SpriteBank.images[SpriteBank.propKey(name)];
      if (!pr || !img) continue;
      const j = t === TILE_T.TREE ? R.treeJitter : inner ? R.innerRockJitter : R.rockJitter;
      stamps.push({ tx: x, ty: y, img, ox: pr.ox, oy: pr.oy, w: pr.w, h: pr.h,
        x: (x + 0.5 + (this.hash(x, y, 2) - 0.5) * 2 * j) * TP, y: (y + 0.5 + (this.hash(x, y, 3) - 0.5) * 2 * j) * TP });
    }
    stamps.sort((a, b) => a.y - b.y);
    const drawStamps = (ctx, x0, y0, w, h, keep = () => true) => {
      for (const s of stamps) {
        const sx = s.x - s.ox - x0, sy = s.y - s.oy - y0;
        if (sx > w || sy > h || sx + s.w < 0 || sy + s.h < 0 || !keep(s)) continue;
        ctx.drawImage(s.img, Math.round(sx), Math.round(sy));
      }
    };
    const tm = scene.textures;
    const texture = (key, canvas) => { if (tm.exists(key)) tm.remove(key); tm.addCanvas(key, canvas); };
    const show = (key, px, py, depth) => scene.add.image(px / S, py / S, key).setOrigin(0).setScale(1 / S).setDepth(depth);

    // ground chunks
    for (let cy = 0; cy < H; cy += R.chunk) for (let cx = 0; cx < W; cx += R.chunk) {
      // 2 px of overlap with the next chunk hides the seam the filtering leaves
      const w = Math.min(R.chunk + 2, W - cx), h = Math.min(R.chunk + 2, H - cy);
      const canvas = document.createElement('canvas'); canvas.width = w; canvas.height = h;
      const ctx = canvas.getContext('2d'), im = ctx.createImageData(w, h), px = im.data;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const c = colorAt(cx + x, cy + y), d = (y * w + x) * 4;
        px[d] = c[0]; px[d + 1] = c[1]; px[d + 2] = c[2]; px[d + 3] = 255;
      }
      this.details(px, w, h, cx, cy);
      ctx.putImageData(im, 0, 0);
      this.portals(ctx, cx, cy, S);
      drawStamps(ctx, cx, cy, w, h);
      const key = 'terrain_' + cx + '_' + cy;
      texture(key, canvas);
      show(key, cx, cy, 0);
    }

    // occluder strips: a row's trees and rocks that have walkable ground north of them (within the tallest stamp's
    // reach), grouped into horizontal runs, restamped with the rows south of them that reach up into the strip
    const reach = Math.ceil(Math.max(0, ...stamps.map((s) => s.oy)) / TP);
    const exposed = (x, y) => {
      const t = tile(x, y);
      if (t !== TILE_T.TREE && t !== TILE_T.ROCK) return false;
      for (let dy = 0; dy <= reach; dy++) for (let dx = -1; dx <= 1; dx++) if ((dy || dx) && p.isGround(x + dx, y - dy)) return true;
      return false;
    };
    let strips = 0;
    for (let y = 0; y < MH; y++) {
      for (let x = 0; x < MW; x++) {
        if (!exposed(x, y)) continue;
        let xb = x;
        while (xb + 1 < MW && (exposed(xb + 1, y) || (xb + 2 < MW && exposed(xb + 2, y)))) xb++;
        const x0 = Math.floor((x - 1) * TP), x1 = Math.ceil((xb + 2) * TP), y1 = Math.round((y + 1) * TP), y0 = Math.max(0, Math.floor(y * TP - reach * TP));
        const canvas = document.createElement('canvas'); canvas.width = x1 - x0; canvas.height = y1 - y0;
        drawStamps(canvas.getContext('2d'), x0, y0, x1 - x0, y1 - y0, (s) => s.ty >= y && s.ty <= y + reach && s.tx >= x - 2 && s.tx <= xb + 2);
        const key = 'terrain_occ_' + x + '_' + y;
        texture(key, canvas);
        show(key, x0, y0, CONFIG.depthY((y + 1) * T));
        strips++;
        x = xb + 1;
      }
    }
    console.log('Terrain: painted ' + W + '×' + H + ' and ' + strips + ' occluder strips in ' + Math.round(performance.now() - t0) + ' ms');
  },

  // Grass tufts and flowers, pebbles on dirt: on a jittered grid, chosen by the colour already painted.
  details(px, w, h, cx, cy) {
    const C = this.C, put = (x, y, c) => { if (x < 0 || y < 0 || x >= w || y >= h) return; const d = (y * w + x) * 4; px[d] = c[0]; px[d + 1] = c[1]; px[d + 2] = c[2]; };
    const cell = CONFIG.terrain.detailGrid;
    for (let gy = Math.floor(cy / cell) * cell; gy < cy + h; gy += cell) for (let gx = Math.floor(cx / cell) * cell; gx < cx + w; gx += cell) {
      const r = this.hash(gx, gy, 11), x = gx + Math.floor(this.hash(gx, gy, 12) * cell) - cx, y = gy + Math.floor(this.hash(gx, gy, 13) * cell) - cy;
      if (x < 0 || y < 0 || x >= w || y >= h) continue;
      const d = (y * w + x) * 4, R = px[d], Gc = px[d + 1], B = px[d + 2];
      const grass = Gc > R + 12 && Gc > B + 20, dirt = R > B + 30 && R >= Gc && R - Gc < 40;
      if (grass && r > 0.55) {
        const tall = 2 + Math.floor(this.hash(gx, gy, 14) * 3);
        for (let i = 0; i < tall; i++) { put(x, y - i, i === tall - 1 ? C.tuft : C.tuftDark); if (r > 0.8) put(x + 2, y - i + 1, i ? C.tuft : C.tuftDark); }
        if (r > 0.992) { const f = C.flowers[Math.floor(this.hash(gx, gy, 15) * 3)]; put(x + 1, y - tall, f); put(x + 2, y - tall, f); put(x + 1, y - tall - 1, f); }
      } else if (dirt && r > 0.88) {
        put(x, y, C.pebble); put(x + 1, y, C.pebble); put(x + 1, y + 1, [90, 68, 43]); put(x + 2, y + 1, [90, 68, 43]);
      }
    }
  },

  // The enemy spawn portals, painted on the ground.
  portals(ctx, cx, cy, S) {
    const T = CONFIG.TILE;
    for (const s of CONFIG.map.spawns) {
      const x = s.x * T * S - cx, y = s.y * T * S - cy, r = 40 * S;
      if (x < -r || y < -r || x > CONFIG.terrain.chunk + r || y > CONFIG.terrain.chunk + r) continue;
      ctx.save();
      ctx.translate(x, y); ctx.scale(1, 0.75);
      ctx.fillStyle = 'rgba(42,10,10,0.8)'; ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill();
      ctx.lineWidth = 4 * S; ctx.strokeStyle = 'rgba(255,48,48,0.85)'; ctx.stroke();
      ctx.lineWidth = 2 * S; ctx.strokeStyle = 'rgba(255,128,128,0.5)'; ctx.beginPath(); ctx.arc(0, 0, r * 0.7, 0, Math.PI * 2); ctx.stroke();
      ctx.restore();
    }
  },
};
