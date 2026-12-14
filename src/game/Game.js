import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { CONFIG } from '../config.js';
import { buildCityCollision } from './cityBuild.js';
import { buildWorld, pickBuilding } from './buildings.js';
import { Character } from './character.js';
import { ChaseCamera, cameraBlocked } from './chaseCamera.js';
import { Cinematic, Perch, FlyIn, blendCamera, BODY_PIVOT, HANDOFF, T as CINE_T } from './cinematic.js';
import { createRouteDressing } from './routeDressing.js';
import { InputManager } from './input.js';
import { createPlaceholderAvatar, loadCharacterModel } from './avatar.js';
import { loadSpiderGwen } from './riggedAvatar.js';
import { createNightCity } from './cityDressing.js';
import { createWebLine } from './webLine.js';
import { createDualWebs } from './dualWebs.js';
import { chooseAnchor } from './webShooter.js';
import { nextObjective } from './objective.js';
import { pickQuality } from './quality.js';
import { createFog } from './fogLayers.js';
import { createVfx } from './vfx.js';
import { AudioManager } from './audio.js';
import { createPostFX } from './postfx.js';
import { applyRealism } from './shaders/realism.js';
import { createDayEnvScene } from './shaders/sky.js';

const FLY_STATES = new Set(['shoot', 'swing', 'arrive', 'free']);
const FOLLOW_STATES = new Set(['shoot', 'swing', 'arrive']); // the legacy assisted swing keeps the chase camera behind the flight path
const CAN_SHOOT = new Set(['wall', 'ground', 'air']);
const LOOK_SENS = 0.0023; // rad per pixel of mouse movement
const TOUCH_LOOK_SENS = 0.0045;
const REASONS = {
  'too far': 'That building is out of web range from here: get closer, or swing via another rooftop.',
  'blocked by a building': 'A building is in the way: climb higher or move to a clear line.',
  'anchor not above you': 'You need to be lower than the web anchor: climb down a little.',
  'nothing to attach to there': 'Nothing to stick to there: aim at a building, rooftop or a glowing anchor.',
  blocked: 'A building is in the way of that web.',
  'too close': 'Too close to stick a web: aim further away.',
};

/**
 * Imperative three.js game, driven from React through a small handler interface:
 *   handlers = { onProgress(p01), onReady(info), onError(err), onHud(hud), onArrive(sectionId) }
 * Modes: 'intro' (cinematic, skippable) -> 'play' <-> 'panel' (a portfolio section is open, game paused).
 */
export class Game {
  constructor(container, handlers) {
    this.container = container;
    this.h = handlers;
    this.disposed = false;
    this.mode = 'loading';
    this.hoverId = null;
    this.heavy = [];
    this.heavyVisible = CONFIG.visual.showHeavyTrees;
    this.fps = 60;
    this.time = 0;
    this.hudTimer = 0;
    this.toast = { text: '', t: 0 };
    this.banner = { text: '', color: '#fff', t: 0 };
    this.pendingOpen = null;
    this.characterStatus = CONFIG.character.modelUrl ? 'loading' : 'placeholder';
    this.audio = new AudioManager();
    this.held = true; // the city waits behind the intro video and hero page; begin() starts the fly-in and the music
    this._clickShoot = false;
    this._wrist = new THREE.Vector3();
    this._wristL = new THREE.Vector3();
    this._ray = new THREE.Vector3();
    this._webMissAt = -9;
    this.roofPrompt = null;

    const q = new URLSearchParams(window.location.search);
    this.quality = pickQuality({
      search: window.location.search, dpr: window.devicePixelRatio || 1, width: window.innerWidth,
      coarsePointer: !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches), memory: navigator.deviceMemory || 8,
    });
    Object.assign(CONFIG.visual, { skylineCount: this.quality.skylineCount, shadowMap: this.quality.shadowMap, ambientParticles: this.quality.ambientParticles });
    this.touchMode = q.get('touch') === '1' || !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
    this.visited = new Set(); // destinations reached (landed on)
    this.collected = new Set(); // token ids
    this.useShadows = CONFIG.visual.shadows && q.get('shadows') !== '0' && this.quality.shadows;
    CONFIG.visual.shadows = this.useShadows;

    // The scene renders into an HDR target and a GLSL post pass (bloom, FXAA, grade, ACES, vignette, grain) writes the
    // canvas: see postfx.js. It never uses multisampled float targets (the suspected cause of the old black screen,
    // README "Black-screen fix") and switches itself off if its output comes out black. ?post=0 disables it.
    const r = (this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' }));
    r.setPixelRatio(this.quality.pixelRatio);
    r.setClearColor(0x9fb6cf, 1);
    r.shadowMap.enabled = this.useShadows;
    r.shadowMap.type = THREE.PCFSoftShadowMap;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.0;
    r.domElement.style.cssText = 'display:block;width:100%;height:100%;outline:none;background:#9fb6cf';
    r.domElement.tabIndex = 0;
    container.appendChild(r.domElement);
    this.post = createPostFX(r, this.quality);
    // WebGL context loss (GPU reset, tab discard) must not leave a black canvas: stop drawing, then resume.
    this._onLost = (e) => { e.preventDefault(); this.contextLost = true; this._toast('Graphics context lost: restoring…', 6); };
    this._onRestored = () => { this.contextLost = false; this._resize(); this._toast('Graphics restored'); };
    r.domElement.addEventListener('webglcontextlost', this._onLost);
    r.domElement.addEventListener('webglcontextrestored', this._onRestored);

    this.scene = new THREE.Scene();
    const c = CONFIG.camera;
    this.camera = new THREE.PerspectiveCamera(c.fov, 1, c.near, c.far);
    this.camera.position.set(0, 60, 90);

    const pmrem = new THREE.PMREMGenerator(r);
    // image-based lighting from a procedural NIGHT CITY (dark sky, moon, neon signs): wet roofs and glossy surfaces
    // reflect neon, not a studio room
    const envScene = createDayEnvScene(); // sunny daytime IBL
    this.scene.environment = pmrem.fromScene(envScene, 0.03).texture;
    this.scene.environmentIntensity = 0.7;
    envScene.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); } });
    pmrem.dispose();

    this.input = new InputManager(r.domElement, {
      onClick: (ndc) => this._onClick(ndc),
      onHover: (ndc) => this._onHover(ndc),
      onLock: (on) => { this.locked = on; this._toast(on ? 'Mouse captured: LEFT / RIGHT button = left / right web · Esc releases' : 'Mouse released', 3); },
    });
    this.input.attach();

    this._ro = new ResizeObserver(() => this._resize());
    this._ro.observe(container);
    this._resize();
    this._frame = this._frame.bind(this);
  }

  // ---- loading -----------------------------------------------------------------------------------------
  async start() {
    try {
      await this._loadWorld();
      if (this.disposed) return;
      if (CONFIG.character.modelUrl) await this._tryLoadCharacter(); // before the first frame: no placeholder flash
      if (this.disposed) return;
      this._last = performance.now();
      this._raf = requestAnimationFrame(this._frame);
      this.h.onReady?.(this.info);
    } catch (err) {
      if (!this.disposed) this.h.onError?.(err);
      console.error(err);
    }
  }

  async _loadWorld() {
    const S = CONFIG.worldScale;
    const gltf = await new Promise((resolve, reject) => {
      new GLTFLoader().load(
        CONFIG.cityUrl,
        resolve,
        (e) => { if (e.lengthComputable && e.total > 0) this.h.onProgress?.(e.loaded / e.total); },
        (e) => reject(new Error(`Could not load ${CONFIG.cityUrl}. Is public/models/city.glb present? (${e?.message || e})`)),
      );
    });
    if (this.disposed) return;

    const holder = new THREE.Group();
    holder.name = 'CityHolder';
    holder.scale.setScalar(S);
    holder.add(gltf.scene);
    this.scene.add(holder);
    holder.updateMatrixWorld(true);
    this.holder = holder;

    // light meshes: shadow-casting + collidable. Heavy ones (trees): visual only, hidden by default.
    const colliderMeshes = [];
    const refs = [];
    const max = CONFIG.collision.maxTrianglesPerMesh;
    const v = new THREE.Vector3();
    holder.traverse((o) => {
      if (!o.isMesh) return;
      const g = o.geometry;
      const tris = (g.index ? g.index.count : g.attributes.position.count) / 3;
      if (tris > max) {
        o.castShadow = false; o.receiveShadow = false; o.visible = this.heavyVisible;
        this.heavy.push(o);
        return;
      }
      o.castShadow = true; o.receiveShadow = true;
      const pos = g.attributes.position;
      const out = new Float32Array(pos.count * 3);
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld);
        out[i * 3] = v.x; out[i * 3 + 1] = v.y; out[i * 3 + 2] = v.z;
      }
      const copyAttr = (a, n) => { // (interleaved-safe) copy to a flat array
        if (!a) return null;
        const f = new Float32Array(a.count * n);
        for (let i = 0; i < a.count; i++) { f[i * n] = a.getX(i); f[i * n + 1] = a.getY(i); if (n > 2) f[i * n + 2] = a.getZ(i); }
        return f;
      };
      const origin = v.setFromMatrixPosition(o.matrixWorld);
      const rec = {
        name: o.userData?.name || o.name, // GLTFLoader sanitizes "tree.002" -> "tree002"; the original is in userData.name
        positions: out, normals: copyAttr(g.attributes.normal, 3), uv: copyAttr(g.attributes.uv, 2),
        indices: g.index ? g.index.array : null, tris, origin: [origin.x, origin.y, origin.z],
      };
      colliderMeshes.push(rec);
      refs.push({ o, rec });
    });

    // The city layout adjustment: the four portfolio towers are re-proportioned to the start roof's height, taller
    // neighbours are toned down (cityLayout.js). The GLB file is untouched; this edits the loaded geometry only.
    const field = buildCityCollision(colliderMeshes, CONFIG);
    this.layout = { specs: field.plan.specs, ground: field.ground };
    for (const { o, rec } of refs) {
      if (!rec.changedVerts) continue;
      const g = (o.geometry = o.geometry.clone());
      const pos = g.attributes.position, uv = g.attributes.uv;
      const sy = o.matrixWorld.elements[5] || 1; // uniform scale: world dy / sy = local dy
      for (let i = 0; i < pos.count; i++) {
        if (!rec.dy[i]) continue;
        pos.setY(i, pos.getY(i) + rec.dy[i] / sy);
        if (uv) uv.setY(i, rec.uv[i * 2 + 1]);
      }
      pos.needsUpdate = true; if (uv) uv.needsUpdate = true;
      g.computeBoundingBox(); g.computeBoundingSphere();
    }
    this.hf = field.hf;
    this.world = buildWorld(this.hf, CONFIG); // finds the 4 towers + home roof, stamps anchor masts into the heightfield

    this.dressing = createNightCity({ scene: this.scene, holder, world: this.world, CONFIG });
    this.character = new Character(this.hf, CONFIG, this.world);
    this.avatar = createPlaceholderAvatar(CONFIG.player);
    this.scene.add(this.avatar.root);
    this.web = createWebLine();
    this.scene.add(this.web.group);
    this.dual = createDualWebs();
    this.scene.add(this.dual.group);

    this.route = createRouteDressing({ scene: this.scene, world: this.world, CONFIG });
    this.fog = createFog({ scene: this.scene, ground: this.world.ground, roofY: this.world.home.roofY, quality: this.quality });
    // GLSL realism on every opaque PBR surface of the city (wet roofs + puddles, grime, glass fresnel, street bounce)
    this.scene.traverse((o) => {
      if (!o.isMesh || o === this.avatar.root) return;
      let p = o; while (p) { if (p === this.avatar.root) return; p = p.parent; }
      for (const m of Array.isArray(o.material) ? o.material : [o.material]) if (m && !m.transparent) applyRealism(m, { ground: this.world.ground, wet: 0.25 });
    });
    this.vfx = createVfx(this.quality);
    this.scene.add(this.vfx.group);
    this.chase = new ChaseCamera(CONFIG.camera, CONFIG.swing);
    this.avatar.root.rotation.order = 'YXZ'; // yaw, then the flip pitch about her own lateral axis
    this.startCinematic();
    this._placeAvatar(0);

    this.info = {
      colliderMeshes: colliderMeshes.length,
      heavyMeshes: this.heavy.length,
      buildings: this.world.buildings.map((b) => ({ id: b.id, label: b.label, color: b.color })),
    };
    if (import.meta.env?.DEV || new URLSearchParams(window.location.search).get('debug')) window.__game = this; // test / debug handle
  }

  async _tryLoadCharacter() {
    try {
      const { modelUrl, rigged, clipNames } = CONFIG.character;
      const model = rigged
        ? await loadSpiderGwen(modelUrl, CONFIG.player)
        : await loadCharacterModel(modelUrl, CONFIG.player, clipNames);
      if (this.disposed) { model.dispose(); return; }
      this.scene.remove(this.avatar.root);
      this.avatar.dispose();
      this.avatar = model;
      model.root.rotation.order = 'YXZ';
      this.scene.add(model.root);
      this.characterStatus = model.clips.length ? 'model' : 'model-no-animations';
      try { this.dressing?.billboards?.paintGwen(this.renderer, model, CONFIG.player.height); } catch (e) { console.warn('billboard portraits failed', e); }
      if (this.cine) for (let i = 0; i < 30; i++) model.update(0.1, { state: 'cine', cinePose: this.cine.pose, cineRate: 40, t: 0, hspeed: 0, vy: 0, grounded: true }); // back to the opening pose
      this._placeAvatar(0);
    } catch (err) {
      console.warn('Character model failed to load, keeping the placeholder:', err);
      this.characterStatus = 'model-failed';
    }
  }

  // ---- public controls (called from React) -------------------------------------------------------------
  /** Called from the hero page's Enter button (a user gesture, so the music is allowed to start). */
  begin() {
    if (!this.held) return;
    this.held = false;
    this.audio.autoStart(); // background music on by default
    this._noSkipUntil = performance.now() + 700; // the Enter that left the hero page must not also skip the fly-in
    if (this.mode === 'intro') this.startCinematic(); // restart the fly-in from its first frame
    this._last = performance.now();
  }

  /** Back to the hero page: park the city (nearly idle GPU, music off, mouse released). begin() picks up where she stood. */
  hold() {
    if (this.held) return;
    this.held = true;
    this.audio.setMuted(true);
    if (document.pointerLockElement) document.exitPointerLock?.();
  }

  skipIntro() { if (this.mode === 'intro') this.cinematic.skip(); }
  /**
   * Basic entry (the pole-hang cinematic is parked until the reference pose arrives): she stands on the start roof,
   * the camera opens on a high establishing shot behind her and glides down into the gameplay camera. Control is
   * live from the first frame. The old cinematic is still in cinematic.js (startPoleCinematic) for later.
   */
  startCinematic() {
    // Opening (cinematic fly-in): the camera races down a clear street between the buildings, climbs into the sky, swoops
    // down to Spider-Gwen standing on the start roof, circles in front of her and settles beside her; then play begins.
    const ch = this.character, home = this.world.home, gr = this.world.ground;
    ch.standAtHome();
    const S = { x: ch.x, y: ch.y, z: ch.z }, h = ch.heading;
    const fx = Math.sin(h), fz = Math.cos(h), rx = -Math.cos(h), rz = Math.sin(h);
    const st = this._findStreet(gr + 9);
    const v = (x, y, z) => ({ x, y, z });
    const A = st.a, E = st.b, d = st.dir, L = st.len;
    const mid = { x: (E.x + S.x) / 2, z: (E.z + S.z) / 2 };
    const keys = [
      { t: 0.0, pos: v(A.x, gr + 8, A.z), look: v(A.x + d.x * 24, gr + 7, A.z + d.z * 24), fov: 70 },
      { t: 2.8, pos: v(A.x + d.x * L * 0.72, gr + 9, A.z + d.z * L * 0.72), look: v(E.x + d.x * 20, gr + 9, E.z + d.z * 20), fov: 70 },
      { t: 4.4, pos: v(E.x, gr + 18, E.z), look: v(E.x + d.x * 22, gr + 42, E.z + d.z * 22), fov: 64 },
      { t: 6.4, pos: v(mid.x, home.roofY + 46, mid.z), look: v(S.x, S.y, S.z), fov: 56 },
      { t: 8.6, pos: v(S.x + fx * 15 + rx * 6, S.y + 11, S.z + fz * 15 + rz * 6), look: v(S.x, S.y + 0.8, S.z), fov: 50 },
      { t: 10.4, pos: v(S.x + fx * 3.6 - rx * 2.0, S.y + 1.0, S.z + fz * 3.6 - rz * 2.0), look: v(S.x, S.y + 0.75, S.z), fov: 44 },
      { t: 12.0, pos: v(S.x - fx * 4.2 + rx * 1.5, S.y + 1.9, S.z - fz * 4.2 + rz * 1.5), look: v(S.x + fx * 10, S.y + 1.0, S.z + fz * 10), fov: 56 },
    ];
    this.cinematic = new FlyIn({ stand: S, heading: h, keys });
    this.cine = this.cinematic.frame(0);
    this.blend = null;
    this.mode = 'intro';
    this.visHeading = h;
    this.chase.setManual(false);
    this._applyPose(this._cinePose(this.cine));
  }
  /**
   * The longest straight street corridor (clear of buildings at camera height y, 2 m either side), preferring one that
   * ends near the start tower: the fly-in races down it. Returns its two ends (b = the end nearer the start), direction, length.
   */
  _findStreet(y) {
    const hf = this.hf, home = this.world.home.center, R = 60, step = 1;
    const clear = (x, z) => hf.heightAt(x, z) < y - 1.5 && hf.heightAt(x + 2, z) < y - 1.5 && hf.heightAt(x - 2, z) < y - 1.5 && hf.heightAt(x, z + 2) < y - 1.5 && hf.heightAt(x, z - 2) < y - 1.5;
    let best = null;
    for (const axis of ['x', 'z']) for (let c = -R; c <= R; c += 0.5) {
      let run0 = null;
      for (let s = -R; s <= R + step; s += step) {
        const x = axis === 'x' ? s : c, z = axis === 'x' ? c : s;
        const ok = s <= R && clear(x, z);
        if (ok && run0 === null) run0 = s;
        if (!ok && run0 !== null) {
          const s0 = run0, s1 = s - step, len = s1 - s0; run0 = null;
          if (len < 28) continue;
          const P = (q) => (axis === 'x' ? { x: q, z: c } : { x: c, z: q });
          const p0 = P(s0), p1 = P(s1);
          const d0 = Math.hypot(p0.x - home.x, p0.z - home.z), d1 = Math.hypot(p1.x - home.x, p1.z - home.z);
          const [a, b] = d0 < d1 ? [p1, p0] : [p0, p1];
          const near = Math.min(d0, d1);
          const score = Math.min(len, 70) - near * 0.6;
          if (!best || score > best.score) { const l = Math.hypot(b.x - a.x, b.z - a.z); best = { score, a, b, len: l, dir: { x: (b.x - a.x) / l, z: (b.z - a.z) / l } }; }
        }
      }
    }
    if (!best) { const a = { x: home.x + 40, z: home.z + 40 }, b = { x: home.x + 10, z: home.z + 10 }, l = Math.hypot(30, 30); best = { a, b, len: l, dir: { x: -30 / l, z: -30 / l } }; }
    return best;
  }
  startHangIntro() {
    // Alternative opening: she hangs one-handed off the corner edge of the start tower (reference pose) until the player presses a key,
    // then vaults up onto the roof and play begins.
    const ch = this.character, home = this.world.home;
    ch.standAtHome();
    const n = { x: home.hang.nx, z: home.hang.nz };
    const heading = Math.atan2(n.z, -n.x); // facing along the face, so that her LEFT points into the wall (left = -n)
    const b = home.bounds;
    const fx = n.x !== 0 ? (n.x > 0 ? b.maxX : b.minX) : home.center.x, fz = n.z !== 0 ? (n.z > 0 ? b.maxZ : b.minZ) : home.center.z;
    const back = 1.6; // a little behind the face centre along her heading, so the camera ahead of her stays beside the facade
    const grip = { x: fx + n.x * 0.12 - Math.sin(heading) * back, y: home.roofY - 1.1, z: fz + n.z * 0.12 - Math.cos(heading) * back };
    this.cinematic = new Perch({ grip, heading, stand: { x: ch.x, y: ch.y, z: ch.z }, standHeading: ch.heading });
    this.cine = this.cinematic.frame(0);
    this.blend = null;
    this.mode = 'intro';
    this.visHeading = heading;
    this.chase.setManual(false);
    this._applyPose(this._cinePose(this.cine));
    this._toast('Press SPACE or W to climb up and start');
  }
  /** Plain entry: standing on the start roof, establishing shot gliding into the chase camera. */
  startBasicEntry() {
    const ch = this.character;
    ch.standAtHome();
    this.cine = null;
    this.mode = 'play';
    this.visHeading = ch.heading;
    this.chase.setManual(false);
    this.chase.snapTo(this._camTarget(), this.hf);
    const fx = Math.sin(ch.heading), fz = Math.cos(ch.heading);
    const from = { position: { x: ch.x - fx * 16, y: ch.y + 11, z: ch.z - fz * 16 }, lookAt: { x: ch.x + fx * 6, y: ch.y + 1.2, z: ch.z + fz * 6 }, fov: CONFIG.camera.fov };
    let guard = 0;
    while (guard++ < 30 && cameraBlocked(this.hf, from.position.x, from.position.y, from.position.z, 0.35)) from.position.y += 0.5;
    this.blend = { from, t: 0, dur: 2.2 };
    this._applyPose(from);
    this.input.consumeLook();
  }
  /** The original pole-hang opening cinematic (not used at start for now). */
  startPoleCinematic() {
    const L = this.world.route.launch;
    this.character.standAtHome();
    this.cinematic = new Cinematic({ stand: L.stand, heading: L.heading, grab: L.grab });
    this.cine = this.cinematic.frame(0);
    this.blend = null;
    this.mode = 'intro';
    this.visHeading = L.heading;
    this.chase.setManual(false);
    this._applyPose(this._cinePose(this.cine));
  }
  select(id, quiet = false) { if (this.character && this.world.byId[id]) { this.character.select(id); if (!quiet) this.audio.select(); } }
  setMuted(m) { return this.audio.setMuted(m); }
  setVolume(v) { return this.audio.setVolume(v); }
  toggleHeavy() { this.heavyVisible = !this.heavyVisible; for (const o of this.heavy) o.visible = this.heavyVisible; }
  /** Web-swing to the selected building (same as pressing F). */
  shootSelected() { if (this.mode === 'play') this._clickShoot = true; }
  /** Touch / UI: let go of one or both webs. */
  releaseWebs(side) { const ch = this.character; if (!ch) return; if (!side || side === 'L') ch._fadeWeb('L', 'let go'); if (!side || side === 'R') ch._fadeWeb('R', 'let go'); }
  respawn() { if (this.mode === 'play') { this.character.standAtHome(); this.visHeading = this.character.heading; this.chase.setManual(false); this.chase.snapTo(this._camTarget(), this.hf); this._toast('Back on the starting roof'); } }
  replayIntro() { if (this.mode === 'play') this.startCinematic(); }
  /** The portfolio panel closed: resume play exactly where the character is standing. */
  /** A page was opened from the nav bar while playing: pause like an arrival does. */
  openPanel() {
    if (this.mode !== 'play') return;
    this.pendingOpen = null;
    this.mode = 'panel';
    this.input.setEnabled(false);
    if (document.pointerLockElement) document.exitPointerLock?.();
  }
  closePanel() { if (this.mode === 'panel') { this.mode = 'play'; this.input.setEnabled(true); this.audio.back(); } }
  /** Re-open the section of the rooftop we are standing on. */
  enterCurrent() {
    const id = this.character.currentBuildingId;
    if (this.mode === 'play' && id && id !== 'home' && this.character.state === 'ground') this._openSection(id);
  }

  // ---- input -------------------------------------------------------------------------------------------------
  _pick(ndc) {
    this.camera.updateMatrixWorld();
    const o = this.camera.position;
    const d = new THREE.Vector3(ndc.x, ndc.y, 0.5).unproject(this.camera).sub(o).normalize();
    return pickBuilding({ x: o.x, y: o.y, z: o.z }, { x: d.x, y: d.y, z: d.z }, this.world.buildings);
  }
  _onHover(ndc, ev) {
    if (this.mode !== 'play' || !ndc) { this.hoverId = null; this.hoverPx = null; this.renderer.domElement.style.cursor = 'default'; return; }
    const hit = this._pick(ndc);
    const id = hit ? hit.id : null;
    if (id && id !== this.hoverId) this.audio.hover();
    this.hoverId = id;
    const r = this.renderer.domElement.getBoundingClientRect();
    this.hoverPx = { x: (ndc.x * 0.5 + 0.5) * r.width, y: (-ndc.y * 0.5 + 0.5) * r.height };
    this.renderer.domElement.style.cursor = hit ? 'pointer' : 'default';
  }
  /** Clicking a building (pointer not captured): select it; standing on its roof, open it. Webs are fired with the mouse BUTTONS (see _aim). */
  _onClick(ndc) {
    if (this.mode !== 'play') return;
    const hit = this._pick(ndc);
    if (!hit) return;
    const ch = this.character;
    if (hit.id === ch.currentBuildingId && ch.state === 'ground') { this._openSection(hit.id); return; } // already on its roof: open it
    this.select(hit.id);
  }
  _openSection(id) {
    const def = CONFIG.buildings.find((b) => b.id === id);
    this.banner = { text: def.label, color: def.color, t: 1.9 };
    this.pendingOpen = { id, t: 0.9 };
    this.audio.confirm();
  }

  /** Aim ray for the free webs: the crosshair (screen centre) when the pointer is captured or on touch, else the mouse cursor. */
  _aim() {
    if (this._aimOverride) return this._aimOverride(this.character.hand()); // test hook (window.__game): aim at a world point
    const inp = this.input;
    const ndc = inp.locked || inp.touch.active || this.touchMode || this._crosshair ? { x: 0, y: 0 } : inp.cursor;
    this.camera.updateMatrixWorld();
    const o = this.camera.position;
    const d = this._ray.set(ndc.x, ndc.y, 0.5).unproject(this.camera).sub(o).normalize();
    return { ox: o.x, oy: o.y, oz: o.z, dx: d.x, dy: d.y, dz: d.z };
  }
  /** Is the camera driven by the user (mouse capture / touch drag / joystick)? Then movement is camera-relative. */
  _manualLook() { return this.chase.manual; }

  _cycleSelection(step) {
    const ids = this.world.buildings.map((b) => b.id);
    const i = ids.indexOf(this.character.selectedId);
    this.select(ids[(i + step + ids.length) % ids.length]);
  }

  // ---- helpers ---------------------------------------------------------------------------------------------------
  _camStyle() {
    const c = this.character;
    switch (c.state) {
      case 'wall': return (c.wallVel.climb || c.wallVel.lat) ? 'climb' : 'hang';
      case 'mantle': return 'climb';
      case 'ground': return c.hspeed > CONFIG.player.walkSpeed + 0.8 ? 'run' : 'walk';
      case 'dash': return 'run';
      case 'air': return c.pc.vy < -5 ? 'fall' : 'air';
      case 'shoot': case 'swing': case 'arrive': case 'free': return 'swing';
      case 'landing': return 'landing';
      default: return 'walk';
    }
  }
  _camTarget() {
    const c = this.character;
    const on = (w) => !!w && w.phase === 'attached';
    const webSide = (on(c.webs.R) ? 1 : 0) - (on(c.webs.L) ? 1 : 0); // +1 right web only, -1 left web only
    return { x: c.x, y: c.y, z: c.z, vx: c.pc.vx, vy: c.pc.vy, vz: c.pc.vz, webSide, heading: c.heading, speed: c.speed, swinging: FLY_STATES.has(c.state), follow: FOLLOW_STATES.has(c.state), style: this._camStyle() };
  }
  _toast(text, secs = 2.6) { this.toast = { text, t: secs }; }
  /** Control returns: she is standing where the cinematic dropped her; the camera blends to the chase camera (never cuts). */
  _handOff() {
    const ch = this.character, c = this.cinematic, L = c.landing;
    this.toast = { text: '', t: 0 };
    ch.pc.teleport(L.x, L.z, c.heading, L.y);
    ch.pc.vx = ch.pc.vy = ch.pc.vz = 0;
    ch.heading = ch.pc.facing = c.heading;
    ch.landDur = 0.2; ch._setState('landing');
    this.visHeading = c.heading;
    this.cine = null;
    this.mode = 'play';
    this.chase.setManual(false);
    this.chase.snapTo(this._camTarget(), this.hf);
    this.blend = { from: this._lastCamPose, t: 0 };
    this.input.consumeLook();
  }
  /** Cinematic camera pose, pushed out of geometry (never inside a building). */
  _cinePose(f) {
    const p = { position: { ...f.cam.position }, lookAt: { ...f.cam.lookAt }, fov: f.cam.fov };
    let guard = 0;
    while (guard++ < 24 && cameraBlocked(this.hf, p.position.x, p.position.y, p.position.z, 0.35)) p.position.y += 0.5;
    this._lastCamPose = p;
    return p;
  }
  _applyPose(p) {
    this.camera.position.set(p.position.x, p.position.y, p.position.z);
    if (Math.abs(this.camera.fov - p.fov) > 1e-3) { this.camera.fov = p.fov; this.camera.updateProjectionMatrix(); }
    this.camera.lookAt(p.lookAt.x, p.lookAt.y, p.lookAt.z);
    if (p.roll) this.camera.rotateZ(p.roll); // cinematic bank (gameplay camera)
  }
  _placeAvatar(dt) {
    const c = this.character, pc = c.pc;
    // the body turns smoothly (corners on a wall would otherwise snap 90 degrees)
    if (this.visHeading === undefined) this.visHeading = c.heading;
    let dh = c.heading - this.visHeading; dh = Math.atan2(Math.sin(dh), Math.cos(dh));
    this.visHeading += dh * (dt > 0 ? 1 - Math.exp(-(c.state === 'wall' ? 9 : 16) * dt) : 1);
    if (this.cine) { // scripted: body-centre position + yaw + flip about the body centre
      const f = this.cine, r = this.avatar.root;
      r.rotation.set(f.flip, f.yaw, f.roll || 0, 'YXZ');
      this._ray.set(0, BODY_PIVOT, 0).applyEuler(r.rotation);
      r.position.set(f.center.x - this._ray.x, f.center.y - this._ray.y, f.center.z - this._ray.z);
    } else {
      this.avatar.root.position.set(c.x, c.y, c.z);
      this.avatar.root.rotation.set(0, this.visHeading, 0, 'YXZ');
    }
    let aimPitch = 0.6;
    if (c.web) {
      const h = c.hand(), a = c.web.anchor;
      aimPitch = Math.atan2(a.y - h.y, Math.hypot(a.x - h.x, a.z - h.z));
    }
    const armOf = (w) => { // direction from the body to the web's anchor, as pitch / yaw relative to the body
      if (!w || w.phase === 'fading') return null;
      const h = c.hand(), a = w.anchor;
      const dx = a.x - h.x, dz = a.z - h.z;
      let yaw = Math.atan2(dx, dz) - this.visHeading; yaw = Math.atan2(Math.sin(yaw), Math.cos(yaw));
      return { pitch: Math.atan2(a.y - h.y, Math.hypot(dx, dz)), yaw };
    };
    this.avatar.update(dt, {
      webL: armOf(c.webs.L), webR: armOf(c.webs.R),
      state: this.cine ? 'cine' : c.state, cinePose: this.cine ? this.cine.pose : undefined, cineRate: this.cine ? this.cine.poseRate : undefined, cineOsc: this.cine ? this.cine.poseOsc : undefined,
      t: c.t, hspeed: c.hspeed, vy: pc.vy, grounded: pc.grounded,
      back: this.input.isDown('ArrowDown', 'KeyS') && !this.input.isDown('ArrowUp', 'KeyW'),
      landTime: c.landDur, standUpTime: 1, aimPitch, climb: c.wallVel.climb, lat: c.wallVel.lat,
    });
  }

  // ---- frame loop ---------------------------------------------------------------------------------------------------
  _resize() {
    const w = Math.max(1, this.container.clientWidth), h = Math.max(1, this.container.clientHeight);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.chase?.setAspect(w / h);
  }

  _frame(now) {
    if (this.disposed) return;
    this._raf = requestAnimationFrame(this._frame);
    const raw = (now - this._last) / 1000;
    const dt = Math.min(raw, 0.1);
    this._last = now;
    if (raw > 0) this.fps += (Math.min(240, 1 / raw) - this.fps) * 0.08; // true frame rate (not the clamped simulation step)
    if (this.held) { // behind the intro video / hero: keep the GPU nearly idle (one frame a second keeps shaders warm)
      this.input.endFrame();
      if ((this._heldT = (this._heldT || 0) + raw) < 1 && this._heldDrawn) return;
      this._heldT = 0; this._heldDrawn = true;
    }
    if (!this.manual && !this.held) { this.time += dt; this._update(dt); }
    if (!this.contextLost) this.post.render(this.scene, this.camera, this.time);
    if (!this.manual) this.input.endFrame();
  }

  _update(dt) {
    const inp = this.input, ch = this.character;

    // ---- intro: scripted cinematic; Enter / Esc / Space / click skips ------------------------------------------
    if (this.mode === 'intro') {
      if ((inp.wasPressed('Enter', 'Escape', 'Space', 'KeyW', 'ArrowUp', 'KeyF') || this._skipClick) && performance.now() > (this._noSkipUntil || 0)) this.cinematic.skip();
      if (this.cinematic instanceof Perch && this.cinematic.released < 0 && this.toast.t < 0.5) this._toast('Press SPACE or W to climb up and start');
      this._skipClick = false;
      ch.update(dt, {});
      const f = this.cinematic.update(dt);
      this.cine = f;
      this._applyPose(this._cinePose(f));
      for (const e of f.events) {
        if (e === 'leap') this.audio.jump();
        else if (e === 'grab') { this.audio.attach(); this.chase.kick(0.12); }
        else if (e === 'release') this.audio.release();
        else if (e === 'land') this.audio.land(5, 'rooftop');
      }
      if (f.control) this._handOff();
    } else if (this.mode === 'play') {
      this._play(dt);
    } else if (this.mode === 'panel') {
      ch.update(dt, {});
      this._applyPose(this.chase.update(dt, this._camTarget(), this.hf));
    }

    // ---- delayed portfolio open after the landing title -------------------------------------------------------
    if (this.pendingOpen) {
      this.pendingOpen.t -= dt;
      if (this.pendingOpen.t <= 0) {
        const id = this.pendingOpen.id;
        this.pendingOpen = null;
        this.mode = 'panel';
        this.input.setEnabled(false);
        this.h.onArrive?.(id);
      }
    }
    this.toast.t = Math.max(0, this.toast.t - dt);
    this.banner.t = Math.max(0, this.banner.t - dt);

    // ---- avatar, web, environment, audio ----------------------------------------------------------------------
    this._placeAvatar(dt);
    // the web leaves from her right WRIST (rig bone / placeholder hand); physics still uses hand height
    this.avatar.root.updateMatrixWorld(true);
    if (this.cine && this.cine.grabW > 0 && this.avatar.wristWorld) { // keep the gripping (right) hand on the side of the pole
      const g = this.cine.grab, wr = this.cine.grabHand === 'L' && this.avatar.wristWorldL ? this.avatar.wristWorldL(this._wrist) : this.avatar.wristWorld(this._wrist);
      const w = this.cine.grabW, r = this.avatar.root.position;
      r.x += (g.x - wr.x) * w; r.y += (g.y - wr.y) * w; r.z += (g.z - wr.z) * w;
      // never let the body overlap the pole: keep the body centre clear of the pole axis
      const P = this.cine.pole === null ? { x: 1e9, z: 1e9 } : this.world.route.launch.pole;
      this._ray.set(0, BODY_PIVOT, 0).applyEuler(this.avatar.root.rotation).add(r);
      const dx = this._ray.x - P.x, dz = this._ray.z - P.z, d = Math.hypot(dx, dz), MIN = 0.36;
      if (d < MIN) { const k = d > 1e-4 ? (MIN - d) / d : 0; r.x += dx * k; r.z += dz * k; }
      this.avatar.root.updateMatrixWorld(true);
    }
    const origin = this.avatar.wristWorld ? this.avatar.wristWorld(this._wrist) : ch.hand();
    this.web.update(ch.web, ch.rope, origin, this.time, dt);
    const hL = this.avatar.wristWorldL ? this.avatar.wristWorldL(this._wristL) : ch.hand();
    this.dual.update(ch.webs, { L: hL, R: origin }, this.time, dt);
    this.dressing.update(dt, this.time, {
      selectedId: ch.selectedId, hoverId: this.hoverId,
      playerPos: ch.pc, cameraPosition: this.camera.position,
    });
    this.fog.update(this.time, this.camera.position);
    if (this.mode === 'play' && (ch.state === 'free' || ch.state === 'swing')) this.vfx.streak({ x: ch.x, y: ch.y + 1, z: ch.z }, { x: ch.pc.vx, y: ch.pc.vy, z: ch.pc.vz }, ch.speed);
    this.vfx.update(dt, this.renderer.domElement.clientHeight || 720);
    // aim preview (what a web fired right now would stick to): drives the crosshair colour and the anchor highlight
    this.aimInfo = null;
    if (this.mode === 'play' && (ch.state === 'ground' || ch.state === 'air' || ch.state === 'free' || ch.state === 'wall')) {
      const r = chooseAnchor(this.hf, this.world.anchors, ch.hand(), this._aim(), CONFIG.freeWeb);
      this.aimInfo = r.ok ? { ok: true, kind: r.kind, anchorId: r.anchorId || null } : { ok: false, reason: r.reason };
    }
    const obj = nextObjective(ch.currentBuildingId || 'home', ch.selectedId);
    this.objective = obj;
    this.route.update(dt, this.time, {
      playerPos: ch.pc, cameraPosition: this.camera.position, range: this.mode === 'play' ? CONFIG.freeWeb.maxRange : 0,
      aimedAnchorId: this.aimInfo && this.aimInfo.ok ? this.aimInfo.anchorId : null, objectiveAnchorId: this.mode === 'play' ? obj.anchorId : null,
    });
    this._audioFrame(dt);

    // ---- HUD (10 Hz) ------------------------------------------------------------------------------------------
    this.hudTimer -= dt;
    if (this.hudTimer <= 0) { this.hudTimer = 0.1; this._emitHud(); }
  }

  _play(dt) {
    const inp = this.input, ch = this.character;
    if (inp.wasPressed('Digit1')) this.select(this.world.buildings[0].id);
    if (inp.wasPressed('Digit2')) this.select(this.world.buildings[1].id);
    if (inp.wasPressed('Digit3')) this.select(this.world.buildings[2].id);
    if (inp.wasPressed('Digit4')) this.select(this.world.buildings[3].id);
    if (inp.wasPressed('Tab')) this._cycleSelection(inp.isDown('ShiftLeft', 'ShiftRight') ? -1 : 1);
    if (inp.wasPressed('KeyR')) this.respawn();
    if (inp.wasPressed('Enter')) this.enterCurrent();

    const shoot = inp.wasPressed('KeyF') || this._clickShoot;
    this._clickShoot = false;

    // mouse-look / touch drag orbit the camera; arrow keys orbit it too once the user has taken it over
    const look = inp.consumeLook();
    if (!this.blend && (look.dx || look.dy)) this.chase.orbit(look.dx * (inp.locked ? LOOK_SENS : TOUCH_LOOK_SENS), look.dy * (inp.locked ? LOOK_SENS : TOUCH_LOOK_SENS));
    const manual = this.chase.manual;
    if (manual) {
      const turn = (inp.isDown('ArrowLeft') ? -1 : 0) + (inp.isDown('ArrowRight') ? 1 : 0);
      if (turn) this.chase.orbit(turn * 1.9 * dt, 0);
    }
    const mv = inp.moveVector();
    const y = this.chase.yaw;
    // camera-relative move direction (forward = where the camera looks, right = (-cos, sin) for heading convention (sin h, cos h))
    const moveDir = manual || inp.touch.active ? { x: Math.sin(y) * mv.y - Math.cos(y) * mv.x, z: Math.cos(y) * mv.y + Math.sin(y) * mv.x } : null;
    const aim = this._aim();
    const events = ch.update(dt, {
      up: inp.isDown('ArrowUp', 'KeyW') || (!!moveDir && mv.y > 0.3), down: inp.isDown('ArrowDown', 'KeyS') || (!!moveDir && mv.y < -0.3),
      turnL: !manual && inp.isDown('ArrowLeft'), turnR: !manual && inp.isDown('ArrowRight'),
      strafeL: !moveDir && inp.isDown('KeyA'), strafeR: !moveDir && inp.isDown('KeyD'),
      run: inp.isDown('ShiftLeft', 'ShiftRight') || inp.touch.boost,
      shoot, jump: inp.wasPressed('Space', 'KeyX'), wall: inp.wasPressed('KeyE'),
      moveDir, webL: inp.webHeld('L'), webR: inp.webHeld('R'), aim,
    });

    for (const e of events) {
      switch (e.type) {
        case 'shoot': this.audio.shoot(); break;
        case 'webShoot': {
          this.audio.shoot();
          const w = ch.webs[e.side];
          const o = e.side === 'L' ? this._wristL : this._wrist;
          if (w) { const d = this._ray.set(w.anchor.x - o.x, w.anchor.y - o.y, w.anchor.z - o.z).normalize(); this.vfx.shoot(o, d, e.side === 'L' ? 0x16d9f2 : 0xff2d9a); }
          break;
        }
        case 'webAttach': this.audio.attach(); this.chase.kick(0.08); this.vfx.attach(e.point, e.side === 'L' ? 0x16d9f2 : 0xff2d9a); break;
        case 'webRelease': if (e.how === 'let go' || e.how === 'jump') this.audio.release(); break;
        case 'webMiss':
          if (this.time - this._webMissAt > 0.9) { this._toast(REASONS[e.reason] || 'No anchor there: aim at a rooftop, pole or building'); this.audio.deny(); this._webMissAt = this.time; }
          break;
        case 'attach': this.audio.attach(); break;
        case 'release': this.audio.release(); break;
        case 'jump': this.audio.jump(); break;
        case 'wallAttach': this.audio.wallAttach(); break;
        case 'wallRelease': if (e.how !== 'web') this.audio.wallRelease(); break;
        case 'mantle': this.audio.mantle(); break;
        case 'vault': this._toast('A building is in the way: climbing over the roof edge first…'); break;
        case 'noWall': this._toast('No wall in reach: face a building and get close, then press E'); this.audio.deny(); break;
        case 'roofEnter': if (e.buildingId && e.buildingId !== 'home' && this.world.byId[e.buildingId]) { this.visited.add(e.buildingId); this.roofPrompt = e.buildingId; } break;
        case 'roofLeave': this.roofPrompt = null; break;
        case 'land':
          if (e.free && e.buildingId && this.world.byId[e.buildingId]) { const def = CONFIG.buildings.find((b) => b.id === e.buildingId); this.banner = { text: `${def.label} · press ENTER to open`, color: def.color, t: 2.4 }; }
          this.vfx.land({ x: ch.x, y: ch.y, z: ch.z }, e.impact || (e.hard ? 12 : 4));
          this.chase.kick(e.hard ? Math.min(1, 0.3 + (e.impact || 0) / 25) : 0.12);
          this.audio.land(e.impact || (e.hard ? 12 : 4), this._surface());
          break;
        case 'noAnchor':
          this._toast(REASONS[e.reason] || `No clear web line from here (${e.reason})`);
          this.audio.deny();
          break;
        case 'arrived': this._openSection(e.buildingId); break;
        case 'respawn': ch.standAtHome(); this.visHeading = ch.heading; this.chase.setManual(false); this.chase.snapTo(this._camTarget(), this.hf); break;
        default: break;
      }
    }
    let pose = this.chase.update(dt, this._camTarget(), this.hf);
    if (this.blend) { // hand-off from the cinematic camera: ease into the chase camera, never cut
      this.blend.t += dt;
      const dur = this.blend.dur || HANDOFF;
      pose = blendCamera(this.blend.from, pose, this.blend.t / dur);
      if (this.blend.t >= dur) this.blend = null;
    }
    this._applyPose(pose);
    this.avatar.root.visible = true;
  }

  /** What the character is standing on, for footstep / landing sounds. */
  _surface() {
    const c = this.character;
    if (c.y < this.world.ground + 1.0) return 'concrete';
    const b = this.world.buildings.find((q) => c.currentBuildingId === q.id);
    if (b && Math.hypot(c.x - b.center.x, c.z - b.center.z) < 2.3) return 'metal'; // the landing pad
    return 'rooftop';
  }

  /** Per-frame audio: footsteps locked to the animation's foot plants, wall grips, continuous layers. */
  _audioFrame(dt) {
    const ch = this.character, av = this.avatar, a = this.audio;
    // A. footsteps: a step is fired when the walk cycle's phase passes a foot plant (every pi, at +/- pi/2).
    //    Nothing plays unless the character is actually grounded AND moving, so standing still is silent.
    const stepIdx = Math.floor((av.stepPhase - Math.PI / 2) / Math.PI);
    const walking = this.mode === 'play' && ch.state === 'ground' && ch.pc.grounded && av.stepWeight > 0.4 && ch.hspeed > 0.8;
    if (walking && stepIdx !== this._stepIdx) a.footstep(this._surface(), ch.hspeed > CONFIG.player.walkSpeed + 1.2);
    this._stepIdx = stepIdx;
    // D. wall: a small grip sound each time a hand / foot re-plants during climbing
    const gripIdx = Math.floor(av.climbPhase / (Math.PI / 2));
    if (this.mode === 'play' && ch.state === 'wall' && (ch.wallVel.climb || ch.wallVel.lat) && gripIdx !== this._gripIdx) a.wallGrip();
    this._gripIdx = gripIdx;
    // C. continuous layers
    let tension = 0;
    if (ch.state === 'swing' && ch.rope) {
      const h = ch.hand(), A = ch.rope.anchor;
      const d = Math.hypot(A.x - h.x, A.y - h.y, A.z - h.z);
      tension = Math.min(1, Math.max(0, 1 - (ch.rope.L - d) / 0.8));
    }
    if (ch.state === 'free') tension = Math.max(this.dual.tension('L'), this.dual.tension('R'));
    a.update(dt, { speed: ch.speed, swinging: FLY_STATES.has(ch.state), tension, altitude: ch.y - this.world.ground, paused: this.mode === 'panel' });
  }

  _emitHud() {
    const ch = this.character;
    if (!ch) return;
    const sel = this.world.byId[ch.selectedId];
    const dx = sel.center.x - ch.x, dz = sel.center.z - ch.z;
    const yaw = this.chase.yaw;
    const fx = Math.sin(yaw), fz = Math.cos(yaw), rx = Math.cos(yaw), rz = -Math.sin(yaw);
    const dist = Math.hypot(dx, dz);
    this.h.onHud?.({
      mode: this.mode,
      fps: Math.round(this.fps),
      state: ch.state,
      selectedId: sel.id,
      selectedLabel: sel.label,
      selectedColor: sel.color,
      dist,
      eta: Math.max(1, Math.round(dist / (CONFIG.swing.vMax * 0.6))),
      bearing: Math.atan2(dx * rx + dz * rz, dx * fx + dz * fz),
      canShoot: CAN_SHOOT.has(ch.state),
      onRoofOf: ch.currentBuildingId,
      muted: this.audio.muted,
      volume: this.audio.volume,
      hover: this.hoverId && this.hoverPx ? { id: this.hoverId, label: this.world.byId[this.hoverId].label, color: this.world.byId[this.hoverId].color, x: this.hoverPx.x, y: this.hoverPx.y } : null,
      wallMoving: !!(ch.wallVel.climb || ch.wallVel.lat),
      heavyVisible: this.heavyVisible,
      characterStatus: this.characterStatus,
      toast: this.toast.t > 0 ? this.toast.text : '',
      banner: this.banner.t > 0 ? { text: this.banner.text, color: this.banner.color } : null,
      speed: ch.speed, vMax: CONFIG.freeWeb.vMax, boosting: ch.state === 'free' && ch.attachedCount() > 0 && (this.input.isDown('ShiftLeft', 'ShiftRight') || this.input.touch.boost),
      webs: { L: ch.webs.L ? ch.webs.L.phase : null, R: ch.webs.R ? ch.webs.R.phase : null },
      aim: this.aimInfo, pointerMode: this.input.locked || this.touchMode, lockHint: !this.input.locked && this.input.lockEnabled && !this.touchMode, touch: this.touchMode,
      objective: this.objective ? { remaining: this.objective.remaining, nextId: this.objective.next, nextLabel: this.objective.next ? (this.world.byId[this.objective.next]?.label || this.objective.next.toUpperCase()) : null, anchorId: this.objective.anchorId, arrived: this.objective.remaining === 0 } : null,
      visited: [...this.visited],
      roofPrompt: this.roofPrompt,
      introProgress: this.mode === 'intro' ? this.cinematic.t / (this.cinematic.duration || CINE_T.end) : 1,
    });
  }

  // ---- test hooks (only reachable through window.__game, which exists in dev or with ?debug=1) -------------------
  /** Stop the real-time loop from simulating (it still renders), so tests can drive the game deterministically. */
  setManual(on) { this.manual = !!on; }
  /** Simulate `seconds` at a fixed step, exactly as the real loop would (same _update), without rendering. */
  advance(seconds, dt = 1 / 60) {
    const n = Math.round(seconds / dt);
    for (let i = 0; i < n; i++) { this.time += dt; this._update(dt); this.input.endFrame(); }
  }

  // ---- teardown -----------------------------------------------------------------------------------------------------
  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this._raf);
    this._ro?.disconnect();
    this.input.dispose();
    this.audio.dispose();
    this.avatar?.dispose?.();
    this.web?.dispose?.();
    this.dual?.dispose?.();
    this.dressing?.dispose?.();
    this.route?.dispose?.();
    this.fog?.dispose?.();
    this.vfx?.dispose?.();
    this.post?.dispose();
    this.scene.traverse((o) => {
      if (!o.isMesh) return;
      o.geometry?.dispose();
      for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
        if (!m) continue;
        for (const k of Object.keys(m)) if (m[k] && m[k].isTexture) m[k].dispose();
        m.dispose();
      }
    });
    this.scene.environment?.dispose?.();
    this.renderer.domElement.removeEventListener('webglcontextlost', this._onLost);
    this.renderer.domElement.removeEventListener('webglcontextrestored', this._onRestored);
    this.renderer.dispose();
    this.renderer.domElement.remove();
    if (window.__game === this) delete window.__game;
  }
}
