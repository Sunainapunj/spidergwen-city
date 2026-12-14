# Asset report: Spider-Gwen character integration

Written from direct inspection of the files, before the integration code was changed.

## 1. What was uploaded

| Upload | Result |
|---|---|
| `spiderGwen_project__1_.zip` | **Byte-identical to the character zip uploaded twice before** (same MD5). Nothing new. |
| "Spider-Gwen City.zip" | **Not uploaded.** I used the city project built in the previous turns (the delivered `spidergwen-city.zip`), which is still on disk. If your own city project differs, tell me. |

## 2. The city project (existing, preserved)

| Role | Where |
|---|---|
| React application | `src/main.jsx`, `src/App.jsx`, `src/ui/*` (loading, intro overlay, HUD, holographic section panels), `src/data/content.js` |
| Three.js renderer + game loop | `src/game/Game.js` (renderer, bloom, scene, loop, input → events) |
| City GLB | `public/models/city.glb` (texture-optimised copy of your `Untitled.glb`; geometry byte-identical) |
| Portfolio buildings | derived from the GLB by `src/game/buildings.js`; dressed by `src/game/cityDressing.js` |
| **Placeholder character (what was replaced)** | `src/game/avatar.js` → `createPlaceholderAvatar` (capsule figure); **still there as the fallback** |
| Movement / collision | `src/game/controller.js`, `src/game/character.js` (state machine + swing), `src/game/heightfield.js` |
| Camera | `src/game/chaseCamera.js` (back-view chase camera + intro timeline) |

## 3. The character project: every file, and what it actually is

All 9 files in the ZIP:

| File | Size | What it is | Usable as a character image? |
|---|---:|---|---|
| `scenes/spiderGwen.ma` | 17.5 MB | Maya 2015 **ASCII scene**: a full animation rig (details in §5) | Source for a 3D model (needs conversion) |
| `sourceimages/spiderGwen_TEX_bodyColor.png` | 0.6 MB | 2048² **UV colour atlas**: the body, mask, shoes and sleeves unfolded flat (black/white body-part shapes, mask lenses, web-pattern sleeve) | **No**: unwrapped body parts |
| `…_bodyNormal.png` | 4.4 MB | 2048² tangent-space normal map | No: data, not a picture |
| `…_bodySpec.png` | 0.3 MB | 2048² specular map | No: data |
| `…_hoodieColor.png` | 0.3 MB | 2048² UV atlas of the hood lining (a spider-web pattern) | **No** |
| `…_hoodieNormal.png` | 1.2 MB | 2048² normal map | No |
| `…_hoodieSpec.png` | 0.2 MB | 2048² specular map | No |
| `…_web.png` | 34 KB | 700² RGBA **web-strand texture** (a cyan arc band with transparency) for the web geometry | **No**: not the character. It *could* texture a web ribbon |
| `workspace.mel`, `README.txt` | 2 KB, 1 KB | Maya project settings; the author's readme | n/a |

I viewed all seven PNGs (contact sheet with transparency shown in magenta).

### Direct answers to your Phase 1 questions

* **Are there multiple full-body character poses?** **No.** There is not a single rendered, drawn, photographed or reference image of the character in any pose. The only "pose" is the Maya scene's saved A-pose.
* **Which PNGs are actual poses?** None. 6 of the 7 are UV texture / normal / spec maps; the 7th is a web-strand texture.
* **Which PNGs are transparent and suitable for 2D sprite rendering?** **None.** The only PNG with real transparency is `web.png`, and it is not a character. (`bodyNormal` and `bodySpec` have alpha *channels*, but they carry data, not transparency.)
* **Are individual body-part textures being used as complete character images?** No, and that would have been wrong: they are unwrapped UV shapes.
* **Rig controls, body parts, references?** Rig controls and proxy parts live inside the `.ma` (NURBS controllers, proxy meshes). There are no reference images.

## 4. Integration method

**The preferred 2.5D sprite method is not possible with the supplied assets.** A sprite needs transparent full-body images per pose; there are none. I did **not** fake sprites (for example by cropping the texture atlas).

You said that in this case I should report whether converting the Maya character to GLB is necessary. It **is**, and it turned out to be possible, so I did it rather than leave the placeholder:

* a custom, dependency-free converter: `scripts/maya_ascii.py` + `scripts/maya_to_glb.py` (no Maya or Blender was available);
* result: `public/models/spidergwen.glb` (0.6 MB), a **skinned 3D model of this exact Spider-Gwen** from the Maya source: nothing was substituted;
* a documented spec for the sprite route, should you still want 2.5D: `docs/SPRITE_SPEC.md`.

## 5. The Maya scene

* Maya 2015 ASCII; `requires` mental ray, V-Ray, Maxwell, finalRender, `elastikSolver`, `CorrectiveShape70` (none available here, none needed for the export).
* 460 joints, 15 skin clusters, 6 blend shapes, 17 IK handles, 413 parent constraints, 193 NURBS curves + 92 NURBS surfaces (rig controls), 131 mesh nodes (most are per-joint proxy meshes), **0 animation curves**.
* Render geometry (`spiderGwen_render_GEO_GRP`): `body`, `mask`, `shoes`, `hoodie`. Their bind-pose meshes (`…ShapeOrig`) hold the real vertices, faces and UVs: body 4,217 vertices / 4,214 faces, mask 415 / 404, shoes 414 / 400, hoodie 447 / 432.
* The body is skinned (`skinCluster6`, **92 deform joints**, per-vertex weights, bind matrices). The mask and shoes are **wrap-deformed** to the body, and the hoodie is driven from a proxy. Those are Maya-only deformers that glTF cannot express.
* Character pose in the file: **A-pose**, facing +Z, about 22 model units tall.

### What the converter exports, and what it does not

| Exported | Not exported (and why) |
|---|---|
| Body, mask, shoes, hoodie meshes (bind pose, triangulated, UV-correct) | Blend shapes / face rig / corrective shapes: need Maya's evaluation |
| 92-joint skeleton, exact bind matrices, re-parented into clean limb chains | The 460-joint control rig, IK, constraints: not game data |
| Body weights from `skinCluster6` (top 4 influences, renormalised) | Animation: **the source contains none** |
| Mask / shoes / hoodie weights **transferred from the nearest body vertex** (an approximation of Maya's wrap) | Normal and spec maps: the spec map is not glTF roughness, and the normal-map orientation could not be verified without a renderer |
| Colour textures (body atlas, hoodie atlas), downsized to 1024 px | The web-shooter geometry |
| Scale normalised to **1.7 m**, feet on y = 0 | |

### Verified how (honestly)

* Independent software renderer (`tests/preview_glb.py`) that reads **only the GLB** and does glTF skinning itself, with the real textures: bind pose front / back / side and 7 game poses (see `docs/previews/`). The mesh, UV mapping, winding and skinning all render correctly.
* 11 automated structure tests on the GLB (`tests/character_glb.test.mjs`): 92 joints, bind pose consistent (`jointWorld × inverseBind = identity`), weights valid and normalised, 1.7 m tall, feet on y = 0, L = +X, +Z forward.
* The in-game posing math is cross-checked against a Python reference on 8 poses × 92 bones (736 rotations) (`tests/rigPose.test.mjs`).
* **Not verified:** loading and skinning inside three.js in a browser (see README).

## 6. Poses and animations

There are **no source poses or clips**. Everything below is **procedural** (code poses the skeleton):

| Pose / animation | Status |
|---|---|
| Sitting on the rooftop edge (legs hanging) | Available (procedural) |
| Standing up, idle (breathing) | Available (procedural) |
| Walking, running, walking backwards | Available (procedural, stride matched to ground speed) |
| Jump, fall | Available (procedural) |
| Web-shoot (right wrist raised at the target) | Available (procedural) |
| Swinging (arm up on the web, trailing legs, body lean) | Available (procedural) |
| Landing crouch | Available (procedural) |
| **Hand-authored animation clips** | **Missing.** Procedural poses are stiff compared with authored animation. See `docs/CHARACTER_PIPELINE.md` for how to author real ones |
| Face / hair / cloth motion | Missing (no blend shapes exported; hood is rigid) |

## 7. Licence

The rig's README says it is for **non-commercial fan-art only** (author: Ashwin Inamdar, www.iashwin.net). Spider-Gwen is also a Marvel / Sony character. Check you are comfortable showing this model on a public portfolio, and consider crediting the rig's author.
