// Central tuning file. Pure data: imported by the browser app AND by the Node tests.
// Positions marked "model units" are in the GLB's own coordinates and get multiplied by
// worldScale at runtime. 1 world unit = 1 metre after scaling.

export const CONFIG = {
  // ---- City asset ---------------------------------------------------------
  cityUrl: `${import.meta.env?.BASE_URL ?? "/"}models/city.glb`,
  // The supplied city is ~19.8 x 19.8 model units (towers 1.8 wide, streets 1.8 wide). Scaled x3 the
  // streets are 5.4 m, the four tallest towers are 41 m and rooftop-to-rooftop swings are 18-38 m.
  worldScale: 3,

  // ---- Collision ----------------------------------------------------------
  collision: {
    cell: 0.1,
    maxTrianglesPerMesh: 20000, // the supplied trees are 330k-1M tris each: visual only
    cylinders: [{ nameRegex: '^tree\\.', radius: 0.4 }], // thin trunk skeletons -> solid cylinders
    // The supplied city ends at its outer towers. Fill a walkable street-level apron around it so the player
    // can never fall into the void; the apron ends in an invisible boundary.
    apron: 14, // m of extra ground around the city
  },

  // ---- City layout adjustment (cityLayout.js): the four portfolio towers match the START roof's height ----
  layout: {
    portfolioRatio: 1.4, // the four portfolio towers are 40% taller than the start roof: a real skyline to swing through
    otherCap: 0.8, // other structures taller than the start roof are lowered to this fraction of it
    lower: [{ at: [0, 5.4], ratio: 0.72 }], // the tower straight ahead of the start roof: lowered so it does not hide the four
    skyline: { minH: 10, rangeH: 20, slope: 0.10, innerRadius: 78 }, // distant ring: kept below/around the roofs near the city
  },

  // ---- Character (metres / seconds) -------------------------------------------
  player: {
    radius: 0.32,
    height: 1.2, // small next to the buildings (was 1.7)
    hand: 1.06, // web attaches at hand height (scaled with height)
    stepHeight: 0.45,
    walkSpeed: 3.2,
    runSpeed: 6.8,
    backSpeedFactor: 0.55, // S / ArrowDown walks backwards slower, without turning round
    accel: 14,
    airControl: 0.35,
    airDrag: 0.05, // 1/s: horizontal momentum lost per second when airborne with no input (keeps swing momentum)
    jumpSpeed: 7.0,
    hardLandSpeed: 12, // m/s: a fall faster than this is a crouching hard landing
    gravity: 22,
    turnRate: 14,
    steerRate: 2.3, // rad/s: ArrowLeft / ArrowRight turn the character (and so the camera)
  },

  // ---- Web + swing ---------------------------------------------------------------
  swing: {
    gravity: 20,
    drag: 0.06, // 1/s air drag
    vMax: 26,
    guideK: 2.2, // 1/s how hard the assist steers velocity towards the landing point
    guideAccelMax: 20,
    aimLift: 2.5, // m: the assist aims this far above the landing point...
    aimSlope: 0.1, // ...plus this much per metre of distance (cancels sag)
    lookaheadTime: 1.4, // s of travel the obstacle lookahead covers
    lookaheadWidth: 1.6, // m either side, so rooftop corners are cleared too
    clearance: 2.6, // m kept above whatever is ahead
    reelSpeed: 12, // m/s the rope is reeled in (swept 8-20: 12 keeps the rope taut ~57% of the flight and every route arriving)
    minRope: 4,
    arriveRadius: 4.5, // horizontal distance at which the web is released
    steerAccel: 8, // m/s^2 from the arrow keys while swinging (bounded: arrival is assisted)
    maxTime: 14, // s: give up and fall
    launchUp: 6.5, // hop when leaving a roof / the ground
    attachTug: 3, // m/s: the web's first tug guarantees the swing starts airborne
    launchForward: 3,
    projectileSpeed: 140, // m/s web tip
    maxAnchorDist: 95,
    landTime: 0.9, // s landing animation before the section opens
    standUpTime: 1.1,
  },

  // ---- Free-aimed dual webs (webShooter.js, ropePhysics.js, character.js 'free' state) -------------------------------
  freeWeb: {
    maxRange: 55, minRange: 3.5, // m from the hand
    snapAngle: 0.1, // rad (~5.7 deg): marked anchors (pole tops, antennae, roof corners) near the aim ray are preferred
    projectileSpeed: 150, // m/s web tip
    gravity: 20, drag: 0.035, vMax: 34,
    steerAccel: 9, // m/s^2 from WASD / joystick while webbed
    boostAccel: 15, // m/s^2 along the velocity while Shift is held and a rope is taut (the energy a pendulum cannot gain by itself)
    boostReel: 7, // m/s the taut rope is reeled in while boosting
    minRope: 4,
    fadeTime: 0.3, // s for a released web to fade out
    launchUp: 5.5, launchForward: 2.2, // hop when firing from the ground / a wall
    maxLength: 70,
  },

  // ---- Wall sticking / climbing (wall.js, character.js) --------------------------------------------------
  wall: {
    offset: 0.42, // m between the body centre and the wall surface (hands/feet touch it; no clipping)
    climbSpeed: 3.4, // m/s up / down
    climbRun: 5.4, // with Shift
    strafeSpeed: 2.8, // m/s sideways
    strafeRun: 4.6,
    reach: 1.35, // m: how far ahead a wall can be grabbed from (ground)
    airReach: 1.0, // m: from the air
    jumpOff: 5.2, // m/s away from the wall (Space)
    jumpUp: 6.2,
    reattachCooldown: 0.4, // s after letting go
    mantleTime: 0.55, // s to climb over a roof lip
    topOutMargin: 1.5, // hands reach the lip when feet are this far below the roof
    maxAutoClimb: 40, // m: "shoot web" on a wall with no clear line climbs up to this high first
  },

  // ---- Chase camera: always behind the character, never free-orbit ---------------
  camera: {
    fov: 58,
    fovSwingBoost: 16, // extra degrees at full swing speed
    near: 0.1,
    far: 700,
    distance: 7.2,
    height: 2.6,
    pivotHeight: 1.1, // aims at her chest (scaled with her height)
    lookAhead: 5,
    yawRate: 5.0, // 1/s follow rate on foot (lag at full steering = steerRate / this ~ 26 deg)
    yawRateSwing: 1.7, // lazier while swinging (cinematic lag)
    posRate: 9, // 1/s position smoothing
    swingDistance: 10,
    swingHeight: 3.4,
    wallMargin: 0.25,
    shakeDecay: 4.5,
    // Per-state camera: boom length, height above the pivot, field of view, yaw follow rate (1/s), look-ahead (m),
    // look-up (m). The camera eases between these, so state changes never cut.
    states: {
      hang:    { distance: 5.4, height: 3.4, fov: 64, yawRate: 1.6, lookAhead: 9, lookUp: 0.7 }, // on a wall, camera outside looking over the roofs
      climb:   { distance: 7.0, height: 3.2, fov: 62, yawRate: 1.6, lookAhead: 6, lookUp: 1.4 },
      walk:    { distance: 7.2, height: 2.6, fov: 58, yawRate: 5.0, lookAhead: 5, lookUp: 1.5 }, // tilted up: the towers and their billboards sit mid-frame
      run:     { distance: 8.6, height: 2.8, fov: 63, yawRate: 4.2, lookAhead: 7, lookUp: 1.3 },
      air:     { distance: 8.0, height: 3.0, fov: 62, yawRate: 3.0, lookAhead: 6, lookUp: 0.2 },
      fall:    { distance: 9.0, height: 3.6, fov: 66, yawRate: 3.0, lookAhead: 5, lookUp: -0.2 },
      swing:   { distance: 10, height: 3.4, fov: 64, yawRate: 1.7, lookAhead: 5, lookUp: 0.2 },
      landing: { distance: 8.0, height: 2.7, fov: 58, yawRate: 3.0, lookAhead: 5, lookUp: 1.3 },
    },
    minHorizontalFov: 84, // degrees: on narrow windows the vertical FOV widens so the four buildings still fit
  },

  // ---- World ---------------------------------------------------------------------
  start: {
    at: [0, 9], // model units: the 23 m tower at the south edge of the map
    wall: '+z', // she hangs on this face of it (the face turned AWAY from the four towers) ...
    hangBelowRoof: 2.7, // ... with her feet this far below the roof lip. The camera sits behind her, outside the wall,
    //                      and looks over the roof at the four destination towers.
  },
  mastHeight: 5, // m: top edge of the rooftop billboard on every portfolio tower (the web anchor)
  buildings: [
    // Left to right as seen from the start roof. `at` = any point inside the tower (model units: x3 = metres).
    // All four are re-proportioned to the START roof's height (see layout above).
    { id: 'about', label: 'ABOUT ME', at: [-7.2, 1.8], color: '#d63cff', identity: 'dome' },
    { id: 'projects', label: 'PROJECTS', at: [-1.8, 0], color: '#ff6fb5', identity: 'gallery' },
    { id: 'work', label: 'WORK', at: [1.8, 1.8], color: '#ff3fa4', identity: 'crown' },
    { id: 'contact', label: 'CONTACT', at: [9, 0], color: '#3d7bff', identity: 'dish' },
  ],
  firstDestination: 'work',

  // ---- Traversal route (routeCity.js): intermediate buildings + web gantries between the start and the four towers --------
  // Coordinates are METRES (world). A gantry is a tall pole with a horizontal arm whose tip holds a glowing web anchor out over
  // a street gap: pendulum physics cannot gain height, so the anchor must hang above the gap, ~9 m over the roofs it joins.
  route: {
    // new buildings (tops are height above street)
    buildings: [
      { id: 'n2', x: -13.5, z: 0, w: 5, d: 5, h: 14, color: '#ff6fb5', name: 'Relay Tower' },
      { id: 'n3', x: 18.3, z: 6.9, w: 5, d: 5, h: 14, color: '#ff3fa4', name: 'Signal Tower' },
      { id: 's1', x: -15.1, z: 9.7, w: 4.2, d: 4.2, h: 9, color: '#d63cff', name: 'Annex' },
      { id: 's2', x: -6.4, z: 13.4, w: 4.2, d: 4.2, h: 8, color: '#ff6fb5', name: 'Annex' },
      { id: 's3', x: 9.9, z: 14.1, w: 4.2, d: 4.2, h: 10, color: '#ff3fa4', name: 'Annex' },
      { id: 's5', x: 12, z: -9.7, w: 4.2, d: 4.2, h: 9, color: '#3d7bff', name: 'Annex' },
      { id: 's6', x: -28, z: -4.6, w: 4.2, d: 4.2, h: 11, color: '#d63cff', name: 'Annex' },
    ],
    // existing city buildings used as bases (found by flood fill at this point)
    existing: [{ id: 'n1', at: [0, 16.5], name: 'Midtown Block' }],
    // gantries: base = pole position (on the building's roof), anchor = web anchor point at the end of the arm
    gantries: [], // removed: webs go straight to the buildings (the tall towers' billboards and walls)
    // the cinematic: she stands on the START roof, leaps to this pole, grabs it, then drops back to the roof. Metres (world).
    // `stand` is where she starts, `pole` the pole's base, `grabHeight` how far above the roof her hand holds it.
    launch: { stand: [0.2, 28.4], pole: [-1.6, 26.4], grabHeight: 3.3, poleHeight: 3.6, color: '#ff2d9a' },
    // short antennae on the small roofs: web points + landing spots (kind 'antenna')
    antennaHeight: 0, // antennae removed
  },

  // ---- Look ------------------------------------------------------------------------
  visual: {
    // GLSL rendering (src/game/shaders/, src/game/postfx.js): procedural sky, wet-city material patch, HDR bloom +
    // FXAA + grade + ACES + vignette + grain. It self-disables if its output is black; ?post=0 turns it off.
    shadows: true,
    windowGlow: 0.06, // emissive strength of lit windows (kept low: no overexposure)
    neon: 0.32, // brightness of the neon trims: low, so the look stays a realistic city night (navigation still reads)
    skylineCount: 220,
    showHeavyTrees: true, // street trees shown by default (2 M triangles), toggle in the HUD
  },

  // ---- Character model ---------------------------------------------------------------
  character: {
    // Spider-Gwen, converted from the Maya scene by scripts/maya_to_glb.py (92-joint skinned GLB, procedural poses:
    // the Maya source has no animation clips). Set modelUrl to null to use the procedural placeholder instead.
    modelUrl: `${import.meta.env?.BASE_URL ?? "/"}models/spidergwen.glb`,
    rigged: true, // true = our converted rig (posed in code); false = a generic GLB with named animation clips
    clipNames: {
      sit: /sit/i, idle: /idle/i, walk: /walk/i, run: /run|jog/i, jump: /jump/i,
      shoot: /shoot|web/i, swing: /swing/i, land: /land/i,
    },
  },

  // ---- Sound (sfx.js / audio.js): muted by default, nothing starts before the visitor unmutes -----------------
  audio: {
    defaultVolume: 0.7, maxVoices: 20,
    // background music: 1:19-2:20 of the main theme, pre-trimmed to public/audio/theme.m4a, looped with a crossfade
    musicUrl: `${import.meta.env?.BASE_URL ?? "/"}audio/theme.m4a`, musicLevel: 0.35, musicFade: 2.0,
  },
};
