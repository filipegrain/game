// Render resolution (Menu → TELA). Every scene lays out in CONFIG.VIEW_W × VIEW_H logical px; the canvas is drawn at
// the chosen resolution and each camera zooms by scale = width / VIEW_W, so layout and input match on every option and
// only sharpness changes. Phaser's pointer.x/y are canvas px: read layout coordinates through pointerX/pointerY.
const Resolution = {
  get options() { return CONFIG.RESOLUTIONS; },
  get current() { return this.options.find(o => o.id === Settings.data.resolution) || this.options[0]; },
  get scale() { return this.current.w / CONFIG.VIEW_W; },
  label() { const o = this.current; return o.w + '×' + o.h; },
  pointerX(p) { return p.x / this.scale; },
  pointerY(p) { return p.y / this.scale; },

  // A screen-space camera (menus, HUD): the logical VIEW_W × VIEW_H fills the canvas.
  fit(scene, cam = scene.cameras.main) {
    cam.setZoom(this.scale).centerOn(CONFIG.VIEW_W / 2, CONFIG.VIEW_H / 2);
    return cam;
  },

  // Switch to the next option, resize the canvas and update every running scene in place.
  cycle(game) {
    const i = this.options.indexOf(this.current), o = this.options[(i + 1) % this.options.length];
    Settings.data.resolution = o.id;
    Settings.save();
    game.scale.setGameSize(o.w, o.h);
    this.apply(game);
  },

  // Refit cameras and re-rasterize existing texts on every active/paused scene after a resize.
  apply(game) {
    const scale = this.scale;
    const walk = (list) => {
      for (const obj of list) {
        if (obj instanceof Phaser.GameObjects.Text) obj.setResolution(scale);
        else if (obj.list) walk(obj.list);
      }
    };
    for (const sc of game.scene.getScenes(false)) {
      if (!sc.sys.isActive() && !sc.sys.isPaused()) continue;
      if (sc.onResolutionChanged) sc.onResolutionChanged();
      else if (sc.cameras && sc.cameras.main) this.fit(sc);
      if (sc.children) walk(sc.children.list);
    }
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

// The always-visible fullscreen toggle (menu header, lobby, HUD right column, game over): corner brackets pointing
// outward to enter fullscreen, inward to leave it, plus a PT-BR label on wide buttons (icon only on narrow ones).
// Uses the DOM Fullscreen API on the page; Phaser's Scale.FIT then fills the screen at the chosen render resolution.
// Returns null where there is no DOM (the headless sim). Style/geometry constants live in CONFIG.ui.fullscreen.
function addFullscreenButton(scene, { x, y, w, h, depth = 0 }) {
  if (typeof document === 'undefined' || !document.documentElement.requestFullscreen) return null;
  const F = CONFIG.ui.fullscreen;
  const bg = scene.add.rectangle(x, y, w, h, F.bg, F.alpha).setOrigin(0).setStrokeStyle(2, F.stroke)
    .setInteractive({ useHandCursor: true }).setDepth(depth);
  const g = scene.add.graphics().setDepth(depth + 1);
  const label = w >= F.labelMinW ? scene.add.text(0, 0, '', { fontFamily: FONT, fontSize: F.labelSize + 'px', color: '#ffffff', fontStyle: 'bold' }).setOrigin(0, 0.5).setDepth(depth + 1) : null;
  const draw = () => {
    const full = !!document.fullscreenElement;
    const icon = Math.min(h - 8, 20), s = icon / 2, off = full ? Math.max(3, s - 5) : s, arm = Math.max(3, Math.round(s * 0.6));
    if (label) {
      label.setText(full ? 'SAIR DA TELA CHEIA' : 'TELA CHEIA');
      let size = F.labelSize;   // shrink toward the minimum so the long exit label never overflows the button
      label.setFontSize(size);
      const avail = w - icon - 24;   // icon + 8px gap + 8px padding on both sides
      while (label.width > avail && size > F.labelMinSize) label.setFontSize(--size);
    }
    const tw = label ? label.width + 8 : 0, cx = x + (w - icon - tw) / 2 + s, cy = y + h / 2;
    if (label) label.setPosition(cx + s + 8, cy);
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

// The wide labelled button pinned to the screen's top-right (CONFIG.ui.fullscreen geometry); only y/h — and
// optionally the right margin — differ per screen (header heights).
function addFullscreenButtonWide(scene, y, h, right = CONFIG.ui.fullscreen.wideRight) {
  const F = CONFIG.ui.fullscreen;
  return addFullscreenButton(scene, { x: CONFIG.VIEW_W - right - F.wideW, y, w: F.wideW, h, depth: F.wideDepth });
}
