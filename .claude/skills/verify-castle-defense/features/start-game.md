# Start a game

The player picks Warrior, Mage or Archer and 3 of that hero's 9 skills on one menu screen, then starts. There is no difficulty choice. It opens with the hero next to the Keep, `CONFIG.startGold` gold, and a countdown to wave 1 (`CONFIG.waves.firstDelay` s).

## Sub-features

- `start-hero` selects the hero by clicking its card in the left column; the skill grid to its right (2×3 for 6 skills) rebuilds for it.
- `start-skills` toggles the six skills on the same screen; picks show their key badge (Q/W/E in pick order), a fourth pick is refused, and START stays dim until three are picked. **RANDOM SKILLS** fills all three. The last picks per hero persist in `localStorage` (`cd_loadouts`).
- `start-go` starts the game with the START button or Enter.

## How to get to it (user POV)

- On the menu, click a hero card in the left column, click three skills, then click START. START shows `LoadingScene` (hero, picked skills, progress bar, tip) for about a second, then `GameScene`.
- Enter starts the game once three skills are picked. **CONTROLS** opens the rebinding screen, **RANDOM SKILLS** fills the picks.

## Driving it with cdg

Preconditions:

- A fresh `launch`, with `doctor` reporting `scenes: ["MenuScene"]`.

- **Menu proof.** Run `node $CDG shot start-game/menu.png`. The screenshot shows the three hero cards stacked on the left with their idle sprites, the skill grid with each skill's two ascension tiers, and the best score line.
- **Click flow.** Run `node $CDG start mage freeze,gravity,pool`. This clicks the Mage tab at the top of the left panel (218,61), clears any remembered picks, clicks the three skill cards (`MENU.cardX/cardY`, see `cdg.mjs`) and START (880,670), then waits through `LoadingScene`. Without a list it picks the first three skills. It prints `{"hero":"mage","gold":200}`; `hero.skillIds` is `{Q:'freeze',W:'gravity',E:'pool'}`.
- **State.** Run `node $CDG state`. `active` is `["GameScene","UIScene"]`, `wave` is 0, `nextWaveIn` is just under `CONFIG.waves.firstDelay`, 8 lane towers stand, `gold` matches `CONFIG.startGold`, and the hero is at level 1 with full hp.
- **Enter flow.** Relaunch, click three skill cards, then `node $CDG key Enter` and `node $CDG wait "game.scene.isActive('GameScene')"`. `state` shows warrior with 200 gold.
- **Proof.** Run `node $CDG shot start-game/in-game.png`. The HUD shows the gold, `Wave 0`, the `Wave 1 in Ns` countdown and the hero panel with the three picked skills.

## Gotchas

- Card clicks call `Sfx.resume()`, so audio starts. Headless Chrome is muted anyway.
- Without a relaunch, Enter on the menu reuses the selection from the previous menu visit (`MenuScene.init` keeps `this.choice`).
