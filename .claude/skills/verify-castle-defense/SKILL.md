---
name: verify-castle-defense
description: Drive the Castle Defense Phaser game in a real headless Chrome the way a player does (menu, hero movement, skills, building, waves, level-up picks) and capture screenshots and game-state proof. Use after any gameplay, UI, config or scene change to prove it works in the browser, or when asked to verify, playtest or reproduce a bug in this repo.
---

# Verify Castle Defense

The game is a canvas, so there is no DOM or ARIA to drive. The harness `scripts/cdg.mjs` starts its own static server and headless Chrome, sends real mouse and keyboard input through the DevTools protocol, and reads game state from the page's global `game` (the `Phaser.Game` from `src/main.js`). It needs only Node 22+ and Chrome or Edge (override with `CHROME_PATH`). There are no npm packages. Phaser loads from the jsDelivr CDN, so the machine needs network access.

All commands run from the repo root:

```sh
CDG=".claude/skills/verify-castle-defense/scripts/cdg.mjs"
node $CDG help
```

## Launch

```sh
node $CDG launch            # add --headed to watch it in a visible window
```

This picks two free ports, serves the repo root, starts Chrome with a throwaway profile, installs a console/exception logger before any game script runs, and loads the game. It returns only when it's **ready**, meaning Phaser has booted and `MenuScene` is active. It prints JSON with the URL and PIDs and writes them to `.verify/state.json`. Teardown is `node $CDG stop`.

You can run one instance per checkout. `launch` refuses to start if this checkout's instance is still alive. Separate worktrees get separate instances on separate ports. Never drive an instance this checkout didn't launch, and never drive the user's own browser tab.

## Doctor

```sh
node $CDG doctor
```

This is a read-only check. It exits 0 only when the server and Chrome PIDs are alive, the server serves this checkout's `index.html` byte for byte, Phaser is `4.2.1`, and `game` has booted. It also reports the active scenes, the renderer, the error count, and the commit at launch compared with the current commit. Run it first whenever something looks off. If `launchedCommit` differs from `currentCommit` there's no harm, because the server reads files live, but the page only picks up changed JS after a relaunch (`stop`, then `launch`).

## Drive

All coordinates are **game coordinates**: the 1280×720 canvas space that `CONFIG.VIEW_W/VIEW_H` and `UIScene` layout use. The harness converts them to screen pixels.

| Command | Use |
| --- | --- |
| `start <warrior\|mage\|archer>` | Clicks the hero tab and PLAY on `MenuScene` (each hero has a fixed kit, nothing to pick), then START in `LobbyScene`. The party always has at least `CONFIG.coop.minPlayers` (3) players: you, plus the bots saved in `localStorage.cd_party`, or two default bots on a fresh profile. Then it waits through `LoadingScene` for `GameScene` and `UIScene` |
| `state` | Compact JSON with active scenes, the local hero (pos, hp, level, skill tiers, cooldowns, aiming, order, items), keep, its gold, wave/nextWaveIn, enemy/ally counts, lane towers, buildings, placing/selected, teammates (the bots: hero, pos, hp, level, gold, order), picks, ascension choices, paused/ended, stats, camera |
| `key <Code> [--down\|--up] [--hold ms]` | A real key event by `KeyboardEvent.code`: `KeyQ`, `KeyW`, `KeyE`, `KeyR`, `KeyD` (jetpack), `KeyA`, `KeyS`, `KeyU`, `KeyP`, `KeyM`, `Digit1`…`Digit4`, `Enter`, `Escape`, `Space` |
| `move x y` / `click x y [left\|right]` | Mouse input at screen (HUD) coordinates |
| `wmove wx wy` / `wclick wx wy [left\|right]` | The same at **world** coordinates, converted through the `GameScene` camera. Fails if the point is off screen. The camera starts locked on the hero: left-click the minimap (which frees it) to bring the point on screen, and press Space to toggle the lock |
| `wait '<js>' [ms]` | Polls a page expression until it's truthy (default 10 s). Use it instead of sleeping |
| `eval '<js>'` | Reads state and finds targets. Inside it, `gs = game.scene.getScene('GameScene')` gives you `me` (the local Player: `me.hero`, `me.economy`, `me.picks`, `me.ascension`), `players`, `heroes`, `keep`, `waves`, `build`, `enemies` and the rest |
| `type <text>` | Letters, digits and spaces as key presses (lobby name and room code) |
| `shot <file.png>` | Screenshot. Relative paths go under `.verify/artifacts/` |
| `logs [--clear]` | Console errors and warnings plus uncaught exceptions since launch |

Key HUD positions in game coordinates, from `MenuScene` and `UIScene`:
- Menu: hero tabs along the top of the left panel at (89|218|347, 61), the selected hero large below them, right of it two rows of cards for its fixed kit: Q, W, E, then the ultimate R, the passive and the jetpack D (`MENU.layout(hero)` in `MenuScene.js` gives every card's rect), CONTROLES at (478, 675), WIKI at (640, 675), MODELOS 3D at (802, 675; leaves for `models.html`), PLAY at (1157, 675) (`MenuScene.confirmBtn`). PLAY opens `LobbyScene`: its START (`LobbyScene.startBtn`) opens `LoadingScene` for about a second before `GameScene`.
- In game: the top bar's right end: pause menu (1210,12), fullscreen (1257,12); minimap bottom-left (inside 8..212, 597..712; left-click moves the camera), skill icons Q/W/E/R/D at (486|524|562|604|642, 687), right of them the build row: MAX toggle (703,688), build buttons at (761|819|877|935, 688) in `BUILD_TYPES` order, KEEP upgrade (993,688), and pending picks as a row of cards mid-screen (four item cards centred at (280|520|760|1000, 334), RE-ROLL at (640, 498); `UIScene.offerCards[i]` has each card's `choice` and `key`). While cards show, Q/W/E/R take them in order (a skill upgrade answers to the skill's own key) and D re-rolls items, ignored for `CONFIG.ui.pickGuard` s after the cards appear.
- Every game is co-op (at least three players), so nothing pauses it: the pause button opens a menu over the running game, item and ascension picks show only between waves, and wave intervals can't be skipped.

Skill input follows `CONFIG.skills[hero][id].cast` for the skill bound to the key (`hero.skillIds`):
- `aim`: press the key with the mouse anywhere, then left-click (`wclick`) the target.
- `instant`: hover the target with `wmove`, then press the key.

Co-op with bots: in `LobbyScene`, `addBot()` (or + ADD BOT), `openStyle(i)` (the STYLE select) then `setStyle(i, key)`, `editBot(i)` (MenuScene bot mode: DONE returns the picks, CANCEL or Esc returns without them), `startLocal()`; bots persist in `localStorage.cd_party`. The party can't go below two bots (`removeBot(i)` refuses). To fill a bigger one, open `index.html?players=N` (4 to 6; a smaller N changes nothing). Navigate there from the menu (`eval "setTimeout(() => location.href = location.origin + '/?players=5', 50)"`, then `wait` for `MenuScene`): leaving a running game raises the `beforeunload` prompt, which blocks headless Chrome.

Bots-only match: click ASSISTIR PARTIDA DE BOTS (1095, 414) in `LobbyScene`. In game, `key Minus` / `Equal` / `NumpadSubtract` / `NumpadAdd` or the top bar's − (714, 12) and + (844, 12) change `gs.speed`, the skill icons sit 176 px further right (there is no build row, so the hero panel is centred alone), `Digit1`…`Digit6` or a click on a hero switch `gs.me`. At 8× a whole run to wave 30 takes a few minutes.

Online co-op: start the co-op server (`node server/server.mjs --port 8090`, in the background), then `launch --url http://localhost:8090/` (no static server of its own) and a second player with `--as p2 launch --url http://localhost:8090/`. `--as <name>` goes with every command (`node $CDG --as p2 click ...`) and keeps that instance's state in `.verify/state-<name>.json`; `stop` it the same way, and stop the co-op server yourself. In each: PLAY on the menu (1157, 675), then in the lobby's online section the name field is focused when no name is saved (`type ana`); click buttons by their objects rather than fixed coordinates (`createRoom()`, `join()` after setting `code`, the room's READY/START at (1100, 664), LEAVE ROOM (135, 670) returns to the lobby home); read the code with `eval "game.scene.getScene('LobbyScene').room.code"`. In game, `gs.net.status()` gives the snapshot rate, round trip and drop time. A drop is `gs.online.net.ws.close()` (it reconnects in 2 s); to reload, first `window.removeEventListener('beforeunload', gs.unloadGuard)`, then PLAY on the menu and the lobby's online section offers REJOIN ROOM <code> (`rejoin()`).

The feature recipes live in [`features/README.md`](features/README.md). Read the index, then the matching feature file.

## Evidence

Write proof to `.verify/artifacts/<feature-id>/`, which git ignores. A proof contains:
- the **action**, as the exact `cdg` commands you ran;
- the **resulting state**, as `state` or `eval` output read *after* the action through a different handle than the one you drove (for example, a cooldown that started, gold that was deducted, a building that appears in `gs.buildings`, an item that appears in `hero.itemLevels`);
- a **screenshot** that shows the effect on screen;
- `logs`, which must be `[]`, or every entry explained.

Drive the real player path with keys and clicks. Use `eval` to read state and find targets, never to cause the behaviour under test. Calling `gs.waves.payout()`, `picks.pick()` or setting `hero.x` directly proves nothing about input, the HUD or `isOverUI`. If you must use a setter as setup to reach a precondition, such as dropping keep HP to reach game over, say so in the report and still drive the step under test through input.

The game runs in real time and can't be fast-forwarded through input. The first level-up comes when wave 1 is cleared; wave 1 itself only starts after `CONFIG.waves.firstDelay` s. For balance and long-run questions, run the headless balance sim (`node tools/sim.mjs --quick`, see README), not this harness.

## Cleanup

```sh
node $CDG stop
```

This kills only the server and Chrome PIDs recorded in `.verify/state.json` (as a tree on Windows), deletes the throwaway profile and the state file, and **keeps `.verify/artifacts/`**. Run it after every run, including failed ones. Never kill `chrome` or `node` by name, because the user may have their own running.
