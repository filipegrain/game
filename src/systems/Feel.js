// Game feel: settings, sound, shapes, particles, damage numbers, shake, hitstop, rings, trails.

const Settings = {
  data: { shake: true, mute: false, autoSkip: false, maxBuild: false },
  load() {
    try { Object.assign(this.data, JSON.parse(localStorage.getItem('cd_settings') || '{}')); } catch (e) { /* ignore */ }
  },
  save() { try { localStorage.setItem('cd_settings', JSON.stringify(this.data)); } catch (e) { /* ignore */ } },
  toggle(key) { this.data[key] = !this.data[key]; this.save(); return this.data[key]; },
};
Settings.load();

// ------------------------------------------------------------------ SOUND (WebAudio synth)
const Sfx = {
  ctx: null,
  master: null,
  last: {},
  ensure() {
    if (this.ctx) return true;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.35;
      this.master.connect(this.ctx.destination);
    } catch (e) { return false; }
    return true;
  },
  resume() { if (this.ensure() && this.ctx.state === 'suspended') this.ctx.resume(); },
  tone(freq, dur, type = 'square', vol = 0.3, slideTo = null, delay = 0) {
    const ctx = this.ctx, t = ctx.currentTime + delay;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g); g.connect(this.master);
    o.start(t); o.stop(t + dur + 0.02);
  },
  noise(dur, vol = 0.3, filterFreq = 1200, delay = 0) {
    const ctx = this.ctx, t = ctx.currentTime + delay;
    if (!this.noiseBuf) {
      const len = ctx.sampleRate * 1;
      this.noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    }
    const src = ctx.createBufferSource(); src.buffer = this.noiseBuf;
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = filterFreq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(f); f.connect(g); g.connect(this.master);
    src.start(t); src.stop(t + dur + 0.02);
  },
  suppressed: false,     // true while the balance simulation runs
  play(name) {
    if (this.suppressed || Settings.data.mute || !this.ensure()) return;
    if (this.ctx.state === 'suspended') return;
    const now = performance.now();
    const minGap = { hit: 45, shoot: 60, enemyHit: 70, slash: 60, gold: 60, arrow: 70, death: 50, meteor: 40 }[name] || 0;
    if (this.last[name] && now - this.last[name] < minGap) return;
    this.last[name] = now;
    switch (name) {
      case 'click': this.tone(660, 0.05, 'square', 0.12); break;
      case 'move': this.tone(520, 0.04, 'sine', 0.08); break;
      case 'hit': this.tone(180, 0.08, 'square', 0.18, 90); this.noise(0.05, 0.12, 2500); break;
      case 'enemyHit': this.tone(140, 0.07, 'sawtooth', 0.12, 70); break;
      case 'shoot': this.tone(900, 0.06, 'triangle', 0.1, 500); break;
      case 'arrow': this.noise(0.05, 0.08, 4000); break;
      case 'cannon': this.noise(0.25, 0.3, 500); this.tone(90, 0.2, 'sine', 0.3, 40); break;
      case 'slash': this.noise(0.16, 0.3, 4200); this.tone(620, 0.14, 'sawtooth', 0.13, 110); this.tone(95, 0.16, 'sine', 0.32, 42); break;
      case 'swoosh': this.noise(0.14, 0.22, 3000); this.tone(300, 0.12, 'sine', 0.08, 900); break;
      case 'dash': this.noise(0.2, 0.25, 1800); this.tone(200, 0.18, 'sawtooth', 0.12, 600); break;
      case 'thump': this.tone(70, 0.35, 'sine', 0.5, 35); this.noise(0.3, 0.35, 400); break;
      case 'explode': this.noise(0.3, 0.3, 900); this.tone(110, 0.25, 'sine', 0.25, 40); break;
      case 'meteor': this.noise(0.35, 0.32, 700); this.tone(80, 0.3, 'sine', 0.3, 30); break;
      case 'frost': this.tone(1400, 0.25, 'sine', 0.12, 600); this.noise(0.2, 0.1, 6000); break;
      case 'lightning': this.noise(0.16, 0.24, 5000); this.tone(920, 0.14, 'sawtooth', 0.16, 220); break;
      case 'shield': this.tone(360, 0.2, 'sine', 0.18, 620); this.tone(540, 0.18, 'triangle', 0.1, 780, 0.04); break;
      case 'blink': this.tone(400, 0.15, 'sine', 0.15, 1600); break;
      case 'cry': this.tone(220, 0.3, 'sawtooth', 0.2, 160); this.tone(330, 0.3, 'square', 0.08, 240); break;
      case 'death': this.tone(240, 0.12, 'square', 0.1, 60); break;
      case 'gold': this.tone(1200, 0.05, 'square', 0.07); this.tone(1600, 0.06, 'square', 0.07, null, 0.05); break;
      case 'levelup': [523, 659, 784, 1046].forEach((f, i) => this.tone(f, 0.15, 'square', 0.12, null, i * 0.07)); break;
      case 'build': this.tone(300, 0.08, 'square', 0.15); this.tone(450, 0.08, 'square', 0.12, null, 0.06); break;
      case 'error': this.tone(140, 0.12, 'square', 0.15); break;
      case 'wave': this.tone(196, 0.4, 'sawtooth', 0.15); this.tone(147, 0.5, 'sawtooth', 0.15, null, 0.25); break;
      case 'keepHit': this.tone(90, 0.15, 'square', 0.2, 60); break;
      case 'buy': this.tone(880, 0.06, 'square', 0.1); this.tone(1320, 0.08, 'square', 0.1, null, 0.06); break;
      case 'ready': this.tone(1000, 0.05, 'sine', 0.06); break;
      case 'heroDeath':
        this.noise(0.55, 0.4, 700);
        this.tone(95, 0.45, 'sine', 0.35, 28);
        this.tone(300, 0.6, 'sawtooth', 0.16, 48, 0.04);
        break;
      case 'boss': this.tone(60, 0.8, 'sawtooth', 0.3, 40); this.noise(0.6, 0.2, 300); break;
    }
  },
};

// ------------------------------------------------------------------ SHAPES
function drawShape(g, shape, r, color, opts = {}) {
  const alpha = opts.alpha == null ? 1 : opts.alpha;
  g.fillStyle(color, alpha);
  if (opts.line) g.lineStyle(opts.line, opts.lineColor == null ? 0x000000 : opts.lineColor, opts.lineAlpha == null ? 0.6 : opts.lineAlpha);
  const pts = shapePoints(shape, r);
  if (!pts) {
    g.fillCircle(0, 0, r);
    if (opts.line) g.strokeCircle(0, 0, r);
  } else {
    g.fillPoints(pts, true);
    if (opts.line) g.strokePoints(pts, true);
  }
}

// ------------------------------------------------------------------ 2.5D BODIES (CONFIG.view)
function shade(c, k) { return ((((c >> 16) & 255) * k) << 16) | ((((c >> 8) & 255) * k) << 8) | ((c & 255) * k); }

// Height of a unit body's top face above its feet.
function bodyHeight(r) { return r * (CONFIG.view.unitLift + CONFIG.view.unitThick); }

// Screen y of a raised thing's visible body (`height` above its ground point) and just above its top
// (hp bars, damage numbers, status marks). Works for units, structures and projectiles.
function bodyY(o) { return o.y - o.height; }
function headY(o) { return o.y - o.height - o.radius; }

// Distance from point (px, py) to segment a-b.
function segDist(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
  const t = l2 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2)) : 0;
  return Math.hypot(px - (ax + dx * t), py - (ay + dy * t));
}

// Cursor picking: distance from (px, py) to a unit's drawn body (feet to raised top), minus its radius.
function bodyPickDist(o, px, py) { return segDist(px, py, o.x, o.y, o.x, bodyY(o)) - o.radius; }

// Ground shadow: an ellipse w × h centred on (x, y).
function drawShadow(g, x, y, w, h) { g.fillStyle(0x000000, CONFIG.view.shadowAlpha); g.fillEllipse(x, y, w, h); }

// A box's south face: w wide from left edge x, from ground y up H px, outlined.
function drawFace(g, x, groundY, w, H, color, lineW, lineColor) {
  g.fillStyle(color, 1); g.fillRect(x, groundY - H, w, H);
  g.lineStyle(lineW, lineColor, 1); g.strokeRect(x, groundY - H, w, H);
}

// Runs drawTop() with the canvas raised H px: a structure's top face, drawn in its ground-plane layout.
function drawRaisedTop(g, H, drawTop) { g.save(); g.translateCanvas(0, -H); drawTop(); g.restore(); }

// A unit body standing at (0,0): ground shadow, `shape` extruded from unitLift to the top (darker side), then the top
// face turned to `rot` and squashed. drawTop(g) draws the top face in the shape's own frame (drawShape, emblems).
function drawBody(g, shape, r, color, rot, drawTop) {
  if (!Feel.enabled) return;   // balance sim: nothing is seen
  const V = CONFIG.view, sq = V.squash, lo = r * V.unitLift, hi = bodyHeight(r);
  drawShadow(g, 0, 0, r * 2.3, r * 2.3 * sq);
  g.fillStyle(shade(color, V.sideShade), 1);
  const pts = shapePoints(shape, r);
  if (!pts) { g.fillEllipse(0, -lo, r * 2, r * 2 * sq); g.fillRect(-r, -hi, r * 2, hi - lo); }
  else {
    const c = Math.cos(rot), s = Math.sin(rot);
    const p = pts.map(q => ({ x: q.x * c - q.y * s, y: (q.x * s + q.y * c) * sq }));
    p.forEach((a, i) => {   // one quad per edge: their union with the top face is the extruded silhouette
      const b = p[(i + 1) % p.length];
      g.fillPoints([{ x: a.x, y: a.y - lo }, { x: b.x, y: b.y - lo }, { x: b.x, y: b.y - hi }, { x: a.x, y: a.y - hi }], true);
    });
  }
  g.save(); g.translateCanvas(0, -hi); g.scaleCanvas(1, sq); g.rotateCanvas(rot);
  drawTop(g);
  g.restore();
}

function shapePoints(shape, r) {
  switch (shape) {
    case 'triangle': return [{ x: r * 1.15, y: 0 }, { x: -r * 0.8, y: r * 0.95 }, { x: -r * 0.8, y: -r * 0.95 }];
    case 'square': return [{ x: -r, y: -r }, { x: r, y: -r }, { x: r, y: r }, { x: -r, y: r }];
    case 'diamond': return [{ x: r * 1.2, y: 0 }, { x: 0, y: r }, { x: -r * 1.2, y: 0 }, { x: 0, y: -r }];
    case 'hexagon': {
      const p = [];
      for (let i = 0; i < 6; i++) { const a = Math.PI / 3 * i; p.push({ x: Math.cos(a) * r, y: Math.sin(a) * r }); }
      return p;
    }
    default: return null;
  }
}

// ------------------------------------------------------------------ FEEL (per GameScene)
const Feel = {
  scene: null,
  enabled: true,      // false while the balance simulation runs: no particles, numbers, shake or hitstop
  emitters: {},
  numbers: [],
  init(scene) {
    this.scene = scene;
    this.emitters = {};
    this.numbers = [];
    this.shaken = { power: 0, until: 0 };
    if (!this.enabled || scene.headless) return;   // sim/server: no damage-number pool or particle texture
    if (!scene.textures.exists('px')) {
      const g = scene.make.graphics({ x: 0, y: 0, add: false });
      g.fillStyle(0xffffff, 1); g.fillRect(0, 0, 6, 6);
      g.generateTexture('px', 6, 6); g.destroy();
    }
    for (let i = 0; i < CONFIG.feel.damageNumberPool; i++) {
      const t = scene.add.text(0, 0, '', { fontFamily: 'Arial Black, Arial', fontSize: '14px', color: '#ffffff', stroke: '#000000', strokeThickness: 3 })
        .setOrigin(0.5).setDepth(60).setVisible(false);
      t.busy = false;
      this.numbers.push(t);
    }
  },

  emitter(color) {
    if (!this.emitters[color]) {
      const e = this.scene.add.particles(0, 0, 'px', {
        speed: { min: 60, max: 260 }, angle: { min: 0, max: 360 }, lifespan: { min: 250, max: 520 },
        scale: { start: 1, end: 0 }, alpha: { start: 1, end: 0.2 }, tint: color, emitting: false,
      });
      e.setDepth(40);
      this.emitters[color] = e;
    }
    return this.emitters[color];
  },

  burst(x, y, color, count = 10) {
    if (!this.enabled) return;
    if (!this.scene) return;
    this.emitter(color).explode(count, x, y);
  },

  damageNumber(x, y, amount, opts = {}) {
    if (!this.enabled) return;
    const t = this.numbers.find(n => !n.busy);
    if (!t) return;
    t.busy = true;
    const crit = !!opts.crit;
    t.setText(crit ? amount + '!' : String(amount));
    t.setFontSize(crit ? 22 : (opts.small ? 12 : 15));
    t.setColor(opts.color || (crit ? '#ffd23f' : '#ffffff'));
    t.setPosition(x + Phaser.Math.Between(-8, 8), y).setVisible(true).setAlpha(1).setScale(crit ? 1.4 : 1);
    this.scene.tweens.add({
      targets: t, y: y - (crit ? 46 : 32), alpha: 0, scale: 1, duration: crit ? 800 : 600, ease: 'Cubic.easeOut',
      onComplete: () => { t.setVisible(false); t.busy = false; },
    });
  },

  floatText(x, y, text, color = '#ffffff', size = 16, dur = 900) {
    if (!this.enabled) return;
    const t = this.scene.add.text(x, y, text, { fontFamily: 'Arial Black, Arial', fontSize: size + 'px', color, stroke: '#000', strokeThickness: 4 })
      .setOrigin(0.5).setDepth(62);
    this.scene.tweens.add({ targets: t, y: y - 40, alpha: 0, duration: dur, ease: 'Cubic.easeOut', onComplete: () => t.destroy() });
  },

  // Every camera shake. `intensity` is a share of the view's width; CONFIG.feel.shake softens and caps it, and it dies away
  // over its duration. A shake holds the next ones back until `rest` s after its end, unless they are clearly stronger, so a
  // horde's hits don't add up to one long tremor.
  shake(intensity = 0.005, duration = 120) {
    if (!this.enabled) return;
    if (!Settings.data.shake || !this.scene) return;
    const S = CONFIG.feel.shake, cam = this.scene.cameras.main, now = this.scene.time.now;
    const power = Math.min(S.max, intensity * S.mul), ms = duration * S.time;
    if (power <= 0 || (now < this.shaken.until && power < this.shaken.power * S.override)) return;
    this.shaken = { power, until: now + ms + S.rest * 1000 };
    // Phaser scales the offset by the camera's zoom twice (render scale included): undo it, so a shake looks the same at any
    // zoom and resolution.
    const k = power / (cam.zoom * cam.zoom);
    cam.shake(ms, k, true, (c, progress) => c.shakeEffect.intensity.set(k * (1 - progress)));
  },

  hitstop(seconds) {
    if (!this.enabled) return;
    if (!this.scene) return;
    this.scene.hitstop = Math.max(this.scene.hitstop || 0, seconds);
  },

  ring(x, y, radius, color, opts = {}) {
    if (!this.enabled) return;
    const g = this.scene.add.graphics().setDepth(opts.depth || 35);
    g.setPosition(x, y);
    const dur = opts.duration || 350;
    const from = opts.from == null ? radius * 0.3 : opts.from;
    const width = opts.width || 4;
    const state = { r: from, a: opts.alpha || 0.9 };
    const draw = () => {
      g.clear();
      if (opts.fill) { g.fillStyle(color, state.a * 0.25); g.fillCircle(0, 0, state.r); }
      g.lineStyle(width, color, state.a); g.strokeCircle(0, 0, state.r);
    };
    draw();
    this.scene.tweens.add({ targets: state, r: radius, a: 0, duration: dur, ease: 'Cubic.easeOut', onUpdate: draw, onComplete: () => g.destroy() });
  },

  clickRing(x, y, color) {
    this.ring(x, y, 4, color, { from: 18, duration: 260, width: 2.5, depth: 5 });
  },

  // Stormcaller chain bolt: body to body between two units.
  bolt(a, b, color, dur = 140) {
    if (!this.enabled) return;
    const g = this.scene.add.graphics().setDepth(36), ay = bodyY(a), by = bodyY(b);
    g.lineStyle(3, color, 0.75); g.lineBetween(a.x, ay, b.x, by);
    g.lineStyle(1.5, 0xffffff, 0.9); g.lineBetween(a.x, ay, b.x, by);
    this.scene.tweens.add({ targets: g, alpha: 0, duration: dur, onComplete: () => g.destroy() });
  },

  arc(x, y, radius, angle, arcRad, color, duration = 220) {
    if (!this.enabled) return;
    const g = this.scene.add.graphics().setDepth(34).setPosition(x, y);
    const state = { a: 0.75, r: radius * 0.6 };
    const draw = () => {
      g.clear();
      g.fillStyle(color, state.a * 0.45);
      g.slice(0, 0, state.r, angle - arcRad / 2, angle + arcRad / 2, false);
      g.fillPath();
      g.lineStyle(4, 0xffffff, state.a);
      g.beginPath(); g.arc(0, 0, state.r, angle - arcRad / 2, angle + arcRad / 2, false); g.strokePath();
    };
    draw();
    this.scene.tweens.add({ targets: state, a: 0, r: radius, duration, ease: 'Quad.easeOut', onUpdate: draw, onComplete: () => g.destroy() });
  },

  // The warrior's cleave on the ground: a plasma crescent as wide as the cone it hits, sweeping the way hero `h`'s sprite
  // swings, a cut mark across every body it struck (hits: [[x, y], ...]) and sparks.
  slash(h, radius, arcRad, crit, hits = []) {
    if (!this.enabled || !this.scene || !h) return;
    const S = CONFIG.feel.slash, a = h.facing, s = h.sprite, dir = s ? s.swingDir() : 1, from = a - dir * arcRad / 2;
    const g = this.scene.add.graphics().setDepth(S.depth).setPosition(h.x, h.y);
    const marks = hits.slice(0, S.marks).map(([x, y], i) => ({ x: x - h.x, y: y - h.y, a: a + dir * (Math.PI / 2 + S.markTilt) + (i % 3 - 1) * S.markSpread }));
    const layers = crit ? S.critLayers : S.layers, N = S.segments, state = { p: 0 };
    const draw = () => {
      const p = state.p, head = S.start + (1 - S.start) * Math.min(1, p / S.sweep), tail = Math.max(0, (p - S.sweep) / (1 - S.sweep)) ** S.tailEase;
      g.clear();
      for (const [color, out, inn, alpha] of layers) {
        const outer = [], inner = [];
        for (let i = 0; i <= N; i++) {
          const k = i / N, t = from + dir * arcRad * (tail + (head - tail) * k), wide = radius * S.width * k ** S.taper * Math.min(1, (1 - k) * S.tip + S.tipMin) * (1 - S.thin * p);
          outer.push({ x: Math.cos(t) * (radius - wide * out), y: Math.sin(t) * (radius - wide * out) });
          inner.unshift({ x: Math.cos(t) * (radius - wide * inn), y: Math.sin(t) * (radius - wide * inn) });
        }
        g.fillStyle(color, alpha * (1 - p * p)); g.fillPoints([...outer, ...inner], true);
      }
      const len = S.markLen * (crit ? S.markCrit : 1) * (0.5 + 0.5 * Math.min(1, p * S.markGrow)), thin = S.markWidth * (1 - p) ** S.markFade;
      for (const m of marks) for (const [color, k] of [[layers[0][0], 1], [0xffffff, S.markCore]]) {
        const cx = Math.cos(m.a), cy = Math.sin(m.a), L = len * (0.7 + 0.3 * k), W = thin * k;
        g.fillStyle(color, 1 - p); g.fillPoints([{ x: m.x - cx * L, y: m.y - cy * L }, { x: m.x - cy * W, y: m.y + cx * W }, { x: m.x + cx * L, y: m.y + cy * L }, { x: m.x + cy * W, y: m.y - cx * W }], true);
      }
    };
    draw();
    this.scene.tweens.add({ targets: state, p: 1, duration: S.time * 1000, onUpdate: draw, onComplete: () => g.destroy() });
    for (const m of marks) this.burst(h.x + m.x, h.y + m.y, S.sparkColor, S.sparks);
  },

  afterimage(x, y, shape, r, color, rotation = 0, alpha = 0.5) {
    if (!this.enabled) return;
    const g = this.scene.add.graphics().setDepth(CONFIG.depthY(y)).setPosition(x, y);
    g.save(); g.translateCanvas(0, -bodyHeight(r)); g.scaleCanvas(1, CONFIG.view.squash); g.rotateCanvas(rotation);
    drawShape(g, shape, r, color, { alpha });
    g.restore();
    this.fadeAway(g, { scale: 0.8 });
  },

  // Fades a throwaway display object out over `CONFIG.view.heroSprite.ghostTime` s and destroys it (afterimages).
  fadeAway(obj, extra = {}) {
    this.scene.tweens.add({ targets: obj, alpha: 0, ...extra, duration: CONFIG.view.heroSprite.ghostTime * 1000, onComplete: () => obj.destroy() });
  },

  flashRect(x, y, w, h, color, dur = 200) {
    if (!this.enabled) return;
    const r = this.scene.add.rectangle(x, y, w, h, color, 0.7).setDepth(36);
    this.scene.tweens.add({ targets: r, alpha: 0, duration: dur, onComplete: () => r.destroy() });
  },

  popScale(obj, scale = 1.25, dur = 90) {
    if (!this.enabled) return;
    if (!obj || !obj.scene) return;
    obj.scene.tweens.add({ targets: obj, scale, duration: dur, yoyo: true, ease: 'Quad.easeOut', onComplete: () => obj.setScale && obj.setScale(1) });
  },

  // Pixel-art explosion sprite + shockwave rings + sparks + shake for a mech's death.
  mechExplosion(x, y, color, opts = {}) {
    if (!this.enabled || !this.scene || this.scene.headless) return;
    const sc = this.scene;
    const key = typeof SpriteBank !== 'undefined' && SpriteBank.fxKey('explosion');
    const sheet = typeof SPRITES !== 'undefined' && SPRITES.fx && SPRITES.fx.explosion;
    if (key && sheet && sc.textures.exists(key)) {
      const s = sc.add.sprite(x, y - 24, key, 0).setDepth(42).setScale(1.45);
      const state = { f: 0 };
      sc.tweens.add({
        targets: state, f: sheet.cols - 0.01, duration: 720, ease: 'Linear',
        onUpdate: () => { if (s.scene) s.setFrame(Math.floor(state.f)); },
        onComplete: () => s.destroy(),
      });
    }
    this.ring(x, y, 92, 0xffa630, { from: 10, duration: 380, width: 6, fill: true });
    this.ring(x, y, 64, color, { from: 6, duration: 280, width: 3 });
    this.burst(x, y - 16, 0xff7a1a, 24);
    this.burst(x, y - 16, color, 16);
    this.shake(0.011, 320);
    if (opts.hitstop !== false) this.hitstop(0.055);
  },
};
