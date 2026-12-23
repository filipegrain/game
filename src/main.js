// Boot.

// The hero and projectile sheets are embedded images (src/sprites.js); decode them, and the icons
// (src/icons.js), before any scene needs them.
let game;
Resolution.install();
Promise.all([SpriteBank.preload(), Icons.preload()]).then(() => { game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  width: CONFIG.RENDER_W,     // the layout stays CONFIG.VIEW_W × VIEW_H: cameras zoom by Resolution.scale
  height: CONFIG.RENDER_H,
  backgroundColor: '#0b0d12',
  scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
  render: { antialias: false, pixelArt: true, roundPixels: true },   // crisp 2D pixel art
  disableContextMenu: true,
  scene: [MenuScene, LoadingScene, GameScene, UIScene, GameOverScene, WikiScene, LobbyScene, MapEditorScene],
}); });
