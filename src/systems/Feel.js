// Game feel: settings, sound, shapes, particles, damage numbers, shake, hitstop, rings, trails.

const Settings = {
  data: { shake: true, mute: false, autoSkip: false, maxBuild: false, ...CONFIG.audio.defaults },
  load() {
    try { Object.assign(this.data, JSON.parse(localStorage.getItem('cd_settings') || '{}')); } catch (e) { /* ignore */ }
  },
  save() { try { localStorage.setItem('cd_settings', JSON.stringify(this.data)); } catch (e) { /* ignore */ } },
  volume(key) {
    const v = this.data[key];
    return typeof v === 'number' ? Math.max(0, Math.min(1, v)) : CONFIG.audio.defaults[key];
  },
  set(key, value) {
    this.data[key] = value;
    this.save();
    if (typeof Sfx !== 'undefined' && Sfx.syncVolumes) Sfx.syncVolumes();
    return value;
  },
  toggle(key) {
    this.data[key] = !this.data[key];
    this.save();
    if (key === 'mute' && typeof Sfx !== 'undefined' && Sfx.syncVolumes) Sfx.syncVolumes();
    return this.data[key];
  },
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
  // No-op stubs overridden by src/systems/Audio.js in the browser (keeps Node sim/rooms safe).
  syncVolumes() {},
  playMusic() {},
  stopMusic() {},
  playAmbient() {},
  stopAmbient() {},
  startLoop() {},
  stopLoop() {},
  stopAllLoops() {},
  enterMenu() { this.stopAllLoops(); this.stopAmbient(); this.playMusic('menu'); },
  play(name, opts) { return this.playSynth(name, opts); },
  playSynth(name) {
    if (this.suppressed || Settings.data.mute || !this.ensure()) return;
    if (this.ctx.state === 'suspended') return;
    const def = CONFIG.audio.sfx[name];
    const now = performance.now();
    const minGap = (def && def.minGap) || 0;
    if (this.last[name] && now - this.last[name] < minGap) return;
    this.last[name] = now;
    const preset = (def && def.synth) || name;
    switch (preset) {
      case 'click': this.tone(660, 0.05, 'square', 0.12); break;
      case 'move': this.tone(520, 0.04, 'sine', 0.08); break;
      case 'hit': this.tone(180, 0.08, 'square', 0.18, 90); this.noise(0.05, 0.12, 2500); break;
      case 'crit': this.tone(1100, 0.08, 'triangle', 0.14, 1650); this.noise(0.05, 0.1, 4500); break;
      case 'enemyHit': this.tone(140, 0.07, 'sawtooth', 0.12, 70); break;
      case 'shoot': this.tone(900, 0.06, 'triangle', 0.1, 500); break;
      case 'arrow': this.noise(0.05, 0.08, 4000); break;
      case 'railgun': this.noise(0.14, 0.22, 5000); this.tone(1300, 0.12, 'sawtooth', 0.18, 180); break;
      case 'sniper': this.noise(0.22, 0.28, 1800); this.tone(240, 0.18, 'square', 0.22, 55); break;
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
      case 'shieldBreak': this.tone(720, 0.2, 'sawtooth', 0.18, 120); this.noise(0.18, 0.22, 3200); break;
      case 'blink': this.tone(400, 0.15, 'sine', 0.15, 1600); break;
      case 'cry': this.tone(220, 0.3, 'sawtooth', 0.2, 160); this.tone(330, 0.3, 'square', 0.08, 240); break;
      case 'death': this.tone(240, 0.12, 'square', 0.1, 60); break;
      case 'gold': this.tone(1200, 0.05, 'square', 0.07); this.tone(1600, 0.06, 'square', 0.07, null, 0.05); break;
      case 'levelup': [523, 659, 784, 1046].forEach((f, i) => this.tone(f, 0.15, 'square', 0.12, null, i * 0.07)); break;
      case 'build': this.tone(300, 0.08, 'square', 0.15); this.tone(450, 0.08, 'square', 0.12, null, 0.06); break;
      case 'error': this.tone(140, 0.12, 'square', 0.15); break;
      case 'wave': this.tone(196, 0.4, 'sawtooth', 0.15); this.tone(147, 0.5, 'sawtooth', 0.15, null, 0.25); break;
      case 'siren': this.tone(440, 0.35, 'sawtooth', 0.14, 660); this.tone(660, 0.35, 'sawtooth', 0.14, 440, 0.35); break;
      case 'keepHit': this.tone(90, 0.22, 'square', 0.22, 55); break;
      case 'buy': this.tone(880, 0.06, 'square', 0.1); this.tone(1320, 0.08, 'square', 0.1, null, 0.06); break;
      case 'ready': this.tone(1000, 0.05, 'sine', 0.06); break;
      case 'vent': this.noise(0.3, 0.2, 2200); this.tone(520, 0.25, 'sine', 0.1, 180); break;
      case 'heroDeath':
        this.noise(0.55, 0.4, 700);
        this.tone(95, 0.45, 'sine', 0.35, 28);
        this.tone(300, 0.6, 'sawtooth', 0.16, 48, 0.04);
        break;
      case 'boss': case 'roarTyrant':
        this.tone(preset === 'roarTyrant' ? 48 : 60, 0.8, 'sawtooth', 0.3, 34); this.noise(0.6, 0.22, 320); break;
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
  // Whose doing the effects being made are: a hero's id, 0 for the team's (structures, creeps), null for an enemy's or
  // nobody's. Set around updates, casts, timers and impacts; a room sends the changes along ('q').
  owner: null,
  // Opacity of an effect made now: the local hero's and red warnings in full, the rest of the team's low.
  seen(color) { return this.low(this.owner) && color !== CONFIG.view.area.enemy ? CONFIG.feel.allyFx : 1; },
  low(owner) { return owner != null && !!this.scene && owner !== this.scene.me.hero.id; },
  // Runs fn as `owner`'s doing.
  as(owner, fn) {
    const was = this.owner;
    this.owner = owner;
    try { return fn(); } finally { this.owner = was; }
  },
  enabled: true,      // false while the balance simulation runs: no particles, numbers, shake or hitstop
  emitters: {},
  numbers: [],
  init(scene) {
    this.scene = scene;
    this.emitters = {};
    this.owner = null;
    this.numbers = [];
    this.texts = [];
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
    this.emitters[color].timeScale = this.scene.tweens.timeScale;   // a spectated match's speed
    return this.emitters[color];
  },

  burst(x, y, color, count = 10) {
    if (!this.enabled) return;
    if (!this.scene) return;
    this.emitter(color).explode(Math.max(1, Math.round(count * CONFIG.feel.burst * this.seen(color))), x, y);
  },

  // opts.by: id of the hero that dealt or took it. Only the local hero's numbers show, and its hits on one target (opts.on) or
  // on bodies packed together, within CONFIG.feel.numberMerge s, add up in one number instead of piling up.
  damageNumber(x, y, amount, opts = {}) {
    if (!this.enabled || opts.by !== this.scene.me.hero.id) return;
    if (opts.crit) Sfx.play('crit');
    const F = CONFIG.feel, now = this.scene.time.now, crit = !!opts.crit;
    const open = crit ? null : this.numbers.find(n => n.busy && !n.crit && n.tone === opts.color && now - n.at < F.numberMerge * 1000
      && (n.on === opts.on || Math.hypot(n.gx - x, n.gy - y) < F.numberNear));
    if (open) { open.sum += amount; open.setText(String(open.sum)); return; }
    const t = this.numbers.find(n => !n.busy);
    if (!t) return;
    Object.assign(t, { busy: true, gx: x, gy: y, on: opts.on, tone: opts.color, at: now, sum: amount, crit });
    t.setText(crit ? amount + '!' : String(amount));
    t.setFontSize(crit ? 20 : 14);
    t.setColor(opts.color || (crit ? '#ffd23f' : '#ffffff'));
    t.setPosition(x + Phaser.Math.Between(-8, 8), y).setVisible(true).setAlpha(1).setScale(crit ? 1.3 : 1);
    this.scene.tweens.add({
      targets: t, y: y - (crit ? 46 : 32), alpha: 0, scale: 1, duration: crit ? 800 : 650, ease: 'Cubic.easeOut',
      onComplete: () => { t.setVisible(false); t.busy = false; },
    });
  },

  floatText(x, y, text, color = '#ffffff', size = 16, dur = 900) {
    if (!this.enabled) return;
    const F = CONFIG.feel, now = this.scene.time.now;   // a combo set off by a whole pack says so once
    this.texts = this.texts.filter(o => now - o.at < F.textRepeat * 1000);
    if (this.texts.some(o => o.text === text && Math.hypot(o.x - x, o.y - y) < F.textNear)) return;
    this.texts.push({ x, y, text, at: now });
    const t = this.scene.add.text(x, y, text, { fontFamily: 'Arial Black, Arial', fontSize: size + 'px', color, stroke: '#000', strokeThickness: 4 })
      .setOrigin(0.5).setDepth(62).setAlpha(this.seen());
    this.scene.tweens.add({ targets: t, y: y - 40, alpha: 0, duration: dur, ease: 'Cubic.easeOut', onComplete: () => t.destroy() });
  },

  // Every camera shake. `intensity` is a share of the view's width; CONFIG.feel.shake softens and caps it, and it dies away
  // over its duration. A shake holds the next ones back until `rest` s after its end, unless they are clearly stronger, so a
  // horde's hits don't add up to one long tremor.
  shake(intensity = 0.005, duration = 120) {
    if (!this.enabled) return;
    if (!Settings.data.shake || !this.scene || this.low(this.owner)) return;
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
    if (!this.enabled || !this.scene || this.low(this.owner)) return;
    this.scene.hitstop = Math.max(this.scene.hitstop || 0, seconds);
  },

  ring(x, y, radius, color, opts = {}) {
    if (!this.enabled) return;
    const g = this.scene.add.graphics().setDepth(opts.depth || 35);
    g.setPosition(x, y);
    const dur = opts.duration || 350;
    const from = opts.from == null ? radius * 0.3 : opts.from;
    const R = CONFIG.feel.ring, width = Math.min(R.width, opts.width || R.width);
    const state = { r: from, a: (opts.alpha || R.alpha) * this.seen(color) };
    const draw = () => {
      g.clear();
      g.lineStyle(width, color, state.a); g.strokeCircle(0, 0, state.r);
    };
    draw();
    this.scene.tweens.add({ targets: state, r: radius, a: 0, duration: dur, ease: 'Cubic.easeOut', onUpdate: draw, onComplete: () => g.destroy() });
  },

  clickRing(x, y, color) {
    this.ring(x, y, 4, color, { from: 18, duration: 260, width: 2.5, depth: 5, alpha: 0.9 });
  },

  // Lightning from body to body: a jagged glow with a white core and a fork.
  bolt(a, b, color, dur = CONFIG.feel.bolt.ms) {
    if (!this.enabled) return;
    const B = CONFIG.feel.bolt, low = this.seen(color), ay = bodyY(a), by = bodyY(b), dx = b.x - a.x, dy = by - ay, len = Math.hypot(dx, dy) || 1;
    const g = this.scene.add.graphics().setDepth(36), n = Math.max(3, Math.round(len / B.step)), pts = [{ x: a.x, y: ay }];
    for (let i = 1; i < n; i++) {
      const k = i / n, j = (Math.random() - 0.5) * B.jag;
      pts.push({ x: a.x + dx * k - dy / len * j, y: ay + dy * k + dx / len * j });
    }
    pts.push({ x: b.x, y: by });
    const f = pts[Math.floor(n / 2)], fork = { x: f.x + (Math.random() - 0.5) * B.forkX, y: f.y + B.forkY[0] + Math.random() * B.forkY[1] };
    B.layers.forEach(([w, alpha], i) => {
      g.lineStyle(w, i === B.layers.length - 1 ? 0xffffff : color, alpha * low); g.strokePoints(pts, false);
      if (i) g.lineBetween(f.x, f.y, fork.x, fork.y);   // the glow does not fork
    });
    this.scene.tweens.add({ targets: g, alpha: 0, duration: dur, ease: 'Quad.easeIn', onComplete: () => g.destroy() });
  },

  // A laser bolt: a short streak of light flying from `h`'s gun to `target`'s body at `speed` px/s, with a flash at both ends.
  // Drawing only: the hit is the 'laser' Projectile's, which takes as long.
  laser(h, target, color, width, speed) {
    if (!this.enabled || !this.scene || !h || !target) return;
    const L = CONFIG.feel.laser, a = h.sprite ? h.sprite.muzzle() : { x: h.x, y: bodyY(h) };
    const alpha = this.low(this.owner) ? CONFIG.feel.allyShot : 1, state = { k: 0 };
    const g = this.scene.add.graphics().setDepth(36).setAlpha(alpha);
    L.layers.forEach(([w, al, len], i) => {
      g.fillStyle(i === L.layers.length - 1 ? 0xffffff : color, al);
      g.fillRoundedRect(-(L.len + len) / 2 - L.len / 2, -w * width / 2, L.len + len, w * width, w * width / 2);
    });
    const draw = () => {
      const dx = target.x - a.x, dy = bodyY(target) - a.y;
      g.setPosition(a.x + dx * state.k, a.y + dy * state.k).setRotation(Math.atan2(dy, dx));
      g.setScale(Math.min(1, Math.hypot(dx, dy) * state.k / L.len), 1);   // it comes out of the gun
    };
    draw();
    this.laserFlash(a.x, a.y, color, width, alpha);
    this.scene.tweens.add({
      targets: state, k: 1, duration: Math.hypot(target.x - h.x, target.y - h.y) / speed * 1000, onUpdate: draw,
      onComplete: () => { g.destroy(); this.laserFlash(target.x, bodyY(target), color, width, alpha); },
    });
  },
  laserFlash(x, y, color, width, alpha) {
    const F = CONFIG.feel.laser.flash, r = F.px + F.mul * width, g = this.scene.add.graphics({ x, y }).setDepth(36).setAlpha(alpha);
    g.fillStyle(color, F.alpha); g.fillCircle(0, 0, r);
    g.fillStyle(0xffffff, 1); g.fillCircle(0, 0, r * F.core);
    this.scene.tweens.add({ targets: g, alpha: 0, scale: F.grow, duration: F.ms, onComplete: () => g.destroy() });
  },

  // A crescent of outer radius r from angle `from` to `to`, thickest in the middle.
  crescent(g, x, y, r, from, to, thick, color, alpha) {
    const C = CONFIG.feel.crescent, N = C.steps, out = [], inn = [];
    for (let i = 0; i <= N; i++) {
      const k = i / N, a = from + (to - from) * k, w = thick * Math.max(0, Math.sin(k * Math.PI)) ** C.taper;
      out.push({ x: x + Math.cos(a) * r, y: y + Math.sin(a) * r });
      inn.unshift({ x: x + Math.cos(a) * (r - w), y: y + Math.sin(a) * (r - w) });
    }
    g.fillStyle(color, alpha); g.fillPoints([...out, ...inn], true);
  },

  // A shock front facing `angle` (the warrior's dash pushing the air ahead of it).
  arc(x, y, radius, angle, arcRad, color, duration = CONFIG.feel.arc.ms) {
    if (!this.enabled) return;
    const A = CONFIG.feel.arc, g = this.scene.add.graphics().setDepth(34).setPosition(x, y).setAlpha(this.seen(color)), state = { p: 0 };
    const draw = () => {
      const r = radius * (A.from + (1 - A.from) * state.p), a = 1 - state.p;
      g.clear();
      this.crescent(g, 0, 0, r, angle - arcRad / 2, angle + arcRad / 2, radius * A.thick, color, A.alpha * a);
      this.crescent(g, 0, 0, r, angle - arcRad / 2.6, angle + arcRad / 2.6, radius * A.core, 0xffffff, A.coreAlpha * a);
    };
    draw();
    this.scene.tweens.add({ targets: state, p: 1, duration, ease: 'Quad.easeOut', onUpdate: draw, onComplete: () => g.destroy() });
  },

  // Plasma blades turning round hero `h` for `time` s (Ciclone de Plasma).
  whirl(h, r, time, color) {
    if (!this.enabled || !h) return;
    const W = CONFIG.feel.whirl, I = W.inner, g = this.scene.add.graphics().setDepth(34).setAlpha(this.seen(color)), state = { t: 0 };
    const J = CONFIG.jetpack, total = time + J.duration * (1 + Math.ceil(time / J.cd));   // the spin pauses in flight: room for every flight that fits in it
    let air = 0, last = 0;
    const tw = this.scene.tweens.add({
      targets: state, t: total, duration: total * 1000,
      onUpdate: () => {
        if (!h.alive) { tw.stop(); g.destroy(); return; }
        if (h.flying) air += state.t - last;
        last = state.t;
        const t = state.t - air;
        g.clear();
        if (h.flying || t >= time) return;
        const fade = Math.min(1, t / W.fadeIn, (time - t) / W.fadeOut);
        g.setPosition(h.x, h.y);
        for (let i = 0; i < W.blades; i++) {
          const s = t * W.spin + i * Math.PI * 2 / W.blades;
          for (const [c, at, len, thick, alpha] of W.layers) this.crescent(g, 0, 0, r * at, s - len, s, r * thick, c == null ? color : c, alpha * fade);
          this.crescent(g, 0, 0, r * I.r, -s * I.spin - I.len, -s * I.spin, r * I.thick, CONFIG.view.area.allyMid, I.alpha * fade);
        }
      },
      onComplete: () => g.destroy(),
    });
  },

  // An impact filling radius r: a short white flash, shards thrown outward and chunks of ground rolling to the edge.
  blast(x, y, r, color, duration = CONFIG.feel.blast.ms) {
    if (!this.enabled) return;
    const { flash: F, shards: S, chunks: C, edge } = CONFIG.feel.blast;
    const g = this.scene.add.graphics().setDepth(35).setPosition(x, y).setAlpha(this.seen(color)), state = { p: 0 };
    const n = Math.max(C.min, Math.min(C.max, Math.round(r / C.per))), seed = Math.random() * 6;
    const draw = () => {
      const p = state.p, out = 1 - (1 - p) ** 3, a = 1 - p;
      g.clear();
      if (p < F.time) { g.fillStyle(0xffffff, F.alpha * (1 - p / F.time)); g.fillCircle(0, 0, Math.min(F.max, r * F.r) * (0.6 + p)); }
      for (let i = 0; i < S.n; i++) {
        const t = seed + i * Math.PI * 2 / S.n, c = Math.cos(t), s = Math.sin(t), d0 = r * S.from * out, d1 = Math.min(r, d0 + r * S.len * a), w = S.half * a;
        g.fillStyle(color, S.alpha * a); g.fillTriangle(c * d0 - s * w, s * d0 + c * w, c * d0 + s * w, s * d0 - c * w, c * d1, s * d1);
      }
      for (let i = 0; i < n; i++) {   // three sizes, four hop heights
        const t = seed + i / n * Math.PI * 2, d = r * (0.86 + 0.14 * Math.sin(i * 5.3)) * out, q = (C.size + (i % 3) * 2) * (0.4 + 0.6 * a), hop = Math.sin(p * Math.PI) * C.hop * (1 + i % 4);
        g.fillStyle(i % 3 ? color : 0xffffff, C.alpha * a); g.fillRect(Math.cos(t) * d - q / 2, Math.sin(t) * d - q / 2 - hop, q, q);
      }
      g.lineStyle(CONFIG.view.area.line, color, edge * a); g.strokeCircle(0, 0, r * out);
    };
    draw();
    this.scene.tweens.add({ targets: state, p: 1, duration, onUpdate: draw, onComplete: () => g.destroy() });
  },

  // An orbital round falling on (x, y), landing in `time` s: the marked area, its shadow and the burning slug.
  meteor(x, y, r, time) {
    if (!this.enabled) return;
    const M = CONFIG.feel.meteor, V = CONFIG.view.area, owner = this.owner, tones = Area.tones(), low = this.seen(), state = { p: 0 };
    const ground = this.scene.add.graphics().setDepth(V.depth).setAlpha(low), g = this.scene.add.graphics().setDepth(38).setAlpha(low);
    const [fx, fy] = M.from, far = Math.hypot(fx, fy), ux = fx / far, uy = -fy / far;   // back along its fall
    const draw = () => {
      const p = state.p, up = 1 - p * p, bx = x + fx * up, by = y - fy * up;
      ground.clear(); this.as(owner, () => Area.circle(ground, false, x, y, r, { prog: p }));   // drawn on after the cast
      ground.fillStyle(0x000000, M.shadowAlpha * p); ground.fillEllipse(x, y, M.shadow[0] * p, M.shadow[1] * p);
      g.clear();
      for (const [tone, w, share, a] of M.layers) {
        const f = M.tail * share * (1 - M.flicker + M.flicker * Math.sin(p * 60));
        g.fillStyle(tone ? tones[tone] : 0xffffff, a); g.fillTriangle(bx + uy * w, by - ux * w, bx - uy * w, by + ux * w, bx + ux * f, by + uy * f);
      }
      g.fillStyle(tones.ally, M.glowAlpha); g.fillCircle(bx, by, M.glow);
      const rock = [];
      for (let i = 0; i < 7; i++) { const a = i / 7 * Math.PI * 2 + p * M.tumble, q = M.rock + i % 3 * 3; rock.push({ x: bx + Math.cos(a) * q, y: by + Math.sin(a) * q }); }
      g.fillStyle(V.casing, 1); g.fillPoints(rock, true);
      g.fillStyle(tones.allyCore, 1); g.fillCircle(bx - 3, by + 6, M.core);
    };
    draw();
    this.scene.tweens.add({ targets: state, p: 1, duration: time * 1000, onUpdate: draw, onComplete: () => { g.destroy(); ground.destroy(); } });
  },

  // The warrior's cleave on the ground: a plasma crescent as wide as the cone it hits, sweeping the way hero `h`'s sprite
  // swings, a cut mark across every body it struck (hits: [[x, y], ...]) and sparks.
  slash(h, radius, arcRad, crit, hits = []) {
    if (!this.enabled || !this.scene || !h) return;
    const S = CONFIG.feel.slash, a = h.facing, s = h.sprite, dir = s ? s.swingDir() : 1, from = a - dir * arcRad / 2;
    const g = this.scene.add.graphics().setDepth(S.depth).setPosition(h.x, h.y).setAlpha(this.seen());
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
    this.ring(x, y, 92, 0xffa630, { from: 10, duration: 380 });
    this.burst(x, y - 16, 0xff7a1a, 24);
    this.burst(x, y - 16, color, 16);
    this.shake(0.011, 320);
    if (opts.hitstop !== false) this.hitstop(0.055);
  },
};
