# Character pipeline: Maya → GLB → in-game pose

## Regenerate the model
Needs Python 3 with `numpy`, `scipy` and `pillow`. Unzip your character project next to the game, then:

```bash
python3 scripts/maya_to_glb.py spiderGwen_project/scenes/spiderGwen.ma spiderGwen_project/sourceimages public/models/spidergwen.glb
```
(`npm run convert:character` does the same with those paths.) Your source files are only read, never modified.

Look at the result without a GPU or three.js:
```bash
python3 tests/preview_glb.py public/models/spidergwen.glb out.png back      # front | back | side
```
Check it: `npm test` (the structure tests run against `public/models/spidergwen.glb`).

## How it is built
* `scripts/maya_ascii.py` reads the `.ma` text format: meshes, bind matrices, skin weights.
* `scripts/maya_to_glb.py` triangulates, splits vertices per UV, builds the 92-joint skeleton from the skin cluster's bind
  matrices, copies body weights, **transfers** mask / shoes / hoodie weights from the nearest body vertex, normalises to
  1.7 m, and writes a GLB with an embedded rig description (`extras.gwen`) that the game reads.
* Runtime: `src/game/riggedAvatar.js` loads it. `src/game/poseDriver.js` turns the game state (sitting, walking,
  shooting, swinging, landing...) into joint angles; `src/game/rigPose.js` converts those into bone rotations using
  **world-space deltas** (Maya's joint axes are arbitrary, so local-axis posing would be guesswork).

## Known limitations
* Poses are procedural, not authored animation; they are stiff. No face, hair or cloth motion (the hood is rigid).
* Mask / shoes / hoodie weights are an approximation of Maya's wrap deformers: expect small stretching at the neck in
  extreme poses (the head tilt is damped to hide it).
* Colour maps only: normal and spec maps are not used (see `ASSET_REPORT.md`).
* The web-shooter geometry and blend shapes are not exported.

## Getting real animation (recommended next step)
Import `spidergwen.glb` into Blender, author or retarget clips named `Sit`, `Idle`, `Walk`, `Run`, `Jump`, `WebShoot`,
`Swing`, `Land`, and export GLB with animation. Then set `character.rigged: false` in `src/config.js`: the generic loader
in `src/game/avatar.js` plays clips by name (that loader path has never been run against a real file).

## Licence
The rig's readme says non-commercial fan-art only (author: Ashwin Inamdar, www.iashwin.net). Spider-Gwen is a Marvel / Sony
character. Check this suits a public portfolio, and consider crediting the author.
