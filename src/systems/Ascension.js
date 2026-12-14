// Skill ascensions: every CONFIG.heroCommon.ascensionEvery levels the hero takes one of the picked skills
// one tier up (CONFIG.skills[hero][id].up holds the upgrades, up to CONFIG.heroCommon.ascensionMax of them).
// Choices are every picked skill below ascensionMax: no RNG, no skip. Per player (Player.ascension); in single
// player GameScene freezes while a choice is open, and items are offered after it.

class Ascension {
  constructor(scene, player) {
    this.scene = scene;
    this.player = player;
    this.hero = player.hero;
    this.pending = 0;    // level milestones not yet spent
    this.choices = null; // skill keys (Q/W/E) on offer, or null
  }

  tier(key) { return this.hero.skillTiers[key] || 0; }

  // The upgrade a key would take next, or null when maxed.
  next(key) {
    const base = this.hero.skillDefs[key];
    return (base.up && base.up[this.tier(key)]) || null;
  }

  grant() {
    this.pending++;
    if (!this.choices) this.offer();
  }

  offer() {
    const out = SKILL_KEYS.filter(k => this.tier(k) < CONFIG.heroCommon.ascensionMax);
    if (!out.length) return;   // every picked skill is maxed: keep the point banked instead of dropping it
    this.choices = out;
    if (this.player.bot) { this.pick(this.player.bot.chooseAscension(out)); return; }
    Sfx.play('ready');
    this.scene.events.emit('ascensionChoices', out, this.player);
  }

  pick(key) {
    if (!this.choices || !this.choices.includes(key)) return false;
    const h = this.hero, up = this.next(key);
    if (!up) return false;
    h.skillTiers[key] = this.tier(key) + 1;
    if (this.scene.recorder) this.scene.recorder.spent('skills', 0, 'ascension', h.skillIds[key], h.skillTiers[key]);
    if (this.player.isLocal) Sfx.play('buy');
    if (h.alive) {
      Feel.ring(h.x, h.y, 110, 0xffd23f, { from: 10, duration: 500, width: 6, fill: true });
      Feel.burst(h.x, h.y, h.color, 18);
      Feel.floatText(h.x, headY(h) - 26, up.name.toUpperCase(), '#ffd23f', 16, 1200);
    }
    this.choices = null;
    this.pending--;
    this.scene.events.emit('skillAscended', key, h.skillTiers[key], this.player);
    if (this.pending > 0) this.offer();
    else if (this.player.relics && this.player.relics.pending > 0 && !this.player.relics.choices) {
      this.player.relics.offer();
    } else {
      const picks = this.player.picks;   // ascensions and relics come first, then the level-up item
      if (picks && picks.pending > 0 && !picks.choices) picks.offer();
    }
    return true;
  }
}
