# Castle Defense

A top-down 2D castle defense prototype built with Phaser 3. You control a hero (Warrior, Mage or Archer) MOBA-style, with three skills you pick from nine, build towers, upgrade your Keep, pick items as you level up, and hold off endless waves that come down three lanes across a river. Allied creeps march out of your lane towers, neutral camps wait in the forest, and the run ends when the Keep falls.

All visuals are drawn shapes and all sounds are synthesized. The game uses no image or audio assets.

## Play

There's nothing to install or build. Open `index.html` in a browser. An internet connection is needed because Phaser loads from a CDN.

If your browser refuses to run it from a local file, serve the folder instead:

```sh
python -m http.server
# then open http://localhost:8000
```

Pick a hero on the left, pick 3 of the 9 skills on the right (or click **RANDOM SKILLS**), then press **Enter** or click **START**.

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

- **Map:** the Keep sits west of a river. Three lanes cross it on bridges and branch through a forest to three enemy spawns in the east. Rocks, trees and the river block movement. The map is drawn from `docs/map-sketch.png`; `node tools/sketch2map.mjs docs/map-sketch.png` regenerates the grid in `CONFIG.map`.
- **Waves:** the first wave comes after 10 s; each next one 20 s after the last is wiped out. **SKIP** in the top bar starts it now and pays 2× the seconds left in gold; **AUTO** skips that wait automatically. Wolves, brutes and the rest grow tougher every wave; waves 1-2 start with +50% HP that fades out by wave 10. Clearing a wave pays the XP of every enemy in it, whoever killed them. Wave 1 has 15 enemies and each wave adds 5. Every fifth wave is a boss wave: bosses spawn first in a random lane (distinct lanes for several bosses) and replace 10 regular enemies each. There are five bosses — Warlord, Necromancer, Stormcaller, Ravager and Siegebreaker — each with its own telegraphed mechanic, drawn from a bag so all five appear before one repeats. One boss from wave 5, two from wave 25 and three from wave 45. Enemy stats scale forever.
- **Lane towers and creeps:** each lane has 2–3 allied towers. When a wave starts, 4 creeps march from the lane's first tower (the one nearest the Keep) toward the enemy spawn, plus one more per lane every 3 waves (up to 12). Lose that tower and the lane gets no more creeps. Towers are never rebuilt. While any tower stands, the Keep is shielded and cannot be attacked; the last one to fall exposes it.
- **Neutral camps:** monsters in the corners and the forest fight back only when the hero hits them. They give gold and XP, and a cleared camp refills when the next wave starts.
- **Buildings** go on any grass or dirt tile (not rocks, trees, the river or bridges). They block movement, so enemies attack the ones in their way. Sappers go straight for towers and buildings. A spot that would wall off every route to the Keep is refused. Towers regenerate 2% of their max HP per second, levelling one repairs it to full, and a small upgrade chip floats above each one (and each Gold Mine) so you can level it without selecting it. The **MAX** toggle under the build cards pays for the highest level your gold covers (up to level 2, or level 3 once the Keep reaches tier 4); the card and placement hint show the level and total price.
- **Keep tiers (1-4):** each tier adds Keep HP (and repairs it to full), makes lane towers and creeps 15% stronger, unlocks buildings, and later gives the Keep its own attack and nearby structure repair.
- **Heroes:** the Warrior has the most HP and regen and cleaves everything in a half circle; the Mage is the fastest and most fragile and throws exploding fireballs; the Archer shoots fast single-target arrows. Each level adds HP, HP regen, attack speed, move speed and damage, at a rate that depends on the class. No level cap, and skills grow stronger every level. There is no mana, only cooldowns. Respawn takes 5 s plus your level, capped at 20 s.
- **Items:** every level-up offers a choice of items. Picking one you own levels it up, and owned items show up more often. There is no slot limit. Gold comes from a passive trickle, Gold Mines (per second and at each wave start), kills, the wave-start payout and skipping a wave interval; it only buys buildings and Keep tiers.
- **Ascensions:** every 4th level you also take one of your three picked skills one tier up (each skill has two tiers), picked before the item.
- **Score:** based on waves, kills, hero level and time. The best score is saved in your browser.

## Balance simulation

The simulation runs headless. A bot plays each hero, skill loadout (`CONFIG.sim.loadouts`), strategy and seed in the real game at high speed.

**From the menu:** click **RUN SIM** and pick a preset — Quick (2 seeds, wave 12 cap), Standard (3 seeds, wave 20) or Full (8 seeds, wave 30). The preset is remembered. While it runs, keep the window visible: browsers pause hidden tabs, and the sim pauses with them. Cancel discards the run. When it finishes, the tab opens `sim-report.html`, a standalone report with charts, flags, every table and the raw runs. **LAST SIM** reopens the last completed sweep.

The last report is always saved in the browser (IndexedDB, `cd_sim`). On Chrome/Edge the first run asks where to save `last-sim.json` — put it in `.verify/`. Later runs reuse that file, and Chrome may ask once more for write permission. If that file is unavailable, the report page says “browser storage only” and offers JSON/Markdown downloads.

**From the command line**, in several Chrome windows at once:

```
node .claude/skills/verify-castle-defense/scripts/cdg.mjs launch
node tools/simpar.mjs                                  # full sweep, one window per two logical cores
node tools/simpar.mjs 6 '{"heroes":["mage"],"seeds":5,"waveCap":20}'
node .claude/skills/verify-castle-defense/scripts/cdg.mjs stop
```

It writes a report to `.verify/artifacts/` as `.md` and `.json`. The Markdown report shows waves cleared per class, per hero loadout and strategy, boss fight times, plus automatic balance flags and the full tables: damage share by source, building damage per gold, skill usage, hero and Keep damage taken, economy, Keep HP over time, item timings and every run. The JSON holds the raw data for diffing two balance passes. Bot behavior, strategies and flag thresholds are in `CONFIG.sim`.

## Development

- Plain JavaScript, no modules or build step. Files load in order through `<script>` tags in `index.html`, so add new files there.
- All balance numbers (stats, costs, cooldowns, wave scaling) live in `src/config.js`.

```
src/
  config.js    tunable numbers
  main.js      Phaser boot
  scenes/      Menu, Game (simulation), UI (HUD), GameOver, MapEditor
  sim/         balance simulation: runner, bot, recorder, report, storage, in-menu session
  entities/    Unit base, Hero, Enemy (also neutral camps), Boss (five telegraphed types), Ally (lane creeps), Building, Tower (lane towers), Keep, Projectile
  heroes/      HeroKit base and the Warrior, Mage and Archer skill kits
  systems/     waves, pathing (flow fields), combat, economy, building, item picks, ascensions, leveling, game feel, keybinds
tools/         sketch2map.mjs (map sketch PNG → CONFIG.map grid), png.mjs
docs/          map-sketch.png
```
