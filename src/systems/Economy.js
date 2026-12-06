// One player's wallet (Player.economy): every player has their own gold.
// Gold arrives from five streams: a passive tick (CONFIG.economy.passive) plus the per-second tick of every Gold Mine
// this player owns, enemy bounties (every wallet gets the full bounty of every kill, GameScene.onEnemyKilled), the
// wave-clear payout (wave gold to every wallet, mine income to each mine's owner) in WaveManager.payout, and skipping
// a wave interval (single player only). The tick goes through `update`, so pause, hitstop and the level-up modals
// freeze it with everything else.

class Economy {
  constructor(scene, player, startGold) {
    this.scene = scene;
    this.player = player;
    this.gold = startGold;
    this.totalEarned = 0;
    this.tickAcc = 0;   // fractional gold carried between ticks (add() rounds)
  }

  // Gold per second: the passive stream plus each living Gold Mine of this player at its level's tick.
  get rate() {
    let r = CONFIG.economy.passive;
    for (const b of this.scene.buildings) if (b.alive && b.type === 'mine' && b.owner === this.player) r += CONFIG.economy.mineTick[b.level - 1];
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

  // source: 'tick' | 'skip' | 'bounty' | 'sell' | 'wave' | 'mines' (match stats and the sim report split by it).
  add(amount, x, y, source) {
    amount = Math.round(amount);
    if (amount <= 0) return;
    const sc = this.scene, mine = this.player === sc.me;
    this.gold += amount;
    this.totalEarned += amount;
    if (x != null && mine) Feel.floatText(x, y, '+' + amount + 'g', '#ffd23f', 13, 700);
    sc.events.emit('goldChanged', amount, source, this.player);
    if (sc.matchStats && mine) sc.matchStats.goldIn(source, amount);
    if (sc.recorder) sc.recorder.goldEarned(source, amount, this.player);
  }

  canAfford(cost) { return this.gold >= cost; }

  spend(cost, kind) {
    const sc = this.scene, mine = this.player === sc.me;
    if (this.gold < cost) {
      if (mine) { Sfx.play('error'); sc.events.emit('notice', 'Not enough gold'); }
      return false;
    }
    this.gold -= cost;
    sc.events.emit('goldChanged', -cost, kind, this.player);
    if (sc.matchStats && mine) sc.matchStats.goldOut(kind, cost);
    return true;
  }
}
