// One player's wallet (Player.economy): every player has their own gold.
// Gold arrives from five streams: a passive tick (CONFIG.economy.passive) plus the per-second tick of every Gold Mine
// (whoever built it), enemy bounties (GameScene.onEnemyKilled), the wave-clear payout (wave gold plus every mine's
// per-wave income) in WaveManager.payout, and skipping a wave interval (single player only). With N players each of
// those team streams is split: every wallet gets 1/N of what solo would pay (`share`), so the team earns as much as
// one solo player. Selling refunds the seller alone. The tick goes through `update`, so pause, hitstop and the
// level-up modals freeze it with everything else.

class Economy {
  constructor(scene, player, startGold) {
    this.scene = scene;
    this.player = player;
    this.gold = startGold;
    this.totalEarned = 0;
    this.tickAcc = 0;    // fractional gold carried between ticks (add() rounds)
    this.shareAcc = {};  // fractional gold carried between shared payouts, per source (addShare)
  }

  // This wallet's part of every team stream: diff.goldMul solo, goldScale[N-1] * diff.goldMul / N with N players.
  get share() {
    const n = this.scene.players.length;
    const goldMul = CONFIG.diff.goldMul ?? 1;
    return ((CONFIG.coop.goldScale && CONFIG.coop.goldScale[n - 1]) || 1) * goldMul / n;
  }

  // Gold per second: this wallet's share of the passive stream plus every living Gold Mine at its level's tick.
  get rate() {
    let r = CONFIG.economy.passive;
    for (const b of this.scene.buildings) if (b.alive && b.type === 'mine') r += b.mineTick ? b.mineTick() : CONFIG.economy.mineTick[b.level - 1];
    return r * this.share;
  }

  // Pay this wallet its share of `amount` (a team stream), carrying the fraction to the next payout of the same
  // source, so the match stats credit every gold to the stream it came from.
  addShare(amount, x, y, source) {
    const acc = (this.shareAcc[source] || 0) + amount * this.share;
    const whole = Math.floor(acc + 1e-9);   // 1e-9: 1/3 + 1/3 + 1/3 must pay its whole gold
    this.shareAcc[source] = acc - whole;
    this.add(whole, x, y, source);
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
    const sc = this.scene, mine = this.player.isLocal;
    this.gold += amount;
    this.totalEarned += amount;
    if (x != null && mine) Feel.floatText(x, y, '+' + amount + ' CR', '#ffd23f', 13, 700);
    sc.events.emit('goldChanged', amount, source, this.player);
    if (this.player.matchStats) this.player.matchStats.goldIn(source, amount);
    if (sc.recorder) sc.recorder.goldEarned(source, amount, this.player);
  }

  canAfford(cost) { return this.gold >= cost; }

  spend(cost, kind) {
    const sc = this.scene, mine = this.player.isLocal;
    if (this.gold < cost) {
      if (mine) { Sfx.play('error'); sc.events.emit('notice', 'Créditos insuficientes'); }
      return false;
    }
    this.gold -= cost;
    sc.events.emit('goldChanged', -cost, kind, this.player);
    if (this.player.matchStats) this.player.matchStats.goldOut(kind, cost);
    return true;
  }
}
