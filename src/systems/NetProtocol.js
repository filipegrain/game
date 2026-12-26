// The online protocol's shared vocabulary. The room (server/room.mjs) encodes with it and the browser (NetWorld)
// decodes with it, so the two ends can't drift apart.
//   NetFlags:  a unit's status as one integer of bits (snapshot rows)
//   NetPose:   whose pose() the room sends (snapshot `po`)
//   NetEvents: the scene events a room forwards to its clients, each with how it is sent and how a client re-emits it

const NetFlags = {
  STUN: 1, SLOW: 2, FROZEN: 4, POLY: 8, TAUNT: 16, HASTE: 32, ARMOR: 64, INVULNERABLE: 128, VULNERABLE: 256, ENRAGED: 512,
  SHIELD: 1024, WARD: 2048, BUSY: 4096, WINDUP: 8192, JET: 16384, BASE_HEAL: 32768,   // heroes: an Aegis shield, a Runic Ward, a kit motion, a wind-up, the native jetpack flight, healing at the Base; SHIELD also a Shielded elite's

  of(u) {
    const s = u.status, F = NetFlags;
    return (s.stunT > 0 ? F.STUN : 0) | (s.slowT > 0 ? F.SLOW : 0) | (s.frozen ? F.FROZEN : 0) | (s.polyT > 0 ? F.POLY : 0)
      | (s.tauntT > 0 ? F.TAUNT : 0) | (s.hasteT > 0 || u.atkSpeedMul > 1 ? F.HASTE : 0) | (s.armorT > 0 ? F.ARMOR : 0)
      | (u.invulnerable ? F.INVULNERABLE : 0) | (s.vulnT > 0 || s.markT > 0 ? F.VULNERABLE : 0) | (u.enraged ? F.ENRAGED : 0)
      | (u.elite && u.shieldHp > 0 ? F.SHIELD : 0);
  },

  ofHero(h) {
    const F = NetFlags;
    return F.of(h) | (h.shieldHp > 0 ? F.SHIELD : 0) | (h.wardHp > 0 ? F.WARD : 0) | (h.kit.busy ? F.BUSY : 0) | (h.windupT > 0 ? F.WINDUP : 0)
      | (h.jetT > 0 ? F.JET : 0) | (h.baseHealing ? F.BASE_HEAL : 0);
  },
};

// Whose pose() the room sends: bosses, and shamans, whose heals a client can't foresee. Other puppets work theirs out (Enemy.pose).
const NetPose = { sent: u => u.isBoss || !!u.def.healEvery };

// name → {
//   send(x, ...args): on the room, with x = { sc, actor } (actor: the Player whose command is running, or null).
//     Returns { to?: Player (only that player hears it), a: [args] }, or null to keep it on the room. The room turns
//     units, structures and players in `a` into ids.
//   recv(net, a): on a client (net: NetWorld). Returns the args to emit it with on the client's scene, or null to
//     skip it. Without recv the event is emitted with `a` as it came.
// }
// Events not listed here (selection, build mode, cursor, pause, settings) are the local UI's and never leave the room.
const NetEvents = (() => {
  const playerOf = (sc, h) => sc.players.find(p => p.hero === h);
  const hero = (net, pid) => { const p = net.sc.players[pid]; return p ? [p.hero] : null; };
  const toOwner = (x, key, h) => ({ to: playerOf(x.sc, h), a: [key] });   // a skill's private HUD events
  const forMe = (net, a) => [...a, net.sc.me];   // a private HUD event: it was the local player's
  return {
    notice: { send: (x, msg) => ({ to: x.actor, a: [msg] }) },   // a command's notices reach the player who sent it
    waveStart: {
      send: (x, n, plan) => ({ a: [n, plan.count, plan.bossList.map(b => [b.type, b.lane]), plan.modifier || 0, plan.lieutenant ? 1 : 0] }),
      recv: (net, [n, count, bosses, modifier, lieutenant]) => [n, { count, bossList: bosses.map(([type, lane]) => ({ type, lane })), modifier, lieutenant }],
    },
    waveCleared: { send: (x, n, paid) => ({ a: [n, paid] }) },   // paid: what each player got, by player id
    levelUp: {
      send: (x, level, p) => ({ a: [level, p.id] }),
      recv: (net, [level, pid]) => (net.sc.players[pid] ? [level, net.sc.players[pid]] : null),
    },
    heroDied: { send: (x, h) => ({ a: [playerOf(x.sc, h).id] }), recv: (net, [pid]) => hero(net, pid) },
    heroRespawn: { send: (x, h) => ({ a: [playerOf(x.sc, h).id] }), recv: (net, [pid]) => hero(net, pid) },
    towerLost: { send: (x, t) => ({ a: [t.id] }), recv: (net, [id]) => [net.towers.get(id)] },
    buildingLost: { send: (x, b) => ({ a: [b.id] }), recv: (net, [id]) => [net.builds.get(id) || null] },
    buildingsChanged: { send: () => ({ a: [] }), recv: () => null },   // the client's own addBuilding / removeBuilding say it
    keepHit: { send: () => ({ a: [] }) },
    keepUpgraded: { send: (x, level) => ({ a: [level] }) },
    skillCast: {
      send: (x, key, h) => ({ a: [key, playerOf(x.sc, h).id] }),
      recv: (net, [key, pid]) => {
        const h = hero(net, pid);
        if (!h) return null;
        if (h[0].sprite) h[0].sprite.cast(h[0].skillDef(key));   // the cast animation, as Hero.tryCast plays it locally
        return [key, h[0]];
      },
    },
    skillReady: { send: toOwner, recv: (net, [key]) => [key, net.sc.me.hero] },
    skillDenied: { send: toOwner, recv: (net, [key]) => [key, net.sc.me.hero] },
    skillAscended: { send: (x, key, tier, p) => ({ to: p, a: [key, tier] }), recv: forMe },
    itemChoices: { send: (x, choices, p) => ({ to: p, a: [choices] }), recv: forMe },
    ascensionChoices: { send: (x, choices, p) => ({ to: p, a: [choices] }), recv: forMe },
    relicChoices: { send: (x, choices, p) => ({ to: p, a: [choices] }), recv: forMe },
    relicPicked: { send: (x, key, p) => ({ to: p, a: [key] }), recv: forMe },
    synergyUnlocked: { send: (x, id, p) => ({ to: p, a: [id] }), recv: forMe },
    mapEventChanged: { send: (x, ev) => ({ a: [ev] }) },
    victoryChoice: { send: () => ({ a: [] }) },
    inventoryChanged: { send: (x, p) => ({ to: p, a: [] }), recv: forMe },
    // the passive tick stays on the room (the gold itself comes in every snapshot)
    goldChanged: {
      send: (x, amount, source, p) => (source === 'tick' ? null : { to: p, a: [amount, source] }),
      recv: forMe,
    },
  };
})();
