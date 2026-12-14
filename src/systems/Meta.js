// Persistent meta-progression (medals, skins, lifetime stats) and deterministic Daily Challenge.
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
      maxThreatWon: d.maxThreatWon || 0,
      totalKills: d.totalKills || 0,
      unlocked: Array.isArray(d.unlocked) ? d.unlocked : [],
      skins: d.skins || {},
      dailyBest: d.dailyBest || {},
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

  // Deterministic PRNG for daily seeds and chaos loadouts.
  rng(seed) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  },

  shuffle(arr, r = Math.random) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(r() * (i + 1));
      const tmp = a[i]; a[i] = a[j]; a[j] = tmp;
    }
    return a;
  },

  todayStr() {
    const d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  },

  hashStr(s) {
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  },

  // Deterministic daily match: map, difficulty, 2 mutators, and seed from YYYY-MM-DD.
  dailyMatch(dateStr = this.todayStr()) {
    const seed = this.hashStr('litoral-daily-' + dateStr);
    const r = this.rng(seed);
    const map = MAPS[Math.floor(r() * MAPS.length)].id;
    const diffs = Object.keys(CONFIG.difficulty);
    const difficulty = diffs[Math.floor(r() * diffs.length)];
    const mutKeys = this.shuffle(Object.keys(CONFIG.mutators), r);
    return { map, difficulty, mutators: mutKeys.slice(0, 2), seed, daily: dateStr };
  },

  dailyBestScore(dateStr = this.todayStr()) {
    return this.load().dailyBest[dateStr] || 0;
  },

  // Evaluate a completed run (GameScene.showResults): updates stats, daily best, and checks medals.
  evaluateRun(data) {
    const m = this.load(), s = data.stats || {};
    m.totalKills += data.kills || 0;
    const reached = data.reached || data.waves || 0;
    if (reached > m.maxEndlessWave && (data.won || (s.endlessWave || 0) > 0)) {
      m.maxEndlessWave = Math.max(m.maxEndlessWave, reached);
    }
    if (data.daily) {
      m.dailyBest[data.daily] = Math.max(m.dailyBest[data.daily] || 0, data.score || 0);
    }

    const newlyUnlocked = [];
    const check = (id, cond) => { if (cond && this.unlock(id)) newlyUnlocked.push(id); };

    if (data.won) {
      m.winsByHero[data.hero] = (m.winsByHero[data.hero] || 0) + 1;
      const mapId = s.mapId || CONFIG.map.id;
      m.winsByMap[mapId] = (m.winsByMap[mapId] || 0) + 1;
      const threat = s.threat || 0;
      if (threat > m.maxThreatWon) m.maxThreatWon = threat;

      check('win_any', true);
      check('win_hard', (s.difficulty || CONFIG.difficultyId) === 'hard');
      check('win_all_heroes', Object.keys(CONFIG.heroes).every(h => (m.winsByHero[h] || 0) > 0));
      check('threat_4', threat >= 4);
      check('all_maps', MAPS.every(mp => (m.winsByMap[mp.id] || 0) > 0));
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
