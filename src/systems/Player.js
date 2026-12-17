// One player of the run (GameScene.players; scene.me is the one this client controls): a hero, a wallet and the
// hero's level-up choices. Built from a party entry { name, hero, skills, bot, strategy }; `bot` puts a SimBot on the
// hero (every player of a sim run, the lobby's local bots and the ?players=N dev teammates in the browser), spending by
// `strategy` (a CONFIG.sim.strategies key, the lobby's playstyle; CONFIG.coop.botStrategy without one).

class Player {
  constructor(scene, id, entry) {
    this.scene = scene;
    this.id = id;
    this.name = entry.name || 'Player ' + (id + 1);   // an online seat's name (the building panel shows owners by it)
    this.heroKey = entry.hero;
    this.strategy = entry.strategy || null;   // a local bot's playstyle
    this.loadout = Hero.loadout(entry.hero, entry.skills);   // skill ids in SKILL_KEYS order (Q/W/E regular, R ultimate)
    const spot = Player.spawnPoint(id);   // its own spawn point (the map's `heroes`), at creation and on respawn
    this.hero = new Hero(scene, this.heroKey, this.loadout, spot.x, spot.y);
    this.hero.player = this;
    this.hero.spot = spot;
    this.economy = new Economy(scene, this, CONFIG.startGold);
    this.picks = new ItemPicks(scene, this);
    this.ascension = new Ascension(scene, this);
    this.relics = new Relics(scene, this);
    this.bot = null;          // SimBot, set by GameScene once the world exists
    this.matchStats = null;   // MatchStats, set by GameScene once the players exist
  }

  // Player `id`'s hero spawn and respawn point in px: the map's `heroes[id]` (map editor: Hero tool), else the first one.
  static spawnPoint(id) {
    const h = CONFIG.map.heroes, s = h[id] || h[0];
    return { x: CONFIG.px(s.x), y: CONFIG.px(s.y) };
  }

  // Pad a party to at least `min` players with bot teammates (picking unused heroes first).
  static fillParty(party, min = CONFIG.coop.minPlayers) {
    const out = party.map(e => Object.assign({}, e));
    const heroes = Object.keys(CONFIG.heroes);
    while (out.length < min) {
      const used = out.map(p => p.hero);
      const hero = heroes.find(h => !used.includes(h)) || heroes[out.length % heroes.length];
      const defSkills = Object.values(CONFIG.sim.loadouts[hero] || {})[0];
      out.push({
        name: 'Bot ' + (out.length + 1),
        hero,
        skills: Hero.loadout(hero, defSkills),
        bot: true,
        strategy: CONFIG.coop.botStrategy,
      });
    }
    return out;
  }

  // This screen's player: its feedback (sounds, gold pop-ups, refusals) plays here. On the online server that is the
  // player whose command is running (server/room.mjs sets scene.me), and player 0 otherwise, so feedback every player
  // shares (a level-up, a bounty) is recorded once for everyone.
  get isLocal() { return this === this.scene.me; }

  get color() { return CONFIG.playerColor(this.id); }
  get colorCss() { return '#' + this.color.toString(16).padStart(6, '0'); }

  // The party entry that rebuilds this player (GameOverScene's retry).
  get entry() { return { name: this.name, hero: this.heroKey, skills: this.loadout, bot: !!this.bot, strategy: this.strategy }; }

  // One level per cleared wave (WaveManager.clearWave), no max: a full heal, an ascension point every
  // ascensionEvery levels, then an item pick.
  levelUp() {
    const h = this.hero, sc = this.scene;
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
    if (this.isLocal) Sfx.play('levelup');
    sc.events.emit('levelUp', h.level, this);
    if (h.level % CONFIG.heroCommon.ascensionEvery === 0) this.ascension.grant();
    if (this.relics && this.relics.pending > 0 && !this.relics.choices && !this.ascension.choices) this.relics.offer();
    this.picks.grant();
  }
}
