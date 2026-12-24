# Hero movement and skills

The player moves the hero with right-click and casts Q/W/E, the ultimate on R and the jetpack on D. Each hero has a fixed kit: the three regular skills and the ultimate (`ult: true`) in `CONFIG.skills[hero]`, bound in `hero.skillIds`. Aim skills need a key, then a left-click. Instant skills fire on the key toward the cursor. Each cast starts its cooldown, which shows on the skill bar. A `target` skill (the mage's Q, Arco Tesla) with no enemy within 90 px of the click is refused and starts no cooldown.

## Sub-features

- `move` sends a right-click move order and the hero walks there.
- `aim-cast` covers the aim skills: key, then left-click, then cooldown.
- `aim-cancel` cancels an aim with right-click or Escape, which starts no cooldown and gives no move order.
- `instant-cast` covers the instant skills (the warrior's W and R, the archer's R), which fire on the key press.
- `target-refused` covers a `target` skill clicked with no enemy near: no cooldown.
- `jetpack` covers D: the hero flies the way it is facing for `CONFIG.jetpack.duration` s, over terrain and buildings (`hero.jetCd` starts at `CONFIG.jetpack.cd`).
- `cooldown-deny` shows that pressing a skill on cooldown does nothing.

## How to get to it (user POV)

- Right-click on the ground to move. Right-click an enemy to attack it.
- Press Q/W/E/R, or D for the jetpack. For aim skills, left-click the target afterwards.

## Driving it with cdg

Preconditions:

- `node $CDG start <hero>`. The steps below use the mage (Q `target`, W/E/R aim) and the warrior (W and R instant); `CONFIG.skills[hero][id].cast` says which kind each skill is. Ground skills can be cast with no enemy around. For the `target` skill, wait for wave 1 (`enemies` in `state` above 0) and walk up the middle avenue: `wclick 1920 1500 right`, then 1250, then 1000, waiting for each move to end. The camera follows the hero, and the wave comes down the same road.

- **Move.** Run `node $CDG wclick <x> <y> right` a few hundred px from the hero. `state` shows `hero.order: "move"` and the hero arrives within about a second.
- **Aim.** Run `node $CDG key KeyE`. `state` shows `hero.aiming: "E"`. Run `node $CDG shot hero-skills/aim-E.png` to capture the indicator.
- **Confirm cast.** Run `node $CDG wclick <x> <y> left` on the ground near the hero. `state` shows `aiming: null` and `cooldowns.E` near `CONFIG.skills.mage.pool.cd`.
- **Target skill.** Press `KeyQ` and `wclick` empty ground: `aiming` is null and `cooldowns.Q` is still 0. With an enemy within range (560), read its position with `eval`, press `KeyQ` and `wclick` it at once: `cooldowns.Q` starts near 5.5.
- **Instant.** With the warrior, `node $CDG wmove <x> <y>` then `node $CDG key KeyW` (or `KeyR`). The cooldown starts at once.
- **Jetpack.** `node $CDG wmove <x> <y>` then `node $CDG key KeyD`. `gs.me.hero.jetCd` starts near 10 and the hero flies toward the cursor.
- **Cancel aim.** Run `node $CDG key KeyW` with the mage, then `node $CDG wclick <x> <y> right`. `aiming` is null, the cooldown is 0 and `hero.order` didn't change. Repeat with `node $CDG key Escape` instead of the right-click.
- **Cooldown deny.** Press `KeyE` again while it's on cooldown. `aiming` stays null and the cooldown keeps counting down.
- **Proof.** Capture `shot`, `state` and `logs` after each cast. `logs` must be `[]`.

## Gotchas

- `wclick` fails when the point is off screen. Keep targets within about 600 px horizontally of the hero, and clamp near the world edges.
- Skills cast while a dash or leap is in progress (`kit.busy`) are buffered, not dropped. Wait for it to end before asserting a second cast.
- Press Escape only while `aiming` is set. With nothing to cancel it opens the pause menu, which takes every key until a second Escape closes it.
- The skill-bar icons are at x = 662|700|738|780|818 (Q/W/E/R/D), y = 687 (`UIScene.skillUI[key]`: `sx`, `sy`, size `S`).
