// Boot.

// The hero and projectile sheets are embedded images (src/sprites.js); decode them before any scene needs them.
let game;
SpriteBank.preload().then(() => { game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  width: CONFIG.VIEW_W,
  height: CONFIG.VIEW_H,
  backgroundColor: '#0b0d12',
  scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
  render: { antialias: true, roundPixels: true },   // Phaser 4 defaults roundPixels to false; keep the v3 look
  disableContextMenu: true,
  scene: [MenuScene, LoadingScene, GameScene, UIScene, GameOverScene, WikiScene, LobbyScene, MapEditorScene],
}); });
