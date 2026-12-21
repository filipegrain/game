// Render resolution (fixed at CONFIG.RENDER_W × RENDER_H, 1920×1080). Every scene lays out in CONFIG.VIEW_W × VIEW_H
// logical px; the canvas is drawn at that resolution and each camera zooms by scale = RENDER_W / VIEW_W.
// Phaser's pointer.x/y are canvas px: read layout coordinates through pointerX/pointerY.
const Resolution = {
  get scale() { return CONFIG.RENDER_W / CONFIG.VIEW_W; },
  pointerX(p) { return p.x / this.scale; },
  pointerY(p) { return p.y / this.scale; },

  // A screen-space camera (menus, HUD): the logical VIEW_W × VIEW_H fills the canvas.
  fit(scene, cam = scene.cameras.main) {
    cam.setZoom(this.scale).centerOn(CONFIG.VIEW_W / 2, CONFIG.VIEW_H / 2);
    return cam;
  },

  // Boot (main.js): texts rasterize at scale so the camera zoom draws them 1:1 instead of stretching their pixels.
  install() {
    const F = Phaser.GameObjects.GameObjectFactory.prototype, text = F.text;
    F.text = function (x, y, str, style) {
      const t = text.call(this, x, y, str, style);
      if (!(style && style.resolution) && Resolution.scale !== 1) t.setResolution(Resolution.scale);
      return t;
    };
  },
};

// The always-visible icon-only fullscreen toggle (menu header, lobby, HUD right column, game over): corner brackets
// pointing outward to enter fullscreen, inward to leave it.
// Uses the DOM Fullscreen API on the page; Phaser's Scale.FIT then fills the screen at the chosen render resolution.
// Returns null where there is no DOM (the headless sim). Style/geometry constants live in CONFIG.ui.fullscreen.
function addFullscreenButton(scene, { x, y, w, h, depth = 0 }) {
  if (typeof document === 'undefined' || !document.documentElement.requestFullscreen) return null;
  const F = CONFIG.ui.fullscreen;
  const bg = scene.add.rectangle(x, y, w, h, F.bg, F.alpha).setOrigin(0).setStrokeStyle(2, F.stroke)
    .setInteractive({ useHandCursor: true }).setDepth(depth);
  const g = scene.add.graphics().setDepth(depth + 1);
  const draw = () => {
    const full = !!document.fullscreenElement;
    const icon = Math.min(h - 8, 20), s = icon / 2, off = full ? Math.max(3, s - 5) : s, arm = Math.max(3, Math.round(s * 0.6));
    const cx = x + w / 2, cy = y + h / 2;
    g.clear();
    g.lineStyle(2.5, 0xffffff, 1);
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
      g.lineBetween(cx + sx * off, cy + sy * off, cx + sx * (off - arm), cy + sy * off);
      g.lineBetween(cx + sx * off, cy + sy * off, cx + sx * off, cy + sy * (off - arm));
    }
  };
  draw();
  bg.on('pointerover', () => bg.setFillStyle(F.bgHover, F.alpha));
  bg.on('pointerout', () => bg.setFillStyle(F.bg, F.alpha));
  bg.on('pointerdown', (p) => {
    if (p && p.leftButtonDown && !p.leftButtonDown()) return;
    Sfx.resume(); Sfx.play('click');
    const r = document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen();
    if (r && r.catch) r.catch(() => { /* fullscreen refused (no gesture / embedded frame) */ });
  });
  const onChange = () => draw();
  document.addEventListener('fullscreenchange', onChange);
  scene.events.once('shutdown', () => document.removeEventListener('fullscreenchange', onChange));
  return bg;
}

// The icon-only fullscreen button pinned to the screen's top-right (CONFIG.ui.fullscreen geometry); only y/h — and
// optionally the right margin — differ per screen (header heights).
function addFullscreenButtonTopRight(scene, y, h, right = CONFIG.ui.fullscreen.right) {
  const F = CONFIG.ui.fullscreen;
  return addFullscreenButton(scene, { x: CONFIG.VIEW_W - right - F.w, y, w: F.w, h, depth: F.depth });
}
