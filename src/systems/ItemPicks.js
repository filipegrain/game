// Level-up item picks: each level-up offers CONFIG.itemPickCount distinct items from the hero's pool (the items
// whose `heroes` list names it, or that have none), leaving out
// items whose capped stats (CONFIG.itemCaps) are all at their cap already. Picking an owned item levels it up. Owned
// items are weighted up by level. The offer can be re-rolled for gold (CONFIG.itemReroll), dearer each time in a run.
// Per player (Player.picks). In single player GameScene pauses while a pick is open; in co-op the game runs on.

class ItemPicks {
  constructor(scene, player) {
    this.scene = scene;
    this.player = player;
    this.hero = player.hero;
    this.pending = 0;      // level-ups not yet picked
    this.choices = null;   // item keys on offer, or null
    this.rerolls = 0;      // re-rolls bought this run
  }

  level(key) { return this.hero.itemLevels[key] || 0; }

  pool() {
    return CONFIG.itemOrder.filter(k => ItemPicks.heroes(k).includes(this.hero.heroKey) && !this.maxed(k));
  }

  // The heroes whose offers include the item (CONFIG.items[key].heroes, else every hero).
  static heroes(key) { return CONFIG.items[key].heroes || Object.keys(CONFIG.heroes); }

  // Every capped stat of the item is at its cap for the hero (an item without capped stats never is).
  maxed(key) {
    const caps = CONFIG.itemCaps, capped = Object.keys(CONFIG.items[key].stats).filter(k => k in caps);
    return capped.length > 0 && capped.every(k => this.hero.stats[k] >= caps[k] - 1e-9);
  }

  rerollCost() { const R = CONFIG.itemReroll; return Math.round(R.base * Math.pow(R.growth, this.rerolls)); }

  // A fresh offer for gold (the player's button; the sim bot never re-rolls).
  reroll() {
    if (!this.choices || !this.player.economy.spend(this.rerollCost(), 'reroll')) return false;
    this.rerolls++;
    this.choices = this.roll();
    Sfx.play('buy');
    this.scene.events.emit('itemChoices', this.choices, this.player);
    return true;
  }

  // Up to itemPickCount distinct items, weighted toward owned ones.
  roll() {
    const pool = this.pool(), out = [];
    while (out.length < CONFIG.itemPickCount && pool.length) {
      const w = pool.map(k => 1 + this.level(k) * CONFIG.itemPickOwnedWeight);
      let r = Math.random() * w.reduce((a, b) => a + b, 0), i = 0;
      while (i < pool.length - 1 && (r -= w[i]) > 0) i++;
      out.push(pool.splice(i, 1)[0]);
    }
    return out;
  }

  grant() {
    this.pending++;
    if (!this.choices) this.offer();
  }

  offer() {
    if (this.player.ascension.choices) return;   // ascension comes first in the same pause
    const out = this.roll();
    if (!out.length) { this.pending = 0; return; }   // every item is maxed: nothing left to offer
    this.choices = out;
    if (this.player.bot) { this.pick(this.player.bot.chooseItem(out)); return; }
    Sfx.play('ready');
    this.scene.events.emit('itemChoices', out, this.player);
  }

  pick(key) {
    if (!this.choices || !this.choices.includes(key)) return false;
    const h = this.hero, item = CONFIG.items[key];
    h.itemLevels[key] = this.level(key) + 1;
    h.recalcStats();
    if (this.scene.recorder) this.scene.recorder.spent('items', 0, 'item', key, h.itemLevels[key]);
    if (this.player === this.scene.me) Sfx.play('buy');
    if (h.alive) {
      Feel.burst(h.x, h.y, item.color, 10);
      Feel.floatText(h.x, h.y - 30, item.name + ' Lv ' + h.itemLevels[key], '#ffd23f', 14, 900);
    }
    this.choices = null;
    this.pending--;
    this.scene.events.emit('inventoryChanged', this.player);
    if (this.pending > 0) this.offer();
    return true;
  }
}
