// Every action a player takes in a running game, as a plain message: { c, ...fields }. The browser's input and HUD
// buttons send them through GameScene.act (run here for a local game, sent to the online room otherwise), and the
// online server (server/room.mjs) runs the ones its players send, so both go through the same checks and the same
// Player-taking methods. Ids are Unit / structure ids (the online snapshots name things by them).

const Commands = {
  // name → { args: field checks (the boundary: anything else is refused), run(scene, player, msg) }
  table: (() => {
    const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
    const isInt = (v) => Number.isInteger(v);
    const isKey = (v) => SKILL_KEYS.includes(v);
    const isType = (v) => typeof v === 'string' && Object.hasOwn(CONFIG.buildings, v) && CONFIG.buildings[v].key != null;
    const isLevel = (v) => isInt(v) && v >= 1 && v <= Building.maxLevel();
    const isBool = (v) => typeof v === 'boolean';
    const isSpec = (v) => v === 'a' || v === 'b';
    const opt = (ok) => (v) => v === undefined || ok(v);
    const byId = (list, id) => list.find(o => o.alive && o.id === id) || null;
    return {
      move: { args: { x: isNum, y: isNum }, run: (sc, p, m) => p.hero.commandMove(m.x, m.y) },
      attack: { args: { id: isInt }, run: (sc, p, m) => { const e = byId(sc.enemies, m.id); if (e) p.hero.commandAttack(e); } },
      attackMove: { args: { x: isNum, y: isNum }, run: (sc, p, m) => p.hero.commandAttackMove(m.x, m.y) },
      stop: { args: {}, run: (sc, p) => p.hero.commandStop() },
      // native jetpack (fixed key D, all mechs): start the flight toward (x, y) and steer its cursor target
      jetpack: { args: { x: isNum, y: isNum }, run: (sc, p, m) => p.hero.commandJetpack(m.x, m.y) },
      jetSteer: { args: { x: isNum, y: isNum }, run: (sc, p, m) => p.hero.setJetTarget(m.x, m.y) },
      // an aimed skill's confirm or an instant skill's press; `id`: the enemy a target skill was aimed at (its
      // position on the sender's screen lags the room's)
      cast: {
        args: { key: isKey, x: isNum, y: isNum, id: opt(isInt) },
        run: (sc, p, m) => { const t = m.id != null && byId(sc.enemies, m.id); return p.hero.tryCast(m.key, t ? t.x : m.x, t ? t.y : m.y); },
      },
      // x, y: the world point clicked (the footprint's top-left tile); level: what the sender's MAX toggle buys;
      // auto (here and in upgrade): that toggle is on, so level 3 comes specialized
      place: {
        args: { type: isType, x: isNum, y: isNum, level: opt(isLevel), auto: opt(isBool) },
        run: (sc, p, m) => sc.build.place(m.type, sc.pathing.tileOf(m.x), sc.pathing.tileOf(m.y), p, m.level, m.auto),
      },
      upgrade: { args: { id: isInt, auto: opt(isBool) }, run: (sc, p, m) => sc.build.upgradeBuilding(m.id === sc.keep.id ? sc.keep : byId(sc.buildings, m.id), p, m.auto) },
      specialize: { args: { id: isInt, spec: isSpec }, run: (sc, p, m) => sc.build.specialize(byId(sc.buildings, m.id), m.spec) },
      sell: { args: { id: isInt }, run: (sc, p, m) => sc.build.sellBuilding(byId(sc.buildings, m.id), p) },
      keepUpgrade: { args: {}, run: (sc, p) => sc.upgradeKeep(p) },
      pickItem: { args: { i: isInt }, run: (sc, p, m) => !!p.picks.choices && p.picks.pick(p.picks.choices[m.i]) },
      reroll: { args: {}, run: (sc, p) => p.picks.reroll() },
      ascend: { args: { key: isKey }, run: (sc, p, m) => p.ascension.pick(m.key) },
      pickRelic: { args: { i: isInt }, run: (sc, p, m) => !!p.relics && !!p.relics.choices && p.relics.pick(p.relics.choices[m.i]) },
      continueEndless: { args: { go: isBool }, run: (sc, p, m) => { if (sc.victoryPending) m.go ? sc.continueEndless() : sc.finishVictory(); } },
    };
  })(),

  // Runs message `m` for `player` after checking its fields; returns what the method returned, or undefined when
  // the message is refused.
  run(scene, player, m) {
    const c = m && typeof m.c === 'string' && Object.hasOwn(this.table, m.c) && this.table[m.c];
    if (!player || !c) return undefined;
    for (const k in c.args) if (!c.args[k](m[k])) return undefined;
    return Feel.as(player.hero.id, () => c.run(scene, player, m));   // its effects are that player's
  },
};
