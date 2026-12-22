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
| `start <warrior\|mage\|archer> [id,id,id,ult]` | Clicks the hero card in the left column, the listed skills and ultimate (default: the first three regular skills and the first ultimate) and PLAY on `MenuScene`, then START in `LobbyScene` (the saved local bots come along; a fresh profile has none), then waits through `LoadingScene` for `GameScene` and `UIScene` |
| `state` | Compact JSON with active scenes, the local hero (pos, hp, level, skill tiers, cooldowns, aiming, order, items), keep, its gold, wave/nextWaveIn, enemy/ally counts, lane towers, buildings, placing/selected, teammates (`?players=N` bots: hero, pos, hp, level, gold, order), picks, ascension choices, paused/ended, stats, camera |
| `key <Code> [--down\|--up] [--hold ms]` | A real key event by `KeyboardEvent.code`: `KeyQ`…`KeyR`, `KeyA`, `KeyS`, `KeyV`, `KeyU`, `KeyP`, `KeyM`, `Digit1`…`Digit4`, `Enter`, `Escape`, `Space` |
| `move x y` / `click x y [left\|right]` | Mouse input at screen (HUD) coordinates |
| `wmove wx wy` / `wclick wx wy [left\|right]` | The same at **world** coordinates, converted through the `GameScene` camera. Fails if the point is off screen. The camera is free: left-click the minimap or hold Space (follows the hero) to bring the point on screen first |
| `wait '<js>' [ms]` | Polls a page expression until it's truthy (default 10 s). Use it instead of sleeping |
| `eval '<js>'` | Reads state and finds targets. Inside it, `gs = game.scene.getScene('GameScene')` gives you `me` (the local Player: `me.hero`, `me.economy`, `me.picks`, `me.ascension`), `players`, `heroes`, `keep`, `waves`, `build`, `enemies` and the rest |
| `type <text>` | Letters, digits and spaces as key presses (lobby name and room code) |
| `shot <file.png>` | Screenshot. Relative paths go under `.verify/artifacts/` |
| `logs [--clear]` | Console errors and warnings plus uncaught exceptions since launch |

Key HUD positions in game coordinates, from `MenuScene` and `UIScene`:
- Menu: hero tabs along the top of the left panel at (89|218|347, 61), the selected hero large below them, skill cards right of it in rows of up to three, regular skills first, then the Ultimate row (`MENU.layout(hero)` in `MenuScene.js` gives every card's rect), CONTROLES at (478, 675), WIKI at (640, 675), MODELOS 3D at (802, 675; leaves for `models.html`), PLAY at (1157, 675) (`MenuScene.confirmBtn`). PLAY opens `LobbyScene`: its START (`LobbyScene.startBtn`) opens `LoadingScene` for about a second before `GameScene`.
- In game: pause (1254,16), minimap bottom-left (8..184, ~616..712; left-click moves the camera), BUILD (1240,78), KEEP upgrade (1240,143), skill icons Q/W/E/R at (620|660|700|744, 687), build cards at (1146|1194, 54|102) in `BUILD_TYPES` order with the MAX toggle at (1170,138), and item pick cards centred at (345|542|739|936, 271) with RE-ROLL at (940, 492).

Skill input follows `CONFIG.skills[hero][id].cast` for the skill bound to the key (`hero.skillIds`):
- `aim`: press the key with the mouse anywhere, then left-click (`wclick`) the target.
- `instant`: hover the target with `wmove`, then press the key.

Co-op with bots: in `LobbyScene`, `addBot()` (or + ADD BOT), `openStyle(i)` (the STYLE select) then `setStyle(i, key)`, `editBot(i)` (MenuScene bot mode: DONE returns the picks, CANCEL or Esc returns without them), `startLocal()`; bots persist in `localStorage.cd_party`. Or serve `index.html?players=2` (or 3) to add same-hero dev teammates to a solo party. Navigate there from the menu (`eval "setTimeout(() => location.href = location.origin + '/?players=2', 50)"`, then `wait` for `MenuScene`): leaving a running game raises the `beforeunload` prompt, which blocks headless Chrome.

Online co-op: start the co-op server (`node server/server.mjs --port 8090`, in the background), then `launch --url http://localhost:8090/` (no static server of its own) and a second player with `--as p2 launch --url http://localhost:8090/`. `--as <name>` goes with every command (`node $CDG --as p2 click ...`) and keeps that instance's state in `.verify/state-<name>.json`; `stop` it the same way, and stop the co-op server yourself. In each: PLAY on the menu (940, 670), then in the lobby's online section the name field is focused when no name is saved (`type ana`); click buttons by their objects rather than fixed coordinates (`createRoom()`, `join()` after setting `code`, the room's READY/START at (640, 418), LEAVE ROOM (135, 670) returns to the lobby home); read the code with `eval "game.scene.getScene('LobbyScene').room.code"`. In game, `gs.net.status()` gives the snapshot rate, round trip and drop time. A drop is `gs.online.net.ws.close()` (it reconnects in 2 s); to reload, first `window.removeEventListener('beforeunload', gs.unloadGuard)`, then PLAY on the menu and the lobby's online section offers REJOIN ROOM <code> (`rejoin()`).

The feature recipes live in [`features/README.md`](features/README.md). Read the index, then the matching feature file.

## Evidence

Write proof to `.verify/artifacts/<feature-id>/`, which git ignores. A proof contains:
- the **action**, as the exact `cdg` commands you ran;
- the **resulting state**, as `state` or `eval` output read *after* the action through a different handle than the one you drove (for example, a cooldown that started, gold that was deducted, a building that appears in `gs.buildings`, an item that appears in `hero.itemLevels`);
- a **screenshot** that shows the effect on screen;
- `logs`, which must be `[]`, or every entry explained.

Drive the real player path with keys and clicks. Use `eval` to read state and find targets, never to cause the behaviour under test. Calling `gs.waves.payout()`, `picks.pick()` or setting `hero.x` directly proves nothing about input, the HUD or `isOverUI`. If you must use a setter as setup to reach a precondition, such as dropping keep HP to reach game over, say so in the report and still drive the step under test through input.

The game runs in real time and can't be fast-forwarded through input. The first level-up comes when wave 1 is cleared, about 30 s in. For balance and long-run questions, run the headless balance sim (`node tools/sim.mjs --quick`, see README), not this harness.

## Cleanup

```sh
node $CDG stop
```

This kills only the server and Chrome PIDs recorded in `.verify/state.json` (as a tree on Windows), deletes the throwaway profile and the state file, and **keeps `.verify/artifacts/`**. Run it after every run, including failed ones. Never kill `chrome` or `node` by name, because the user may have their own running.
