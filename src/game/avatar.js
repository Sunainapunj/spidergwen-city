import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

// ---------------------------------------------------------------------------------------------
// PLACEHOLDER AVATAR (fallback): a procedural figure with real poses. It is NOT Spider-Gwen. The real character is
// src/game/riggedAvatar.js. This only shows if the converted model is missing or fails to load. To re-export the
// Maya rig (docs/CHARACTER_PIPELINE.md). It remains the fallback if spidergwen.glb fails to load.
//
// Rotation conventions (root faces +Z): a NEGATIVE rotation.x on a hanging limb swings it FORWARD.
//   thigh -PI/2 = thigh horizontal, forward;  knee +PI/2 then makes the shin hang straight down.
// ---------------------------------------------------------------------------------------------
import { PoseDriver } from './poseDriver.js';

export function createPlaceholderAvatar(playerCfg) {
  const root = new THREE.Group();
  root.name = 'PlaceholderAvatar';
  root.userData.isPlaceholder = true;

  const mat = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.65, ...extra });
  const white = mat(0xf0f0f6), black = mat(0x14141c, { roughness: 0.8 }), pink = mat(0xff3fa4, { emissive: 0xff3fa4, emissiveIntensity: 0.6 });
  const cyan = mat(0x27e1ff, { emissive: 0x27e1ff, emissiveIntensity: 0.7 });
  const mats = [white, black, pink, cyan];

  const mesh = (geo, m) => { const o = new THREE.Mesh(geo, m); o.castShadow = true; return o; };
  const group = (parent, x = 0, y = 0, z = 0) => { const g = new THREE.Group(); g.position.set(x, y, z); parent.add(g); return g; };
  const capsule = (parent, r, len, y, m) => { const o = mesh(new THREE.CapsuleGeometry(r, len, 4, 10), m); o.position.y = y; parent.add(o); return o; };

  root.scale.setScalar(playerCfg.height / 1.78);

  const body = group(root);
  const pelvis = group(body, 0, 0.9, 0);
  const spine = group(pelvis);
  capsule(spine, 0.2, 0.34, 0.3, white); // torso / hoodie
  const belt = mesh(new THREE.TorusGeometry(0.2, 0.025, 6, 16), cyan);
  belt.rotation.x = Math.PI / 2; belt.position.y = 0.05; spine.add(belt);

  const head = group(spine, 0, 0.68, 0);
  const hood = mesh(new THREE.SphereGeometry(0.2, 18, 14), white);
  hood.scale.set(1, 1.08, 1.12); hood.position.set(0, 0.02, -0.03); head.add(hood);
  const hoodRim = mesh(new THREE.TorusGeometry(0.17, 0.03, 6, 18), pink); // pink hood trim
  hoodRim.position.set(0, 0.0, 0.1); head.add(hoodRim);
  const face = mesh(new THREE.SphereGeometry(0.13, 14, 10), black);
  face.position.set(0, -0.01, 0.1); face.scale.set(1, 1, 0.8); head.add(face);
  for (const x of [-0.05, 0.05]) { // mask lenses
    const e = mesh(new THREE.BoxGeometry(0.05, 0.03, 0.02), white);
    e.position.set(x, 0.01, 0.19); e.rotation.z = x < 0 ? 0.35 : -0.35; head.add(e);
  }

  const arm = (side) => {
    const sh = group(spine, side * 0.27, 0.54, 0);
    capsule(sh, 0.065, 0.2, -0.17, white);
    const el = group(sh, 0, -0.34, 0);
    capsule(el, 0.055, 0.2, -0.16, black);
    const band = mesh(new THREE.TorusGeometry(0.06, 0.015, 6, 12), cyan); // wrist band
    band.rotation.x = Math.PI / 2; band.position.y = -0.3; el.add(band);
    return { sh, el };
  };
  const leg = (side) => {
    const hip = group(pelvis, side * 0.11, 0, 0);
    capsule(hip, 0.09, 0.26, -0.22, black);
    const kn = group(hip, 0, -0.44, 0);
    capsule(kn, 0.075, 0.26, -0.22, black);
    const foot = mesh(new THREE.BoxGeometry(0.11, 0.07, 0.24), pink);
    foot.position.set(0, -0.47, 0.05); kn.add(foot);
    return { hip, kn };
  };
  const aL = arm(-1), aR = arm(1), lL = leg(-1), lR = leg(1);

  const driver = new PoseDriver(playerCfg, { legLength: 0.88 * (playerCfg.height / 1.78) });

  function update(dt, st) {
    const q = driver.step(dt, st);
    pelvis.position.y = q.hipY;
    spine.rotation.x = q.spineX;
    spine.rotation.z = q.spineZ;
    spine.rotation.y = q.spineY || 0;
    head.rotation.x = q.headX - q.spineX * 0.5;
    lL.hip.rotation.x = q.lThigh; lR.hip.rotation.x = q.rThigh;
    lL.hip.rotation.z = -(q.lThighZ || 0); lR.hip.rotation.z = q.rThighZ || 0;
    lL.kn.rotation.x = q.lKnee; lR.kn.rotation.x = q.rKnee;
    aL.sh.rotation.x = q.lArmX; aR.sh.rotation.x = q.rArmX;
    aL.sh.rotation.z = q.lArmZ; aR.sh.rotation.z = q.rArmZ;
    aL.el.rotation.x = q.lElbow; aR.el.rotation.x = q.rElbow;
    body.rotation.x = q.lean; // lean into a swing
  }

  const tmp = new THREE.Vector3();
  const wristWorld = (out) => { // approximate right-hand position (the placeholder has no wrist bone)
    aR.el.updateWorldMatrix(true, false);
    return out.copy(tmp.set(0, -0.3, 0).applyMatrix4(aR.el.matrixWorld));
  };

  const wristWorldL = (out) => {
    aL.el.updateWorldMatrix(true, false);
    return out.copy(tmp.set(0, -0.3, 0).applyMatrix4(aL.el.matrixWorld));
  };

  return {
    root,
    isPlaceholder: true,
    get stepPhase() { return driver.phase; },
    get stepWeight() { return driver.walkW; },
    get climbPhase() { return driver.cphase; },
    update,
    wristWorld,
    wristWorldL,
    dispose() {
      root.traverse((o) => { if (o.isMesh) o.geometry.dispose(); });
      mats.forEach((m) => m.dispose());
    },
  };
}

// ---------------------------------------------------------------------------------------------
// OPTIONAL converted character. UNTESTED against a real file: no converted Spider-Gwen model exists yet.
// Used only when CONFIG.character.modelUrl is set; failure keeps the placeholder (Game.js catches it).
// Expected export: skinned mesh, +Y up, facing +Z, feet at y=0, clips named like Sit / Idle / Walk / Run /
// Jump / WebShoot / Swing / Land (matched case-insensitively by CONFIG.character.clipNames).
// Missing clips fall back to Idle.
// ---------------------------------------------------------------------------------------------
export async function loadCharacterModel(url, playerCfg, clipNames) {
  const gltf = await new GLTFLoader().loadAsync(url);
  const model = gltf.scene;
  const box = new THREE.Box3().setFromObject(model);
  const h = box.max.y - box.min.y;
  if (!(h > 0.01)) throw new Error('Character model has no measurable height');
  model.scale.multiplyScalar(playerCfg.height / h);
  box.setFromObject(model);
  model.position.y -= box.min.y;
  model.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.frustumCulled = false; } });

  const root = new THREE.Group();
  root.name = 'CharacterModel';
  root.add(model);
  const mixer = new THREE.AnimationMixer(model);
  const actions = {};
  for (const clip of gltf.animations) {
    for (const key of Object.keys(clipNames)) if (!actions[key] && clipNames[key].test(clip.name)) actions[key] = mixer.clipAction(clip);
  }
  for (const k of ['jump', 'shoot', 'land']) if (actions[k]) { actions[k].setLoop(THREE.LoopOnce, 1); actions[k].clampWhenFinished = true; }
  let current = null;
  const play = (key) => {
    const next = actions[key] || actions.idle || null;
    if (!next || next === current) return;
    next.reset().fadeIn(0.2).play();
    if (current) current.fadeOut(0.2);
    current = next;
  };
  play('idle');
  const byState = { sitting: 'sit', standup: 'idle', air: 'jump', shoot: 'shoot', swing: 'swing', arrive: 'swing', landing: 'land' };
  return {
    root,
    isPlaceholder: false,
    clips: Object.keys(actions),
    update(dt, st) {
      let key = byState[st.state];
      if (!key) key = st.hspeed > playerCfg.walkSpeed + 0.6 ? 'run' : st.hspeed > 0.25 ? 'walk' : 'idle';
      play(key);
      mixer.update(dt);
    },
    dispose() {
      mixer.stopAllAction();
      root.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => m.dispose()); } });
    },
  };
}
