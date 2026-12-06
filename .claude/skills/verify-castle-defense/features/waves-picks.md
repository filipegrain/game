# Waves and level-up picks

Wave 1 comes after `CONFIG.waves.firstDelay` s and spawns enemies at all three red spawns (they cross their lane's bridge, then go for the Keep). Once the whole wave has spawned and died, the hero gets the XP of every enemy in it (a "WAVE N CLEARED" banner) and the next wave comes `clearDelay` s later. Kills pay gold. Starting a wave tops up the creeps of every lane from the Keep in the same instant, towers standing or not (4 per lane at wave 1, +1 per lane every 3 waves up to 12). Clearing a wave pays its wave gold (plus Gold Mine per-wave income), shown on the cleared banner. Each level-up pauses the game and offers item cards. Picking one adds the item, or raises its level if the hero already owns it.

## Sub-features

- `wave-start` fires when the top-bar countdown reaches 0: enemies at every spawn.
- `wave-clear` fires when the wave is dead: XP to the hero, `stats.wavesCleared` = `wave`, `waves.nextIn` = `clearDelay`. While a wave is alive `nextIn` is null and the top bar reads "Clear the wave!".
- `wave-upkeep` runs with `wave-start`, never on a timer: creeps at every lane with its first tower. Wave gold is paid on `wave-clear`, not at start.
- `levelup-offer` pauses the game on level-up and shows `CONFIG.itemPickCount` cards (never an item whose capped stats are all maxed). RE-ROLL (940,492) replaces the offer for `picks.rerollCost()` gold, which grows with each re-roll in the run; it is dimmed when the gold doesn't cover it.
- `levelup-pick` clicks a card, which adds the item to `hero.itemLevels` and resumes the game.

## How to get to it (user POV)

- Wait for the "Wave N in Ns" countdown in the top bar, or clear the current wave.
- On level-up, click one of the item cards. There's no close button.

## Driving it with cdg

Preconditions:

- `node $CDG start warrior`. With the hero idle next to the Keep, the lane towers and creeps clear wave 1 and its XP brings the first level-up about 30 s in.

- **Wave and upkeep.** Run `node $CDG wait "game.scene.getScene('GameScene').waves.wave>=1" 20000`. `state` shows `wave:1`, `nextWaveIn: null`, `allies` 12 (creeps spawn with the wave) and no wave gold yet; once the wave is cleared gold rises by `CONFIG.waves.waveGoldBase` (plus mine income) as the banner shows.
- **Enemies.** Run `node $CDG wait "game.scene.getScene('GameScene').enemies.length>0" 10000`. Then `node $CDG shot waves-picks/wave1.png`.
- **Clear and level-up offer.** Run `node $CDG wait "game.scene.getScene('GameScene').me.picks.choices" 90000`. `stats.wavesCleared` is 1 and `hero.level` is 2 (each cleared wave is one level; there is no XP). Then `node $CDG shot waves-picks/offer.png` shows three cards over the paused game.
- **Pick.** Run `node $CDG click 345 271` (first card). `eval` shows `picks.choices: null` and `hero.itemLevels` containing the first offered key at level 1.
- **Proof.** Capture `state`, the screenshots and `logs` (must be `[]`).

## Gotchas

- While picks are open the game is paused (`GameScene` checks `picks.choices`). A `wait` on wave progress never resolves until you pick.
- Several pending level-ups open their offers one after another. Re-check `picks.choices` after each pick.
- Everything runs in real time. Budget up to two minutes for a wave, and pass explicit `wait` timeouts.
- The cards are random (`Math.random`, not seeded outside the sim). Assert the key of the card you clicked, read from `picks.choices` before clicking, and never a fixed item.
