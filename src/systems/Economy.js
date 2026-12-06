// Gold and run statistics.
// Gold arrives from five streams: a passive tick (CONFIG.economy.passive) plus every Gold Mine's per-second tick,
// enemy bounties, the wave-clear payout (wave gold + mine income) in WaveManager.payout, and skipping a wave interval.
// The tick goes through `update`, so pause, hitstop and the level-up modals freeze it with everything else.

class Economy {
  constructor(scene, startGold) {
    this.scene = scene;
    this.gold = startGold;
    this.kills = 0;
    this.totalEarned = 0;
    this.tickAcc = 0;   // fractional gold carried between ticks (add() rounds)
  }

  // Gold per second: the passive stream plus each living Gold Mine at its level's tick.
  get rate() {
    let r = CONFIG.economy.passive;
    for (const b of this.scene.buildings) if (b.alive && b.type === 'mine') r += CONFIG.economy.mineTick[b.level - 1];
    return r;
  }

  // Called from GameScene.step: accumulate the rate and pay whole gold only.
  update(dt) {
    this.tickAcc += this.rate * dt;
    const whole = Math.floor(this.tickAcc);
    if (whole <= 0) return;
    this.tickAcc -= whole;
    this.add(whole, null, null, 'tick');
  }

  add(amount, x, y, source) {
    amount = Math.round(amount);
    if (amount <= 0) return;
    this.gold += amount;
    this.totalEarned += amount;
    if (x != null) Feel.floatText(x, y, '+' + amount + 'g', '#ffd23f', 13, 700);
    this.scene.events.emit('goldChanged', amount, source || (x != null ? 'payout' : 'add'));
    if (this.scene.matchStats) this.scene.matchStats.goldIn(source, amount);
    if (source === 'tick' && this.scene.recorder) this.scene.recorder.goldEarned('tick', amount);
    else if (source === 'skip' && this.scene.recorder) this.scene.recorder.goldEarned('skip', amount);
  }

  canAfford(cost) { return this.gold >= cost; }

  spend(cost, kind) {
    if (this.gold < cost) {
      Sfx.play('error');
      this.scene.events.emit('notice', 'Not enough gold');
      return false;
    }
    this.gold -= cost;
    this.scene.events.emit('goldChanged', -cost);
    if (this.scene.matchStats) this.scene.matchStats.goldOut(kind, cost);
    return true;
  }
}
