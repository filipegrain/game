# Start a game

The player picks Warrior, Mage or Archer and 3 of that hero's 9 skills on one menu screen, then starts. There is no difficulty choice. It opens with the hero next to the Keep, `CONFIG.startGold` gold, and a countdown to wave 1 (`CONFIG.waves.firstDelay` s).

## Sub-features

- `start-hero` selects the hero by clicking its card in the left column; the skill grid to its right (2×3 for 6 skills) rebuilds for it.
- `start-skills` toggles the skills on the same screen: the regular skills, then the Ultimate row. Regular picks show their key badge (Q/W/E in pick order) and a fourth regular pick is refused; one ultimate shows the R badge (clicking another switches it). START stays dim until three regular skills and an ultimate are picked. **RANDOM SKILLS** fills all four. The last picks per hero persist in `localStorage` (`cd_loadouts`: regular ids, then the ultimate); an old three-skill save gets the first ultimate.
- `start-go` opens the lobby with the PLAY button or Enter; the lobby's START (or Enter) starts the game, with the saved local bots if any.

## How to get to it (user POV)

- On the menu, click a hero card in the left column, click three skills and an ultimate, then click PLAY, then START in the lobby. START shows `LoadingScene` (hero, picked skills, progress bar, tip) for about a second, then `GameScene`.
- Enter opens the lobby once three skills and an ultimate are picked; Enter again in the lobby starts. **CONTROLS** opens the rebinding screen, **RANDOM SKILLS** fills the picks.

## Driving it with cdg

Preconditions:

- A fresh `launch`, with `doctor` reporting `scenes: ["MenuScene"]`.

- **Menu proof.** Run `node $CDG shot start-game/menu.png`. The screenshot shows the three hero tabs in a row at the top left with the selected hero's still image large below them, the skill grid with each skill's two ascension tiers and the Ultimate row, and the best score line.
- **Click flow.** Run `node $CDG start mage freeze,gravity,pool,golem`. This clicks the Mage tab at the top of the left panel (218,61), clears any remembered regular picks, clicks the three skill cards and the ultimate (`MENU.layout(hero)`, see `cdg.mjs`), PLAY and the lobby's START, then waits through `LoadingScene`. Without a list it picks the first three regular skills and the first ultimate. It prints `{"hero":"mage","gold":200}`; `hero.skillIds` is `{Q:'freeze',W:'gravity',E:'pool',R:'golem'}`.
- **State.** Run `node $CDG state`. `active` is `["GameScene","UIScene"]`, `wave` is 0, `nextWaveIn` is just under `CONFIG.waves.firstDelay`, 8 lane towers stand, `gold` matches `CONFIG.startGold`, and the hero is at level 1 with full hp.
- **Enter flow.** Relaunch, click three skill cards (the remembered ultimate stays picked), then `node $CDG key Enter`, `node $CDG wait "game.scene.isActive('LobbyScene')"`, `node $CDG key Enter` and `node $CDG wait "game.scene.isActive('GameScene')"`. `state` shows warrior with 200 gold.
- **Proof.** Run `node $CDG shot start-game/in-game.png`. The HUD shows the gold, `Wave 0`, the `Wave 1 in Ns` countdown and the hero panel with the three picked skills and the ultimate on R.

## Gotchas

- Card clicks call `Sfx.resume()`, so audio starts. Headless Chrome is muted anyway.
- Without a relaunch, Enter on the menu reuses the selection from the previous menu visit (`MenuScene.init` keeps `this.choice`).
