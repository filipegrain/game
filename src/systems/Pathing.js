// Tile map, collision, flow fields (enemies → Keep, creeps → enemy spawns) and A* (hero/creeps).

const TILE_T = { SAND: 0, ROAD: 1, WATER: 2, ROCK: 3, TREE: 4, KEEP: 5 };
const TILE_CHARS = { '.': TILE_T.SAND, ':': TILE_T.ROAD, '~': TILE_T.WATER, '#': TILE_T.ROCK, 'T': TILE_T.TREE };

// Binary min-heap of int items on typed arrays (flow fields and A* run it hot). Grows when full:
// typed arrays drop out-of-range writes silently. pop() leaves the popped priority in `lastPrio`.
class MinHeap {
  constructor(capacity = 1024) { this.items = new Int32Array(capacity); this.prio = new Float64Array(capacity); this.size = 0; this.lastPrio = 0; }
  clear() { this.size = 0; }
  push(item, p) {
    if (this.size === this.items.length) {
      const ni = new Int32Array(this.size * 2), np = new Float64Array(this.size * 2);
      ni.set(this.items); np.set(this.prio);
      this.items = ni; this.prio = np;
    }
    const it = this.items, pr = this.prio;
    let k = this.size++;
    while (k > 0) {
      const parent = (k - 1) >> 1;
      if (pr[parent] <= p) break;
      it[k] = it[parent]; pr[k] = pr[parent];
      k = parent;
    }
    it[k] = item; pr[k] = p;
  }
  pop() {
    const it = this.items, pr = this.prio, top = it[0];
    this.lastPrio = pr[0];
    const n = --this.size, li = it[n], lp = pr[n];   // move the last entry down from the root
    let k = 0;
    for (;;) {
      const l = 2 * k + 1, r = l + 1;
      let m = -1, mp = lp;
      if (l < n && pr[l] < mp) { m = l; mp = pr[l]; }
      if (r < n && pr[r] < mp) m = r;
      if (m < 0) break;
      it[k] = it[m]; pr[k] = pr[m];
      k = m;
    }
    it[k] = li; pr[k] = lp;
    return top;
  }
}

const DIRS8 = [
  [1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1],
  [1, 1, Math.SQRT2], [1, -1, Math.SQRT2], [-1, 1, Math.SQRT2], [-1, -1, Math.SQRT2],
];

class Pathing {
  constructor(scene, solidSpawn = true) {
    this.scene = scene;
    this.solidSpawn = solidSpawn;   // games never read solid.spawnDist (they use the ghost `free*` fields)
    this.W = CONFIG.MAP_W;
    this.H = CONFIG.MAP_H;
    this.T = CONFIG.TILE;
    const n = this.W * this.H;
    this.tiles = new Uint8Array(n);
    this.building = new Array(n).fill(null);
    this.walk = new Uint8Array(n);                                      // 1 = walkable: ground without a building
    this.open = new Uint8Array(n);                                      // 1 = this tile and its 8 neighbours are walkable
    // Player-team units (heroes, creeps, summons: `unit.ghost`) walk through buildings: they move on the terrain-only
    // masks below and follow the `free*` flow fields, which only depend on the map and are filled once.
    this.ground = new Uint8Array(n);                                    // 1 = walkable terrain, buildings ignored
    this.groundOpen = new Uint8Array(n);                                // `open` over `ground`
    this.cost = new Float32Array(n);                                    // flow-field step cost per tile (tileCost)
    this.heap = new MinHeap(9 * n);                                     // fillField's queue
    this.pathHeap = new MinHeap(1024);                                  // findPath's own queue, so neither can corrupt the other
    this.dist = new Float32Array(n);                                    // flow distance to the Keep
    this.spawnDist = CONFIG.map.spawns.map(() => new Float32Array(n));  // flow distance to each enemy spawn
    this.outerDist = CONFIG.map.spawns.map(() => new Float32Array(n)); // flow distance to each lane's outermost tower
    this.freeDist = new Float32Array(n);                                // the same three, ignoring buildings (ghost units)
    this.freeSpawnDist = CONFIG.map.spawns.map(() => new Float32Array(n));
    this.freeOuterDist = CONFIG.map.spawns.map(() => new Float32Array(n));
    // The two movement layers, picked by `layer(ghost)`: every `ghost` flag below resolves through it.
    this.solid = { walk: this.walk, open: this.open, dist: this.dist, spawnDist: this.spawnDist, outerDist: this.outerDist };
    this.free = { walk: this.ground, open: this.groundOpen, dist: this.freeDist, spawnDist: this.freeSpawnDist, outerDist: this.freeOuterDist };
    this.freeFields = new Set([this.freeDist, ...this.freeSpawnDist, ...this.freeOuterDist]);
    this.fieldsDirty = false;
    this.bfSeen = new Uint32Array(n); this.bfBlocked = new Uint32Array(n); this.bfStamp = 0;
    this.bfQueue = new Int32Array(n);
    this.gScore = new Float32Array(n);
    this.gStamp = new Uint32Array(n);
    this.cameFrom = new Int32Array(n);
    this.closed = new Uint32Array(n);
    this.astarStamp = 0;
    this.buildMap();
    this.fillFields(this.free);
    this.computeFlowField();
  }

  // The `solid` (building-aware) or `free` (ghost: terrain only) masks and flow fields.
  layer(ghost) { return ghost ? this.free : this.solid; }

  buildMap() {
    const m = CONFIG.map;
    m.grid.forEach((row, y) => { for (let x = 0; x < this.W; x++) this.tiles[this.idx(x, y)] = TILE_CHARS[row[x]] ?? TILE_T.ROCK; });
    const k = m.keep;
    for (let y = k.y; y < k.y + k.h; y++) for (let x = k.x; x < k.x + k.w; x++) this.tiles[this.idx(x, y)] = TILE_T.KEEP;
    for (let i = 0; i < this.tiles.length; i++) { this.refreshWalk(i); this.ground[i] = this.tiles[i] <= TILE_T.ROAD ? 1 : 0; this.cost[i] = this.tileCost(i); }
    for (let i = 0; i < this.tiles.length; i++) { this.refreshOpen(i); this.refreshOpen(i, true); }
    this.keepGoals = [];   // walkable tiles touching the Keep
    for (let y = k.y - 1; y <= k.y + k.h; y++) for (let x = k.x - 1; x <= k.x + k.w; x++)
      if (this.inBounds(x, y) && this.tiles[this.idx(x, y)] <= TILE_T.ROAD) this.keepGoals.push(this.idx(x, y));
    this.spawnTiles = m.spawns.map(s => this.idx(Math.floor(s.x), Math.floor(s.y)));
    this.outerTiles = m.towers.map(l => { const t = l[l.length - 1]; return this.idx(Math.floor(t.x), Math.floor(t.y)); });
  }

  idx(x, y) { return y * this.W + x; }
  inBounds(x, y) { return x >= 0 && y >= 0 && x < this.W && y < this.H; }
  tileOf(px) { return Math.floor(px / this.T); }
  // Flow cost from the tile under px (px, py) to the Keep (`dist`); Infinity off the walkable grid.
  // `ghost`: measured for a unit that walks through buildings (the building-free field).
  keepDistAt(px, py, ghost = false) { const x = this.tileOf(px), y = this.tileOf(py); return this.isWalkable(x, y, ghost) ? this.layer(ghost).dist[this.idx(x, y)] : Infinity; }
  tileType(x, y) { return this.inBounds(x, y) ? this.tiles[this.idx(x, y)] : TILE_T.ROCK; }
  isGround(x, y) { return this.tileType(x, y) <= TILE_T.ROAD; }   // walkable terrain, ignoring buildings
  isPath(x, y) { return this.tileType(x, y) === TILE_T.ROAD; }
  isBuildable(x, y) { return this.isGround(x, y); }
  refreshWalk(i) { this.walk[i] = this.tiles[i] <= TILE_T.ROAD && !this.building[i] ? 1 : 0; }   // the only writer of `walk`
  // The only writer of `building`: keeps the `walk` mask in step. Does not recompute the flow fields.
  setBuilding(i, b) {
    this.building[i] = b; this.refreshWalk(i);
    const x = i % this.W, y = (i / this.W) | 0;
    for (let ny = y - 1; ny <= y + 1; ny++) for (let nx = x - 1; nx <= x + 1; nx++) if (this.inBounds(nx, ny)) this.refreshOpen(this.idx(nx, ny));
  }
  // The only writer of `open` (`groundOpen` with `ghost`), which lets circleBlocked skip the tile scan for a small circle
  // in open ground.
  refreshOpen(i, ghost = false) {
    const x = i % this.W, y = (i / this.W) | 0;
    let open = 1;
    for (let ny = y - 1; ny <= y + 1; ny++) for (let nx = x - 1; nx <= x + 1; nx++) if (!this.isWalkable(nx, ny, ghost)) open = 0;
    this.layer(ghost).open[i] = open;
  }
  tileCost(i) { return this.tiles[i] === TILE_T.SAND ? CONFIG.map.sandCost : 1; }
  buildingAt(x, y) { return this.inBounds(x, y) ? this.building[this.idx(x, y)] : null; }
  forEachFootprint(tx, ty, fp, fn) {
    for (let y = ty; y < ty + fp; y++) for (let x = tx; x < tx + fp; x++) fn(x, y);
  }
  occupyBuilding(b) {
    this.forEachFootprint(b.tx, b.ty, b.fp, (x, y) => {
      if (this.inBounds(x, y)) this.setBuilding(this.idx(x, y), b);
    });
    this.fieldsDirty = true;
  }
  freeBuilding(b) {
    this.forEachFootprint(b.tx, b.ty, b.fp, (x, y) => {
      if (this.inBounds(x, y) && this.building[this.idx(x, y)] === b) this.setBuilding(this.idx(x, y), null);
    });
    this.fieldsDirty = true;
  }
  // Recompute the building-aware fields at most once per tick (GameScene.step), however many buildings changed.
  flush() {
    if (!this.fieldsDirty) return;
    this.fieldsDirty = false;
    this.computeFlowField();
  }
  // `ghost`: for a unit that walks through buildings (terrain only).
  isWalkable(x, y, ghost = false) { return x >= 0 && y >= 0 && x < this.W && y < this.H && this.layer(ghost).walk[y * this.W + x] === 1; }

  // Would a footprint at (tx, ty) cut any enemy spawn off from the Keep?
  wouldDisconnect(tx, ty, fp) {
    const W = this.W, H = this.H, walk = this.walk, stamp = ++this.bfStamp, seen = this.bfSeen, blk = this.bfBlocked, q = this.bfQueue;
    for (let y = ty; y < ty + fp; y++) for (let x = tx; x < tx + fp; x++) if (this.inBounds(x, y)) blk[this.idx(x, y)] = stamp;
    let tail = 0;
    for (const i of this.keepGoals) if (blk[i] !== stamp && !this.building[i] && seen[i] !== stamp) { seen[i] = stamp; q[tail++] = i; }
    for (let head = 0; head < tail; head++) {
      const i = q[head], x = i % W, y = (i / W) | 0;
      if (x + 1 < W && walk[i + 1] === 1 && seen[i + 1] !== stamp && blk[i + 1] !== stamp) { seen[i + 1] = stamp; q[tail++] = i + 1; }
      if (x > 0 && walk[i - 1] === 1 && seen[i - 1] !== stamp && blk[i - 1] !== stamp) { seen[i - 1] = stamp; q[tail++] = i - 1; }
      if (y + 1 < H && walk[i + W] === 1 && seen[i + W] !== stamp && blk[i + W] !== stamp) { seen[i + W] = stamp; q[tail++] = i + W; }
      if (y > 0 && walk[i - W] === 1 && seen[i - W] !== stamp && blk[i - W] !== stamp) { seen[i - W] = stamp; q[tail++] = i - W; }
    }
    for (const i of this.spawnTiles) if (seen[i] !== stamp) return true;
    return false;
  }

  // ---------------------------------------------------------- collision
  circleBlocked(x, y, r, ghost = false) {
    const T = this.T;
    if (r < T) {   // the circle's tile box is within the 3×3 around its centre's tile: clear if those are all open
      const cx = Math.floor(x / T), cy = Math.floor(y / T);
      if (cx >= 0 && cy >= 0 && cx < this.W && cy < this.H && this.layer(ghost).open[cy * this.W + cx] === 1) return false;
    }
    const x0 = Math.floor((x - r) / T), x1 = Math.floor((x + r) / T);
    const y0 = Math.floor((y - r) / T), y1 = Math.floor((y + r) / T);
    for (let ty = y0; ty <= y1; ty++) {
      for (let tx = x0; tx <= x1; tx++) {
        if (this.isWalkable(tx, ty, ghost)) continue;
        const cx = Math.max(tx * T, Math.min(x, tx * T + T));
        const cy = Math.max(ty * T, Math.min(y, ty * T + T));
        const dx = x - cx, dy = y - cy;
        if (dx * dx + dy * dy < r * r) return true;
      }
    }
    return false;
  }

  // Caps terrain collision radius so doubled bosses don't wedge in lanes.
  collisionRadius(r) {
    return Math.min(r * 0.75, CONFIG.map.maxCollisionRadius);
  }

  // Moves a unit with axis-separated sliding. Returns true if it bumped into something.
  // Player-team units (`u.ghost`) pass through buildings; `ghost` overrides the unit's own flag for this move (a
  // Ravager charge smashes through buildings).
  moveUnit(u, dx, dy, ghost = u.ghost) {
    const r = this.collisionRadius(u.radius), g = !!ghost;
    if (dx === 0 && dy === 0) return false;
    if (this.circleBlocked(u.x, u.y, r, g)) {
      // Stuck inside something: walk out toward the nearest open ground at the requested speed, whatever the
      // requested direction (a kiting boss once backed itself deep into the map-edge rock, out of every reach).
      const p = this.nearestWalkable(u.x, u.y, u.radius, g), ox = p.x - u.x, oy = p.y - u.y, d = Math.hypot(ox, oy);
      if (d < 1) return true;
      const s = Math.min(d, Math.hypot(dx, dy)) / d;
      u.x = Phaser.Math.Clamp(u.x + ox * s, r, CONFIG.WORLD_W - r);
      u.y = Phaser.Math.Clamp(u.y + oy * s, r, CONFIG.WORLD_H - r);
      return false;
    }
    const steps = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) / 8));
    const sx = dx / steps, sy = dy / steps;
    let bumped = false;
    for (let i = 0; i < steps; i++) {
      let movedX = false, movedY = false;
      if (sx !== 0) {
        if (!this.circleBlocked(u.x + sx, u.y, r, g)) { u.x += sx; movedX = true; } else bumped = true;
      }
      if (sy !== 0) {
        if (!this.circleBlocked(u.x, u.y + sy, r, g)) { u.y += sy; movedY = true; } else bumped = true;
      }
      // Corner slide: a straight move blocked by a tile corner nudges sideways around it
      // (otherwise big units pushed against a lane/connector corner stay wedged forever).
      const xMain = Math.abs(sx) >= Math.abs(sy);
      if (xMain ? !movedX : !movedY) {
        const a = Math.max(Math.abs(sx), Math.abs(sy));
        const opts = xMain ? [[sx, a], [sx, -a]] : [[a, sy], [-a, sy]];
        let slid = false;
        for (const [mx, my] of opts) {
          if (!this.circleBlocked(u.x + mx, u.y + my, r, g)) { u.x += mx; u.y += my; slid = true; break; }
        }
        if (!slid && r > this.T / 2) this.sidestep(u, sx, sy, a, xMain, r, g);
      }
    }
    return bumped;
  }

  // A body wider than its route's tile (a boss) can overlap a corner by more than one nudge clears: move `a` px
  // sideways toward the nearest side, within its radius, from which the way ahead is open. The scan steps at least 1 px:
  // separation can push by a hair, and radius / hair tests freeze the game.
  sidestep(u, sx, sy, a, xMain, r, g) {
    const scan = Math.max(a, 1);
    const [fx, fy] = xMain ? [sx, 0] : [0, sy], [px, py] = xMain ? [0, 1] : [1, 0];   // the step ahead, the sideways axis
    for (let off = scan; off <= r; off += scan) for (const side of [1, -1]) {
      const o = off * side, n = a * side;
      if (this.circleBlocked(u.x + fx + px * o, u.y + fy + py * o, r, g)) continue;
      const nx = u.x + px * n, ny = u.y + py * n;
      if (!this.circleBlocked(nx, ny, r, g)) { u.x = nx; u.y = ny; return; }
    }
  }

  // Thick line of sight for a circle of radius r (steps farther in open ground where 3x3 tiles are clear).
  los(x0, y0, x1, y1, r = 0, ghost = false) {
    const dx = x1 - x0, dy = y1 - y0;
    const len = Math.hypot(dx, dy);
    if (len < 1) return true;
    const ux = dx / len, uy = dy / len;
    const rr = this.collisionRadius(r), T = this.T, W = this.W, H = this.H, open = this.layer(ghost).open;
    const canFast = rr > 0 && rr <= T * 0.5;
    let dist = 8;
    while (dist < len) {
      const x = x0 + ux * dist, y = y0 + uy * dist;
      const tx = Math.floor(x / T), ty = Math.floor(y / T);
      if (canFast && tx >= 0 && ty >= 0 && tx < W && ty < H && open[ty * W + tx] === 1) {
        dist += 24;
        continue;
      }
      if (rr > 0 ? this.circleBlocked(x, y, rr, ghost) : !this.isWalkable(tx, ty, ghost)) return false;
      dist += 8;
    }
    if (rr > 0 ? this.circleBlocked(x1, y1, rr, ghost) : !this.isWalkable(this.tileOf(x1), this.tileOf(y1), ghost)) return false;
    return true;
  }

  nearestWalkable(px, py, r = 10, ghost = false) {
    const cr = this.collisionRadius(r), pad = Math.min(cr, this.T / 2 - 1);
    let tx = this.tileOf(px), ty = this.tileOf(py);
    if (this.isWalkable(tx, ty, ghost) && !this.circleBlocked(px, py, cr, ghost)) return { x: px, y: py };
    let bestClear = null, bestClearD = Infinity, bestAny = null, bestAnyD = Infinity;
    for (let rad = 1; rad <= 12 && !bestClear; rad++) {
      for (let y = ty - rad; y <= ty + rad; y++) {
        for (let x = tx - rad; x <= tx + rad; x++) {
          if (Math.max(Math.abs(x - tx), Math.abs(y - ty)) !== rad) continue;
          if (!this.isWalkable(x, y, ghost)) continue;
          // closest point of that tile, inset by pad (capped below T/2 so min <= max always holds)
          const cx = Phaser.Math.Clamp(px, x * this.T + pad, x * this.T + this.T - pad);
          const cy = Phaser.Math.Clamp(py, y * this.T + pad, y * this.T + this.T - pad);
          const d = (cx - px) ** 2 + (cy - py) ** 2;
          if (d < bestAnyD) { bestAnyD = d; bestAny = { x: cx, y: cy }; }
          if (!this.circleBlocked(cx, cy, cr, ghost) && d < bestClearD) { bestClearD = d; bestClear = { x: cx, y: cy }; }
        }
      }
    }
    return bestClear || bestAny || { x: px, y: py };
  }

  // ---------------------------------------------------------- flow fields
  canStepDiag(x, y, dx, dy, ghost = false) {
    return this.isWalkable(x + dx, y, ghost) && this.isWalkable(x, y + dy, ghost);
  }

  // Dijkstra from seed tiles over walkable tiles; sand costs more than road so units keep to the lanes.
  // Hot (7 fields per building change): typed-array heap, the walk mask, neighbours unrolled in DIRS8 order.
  // `walk`: the mask to fill over (default the building-aware one).
  fillField(field, seeds, walk = this.walk) {
    field._gen = (field._gen || 0) + 1;
    const W = this.W, H = this.H, cost = this.cost, D = Math.SQRT2, heap = this.heap;
    const relax = (ni, d, c) => {
      const nd = d + c * cost[ni];
      if (nd < field[ni]) { field[ni] = nd; heap.push(ni, nd); }
    };
    heap.clear();
    field.fill(Infinity);
    for (const i of seeds) { if (!walk[i]) continue; field[i] = 0; heap.push(i, 0); }
    while (heap.size) {
      const i = heap.pop();
      const d = field[i];
      if (Math.fround(heap.lastPrio) > d) continue;   // stale entry: already settled at a lower distance
      const x = i % W, y = (i / W) | 0;
      const e = x + 1 < W && walk[i + 1] === 1, w = x > 0 && walk[i - 1] === 1;
      const s = y + 1 < H && walk[i + W] === 1, n = y > 0 && walk[i - W] === 1;
      if (e) relax(i + 1, d, 1);
      if (w) relax(i - 1, d, 1);
      if (s) relax(i + W, d, 1);
      if (n) relax(i - W, d, 1);
      if (s && e && walk[i + W + 1] === 1) relax(i + W + 1, d, D);   // diagonals: no corner cutting
      if (n && e && walk[i - W + 1] === 1) relax(i - W + 1, d, D);
      if (s && w && walk[i + W - 1] === 1) relax(i + W - 1, d, D);
      if (n && w && walk[i - W - 1] === 1) relax(i - W - 1, d, D);
    }
  }

  // A layer's fields over its own mask. `spawnFields`: whether to fill spawnDist (games use the ghost `free` one only).
  fillFields(L, spawnFields = true) {
    this.fillField(L.dist, this.keepGoals, L.walk);
    if (spawnFields) L.spawnDist.forEach((f, i) => this.fillField(f, [this.spawnTiles[i]], L.walk));
    L.outerDist.forEach((f, i) => this.fillField(f, [this.outerTiles[i]], L.walk));
  }

  // Refill the building-aware fields (the `free` ones never change); fillField bumps each field's generation,
  // which invalidates its flowNext memo on next use.
  computeFlowField() {
    this.fieldsDirty = false;
    this.fillFields(this.solid, this.solidSpawn);
  }

  // Next tile a unit at pixel (px,py) should walk to down `field` (default: toward the Keep), or null at the goal.
  flowNext(px, py, field = this.dist) {
    const x = this.tileOf(px), y = this.tileOf(py);
    if (!this.inBounds(x, y)) return null;
    const i = this.idx(x, y);
    if (field[i] === 0) return null;
    const ghost = this.freeFields.has(field);
    if (!this.isWalkable(x, y, ghost) || field[i] === Infinity) {
      // off the field (knocked into a building, cut-off pocket): head to the nearest walkable tile
      const p = this.nearestWalkable(px, py, 8, ghost);
      return { tx: this.tileOf(p.x), ty: this.tileOf(p.y) };
    }
    // From a walkable tile on the field the answer depends on the tile alone: memoised per field until the fields
    // are recomputed (-2 = not yet known, -1 = no lower neighbour).
    let memo = field._memo;
    if (!memo) memo = field._memo = new Int32Array(field.length).fill(-2);
    if (field._memoGen !== field._gen) { memo.fill(-2); field._memoGen = field._gen; }
    if (memo[i] === -2) memo[i] = this.lowestNeighbour(x, y, field, ghost);
    const b = memo[i];
    return b < 0 ? null : { tx: b % this.W, ty: (b / this.W) | 0 };
  }

  lowestNeighbour(x, y, field, ghost = false) {
    let best = -1, bestD = field[this.idx(x, y)];
    for (const [dx, dy] of DIRS8) {
      const nx = x + dx, ny = y + dy;
      if (!this.isWalkable(nx, ny, ghost)) continue;
      if (dx !== 0 && dy !== 0 && !this.canStepDiag(x, y, dx, dy, ghost)) continue;
      const d = field[this.idx(nx, ny)];
      if (d < bestD) { bestD = d; best = this.idx(nx, ny); }
    }
    return best;
  }

  // Each lane's distance (px) from (x, y) to its route: spawn → outer tower → Keep, ignoring buildings. Lanes that have
  // merged near the Keep are equally far.
  laneDistances(x, y) {
    if (!this.laneRoutes) this.laneRoutes = CONFIG.map.spawns.map((s, lane) => {
      const u = { x: CONFIG.px(s.x), y: CONFIG.px(s.y), lane, ghost: true, viaOuter: true }, pts = [[u.x, u.y]];
      for (let n; pts.length < this.W * this.H && (n = this.laneNext(u, this.freeDist));) {
        u.x = CONFIG.px(n.tx + 0.5); u.y = CONFIG.px(n.ty + 0.5);
        pts.push([u.x, u.y]);
      }
      return pts;
    });
    return this.laneRoutes.map(pts => {
      let d2 = Infinity;
      for (const [px, py] of pts) d2 = Math.min(d2, (x - px) ** 2 + (y - py) ** 2);
      return Math.sqrt(d2);
    });
  }

  // Lane route: walk to the lane's outer tower first (so each lane keeps to its own road), then down `field`.
  // unit.viaOuter is cleared once it is reached.
  laneNext(unit, field) {
    if (unit.viaOuter) {
      const outer = this.layer(unit.ghost).outerDist[unit.lane];
      const d = this.flowDistAt(unit.x, unit.y, outer);
      if (d > 3 && d !== Infinity) return this.flowNext(unit.x, unit.y, outer);
      // reached the outer tower, or the lane's outer tower route is cut off: head for the Keep instead of standing at spawn
      unit.viaOuter = false;
    }
    return this.flowNext(unit.x, unit.y, field);
  }

  flowDistAt(px, py, field = this.dist) {
    const x = this.tileOf(px), y = this.tileOf(py);
    if (!this.inBounds(x, y)) return Infinity;
    return field[this.idx(x, y)];
  }

  // ---------------------------------------------------------- A*
  findPath(sx, sy, ex, ey, r = 12, ghost = false) {
    const W = this.W;
    let stx = this.tileOf(sx), sty = this.tileOf(sy);
    const goal = this.nearestWalkable(ex, ey, r, ghost);
    const gtx = this.tileOf(goal.x), gty = this.tileOf(goal.y);
    if (!this.isWalkable(stx, sty, ghost)) {
      const s = this.nearestWalkable(sx, sy, r, ghost);
      stx = this.tileOf(s.x); sty = this.tileOf(s.y);
    }
    const start = this.idx(stx, sty), end = this.idx(gtx, gty);
    if (start === end) return [goal];
    const g = this.gScore, gs = this.gStamp, came = this.cameFrom, closed = this.closed;
    const stamp = ++this.astarStamp;
    if (stamp === 0) { gs.fill(0); closed.fill(0); this.astarStamp = 1; }
    const st = this.astarStamp;
    const h = (x, y) => {
      const dx = Math.abs(x - gtx), dy = Math.abs(y - gty);
      return (dx + dy) + (Math.SQRT2 - 2) * Math.min(dx, dy);
    };
    const heap = this.pathHeap;
    heap.clear();
    g[start] = 0; gs[start] = st; came[start] = -1; heap.push(start, h(stx, sty));
    let found = false, iter = 0;
    while (heap.size && iter++ < 12000) {
      const i = heap.pop();
      if (closed[i] === st) continue;
      if (i === end) { found = true; break; }
      closed[i] = st;
      const x = i % W, y = (i / W) | 0;
      for (const [dx, dy, c] of DIRS8) {
        const nx = x + dx, ny = y + dy;
        if (!this.isWalkable(nx, ny, ghost)) continue;
        if (dx !== 0 && dy !== 0 && !this.canStepDiag(x, y, dx, dy, ghost)) continue;
        const ni = this.idx(nx, ny);
        if (closed[ni] === st) continue;
        const ng = g[i] + c;
        if (gs[ni] !== st || ng < g[ni]) { g[ni] = ng; gs[ni] = st; came[ni] = i; heap.push(ni, ng + h(nx, ny)); }
      }
    }
    if (!found) return null;
    const tilesPath = [];
    for (let i = end; i !== -1 && i !== start; i = came[i]) tilesPath.push(i);
    tilesPath.reverse();
    const pts = tilesPath.map(i => ({ x: (i % W) * this.T + this.T / 2, y: ((i / W) | 0) * this.T + this.T / 2 }));
    pts[pts.length - 1] = goal;
    // string pulling (O(L) forward step, checking the final goal first)
    const out = [];
    let cx = sx, cy = sy, k = 0;
    while (k < pts.length) {
      let far = k;
      if (k < pts.length - 1 && this.los(cx, cy, pts[pts.length - 1].x, pts[pts.length - 1].y, r, ghost)) {
        far = pts.length - 1;
      } else {
        while (far + 1 < pts.length && this.los(cx, cy, pts[far + 1].x, pts[far + 1].y, r, ghost)) far++;
      }
      out.push(pts[far]);
      cx = pts[far].x; cy = pts[far].y;
      k = far + 1;
    }
    return out;
  }
}
