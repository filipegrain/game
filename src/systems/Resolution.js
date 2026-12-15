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
