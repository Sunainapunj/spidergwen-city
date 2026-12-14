# Spider-Gwen City: a playable portfolio

React + Vite + three.js. The game opens with a **cinematic entrance on the rooftop**: Gwen approaches, leaps in a
forward flip, grabs a neon launch pole with both hands, swings round it while the camera orbits (close-up, side, wide),
then hands control to you. From there you **swing building to building with two independent webs** (left and right
hand), following a highlighted route to four destinations (**ABOUT ME, PROJECTS, WORK, CONTACT**). Land on a roof and
press Enter to open its section. Collect tokens, chase the objective, keep your momentum.

## Install and run

Requirements: Node 18+ (20 recommended) and a browser with WebGL2 (any current Chrome / Edge / Firefox / Safari).

```bash
npm install
npm run dev          # http://localhost:5173  (add ?debug=1 to expose window.__game for testing)
npm run build        # production build into dist/
npm run preview      # serve dist/ at http://localhost:4173
npm test             # 122 Node tests (no browser needed)
python3 tests/audio_render.py   # optional: offline-renders every sound in headless Chrome (needs `npm run dev` running)
```

The first load downloads a ~70 MB city model; give it a few seconds.

## Controls (v2: cinematic + web swinging)

| Desktop | Action |
|---|---|
| **WASD** | Move (camera-relative); steer while swinging |
| **Mouse** | Look. First click captures the pointer (not a shot); **Esc** releases it |
| **LMB / RMB** | Left-hand / right-hand web (hold to keep it attached, release to let go) |
| **Q / C** | Keyboard alternatives for left / right web |
| **Space** | Jump; mid-swing: release and keep momentum |
| **Shift** | Run on ground; **boost / reel in** while a web is attached (game mechanic, see limits) |
| **F** | Assisted swing to the selected building (old behaviour), **Enter** open the roof's section |

Mobile: left joystick, drag the right side to look, **L / R web** buttons (hold), jump, boost, release.
URL flags: `?lock=0` no pointer lock, `?touch=1` force touch UI, `?q=low|high` quality tier, `?debug=1` test hook.

### Original controls (still work)

| Input | Action |
|---|---|
| **Click a building** (or **1 to 4**, **Tab**, then **F**) | Web-swing to it. Works from the wall, the roof, the street or mid-air |
| **W / S** | Walk forward / back on the ground; **climb up / down** on a wall |
| **A / D** | Strafe on the ground; **shimmy sideways** on a wall (goes round corners) |
| **Left / Right arrows** | Turn |
| **Shift** | Run (faster climbing too) |
| **Space** (or **X**) | Jump; on a wall: kick off it; mid-swing: let go and keep your momentum |
| **E** | Stick to / let go of a wall |
| **F** | Shoot the web at the selected building |
| **Enter** | Open the section of the roof you are standing on |
| **Esc** | Close a section panel |
| **R** | Back to the start wall |
| Bottom right | Sound on/off (**off by default**), volume, back to start, street trees |

Walking into a wall sticks you to it. Walking off a roof edge makes you fall (there is no invisible guard rail). If a
building is out of reach or in the way you get a message saying why instead of a web that goes nowhere.

## What changed (the ten requested changes)

Everything is built on top of the existing project; the city GLB is untouched.

1. **Glow / black screen.** Bloom and post-processing removed entirely (plain `renderer.render`). HDR neon (values 2 to 3
   with tone mapping off), additive beams and flicker were toned down (`src/game/cityDressing.js`), and WebGL
   context loss/restore is handled. See "Honest note on the black screen" below.
2. **Sound.** 17 synthesised effects (footsteps by surface, web shoot/attach/release, swing wind, wall attach/grip/release,
   mantle, landing, jump, UI) plus an ambient bed and wind loop. Muted by default, no audio context is created until you
   unmute (browser autoplay rules), master volume slider, per-sound cooldowns and a voice cap. No audio files at all.
3. **Wall sticking / climbing.** Heightfield wall detection with a ring-vote surface normal, corner handling (inside, flat,
   outside wrap with a smoothly rotating normal), mantling over the roof lip, auto-vault when the building you cling to blocks the web.
4. **Free movement.** Walk, run, jump, fall, hard-landing, climb, shoot, swing, release with momentum; all collide with the city.
5. **Four buildings redesigned.** All four portfolio towers are **exactly the height of the start building** (23.12 m).
   Done at load time by scaling each tower's vertices about street level (plus a UV shift so windows keep their size);
   surroundings are capped lower so the four stay prominent, and an apron of ground fills the map edge so nothing falls
   into the void (`src/game/cityLayout.js`, `cityBuild.js`).
6. **Repeatable navigation.** Any building to any building, as often as you like (tested every route, see TESTING.md).
7. **Start pose.** Hanging under the roof lip of the start tower, camera behind, four buildings in view, smooth transition
   from the intro into play.
8. **Hover and click.** Hover shows a tooltip with the building name and "click to web-swing"; click swings,
   lands, opens the section; closing keeps your position.
9. **Cameras.** Separate smoothed camera settings for hanging, climbing, walking, running, air, falling, swinging and
   landing, with wall-collision on the boom and a wider field of view for narrow windows.
10. **Process.** Original project committed in git as a checkpoint before changes; modular new files; tests added.

## Cinematic + web-swinging upgrade: what is where

* **Cinematic** (`cinematic.js`): scripted, kinematic, pure and tested (no teleport at hand-off, both hands on the pole,
  flip, camera continuity, skippable, replayable). Separate cinematic and gameplay cameras with a blended hand-off.
* **Webs** (`webShooter.js` aim and line of sight, `characterWebs.js` projectile/attach/fade, `ropePhysics.js`
  one-sided rope pendulum, `dualWebs.js` rendering from the real wrist bones).
* **Route** (`routeCity.js`, `objective.js`, `routeDressing.js`): intermediate buildings, antenna masts, gantries
  (pole + arm over street gaps), launch pole, neon, floating holo markers. Every hop is bot-tested as feasible.
* **Look and feel**: `fogLayers.js` (FogExp2 + noise sheets, palette #19052D #291044 #FF2D9A #16D9F2 #080711),
  `vfx.js` pooled particles, instanced tokens (`scripts/gen-tokens.mjs` regenerates `tokenData.js`), `quality.js` tiers.
* **UI**: objective card with progress, crosshair, web-state chips, momentum bar, `TouchControls.jsx`.

## Honest notes and limitations (v2)

* **No R3F / Rapier.** The project is plain three.js with a custom heightfield physics, so I extended that with a rope
  pendulum rather than adding an engine. A pure pendulum cannot gain height, so gaps are bridged with gantries plus
  **Shift boost, which is an explicit game mechanic**, not real physics.
* **Pose from IMAGE 2 is approximate.** Poses are procedural (no animation clips): a split-leg, arm-reach pose and a
  full forward flip. Expect it to look similar in spirit, not identical.
* **Destination names** stay ABOUT / WORK / PROJECTS / CONTACT (your names were "for example").
* Fog sheets are noise planes, not true volumetrics. Not tested on a real GPU, a real touch device, or with audio
  playing; pointer lock only works in a real browser (the headless runs used the unlocked cursor path).
* Click-a-building-to-swing was replaced by F / the HUD button, because clicks now fire webs.
* Hops: home to work and work to projects, projects to about, work to contact; home to projects is not direct.

## GLSL realism pass

* `src/game/shaders/sky.js`: procedural night sky shader (gradient, city skyglow, twinkling stars, moon with maria and
  halo, drifting moonlit clouds) and a procedural night-city environment used for image-based lighting.
* `src/game/shaders/realism.js`: injected into every opaque city material: wet roofs and streets with glossy puddles that
  reflect the neon, grime towards the street with rain streaks, glass fresnel on walls, warm street-level bounce.
* `src/game/postfx.js`: HDR (half-float, never multisampled) render target, bloom, FXAA, colour grade, ACES filmic
  tone mapping, vignette, film grain, faint lens fringe. **Black-screen guard:** it samples its own output a few times
  and, if the frame is black while a direct render is not, turns itself off. `?post=0` disables it.

## Honest notes and limitations (original)

**Black screen.** I could not reproduce your black screen: my only renderer was software (SwiftShader), which never
showed it. The most likely cause is the post-processing path (a half-float 4x MSAA render target plus bloom plus an
output pass, which some GPUs and Safari handle badly, combined with very bright HDR neon). I removed that path
completely, so the failure class cannot occur, but **I cannot prove that was your cause**. If you still see a black
screen, open the browser console and tell me what it prints.

**No pose images in the Gwen ZIP.** It contains a Maya scene, not wall/climb pose pictures, so every pose
(including the wall cling, climb cycle and mantle) is **built procedurally in code** on the 92-joint skeleton. They were
tuned by screenshot, not by an animator: expect them to look functional rather than polished. If you have real pose
art or animation clips, they can replace this.

**Not verified.** Everything visual was checked in software rendering only, never on a real GPU, so I have no real
frame-rate numbers. **The sounds were never listened to**: they are measured (finite, audible, no clipping, sensible
length) but I cannot judge how they sound. No touch controls (keyboard + mouse only). In a very narrow portrait window only
two of the four buildings fit in the first view. The wall corner turn takes about 9 frames, so it can look slightly
snappy; the camera low-passes it.

Other limits: collision is a heightfield (no overhangs or interiors), only the five roofs are intended landing spots,
camera boom collision is sampled rather than swept.

## Content

Portfolio text lives in `src/data/content.js`. Only facts you provided are filled in; everything else is a clearly
marked TODO box. Email and links are blank on purpose.

## Layout

```
src/config.js              all tuning (layout, wall, swing, cameras, audio, look)
src/data/content.js        all portfolio text
src/game/cityLayout.js     plans the equal-height retarget            (pure, tested)
src/game/cityBuild.js      applies it + builds the collision field    (pure, tested)
src/game/heightfield.js    collision map                              (pure, tested)
src/game/wall.js           wall detection, normals, corners           (pure, tested)
src/game/controller.js     ground / air kinematics                    (pure, tested)
src/game/buildings.js      towers, anchors, picking                   (pure, tested)
src/game/character.js      state machine: wall, mantle, ground, air, shoot, swing (pure, tested)
src/game/chaseCamera.js    per-state camera + intro                   (pure, tested)
src/game/poseDriver.js, rigPose.js, riggedAvatar.js   procedural poses on the Gwen rig
src/game/sfx.js, audio.js  synthesised sound engine
src/game/cinematic.js, webShooter.js, characterWebs.js, ropePhysics.js, dualWebs.js, routeCity.js, objective.js,
  routeDressing.js, fogLayers.js, vfx.js, quality.js   (v2 modules, mostly pure and tested)
src/game/Game.js           three.js scene, loop, input, HUD events, test hooks
src/game/cityDressing.js   night look, skyline, neon, window shader
src/ui/*                   loading, intro, HUD, holographic panels
scripts/                   Maya -> GLB converter, GLB optimiser
tests/                     122 node:test tests, GLB integrity checks, audio_render.py
docs/                      asset report, character pipeline
```

See **TESTING.md** for exactly what was tested and how.

### Realistic city-night grade
The look follows a realistic film night exterior rather than a neon palette:
- **Sky:** overcast with sodium skyglow, few stars and a detailed moon (`src/game/shaders/sky.js`).
- **Lighting:** steel-blue skylight with a warm street bounce. The neon trims are desaturated and dimmed (`visual.neon` in `config.js`).
- **Windows:** tungsten and fluorescent, with varied brightness and blinds.
- **Surfaces:** concrete walls with bump texture and floor-slab joints, gravel roofs with small puddles, and the street as the wettest surface (`src/game/shaders/realism.js`).
- **Haze:** textured, lit warm from below and cool from above (`fogLayers.js`).
- **Steam:** rooftop vents (`src/game/shaders/steam.js`).
- **Film grade:** restrained saturation, teal shadows, amber highlights and a lifted black (`postfx.js`).

### Web travel and entry
- **F / "Web-swing there"** is a Spider-Man-style web chain (`src/game/travel.js`). She sprints a few steps and leaps. She webs 2–3 anchors on the way (street gantries, other towers' masts), swings through each and lets go past it. The last web goes to the destination mast, and she lands on its roof. If the next web isn't possible yet, she keeps falling and fires as soon as an anchor is above her. Press F or Space mid-chain to let go.
- **Targets:** the pink and cyan anchor rings and tower reticles are gone. Masts carry small red aviation lights.
- **Atmosphere:** the rooftop steam vents are gone. Atmosphere comes from a denser depth haze plus the low fog sheets.
- **Entry:** the start is a simple establishing shot that glides into the gameplay camera, with her standing on the roof. The pole-hang cinematic is still there as `startPoleCinematic()` for when the reference pose arrives.

## Opening hang, crawl and swing poses
- **Start:** Gwen hangs one-handed on the side of the start tower (left hand on the wall overhead, body leaning out to the
  camera, free arm hanging, near knee up with the foot on the wall, other leg trailing). SPACE / W / Enter / click and she
  vaults onto the roof (`Perch` in `cinematic.js`). The plain standing entry is `startBasicEntry()`.
- **Wall crawl:** a low spider crawl, with knees splayed wide, hands high and wide, and elbows bent (`POSES.wall`, plus the climb cycle).
- **Swing:** one hand on the web and the free arm thrown back. The legs stretch long on the down-arc and tuck on the up-arc,
  then spread out in a fling when she lets go at speed.
- Pose parameters gained `spineY`, `headY`, `lThighZ` and `rThighZ` (twist, head turn, leg splay). All default to 0.
- **Blinking light fix:** street and roof puddles are no longer near-mirrors. They used to turn the moon into a tiny highlight that
  flashed between buildings as the camera moved. Fine surface detail also fades out before it gets smaller than a pixel.

## Spider-Man feel pass: taller towers, rooftop billboards, no poles, fly-in opening

- **Skyline:** the four portfolio towers are now 40% taller than the start roof (`layout.portfolioRatio` in `src/config.js`,
  applied in `cityLayout.js`). Before, every tower was exactly as tall as the start roof, so there was nothing above you to
  swing from, which is why poles had been added.
- **No poles:** the street gantries, the pylon, the antennae, the launch pole, the home-roof antenna and the anchor masts are
  gone. Webs go to the buildings: web travel (F) swings straight to the tower, and free webs stick to facades.
- **Rooftop LED billboards** (`src/game/billboards.js`) replace the neon frames, floating labels, light beams and landing rings.
  Each shows Spider-Gwen's own 3D model posed for its section (About: waving, Work: at a laptop, Projects: pointing at a
  board, Contact: on the phone), rendered once into a texture with 2D props and the title. The top edge of each board is the
  tower's web anchor. Only the two legs are solid, and only up to 0.9 m, so a web is never clipped by a leg.
- **Opening** (`FlyIn` in `cinematic.js`, built in `Game.startCinematic`): the camera races down the longest clear street
  between the buildings, climbs into the sky, swoops down to Gwen standing on the start roof, circles in front of her and
  settles over her shoulder, then blends into the gameplay camera (about 12 s; Enter / Space / click skips to the last swoop).
  The old hanging opening is still available as `startHangIntro()`.
