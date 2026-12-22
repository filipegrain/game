// Crisp 2D pixel-art coastal tile renderer for Litoral Defense.
// Renders at 1:1 world pixels (CONFIG.TILE = 32) using 2×2 pixel-art texel blocks,
// baked into NEAREST-filtered canvas chunks once per game. Props (palms, buildings, rocks) from
// WORLD_SPRITES.props are stamped onto TREE/ROCK tiles, with occluder strips depth-sorted with units.

// What a texel of ground is painted as. The Keep's own tiles count as road for their neighbours.
const MAT = { SAND: 0, ROAD: 1, WATER: 2, ROCK: 3, GREEN: 4, CITY: 5 };

const Terrain = {
  PALMS: ['palm1', 'palm2', 'palm3'],
  BLDGS: ['bldg1', 'bldg2'],
  ROCKS: ['rocks1', 'rocks2', 'rocks3'],

  C: {
    // Atlantic Ocean, canal and lagoons
    deepWater: [22, 78, 122],
    shallowWater: [32, 126, 164],
    shallowGlint: [42, 142, 178],
    waveDash: [130, 224, 242],
    surfFoam: [232, 248, 255],
    // Areia: dune tones from crest to hollow, and the wet strip along the water
    sand: [[240, 214, 154], [232, 202, 138], [224, 192, 126], [213, 179, 112]],
    sandWet: [190, 156, 100],
    sandDamp: [206, 172, 110],
    shellLight: [246, 238, 218],
    shellWarm: [198, 160, 102],
    umbrellas: [
      [228, 56, 56],   // red
      [245, 208, 48],  // yellow
      [46, 198, 228],  // cyan
    ],
    // Greenery under the palms
    grassA: [76, 140, 74],
    grassB: [62, 122, 62],
    tuftLight: [98, 166, 90],
    tuftDark: [48, 100, 48],
    flowers: [[245, 212, 66], [242, 102, 148], [250, 246, 232]],
    // Avenida / Asfalto
    asphaltA: [58, 65, 77],
    asphaltB: [68, 76, 90],
    curbLight: [148, 156, 168],
    curbShadow: [108, 116, 128],
    stripeYellow: [242, 204, 62],
    // Base de Defesa (Keep) & Urban / Granite bases
    keepTarmac: [44, 54, 68],
    keepGrid: [58, 72, 90],
    keepCyan: [46, 214, 242],
    keepAmber: [245, 178, 42],
    graniteA: [66, 70, 78],
    graniteB: [52, 56, 64],
    graniteSpeck: [90, 94, 104],
    plazaA: [112, 118, 128],
    plazaB: [98, 104, 114],
  },

  // Small details stamped on open sand, one character per texel (DECO_C: its colour; space: sand; U: the umbrella's colour).
  DECO: [
    ['  g   ', 'g g  g', ' gGg g', ' GgGG ', '  dd  '],              // dune grass
    ['   g ', ' g g ', ' GgG ', '  d  '],
    [' pP  ', 'pPPq ', ' qq pP', '    qq'],                             // pebbles
    ['  o  ', ' ooo ', '  o  ', ' o o '],                               // starfish
    ['w    ww', ' wwwwW ', '  WWW  '],                                  // driftwood
  ],
  UMBRELLA: ['  UUU   ', ' UUwUU  ', 'UUwwwUU ', 'UwwUwwUd', 'UUwwwUUd', ' UUwUUdd', '  UUUdd ', '   ddd  '],
  DECO_C: {
    g: [122, 158, 78], G: [92, 128, 62], d: [186, 152, 98], p: [152, 146, 138], P: [178, 172, 162], q: [122, 114, 106],
    o: [226, 104, 66], w: [250, 246, 236], W: [128, 94, 62],
  },

  // Smooth value noise, 0..1, one lattice cell per unit.
  noise(x, y, k) {
    const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
    const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
    const a = this.hash(ix, iy, k), b = this.hash(ix + 1, iy, k), c = this.hash(ix, iy + 1, k), d = this.hash(ix + 1, iy + 1, k);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  },

  hash(x, y, k) {
    let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(k, 1103515245);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  },

  paint(scene) {
    const t0 = performance.now();
    const R = CONFIG.terrain;
    const T = CONFIG.TILE;
    const MW = CONFIG.MAP_W;
    const MH = CONFIG.MAP_H;
    const W = MW * T;
    const H = MH * T;
    const p = scene.pathing;
    const k = CONFIG.map.keep;

    const idxAt = (x, y) => Math.max(0, Math.min(MH - 1, y)) * MW + Math.max(0, Math.min(MW - 1, x));   // off-map: the nearest edge tile
    const tile = (x, y) => p.tiles[idxAt(x, y)];
    const isRoadLike = (t) => t === TILE_T.ROAD || t === TILE_T.KEEP;

    // Precompute per-tile coastal/city classification masks (map-agnostic, derived from tile topology)
    const oceanWater = new Uint8Array(MW * MH);
    const shallowWater = new Uint8Array(MW * MH);
    const beachZone = new Uint8Array(MW * MH);
    const inlandBldg = new Uint8Array(MW * MH);
    const umbrellaMask = new Uint8Array(MW * MH);   // 0 = none, 1..3 = umbrella palette index + 1

    // 1. Flood-fill ocean water from any map border WATER tile (distinguishes ocean from inland canals)
    const queue = [];
    for (let x = 0; x < MW; x++) {
      for (const y of [0, MH - 1]) {
        if (tile(x, y) === TILE_T.WATER && !oceanWater[y * MW + x]) {
          oceanWater[y * MW + x] = 1;
          queue.push(y * MW + x);
        }
      }
    }
    for (let y = 1; y < MH - 1; y++) {
      for (const x of [0, MW - 1]) {
        if (tile(x, y) === TILE_T.WATER && !oceanWater[y * MW + x]) {
          oceanWater[y * MW + x] = 1;
          queue.push(y * MW + x);
        }
      }
    }
    for (let head = 0; head < queue.length; head++) {
      const idx = queue[head], x = idx % MW, y = (idx - x) / MW;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || nx >= MW || ny < 0 || ny >= MH) continue;
        const ni = ny * MW + nx;
        if (!oceanWater[ni] && tile(nx, ny) === TILE_T.WATER) {
          oceanWater[ni] = 1;
          queue.push(ni);
        }
      }
    }

    // 2. Tree fields big enough to be the city; the smaller ones are palm groves
    const cityTree = new Uint8Array(MW * MH), seen = new Uint8Array(MW * MH);
    for (let i = 0; i < MW * MH; i++) {
      if (seen[i] || tile(i % MW, Math.floor(i / MW)) !== TILE_T.TREE) continue;
      const field = [i];
      seen[i] = 1;
      for (let head = 0; head < field.length; head++) {
        const x = field[head] % MW, y = Math.floor(field[head] / MW);
        for (const [dx, dy] of DIRS8) {
          const nx = x + dx, ny = y + dy, ni = ny * MW + nx;
          if (nx < 0 || nx >= MW || ny < 0 || ny >= MH || seen[ni] || tile(nx, ny) !== TILE_T.TREE) continue;
          seen[ni] = 1;
          field.push(ni);
        }
      }
      if (field.length >= R.cityMinTiles) for (const j of field) cityTree[j] = 1;
    }

    // 3. BFS from ocean water up to R.beachDepth tiles (the beach)
    const beachDist = new Int16Array(MW * MH).fill(-1);
    const bq = [];
    for (let i = 0; i < MW * MH; i++) {
      if (oceanWater[i]) { beachDist[i] = 0; bq.push(i); }
    }
    for (let head = 0; head < bq.length; head++) {
      const idx = bq[head], d = beachDist[idx];
      if (d >= R.beachDepth) continue;
      const x = idx % MW, y = (idx - x) / MW;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || nx >= MW || ny < 0 || ny >= MH) continue;
        const ni = ny * MW + nx;
        if (beachDist[ni] >= 0) continue;
        beachDist[ni] = d + 1;
        beachZone[ni] = 1;
        bq.push(ni);
      }
    }

    // 4. Shallow water, coastal palms vs inland buildings, and beach umbrellas
    const sr = R.shallowRadius, cr = R.coastalTreeRadius;
    for (let y = 0; y < MH; y++) {
      for (let x = 0; x < MW; x++) {
        const idx = y * MW + x;
        const t = tile(x, y);

        if (t === TILE_T.WATER) {
          let nearLand = 0;
          for (let dy = -sr; dy <= sr && !nearLand; dy++) {
            for (let dx = -sr; dx <= sr; dx++) {
              if (tile(x + dx, y + dy) !== TILE_T.WATER) { nearLand = 1; break; }
            }
          }
          shallowWater[idx] = nearLand;
        } else shallowWater[idx] = 1;   // land counts as shelf, so deep water never touches the shore

        if (t === TILE_T.TREE) {
          let nearWater = !!beachZone[idx];
          for (let dy = -cr; dy <= cr && !nearWater; dy++) {
            for (let dx = -cr; dx <= cr; dx++) {
              if (tile(x + dx, y + dy) === TILE_T.WATER) { nearWater = true; break; }
            }
          }
          if (!nearWater && cityTree[idx] && this.hash(x, y, 71) < R.inlandBldgChance) inlandBldg[idx] = 1;
        }

        if (t === TILE_T.SAND && beachZone[idx]) {
          let open3 = true;
          for (let dy = -1; dy <= 1 && open3; dy++) {
            for (let dx = -1; dx <= 1; dx++) {
              if (tile(x + dx, y + dy) !== TILE_T.SAND) open3 = false;
            }
          }
          const nearSpawn = CONFIG.map.spawns.some((s) => Math.hypot(s.x - (x + 0.5), s.y - (y + 0.5)) < R.umbrellaSpawnClear);
          if (open3 && !nearSpawn && this.hash(x, y, 53) < R.umbrellaChance) {
            umbrellaMask[idx] = 1 + Math.floor(this.hash(x, y, 54) * 3);
          }
        }
      }
    }

    // Ground material per tile
    const mat = new Uint8Array(MW * MH), mixed = new Uint8Array(MW * MH);   // mixed: a neighbour has another material
    for (let y = 0; y < MH; y++) {
      for (let x = 0; x < MW; x++) {
        const idx = y * MW + x, t = tile(x, y);
        if (isRoadLike(t)) mat[idx] = MAT.ROAD;
        else if (t === TILE_T.WATER) mat[idx] = MAT.WATER;
        else if (t === TILE_T.ROCK) mat[idx] = MAT.ROCK;
        else if (t === TILE_T.TREE) mat[idx] = inlandBldg[idx] ? MAT.CITY : beachZone[idx] ? MAT.SAND : MAT.GREEN;
      }
    }
    for (let y = 0; y < MH; y++) {
      for (let x = 0; x < MW; x++) mixed[y * MW + x] = DIRS8.some(([dx, dy]) => mat[idxAt(x + dx, y + dy)] !== mat[y * MW + x]) ? 1 : 0;
    }

    const GW = MW * 16, GH = MH * 16;   // the map in texels
    const stripe = this.roadStripes(tile, isRoadLike, GW, GH);
    const C = this.C;

    // The four tiles whose centres are nearest a texel: their values in `grid` (near) and their weights (nearW)
    const near = new Uint8Array(4), nearW = new Float64Array(4);
    const sampleNear = (grid, gx, gy) => {
      const fx = (gx - 7.5) / 16, fy = (gy - 7.5) / 16, x = Math.floor(fx), y = Math.floor(fy), u = fx - x, v = fy - y;
      near[0] = grid[idxAt(x, y)]; near[1] = grid[idxAt(x + 1, y)]; near[2] = grid[idxAt(x, y + 1)]; near[3] = grid[idxAt(x + 1, y + 1)];
      nearW[0] = (1 - u) * (1 - v); nearW[1] = u * (1 - v); nearW[2] = (1 - u) * v; nearW[3] = u * v;
    };
    // The same at a spot moved up to `warp` texels by noise `size` texels wide (seeds `kx`, `ky`)
    const sampleWarped = (grid, gx, gy, warp, size, kx, ky) => sampleNear(grid,
      gx + (this.noise(gx / size, gy / size, kx) - 0.5) * 2 * warp, gy + (this.noise(gx / size, gy / size, ky) - 0.5) * 2 * warp);

    // Material at a texel: the one weighing most among the four nearest tile centres, so tile corners come out round
    // and diagonal edges smooth. `gap`: its lead over the runner-up `other`, 0 on the edge, +1 per 8 texels inward.
    const matW = new Float32Array(6);
    let gap = 1, other = 0;
    const materialAt = (gx, gy) => {
      const idx = (gy >> 4) * MW + (gx >> 4);
      gap = 1; other = mat[idx];
      if (!mixed[idx]) return other;
      // natural edges are bent by noise; roads keep their clean kerb
      sampleNear(mat, gx, gy);
      if (!near.includes(MAT.ROAD)) sampleWarped(mat, gx, gy, R.edgeWarp, 7, 41, 43);
      matW.fill(0);
      for (let i = 0; i < 4; i++) matW[near[i]] += nearW[i];
      let best = 0, second = -1;
      for (let m = 1; m < 6; m++) if (matW[m] > matW[best]) best = m;
      for (let m = 0; m < 6; m++) if (m !== best && (second < 0 || matW[m] > matW[second])) second = m;
      gap = matW[best] - matW[second];
      other = matW[second] > 0 ? second : best;
      return best;
    };

    // The shelf's edge bends with the same blend, over broader noise
    const isShallow = (gx, gy) => {
      sampleWarped(shallowWater, gx, gy, R.shelfWarp, 20, 45, 46);
      return near[0] * nearW[0] + near[1] * nearW[1] + near[2] * nearW[2] + near[3] * nearW[3] > 0.5;
    };

    // Details on open sand: [pattern, colour of its U texels] by tile
    const deco = new Map();
    for (let y = 0; y < MH; y++) {
      for (let x = 0; x < MW; x++) {
        const idx = y * MW + x;
        if (tile(x, y) !== TILE_T.SAND || mixed[idx]) continue;
        if (umbrellaMask[idx]) deco.set(idx, [this.UMBRELLA, C.umbrellas[umbrellaMask[idx] - 1]]);
        else if (this.hash(x, y, 61) < R.decoChance) deco.set(idx, [this.DECO[Math.floor(this.hash(x, y, 62) * this.DECO.length)], null]);
      }
    }

    const sandColor = (gx, gy, h0) => {
      if (other === MAT.WATER) {
        if (gap < R.wetWidth) return C.sandWet;
        if (gap < R.dampWidth + h0 * R.dampFringe) return C.sandDamp;
      }
      const tx = gx >> 4, ty = gy >> 4, d = deco.get(ty * MW + tx);
      if (d) {
        const ox = 1 + Math.floor(this.hash(tx, ty, 63) * 7), oy = 1 + Math.floor(this.hash(tx, ty, 64) * 7);
        const ch = d[0][(gy & 15) - oy]?.[(gx & 15) - ox];
        if (ch && ch !== ' ') return ch === 'U' ? d[1] : this.DECO_C[ch];
      }
      if (h0 > 0.994) return C.shellLight;
      if (h0 < 0.006) return C.shellWarm;
      // broad dunes, a dithered step between tones, and wind ripples over some of them
      const dune = this.noise(gx / R.duneW, gy / R.duneH, 21) * 0.65 + this.noise(gx / 24, gy / 17, 22) * 0.35;
      let tone = (0.78 - dune) * R.duneContrast + (h0 - 0.5) * 0.9;
      if (this.noise(gx / 60, gy / 60, 23) > R.rippleFrom) {
        const wave = (gy + this.noise(gx / 18, gy / 30, 24) * 14) % R.rippleGap;
        if (wave < 1.2) tone += 1; else if (wave < 2.4) tone -= 0.7;
      }
      return C.sand[Math.max(0, Math.min(3, Math.floor(tone)))];
    };

    // Color lookup at 2×2 texel coordinates (gx = worldX >> 1, gy = worldY >> 1)
    const texelColor = (gx, gy) => {
      const tx = gx >> 4, ty = gy >> 4;
      const lx = gx & 15, ly = gy & 15;   // 0..15 inside the tile
      const h0 = this.hash(gx, gy, 1);

      if (tile(tx, ty) === TILE_T.KEEP) {
        const onTop = ty === k.y && ly < 2;
        const onBot = ty === k.y + k.h - 1 && ly >= 14;
        const onLeft = tx === k.x && lx < 2;
        const onRight = tx === k.x + k.w - 1 && lx >= 14;
        if (onTop || onBot || onLeft || onRight) return ((gx + gy) & 3) < 2 ? C.keepCyan : C.keepAmber;
        if (lx === 0 || ly === 0) return C.keepGrid;
        return h0 > 0.85 ? [50, 62, 78] : C.keepTarmac;
      }

      switch (materialAt(gx, gy)) {
        case MAT.WATER: {
          if (other !== MAT.WATER && (gap < R.foamWidth || (gap < R.foamFringe && h0 > 0.55))) return C.surfFoam;
          const shallow = isShallow(gx, gy);
          // Crisp 1-texel-tall wave dashes
          if ((gy & 3) === 1 && (gx & 3) < 3 && this.hash(gx >> 2, gy, 19) > 0.78) return C.waveDash;
          if (shallow && h0 > 0.94) return C.shallowGlint;
          return shallow ? C.shallowWater : C.deepWater;
        }
        case MAT.ROAD:
          if (other !== MAT.ROAD && gap < R.curbWidth) return C.curbLight;
          if (other !== MAT.ROAD && gap < R.curbShadowWidth) return C.curbShadow;
          if (stripe[gy * GW + gx]) return C.stripeYellow;
          return h0 > 0.72 ? C.asphaltB : C.asphaltA;
        case MAT.ROCK:
          return h0 > 0.88 ? C.graniteSpeck : (h0 > 0.42 ? C.graniteA : C.graniteB);
        case MAT.CITY:
          if (lx === 0 || ly === 0) return [86, 92, 102];
          return h0 > 0.55 ? C.plazaA : C.plazaB;
        case MAT.GREEN: {
          if (h0 > 0.992) return C.flowers[Math.floor(this.hash(gx, gy, 31) * 3)];
          if (h0 > 0.92) return C.tuftLight;
          if (h0 < 0.07 || (other === MAT.SAND && gap < R.greenRim)) return C.tuftDark;
          return (this.hash(gx >> 2, gy >> 2, 29) > 0.55 || h0 > 0.62) ? C.grassA : C.grassB;
        }
      }
      return sandColor(gx, gy, h0);
    };

    // Props stamped on TREE and ROCK tiles, sorted north-to-south by feet
    const stamps = [];
    for (let y = 0; y < MH; y++) {
      for (let x = 0; x < MW; x++) {
        const t = tile(x, y);
        if (t !== TILE_T.TREE && t !== TILE_T.ROCK) continue;
        const inner = t === TILE_T.ROCK && [[1, 0], [-1, 0], [0, 1], [0, -1]].every(([dx, dy]) => tile(x + dx, y + dy) === TILE_T.ROCK);
        if (inner && this.hash(x, y, 4) < R.innerRockGap) continue;

        const idx = y * MW + x;
        let set;
        if (t === TILE_T.ROCK) set = this.ROCKS;
        else set = inlandBldg[idx] ? this.BLDGS : this.PALMS;

        const name = set[Math.floor(this.hash(x, y, 1) * set.length)];
        const pr = WORLD_SPRITES.props[name];
        const img = SpriteBank.images[SpriteBank.propKey(name)];
        if (!pr || !img) continue;

        const ps = pr.ppu ? CONFIG.view.worldSprite.pxPerM / pr.ppu : 1;
        const j = t === TILE_T.TREE ? (inlandBldg[idx] ? R.bldgJitter : R.treeJitter) : (inner ? R.innerRockJitter : R.rockJitter);
        stamps.push({
          tx: x, ty: y, img,
          ox: pr.ox * ps, oy: pr.oy * ps, w: pr.w * ps, h: pr.h * ps,
          x: (x + 0.5 + (this.hash(x, y, 2) - 0.5) * 2 * j) * T,
          y: (y + 0.5 + (this.hash(x, y, 3) - 0.5) * 2 * j) * T,
        });
      }
    }
    stamps.sort((a, b) => a.y - b.y);

    const drawStamps = (ctx, x0, y0, w, h, keep = () => true) => {
      ctx.imageSmoothingEnabled = false;
      for (const s of stamps) {
        const sx = s.x - s.ox - x0;
        const sy = s.y - s.oy - y0;
        if (sx > w || sy > h || sx + s.w < 0 || sy + s.h < 0 || !keep(s)) continue;
        ctx.drawImage(s.img, Math.round(sx), Math.round(sy), Math.round(s.w), Math.round(s.h));
      }
    };

    const tm = scene.textures;
    const texture = (key, canvas) => {
      if (tm.exists(key)) tm.remove(key);
      tm.addCanvas(key, canvas);
      tm.get(key).setFilter(Phaser.Textures.FilterMode.NEAREST);
    };
    const show = (key, px, py, depth) => scene.add.image(px, py, key).setOrigin(0).setDepth(depth);

    // Paint ground chunks using 2×2 pixel-art texel blocks
    for (let cy = 0; cy < H; cy += R.chunk) {
      for (let cx = 0; cx < W; cx += R.chunk) {
        const w = Math.min(R.chunk + 2, W - cx);
        const h = Math.min(R.chunk + 2, H - cy);
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        const im = ctx.createImageData(w, h);
        const px = im.data;

        for (let y = 0; y < h; y += 2) {
          const gy = (cy + y) >> 1;
          const hasNextY = y + 1 < h;
          for (let x = 0; x < w; x += 2) {
            const c = texelColor((cx + x) >> 1, gy);
            const hasNextX = x + 1 < w;
            const d00 = (y * w + x) * 4;
            px[d00] = c[0]; px[d00 + 1] = c[1]; px[d00 + 2] = c[2]; px[d00 + 3] = 255;
            if (hasNextX) {
              const d01 = d00 + 4;
              px[d01] = c[0]; px[d01 + 1] = c[1]; px[d01 + 2] = c[2]; px[d01 + 3] = 255;
            }
            if (hasNextY) {
              const d10 = d00 + w * 4;
              px[d10] = c[0]; px[d10 + 1] = c[1]; px[d10 + 2] = c[2]; px[d10 + 3] = 255;
              if (hasNextX) {
                const d11 = d10 + 4;
                px[d11] = c[0]; px[d11 + 1] = c[1]; px[d11 + 2] = c[2]; px[d11 + 3] = 255;
              }
            }
          }
        }

        ctx.putImageData(im, 0, 0);
        this.portals(ctx, cx, cy);
        drawStamps(ctx, cx, cy, w, h);
        const key = 'terrain_' + cx + '_' + cy;
        texture(key, canvas);
        show(key, cx, cy, 0);
      }
    }

    // Occluder strips for trees/buildings/rocks north of walkable ground
    const reach = Math.ceil(Math.max(0, ...stamps.map((s) => s.oy)) / T);
    const exposed = (x, y) => {
      const t = tile(x, y);
      if (t !== TILE_T.TREE && t !== TILE_T.ROCK) return false;
      for (let dy = 0; dy <= reach; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if ((dy || dx) && p.isGround(x + dx, y - dy)) return true;
        }
      }
      return false;
    };

    const strips = [];
    if (reach > 0) {
      for (let y = 0; y < MH; y++) {
        for (let x = 0; x < MW; x++) {
          if (!exposed(x, y)) continue;
          let xb = x;
          while (xb + 1 < MW && (exposed(xb + 1, y) || (xb + 2 < MW && exposed(xb + 2, y)))) xb++;
          const x0 = Math.floor((x - 1) * T);
          const x1 = Math.ceil((xb + 2) * T);
          const y1 = Math.round((y + 1) * T);
          const y0 = Math.max(0, Math.floor(y * T - reach * T));
          strips.push({ x, xb, y, x0, y0, w: x1 - x0, h: y1 - y0 });
          x = xb + 1;
        }
      }
    }
    this.addOccluders(scene, strips, reach, drawStamps, texture);

    console.log('Terrain: painted ' + W + '×' + H + ' pixel-art map and ' + strips.length + ' occluder strips in ' + Math.round(performance.now() - t0) + ' ms');
  },

  // Draws the occluder strips into as few sheets as they fit in, one frame each (uploading a texture per strip is slow),
  // and adds each strip's image, depth-sorted with units. `reach`: tiles a prop rises above its own.
  addOccluders(scene, strips, reach, drawStamps, texture) {
    const R = CONFIG.terrain, T = CONFIG.TILE, tm = scene.textures, stripH = (reach + 1) * T;
    const sheetW = Math.max(R.occluderSheet, ...strips.map((s) => s.w)), rows = Math.max(1, Math.floor(R.occluderSheet / stripH));
    let sx = 0, row = 0;
    for (const s of strips) {
      if (sx + s.w > sheetW) { sx = 0; row++; }
      s.sheet = Math.floor(row / rows); s.sx = sx; s.sy = (row % rows) * stripH;
      sx += s.w;
    }
    for (let i = 0; strips.some((s) => s.sheet === i); i++) {
      const own = strips.filter((s) => s.sheet === i), key = 'terrain_occ_' + i;
      const canvas = document.createElement('canvas');
      canvas.width = sheetW;
      canvas.height = Math.max(...own.map((s) => s.sy + s.h));
      const ctx = canvas.getContext('2d');
      for (const s of own) {
        ctx.save();
        ctx.beginPath(); ctx.rect(s.sx, s.sy, s.w, s.h); ctx.clip();
        ctx.translate(s.sx, s.sy);
        drawStamps(ctx, s.x0, s.y0, s.w, s.h, (p) => p.ty >= s.y && p.ty <= s.y + reach && p.tx >= s.x - 2 && p.tx <= s.xb + 2);
        ctx.restore();
      }
      texture(key, canvas);
      own.forEach((s, f) => {
        tm.get(key).add(f, 0, s.sx, s.sy, s.w, s.h);
        scene.add.image(s.x0, s.y0, key, f).setOrigin(0).setDepth(CONFIG.depthY((s.y + 1) * T));
      });
    }
  },

  // Dashed centre lines as a texel mask. Each road's centre is taken per tile row where it runs mostly up and down and per
  // column where it runs across, averaged along the road so the line bends smoothly; wide plazas get none.
  roadStripes(tile, isRoad, GW, GH) {
    const MW = CONFIG.MAP_W, MH = CONFIG.MAP_H, mask = new Uint8Array(GW * GH);
    const road = (x, y) => x >= 0 && y >= 0 && x < MW && y < MH && isRoad(tile(x, y));
    const span = (x, y, dx, dy) => {
      let a = 0, b = 0;
      while (a < 12 && road(x - dx * (a + 1), y - dy * (a + 1))) a++;
      while (b < 12 && road(x + dx * (b + 1), y + dy * (b + 1))) b++;
      return a + b + 1;
    };
    for (const across of [false, true]) {
      const at = (i, j) => (across ? road(j, i) : road(i, j));   // i: across the road, j: along it
      const I = across ? MH : MW, J = across ? MW : MH;
      const rows = [];
      for (let j = 0; j < J; j++) {
        rows[j] = [];
        for (let i = 0; i < I; i++) {
          if (!at(i, j)) continue;
          let e = i;
          while (e + 1 < I && at(e + 1, j)) e++;
          const w = e - i + 1, m = (i + e) >> 1;
          const along = across ? span(j, m, 1, 0) : span(m, j, 0, 1);
          if (w >= 3 && w <= 7 && (across ? w < along : w <= along)) rows[j].push((i + e + 1) / 2);
          i = e;
        }
      }
      const next = (c, j) => rows[j]?.find((o) => Math.abs(o - c) <= 2);
      const smooth = (c, j) => {
        let sum = c, n = 1;
        for (const step of [-1, 1]) {
          for (let d = 1, o = c; d <= 3 && (o = next(o, j + step * d)) !== undefined; d++) { sum += o; n++; }
        }
        return sum / n;
      };
      for (let j = 0; j + 1 < J; j++) {
        for (const c of rows[j]) {
          const n = next(c, j + 1);
          if (n === undefined || (next(c, j - 1) === undefined && next(n, j + 2) === undefined)) continue;   // a lone pair is no road
          const a = smooth(c, j) * 16, b = smooth(n, j + 1) * 16;
          for (let s = 0; s < 16; s++) {
            const g = j * 16 + 8 + s, i = Math.round(a + (b - a) * s / 16);
            if (g % 16 >= 8) continue;
            for (const o of [i - 1, i]) mask[across ? o * GW + g : g * GW + o] = 1;
          }
        }
      }
    }
    return mask;
  },

  // Glowing pixel-art Fendas Abissais (Kaiju Breaches) at each ocean spawn
  portals(ctx, cx, cy) {
    const T = CONFIG.TILE, R = CONFIG.terrain;
    const step = 2; // 2×2 pixel-art blocks
    const r = R.portalRadius;
    for (const s of CONFIG.map.spawns) {
      const px = Math.round((s.x * T - cx) / step) * step;
      const py = Math.round((s.y * T - cy) / step) * step;
      if (px < -r || py < -r || px > R.chunk + r || py > R.chunk + r) continue;

      for (let dy = -r; dy <= r; dy += step) {
        for (let dx = -r; dx <= r; dx += step) {
          const ex = dx / r;
          const ey = dy / (r * R.portalAspect);
          const dist = Math.hypot(ex, ey);
          const angle = Math.atan2(ey, ex);
          const jag = 0.12 * Math.sin(angle * 7 + s.x) + 0.06 * Math.cos(angle * 13);
          const d = dist + jag;
          if (d > 1.02) continue;

          let color = null;
          if (d > 0.86) color = '#22e6ff';
          else if (d > 0.72) color = '#e838ff';
          else if (d > 0.56) color = ((Math.abs(dx) + Math.abs(dy)) & 4) ? '#14223a' : '#2a163d';
          else if (d > 0.34) color = '#0c1224';
          else if (d > 0.20) color = '#00b8e6';
          else color = '#b8fbff';

          ctx.fillStyle = color;
          ctx.fillRect(px + dx, py + dy, step, step);
        }
      }
    }
  },
};
