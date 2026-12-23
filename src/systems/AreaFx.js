// How areas and skills look on the ground, shared by the local game and the online puppets (NetWorld).
// What hurts the players is red. What a hero does wears that hero's colour (CONFIG.view.area.heroes) and the rest of the
// players' side is blue. An area is a faint fill with a thin edge, so the units standing in it stay readable.

const Area = {
  // The shades { ally, allyMid, allyCore, num } of whoever's doing an effect is (`owner`: Feel.owner's ids).
  tones(owner = Feel.owner) {
    const V = CONFIG.view.area, h = owner && Feel.scene ? Feel.scene.heroes.find(h => h.id === owner) : null;
    return (h && V.heroes[h.heroKey]) || V;
  },
  get ally() { return this.tones().ally; },
  get enemy() { return CONFIG.view.area.enemy; },
  color(foe) { return foe ? this.enemy : this.ally; },

  // `prog` (0..1, a pending blow) closes a thin ring outward and firms up the edge as the blow gets near.
  circle(g, foe, x, y, r, { prog = null, fade = 1 } = {}) {
    const V = CONFIG.view.area, c = this.color(foe), k = prog || 0;
    g.fillStyle(c, (V.fill + V.fillGrow * k) * fade); g.fillCircle(x, y, r);
    g.lineStyle(V.line, c, (V.edge + V.edgeGrow * k) * fade); g.strokeCircle(x, y, r);
    if (prog != null) { g.lineStyle(V.line, c, V.edge * fade); g.strokeCircle(x, y, r * k); }
  },

  // A pending beam or lane from (x, y) along `a`; a line crosses it as the blow gets near.
  beam(g, foe, x, y, a, len, width, { prog = 0, fade = 1 } = {}) {
    const V = CONFIG.view.area, col = this.color(foe), c = Math.cos(a), s = Math.sin(a), w = width / 2;
    const p = (d, side) => ({ x: x + c * d - s * w * side, y: y + s * d + c * w * side });
    const a1 = p(0, 1), b1 = p(len, 1), a2 = p(0, -1), b2 = p(len, -1), m1 = p(len * prog, 1), m2 = p(len * prog, -1);
    g.fillStyle(col, (V.fill + V.fillGrow * prog) * fade); g.fillPoints([a1, b1, b2, a2], true);
    g.lineStyle(V.line, col, (V.edge + V.edgeGrow * prog) * fade);
    g.lineBetween(a1.x, a1.y, b1.x, b1.y); g.lineBetween(a2.x, a2.y, b2.x, b2.y);
    g.lineBetween(m1.x, m1.y, m2.x, m2.y);
  },

  // The arc `arc` around `a` that a beam of length `len` is about to sweep, shaded from radius `rIn`.
  sweep(g, foe, x, y, a, arc, rIn, len, prog) {
    const V = CONFIG.view.area;
    drawArcWedge(g, x, y, a, arc, rIn, len * V.sweepR, this.color(foe), V.sweepFill + V.sweepGrow * prog);
  },

  // A beam that is burning right now: a soft glow and a jagged hot core, stronger than any warning.
  ray(g, foe, x, y, a, len, width, time) {
    const V = CONFIG.view.area, col = this.color(foe), c = Math.cos(a), s = Math.sin(a), n = Math.max(4, Math.round(len / V.rayStep));
    const strip = (half, wobble, color, alpha) => {
      const up = [], down = [];
      for (let i = 0; i <= n; i++) {
        const d = len * i / n, w = half * Math.min(1, 0.35 + i * 0.5) * (1 + wobble * Math.sin(time * 26 + i * 2.1));
        up.push({ x: x + c * d - s * w, y: y + s * d + c * w });
        down.unshift({ x: x + c * d + s * w, y: y + s * d - c * w });
      }
      g.fillStyle(color, alpha); g.fillPoints([...up, ...down], true);
    };
    strip(width * 0.5, 0.06, col, V.rayGlow);
    strip(width * 0.26, 0.22, col, V.rayBody);
    strip(width * 0.1, 0.35, 0xffffff, V.rayCore);
  },

  // A blow over the whole disc except the sheltered pockets, blue (`safes`: [{ x, y, r }]).
  safeZones(g, x, y, r, prog, safes) {
    this.circle(g, true, x, y, r, { prog });
    for (const s of safes) this.shelter(g, s.x, s.y, s.r, prog);
  },

  shelter(g, x, y, r, prog) {
    const V = CONFIG.view.area;
    g.fillStyle(V.ally, V.safeFill); g.fillCircle(x, y, r);
    g.lineStyle(V.line + 1, V.ally, V.safeEdge); g.strokeCircle(x, y, r);
    const d = r * (0.5 + 0.12 * Math.sin(prog * 30));   // four marks pointing in
    for (let i = 0; i < 4; i++) {
      const a = Math.PI / 4 + i * Math.PI / 2, c = Math.cos(a), s = Math.sin(a), q = 7;
      g.fillStyle(V.ally, V.safeEdge);
      g.fillTriangle(x + c * d, y + s * d, x + c * (d + q) - s * q, y + s * (d + q) + c * q, x + c * (d + q) + s * q, y + s * (d + q) - c * q);
    }
  },
};

// Lingering effects by look. A zone `z` is { x, y, r } or a segment { x1, y1, x2, y2, thick }; `foe` picks its side's
// colour, `t` is the game's clock and `fade` its last moments (1 → 0). `stand` looks rise off the ground, so they sort
// with the units instead of lying under them.
const ZoneFx = {
  hash(i, k = 0) { const v = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return v - Math.floor(v); },

  // The i-th of a zone's particles: its phase (0..1), and a spot in the disc that changes every cycle.
  mote(z, i, t, rate) {
    const u = t * rate + this.hash(i), n = Math.floor(u), a = this.hash(i, n + 1) * Math.PI * 2, d = Math.sqrt(this.hash(i, n + 2)) * z.r * 0.9;
    return { p: u - n, x: z.x + Math.cos(a) * d, y: z.y + Math.sin(a) * d };
  },
  count(z, S) { return Math.max(S.min, Math.min(S.max, Math.round(z.r / S.per))); },

  // A zone's opacity by who made it (Feel.owner's ids): a teammate's or tower's stays low.
  opacity(owner) { return Feel.low(owner) ? CONFIG.feel.allyFx : 1; },

  depth(z) { return this.looks[z.look].stand ? CONFIG.depthY(z.y == null ? Math.max(z.y1, z.y2) : z.y) : CONFIG.view.area.depth; },
  // `owner` (as in Feel.owner) picks its colour.
  draw(g, z, t, fade = 1, owner = null) { Feel.as(owner, () => this.looks[z.look].draw(g, z, t, fade, !!z.foe, CONFIG.view.zones[z.look])); },

  // One frame of a local zone on its own Graphics (`z.g`, null without a screen), made by `owner` (as in Feel.owner). It fades
  // over its last moments when it has a time left (`z.left`).
  paint(z, t, owner = null) {
    if (!z.g) return;
    const fade = z.left == null ? 1 : Math.max(0, Math.min(1, z.left / CONFIG.view.area.fadeTime));
    z.g.clear().setDepth(this.depth(z));
    this.draw(z.g, z, t, fade * this.opacity(owner), owner);
  },

  // draw(g, zone, clock, fade, foe, S): S is the look's CONFIG.view.zones entry.
  looks: {
    // Burning ground (Bombardeio Orbital, Mina Terrestre, napalm; boss craters and trails).
    embers: { draw(g, z, t, fade, foe, S) {
      Area.circle(g, foe, z.x, z.y, z.r, { fade });
      const V = CONFIG.view.area, c = Area.color(foe), hot = foe ? V.enemyCore : Area.tones().allyCore, w = S.half;
      for (let i = 0, n = ZoneFx.count(z, S); i < n; i++) {
        const m = ZoneFx.mote(z, i, t, S.rate), k = Math.sin(m.p * Math.PI), h = S.height * k, lean = Math.sin(t * S.sway + i) * S.lean;
        g.fillStyle(c, S.alpha * k * fade); g.fillTriangle(m.x - w, m.y, m.x + w, m.y, m.x + lean, m.y - h);
        g.fillStyle(hot, S.coreAlpha * k * fade); g.fillTriangle(m.x - w * S.core, m.y, m.x + w * S.core, m.y, m.x + lean * S.core, m.y - h * S.core);
      }
    } },

    // A spill with bubbles rising (Vazamento Tóxico; boss puddles).
    puddle: { draw(g, z, t, fade, foe, S) {
      const V = CONFIG.view.area, c = Area.color(foe), pts = [];
      for (let i = 0; i < S.points; i++) {
        const a = i / S.points * Math.PI * 2, r = z.r * (1 - S.wobble + S.wobble * Math.sin(a * 5 + t * 1.6) * Math.cos(a * 3 - t));
        pts.push({ x: z.x + Math.cos(a) * r, y: z.y + Math.sin(a) * r });
      }
      g.fillStyle(c, V.fill * S.fillMul * fade); g.fillPoints(pts, true);
      g.lineStyle(V.line, c, V.edge * fade); g.strokePoints(pts, true);
      for (let i = 0, n = ZoneFx.count(z, S); i < n; i++) {
        const m = ZoneFx.mote(z, i, t, S.rate), r = S.size + S.grow * m.p, pop = m.p > S.pop;
        g.lineStyle(S.line, pop ? 0xffffff : c, (pop ? S.popAlpha : S.alpha) * fade); g.strokeCircle(m.x, m.y - S.rise * m.p, pop ? r * S.popMul : r);
      }
    } },

    // The mermaid's pull: arms winding inward.
    vortex: { draw(g, z, t, fade, foe, S) {
      Area.circle(g, foe, z.x, z.y, z.r, { fade });
      g.lineStyle(S.line, Area.color(foe), S.alpha * fade);
      for (let i = 0; i < S.arms; i++) {
        g.beginPath();
        for (let k = 0; k <= S.steps; k++) {
          const f = k / S.steps, a = i * Math.PI * 2 / S.arms + t * S.spin + f * S.wind, d = z.r * (0.95 - 0.85 * f);
          if (k) g.lineTo(z.x + Math.cos(a) * d, z.y + Math.sin(a) * d); else g.moveTo(z.x + Math.cos(a) * d, z.y + Math.sin(a) * d);
        }
        g.strokePath();
      }
    } },

    // Fragmentation shells falling out of the sky, each with its own splash.
    rain: { stand: true, draw(g, z, t, fade, foe, S) {
      Area.circle(g, foe, z.x, z.y, z.r, { fade });
      const c = Area.color(foe);
      for (let i = 0, n = ZoneFx.count(z, S); i < n; i++) {
        const m = ZoneFx.mote(z, i, t, S.rate);
        if (m.p < S.land) {
          const up = 1 - m.p / S.land, x = m.x + S.from[0] * up, y = m.y - S.from[1] * up;
          g.lineStyle(3, c, S.tailAlpha * fade); g.lineBetween(x, y, x + S.tail[0], y - S.tail[1]);
          g.lineStyle(2, 0xffffff, S.tipAlpha * fade); g.lineBetween(x, y, x + S.tip[0], y - S.tip[1]);
        } else {
          const k = (m.p - S.land) / (1 - S.land), w = S.splash + S.splashGrow * k;
          g.lineStyle(2, 0xffffff, S.splashAlpha * (1 - k) * fade); g.strokeEllipse(m.x, m.y, w, w * CONFIG.view.squash);
        }
      }
    } },

    // Plasma curtain between two emitters.
    wall: { stand: true, draw(g, z, t, fade, foe, S) {
      const V = CONFIG.view.area, c = Area.color(foe), H = S.height, n = Math.max(6, Math.round(Math.hypot(z.x2 - z.x1, z.y2 - z.y1) / S.step));
      const at = (k, h) => ({ x: z.x1 + (z.x2 - z.x1) * k, y: z.y1 + (z.y2 - z.y1) * k - h }), top = [];
      g.lineStyle(z.thick, c, V.fill * S.fillMul * fade); g.lineBetween(z.x1, z.y1, z.x2, z.y2);
      for (let i = 0; i <= n; i++) top.push(at(i / n, H + S.wave * Math.sin(t * S.waveSpeed + i * 1.3)));
      g.fillStyle(c, S.alpha * fade); g.fillPoints([...top, at(1, 0), at(0, 0)], true);
      g.lineStyle(2, 0xffffff, S.topAlpha * fade); g.strokePoints(top, false);
      g.lineStyle(2, c, S.baseAlpha * fade); g.lineBetween(z.x1, z.y1, z.x2, z.y2);
      for (let i = 0; i < n; i++) {   // charge climbing the curtain
        const p = (t * S.sparkRate + ZoneFx.hash(i)) % 1, a = at((i + 0.5) / n, H * p), b = at((i + 0.5) / n, Math.min(H, H * p + S.spark));
        g.lineStyle(2, 0xffffff, S.sparkAlpha * (1 - p) * fade); g.lineBetween(a.x, a.y, b.x, b.y);
      }
      for (const [x, y] of [[z.x1, z.y1], [z.x2, z.y2]]) {
        g.fillStyle(V.casing, fade); g.fillRect(x - 5, y - H - 4, 10, H + 8);
        g.fillStyle(c, fade); g.fillRect(x - 3, y - H, 6, H - 4);
        g.fillStyle(0xffffff, fade); g.fillRect(x - 3, y - H - 4, 6, 4);
      }
    } },

    // Vanguard trail: chevrons running the way of the dash.
    trail: { draw(g, z, t, fade, foe, S) {
      const dx = z.x2 - z.x1, dy = z.y2 - z.y1, len = Math.hypot(dx, dy) || 1, ux = dx / len, uy = dy / len, w = z.thick * S.width;
      for (let d = (t * S.speed) % S.gap; d < len; d += S.gap) {
        const x = z.x1 + ux * d, y = z.y1 + uy * d;
        g.lineStyle(S.line, Area.color(foe), S.alpha * Math.sin(d / len * Math.PI) * fade);
        g.beginPath(); g.moveTo(x - ux * w - uy * w, y - uy * w + ux * w); g.lineTo(x, y); g.lineTo(x - ux * w + uy * w, y - uy * w - ux * w); g.strokePath();
      }
    } },

    banner: { stand: true, draw(g, z, t, fade, foe, S) {
      Area.circle(g, foe, z.x, z.y, z.r, { fade });
      const c = Area.color(foe), top = z.y - S.height, f = (k) => Math.sin(t * S.waveSpeed - k * 3) * S.wave * k;
      drawShadow(g, z.x, z.y, 20, 9);
      g.fillStyle(CONFIG.view.area.casing, fade); g.fillRect(z.x - 2, top, 4, S.height); g.fillRect(z.x - 7, z.y - 4, 14, 5);
      g.fillStyle(c, fade);
      g.fillPoints([{ x: z.x + 2, y: top + 2 }, { x: z.x + 19, y: top + 3 + f(0.5) }, { x: z.x + 36, y: top + 2 + f(1) },
        { x: z.x + 29, y: top + 12 + f(1) }, { x: z.x + 36, y: top + 22 + f(1) }, { x: z.x + 19, y: top + 23 + f(0.5) }, { x: z.x + 2, y: top + 22 }], true);
      g.fillStyle(0xffffff, 0.9 * fade); g.fillRect(z.x + 9, top + 10 + f(0.4), 9, 4);
    } },

    // A landed mine; `off` while it arms.
    mine: { draw(g, z, t, fade, foe, S) {
      const on = !z.off && Math.sin(t * S.blink) > -0.2;
      drawShadow(g, z.x, z.y + 2, 26, 14);
      g.fillStyle(CONFIG.view.area.casing, 1); g.fillEllipse(z.x, z.y, 24, 15);
      g.fillStyle(0x475569, 1); g.fillEllipse(z.x, z.y - 4, 18, 11);
      for (const [x, y] of [[-12, 0], [12, 0], [0, 7], [0, -8]]) { g.fillStyle(0x94a3b8, 1); g.fillRect(z.x + x - 2, z.y + y - 2, 4, 4); }
      g.fillStyle(on ? Area.color(foe) : 0x0f172a, 1); g.fillCircle(z.x, z.y - 5, 3.5);
      if (on) { g.fillStyle(Area.color(foe), S.glow); g.fillCircle(z.x, z.y - 5, 8); }
    } },

    // Ion cloud hanging over its spot.
    cloud: { stand: true, draw(g, z, t, fade, foe, S) {
      const y = z.y - S.height + Math.sin(t * 2) * S.bob, flash = Math.sin(t * S.flashSpeed) > S.flashAt;
      drawShadow(g, z.x, z.y, 58, 24);
      for (const [dx, dy, w, h] of [[-20, 4, 38, 22], [20, 4, 40, 24], [0, -6, 46, 32], [0, 6, 62, 20]]) {
        g.fillStyle(flash ? S.lit : S.dark, S.alpha * fade); g.fillEllipse(z.x + dx, y + dy, w, h);
      }
      g.fillStyle(Area.color(foe), (flash ? S.flashGlow : S.glow) * fade); g.fillEllipse(z.x, y + 9, 44, 8);
    } },
  },
};
