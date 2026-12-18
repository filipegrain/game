// Persistent meta-progression (medals, skins, lifetime stats).
// Stored under `cd_meta` in localStorage (safe no-op when unavailable).

const META_KEY = 'cd_meta';

const Meta = {
  _cache: null,

  load() {
    if (this._cache) return this._cache;
    let d = {};
    try { d = JSON.parse(localStorage.getItem(META_KEY) || '{}') || {}; } catch (e) { d = {}; }
    this._cache = {
      winsByHero: d.winsByHero || {},
      winsByMap: d.winsByMap || {},
      maxEndlessWave: d.maxEndlessWave || 0,
      totalKills: d.totalKills || 0,
      unlocked: Array.isArray(d.unlocked) ? d.unlocked.filter(id => CONFIG.achievements.some(a => a.id === id)) : [],
      skins: d.skins || {},
    };
    return this._cache;
  },

  save() {
    try { localStorage.setItem(META_KEY, JSON.stringify(this.load())); } catch (e) { /* ignore */ }
  },

  hasMedal(id) { return this.load().unlocked.includes(id); },

  unlock(id) {
    const m = this.load();
    if (m.unlocked.includes(id)) return false;
    m.unlocked.push(id);
    this.save();
    return true;
  },

  skinFor(heroKey) {
    const id = this.load().skins[heroKey] || 'default';
    const def = CONFIG.skins[id];
    if (!def || (def.req && !this.hasMedal(def.req))) return 'default';
    return id;
  },

  unlockedSkins() {
    return Object.keys(CONFIG.skins).filter(id => !CONFIG.skins[id].req || this.hasMedal(CONFIG.skins[id].req));
  },

  cycleSkin(heroKey) {
    const list = this.unlockedSkins();
    const cur = this.skinFor(heroKey);
    const next = list[(list.indexOf(cur) + 1) % list.length] || 'default';
    this.load().skins[heroKey] = next;
    this.save();
    return next;
  },

  // Evaluate a completed run (GameScene.showResults): updates stats and checks medals.
  evaluateRun(data) {
    const m = this.load(), s = data.stats || {};
    m.totalKills += data.kills || 0;
    const reached = data.reached || data.waves || 0;
    if (reached > m.maxEndlessWave && (data.won || (s.endlessWave || 0) > 0)) {
      m.maxEndlessWave = Math.max(m.maxEndlessWave, reached);
    }

    const newlyUnlocked = [];
    const check = (id, cond) => { if (cond && this.unlock(id)) newlyUnlocked.push(id); };

    if (data.won) {
      m.winsByHero[data.hero] = (m.winsByHero[data.hero] || 0) + 1;
      const mapId = s.mapId || CONFIG.map.id;
      m.winsByMap[mapId] = (m.winsByMap[mapId] || 0) + 1;

      check('win_any', true);
      check('win_hard', (s.difficulty || CONFIG.difficultyId) === 'hard');
      check('win_all_heroes', Object.keys(CONFIG.heroes).every(h => (m.winsByHero[h] || 0) > 0));
      check('full_shield', (s.towersLost || 0) === 0);
      check('no_towers', (s.towersBuilt || 0) === 0);
    }
    check('endless_40', reached >= 40 && (data.won || (s.endlessWave || 0) >= 40));
    check('synergy_master', Array.isArray(s.synergies) && s.synergies.length >= 2);
    check('event_hunter', (s.eventsCompleted || 0) >= 3);

    this.save();
    return { newlyUnlocked };
  },
};
