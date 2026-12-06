# Castle Defense

A top-down 2D castle defense prototype built with Phaser 4. You control a hero (Warrior, Mage or Archer) MOBA-style, with three skills you pick from nine, build towers, upgrade your Keep, pick items as you level up, and hold off endless waves that come down three lanes across a river. Allied creeps march out of your lane towers, and the run ends when the Keep falls.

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
| Q / W / E | Your three skills, in the order you picked them. Aimed skills: press the key, then left-click (right-click / Esc / same key cancels). Instant skills fire on the key toward the cursor. Arcane Orb: press again to burst it |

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
- **Waves:** the first wave comes after 10 s; each next one 20 s after the last is wiped out. **SKIP** in the top bar starts it now and pays 2× the seconds left in gold; **AUTO** skips that wait automatically. Wolves, brutes and the rest grow tougher every wave; waves 1-2 start with +50% HP that fades out by wave 10. Clearing a wave levels your hero up once (there is no XP). Wave 1 has 45 enemies and each wave adds 15. Every fifth wave is a boss wave: bosses spawn first in a random lane (distinct lanes for several bosses) and replace 30 regular enemies each. There are five bosses — Warlord, Necromancer, Stormcaller, Ravager and Siegebreaker — each with its own telegraphed mechanic, drawn from a bag so all five appear before one repeats. One boss from wave 5, two from wave 25 and three from wave 45; the second and third arrive 35 s after the one before. Enemy stats scale forever, and faster past wave 30. A wave still alive after 150 s enrages: its enemies hit 2% harder every second.
- **Lane towers and creeps:** each lane has 2–3 allied towers. When a wave starts, every lane is topped up to 4 creeps (survivors count; 1 archer per 4), plus one more per lane every 3 waves (up to 12). They leave the Keep and march down their lane toward the enemy spawn; with nothing nearby they hunt the closest enemy in their lane, then anywhere. Lanes keep getting creeps after their towers fall. Towers are never rebuilt. While any tower stands, the Keep is shielded and cannot be attacked; the last one to fall exposes it.
- **Buildings** go on any grass or dirt tile (not rocks, trees, the river or bridges). They block movement, so enemies attack the ones in their way. Sappers go straight for towers and buildings. A spot that would wall off every route to the Keep is refused. Towers regenerate 2% of their max HP per second, levelling one repairs it to full, and a small upgrade chip floats above each one (and each Gold Mine) so you can level it without selecting it. The **MAX** toggle under the build cards pays for the highest level your gold covers (up to level 3); the card and placement hint show the level and total price.
- **Keep levels (endless):** a new level unlocks every 5 waves (missed ones pile up) and costs more each time. Each level adds Keep HP (and repairs it to full) and makes creeps and lane towers stronger; from level 2 the Keep shoots arrows and from level 4 it repairs nearby structures, both growing every level. All buildings are available from the start.
- **Heroes:** the Warrior has the most HP and regen and cleaves everything in a half circle; the Mage is the fastest and most fragile and throws exploding fireballs; the Archer shoots fast arrows, each with a weaker second arrow at an enemy near the target. Each level adds HP, HP regen, attack speed, move speed and damage, at a rate that depends on the class. No level cap, and skills grow stronger every level. There is no mana, only cooldowns. Respawn takes 5 s plus your level, capped at 20 s.
- **Items:** every level-up offers a choice of items. Picking one you own levels it up, and owned items show up more often. There is no slot limit. Gold comes from a passive trickle, Gold Mines (per second and at each wave start), kills, the wave-start payout and skipping a wave interval; it only buys buildings and Keep levels.
- **Ascensions:** every 5th level you also take one of your three picked skills one tier up (each skill has two tiers), picked before the item.
- **Score:** based on waves, kills, hero level and time. The best score is saved in your browser.

## Balance simulation

The simulation runs headless in Node (22+), no browser needed. A bot plays each hero, skill loadout (`CONFIG.sim.loadouts`), strategy and seed in the real game code at high speed, one worker thread per logical core.

```
node tools/sim.mjs --quick                             # every hero and loadout, CONFIG.sim.quick strategies and seeds
node tools/sim.mjs --hero mage --waves 30 --quick      # one hero
node tools/sim.mjs                                     # full sweep: every hero, loadout and strategy, CONFIG.sim.defaultSeeds
node tools/sim.mjs --hero archer --loadout siege --strategy turtle,economy --seeds 5
node tools/sim.mjs --profile --hero warrior --loadout bruiser --strategy turtle --seeds 1   # where the time goes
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
assets/sprites/    hero .aseprite sheets (rendered by tools/hero3d) and projectiles
tools/
  sim.mjs          balance simulation CLI (Node stand-in for Phaser in tools/sim/)
  ase2sprites.mjs  assets/sprites → src/sprites.js
  hero3d/          SDF hero models, rig and animations → .aseprite sheets
  world3d/         SDF unit and prop models → src/world-sprites.js
```
