# Castle Defense

A top-down 2D castle defense game built with Phaser 4. Pick a hero (Warrior, Mage or Archer), take three skills and an ultimate, and hold your Keep against 30 waves coming down three lanes. Wave 30 brings a final boss. You win by clearing it and lose if the Keep falls. Up to 3 players can play together online, or you can fill the party with bots.

There are no asset files: the sprites are rendered by the tools in `tools/` and embedded as base64, and all sound is synthesized. That's why the game runs from a local file.

## Play

Open `index.html` in a browser. Phaser loads from a CDN, so you need an internet connection. If the browser blocks local files, serve the folder:

```sh
python -m http.server   # then open http://localhost:8000
```

On the menu, pick a hero, 3 regular skills and 1 ultimate (or **RANDOM SKILLS**), then press **Enter** or **PLAY**. That opens the lobby, where every game starts:

- **START** (or **Enter**) plays. Alone, it's single player.
- **DIFFICULTY** (left of **MAP**) cycles **Normal**, **Hard** and **Nightmare** on each click. Normal is tuned so bot teams fall before wave 20. Hard and Nightmare make enemies toughen faster and bring elites more often. Your pick is saved, and in an online room the host's pick counts.
- **START** sits in the bottom-right corner, with **MAP** on its left. **MAP** picks the map: **Three Roads** (the default: the Keep in the south, three paved roads meeting in a central plaza between two lakes), **The Long Road** (one big road from the east to the Keep in the west, over one bridge: its three lanes share the road, so every enemy comes down the same line), **River Crossing** (the Keep in the south, three lanes crossing the river from the north) or **Canyon Fords** (the Keep in the west, three lanes fording one river through rocky canyons). The lobby remembers your pick; in an online room the host picks the map for everyone.
- **+ ADD BOT** adds a bot teammate (up to 2). For each bot you choose its hero and skills (**HERO & SKILLS** opens the hero and skill screen, **DONE** brings you back with the picks, **CANCEL** or **Esc** without them) and its playstyle (**STYLE** opens a list to pick from: Hero only, Turtle, Economy, Keep rush, Balanced, Idle hero, each with what it does), which decides what it builds. **X** removes it. The lobby remembers your bots.
- With bots in the party the game plays by the online co-op rules (see below).
- Each bot holds its own lane and keeps away from the lane you are in. While a boss is alive the bots team up on it, unless enemies in their own lane are attacking a structure or getting close to the Keep. Between waves they wait with their lane's creeps, in front of the lane's outermost standing tower.
- **Online co-op** is below the party: type your name, then **CREATE ROOM** or **JOIN**.

## Controls

| Input | Action |
|---|---|
| Right-click | Move the hero, or attack the enemy you click |
| A + left-click | Attack-move |
| S | Stop |
| Q / W / E / R | Skills (R is the ultimate). Aimed skills: press the key, then left-click to cast. |
| Space | Lock or unlock the camera on the hero. When unlocked, pan with the screen edges, middle-drag or the minimap. |
| Mouse wheel | Zoom in and out (about the cursor) |
| V, 1–4 | Build panel. Arrow Tower / Cannon / Frost Tower / Gold Mine |
| Left-click | Select a building or the Keep (upgrade or sell), or inspect a unit |
| U | Upgrade the Keep |
| P / Esc | Pause · **M** mutes |

You can rebind everything except the skills under **CONTROLS** on the menu or the pause screen.

## How it plays

- **Waves:** a new wave comes 8 s after the last one is cleared. Clicking **SKIP** starts it right away and pays gold for the time left, and **AUTO** skips every wait for you. Every 5th wave brings a boss (there are five types, each with telegraphed attacks; the Ravager's charge smashes straight through your buildings). Past wave 5 every enemy gets steadily tougher, and from about wave 15 the climb is steep: bot teams fall before wave 20, and getting further takes skilled play. A red arrow at the screen edge points to each boss that is off screen. A wave still alive after 150 s starts dealing more damage over time.
- **Elites:** from wave 8 some enemies come as elites: bigger, tougher, ringed in colour, with their traits named above them. **Hasted** ones move and attack faster, **Shielded** ones carry a shield (blue ring) that soaks hits first, **Vampiric** ones heal from the damage they deal, and **Explosive** ones blow up shortly after dying, so step out of the orange ring. From wave 11, every wave without a boss also brings a **Lieutenant**: a mini-boss elite with two traits leading one lane.
- **Wave modifiers:** from wave 6, every 3rd wave without a boss is **Frenzied** (enemies attack and move faster), **Armored** (heavy armor) or a **Swarm** (twice the enemies at half the health). The wave announces its modifier when it starts.
- **Enemy roles:** enemy Archers back away from heroes and creeps that get close, Sappers go for Gold Mines first, and Shamans hang back behind the front line.
- **Lanes:** each lane has allied towers and creeps that march out of the Keep. After a wave the surviving creeps hold in front of their lane's outermost standing tower, and the next wave's creeps walk out to join them before the lane marches. While any lane tower stands, the Keep can't be damaged.
- **Gold** comes from a passive trickle, kills, wave clears and Gold Mines. You spend it on buildings, building upgrades, Keep levels and item re-rolls. Buildings block enemies, but you can't place one that would wall off the route to the Keep. Your heroes, creeps and summons walk straight through buildings.
- **Keep levels:** one unlocks every 5 waves. Each level strengthens the Keep, your creeps and the lane towers.
- **Hero:** a dead hero respawns at its spawn point after 5 s plus 1 s per level (at most 20 s), plus 0.75 s for every wave past 10. Clearing a wave levels your hero up. Each level-up offers an item choice, and every 5th level also upgrades one of your skills (two upgrades per skill). There's no mana, only cooldowns.
- **Score:** your best score is saved in the browser.

## Online co-op

Needs Node 22+. There's nothing to install.

1. Start the server: `node server/server.mjs` (serves on `http://localhost:8080`).
2. Share it with a free Cloudflare quick tunnel. Install it with `winget install --id Cloudflare.cloudflared`, then run `cloudflared tunnel --url http://localhost:8080`, and send your friends the `https://….trycloudflare.com` link it prints.
3. Everyone opens the link, clicks **PLAY**, and in the lobby's online section types a name. The host clicks **CREATE ROOM** and shares the 4-letter code, friends **JOIN** with it, everyone clicks **READY**, and the host clicks **START**.

How co-op (online, or local with bots) differs from single player:
- Each player has their own gold. The team earns what one solo player would: the passive trickle, bounties, wave payouts and every Gold Mine (whoever built it) are split evenly between the players.
- Nothing pauses and the waits between waves can't be skipped.
- Waves scale with the number of players, and a whole wave spawns within 10 s. The start is easy, and the difficulty climbs steeply toward wave 30.
- Every hero shows its player's name, and an arrow at the screen edge points to each teammate who is off screen.
- If someone drops, they can **REJOIN** and keep their seat.

Server options: `--port N`, and `--grace S` to keep an empty room alive for S seconds.

## Development

Plain JavaScript with no build step. Scripts load in order from `index.html`, so register new files there. All balance numbers are in `src/config.js`. See `CLAUDE.md` for the architecture.

The maps live in `src/map.js` (`MAPS`, the first is the default) and are edited in game with **MAP EDITOR** on the menu. The second toolbar row picks the map to edit (**◂ ▸**) and adds (**New map**, a copy of the current one), renames, describes or deletes maps; the name and description are what the lobby shows. Then paint terrain, drag the Keep, enemy spawns and lane towers, and place each lane's creep rally point (**Rally**, Tab picks the lane) and each player's hero spawn and respawn point (**Hero**, Tab picks the player). **Save** (Ctrl+S) rewrites `src/map.js` with every map. When the game is served by `node server/server.mjs` and opened on the same computer, Save writes the file directly with no prompt. Otherwise (opened from `file://` or another server) it asks for `src/map.js` once in Chrome or Edge and saves there after that, and in other browsers it downloads `map.js` for you to copy over. **Ctrl+Shift+S** always asks for the file.

```sh
node tools/sim.mjs --quick                  # headless balance simulation (reports in .verify/artifacts/), with an
                                            # "ai:" column: wasted skill casts, idle hero time, boss telegraph damage
                                            # taken, enemy retargets per minute, creeps off their lane
node tools/sim.mjs --hero mage --players 2  # narrow it to a hero, or run co-op bots
node tools/sim.mjs --quick --map canyon     # play another map (a MAPS id; default: the first)
node tools/sim.mjs --quick --difficulty hard   # play another difficulty (default: normal)
node tools/sim.mjs --quick --set sim.bot.retreatHp=0.3   # try a different CONFIG number without editing the file
node server/test-clients.mjs                # co-op server tests
node tools/hero3d/build.mjs mage            # re-render a hero sheet
node tools/ase2sprites.mjs                  # regenerate src/sprites.js
node tools/world3d/build.mjs                # regenerate src/world-sprites.js
```

```
src/scenes/    menu, game, HUD, lobby, wiki, game over, map editor
src/entities/  heroes, enemies, bosses, creeps, buildings, towers, Keep
src/heroes/    the three heroes' skills
src/systems/   waves, pathing, combat, economy, items, networking
src/sim/       balance simulation bot and reports
server/        co-op server (WebSocket + rooms)
tools/         sim CLI and sprite renderers
```
