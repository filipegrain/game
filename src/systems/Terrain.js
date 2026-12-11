// Crisp 2D pixel-art coastal tile renderer for Litoral Defense.
// Renders at 1:1 world pixels (CONFIG.TILE = 32) using 2×2 pixel-art texel blocks,
// baked into NEAREST-filtered canvas chunks once per game. Props (palms, buildings, rocks) from
// WORLD_SPRITES.props are stamped onto TREE/ROCK tiles, with occluder strips depth-sorted with units.

const ROAD_CENTER = { NONE: 0, EDGE: 1, MID: 2 };

const Terrain = {
  PALMS: ['palm1', 'palm2', 'palm3'],
  BLDGS: ['bldg1', 'bldg2'],
  ROCKS: ['rocks1', 'rocks2', 'rocks3'],

  C: {
    // Atlantic Ocean & coastal canal
    deepWater: [22, 78, 122],
    shallowWater: [32, 126, 164],
    waveDash: [130, 224, 242],
    surfFoam: [232, 248, 255],
    // Areia da Praia (beach sand)
    sandA: [232, 202, 138],
    sandB: [216, 182, 114],
    shellLight: [246, 238, 218],
    shellWarm: [198, 160, 102],
    umbrellas: [
      [228, 56, 56],   // red
      [245, 208, 48],  // yellow
      [46, 198, 228],  // cyan
    ],
    // Praça / Grama Costeira (inland grass & parks)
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
    sidewalkCurb: [174, 180, 190],
    stripeYellow: [242, 204, 62],
    stripeWhite: [226, 232, 240],
    // Calçadão de Copacabana & Ponte / Píer Costeiro
    mosaicCream: [235, 228, 210],
    mosaicBlack: [38, 44, 54],
    bridgeDeck: [142, 148, 158],
    bridgeDeckAlt: [132, 138, 148],
    guardrail: [72, 78, 88],
    guardrailHi: [104, 112, 124],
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

    const tile = (x, y) => p.tileType(Math.max(0, Math.min(MW - 1, x)), Math.max(0, Math.min(MH - 1, y)));
    const isRoadLike = (t) => t === TILE_T.DIRT || t === TILE_T.BRIDGE || t === TILE_T.KEEP;

    // Precompute per-tile coastal/bridge/road classification masks (map-agnostic, derived from tile topology)
    const oceanWater = new Uint8Array(MW * MH);
    const shallowWater = new Uint8Array(MW * MH);
    const beachZone = new Uint8Array(MW * MH);
    const coastalTree = new Uint8Array(MW * MH);
    const inlandBldg = new Uint8Array(MW * MH);
    const waterBridge = new Uint8Array(MW * MH);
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

    // 2. Classify bridges over water (canal bridges & ocean piers) vs dry Copacabana boardwalk
    const span = R.bridgeWaterSpan;
    for (let y = 0; y < MH; y++) {
      for (let x = 0; x < MW; x++) {
        if (tile(x, y) !== TILE_T.BRIDGE) continue;
        let adjWater = false;
        for (let dy = -1; dy <= 1 && !adjWater; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            if ((dx || dy) && tile(x + dx, y + dy) === TILE_T.WATER) { adjWater = true; break; }
          }
        }
        if (!adjWater) {
          for (let d = -span; d <= span && !adjWater; d++) {
            if (tile(x + d, y) === TILE_T.WATER) adjWater = true;
          }
        }
        if (!adjWater) {
          for (let d = -span; d <= span && !adjWater; d++) {
            const ny = Math.max(0, Math.min(MH - 1, y + d));
            if (oceanWater[ny * MW + x]) adjWater = true;
          }
        }
        waterBridge[y * MW + x] = adjWater ? 1 : 0;
      }
    }

    // 3. BFS from ocean water up to R.beachDepth tiles for beach sand (stops at dry boardwalk)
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
        const nt = tile(nx, ny);
        if (nt === TILE_T.BRIDGE && !waterBridge[ni]) continue;   // boardwalk separates beach from inland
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
        }

        if (t === TILE_T.TREE) {
          let nearWater = !!beachZone[idx];
          for (let dy = -cr; dy <= cr && !nearWater; dy++) {
            for (let dx = -cr; dx <= cr; dx++) {
              if (tile(x + dx, y + dy) === TILE_T.WATER) { nearWater = true; break; }
            }
          }
          coastalTree[idx] = nearWater ? 1 : 0;
          if (!nearWater && this.hash(x, y, 71) < R.inlandBldgChance) inlandBldg[idx] = 1;
        }

        if (t === TILE_T.GRASS && beachZone[idx]) {
          let open3 = true;
          for (let dy = -1; dy <= 1 && open3; dy++) {
            for (let dx = -1; dx <= 1; dx++) {
              if (tile(x + dx, y + dy) !== TILE_T.GRASS) open3 = false;
            }
          }
          const nearSpawn = CONFIG.map.spawns.some((s) => Math.hypot(s.x - (x + 0.5), s.y - (y + 0.5)) < R.umbrellaSpawnClear);
          if (open3 && !nearSpawn && this.hash(x, y, 53) < R.umbrellaChance) {
            umbrellaMask[idx] = 1 + Math.floor(this.hash(x, y, 54) * 3);
          }
        }
      }
    }

    // Road centerlines (half-spans left/right and up/down along DIRT/BRIDGE)
    const roadCenterV = new Uint8Array(MW * MH);
    const roadCenterH = new Uint8Array(MW * MH);
    for (let y = 0; y < MH; y++) {
      for (let x = 0; x < MW; x++) {
        const t = tile(x, y);
        if (t !== TILE_T.DIRT && !(t === TILE_T.BRIDGE && waterBridge[y * MW + x])) continue;
        let l = 0, r = 0, u = 0, d = 0;
        while (l < 8 && isRoadLike(tile(x - l - 1, y))) l++;
        while (r < 8 && isRoadLike(tile(x + r + 1, y))) r++;
        while (u < 8 && isRoadLike(tile(x, y - u - 1))) u++;
        while (d < 8 && isRoadLike(tile(x, y + d + 1))) d++;
        const wSpan = l + r + 1;
        const hSpan = u + d + 1;
        // Skip wide civic plaza (both spans large)
        if (wSpan >= 8 && hSpan >= 8) continue;
        if (wSpan >= 3 && wSpan <= 7 && Math.abs(l - r) <= 1 && (l <= r)) {
          roadCenterV[y * MW + x] = (l === r) ? ROAD_CENTER.MID : ROAD_CENTER.EDGE;
        } else if (hSpan >= 3 && hSpan <= 7 && Math.abs(u - d) <= 1 && (u <= d)) {
          roadCenterH[y * MW + x] = (u === d) ? ROAD_CENTER.MID : ROAD_CENTER.EDGE;
        }
      }
    }

    const C = this.C;

    // Color lookup at 2×2 texel coordinates (gx = worldX >> 1, gy = worldY >> 1)
    const texelColor = (gx, gy) => {
      const tx = gx >> 4;
      const ty = gy >> 4;
      const lx = gx & 15;   // 0..15 inside tile
      const ly = gy & 15;   // 0..15 inside tile
      const idx = ty * MW + tx;
      const t = tile(tx, ty);
      const h0 = this.hash(gx, gy, 1);

      if (t === TILE_T.WATER) {
        const shallow = shallowWater[idx] === 1;
        const rgb = shallow ? C.shallowWater : C.deepWater;

        // Surf foam along shoreline edges where water meets land
        const nLand = tile(tx, ty - 1) !== TILE_T.WATER;
        const sLand = tile(tx, ty + 1) !== TILE_T.WATER;
        const wLand = tile(tx - 1, ty) !== TILE_T.WATER;
        const eLand = tile(tx + 1, ty) !== TILE_T.WATER;
        const jit = ((gx * 3 + gy * 5) & 3) === 0 ? 1 : 0;
        if ((nLand && ly <= 1 + jit) || (sLand && ly >= 14 - jit) || (wLand && lx <= 1 + jit) || (eLand && lx >= 14 - jit)) {
          return C.surfFoam;
        }
        if ((nLand && ly === 2 + jit && h0 > 0.55) || (sLand && ly === 13 - jit && h0 > 0.55)) {
          return C.surfFoam;
        }

        // Crisp 2px-tall (1 texel) pixel wave dashes
        if ((gy & 3) === 1) {
          const seg = gx >> 2;
          const wh = this.hash(seg, gy, 19);
          if (wh > 0.78 && (gx & 3) < 3) return C.waveDash;
        }
        if (shallow && h0 > 0.94) return [42, 142, 178];
        return rgb;
      }

      if (t === TILE_T.KEEP) {
        const onTop = ty === k.y && ly < 2;
        const onBot = ty === k.y + k.h - 1 && ly >= 14;
        const onLeft = tx === k.x && lx < 2;
        const onRight = tx === k.x + k.w - 1 && lx >= 14;
        if (onTop || onBot || onLeft || onRight) {
          return ((gx + gy) & 3) < 2 ? C.keepCyan : C.keepAmber;
        }
        if (lx === 0 || ly === 0) return C.keepGrid;
        return h0 > 0.85 ? [50, 62, 78] : C.keepTarmac;
      }

      if (t === TILE_T.BRIDGE) {
        if (waterBridge[idx]) {
          // Ponte / Píer Costeiro: concrete deck with guardrails and yellow edge lines
          const wEdge = tile(tx - 1, ty) !== TILE_T.BRIDGE;
          const eEdge = tile(tx + 1, ty) !== TILE_T.BRIDGE;
          const nEdge = tile(tx, ty - 1) === TILE_T.WATER;
          const sEdge = tile(tx, ty + 1) === TILE_T.WATER;
          if ((wEdge && lx <= 1) || (eEdge && lx >= 14) || (nEdge && ly <= 1) || (sEdge && ly >= 14)) {
            return ((gx + gy) & 1) === 0 ? C.guardrail : C.guardrailHi;
          }
          if ((wEdge && lx === 2) || (eEdge && lx === 13)) return C.stripeYellow;
          if (roadCenterV[idx]) {
            const onLine = roadCenterV[idx] === ROAD_CENTER.MID ? (lx === 7 || lx === 8) : (lx === 15);
            if (onLine && (gy & 7) < 4) return C.stripeYellow;
          }
          if ((ly === 0 || ly === 8) && h0 > 0.45) return [124, 130, 140];
          return h0 > 0.55 ? C.bridgeDeck : C.bridgeDeckAlt;
        }
        // Calçadão de Copacabana: iconic black-and-cream Portuguese wave mosaic
        const wave = Math.round(Math.sin(gx * 0.36) * 2.8);
        const band = ((gy + wave) % 8 + 8) % 8;
        return band < 4 ? C.mosaicCream : C.mosaicBlack;
      }

      if (t === TILE_T.DIRT) {
        // Avenida / Asfalto
        const nAdj = !isRoadLike(tile(tx, ty - 1));
        const sAdj = !isRoadLike(tile(tx, ty + 1));
        const wAdj = !isRoadLike(tile(tx - 1, ty));
        const eAdj = !isRoadLike(tile(tx + 1, ty));
        if ((nAdj && ly === 0) || (sAdj && ly === 15) || (wAdj && lx === 0) || (eAdj && lx === 15)) {
          return C.curbLight;
        }
        if ((nAdj && ly === 1) || (sAdj && ly === 14) || (wAdj && lx === 1) || (eAdj && lx === 14)) {
          return C.curbShadow;
        }
        // Dashed yellow/white road lane stripes down avenue centers
        if (roadCenterV[idx]) {
          const onLine = roadCenterV[idx] === ROAD_CENTER.MID ? (lx === 7 || lx === 8) : (lx === 15);
          if (onLine && (gy & 7) < 4) return C.stripeYellow;
        } else if (roadCenterH[idx]) {
          const onLine = roadCenterH[idx] === ROAD_CENTER.MID ? (ly === 7 || ly === 8) : (ly === 15);
          if (onLine && (gx & 7) < 4) return C.stripeWhite;
        }
        return h0 > 0.72 ? C.asphaltB : C.asphaltA;
      }

      if (t === TILE_T.ROCK) {
        return h0 > 0.88 ? C.graniteSpeck : (h0 > 0.42 ? C.graniteA : C.graniteB);
      }

      if (t === TILE_T.TREE) {
        if (coastalTree[idx]) {
          if (beachZone[idx]) {
            return h0 > 0.55 ? C.sandA : C.sandB;
          }
          return h0 > 0.5 ? C.grassA : C.grassB;
        }
        if (inlandBldg[idx]) {
          if (lx === 0 || ly === 0) return [86, 92, 102];
          return h0 > 0.55 ? C.plazaA : C.plazaB;
        }
        return h0 > 0.5 ? C.grassA : C.grassB;
      }

      // TILE_T.GRASS (.)
      if (beachZone[idx]) {
        // Beach umbrellas (3×3 texels = 6×6 px) centered in tile
        const umb = umbrellaMask[idx];
        if (umb > 0 && lx >= 6 && lx <= 8 && ly >= 6 && ly <= 8) {
          if (lx === 7 && ly === 7) return [248, 248, 248];
          if ((lx === 6 && ly === 6) || (lx === 8 && ly === 8)) return [245, 245, 245];
          return C.umbrellas[umb - 1];
        }
        if (umb > 0 && lx >= 7 && lx <= 9 && ly === 9) return [176, 146, 92];
        if (h0 > 0.965) return C.shellLight;
        if (h0 < 0.04) return C.shellWarm;
        return ((gx + (gy >> 1)) & 3) === 0 || h0 > 0.58 ? C.sandA : C.sandB;
      }

      // Inland Praça / Grama Costeira
      if (tile(tx, ty - 1) === TILE_T.DIRT && ly === 0) return C.sidewalkCurb;
      if (tile(tx, ty + 1) === TILE_T.DIRT && ly === 15) return C.sidewalkCurb;
      if (tile(tx - 1, ty) === TILE_T.DIRT && lx === 0) return C.sidewalkCurb;
      if (tile(tx + 1, ty) === TILE_T.DIRT && lx === 15) return C.sidewalkCurb;

      const patch = this.hash(gx >> 2, gy >> 2, 29);
      let rgb = (patch > 0.55 || h0 > 0.62) ? C.grassA : C.grassB;
      if (h0 > 0.92) rgb = C.tuftLight;
      else if (h0 < 0.07) rgb = C.tuftDark;
      else if (h0 > 0.992) rgb = C.flowers[Math.floor(this.hash(gx, gy, 31) * 3)];
      return rgb;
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
        else if (coastalTree[idx]) set = this.PALMS;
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

    let strips = 0;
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
          const canvas = document.createElement('canvas');
          canvas.width = x1 - x0;
          canvas.height = y1 - y0;
          drawStamps(canvas.getContext('2d'), x0, y0, x1 - x0, y1 - y0, (s) => s.ty >= y && s.ty <= y + reach && s.tx >= x - 2 && s.tx <= xb + 2);
          const key = 'terrain_occ_' + x + '_' + y;
          texture(key, canvas);
          show(key, x0, y0, CONFIG.depthY((y + 1) * T));
          strips++;
          x = xb + 1;
        }
      }
    }

    console.log('Terrain: painted ' + W + '×' + H + ' pixel-art map and ' + strips + ' occluder strips in ' + Math.round(performance.now() - t0) + ' ms');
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
