// Loads the game's scripts into this thread's global scope with a no-render Phaser stand-in, so the balance sim runs
// in plain Node: no browser, no canvas, no frame loop. Same files and order as index.html, minus the CDN and main.js.
// Real: scene events (Phaser's EventEmitter order) and the Phaser.Math/Utils helpers the game calls, copied from
// Phaser because they roll Math.random. Inert: every display object, camera, tween and input.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

// Inert display object: the usual calls are plain methods, anything else falls through to a chainable no-op.
const chain = function () { return this; };
const fallback = new Proxy(Object.prototype, {
  get(target, key) { return typeof key === 'symbol' || key === 'then' || key in target ? target[key] : chain; },
});
function Stub() { }
Object.setPrototypeOf(Stub.prototype, fallback);
Object.assign(Stub.prototype, {
  x: 0, y: 0, alpha: 1, depth: 0, rotation: 0, scaleX: 1, scaleY: 1, width: 0, height: 0, visible: true,
  scrollX: 0, scrollY: 0, displayWidth: 0, displayHeight: 0, timeScale: 1,
});
for (const k of ['clear', 'fillStyle', 'lineStyle', 'fillCircle', 'strokeCircle', 'fillRect', 'strokeRect', 'fillTriangle',
  'strokeTriangle', 'lineBetween', 'beginPath', 'moveTo', 'lineTo', 'closePath', 'strokePath', 'fillPath', 'arc', 'fillEllipse',
  'strokeEllipse', 'fillPoints', 'strokePoints', 'fillRoundedRect', 'strokeRoundedRect', 'save', 'restore', 'translateCanvas',
  'rotateCanvas', 'scaleCanvas', 'setPosition', 'setDepth', 'setVisible', 'setAlpha', 'setScale', 'setRotation', 'setOrigin',
  'setTint', 'setTintMode', 'clearTint', 'setText', 'setFrame', 'setFlipX', 'setBlendMode', 'setScrollFactor', 'destroy', 'generateTexture',
  'setStyle', 'setColor', 'setFontSize', 'add']) Stub.prototype[k] = chain;
const stub = () => new Stub();
// scene.add / scene.make: every factory call (graphics, text, image, sprite, ...) makes a fresh inert object.
const factory = () => new Proxy({}, { get: (o, key) => (key === 'then' || typeof key === 'symbol' ? undefined : stub) });

// Phaser's EventEmitter (eventemitter3): registration order, a `once` listener is removed before it runs, and emit
// walks a snapshot so listeners added or removed during an emit take effect from the next one.
class Emitter {
  constructor() { this.ls = new Map(); }
  on(name, fn, ctx, once = false) { (this.ls.get(name) || this.ls.set(name, []).get(name)).push({ fn, ctx, once }); return this; }
  once(name, fn, ctx) { return this.on(name, fn, ctx, true); }
  off(name, fn) {
    const l = this.ls.get(name);
    if (!l) return this;
    const keep = fn ? l.filter(e => e.fn !== fn) : [];
    keep.length ? this.ls.set(name, keep) : this.ls.delete(name);
    return this;
  }
  removeAllListeners(name) { name === undefined ? this.ls.clear() : this.ls.delete(name); return this; }
  emit(name, ...args) {
    const l = this.ls.get(name);
    if (!l) return false;
    for (let i = 0, n = l.length; i < n; i++) {
      const e = l[i];
      if (e.once) this.off(name, e.fn);
      e.fn.apply(e.ctx, args);
    }
    return true;
  }
}

class Scene {
  constructor(key) {
    this.sys = { settings: { key } };
    this.events = new Emitter();
    this.add = factory(); this.make = factory(); this.tweens = stub(); this.time = stub();
    this.cameras = { main: stub() };
    this.textures = { exists: () => true, remove() { } };   // the browser has every texture: take the same branches
    this.input = Object.assign(stub(), { activePointer: Object.assign(stub(), { rightButtonDown: () => false }) });
    this.scene = { start() { }, launch() { }, stop() { }, get: () => null, isActive: () => false };
  }
}

globalThis.Phaser = {
  Scene,
  TintModes: { MULTIPLY: 0, FILL: 1 },
  Math: {
    Clamp: (v, min, max) => Math.max(min, Math.min(max, v)),
    Between: (min, max) => Math.floor(Math.random() * (max - min + 1) + min),
  },
  Utils: {
    Array: {
      Shuffle(a) {
        for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)), t = a[i]; a[i] = a[j]; a[j] = t; }
        return a;
      },
    },
  },
};
const store = new Map();
const define = (name, value) => Object.defineProperty(globalThis, name, { value, writable: true, configurable: true });
define('window', globalThis);
define('localStorage', {
  getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)),
});

// Browser-only scripts: pixel-art sheets, terrain painting, UI scenes and menus. The sim, rooms and test clients never
// run them, so loading them would only cost startup time and memory (world-sprites.js alone is ~270 KB).
const SKIP = new Set([
  'src/icons.js',
  'src/sprites.js', 'src/world-sprites.js',
  'src/systems/Terrain.js', 'src/systems/Audio.js', 'src/systems/Resolution.js', 'src/systems/Keybinds.js', 'src/systems/ControlsUI.js',
  'src/systems/NetClient.js', 'src/systems/NetWorld.js',
  'src/entities/HeroSprite.js', 'src/entities/KaijuSprite.js', 'src/entities/StructureSprite.js',
  'src/scenes/MenuScene.js', 'src/scenes/LoadingScene.js', 'src/scenes/UIScene.js', 'src/scenes/GameOverScene.js',
  'src/scenes/WikiScene.js', 'src/scenes/LobbyScene.js', 'src/scenes/MapEditorScene.js',
]);
const skipped = f => SKIP.has(f) || f.endsWith('-skin.js');   // and every generated skin
// Every script index.html loads from src/, in its order, except the boot file and the browser-only scripts above.
export function gameFiles(repo) {
  const html = fs.readFileSync(path.join(repo, 'index.html'), 'utf8');
  return [...html.matchAll(/<script src="(src\/[^"]+)"/g)].map(m => m[1]).filter(f => f !== 'src/main.js' && !skipped(f));
}

// Loads them. Top-level const/class bindings are not globalThis properties, so the ones the tools call (plus any `names` the caller
// asks for) are copied onto it.
export function loadGame(repo, names = []) {
  for (const f of gameFiles(repo)) vm.runInThisContext(fs.readFileSync(path.join(repo, f), 'utf8'), { filename: path.join(repo, f) });
  vm.runInThisContext(`Object.assign(globalThis, { ${['CONFIG', 'MAPS', 'SimRunner', 'SimReport', ...names].join(', ')} })`);
}

// tools/sim.mjs --set: [['sim.bot.retreatHp', 0.3], ...] written into CONFIG. Only existing numbers, so a typo fails.
// Applied after config.js ran, so a value config.js derives at load (e.g. the moveSpeedScale pass over speeds) is not
// redone: set the derived number itself.
export function applyOverrides(config, overrides = []) {
  for (const [key, value] of overrides) {
    const parts = key.split('.'), last = parts.pop();
    const obj = parts.reduce((o, k) => (o && typeof o === 'object' ? o[k] : undefined), config);
    if (!obj || typeof obj[last] !== 'number') throw new Error(`--set: CONFIG.${key} is not a number`);
    obj[last] = value;
  }
}
