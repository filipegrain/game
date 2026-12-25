# Build towers

The player picks a building from the row at the bottom, right of the skills, sees a green or red placement ghost, and left-clicks a valid sand or road tile anywhere on the map (not rocks, trees, water, the Keep's surroundings or spawns). Buildings block movement, and a spot that would cut every path from a spawn to the Keep is rejected. Gold is deducted and the building appears. Invalid tiles show a notice and cost nothing.

## Sub-features

- `build-row` shows MAX, the four build buttons and BASE at all times at the bottom, right of the skills.
- `build-pick` picks a building with a hotkey (1–4) or its button.
- `build-max` toggles MAX (MÁX), the first button of the bottom row: placement buys the highest level the current gold covers (up to level 3), and the setting survives a reload.
- `build-place` places a building on a valid tile and deducts its cost (or the MAX plan's total).
- `build-invalid` rejects rocks/trees/water, the Keep's surroundings, spawns, route-blocking spots and unaffordable buildings, showing a reason and keeping the gold.
- `build-spec` shows two small buttons (A, B) over a level-3 building until one is chosen; hovering tells what each does, clicking sets `spec` for free.
- `build-auto-spec`: with MAX on, a building placed at or upgraded to level 3 gets its `spec` at once (`BuildSystem.autoSpec`) and no A / B buttons show.
- `build-cancel` stops placing with right-click or Escape.

## How to get to it (user POV)

- Press 1–4 or click a build button in the bottom row.
- The MAX button is the first of that row, left of the tower buttons.
- Left-click the map to place. Right-click or Escape cancels.

## Driving it with cdg

Preconditions:

- `node $CDG start warrior` (`CONFIG.startGold`, 200, plus a slow passive tick, so read gold just before and after each step; every building type is available from the start). The lobby fills the party with two bots, which build too: look for your own tile in `state.buildings`, not for the only entry.

- **Find a valid tile.** Run the command below. It lists the three valid 2×2 spots nearest the hero that are on screen and not under the HUD: `tx,ty` is the footprint's top-left tile and `wx,wy` the world point to click. Nothing is hardcoded, so it works on any map. Run it again before every placement.

  ```sh
  node $CDG eval "(() => { const gs = game.scene.getScene('GameScene'), ui = game.scene.getScene('UIScene'), h = gs.me.hero, half = CONFIG.buildings.footprint * CONFIG.TILE / 2, out = []; for (let ty = 0; ty < CONFIG.MAP_H; ty++) for (let tx = 0; tx < CONFIG.MAP_W; tx++) { if (!gs.build.check('arrow', tx, ty).ok) continue; const wx = tx * CONFIG.TILE + half, wy = ty * CONFIG.TILE + half, s = gs.toScreen(wx, wy); if (s.x > 40 && s.x < CONFIG.VIEW_W - 40 && s.y > 60 && s.y < CONFIG.VIEW_H - 40 && !ui.isOverUI(s.x, s.y)) out.push({ tx, ty, wx, wy, d: Math.round(Math.hypot(wx - h.x, wy - h.y)) }); } return out.sort((a, b) => a.d - b.d).slice(0, 3); })()"
  ```

- **Gold.** `startGold` does not cover the cheapest building, and the tile list above needs the gold too. Setup, before finding a tile: `eval "game.scene.getScene('GameScene').me.economy.gold = Building.costFor('arrow', 1)"` (disclose it in the report).
- **Pick.** Run `node $CDG key Digit1`. `state.placing` is `"arrow"`.
- **Ghost.** Run `node $CDG wmove <wx> <wy>` with the first spot found, then `node $CDG shot build/ghost.png`. A green footprint shows with the range circle.
- **Place.** Run `node $CDG wclick <wx> <wy>` with the same spot. `state.buildings` gains an `arrow` at level 1 on that `tx,ty`, and gold drops by `CONFIG.buildings.arrow.cost`.
- **MAX build.** Setup: `eval "game.scene.getScene('GameScene').me.economy.gold = Building.costFor('arrow', 2)"` (disclose it in the report). Click the MAX button at (703, 688). `BuildSystem.maxBuild(gs.me)` is true and `gs.build.plan('arrow')` is level 2 at `Building.costFor('arrow', 2)`. Find a new valid tile and `wclick` it: the new building's `level` is 2 and gold drops by that cost. Click MAX again and `plan('arrow')` is level 1 at `CONFIG.buildings.arrow.cost`. The setting is saved as `maxBuild` in `localStorage.cd_settings`; to see it survive a reload, leave MAX on and quit to the menu first (pause → QUIT), because the game's unload guard blocks a mid-run reload.
- **MAX level 3.** Setup, with MAX on: set the gold to `Building.costFor('arrow', 3)` the same way (disclose it). `gs.build.plan('arrow')` is level 3 at that cost.
- **Specialization.** With MAX on, place a building at level 3 (above): its `spec` is set (`a` for the first of its type, then the branch fewer have). For the manual choice, turn MAX off, upgrade a building to level 3 (its upgrade chip) and press Escape. `UIScene.chips.get(b).specs[0|1].bg` gives the A / B positions: `move` there shows the tip, `click` sets `b.spec` to `a` / `b` and both buttons go.
- **Invalid.** While still placing, `wclick` a tree or rock tile that is on screen and not under the HUD, found with `eval` (`gs.pathing.tileType(tx, ty) === TILE_T.TREE`, with the same `toScreen` and `isOverUI` tests as above). No building is added, no gold is spent, and a notice shows "Construa na areia ou na avenida".
- **Other types.** Run `node $CDG key Digit2`. `placing` becomes `cannon` (no Keep gate).
- **Cancel.** Run `node $CDG key Escape`. `state.placing` is null.
- **Proof.** Run `node $CDG shot build/placed.png` with the tower visible, plus `state` and `logs`.

## Gotchas

- Placing doesn't exit placement mode. `placing` stays set after a successful build, so cancel before driving other left-clicks.
- Escape works in layers: it cancels aim, then placement, then cursor mode, then selection, and only then opens the pause menu, which takes every key until it is closed. Press it once per layer.
- The valid-tile list depends on the map, the camera and what is already built (bots build too). Always recompute it, and never write a tile into this recipe.
- Building checks read `economy.canAfford`, so after spending, the same tile list can turn invalid with the reason "Créditos insuficientes".
