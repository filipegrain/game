# Start a game

The player picks one of three heroes on the menu (warrior Cangaceiro de Ferro, mage Chumbo Grosso, archer Onça Atômica), each with a fixed kit, then starts from the lobby, which also has the bots, the game mode (MODO: Normal, or Só Chefes, which plays only the boss waves) and the difficulty (DIFICULDADE). The game opens with the hero next to the Keep, two or more bot teammates, `CONFIG.startGold` gold, and a countdown to wave 1 (`CONFIG.waves.firstDelay` s).

## Sub-features

- `start-hero` selects the hero by clicking its tab at the top left; the large still image and the kit cards to its right change with it.
- `start-kit` shows the hero's fixed kit in two rows of cards: Q, W and E, then the ultimate (R), the passive and the jetpack (D). Skills show their two upgrades (NÍVEL II and III). There is nothing to pick.
- `start-go` opens the lobby with the PLAY button (JOGAR) or Enter; the lobby's START (or Enter) starts the game, with the saved local bots (two default ones on a fresh profile).

## How to get to it (user POV)

- On the menu, click a hero tab, then JOGAR, then START in the lobby. START shows `LoadingScene` (hero, its skills, progress bar, tip) for about a second, then `GameScene`.
- Enter opens the lobby; Enter again starts. **CONTROLES** opens the rebinding screen, **WIKI** the wiki and **MODELOS 3D** the models page.

## Driving it with cdg

Preconditions:

- A fresh `launch`, with `doctor` reporting `scenes: ["MenuScene"]`.

- **Menu proof.** Run `node $CDG shot start-game/menu.png`. The screenshot shows the three hero tabs in a row at the top left with the selected hero's still image large below them, the six kit cards, and the best score line (RECORDE).
- **Click flow.** Run `node $CDG start mage`. This clicks the mage's tab at the top of the left panel (218,61), PLAY and the lobby's START, then waits through `LoadingScene`. It prints `{"hero":"mage","gold":200,"players":3}`; `hero.skillIds` is `{Q:'lightning',W:'wall',E:'pool',R:'meteor'}`.
- **State.** Run `node $CDG state`. `active` is `["GameScene","UIScene"]`, `wave` is 0, `nextWaveIn` is just under `CONFIG.waves.firstDelay`, 9 lane towers stand, `teammates` lists two bots, `gold` matches `CONFIG.startGold`, and the hero is at level 1 with full hp.
- **Enter flow.** Relaunch, then `node $CDG key Enter`, `node $CDG wait "game.scene.isActive('LobbyScene')"`, `node $CDG key Enter` and `node $CDG wait "game.scene.isActive('GameScene')"`. `state` shows the warrior (the default hero) with 200 gold.
- **Proof.** Run `node $CDG shot start-game/in-game.png`. The HUD shows the gold, `Onda 0`, the `Onda 1 em Ns` countdown and the hero panel with Q, W, E, R and D.

## Gotchas

- Card clicks call `Sfx.resume()`, so audio starts. Headless Chrome is muted anyway.
- Without a relaunch, Enter on the menu reuses the hero from the previous menu visit.
- The bots may already have built by the time you read `state` (two mines within a fraction of a second), so `buildings` is not empty.
