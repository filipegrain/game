// Boot.

// The hero and projectile sheets are embedded images (src/sprites.js); decode them, and the icons
// (src/icons.js), before any scene needs them. index.html's boot overlay (window.BootLoader) shows the progress and
// is dismissed by MenuScene once the menu is built.
let game;
if (typeof Phaser === 'undefined') {
  if (window.BootLoader) window.BootLoader.fail('Não foi possível carregar o motor gráfico (Phaser). Verifique sua conexão.');
} else {
  Resolution.install();
  const boot = window.BootLoader, part = { sprites: [0, 1], icons: [0, 1] };
  const report = () => {
    const done = part.sprites[0] + part.icons[0], total = part.sprites[1] + part.icons[1];
    if (boot) boot.set(62 + done / total * 32, 'DECODIFICANDO SPRITES E ÍCONES...');
  };
  const track = (name) => (done, total) => { part[name] = [done, total]; report(); };
  Promise.all([SpriteBank.preload(track('sprites')), Icons.preload(track('icons'))]).then(() => {
    if (boot) boot.set(96, 'PREPARANDO MENU PRINCIPAL...');
    game = new Phaser.Game({
      type: Phaser.AUTO,
      parent: 'game',
      width: CONFIG.RENDER_W,     // the layout stays CONFIG.VIEW_W × VIEW_H: cameras zoom by Resolution.scale
      height: CONFIG.RENDER_H,
      backgroundColor: '#0b0d12',
      scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
      render: { antialias: false, pixelArt: true, roundPixels: true },   // crisp 2D pixel art
      disableContextMenu: true,
      scene: [MenuScene, LoadingScene, GameScene, UIScene, GameOverScene, WikiScene, LobbyScene, MapEditorScene],
    });
  }).catch(err => { console.error('[boot]', err); if (boot) boot.fail('Erro ao iniciar o jogo: ' + (err && err.message || err)); });
}
