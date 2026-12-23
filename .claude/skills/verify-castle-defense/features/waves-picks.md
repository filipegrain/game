# Waves and level-up picks

Wave 1 comes after `CONFIG.waves.firstDelay` s and spawns enemies at all three red spawns (they go by their lane's outer tower, then go for the Keep). Once the whole wave has spawned and died, every hero gains one level (there is no XP; the banner reads "ONDA N VENCIDA") and the next wave comes `clearDelay` s later. Kills pay gold. Starting a wave tops up the creeps of every lane from the Keep in the same instant, towers standing or not (`CONFIG.allies.perLane` × the number of players per lane, so 12 per lane at wave 1 with three players; the base grows by 1 every `perLaneEvery` waves up to `perLaneMax`). Clearing a wave pays each player a share of its wave gold (plus Gold Mine per-wave income), shown on the banner. Each level-up shows a row of item cards in the middle of the screen between waves, never during one, while the game runs on, each with its key. Picking one adds the item, or raises its level if the hero already owns it.

## Sub-features

- `wave-start` fires when the top-bar countdown reaches 0: enemies at every spawn.
- `wave-clear` fires when the wave is dead: one level for every hero, `stats.wavesCleared` = `wave`, `waves.nextIn` = `clearDelay`. While a wave is alive `nextIn` is null and the top bar reads "Limpe a onda!".
- `wave-upkeep` runs with `wave-start`, never on a timer: creeps at every lane with its first tower. Wave gold is paid on `wave-clear`, not at start.
- `levelup-offer` shows `CONFIG.itemPickCount` (4) cards mid-screen at once, without pausing (never an item whose capped stats are all maxed).
- `levelup-reroll`: SORTEAR (640,498) or D replaces the offer for `picks.rerollCost()` gold (50 at first), which grows with each re-roll in the run; it is dimmed when the gold doesn't cover it.
- `levelup-pick` takes a card by its key (Q/W/E/R) or a click, which adds the item to `hero.itemLevels`; the cards go after the last waiting pick (`UIScene.shown` is null) and the keys cast skills again.

## How to get to it (user POV)

- Wait for the "Onda N em Ns" countdown in the top bar, or clear the current wave.
- On level-up, press the key on one of the cards, or click it. The offer stays until you pick or the next wave starts; unpicked cards come back when that wave is cleared.

## Driving it with cdg

Preconditions:

- `node $CDG start warrior`. With the hero idle next to the Keep, the bots, lane towers and creeps clear wave 1, which brings the first level-up about 35 to 45 s in.

- **Wave and upkeep.** Run `node $CDG wait "game.scene.getScene('GameScene').waves.wave>=1" 20000`. `state` shows `wave:1`, `nextWaveIn: null`, `allies` 36 (12 creeps per lane, spawned with the wave) and no wave gold yet. Once the wave is cleared, gold rises by the amount on the banner (40 for wave 1 with three players and two mines).
- **Enemies.** Run `node $CDG wait "game.scene.getScene('GameScene').enemies.length>0" 10000`. Then `node $CDG shot waves-picks/wave1.png`.
- **Clear and level-up offer.** Run `node $CDG wait "game.scene.getScene('GameScene').me.picks.choices" 90000`. `stats.wavesCleared` is 1 and `hero.level` is 2 (each cleared wave is one level; there is no XP). `node $CDG shot waves-picks/offer.png` shows four cards mid-screen over the running game (`gs.paused` is false).
- **Re-roll.** Read `picks.choices`, `picks.rerollCost()` and the gold, then run `node $CDG key KeyD`. The offer is new, gold drops by the cost (50) and the next re-roll costs 75.
- **Pick.** Read `picks.choices`, then run `node $CDG key KeyQ` (first card; W, E and R take the others). `eval` shows `picks.choices: null` and `hero.itemLevels` containing the first offered key at level 1.
- **Proof.** Capture `state`, the screenshots and `logs` (must be `[]`).

## Gotchas

- The game does not pause while picks are open: the next wave comes after `clearDelay` s and hides the cards until it is cleared (`UIScene.shown` is null while `picks.choices` stays set), so pick soon after the offer appears.
- Several pending level-ups open their offers one after another. Re-check `picks.choices` after each pick.
- Everything runs in real time. Budget up to two minutes for a wave, and pass explicit `wait` timeouts.
- The cards are random (`Math.random`, not seeded outside the sim), and a re-roll changes them. Assert the key of the card you clicked, read from `picks.choices` before clicking, and never a fixed item.
