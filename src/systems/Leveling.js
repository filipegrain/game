// Hero levels: one per cleared wave (WaveManager.clearWave). No max level.

class Leveling {
  constructor(scene, hero) {
    this.scene = scene;
    this.hero = hero;
  }

  levelUp() {
    const h = this.hero;
    h.level++;
    h.recalcStats();
    if (h.alive) {
      h.hp = h.maxHp;
      Feel.ring(h.x, h.y, 120, 0xffd23f, { from: 10, duration: 600, width: 6, fill: true });
      Feel.ring(h.x, h.y, 70, 0xffffff, { from: 10, duration: 400, width: 3 });
      Feel.burst(h.x, h.y, 0xffd23f, 24);
      Feel.floatText(h.x, h.y - 40, 'LEVEL ' + h.level, '#ffd23f', 22, 1200);
      Feel.popScale(h.gfx, 1.5, 140);
    }
    Sfx.play('levelup');
    this.scene.events.emit('levelUp', h.level);
    if (h.level % CONFIG.heroCommon.ascensionEvery === 0) this.scene.ascension.grant();
    this.scene.picks.grant();
  }
}
