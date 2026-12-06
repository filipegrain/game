# Castle Defense

A top-down 2D castle defense prototype built with Phaser 4. You control a hero (Warrior, Mage or Archer) MOBA-style, with three skills you pick from six, build towers, upgrade your Keep, pick items as you level up, and hold off 30 waves that come down three lanes across a river, the last led by a final boss. Allied creeps march out of your lane towers. You win by clearing wave 30 and lose when the Keep falls. Up to 3 friends can play together online.

Heroes, enemies, buildings and terrain are rendered sprites (the hero sheets come from `assets/sprites/`, everything else is raymarched from SDF models by the tools in `tools/`). They are embedded as base64 in `src/sprites.js` and `src/world-sprites.js`, so the game still runs from a local file. All sounds are synthesized; there are no audio assets.

## Play

There's nothing to install or build. Open `index.html` in a browser. An internet connection is needed because Phaser loads from a CDN.

If your browser refuses to run it from a local file, serve the folder instead:

```sh
python -m http.server
# then open http://localhost:8000
```

Pick a hero card in the top strip, pick 3 of the 9 skills below (or click **RANDOM SKILLS**), then press **Enter** or click **START**.

## Controls

Keys below are defaults; **CONTROLS** in the menu rebinds Attack-move, Stop, Build, Upgrade Keep, camera lock, Pause and Mute (skills stay on Q/W/E).

**Hero**
| Input | Action |
|---|---|
| Right-click | Move (hold to keep following the cursor) / attack a clicked enemy |
| A + left-click | Attack-move |
| S | Stop |
| Q / W / E | Your three skills, in the order you picked them. Aimed skills: press the key, then left-click (right-click / Esc / same key cancels). Instant skills fire on the key toward the cursor. |

**Camera**
| Input | Action |
|---|---|
| (default) | Free: push the mouse to a screen edge, middle-drag, or left-click the minimap |
| Space | Toggle camera lock: follow the hero (the Keep while the hero is dead) |
| Minimap | Right-click to move the hero |

**Base & economy**
| Input | Action |
|---|---|
| V | Toggle the build panel |
| 1–4 | Place Arrow Tower / Cannon / Frost Tower / Gold Mine |
| Left-click | Inspect a unit, or select a building / the Keep (upgrade, sell) |
| U | Upgrade the Keep |

**Other:** **P** or **Esc** pauses (Esc first cancels placing, aiming or a selection); the pause screen has the same CONTROLS panel as the menu. **M** mutes.

## How it plays

- **Map:** the Keep sits west of a river. Three lanes cross it on bridges and branch through a forest to three enemy spawns in the east. Rocks, trees and the river block movement. The tile grid lives in `src/map.js` and is hand-edited in-game with the Map Editor.
- **Waves:** the first wave comes after 10 s; each next one 20 s after the last is wiped out. **SKIP** in the top bar starts it now and pays 2× the seconds left in gold; **AUTO** skips that wait automatically. Wolves, brutes and the rest grow tougher every wave; waves 1-2 start with +50% HP that fades out by wave 10. Clearing a wave levels your hero up once (there is no XP). Wave 1 has 45 enemies and each wave adds 15. Every fifth wave is a boss wave: bosses spawn first in a random lane (distinct lanes for several bosses) and replace 30 regular enemies each. There are five bosses — Warlord, Necromancer, Stormcaller, Ravager and Siegebreaker — each with its own telegraphed mechanic, drawn from a bag so all five appear before one repeats. One boss from wave 5 and two from wave 25; the second arrives 35 s after the first. The Necromancer raises 10 skeletons at a time. Wave 30 is the final wave: it brings the Ashen Tyrant alone, a giant final boss that uses every other boss's skills, several at once. Clearing it wins the run. A wave still alive after 150 s enrages: its enemies hit 2% harder every second.
- **Lane towers and creeps:** each lane has 2–3 allied towers. When a wave starts, every lane is topped up to 4 creeps (survivors count; 1 archer per 4), plus one more per lane every 3 waves (up to 12). They leave the Keep and march down their lane toward the enemy spawn; with nothing nearby they hunt the closest enemy in their lane, then anywhere. Lanes keep getting creeps after their towers fall. Towers are never rebuilt. While any tower stands, the Keep is shielded and cannot be attacked; the last one to fall exposes it.
- **Buildings** go on any grass or dirt tile (not rocks, trees, the river or bridges). They block movement, so enemies attack the ones in their way. Sappers go straight for towers and buildings. A spot that would wall off every route to the Keep is refused. Towers regenerate 2% of their max HP per second, levelling one repairs it to full, and a small upgrade chip floats above each one (and each Gold Mine) so you can level it without selecting it. The **MAX** toggle under the build cards pays for the highest level your gold covers (up to level 3); the card and placement hint show the level and total price.
- **Keep levels (endless):** a new level unlocks every 5 waves (missed ones pile up) and costs more each time. Each level adds Keep HP (and repairs it to full) and makes creeps and lane towers stronger; from level 2 the Keep shoots arrows and from level 4 it repairs nearby structures, both growing every level. All buildings are available from the start.
- **Heroes:** the Warrior has the most HP and regen and cleaves everything in a half circle; the Mage is the fastest and most fragile and throws exploding fireballs; the Archer shoots fast arrows, each with a weaker second arrow at an enemy near the target. Each level adds HP, HP regen, attack speed, move speed and damage, at a rate that depends on the class. No level cap, and skills grow stronger every level. There is no mana, only cooldowns. Respawn takes 5 s plus your level, capped at 20 s.
- **Items:** every level-up offers a choice of items. Picking one you own levels it up, and owned items show up more often. There is no slot limit. Gold comes from a passive trickle, Gold Mines (per second and at each wave clear), kills, the wave-clear payout and skipping a wave interval; it only buys buildings and Keep levels.
- **Ascensions:** every 5th level you also take one of your three picked skills one tier up (each skill has two tiers), picked before the item.
- **Score:** based on waves, kills, hero level and time. The best score is saved in your browser.

## Play online (co-op)

Up to 3 players can defend the Keep together, each with their own hero (the same hero is allowed). One player runs the server on their PC and shares a link; the others only need a browser.

**What changes in co-op**
- Each player has their own gold. Every player gets the full bounty for every kill and the full wave payout; a Gold Mine pays only the player who built it. Anyone can upgrade any building, but only its owner can sell it.
- Nothing pauses: item and ascension picks open at the left edge while the game runs, and **Esc**/**P** opens a menu (mute, controls, wiki, quit) without stopping the game. The wait between waves can't be skipped.
- Waves grow with the team: 2 players face twice the enemies, 3 players three times, regular enemies get extra HP, and bosses get 2×/3× HP and damage.

**Host a game** (needs Node 22+; nothing to install with npm)

1. Start the server from the repo folder. It serves the game and the connection on one port:
   ```sh
   node server/server.mjs              # http://localhost:8080
   ```
2. Give your friends a public link with a [Cloudflare quick tunnel](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/do-more-with-tunnels/trycloudflare/) (free, no account). Install it once with `winget install --id Cloudflare.cloudflared`, then in a second terminal:
   ```sh
   cloudflared tunnel --url http://localhost:8080
   ```
   If `cloudflared` isn't found after installing, open a new terminal or run it by its full path (`"C:/Program Files (x86)/cloudflared/cloudflared.exe"`). It prints an address like `https://some-words.trycloudflare.com`. Send it to your friends. The address changes every time you start the tunnel, and the game is reachable only while both commands are running.
3. Everyone opens the link (you can use `http://localhost:8080`), picks a hero and skills on the menu, and clicks **PLAY ONLINE**.
4. The host types a name and clicks **CREATE ROOM**, then shares the 4-letter room code. Friends type a name and the code and click **JOIN**.
5. Everyone clicks **READY**; the host clicks **START**.

To end the session, stop both commands with Ctrl+C. PLAY ONLINE is greyed out when the game is opened as a local file: it must be loaded from the server.

**If someone drops:** the game keeps running and their hero stays in place. The game reconnects by itself for up to 60 s; after reloading the page, the menu offers **REJOIN** with the same seat, gold, items and buildings. A lobby seat is kept for 30 s.

**Server options:** `--port N` changes the port; `--grace S` keeps a room whose players all left for S seconds (default 60). The top bar shows updates per second and the round trip to the server.

**Future: always-on hosting.** The plan is to move the server to [Oracle Cloud Always Free](https://www.oracle.com/cloud/free/) (a free Arm VM), so friends can play without the host's PC running a tunnel. It needs Node on the VM, the repo, `node server/server.mjs` run as a start-on-boot service, the port opened in the VM's firewall and Oracle's security list, and HTTPS in front (for example a named Cloudflare Tunnel or Caddy) so the game is served on `https://` with `wss://`. Not done yet.

## Balance simulation

The simulation runs headless in Node (22+), no browser needed. A bot plays each hero, skill loadout (`CONFIG.sim.loadouts`), strategy and seed in the real game code at high speed, one worker thread per logical core.

```
node tools/sim.mjs --quick                             # every hero and loadout, CONFIG.sim.quick strategies and seeds
node tools/sim.mjs --hero mage --waves 30 --quick      # one hero
node tools/sim.mjs                                     # full sweep: every hero, loadout and strategy, CONFIG.sim.defaultSeeds
node tools/sim.mjs --hero archer --loadout siege --strategy turtle,economy --seeds 5
node tools/sim.mjs --profile --hero warrior --loadout bruiser --strategy turtle --seeds 1   # where the time goes
node tools/sim.mjs --hero warrior --seeds 2 --players 2   # co-op: 2 bot heroes in one game
```

It prints one line per build and strategy (waves cleared, how runs ended, hero deaths, what hit the Keep, damage by source) and writes the full report to `.verify/artifacts/` as `.md` and `.json`. The Markdown report shows waves cleared per class, per hero loadout and strategy, boss fight times, plus automatic balance flags and the full tables: damage share by source, building damage per gold, skill usage, hero and Keep damage taken, economy, Keep HP over time, item timings and every run. The JSON holds the raw data for diffing two balance passes. Bot behavior, strategies and flag thresholds are in `CONFIG.sim`.

## Development

- Plain JavaScript, no modules or build step. Files load in order through `<script>` tags in `index.html`, so add new files there.
- All balance numbers (stats, costs, cooldowns, wave scaling) live in `src/config.js`.

```
src/
  map.js           tile grid and markers (written by the in-game Map Editor)
  config.js        tunable numbers
  sprites.js       generated hero sheets (tools/ase2sprites.mjs; do not edit)
  world-sprites.js generated enemy/building/prop sprites (tools/world3d; do not edit)
  main.js          Phaser boot
  scenes/          Menu, Game (simulation), UI (HUD), GameOver, MapEditor
  sim/             balance simulation: runner, bot, recorder, report
  entities/        Unit base, Hero, Enemy, Boss (five telegraphed types), Ally (lane creeps), Building, Tower (lane towers), Keep, Projectile, sprite bodies
  heroes/          HeroKit base and the Warrior, Mage and Archer skill kits
  systems/         waves, pathing (flow fields), combat, economy, building, item picks, ascensions, leveling, terrain, game feel, keybinds, match stats
server/            online co-op: server.mjs (files + WebSocket + rooms), room.mjs (one game per room), ws.mjs, test-clients.mjs
assets/sprites/    hero .aseprite sheets (rendered by tools/hero3d) and projectiles
tools/
  sim.mjs          balance simulation CLI (Node stand-in for Phaser in tools/sim/)
  ase2sprites.mjs  assets/sprites → src/sprites.js
  hero3d/          SDF hero models, rig and animations → .aseprite sheets
  world3d/         SDF unit and prop models → src/world-sprites.js
```
