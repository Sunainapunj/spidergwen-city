# Testing report

Three kinds of checks. "Verified" means the check ran and passed in this environment; the limits are stated.

* **Node tests** (`npm test`, 122 tests, all pass). Pure game logic on the **real city geometry** read from the GLB.
* **Browser tests** (headless Chrome, software rendering). Game driven deterministically through a test hook
  (`?debug=1` exposes `window.__game`; `advance(s)` runs the real update loop at a fixed step).
* **Audio render** (`tests/audio_render.py`): offline-renders each sound and measures it.

| # | Change | Evidence | Status |
|---|---|---|---|
| 01 | Black screen / glow | Bloom + post path removed; production build loads with zero console errors | Fix applied. **Root cause not reproducible here**, see README |
| 02 | Sound | Muted by default and **no AudioContext created until unmute** (browser-checked). 17 sounds render finite, audible, no clipping. Footsteps fire only while walking, wall grips while climbing (counted in browser) | Working as measured. **Never listened to** |
| 03 | Wall stick / climb | Wall geometry tests (4 faces, normals, corners); character tests: climb up, over the lip, down, sideways round corners; 12 seeds x 40 s random-input soak never inside geometry / NaN | Verified (logic). Look = screenshots only |
| 04 | Free movement | Walk/strafe/turn/run speeds, jump apex and landing, fall off a roof (no guard) and land, wall kick-off with momentum, release keeps momentum | Verified (logic) |
| 05 | Four buildings | All four roofs = home roof height (23.12 m); apron prevents void; all landing spots standable | Verified |
| 06 | Navigation | **Every route** between the four roofs and from the home roof x 5 steering modes = 80 swings all arrive (slowest 5.3 s); 30 random-steer seeds; 30/60/144 fps. In browser: WORK, then PROJECTS > CONTACT > WORK > ABOUT all open their panels | Verified |
| 07 | Start pose | Hang on the wall under the lip, normal/offset tested; screenshot shows four buildings in view at 1280x720 | Verified at desktop size |
| 08 | Hover / click | Picking test for all four; browser: hover shows tooltip, click starts the swing, panel opens on arrival, Esc closes, position kept. **Mouse-clicked WORK and PROJECTS; the others were only keyboard-selected** | Mostly verified |
| 09 | Cameras | Per-state camera unit tests; screenshots of hang, swing, roof | Verified in logic; feel not judged |
| 10 | Process | git checkpoint of the original, modular files, tests | Done |

## Bugs found by testing (and fixed)

* Clicking a building while still hanging on the wall reported "no anchor" instead of vaulting over the lip
  (the anchor check reported the wrong failure reason). Found by the character tests.
* The narrow-window hint box stretched into a huge translucent rectangle (CSS top and bottom both set).
* A "Gwen model not integrated" note flashed at startup.
* Wall-corner event spam (0.6 s cooldown added).

## What was NOT verified

* Real-GPU rendering and frame rate (software renderer only, about 2 to 7 fps there; the test hook steps game time itself).
* The black screen on your hardware.
* How the sounds sound, and how the procedural poses look in motion.
* Touch / mobile, Safari, Firefox.
* Mouse-click navigation for ABOUT and CONTACT specifically (they are covered by the picking unit test and by keyboard-driven swings).

## v2 upgrade (cinematic + dual webs): added checks

* **Node (122 total):** `freeWebs.test.mjs` (aim, projectile, attach, fade, rope swing, boost), `route.test.mjs`
  (route validity, a bot completes every hop, objective logic, tokens, cinematic continuity/no teleport/hands/flip/camera/skip,
  quality tier), camera and character tests adjusted.
* **Browser (headless Chrome, software GL, deterministic stepping):** rooftop loads; cinematic phases; camera orbit sweep;
  pose transition; hands on the pole (gap about 0); webs leave real wrists (gap about 0); L/R independent; different anchors;
  swing speed; release and fade; re-attach mid-air; legacy F swing opens a panel; mobile controls; fog A/B; no console errors.
* **Bugs found and fixed:** launch pole collided with a column and anchor line of sight; body intersected the pole in the swing;
  feet dipped below the roof in the crouch; look-up too weak to aim at gantries; anchor rings lit during the cinematic;
  touch-landscape HUD clutter; hint overlap.
* **Not verified:** real GPU frame rate, real touch devices, pointer lock in a real browser, audio, how the poses look to an
  animator's eye, Safari/Firefox.
