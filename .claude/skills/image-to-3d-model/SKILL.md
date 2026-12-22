---
name: image-to-3d-model
description: Turn reference images of a character (a turnaround or four-view sheet, concept art, a sprite, a single picture) into an animated low-poly 3D model for this repo, as a .glb plus a browser viewer, built by a Node script with no 3D software. Covers measuring the image, building the shapes, rigging, the idle / walking / attack / fly / special / death animations, and checking that nothing clips. Use it whenever the user attaches or points to a picture of a mech, kaiju, hero, enemy or any other character and wants it in 3D ("make a 3D model of this", "do the same for this one", "cria um modelo 3D desse personagem"), and also to fix or extend a model already made this way - its proportions, face, pose, a hand going through the body, a new animation - even if they never say "glb" or "skill".
---

# Image to 3D model

The model is code: `tools/models/build-<id>-model.mjs` describes the character as convex solids on a skeleton, and running it writes `assets/models/<id>.glb` and `<id>-viewer.html`. The shared kit `tools/models/mech-kit.mjs` does the maths, IK, outline, checks and file writing. You supply the proportions, shapes, colours and poses.

You cannot judge likeness from numbers, and you cannot judge overlaps from pictures. So the work is a loop: measure, write, compare with the image, check, look again. Each tool run takes a few seconds, so go round often.

```sh
S=.claude/skills/image-to-3d-model/scripts     # run everything from the repo root
```

Needs Node 22+, Chrome or Edge, and network (three.js comes from jsDelivr, the validator from npm into the temp folder).

## 1. Secure and read the reference

- **Copy the image into `.verify/<id>/` first** (gitignored). Files in Downloads can disappear mid-task, and then no comparison is possible any more. If the image exists only in the chat, with no file path, say so: you can still work by eye, but `measure` and `compare` need a file.
- Look at it at full size, then crop and enlarge the head, chest, hands, weapon and back. Write down what makes this character recognisable: silhouette, head shape, face, the two or three main colours, what glows. Those decide whether the user sees "their" character; panel lines do not.
- Missing views (a single picture): design the unseen sides to match and tell the user which parts are your guess. Do not stop to ask unless you cannot tell what the character is.
- Decide the clips. If it is a hero of the game, look up which animations its sheet uses (`anims` in `src/<hero>-skin.js`, read by `HeroSprite.sync`) and use the same names: `idle`, `walking`, `attack`, `fly`, `special`, `death`.

## 2. Measure

```sh
node $S/sheet.mjs measure .verify/<id>/ref.png .verify/<id>/measure.png --units 4.6
```

It finds each view, prints `--ground`, `--ppu` and `--cx` for later, lists the main colours, and draws the views with a grid whose labels **are model coordinates** (feet at 0, `--units` is the height; about 4.4-4.7 matches the existing mechs). Read shoulder, hip, knee, ankle and hand positions straight off that picture.

- In a front view the axis it finds is right. **In a profile it follows the head**, which usually sits forward: move that `--cx` until 0 runs through the hip and ankle, and run it again.
- If the background is busy or shadowed, pass `--ground`, `--ppu` and `--cx` yourself.
- Printed colours include shading. Take the lit, flat tone of each material, not the average.

## 3. Start from the template

```sh
node $S/new-model.mjs <id> "<Title>"
node tools/models/build-<id>-model.mjs --check
```

You get a plain character that already stands, walks, strikes and dies without clipping. Keep it working while you change it. For richer examples read the closest finished builder: `mage` (heavy, two-handed gun, shoulder pods, fly, special), `warrior` (sword, keyed swing), `archer` (slim, rifle, ears, charged shot).

## 4. Shape it

Space: +Y up, +Z front, `L` is the character's left (+X), so its right hand is on the image's left in a front view. Set the rig constants from the grid first, then geometry in this order: **block out every body part with one solid each, compare, fix proportions, and only then add detail.** Detail on wrong proportions gets thrown away.

- `part(joint, origin)` gives `box`, `tube`, `slab` (an outline extruded along x or z: the workhorse for armour), `beam`, `pipe`, `cap`. Their options are commented in the kit.
- Every solid must be convex, because the outline and the overlap check rely on it. Build a concave shape from several pieces.
- Mirror limbs with `s` (+1 left, -1 right) and `mirror()`. Put asymmetric things on one side on purpose.
- Bevels (`bev`) and `edges` (lighter top, darker underside) give the drawn look. Use `flat` for thin decals and `line: false` for anything that should not get an outline: lights, small bolts.
- Decals must sit slightly proud of the surface (about 0.01) or they flicker.
- Spend the most effort on the **head and chest**. In this project's first model the face looked off and the chest was too narrow, and those were the first things the user noticed.

```sh
node $S/sheet.mjs compare <id> .verify/<id>/ref.png .verify/<id>/compare.png --ground Y --ppu N --cx a,b,c,d --views front,right,back,left
```

Rows: reference, model, both overlaid. `--views` says which way the character looks in each view (`front`, `back`, `right` or `left` of the image), or a camera yaw in degrees for a three-quarter picture. Fix the largest silhouette difference, rebuild, repeat, until what is left is small enough that you would list it to the user rather than fix it. The pose in the sheet should be the `idle` rest pose, otherwise the arms and weapon can never line up.

## 5. Animate

A pose names where the hips, feet, fists and weapon are; `solve` turns it into joint rotations. Looping clips must end on their first pose. Time in the pose function runs 0..1.

- **Aiming a gun:** a character facing the target squarely drives its firing arm into its own hip and chest. Turn the torso side-on (yaw about -50) with the gun beside the right hip or at the shoulder, and blend from rest with one `aim` value.
- **Weapon swings:** key the hand position, the blade direction and the torso yaw together (see `CLEAVE` in the warrior). Interpolating between two far rotations cuts through the body, so add a key in between.
- **Elbows** go where `pose.elbow` points; push it outward when a forearm grazes the ribs.
- **Fire, flashes, explosions:** give each its own joint and scale it (`s`) from 0; `addJet`, `addFlash`, `addExplosion`, `burst` and `flicker` are in the kit. Hot colour at the source, darker toward the tips: a single colour reads as a cone. Put a burst's start on a keyframe.
- **Fly:** hips pitched about 20 degrees, torso about 28, legs trailing, jets on.
- **Death:** `collapse` in the kit does the whole fall from the `FALL` table. Tune `toes`, `knees`, `prone`, `heel` and `palms` until nothing sinks or floats.
- "Target out of reach" means a fist or foot is farther than the limb is long. Move the target or lower the hips; do not lengthen a limb to fit a pose, because that changes the likeness.

## 6. Check

Both checks, every time the geometry or a pose changes:

```sh
node tools/models/build-<id>-model.mjs --check
node $S/sheet.mjs shots <id> .verify/<id>/shots.png "clip=attack&u=0.42&yaw=-60&pitch=12" "clip=walking&u=0.1&yaw=40&pitch=10" ...
```

**Numbers.** `--check` prints one value per second frame: how deep each arm and the weapon are inside the body, and the lowest point (`ground`).
- Aim for 0.00. Up to about 0.05 for a frame or two is contact nobody sees; more needs a new pose. The end of the line names the two parts and where.
- `ground` should stay within about 0.02 of 0, except in the air. At the end of `death` look at the weapon and hands too: the check reports only the lowest part, so one floating above the floor does not show.
- Add every weapon, tail, wing or pod you create to the `groups`, and use `skip` only for the solids a limb is attached to. An overlap in something you left out is one the user will find.
- When a pose will not come clean by hand, loop over a few candidate positions with `mech.overlap` in a scratch script and take the best.

**Pictures.** View each clip at its extremes, from the front, side and back (`t` is seconds, `u` is 0..1). Look for twisted elbows, feet at odd angles, a weapon not in the hand, flames that look solid. Actually open the images: a clean check says nothing about whether it looks right.

Then validate the file: `node $S/validate.mjs <id>` must give 0 errors and 0 warnings.

## 7. Hand over

- For a new model, add it to `GROUPS` in `models.html` (menu, MODELOS 3D), with its `CONFIG` entry for the name and colour. A model missing there gives no error; it just never shows on the page.
- Update `README.md` if it lists the models or builders, and delete `.verify/<id>/`, but only what you put there. If the only copy of the reference is in it, leave that.
- Do not commit unless asked. The model does not change the game by itself: `node tools/models/render-skin.mjs <hero>` renders it into `src/<hero>-skin.js`, the sprites players see. For a new character, offer that instead of just doing it. For one of the three heroes, whose sprites already come from their models, run it after changing the model, or the game keeps the old look; then playtest with the `verify-castle-defense` skill.
- Tell the user: the viewer path, which clips exist, the worst overlap left, where the model differs from the image, and which parts you invented.

Several characters at once are independent jobs. Do them one after the other, or with one subagent each if the user asks for subagents. In that case only one of you may edit the shared kit.
